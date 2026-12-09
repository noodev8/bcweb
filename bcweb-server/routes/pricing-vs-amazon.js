/*
=======================================================================================================================================
API Route: pricing_vs_amazon
=======================================================================================================================================
Method: GET
Purpose: The Shopify vs Amazon screen (/pricing/vs-amazon — rebuilt 2026-12-09, owner). One row per style live on Shopify with a size
         in stock at Amazon: the Shopify style price, Amazon's in-stock sizes with their prices, and whether Shopify is higher, lower or
         the same as Amazon's DEAREST in-stock size. Every rule is in utils/shopifyAmazonMatch.js (THE copy) — this only serves it.
         Read only; the match buttons write through POST /pricing-vs-amazon-match.
=======================================================================================================================================
Request Query Params: none

Success Response:
{
  "return_code": "SUCCESS",
  "rows": [
    {
      "groupid": "FLE030-IVES-RED", "title": "…", "segment": "IVES", "supplier": "…", "codes": "<size codes + Amazon SKUs>",
      "shopify_price": 37.79,            // the style price; null when it can't be read (junk VARCHAR)
      "amazon_top": 40.99,               // Amazon's dearest in-stock size
      "amazon_single": false,            // true = every in-stock Amazon size is at one price (then "Set Amazon to" is offered)
      "compare": "lower",                // 'higher' | 'lower' | 'same' | null — Shopify against amazon_top, to the penny
      "shp_30d": 0, "amz_30d": 3,        // units sold, last 30 days
      "sizes": [ { "code": "FLE030-IVES-RED-38", "size": "38", "price": 40.99, "live": 2 } ]   // in-stock Amazon sizes only
    }
  ]
}
=======================================================================================================================================
Return Codes:
"SUCCESS"
"UNAUTHORIZED"
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { query } = require('../database');
const { verifyToken } = require('../middleware/verifyToken');
const { loadStyles } = require('../utils/shopifyAmazonMatch');
const logger = require('../utils/logger');

router.use(verifyToken);

router.get('/', async (req, res) => {
  try {
    const rows = await loadStyles({ query });
    return res.json({ return_code: 'SUCCESS', rows });
  } catch (err) {
    logger.error('[pricing-vs-amazon] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to load Shopify vs Amazon' });
  }
});

module.exports = router;
