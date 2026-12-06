/*
=======================================================================================================================================
Util: overstockCards   (THE copy of what an OVERSTOCK card shows per size — owner 2026-11-15, docs/overstock/PLAN.md)
=======================================================================================================================================
Purpose: The overstock cards are the Shopify price cards narrowed to the styles holding an OVERSTOCKED size (the Stock ladder's label —
         utils/stockLadder.js, redefined 2026-12-06: the pairs of its latest delivery that won't be gone 90 days after it, at the
         rate they are selling; no sale since = every pair). Decision 1: one card per STYLE,
         with a size price box for each overstocked size beside the style price. This builds those rows (decision 4), for many styles in
         a fixed number of queries. Read by routes/pricing-all-list.js ?step=overstocked.

Per overstocked size, size order:
  code, size
  held      pairs we hold — the ladder's number: local free + Amazon total (utils/slowSizes.js)
  fba       of those, live at Amazon (amzfeed.amzlive) — shown as "n at Amazon"
  over      pairs over — what needs to sell (the ladder's `over`)
  in_days   days since its latest delivery (the ladder's `delivered_days`) — the 90-day clock
  sold_since units sold since that delivery, ANY channel, net (the ladder's `sold_since`; 0 = the unsold kind)

The size price in force (own_price / own_kind) is on the card's own size list (utils/shopifyCards.js) — not repeated here.
ONLY sizes overstocked NOW (decision 6): a size that sells down (or passes day 90 of its delivery) drops off, its markdown (if any) stays (decision 6); the
price screens' "overstock" tag (decision 8, 2026-11-30) goes with it.
=======================================================================================================================================
*/

const sizeKey = (code) => { const s = code.split('-').pop(); return /^[0-9]+([.][0-9]+)?$/.test(s) ? Number(s) : Infinity; };

/**
 * @param db     pool query wrapper or a client
 * @param skus   the Stock ladder's rows (readStockLadder().skus) — only `overstocked` ones are used
 * @returns Map(groupid -> [{ code, size, held, fba, over, in_days, sold_since }])
 */
async function overstockSizes(db, skus) {
  const over = skus.filter((s) => s.overstocked);
  const out = new Map();
  if (!over.length) return out;
  const codes = over.map((s) => s.code);
  const fba = await db.query(`SELECT code, MAX(COALESCE(amzlive, 0))::int AS live FROM amzfeed WHERE code = ANY($1::text[]) GROUP BY code`, [codes]);
  const fbaOf = new Map(fba.rows.map((r) => [r.code, Number(r.live)]));
  for (const s of over.sort((a, b) => sizeKey(a.code) - sizeKey(b.code) || a.code.localeCompare(b.code))) {
    if (!out.has(s.groupid)) out.set(s.groupid, []);
    out.get(s.groupid).push({
      code: s.code, size: s.code.split('-').pop(),
      held: s.units, fba: fbaOf.get(s.code) ?? 0, over: s.over, in_days: s.delivered_days, sold_since: s.sold_since,
    });
  }
  return out;
}

module.exports = { overstockSizes };
