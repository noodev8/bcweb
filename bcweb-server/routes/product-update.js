/*
=======================================================================================================================================
API Route: product_update
=======================================================================================================================================
Method: POST
Purpose: Save the product's header ATTRIBUTE fields. These span three tables, so the write is atomic (withTransaction):
           - skusummary: brand, colour, segment (kept when not sent — off the form, owner 2026-12-16), season, material   (+ `updated` audit stamp)
           - attributes: gender, producttype              (+ `updated`); INSERTs a row if the product has none yet
           - title:      shopifytitle                      (+ `updated`); INSERTs a row if the product has none yet
         Deliberately NOT in scope here (own stages, different rules): price/cost/rrp/tax, width, sizes. MATERIAL joined the header fields
         2026-11-01 (owner) — eBay requires "Upper Material" and BCWEB had nowhere else to set it; a free-text box on the screen that
         suggests eBay's standard words (Leather, Suede, Synthetic, Faux Leather …). So this route is a
         plain catalogue-attribute edit — it does not touch price or write a price log.

         Values are stored as trimmed strings as-is (the legacy data is free-form and lookup tables can be incomplete, e.g. brand
         'Lazy Dogz' isn't in the brand table), so we don't reject off-list values. `updated` is written in the legacy
         'YYYYMMDD HH24:MI:SS' format in Europe/London wall-clock to match existing rows. Requires auth.
=======================================================================================================================================
Request Payload:
{
  "groupid":     "0128221-GIZEH",  // string, required
  "brand":       "Birkenstock",    // string, optional (stored '' if blank)
  "colour":      "White",          // string, optional
  "segment":     "EVA-SEG",        // string, optional
  "season":      "Summer",         // string, optional
  "material":    "Suede",          // string, optional — skusummary.material (eBay's Upper Material)
  "gender":      "Unisex",         // string, optional -> attributes
  "producttype": "Sandals",        // string, optional -> attributes
  "title":       "Birkenstock ..." // string, optional -> title.shopifytitle
}

Success Response:
{
  "return_code": "SUCCESS",
  "groupid": "0128221-GIZEH",
  "saved": { "brand": "...", "colour": "...", "segment": "...", "season": "...", "gender": "...", "producttype": "...", "title": "..." }
}
=======================================================================================================================================
Return Codes:
"SUCCESS"
"MISSING_FIELDS"
"INVALID_TITLE"    // title still contains <…> placeholders
"NOT_FOUND"
"UNAUTHORIZED"
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { withTransaction } = require('../utils/transaction');
const { verifyToken } = require('../middleware/verifyToken');
const logger = require('../utils/logger');
const shopify = require('../utils/shopify');
const { syncSwatchesSafe } = require('../utils/birkSwatches');

router.use(verifyToken);

// SQL expression for the legacy `updated` stamp: 'YYYYMMDD HH24:MI:SS' in UK wall-clock (matches existing rows regardless of server tz).
const UPDATED_EXPR = `to_char(now() AT TIME ZONE 'Europe/London', 'YYYYMMDD HH24:MI:SS')`;

router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    const groupid = (body.groupid || '').trim();
    if (!groupid) {
      return res.json({ return_code: 'MISSING_FIELDS', message: 'groupid is required' });
    }

    // Normalise the editable fields to trimmed strings (empty stays '' — matches the legacy blank convention).
    const brand = (body.brand || '').trim();
    const colour = (body.colour || '').trim();
    // SEGMENT is off the edit form (owner, 2026-12-16: not used any more) — not sent = keep the style's segment as it is (null -> COALESCE).
    const segment = body.segment === undefined || body.segment === null ? null : String(body.segment).trim();
    const season = (body.season || '').trim();
    const material = (body.material || '').trim().slice(0, 65);   // eBay's limit for an item specific
    const gender = (body.gender || '').trim();
    const producttype = (body.producttype || '').trim();
    const title = (body.title || '').trim();

    // Reject a title that still carries the generated placeholders (e.g. "<Any detail>", "<Narrow/Regular> Fit"). '<' or '>' must
    // never reach the Shopify listing — the user has to fill them in first. (Legacy PB save blocked '<' '>' in the title too.)
    if (/[<>]/.test(title)) {
      return res.json({ return_code: 'INVALID_TITLE', message: 'Title still contains <…> placeholders — fill them in before saving' });
    }

    await withTransaction(async (client) => {
      // 1) skusummary header fields. RETURNING confirms the product exists; 0 rows -> abort the whole unit (rollback) as NOT_FOUND.
      const ss = await client.query(`
        UPDATE skusummary
           SET brand = $2, colour = $3, segment = COALESCE($4, segment), season = $5, material = $6, updated = ${UPDATED_EXPR}, updated_date = now()
         WHERE groupid = $1
         RETURNING groupid
      `, [groupid, brand, colour, segment, season, material]);

      if (ss.rows.length === 0) {
        const e = new Error('NOT_FOUND');
        e.code = 'NOT_FOUND';
        throw e; // withTransaction rolls back
      }

      // 2) attributes (gender/producttype). Most products already have a row; if not (edge case), INSERT the minimal real columns.
      const upd = await client.query(`
        UPDATE attributes
           SET gender = $2, producttype = $3, updated = ${UPDATED_EXPR}
         WHERE groupid = $1
      `, [groupid, gender, producttype]);

      if (upd.rowCount === 0) {
        await client.query(`
          INSERT INTO attributes (groupid, gender, producttype, updated)
          VALUES ($1, $2, $3, ${UPDATED_EXPR})
        `, [groupid, gender, producttype]);
      }

      // 3) title.shopifytitle (own table). Same UPDATE-or-INSERT; INSERT only the real columns if the product has no title row.
      const t = await client.query(`
        UPDATE title
           SET shopifytitle = $2, updated = ${UPDATED_EXPR}
         WHERE groupid = $1
      `, [groupid, title]);

      if (t.rowCount === 0) {
        await client.query(`
          INSERT INTO title (groupid, shopifytitle, updated)
          VALUES ($1, $2, ${UPDATED_EXPR})
        `, [groupid, title]);
      }
    });

    // If the product is live on Shopify, re-push so the title/vendor/type change reaches the store (best-effort — never fails the save).
    const shopifyResult = await shopify.pushIfLive(groupid);
    syncSwatchesSafe(brand); // Birkenstock colour swatches follow the title (background, never fails the save)

    return res.json({
      return_code: 'SUCCESS',
      groupid,
      saved: { brand, colour, segment, season, material, gender, producttype, title },
      shopify: shopifyResult,
    });
  } catch (err) {
    if (err && err.code === 'NOT_FOUND') {
      return res.json({ return_code: 'NOT_FOUND', message: 'Product not found' });
    }
    logger.error('[product-update] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to save product' });
  }
});

module.exports = router;
