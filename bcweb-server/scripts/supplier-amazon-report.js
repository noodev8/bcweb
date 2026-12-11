/*
=======================================================================================================================================
Script: supplier-amazon-report — a supplier's WHOLE RANGE against Amazon, as a spreadsheet in Downloads (owner, 2026-12-11)
=======================================================================================================================================
Usage:  node scripts/supplier-amazon-report.js strive "<range.txt>"            (writes Downloads\Strive vs Amazon <date>.xlsx)
        node scripts/supplier-amazon-report.js grs "<range.txt>"               (writes Downloads\Lunar vs Amazon <date>.xlsx)
        node scripts/supplier-amazon-report.js strive "<range.txt>" --out "<file.xlsx>"

"Can we make this standard of some kind so I can ask you for the latest report when needed?" — the supplier-amazon-report skill
(.claude/skills/supplier-amazon-report) runs it on request. READ ONLY: nothing is stored or marked (owner: brand lookups are one
standard, done ad hoc — like the UKD scan). To spot a potential order: a good rank, the supplier has stock, we don't stock it / are out.

  1. RANGE — Strive's range read off its website in Chrome (the shop refuses non-browser readers), packed by the skill's
     read-strive-range.js and copied to <range.txt>. GRS's Lunar range (owner, 2026-12-11, grs-footwear.co.uk) the same way by
     read-grs-range.js — same packing, its own barcode prefix (PREFIX below). Unpacked here and CHECKED against the fingerprint Chrome put on its first line
     (sizes, valid barcodes, barcode sum, in stock, products): a copy that differs in one digit is refused.
  2. OURS — by barcode (skumap.ean, trailing 'B' stripped): our code, sellable pairs, Amazon price (amzfeed.amzprice), FBA units.
  3. AMAZON — catalog search by EAN, 20 a call, 600 ms apart (as utils/amzBarcodeLookup.js); Fashion rank = utils/amzBuyBox.js →
     fashionRank. The best-ranked size of each style/colour then has its offers read (Buy Box, FBA / FBM sellers, Amazon itself),
     20 a batch, 11 s apart (utils/amzProspectRead.js → readOffers). Amazon gives a style's colours one shared rank, so the
     supplier's in-stock sizes are what tell the colours apart. Bands = utils/amzRank.js (Amazon Order's Ranked tag).
  4. SPREADSHEET — scripts/supplier-amazon-report-xlsx.py (openpyxl, via PYTHON_BIN): Styles (one row per style/colour, best rank
     first) and Sizes. ~2,500 sizes ≈ 2 min of catalog calls + ~3 min of offers.
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const os = require('os');
const path = require('path');
const { promisify } = require('util');
const execFile = promisify(require('child_process').execFile);
const { pool } = require('../database');
const sp = require('../utils/amzSpApi');
const { fashionRank } = require('../utils/amzBuyBox');
const { readOffers } = require('../utils/amzProspectRead');
const { RANK_SOLID, RANK_URGENT } = require('../utils/amzRank');

// prefix = the supplier's own barcode start: a packed barcode is its last 6 digits when it begins with it (see the range readers).
const SUPPLIERS = {
  strive: { name: 'Strive', brands: ['Strive'], prefix: '5056058' },
  grs: { name: 'Lunar', brands: ['Lunar'], prefix: '5052149' },   // GRS's Lunar range; our Lunar sizes by barcode
};
const strip = (e) => String(e || '').replace(/^0+/, '');
const ck = (b12) => { let s = 0; for (let i = 0; i < 12; i++) s += (+b12[i]) * (i % 2 ? 3 : 1); return b12 + ((10 - (s % 10)) % 10); };
const inc = (b) => ck(String(BigInt(b.slice(0, 12)) + 1n).padStart(12, '0'));

// The packed read (see read-strive-range.js) → [{ h, title, colour, size, barcode, avail }], refused unless it matches its fingerprint.
function unpack(text, prefix) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const fp = lines[0] && lines[0].startsWith('@fp ') ? lines.shift().split(' ').slice(1) : null;
  if (!fp) throw new Error('No @fp fingerprint line at the top of the range file');
  const out = [];
  let prod = null;
  for (const line of lines) {
    if (line[0] === '#') {
      const [h, title, sizes] = line.slice(1).split('|');
      // No title packed (GRS: 1,300 products, the handle says it) → the handle, in words.
      prod = { h, title: title || h.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), sizes: sizes.split(',') };
      continue;
    }
    const [colour, bits, toks] = line.split('|');
    const codes = [];
    let prev = null;
    for (const t of toks.split(',')) {
      if (t === '-') { codes.push(null); continue; }
      if (t.startsWith('+')) { for (let i = 0; i < Number(t.slice(1)); i++) { prev = inc(prev); codes.push(prev); } continue; }
      const b = t.startsWith('!') ? t.slice(1) : `${prefix}${t}`;
      codes.push(b);
      prev = b;
    }
    if (!prod || codes.length !== prod.sizes.length || bits.length !== prod.sizes.length) throw new Error(`Bad line under ${prod && prod.h}: ${line}`);
    prod.sizes.forEach((s, i) => { if (codes[i] !== null) out.push({ h: prod.h, title: prod.title, colour, size: s, barcode: codes[i], avail: bits[i] === '1' }); });
  }
  const ok = out.filter((x) => /^\d{13}$/.test(x.barcode));
  const got = [out.length, ok.length, ok.reduce((a, x) => a + BigInt(x.barcode), 0n).toString(), out.filter((x) => x.avail).length,
    new Set(out.map((x) => x.h)).size].map(String);
  if (got.join(' ') !== fp.join(' ')) throw new Error(`The copy doesn't match Chrome's read (got ${got.join(' ')}, Chrome said ${fp.join(' ')}) — copy the chunks again`);
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const outArg = outAt >= 0 ? args[outAt + 1] : null;
  const [supplier, file] = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));
  const sup = SUPPLIERS[supplier];
  if (!sup || !file) throw new Error(`usage: node scripts/supplier-amazon-report.js <${Object.keys(SUPPLIERS).join('|')}> <range.txt> [--out <xlsx>]`);
  const range = unpack(fs.readFileSync(file, 'utf8'), sup.prefix);
  console.log(`[report] range: ${range.length} sizes, ${range.filter((r) => r.avail).length} in stock at ${sup.name}`);

  // OURS, by barcode.
  const ours = (await pool.query(`
    SELECT regexp_replace(COALESCE(m.ean, ''), 'B$', '') AS bc, m.code, m.groupid,
           COALESCE((SELECT SUM(qty) FROM localstock l WHERE l.code = m.code AND l.ordernum = '#FREE' AND COALESCE(l.deleted, 0) = 0
                     AND l.qty > 0), 0)::int AS pairs,
           NULLIF(f.amzprice, '')::numeric AS our_price, COALESCE(f.amzlive, 0)::int AS fba
      FROM skumap m
      JOIN skusummary s ON s.groupid = m.groupid
      LEFT JOIN amzfeed f ON f.code = m.code
     WHERE s.brand = ANY($1) AND COALESCE(m.deleted, 0) = 0`, [sup.brands])).rows;
  const ourBy = new Map(ours.filter((o) => o.bc).map((o) => [o.bc, o]));

  // AMAZON — catalog by EAN.
  const mkt = sp.marketplaceId();
  const eans = [...new Set(range.map((r) => r.barcode).filter((b) => /^\d{13}$/.test(b)))];
  const hit = new Map();
  let failed = 0;
  for (let i = 0; i < eans.length; i += 20) {
    if (i) await sp.sleep(600);
    try {
      const res = await sp.spGet('/catalog/2022-04-01/items', {
        identifiers: eans.slice(i, i + 20), identifiersType: 'EAN', marketplaceIds: mkt, includedData: 'summaries,identifiers,salesRanks', pageSize: 20,
      });
      for (const it of res.items || []) {
        const h = { asin: it.asin, rank: fashionRank(it, mkt) ?? 0 };
        for (const g of it.identifiers || []) for (const id of g.identifiers || []) if (!hit.has(strip(id.identifier))) hit.set(strip(id.identifier), h);
      }
    } catch (err) { failed++; console.log(`[report] catalog batch failed — ${err.message}`); }
    if ((i / 20) % 25 === 0) console.log(`[report] catalog ${i} / ${eans.length}`);
  }
  for (const r of range) {
    const h = hit.get(strip(r.barcode));
    r.asin = h ? h.asin : null;
    r.rank = h ? h.rank : null;
    const o = ourBy.get(r.barcode);
    if (o) Object.assign(r, { our_code: o.code, our_group: o.groupid, our_pairs: o.pairs, our_price: o.our_price === null ? null : Number(o.our_price), our_fba: o.fba });
  }
  console.log(`[report] on Amazon: ${range.filter((r) => r.asin).length} of ${range.length} sizes${failed ? ` (${failed} batches failed)` : ''}`);

  // The best-ranked size of each style/colour → offers.
  const best = new Map();
  for (const r of range) {
    const k = `${r.h}|${r.colour}`;
    const b = best.get(k);
    const better = r.asin && (!b || ((r.rank > 0) && (!(b.rank > 0) || r.rank < b.rank)));
    if (better) best.set(k, r);
  }
  const asins = [...new Set([...best.values()].map((b) => b.asin))];
  const offers = new Map();
  for (let i = 0; i < asins.length; i += 20) {
    if (i) await sp.sleep(11000);
    try {
      const res = await sp.spPost('/batches/products/pricing/v0/itemOffers', {
        requests: asins.slice(i, i + 20).map((a) => ({ uri: `/products/pricing/v0/items/${a}/offers`, method: 'GET', MarketplaceId: mkt, ItemCondition: 'New' })),
      });
      for (const x of res?.responses || []) { const p = x.body?.payload; if (p?.ASIN) offers.set(p.ASIN, readOffers(p.Summary, p.Offers)); }
    } catch (err) { console.log(`[report] offers batch failed — ${err.message} (those colours keep rank only)`); }
    console.log(`[report] offers ${Math.min(i + 20, asins.length)} / ${asins.length}`);
  }

  // SPREADSHEET.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const out = outArg || path.join(os.homedir(), 'Downloads', `${sup.name} vs Amazon ${today}.xlsx`);
  const tmp = path.join(os.tmpdir(), `supplier-amazon-report-${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify({
    supplier: sup.name, date: today, rank_solid: RANK_SOLID, rank_urgent: RANK_URGENT, range,
    best: [...best].map(([k, b]) => ({ k, barcode: b.barcode, asin: b.asin, size: b.size, rank: b.rank, offers: offers.get(b.asin) || null })),
  }));
  if (!process.env.PYTHON_BIN) throw new Error('PYTHON_BIN is not set in .env');
  try {
    const { stdout } = await execFile(process.env.PYTHON_BIN, [path.join(__dirname, 'supplier-amazon-report-xlsx.py'), tmp, out], { windowsHide: true });
    process.stdout.write(stdout);
  } finally { fs.unlinkSync(tmp); }
  console.log(`[report] written: ${out}`);
}

main()
  .then(() => pool.end())
  .catch((err) => { console.error('[report] FAILED:', err.message); pool.end().finally(() => process.exit(1)); });
