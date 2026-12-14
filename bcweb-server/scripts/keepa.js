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
  node scripts/keepa.js items [<list>] [--top 200] [--refresh 30] [--max 5000] [--go]
                                                                 the list's top N items, ALL of Fashion, with Keepa's data for each
                                                                 (see ITEMS) → keepa-data/ + Downloads (1 token an item)
  node scripts/keepa.js items --status                           where the item store is up to (free)
  node scripts/keepa.js items --csv                              a CSV extract from the database — ONLY when the owner asks (free)
  node scripts/keepa.js items --rank-today                       FREE — names (brand, title, group) + rank for every place with no name yet
                                                                 access (works with Keepa off; see RANK TODAY); --from / --to = a band
  node scripts/keepa.js items --reviews [--refresh 90] [--from --to --max] [--go]
                                                                 Keepa's stars + review count, top of the list down, only items not
                                                                 read yet (~1.7 tokens an item; see REVIEWS above readReviews)
  node scripts/keepa.js items --prices [--from 1 --to 50000]     FREE — Buy Box price, new offers and rank for a band of places (default
                                                                 the whole list), our own Amazon access — 500k ≈ 14 h (see PRICE AND SELLERS)

RUN / WATCH / STOP (owner, 2026-12-13: "start and stop it and watch its position and progress … rather than saying do 2k while I
  sleep"): the long run is `items --top 500000 --go` — it reads until stopped or done; each batch prints the time, count and place
  reached; `items --status` shows the position from any machine (the database). Stop = Ctrl+C / close the window, or create the file
  keepa-data/STOP — ONE file stops every run (owner, 2026-12-14: "use the same STOP file for all") — how Claude or the VPS stops it: at once while waiting for tokens, else after the batch in hand is saved. The same
  command again carries on. Saves are whole-file-or-nothing and database writes are transactions — a stop never half-saves.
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
  plan's 20 a minute ≈ 28,800 a day: 10k ≈ 7 hours, 200k ≈ 7 days). Per item: rank now / 90-day average, lowest new price, Amazon's
  price, sellers, "bought in past month" and its change, rank drops, type, listed since, category, colour / size, parent. No Buy Box
  or rating (Keepa charges extra). THE PLAN (owner, 2026-12-13): build the store up a stretch at a time on request ("take it to 50k")
  — towards the whole 200k (or more) — then refresh it on request; runs are background scripts, so a whole day costs no Claude use.
  Store: keepa-data/<list>.items/, one file per 10,000 places, a slim copy of each Keepa record (~2.6 KB) + the day it was read, saved
  after every call — a stopped run carries on, a bigger --top only buys what isn't read, a new column costs nothing.
  --refresh D also re-reads items read D+ days ago (top places first); --max caps one run; --status shows where it's up to.
  Output: none by default — the database is the record. `items --csv` writes Downloads\Amazon Fashion items <list date>.csv ON
  REQUEST only (owner, 2026-12-13: "We dont need the CSV unless I ask for an extract from the database").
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
const fstore = require('../utils/fashionStore');

const STORE_DIR = path.join(__dirname, '..', '..', 'keepa-data');
const store = (name) => path.join(STORE_DIR, name);
const londonDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
// Whole file or nothing: written to <file>.tmp, then swapped in — a stop mid-save leaves the last complete save.
const writeJson = (f, v) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(v));
  fs.renameSync(`${f}.tmp`, f);
};

// ---- stopping safely (owner, 2026-12-13: "start and stop it and watch its position and progress") -------------------------------
// Ctrl+C, closing the window, or a kill: while nothing is being saved and no request is out to Keepa — the usual state, waiting for
// tokens — it stops AT ONCE; otherwise it finishes the batch in hand (its tokens are already spent), saves it, then stops. A second
// Ctrl+C stops at once whatever it is doing. Saves are whole-file-or-nothing and database writes are transactions, so a stop never
// leaves anything half-saved. Running the same command again carries on from where it stopped (only what isn't read is read).
let saving = 0;
let stopAsked = false;
async function guard(fn) { saving++; try { return await fn(); } finally { saving--; } }
function stopNow() {
  console.log('[keepa] STOPPED — everything read so far is saved. Run the same command again to carry on.');
  process.exit(130);
}
function askStop(why) {
  if (stopAsked) { console.log('[keepa] stopped at once (asked twice) — the batch in hand is lost, nothing else'); process.exit(130); }
  stopAsked = true;
  console.log(`[keepa] stop asked (${why})`);
  if (!saving && !keepa.inFlight()) stopNow();
  console.log('[keepa] stopping after this batch is saved …');
}
for (const sig of ['SIGINT', 'SIGHUP', 'SIGBREAK', 'SIGTERM']) process.on(sig, () => askStop(sig === 'SIGINT' ? 'Ctrl+C' : sig));
// THE STOP FILE — how Claude (or anyone without the window, e.g. on the VPS) stops a background run cleanly: keepa-data/STOP stops
// EVERY run (names, prices, reviews …). ONE file for all (owner, 2026-12-14: "use the same STOP file for all" — the per-kind
// STOP-prices / STOP-ranks files are gone). Looked for every 5 s and LEFT in place (so every run sees it); a run removes it when it
// STARTS, so an old one never stops a new run. Long-running commands only (items, brands).
let stopTimer = null;
function watchStopFile() {
  const files = [path.join(STORE_DIR, 'STOP')];
  for (const f of files) if (fs.existsSync(f)) { fs.unlinkSync(f); console.log(`[keepa] an old ${path.basename(f)} file was removed`); }
  if (stopTimer) clearInterval(stopTimer);
  stopTimer = setInterval(() => {
    const hit = files.find((f) => fs.existsSync(f));
    if (!hit) return;
    clearInterval(stopTimer);
    askStop(`${path.basename(hit)} file`);
  }, 5000);
  stopTimer.unref();
}
const BANDS = [10000, 50000, 100000, 200000];
const fmt = (n) => Number(n).toLocaleString('en-GB');

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f, d = null) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d; };
const VALUE_OPTS = new Set(['--month', '--year', '--group', '--top', '--compare', '--offers-max', '--out', '--max', '--refresh', '--from', '--to']);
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

