/*
=======================================================================================================================================
API Route: pricing_vs_amazon_match
=======================================================================================================================================
Method: POST
Purpose: The one press on the Shopify vs Amazon screen (owner, 2026-12-09): match one side of a style to the other. The rules are
         utils/shopifyAmazonMatch.js (THE copy); this route RE-READS the style through it, so the price set is the server's figure,
         never one the client sends.

  side 'shopify' — SET SHOPIFY TO AMAZON: the style price becomes Amazon's dearest in-stock size. One ordinary W1
                   (utils/priceWrite.js → writeShopifyPrice), then the live Shopify push after commit, as POST /pricing-apply.
  side 'amazon'  — SET AMAZON TO SHOPIFY: only when Amazon has ONE price across its in-stock sizes (AMAZON_PRICES_DIFFER otherwise).
                   EVERY Amazon size of the style (in stock or not — owner, 2026-12-09) not already at the Shopify price gets an
                   ordinary W-A1 (writeAmzPrice) in ONE transaction, then
                   they are sent to Amazon after commit (utils/amzPricePush.js), as POST /amz-apply. A refused size stays pending —
                   Send to Amazon / Update Orders try again.
  No review date either way (reviewDays null = leave it). The note names the side matched. Nothing blocks: the writes flag below cost /
  break-even and over RRP, as everywhere else.
=======================================================================================================================================
Request Payload:
{ "groupid": "FLE030-IVES-RED", "side": "shopify" | "amazon" }

Success Response:
{
  "return_code": "SUCCESS", "groupid": "FLE030-IVES-RED", "side": "shopify", "price": 40.99,
  "warnings": ["BELOW_COST"],                          // the writes' flags, de-duplicated; [] if none
  "shopify": { "pushed": true } | { "pushed": false, "message": "…" } | null,          // side 'shopify' only; null = style not live
  "amazon": { "sent": 2, "failed": [ { "size": "38", "message": "…" } ], "skipped": null }  // side 'amazon' only
}
=======================================================================================================================================
Return Codes:
"SUCCESS" · "MISSING_FIELDS" · "NOT_FOUND" (not live on Shopify, or no size in stock at Amazon) · "ALREADY_MATCHED" ·
"AMAZON_PRICES_DIFFER" · "NO_SHOPIFY_PRICE" · "MATCH_LOCKED" · "UNAUTHORIZED" · "SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { query } = require('../database');
const { withTransaction } = require('../utils/transaction');
const { verifyToken } = require('../middleware/verifyToken');
const { writeShopifyPrice, writeAmzPrice } = require('../utils/priceWrite');
const { pushAmzPrices } = require('../utils/amzPricePush');
const { loadStyles, amazonSizes, NOTE_SHOPIFY, NOTE_AMAZON } = require('../utils/shopifyAmazonMatch');
const shopify = require('../utils/shopify');
const logger = require('../utils/logger');

router.use(verifyToken);

const cents = (v) => Math.round(v * 100);

router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    const groupid = typeof body.groupid === 'string' ? body.groupid.trim() : '';
    const side = body.side;
    if (!groupid || (side !== 'shopify' && side !== 'amazon')) {
      return res.json({ return_code: 'MISSING_FIELDS', message: "groupid and side ('shopify' or 'amazon') are required" });
    }

    const [row] = await loadStyles({ query }, groupid);
    if (!row) return res.json({ return_code: 'NOT_FOUND', message: 'Not live on Shopify, or no size in stock at Amazon' });
    if (row.compare === 'same') return res.json({ return_code: 'ALREADY_MATCHED', message: 'Shopify and Amazon are already the same' });

    // changed_by = the logged-in operator, resolved server-side (CLAUDE.md) — never from the client.
    const changedBy = req.user.display_name;

    if (side === 'shopify') {
      const price = row.amazon_top;
      const written = await withTransaction((client) =>
        writeShopifyPrice(client, { groupid, price, reviewDays: null, note: NOTE_SHOPIFY, changedBy }));
      if (written.error) return res.json({ return_code: written.error, message: written.message });

      // Live push AFTER the commit, as pricing-apply: never throws, a failure never undoes the saved price (press again to retry).
      const pushed = await shopify.pushIfLive(groupid);
      const shopifyResult = pushed === null ? null
        : pushed.pushed ? { pushed: true } : { pushed: false, message: pushed.message || 'Shopify push failed — press again' };
      return res.json({ return_code: 'SUCCESS', groupid, side, price, warnings: written.warnings, shopify: shopifyResult });
    }

    // side === 'amazon'
    if (!row.amazon_single) {
      return res.json({ return_code: 'AMAZON_PRICES_DIFFER', message: "Amazon's sizes are at different prices — set Shopify instead, or price Amazon on its cards" });
    }
    if (row.shopify_price === null) return res.json({ return_code: 'NO_SHOPIFY_PRICE', message: "The Shopify price can't be read" });
    const price = row.shopify_price;
    const targets = (await amazonSizes({ query }, groupid)).filter((s) => s.price === null || cents(s.price) !== cents(price));

    const written = await withTransaction(async (client) => {
      const out = [];
      for (const s of targets) {
        const w = await writeAmzPrice(client, { code: s.code, price, reviewDays: null, note: NOTE_AMAZON, changedBy });
        if (w.error) throw Object.assign(new Error(w.message), { returnCode: w.error });
        out.push(w);
      }
      return out;
    }).catch((err) => {
      if (err.returnCode) return { error: err.returnCode, message: err.message };
      throw err;
    });
    if (written.error) return res.json({ return_code: written.error, message: written.message });
    const warnings = [...new Set(written.flatMap((w) => w.warnings))];

    // Sent straight after the commit, as amz-apply. A refused size stays pending; nothing is undone.
    let amazon;
    try {
      const p = await pushAmzPrices({ codes: targets.map((s) => s.code), who: changedBy });
      const sizeOf = (code) => code.split('-').pop();
      amazon = { sent: p.sent.length, failed: p.failed.map((f) => ({ size: sizeOf(f.code), message: f.message })), skipped: p.skipped };
    } catch (err) {
      logger.error('[pricing-vs-amazon-match] Amazon push failed:', err.message);
      amazon = { sent: 0, failed: [], skipped: 'Not sent to Amazon — press Send to Amazon to try again' };
    }
    return res.json({ return_code: 'SUCCESS', groupid, side, price, warnings, amazon });
  } catch (err) {
    logger.error('[pricing-vs-amazon-match] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to match the price' });
  }
});

module.exports = router;
