// GRS's Lunar range, read in Chrome on https://www.grs-footwear.co.uk (any page) via the javascript tool, for the Lunar vs Amazon
// report (SKILL.md). Starts in the background and returns at once; poll `window.__all.finished`, then read the packed text (SKILL.md).
//
// The same packing as read-strive-range.js (the report script unpacks both), with GRS's barcode prefix 5052149 and NO title (the
// handle says it, and 1,300 titles would double the copy):
//   #handle||size,size,…
//   colour|stock bits per size (1 in stock, 0 out, - no such size)|barcodes per size (6 digits after 5052149, +N run, !raw, -)
// Lunar only (products.json vendor). GRS shows no quantities, so in stock is the size's own `available` flag. ~1,300 products at
// 0.5 s ≈ 11 minutes. When done the packed text is ALSO put on the page in a <pre> so get_page_text can read it in big pieces
// (`window.__parts[i]`, 45,000 characters each, shown one at a time by `__show(i)`) — far fewer reads than 1,000-character chunks.
window.__all = { done: 0, total: 0, prods: [], errors: [], finished: false };
(async () => {
  const A = window.__all, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const hs = [];
  for (let p = 1; p < 15; p++) {
    const d = await (await fetch('/products.json?limit=250&page=' + p, { cache: 'no-store' })).json();
    if (!d.products.length) break;
    hs.push(...d.products.filter((x) => x.vendor === 'Lunar').map((x) => x.handle));
    await sleep(800);
  }
  A.total = hs.length;
  for (const h of hs) {
    try {
      const p = await (await fetch('/products/' + h + '.js', { cache: 'no-store' })).json();
      A.prods.push({ h, v: p.variants.map((v) => [v.option1, v.option2, v.barcode, v.available ? 1 : 0]) });
    } catch (e) { A.errors.push(h); }
    A.done++;
    await sleep(500);
  }
  const ck = (b12) => { let s = 0; for (let i = 0; i < 12; i++) s += (+b12[i]) * (i % 2 ? 3 : 1); return b12 + ((10 - s % 10) % 10); };
  const inc = (b) => ck(String(BigInt(b.slice(0, 12)) + 1n).padStart(12, '0'));
  const clean = (s) => String(s == null ? '' : s).replace(/[|,\n]/g, '/');
  const lines = [];
  const all = [];
  for (const p of A.prods) {
    // Colour / Size products; a one-option product (a bag) is one colour with its option as the "size".
    const two = p.v.some((x) => x[1] != null);
    const rows = p.v.map((x) => (two ? [clean(x[0]), clean(x[1]), x[2], x[3]] : ['-', clean(x[0]), x[2], x[3]]));
    all.push(...rows);
    const sizes = [...new Set(rows.map((x) => x[1]))];
    lines.push('#' + p.h + '||' + sizes.join(','));
    for (const c of [...new Set(rows.map((x) => x[0]))]) {
      const vs = sizes.map((s) => rows.find((x) => x[0] === c && x[1] === s));
      let prev = null;
      const toks = vs.map((x) => {
        if (!x) return '-';
        const b = String(x[2] || '');
        const t = (prev && /^\d{13}$/.test(prev) && b === inc(prev)) ? '+'
          : (/^5052149\d{6}$/.test(b) && ck(b.slice(0, 12)) === b) ? b.slice(7) : '!' + b;
        prev = b;
        return t;
      });
      lines.push(c + '|' + vs.map((x) => (x ? x[3] : '-')).join('') + '|' + toks.join(','));
    }
  }
  const ok = all.filter((x) => /^\d{13}$/.test(String(x[2] || '')));
  const fp = `@fp ${all.length} ${ok.length} ${ok.reduce((a, x) => a + BigInt(x[2]), 0n)} ${all.filter((x) => x[3]).length} ${A.prods.length}`;
  const enc = [fp, ...lines].join('\n').replace(/(?:,\+)+/g, (m) => ',+' + (m.length / 2)) + '\n';
  window.__parts = [];
  let cur = '';
  for (const l of enc.split('\n')) {
    if (!l) continue;
    if ((cur + l + '\n').length > 45000) { window.__parts.push(cur); cur = ''; }
    cur += l + '\n';
  }
  if (cur) window.__parts.push(cur);
  window.__show = (i) => { document.body.innerHTML = '<main><pre id="grs-range"></pre></main>'; document.getElementById('grs-range').textContent = window.__parts[i]; return window.__parts[i].length; };
  A.finished = true;
})();
'started';
