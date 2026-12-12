/*
=======================================================================================================================================
Util: utils/wmscSite.js — read West Midland Shoe Company's live stock pages (THE copy; owner, 2026-12-12)
=======================================================================================================================================
West Midland (WMSC — our supplier 'West Midland': Free Spirit; also Adesso, Capollini, Country Jack, which we don't stock yet) sends no
stock list. Its trade "Stocklinks" (wmsc.co.uk/pages/wholesale-stocklinks) open one plain PHP page per brand:
   https://stock.wmsc.co.uk/stocklines.php?brand=Free%20Spirit
It answers a plain server request with the whole brand on one page (checked 2026-12-12: 200 with no login and no browser — Free Spirit
109 styles, Adesso 352, Capollini 184 of which 93 are bags, Country Jack 2), so BCWEB reads it itself: no Chrome, no tokens.

THE PAGE (one block per style, 2026-12-12):
   <h2 class="ProductItem__Title">41226 - Charlie Black A/Boot</h2>
   <div class="variant"><div><strong>Pack</strong></div><div><br></div><div>3+ x Pack D</div></div>   ← row labels
   <div class="variant"><div><strong>4</strong></div><div>5+</div><div>1</div></div>                    ← size 4: 5+ singles, 1 pack
   … <div class="total">TOTAL …</div>
   <span class="ProductItem__Price">&pound31.00</span>                                                   (no ';' after &pound)
   on sale:  <del>£21.95</del> … <span style="color:red"> £17.56</span>
  - The style is the number before ' - ' — and it is the FIRST PART OF OUR CODE (40541-FRISCO-SMOKE = "40541 - Frisco Smoke"), so a
    style is matched on that, no barcode. Sizes are WMSC's own: UK 3–9 for Free Spirit (= our code's suffix, '04' = '4'), EU 36–45
    for Adesso / Capollini; 'Qty' for a bag.
  - A Capollini bag sold with a shoe reads "L200Bag (CB001) - Dark Navy Bag": the bag is CB001 (the code in brackets — the barcode
    spreadsheet's SKU; the same bag shows again under every shoe it goes with), so that is its style.
  - The first value under a size is SINGLE PAIRS; any further rows are pre-packs (a fixed size run, "3+ x Pack D"). Only singles
    count as stock (owner, 2026-12-12) — packs are kept for reading, never a rule. Counts stop at "5+" (read as 5). A size not shown
    is out.
  - Price: the trade price, and the red sale price when there is one (30 Free Spirit lines, ~20% off, 2026-12-12). cost() = the
    price we'd pay today — the sale price if any — shown, never written to our cost.
=======================================================================================================================================
Exports:
  BRAND_PAGES          WMSC's brand pages (their names — Free Spirit is also our skusummary.brand)
  readBrand(brand)     -> [{ style, name, sizes: { '4': { pairs, packs: [n, …] } }, packNames, price, sale, img }] — throws on a bad read
  cost(item)           -> the price we'd pay today (sale price, else price)
=======================================================================================================================================
*/

const BASE = 'https://stock.wmsc.co.uk/stocklines.php?brand=';
const BRAND_PAGES = ['Free Spirit', 'Adesso', 'Capollini', 'Country Jack'];

const text = (s) => s.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const MONEY = /(?:£|&pound;?|&#163;)\s*([\d.,]+)/g;
const pairs = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : 0; };   // '5+' → 5, '' → 0

function parse(html) {
  const out = [];
  for (const block of html.split('ProductItemContainer wholesale').slice(1)) {
    const title = text((block.match(/ProductItem__Title[^>]*>([\s\S]*?)<\/h2>/) || [])[1] || '');
    const m = title.match(/^(\S+)(?:\s+\((\w+)\))?\s*-\s*(.*)$/);
    if (!m) continue;
    const [stockHtml, rest = ''] = block.split('class="total"');
    // Each <div class="variant"> is one column: a label (Pack / a size) then one value per row. The cells hold no nested divs.
    const cols = stockHtml.split('<div class="variant">').slice(1)
      .map((c) => [...c.matchAll(/<div>([\s\S]*?)<\/div>/g)].map((x) => text(x[1])));
    const packNames = ((cols.find((c) => c[0] === 'Pack') || []).slice(2)).filter(Boolean);
    const sizes = {};
    for (const c of cols) {
      if (c[0] === 'Pack' || !c[0]) continue;
      sizes[c[0]] = { pairs: pairs(c[1]), packs: c.slice(2).map(pairs) };
    }
    const priceHtml = rest.slice(rest.indexOf('ProductItem__PriceList'));
    const was = (priceHtml.match(/<del>\s*(?:£|&pound;?|&#163;)\s*([\d.,]+)/) || [])[1];
    const prices = [...priceHtml.matchAll(MONEY)].map((x) => Number(x[1].replace(/,/g, '')));
    out.push({
      style: m[2] || m[1], name: m[3], sizes, packNames,
      price: was ? Number(was) : (prices[0] ?? null),
      sale: was ? prices[prices.length - 1] : null,
      img: (block.match(/data-src="([^"]+)"/) || [])[1] || null,
    });
  }
  return out;
}

async function readBrand(brand) {
  const res = await fetch(BASE + encodeURIComponent(brand), {
    headers: { 'User-Agent': 'BCWEB stock check' }, signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`West Midland's ${brand} page answered ${res.status}`);
  const items = parse(await res.text());
  // A page that reads as (nearly) empty is a broken read, not a sold-out brand — it would mark every size Can't get.
  if (items.length < 5) throw new Error(`Only ${items.length} styles read from West Midland's ${brand} page — the page may have changed`);
  const noPrice = items.filter((i) => i.price === null).length;
  if (noPrice > items.length / 2) throw new Error(`${noPrice} of ${items.length} ${brand} styles read without a price — the page may have changed`);
  return items;
}

const cost = (item) => item.sale ?? item.price;

module.exports = { BRAND_PAGES, readBrand, cost, parse };