async function lists() {
  const db = await fstore.lists();
  console.log(db.length ? '[keepa] in the database (any machine):' : '[keepa] no list in the database yet');
  for (const l of db) console.log(`  ${l.list_name.padEnd(32)} ${l.label || ''} · pulled ${l.pulled_on} · ${fmt(l.places)} places`);
  if (!fs.existsSync(STORE_DIR)) { console.log('[keepa] nothing in keepa-data/ on this machine'); return; }
  console.log('[keepa] in keepa-data/ on this machine (the cache):');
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
  if (fs.existsSync(store(file)) || (await fstore.lists()).some((l) => l.list_name === file.replace(/\.json$/, ''))) {
    console.log(`[keepa] already pulled: ${file.replace(/\.json$/, '')} — nothing spent`); return;
  }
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
  const pulled = { kind: 'bestsellers', label, category: cat, month, year, pulled_on: londonDay(),
    list_updated: r.lastUpdate ? r.lastUpdate.toISOString() : null, asins: r.asinList };
  writeJson(store(file), pulled);
  await fstore.saveList({ list_name: file.replace(/\.json$/, ''), ...pulled }, r.asinList);   // the database copy: any machine can use it
  console.log(`[keepa] ${label}: ${fmt(r.asinList.length)} styles, best first → keepa-data/${file}`);
  tokensLine();
}

// ---- brands: the free Amazon read + the brand sheet -----------------------------------------------------------------------------
// A list lives in the DATABASE (fashion_list — any machine) and, on the machine that pulled it, as keepa-data/<name>.json too.
// pickList gives the list's path in keepa-data/ (its caches sit beside it) whether or not the file is on this machine.
async function pickList(name) {
  const inDb = (await fstore.lists()).map((l) => l.list_name);
  if (name) {
    if (fs.existsSync(name)) return name;
    const base = path.basename(name).replace(/\.json$/, '');
    const f = store(`${base}.json`);
    if (!fs.existsSync(f) && !inDb.includes(base)) throw new Error(`No stored list ${name} — see \`node scripts/keepa.js lists\``);
    return f;
  }
  const files = fs.existsSync(STORE_DIR) ? fs.readdirSync(STORE_DIR).filter((f) => /^fashion-\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')) : [];
  const today = [...new Set([...files, ...inDb.filter((n) => /^fashion-\d{4}-\d{2}-\d{2}$/.test(n))])].sort();
  if (!today.length) throw new Error('No Fashion list pulled yet — `node scripts/keepa.js fashion --go` (50 tokens)');
  return store(`${today[today.length - 1]}.json`);
}
// The list itself: the file when this machine has it (and then copied into the database if the database hasn't got it yet),
// else the database.
async function getList(listFile) {
  const name = path.basename(listFile, '.json');
  if (fs.existsSync(listFile)) {
    const list = readJson(listFile);
    if (!(await fstore.lists()).some((l) => l.list_name === name)) {
      await fstore.saveList({ list_name: name, ...list }, list.asins);
      console.log(`[keepa] list ${name} copied into the database (${fmt(list.asins.length)} places)`);
    }
    return list;
  }
  const list = await fstore.loadList(name);
  if (!list) throw new Error(`No stored list ${name} — see \`node scripts/keepa.js lists\``);
  return list;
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
  // Every reading also goes to the database (fashion_item details + a fashion_rank reading, source 'amazon') — utils/fashionStore.js.
  const name = listName(listFile);
  const place = new Map(asins.map((a, i) => [a, i + 1]));
  const today = londonDay();
  let pending = [];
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
      for (const a of part) pending.push({ asin: a, ...items[a], on: today, list_name: name, place: place.get(a) });
    } catch (err) { console.log(`[keepa] Amazon batch failed (${err.message}) — those styles are read on the next run`); }
    if (n % 100 === 99 || i + 20 >= todo.length) {
      await guard(async () => { writeJson(amzFile, { items }); await saveAmazonBatch(pending); });
      pending = [];
      if (stopAsked) stopNow();
    }
    if (n % 500 === 499) console.log(`[keepa] Amazon ${fmt(i + 20)} / ${fmt(todo.length)}`);
    await sp.sleep(600);
  }
  return items;
}

