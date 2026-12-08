/*
=======================================================================================================================================
Util: utils/supplierStockUpdate.js — Products & stock → Rieker stock: the "Update" button's run, in the background (owner, 2026-12-08)
=======================================================================================================================================
Owner, 2026-12-08: "in products and stock can we add a section/button that runs the scripts for updating rieker stock and rankings".
One press = what "load the Rieker list" always meant, in the same order (CLAUDE.md):
  1. LIST      the uploaded PDF → supplier_stock, and Can't get set / released on Rieker + Remonte sizes (utils/supplierStockLoad.js,
               applied — the same code as scripts/supplier-stock-load.js --apply). Seconds.
  2. RANKINGS  every style we can get looked up on Amazon → Prospects → Rieker list (utils/supplierAmazonScan.js, applied — the same
               code as scripts/supplier-amazon-scan.js --apply). ~5–10 minutes; the screen follows GET /supplier-stock-update-status.
Step 2 runs only after step 1 is in, so the ranks are always for the list just loaded. A failed step 2 leaves step 1 in place (the list
and the marks are right; press again to re-run both — loading the same list twice changes nothing).
The PDF is written to the OS temp folder for the parser and deleted once read. One run at a time, held in memory (no table — a server
restart forgets the run, not what it wrote). Each step is logged to bclog ('Supplier stock').
=======================================================================================================================================
*/

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { query } = require('../database');
const { loadList } = require('./supplierStockLoad');
const { scanSupplier } = require('./supplierAmazonScan');
const { logActivity } = require('./bclog');
const logger = require('./logger');

const SECTION = 'Supplier stock';
const MAX_LOG = 60;

// The last run: { id, supplier, by, startedAt, finishedAt, state: 'running'|'done'|'failed', step, progress: { done, total } | null,
//   log: [{ at, text }], message, list: loadList's result | null, scan: scanSupplier's result | null }
let job = null;
let seq = 0;
const status = () => (job ? JSON.parse(JSON.stringify(job)) : null);

function say(j, text) {
  j.log.push({ at: new Date().toISOString(), text });
  if (j.log.length > MAX_LOG) j.log.splice(0, j.log.length - MAX_LOG);
}

// Returns { error, message } | { job }. `pdf` = the uploaded file's bytes.
async function start({ by, supplier, pdf, fileName }) {
  if (job && job.state === 'running') return { error: 'BUSY', message: 'An update is already running. Wait for it to finish.' };
  if (!pdf || !pdf.length || String(pdf.subarray(0, 5)) !== '%PDF-') return { error: 'NOT_PDF', message: 'That isn’t a PDF. Pick Rieker’s Available Stock List PDF.' };
  seq += 1;
  job = {
    id: seq, supplier, by, fileName: fileName || null, startedAt: new Date().toISOString(), finishedAt: null, state: 'running',
    step: 'Reading the list', progress: null, log: [], message: null, list: null, scan: null,
  };
  run(job, pdf).catch((e) => logger.error('[supplierStockUpdate]', e.message)); // never throws
  return { job: status() };
}

async function run(j, pdf) {
  const file = path.join(os.tmpdir(), `supplier-stock-${j.supplier}-${Date.now()}.pdf`);
  try {
    await fs.writeFile(file, pdf);
    try {
      j.list = await loadList({ supplier: j.supplier, pdf: file, apply: true, log: (t) => say(j, t) });
    } finally {
      await fs.unlink(file).catch(() => {});
    }
    logActivity({ who: j.by, section: SECTION, log: `${j.supplier} list of ${j.list.listDate} loaded: ${j.list.styles} styles, ${j.list.inStock} with stock; Can't get marked ${j.list.marked}, released ${j.list.released}` });

    j.step = 'Looking each style up on Amazon';
    j.scan = await scanSupplier({ supplier: j.supplier, apply: true, log: (t) => say(j, t), progress: (done, total) => { j.progress = { done, total }; } });
    logActivity({ who: j.by, section: SECTION, log: `${j.supplier} Amazon rankings: ${j.scan.found} of ${j.scan.styles} styles found, ${j.scan.ranked} ranked${j.scan.failed ? `, ${j.scan.failed} searches failed` : ''}` });
    j.state = 'done';
    j.step = 'Done';
  } catch (e) {
    logger.error('[supplierStockUpdate] failed:', e.message);
    j.state = 'failed';
    j.message = j.list
      ? `The list is loaded and Can't get is set, but the Amazon rankings failed: ${e.message}. Press Update again to re-run both.`
      : `Nothing was changed: ${e.message}`;
    logActivity({ who: j.by, section: SECTION, log: `${j.supplier} update failed: ${j.message}` });
  } finally {
    j.finishedAt = new Date().toISOString();
  }
}

// What is stored now, whatever this process remembers: the list's date and when Amazon was last read.
async function stored(supplier) {
  const { rows } = await query(`
    SELECT (SELECT MAX(list_date)::text FROM supplier_stock WHERE supplier = $1) AS list_date,
           (SELECT COUNT(*)::int FROM supplier_stock WHERE supplier = $1) AS styles,
           (SELECT MAX(scanned_at) FROM supplier_amazon WHERE supplier = $1) AS scanned_at,
           (SELECT MAX(list_date)::text FROM supplier_amazon WHERE supplier = $1) AS scanned_list_date,
           (SELECT COUNT(*)::int FROM supplier_amazon WHERE supplier = $1 AND group_rank IS NOT NULL) AS ranked`, [supplier]);
  return rows[0];
}

module.exports = { start, status, stored };
