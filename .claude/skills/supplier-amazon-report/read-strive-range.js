// Strive's whole range, read in Chrome on https://strivefootwear.com (any page) via the javascript tool, for the Strive vs Amazon
// report (SKILL.md). Starts in the background and returns at once; poll `window.__all.finished`, then read `window.__chunks[i]`.
//
// Why packed (2026-12-11): the javascript tool returns only ~1,000 characters a call, and the range is ~2,500 sizes. Per product:
//   #handle|title|size,size,…
//   colour|stock bits per size (1 in stock, 0 out, - no such size)|barcodes per size
// A barcode is its last 6 digits when it is 5056058xxxxxx (Strive's own prefix), '+N' = the next N sizes each count up by one
// (check digit recomputed), '!raw' = anything else as Strive typed it, '-' = no such size. The first chunk opens with a fingerprint
// line (@fp sizes valid-barcodes barcode-sum in-stock products) that the report script checks the copy against.
// Shoes only (products with Colour + Size options): the insoles / display racks are left out.
// UPDATE MODE (owner, 2026-12-13): replace __SINCE__ with the date `node scripts/supplier-amazon-report.js strive --since` prints;
// only products Strive changed since then are opened, every handle goes in an @all line (removed products drop out). '' = all.
const SINCE = '__SINCE__';
window.__all = { done: 0, total: 0, listed: 0, prods: [], errors: [], finished: false };
(async () => {
  const A = window.__all, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const hs = [];
  const allHs = [];
  for (let p = 1; p < 6; p++) {
    const d = await (await fetch('/products.json?limit=250&page=' + p, { cache: 'no-store' })).json();
    if (!d.products.length) break;
    for (const x of d.products) {
      allHs.push(x.handle);
      if (!SINCE || String(x.updated_at || x.created_at || '') >= SINCE) hs.push(x.handle);
    }
    await sleep(800);
  }
  A.listed = allHs.length;
  A.total = hs.length;
  for (const h of hs) {
    try {
      const p = await (await fetch('/products/' + h + '.js', { cache: 'no-store' })).json();
      A.prods.push({ h, title: p.title, opts: p.options.map((o) => o.name), v: p.variants.map((v) => [v.option1, v.option2, v.option3, v.barcode, v.available ? 1 : 0]) });
    } catch (e) { A.errors.push(h); }
    A.done++;
    await sleep(700);
  }
  // Pack.
  const ck = (b12) => { let s = 0; for (let i = 0; i < 12; i++) s += (+b12[i]) * (i % 2 ? 3 : 1); return b12 + ((10 - s % 10) % 10); };
  const inc = (b) => ck(String(BigInt(b.slice(0, 12)) + 1n).padStart(12, '0'));
  const shoes = A.prods.filter((p) => p.opts.join('+') === 'Colour+Size');
  const lines = [];
  for (const p of shoes) {
    const sizes = [...new Set(p.v.map((x) => x[1]))];
    lines.push('#' + p.h + '|' + p.title.replace(/\|/g, '/') + '|' + sizes.join(','));
    for (const c of [...new Set(p.v.map((x) => x[0]))]) {
      const vs = sizes.map((s) => p.v.find((x) => x[0] === c && x[1] === s));
      let prev = null;
      const toks = vs.map((x) => {
        if (!x) return '-';
        const b = String(x[3] || '');
        const t = (prev && /^\d{13}$/.test(prev) && b === inc(prev)) ? '+'
          : (/^5056058\d{6}$/.test(b) && ck(b.slice(0, 12)) === b) ? b.slice(7) : '!' + b;
        prev = b;
        return t;
      });
      lines.push(c.replace(/\|/g, '/') + '|' + vs.map((x) => (x ? x[4] : '-')).join('') + '|' + toks.join(','));
    }
  }
  const v = shoes.flatMap((p) => p.v);
  const ok = v.filter((x) => /^\d{13}$/.test(String(x[3] || '')));
  const fp = `@fp ${v.length} ${ok.length} ${ok.reduce((a, x) => a + BigInt(x[3]), 0n)} ${v.filter((x) => x[4]).length} ${shoes.length}`;
  const enc = [fp, '@since ' + SINCE, '@all ' + allHs.join(','), ...lines].join('\n').replace(/(?:,\+)+/g, (m) => ',+' + (m.length / 2)) + '\n';
  // Saved straight to Downloads (owner, 2026-12-13): no hand copy of the packed text. The owner OKs this download each run.
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([enc], { type: 'text/plain' }));
  a.download = 'strive-range-' + stamp + '.txt';
  document.body.appendChild(a); a.click(); a.remove();
  A.file = a.download;

  window.__chunks = [];
  let cur = '';
  for (const l of enc.split('\n')) {
    if ((cur + l + '\n').length > 920) { window.__chunks.push(cur); cur = ''; }
    cur += l + '\n';
  }
  if (cur) window.__chunks.push(cur);
  A.finished = true;
})();
'started';
