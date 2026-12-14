/*
=======================================================================================================================================
API Route: amz_shipment_goods_in
=======================================================================================================================================
Method: POST
Purpose: AMZ Shipment — "Put all through Goods In" (your box's ⋯ menu): every shoe scanned into the box being filled is booked in, for a
         delivery that was boxed without a Goods In scan (owner, 2026-12-14: "put all currently scanned items through goods in as
         arrived"). Works for a Royal Mail box too, which is never stored, so Mark arrived (amz-shipment-box-arrived) can't reach it.

         THE SAME BOOKING AS A SCAN ON GOODS IN, per unit (utils/goodsIn.js → bookUnit): order line marked arrived, unit on C3-Amazon,
         arrival recorded, logged. The unit goes on the shelf because the box hasn't gone yet — sending it takes it off again.

         ONLY WHAT ISN'T IN ALREADY. Goods In puts the Amazon units it books into this same box, so a box is often a mix. Per code:
         to book = units in the box − units on C3-Amazon that no stored box has a claim on. So a second press books nothing, and one
         after more scans books only the new ones. A box being refilled (Unpack) is left out of the stored boxes: its shoes are the ones
         in this box. Another user's unpacked box lives in their browser and can't be seen here; the same code in both can come out as
         already in — the count on screen says so.

         Nothing on order is not an error, as on Goods In: the unit is booked in and its code comes back in `notOnOrder`.
=======================================================================================================================================
Request Payload:
{ "lines": [ { "code": "4921-ANTON-BLACK-44", "qty": 2 } ], "refillBox": null }   // refillBox = the stored box being refilled, if any

Success Response:
{ "return_code": "SUCCESS", "booked": 8, "alreadyIn": 0, "notOnOrder": [ { "code": "924-EMMY-CHESNUT-37", "qty": 1 } ],
  "birkProblems": [] }        // Birk Tracker messages for the screen; the units WERE booked in
=======================================================================================================================================
Return Codes:
"SUCCESS" · "MISSING_FIELDS" · "NOT_FOUND" (a code isn't in skumap; nothing booked) · "UNAUTHORIZED" · "SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { withTransaction } = require('../utils/transaction');
const { verifyToken } = require('../middleware/verifyToken');
const { cleanLines, AMZ_LOCATION, AMZ_ALLOCATED } = require('../utils/amzShipment');
const { bookUnit } = require('../utils/goodsIn');
const logger = require('../utils/logger');
const { forgetStockLadder } = require('../utils/stockLadder');

router.use(verifyToken);

router.post('/', async (req, res) => {
  try {
    const qtyByCode = cleanLines(req.body?.lines);
    const refillBox = req.body?.refillBox ?? null;
    if (!qtyByCode || qtyByCode.size === 0 || (refillBox !== null && !Number.isInteger(refillBox))) {
      return res.json({ return_code: 'MISSING_FIELDS', message: 'The box has no shoes to put through Goods In' });
    }
    const operator = req.user.display_name;

    const outcome = await withTransaction(async (client) => {
      // One at a time, so a double press waits and then finds the units already in.
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('amzshipment:goods-in'))`);

      // What each shoe is, and how many of it are on C3-Amazon with no stored box to go in.
      const products = (await client.query(
        `SELECT w.code AS wanted, w.qty, m.code, m.groupid, m.ean, s.supplier, s.brand,
                GREATEST(0, COALESCE(sh.units, 0) - COALESCE(bx.units, 0))::int AS spare
           FROM unnest($1::text[], $2::int[]) AS w(code, qty)
           LEFT JOIN LATERAL (SELECT k.code, k.groupid, k.ean FROM skumap k WHERE k.code = w.code
                               ORDER BY COALESCE(k.deleted, 0) ASC LIMIT 1) m ON true
           LEFT JOIN skusummary s ON s.groupid = m.groupid
           LEFT JOIN LATERAL (SELECT SUM(l.qty) AS units FROM localstock l
                               WHERE l.code = w.code AND l.location = $3 AND l.allocated = $4 AND l.ordernum = '#FREE'
                                 AND COALESCE(l.deleted, 0) = 0 AND l.qty > 0) sh ON true
           LEFT JOIN LATERAL (SELECT SUM(a.qty) AS units FROM amzshipment a
                               WHERE a.code = w.code AND a.box IS DISTINCT FROM $5::int) bx ON true
          ORDER BY w.code`,
        [[...qtyByCode.keys()], [...qtyByCode.values()], AMZ_LOCATION, AMZ_ALLOCATED, refillBox]
      )).rows;
      const unknown = products.find((p) => !p.code);
      if (unknown) return { unknown: unknown.wanted };

      let booked = 0;
      let alreadyIn = 0;
      const notOnOrder = new Map();
      const birkProblems = new Set();
      for (const sku of products) {
        const inAlready = Math.min(sku.qty, sku.spare);
        alreadyIn += inAlready;
        // One unit at a time, as Goods In does: each claims its own order line. A box is a couple of dozen shoes at most.
        for (let i = inAlready; i < sku.qty; i += 1) {
          const { claim, birk } = await bookUnit(client, { sku, shelf: AMZ_LOCATION, operator, forAmazon: true });
          booked += 1;
          if (!claim) notOnOrder.set(sku.code, (notOnOrder.get(sku.code) || 0) + 1);
          if (birk && !birk.marked) birkProblems.add(birk.message);
        }
      }
      return { booked, alreadyIn, notOnOrder: [...notOnOrder].map(([code, qty]) => ({ code, qty })), birkProblems: [...birkProblems] };
    });

    if (outcome.unknown) {
      return res.json({ return_code: 'NOT_FOUND', message: `${outcome.unknown} isn't a product we know, so nothing was put through Goods In` });
    }
    if (outcome.booked > 0) forgetStockLadder();
    return res.json({ return_code: 'SUCCESS', ...outcome });
  } catch (err) {
    logger.error('[amz-shipment-goods-in] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to put the box through Goods In; nothing was booked' });
  }
});

module.exports = router;