async function brands() {
  watchStopFile();
  const listFile = await pickList(positional[1]);
  const list = await getList(listFile);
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
    const cf = await pickList(cmpName);
    const cl = await getList(cf);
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
// Stats kept per item: the price / rank arrays we read (current + the averages) and every plain number (rank drops, offer counts,
// monthly-sold change …). Keepa's min / max / in-interval / isLowest arrays (~2 KB an item, never used) are dropped: ~2.6 KB an item kept, 200k ≈ 500 MB.
const STATS_ARRAYS = ['current', 'avg30', 'avg90', 'avg180', 'avg365', 'outOfStockPercentage90'];
function slimStats(st = {}) {
  const o = {};
  for (const [k, v] of Object.entries(st)) if (STATS_ARRAYS.includes(k) || v === null || typeof v !== 'object') o[k] = v;
  return o;
}
function slim(p) {
  const o = {};
  for (const k of KEEP) if (p[k] !== undefined && p[k] !== null) o[k] = p[k];
  o.categoryTree = Array.isArray(p.categoryTree) ? p.categoryTree.map((c) => (typeof c === 'string' ? c : c.name)) : [];
  o.variationCount = Array.isArray(p.variations) ? p.variations.length : (p.variationCount || 0);
  o.stats = slimStats(p.stats);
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
    // Keepa's deltaPercent90_monthlySold runs backwards — (90-day avg − now) / avg: +99 where nothing sells now, −145 = up 145%
    // (checked on the first 1,300, 2026-12-13: range −619 to +99). Flipped so up is up.
    monthly_change: Number.isFinite(st.deltaPercent90_monthlySold) ? -st.deltaPercent90_monthlySold : null,
    referral: pos(p.referralFeePercentage),
    listed: p.listedSince > 0 ? keepa.keepaDate(p.listedSince).toISOString().slice(0, 10) : null,
  };
}

// THE STORE: keepa-data/<list>.items/ — one file per 10,000 places of the list (000001-010000.json …), each { items: { <asin>:
// { read_on, p } } }. Chunked so a 200k store (~500 MB) is never one file, and a save after each Keepa call rewrites ~26 MB, not all
// of it. A chunk is loaded, worked and let go, one at a time — memory stays small however big the store gets.
const CHUNK = 10000;
const itemsDir = (listFile) => listFile.replace(/\.json$/, '.items');
const chunkFile = (dir, c) => path.join(dir, `${String(c * CHUNK + 1).padStart(6, '0')}-${String((c + 1) * CHUNK).padStart(6, '0')}.json`);
const loadChunk = (dir, c) => (fs.existsSync(chunkFile(dir, c)) ? readJson(chunkFile(dir, c)) : { items: {} });
const daysOld = (d) => Math.floor((Date.parse(londonDay()) - Date.parse(d)) / 86400000);

// The first stores (2026-12-13, 5k) were ONE file, <list>.items.json, with full stats: split into chunks (stats slimmed), then removed.
function migrateItems(listFile, list) {
  const old = listFile.replace(/\.json$/, '.items.json');
  if (!fs.existsSync(old)) return;
  const dir = itemsDir(listFile);
  const at = new Map(list.asins.map((a, i) => [a, i]));
  const chunks = new Map();
  let n = 0;
  for (const [a, rec] of Object.entries(readJson(old).items || {})) {
    if (!rec || !rec.p || !at.has(a)) continue;
    const c = Math.floor(at.get(a) / CHUNK);
    if (!chunks.has(c)) chunks.set(c, loadChunk(dir, c));
    chunks.get(c).items[a] = { read_on: rec.read_on, p: slim(rec.p) };
    n++;
  }
  for (const [c, data] of chunks) writeJson(chunkFile(dir, c), data);
  fs.unlinkSync(old);
  console.log(`[keepa] store moved to keepa-data/${path.basename(dir)}/ (${fmt(n)} items, ${chunks.size} chunk${chunks.size === 1 ? '' : 's'})`);
}

