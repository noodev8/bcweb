/*
=======================================================================================================================================
Module: utils/goodsIn.js  (THE copy — booking ONE unit in: what Goods In writes)
=======================================================================================================================================
Claim the order line, put the unit on a shelf (localstock), record the arrival (incoming_stock), log it (bclog 'Goods In'), tick the
Birk Tracker. Moved out of routes/goods-in-book.js (its header has the why of each step) when AMZ Shipment's "Put all through Goods In"
needed the same booking (routes/amz-shipment-goods-in.js, owner 2026-12-14). Always inside the caller's withTransaction.

bookUnit(client, { sku, shelf, operator, scan, forAmazon })
  sku        { code, groupid, ean, supplier, brand } — the caller has already worked out what the shoe is
  shelf      where a LOCAL unit goes (already checked against `location`); ignored for an Amazon one
  scan       what was scanned, for the Birk Tracker's barcode match (optional)
  forAmazon  the unit is already in an Amazon box: it goes to C3-Amazon as 'amz' whatever line it claims (a local line, or none), so
             sending the box finds it there and takes it off
Returns { claim, amazon, target, incomingId, localstockId, birk } — claim is null when nothing was on order.
=======================================================================================================================================
*/

const crypto = require('crypto');
const { placed } = require('./orderStatus');
const { markArrivedFromGoodsIn } = require('./birkTracker');
const { AMZ_LOCATION, AMZ_ALLOCATED } = require('./amzShipment');
const logger = require('./logger');

async function bookUnit(client, { sku, shelf, operator, scan, forAmazon = false }) {
  // --- 3. CLAIM AN ORDER LINE. Amazon before local (of_scan2), oldest order first within each. FOR UPDATE so two operators
  // working the same delivery cannot claim the same unit. (ordernum, shopifysku) is the table's real primary key, so the row can
  // be updated — and later un-claimed by /goods-in-cancel — precisely.
  const claimRes = await client.query(`
    SELECT o.ordernum, o.shopifysku, o.ordertype, o.supplier, o.ponumber
    FROM orderstatus o
    WHERE UPPER(o.shopifysku) = UPPER($1)
      AND o.ordertype IN (2,3)
      AND COALESCE(o.arrived, 0) = 0
      AND ${placed('o')}
    ORDER BY CASE WHEN o.ordertype = 3 THEN 0 ELSE 1 END, o.orderdate ASC, o.ordernum ASC
    LIMIT 1
    FOR UPDATE
  `, [sku.code]);
  const claim = claimRes.rows[0] || null;

  if (claim) {
    await client.query(
      `UPDATE orderstatus
         SET arrived = 1, arriveddate = (now() AT TIME ZONE 'Europe/London')::date
       WHERE ordernum = $1 AND shopifysku = $2`,
      [claim.ordernum, claim.shopifysku]
    );
  }

  const amazon = forAmazon || (claim ? Number(claim.ordertype) === 3 : false);
  const target = amazon ? AMZ_LOCATION : shelf;
  const allocated = amazon ? AMZ_ALLOCATED : 'unallocated';

  // --- 4. PUT IT ON THE SHELF. One row, qty 1, matching how goods-in has always written localstock (one row per physical unit).
  // The legacy 'YYYYMMDD HH24:MI:SS' Europe/London stamp so a web-written row is indistinguishable from a PowerBuilder one.
  const stampRes = await client.query(`SELECT to_char(now() AT TIME ZONE 'Europe/London','YYYYMMDD HH24:MI:SS') AS stamp`);
  const stamp = stampRes.rows[0].stamp;
  const localstockId = `WEB-${crypto.randomUUID()}`;
  await client.query(`
    INSERT INTO localstock (id, updated, ordernum, location, groupid, code, supplier, qty, brand, deleted, assigned, pickorder, allocated)
    VALUES ($1, $2, '#FREE', $3, $4, $5, $6, 1, $7, 0, NULL, 100, $8)
  `, [localstockId, stamp, target, sku.groupid, sku.code, sku.supplier, sku.brand, allocated]);

  // --- 5. RECORD THE ARRIVAL. arrival_date is the London date cast in SQL — never a JS Date, which under BST would land a day
  // early (CLAUDE.md).
  const incRes = await client.query(`
    INSERT INTO incoming_stock (code, groupid, arrival_date, quantity_added, created_at, target, workstation)
    VALUES ($1, $2, (now() AT TIME ZONE 'Europe/London')::date, 1, now(), $3, $4)
    RETURNING id
  `, [sku.code, sku.groupid, target, operator]);

  // --- 6. LOG IT. Legacy phrasing, login name where the workstation tag used to go. bclog.id is a generated identity — never written.
  await client.query(`
    INSERT INTO bclog (workstation, section, log, date, time, created_at)
    VALUES ($1, 'Goods In', $2,
            (now() AT TIME ZONE 'Europe/London')::date,
            to_char(now() AT TIME ZONE 'Europe/London','HH24:MI'), now())
  `, [operator, `Goods In ${sku.code} to ${target}`]);

  // --- 7. BIRK TRACKER, always. Behind a savepoint so a failure here undoes only this step — see the header of routes/goods-in-book.js.
  let birk;
  await client.query('SAVEPOINT birk_tracker');
  try {
    birk = await markArrivedFromGoodsIn(client, {
      code: sku.code,
      eans: [...(scan ? [scan] : []), String(sku.ean || '').trim().replace(/B$/i, '')],
      isBirk: /^birkenstock$/i.test(String(sku.brand || '').trim()),
      who: operator,
    });
    await client.query('RELEASE SAVEPOINT birk_tracker');
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT birk_tracker');
    logger.error('[goods-in] birk tracker step failed:', err.message);
    birk = { marked: false, reason: 'ERROR', message: 'Could not update the Birk Tracker — mark this pair there by hand' };
  }

  return { claim, amazon, target, incomingId: Number(incRes.rows[0].id), localstockId, birk };
}

module.exports = { bookUnit };
