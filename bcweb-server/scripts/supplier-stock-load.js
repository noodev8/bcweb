/*
=======================================================================================================================================
Script: supplier-stock-load — load a supplier's stock list into supplier_stock (owner, 2026-11-27)
=======================================================================================================================================
Usage:  node scripts/supplier-stock-load.js rieker "C:\Users\UserPC\Downloads\rAvailableStockListReport_271126_0301.pdf"          (dry run)
        node scripts/supplier-stock-load.js rieker "<pdf>" --apply                                                                 (writes)

The same load as Products & stock → Rieker stock (owner, 2026-12-08) — both call utils/supplierStockLoad.js (THE copy: the PDF read by
scripts/supplier-stock-rieker-parse.py, the list replaced, Can't get set / released in the same transaction). The dry run prints how
many sizes it would mark and release. migrations/20261127_supplier_stock.sql.
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { pool } = require('../database');
const { loadList, SUPPLIERS } = require('../utils/supplierStockLoad');

async function main() {
  const [supplier, pdf] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const apply = process.argv.includes('--apply');
  if (!SUPPLIERS.includes(supplier) || !pdf) throw new Error(`usage: node scripts/supplier-stock-load.js <${SUPPLIERS.join('|')}> <pdf> [--apply]`);
  await loadList({ supplier, pdf, apply, log: (line) => console.log(`[supplier-stock-load] ${line}`) });
  console.log(apply ? '  APPLIED' : '  DRY RUN — add --apply to replace the stored list and set the marks');
}

main()
  .then(() => pool.end())
  .catch((err) => { console.error('[supplier-stock-load] FAILED:', err.message); pool.end().finally(() => process.exit(1)); });
