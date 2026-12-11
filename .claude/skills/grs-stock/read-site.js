// GRS stock read — run in Chrome on https://www.grs-footwear.co.uk (any page), via the javascript tool. Replace the two placeholders
// below with the JSON arrays printed by `node scripts/supplier-stock-load.js grs --barcodes` and `grs --prefixes`. It starts in
// the background and returns at once; poll `window.__gv.finished`, then collect the result with the expression in SKILL.md step 3.
//
// Why this shape (2026-12-11): GRS shows NO quantities (the trade grid says In / Low / Last / Out of stock only), so a size's own
// `available` flag is the read: 1 in stock, 0 out. /products.json (public, no barcodes) lists all 1,868 products with each size's SKU,
// and GRS's SKUs start with our style code's first part (FLE030WT7 = our FLE030-IVES-WHITE-07), so only those products' /products/
// <handle>.js (which carries the barcode) are opened — ~150 instead of 1,868. 'O' and '0' are treated alike (our FLEO50 typo).
// Paced (0.8 s / 0.6 s): a few minutes of light reads, like someone browsing the range.
const OURS = new Set(__BARCODES__);
const norm = (s) => String(s || '').toUpperCase().replace(/O/g, '0');
const PREFIXES = [...new Set(__PREFIXES__.map(norm))];
window.__gv = { done: 0, total: 0, sizes: {}, products: 0, errors: [], prefixesNotSeen: [], finished: false };
(async () => {
  const S = window.__gv, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  for (const p of cand) {
    try {
      const j = await (await fetch('/products/' + p.handle + '.js', { cache: 'no-store' })).json();
      for (const v of j.variants) if (OURS.has(v.barcode)) S.sizes[v.barcode] = v.available ? 1 : 0;
      S.products++;
    } catch (e) { S.errors.push(p.handle); }
    S.done++;
    await sleep(600);
  }
  S.checked_at = new Date().toISOString();
  S.finished = true;
})();
'started';
