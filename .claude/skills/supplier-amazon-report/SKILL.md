---
name: supplier-amazon-report
description: The supplier vs Amazon report — a supplier's whole range (Strive, Lunar, West Midland's Free Spirit / Adesso / Capollini) looked up on Amazon by barcode, with rank, Buy Box, our price, our stock and the supplier's stock, as a spreadsheet in Downloads, to spot potential orders. Read only. Use when the owner asks for "the Strive Amazon report", "latest Strive vs Amazon", "Strive range on Amazon", "run the Strive rankings", "Free Spirit / Adesso / Capollini / West Midland Amazon ranks", or a fresh copy of that spreadsheet.
---

# Supplier vs Amazon report

What it's for (owner, 2026-12-11): an idea of potential orders — a style with a good Amazon rank that the supplier has in stock and we
don't stock, or are out of. One standard for every brand lookup (owner: "Lets keep these brand lookups standard"): barcode → Amazon
rank → Buy Box + OUR price, one row per style/colour, best rank first, a spreadsheet in Downloads. **Read only — nothing is stored
or marked.** Strive selling on Amazon itself is no concern (we win the Buy Box on performance often).

Wired in (`scripts/supplier-amazon-report.js` → `SUPPLIERS`): Strive, GRS's Lunar range (`grs`, 2026-12-11), and West Midland's Free Spirit (`wmsc`), Adesso (`adesso`) and Capollini (`capollini`) (2026-12-12). UKD was a one-off from its CSVs (memory: ukd-amazon-no-go);
a new supplier means a range reader feeding the same script, so the spreadsheet stays the same.

Tell the owner it takes ~8–10 minutes before starting (~2 to read the site, ~5 for Amazon).

## Steps (Strive)

1. In Chrome (claude-in-chrome skill; a new tab on `https://strivefootwear.com/?country=GB`) run `read-strive-range.js` from this
   folder. It returns at once; check `window.__all.done + '/' + window.__all.total` every ~20 s until `window.__all.finished`.
2. Read the packed range: `window.__chunks.length`, then `window.__chunks[i]` for each i — batch 8 reads per browser_batch call (the
   javascript tool returns only ~1,000 characters a call). Copy every chunk, in order and exactly, into the session scratchpad as
   `strive-range.txt` (chunk 0 starts with the `@fp` fingerprint line). Close the tab.
3. From `bcweb-server`: `node scripts/supplier-amazon-report.js strive "<scratchpad>/strive-range.txt"`. It refuses a copy that
   doesn't match Chrome's fingerprint — re-read the chunk(s) and copy again, never edit the fingerprint. It writes
   `Downloads\Strive vs Amazon <date>.xlsx` (same day overwrites).
4. Report briefly: style/colours ranked, how many within 200k / 100k, and the few rows worth a look — good rank + Strive has stock +
   (we don't stock it, or our pairs are 0). Amazon gives a style's colours ONE shared rank; Strive's in-stock sizes tell them apart.

## Steps (Lunar — GRS)

GRS's trade site grs-footwear.co.uk (Shopify; your Chrome must be logged in — stock is the TRADE status, not Shopify's `available`, which says in stock on pre-order sizes; fixed 2026-12-11, see read-grs-range.js). ~1,300 Lunar products,
~6,800 sizes, so it is bigger: tell the owner ~15 minutes to read the site and ~15 for Amazon before starting. GRS shows no quantities —
"in stock" is in / out only.

1. In Chrome (a new tab on `https://www.grs-footwear.co.uk/`) run `read-grs-range.js` from this folder. Poll
   `window.__all.done + '/' + window.__all.total` every ~60 s until `window.__all.finished`; note `window.__all.errors`.
2. Read the packed range in big pieces: `window.__parts.length`, then for each i run `__show(i)` (javascript tool — it puts the part on
   the page and returns its length) and read it with get_page_text (max_chars 50000). Copy every part, in order and exactly, into the
   scratchpad as `grs-range.txt` (part 0 starts with the `@fp` line). Close the tab.
3. `node scripts/supplier-amazon-report.js grs "<scratchpad>/grs-range.txt"` → `Downloads\Lunar vs Amazon <date>.xlsx`. A copy that
   doesn't match the fingerprint is refused — read the part again.
4. Report as for Strive (rank bands; the few rows worth a look — good rank, GRS in stock, we don't stock it or have 0 pairs).

## Steps (Free Spirit — West Midland)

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
