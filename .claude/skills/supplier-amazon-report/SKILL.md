---
name: supplier-amazon-report
description: The supplier vs Amazon report — a supplier's whole range (Strive so far) looked up on Amazon by barcode, with rank, Buy Box, our price, our stock and the supplier's stock, as a spreadsheet in Downloads, to spot potential orders. Read only. Use when the owner asks for "the Strive Amazon report", "latest Strive vs Amazon", "Strive range on Amazon", "run the Strive rankings", or a fresh copy of that spreadsheet.
---

# Supplier vs Amazon report

What it's for (owner, 2026-12-11): an idea of potential orders — a style with a good Amazon rank that the supplier has in stock and we
don't stock, or are out of. One standard for every brand lookup (owner: "Lets keep these brand lookups standard"): barcode → Amazon
rank → Buy Box + OUR price, one row per style/colour, best rank first, a spreadsheet in Downloads. **Read only — nothing is stored
or marked.** Strive selling on Amazon itself is no concern (we win the Buy Box on performance often).

Only Strive is wired in (`scripts/supplier-amazon-report.js` → `SUPPLIERS`). UKD was a one-off from its CSVs (memory: ukd-amazon-no-go);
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