// ---- the database (owner, 2026-12-13: "put it in the database") — utils/fashionStore.js is THE copy ------------------------------
// keepa-data/ stays as the raw cache (Keepa's slim record per item, so a new column is free); the DATABASE is the record: items,
// every Keepa read (sales figures history) and every rank reading. The CSV and --status read the database.
const listName = (listFile) => path.basename(listFile, '.json');
let placeMap = null;   // asin -> place in the list (1-based), built once per run
const placeOf = (list, a) => {
  if (!placeMap) placeMap = new Map(list.asins.map((x, i) => [x, i + 1]));
  return placeMap.get(a) || null;
};
function keepaToDb(p, readOn, name, place) {
  const r = itemRow(p);
  const nz = (v) => (v === '' ? null : v);
  return {
    item: { asin: r.asin, list_name: name, list_place: place, brand: nz(r.brand), title: nz(r.title), amazon_group: nz(r.group), item_type: nz(r.type),
      category: nz(r.category), colour: nz(r.colour), size: nz(r.size), parent_asin: nz(r.parent), listed_since: r.listed, variations: r.variations, source: 'keepa' },
    read: { asin: r.asin, read_on: readOn, rank: r.rank, rank90: r.rank90, new_low: r.new_low, new_low90: r.new_low90, amazon_price: r.amazon,
      offers: r.offers, monthly_sold: r.monthly, monthly_change: r.monthly_change, drops30: r.drops30, drops90: r.drops90, referral_pct: r.referral },
    rank: { asin: r.asin, read_on: readOn, source: 'keepa', rank: r.rank },
  };
}
async function saveKeepaBatch(entries) {   // entries: [{ p, read_on, list_name, place }]
  const rows = entries.map((e) => keepaToDb(e.p, e.read_on, e.list_name, e.place));
  await fstore.saveItems(rows.map((r) => r.item));
  await fstore.saveKeepaReads(rows.map((r) => r.read));
  await fstore.saveRanks(rows.map((r) => r.rank));
}
// Our own Amazon read of an item (catalog summaries + salesRanks): details (gaps only) + a rank reading, source 'amazon'.
async function saveAmazonBatch(entries) {  // entries: [{ asin, b, t, g, r, gone, on, list_name, place }]
  await fstore.saveItems(entries.filter((e) => !e.gone).map((e) => ({ asin: e.asin, list_name: e.list_name, list_place: e.place, brand: e.b || null,
    title: e.t || null, amazon_group: e.g || null, source: 'amazon' })));
  await fstore.saveRanks(entries.map((e) => ({ asin: e.asin, read_on: e.on, source: 'amazon', rank: e.gone ? null : (e.r ?? null) })));
}

// items --status: where the store is up to — from the database. Free (no Keepa call).
async function itemsStatus(listFile, list) {
  const s = await fstore.status(listName(listFile));
  console.log(`[keepa] ${list.label || listName(listFile)} — ${fmt(list.asins.length)} places in the list; in the database: ${fmt(s.items)} items`);
  for (const b of s.bands) {
    console.log(`  places ${fmt(b.band * CHUNK + 1).padStart(7)}–${fmt((b.band + 1) * CHUNK).padEnd(7)}  ${fmt(b.keepa_read).padStart(6)} with Keepa figures`
      + `  ·  read ${b.oldest}${b.oldest !== b.newest ? ` to ${b.newest}` : ''}`);
  }
  if (!s.keepa_read) console.log('  no Keepa figures yet — `items --top 1000 --go`');
  else console.log(`[keepa] ${fmt(s.keepa_read)} items with Keepa figures · oldest ${s.keepa_oldest} (${daysOld(s.keepa_oldest)} days) · newest ${s.keepa_newest}`);
  console.log(`[keepa] ${fmt(s.ranks)} rank readings over ${s.rank_days} day${s.rank_days === 1 ? '' : 's'}`);
  const v = await fstore.reviewStatus(listName(listFile));
  console.log(v.read ? `[keepa] reviews read for ${fmt(v.read)} items (${fmt(v.with_reviews)} have reviews) · deepest place ${fmt(v.deepest)} · read ${v.oldest}${v.oldest !== v.newest ? ` to ${v.newest}` : ''}`
    : '[keepa] no reviews read yet — `items --reviews --go`');
}

// items --load-db: one-off (and safe to repeat) — everything in keepa-data/ for this list into the database: the Keepa store (items,
// reads, Keepa's rank) and the brand sheet's free Amazon read (<list>.amazon.json: details + a rank reading dated by its last save).
async function loadDb(listFile, list) {
  const name = listName(listFile);
  const dir = itemsDir(listFile);
  let k = 0;
  for (let c = 0; c < Math.ceil(list.asins.length / CHUNK); c++) {
    if (!fs.existsSync(chunkFile(dir, c))) continue;
    const data = loadChunk(dir, c);
    const entries = Object.entries(data.items).filter(([, rec]) => rec && rec.p)
      .map(([a, rec]) => ({ p: rec.p, read_on: rec.read_on, list_name: name, place: placeOf(list, a) }));
    await saveKeepaBatch(entries);
    k += entries.length;
    console.log(`[keepa] database: ${fmt(k)} Keepa items loaded`);
  }
  const amz = listFile.replace(/\.json$/, '.amazon.json');
  if (fs.existsSync(amz)) {
    const on = fs.statSync(amz).mtime.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    const all = Object.entries(readJson(amz).items || {});
    for (let i = 0; i < all.length; i += 20000) {
      await saveAmazonBatch(all.slice(i, i + 20000).map(([a, it]) => ({ asin: a, ...it, on, list_name: name, place: placeOf(list, a) })));
      console.log(`[keepa] database: ${fmt(Math.min(i + 20000, all.length))} / ${fmt(all.length)} from the free Amazon read (${on})`);
    }
  }
}

