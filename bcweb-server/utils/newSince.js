/*
=======================================================================================================================================
Util: newSince  (THE copy of what NEW means — owner, 2026-12-06)
=======================================================================================================================================
Purpose: ONE meaning of NEW across BCWEB (owner, 2026-12-06: "I want to unite NEW … one system and one screen"). A size (code) is NEW
         for NEW_DAYS (90) from the day it CAME IN AT 0 STOCK — its first delivery ever, or a restock after it sold out ("same as
         restock"). A top-up while we still hold pairs is not new and doesn't restart the 90 days. Read by utils/processMap.js (New
         stuff on Daily, the New Additions screen and its BUY BOX cards), the Buy Box New cards and the Stock ladder (Range's step 1
         = the unsold new sizes held, exactly — owner, 2026-12-06: "NEW wins").

WAS: New stuff counted a size's FIRST-EVER Goods In only, so a size that sold out and came back was never new (that day 82 sizes),
         while Range's Arrived step counted it — the two screens disagreed. Range's step 1 now asks this rule (utils/stockLadder.js).

HOW "CAME IN AT 0" IS MEASURED — LIVE, COUNTED BACKWARDS FROM TODAY'S STOCK, nothing stored (owner, 2026-12-06: "go with the live
         count", chosen over a date stamped by Goods In). For each Goods In delivery day d in the window:
             stock just before d = held now − pairs booked in on or after d + net units sold on or after d
         0 or less = it came in at 0. NEW SINCE = the latest such day in the window; the size is new from then until day 90 of it.
         Only the last 90 days are read, and those are fully logged, so stock from before Goods In began (2024-12-31) can't upset it.
         A sale on the delivery day counts as after the delivery. Sales are every `sales` row, any channel, returns netting.
  Held now = local #FREE not deleted (any location, Amazon-bound included) + amzfeed.amztotal — the Stock ladder's figure.
  Known gaps (accepted): stock that moved outside Goods In inside the window (an Inventory adjust, a return put back, an Amazon loss)
         can tip a size either way. Checked against Range's live answer the day it was built: 116 of 125 agreed — 4 were day 90 exactly,
         the rest such moves. A result below 0 (pairs went missing) still reads as "came in at 0".
  Speed: ~0.2 s for every delivery in the window. The CTEs are MATERIALIZED on purpose: inlined into New stuff's big query, Postgres
         re-ran the walk per row (4 s against 0.07 s).

SOLD (THE sold rule for a new size — owner 2026-11-05 / 2026-11-19, kept from utils/processMap.js): net units on AMZ, SHP, CM3 or EBY
         since it came in at 0 > 0, OR units in an Amazon order still Pending. Once sold it is ticked off for its 90 days.

UNSOLD NEW belongs to NEW, never to Overstock (owner, 2026-12-06: "Overstock is something that is not new" — one home per size):
         readUnsoldNew() gives the codes the Stock ladder leaves off Overstocked. A new size that HAS sold is ticked off here, so if it
         was bought too deep Overstock judges it.

Exports:
NEW_DAYS (90), NEW_CHANNELS
isSoldSinceNew(net, pending) -> boolean                         THE sold rule (above) — utils/processMap.js → isNewSold calls it
readNew(query, today 'YYYY-MM-DD') -> Map code -> { days, sold }   every size new today (the Stock ladder)
readUnsoldNew(query, today 'YYYY-MM-DD') -> Map code -> days since it came in at 0   new and not sold yet (a Map, so .has() reads
                                                                as the set it was; the Buy Box New cards show the days)
NEW_SINCE_CTES(daysParam, todayExpr) -> SQL text of CTEs (append after a WITH … , list) ending in
         new_since(code, first_in date, bought int)   -- first_in = the NEW SINCE day; bought = pairs booked in from that day on
         daysParam = the placeholder for NEW_DAYS (e.g. '$1'); todayExpr = an SQL date for today (London).
         Uses the CTE names nd_days, nd_held, nd_walk, new_since — don't reuse them in the caller.
=======================================================================================================================================
*/

