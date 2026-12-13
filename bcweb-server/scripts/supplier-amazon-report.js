/*
=======================================================================================================================================
Script: supplier-amazon-report — a supplier's WHOLE RANGE against Amazon, as a spreadsheet in Downloads (owner, 2026-12-11)
=======================================================================================================================================
Usage:  node scripts/supplier-amazon-report.js strive | grs | wmsc | adesso | capollini   (Amazon only — the STORED range, see STORE)
        node scripts/supplier-amazon-report.js strive "<range.txt>"            (writes Downloads\Strive vs Amazon <date>.xlsx)
        node scripts/supplier-amazon-report.js grs "<range.txt>"               (writes Downloads\Lunar vs Amazon <date>.xlsx)
        node scripts/supplier-amazon-report.js strive "<range.txt>" --out "<file.xlsx>"
        node scripts/supplier-amazon-report.js wmsc --barcodes "<a.xlsx>,<b.xlsx>"     (Free Spirit — no range file, see WEST MIDLAND)
        node scripts/supplier-amazon-report.js adesso | capollini --barcodes "<…xlsx>"  (West Midland's other brands, 2026-12-12)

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
  WEST MIDLAND (Free Spirit; owner, 2026-12-12) needs no Chrome and no range file: the range is West Midland's live stock page
     (utils/wmscSite.js — styles in stock, single pairs) plus every style in its barcode spreadsheets (Retailer Resources → Free Spirit
     → SS27 / AW24 BARCODES, read by supplier-barcodes-xlsx.py; a style only there is shown as not in stock). Our own sizes' barcodes
     (skumap.ean) fill in. The two spreadsheets cover only SS27 + AW24 (2026-12-12: 48 of the 109 styles on the stock page), so a size
     with no barcode is looked for in a sweep of Amazon's Free Spirit / Earth Spirit listings (~300, keyword + brand search): matched
     on West Midland's style number in the listing (title / model / part: 'FRS40542', '41585-61', '40535/33'), else on its name — the
     model and every colour word in the title ('Frisco' + 'Blush'). Those rows say "matched by name/number, not barcode" — softer.
     Free Spirit's ranks are mostly OUR listings (2026-12-12: no Free Spirit listing within 100k).
     Rows also carry West Midland's cost (the sale price if on sale) — the last column. Adesso and Capollini (2026-12-12) the same
     way, each from its own page + barcode spreadsheet(s); a Capollini bag is one row, size 'Bag'.
  STORE (owner, 2026-12-13): the supplier side (sizes, barcodes, its stock, its cost) is kept, latest only, in supplier-data/<supplier>.json
     at the repo root — gitignored (the repo is public; each machine builds its own). With no range file / --barcodes / --refresh the
     report reads that file and touches only Amazon; the supplier's stock is then as of the stored date (the spreadsheet says so).
     A range file (strive, grs), or --barcodes / --refresh (wmsc, adesso, capollini) = a full refresh: read the supplier, overwrite the file.
     UPDATE (2026-12-13): the Chrome readers take a date (--since prints it) and open only products changed since, plus an @all list
     of every handle — so a refresh adds new styles / sizes and drops removed ones without re-reading the whole range. They save the
     packed file straight to Downloads (no hand copy).
     Each run also keeps its Amazon read, latest only, in supplier-data/<supplier>-amazon.json (range + best + offers, the
     spreadsheet's input) — so a look at the existing figures needs no pull at all.
     OFFERS only for colours ranked within 500k (or unranked) since 2026-12-13 — --all-offers reads every colour.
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
const wmscSite = require('../utils/wmscSite');

// prefix = the supplier's own barcode start: a packed barcode is its last 6 digits when it begins with it (see the range readers).
const SUPPLIERS = {
  strive: { name: 'Strive', brands: ['Strive'], prefix: '5056058' },
  grs: { name: 'Lunar', brands: ['Lunar'], prefix: '5052149' },   // GRS's Lunar range; our Lunar sizes by barcode
  // West Midland's brands (no range file — see WEST MIDLAND above). name = its brand page (utils/wmscSite.js → BRAND_PAGES).
  wmsc: { name: 'Free Spirit', brands: ['Free Spirit'], fetched: true, sweep: [['Free Spirit', 'Free Spirit'], ['Free Spirit sandals', 'Free Spirit'],
    ['Free Spirit shoes', 'Free Spirit'], ['Free Spirit boots', 'Free Spirit'], ['Earth Spirit', 'Earth Spirit']] },
  adesso: { name: 'Adesso', brands: ['Adesso'], fetched: true, sweep: [['Adesso shoes', 'Adesso'], ['Adesso boots', 'Adesso'],
    ['Adesso sandals', 'Adesso'], ['Adesso womens', 'Adesso']] },   // 'Adesso' alone is mostly computer keyboards
  capollini: { name: 'Capollini', brands: ['Capollini'], fetched: true, sweep: [['Capollini', 'Capollini'], ['Capollini shoes', 'Capollini'],
    ['Capollini bag', 'Capollini']] },
};
// The stored supplier side (see STORE) — repo root, gitignored.
const STORE_DIR = path.join(__dirname, '..', '..', 'supplier-data');
const storeFile = (supplier) => path.join(STORE_DIR, `${supplier}.json`);
const londonDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

const OFFERS_MAX_RANK = 500000;

const strip = (e) => String(e || '').replace(/^0+/, '');
const ck = (b12) => { let s = 0; for (let i = 0; i < 12; i++) s += (+b12[i]) * (i % 2 ? 3 : 1); return b12 + ((10 - (s % 10)) % 10); };
const inc = (b) => ck(String(BigInt(b.slice(0, 12)) + 1n).padStart(12, '0'));

// The packed read (see read-strive-range.js) → [{ h, title, colour, size, barcode, avail }], refused unless it matches its fingerprint.
function unpack(text, prefix) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const fp = lines[0] && lines[0].startsWith('@fp ') ? lines.shift().split(' ').slice(1) : null;
  if (!fp) throw new Error('No @fp fingerprint line at the top of the range file');
  // Update mode (2026-12-13): '@since <date>' ('' = everything read) and '@all <every handle on the site>' — outside the fingerprint.
  let since = '';
  let all = null;
  while (lines[0] && (lines[0].startsWith('@since') || lines[0].startsWith('@all'))) {
    const l = lines.shift();
    if (l.startsWith('@since')) since = l.slice(6).trim();
    else all = l.slice(4).trim().split(',').filter(Boolean);
  }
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
  out.since = since;
  out.all = all;
  return out;
}

// West Midland's name → model ('Frisco', 'Juliet 2') + colour ('Aqua Sky'); 'A/Boot', 'Sandal' … are kind, not colour.
const KIND = /\b(a\/boot|boot|shoe|sandal)\b/gi;
const normSize = (s) => (/^\d+(\.\d+)?$/.test(String(s).trim()) ? String(Number(s)) : 'Bag');   // 'Qty' (site) / 'BAG' (file) = a bag
function splitName(name, bag) {
  if (bag) return { model: 'Bag', colour: name.replace(/\s*\bbag\b\s*/gi, ' ').trim() };
  const w = name.replace(KIND, '').replace(/\s+/g, ' ').trim().split(' ');
  const n = w[1] && /^\d+$/.test(w[1]) ? 2 : 1;
  return { model: w.slice(0, n).join(' '), colour: w.slice(n).join(' ') };
}

