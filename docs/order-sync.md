# Update Orders — the order run

**One copy of the logic, two triggers, every channel.** Since 2026-11-01:

| Trigger | Calls |
|---|---|
| The **Update orders** button (Analytics → Sales, Customer Orders, dashboard tile, manifest button) → `POST /order-sync` | `utils/orderSync.js → runOrderSync({ by: <user> })` |
| Cron → `bcweb-server/scripts/order-sync.js` (schedule: `docs/crontab.txt` — not restated here) | `runOrderSync({ by: 'cron' })` |

Before that, Shopify's cron half was a Python twin (`C:\scripts\orders\update_orders.py`) and eBay had its own
cron script, timed five minutes apart because the Python took no lock. Both were retired. Git history has them,
and the port write-up (`docs/order-sync-port.md`, removed the same day).

## 1. The run

```
1 READ   every channel in utils/orderChannels.js, in parallel, outside any transaction
2 WRITE  one transaction, under pg_advisory_xact_lock(hashtext('bcweb_order_sync')):
           each channel's write()      new orders, sales, refreshed addresses, posted/cancelled archived
           E  allocate picks           ONCE, for every channel's orders
           F  housekeeping             six statements
           bclog row                   section 'Order Sync', workstation = user or 'cron'
3 SHOPIFY STOCK first after the commit: utils/shopifyStockSync.js — Shopify's counts in step with our free local + FBA live
4 EBAY STOCK  after the commit: utils/ebayStockSync.js — new sizes added, then eBay quantities in step with our stock
5 ORDER SOURCES  after the commit: utils/orderSource.js — where each Shopify order of the last 3 days came from
6 VISITS         after the commit: utils/shopifySessions.js — Shopify sessions per day by source, last 3 days replaced
```

