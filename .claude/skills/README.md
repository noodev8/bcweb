# Skills for this repo

A skill is a folder here with a `SKILL.md`: a short description (how the right skill gets picked — keep each one distinct) and the
steps to follow. The **rules and the writes live in code** (a util / script the skill calls); the skill says how to run them and
how to talk them through with the owner. They travel with the repo (`git pull`); the `.gitignore` lets `.claude/skills/` through.

House rules:
- **One job per skill**, a description that doesn't overlap another's.
- **A skill that writes goes through a guarded script** (dry run by default, `--commit`) — never hand-written SQL.
- **Retire** a skill when its process changes: delete the folder and its line here (git history keeps it).

| Skill | What it's for | Writes? | Calls | Reviewed |
|---|---|---|---|---|
| `/amz-pricing` | Amazon pricing standard — a verdict + suggested price per size, judged against its sister sizes; works the Amazon Due list (`--due`, `--all` to override); can set one price the owner agreed, or park checked sizes | Only an agreed price (one `amz_price_log` row → upload basket, + a 7-day review date) and agreed parks (review date + hold row) | `bcweb-server/scripts/amz-pricing-check.js` (read only), `scripts/amz-price-set.js`, `scripts/amz-review-set.js`; rules `utils/amzPricingStandard.js` | 2026-11-04 |
| `/descriptions-review` | Shopify descriptions review — clean them and approve new/changed ones for the Google feed and eBay | Yes — approvals into `shopify_description` | `D:\projects\scripts\merchant-feed\descriptions.py` (scripts repo) | 2026-11-03 |
| `/strive-stock` | Strive stock off strivefootwear.com (read in the owner's Chrome, matched by barcode) → Can't get set on sold-out sizes, released on restocked ones — just before a Strive order | Yes — `supplier_stock` (strive) + Can't get marks ('Strive site') | `.claude/skills/strive-stock/read-site.js` (Chrome), `bcweb-server/scripts/supplier-stock-load.js strive` (dry run by default, `--apply`); rules `utils/supplierStockLoad.js` | 2026-12-11 |
| `/grs-stock` | GRS stock (Lunar, Lazy Dogz) off grs-footwear.co.uk (read in the owner's Chrome, matched by barcode; in / out only — GRS shows no quantities) → Can't get set on sold-out sizes, released on restocked ones — just before a Lunar order | Yes — `supplier_stock` (grs) + Can't get marks ('GRS site') | `.claude/skills/grs-stock/read-site.js` (Chrome), `bcweb-server/scripts/supplier-stock-load.js grs` (dry run by default, `--apply`); rules `utils/supplierStockLoad.js` | 2026-12-11 |
| `/wmsc-stock` | West Midland stock (Free Spirit) off its trade stock pages (read by BCWEB itself — no Chrome; matched by style number, single pairs only) → Can't get set on sold-out sizes, released on restocked ones — just before a Free Spirit order | Yes — `supplier_stock` (wmsc) + Can't get marks ('WMSC site') | `bcweb-server/scripts/supplier-stock-load.js wmsc` (dry run by default, `--apply`); page reader `utils/wmscSite.js`, rules `utils/supplierStockLoad.js` | 2026-12-12 |
| `/supplier-amazon-report` | A supplier's whole range vs Amazon (Strive; Lunar from GRS's site; Free Spirit, Adesso, Capollini from West Midland's stock pages + barcode spreadsheets): rank, Buy Box, our price, our stock, supplier stock — a spreadsheet in Downloads, to spot potential orders. Three levels (2026-12-13): look again at stored figures / Amazon only from the stored range / full refresh — stored in gitignored `supplier-data/` | No — read only | `.claude/skills/supplier-amazon-report/read-strive-range.js` / `read-grs-range.js` (Chrome), `bcweb-server/scripts/supplier-amazon-report.js` (+ `supplier-amazon-report-xlsx.py`, `supplier-barcodes-xlsx.py`) | 2026-12-13 |
