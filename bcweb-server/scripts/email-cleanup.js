/*
=======================================================================================================================================
Script: email-cleanup.js — unsubscribe email subscribers who opened none of the last 4 campaigns (docs/email/PLAN.md, decisions 6/8)
=======================================================================================================================================
Usage:  node scripts/email-cleanup.js --since 2025-10-01            dry run: count + sample, writes nothing
        node scripts/email-cleanup.js --since 2025-10-01 --apply    unsubscribes them in Shopify

--since is the send date of the OLDEST of the last 4 campaigns, read off the owner's Shopify Email campaign table — our app can't
        list Shopify Email campaigns (marketingActivities comes back empty for it, checked 2026-11-28).

WHO (owner, 2026-11-28): subscribed, on the list before --since (so they were sent all 4), and no Shopify Email open since --since.
        Newer subscribers are left until they have had 4 chances. Apple Mail auto-opens only ever make someone look MORE engaged,
        so "no open at all" is a safe signal.

HOW: Shopify's segment query does the filter (shopify_email.opened(since:) must run async — customerSegmentMembersQueryCreate), then
        customerEmailMarketingConsentUpdate → UNSUBSCRIBED one customer at a time, paced on Shopify's throttle. Uses the "bcweb fulfil"
        Dev Dashboard app (read_customers / write_customers, added 2026-11-28). Owner OKs the count before --apply.

CAN'T BE UNDONE: an unsubscribed customer can only come back by signing up again. The record of who was unsubscribed is written to
        bcweb-server/logs/email-cleanup-<date>.csv (gitignored) BEFORE any change; a re-run is safe (already-unsubscribed customers
        drop out of the segment).
=======================================================================================================================================
*/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const { accessToken } = require('../utils/shopifyFulfil');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const since = args[args.indexOf('--since') + 1];
if (!args.includes('--since') || !/^\d{4}-\d{2}-\d{2}$/.test(since || '')) {
  console.error('Usage: node scripts/email-cleanup.js --since YYYY-MM-DD [--apply]');
  process.exit(1);
}

let token;
async function gql(query, variables = {}) {
  const { shop, apiVersion } = config.shopify;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(`https://${shop}.myshopify.com/admin/api/${apiVersion}/graphql.json`, {
      method: 'POST', headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }) });
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * attempt); continue; }
    const body = await res.json();
    if (body.errors?.some(e => e.extensions?.code === 'THROTTLED')) { await sleep(2000 * attempt); continue; }
    if (body.errors) throw new Error(JSON.stringify(body.errors).slice(0, 500));
    // Pace on Shopify's leaky bucket: wait when it runs low rather than hit a throttle.
    const t = body.extensions?.cost?.throttleStatus;
    if (t && t.currentlyAvailable < 200) await sleep(((200 - t.currentlyAvailable) / t.restoreRate) * 1000);
    return body.data;
  }
  throw new Error('Shopify kept refusing (throttle / server error)');
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function members(segmentQuery) {
  const c = await gql(`mutation($q:String!){ customerSegmentMembersQueryCreate(input:{query:$q}){
      customerSegmentMembersQuery{ id } userErrors{ field message } } }`, { q: segmentQuery });
  const r = c.customerSegmentMembersQueryCreate;
  if (!r.customerSegmentMembersQuery) throw new Error(JSON.stringify(r.userErrors));
  const queryId = r.customerSegmentMembersQuery.id;
  for (let i = 0; ; i++) {
    const s = await gql(`query($id:ID!){ customerSegmentMembersQuery(id:$id){ done } }`, { id: queryId });
    if (s.customerSegmentMembersQuery.done) break;
    if (i > 150) throw new Error('segment query did not finish');
    await sleep(2000);
  }
  const out = [];
  let after = null;
  do {
    const d = await gql(`query($id:ID!,$after:String){ customerSegmentMembers(queryId:$id, first:250, after:$after){
        totalCount pageInfo{ hasNextPage endCursor } edges{ node{ id defaultEmailAddress{ emailAddress } } } } }`, { id: queryId, after });
    const m = d.customerSegmentMembers;
    for (const e of m.edges) out.push({ id: e.node.id, email: e.node.defaultEmailAddress?.emailAddress || '' });
    after = m.pageInfo.hasNextPage ? m.pageInfo.endCursor : null;
  } while (after);
  return out;
}

(async () => {
  token = await accessToken();
  const q = `email_subscription_status = 'SUBSCRIBED' AND customer_added_date < ${since} AND shopify_email.opened(since: ${since}) = false`;
  console.log(`Segment: ${q}`);
  const list = await members(q);
  console.log(`${list.length} subscribers to unsubscribe. Sample:`, list.slice(0, 3));
  if (!apply) { console.log('Dry run — nothing changed. Add --apply to unsubscribe.'); return; }

  // Record first, so the file exists even if the run stops part way.
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(__dirname, '..', 'logs', `email-cleanup-${day}.csv`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'customer_id,email,since\n' + list.map(c => `${c.id},${c.email},${since}`).join('\n') + '\n');
  console.log(`Record written: ${file}`);

  // The segment member id is the customer's numeric id under another gid type; the consent mutation wants a Customer gid.
  let done = 0; const failed = [];
  for (const c of list) {
    const customerId = 'gid://shopify/Customer/' + c.id.split('/').pop();
    try {
      const d = await gql(`mutation($input: CustomerEmailMarketingConsentUpdateInput!){ customerEmailMarketingConsentUpdate(input:$input){
          customer{ id } userErrors{ field message } } }`,
        { input: { customerId, emailMarketingConsent: { marketingState: 'UNSUBSCRIBED' } } });
      const errs = d.customerEmailMarketingConsentUpdate.userErrors;
      if (errs.length) failed.push({ id: customerId, error: errs.map(e => e.message).join('; ') }); else done++;
    } catch (e) { failed.push({ id: customerId, error: e.message }); }
    if ((done + failed.length) % 250 === 0) console.log(`  ${done + failed.length}/${list.length}`);
  }
  console.log(`Unsubscribed ${done}. Failed ${failed.length}.`, failed.slice(0, 10));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
