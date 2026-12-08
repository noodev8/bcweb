/*
=======================================================================================================================================
Util: utils/supplierStockLoad.js — load a supplier's stock list PDF into supplier_stock + set / release Can't get (THE copy)
=======================================================================================================================================
Moved out of scripts/supplier-stock-load.js (owner, 2026-12-08: a button on Products & stock → Rieker stock, routes/supplier-stock-update.js)
so the script and the screen run the same code. The rules are unchanged:
  - The PDF is read by scripts/supplier-stock-rieker-parse.py (PyMuPDF, via PYTHON_BIN), because the stock levels are shaded boxes,
    not text. Run with execFile (async), never execFileSync: on the server a sync call would stall every other request.
  - apply REPLACES every row for that supplier in one transaction — the list is the whole truth for its day — and sets / releases
    "Can't get" on our sizes from the new list (utils/supplierStock.js → applyCantGet, through utils/noSupply.js) in the SAME
    transaction, so the list and the marks never disagree. A dry run works the marks out inside a transaction that is rolled back.
=======================================================================================================================================
*/

const path = require('path');
const { promisify } = require('util');
const execFile = promisify(require('child_process').execFile);
const { pool } = require('../database');
const { withTransaction } = require('./transaction');
const { applyCantGet } = require('./supplierStock');

const PARSERS = { rieker: 'supplier-stock-rieker-parse.py' };
const SUPPLIERS = Object.keys(PARSERS);

// The PDF → { listDate, styles: [{ style, season, cost, sizes }] }. Throws with a plain message when it can't be read.
async function readList(supplier, pdf) {
  if (!PARSERS[supplier]) throw new Error(`No stock list reader for ${supplier}`);
  const python = process.env.PYTHON_BIN;
  if (!python) throw new Error('PYTHON_BIN is not set in .env');
  const { stdout } = await execFile(python, [path.join(__dirname, '..', 'scripts', PARSERS[supplier]), pdf],
    { maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const parsed = JSON.parse(stdout.toString('utf8'));
  // A style printed twice would make the one INSERT hit its own row twice (Postgres refuses) — the later print wins.
  const styles = [...new Map(parsed.styles.map((s) => [s.style, s])).values()];
  if (!parsed.list_date) throw new Error('No date found on the list');
  if (!styles.length) throw new Error('No styles read from the list');
  return { listDate: parsed.list_date, styles };
}

async function replaceList(client, supplier, styles, listDate) {
  await client.query('DELETE FROM supplier_stock WHERE supplier = $1', [supplier]);
  // One set-based insert (no row-by-row): parallel arrays, unnested.
  await client.query(`
    INSERT INTO supplier_stock (supplier, style, season, cost, sizes, list_date)
    SELECT $1, s.style, s.season, s.cost, s.sizes::jsonb, $6::date
      FROM unnest($2::text[], $3::text[], $4::numeric[], $5::text[]) AS s(style, season, cost, sizes)
    ON CONFLICT (supplier, style) DO UPDATE SET season = EXCLUDED.season, cost = EXCLUDED.cost, sizes = EXCLUDED.sizes`,
  [supplier, styles.map((s) => s.style), styles.map((s) => s.season), styles.map((s) => s.cost),
    styles.map((s) => JSON.stringify(s.sizes)), listDate]);
}

// Returns { listDate, styles, inStock, sizes, noCost, liveSizes, marked, released, applied }. `log` gets one line per step.
async function loadList({ supplier, pdf, apply, log = () => {} }) {
  const { listDate, styles } = await readList(supplier, pdf);
  const inStock = styles.filter((s) => Object.keys(s.sizes).length);
  const sizes = inStock.reduce((n, s) => n + Object.keys(s.sizes).length, 0);
  const noCost = styles.filter((s) => s.cost === null).length;
  log(`${supplier}: list of ${listDate} — ${styles.length} styles, ${inStock.length} with stock, ${sizes} sizes in stock`);
  if (noCost) log(`${noCost} styles without a price`);
  const out = { listDate, styles: styles.length, inStock: inStock.length, sizes, noCost, applied: apply };

  if (!apply) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await replaceList(client, supplier, styles, listDate);
      const c = await applyCantGet(client, supplier, false);
      log(`Can't get: ${c.sizes} live sizes — would mark ${c.mark.length}, release ${c.release.length}`);
      return { ...out, liveSizes: c.sizes, marked: c.mark.length, released: c.release.length };
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }
  const c = await withTransaction(async (client) => {
    await replaceList(client, supplier, styles, listDate);
    return applyCantGet(client, supplier, true);
  });
  log(`Can't get: ${c.sizes} live sizes — marked ${c.mark.length}, released ${c.release.length}`);
  return { ...out, liveSizes: c.sizes, marked: c.mark.length, released: c.release.length };
}

module.exports = { loadList, readList, SUPPLIERS };