async function items() {
  watchStopFile();
  const listFile = await pickList(positional[1]);
  const list = await getList(listFile);
  const name = listName(listFile);
  migrateItems(listFile, list);
  if (flag('--status')) { await itemsStatus(listFile, list); return; }
  // The CSV is written ONLY on request (owner, 2026-12-13: "We dont need the CSV unless I ask for an extract from the database").
  if (flag('--csv')) { await writeAndSay(listFile, list); return; }
  if (flag('--load-db')) { await loadDb(listFile, list); return; }
  if (flag('--rank-today')) { await rankToday(listFile, list); return; }
  if (flag('--prices')) { await readPrices(listFile, list); return; }
  if (flag('--reviews')) { await readReviews(listFile, list); return; }
  const top = Math.min(Number(opt('--top', 200)), list.asins.length);
  const refresh = opt('--refresh') !== null ? Number(opt('--refresh')) : null;     // re-read items read at least this many days ago
  const max = opt('--max') !== null ? Number(opt('--max')) : Infinity;             // read at most this many this run
  if (refresh !== null && !(refresh >= 0)) throw new Error('--refresh takes a number of days, e.g. --refresh 30');
  const dir = itemsDir(listFile);
  const chunks = Math.ceil(top / CHUNK);
  // What is left to read comes from the DATABASE (the day Keepa last read each item), never from this machine's cache — so a run on
  // the VPS carries on exactly where one on this PC stopped. Counted band by band first, so the dry run can say what it costs.
  const wanted = (last) => !last || (refresh !== null && daysOld(last) >= refresh);
  const band = async (c) => fstore.lastKeepaReads(name, c * CHUNK + 1, Math.min((c + 1) * CHUNK, top));
  let unread = 0; let stale = 0;
  for (let c = 0; c < chunks; c++) {
    for (const r of await band(c)) {
      if (!r.last_read) unread++;
      else if (wanted(r.last_read)) stale++;
    }
  }
  const toRead = Math.min(unread + stale, max);
  console.log(`[keepa] ${list.label || name}: top ${fmt(top)} — ${fmt(top - unread)} already read, ${fmt(unread)} not yet`
    + `${refresh !== null ? `, ${fmt(stale)} read ${refresh}+ days ago` : ''}${toRead < unread + stale ? ` · this run reads ${fmt(toRead)} (--max)` : ''}`);
  if (toRead) {
    const mins = Math.ceil(Math.max(0, toRead - 1200) / 20);   // the bucket's 1,200 go at once, then 20 a minute (Starter)
    const takes = mins < 2 ? 'a minute or two' : mins < 90 ? `about ${mins} min` : `about ${Math.round(mins / 6) / 10} h`;
    if (dryRun(`Keepa's data for ${fmt(toRead)} items (${takes} on the Starter plan)`, toRead)) return;
    let done = 0;
    for (let c = 0; c < chunks && done < toRead; c++) {
      const todo = (await band(c)).filter((r) => wanted(r.last_read)).map((r) => r.asin).slice(0, toRead - done);
      if (!todo.length) continue;
      const data = loadChunk(dir, c);   // the raw cache on this machine (may be empty — e.g. the VPS's first run)
      for (let i = 0; i < todo.length; i += 100) {
        const got = await keepa.products(todo.slice(i, i + 100), { stats: 90 });
        const today = londonDay();
        for (const p of got) data.items[p.asin] = { read_on: today, p: slim(p) };
        await guard(async () => {
          writeJson(chunkFile(dir, c), data);
          await saveKeepaBatch(got.map((p) => ({ p: data.items[p.asin].p, read_on: today, list_name: name, place: placeOf(list, p.asin) })));
        });
        done += Math.min(100, todo.length - i);
        const at = placeOf(list, todo[Math.min(i + 99, todo.length - 1)]);
        console.log(`[keepa] ${new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/London' })} items ${fmt(done)} / ${fmt(toRead)} this run · up to place ${fmt(at)}`);
        if (stopAsked) stopNow();
      }
    }
  }
  if (toRead) tokensLine();
  console.log('[keepa] all in the database — `items --status` for the position, `items --csv` for a CSV extract');
}

async function writeAndSay(listFile, list) {
  const out = await writeItemsCsv(listFile, list, await ourBrands());
  console.log(`[keepa] ${fmt(out.rows)} items with Keepa figures → ${out.file}`);
}