const NEW_DAYS = 90;
const NEW_CHANNELS = ['AMZ', 'SHP', 'CM3', 'EBY'];

// THE sold rule for a new size (header, SOLD).
const isSoldSinceNew = (net, pending) => (Number(net) || 0) > 0 || (Number(pending) || 0) > 0;

function NEW_SINCE_CTES(daysParam, todayExpr) {
  return `
  nd_days AS MATERIALIZED (   -- Goods In deliveries in the window, one row per size and day
    SELECT i.code, i.arrival_date AS d, SUM(GREATEST(i.quantity_added, 1))::int AS q
      FROM incoming_stock i
     WHERE i.code IS NOT NULL AND i.arrival_date >= ${todayExpr} - ${daysParam}::int
     GROUP BY i.code, i.arrival_date
  ),
  nd_held AS MATERIALIZED (   -- held now: local #FREE + Amazon total
    SELECT x.code, SUM(x.q)::int AS u FROM (
      SELECT l.code, l.qty AS q FROM localstock l
       WHERE l.ordernum = '#FREE' AND COALESCE(l.deleted, 0) = 0 AND l.qty > 0 AND l.code IN (SELECT code FROM nd_days)
      UNION ALL
      SELECT a.code, a.amztotal FROM amzfeed a WHERE COALESCE(a.amztotal, 0) > 0 AND a.code IN (SELECT code FROM nd_days)
    ) x GROUP BY x.code
  ),
  nd_walk AS MATERIALIZED (   -- stock just before each delivery day, counted back from today
    SELECT dd.code, dd.d,
           COALESCE(h.u, 0)
           - (SELECT SUM(d2.q) FROM nd_days d2 WHERE d2.code = dd.code AND d2.d >= dd.d)
           + (SELECT COALESCE(SUM(s.qty), 0) FROM sales s WHERE s.code = dd.code AND s.solddate >= dd.d) AS before
      FROM nd_days dd LEFT JOIN nd_held h ON h.code = dd.code
  ),
  new_since AS MATERIALIZED (   -- the latest day it came in at 0, and the pairs booked in from then on
    SELECT w.code, w.first_in,
           (SELECT SUM(d3.q) FROM nd_days d3 WHERE d3.code = w.code AND d3.d >= w.first_in)::int AS bought
      FROM (SELECT code, MAX(d) FILTER (WHERE before <= 0) AS first_in FROM nd_walk GROUP BY code) w
     WHERE w.first_in IS NOT NULL
  )`;
}

// EVERY NEW SIZE today, sold or not (THE sold rule): code -> { days, sold }. The Stock ladder reads it (steps 1 and 2).
async function readNew(query, today) {
  const r = await query(`
    WITH ${NEW_SINCE_CTES('$1', '$2::date')}
    SELECT n.code, ($2::date - n.first_in)::int AS days,
           (SELECT COALESCE(SUM(s.qty), 0) FROM sales s
             WHERE s.code = n.code AND s.solddate >= n.first_in AND s.channel = ANY($3::text[])) AS net,
           (SELECT COALESCE(SUM(p.qty), 0) FROM amz_pending_order p WHERE p.code = n.code) AS pending
      FROM new_since n`, [NEW_DAYS, today, NEW_CHANNELS]);
  return new Map(r.rows.map((x) => [x.code, { days: Number(x.days), sold: isSoldSinceNew(x.net, x.pending) }]));
}

// UNSOLD NEW (header): every size new today that hasn't sold since it came in at 0.
async function readUnsoldNew(query, today) {
  return new Map([...(await readNew(query, today))].filter(([, v]) => !v.sold).map(([code, v]) => [code, v.days]));
}

module.exports = { NEW_DAYS, NEW_CHANNELS, isSoldSinceNew, readNew, readUnsoldNew, NEW_SINCE_CTES };