- **Shopify stock (step 3, 2026-11-08).** Replaced the Python `update_shopify_inventory.py` (cron 3am, archived in the
  scripts repo), which was the only thing ever setting Shopify's stock — so a pair sold on eBay / Amazon / in the shop stayed
  buyable on Shopify until 3am. Each live size shows `max(min(local #FREE + FBA live, 5) − pairs on Shopify orders not yet
  imported, 0)` (the Python's rule without its empty UK-distributor source). Shopify's counts are read first, then the
  unimported orders, then ours; only sizes that differ are sent (`inventorySetQuantities`), each with `compareQuantity`, so a
  count Shopify changed mid-run is refused and picked up next run — never overwritten. Orders unreadable → decreases only.
  FIRST of the post-commit steps because it stops overselling. ~2–4 s. Caught, **never fails the run**; its own bclog row
  (section 'Shopify Stock') only when something was sent / refused / failed. By hand: `scripts/shopify-stock-sync.js` (dry
  run; `--commit`). **Stock changed by hand in Shopify admin is overwritten** — change stock in BCWEB.

- **Visits (step 6, 2026-11-07).** Shopify's sessions report (ShopifyQL, `read_reports` on the "bcweb-fulfill" Dev
  Dashboard app) for the last 3 days, grouped by day × referrer × utm, replaces those days in `shopify_sessions_daily`
  with a `came_from` on the same labels as the orders. **Human visits only** (what Shopify's Home shows — bots excluded)
  and Shopify's own `traffic_type` (paid / organic) per row, so paid vs free Google holds for past days too. Keeps 2 years.
  Caught, **never fails the run**. History: `scripts/shopify-sessions-backfill.js` (dry run by default).

- **Order sources (step 5, 2026-11-07).** Every Shopify order created in the last 3 days is re-read (REST `landing_site` /
  `referring_site` + the GraphQL customer journey) and upserted into `shopify_order_source` with its `came_from`
  (Google paid / Google free / AI / Email / Direct … — THE rule is `utils/orderSource.js → cameFrom`). Re-reading 3 days
  picks up a journey Shopify fills in late. Read-only on Shopify, caught, **never fails the run**, no bclog row.
  **Keeps 2 years** (owner, 2026-11-07): older rows are deleted by the same step (`purgeOldSources`). History:
  `scripts/shopify-order-source-backfill.js` (dry run by default). Why: measuring Shopify sales we didn't pay Google for
  (docs/seo/PLAN.md) — Shopify's own Analytics call paid Shopping clicks "Google / SEO"; the landing URL's gclid doesn't lie.

- **eBay stock (step 4, 2026-11-01).** After the orders are saved, every size on a live BCWEB eBay listing
  (`ebay_listing_size`) gets our Stock (local `#FREE` + FBA live) sent to eBay, **only where it differs from the
  quantity last sent** (`qty_sent`). Comparing with what we sent, not with eBay's count, stops an eBay FBA sale
  being put back before the next Update Amazon import. Inventory API `bulkUpdatePriceQuantity`, 25 a call; a size
  eBay refuses keeps its old `qty_sent` and is retried next run. Its own bclog row (section 'eBay') when anything
  changed. Outside the transaction and caught, so it **never fails the run**.
- **New sizes** (before the quantities): a size of a listed style with stock but not on its listing is added to
  the same listing (`utils/ebayPublish.js → addSizes`, the listing re-published under the same number). One
  with no UK size / barcode, or a UK size already on the listing, is skipped and flagged amber on the eBay
  listings screen. Failures go to the server log only, so a retried failure doesn't flood bclog.

- **The lock** serialises everything: two people pressing, a double-click, a press during the cron. The second
  run waits a few seconds, then finds nothing to do. No timing gaps are needed in the crontab.
- **Network never holds a transaction.** Every read happens before `BEGIN`.
- **A channel that can't be read is "not checked".** It writes nothing (above all, it archives nothing) and the
  others carry on. It shows in the server log, the bclog row and the response's `channels`, but **not on the
  button** (owner: "Just the total number of orders without confusing the user"). If **no** channel can be read,
  the run returns `NO_CHANNEL_READ` and nothing is written.
- **The button shows one line:** `3 new orders` / `No new orders`, distinct orders new to `orderstatus`, every
  channel together — **plus Amazon orders newly booked as sales** (2026-11-09, owner: "Even though we dont have to pack
  them, its good to see").
- **All or nothing.** If a write fails, the run rolls back, so it's safe to press again.
- **"Last updated"** (`GET /order-sync-last`) reads the latest bclog row, so it covers cron runs too.

## 2. Channels

A channel is one file exporting `channel` (the shape is in the `utils/orderChannels.js` header):
`name`, `isConfigured()`, `setupHint`, `fetch()` (network), `write(client, fetched)` → `{ newOrders, notes, log, detail }`.

| Channel | Read | Write | orderstatus | sales |
|---|---|---|---|---|
| Shopify | `utils/shopifyOrders.js` (REST 2024-01, paginated) | `utils/shopifyOrderSync.js` | `channel 'SHOPIFY'`, ordernum `BC…` | `SHP`, `utils/shopifyProfit.js` |
| eBay | `utils/ebayOrders.js` (Fulfillment API) | `utils/ebayOrderSync.js` | `channel 'EBAY'`, ordernum `EB…` | `EBY`, `utils/ebayProfit.js` |
| Amazon (2026-11-09) | SP-API Orders API, in `utils/amzOrderSync.js` | `utils/amzOrderSync.js` → the import's `planSales` / `insertSales` / cancellations | **none** — FBA, nothing to pick | `AMZ`, `utils/amzProfit.js`, key `AMZ:O:<order>:<line>` |

**Amazon writes sales only** (no orderstatus rows, no fulfil step). It replaced the Orders report upload on Update Amazon
(owner, 2026-11-09). Orders updated since the last good run less an hour (`amz_api_sync` job 'orders'; first run 7 days);
already-booked orders skipped before their lines are fetched; a Pending order (no price in the API) is booked on the first run
after Amazon confirms it; Canceled → its sale rows deleted. Checked 2026-11-09: 40 of 40 lines identical to the uploaded rows.
By hand: `scripts/amz-order-sync.js` (dry run; `--days=7 --compare`; `--commit`).

**A channel's write owns its own rows and nothing else.** That means its orders, its sales (booked once per new
line, plus a duplicate guard on `(channel, ordernum, code)`), and its posted and cancelled orders with their picks.
It archives **only its own `channel` value, and never after a partial read**. Archive-by-absence on a truncated
list would archive live orders. Shopify archives by absence; eBay asks eBay about each order that left the open list
(posted → delete the pick; cancelled → shoe back to `#FREE`, sale rows deleted).

**eBay returns (2026-11-28).** The eBay channel also reads returns (`utils/ebayReturns.js`, Post-Order API, opened in the
last 60 days). A return eBay has **refunded** becomes one negative `EBY` sales row against the sale, the same shape as the
Shopify return sync (key `EBY:R:<returnId>`; no sale left to reverse → not booked, noted). Counted in the log line, no note.
Stock is not touched: the pair is put back into stock by hand (returns don't go through Goods In). A returns read failure
is a note only — orders still import.

**Adding a channel (e.g. TikTok):**
1. `utils/<name>Orders.js` reads the API.
2. `utils/<name>OrderSync.js` holds the write plus `channel`.
3. Add one line to `CHANNELS` in `utils/orderChannels.js`.
4. Add its `sales.channel` code to the Sales screen.

Pick allocation, housekeeping, the headline, the lock, the button and the cron all pick it up with no further change.

**Fulfil** (the Fulfil buttons on Customer Orders, `routes/order-status-customer-fulfil.js`) uses the same list: the route works out
each packed order's tracking (Click & Drop number, or FBA), then calls its channel's `fulfil.run` to tell the marketplace. Shopify:
fulfilled with tracking (FBA → 'AMZCourier'). eBay: marked shipped with `RoyalMail` + the number (`utils/ebayFulfil.js`); eBay FBA
orders are skipped and marked by hand. A new channel without a fulfil step is reported "mark it shipped by hand".

## 3. Shopify's write (phases A–D)

- **A, sync.** Only orders with `financial_status ∈ {paid, partially_refunded}`, unfulfilled and not cancelled are
  taken. They're fetched wide and filtered in code, because `partially_refunded` (postage refunded) still has to be posted.
  - New `(ordernum, sku)` → INSERT with the legacy constants (commented in the file; `shippingcost` is always `''`).
  - Existing → refresh the delivery fields + `last_seen`, so "fix the address in Shopify, press Update orders" works.
  - `courier` is set at insert only: `'4'` when the postage paid is in `NEXT_DAY_POSTAGE`, else `'5'`.
  - Same SKU on two lines → folded, quantities summed.
- **B, sales.** Only for a genuinely new row, plus a check of `sales` itself, so an order archived and handed back
  never books twice. No groupid → no sale (order still written).
- **C, archive.** `channel='SHOPIFY'` rows absent from the read → `orderstatus_archive` (archivedate = `last_seen`).
  **Skipped on a truncated read.**
- **D.** Only after C archives something: delete `BC%` picks whose order has gone.

## 4. Shared phases

- **E, allocate.** Candidates: `ordertype NOT IN (3,5)`, batch not `-1`, no sourcing flag set, not "do not order".
  - Take free shelf stock one unit at a time, `ORDER BY location, id`. A multi-unit row is split; the split id is
    `digits(ordernum)+random`, with a collision retry.
  - Nothing on the shelf → Amazon FBA (`amz`), then UKD (`ukd`), then `othersupplier`.
  - `orderdate` is stamped even on a partial pick, so the line isn't picked twice.
- **F, housekeeping.** Six statements, listed in `cleanup()`.

**Cross-module hazards (long-standing):**
- E reaches Order Status `ordertype 2` rows. They're kept out only because `order-status-add` always sets
  `ukd` or `othersupplier`.
- F deletes `ordertype <> 1` rows older than 30 days without archiving them.
- F's `C3-Amazon` re-flag is what keeps FBA stock out of the pick pool.

## 5. Config

```
SHOPIFY_SHOP, SHOPIFY_ORDERS_ACCESS_TOKEN   # read_orders — NOT the write_products SHOPIFY_ACCESS_TOKEN
SHOPIFY_ORDERS_API_VERSION=2024-01          # optional default
EBAY_CLIENT_ID, EBAY_CLIENT_SECRET, EBAY_REFRESH_TOKEN   # refresh token QUOTED (contains #); scripts/ebay-token.js mints it
```

## 6. Checking a run

```sql
SELECT created_at AT TIME ZONE 'Europe/London' AS at, workstation, log
  FROM bclog WHERE section = 'Order Sync' ORDER BY created_at DESC LIMIT 10;
```
A row reads like `Order Sync: 2 new orders — Shopify 1 new, 1 sales, 0 archived · eBay 1 new, 1 sales, 0 posted,
0 cancelled · 2 picks`. `eBay not checked` there means eBay couldn't be read on that run. The server log
(`[orderSync] … not checked: <reason>`) or the cron output says why.

**Rehearsal.** Run `runOrderSync` with `COMMIT` swapped for `ROLLBACK` on the pool client. The reads are real,
nothing is kept. That's how this was verified on 2026-11-01: a real read, each channel forced down, all down,
and an injected new order (insert → RM24 courier → SHP sale → pick taken).
