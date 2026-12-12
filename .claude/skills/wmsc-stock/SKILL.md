---
name: wmsc-stock
description: Check West Midland Shoe Company's stock (Free Spirit) on its trade stock pages and set / release Can't get on our Free Spirit sizes, so an order isn't placed on a size West Midland has sold out of. BCWEB reads the pages itself (no Chrome), matched by style number, through scripts/supplier-stock-load.js wmsc. Use when the owner asks to "check Free Spirit stock", "check West Midland stock", "WMSC stock update", "run the Free Spirit check", or is about to place a Free Spirit / West Midland order.
---

# West Midland stock (Free Spirit)

West Midland (our supplier 'West Midland'; wmsc.co.uk) sends no stock list. Its trade "Stocklinks" open one plain page per brand
(`https://stock.wmsc.co.uk/stocklines.php?brand=Free%20Spirit`) that answers a plain server request — no login, no browser
(checked 2026-12-12) — so **the script reads it itself: no Chrome, no tokens**. It is still asked for, like Rieker, Strive and GRS:
a request to Claude just before ordering, never a button or a cron (owner, 2026-12-12: "keep it standard … Ask Claude").

Rules and write: `bcweb-server/utils/wmscSite.js` (the page reader) → `utils/supplierStockLoad.js` → `utils/supplierStock.js →
applyCantGet` → `utils/noSupply.js` — the same path as the others:
- Matched by STYLE NUMBER: West Midland's "40541 - Frisco Smoke" is our `40541-FRISCO-SMOKE`; its UK sizes are our code's suffix.
- Out on the site, or our style not on it → **Can't get**, marked `WMSC site`. In stock → any mark on the size (hand marks too) is
  **released** (owner, 2026-12-12: "this system will take over as standard").
- Only SINGLE pairs count; pre-packs ("3+ x Pack D") never do. Counts stop at "5+" (stored as 5) — shown, never a rule.
- Amazon Order's supplier bar shows when it was last read (West Midland chosen: "Stock checked today 10:12").
- Only Free Spirit for now. If we start stocking Adesso, Capollini or Country Jack, add the brand to `CANT_GET_BRANDS.wmsc`
  (`utils/supplierStock.js`) — its name must be West Midland's page name (`wmscSite.BRAND_PAGES`) and the codes must start with
  West Midland's style number.

Takes a few seconds.

## Steps

1. Dry run, from `bcweb-server`: `node scripts/supplier-stock-load.js wmsc` — how many sizes it would mark / release, and any of
   ours not on West Midland's site (a style they no longer list). A page that reads as nearly empty or without prices refuses to load.
2. Apply in the same request: `node scripts/supplier-stock-load.js wmsc --apply`. Report in one short block: sizes checked, marked
   Can't get, released, and any styles not on West Midland's site.
