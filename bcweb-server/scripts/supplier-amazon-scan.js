/*
=======================================================================================================================================
Script: supplier-amazon-scan — look up every supplier style we CAN GET on Amazon (owner, 2026-11-27)
=======================================================================================================================================
Usage:  node scripts/supplier-amazon-scan.js rieker            (dry run — scans, prints, writes nothing)
        node scripts/supplier-amazon-scan.js rieker --apply    (scans and replaces supplier_amazon for that supplier)

The same scan as Products & stock → Rieker stock (owner, 2026-12-08) — both call utils/supplierAmazonScan.js (THE copy: the rules, the
rates, ~5–10 minutes). Run straight after "load the Rieker list" (scripts/supplier-stock-load.js).
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { pool } = require('../database');
const { scanSupplier, SCAN_SUPPLIERS } = require('../utils/supplierAmazonScan');

async function main() {
  const supplier = process.argv[2];
  const apply = process.argv.includes('--apply');
  if (!SCAN_SUPPLIERS.includes(supplier)) throw new Error(`usage: node scripts/supplier-amazon-scan.js <${SCAN_SUPPLIERS.join('|')}> [--apply]`);
  await scanSupplier({ supplier, apply, log: (line) => console.log(`[supplier-amazon-scan] ${line}`) });
  console.log(apply ? '  APPLIED' : '  DRY RUN — add --apply to store it');
}

main()
  .then(() => pool.end())
  .catch((err) => { console.error('[supplier-amazon-scan] FAILED:', err.message); pool.end().finally(() => process.exit(1)); });
