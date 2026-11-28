/*
=======================================================================================================================================
Script: price-drops-collection.js — keep the Price Drops collection in step with the rule (docs/email/PLAN.md, decisions 1 and 7)
=======================================================================================================================================
Usage:  node scripts/price-drops-collection.js            dry run: who joins, who leaves, the "up to X%" — writes nothing
        node scripts/price-drops-collection.js --apply    tags / untags on Shopify through utils/collectionTags.js

Nightly on the VPS once the owner is happy with the dry run (owner adds the cron line; docs/crontab.txt is then re-pulled).

THE RULE lives in utils/priceDrops.js (THE copy) — this only diffs it against collection_member and applies the difference. Tags go
through utils/collectionTags.js → setTag, so the DB stays the record and Shopify carries a copy; a style already holding 3 tags is
reported as failed, not forced. The collection row ('price-drops') is created on the first --apply if it doesn't exist.
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { query, pool } = require('../database');
const { TAG, currentSeason, priceDrops, upToPct } = require('../utils/priceDrops');
const { memberIds, createCollection, setTag } = require('../utils/collectionTags');

const OPERATOR = 'price-drops';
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
})()
  .catch((e) => { console.error('ERR', e.code || '', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
