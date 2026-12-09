/*
=======================================================================================================================================
Module: utils/shopifyAmazonMatch.js   — THE rules for Shopify vs Amazon (owner, 2026-12-09)
=======================================================================================================================================
WHY. Shopify prices per STYLE, Amazon per SIZE. The owner no longer minds which channel is dearer (the old "Shopify never under
     Amazon" floor and its screen were dropped 2026-12-09); the job is to find the styles where the two DIFFER and match one side to
     the other with one press. Shopify stays on its one style price (no per-size Shopify price for this).

THE RULES (owner, 2026-12-09):
  - Which styles: live on Shopify (skusummary.shopify = 1) with at least one size IN STOCK at Amazon (amzlive > 0). A size Amazon
    lists but has none of shows no price a customer can see, so it is left out of the comparison.
  - The Amazon figure is the DEAREST in-stock size ("amazon_top"). Compared to the penny with the Shopify style price — no margin:
    'higher' (Shopify dearer), 'lower' (Shopify cheaper) or 'same'.
  - SET SHOPIFY TO AMAZON: the style price becomes amazon_top (W1, utils/priceWrite.js → writeShopifyPrice).
  - SET AMAZON TO SHOPIFY: only when Amazon has ONE price across its in-stock sizes ("single"). EVERY Amazon size of the style then
    gets the Shopify price — out-of-stock ones too (owner, 2026-12-09), so a size coming back into stock doesn't bring an old price
    back onto this screen (amazonSizes; W-A1, writeAmzPrice). When Amazon's sizes differ it is not offered — it would flatten what the Amazon price cards
    set size by size, and Amazon leads.
  - No review date either way, and the note says which side was matched (NOTE_*). Nothing blocks: below cost / break-even, over RRP
    are flagged by the writes as everywhere else.
  - A Shopify SIZE price (utils/sizePrice.js) is ignored here — the comparison is the style price.
Readers: routes/pricing-vs-amazon.js (the list) and routes/pricing-vs-amazon-match.js (the press, which re-reads through loadStyles).
=======================================================================================================================================
*/

const { safeNumeric } = require('./sql');

const NOTE_SHOPIFY = 'Shopify matched to Amazon';
const NOTE_AMAZON = 'Amazon matched to Shopify';

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const cents = (v) => Math.round(v * 100);

// 'higher' | 'lower' | 'same' | null (a price we can't read) — Shopify against Amazon's dearest in-stock size, to the penny.
function compare(shopifyPrice, amazonTop) {
  if (shopifyPrice === null || amazonTop === null) return null;
  const d = cents(shopifyPrice) - cents(amazonTop);
  return d > 0 ? 'higher' : d < 0 ? 'lower' : 'same';
}

// loadStyles(db, groupid?) -> rows (every qualifying style, or just that one). `db` = pool query wrapper or a transaction client.
// NB: no backticks anywhere in the SQL — it is a JS template literal.
async function loadStyles(db, groupid = null) {
  const params = groupid ? [groupid] : [];
  const only = groupid ? 'AND af.groupid = $1' : '';
  const r = await db.query(`
    WITH af AS (
      -- One row per Amazon size in stock there. MAX guards a code that appears twice in amzfeed.
      SELECT af.groupid, af.code, MAX(${safeNumeric('af.amzprice')}) AS price, SUM(COALESCE(af.amzlive,0)) AS live
      FROM amzfeed af
      WHERE COALESCE(af.amzlive,0) > 0 ${only}
      GROUP BY 1, 2
      HAVING MAX(${safeNumeric('af.amzprice')}) IS NOT NULL
    ),
    sold AS (
      SELECT groupid,
             SUM(qty) FILTER (WHERE channel='SHP') AS shp,
             SUM(qty) FILTER (WHERE channel='AMZ') AS amz
      FROM sales
      WHERE qty > 0 AND solddate >= CURRENT_DATE - 30 AND channel IN ('SHP','AMZ')
        AND groupid IN (SELECT groupid FROM af)
      GROUP BY groupid
    ),
    codes AS (
      -- The Inventory search haystack: internal size codes + Amazon SKUs, so a pasted code finds its style.
      SELECT groupid, string_agg(code, ' ') || COALESCE(' ' || string_agg(sku, ' ') FILTER (WHERE sku IS NOT NULL), '') AS codes
      FROM skumap WHERE groupid IN (SELECT groupid FROM af)
      GROUP BY groupid
    )
    SELECT ss.groupid, t.shopifytitle, ss.segment, NULLIF(TRIM(ss.supplier),'') AS supplier, c.codes,
           ${safeNumeric('ss.shopifyprice')} AS shopify_price,
           COALESCE(so.shp,0) AS shp_30d, COALESCE(so.amz,0) AS amz_30d,
           json_agg(json_build_object('code', af.code, 'size', SUBSTRING(af.code FROM '[^-]*$'), 'price', af.price, 'live', af.live)
                    ORDER BY CASE WHEN SUBSTRING(af.code FROM '[^-]*$') ~ '^[0-9]+([.][0-9]+)?$'
                                  THEN SUBSTRING(af.code FROM '[^-]*$')::numeric END NULLS LAST, af.code) AS sizes
    FROM af
    JOIN skusummary ss ON ss.groupid = af.groupid AND ss.shopify = 1
    LEFT JOIN title t  ON t.groupid = ss.groupid
    LEFT JOIN sold so  ON so.groupid = ss.groupid
    LEFT JOIN codes c  ON c.groupid = ss.groupid
    GROUP BY ss.groupid, t.shopifytitle, ss.segment, ss.supplier, c.codes, ss.shopifyprice, so.shp, so.amz
  `, params);

  return r.rows.map((x) => {
    const sizes = (x.sizes || []).map((s) => ({ code: s.code, size: s.size, price: Number(s.price), live: Number(s.live) }));
    const prices = sizes.map((s) => cents(s.price));
    const amazonTop = prices.length ? Math.max(...prices) / 100 : null;
    const shopifyPrice = num(x.shopify_price);
    return {
      groupid: x.groupid,
      title: x.shopifytitle || null,
      segment: x.segment || null,
      supplier: x.supplier || null,
      codes: x.codes || null,
      shopify_price: shopifyPrice,
      amazon_top: amazonTop,
      amazon_single: prices.length > 0 && prices.every((p) => p === prices[0]),
      compare: compare(shopifyPrice, amazonTop),
      shp_30d: Number(x.shp_30d),
      amz_30d: Number(x.amz_30d),
      sizes,
    };
  });
}

// amazonSizes(db, groupid) -> every Amazon size of the style, in stock or not: [{ code, price (number | null — junk reads null) }].
// What "Set Amazon to Shopify" writes.
async function amazonSizes(db, groupid) {
  const r = await db.query(`
    SELECT code, MAX(${safeNumeric('amzprice')}) AS price
    FROM amzfeed WHERE groupid = $1 AND code IS NOT NULL
    GROUP BY code ORDER BY code
  `, [groupid]);
  return r.rows.map((x) => ({ code: x.code, price: num(x.price) }));
}

module.exports = { loadStyles, amazonSizes, compare, NOTE_SHOPIFY, NOTE_AMAZON };
