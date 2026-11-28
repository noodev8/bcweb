/*
=======================================================================================================================================
Util: priceDrops — THE copy of the Price Drops rule (the monthly "Latest Price Drops" email's collection, docs/email/PLAN.md)
=======================================================================================================================================
THE RULE (owner, 2026-11-28 — plan decision 1). A style is a Price Drop when ALL of:
  - live on Shopify (skusummary.shopify = 1);
  - its Shopify price today is at least MIN_DROP_PCT (5%) below what it was 30 days ago (owner, 2026-11-28: penny trims aren't a
    drop a customer notices) — the old_price of its FIRST 'SHP' price_change_log row inside the window is the price in force 30
    days ago; no row in the window = unchanged = not a drop — OR it has an OVERSTOCK size price
    (utils/sizePrice.js, kind 'overstock') set in the last 30 days and still in force (ACTIVE_SQL). Clearance size prices don't count:
    the owner named overstock markdowns only;
  - its season is 'Any' or the one we're in (Summer = April..August, utils/portfolioStatus.js; everything else Winter). The owner
    sets season on Back Office → Seasons;
  - NO stock minimum (owner: "regardless of how many sizes in stock").
The email never causes a price change: this only reads cuts already made for pricing reasons.

PCT OFF — each style's biggest cut against RRP (the crossed-out price on the site): its style price, or its cheapest qualifying
  overstock size price. The email subject's "up to X%" is the MAX over the list, rounded DOWN so the claim is always true (plan
  decision 4). null when the RRP can't be read or isn't above the price.
=======================================================================================================================================
Exports:
  TAG                     'price-drops' — the collection tag; the owner's smart collection is "Product tag is equal to price-drops"
  currentSeason(date?)    'Summer' | 'Winter'
  priceDrops()            -> [{ groupid, title, season, price, price_30d, rrp, overstock_sizes, best_price, pct_off }]
  upToPct(rows)           -> integer | null   // the subject's X
=======================================================================================================================================
*/

const { query } = require('../database');
const { safeNumeric } = require('./sql');
const { ACTIVE_SQL } = require('./sizePrice');
const { SUMMER_FIRST_MONTH, SUMMER_LAST_MONTH } = require('./portfolioStatus');

const TAG = 'price-drops';
const WINDOW_DAYS = 30;
const MIN_DROP_PCT = 5;

function currentSeason(date = new Date()) {
  const m = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', month: 'numeric' }).format(date));
  return m >= SUMMER_FIRST_MONTH && m <= SUMMER_LAST_MONTH ? 'Summer' : 'Winter';
}

async function priceDrops() {
  const season = currentSeason();
  const r = await query(`
    WITH win AS (
      SELECT DISTINCT ON (groupid) groupid, old_price AS price_30d
      FROM price_change_log
      WHERE channel = 'SHP' AND COALESCE(changed_at, change_date::timestamptz) >= now() - make_interval(days => $2)
      ORDER BY groupid, COALESCE(changed_at, change_date::timestamptz), id
    ),
    over AS (
      SELECT a.groupid, MIN(a.price) AS min_size_price, COUNT(*)::int AS sizes
      FROM (${ACTIVE_SQL}) a
      JOIN shopify_size_price sp ON sp.code = a.code
      WHERE a.kind = 'overstock' AND sp.set_at >= now() - make_interval(days => $2)
      GROUP BY a.groupid
    )
    SELECT ss.groupid,
           COALESCE(NULLIF(t.shopifytitle, ''), ss.groupid) AS title,
           ss.season,
           ${safeNumeric('ss.shopifyprice')} AS price,
           w.price_30d,
           ${safeNumeric('ss.rrp')} AS rrp,
           COALESCE(o.sizes, 0) AS overstock_sizes,
           LEAST(${safeNumeric('ss.shopifyprice')}, o.min_size_price) AS best_price
    FROM skusummary ss
    LEFT JOIN title t ON t.groupid = ss.groupid
    LEFT JOIN win w   ON w.groupid = ss.groupid
    LEFT JOIN over o  ON o.groupid = ss.groupid
    WHERE ss.shopify = 1
      AND TRIM(COALESCE(ss.season, '')) IN ('Any', $1)
      AND ((w.price_30d IS NOT NULL AND ${safeNumeric('ss.shopifyprice')} <= w.price_30d * (1 - $3::numeric / 100)) OR o.groupid IS NOT NULL)
    ORDER BY ss.groupid
  `, [season, WINDOW_DAYS, MIN_DROP_PCT]);

  return r.rows.map((x) => {
    const num = (v) => (v === null || v === undefined ? null : Number(v));
    const rrp = num(x.rrp), best = num(x.best_price);
    const pct = rrp && best !== null && rrp > best ? ((rrp - best) / rrp) * 100 : null;
    return { groupid: x.groupid, title: x.title, season: x.season, price: num(x.price), price_30d: num(x.price_30d), rrp,
      overstock_sizes: x.overstock_sizes, best_price: best, pct_off: pct === null ? null : Math.round(pct * 10) / 10 };
  });
}

function upToPct(rows) {
  const p = rows.map((r) => r.pct_off).filter((v) => v !== null);
  return p.length ? Math.floor(Math.max(...p)) : null;
}

module.exports = { TAG, currentSeason, priceDrops, upToPct };
