/*
=======================================================================================================================================
API Route: amz_shipment_ship
=======================================================================================================================================
Method: POST
Purpose: AMZ Shipment's "Mark shipped" — the boxes have gone to Amazon, so clear the WHOLE shipment (owner, 2026-10-01). One transaction:

  1. ARCHIVE  every amzshipment row is copied to amzshipment_archive under ONE new shipment id (MAX(id) + 1). That is the legacy
              layout: the archive's `id` is the shipment number, shared by every row of that shipment (161 = 2026-08-19, 162 =
              2026-09-08), and created_at defaults to now(). Inventory's `transit` bucket reads this table (routes/inv-stock.js), so
              the units stay counted for the day or two before Amazon books them into amztotal.
  2. STOCK    the boxed units come off the C3-Amazon shelf. Boxing never touched localstock — the units sit there as ordernum '#FREE',
              allocated 'amz' until the shipment goes (see the `boxed` note in routes/inv-stock.js) — so this is where they leave the
              building. Per code, oldest row first, never more than were boxed. SOFT delete (deleted = 1 + legacy stamp), the same as
              inv-adjust and locations-empty, so a mistake is recoverable until the order sync's housekeeping purges deleted rows.
              A row bigger than what's left to take is decremented instead (live rows are all qty 1, but the table allows more).
  3. CLEAR    amzshipment is emptied — the screen goes back to an empty Box 1.

SHORTFALL IS REPORTED, NOT BLOCKED. A code can be boxed with fewer units on C3-Amazon than in the box (moved there under another location,
or a box packed before the stock was booked in). The archive still records what was SHIPPED — the box is the truth about what went —
and the response lists each code where the shelf came up short, so someone can check the stock. Blocking would strand a shipment
that has already physically left. Spare shelf units that were NOT boxed are left alone.

STALE-SCREEN GUARD: the client sends the box and unit counts it showed when the operator confirmed. The legacy app can still pack into
the same table, so if the stored shipment no longer matches, nothing is written and STALE comes back — you never ship boxes you
didn't see. The table is locked (EXCLUSIVE) for the transaction, so two clicks can't both archive the same rows.

WHAT IS SHIPPED IS THE STORED SHIPMENT. Every scan, −, box delete and measurement is saved as it happens (amz-shipment-line / -dims /
-box-delete, 2026-10-06), so the stored shipment is what the screen shows; the counts sent are the screen's packed boxes and units.
=======================================================================================================================================
Request Payload:
{ "boxes": 20, "units": 212 }        // what the operator saw; must match the stored shipment

Success Response:
{
  "return_code": "SUCCESS",
  "shipmentId": 163,
  "boxes": 20, "lines": 131, "units": 212,
  "stockRemoved": 209,                // units taken off C3-Amazon
  "shortfall": [ { "code": "NICE-BLACK2-41", "boxed": 1, "removed": 0 } ]
}
=======================================================================================================================================
Return Codes:
"SUCCESS"
"MISSING_FIELDS"
"NOTHING_TO_SHIP"    — amzshipment is empty
"STALE"              — the stored shipment changed since the screen loaded; reload and look again
"UNAUTHORIZED"
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { withTransaction } = require('../utils/transaction');
const { verifyToken } = require('../middleware/verifyToken');
const { takeOffShelf, nextShipmentId, AMZ_LOCATION } = require('../utils/amzShipment');
const logger = require('../utils/logger');

router.use(verifyToken);

router.post('/', async (req, res) => {
  try {
    const seenBoxes = Number(req.body?.boxes);
    const seenUnits = Number(req.body?.units);
    if (!Number.isInteger(seenBoxes) || !Number.isInteger(seenUnits)) {
      return res.json({ return_code: 'MISSING_FIELDS', message: 'boxes and units (as shown on screen) are required' });
    }

    const outcome = await withTransaction(async (client) => {
      // Serialise with any other writer of amzshipment (a second click, the legacy app packing) until commit.
      await client.query('LOCK TABLE amzshipment IN EXCLUSIVE MODE');

      const now = (await client.query(
        `SELECT COUNT(DISTINCT box) AS boxes, COUNT(*) AS lines, COALESCE(SUM(qty), 0) AS units FROM amzshipment`
      )).rows[0];
      const boxes = Number(now.boxes);
      const lines = Number(now.lines);
      const units = Number(now.units);

      if (lines === 0) return { code: 'NOTHING_TO_SHIP' };
      if (boxes !== seenBoxes || units !== seenUnits) return { code: 'STALE', boxes, units };

      // 1. ARCHIVE under one new shipment id.
      const shipmentId = await nextShipmentId(client);
      await client.query(
        `INSERT INTO amzshipment_archive (id, box, supplier, code, sku, fnsku, qty, weight, length, height, width)
         SELECT $1, box, supplier, code, sku, fnsku, qty, weight, length, height, width FROM amzshipment`,
        [shipmentId]
      );

      // 2. STOCK (utils/amzShipment.js → takeOffShelf).
      const boxedByCode = (await client.query(
        `SELECT code, SUM(qty) AS boxed FROM amzshipment GROUP BY code ORDER BY code`
      )).rows;
      const takenByCode = await takeOffShelf(client, new Map(boxedByCode.map((r) => [r.code, Number(r.boxed)])));
      const shortfall = boxedByCode
        .map((r) => ({ code: r.code, boxed: Number(r.boxed), removed: takenByCode.get(r.code) || 0 }))
        .filter((r) => r.removed < r.boxed);
      const stockRemoved = [...takenByCode.values()].reduce((n, v) => n + v, 0);

      // 3. CLEAR.
      await client.query('DELETE FROM amzshipment');

      return { code: 'SUCCESS', shipmentId, boxes, lines, units, stockRemoved, shortfall };
    });

    if (outcome.code === 'NOTHING_TO_SHIP') {
      return res.json({ return_code: 'NOTHING_TO_SHIP', message: 'There are no packed boxes to ship' });
    }
    if (outcome.code === 'STALE') {
      return res.json({
        return_code: 'STALE',
        message: `The stored shipment has changed (now ${outcome.boxes} boxes, ${outcome.units} units) — reload and check before shipping`,
      });
    }

    logger.info(`[amz-shipment-ship] shipment ${outcome.shipmentId}: ${outcome.boxes} boxes, ${outcome.units} units, `
      + `${outcome.stockRemoved} off ${AMZ_LOCATION}, ${outcome.shortfall.length} short — by ${req.user.display_name}`);

    // The boxes have gone: Do shipment's booked shipment stops freezing them (utils/amzInbound.js). Amazon isn't told (no such call);
    // the DPD tracking still goes in Seller Central.
    require('../utils/amzInbound').clearBooked();

    const { shipmentId, boxes, lines, units, stockRemoved, shortfall } = outcome;
    return res.json({ return_code: 'SUCCESS', shipmentId, boxes, lines, units, stockRemoved, shortfall });
  } catch (err) {
    logger.error('[amz-shipment-ship] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to mark the shipment as shipped' });
  }
});

module.exports = router;
