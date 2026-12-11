// GRS stock read — run in Chrome on https://www.grs-footwear.co.uk (any page, logged in to the trade account), via the javascript
// tool. Replace the two placeholders below with the JSON arrays printed by `node scripts/supplier-stock-load.js grs --barcodes` and
// `grs --prefixes`. It starts in the background and returns at once; poll `window.__gv.finished`, then collect the result with the
// expression in SKILL.md step 3.
//
// THE READ IS THE TRADE STATUS, NOT SHOPIFY'S `available` (fixed 2026-12-11). GRS's public Shopify data says `available: true` on
// sizes it has sold out of — they take PRE-ORDERS / back-orders — so the first build (which read that flag) released Can't get on
// sizes the trade basket then refused ("This product is currently out of stock": Millie Tan, Chime Taupe, Parlour Burgundy). The
// trade grid's In / Low / Last / Out of Stock comes from SparkLayer, the shop's trade layer, through the shop's own proxy
// /tools/sparklayer/graphql (same origin, the owner's session cookies, Site-Id = window.sparkOptions.siteId): `product(id: <Shopify
// product id>) { variants { barcode stockDisplay { status } } }`. Statuses seen: in_stock, last_stock, backorder (+ low_stock on the
// grid). IN = in_stock / low_stock / last_stock; everything else (backorder, pre-order, out of stock …) = OUT. A status not in either
// list is counted OUT and listed in `unknownStatuses` — say so, so the rule can be widened on purpose.
//
// Finding our products: /products.json (public) lists all ~1,870 products with each size's SKU, and GRS's SKUs start with our style
// code's first part (FLE030WT7 = our FLE030-IVES-WHITE-07), so only those ~150 products are asked about. 'O' and '0' are treated alike
// (our FLEO50 typo). Paced (0.8 s / 0.6 s): a few minutes of light reads, like someone browsing the range.
const OURS = new Set(__BARCODES__);
const norm = (s) => String(s || '').toUpperCase().replace(/O/g, '0');
const PREFIXES = [...new Set(__PREFIXES__.map(norm))];
const IN_STATUSES = new Set(['in_stock', 'low_stock', 'last_stock']);
const OUT_STATUSES = new Set(['backorder', 'out_of_stock', 'preorder', 'pre_order', 'unavailable', 'discontinued']);
window.__gv = { done: 0, total: 0, sizes: {}, statuses: {}, unknownStatuses: [], products: 0, errors: [], prefixesNotSeen: [], finished: false };
(async () => {
  const S = window.__gv, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const siteId = window.sparkOptions && window.sparkOptions.siteId;
  if (!siteId) { S.errors.push('No trade layer on this page (window.sparkOptions.siteId) — open a GRS page logged in'); S.finished = true; return; }
  const gql = async (query) => {
    const r = await fetch('/tools/sparklayer/graphql', {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Site-Id': siteId, 'App-Locale': 'en' },
      body: JSON.stringify({ query }),
    });
    const j = await r.json();
    if (j.errors && j.errors.length) throw new Error(j.errors[0].message);
    return j.data;
  };
  const all = [];
  for (let p = 1; p < 15; p++) {
    try {
      const d = await (await fetch('/products.json?limit=250&page=' + p, { cache: 'no-store' })).json();
      if (!d.products.length) break;
      all.push(...d.products);
    } catch (e) { S.errors.push('products.json page ' + p); }
    await sleep(800);
  }
  const seen = new Set();
  const cand = all.filter((p) => p.variants.some((v) => {
    const hit = PREFIXES.find((px) => norm(v.sku).startsWith(px));
    if (hit) seen.add(hit);
    return !!hit;
  }));
  S.prefixesNotSeen = PREFIXES.filter((px) => !seen.has(px));
  S.total = cand.length;
  const unknown = new Set();
  for (const p of cand) {
    try {
      const d = await gql(`{ product(id: "${p.id}") { variants { sku barcode stockDisplay { status } } } }`);
      if (!d || !d.product) throw new Error('no product');
      for (const v of d.product.variants) {
        const st = String((v.stockDisplay && v.stockDisplay.status) || '').toLowerCase();
        if (!IN_STATUSES.has(st) && !OUT_STATUSES.has(st)) unknown.add(st || '(blank)');
        if (OURS.has(v.barcode)) { S.sizes[v.barcode] = IN_STATUSES.has(st) ? 1 : 0; S.statuses[v.barcode] = st; }
      }
      S.products++;
    } catch (e) { S.errors.push(p.handle + ': ' + e.message); }
    S.done++;
    await sleep(600);
  }
  S.unknownStatuses = [...unknown];
  S.checked_at = new Date().toISOString();
  S.finished = true;
})();
'started';
