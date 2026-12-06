/*
=======================================================================================================================================
Util: stockLadder  (THE copy of the Stock ladder rules — docs/stock-ladder.md is the agreed design, owner 2026-11-15)
=======================================================================================================================================
Purpose: Every SKU we hold sits on exactly ONE of five steps, set by how long it has gone without a sale. Read by
         GET /analytics-stock-ladder (Range's front screen, /analytics/slow-sizes). The lists per step: utils/stockLadderList.js (GET /amz-all-list ?step=).

THE FIVE STEPS (a sale on ANY channel counts, net of returns — utils/onShelf.js):
  1 Arrived     NEW and not sold yet — EXACTLY utils/newSince.js (THE copy of NEW: came in at 0 stock, first time or after selling
                out, in the last 90 days; no sale since, a Pending Amazon order counting as sold). Owner, 2026-12-06: "NEW wins" — the
                same sizes as New Additions' unsold tiles and the Buy Box New cards, whatever the clock below says (Clearance
                included: a new size there got there only by stock moved outside Goods In). Was: the clock's 'arrival' within 90 days
                (116 of 125 agreed). Stock put away WITHOUT Goods In is never new — book it in.
  2 Sold 90     sold in the last 90 days (or a new size sold by the NEW rule). The sweet spot.
  3 Unsold 90   no sale for 91–180 days — AND (owner, 2026-12-06, "A") a size inside the 90 days that is not new and never sold
                (put away without Goods In, or topped up on old stock): not new, so it is unsold stock. 5 sizes on the day.
  4 Unsold 180  no sale for 181 days – 9 months.
  5 Clearance   no sale for 9 months+. ONE-WAY: a sale does NOT take it out (owner: "Clearance cannot leave until ALL its stock is
                gone"); only selling out does. Steps 3 and 4 DO go back to 2 on one sale (owner, same day).
  Stock at 0 = on no step (nothing to price). A TOP-UP changes nothing — only stock arriving from 0 restarts the clock at step 1.

THE CLOCK = Range's idle clock, unchanged (utils/onShelf.js → idleSince, read its header): since the LATER of the last net sale and the
         oldest held pair's arrival (oldest pairs sell first, so a top-up never moves the oldest held pair; a restock after selling
         out does). from 'arrival' within 90 days = step 1, from 'sale' within 90 days = step 2. A never-sold SKU that was topped up
         is dated from its FIRST arrival (utils/slowSizes.js → datedFromFirstArrival, Range's own rule).

CLEARANCE HOLDS (step 5): a SKU is on step 5 when, at ANY point while we have held it, 9 months passed without a sale — not only
         now. "While held" starts at the oldest held pair's arrival: with oldest-first selling, stock has never been at 0 since that
         pair came in, so every gap from then on (arrival -> sale -> sale ... -> today) was time sitting on the shelf. A gap before that
         pair's arrival is not seen (the run may have started earlier), so the test can only under-count, never wrongly mark.
         9 months = calendar months, utils/onShelf.js → clearanceCutoff.

OVERSTOCKED — a LABEL, never a step (owner, 2026-12-06 — docs/overstock/PLAN.md decisions 9–12; replaced the 15 / 17 / 30 Nov rule
         "over 4 months' worth at its 12-month pace, or unsold 30+ days with 3+ held"). THE QUESTION: will the pairs of a DELIVERY be
         gone 90 days after that delivery, at the rate they are selling? Owner: "we try and sell as much as we can inside 90 days.
         After 90 days, I'm starting not to care" — overstock is the over-buy, judged INSIDE the 90 days while a markdown can work.
  THE DELIVERY = the size's LATEST Goods In arrival (incoming_stock) in the last OVER_WINDOW_DAYS; its pairs = every pair booked in
         for the size in those 90 days. Any brand, any channel, any step (a top-up onto old stock keeps its step — see A TOP-UP above —
         but is judged here all the same). JUDGED from day OVER_JUDGE_DAYS (before that the rate means nothing; an unsold new size is
         New stuff's — see NOT NEW) to day 89. No season allowance: a delivery landing before its season counts —
         "that is a buying and planning problem" (owner).
  SOLD SINCE = net units sold since the delivery day, any channel (returns net off; <= 0 = no sale).
  'unsold'  no sale since the delivery: EVERY pair of it is over, however few ("If we haven't sold any, then we are overstock … we
            don't care about how many we have" — the old 3+ pairs floor is gone).
  'selling' it sells, but at that rate pairs will be left on day 90: over = held − (rate × days to day 90), rounded down, less ONE
            pair allowed to stay in the run.
  BOTH capped at the delivery's own pairs: pairs sell oldest first, so a top-up waits behind every older pair and answers only for
         itself (IVES-WHITE-06, 2026-12-06: 5 pairs onto ~49 older ones = 5 over, not 46). An old holding with no delivery in 90 days
         is never overstocked, however deep — it drifts to the Clearance window by design.
  NOT NEW (owner, 2026-12-06: "Overstock is something that is not new"): a size that is NEW and hasn't sold yet (utils/newSince.js →
         readUnsoldNew — came in at 0 within 90 days, no sale since) is New stuff's work, so it is never Overstocked and is out of the
         base below. One home per size. A new size that HAS sold (ticked off on New stuff) is judged here as normal, and so is a top-up.
  JUDGED PAIRS (the headline's base, `over_judged`) = the pairs we HOLD NOW in the sizes being judged (owner, 2026-12-06: "I would
         prefer to see overstock of current stock") — of the recent stock on the shelf, how much won't be gone in time. A size that
         sold out since its delivery is out of it (it has nothing on the shelf). Headline = over ÷ judged (Daily and Range).

STOCK = local #FREE not deleted + amzfeed.amztotal, one number (utils/slowSizes.js). Computed live; nothing stored. READ-ONLY.

REMEMBERED FOR 15 MINUTES (owner, 2026-11-30: "it is not like we are selling every minute … we order once a day"): the ladder
         costs ~0.5 s (every held SKU), so readStockLadder keeps its answer for CACHE_MINUTES and every screen shares it (Range, the
         step lists and cards, the overstock tag, Amazon Order). Concurrent callers share one read; a new UK day reads afresh (the
         idle clocks). Only STOCK and SALES move it — never a price — so pricing never goes stale. forgetStockLadder() drops it on the
         server's own stock / sales writes (Goods In book / cancel, Inventory adjust, Update Orders pressed); the cron's Update Orders
         is a separate process and simply waits out the 15 minutes. The answer is SHARED: callers only read it, never change it.

THE OVERSTOCK TAG (owner, 2026-11-30 — docs/overstock/PLAN.md decision 8): "I just want to see an overstock tag so I know my mindset
         for pricing. Once it is not overstocked, the tag simply isn't there." overstockedCodes() is the one answer every price screen
         asks (Amazon cards / list / drill, Buy Box cards, Shopify cards, Style price) — the label above, live, never stored. Display only.
=======================================================================================================================================
Exports:
  STEPS                                  [{ step: 1, key: 'arrived' }, … { step: 5, key: 'clearance' }]
  OVER_WINDOW_DAYS, OVER_JUDGE_DAYS       a delivery is judged from day 30 to day 89 (header, OVERSTOCKED)
  readStockLadder() -> { today, over_judged, skus: [{ code, groupid, units, step, idle_days, last_sale, overstocked, over,
                                                     over_why ('unsold' | 'selling' | null), delivered_on, delivered, delivered_days,
                                                     sold_since }] }   (delivered_* / sold_since null unless a delivery is judged)
                         (remembered CACHE_MINUTES — header; read only, shared)
  forgetStockLadder()                    drop the remembered answer (after a stock / sales write)
  overstockedCodes(ladder?) -> Set of codes overstocked NOW (pass a readStockLadder() result already in hand to skip a second read)
=======================================================================================================================================
*/

