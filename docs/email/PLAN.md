# Email standard — "Latest Price Drops" (plan)

Started 2026-11-28. Built piece by piece; it becomes a skill only once the steps have held for a couple of months.
Decisions are the owner's, agreed one at a time. Nothing built yet.

## Shape

One email a month to start; the frequency is decided later on results. Sent from **Shopify Email** — no separate tool. Shopify
has no API to create or send a Shopify Email campaign, so the owner pastes and sends; everything else is prepared here.

## Decisions

1. **Collection "Price Drops"** (owner, 2026-11-28). A style is in when ALL of:
   - live on Shopify (`skusummary.shopify = 1`);
   - its Shopify price today is at least 5% below what it was 30 days ago (owner, 2026-11-28 — 82 styles with any cut, 58 at
     5%, 38 at 10%; 5% chosen), OR a size had an overstock markdown (Shopify size price) in the
     last 30 days;
   - its season is `Any` or the current one (Summer = April–August, Winter = September–March; the months in
     `utils/portfolioStatus.js`). Season is set by the owner on Back Office → Seasons and is trusted.
   - No stock minimum.
   The email never causes a price change — it shows cuts already made for pricing reasons.
2. **Audience** (owner, 2026-11-28): ALL subscribers — Shopify Email's own "All subscribers" list, no segment. (First agreed as
   "no order in 30 days", dropped the same day: recent buyers are few and the most engaged; the clean-up keeps the list healthy.)
3. **Featured shoes** (owner, 2026-11-28): 2–4 picked at random from the collection; the collection link does the rest.
4. **Subject** (owner, 2026-11-28): "Latest Price Drops — up to X% off". X = the biggest cut against RRP (the crossed-out price
   on the site) in that month's collection, rounded down. The email says "reduced" / "now £X" — never our old selling price as
   a "was" price.
5. **Results** (owner, 2026-11-28): Shopify's campaign table (opens, clicks, conversion, sales) is the record — the owner sends a
   screenshot each month and the new row is logged below. No order-data digging.
6. **Clean-up**: unsubscribe subscribers who opened none of the last 4 emails (owner's rule; how it's run is still to agree).
7. **Collection refresh** (owner, 2026-11-28; weekly from 2026-12-04, Mondays 3:30am, set by the owner on the VPS — fresh for a
   Monday send): automatic — styles join and leave on their own. Tags go through
   `utils/collectionTags.js` (the DB is the record); the owner builds the smart collection once in Shopify admin. The VPS cron
   line is added by the owner (docs/crontab.txt is an exact copy, pulled afterwards).

