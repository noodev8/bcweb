// Strive stock read — run in Chrome on https://strivefootwear.com (any page), via the javascript tool. Replace __BARCODES__ with the
// JSON array printed by `node scripts/supplier-stock-load.js strive --barcodes`. It starts in the background and returns at once;
// poll `window.__sv.finished`, then collect the result with the expression in SKILL.md step 3.
//
// Why this shape (2026-12-11): /products/<handle>.js gives each size's barcode + variant id; only the product PAGE carries the exact
// pairs (<script id="strive-inventory-data"> { variantId: { quantity } }), and pages are ~1.3 MB, so pages are read only for the
// products holding our barcodes. Paced (0.7 s / 0.9 s) — the shop rate-limits fast readers.
const OURS = new Set(__BARCODES__);
window.__sv = { done: 0, total: 0, sizes: {}, products: 0, pages: 0, errors: [], finished: false };
(async () => {
  const S = window.__sv, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const handles = [];
  for (let p = 1; p < 6; p++) {
    const d = await (await fetch('/products.json?limit=250&page=' + p, { cache: 'no-store' })).json();
    if (!d.products.length) break;
    handles.push(...d.products.map((x) => x.handle));
    await sleep(800);
  }
  S.total = handles.length;
  const hits = [];
  for (const h of handles) {
    try {
      const p = await (await fetch('/products/' + h + '.js', { cache: 'no-store' })).json();
      const mine = p.variants.filter((v) => OURS.has(v.barcode));
      if (mine.length) hits.push({ h, mine });
      S.products++;
    } catch (e) { S.errors.push(h + ' js'); }
    S.done++;
    await sleep(700);
  }
  for (const { h, mine } of hits) {
    try {
      const t = await (await fetch('/products/' + h, { cache: 'no-store' })).text();
      const m = t.match(/id="strive-inventory-data"[^>]*>([\s\S]*?)<\/script>/);
      const inv = m ? JSON.parse(m[1]) : {};
      // Exact pairs where the page gives them; else the size's own in-stock flag as 1 / 0.
      for (const v of mine) {
        const q = inv[v.id] && inv[v.id].quantity;
        S.sizes[v.barcode] = typeof q === 'number' ? Math.max(0, q) : (v.available ? 1 : 0);
      }
      S.pages++;
    } catch (e) { S.errors.push(h + ' page'); }
    await sleep(900);
  }
  S.checked_at = new Date().toISOString();
  S.finished = true;
})();
'started';
