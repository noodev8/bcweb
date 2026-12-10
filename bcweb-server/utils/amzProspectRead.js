/*
=======================================================================================================================================
Util: amzProspectRead — THE copy of how Prospects reads an Amazon listing (owner, 2026-11-27)
=======================================================================================================================================
Purpose: One reading of rank / price / sellers for the Prospects screen, shared by the "Search Amazon" panel
         (routes/prospect-amazon-search.js) and the "Check on Amazon" button on a line (routes/prospect-check-amazon.js), so both say
         the same thing. Amazon calls go through utils/amzSpApi.js.
         RANK = the OVERALL group rank ("Fashion"), never the sub-category's (owner, 2026-11-27: "Margo boots is 89 in country boots
         and 865k in fashion. Its the fashion listing I need") — the sub-category is kept as `rank` for reference only.
         PRICE = the Buy Box (new), else the lowest new offer when nobody has the Buy Box.
         SELLERS = new offers counted by how they ship, FBA and FBM.
=======================================================================================================================================
Exports:
  CATALOG_DATA               the includedData a catalog call needs for readItem
  IMAGES_DATA                CATALOG_DATA + images — only Search Amazon asks for the picture (owner, 2026-12-10: "just for the search")
  readItem(item)             -> { asin, parent, title, brand, size, colour, model, part, rank, group_rank, image } from a catalog item
                                image = the MAIN photo's URL (null when the call didn't ask for images, or the listing has none)
  readOffers(summary, offers) -> { buybox, lowest, fba, fbm, amazon, amazon_buybox } from getItemOffers' Summary (no Summary -> all
                                null) and its Offers list. AMAZON (owner, 2026-12-10: "show when amz sells it themselves") = Amazon.co.uk
                                itself (utils/amzBuyBox.js → AMAZON_RETAIL_UK, the Buy Box screen's own test) is one of the sellers;
                                amazon_buybox = it holds the Buy Box. null when the Offers list wasn't passed. Offers is Amazon's top 20.
  sellersText(o)             -> '1 FBA · 3 FBM' | '' — how a check stores sellers
  rankText(n)                -> '865,412' — how a check stores the rank
  readOne(asin)              -> { item, offers } | throws — one listing, both calls (the line's button)
=======================================================================================================================================
*/

const sp = require('./amzSpApi');
const { AMAZON_RETAIL_UK } = require('./amzBuyBox');

const CATALOG_DATA = 'summaries,salesRanks,attributes,relationships';
const IMAGES_DATA = `${CATALOG_DATA},images`;

const first = (a) => (Array.isArray(a) && a.length ? a[0] : null);
const val = (attr) => first(attr)?.value ?? null;
const amount = (p) => (p && Number.isFinite(Number(p.Amount)) ? Number(p.Amount) : null);

// THE MAIN PHOTO. Amazon sends each photo at three sizes (seen 2026-12-10: 2000, 500 and 75 px, the 75 one a ._SL75_ link). The
// screen shows a ~48 px thumbnail, so the smallest MAIN at least 96 px wide (sharp on a high-DPI screen) — else the largest there is.
function mainImage(it) {
  const mains = (first(it.images)?.images || []).filter((m) => m.variant === 'MAIN' && m.link);
  if (!mains.length) return null;
  const bySize = [...mains].sort((a, b) => (a.width || 0) - (b.width || 0));
  return (bySize.find((m) => (m.width || 0) >= 96) || bySize[bySize.length - 1]).link;
}

function readItem(it) {
  const s = first(it.summaries) || {};
  const a = it.attributes || {};
  const ranks = first(it.salesRanks) || {};
  const cls = first(ranks.classificationRanks);
  const grp = first(ranks.displayGroupRanks);
  const parent = (first(it.relationships)?.relationships || []).find((r) => r.parentAsins)?.parentAsins?.[0] ?? null;
  return {
    asin: it.asin, parent, title: s.itemName || '', brand: s.brand || null, size: s.size || null, colour: s.color || null,
    model: s.modelNumber || val(a.model_number), part: val(a.part_number),
    rank: cls ? { category: cls.title, rank: cls.rank } : null,
    group_rank: grp ? { category: grp.title, rank: grp.rank } : null,
    image: mainImage(it),
  };
}

function readOffers(sum, offers) {
  if (!sum) return { buybox: null, lowest: null, fba: null, fbm: null, amazon: null, amazon_buybox: null };
  // Amazon often lists TWO offers on one size (seen 2026-12-10 on Skechers: one holding the Buy Box, one not) — either counts.
  const amz = Array.isArray(offers) ? offers.filter((o) => o.SellerId === AMAZON_RETAIL_UK) : null;
  // No offers at all = 0 / 0 (a dead listing), not null.
  const count = (ch) => (sum.NumberOfOffers || []).filter((o) => o.condition === 'new' && o.fulfillmentChannel === ch)
    .reduce((n, o) => n + (o.OfferCount || 0), 0);
  const buybox = amount(first((sum.BuyBoxPrices || []).filter((b) => String(b.condition).toLowerCase() === 'new'))?.LandedPrice)
    ?? amount(first(sum.BuyBoxPrices)?.LandedPrice);
  const lows = (sum.LowestPrices || []).map((l) => amount(l.LandedPrice)).filter((n) => n !== null);
  return {
    buybox, lowest: lows.length ? Math.min(...lows) : null, fba: count('Amazon'), fbm: count('Merchant'),
    amazon: amz ? amz.length > 0 : null, amazon_buybox: amz ? amz.some((o) => o.IsBuyBoxWinner) : null,
  };
}

const sellersText = (o) => (o.fba === null || o.fba === undefined ? '' : `${o.fba} FBA · ${o.fbm} FBM`);
const rankText = (n) => Number(n).toLocaleString('en-GB');

async function readOne(asin) {
  const mkt = sp.marketplaceId();
  const it = await sp.spGet(`/catalog/2022-04-01/items/${asin}`, { marketplaceIds: mkt, includedData: CATALOG_DATA });
  let offers = readOffers(null);
  try {
    const o = await sp.spGet(`/products/pricing/v0/items/${asin}/offers`, { MarketplaceId: mkt, ItemCondition: 'New' });
    offers = readOffers(o?.payload?.Summary);
  } catch { /* price and sellers unread — the rank alone is still worth saving */ }
  return { item: readItem(it), offers };
}

module.exports = { CATALOG_DATA, IMAGES_DATA, readItem, readOffers, sellersText, rankText, readOne };
