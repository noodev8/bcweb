/*
=======================================================================================================================================
Util: keepaApi — THE one place BCWEB calls Keepa (owner, 2026-12-13)
=======================================================================================================================================
Purpose: Keepa (api.keepa.com) holds what Amazon's own API doesn't give: the Fashion Best Sellers list (top 500,000, one per style,
         and the same list for any of the last 36 months), who sells what (Seller Finder, seller objects with their top brands and
         business details), and stars + review count (Keepa's sales figures are not used — owner, 2026-12-15). Used ONLY by scripts/keepa.js (the /keepa skill) — no screen, no
         cron, no database. The owner subscribes a month at a time ("I can subscribe/unsubscribe whenever I want"), so Keepa being OFF
         is a normal state: every call then fails with a KeepaOff error carrying one plain sentence, never a stack trace.
         Docs read 2026-12-13: keepa.com/api-docs/*.html (request-basics, plans-tokens, best-sellers, product, product-finder, seller,
         seller-finder, seller-object, category-lookup).

TOKENS (the money): a plan makes R tokens a minute (Starter, €49: 20/min); a token lives 60 minutes, so the bucket never holds more
         than R × 60 (Starter: 1,200). Every reply carries tokensLeft / refillRate / refillIn, kept here as status(). Keepa RUNS a
         request whenever the balance is positive and lets it go negative — so a call is only sent when the last known balance covers
         its cost (else we wait for the refill: overnight runs are fine, owner 2026-12-13 "time is ok"). A cost bigger than the whole
         bucket can never be afforded and is refused. spent() = tokens used by this process, for the run's closing line.
COSTS (docs, 2026-12-13): category lookup 1 · Best Sellers 50 flat · product 1 per ASIN (stats / history free) · Product Finder and
         Seller Finder 10 + 1 per 100 results · seller 1 each (+9 with the storefront list).
STATUS CODES: 402 = the key grants no access (no plan — Keepa is off) · 429 = out of tokens (wait refillIn, retry) · 400 / 405 = a bad
         request (our bug — thrown with Keepa's message) · 500 = retried once. The key is never printed (errors carry no URL).
=======================================================================================================================================
Exports:
  KeepaOff                      the error class when Keepa is off / not set up (.off = true) — callers print .message and stop
  DOMAIN_UK                     2 (amazon.co.uk)
  status()                      -> { tokensLeft, refillRate, refillIn, at } from the last reply, or null before the first call
  spent()                       -> tokens consumed by this process so far
  inFlight()                    -> true while a request is out to Keepa (scripts/keepa.js: a Ctrl+C then waits for its batch to save)
  rootCategories()              -> { <catId>: categoryObject } — all root categories (1 token)
  bestSellers(cat, opts)        -> { asinList, categoryId, lastUpdate } — cat = node id or product group name; opts { month, year,
                                   range, variations, sublist } as the docs (50 tokens)
  products(asins, opts)         -> [productObject] — opts { stats (days, default 90), history (default false) }; 100 a call (1 each)
  productFinder(sel, perPage)   -> { asinList, totalResults } (10 + 1 per 100)
  sellers(ids, opts)            -> { <sellerId>: sellerObject } — opts { storefront } (storefront: one seller per call, +9)
  sellerFinder(sel, perPage)    -> { sellerIdList, totalResults } (10 + 1 per 100)
  keepaDate(minutes)            -> Date — Keepa Time minutes → a real date
=======================================================================================================================================
*/

const BASE = 'https://api.keepa.com/';
const DOMAIN_UK = 2;

class KeepaOff extends Error {
  constructor(msg) { super(msg); this.off = true; }
}

let last = null;      // { tokensLeft, refillRate, refillIn, at }
let inFlight = false; // a request is out to Keepa (its tokens are being spent) — a stop waits for it; a stop while waiting for tokens need not
let used = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keepaDate = (m) => new Date((Number(m) + 21564000) * 60000);

function key() {
  const k = (process.env.KEEPA_API_KEY || '').trim();
  if (!k) throw new KeepaOff('Keepa is not set up on this machine — add KEEPA_API_KEY (keepa.com → API → Your key) to bcweb-server/.env');
  return k;
}

function remember(j) {
  if (j && Number.isFinite(j.tokensLeft)) last = { tokensLeft: j.tokensLeft, refillRate: j.refillRate, refillIn: j.refillIn, at: Date.now() };
  if (j && Number.isFinite(j.tokensConsumed)) used += j.tokensConsumed;
}

// Tokens we can count on now: the last balance plus what has refilled since (refillRate a minute), capped at the bucket (rate × 60).
function balanceNow() {
  if (!last) return null;
  const mins = Math.floor((Date.now() - last.at) / 60000);
  return Math.min(last.tokensLeft + mins * (last.refillRate || 0), (last.refillRate || 0) * 60);
}