8. **Clean-up runs now** (owner, 2026-11-28), before the first Price Drops email, counting the last 4 past campaigns. Each run:
   count → owner OKs the number → unsubscribe via the API (can't be undone — no re-subscribing without consent).
9. **Shopify access** (owner, 2026-11-28): neither token had customer scopes (checked 2026-11-28). `read_customers`,
   `write_customers` and `read_marketing_events` go on the existing Dev Dashboard app "bcweb fulfil" — "same project, same
   customers". utils/shopifyFulfil.js's header ("nothing else uses it") is updated when the clean-up is built.
   Scopes live 2026-11-28; the segment filter `shopify_email.opened(since: <date>) = false` works (async query only). Our app
   can't list Shopify Email campaigns, so "the last 4" = send dates off the owner's campaign table screenshot.
10. **First clean-up** (owner OK, 2026-11-28): `node scripts/email-cleanup.js --since 2025-10-01 --apply`. Of 10,398 subscribed:
    4,671 opened since 2025-10-01; 4,408 on the list before then with no open since → unsubscribed; 1,319 newer non-openers kept
    until they've had 4 chances. Record: bcweb-server/logs/email-cleanup-2026-11-28.csv (gitignored).
    Second clean-up (owner OK, 2026-12-11), before the 14 Dec send: `--since 2025-11-24` (last 4 = 30 Nov 26, 12 Oct 26,
    28 Nov 25, 24 Nov 25; the cart automations don't count). 391 unsubscribed, 0 failed; ~5,824 → ~5,433.
    Record: bcweb-server/logs/email-cleanup-2026-12-11.csv (gitignored).

11. **Layout** (owner, 2026-11-28): each month, duplicate the 12 Oct 2026 "50% off — while it lasts." email in Shopify Email
    (the best performer) and swap in the subject, the few lines of text, the 2–4 featured shoes and the Price Drops collection link.

12. **Collection built** (2026-11-28): rule = utils/priceDrops.js (THE copy); `node scripts/price-drops-collection.js` (dry run) /
    `--apply`. First apply: 58 styles tagged `price-drops`, "up to 57% off". Nightly cron to add on the VPS.
13. **Order: biggest drop first** (owner, 2026-11-28): the collection is MANUAL sort, put in order of % off RRP by the nightly
    script (orderBiggestDropFirst) — the email's "up to X%" is the first thing seen. Description / SEO title / meta written
    2026-11-28 (owner edits in Shopify); a landing page, not a search play (docs/seo/CHANGELOG.md).

14. **The email is a Shopify Email TEMPLATE, "Latest Price Drops"** (owner, 2026-11-28), saved from the first draft (a copy of the
    12 Oct email). Its button links to the Price Drops collection and its product block is DYNAMIC from that collection (best
    sellers, 9 shown), so the shoes fill themselves — no hand-picking (replaces decision 3's random picks). To: All subscribers.
    Shopify Email can't order the block by the collection's own order, so best sellers lead (in winter that can be "Any" sandals).

15. **How often** (owner, 2026-12-04): one email a month, on the first Monday at 5pm (the 12 Oct send's slot). Big sale days are
    NOT avoided (owner: "dont restrict us on big sale days"). An **extra send** in between only when ALL of:
    - the last email made **£200+**;
    - **10+ new styles** have joined the collection since the last send (the Monday run's "join" count);
    - **2+ weeks** since the last send;
    - **unsubscribes are not climbing** — if they rise with the extra sends and the sales don't pay for it, slow down
      (owner: "we will slow things down"). The £200 / 10 bars are starting figures, changed on results.
    Refill rate (Shopify segment counts, 2026-12-04 — customers added that month still subscribed now): winter ~40–65 a month
    (Sep–Feb), summer ~160–450 (Mar–Aug). 5,863 subscribed on 2026-12-04. One send at 2.3% loses ~137 — in winter more than a
    month's sign-ups; in summer one send a month is refilled.
    Next: **Mon 14 Dec 2026, 5pm** (SCHEDULED by the owner 2026-12-11 — extra send: £221, 12 joined, 2 weeks), then Mon 4 Jan 2027.
    14 Dec carries a ONE-OFF Christmas delivery block (owner, 2026-12-11): same-day dispatch by 2pm until Fri 18 Dec,
    Standard 2 working days £4.50, Next day £6.50 (Royal Mail delivers Saturdays on next day). A standard for seasonal /
    delivery messages is to be agreed after this send. Subject "up to 40% off", not the script's 85% (owner wanted a
    confident figure: the 85% is one £10 Caprice style, the 55% Uppsala has sat for months; 40% = two Bend styles, 26 pairs).

## Monthly routine

1. `node bcweb-server/scripts/price-drops-collection.js` (dry run) — gives today's "up to X%" (the nightly job keeps the
   collection itself current).
2. Shopify → Messaging → Create message → template "Latest Price Drops": set X in the subject and the first line; check the shoes.
   (Claude can do this step in the owner's Chrome — leaves it as a Draft; the owner sends.)
3. Owner sends a test, then sends.
4. A few days later: the owner's screenshot of the campaign table → a row in the results log below, with the campaign's
   unsubscribe count (from its own report page — the table doesn't show it).
5. Clean-up: `node bcweb-server/scripts/email-cleanup.js --since <send date of the 4th-last campaign>` (dry run → owner OKs the
   count → `--apply`).

## Results log

List (owner, 2026-12-11) = the subscriber count Shopify shows on the draft at send time ("Subscriber count"); no monthly
subscriber script (not worth it until unsubscribes climb over 2–3 sends). Between two sends:
joins = this List − last List + unsubscribes + clean-up removals. 11 Dec clean-up removed 391 (→ ~5,433 before 14 Dec).

Benchmark: the best past campaign. Opens are inflated by Apple Mail and steady at 30–40% — judge on clicks and sales.

| Sent | Subject | List | Open | Click | Conv | Sales | Unsubs |
|---|---|---|---|---|---|---|---|
| 2026-10-12 | 50% off — while it lasts. (benchmark) | | 32.4% | 2.29% | 2.37% | £412.24 | |
| 2026-11-30 | Latest Price Drops — up to 57% off | 5,948 | 48.06% | 1.87% | 4.17% | £221.32 | 2.3% (~137) |

2026-11-30 (report 2026-12-04, 4 days after): 5,948 sent, 0.5% bounce, 0% spam; 71 sessions, 3 orders, AOV £69.27. Shopify's
conversion = orders ÷ sessions (3 ÷ 71). The first send after the clean-up (~5,950 not ~10,400), so percentages are not comparable
with earlier rows — compare counts: the 4,408 removed had opened nothing since Oct 2025, so they gave the benchmark no clicks; on
the same readers clicks fell from about 240 to about 110. Unsubscribe 2.3% — Shopify rates it Poor; the baseline for decision 15.
