# Overstocked — plan and decisions

The record for pricing OVERSTOCKED sizes: the Stock ladder's Overstocked label (`utils/stockLadder.js`, `docs/stock-ladder.md`) turned
into a way to mark those sizes down. Decisions are numbered and dated and are not re-opened without the owner.

## Why (owner, 2026-11-15)

"The overstock screen is probably one of the most important. It means we control our inventory and cashflow better." Styles came
through their first 90 days and sold — "and I have got excited and bought too much". The order screens stop the buying; this is about
the stock already here: "give those sizes a chance to sell by dropping their price. What do I need to know? Which ones they are on a SKU
basis. Then I will decide how far down to take them."

The example is Milano (0034791-MILANO): the style sold all summer (sizes 39 / 40 about 5 pairs a month, May–August) while 37 and 38 ended
the season holding 5 and 9, and 35 / 36 hardly sold at all. Across the summer styles that sold 10+ pairs April–August 2026, 565 pairs
(£19.2k at cost, 554 Birkenstock) were still held in November; 180 of them in sizes that sold 0–1 all summer.

Shopify was the gap: Range's Overstocked tag only reached the 10 sizes at Amazon. A Shopify style card can't help — in 2026-11-15's 41
Overstocked styles NO style had every held size overstocked, so a style price cut would cut selling sizes too (CLAUDE.md: never cut a
style to clear its dead sizes). The owner's answer: "keep the same style in Shopify and price just the ones we needed to clear" — a SIZE
price (`utils/sizePrice.js`).

## Considered and set aside (2026-11-15)

- **A season-end forecast** (pairs held minus the style's pace × the size's share until its season ends) as a new Overstocked measure.
  Set aside: not every style has a season, and the owner: "are we over thinking this?" — the Overstocked figure already calculated is
  the right list for now. Its known blind spot: a size that never sold (Milano 35) is never "overstocked"; it climbs Unsold 90 / 180
  to Clearance instead.
- **Order quantities from the size share** (stop the over-buying at the source, Birkenstock ordered ~6 months ahead): the order screens'
  job, not this one.

## Decisions

1. **One Shopify card per STYLE, with a size price box for each of its Overstocked sizes beside the style price (owner, 2026-11-15:
   "yes that is what I meant").** The card comes due on the style's normal review date (`skusummary.next_shopify_price_review`), and
   Set / Leave set the next one — so Due, Daily and the Shopify list are unchanged, and the size prices come back for a look every time
   the style does (size prices have no review date of their own). Most of these styles have ONE overstocked size (that day about half
   were "1 of 4–8 sizes"), so in practice it is mostly a one-size card. The sizes at Amazon stay on the Amazon step cards, as built.
   That day: 71 SKUs, 232 pairs over, 41 styles (60 SKUs Birkenstock, all local; 10 at Amazon); 39 of the 41 styles parked, 29 of
   them coming due in November.

2. **An overstock size price STAYS in paid Google Shopping; a clearance one stays out (owner, 2026-11-15, option A).** The no-ads rule
   was made for clearance ("no ad spend on clearance stock"); an overstocked size is still selling, and the markdown is there to speed it
   up — taking its ads away at the same moment works against it. So a size price remembers where it was set (overstock card vs
   clearance / the drill) and the Google feed (`utils/merchantFeed.js` nightly, `utils/googleMerchant.js` 2-hourly) leaves only the
   clearance ones out of Shopping_ads. The ad shows the lower price (`sale_price`). Rejected: B, leave them out like clearance (no
   change, but the size loses its ads exactly when it should sell). The cost watched: a deep markdown pays the same per click on a
   thinner margin — the card's profit line at the box shows it before Set.

3. **An overstock size price box starts at TODAY'S STYLE PRICE (owner, 2026-11-15, option A)** — taken down by hand with the
   −£1 / −£2 / −£5 steps, profit line moving; nothing suggested, as the Amazon step cards (option A there too). Left at the style price,
   the size gets no size price. Owner: "I will decide how far down to take them." Rejected: B, a set first markdown (e.g. 10% off — a
   fixed rule, as the per-step cut rejected on 15 Nov); C, the drill's 50% of RRP (a clearance figure, far too deep for a selling size).
   A quick "usual first cut" button can come later if the presses show a habit.

