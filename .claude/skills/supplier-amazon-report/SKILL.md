---
name: supplier-amazon-report
description: The supplier vs Amazon report — a supplier's whole range (Strive, Lunar, West Midland's Free Spirit / Adesso / Capollini) looked up on Amazon by barcode, with rank, Buy Box, our price, our stock and the supplier's stock, as a spreadsheet in Downloads, to spot potential orders. Read only. Use when the owner asks for "the Strive Amazon report", "latest Strive vs Amazon", "Strive range on Amazon", "run the Strive rankings", "Free Spirit / Adesso / Capollini / West Midland Amazon ranks", a fresh copy of that spreadsheet, "refresh the Lunar / Strive barcodes" (full refresh), or a question about the last report's figures (answered from the stored data, nothing pulled).
---

# Supplier vs Amazon report

What it's for (owner, 2026-12-11): an idea of potential orders — a style with a good Amazon rank that the supplier has in stock and we
don't stock, or are out of. One standard for every brand lookup (owner: "Lets keep these brand lookups standard"): barcode → Amazon
rank → Buy Box + OUR price, one row per style/colour, best rank first, a spreadsheet in Downloads. **Read only — nothing is marked
and nothing goes in the DB.** Strive selling on Amazon itself is no concern (we win the Buy Box on performance often).

Wired in (`scripts/supplier-amazon-report.js` → `SUPPLIERS`): Strive, GRS's Lunar range (`grs`, 2026-12-11), and West Midland's Free Spirit (`wmsc`), Adesso (`adesso`) and Capollini (`capollini`) (2026-12-12). UKD was a one-off from its CSVs (memory: ukd-amazon-no-go);
a new supplier means a range reader feeding the same script, so the spreadsheet stays the same.

## Three levels — pick the cheapest that answers the question (owner, 2026-12-13)

Lean towards saving time and tokens, but the operator is free to run whichever level they need. Everything stored is latest only,
in `supplier-data/` at the repo root — **gitignored** (the repo is public; each machine builds its own). Suppliers: `strive`,
`grs` (Lunar), `wmsc` (Free Spirit), `adesso`, `capollini`. Always tell the owner the dates the figures are from.

1. **Look again — no pull.** "What did the Lunar report say", "which Strive styles were in the top 100k", a question about figures
   already read: answer from `supplier-data/<supplier>-amazon.json` (the last report's range, best-ranked size per colour, offers,
   `date` = Amazon read, `supplier_read_on` = supplier read) or the spreadsheet in Downloads. Nothing fetched. If the owner thinks
   it's too old, offer level 2.
2. **Latest Amazon ranks — the normal run.** "Latest Lunar report", "run the Strive rankings":
   `node scripts/supplier-amazon-report.js <supplier>` (from `bcweb-server`) — the stored supplier range, Amazon only, a fresh
   spreadsheet in Downloads. ~5 min (Lunar ~15). The supplier's stock is as of the stored date. No stored range on this machine →
   the script says so: level 3. Buy Box / sellers are read only for colours ranked within 500k (or unranked) — the slow step;
   beyond that the row shows rank only. Add `--all-offers` to read every colour (owner, 2026-12-13: keep the option).
3. **Full refresh — supplier + Amazon.** Only when asked ("refresh the Lunar barcodes", new season, new styles) or nothing is stored;
   about every 3 months or later is enough. The per-supplier steps below: read the supplier, overwrite the stored range, run the report.

The Can't get stock checks are separate skills (`/grs-stock`, `/strive-stock`, `/wmsc-stock`; Rieker = its PDF loader) — they read
the supplier live because they mark sizes, and they don't touch `supplier-data/`.

## Full refresh — Strive and Lunar (update by default)

The Chrome readers open only the products the supplier changed since the stored read (new styles, new sizes, edits), list every
product the site has (an `@all` line, so removed ones drop out), and **save the result straight to Downloads** — no hand copy. The
rest of the range stays as stored (its stock too). The owner OKs this download for every run of this task (2026-12-13) — no need to
ask; say the file name. The file is only the refresh's input: once step 3 has merged it into `supplier-data/`, it can be deleted. A **full re-read** (everything, fresh stock on every product) is the same steps
with `__SINCE__` = `''` — first time on a machine (`--since` prints an empty line), or when the owner asks; Lunar's takes ~15 min.