// West Midland's range (see the header) → [{ h, title, colour, size, barcode, avail, cost }]. Sizes without a barcode get a stand-in
// key ('WMSC 41337 4') so the spreadsheet never takes two of them for the same size.
async function wmscRange(sup, files) {
  let codes = [];
  if (files.length) {
    if (!process.env.PYTHON_BIN) throw new Error('PYTHON_BIN is not set in .env');
    const { stdout } = await execFile(process.env.PYTHON_BIN, [path.join(__dirname, 'supplier-barcodes-xlsx.py'), ...files], { windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    codes = JSON.parse(stdout).map((c) => ({ ...c, size: normSize(c.size) }));
  }
  const site = new Map((await wmscSite.readBrand(sup.name)).map((i) => [i.style, i]));
  // Our own barcodes, by West Midland style + size (our code's first part / suffix).
  const ours = (await pool.query(`
    SELECT split_part(m.groupid, '-', 1) AS style, SUBSTRING(m.code FROM '[^-]*$') AS size,
           regexp_replace(COALESCE(m.ean, ''), 'B$', '') AS bc
      FROM skumap m JOIN skusummary s ON s.groupid = m.groupid
     WHERE s.brand = ANY($1) AND COALESCE(m.deleted, 0) = 0`, [sup.brands])).rows;
  const bcOf = new Map();
  for (const c of codes) if (c.style) bcOf.set(`${c.style}|${c.size}`, c.barcode);
  for (const o of ours) if (/^\d{13}$/.test(o.bc) && !bcOf.has(`${o.style}|${normSize(o.size)}`)) bcOf.set(`${o.style}|${normSize(o.size)}`, o.bc);
  // "Capollini CB016 Black Patent Bag Bag" / "Free Spirit 41900 Aruba Monks Robe Sandal Size 3" → the name after brand + style.
  const names = new Map(codes.map((c) => [c.style, c.name.slice(sup.name.length).trim().replace(/^\S+\s+/, '').replace(/\s+(Size\s+\S+|Bag)$/i, '')]));
  const styles = new Set([...site.keys(), ...codes.map((c) => c.style).filter(Boolean)]);
  const out = [];
  for (const st of styles) {
    const item = site.get(st);
    const siteSizes = new Map(item ? Object.entries(item.sizes).map(([k, v]) => [normSize(k), v]) : []);
    const sizes = new Set([...siteSizes.keys(), ...codes.filter((c) => c.style === st).map((c) => c.size)]);
    const { model, colour } = splitName(item ? item.name : names.get(st) || st, sizes.has('Bag'));
    for (const size of sizes) {
      out.push({
        h: st, title: `${st} ${model}`, colour, size, barcode: bcOf.get(`${st}|${size}`) || `WMSC ${st} ${size}`,
        avail: !!(siteSizes.get(size) && siteSizes.get(size).pairs > 0), cost: item ? wmscSite.cost(item) : null,
      });
    }
  }
  return out;
}

// Sizes the EAN lookup didn't find: Amazon's Free Spirit listings, matched on the style number, else the name (see the header).
async function sweepMatch(sup, range, mkt) {
  const listings = new Map();
  for (const [keywords, brand] of sup.sweep) {
    let pageToken;
    let pages = 0;
    do {
      await sp.sleep(700);
      const res = await sp.spGet('/catalog/2022-04-01/items', {
        keywords: [keywords], brandNames: [brand], marketplaceIds: mkt, includedData: 'summaries,identifiers,salesRanks,attributes', pageSize: 20, pageToken,
      });
      for (const it of res.items || []) {
        const s = (it.summaries || [])[0] || {};
        const ids = [];
        for (const g of it.identifiers || []) for (const id of g.identifiers || []) ids.push(strip(id.identifier));
        listings.set(it.asin, { asin: it.asin, text: [s.modelNumber, (it.attributes?.part_number || [{}])[0].value, s.itemName].filter(Boolean).join(' '),
          title: s.itemName || '', rank: fashionRank(it, mkt) ?? 0, ids });
      }
      pageToken = res.pagination && res.pagination.nextToken;
    } while (pageToken && ++pages < 40);
  }
  const known = new Set(range.filter((r) => r.asin).map((r) => r.asin));
  const styles = [...new Set(range.map((r) => r.h))];
  const words = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !['lea', 'multi'].includes(w));
  let matched = 0;
  for (const l of listings.values()) {
    if (known.has(l.asin)) continue;
    let st = styles.find((x) => new RegExp(`(?<!\\d)${x}(?!\\d)`).test(l.text));
    let how = 'number';
    if (!st) {
      const t = ` ${words(l.title).join(' ')} `;
      st = styles.find((x) => { const r = range.find((y) => y.h === x); return [...words(r.title.replace(/^\S+ /, '')), ...words(r.colour)].every((w) => t.includes(` ${w} `)); });
      how = 'name';
    }
    if (!st) continue;
    const m = l.title.match(/(?:size\s*|uk\s*)(\d+(?:\.5)?)\b|\b(\d+(?:\.5)?)\s*uk\b/i);
    const size = m ? String(Number(m[1] || m[2])) : null;
    const rows = range.filter((r) => r.h === st && !r.asin);
    const r = rows.find((x) => x.size === size) || (size ? null : rows[0]);
    if (!r) continue;
    Object.assign(r, { asin: l.asin, rank: l.rank, match: how });
    matched++;
  }
  console.log(`[report] Amazon sweep: ${listings.size} ${sup.name} listings, ${matched} sizes matched by number / name`);
}

async function main() {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const outArg = outAt >= 0 ? args[outAt + 1] : null;
  const bcAt = args.indexOf('--barcodes');
  const bcFiles = bcAt >= 0 ? String(args[bcAt + 1] || '').split(',').filter(Boolean) : [];
  const [supplier, file] = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1) && (bcAt < 0 || i !== bcAt + 1));
  const sup = SUPPLIERS[supplier];
  if (!sup) throw new Error(`usage: node scripts/supplier-amazon-report.js <${Object.keys(SUPPLIERS).join('|')}> [<range.txt>] [--out <xlsx>]  |  wmsc [--barcodes <a.xlsx>,<b.xlsx>] [--refresh]`);
  const refresh = sup.fetched ? (bcFiles.length > 0 || args.includes('--refresh')) : !!file;
  let range;
  let readOn;
  if (args.includes('--since')) {
    // The date to put in the range reader's __SINCE__: a day before the stored read, so nothing changed that day is missed.
    if (!fs.existsSync(storeFile(supplier))) { console.log(''); return; }
    const d = new Date(`${JSON.parse(fs.readFileSync(storeFile(supplier), 'utf8')).read_on}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    console.log(d.toISOString().slice(0, 10));
    return;
  }
  if (refresh) {
    range = sup.fetched ? await wmscRange(sup, bcFiles) : unpack(fs.readFileSync(file, 'utf8'), sup.prefix);
    if (!sup.fetched && range.since) {
      // Update: the products read are new / changed; the rest come from the stored range unless the site no longer lists them.
      if (!fs.existsSync(storeFile(supplier))) throw new Error('An update read needs a stored range — run the reader with __SINCE__ = \'\' (full read)');
      if (!range.all || !range.all.length) throw new Error('The update read has no @all line — read again');
      const stored = JSON.parse(fs.readFileSync(storeFile(supplier), 'utf8')).range;
      const onSite = new Set(range.all);
      const reread = new Set(range.map((r) => r.h));
      const kept = stored.filter((r) => onSite.has(r.h) && !reread.has(r.h));
      const before = new Set(stored.map((r) => r.h));
      const gone = [...before].filter((h) => !onSite.has(h)).length;
      const added = [...reread].filter((h) => !before.has(h)).length;
      console.log(`[report] update since ${range.since}: ${reread.size} products read (${added} new), ${gone} gone from the site, ${new Set(kept.map((r) => r.h)).size} kept as stored`);
      range = [...kept, ...range];
    }
    readOn = londonDay();
    fs.mkdirSync(STORE_DIR, { recursive: true });
    fs.writeFileSync(storeFile(supplier), JSON.stringify({ supplier, read_on: readOn, range }));
    console.log(`[report] stored: ${storeFile(supplier)}`);
  } else {
    if (!fs.existsSync(storeFile(supplier))) throw new Error(`No stored ${sup.name} range on this machine (${storeFile(supplier)}) — run a full refresh first`);
    ({ range, read_on: readOn } = JSON.parse(fs.readFileSync(storeFile(supplier), 'utf8')));
    console.log(`[report] stored range from ${readOn} — supplier not read`);
  }
  console.log(`[report] range: ${range.length} sizes, ${range.filter((r) => r.avail).length} in stock at ${sup.name} (as of ${readOn})`);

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
  if (sup.sweep) await sweepMatch(sup, range, mkt);

  // The best-ranked size of each style/colour → offers.
  const best = new Map();
  for (const r of range) {
    const k = `${r.h}|${r.colour}`;
    const b = best.get(k);
    const better = r.asin && (!b || ((r.rank > 0) && (!(b.rank > 0) || r.rank < b.rank)));
    if (better) best.set(k, r);
  }
  // Offers only for colours ranked within OFFERS_MAX_RANK (owner, 2026-12-13): the slow step (11 s a batch), and a colour ranked
  // beyond it is rarely worth a look. Unranked colours are still read. --all-offers reads every colour, as before.
  const allOffers = args.includes('--all-offers');
  const wanted = [...best.values()].filter((b) => allOffers || !(b.rank > OFFERS_MAX_RANK));
  if (!allOffers) console.log(`[report] offers skipped for ${best.size - wanted.length} colours ranked beyond ${OFFERS_MAX_RANK / 1000}k (--all-offers reads them)`);
  const asins = [...new Set(wanted.map((b) => b.asin))];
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
  const today = londonDay();
  const out = outArg || path.join(os.homedir(), 'Downloads', `${sup.name} vs Amazon ${today}.xlsx`);
  const tmp = path.join(os.tmpdir(), `supplier-amazon-report-${Date.now()}.json`);
  const result = {
    supplier: sup.name, date: today, source: `${sup.fetched ? "West Midland's stock page (single pairs)" : 'its website'}, read ${readOn}`, rank_solid: RANK_SOLID, rank_urgent: RANK_URGENT, range,
    best: [...best].map(([k, b]) => ({ k, barcode: b.barcode, asin: b.asin, size: b.size, rank: b.rank, match: b.match || null, offers: offers.get(b.asin) || null })),
  };
  fs.writeFileSync(tmp, JSON.stringify(result));
  // The latest Amazon read too (latest only), so the report can be looked at again without pulling anything (see STORE).
  fs.mkdirSync(STORE_DIR, { recursive: true });
  fs.writeFileSync(path.join(STORE_DIR, `${supplier}-amazon.json`), JSON.stringify({ ...result, supplier_read_on: readOn }));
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