async function afford(cost) {
  if (!last) return;   // first call of the run: Keepa tells us the balance in its reply
  if (!last.refillRate) throw new KeepaOff('Keepa is off — the key has no active plan (0 tokens a minute). Subscribe at keepa.com/api, then ask again.');
  if (cost > last.refillRate * 60) throw new Error(`A ${cost}-token call can never be afforded: the plan holds at most ${last.refillRate * 60} tokens at once`);
  for (;;) {
    const have = balanceNow();
    if (have >= cost) return;
    const mins = Math.ceil((cost - have) / last.refillRate);
    console.log(`[keepa] waiting ~${mins} min for tokens (${have} left, this call needs ${cost})`);
    await sleep(Math.min(mins, 10) * 60000);
  }
}

async function call(endpoint, params, { cost = 1, body = null } = {}) {
  await afford(cost);
  const qs = new URLSearchParams({ key: key(), domain: String(DOMAIN_UK) });
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  inFlight = true;
  try {
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetch(`${BASE}${endpoint}?${qs}`, body
          ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept-Encoding': 'gzip' }, body: JSON.stringify(body) }
          : { headers: { 'Accept-Encoding': 'gzip' } });
      } catch (err) {
        if (attempt < 2) { await sleep(5000); continue; }
        throw new Error(`Keepa ${endpoint}: could not connect (${err.message})`, { cause: err });
      }
      let j = null;
      try { j = await res.json(); } catch { /* no JSON body */ }
      remember(j);
      const why = j && j.error ? [j.error.message, j.error.details].filter(Boolean).join(' — ') : `HTTP ${res.status}`;
      if (res.status === 402) throw new KeepaOff('Keepa is off — the key has no active plan. Subscribe at keepa.com/api, then ask again.');
      // A key Keepa doesn't know comes back as 400 with details [{"type":"key"}] (seen 2026-12-13) — e.g. regenerated on keepa.com.
      if (res.status === 400 && /"type"\s*:\s*"key"/.test(String(j && j.error && j.error.details))) {
        throw new KeepaOff('Keepa refused the key — check KEEPA_API_KEY in bcweb-server/.env against keepa.com → API → Your key.');
      }
      if (res.status === 429 && attempt < 5) {
        const wait = Math.max(j && j.refillIn ? j.refillIn : 60000, 5000);
        console.log(`[keepa] out of tokens — waiting ${Math.round(wait / 1000)} s`);
        await sleep(wait);
        continue;
      }
      if (res.status >= 500 && attempt < 1) { await sleep(10000); continue; }
      if (res.status !== 200) throw new Error(`Keepa ${endpoint} refused (${res.status}): ${why}`);
      return j;
    }
  } finally { inFlight = false; }
}

async function rootCategories() {
  const j = await call('category', { category: 0, parents: 0 }, { cost: 1 });
  return j.categories || {};
}

async function bestSellers(cat, { month, year, range, variations, sublist } = {}) {
  const j = await call('bestsellers', { category: cat, month, year, range, variations, sublist }, { cost: 50 });
  const l = j.bestSellersList || {};
  return { asinList: l.asinList || [], categoryId: l.categoryId ?? cat, lastUpdate: l.lastUpdate ? keepaDate(l.lastUpdate) : null };
}

// rating: Keepa's star rating + review count (csv types 16 / 17, also in stats.current) — up to 1 more token an item (tested
// 2026-12-14: 17 tokens for 10 items), so the wait-for-tokens check counts 2 an item.
async function products(asins, { stats = 90, history = false, rating = false } = {}) {
  const out = [];
  for (let i = 0; i < asins.length; i += 100) {
    const part = asins.slice(i, i + 100);
    const j = await call('product', { asin: part.join(','), stats, history: history ? 1 : 0, rating: rating ? 1 : undefined },
      { cost: part.length * (rating ? 2 : 1) });
    out.push(...(j.products || []));
  }
  return out;
}

async function productFinder(selection, perPage = 50) {
  const j = await call('query', {}, { cost: 10 + Math.ceil(perPage / 100), body: { perPage, page: 0, ...selection } });
  return { asinList: j.asinList || [], totalResults: j.totalResults ?? null };
}

async function sellers(ids, { storefront = false } = {}) {
  const out = {};
  if (storefront) {
    for (const id of ids) Object.assign(out, (await call('seller', { seller: id, storefront: 1 }, { cost: 10 })).sellers || {});
    return out;
  }
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    Object.assign(out, (await call('seller', { seller: part.join(',') }, { cost: part.length })).sellers || {});
  }
  return out;
}

async function sellerFinder(selection, perPage = 50) {
  const j = await call('sellerquery', {}, { cost: 10 + Math.ceil(perPage / 100), body: { perPage, page: 0, ...selection } });
  return { sellerIdList: j.sellerIdList || [], totalResults: j.totalResults ?? null };
}

module.exports = {
  KeepaOff, DOMAIN_UK, inFlight: () => inFlight, status: () => (last ? { ...last, tokensLeft: balanceNow() } : null), spent: () => used,
  rootCategories, bestSellers, products, productFinder, sellers, sellerFinder, keepaDate,
};
