/*
=======================================================================================================================================
API Route: amazon_order_list
=======================================================================================================================================
Method: GET
Purpose: Landing screen for the Amazon Order module — every managed Amazon SKU (one row per size, an amzfeed row) with its Amazon
         profit, read from columns already maintained elsewhere rather than recomputed here:
           - unit_profit = skumap.amzprofit — the per-unit profit of the SKU's LAST Amazon sale (utils/amzImportApply.js ->
             projectDerivedToSkumap, run by every Update Orders). STICKY: a SKU with no recent sale keeps its last-seen figure
             rather than going blank/zero. A size never booked yet whose only sale is a PENDING Amazon order takes that order's
             ESTIMATE instead (amz_pending_order.est_profit per unit, at the size's current price — the Sales screen's rule; owner
             2026-11-16), replaced by the real figure on the run after Amazon confirms it.
           - units_30d   = amzfeed.amzsold - amzfeed.amzreturn, floored at 0 — NET of returns. Both are the same FIXED 30-day
             window (decision O2 / utils/amzImportApply.js projectDerivedToAmzfeed, one windowed CTE), so subtracting them is a
             like-for-like net-sold figure, kept comparable across SKUs by never varying with the uploaded report's date range.
           - units_7d    = amzfeed.amzsold7 — the same fixed-window idea, 7 days, but GROSS: amzfeed carries no matching 7-day
             returns figure (amzreturn is 30-day only), so there is nothing to net it against. Still useful as the trend read
             against units_30d (a SKU selling half its 30d total in the last 7 is accelerating; one selling none has gone quiet).
           - profit_30d  = unit_profit * units_30d — the two multiplied together, i.e. "what this SKU actually made in 30 days" at
             its last-seen per-unit rate, on the NET-of-returns unit count. Null when unit_profit is unknown (never fabricated as 0).
         There is deliberately no re-aggregation of the `sales` table here — those two source columns are already the platform's
         numbers for "how much" and "per unit", kept in step by the Update Amazon import job.

         Also carries FBA stock: fba_total = amzfeed.amztotal (live + inbound) PLUS the C3-Amazon staged units (see local_stock
         below) PLUS not-yet-arrived Amazon orderstatus lines (ordertype=3, arrived=0 — TO PLACE and ON ORDER both count; same
         predicate routes/inv-styles.js uses for its own "onOrder", CTE `ord` here) PLUS pending picks (pick_pending, below).
         Without this, Rate Order (applyCoverage, bcweb-web/src/app/amazon-order/page.tsx) reads a queued-but-not-yet-received line
         as still-needed and can suggest ordering it again (owner, 2026-08-13 — "otherwise we may double order"). fba_live =
         amzfeed.amzlive (sellable now, unaffected by staging or on-order). Real integers, no safeNumeric needed.

         pick_pending = units flagged allocated='amz' but still on a normal shelf — what the /pick Amazon tab is showing for this
         SKU right now (utils/pick.js -> modeFilter('amazon'), the same predicate, so the two can never drift). These are units
         POST /amz-pick-allocate committed to FBA on this screen and nobody has gathered yet. They are counted in fba_total and
         taken OUT of local_stock for the one reason the on-order units were: without it the next rate fill sees the same shelf
         stock it already spent and plans the identical pick a second time. The field itself exists so a row can SAY why its local
         stock dropped rather than the number just quietly going down.

         Also carries three identifiers: barcode = skumap.ean with the legacy trailing 'B' stripped (CLAUDE.md — that suffix is an
         Excel guard for internal spreadsheets, not part of the barcode; same regexp_replace as order-status-find.js), amz_sku =
         amzfeed.sku (the Amazon Seller SKU — same field amz-drill.js reads, kept consistent with it rather than skumap.sku),
         supplier = skumap.supplier, brand = skusummary.brand. Both travel: supplier is what the order line is actually placed
         against (addOrderLine on the web side sends it), brand is what the operator reads on screen — the detail row shows brand
         because "who we buy it from" is rarely the question at the point of ordering, "what make is it" is (owner, 2026-08-27).

         local_stock = current sellable localstock (CLAUDE.md: WHERE ordernum='#FREE' AND COALESCE(deleted,0)=0 AND qty>0), summed
         per code — NEVER skusummary.stockvariants/variants (stale, per the same landmine). EXCLUDES location='C3-Amazon': that is
         stock already picked and staged for Amazon (allocated='amz', verified 100% on live rows) sitting in localstock only until
         DPD collects it — the same landmine routes/inv-styles.js documents for its own Total. It is folded into fba_total instead
         (owner, 2026-08-07): it is no longer "on the local shelf", it is Amazon-bound stock in transit. EXCLUDES allocated='amz'
         anywhere else too, for the same reason one step earlier in the journey — see pick_pending above.

         cost = skusummary.cost (CLAUDE.md: order cost is ALWAYS skusummary.cost via safeNumeric, never skumap.cost — blank/
         placeholder on many rows). Used by the web page to total up what the on-screen proposed Order would cost to buy in.

         last_sold = MAX(sales.solddate) WHERE channel='AMZ' AND qty>0, same shape as routes/amz-losers.js's own `ls` CTE. Exists
         because unit_profit (skumap.amzprofit) is STICKY — it can be a year+ old and still pass Warm's £3 test — so
         the web page's optional "Sold in 6mo" toggle uses this to tell a genuinely recent sale apart from a stale one. Null when
         the SKU has never sold on Amazon.

         `to_place` (a single object beside `rows`, not per row) is the screen-level "you have queued orders nobody has placed yet"
         figure: Amazon orderstatus lines (ordertype=3, arrived=0) still sitting at orderdate='' — chosen here, but never turned into
         an actual supplier order on Order Status. Confirm Basket writes exactly those rows and then this screen says nothing more
         about them, so they can sit for weeks unnoticed while `ord` quietly counts them as incoming stock (owner, 2026-09-09). It is
         deliberately its OWN aggregate over orderstatus rather than a sum of the row set: a queued line whose SKU has since left
         amzfeed would be invisible in `rows`, and the one thing this figure must never do is under-report. `oldest_days` is the age
         of the longest-waiting line, which is what makes it worth acting on rather than just true.

         warm_price = the lowest Amazon price at which this size's NEXT sale would count as Warm (utils/amzProfit.js → priceForProfit,
         the inverse of the formula the sale rows — and so skumap.amzprofit — are booked with), for Amazon Order's SIMMER preset (owner,
         2026-10-21): the "£3 price" a thin-margin size is pushed towards. Aimed at £3.01, not £3.00, because Warm is unit_profit OVER
         £3 and the booked profit is rounded to the penny — a sale at exactly the £3.00 price books "3.00" and stays Simmer. On today's
         cost and FBA fee, so it moves when they do. Null when the cost is unknown, and on off_amazon rows (no fee, nothing to price).

         `hot_bar` / `warm_min_unit_profit` are the page's Hot | Warm bars (utils/portfolio.js, owner 2026-10-12). Hot is the top
         20% of sizes that sold in 30 days by profit_30d, so its £ line is computed here, over EVERY row, from the same rounded
         profit_30d the page tests — the page never ranks a filtered subset. Warm's £3 is a fixed floor, sent so the page holds no
         copy of it.

         `on_order` is the other half of the same question: Amazon lines (ordertype=3, arrived=0) that HAVE been placed with a
         supplier and have not turned up yet. Together with `to_place` it drives the dismissible "there are Amazon orders in Order
         Status" banner (owner, 2026-09-17) — before buying again, the operator should know what is already queued or on its way.
         Same scan, same aggregate, just the placed side of utils/orderStatus.js.

         `supplier_stock` (owner, 2026-12-11) — how fresh each supplier's stock list is (utils/supplierStock.js → stockChecks): the
         Rieker PDF's date, the day + time Strive's website was last read. Shown beside the supplier's name, because Can't get on
         those suppliers' sizes is only as good as the last load.

         `supplier_orders` (owner, 2026-12-04 — "a simple way to choose a supplier and know if it has already been ordered recently")
         is the same question asked PER SUPPLIER, for the page's supplier picker (last ordered, as days ago) and the open-orders
         line beside the supplier's name. One entry per orderstatus.supplier (the name the line
         was placed against — it matches skumap.supplier, which is what the page filters rows by):
           - last_placed / last_units — the newest day an AMAZON order (ordertype 3) with that supplier was placed, and how many
             units went that day (last_days = days ago, so the page reads no clock). Reads orderstatus AND
             orderstatus_archive, because an arrived order is archived out of the live table and "ordered recently" must not
             forget it the moment it lands. Placed day = utils/orderStatus.js → placedDate.
           - to_place / to_place_oldest_days / on_order — the live table only, Amazon only: `to_place` and `on_order` above, split
             by supplier (the page sums them for "All suppliers", so the two can't disagree).
         Order history only goes back to 2026-11-02 (when this screen started writing lines), so "no order on record" is honest.

         Order and Pick QUANTITIES have no server field — they are a session-only scratchpad the web page keeps in browser state,
         not persisted. What IS persisted is what the operator CONFIRMS: an Order becomes orderstatus rows (visible here through
         `ord`), a Pick becomes flagged shelf rows (visible here through pick_pending).

         no_supply = "Can't get it" (utils/noSupply.js) — PER SIZE since 2026-11-13: the size's no_supply_size row, the one store
         (this screen marks sizes; a style marked whole on Shopify Order or Seasons is a row on every size). Not a channel fact (one
         supplier), so the same rows keep the size off Shopify Order too. It only stops the
         SUPPLIER side: the page hides a marked size only when it has no local stock to pick either ("we can get them because we have
         them" — owner, 2026-09-27), and the rate fill leaves such a row's Order half empty while still filling its Pick.
         `no_supply_default_until` names the day "Can't get it" would park a size to today (three months out).

         NO server-side search/limit (unlike the pricing lists' listLimit cap): the candidate set is ~520 rows (every amzfeed SKU), so — like
         inv-styles — the whole list ships once and the Include / Does-not-contain search on the web page narrows it CLIENT-SIDE with
         no round-trip. A safety cap would only get in the way of "search everything".

         `off_amazon` (owner, 2026-10-16) — styles we STOCK that aren't on Amazon, so a search for one finds it instead of coming up
         empty. The case that asked for it: L7514-15 wasn't listed when it was created (poor Amazon ranking), later showed up as a
         candidate, and the operator came here to pick it and found nothing. Same row shape as `rows`, but a SEPARATE array, so
         nothing that reads `rows` (the Hot line, Can't get's counts, the ~520 list) sees them; the page shows them only under a
         search. One row per skumap size with no amzfeed row, for any style with stock in one of those sizes (shelf, flagged for
         Amazon, staged at C3-Amazon or on an Amazon order — 2026-12-16, a first FBA trip hid the style) — 0-stock sizes of
         that style come too, because Order is open on them (owner: "leave it to the operator if they want to order a potential high
         ranking winner"). Pick is open as well: a pick needs only shelf stock, and the FNSKU it lacks is checked at Pack
         (amz-shipment-pack.js → NO_SKU), by which time the listing is normally there. Birkenstock is left out — never on Amazon.
         A size of a style that IS on Amazon but is missing one size counts too: that is the same "make the file" job.
         Amazon-only figures (price, sales, profit, FBA live, Amazon SKU, floor) are null/0 — nothing to read them from.

         AMAZON RANK (owner, 2026-11-27: "Our order screen should not only rank by sales but indicate a solid ranking of something we
         have no stock of, but Rieker have") — `amz_rank` on each listed row: the size's Fashion rank today (amz_rank_now, read for
         every listing by the hourly Buy Box read — utils/amzRank.js); 0 = Amazon gave none, null = not read. `rank_solid` /
         `rank_urgent` are the bands (200k / 100k). The page flags a size in band with no stock and no Can't get. Off-Amazon rows: null.

         SUPPLIER STOCK (owner, 2026-11-27: "saves us looking them up manually before knowing if we can order them") arrives as
         Can't get itself: loading the Rieker list marks / releases our Rieker / Remonte sizes (utils/supplierStock.js →
         applyCantGet), so this route needs nothing of its own — a list-set mark reads like any other, marked_by 'Rieker list'.

Schema landmines respected: skumap.amzprofit is a junk-prone VARCHAR (2dp string) -> safeNumeric. amzfeed.amzsold is a real integer.
THE OVERSTOCK TAG (owner, 2026-11-30 — docs/overstock/PLAN.md decision 8): each row's `overstocked` = the Stock ladder's label
today (utils/stockLadder.js → overstockedCodes, remembered 15 minutes), so a size the order wants that is also overstocked is seen
(X9165-00-38: Amazon Order's 30-day pace wants it, the ladder's 12-month pace says over). Display only — it changes no
suggestion and no calculation (owner: "don't change the calculation yet").

amzfeed is FBA-only, READ ONLY. Size = the code's suffix after the last '-' (not RIGHT(code,2), which reads '.5' on a half size). Human name from title.shopifytitle. Requires auth.
=======================================================================================================================================
Request Query Params: none (GET)

Success Response:
{
  "return_code": "SUCCESS",
  "count": 522,
  "no_supply_default_until": "2026-12-27",                                   // what "Can't get it" would set today
  "to_place": { "units": 14, "skus": 6, "suppliers": 2, "oldest_days": 9 },   // Amazon lines queued here but not yet placed
  "on_order": { "units": 20, "skus": 11 },                                    // Amazon lines placed with a supplier, not yet arrived
  "supplier_orders": [ { "supplier": "Rieker", "last_placed": "2026-12-01", "last_days": 3, "last_units": 14,
                         "to_place": 3, "to_place_oldest_days": 2, "on_order": 12 } ],   // per supplier — see the header
  "supplier_stock": [ { "supplier": "Strive", "kind": "site", "list_date": "2026-12-11", "days": 0, "time": "16:48" } ],   // see the header
  "hot_bar": 15.36,                         // Hot = profit_30d >= this among sizes sold in 30d (top 20%); null if nothing sold
  "warm_min_unit_profit": 3,                // Warm = not Hot, unit_profit > this, sold on Amazon in 6 months
  "rank_solid": 200000, "rank_urgent": 100000,   // the Ranked flag's bands (utils/amzRank.js)
  "rows": [
    { "code": "...-38", "groupid": "...", "size": "38", "title": "...", "price": 37.99,
      "units_7d": 2, "units_30d": 6, "unit_profit": 9.70, "profit_30d": 58.20, "fba_total": 12, "fba_live": 10, "pick_pending": 2,
      "barcode": "5057459068326", "amz_sku": "AD-0XF8D-48L", "supplier": "...", "brand": "...", "local_stock": 3, "cost": 18.50,
      "last_sold": "2026-06-02", "last_price": 39.99, "rrp": 65.00, "imagename": "...jpg",   // detail row
      "queued_price": 39.69, "floor": 27.40,                        // pending upload (null if none); cost + FBA fee (null if unknown)
      "warm_price": 41.26,                  // Amazon price whose sale would make £3.01 — Simmer's "£3 price" (null if no cost)
      "season": "Summer",                   // skusummary.season (Summer | Winter | Any) — the SUMMER/WINTER search
      "no_supply": false, "no_supply_since": null, "no_supply_until": null, "no_supply_by": null,     // the SIZE's mark
      "on_amazon": true,
      "amz_rank": 45210 | 0 | null,          // Fashion rank today (0 = none, null = not read) — utils/amzRank.js
      "asin": "B0DH4V8QCV" | null,          // the listing's ASIN (amzfeed) — the detail row's link to the Amazon page
      "overstocked": false },                // THE OVERSTOCK TAG (header) — the Stock ladder's label today
    ...  // profit_30d desc NULLS LAST, code as tiebreak
  ],
  "off_amazon": [ { ...same shape, "on_amazon": false, Amazon-only fields null/0 } ]   // stocked, not listed — see above
}
=======================================================================================================================================
Return Codes:
"SUCCESS"
"UNAUTHORIZED"
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const { sizeTaxSql } = require('../utils/vat');
const router = express.Router();
const { query } = require('../database');
const { verifyToken } = require('../middleware/verifyToken');
const { safeNumeric } = require('../utils/sql');
const { notPlaced, placed, placedDate } = require('../utils/orderStatus');
const { NO_SUPPLY_UNTIL_SQL, noSupplySelectSql, noSupplyJoinSql, noSupplyFields } = require('../utils/noSupply');
const { HOT_SHARE, WARM_MIN_UNIT_PROFIT } = require('../utils/portfolio');
const { priceForProfit } = require('../utils/amzProfit');
const { RANK_SOLID, RANK_URGENT } = require('../utils/amzRank');
const { overstockedCodes } = require('../utils/stockLadder');
const { stockChecks } = require('../utils/supplierStock');
const logger = require('../utils/logger');

router.use(verifyToken);

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

// SIMMER's "£3 price" target — a penny over Warm's floor, because Warm is OVER it and a booked profit is rounded (see warm_price above).
const WARM_PRICE_PROFIT = WARM_MIN_UNIT_PROFIT + 0.01;

// The four code-grain stock CTEs (loc, pending, staged, ord), shared by the listed rows and off_amazon so the two can't disagree
// about what local / FBA-bound stock is. Each is explained where it stands.
const STOCK_CTES = `
  loc AS (
    -- Sellable local shelf stock. EXCLUDES allocated='amz' as well as the C3-Amazon shelf: a unit flagged for Amazon by
    -- /amz-pick-allocate is committed to FBA even while it still sits on a Back shelf, so it must stop reading as stock
    -- available to cover the next shortfall. It moves into fba_total below, exactly like the staged and on-order units.
    SELECT code, SUM(qty) AS units
    FROM localstock
    WHERE ordernum = '#FREE' AND COALESCE(deleted,0) = 0 AND qty > 0 AND location <> 'C3-Amazon'
      AND COALESCE(allocated,'') <> 'amz'
    GROUP BY code
  ),
  pending AS (
    -- Flagged for Amazon, not yet gathered onto the C3-Amazon shelf — i.e. exactly what the /pick Amazon tab is showing right
    -- now (utils/pick.js -> modeFilter('amazon')). Surfaced as pick_pending so a row can SAY why its local stock dropped, and
    -- folded into fba_total so a rate fill can't plan the same pick twice (the same double-count fix on-order lines got).
    SELECT code, SUM(qty) AS units
    FROM localstock
    WHERE COALESCE(deleted,0) = 0 AND qty > 0 AND allocated = 'amz' AND location <> 'C3-Amazon'
    GROUP BY code
  ),
  staged AS (
    -- Picked and sitting at C3-Amazon, waiting for DPD to collect — Amazon-bound, not local. Folded into fba_total below.
    SELECT code, SUM(qty) AS units
    FROM localstock
    WHERE ordernum = '#FREE' AND COALESCE(deleted,0) = 0 AND qty > 0 AND location = 'C3-Amazon'
    GROUP BY code
  ),
  ord AS (
    -- Not-yet-arrived Amazon order lines (TO PLACE and ON ORDER both count — orderdate doesn't distinguish "arrived", only
    -- "placed with the supplier"). One row per unit, so COUNT(*) is the unit count. Same predicate as routes/inv-styles.js's
    -- own ord CTE, narrowed to Amazon only (ordertype=3) since this screen never orders local stock.
    SELECT o.shopifysku AS code, COUNT(*) AS units
    FROM orderstatus o
    WHERE o.arrived = 0 AND o.ordertype = 3
    GROUP BY o.shopifysku
  )
`;

router.get('/', async (req, res) => {
  try {
    // THE OVERSTOCK TAG (header): read alongside the queries below; the no-op catch only stops an unhandled rejection.
    const overRead = overstockedCodes();
    overRead.catch(() => {});
    // skumap (amzprofit) and amzfeed (amzsold, amzprice) are both code-grain, so a straight JOIN pairs them one-to-one; skusummary
    // scopes the list to managed products only. profit_30d is computed here, not in SQL, so its "null when unit_profit is unknown"
    // rule sits next to the comment that explains it. Local stock, pending picks, the C3-Amazon staged stock, and not-yet-arrived
    // Amazon orders are all pre-aggregated to code-grain in their own CTEs (so none of them can fan out the row set) and LEFT
    // JOINed — a SKU with none of any simply reads 0.
    const result = await query(`
      WITH ${STOCK_CTES},
      lastsold AS (
        -- Most recent Amazon sale date per code, same shape as routes/amz-losers.js's own 'ls' CTE — lets the web page tell a genuinely
        -- recent sale apart from unit_profit's STICKY last-seen figure (which can be a year+ stale and still pass a >£3 test).
        -- DISTINCT ON rather than MAX so the same row also gives that sale's unit price (sales.soldprice is per unit) for the detail
        -- row's "Last sold" (owner, 2026-09-28); id breaks a same-day tie towards the later booking.
        SELECT DISTINCT ON (code) code, solddate AS last_sold, soldprice AS last_price
        FROM sales WHERE channel='AMZ' AND qty>0
        ORDER BY code, solddate DESC, id DESC
      ),
      queued AS (
        -- A price set but not yet uploaded to Seller Central — the detail row's price box starts from it, so a second nudge builds on
        -- the first rather than on the stale live price. EXACTLY the pending rule of routes/amz-basket.js (not uploaded, inside its
        -- 72h window, newest per code, and not already the live price) — keep the two in step, or this box and the basket disagree.
        SELECT DISTINCT ON (l.code) l.code, l.new_price
        FROM amz_price_log l
        LEFT JOIN amzfeed af ON af.code = l.code
        WHERE l.uploaded_at IS NULL
          AND l.changed_at >= now() - interval '72 hours'
          AND ROUND(l.new_price, 2) IS DISTINCT FROM ROUND(${safeNumeric('af.amzprice')}, 2)
        ORDER BY l.code, l.id DESC
      ),
      amzpend AS (
        -- PENDING Amazon orders (utils/amzOrderSync.js → writePending): the estimated profit per unit, at the size's current price.
        -- Only the fallback for a size with no booked profit yet (see unit_profit in the header). Not named "pending" — that CTE is
        -- the pick list's.
        SELECT code, ROUND(SUM(est_profit) / NULLIF(SUM(qty), 0), 2) AS unit_profit
        FROM amz_pending_order
        WHERE code IS NOT NULL AND qty > 0 AND est_profit IS NOT NULL
        GROUP BY code
      )
      SELECT a.code, a.groupid, SUBSTRING(a.code FROM '[^-]*$') AS size,
             t.shopifytitle AS title,
             ${safeNumeric('a.amzprice')} AS price,
             GREATEST(COALESCE(a.amzsold,0) - COALESCE(a.amzreturn,0), 0) AS units_30d,
             COALESCE(a.amzsold7,0) AS units_7d,
             COALESCE(${safeNumeric('m.amzprofit')}, amzpend.unit_profit) AS unit_profit,
             COALESCE(a.amztotal,0) + COALESCE(staged.units,0) + COALESCE(ord.units,0) + COALESCE(pending.units,0) AS fba_total,
             COALESCE(pending.units,0) AS pick_pending,
             COALESCE(a.amzlive,0) AS fba_live,
             regexp_replace(COALESCE(m.ean,''), 'B$', '') AS barcode,
             a.sku AS amz_sku,
             NULLIF(a.fnsku, '') AS fnsku,
             m.supplier AS supplier,
             sk.brand AS brand,
             sk.season AS season,
             COALESCE(loc.units,0) AS local_stock,
             ${safeNumeric('sk.cost')} AS cost,
             to_char(lastsold.last_sold, 'YYYY-MM-DD') AS last_sold,
             lastsold.last_price AS last_price,
             queued.new_price AS queued_price,
             -- The floor /amz-apply blocks below (cost + FBA fee), shown beside the price box so the operator isn't surprised by it.
             ${safeNumeric('sk.cost')} + ${safeNumeric('a.fbafee')} AS floor,
             -- warm_price's inputs (utils/amzProfit.js → priceForProfit): the raw fee (it falls back itself) and the VAT flag.
             ${safeNumeric('a.fbafee')} AS fbafee, ${sizeTaxSql('m', 'sk')} AS tax,
             -- Detail row extras (owner, 2026-09-28): the style's RRP and its picture (bare filename; the web builds the URL).
             ${safeNumeric('sk.rrp')} AS rrp,
             NULLIF(sk.imagename, '') AS imagename,
             rk.sales_rank AS amz_rank,
             -- The listing's ASIN, for the detail row's "Amazon page" link (owner, 2026-12-11: barcode / SKU was an extra step).
             NULLIF(UPPER(TRIM(a.asin)), '') AS asin,
             -- "Can't get it" (utils/noSupply.js): the size's mark.
             ${noSupplySelectSql('nss')}
      FROM amzfeed a
      JOIN skusummary sk ON sk.groupid = a.groupid
      JOIN skumap m ON m.code = a.code
      LEFT JOIN title t ON t.groupid = a.groupid
      LEFT JOIN loc ON loc.code = a.code
      LEFT JOIN pending ON pending.code = a.code
      LEFT JOIN staged ON staged.code = a.code
      LEFT JOIN ord ON ord.code = a.code
      LEFT JOIN lastsold ON lastsold.code = a.code
      LEFT JOIN queued ON queued.code = a.code
      LEFT JOIN amzpend ON amzpend.code = a.code
      LEFT JOIN amz_rank_now rk ON rk.asin = UPPER(TRIM(a.asin))
      ${noSupplyJoinSql('a.code')}
      ORDER BY COALESCE(${safeNumeric('m.amzprofit')}, amzpend.unit_profit) * COALESCE(a.amzsold,0) DESC NULLS LAST, a.code
    `);

    // OFF AMAZON — see `off_amazon` in the header. A style qualifies when one of its not-listed sizes has any stock (shelf, flagged
    // for Amazon, staged at C3-Amazon or on an Amazon order); then EVERY
    // not-listed size of it comes, 0-stock ones included, so Order can be typed against any size. Amazon-only columns are written as
    // NULL/0 in SQL so both result sets go through the one toRow below.
    const off = await query(`
      WITH ${STOCK_CTES},
      unlisted AS (
        SELECT m.code, m.groupid
        FROM skumap m
        LEFT JOIN amzfeed a ON a.code = m.code
        WHERE a.code IS NULL AND COALESCE(m.deleted,0) = 0 AND UPPER(COALESCE(m.supplier,'')) <> 'BIRKENSTOCK'
      )
      SELECT u.code, u.groupid, SUBSTRING(u.code FROM '[^-]*$') AS size,
             t.shopifytitle AS title,
             NULL AS price, 0 AS units_30d, 0 AS units_7d, NULL AS unit_profit,
             COALESCE(staged.units,0) + COALESCE(ord.units,0) + COALESCE(pending.units,0) AS fba_total,
             COALESCE(pending.units,0) AS pick_pending,
             0 AS fba_live,
             regexp_replace(COALESCE(m.ean,''), 'B$', '') AS barcode,
             NULL AS amz_sku,
             NULL AS fnsku,
             m.supplier AS supplier,
             sk.brand AS brand,
             sk.season AS season,
             COALESCE(loc.units,0) AS local_stock,
             ${safeNumeric('sk.cost')} AS cost,
             NULL AS last_sold, NULL AS last_price, NULL AS queued_price, NULL AS floor,
             NULL AS fbafee, NULL AS tax,
             ${safeNumeric('sk.rrp')} AS rrp,
             NULLIF(sk.imagename, '') AS imagename,
             ${noSupplySelectSql('nss')}
      FROM unlisted u
      JOIN skumap m ON m.code = u.code
      JOIN skusummary sk ON sk.groupid = u.groupid
      LEFT JOIN title t ON t.groupid = u.groupid
      LEFT JOIN loc ON loc.code = u.code
      LEFT JOIN pending ON pending.code = u.code
      LEFT JOIN staged ON staged.code = u.code
      LEFT JOIN ord ON ord.code = u.code
      ${noSupplyJoinSql('u.code')}
      -- Any stock qualifies, not just shelf stock: a style on its first trip to Amazon has all its units flagged / staged at
      -- C3-Amazon / on an Amazon order before Amazon lists it, and shelf-only made it vanish from both views (1201-HUGO-COGNAC,
      -- owner 2026-12-16).
      WHERE u.groupid IN (
        SELECT u2.groupid FROM unlisted u2
        WHERE EXISTS (SELECT 1 FROM loc WHERE loc.code = u2.code)
           OR EXISTS (SELECT 1 FROM pending WHERE pending.code = u2.code)
           OR EXISTS (SELECT 1 FROM staged WHERE staged.code = u2.code)
           OR EXISTS (SELECT 1 FROM ord WHERE ord.code = u2.code)
      )
      ORDER BY u.groupid, u.code
    `);

    const overNow = await overRead;
    const toRow = (r, onAmazon) => {
      const units = Number(r.units_30d) || 0;
      const unitProfit = num(r.unit_profit);
      return {
        code: r.code,
        groupid: r.groupid,
        size: r.size,
        title: r.title || null,
        price: num(r.price),
        units_30d: units,
        units_7d: Number(r.units_7d) || 0,
        unit_profit: unitProfit,
        profit_30d: unitProfit === null ? null : Math.round(unitProfit * units * 100) / 100,
        fba_total: Number(r.fba_total) || 0,
        fba_live: Number(r.fba_live) || 0,
        pick_pending: Number(r.pick_pending) || 0,
        barcode: r.barcode || null,
        amz_sku: r.amz_sku || null,
        fnsku: r.fnsku || null, // detail row: shows whether a new listing has its FNSKU yet (comes in on Update Orders)
        supplier: r.supplier || null,
        brand: r.brand || null,
        local_stock: Number(r.local_stock) || 0,
        cost: num(r.cost),
        last_sold: r.last_sold || null,
        season: r.season || null,
        last_price: num(r.last_price),
        queued_price: num(r.queued_price),
        floor: r.floor === null ? null : Math.round(Number(r.floor) * 100) / 100,
        warm_price: onAmazon ? priceForProfit({ cost: r.cost, fbafee: r.fbafee, tax: r.tax }, WARM_PRICE_PROFIT) : null,
        rrp: num(r.rrp),
        imagename: r.imagename || null,
        ...noSupplyFields(r),
        on_amazon: onAmazon,
        amz_rank: r.amz_rank === null || r.amz_rank === undefined ? null : Number(r.amz_rank),
        asin: r.asin || null,   // off-Amazon rows have none (their query doesn't select it)
        overstocked: overNow.has(r.code),   // THE OVERSTOCK TAG (header)
      };
    };
    const rows = result.rows.map((r) => toRow(r, true));
    const offAmazon = off.rows.map((r) => toRow(r, false));

    // The un-placed backlog, as its own aggregate — see `to_place` in the header for why it isn't derived from `rows`. Cheap: the
    // same narrow orderstatus scan the `ord` CTE above already does, filtered one step further.
    const pending = await query(`
      SELECT COUNT(*) FILTER (WHERE ${notPlaced()}) AS units,
             COUNT(DISTINCT o.shopifysku) FILTER (WHERE ${notPlaced()}) AS skus,
             COUNT(DISTINCT o.supplier) FILTER (WHERE ${notPlaced()}) AS suppliers,
             MAX(CURRENT_DATE - o.createddate) FILTER (WHERE ${notPlaced()}) AS oldest_days,
             COUNT(*) FILTER (WHERE ${placed()}) AS on_order_units,
             COUNT(DISTINCT o.shopifysku) FILTER (WHERE ${placed()}) AS on_order_skus
      FROM orderstatus o
      WHERE o.arrived = 0 AND o.ordertype = 3
    `);
    const p = pending.rows[0] || {};
    const toPlace = {
      units: Number(p.units) || 0,
      skus: Number(p.skus) || 0,
      suppliers: Number(p.suppliers) || 0,
      oldest_days: p.oldest_days === null || p.oldest_days === undefined ? null : Number(p.oldest_days),
    };

    const onOrder = { units: Number(p.on_order_units) || 0, skus: Number(p.on_order_skus) || 0 };

    // SUPPLIER ORDERS — see `supplier_orders` in the header. Live + archive for the last order, live only for what is still open.
    // Dates leave SQL as text (utils/orderStatus.js LANDMINE 3).
    const sup = await query(`
      WITH lines AS (
        SELECT supplier, ordertype, orderdate, createddate, arrived, true AS live FROM orderstatus WHERE ordertype IN (2,3)
        UNION ALL
        SELECT supplier, ordertype, orderdate, createddate, arrived, false AS live FROM orderstatus_archive WHERE ordertype IN (2,3)
      ),
      d AS (
        SELECT l.*, ${placedDate('l')} AS placed_on FROM lines l WHERE COALESCE(l.supplier,'') <> ''
      ),
      lastamz AS (
        SELECT supplier, MAX(placed_on) AS last_placed FROM d WHERE ordertype = 3 GROUP BY supplier
      )
      SELECT d.supplier,
             la.last_placed::text AS last_placed, CURRENT_DATE - la.last_placed AS last_days,
             COUNT(*) FILTER (WHERE d.ordertype = 3 AND d.placed_on = la.last_placed) AS last_units,
             COUNT(*) FILTER (WHERE d.live AND d.ordertype = 3 AND d.arrived = 0 AND ${notPlaced('d')}) AS to_place,
             MAX(CURRENT_DATE - d.createddate) FILTER (WHERE d.live AND d.ordertype = 3 AND d.arrived = 0 AND ${notPlaced('d')}) AS to_place_oldest_days,
             COUNT(*) FILTER (WHERE d.live AND d.ordertype = 3 AND d.arrived = 0 AND ${placed('d')}) AS on_order
      FROM d
      LEFT JOIN lastamz la ON la.supplier = d.supplier
      GROUP BY d.supplier, la.last_placed
    `);
    const supplierOrders = sup.rows.map((s) => ({
      supplier: s.supplier,
      last_placed: s.last_placed || null,
      last_units: Number(s.last_units) || 0,
      last_days: s.last_days === null || s.last_days === undefined ? null : Number(s.last_days),
      to_place: Number(s.to_place) || 0,
      to_place_oldest_days: s.to_place_oldest_days === null || s.to_place_oldest_days === undefined ? null : Number(s.to_place_oldest_days),
      on_order: Number(s.on_order) || 0,
    }));

    // The day a "Can't get it" pressed today would last until — the same expression routes/no-supply-set.js stamps, so the button can
    // name it before anything is written. Its own tiny SELECT, so it is there even on an empty list (as on shopify-order-list.js).
    const pu = await query(`SELECT (${NO_SUPPLY_UNTIL_SQL})::text AS until`);
    const parkUntil = (pu.rows[0] && pu.rows[0].until) || null;

    // HOT's line (utils/portfolio.js → HOT_SHARE): the 30-day profit of the size at the top-20% mark among sizes that SOLD in the
    // last 30 days. Taken over EVERY row here, before the page applies Can't get or search, so the line is the same whatever is on
    // screen. Ties at the line are all Hot (the page tests >=). Read from the same rounded profit_30d the page compares against.
    // Null when nothing sold — Hot is then empty rather than "everything".
    const sold = rows
      .filter((r) => r.units_30d > 0 && r.profit_30d !== null)
      .map((r) => r.profit_30d)
      .sort((a, b) => b - a);
    const hotBar = sold.length > 0 ? sold[Math.max(1, Math.round(sold.length * HOT_SHARE)) - 1] : null;

    return res.json({
      return_code: 'SUCCESS', count: rows.length, no_supply_default_until: parkUntil, to_place: toPlace, on_order: onOrder,
      supplier_orders: supplierOrders, supplier_stock: await stockChecks(),
      hot_bar: hotBar, warm_min_unit_profit: WARM_MIN_UNIT_PROFIT, rank_solid: RANK_SOLID, rank_urgent: RANK_URGENT,
      rows, off_amazon: offAmazon,
    });
  } catch (err) {
    logger.error('[amazon-order-list] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to load Amazon Order list' });
  }
});

module.exports = router;