// RANK TODAY (owner, 2026-12-13: "We can find out the rank ourselves"): Fashion rank from OUR Amazon access — free, no Keepa — so
// ranks stay current between Keepa subscriptions (Keepa is needed only for sales figures and new entrants). Every reading is kept
// (fashion_rank, source 'amazon') — the history the owner wants ("we might see the rank change over 5 or 6 times").
//   items --rank-today                     every place of the list with NO NAME yet (no fashion_item title) — the names read: after
//                                          a new list, only the new entrants are read (owner, 2026-12-13: refresh later = new names
//                                          only; prices / ranks of the whole list come from `items --prices`)
//   items --rank-today --from 190000 --to 195000   any band of the list's places, read or not (new items get a fashion_item row
//                                          from the same call: brand, title, group)
// Skips what was already read today. 20 an Amazon call, 600 ms apart (~18 a second: 5k ≈ 5 min, 200k ≈ 3 h), saved every 100 calls.
async function rankToday(listFile, list) {
  const name = listName(listFile);
  const today = londonDay();
  let asins;
  if (opt('--from') !== null || opt('--to') !== null) {
    const from = Math.max(1, Number(opt('--from', 1)));
    const to = Math.min(list.asins.length, Number(opt('--to', list.asins.length)));
    if (!(from <= to)) throw new Error('--from / --to are places in the list, e.g. --from 190000 --to 195000');
    asins = list.asins.slice(from - 1, to);
    console.log(`[keepa] rank today for places ${fmt(from)}–${fmt(to)}`);
  } else {
    asins = (await pool.query(
      `SELECT l.asin FROM fashion_list l LEFT JOIN fashion_item i ON i.asin = l.asin
        WHERE l.list_name = $1 AND (i.asin IS NULL OR i.title IS NULL) ORDER BY l.place`, [name])).rows.map((r) => r.asin);
    console.log(`[keepa] names for every place of ${name} that has none yet`);
  }
  // Done = ranked today AND has its name (a fashion_item row). The price read also saves a rank but no name — running side by side,
  // a place the price read reached first must still get its name here.
  const done = new Set((await pool.query(
    `SELECT r.asin FROM fashion_rank r JOIN fashion_item i ON i.asin = r.asin
      WHERE r.source = 'amazon' AND r.read_on = $1 AND r.asin = ANY($2)`, [today, asins])).rows.map((r) => r.asin));
  const todo = asins.filter((a) => !done.has(a));
  console.log(`[keepa] rank today (free, our Amazon access): ${fmt(asins.length)} items, ${fmt(todo.length)} not read today`
    + `${todo.length ? ` — about ${Math.max(1, Math.ceil(todo.length / 18 / 60))} min` : ''}`);
  const mkt = sp.marketplaceId();
  let pending = [];
  for (let i = 0, n = 0; i < todo.length; i += 20, n++) {
    const part = todo.slice(i, i + 20);
    try {
      const res = await sp.spGet('/catalog/2022-04-01/items', {
        identifiers: part.join(','), identifiersType: 'ASIN', marketplaceIds: mkt, includedData: 'summaries,salesRanks', pageSize: 20,
      });
      const got = new Set();
      for (const it of res.items || []) {
        const s = (it.summaries || [])[0] || {};
        pending.push({ asin: it.asin, b: s.brand, t: s.itemName, g: s.websiteDisplayGroupName || s.websiteDisplayGroup, r: fashionRank(it, mkt),
          on: today, list_name: name, place: placeOf(list, it.asin) });
        got.add(it.asin);
      }
      for (const a of part) if (!got.has(a)) pending.push({ asin: a, gone: true, on: today, list_name: name, place: placeOf(list, a) });
    } catch (err) { console.log(`[keepa] Amazon batch failed (${err.message}) — those items are read on the next run`); }
    if (n % 100 === 99 || i + 20 >= todo.length) { await guard(() => saveAmazonBatch(pending)); pending = []; if (stopAsked) stopNow(); }
    if (n % 500 === 499) console.log(`[keepa] rank today ${fmt(i + 20)} / ${fmt(todo.length)}`);
    await sp.sleep(600);
  }
}

// PRICE AND SELLERS (owner, 2026-12-13: "500k products with their titles, rank and price and sellers" — no more Keepa): our own
// Amazon access, getCompetitivePricing — 20 items a call, ~0.5 calls a second (Amazon's published limit), so ~10 items a second:
// 500k ≈ 14 h. Its OWN rate limit: the hourly Buy Box read, Prospects and the supplier scans use the offers call, which this never
// touches (owner chose this over the offers call for that reason — a 3-day offers scan would starve the Buy Box screen).
// One call gives the Buy Box price (postage in), the number of new offers and the Fashion rank: price → fashion_price_read, rank →
// fashion_rank (source 'amazon'). No FBA / self-post split and no "Amazon sells" — the offers call gives those for a shortlist.
//   items --prices                                  every place in the list
//   items --prices --from 1 --to 50000             a band of places
// Skips what was price-read today. Saved every 50 calls (1,000 items); stops cleanly like every long run (Ctrl+C / STOP file).
const PRICE_GAP_MS = 2100;
async function readPrices(listFile, list) {
  const today = londonDay();
  const from = Math.max(1, Number(opt('--from', 1)));
  const to = Math.min(list.asins.length, Number(opt('--to', list.asins.length)));
  if (!(from <= to)) throw new Error('--from / --to are places in the list, e.g. --from 1 --to 50000');
  const band = list.asins.slice(from - 1, to);
  const done = new Set();
  for (let i = 0; i < band.length; i += 20000) for (const a of await fstore.pricesReadOn(today, band.slice(i, i + 20000))) done.add(a);
  const todo = band.filter((a) => !done.has(a));
  const hours = todo.length / 20 * PRICE_GAP_MS / 3600000;
  console.log(`[keepa] price and sellers (free, our Amazon access) for places ${fmt(from)}–${fmt(to)}: ${fmt(band.length)} items, `
    + `${fmt(todo.length)} not read today${todo.length ? ` — about ${hours < 1 ? `${Math.ceil(hours * 60)} min` : `${Math.round(hours * 10) / 10} h`}` : ''}`);
  const mkt = sp.marketplaceId();
  const amt = (m) => (m && Number.isFinite(Number(m.Amount)) ? Math.round(Number(m.Amount) * 100) / 100 : null);
  let prices = []; let ranks = [];
  for (let i = 0, n = 0; i < todo.length; i += 20, n++) {
    const part = todo.slice(i, i + 20);
    const t0 = Date.now();
    try {
      const res = await sp.spGet('/products/pricing/v0/competitivePrice', { MarketplaceId: mkt, ItemType: 'Asin', Asins: part });
      const got = new Set();
      for (const it of res.payload || []) {
        const a = it.ASIN;
        got.add(a);
        if (it.status !== 'Success' || !it.Product) { prices.push({ asin: a, read_on: today, buybox: null, offers: null, ours: null }); continue; }
        const cp = it.Product.CompetitivePricing || {};
        const bb = (cp.CompetitivePrices || []).find((c) => String(c.CompetitivePriceId) === '1' && String(c.condition).toLowerCase() === 'new');
        const nw = (cp.NumberOfOfferListings || []).find((c) => String(c.condition).toLowerCase() === 'new');
        const fr = (it.Product.SalesRankings || []).find((r) => r.ProductCategoryId === 'fashion_display_on_website');
        prices.push({ asin: a, read_on: today, buybox: bb ? amt(bb.Price && bb.Price.LandedPrice) : null, offers: nw ? Number(nw.Count) || 0 : 0,
          ours: bb ? !!bb.belongsToRequester : null });
        ranks.push({ asin: a, read_on: today, source: 'amazon', rank: fr ? Number(fr.Rank) : null });
      }
      for (const a of part) if (!got.has(a)) prices.push({ asin: a, read_on: today, buybox: null, offers: null, ours: null });
    } catch (err) { console.log(`[keepa] Amazon pricing call failed (${err.message}) — those items are read on the next run`); }
    if (n % 50 === 49 || i + 20 >= todo.length) {
      await guard(async () => { await fstore.savePriceReads(prices); await fstore.saveRanks(ranks); });
      prices = []; ranks = [];
      console.log(`[keepa] ${new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/London' })} prices ${fmt(Math.min(i + 20, todo.length))} / ${fmt(todo.length)} `
        + `· up to place ${fmt(placeOf(list, part[part.length - 1]))}`);
      if (stopAsked) stopNow();
    }
    const wait = PRICE_GAP_MS - (Date.now() - t0);
    if (wait > 0) await sp.sleep(wait);
  }
}

