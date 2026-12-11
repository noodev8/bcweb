---
name: strive-stock
description: Check Strive's stock on its website and set / release Can't get on our Strive sizes, so an order isn't placed on a size Strive has sold out of. Reads strivefootwear.com in the owner's Chrome (the shop turns away non-browser readers), matches by barcode, loads through scripts/supplier-stock-load.js. Use when the owner asks to "check Strive stock", "Strive stock update", "run the Strive check", or is about to place a Strive order.
---

# Strive stock

Strive sends no stock list. Its trade shop IS its public website (strivefootwear.com, a Shopify shop), and the stock there is the
same logged in as trade or not (checked 2026-12-11: all 92 products, 2,503 sizes). The shop answers browsers only — a request named
BCWEB got 429 on its first call — so the read runs in the owner's Chrome, and the owner asks for it just before ordering (owner,
2026-12-11: a press when needed, never a cron). The rules and the write are `bcweb-server/utils/supplierStockLoad.js` (Strive reader) →
`utils/supplierStock.js → applyCantGet` → `utils/noSupply.js` — the same path as the Rieker list:
- Out on the site, or our barcode not on it → **Can't get**, marked `Strive site`.
- In stock → any mark on the size (hand marks too) is **released**.
- Pairs left are stored (supplier_stock, `supplier = 'strive'`) and shown, never a rule.
- Amazon Order's supplier bar shows when it was last read (Strive chosen: "Stock checked today 16:48", amber "3d ago" once
  it isn't today) — `utils/supplierStock.js → stockChecks`.

Tell the owner it takes ~2–3 minutes before starting.

## Steps

1. Barcodes to look for (from `bcweb-server`):
   `node scripts/supplier-stock-load.js strive --barcodes` — a JSON array. Sizes with no barcode are named on stderr and will read as
   stock zero; fill their barcode from Strive's site first (each size's `barcode` in `/products/<handle>.js`; Strive UK size = our EU:
   36=3, 37=4, 38=5, 39=6, 40=6.5, 41=7, 42=8).
2. In Chrome (claude-in-chrome skill; a new tab on `https://strivefootwear.com/?country=GB`), run `read-site.js` from this folder with
   `__BARCODES__` replaced by that array. It returns at once; check `window.__sv.done + '/' + window.__sv.total` every ~20 s until
   `window.__sv.finished`.
3. Collect: `JSON.stringify({checked_at: window.__sv.checked_at, products: window.__sv.products, errors: window.__sv.errors, sizes: window.__sv.sizes})`
   and save it to the session scratchpad as `strive-read.json`. Errors on a product → say which; re-read rather than load a gap.
   Close the tab.
4. Dry run: `node scripts/supplier-stock-load.js strive "<scratchpad>/strive-read.json"` — shows how many sizes it would mark / release
   and any of ours not on the site. The loader refuses a read over a day old or one that found under half our sizes.
5. Apply in the same request: add `--apply`. Report in one short block: sizes checked, marked Can't get, released, and any not on
   Strive's site.