1. From `bcweb-server`: `node scripts/supplier-amazon-report.js <strive|grs> --since` → a date (or empty = full read).
2. In Chrome (claude-in-chrome skill; a new tab — Strive `https://strivefootwear.com/?country=GB`, Lunar
   `https://www.grs-footwear.co.uk/`, logged in: GRS stock is the TRADE status, see read-grs-range.js) run `read-strive-range.js`
   / `read-grs-range.js` from this folder with `__SINCE__` replaced by that date. It returns at once; poll
   `window.__all.done + '/' + window.__all.total + ' of ' + window.__all.listed + ' ' + window.__all.finished` (~20 s; an update is
   usually seconds to a minute). Note `window.__all.errors`. When finished, `window.__all.file` is the name saved in Downloads.
   Close the tab.
3. `node scripts/supplier-amazon-report.js <strive|grs> "<Downloads>\<file>"` — checks the file against Chrome's fingerprint, merges
   (update: new / changed products replace theirs, products gone from the site are dropped), stores the range, then runs Amazon →
   `Downloads\Strive vs Amazon <date>.xlsx` / `Lunar vs Amazon <date>.xlsx`. It prints how many products were read, new, gone and kept.
4. Report briefly: style/colours ranked, how many within 200k / 100k, and the few rows worth a look — good rank + the supplier has
   stock + (we don't stock it, or our pairs are 0). Amazon gives a style's colours ONE shared rank; the supplier's in-stock sizes
   tell them apart. Say what the update changed (new styles, removed).

If the download is refused or blocked, the old way still works: Strive packs `window.__chunks` (~1,000 characters each), Lunar
`window.__parts` shown by `__show(i)` and read with get_page_text — copied exactly, in order, into a scratchpad file (costly: ~80k
characters for a full Lunar read; an update is small).

## Steps (Free Spirit — West Midland)

A full refresh always passes the barcode spreadsheets (`--barcodes`): the stored file then holds them, so the normal run needs none.
(`--refresh` alone re-reads the stock page without them — fewer barcodes; only when the owner says no download.)

No Chrome: the script reads West Midland's stock page itself (utils/wmscSite.js). Takes ~3 minutes.

1. West Midland's stock page has no barcodes; its barcode spreadsheets do (wmsc.co.uk → Retailer Resources → Free Spirit → SS27 / AW24
   BARCODES — `https://cdn.shopify.com/s/files/1/0102/9547/6288/files/Free_Spirit_Barcodes_SS27.xlsx` and `…_AW24.xlsx`, ~15–25 KB).
   Downloading them is the owner's OK each time (ask in one line, naming both files); put them in their own new folder in the session
   scratchpad. If the Retailer Resources page lists a newer season's barcodes, name that file instead.
2. From `bcweb-server`: `node scripts/supplier-amazon-report.js wmsc --barcodes "<SS27.xlsx>,<AW24.xlsx>"` →
   `Downloads\Free Spirit vs Amazon <date>.xlsx`. The files cover only two seasons (2026-12-12: 48 of the 109 styles on the stock
   page), so the script also sweeps Amazon's Free Spirit / Earth Spirit listings and matches them by style number or name — the Note
   column says "matched by number / name, not barcode" on those. The last column is West Midland's cost (sale price if on sale).
3. Report as for Strive. Free Spirit's ranks are mostly OUR Frisco listings: Frisco colours share one rank (152k on 2026-12-12), so a
   Frisco colour listed in that family with no sellers is worth more than its own rank suggests.

## Steps (Adesso, Capollini — West Midland's other brands)

The same as Free Spirit, with the brand's own barcode spreadsheet(s) from Retailer Resources (owner's OK to download each time):
Adesso → `Adesso_AW26_Barcodes.xlsx` + `Adesso_Barcodes_SS27.xlsx` (name the newest seasons listed); Capollini → `Capollini_Barcodes_2026.xlsx`.
`node scripts/supplier-amazon-report.js adesso --barcodes "<AW26.xlsx>,<SS27.xlsx>"` / `… capollini --barcodes "<2026.xlsx>"` →
`Downloads\Adesso vs Amazon <date>.xlsx` / `Capollini vs Amazon <date>.xlsx`. ~5 / ~3 minutes. A Capollini bag is one row, size 'Bag'
(its code is the one in brackets on the stock page: "L200Bag (CB001)" = bag CB001). The Amazon sweep for Adesso searches
"Adesso shoes / boots / sandals / womens" — "Adesso" alone is mostly computer keyboards.