// REVIEWS (owner, 2026-12-14: "simply interested in the review score and number of reviews … history not necessary … put a date for
// when the reviews were read … run through it again and only get the ones we haven't got yet"). Keepa's product read with its rating
// option (~1.7 tokens an item, tested 2026-12-14), history off — only stats.current's RATING (16, stars × 10) and COUNT_REVIEWS (17).
//   items --reviews [--go]                      top of the list down, every place with NO review read yet
//   items --reviews --refresh 90 [--go]         …and those read 90+ days ago ("run through all again")
//   items --reviews --from 1 --to 50000 --max 10000   a band / a cap
// Saved after every call of 100 (fashion_review_read); stops cleanly (Ctrl+C / STOP file); the same command carries on.
const RATING = 16; const COUNT_REVIEWS = 17;
async function readReviews(listFile, list) {
  const name = listName(listFile);
  const from = Math.max(1, Number(opt('--from', 1)));
  const to = Math.min(list.asins.length, Number(opt('--to', list.asins.length)));
  if (!(from <= to)) throw new Error('--from / --to are places in the list, e.g. --from 1 --to 50000');
  const refresh = opt('--refresh') !== null ? Number(opt('--refresh')) : null;
  if (refresh !== null && !(refresh >= 0)) throw new Error('--refresh takes a number of days, e.g. --refresh 90');
  const max = opt('--max') !== null ? Number(opt('--max')) : Infinity;
  const wanted = (last) => !last || (refresh !== null && daysOld(last) >= refresh);
  const bands = [];
  for (let a = from; a <= to; a += CHUNK) bands.push([a, Math.min(a + CHUNK - 1, to)]);
  let todoAll = 0;
  for (const [a, b] of bands) todoAll += (await fstore.lastReviewReads(name, a, b)).filter((r) => wanted(r.last_read)).length;
  const toRead = Math.min(todoAll, max);
  const tokens = Math.ceil(toRead * 1.7);
  const mins = Math.ceil(Math.max(0, tokens - 1200) / 20);
  const takes = mins < 2 ? 'a minute or two' : mins < 90 ? `about ${mins} min` : mins < 2880 ? `about ${Math.round(mins / 6) / 10} h` : `about ${Math.round(mins / 144) / 10} days`;
  console.log(`[keepa] reviews for places ${fmt(from)}–${fmt(to)}: ${fmt(todoAll)} to read${refresh !== null ? ` (none yet, or read ${refresh}+ days ago)` : ' (none read yet)'}`
    + `${toRead < todoAll ? ` · this run reads ${fmt(toRead)} (--max)` : ''}`);
  if (!toRead) return;
  if (dryRun(`stars + review count for ${fmt(toRead)} items (${takes} on the Starter plan)`, tokens)) return;
  const val = (v) => (Number.isFinite(v) && v >= 0 ? v : null);
  let done = 0;
  for (const [a, b] of bands) {
    if (done >= toRead) break;
    const todo = (await fstore.lastReviewReads(name, a, b)).filter((r) => wanted(r.last_read)).map((r) => r.asin).slice(0, toRead - done);
    for (let i = 0; i < todo.length; i += 100) {
      const part = todo.slice(i, i + 100);
      const got = await keepa.products(part, { stats: 1, rating: true });
      const today = londonDay();
      const byAsin = new Map(got.map((p) => [p.asin, p]));
      // Every asked item gets a row (NULLs when Keepa has nothing) so it isn't asked again until a refresh.
      const rows = part.map((asin) => {
        const cur = ((byAsin.get(asin) || {}).stats || {}).current || [];
        const r = val(cur[RATING]);
        return { asin, read_on: today, rating: r === null || r === 0 ? null : r / 10, reviews: val(cur[COUNT_REVIEWS]) };
      });
      await guard(() => fstore.saveReviewReads(rows));
      done += part.length;
      console.log(`[keepa] ${new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/London' })} reviews ${fmt(done)} / ${fmt(toRead)} `
        + `· up to place ${fmt(placeOf(list, part[part.length - 1]))}`);
      if (stopAsked) stopNow();
    }
  }
  tokensLine();
}

