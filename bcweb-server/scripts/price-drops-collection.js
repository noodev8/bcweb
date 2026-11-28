/*
=======================================================================================================================================
Script: price-drops-collection.js — keep the Price Drops collection in step with the rule (docs/email/PLAN.md, decisions 1 and 7)
=======================================================================================================================================
Usage:  node scripts/price-drops-collection.js            dry run: who joins, who leaves, the "up to X%" — writes nothing
        node scripts/price-drops-collection.js --apply    tags / untags on Shopify through utils/collectionTags.js

Nightly on the VPS once the owner is happy with the dry run (owner adds the cron line; docs/crontab.txt is then re-pulled).

THE RULE lives in utils/priceDrops.js (THE copy) — this only diffs it against collection_member and applies the difference. Tags go
through utils/collectionTags.js → setTag, so the DB stays the record and Shopify carries a copy; a style already holding 3 tags is
reported as failed, not forced. Then the Shopify collection is put in order, biggest drop first (orderBiggestDropFirst). The collection row ('price-drops') is created on the first --apply if it doesn't exist.
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { query, pool } = require('../database');
const { TAG, currentSeason, priceDrops, upToPct } = require('../utils/priceDrops');
const { memberIds, createCollection, setTag } = require('../utils/collectionTags');

const { shopifyGraphQL } = require('../utils/shopify');

const OPERATOR = 'price-drops';

// BIGGEST DROP FIRST (owner, 2026-11-28 — plan decision 13): the email promises "up to X% off", so the X% is the first thing seen.
// Order = pct_off (vs RRP) high to low; a style with no readable RRP, or a product in the collection that isn't in today's rows (its
// tag came off a moment ago and Shopify hasn't caught up), goes last. Works on the collection's ACTUAL products — a just-tagged
// product Shopify hasn't added yet is picked up next night. The collection is switched to MANUAL sort if the owner changes it back.
async function orderBiggestDropFirst(rows) {
  const d = await shopifyGraphQL(`{ collections(first: 1, query: "handle:${TAG}") { nodes { id handle sortOrder
      products(first: 250) { nodes { id handle } } } } }`);
  const c = d.collections.nodes.find((n) => n.handle === TAG);
  if (!c) { console.log(`No Shopify collection with handle ${TAG} — nothing to order.`); return; }

  if (c.sortOrder !== 'MANUAL') {
    const u = await shopifyGraphQL(`mutation($input: CollectionInput!) { collectionUpdate(input: $input) { userErrors { message } } }`,
      { input: { id: c.id, sortOrder: 'MANUAL' } });
    if (u.collectionUpdate.userErrors.length) throw new Error('sortOrder: ' + JSON.stringify(u.collectionUpdate.userErrors));
  }

  const handles = (await query(`SELECT groupid, NULLIF(TRIM(handle), '') AS handle FROM skusummary WHERE groupid = ANY($1)`,
    [rows.map((r) => r.groupid)])).rows;
  const pctByHandle = new Map();
  const pct = new Map(rows.map((r) => [r.groupid, r.pct_off]));
  for (const h of handles) if (h.handle) pctByHandle.set(h.handle, pct.get(h.groupid) ?? -1);

  const ordered = [...c.products.nodes].sort((x, y) => (pctByHandle.get(y.handle) ?? -2) - (pctByHandle.get(x.handle) ?? -2));
  const moves = ordered.map((p, i) => ({ id: p.id, newPosition: String(i) }));
  for (let i = 0; i < moves.length; i += 250) {
    const r = await shopifyGraphQL(`mutation($id: ID!, $moves: [MoveInput!]!) { collectionReorderProducts(id: $id, moves: $moves) {
        userErrors { field message } } }`, { id: c.id, moves: moves.slice(i, i + 250) });
    if (r.collectionReorderProducts.userErrors.length) throw new Error('reorder: ' + JSON.stringify(r.collectionReorderProducts.userErrors));
  }
  console.log(`Ordered ${moves.length} products biggest drop first.`);
}
const apply = process.argv.includes('--apply');

(async () => {
  const rows = await priceDrops();
  const want = new Set(rows.map((r) => r.groupid));
  const exists = (await query(`SELECT 1 FROM collection WHERE tag = $1`, [TAG])).rows.length > 0;
  const have = new Set(exists ? await memberIds(TAG) : []);
  const join = [...want].filter((g) => !have.has(g));
  const leave = [...have].filter((g) => !want.has(g));

  console.log(`Season now: ${currentSeason()} (Any + ${currentSeason()} styles)`);
  console.log(`Price Drops: ${rows.length} styles · join ${join.length} · leave ${leave.length} · subject "up to ${upToPct(rows)}% off"\n`);
  const fmt = (v) => (v === null ? '   -  ' : v.toFixed(2).padStart(6));
  console.log('groupid'.padEnd(26), 'season'.padEnd(7), '30d ago', '   now', '   rrp', ' %off', 'ovst', ' title');
  for (const r of [...rows].sort((a, b) => (b.pct_off ?? -1) - (a.pct_off ?? -1))) {
    console.log(r.groupid.padEnd(26), String(r.season).padEnd(7), fmt(r.price_30d), fmt(r.price), fmt(r.rrp),
      (r.pct_off === null ? '  -' : String(Math.floor(r.pct_off))).padStart(5), String(r.overstock_sizes || '').padStart(4), ' ' + r.title);
  }
  if (leave.length) console.log(`\nLeaving: ${leave.join(', ')}`);

  if (!apply) { console.log('\nDry run — nothing changed. Add --apply to tag / untag.'); return; }

  if (!exists) await createCollection(TAG, OPERATOR);
  const a = join.length ? await setTag(join, TAG, true, OPERATOR) : { done: [], failed: [] };
  const l = leave.length ? await setTag(leave, TAG, false, OPERATOR) : { done: [], failed: [] };
  console.log(`\nTagged ${a.done.length}, untagged ${l.done.length}. Failed: ${a.failed.length + l.failed.length}`, [...a.failed, ...l.failed]);

  await orderBiggestDropFirst(rows);
})()
  .catch((e) => { console.error('ERR', e.code || '', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
