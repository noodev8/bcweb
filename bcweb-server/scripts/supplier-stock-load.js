/*
=======================================================================================================================================
Script: supplier-stock-load — load a supplier's stock list into supplier_stock (owner, 2026-11-27)
=======================================================================================================================================
Usage:  node scripts/supplier-stock-load.js rieker "C:\Users\UserPC\Downloads\rAvailableStockListReport_271126_0301.pdf"          (dry run)
        node scripts/supplier-stock-load.js rieker "<pdf>" --apply                                                                 (writes)

        STRIVE (owner, 2026-12-11) — no list; its website is read in Chrome (the strive-stock skill, .claude/skills/strive-stock):
        node scripts/supplier-stock-load.js strive --barcodes          prints our live Strive sizes' barcodes (JSON) for Chrome to find
        node scripts/supplier-stock-load.js strive "<read.json>"       dry run of Chrome's read
        node scripts/supplier-stock-load.js strive "<read.json>" --apply

        GRS (Lunar, Lazy Dogz; owner, 2026-12-11) — the same, its website read by the grs-stock skill (.claude/skills/grs-stock):
        node scripts/supplier-stock-load.js grs --barcodes | grs "<read.json>" [--apply]
        node scripts/supplier-stock-load.js grs --prefixes             our style codes' first part ('FLE030'), which GRS's SKUs start
                                                                       with — Chrome opens only those products (1,868 on the site)

        WEST MIDLAND (Free Spirit; owner, 2026-12-12) — its stock pages are read by BCWEB itself, so there is no file (wmsc-stock skill):
        node scripts/supplier-stock-load.js wmsc            dry run
        node scripts/supplier-stock-load.js wmsc --apply

The same load as Products & stock → Rieker stock (owner, 2026-12-08) — both call utils/supplierStockLoad.js (THE copy: the list read,
replaced, Can't get set / released in the same transaction). The dry run prints how many sizes it would mark and release.
migrations/20261127_supplier_stock.sql.
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { pool } = require('../database');
const { loadList, siteSizes, SITES, FETCHED, ALL_SUPPLIERS } = require('../utils/supplierStockLoad');

async function main() {
  const [supplier, file] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const apply = process.argv.includes('--apply');
  if (SITES[supplier] && process.argv.includes('--prefixes')) {
    const rows = await siteSizes(supplier);
    console.log(JSON.stringify([...new Set(rows.map((r) => r.code.split('-')[0].toUpperCase()))]));
    return;
  }
  if (SITES[supplier] && process.argv.includes('--barcodes')) {
    const rows = await siteSizes(supplier);
    const missing = rows.filter((r) => !r.barcode).map((r) => r.code);
    if (missing.length) console.error(`[supplier-stock-load] no barcode (will read as stock zero): ${missing.join(', ')}`);
    console.log(JSON.stringify(rows.filter((r) => r.barcode).map((r) => r.barcode)));
    return;
  }
  if (!ALL_SUPPLIERS.includes(supplier) || (!file && !FETCHED[supplier])) {
    throw new Error(`usage: node scripts/supplier-stock-load.js <${ALL_SUPPLIERS.join('|')}> <file> [--apply]  |  <${Object.keys(SITES).join('|')}> --barcodes | --prefixes`);
  }
  await loadList({ supplier, pdf: file, apply, log: (line) => console.log(`[supplier-stock-load] ${line}`) });
  console.log(apply ? '  APPLIED' : '  DRY RUN — add --apply to replace the stored list and set the marks');
}

main()
  .then(() => pool.end())
  .catch((err) => { console.error('[supplier-stock-load] FAILED:', err.message); pool.end().finally(() => process.exit(1)); });