async function ourBrands() {
  return new Set((await pool.query(`SELECT DISTINCT LOWER(TRIM(brand)) AS b FROM skusummary WHERE COALESCE(TRIM(brand), '') <> ''`)).rows.map((r) => r.b));
}

// THE ITEMS FILE (owner, 2026-12-13: "replace it with the CSV so we know we are always looking at the same data … Python etc can read
// it easier"): ONE CSV per Fashion list, fixed name, Downloads\Amazon Fashion items <list date>.csv — every item of the list WITH
// KEEPA FIGURES, in the list's order, from the DATABASE, rewritten after each run, so the owner and Claude always read the same file.
// UTF-8 with a BOM (Excel then shows £ and › right), CRLF, quoted where needed. Plain numbers: prices in £, no symbols.
const ITEM_COLS = [
  ['Place in Keepa list', (r) => r.list_place], ['Rank today (our Amazon read)', (r) => r.rank_today], ['Rank read on', (r) => r.rank_today_on],
  ['Buy Box GBP (our Amazon read)', (r) => r.our_buybox], ['New offers (our Amazon read)', (r) => r.our_offers], ['Price read on', (r) => r.price_read_on],
  ['Brand', (r) => r.brand], ['We carry brand', (r) => (r.carry ? 'Yes' : 'No')], ['Title', (r) => r.title], ['Amazon group', (r) => r.amazon_group],
  ['Type (Keepa)', (r) => r.item_type], ['Category (Keepa)', (r) => r.category],
  ['Keepa rank', (r) => r.rank], ['Keepa rank 90-day avg', (r) => r.rank90], ['Keepa lowest new GBP', (r) => r.new_low], ['Keepa lowest new GBP 90-day avg', (r) => r.new_low90],
  ['Keepa Amazon sells GBP', (r) => r.amazon_price], ['Keepa sellers', (r) => r.offers], ['Keepa bought in past month', (r) => r.monthly_sold],
  ['Keepa bought % vs 90-day avg (+ = up)', (r) => r.monthly_change], ['Keepa rank drops 30 days', (r) => r.drops30], ['Keepa rank drops 90 days', (r) => r.drops90],
  ['Keepa referral fee %', (r) => r.referral_pct], ['Keepa listed since', (r) => r.listed_since_text], ['Keepa sizes / colours', (r) => r.variations],
  ['Keepa colour', (r) => r.colour], ['Keepa size', (r) => r.size], ['ASIN', (r) => r.asin], ['Keepa parent ASIN', (r) => r.parent_asin], ['Keepa read on', (r) => r.keepa_read_on],
];
const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
async function writeItemsCsv(listFile, list, ours) {
  const name = listName(listFile);
  const file = opt('--out') || path.join(os.homedir(), 'Downloads', `Amazon Fashion items ${list.pulled_on || name}.csv`);
  const tmpFile = `${file}.tmp`;
  const fd = fs.openSync(tmpFile, 'w');
  let rows = 0;
  try {
    fs.writeSync(fd, `\uFEFF${ITEM_COLS.map(([h]) => csvCell(h)).join(',')}\r\n`);
    for (let c = 0; c < Math.ceil(list.asins.length / CHUNK); c++) {
      const band = await fstore.csvRows(name, c * CHUNK + 1, (c + 1) * CHUNK);
      if (!band.length) continue;
      const lines = band.map((r) => ITEM_COLS.map(([, f]) => csvCell(f({ ...r, carry: ours.has((r.brand || '').trim().toLowerCase()) }))).join(','));
      fs.writeSync(fd, `${lines.join('\r\n')}\r\n`);
      rows += lines.length;
    }
  } finally { fs.closeSync(fd); }
  try {
    fs.renameSync(tmpFile, file);   // whole file or nothing
  } catch (err) {
    fs.unlinkSync(tmpFile);
    throw new Error(`${path.basename(file)} is open (Excel?) — close it and run \`node scripts/keepa.js items --top 1\` to rewrite it (free; the data is saved)`, { cause: err });
  }
  return { file, rows };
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