const { query } = require('../database');
const { readSlowSizes, datedFromFirstArrival } = require('./slowSizes');
const { netSaleDates, clearanceCutoff } = require('./onShelf');
const { readNew } = require('./newSince');

const STEPS = [
  { step: 1, key: 'arrived' },
  { step: 2, key: 'sold' },
  { step: 3, key: 'unsold90' },
  { step: 4, key: 'unsold180' },
  { step: 5, key: 'clearance' },
];
const WINDOW_DAYS = 90;                         // steps 1 and 2
const UNSOLD_180_DAYS = 180;                    // step 3 ends here
const OVER_WINDOW_DAYS = 90;                    // a delivery must be gone within this many days (OVERSTOCKED, header) …
const OVER_JUDGE_DAYS = 30;                     // … and is judged from this day of it

// A 9-month gap anywhere in the dates (oldest first), the last one ending today. Same-format date strings compare as text.
function hadNineMonthGap(datesOldestFirst, today) {
  const points = [...datesOldestFirst, today];
  for (let i = 1; i < points.length; i += 1) {
    if (points.at(i - 1) <= clearanceCutoff(points.at(i))) return true;
  }
  return false;
}

// REMEMBERED (header). `cached` = { at, day, promise } — the promise itself, so callers arriving mid-read share it.
const CACHE_MINUTES = 15;
let cached = null;
const londonDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

function readStockLadder() {
  const now = Date.now();
  const day = londonDay();
  if (cached && cached.day === day && now - cached.at < CACHE_MINUTES * 60 * 1000) return cached.promise;
  const entry = { at: now, day, promise: computeStockLadder() };
  cached = entry;
  entry.promise.catch(() => { if (cached === entry) cached = null; });   // a failed read is never remembered
  return entry.promise;
}

// After a stock / sales write (header). A read already under way is not re-stored, so it can't bring the old answer back.
function forgetStockLadder() {
  cached = null;
}

