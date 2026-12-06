/*
=======================================================================================================================================
API Route: overstock_list
=======================================================================================================================================
Method: GET
Purpose: THE OVERSTOCK LIST (owner, 2026-12-06: the two-door page "Amazon price cards | Shopify price cards" confused him — "What is my
         intention in pressing overstock? To be aware of what I have bought too much of and possibly reprice downwards"). Every SKU
         carrying the Overstocked label today — ANY brand, any channel, nothing left out — one row each, with what it is, why, and its
         two prices, so the screen (/analytics/overstock) shows the over-buy first and prices second.
         WHO and the FIGURES are the Stock ladder's (utils/stockLadder.js — THE copy of Overstocked, decisions 9–14 in
         docs/overstock/PLAN.md): its latest Goods In delivery, day 30–89, won't be gone by day 90; never a new size not sold yet.
         This route only adds the style's name / picture / prices and where each price opens.

         READ-ONLY. Requires auth.
=======================================================================================================================================
Request Payload: none (GET)

Success Response:
{
  "return_code": "SUCCESS",
  "today": "2026-12-06",
  "over": 33, "judged": 163,                      // THE HEADLINE (Daily's Overstock %) = over ÷ judged — the same figures as Daily
  "rows": [
    {
      "code": "0034703-MILANO-37", "groupid": "0034703-MILANO", "size": "37",
      "title": "…", "brand": "Birkenstock", "imagename": "….jpg",
      "in_on": "2026-09-17", "in_days": 80,         // its latest Goods In delivery and days since
      "bought": 5,                                  // pairs in that delivery
      "sold_since": 0,                              // net units sold since that delivery, any channel
      "held": 7, "held_here": 5, "held_amz": 2,     // every pair we own now (local #FREE + everything Amazon holds)
      "over": 5,                                    // that delivery's pairs that won't be gone by day 90
      "why": "unsold",                              // 'unsold' (no sale since the delivery) | 'selling' (selling too slowly)
      "shp_live": true, "shp_price": 59.95,         // the STYLE's Shopify price (Shopify prices per style)
      "shp_card": true,                             // the style is on the Shopify overstock cards (live on Shopify with shop stock)
      "on_amz": true, "amz_price": 54.99,           // this size's current Amazon price (a change since the last import beats the feed)
      "amz_card": true                              // on the Amazon overstock cards (live at FBA, not Birkenstock — utils/stockLadderList.js)
    }
  ]
}
ORDER: most pairs over first; then style, then size.
=======================================================================================================================================
Return Codes:
"SUCCESS"
"UNAUTHORIZED"
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/verifyToken');
const { query } = require('../database');
const { readStockLadder } = require('../utils/stockLadder');
const { AMZ_NOW_CTES } = require('../utils/amzNow');
const { safeNumeric } = require('../utils/sql');
const logger = require('../utils/logger');

router.use(verifyToken);

const money = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const sizeNum = (code) => { const s = code.slice(code.lastIndexOf('-') + 1); return /^[0-9]+([.][0-9]+)?$/.test(s) ? Number(s) : Infinity; };

router.get('/', async (req, res) => {
  try {
    const { today, skus, over_judged: judged } = await readStockLadder();
    const over = skus.filter((s) => s.overstocked);
    const codes = over.map((s) => s.code);
    const info = codes.length ? (await query(`
      WITH ${AMZ_NOW_CTES},
      c AS (SELECT m.code, m.groupid FROM skumap m WHERE m.code = ANY($1::text[])),
      loc AS (SELECT l.code, SUM(l.qty)::int AS qty FROM localstock l
               WHERE l.code IN (SELECT code FROM c) AND l.ordernum = '#FREE' AND COALESCE(l.deleted, 0) = 0 AND l.qty > 0 GROUP BY l.code),
      -- the style's shop stock, any size — what puts a style on the Shopify cards (routes/pricing-all-list.js)
      sloc AS (SELECT l.groupid, SUM(l.qty)::int AS qty FROM localstock l
                WHERE l.groupid IN (SELECT groupid FROM c) AND l.ordernum = '#FREE' AND COALESCE(l.deleted, 0) = 0 AND l.qty > 0 GROUP BY l.groupid)
      SELECT c.code, c.groupid, SUBSTRING(c.code FROM '[^-]*$') AS size, t.shopifytitle AS title, NULLIF(TRIM(ss.brand), '') AS brand,
             ss.imagename, COALESCE(loc.qty, 0) AS held_here, COALESCE(a.amztotal, 0) AS held_amz,
             (COALESCE(ss.shopify, 0) = 1) AS shp_live, ${safeNumeric('ss.shopifyprice')} AS shp_price,
             (COALESCE(ss.shopify, 0) = 1 AND COALESCE(sloc.qty, 0) > 0) AS shp_card,
             (a.code IS NOT NULL) AS on_amz, COALESCE(an.price, ${safeNumeric('a.amzprice')}) AS amz_price,
             (COALESCE(a.amzlive, 0) > 0 AND COALESCE(ss.brand, '') NOT ILIKE 'birk%') AS amz_card
        FROM c
        LEFT JOIN skusummary ss ON ss.groupid = c.groupid
        LEFT JOIN title t       ON t.groupid  = c.groupid
        LEFT JOIN amzfeed a     ON a.code     = c.code
        LEFT JOIN amz_now an    ON an.code    = c.code
        LEFT JOIN loc           ON loc.code   = c.code
        LEFT JOIN sloc          ON sloc.groupid = c.groupid`, [codes])).rows : [];
    const byCode = new Map(info.map((r) => [r.code, r]));

    const rows = over.map((s) => {
      const r = byCode.get(s.code) || {};
      return {
        code: s.code, groupid: r.groupid || s.groupid, size: r.size || s.code.slice(s.code.lastIndexOf('-') + 1),
        title: r.title || null, brand: r.brand || null, imagename: r.imagename || null,
        in_on: s.delivered_on, in_days: s.delivered_days, bought: s.delivered, sold_since: s.sold_since,
        held: s.units, held_here: Number(r.held_here) || 0, held_amz: Number(r.held_amz) || 0,
        over: s.over, why: s.over_why,
        shp_live: r.shp_live === true, shp_price: money(r.shp_price), shp_card: r.shp_card === true,
        on_amz: r.on_amz === true, amz_price: money(r.amz_price), amz_card: r.amz_card === true,
      };
    });
    rows.sort((a, b) => (b.over - a.over) || a.groupid.localeCompare(b.groupid) || (sizeNum(a.code) - sizeNum(b.code)));

    return res.json({ return_code: 'SUCCESS', today, over: over.reduce((n, s) => n + s.over, 0), judged, rows });
  } catch (err) {
    logger.error('[overstock-list] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Could not load the overstock list' });
  }
});

module.exports = router;