4. **What the card shows (owner, 2026-11-15: "ok for now").** The Shopify card as it is (style price + steps, profit, Google, Amazon's
   dearest size, the reason line) plus, under the style price, one row per OVERSTOCKED size: size · Held (local + Amazon, "n at Amazon"
   beside it) · Over (pairs beyond 4 months' worth) · Sold 90d · a size price box with −£5 / −£2 / −£1 / +£1 · profit a pair at that
   box (red only for a loss). The other sizes stay behind the "sizes" link. Reason line e.g. "Overstocked — 2 sizes, 9 pairs over 4
   months' worth". Left out on purpose: 12-month sales, cost, money tied up (qty is shown, never a rule; cost is in the profit line).

5. **Set and Leave (owner, 2026-11-15: "yes").** SET saves everything changed in ONE transaction with the chosen review date: the style
   price if moved (W1, logged as now), each overstocked size whose box is below the style price as a size price (W-S1), and the style's
   review date even when only a size moved — then ONE push to Shopify. LEAVE: no price change, the review date moves (W2). A size box
   raised back to the style price or above ends that size's price (back to the style price). A size that already has a size price (e.g.
   from Clearance) starts its box at that price. The existing rule stands: a style price dropped to or below a size price ends it (the
   card's quiet note). The Set button is red "down" when only sizes go down.

6. **The overstock section shows only sizes overstocked NOW; a markdown never ends by itself; the reminder is on the NORMAL Shopify
   cards (owner, 2026-11-15: "if it is not overstocked anymore, then it shouldn't be in the overstock section but how would I know to
   bring it back in line" … "Perfect").** A size that sells down to 4 months' worth or less leaves the overstock cards; its size price
   stays (nothing raises a price behind the owner's back). The style still has its review date, so it comes due on the normal Shopify
   price cards, which already show every size price in force — there, a size price set as an overstock markdown on a size that is no
   longer overstocked gets a small "no longer overstocked" tag and a **Back to style price** button (ends it, logged as 'back'). Set /
   Leave there move the review date as normal. It still ends by itself on sell-out or the style price dropping to it, as now.
   Technically: the size price row records where it was set (decision 2 needs that too), and the Shopify cards' data asks the Stock
   ladder whether each size-priced size is still overstocked. Rejected: B, end it automatically when no longer overstocked (a price
   rise overnight after one sale, and a bounce: down, sells, up, stops, overstocked again).

7. **Where it opens (owner, 2026-11-15: "agree"):** Range's amber Overstocked tag opens the same Amazon | Shopify choice as Arrived /
   Unsold. Amazon = the step cards for the overstocked sizes at Amazon (Due); Shopify = the overstock cards, one per style (Due, the
   All | Due switch). The line under the doors: "71 SKUs = 71 on Shopify cards, 10 of them also at Amazon" (Shopify sells the pairs at
   Amazon too). No menu entry, no Daily figure — later, if the cards earn it.

8. **THE OVERSTOCK TAG replaces decision 6's reminder (owner, 2026-11-30).** The worry: a size marked down for overstock is seen
   again (by the owner or Summer) and put straight back up as "too low". Owner: "I just want to see an 'overstock' tag so I know my
   mindset for pricing. Once it is not overstocked, the tag simply isn't there" — and not "no longer overstocked". So: a small
   **overstock** tag (`components/OverstockTag`) wherever a size is priced — every Amazon card (due, search / Price these, step,
   Buy Box, new), the Amazon Pricing list, the Amazon full price screen, the Shopify cards' Size price line and the Style price screen.
   It is the Stock ladder's label TODAY (`utils/stockLadder.js → overstockedCodes`): live, nothing stored, display only — it
   blocks nothing and changes no suggestion (the Buy Box raise on an overstocked size is left as is, a question for later). Amazon
   first (the focus now), Shopify at the same time for the spring. Decision 6's "no longer overstocked" tag and Back to style
   price button on the cards are removed; a markdown still never ends by itself (Back to style price stays on the size price
   screens). The size price's stored kind (decision 2) is unchanged — it still decides Google Shopping ads.
   **Amazon Order too (owner, 2026-11-30)** — X9165-00-38 was wanted by the order (30-day pace) while overstocked (12-month pace):
   the tag beside the SKU, display only; the order calculation and the Overstocked rule unchanged ("don't change the calculation
   yet" — judging a size like this on its recent pace is an open question). To keep the screens quick the ladder is remembered 15
   minutes (`utils/stockLadder.js` header), dropped on Goods In, Inventory adjust and a pressed Update Orders.

9. **OVERSTOCK IS REDEFINED: pairs from a delivery that won't be gone 90 days after that delivery, at the rate they are selling
   (owner, 2026-12-06: "This overstock number must stay low and we can do something about it").** NOT BUILT YET — the label in
   `utils/stockLadder.js` is still the old one. Why: the old label counted the wrong thing. It judged a size only AFTER its first 90
   days (on its 12-month pace), dropped a size the day it stopped selling (it slid to Unsold 90, so the count fell in winter for the
   wrong reason — that day 737 Birkenstock pairs, £23.9k, that sold this year sat on Unsold 90), counted SKUs (24 of 62 were 1 pair
   over) and flagged sizes just starting to sell (R1402-16-39 sold 3 in 30 days holding 3). The owner's mindset: sell as much as we
   can inside 90 days (New stuff 27% → 63%); after 90 days stock drifts to the Clearance window and a sale there is a bonus. So
   overstock = selling, but bought too many — and it is judged INSIDE the 90 days, while a markdown can still work.
   - **The clock starts at each delivery (Goods In), any brand** — not New stuff's first-ever arrival, which never sees the big
     Birkenstock re-buys (first stocked years ago) where the over-buying actually happens.
   - **No season allowance.** A delivery landing before its season (Zermatt in August) counts as overstock: "that is a buying and
     planning problem" (owner). The number should show it.
   - First count that day (judged from day 30 of a delivery, rate = sold since the delivery ÷ days since, one pair may stay in the
     run): 35 SKUs, 107 pairs, £2.3k at cost, out of 470 pairs held from the last 90 days' deliveries. 9 of the SKUs were selling
     (61 pairs — 46 of them FLE030-IVES-WHITE-06: 54 held, sold 21 since 28 Sep), 26 had no sale since the delivery. Only 1
     Birkenstock SKU (its season buy landed June–August, already past 90 days) — expect the number to rise when the spring buy lands.
     **Corrected the same day: count only the pairs of the delivery itself.** IVES-WHITE-06's 28 Sep delivery was a 5-pair top-up
     on ~49 pairs already at Amazon; the first count blamed it for all 54. Counting at most the delivery's own pairs: 63 of the 293
     pairs delivered 30–90 days ago = 21% — 20 pairs (9 SKUs, all Lunar Ives at Amazon) selling but too many, 43 pairs (26 SKUs,
     2–4 pairs each) not sold since the delivery: first buys of new lines (Caprice, Strive Copenhagen / Oslo, Lunar Evie, Rieker
     X9165-35) and re-buys of sizes that sold 0–3 in the year before (Remonte D0772 / D0700, Milano 37: 5 bought, 2 sold that year).
   - Still to decide, one at a time: the headline figure (pairs / £ / a %), the day it starts judging (30 used above; 14 gives 57
     SKUs, 149 pairs), and what happens to the old label and the overstock tag.

10. **A size with NO SALE since its delivery is overstock — every pair of that delivery, however few (owner, 2026-12-06: "If we
    haven't sold any, then we are overstock … we don't care about how many we have").** The 30 Nov "3+ pairs, held − 2" floor does
    not carry over. The point is the action, not the count: press Overstock on the dashboard, open the cards, price them in one go —
    "effectively a new version of the NEW pricing" (the Buy Box deck's New tab covers an Amazon size's first 30 days with no Amazon
    sale; Overstock picks up from day 30 of the delivery, any channel). Each delivery answers only for its OWN pairs (the top-up fix
    in decision 9, owner asked and agreed same day): pairs sell oldest first, so a top-up sits behind every older pair — IVES-WHITE-06's
    5-pair top-up behind ~49 older pairs counts all 5, and the top-up itself is the buying mistake the number shows. The cap changes
    only the headline, never which sizes get a card (a card prices the whole size). Left out by design: an old holding with no
    delivery in the last 90 days, however deep ("after 90 days I don't care" — it drifts to the Clearance window).
    That day: 84 SKUs, 131 of 293 pairs delivered 30–90 days ago = 45% — 75 SKUs / 111 pairs not sold since the delivery (62 of
    them at FBA), 9 SKUs / 20 pairs selling but too many (all Lunar Ives at Amazon).

11. **The overstock cards IGNORE review dates — every overstocked size, priced recently or not (owner, 2026-12-06: "We will see
    when we priced them but act on the percentage when we are 'in the mood' for it").** Pressing Overstock on the dashboard opens
    ALL of them. Each card shows when the size was last priced. A Due switch stays on the cards (Due = the normal review-date
    rule) for a quick pass, but the dashboard never opens on it. The percentage is the trigger, not a date: the owner works the
    cards when the number calls for it. (Replaces the 15 Nov "opens on Due" and its "0 due" — the reason the screen never showed
    anything to do.)

12. **The new definition REPLACES the old label everywhere (owner, 2026-12-06: "yes, replace it everywhere")** — Daily's Overstock
    figure, Range, the overstock cards (Amazon + Shopify), the overstock tag on every price screen and on Amazon Order: one meaning,
    one home (`utils/stockLadder.js`). THE HEADLINE = pairs that won't be gone ÷ every pair of the deliveries being judged (day
    30–89), INCLUDING sizes that have sold out since — a delivery that sold through is the success the % is measured against (the
    45% in decision 10 left those out). Known consequence, accepted: the 9 sizes priced as overstock under the old rule (8 Bend /
    Arizona, 1 Lunar) lose the tag unless a recent delivery puts them back on; their size prices stay.
    **BUILT 2026-12-06** (not committed): the rule in `utils/stockLadder.js` (rows now carry `delivered_on`, `delivered`,
    `delivered_days`, `sold_since`; the read returns `over_judged`); `GET /analytics-stock-ladder` → `overstocked.judged`; the
    Shopify overstock table's columns are Held · Over · Came in (days ago) · Sold since (was Sold 90d); the cards' reason line and
    the tag's hover say the new rule; Daily and Range show the % (`lib/stockLadder → overstockPct`). Decision 11 needed no build —
    both doors already opened on All, each card already shows its last change, and the cards already had the All | Due switch.
    That day on the live DB: **31%** — 131 of 424 pairs, 84 SKUs (75 not sold since the delivery / 111 pairs; 9 selling / 20
    pairs), 70 of them on the Amazon cards, 40 styles on the Shopify cards; 64 of the 84 on step 1, 14 on step 2, 6 top-ups
    onto old stock on steps 3 / 5.

13. **The headline's base is CURRENT STOCK (owner, 2026-12-06: "I would prefer to see overstock of current stock").** Headline =
    pairs that won't be gone ÷ the pairs we HOLD NOW in the sizes being judged (day 30–89 of their delivery). Replaces decision 12's
    base (every pair delivered, sold out since included — 31%). Weighed and accepted: a size that sells out leaves the base, so a
    sell-out can nudge the % up; marking down and clearing overstock still brings it down. "Every pair counts if unsold" (decision
    10) confirmed — no pair kept back for an unsold size. The owner's flow it serves: price NEW items to sell fast (first 30 days,
    Buy Box New) → selling: raise for profit and re-buy (Buy Box Raise, the order screens) → bought too many / not selling: lower
    it (OVERSTOCK, day 30–90 of the delivery) → still here after 90 days: let it drift (Unsold 90 → Clearance). A re-buy is a new
    delivery, so its quantity is judged here too. That day: **50%** — 131 of the 260 pairs held in the 112 sizes being judged.
    Built the same day (the base only: `utils/stockLadder.js → over_judged`). Explainer graphic for the owner (timeline of a
    delivery, the shelf as pairs, three worked sizes): (an artifact — deleted 2026-12-06 at the owner's request, out of date once NEW was united)

14. **Overstock is something that is NOT NEW (owner, 2026-12-06).** NEW has one meaning (`utils/newSince.js`: came in at 0 stock —
    first delivery or a restock after selling out — new for 90 days; New stuff / New Additions is its one screen). A new size that
    hasn't sold yet is New stuff's work, so it is never Overstocked and leaves the headline's base (`utils/stockLadder.js` → NOT NEW).
    Overstock keeps: TOP-UPS bought while still holding stock (no sale since → every pair of the top-up; selling too slowly → the
    pairs left at day 90), and NEW sizes that HAVE sold (ticked off on New stuff) but are too deep to be gone by day 90 — otherwise
    no screen would own them (Claude's reading of the owner's "yes agree", flagged to the owner). One home per size.
    That day: **23%** — 38 of 166 pairs, 17 sizes (8 top-ups not sold since / 18 pairs; 9 selling too slowly / 20 pairs, all Lunar
    Ives; 7 of the 17 are new sizes that have sold). Was 50% (131 of 260) before NEW was taken out.

15. **Overstock is a LIST first, prices second (owner, 2026-12-06).** The two-door page (Amazon price cards | Shopify price cards,
    "0 due", a tally) confused him: "What is my intention in pressing overstock? To be aware of what I have bought too much of and
    possibly reprice downwards." Daily's Overstock now opens `/analytics/overstock` (GET /overstock-list): one row per overstocked
    size, ANY brand — Came in · Bought · Sold since · Holding · **Over** · Why (No sale since | Selling too slowly) · Shopify ·
    Amazon; most pairs over first; search + click a picture to narrow to the style, as New Additions. Click a price to price it: the
    overstock cards (Shopify per style with size boxes / Amazon per size) when it's on them, else the price screen. No "due", no
    channel doors. The judging window stays at 90 days (owner, same day: "yes keep it at 90" — not 120).
    FIX the same day: `pairs` (Bought) was every delivery in the 90 days, not the latest one being judged — against decision 10.
    Now the latest delivery's own pairs. That day 33 → 32 over (X9165-35-39: 2 in at 0 on 22 Sep, 2 topped up 16 Oct — was 4 bought /
    3 over, now 2 / 2); five Lunar Ives sizes' Bought corrected, their Over unchanged.

16. **OVERSTOCK RETIRED (owner, 2026-12-06).** Working Ives White 06 through (5 top-up pairs "over" behind 49 older pairs — a cut
    moves all 54, and the tag can only end at day 90, never "back on track"), the owner asked "Do we even need overstock at all
    then? One less thing to think about." That day every one of the 15 overstocked sizes already had a pricing routine: the Amazon
    Buy Box (7), Amazon review dates (7), Shopify review dates (1). Re-buying is already sales-led on the order screens. Owner: "I was
    wrong on 15 november. retire it, keep the code for now but hopefully we can remember to remove it if doesnt come back."
    Done: `bcweb-web/src/lib/features.ts → OVERSTOCK_UI = false` — no Daily figure, no Range pill, no overstock tag anywhere. Kept:
    /analytics/overstock, the overstock cards, the server rule. The 11 Shopify overstock size prices in force that day stay (nothing
    ends by itself — decision 6). **Remove the code if it hasn't come back by 2027-03-06.**

## The build, in order (built 2026-11-15 — migration `20261115b_size_price_kind.sql` to apply before the server deploy)

1. **Size price kind** — `shopify_size_price.kind` ('clearance' | 'overstock', existing rows 'clearance'; the log too). `utils/sizePrice.js`
   takes it; the Google feed (`utils/merchantFeed.js`) and the 2-hourly send (`utils/googleMerchant.js`) leave only 'clearance' out of
   Shopping_ads (decision 2). Migration applied by the owner before the server deploy.
2. **The overstock cards** — `GET /pricing-all-list?step=overstocked` (styles with an overstocked size; each row's overstocked sizes:
   held, at Amazon, over, sold 90d, size price in force); one write route saving style price + size prices + review date in one
   transaction, then one Shopify push (decision 5); the card's overstock table (decision 4); the Overstocked choice (decision 7).
3. **The reminder on the normal Shopify cards** — "no longer overstocked" + Back to style price (decision 6).

## 2026-11-17 — unsold sizes on step 1

The label now also covers a size **not sold in the 30+ days since it came in, holding 3+ pairs** (pairs over = held − 2; was 2+ / held − 1 until 2026-11-30), per SKU —
see `docs/stock-ladder.md` → Overstocked. The overstock cards take these sizes unchanged (their Sold 90d reads 0).