async function computeStockLadder() {
  const { today, cutoff, sizes } = await readSlowSizes();
  await datedFromFirstArrival(sizes, today, cutoff);
  const codes = sizes.map((s) => s.code);

  const [sales, delivQ, newNow] = await Promise.all([
    netSaleDates(codes),
    // OVERSTOCKED (header): every size whose latest delivery in the window is being judged (sold out since = not held, so no row below).
    // pairs = THE LATEST DELIVERY's own pairs only (decision 10: "each delivery counts only its own pairs"). Until 2026-12-06 this
    // summed every delivery in the 90 days, so a top-up on an earlier delivery in the window was judged with that delivery's pairs too
    // (X9165-35-39: 2 in 22 Sep at 0, 2 topped up 16 Oct — showed 4 bought / 3 over, should be 2 / 2).
    query(`WITH d AS (
             SELECT code, MAX(arrival_date) AS last_in
               FROM incoming_stock WHERE arrival_date > $1::date - $2::int AND code IS NOT NULL GROUP BY code)
           SELECT d.code, to_char(d.last_in, 'YYYY-MM-DD') AS last_in, ($1::date - d.last_in)::int AS days,
                  (SELECT SUM(GREATEST(i.quantity_added, 1)) FROM incoming_stock i WHERE i.code = d.code AND i.arrival_date = d.last_in)::int AS pairs,
                  (SELECT COALESCE(SUM(s.qty), 0) FROM sales s WHERE s.code = d.code AND s.solddate >= d.last_in)::int AS sold
             FROM d WHERE $1::date - d.last_in >= $3::int`, [today, OVER_WINDOW_DAYS, OVER_JUDGE_DAYS]),
    readNew(query, today),   // STEP 1 = THE NEW RULE (header); NOT NEW: New stuff's sizes are never Overstocked
  ]);
  const unsoldNew = new Set([...newNow].filter(([, v]) => !v.sold).map(([code]) => code));
  const deliv = new Map(delivQ.rows.map((r) => [r.code, r]));
  const skus = sizes.map((s) => {
    // Clearance holds: any 9-month gap since the oldest held pair arrived (or since first arrival, for a never-sold SKU).
    const runFrom = s.last_sale ? s.on_shelf : today;   // never sold: idle_days already runs from its first arrival
    const inRun = (sales.get(s.code) || []).filter((d) => d >= runFrom).reverse();
    const clearance = s.clearance || (!!s.last_sale && hadNineMonthGap([runFrom, ...inRun], today));

    // THE STEP (header). NEW WINS: an unsold new size is step 1 whatever the clock says (Clearance included). Inside the 90 days the
    // rest is step 2 if it sold (a net sale, or THE NEW sold rule — a Pending Amazon order counts), else step 3: not new, never sold.
    let step;
    if (unsoldNew.has(s.code)) step = 1;
    else if (clearance) step = 5;
    else if (s.idle_days <= WINDOW_DAYS) step = s.idle_from === 'sale' || newNow.get(s.code)?.sold ? 2 : 3;
    else if (s.idle_days <= UNSOLD_180_DAYS) step = 3;
    else step = 4;

    // OVERSTOCKED (header): the latest delivery's pairs that won't be gone by its day 90.
    const dv = unsoldNew.has(s.code) ? null : (deliv.get(s.code) || null);
    let over = 0;
    let overWhy = null;
    if (dv) {
      if (dv.sold <= 0) {
        over = Math.min(s.units, dv.pairs);
        overWhy = 'unsold';
      } else {
        const toSell = (dv.sold / Math.max(dv.days, 1)) * (OVER_WINDOW_DAYS - dv.days);
        over = Math.min(dv.pairs, Math.max(0, Math.floor(s.units - toSell) - 1));
        if (over > 0) overWhy = 'selling';
      }
    }
    return {
      code: s.code, groupid: s.groupid, units: s.units, step, idle_days: s.idle_days, last_sale: s.last_sale,
      overstocked: over > 0, over, over_why: overWhy,
      delivered_on: dv ? dv.last_in : null, delivered: dv ? dv.pairs : null, delivered_days: dv ? dv.days : null,
      sold_since: dv ? Math.max(dv.sold, 0) : null,
    };
  });

  // JUDGED PAIRS (header): what we hold now in the sizes being judged.
  const overJudged = skus.reduce((n, x) => n + (x.delivered_days !== null ? x.units : 0), 0);
  return { today, over_judged: overJudged, skus };
}

// THE OVERSTOCK TAG (header): the codes carrying the Overstocked label today.
async function overstockedCodes(ladder) {
  const { skus } = ladder ?? await readStockLadder();
  return new Set(skus.filter((s) => s.overstocked).map((s) => s.code));
}

module.exports = { STEPS, OVER_WINDOW_DAYS, OVER_JUDGE_DAYS, readStockLadder, forgetStockLadder, overstockedCodes };
