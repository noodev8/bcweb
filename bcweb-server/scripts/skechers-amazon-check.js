// Skechers Amazon check — READ ONLY. For each style code: Amazon listings carrying the code, Fashion rank, Buy Box, sellers
// (FBA / FBM, Amazon itself flagged), and our profit per pair at COST via BCWEB's own Amazon formula (utils/prospect.js).
// Usage: cd bcweb-server && node scripts/skechers-amazon-check.js 205517 205334 232457
// TEMP — for the Skechers showroom (docs/skechers/showroom-note.md); delete both once the report is done.
const path = require('path');
const SRV = path.join(__dirname, '..');
process.chdir(SRV);
require('dotenv').config({ path: path.join(SRV, '.env') });
const sp = require(`${SRV}/utils/amzSpApi`);
const { CATALOG_DATA, readItem } = require(`${SRV}/utils/amzProspectRead`);
const { returnOnCost } = require(`${SRV}/utils/prospect`);

const COST = '34.65';               // £38.50 less the 10% forward-order discount
const AMAZON = 'A3P5ROKL5A1OLE';    // Amazon's own seller id on amazon.co.uk
const codes = process.argv.slice(2);
if (!codes.length) { console.log('Give style codes, e.g. 205517 205334'); process.exit(0); }

(async () => {
  const mkt = sp.marketplaceId();
  for (const code of codes) {
    let items = [], tok;
    for (let p = 0; p < 3; p++) {
      const f = await sp.spGet('/catalog/2022-04-01/items', { marketplaceIds: mkt, keywords: `Skechers ${code}`, brandNames: 'Skechers',
        includedData: CATALOG_DATA, pageSize: 20, pageToken: tok });
      items.push(...(f.items || []).map(readItem));
      tok = f.pagination?.nextToken; if (!tok) break;
    }
    const mine = items.filter((i) => JSON.stringify([i.model, i.part, i.title]).includes(code));
    console.log(`\n=== ${code}: ${mine.length} listings carry the code`);
    const rows = [];
    for (let i = 0; i < mine.length; i += 20) {
      if (i) await sp.sleep(12000);   // offers batch is ~1 per 10 s (shared with the hourly Buy Box read)
      const chunk = mine.slice(i, i + 20);
      const o = await sp.spPost('/batches/products/pricing/v0/itemOffers', { requests: chunk.map((it) => ({
        uri: `/products/pricing/v0/items/${it.asin}/offers`, method: 'GET', MarketplaceId: mkt, ItemCondition: 'New' })) })
        .catch((e) => { console.log('offers failed:', e.message); return null; });
      const by = new Map();
      for (const r of o?.responses || []) { const pl = r.body?.payload; if (pl?.ASIN) by.set(pl.ASIN, pl); }
      for (const it of chunk) {
        const pl = by.get(it.asin);
        const bb = pl && (pl.Summary?.BuyBoxPrices || [])[0];
        const price = bb ? Number(bb.LandedPrice?.Amount ?? bb.ListingPrice?.Amount) : null;
        const offers = pl?.Offers || [];
        const amz = offers.find((x) => x.SellerId === AMAZON);
        rows.push({ asin: it.asin, colour: it.colour, size: it.size, title: (it.title || '').slice(0, 38),
          rank: it.group_rank?.rank ?? null, buybox: price, sellers: pl?.Summary?.TotalOfferCount ?? null,
          fba: offers.filter((x) => x.IsFulfilledByAmazon).length, fbm: offers.filter((x) => !x.IsFulfilledByAmazon).length,
          amazon_itself: amz ? Number(amz.ListingPrice.Amount) : null,
          profit: price ? returnOnCost(String(price), COST)?.profit ?? null : null });
      }
    }
    console.table(rows);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
