/*
=======================================================================================================================================
Script: keepa — Amazon from the RANKING side: new brands to approach (owner, 2026-12-13) — the /keepa skill runs it
=======================================================================================================================================
"Flip this on its head … look at it from the Amazon ranking point of view … My job would then see if I can source." The supplier
reports start from a supplier's range; this starts from Amazon's Fashion Best Sellers and asks which BRANDS rank well that we don't
carry (Shepherd slippers — Fashion 10,672 — the kind of find). Keepa (utils/keepaApi.js) gives what Amazon's API can't: the ranked
list itself and who sells what. Everything else is read free from our own Amazon access (utils/amzSpApi.js).

Usage (from bcweb-server):
  node scripts/keepa.js status                                   is Keepa on? tokens now; keeps the root categories (1 token)
  node scripts/keepa.js lists                                    what's stored in keepa-data/ (free)
  node scripts/keepa.js fashion [--month 11 --year 2025] [--group Shoes] [--go]
                                                                 pull the Fashion Best Sellers list — today's, or a past month's
                                                                 (one per style, up to 500,000) → keepa-data/ (50 tokens)
  node scripts/keepa.js brands [<list>] [--top 200000] [--compare <list>] [--all-groups] [--offers-max 2000] [--no-offers]
                                                                 FREE — the brand sheet in Downloads (see BRANDS)
  node scripts/keepa.js shops [--max 50] [--go]                  shops like ours and the brands they carry → Downloads (~60 tokens)
  node scripts/keepa.js who-sells "<brand>" [--go]               every UK seller of a brand, with business name / address (~60 tokens)
  node scripts/keepa.js seller <SELLERID,…> [--go]               who a seller ID is: name, business, address, top brands (1 each)
  node scripts/keepa.js monthly <ASIN,ASIN,…|file.txt> [--go]    Amazon's "bought in past month" + rank now / 90-day average (1 a size)
  node scripts/keepa.js items [<list>] [--top 200] [--go]        the list's top N items, ALL of Fashion, with Keepa's data for each
                                                                 (see ITEMS) → keepa-data/ + Downloads (1 token an item)

TOKENS: a command that spends tokens says what it will cost and STOPS unless --go is given (owner: "make sure we dont waste the
  calls"). `status` (1 token) needs no --go. utils/keepaApi.js waits for the refill rather than run the balance negative.
STORE (repo root, gitignored like supplier-data/ — the repo is public): keepa-data/ holds every pulled list, dated, never overwritten
  by a later pull: fashion-2026-12-14.json (today's), fashion-2025-11.json (a past month), plus each list's free Amazon read
  (<list>.amazon.json — brand, title, Fashion rank today, display group; resumable) and offers (<list>.offers.json). A cancelled
  Keepa subscription leaves all of it usable: `brands` needs no Keepa at all.
BRANDS: the list's first --top styles (default 200,000 — Keepa's list is one size per style, best first), each looked up on Amazon by
  ASIN (20 a call, 600 ms apart, ~18 a second: 200k ≈ 3 hours — an overnight job, saved as it goes, so a stopped run carries on).
  Shoes only (Amazon's display group) unless --all-groups. Rank = Amazon's Fashion rank today (utils/amzBuyBox.js → fashionRank) for
  today's list; for a PAST month's list the place in that month's list stands in (Amazon can't say what the rank was then). Brands
  are grouped by name (case ignored); "we carry" = the name is a skusummary brand. Each brand we don't carry gets its best style's
  offers read (Buy Box, FBA / FBM sellers, Amazon itself — utils/amzProspectRead.js → readOffers; 20 a batch, 11 s apart) — ONE seller
  is usually the brand selling its own stock (nothing to buy wholesale), several is the sign others buy it in. --compare adds a past
  list's count per brand ("did it rank last winter too?").
ITEMS (owner, 2026-12-13: "I want lists … not restrict myself to shoes … I want data"): the list's first --top items in Keepa's order
  (default 200), every group (clothes, bags, shoes …), each read from Keepa's product data (1 token each, 100 a call; at the Starter
  plan's 20 a minute, 10k ≈ 8 hours — an overnight job). Kept in keepa-data/<list>.items.json, one record per ASIN, saved after every
  call so a stopped run carries on and a bigger --top only buys the items not yet read. Per item: rank now / 90-day average, price
  (Buy Box, Amazon, cheapest new) now / 90-day average, new offers, "bought in past month", rating / reviews (as Keepa last saw
  them), listed since, category, colour / size, parent. Sheet: one row per item, in Keepa's order.
READ ONLY towards our database (it reads skusummary brands). Writes only keepa-data/ and the spreadsheet in Downloads.
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const os = require('os');
const path = require('path');
const { promisify } = require('util');
const execFile = promisify(require('child_process').execFile);
const { pool } = require('../database');
const keepa = require('../utils/keepaApi');
const sp = require('../utils/amzSpApi');
const { fashionRank } = require('../utils/amzBuyBox');
const { readOffers } = require('../utils/amzProspectRead');

const STORE_DIR = path.join(__dirname, '..', '..', 'keepa-data');
const store = (name) => path.join(STORE_DIR, name);
const londonDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
const BANDS = [10000, 50000, 100000, 200000];
const fmt = (n) => Number(n).toLocaleString('en-GB');

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f, d = null) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d; };
const VALUE_OPTS = new Set(['--month', '--year', '--group', '--top', '--compare', '--offers-max', '--out', '--max']);
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && VALUE_OPTS.has(args[i - 1])));

// A paid command without --go: say what it would cost and stop.
function dryRun(what, tokens) {
  if (flag('--go')) return false;
  console.log(`[keepa] DRY RUN — ${what} would cost about ${tokens} token${tokens === 1 ? "" : "s"}. Add --go to spend them.`);
  return true;
}
function tokensLine() {
  const s = keepa.status();
  console.log(`[keepa] tokens used this run: ${keepa.spent()}${s ? ` · left now: ${fmt(s.tokensLeft)} (plan makes ${s.refillRate} a minute)` : ''}`);
}

// ---- status / lists -------------------------------------------------------------------------------------------------------------
async function status() {
  const roots = await keepa.rootCategories();
  const list = Object.values(roots).map((c) => ({ id: c.catId, name: c.name, group: c.websiteDisplayGroup || null }));
  writeJson(store('categories.json'), { pulled_on: londonDay(), roots: list });
  const s = keepa.status();
  console.log(`[keepa] Keepa is ON — plan makes ${s.refillRate} tokens a minute (holds up to ${fmt(s.refillRate * 60)}), ${fmt(s.tokensLeft)} left now`);
  const f = list.find((c) => /^fashion$/i.test(c.name));
  console.log(`[keepa] ${list.length} root categories kept in keepa-data/categories.json${f ? ` — Fashion is ${f.id}` : ' — no root called Fashion (see the file)'}`);
}

function lists() {
  if (!fs.existsSync(STORE_DIR)) { console.log('[keepa] nothing stored yet on this machine (keepa-data/ is empty)'); return; }
  for (const f of fs.readdirSync(STORE_DIR).sort()) {
    if (!/\.json$/.test(f) || /\.(amazon|offers|items)\.json$/.test(f) || f === 'categories.json') continue;
    const d = readJson(store(f));
    const base = f.replace(/\.json$/, '');
    const am = fs.existsSync(store(`${base}.amazon.json`)) ? Object.keys(readJson(store(`${base}.amazon.json`)).items || {}).length : 0;
    console.log(`${f.padEnd(34)} ${d.kind || ''} ${d.label || ''} · pulled ${d.pulled_on || '?'}${d.asins ? ` · ${fmt(d.asins.length)} styles` : ''}${am ? ` · ${fmt(am)} read on Amazon` : ''}`);
  }
}

// ---- fashion: pull a Best Sellers list ------------------------------------------------------------------------------------------
async function fashion() {
  const month = opt('--month') ? Number(opt('--month')) : null;
  const year = opt('--year') ? Number(opt('--year')) : null;
  if ((month === null) !== (year === null)) throw new Error('--month and --year go together (a past month\'s list)');
  const group = opt('--group');
  const label = `${group || 'Fashion'}${month ? ` ${year}-${String(month).padStart(2, '0')}` : ` today (${londonDay()})`}`;
  const file = `${(group || 'fashion').toLowerCase().replace(/\W+/g, '-')}-${month ? `${year}-${String(month).padStart(2, '0')}` : londonDay()}.json`;
  if (fs.existsSync(store(file))) { console.log(`[keepa] already pulled: keepa-data/${file} — nothing spent (delete the file to pull again)`); return; }
  let cat = group;
  if (!group) {
    const known = fs.existsSync(store('categories.json')) ? readJson(store('categories.json')).roots.find((c) => /^fashion$/i.test(c.name)) : null;
    if (dryRun(`the Best Sellers list for ${label}`, known ? 50 : 51)) return;
    cat = known ? known.id : null;
    if (!cat) {
      const roots = await keepa.rootCategories();
      const f = Object.values(roots).find((c) => /^fashion$/i.test(c.name));
      if (!f) throw new Error('Keepa has no root category called Fashion on amazon.co.uk — run `status` and look in keepa-data/categories.json');
      cat = f.catId;
    }
  } else if (dryRun(`the Best Sellers list for ${label}`, 50)) return;
  const r = await keepa.bestSellers(cat, month ? { month, year } : {});
  if (!r.asinList.length) { console.log(`[keepa] Keepa has no list for ${label} — nothing kept`); tokensLine(); return; }
  writeJson(store(file), { kind: 'bestsellers', label, category: cat, month, year, pulled_on: londonDay(),
    list_updated: r.lastUpdate ? r.lastUpdate.toISOString() : null, asins: r.asinList });
  console.log(`[keepa] ${label}: ${fmt(r.asinList.length)} styles, best first → keepa-data/${file}`);
  tokensLine();
}

// ---- brands: the free Amazon read + the brand sheet -----------------------------------------------------------------------------
function pickList(name) {
  if (name) {
    const f = fs.existsSync(name) ? name : store(name.endsWith('.json') ? name : `${name}.json`);
    if (!fs.existsSync(f)) throw new Error(`No stored list ${name} — see \`node scripts/keepa.js lists\``);
    return f;
  }
  const today = fs.existsSync(STORE_DIR) ? fs.readdirSync(STORE_DIR).filter((f) => /^fashion-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
  if (!today.length) throw new Error('No Fashion list pulled yet on this machine — `node scripts/keepa.js fashion --go` (50 tokens)');
  return store(today[today.length - 1]);
}

// Each ASIN's brand / title / Fashion rank / display group, read free from Amazon, saved every 100 calls so a stopped run carries on.
async function readOnAmazon(listFile, asins) {
  const amzFile = listFile.replace(/\.json$/, '.amazon.json');
  const saved = fs.existsSync(amzFile) ? readJson(amzFile) : { items: {} };
  const items = saved.items;
  const todo = asins.filter((a) => !items[a]);
  if (!todo.length) return items;
  console.log(`[keepa] reading ${fmt(todo.length)} styles on Amazon (${fmt(asins.length - todo.length)} already read) — about ${Math.ceil(todo.length / 18 / 60)} min`);
  const mkt = sp.marketplaceId();
  for (let i = 0, n = 0; i < todo.length; i += 20, n++) {
    const part = todo.slice(i, i + 20);
    try {
      const res = await sp.spGet('/catalog/2022-04-01/items', {
        identifiers: part.join(','), identifiersType: 'ASIN', marketplaceIds: mkt, includedData: 'summaries,salesRanks', pageSize: 20,
      });
      const got = new Set();
      for (const it of res.items || []) {
        const s = (it.summaries || [])[0] || {};
        items[it.asin] = { b: s.brand || null, t: s.itemName || '', r: fashionRank(it, mkt), g: s.websiteDisplayGroupName || s.websiteDisplayGroup || null };
        got.add(it.asin);
      }
      for (const a of part) if (!got.has(a)) items[a] = { b: null, t: '', r: null, g: null, gone: true };   // no longer on Amazon
    } catch (err) { console.log(`[keepa] Amazon batch failed (${err.message}) — those styles are read on the next run`); }
    if (n % 100 === 99 || i + 20 >= todo.length) { writeJson(amzFile, { items }); }
    if (n % 500 === 499) console.log(`[keepa] Amazon ${fmt(i + 20)} / ${fmt(todo.length)}`);
    await sp.sleep(600);
  }
  return items;
}

async function brands() {
  const listFile = pickList(positional[1]);
  const list = readJson(listFile);
  const top = Number(opt('--top', 200000));
  const allGroups = flag('--all-groups');
  const past = !!list.month;   // a past month's list: its place in the list is the rank then
  const asins = list.asins.slice(0, top);
  const items = await readOnAmazon(listFile, asins);
  const ours = new Set((await pool.query(`SELECT DISTINCT LOWER(TRIM(brand)) AS b FROM skusummary WHERE COALESCE(TRIM(brand), '') <> ''`)).rows.map((r) => r.b));
  const isShoe = (it) => allGroups || /shoe/i.test(it.g || '');

  const styles = [];
  asins.forEach((a, i) => {
    const it = items[a];
    if (!it || it.gone || !it.b || !isShoe(it)) return;
    const rank = past ? i + 1 : (it.r || null);
    if (!rank || rank > top) return;
    styles.push({ asin: a, brand: it.b, title: it.t, rank, place: i + 1, group: it.g });
  });
  const byBrand = new Map();
  for (const s of styles) {
    const k = s.brand.trim().toLowerCase();
    const b = byBrand.get(k) || { key: k, brand: s.brand.trim(), carry: ours.has(k), bands: BANDS.map(() => 0), n: 0, best: null };
    b.n++;
    BANDS.forEach((lim, j) => { if (s.rank <= lim) b.bands[j]++; });
    if (!b.best || s.rank < b.best.rank) b.best = s;
    byBrand.set(k, b);
  }

  // --compare: the same brands' count in another (usually past) list — by place in that list.
  const cmpName = opt('--compare');
  let cmpLabel = null;
  if (cmpName) {
    const cf = pickList(cmpName);
    const cl = readJson(cf);
    cmpLabel = cl.label || path.basename(cf);
    const ca = cl.asins.slice(0, top);
    const citems = await readOnAmazon(cf, ca);
    ca.forEach((a, i) => {
      const it = citems[a];
      if (!it || !it.b || !isShoe(it)) return;
      const b = byBrand.get(it.b.trim().toLowerCase());
      if (!b) return;
      b.cmp = b.cmp || { n: 0, best: null };
      b.cmp.n++;
      if (!b.cmp.best || i + 1 < b.cmp.best) b.cmp.best = i + 1;
    });
  }

  // Offers for the best style of each brand we don't carry, best first, up to --offers-max.
  // --no-offers reads none, but still shows what an earlier run read.
  const rows = [...byBrand.values()].sort((x, y) => x.best.rank - y.best.rank);
  const offFile = listFile.replace(/\.json$/, '.offers.json');
  const offers = fs.existsSync(offFile) ? readJson(offFile) : {};
  if (!flag('--no-offers')) {
    const want = rows.filter((b) => !b.carry).slice(0, Number(opt('--offers-max', 2000))).map((b) => b.best.asin).filter((a) => !offers[a]);
    if (want.length) console.log(`[keepa] reading offers for ${fmt(want.length)} brands' best style — about ${Math.ceil(want.length / 20 * 11 / 60)} min`);
    const mkt = sp.marketplaceId();
    for (let i = 0; i < want.length; i += 20) {
      if (i) await sp.sleep(11000);
      try {
        const res = await sp.spPost('/batches/products/pricing/v0/itemOffers', {
          requests: want.slice(i, i + 20).map((a) => ({ uri: `/products/pricing/v0/items/${a}/offers`, method: 'GET', MarketplaceId: mkt, ItemCondition: 'New' })),
        });
        for (const x of res?.responses || []) { const p = x.body?.payload; if (p?.ASIN) offers[p.ASIN] = readOffers(p.Summary, p.Offers); }
      } catch (err) { console.log(`[keepa] offers batch failed — ${err.message} (those brands keep rank only)`); }
      if ((i / 20) % 10 === 9) { writeJson(offFile, offers); console.log(`[keepa] offers ${fmt(i + 20)} / ${fmt(want.length)}`); }
    }
    writeJson(offFile, offers);
  }
  for (const b of rows) b.offers = offers[b.best.asin] || null;

  const out = opt('--out') || path.join(os.homedir(), 'Downloads', `Amazon brands ${list.label || path.basename(listFile, '.json')}.xlsx`.replace(/[()]/g, '').replace(/\s+/g, ' '));
  const data = {
    kind: 'brands', title: `Amazon ${allGroups ? 'Fashion' : 'shoe'} brands — ${list.label || path.basename(listFile)}`, past, top, bands: BANDS, cmp_label: cmpLabel,
    note: past
      ? `Rank = place in ${list.label}'s Fashion Best Sellers list (Keepa) — that month's ranking.`
      : `Rank = Amazon's Fashion rank today (our Amazon access), for the styles in Keepa's Fashion Best Sellers list pulled ${list.pulled_on}.`,
    brands: rows.map((b) => ({ brand: b.brand, carry: b.carry, n: b.n, bands: b.bands, best_rank: b.best.rank, best_title: b.best.title, best_asin: b.best.asin,
      offers: b.offers || null, cmp: b.cmp || null })),
    styles: styles.sort((x, y) => x.rank - y.rank),
  };
  const tmp = path.join(os.tmpdir(), `keepa-brands-${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify(data));
  if (!process.env.PYTHON_BIN) throw new Error('PYTHON_BIN is not set in .env');
  try {
    const { stdout } = await execFile(process.env.PYTHON_BIN, [path.join(__dirname, 'keepa-xlsx.py'), tmp, out], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    process.stdout.write(stdout);
  } finally { fs.unlinkSync(tmp); }
  console.log(`[keepa] ${fmt(styles.length)} ${allGroups ? '' : 'shoe '}styles within ${fmt(top)} · ${fmt(rows.length)} brands (${fmt(rows.filter((b) => !b.carry).length)} we don't carry) → ${out}`);
}

// ---- shops like ours ------------------------------------------------------------------------------------------------------------
function sellerRow(s) {
  const addr = s.address || [];
  return {
    id: s.sellerId, name: s.sellerName || '', business: s.businessName || '', address: addr.slice(0, -1).join(', '), country: addr.length ? addr[addr.length - 1] : '',
    fba: !!s.hasFBA, ratings_year: Array.isArray(s.ratingCount) ? s.ratingCount[2] : null,
    brands: (s.sellerBrandStatistics || []).map((b) => ({ brand: b.brand, products: b.productCount, avg30: b.avg30SalesRank })),
  };
}

async function shops() {
  const max = Math.min(Number(opt('--max', 50)), 100);
  if (dryRun(`shops like ours (our seller record, a Seller Finder search, up to ${max} shops' records)`, 1 + 10 + Math.ceil(max / 100) + max + 5)) return;
  const me = sp.sellerId();
  const mine = (await keepa.sellers([me]))[me];
  if (!mine) throw new Error('Keepa has no record of our seller account');
  const overlap = new Map((mine.competitors || []).map((c) => [c.sellerId, c.percent]));
  const found = await keepa.sellerFinder({ competitorSellerIds: [me], activeOnly: true }, Math.max(50, max));
  const ids = [...new Set([...overlap.keys(), ...found.sellerIdList.slice(0, max)])].filter((id) => id !== me);
  const objs = await keepa.sellers(ids);
  const shopsList = ids.map((id) => objs[id]).filter(Boolean).map((s) => ({ ...sellerRow(s), overlap: overlap.get(s.sellerId) ?? null }));
  writeJson(store(`shops-${londonDay()}.json`), { kind: 'shops', label: `shops like ours ${londonDay()}`, pulled_on: londonDay(), us: sellerRow(mine), shops: shopsList });

  const ours = new Set((await pool.query(`SELECT DISTINCT LOWER(TRIM(brand)) AS b FROM skusummary WHERE COALESCE(TRIM(brand), '') <> ''`)).rows.map((r) => r.b));
  const byBrand = new Map();
  for (const s of shopsList) {
    for (const b of s.brands) {
      const r = byBrand.get(b.brand) || { brand: b.brand, carry: ours.has(b.brand), shops: [], products: 0, best_avg30: null };
      r.shops.push(s.name || s.id);
      r.products += b.products || 0;
      if (b.avg30 && (!r.best_avg30 || b.avg30 < r.best_avg30)) r.best_avg30 = b.avg30;
      byBrand.set(b.brand, r);
    }
  }
  const out = opt('--out') || path.join(os.homedir(), 'Downloads', `Amazon shops like ours ${londonDay()}.xlsx`);
  const tmp = path.join(os.tmpdir(), `keepa-shops-${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify({
    kind: 'shops', title: `Amazon shops like ours — ${londonDay()}`, us: sellerRow(mine), shops: shopsList,
    brands: [...byBrand.values()].sort((a, b) => (a.carry - b.carry) || (b.shops.length - a.shops.length) || ((a.best_avg30 || 9e9) - (b.best_avg30 || 9e9))),
  }));
  if (!process.env.PYTHON_BIN) throw new Error('PYTHON_BIN is not set in .env');
  try {
    const { stdout } = await execFile(process.env.PYTHON_BIN, [path.join(__dirname, 'keepa-xlsx.py'), tmp, out], { windowsHide: true });
    process.stdout.write(stdout);
  } finally { fs.unlinkSync(tmp); }
  console.log(`[keepa] ${shopsList.length} shops like ours, ${byBrand.size} brands between them → ${out}`);
  tokensLine();
}

// ---- who sells a brand ----------------------------------------------------------------------------------------------------------
async function whoSells() {
  const brand = positional[1];
  if (!brand) throw new Error('usage: node scripts/keepa.js who-sells "<brand>" [--go]');
  if (dryRun(`every UK seller of ${brand} (a Seller Finder search + up to 50 sellers' records)`, 61)) return;
  const found = await keepa.sellerFinder({ brands: [brand.toLowerCase()], activeOnly: true }, 50);
  const objs = await keepa.sellers(found.sellerIdList);
  const rows = found.sellerIdList.map((id) => objs[id]).filter(Boolean).map(sellerRow);
  writeJson(store(`who-sells-${brand.toLowerCase().replace(/\W+/g, '-')}-${londonDay()}.json`), { kind: 'who-sells', label: `who sells ${brand}`, pulled_on: londonDay(), sellers: rows });
  console.log(`[keepa] ${brand}: ${found.totalResults ?? rows.length} UK sellers with it among their top 10 brands${rows.length < (found.totalResults || 0) ? ` (first ${rows.length} shown)` : ''}`);
  for (const r of rows) {
    const mine = r.brands.find((b) => b.brand === brand.toLowerCase());
    console.log(`  ${r.name || r.id} — ${r.business || 'no business name'}${r.address ? `, ${r.address}` : ''}${r.country ? ` (${r.country})` : ''} · ${r.fba ? 'FBA' : 'own postage'}`
      + `${r.ratings_year !== null ? ` · ${fmt(r.ratings_year)} ratings a year` : ''}${mine ? ` · ${mine.products} ${brand} products` : ''} · ${r.id}`);
  }
  tokensLine();
}

// ---- seller: who is this seller ID ----------------------------------------------------------------------------------------------
async function seller() {
  const ids = [...new Set(String(positional[1] || '').split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter((s) => /^A[A-Z0-9]{8,20}$/.test(s)))];
  if (!ids.length) throw new Error('usage: node scripts/keepa.js seller <SELLERID,SELLERID,…> [--go]');
  if (dryRun(`${ids.length} seller record${ids.length > 1 ? 's' : ''}`, ids.length)) return;
  const objs = await keepa.sellers(ids);
  for (const id of ids) {
    const s = objs[id];
    if (!s) { console.log(`  ${id} — Keepa has no record`); continue; }
    const r = sellerRow(s);
    console.log(`  ${id} — ${r.name}${r.business ? ` · ${r.business}` : ''}${r.address ? `, ${r.address}` : ''}${r.country ? ` (${r.country})` : ''} · ${r.fba ? 'FBA' : 'own postage'}`
      + `${r.ratings_year !== null ? ` · ${fmt(r.ratings_year)} ratings a year` : ''}`);
    if (r.brands.length) console.log(`      top brands: ${r.brands.map((b) => `${b.brand} (${b.products})`).join(', ')}`);
  }
  tokensLine();
}

// ---- monthly: bought in past month ----------------------------------------------------------------------------------------------
async function monthly() {
  const src = positional[1];
  if (!src) throw new Error('usage: node scripts/keepa.js monthly <ASIN,ASIN,…|file.txt> [--go]');
  const asins = [...new Set((fs.existsSync(src) ? fs.readFileSync(src, 'utf8') : src).split(/[\s,]+/).map((a) => a.trim().toUpperCase()).filter((a) => /^[A-Z0-9]{10}$/.test(a)))];
  if (!asins.length) throw new Error('No ASINs found');
  if (dryRun(`"bought in past month" for ${asins.length} sizes`, asins.length)) return;
  const prods = await keepa.products(asins, { stats: 90 });
  console.log('ASIN        bought/month  rank now   90-day avg  brand · title');
  for (const p of prods) {
    const st = p.stats || {};
    const now = Array.isArray(st.current) ? st.current[3] : null;
    const avg = Array.isArray(st.avg90) ? st.avg90[3] : null;
    const r = (v) => (v && v > 0 ? fmt(v) : '—');
    console.log(`${p.asin}  ${String(p.monthlySold ? `${p.monthlySold}+` : '—').padStart(12)}  ${r(now).padStart(9)}  ${r(avg).padStart(10)}  ${p.brand || '?'} · ${(p.title || '').slice(0, 70)}`);
  }
  console.log('bought/month = Amazon\'s own "bought in past month" (in steps: 50+, 100+ …); — = Amazon shows none. Rank = Keepa\'s main sales rank.');
  tokensLine();
}

// ---- items: the list's top N with Keepa's product data --------------------------------------------------------------------------
// Keepa product fields (docs: product object). stats.current / avg90 are indexed by Keepa's csv types; prices are in pence, -1 = none.
// The basic read (1 token) has NO Buy Box (Keepa's buybox option, +2 tokens an item) and no rating / reviews (rating option) — both
// left out on purpose (2026-12-13 test: they came back empty); the lowest new price stands in for the Buy Box.
// Each item keeps a slim copy of Keepa's record (`p`: the fields below + stats), so a column added later costs nothing to fill.
const CSV = { AMAZON: 0, NEW: 1, SALES: 3, COUNT_NEW: 11 };
const KEEP = ['asin', 'title', 'brand', 'manufacturer', 'type', 'productType', 'websiteDisplayGroupName', 'websiteDisplayGroup', 'salesRankDisplayGroup',
  'color', 'size', 'style', 'material', 'pattern', 'model', 'partNumber', 'parentAsin', 'parentTitle', 'listedSince', 'trackingSince',
  'monthlySold', 'referralFeePercentage', 'fbaFees', 'rootCategory', 'eanList'];
function slim(p) {
  const o = {};
  for (const k of KEEP) if (p[k] !== undefined && p[k] !== null) o[k] = p[k];
  o.categoryTree = Array.isArray(p.categoryTree) ? p.categoryTree.map((c) => c.name) : [];
  o.variationCount = Array.isArray(p.variations) ? p.variations.length : 0;
  o.stats = p.stats || {};
  return o;
}
const val = (arr, i) => (Array.isArray(arr) && Number.isFinite(arr[i]) && arr[i] >= 0 ? arr[i] : null);
const pos = (v) => (Number.isFinite(v) && v >= 0 ? v : null);
const pounds = (p) => (p === null ? null : Math.round(p) / 100);
function itemRow(p) {
  const st = p.stats || {};
  return {
    asin: p.asin, brand: p.brand || p.manufacturer || '', title: p.title || '',
    group: p.websiteDisplayGroupName || p.websiteDisplayGroup || p.salesRankDisplayGroup || '', type: p.type || p.productType || '',
    category: (p.categoryTree || []).slice(1).join(' › '), colour: p.color || '', size: p.size || '', parent: p.parentAsin || '',
    variations: p.variationCount || null,
    rank: val(st.current, CSV.SALES), rank90: val(st.avg90, CSV.SALES),
    drops30: pos(st.salesRankDrops30), drops90: pos(st.salesRankDrops90),
    new_low: pounds(val(st.current, CSV.NEW)), new_low90: pounds(val(st.avg90, CSV.NEW)),
    amazon: pounds(val(st.current, CSV.AMAZON)),
    offers: pos(st.totalOfferCount) ?? val(st.current, CSV.COUNT_NEW),
    monthly: p.monthlySold > 0 ? p.monthlySold : null,
    monthly_change: Number.isFinite(st.deltaPercent90_monthlySold) ? st.deltaPercent90_monthlySold : null,
    referral: pos(p.referralFeePercentage),
    listed: p.listedSince > 0 ? keepa.keepaDate(p.listedSince).toISOString().slice(0, 10) : null,
  };
}

async function items() {
  const listFile = pickList(positional[1]);
  const list = readJson(listFile);
  const top = Number(opt('--top', 200));
  const asins = list.asins.slice(0, top);
  const itemsFile = listFile.replace(/\.json$/, '.items.json');
  const kept = fs.existsSync(itemsFile) ? readJson(itemsFile) : { pulled_on: londonDay(), items: {} };
  const todo = asins.filter((a) => !(kept.items[a] && kept.items[a].p));   // no `p` = the first test's format: read again
  console.log(`[keepa] ${list.label || path.basename(listFile)}: top ${fmt(asins.length)} — ${fmt(asins.length - todo.length)} already read, ${fmt(todo.length)} to read`);
  if (todo.length) {
    const mins = Math.ceil(Math.max(0, todo.length - 1200) / 20);   // the bucket's 1,200 go at once, then 20 a minute (Starter)
    const takes = mins < 2 ? 'a minute or two' : mins < 90 ? `about ${mins} min` : `about ${Math.round(mins / 60)} h`;
    if (dryRun(`Keepa's data for ${fmt(todo.length)} items (${takes} on the Starter plan)`, todo.length)) return;
    for (let i = 0; i < todo.length; i += 100) {
      const got = await keepa.products(todo.slice(i, i + 100), { stats: 90 });
      for (const p of got) kept.items[p.asin] = { read_on: londonDay(), p: slim(p) };
      writeJson(itemsFile, kept);
      console.log(`[keepa] items ${fmt(Math.min(i + 100, todo.length))} / ${fmt(todo.length)}`);
    }
  }
  const ours = new Set((await pool.query(`SELECT DISTINCT LOWER(TRIM(brand)) AS b FROM skusummary WHERE COALESCE(TRIM(brand), '') <> ''`)).rows.map((r) => r.b));
  const rows = asins.map((a, i) => {
    if (!kept.items[a] || !kept.items[a].p) return null;
    const r = itemRow(kept.items[a].p);
    return { place: i + 1, ...r, read_on: kept.items[a].read_on, carry: ours.has(r.brand.trim().toLowerCase()) };
  }).filter(Boolean);
  const out = opt('--out') || path.join(os.homedir(), 'Downloads', `Amazon Fashion top ${fmt(top).replace(/,/g, '')} ${list.pulled_on || londonDay()}.xlsx`);
  const tmp = path.join(os.tmpdir(), `keepa-items-${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify({ kind: 'items', title: `Amazon Fashion top ${fmt(top)} — Keepa's Fashion Best Sellers list pulled ${list.pulled_on}`, rows }));
  if (!process.env.PYTHON_BIN) throw new Error('PYTHON_BIN is not set in .env');
  try {
    const { stdout } = await execFile(process.env.PYTHON_BIN, [path.join(__dirname, 'keepa-xlsx.py'), tmp, out], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    process.stdout.write(stdout);
  } finally { fs.unlinkSync(tmp); }
  console.log(`[keepa] ${fmt(rows.length)} items → ${out}`);
  if (todo.length) tokensLine();
}

async function main() {
  const cmd = positional[0];
  const cmds = { status, lists, fashion, brands, shops, 'who-sells': whoSells, seller, monthly, items };
  if (!cmds[cmd]) throw new Error(`usage: node scripts/keepa.js <${Object.keys(cmds).join('|')}> … (see the header)`);
  await cmds[cmd]();
}

main()
  .then(() => pool.end())
  .catch((err) => {
    console.error(err.off ? `[keepa] ${err.message}` : `[keepa] FAILED: ${err.message}`);
    pool.end().finally(() => process.exit(err.off ? 2 : 1));
  });
