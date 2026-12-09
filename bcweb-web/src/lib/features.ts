/*
=======================================================================================================================================
Module: lib/features.ts  —  front-end feature switches
=======================================================================================================================================
Switches for features that are OFF but deliberately NOT deleted, so reviving one is a single edit here rather than an archaeology
exercise in git history. A switch lives here only while the feature behind it is intact and could plausibly come back.
=======================================================================================================================================
*/

/*
 * Shopify "match Amazon price" autopilot — RETIRED 2026-09-15 (owner).
 *
 * It pinned a flagged style's Shopify price to Amazon's cheapest in-stock size, via a cron job (C:\scripts\amz-match) that is now
 * rem'd out; migrations/20260915_amz_match_disable.sql cleared skusummary.match_amazon_price on every row. Shopify is priced
 * independently now, with Amazon shown as CONTEXT on the drill (per-size price and stock in the size curve, the spread on the setter)
 * and never acted on — the same price nets roughly twice as much on Shopify with no referral fee, and matching down removed the
 * headroom that funds Google Shopping ads.
 *
 * With this false, MatchAmazonPanel is never rendered: no way to switch a style onto autopilot, and any style still carrying the flag
 * gets the normal manual setter instead of a dead autopilot card. The panel, its API route and the list badges are all kept.
 * Set true to bring the whole thing back (and un-rem the cron — this flag only controls the UI).
 */
export const AMZ_MATCH_UI = false;

/*
 * Slow — the monthly chart and the Month | Week list — HIDDEN 2026-10-10 (owner: "hide the chart and grid, in case I want
 * it back later"). The page now leads with the stock split (Selling % as the track) and the sitting list. With this false the page
 * doesn't render either piece AND doesn't fetch /analytics-stock-sales (nor shows its stale-reading banner). The components, the route
 * and the nightly stock_daily job are all kept. Set true to bring both back, below the sitting list.
 */
export const STOCK_SALES_FLOW = false;

/*
 * SKU health (/sku-health) — HIDDEN 2026-11-05 (owner: "Its confusing me. The whole screen. I think hide the whole screen until I know
 * if I want it back"). With this false the Admin tile is not shown; the page, its two read-only routes (/sku-health-overview,
 * /sku-health-history — worked out live from sales, nothing saved) are all kept and still open from the URL. Set true to bring the
 * tile back. (Its dashboard strip was removed the same day; the old sku_health_snapshot table is unused.)
 */
export const SKU_HEALTH = false;

/*
 * OVERSTOCK — RETIRED 2026-12-06 (owner: "Do we even need overstock at all then? One less thing to think about" … "I was wrong on 15
 * november. retire it, keep the code for now but hopefully we can remember to remove it if doesnt come back").
 *
 * Why: every overstocked size already had a pricing routine — the Amazon Buy Box (selling at FBA), Amazon review dates, or Shopify
 * review dates (that day 15 sizes: 7 / 7 / 1) — so Overstock was a second door to the same sizes with a reason that could mislead
 * (Ives White 06: 5 top-up pairs "over" behind 49 older pairs — a cut moves all 54, and the tag could only end at day 90). Re-buying
 * is already sales-led on the order screens. Pricing now has ONE route per size: New Additions while new, then the Buy Box / review
 * dates.
 *
 * With this false: Daily has no Overstock figure, Range has no Overstocked pill, and the overstock tag (components/OverstockTag) shows
 * nowhere. Kept and still working: /analytics/overstock (GET /overstock-list), the two-door page, the Shopify / Amazon overstock cards,
 * the server rule (utils/stockLadder.js — still computed; the ladder lists use it) and every Shopify overstock size price already set
 * (they stay in force and show on the Shopify cards' size line like any size price).
 * REMOVE THE CODE if Overstock hasn't come back by 2027-03-06 (owner asked to be reminded — CLAUDE.md "Removed on purpose").
 */
export const OVERSTOCK_UI = false;

/*
 * Shopify vs Amazon — the "Set Amazon to £Y" button, HIDDEN 2026-12-09 (owner: "just allow Shopify price changes … lining them up with
 * what we are doing on Amazon elsewhere"). Amazon is priced on its own cards; this screen brings Shopify in line with them, so a press
 * here that moves Amazon would go the wrong way. With this false only "Set Shopify to £X" shows. Kept: the button, and the server's
 * side 'amazon' (routes/pricing-vs-amazon-match.js — every Amazon size of the style, in stock or not). Set true to bring it back.
 */
export const VS_AMAZON_SET_AMAZON = false;
