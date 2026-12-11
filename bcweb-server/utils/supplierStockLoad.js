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
STRIVE (owner, 2026-12-11) has no list: its stock is read off its own website (strivefootwear.com, a Shopify shop) in the owner's
Chrome by Claude — the shop turns away any reader that isn't a browser (tested: a request named BCWEB got 429 on its first call) —
following the strive-stock skill (.claude/skills/strive-stock). Chrome's read is saved as a JSON file and loaded here by the script:
  { "checked_at": ISO time, "products": n read, "sizes": { "<barcode>": pairs, … } }   — every OUR barcode found on the site
  - Matched by BARCODE (skumap.ean, trailing 'B' stripped): Strive's codes (3365W055-8) and UK sizes are not ours. The list is stored
    in OUR terms (style = our groupid, sizes = { our size suffix: pairs }, only pairs > 0), so applyCantGet runs as for Rieker.
  - A barcode not on the site = stock zero, as a style missing from the Rieker PDF.
  - Trade and public stock are the same on the site (owner asked; checked 2026-12-11 on all 92 products, 2,503 sizes) — no login needed.
  - Guards: fewer than half our Strive sizes found on the site, or a read over a day old, loads nothing — a broken read would
    otherwise mark every Strive size Can't get.
=======================================================================================================================================
*/

const path = require('path');
const { promisify } = require('util');
const execFile = promisify(require('child_process').execFile);
const { pool } = require('../database');
const { withTransaction } = require('./transaction');
const fs = require('fs/promises');
const { applyCantGet, CANT_GET_BRANDS } = require('./supplierStock');

const PARSERS = { rieker: 'supplier-stock-rieker-parse.py' };
const SUPPLIERS = Object.keys(PARSERS);                 // the PDF lists — what the Products & stock screen uploads
const ALL_SUPPLIERS = [...SUPPLIERS, 'strive'];          // what the load script takes

// Every live Strive size we carry, with its barcode — what Chrome looks for on Strive's site, and what its read is matched back to.
async function striveSizes() {
  const { rows } = await pool.query(`
    SELECT m.groupid, m.code, SUBSTRING(m.code FROM '[^-]*$') AS size,
           NULLIF(regexp_replace(COALESCE(m.ean, ''), 'B$', ''), '') AS barcode
      FROM skumap m
      JOIN skusummary s ON s.groupid = m.groupid
     WHERE s.brand = ANY($1) AND COALESCE(m.deleted, 0) = 0
     ORDER BY m.code`, [CANT_GET_BRANDS.strive]);
  return rows;
}

// Chrome's read of strivefootwear.com → the list in OUR terms (see the header). Throws with a plain message when it can't be trusted.
async function readStriveSite(file) {
  const site = JSON.parse(await fs.readFile(file, 'utf8'));
  const found = site.sizes || {};
  const at = new Date(site.checked_at);
  if (Number.isNaN(at.getTime())) throw new Error('The Strive read has no checked_at time');
  if (Date.now() - at.getTime() > 24 * 3600 * 1000) throw new Error(`The Strive read is from ${site.checked_at} — over a day old, read the site again`);
  const ours = await striveSizes();
  const onSite = ours.filter((r) => r.barcode && Object.prototype.hasOwnProperty.call(found, r.barcode));
  if (onSite.length < ours.length / 2) {
    throw new Error(`Only ${onSite.length} of our ${ours.length} Strive sizes were found on Strive's site — nothing loaded (a bad read would mark them all Can't get)`);
  }
  const byStyle = new Map();
  for (const r of ours) {
    if (!byStyle.has(r.groupid)) byStyle.set(r.groupid, {});
    const pairs = Number(found[r.barcode] || 0);
    if (pairs > 0) byStyle.get(r.groupid)[r.size] = pairs;
  }
  const listDate = at.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });   // YYYY-MM-DD, London
  return {
    listDate,
    styles: [...byStyle].map(([style, sizes]) => ({ style, season: null, cost: null, sizes })),
    notOnSite: ours.filter((r) => !onSite.includes(r)).map((r) => r.code),
  };
}

// The list → { listDate, styles: [{ style, season, cost, sizes }] }. Throws with a plain message when it can't be read.
async function readList(supplier, pdf) {
  if (supplier === 'strive') return readStriveSite(pdf);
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
  const { listDate, styles, notOnSite } = await readList(supplier, pdf);
  const inStock = styles.filter((s) => Object.keys(s.sizes).length);
  const sizes = inStock.reduce((n, s) => n + Object.keys(s.sizes).length, 0);
  const noCost = styles.filter((s) => s.cost === null).length;
  log(`${supplier}: list of ${listDate} — ${styles.length} styles, ${inStock.length} with stock, ${sizes} sizes in stock`);
  if (noCost && supplier !== 'strive') log(`${noCost} styles without a price`);   // Strive's read carries no prices at all
  if (notOnSite && notOnSite.length) log(`Not on Strive's site (stock zero): ${notOnSite.join(', ')}`);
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

module.exports = { loadList, readList, striveSizes, SUPPLIERS, ALL_SUPPLIERS };
