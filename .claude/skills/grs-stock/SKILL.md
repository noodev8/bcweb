---
name: grs-stock
description: Check GRS's stock (Lunar, Lazy Dogz) on its trade website and set / release Can't get on our Lunar and Lazy Dogz sizes, so an order isn't placed on a size GRS has sold out of. Reads grs-footwear.co.uk in the owner's Chrome, matches by barcode, loads through scripts/supplier-stock-load.js. Use when the owner asks to "check GRS stock", "check Lunar stock", "GRS / Lunar stock update", "run the GRS check", or is about to place a Lunar order.
---

# GRS stock

GRS (Lunar, Lazy Dogz — our supplier name 'Lunar') sends no stock list. Its trade shop grs-footwear.co.uk is a Shopify shop with a
SparkLayer trade layer; the owner's Chrome is logged in to the trade account. Checked 2026-12-11:
- **Read the TRADE status, never Shopify's `available`** (fixed 2026-12-11). The public `/products/<handle>.js` says available on
  sizes GRS has sold out of — it takes pre-orders / back-orders — so the first build released Can't get on sizes the trade basket then
  refused (Millie Tan, Chime Taupe, Parlour Burgundy). The trade grid's status comes from SparkLayer through the shop's own
  `/tools/sparklayer/graphql` (the owner's logged-in session): in_stock / low_stock / last_stock = in; backorder and anything else =
  out. `read-site.js` explains the call. NO quantities anywhere, so a size reads 1 (in) or 0 (out); "pairs" for GRS is never a count.
- GRS's SKUs start with our style code's first part (FLE030WT7 = FLE030-IVES-WHITE-07), which is how the read finds our ~150 products
  among the site's 1,868 without opening them all.
- robots.txt allows product pages, `.js` and `/products.json`; its rules for AI tools are about shopping (cart, checkout) — this
  read does none of that. Nothing is hidden: it is the owner's own browser and account, at a gentle pace.

A press just before ordering, never a cron (owner, 2026-12-11: "in line with Rieker and Strive"). Same rules and write as Strive —
`bcweb-server/utils/supplierStockLoad.js` (website reader) → `utils/supplierStock.js → applyCantGet` → `utils/noSupply.js`:
- Out on the site, or our barcode not on it → **Can't get**, marked `GRS site`.
- In stock → any mark on the size (hand marks too) is **released**.
- Amazon Order's supplier bar shows when it was last read (Lunar chosen: "Stock checked today 16:48", amber "3d ago").

Tell the owner it takes ~3 minutes before starting.

## Steps

1. From `bcweb-server`: `node scripts/supplier-stock-load.js grs --barcodes` (JSON array; sizes with no barcode are named on stderr and
   will read as stock zero — fill them from GRS's site first, each size's `barcode` in `/products/<handle>.js`) and
   `node scripts/supplier-stock-load.js grs --prefixes`.
2. In Chrome (claude-in-chrome; a new tab on `https://www.grs-footwear.co.uk/`), run `read-site.js` from this folder with
   `__BARCODES__` and `__PREFIXES__` replaced by those arrays. It returns at once; check `window.__gv.done + '/' + window.__gv.total`
   every ~30 s until `window.__gv.finished`.
3. Collect: `JSON.stringify({checked_at: window.__gv.checked_at, products: window.__gv.products, errors: window.__gv.errors, prefixesNotSeen: window.__gv.prefixesNotSeen, sizes: window.__gv.sizes, statuses: window.__gv.statuses, unknownStatuses: window.__gv.unknownStatuses})`
   and save it to the session scratchpad as `grs-read.json`. Errors on a product → say which; `unknownStatuses` non-empty → a trade status the rule doesn't know (counted out) — name it to the owner; re-read rather than load a gap.
   `prefixesNotSeen` = our styles with no product on GRS at all (discontinued, or GRS changed the code — say which). Close the tab.
4. Dry run: `node scripts/supplier-stock-load.js grs "<scratchpad>/grs-read.json"` — how many sizes it would mark / release and any
   of ours not on the site. The loader refuses a read over a day old or one that found under half our sizes.
5. Apply in the same request: add `--apply`. Report in one short block: sizes checked, marked Can't get, released, and any not on
   GRS's site.
