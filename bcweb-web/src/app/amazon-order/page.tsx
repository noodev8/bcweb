'use client';
/*
=======================================================================================================================================
Page: /amazon-order  (Amazon Order module home)
=======================================================================================================================================
Purpose: Landing screen — every managed Amazon SKU with its Amazon profit (skumap.amzprofit, per unit) and profit over the last 30
         days (unit_profit x amzfeed.amzsold), best performers first. Single GET on mount via useApiQuery; the whole ~520-row set is
         fetched once and searched CLIENT-SIDE with no round-trip, same idea as /inventory.

SEARCH: two boxes, Include / Does not contain. Enter (or the Add button) commits whatever is typed as a STEP rather than filtering
        live on every keystroke, so multiple narrowings stack ("ives" then "black" = ives styles, excluding black). Committed steps
        show no chips of their own (owner, 2026-08-20 — "they get messy") — Reset clears them, same as every other filter on the
        screen. All Include steps must match (ANDed substrings); no Exclude step may match. Exclude matches WHOLE WORDS ONLY via a
        \b...\b boundary — a plain substring would let excluding a colour like "SAND" also drop anything containing "SANDALS" (the
        exact footgun /inventory's filter hit and fixed, 2026-07-23; same fix reused here).

NOT ON AMAZON (owner, 2026-10-16): a search also lists stocked sizes that have no Amazon listing (the route's off_amazon), under the
        listed results and tagged "Not on Amazon". Before this, a style never listed — L7514-15, skipped at creation for a poor
        ranking, then spotted as a candidate — searched to "Nothing found" and looked like a fault. The tag opens the detail row,
        which has List on Amazon (FBA) (AmazonListFba, the same control as Add / Modify — replaced the .xlsm upload file 2026-11-11,
        which stays behind its ⋯; either one turns the tag green "Sent") in place of the price block. Order and
        Pick are open on these rows and go through Confirm Basket like any other: a pick needs only shelf stock, and the missing
        FNSKU is checked at Pack (AMZ Shipment refuses a size with none), by when the listing is normally in. Typed by hand only —
        rate fills skip them (no Amazon sales = no demand to fill from), and Hot / Warm / Simmer never show them. The tag stays until
        the Update Amazon import finds the listing — nothing is stored server-side, because skumap's stamp can't tell a fresh file
        from an old abandoned one. FILE MADE (owner, 2026-10-16 — "I load to Amazon then forget which one I did"): once the upload
        file downloads here, that style's tag turns green "File made", held in sessionStorage only (FILE_MADE_KEY), so it's this
        tab's memory and clears when the tab/browser closes. A reminder, not a record — deliberately not a stored "uploading" state.
        ON AMAZON | NOT ON AMAZON | BOTH (owner, 2026-10-20 — "if not in Amazon, they are not there"): a switch over which of the two
        sets the screen shows. On Amazon (the default, and Reset's) is the listed SKUs ONLY, search included, so an order is typed only
        against what Amazon has — looking for a style that was never listed is a switch to Both. Not on Amazon is every stocked unlisted size, no search needed — the "do I add
        these" list; Hot / Warm / Simmer are tests of Amazon sales, so they're off while it's on. Both = listed, then unlisted under them.

SORT: every column header is clickable. Same click-to-reverse gesture as /inventory: picking a new column adopts its default
      direction (numeric columns start high-to-low, text starts A-Z), clicking the active column again flips it. Client-side, like
      the filter — the whole list is already in memory.

ORDER AND PICK, SIDE BY SIDE (owner, 2026-10-09 — "my old PowerBuilder screen had pick and order side by side"). Two input
      columns, Order (units to buy in from the supplier) then Pick (units to send from the local shelf to Amazon), each its own
      scratchpad, both saved to the browser draft. From 2026-08-28 to 2026-10-09 this was an Order | Pick MODE switch over one
      column; it went because one rate click fills both halves, so the switch hid half of a single plan — a fill made while looking
      at Pick put 61 units into an Order column that wasn't on screen. There is no mode any more: nothing changes out of sight.
      A size with 0 local has its PICK box dimmed and disabled (nothing to pick from) — the row itself stays normal, it can still be
      ordered. Cutting those rows is a deliberate press: the "0 local" button beside Cut (see cutNoLocal).

      ONE RATE CLICK FILLS BOTH (owner, 2026-08-28 — "when doing an order it should auto run the pick for it as well"). The
      shortfall is worked out once per row and split: Pick takes as much of it as local stock above the keep rate can cover, Order
      buys whatever is left after that — pick 2 + order 3 for a shortfall of 5. A re-tap clears both, and so does Delete basket.

      AND ONE PRESS SENDS BOTH, since 2026-09-03 (owner: "confirm the picks at the same time") — see SEND, below.

      Birkenstock is excluded from BOTH halves — it never goes to Amazon at all (owner, 2026-08-28), so neither an order nor a pick
      for it means anything here. Loss-makers are skipped by the auto-fill in both. The one rule that IS order-only is the
      supplier requirement: that's who an order line gets placed against, and a pick has nobody to place it with.

      PICK WRITES AS OF 2026-09-02 (owner), and rides along with the Order half on one press as of 2026-09-03. Confirm Basket
      loops POST /amz-pick-allocate per SKU for everything in Pick — the same
      one-call-per-SKU shape the Order side uses — and it flags that many free shelf rows allocated='amz'. That flag IS the pick:
      /pick's Amazon tab lists exactly `allocated='amz' AND location <> 'C3-Amazon'`, so the units appear there to be gathered onto
      the C3-Amazon shelf, and pressing To Amazon there is what drops them off it. Nothing physically moves from this screen.
      A pick is a real commitment: orderSync phase E only allocates 'unallocated' rows, so a unit sent to Amazon here can no longer
      be picked for a Shopify customer order — which is the thing Pick keep exists to protect. Undo is /pick's own Unallocate.

CLICK, SELECT, EXPAND (owner, 2026-09-27 — "use the Windows system"). Selection works like a Windows file list:
        - CLICK a row selects it ALONE, clearing every other selection.
        - CTRL/CMD-click adds a row to the selection, or takes it back out.
        - SHIFT-click selects the range from the last row clicked (the anchor) to this one, replacing what was selected.
        - Clicking a row that is ALREADY selected unselects it (just that row).
        - Any filter change — a search step, a preset, the Can't get chip, Load basket, restoring cut rows, Reset —
          clears the selection, so Cut / Can't get can never act on a row that has left the screen.
      ARROW KEYS walk the list: the one highlight moves and replaces the selection (Enter cuts it). THE CARET beside a SKU is the
      only thing that expands a row, and only ONE detail row is open at a time (opening another closes the first); it never touches
      the selection. Typing in an Order or Pick box doesn't change the selection either — that row is tinted (focus-within) instead.
      NO SELECTED COUNT ANYWHERE (owner, 2026-09-27 — "no need to show a selected count at all"). The blue rows are the count. It
      was tried twice and both moved the screen on every click: "(n)" in the Cut / Can't get labels widened row 2 until the basket
      buttons wrapped, and a badge in the SKU header grew the header row. Cut and Can't get are a fixed width for the same reason.

SUPPLIER (owner, 2026-12-04 — "We might order based on a supplier mindset so what I need is a simple way to choose a supplier and
      know if it has already been ordered recently. All searches and filters will be based on that supplier unless the list is set
      to All"). Asked first as "brand", corrected to supplier the same day: an order is placed WITH A SUPPLIER (Rieker takes the
      Remonte lines, UKD half a dozen small brands), and Order Status lines carry the supplier, so it's the grain the "ordered
      recently" answer exists at. The bar is ROW 0 of the panel (components/AmzSupplierBar.tsx — its header has the layout reasons):
      the supplier's name (its picker lists each supplier's last order as days ago), and beside it ONLY what is still open in
      Order Status — waiting to be placed / on order, an amber dot and the Open Order Status link (new tab) — for that supplier, or
      for all on All (owner, 2026-12-04: "not have the recent ordered at the top but ensure we know there are open orders").
        - SCOPE: every row set the screen narrows starts from the supplier's rows (supRows, and off_amazon likewise) — search, the
          AMZ | NOT | BOTH switch, Hot / Warm / Simmer / Ranked, Can't get's hiding, Load basket, the row count, rate fills, Boost,
          1 each, Cut and 0 local all work inside it. Hot's LINE is still the whole list's (the server's top 20%): Hot under a
          supplier is that supplier's share of Hot, not a top 20% of its own.
        - CONFIRM BASKET SENDS EVERY SUPPLIER'S LINES (owner confirmed, 2026-12-04) — the basket is one scratchpad; its second line's "Order 18 of 24" shows when
          part of it is under another supplier, and the picker shows each supplier's basket units.
        - THE URL IS THE STATE (?supplier=Rieker): the price screen's Back returns to it; Reset leaves it (a frame, not a filter);
          changing it clears the selection and the lit rate (boxes keep their numbers), like a preset.
        - A search that finds nothing under the supplier but would under another says so, with Show all suppliers.

PANEL LAYOUT (2026-09-27, row 3 added 2026-10-09, row 0 the SUPPLIER bar 2026-12-04): row 1 FINDS — search, the AMZ | NOT | BOTH switch, the row count (what the
      finding produced), Reset. Row 2 ACTS — Hot | Warm | Simmer, the rates, Pick keep, Boost / 1 each, then Can't get, Cut and "0 local". Row 3 is
      THE BASKET — Reset order on screen / Reset pick on screen on the left, Load basket, Confirm Basket and the bin on the right.
      Can't get's confirm takes the strip under the panel, so a long sentence never wraps a row.

SELECTION + CUT: ONE highlight, not two. The blue row is where you are AND what an action will hit — arrowing Up/Down moves it,
      clicking sets it, Enter and the "Cut (n)" button both act on it. This screen used to run a keyboard cursor (a hairline on the
      SKU cell) alongside a separate multi-select (a full row fill), which is what useListCursor is built for and what /inventory
      does. Here it made the screen hard to hold on to: the singular "where was I" marker was the faintest thing on screen, the
      louder fill meant something else, and the two could point at different rows (owner, 2026-08-20 — "only one type of select so
      it's clear what I'm on and cutting"). The cursor still exists underneath as the keyboard's position, it just has no separate
      look — every move writes the selection, so they can never disagree.

      Shift-click still extends a contiguous range from the anchor and Ctrl/Cmd-click still toggles a single row in or out, so bulk
      cutting a block is unchanged. Cut is a view-only hide (not a delete), same idea as Inventory's Cut; the row's own X cuts just
      that row regardless of what's selected. Cut rows drop out of the keyboard list too, so arrowing never lands on one. Reset
      restores every cut row, same as it clears the search.

      useListCursor deliberately leaves a focused INPUT alone (arrows move its caret, not the list — the hook's normal, correct
      behaviour everywhere else). The Order and Pick boxes are the one place that's wrong: each is a column of numbers down the
      row axis, so Up/Down should walk rows exactly like it does on the row itself. They get their own onKeyDown that intercepts
      ONLY ArrowUp/ArrowDown, moves the shared cursor, and refocuses the SAME column's box on the new row — typing, Tab (Order ->
      Pick), and every other key still belong to the input untouched.

COVERAGE FILL: one-click auto-fill, see applyCoverage for the exact numbers. Targets every row CURRENTLY ON SCREEN (`visible`),
      ranks what it just filled and sorts the table to it (via the shared `manualOrder`), and is cleared by Reset. Fills Order
      and Pick together (see ONE RATE CLICK FILLS BOTH). The lit rate is remembered PER VIEW (coverageByView) — fill Winners at 2 months and
      Potential at 1/2 and each list shows its own rate still lit when you flick back to it.

      PICK KEEP (a dropdown naming itself: "Pick keep" = off, or "Pick keep 1/2/3") sits alongside the rate and modifies it: local stock ABOVE the keep rate is treated as available
      to cover the Amazon shortfall, so it comes off the supplier order one-for-one (2 local + keep 1 = order 1 fewer; owner,
      2026-08-28). It's a self-naming dropdown, not a button strip: as bare 1/2/3 buttons beside the rate it read as a second
      rate (owner, 2026-08-28). Off = the pre-2026-08-28 behaviour, local ignored. Changing it immediately re-runs
      the lit rate over the rows on screen (onPickKeep) rather than waiting for the next rate click. It's ONE setting for the whole screen, not per-view, and it
      survives Reset — it's a standing stock policy, not a view filter.

SEND: the "Confirm Basket" button turns BOTH scratchpads into real rows in one press (owner, 2026-09-03) — the Order half loops
      POST /order-status-add and the Pick half loops POST /amz-pick-allocate, order first, in a single run with one progress count.
      One rate click has filled both baskets since 2026-08-28, so the two halves are one plan and one press sends it. Failures are labelled with their half ("AB123 (pick)") when both are in flight,
      since the same SKU can legitimately sit in both baskets. Each SKU is still its own call, so one failure takes down neither the
      rest of its half nor the other half's line for the same SKU.

      The Order half hits the same endpoint Order Status's own "add a line" uses, one un-placed orderstatus row per unit, ordertype
      3/Amazon. Both halves target EVERY row with a positive value, not just what's currently visible, so a value typed before a
      filter/cut isn't silently dropped. Birkenstock is never orderable here (isBirkenstock) — still ordered separately, in bulk,
      ~6 months ahead (CLAUDE.md) — its Order and Pick boxes are disabled rather than silently zeroed, so it's clear why nothing happens. A
      loss-making SKU (isLoss — last Amazon sale made £0 or less) is NOT blocked from a manual Order entry, only from the Rate Order
      auto-fill (applyCoverage, owner 2026-08-11). Inline confirm names every destination and its unit count before writing
      anything (this is a real DB write, not more scratchpad editing); a succeeding row clears its own box and bumps a session-only
      `orderedBump` on top of the displayed FBA Total, so re-checking the same SKU later in the sitting doesn't still read as needing
      an order — that bump is NOT a DB figure and is lost on reload, same as the rest of this scratchpad.

      Pick (send local stock to Amazon) was pulled from this screen in 2026-08, came back 2026-08-28 as a mode, and has been its
      own column since 2026-10-09 — see ORDER AND PICK above. Since 2026-09-02 it has its own write, /amz-pick-allocate, on the same button:
      the confirm names every destination it's about to write ("… to Order Status and … to Amazon, off the local shelf?") and the
      loop is per-SKU either way. A pick that the shelf can't fully supply comes back SHORT rather than failing — the mobile app and orderSync phase E are
      taking the same free rows, so the stock figure on screen is always a little old — and the shortfall is reported per SKU in
      amber under the panel. The cost on the button is the Order half only: picked stock is already paid for and on the shelf.

LOAD ORDER: a third quick preset, mutually exclusive with Hot/Warm/Simmer (owner, 2026-08-20) — show every row with a
      positive number currently in Order OR Pick, ACROSS THE FULL ~520-row set (the chosen SUPPLIER's share of it), regardless of search/Winners/Potential AND restoring every
      cut row as it goes (owner, 2026-09-03: "just show what's in my basket") — it stands alone
      rather than stacking on top of them, so a row filled while a different filter was active never silently drops out of view. A
      SNAPSHOT, not a live filter (owner, 2026-08-27): membership is fixed when the preset is switched on and only a bulk basket
      action (rate fill/clear, Delete basket, Reset, re-toggle) moves it — editing quantities never reshuffles the list under the
      hands doing the editing. The row currently FOCUSED is exempt from the filter as well, regardless of what it reads
      (focusedOrderCode).

UNPLACED BACKLOG (now in the SUPPLIER bar, 2026-12-04 — the bottom-strip chip went; the rest of this note still holds): a small
      indicator — "14 units waiting to be placed" — whenever Amazon orderstatus
      lines confirmed from this screen are still sitting un-placed (orderdate='', ordertype 3, arrived=0; the server's `to_place`
      aggregate). Confirm Basket writes those rows and then this screen goes quiet about them, while the FBA Total column quietly
      counts them as stock that's coming — so an order nobody ever placed with the supplier looks exactly like one that's on its way
      (owner, 2026-09-09). It carries the age of the oldest line once that's over 3 days, and turns amber there, because "how long
      has this been sitting" is the part that decides whether to act. It links to Order Status's TO PLACE queue in a NEW TAB: the
      basket on this screen is unsaved scratchpad plus a browser draft, and going to look must not cost you the sitting.

OPEN AMAZON ORDERS (a banner 2026-09-17 to 2026-12-04, now the SUPPLIER bar's open-lines part, per supplier and for All — the
      yellow band above the panel and its dismiss X went with it): whenever Order Status holds ANY Amazon line that hasn't arrived —
      still to place, or placed and on its way — the screen says so, with both counts (owner, 2026-09-17). The point is to know
      before buying: those units are already coming, and ordering them again doubles the stock. One line in the sticky panel needs
      no dismiss, and it re-reads with the list (a Confirm Basket's refresh moves it).

HOT / WARM / SIMMER — the three presets' ON-SCREEN names. Hot and Warm since 2026-09-27 (owner picked them from three sets); they
      were Winners / Potential, and "Winners" collided with the portfolio WINNERS status (Repricing's Status tab). A temperature reads
      as "how is this SIZE selling on Amazon right now" — a per-SKU reading — where the status is a style's 12 months. Labels only:
      the handlers and the code identifiers (winnersOnly, 'potential', …) keep the old words, the same labels-only rule as
      Repricing's Selling | Stuck. Simmer is new (2026-10-21), so its identifiers say simmer.
      THE TESTS (owner, 2026-10-12 — isHot / isWarm / isSimmer; bars from the server, utils/portfolio.js): HOT = the top 20% of sizes
      that sold in 30 days, ranked by 30-day profit, AND unit profit £3+ (2026-10-28) (was a fixed > £30, which left Hot near-empty every winter). WARM = not Hot, unit
      profit over £3, sold in 6 months. SIMMER = not Hot, unit profit over £0 and up to £3, sold in 30 days (net), FBA TOTAL 0.

SIMMER (owner, 2026-10-21) took the place of COLD (sold before, not in 6 months — "I don't use it"; git history has it). The sizes
      no other preset shows: they sold at a profit, recently, but too thin for Warm, and Amazon has none — ignored, and potential
      diamonds. The case that asked for it: a Rieker dropped to the Buy Box price sold at once, at £1.93 a unit — sold that fast,
      there's room to push the price towards £3 and buy one to try it. The job on each row: raise the price, then order 1.
        - THE BAR is Warm's £3 floor (the server's warm_min_unit_profit), so the two meet with no gap: the next sale at £3+ moves a
          size to Warm by itself, nothing stored.
        - SOLD IN 30 DAYS, NET (owner, 2026-10-22 — was six months, as Warm): units_30d > 0, the same net-of-returns 30-day count
          Hot ranks by. Simmer is for sizes that sold QUICKLY at a thin price; six months let in sizes that sat for months at the
          low price and sold once ("if a product has been sitting around for 4 months at the lower price, i dont want to order
          more") — on 2026-10-22, 48 of the 55 Simmer sizes last sold over 30 days ago. Net, so a sale returned the next day
          doesn't count. A 30-day sale doesn't prove the unit sold fast (it could have sat, then sold last week); that is accepted:
          Simmer orders 1 each and FBA TOTAL 0 blocks a second while it sits, so a slow one costs one unit. How FAST a size sold
          (priced -> sold, shipped -> sold) is the planned fast-seller pricing screen's job, not this preset's.
        - NO LOSSES (owner — "we dont want to order losers"): a size whose last sale made £0 or less is a pricing job before it is
          an ordering one, and its break-even is often pounds above what it sold at. Same line as isLoss, which the fill skips.
        - FBA TOTAL 0, not live (owner's call, as Boost): stock inbound, on order or picked is already the try; ordering again is the
          double order fba_total exists to stop. So a row leaves the list once its unit is sent — the list is the job.
        - THE £3 PRICE column (warm_price, server-side: the price whose next sale books £3.01 — Warm is OVER £3) — the figure
          alone; the rise on the price to beat (queued, else live) is its tooltip and sort, not printed (owner, 2026-10-22: the row
          got too wide) — and a "£3 price" button in the detail row's price control that puts it in the box. Nothing
          is written until Set, as ever. In the Simmer view only.
        - 1 EACH — Simmer's lever, in Boost's slot on the panel (Boost is Warm's). One press puts 1 against every Simmer size on screen: Pick 1 if the shelf
          has one above Pick keep, else Order 1 (pick first, the fill's own rule). Can't get, or no supplier, leaves Order empty.
          It rewrites those rows' boxes like a rate fill, and writes only the boxes — Confirm Basket sends them as ever. Search is
          allowed (as on Boost): one each is the same answer for any slice of the list.

BOOST (owner, 2026-10-21) — a Warm-only lever beside Pick keep. Warm runs from just over £3 a unit to just under the Hot line (~£16),
      and the rate fill reads units sold only, so a £12 size and a £3.50 size that each sold once got the same 1–2 units. A £10+ size
      is ONE more sale a month from Hot, and at 0 on Amazon that sale can't happen — so it stays Warm while the season runs out.
      The dialog picks sizes by unit profit (£1 steps, default £10+), FBA TOTAL 0 / ≤1 / ≤2 (default 0 — total, not live, owner's
      call: units already inbound or on order are being refilled, and boosting them is the double order fba_total exists to stop), and
      multiplies that size's whole basket need (Order + Pick) by ×2 / ×3; 0 becomes 1. Extra units go to PICK FIRST, above Pick keep, then Order — the fill's
      own split; Can't get leaves Order alone. NO SEASON TEST (owner, 2026-10-21 — "ignore season for the boost. Can't get will
      filter them out naturally"): an in-season tick was built and taken out the same day; a style the supplier has finished with is
      marked Can't get, and one still sold while in stock is worth having. It previews the whole basket now and after (numbers only, no item list — owner), and writes nothing until
      Apply — and Apply only writes the boxes (scratchpad), Confirm Basket sends them as ever. Works on the Warm sizes ON SCREEN —
      search, season filter and cuts all allowed (owner, 2026-12-01; until then whole list only, a leftover of the remembered
      pre-boost numbers below — with nothing remembered, boosting a slice is the same answer as boosting all and keeping that
      slice). The "basket now / after" totals stay whole-basket. NOTHING REMEMBERED (owner, 2026-10-22 — "a boost should simply be
      a quicker way for me to go down the list... Its like a calculator as such. Nothing remembered. My core list is the list and units
      itself"): every Apply multiplies what the boxes hold NOW, so ×2 then ×2 again is ×4, and a number typed by hand is boosted like
      any other. There is no Remove — Clear basket is the way back ("if I got confused, I would clear basket and carry on"). Until
      2026-10-22 it kept each size's pre-boost numbers and re-planned from those, which silently stopped the moment a box was edited —
      a hand +1 then re-boosted from the edited figure. planBoost holds the arithmetic.

NO REPRICING ARRIVAL (removed 2026-10-08, owner — "The winners screen should be about pricing only"). From 2026-09-27 an Amazon
      Repricing status list linked here with ?status=&bar= and the screen showed only that list's SKUs behind a "Repricing: Winners"
      chip. Both the link and this end of it are gone; the screen always opens on every SKU (a ?q= arrival still seeds a search).

CAN'T GET (owner, 2026-09-27; PER SIZE since 2026-11-13) — "I pressed Can't get … I was on a size at the time. I really meant we can't
      get that size." This screen lists by size, so it marks SIZES only (no "whole style" choice here): no_supply_size, three months,
      off both order screens (one supplier), via /no-supply-set and /no-supply-clear with `codes` (utils/noSupply.js). Set with the
      "Can't get" button beside Cut (on the selected sizes; "Release" when they're all marked already) or from a row's detail line.
      ONE store: a style marked whole on Shopify Order or Seasons is simply a mark on every size, so here it is sizes like any other
      and Release frees just the size released. It only stops the SUPPLIER side,
      because a Can't get style can still be picked: "we can get them because we have them". So:
        - a marked size with NO local stock is hidden (nothing to order, nothing to pick); a chip counts them, its X shows them dimmed;
        - a marked size WITH local stock stays, tagged "Can't get", and works as normal;
        - the rate fill leaves a marked row's Order half empty and still fills its Pick — see fillCoverage.
      Nothing else guards it: a number typed into a marked row's Order box by hand is sent like any other (owner, 2026-09-27 — "leave
      that to the operator"). Marking empties those sizes' ORDER boxes (never Pick), and an order that lands for a marked size clears
      its mark (its style's, when the mark is the style's) — the same two rules as Shopify Order. The words are Can't get / Release, never park/unpark ("parked" is the pricing
      review date on Repricing).
=======================================================================================================================================
*/

import OverstockTag from '@/components/OverstockTag';
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MagnifyingGlassIcon, XMarkIcon, ArrowPathIcon, ChevronUpIcon, ChevronDownIcon, FireIcon, SunIcon, SparklesIcon, ArrowTrendingUpIcon, ShoppingCartIcon,
  FunnelIcon, TrashIcon, NoSymbolIcon, MinusIcon, PlusIcon, BoltIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/components/AppShell';
import Image from 'next/image';
import CopyButton from '@/components/CopyButton';
import AmazonExport from '@/components/AmazonExport';
import AmazonListFba from '@/components/AmazonListFba';
import AmzSupplierBar, { type SupplierChoice } from '@/components/AmzSupplierBar';
import { prettyPathLabel } from '@/lib/nav';
import {
  getAmazonOrderList, addOrderLine, allocateAmazonPick, setNoSupplySizes, clearNoSupply, applyAmzPrice, lookupOnAmazon,
  AmazonOrderRow, AmazonOrderToPlace, AmazonOrderOnOrder, type AmzBarcodeHit,
} from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { useListCursor } from '@/lib/useListCursor';
import { useAuth } from '@/contexts/AuthContext';

const NO_ROWS: AmazonOrderRow[] = [];

function money(v: number | null): string {
  return v !== null ? `£${v.toFixed(2)}` : '—';
}

// Detail row thumbnail (owner, 2026-09-28) — the style's picture, a "is this the shoe I think it is" check before ordering. Same
// image host as the other screens. Its own component so each open row keeps its own failed state; a missing or broken image takes
// no space rather than showing a broken-image box.
const IMAGE_BASE = 'https://images.brookfieldcomfort.com/';
function DetailThumb({ imagename, alt }: { imagename: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!imagename || failed) return null;
  return (
    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white">
      <Image src={IMAGE_BASE + imagename} alt={alt} fill sizes="64px" onError={() => setFailed(true)} className="object-contain" />
    </div>
  );
}

// AMAZON RANK for a size (owner, 2026-11-15: "tap and get the Amazon rank for that SKU — saves getting all of them while I'm
// checking"). First for No AMZ sizes only; since 2026-11-16 on listed sizes too — when picking to FBA, a good rank says a size is
// worth sending anyway (owner). One size per tap, by its barcode, in Amazon's catalogue whoever sells it — the Clearance screen's own look-up (POST
// /clearance-amz-lookup, server utils/amzBarcodeLookup.js, THE copy). Stores nothing; the answer is held by the page for the visit
// (`hit`), so closing and re-opening the row doesn't ask again.
function AmazonRankLookup({ code, hit, onHit }: { code: string; hit?: AmzBarcodeHit; onHit: (h: AmzBarcodeHit) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setErr(null);
    const res = await lookupOnAmazon([code]);
    setBusy(false);
    const h = res.data?.results.find((x) => x.code === code);
    if (!res.success || !h || h.found === null) { setErr(res.error || 'Amazon didn’t answer — tap again'); return; }
    onHit(h);
  }
  if (hit) {
    return hit.found ? (
      <span className="flex items-center gap-1.5 text-slate-900">
        <span className="tabular-nums">{hit.rank ? `rank ${hit.rank.toLocaleString('en-GB')}` : 'on Amazon · no rank'}</span>
        <a href={`https://www.amazon.co.uk/dp/${hit.asin}`} target="_blank" rel="noopener noreferrer" title={hit.title ?? undefined}
          className="font-mono text-xs text-brand-700 hover:underline">{hit.asin} ↗</a>
      </span>
    ) : <span className="text-slate-500">not on Amazon at all</span>;
  }
  return (
    <span className="flex items-center gap-1.5">
      <button type="button" onClick={go} disabled={busy}
        title="Find this barcode in Amazon's catalogue — the ASIN and sales rank, whoever sells it"
        className="inline-flex h-6 items-center rounded border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
        {busy ? <><ArrowPathIcon className="mr-1 h-3 w-3 animate-spin" />Looking…</> : 'Get rank'}
      </button>
      {err && <span className="text-xs text-red-700">{err}</span>}
    </span>
  );
}

/*
 * PRICE CONTROL — the detail row's Amazon price for THIS SIZE (owner, 2026-09-28: "up or down 10p with a + and -, or let me edit the
 * box"). − / + move the box 10p; the box can be typed; Set (or Enter) writes it. The nudges only move the box — nothing is written until
 * Set — so three taps is one price change, not three log rows. Escape puts the box back.
 *
 * The write is the Amazon Pricing one, POST /amz-apply (W-A1): it LOGS the price to amz_price_log and nothing more — no live push. The
 * price reaches Amazon through the upload basket on Amazon Pricing, which is rebuilt from that log team-wide, so a price set here is in
 * the next Seller Central file without this screen touching the basket itself. The review date is left alone (no reviewDays), exactly
 * as a "None" apply on the pricing screens. Nothing blocks: below the floor (cost + FBA fee) is warned here (a hard block until
 * 2026-10-11 — owner wants to apply any price) and above RRP is flagged by the server.
 *
 * The box starts from the QUEUED price when there is one (set, not yet uploaded), else the live one, so a second nudge builds on the
 * first rather than on a live price Amazon hasn't caught up with.
 *
 * £3 PRICE (owner, 2026-10-21 — see SIMMER in the header): on a size whose last sale made £3 or less, a button puts row.warm_price in
 * the box — the price whose next sale would count as Warm. It only fills the box; Set still writes. Shown only when it's a RISE on the
 * price to beat, so it can never be a one-click cut.
 */
interface PriceControlProps {
  row: AmazonOrderRow;
  queued: number | null;
  notSent: boolean;   // saved but not on Amazon yet (2026-11-11 — prices are sent live; the basket holds only refusals / failed sends)
  warmMin: number;
  onSetPrice: (code: string, price: number) => Promise<{ error: string | null; aboveRrp: boolean; notSent?: string | null }>;
}
function PriceControl({ row, queued, notSent, warmMin, onSetPrice }: PriceControlProps) {
  const current = queued ?? row.price;
  const [draft, setDraft] = useState(current !== null ? current.toFixed(2) : '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const n = Number(draft);
  const price = draft.trim() !== '' && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  const changed = price !== null && (current === null || Math.abs(price - current) >= 0.005);
  const belowFloor = price !== null && row.floor !== null && price < row.floor;
  const warmPrice = row.warm_price !== null && row.unit_profit !== null && row.unit_profit <= warmMin
    && (current === null || row.warm_price > current) ? row.warm_price : null;

  function nudge(delta: number) {
    const base = price ?? current ?? 0;
    setDraft(Math.max(0.01, Math.round((base + delta) * 100) / 100).toFixed(2));
    setMsg(null);
  }
  async function submit() {
    if (!changed || busy || price === null) return;
    setBusy(true); setMsg(null);
    const res = await onSetPrice(row.code, price);
    setBusy(false);
    if (res.error) { setMsg({ tone: 'err', text: res.error }); return; }
    setDraft(price.toFixed(2));
    if (res.notSent) { setMsg({ tone: 'err', text: `Set to ${money(price)} but NOT sent to Amazon: ${res.notSent}` }); return; }
    setMsg(res.aboveRrp
      ? { tone: 'warn', text: `Set to ${money(price)} — above RRP` }
      : { tone: 'ok', text: `Set to ${money(price)} · sent to Amazon` });
  }

  const stepBtn = 'flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40';
  return (
    <div>
      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Amazon price</div>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => nudge(-0.1)} disabled={busy} aria-label="10p down" title="10p down" className={stepBtn}>
          <MinusIcon className="h-4 w-4" />
        </button>
        <div className="relative">
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-sm text-slate-400">£</span>
          <input
            type="text"
            inputMode="decimal"
            value={draft}
            disabled={busy}
            onChange={(e) => { setDraft(e.target.value.replace(/[^0-9.]/g, '')); setMsg(null); }}
            onBlur={() => { if (price !== null) setDraft(price.toFixed(2)); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); submit(); }
              if (e.key === 'Escape') { setDraft(current !== null ? current.toFixed(2) : ''); setMsg(null); }
            }}
            aria-label="Amazon price"
            className={'h-8 w-24 rounded-md border pl-5 pr-2 text-right text-sm font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500 '
              + (belowFloor ? 'border-red-400' : 'border-slate-300')}
          />
        </div>
        <button type="button" onClick={() => nudge(0.1)} disabled={busy} aria-label="10p up" title="10p up" className={stepBtn}>
          <PlusIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!changed || busy}
          className="ml-1 h-8 rounded-md bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {busy ? 'Setting…' : 'Set'}
        </button>
        {warmPrice !== null && (
          <button
            type="button"
            onClick={() => { setDraft(warmPrice.toFixed(2)); setMsg(null); }}
            disabled={busy || price === warmPrice}
            title={`The price whose next sale makes over £${warmMin} a unit — Warm. Fills the box; Set writes it.`}
            className="ml-1 h-8 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            £{warmMin} price {money(warmPrice)}
          </button>
        )}
      </div>
      <div className="mt-1.5 space-y-0.5 text-xs text-slate-500">
        <div>
          Live {money(row.price)}
          {row.floor !== null && <span className="text-slate-400"> · floor {money(row.floor)}</span>}
        </div>
        {belowFloor && <div className="text-red-600">Below the floor (cost + FBA fee) — you&rsquo;d sell at a loss.</div>}
        {msg && (
          <div className={msg.tone === 'err' ? 'text-red-600' : msg.tone === 'warn' ? 'text-amber-700' : 'text-emerald-700'}>{msg.text}</div>
        )}
        {queued !== null && notSent && (
          <div className="text-red-600">
            {money(queued)} not sent to Amazon yet — Send to Amazon on{' '}
            <Link href="/amz" className="font-medium text-brand-600 hover:underline">Amazon Pricing</Link>
          </div>
        )}
      </div>
    </div>
  );
}

function haystack(r: AmazonOrderRow): string {
  // Supplier (e.g. "UKD") is folded in so typing the supplier code finds every style under it — a brand name is already in the
  // title, but a supplier grouping several brands (Goor, Roamers, Dek… all UKD) isn't (owner, 2026-09-07). Same rule as the other
  // three Contains sites (Inventory, amz-find.js, analytics-sales.js) — keep them in step.
  return `${r.title || ''} ${r.code} ${r.groupid} ${r.supplier || ''}`.toLowerCase();
}

// Shared by `filtered` below and by addInclude's auto-reset check — same include/exclude test against a haystack, since
// addInclude needs to try a prospective term set BEFORE committing it to state (state updates aren't visible synchronously).
//
// BOTH sides are a plain substring test over the whole haystack — the legacy PowerBuilder rule (`Pos(...) > 0`) the operator works
// to: match anywhere in the string, and if anything takes a row out, it is out. The exclusion used to be a \b…\b whole-word regex;
// that could not drop "Womens …" when you excluded WOMEN (the trailing \b falls between "n" and "s"), which made a MEN + ¬WOMEN
// stack return womens stock. Substring costs us the over-match (¬SAND also bins SANDALS) — knowingly accepted, owner 2026-08-25.
// Same rule as the Inventory screen; keep the four sites in step.
function matchesSearch(hay: string, incTerms: string[], excTerms: string[]): boolean {
  if (incTerms.some((t) => !hay.includes(t))) return false;
  if (excTerms.some((t) => hay.includes(t))) return false;
  return true;
}
function hasSearchMatch(rows: AmazonOrderRow[], includes: string[], excludes: string[]): boolean {
  const incTerms = includes.map((t) => t.toLowerCase());
  const excTerms = excludes.map((t) => t.toLowerCase());
  return rows.some((r) => matchesSearch(haystack(r), incTerms, excTerms));
}

// SEASON — typed WINTER / SUMMER into the Include box (owner, 2026-09-28), the same command Inventory takes and the same rule: reads
// skusummary.season, and 'Any' is YEAR-ROUND so it answers YES to both — "could I sell it this season", not a literal tag match. A
// standing filter, not a text step: the words aren't in the haystack, and a second one REPLACES the first (both at once would leave
// only the Any styles and look broken). An untagged style falls out of both rather than defaulting into one.
type Season = 'Winter' | 'Summer';
function parseSeason(term: string): Season | null {
  const t = term.trim().toUpperCase();
  return t === 'WINTER' ? 'Winter' : t === 'SUMMER' ? 'Summer' : null;
}
function inSeason(r: AmazonOrderRow, season: Season | null): boolean {
  if (season === null) return true;
  const tag = (r.season || '').trim().toLowerCase();
  return tag === season.toLowerCase() || tag === 'any';
}

// Birkenstock is ordered separately, in bulk, ~6 months ahead (CLAUDE.md) — never orderable from this per-SKU screen.
// SUPPLIER match key (see SUPPLIER in the header) — skumap.supplier and orderstatus.supplier hold the same names today; trimmed and
// upper-cased so a stray space or capital in the legacy column can't split one supplier in two.
function supplierKey(s: string | null): string {
  return (s || '').trim().toUpperCase();
}

function isBirkenstock(r: AmazonOrderRow): boolean {
  return (r.supplier || '').toUpperCase() === 'BIRKENSTOCK';
}

// A SKU whose last Amazon sale made £0 or less shouldn't get MORE bought in for it (owner, 2026-08-11) — unknown profit
// (unit_profit === null) is not treated as a loss, since there's nothing to judge it on.
function isLoss(r: AmazonOrderRow): boolean {
  return r.unit_profit !== null && r.unit_profit <= 0;
}

// CAN'T GET, HIDDEN — the size is marked (live) AND this size has nothing on the local shelf to pick, so there is nothing to do with it
// here. A marked size WITH local stock stays on screen: it can still be picked (see CAN'T GET in the header).
function supplyHidden(r: AmazonOrderRow): boolean {
  return r.no_supply && r.local_stock === 0;
}

// SEGMENTED CONTROLS — the pressed segment is a quiet slate fill, not solid brand (owner, 2026-10-20: a row of purple blocks shouted
// louder than the one solid control that writes, Confirm Basket). Off segments are plain text.
const SEG_ON = 'bg-slate-200 text-slate-900';
const SEG_OFF = 'text-slate-600 hover:bg-slate-100';

// NOT ON AMAZON rows sit under the listed ones whatever the sort — they're the "and also, not listed" tail of a search, not part of
// the ranking. Stable: each group keeps the order the sort gave it.
function listedFirst(list: AmazonOrderRow[]): AmazonOrderRow[] {
  return [...list.filter((r) => r.on_amazon), ...list.filter((r) => !r.on_amazon)];
}

// NOTHING TO PICK — a size with an empty local shelf (owner, 2026-10-09). Its Pick box is dimmed and disabled; the row stays, since
// it can still be ordered. A box that already holds a value stays live so it can be cleared.
function nothingToPick(r: AmazonOrderRow, pickValue: string | undefined): boolean {
  return r.local_stock === 0 && !pickValue;
}

// 'YYYY-MM-DD' -> '1 Apr' (with the year only when it isn't this one) — same helper as Shopify Order. Read straight off the string,
// never through a Date, which would parse it as UTC midnight and can land on the day before in the browser's zone (the BST day-shift).
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const THIS_YEAR = String(new Date().getFullYear());
function shortDate(iso: string | null): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!m) return '—';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}${m[1] === THIS_YEAR ? '' : ` ${m[1]}`}`;
}

// SOLD IN 6MO — unit_profit (skumap.amzprofit) is STICKY (route header, amazon-order-list.js): a SKU that sold once over a year
// ago and never since still carries that figure, so it can pass Potential's >£3 test on a stale number. This reads last_sold
// (MAX(sales.solddate), also computed fresh at request time — see below) instead. A never-sold SKU (last_sold === null) fails.
const SIX_MONTHS_MS = 1000 * 60 * 60 * 24 * 30.44 * 6;

// THE CUTOFF ITSELF is taken HERE, at module load, and never inside a render. It used to be `Date.now() - SIX_MONTHS_MS` computed
// inline in the filter memo, which react-hooks/purity rightly rejects: a clock read during render is unstable, so the boundary
// quietly moved on every re-render and the same row could pass Potential in one render and fail it in the next.
// A fixed value is also the honest one. What it judges is `last_sold`, a DATE with no time of day, against a six-MONTH window — so
// precision finer than "roughly now" is meaningless, and the only cost of not re-reading the clock is that a tab left open for
// weeks judges against a boundary that many weeks stale. On a six-month window that changes nothing anyone would notice.
const RECENT_SALE_CUTOFF_MS = Date.now() - SIX_MONTHS_MS;

function isRecentlySold(r: AmazonOrderRow, cutoffMs: number): boolean {
  if (!r.last_sold) return false;
  return new Date(r.last_sold + 'T00:00:00Z').getTime() >= cutoffMs;
}

// HOT / WARM / SIMMER — the presets' tests, in one place so each "not Hot" can't drift from the others. The bars come from the
// server (utils/portfolio.js, owner 2026-10-12): hotBar is the 30-day profit at the top-20% line of sizes that sold in 30 days,
// ranked over EVERY row, so Hot is the same set whatever search or cut is on screen. units_30d > 0 matches the server's ranking
// pool — without it a quiet month with a line at £0 would turn every unsold size Hot.
// AND a last-sale unit profit of £3 or more (owner, 2026-10-28 — warmMin, the same £3 line): a big month on a thin margin is not
// Hot; such a size falls to Simmer if Amazon has none. The 20% line is still ranked over every seller, thin ones included.
function isHot(r: AmazonOrderRow, hotBar: number | null, warmMin: number): boolean {
  return hotBar !== null && r.units_30d > 0 && r.profit_30d !== null && r.profit_30d >= hotBar
    && r.unit_profit !== null && r.unit_profit >= warmMin;
}
// Warm = not Hot, last-sale unit profit over the floor (£3), and an Amazon sale in 6 months (the sticky-figure guard above).
function isWarm(r: AmazonOrderRow, hotBar: number | null, warmMin: number): boolean {
  return !isHot(r, hotBar, warmMin) && r.unit_profit !== null && r.unit_profit > warmMin && isRecentlySold(r, RECENT_SALE_CUTOFF_MS);
}
// Simmer = not Hot, a last-sale unit profit over £0 (not isLoss) and up to Warm's floor, sold in the last 30 days net of returns
// (units_30d > 0), and FBA TOTAL 0 (live + inbound + on order + picked). See SIMMER in the header. Not Warm by construction — the
// two meet at the floor. A 30-day sale also keeps unit_profit fresh, so the six-month sticky guard Warm needs isn't needed here.
function isSimmer(r: AmazonOrderRow, hotBar: number | null, warmMin: number): boolean {
  return !isHot(r, hotBar, warmMin) && r.unit_profit !== null && r.unit_profit > 0 && r.unit_profit <= warmMin
    && r.units_30d > 0 && r.fba_total === 0;
}

// RANKED (owner, 2026-11-27: "Our order screen should not only rank by sales but indicate a solid ranking of something we have no
// stock of, but Rieker have") — the blind spot of re-buying by our own sales: a size that ran out sells nothing, so a season turning
// and Amazon's rank climbing never shows in our figures. Ranked = on Amazon, Fashion rank 1..rankSolid today, NO stock anywhere
// (local 0 and FBA TOTAL 0 — live, inbound, on order, picked), not Can't get (which the Rieker list keeps for Rieker / Remonte), and
// NO SALE IN 30 DAYS (owner, 2026-11-27: "Only show what hasnt sold in 30 days?") — a size that sold is the first pass's (sales lead:
// rate fills, Hot / Warm), so Ranked is purely the blind spot. Its view shows LAST SOLD per size, because the rank is the family's:
// a size that sold before it ran out is a yes, one that never sold is a skip.
// Bands from the server (utils/amzRank.js): <= rankUrgent is the strong tag (owner: "more excited and urgent for under 100k").
// The rank is Amazon's FAMILY figure (every size and colour of a parent reads the same), so it says the style sells, not this size.
function isRanked(r: AmazonOrderRow, rankSolid: number): boolean {
  return r.on_amazon && r.amz_rank !== null && r.amz_rank > 0 && r.amz_rank <= rankSolid
    && r.local_stock === 0 && r.fba_total === 0 && !r.no_supply && r.units_30d === 0;
}
// Millions as '1.3m' (the basket rank tag shows weak ranks too — '1266k' read badly).
const fmtRankK = (n: number) => (n >= 1000000 ? `${(n / 1000000).toFixed(1)}m` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/*
 * BOOST — Warm's extra lever (owner, 2026-10-21). See BOOST in the header for the why; this is the arithmetic, kept pure so the
 * dialog's preview and its Apply can never disagree.
 *
 * A size qualifies on two tests: unit profit >= minProfit, and FBA TOTAL <= fbaMax (live + inbound + on order + picked — not FBA live,
 * owner's call: 0 live with units on their way is already being refilled, and boosting it re-creates the double order fba_total was
 * built to stop). No season test — see BOOST in the header.
 *
 * The boost is on the size's WHOLE need (Order + Pick), x factor, and 0 becomes 1. The extra units go to PICK FIRST, up to the shelf
 * above Pick keep, and Order buys the rest — the same split fillCoverage uses (owner: "pick first"). A live Can't get mark leaves the
 * Order half alone, as the fill does.
 *
 * It reads the boxes as they stand and nothing else — no memory of an earlier boost (see NOTHING REMEMBERED in the header).
 */
const BOOST_FBA_OPTIONS = [0, 1, 2] as const;
const BOOST_FACTOR_OPTIONS = [2, 3] as const; // ×1 went the same day (owner) — all it did was turn empty boxes into 1, which ×2 does too
interface BoostSettings { minProfit: number; fbaMax: number; factor: number }
const BOOST_DEFAULTS: BoostSettings = { minProfit: 10, fbaMax: 0, factor: 2 };
interface HalfQty { order: number; pick: number }
interface BoostLine { row: AmazonOrderRow; now: HalfQty; after: HalfQty }
interface BoostPlan { lines: BoostLine[]; cantGet: number }

function boxQty(raw: string | undefined): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function planBoost(
  candidates: AmazonOrderRow[], s: BoostSettings, qty: Record<BasketHalf, Record<string, string>>, keep: number,
): BoostPlan {
  const lines: BoostLine[] = [];
  let cantGet = 0;
  for (const r of candidates) {
    if (!r.on_amazon || isBirkenstock(r) || isLoss(r) || r.unit_profit === null) continue;
    const now = { order: boxQty(qty.order[r.code]), pick: boxQty(qty.pick[r.code]) };
    if (r.unit_profit < s.minProfit || r.fba_total > s.fbaMax) continue;
    const need = now.order + now.pick;
    const extra = (need === 0 ? 1 : need * s.factor) - need;
    const pickAdd = Math.min(extra, Math.max(0, r.local_stock - keep - now.pick));
    const orderAdd = r.no_supply || !r.supplier ? 0 : extra - pickAdd; // no supplier = nothing to place an order line against
    if (extra > 0 && pickAdd + orderAdd === 0) { cantGet++; continue; }
    const after = { order: now.order + orderAdd, pick: now.pick + pickAdd };
    if (after.order !== now.order || after.pick !== now.pick) lines.push({ row: r, now, after });
  }
  return { lines, cantGet };
}

// What the whole basket holds — both halves, every row, with the Order half's buy-in cost. The dialog shows it before and after.
interface BasketSum { order: number; pick: number; cost: number; unpriced: number }

interface BoostDialogProps {
  candidates: AmazonOrderRow[];
  qty: Record<BasketHalf, Record<string, string>>;
  pickKeep: number;
  initial: BoostSettings;
  basket: BasketSum;
  onApply: (plan: BoostPlan, settings: BoostSettings) => void;
  onClose: () => void;
}
function BoostDialog({ candidates, qty, pickKeep, initial, basket, onApply, onClose }: BoostDialogProps) {
  const [s, setS] = useState<BoostSettings>(initial);
  const plan = useMemo(() => planBoost(candidates, s, qty, pickKeep), [candidates, s, qty, pickKeep]);

  // The change the Apply makes to the basket, from what the boxes hold NOW — the basket as it stands is the "before".
  const delta: BasketSum = { order: 0, pick: 0, cost: 0, unpriced: 0 };
  for (const l of plan.lines) {
    const dOrder = l.after.order - l.now.order;
    delta.order += dOrder;
    delta.pick += l.after.pick - l.now.pick;
    if (l.row.cost === null) delta.unpriced += dOrder; else delta.cost += dOrder * l.row.cost;
  }
  const after: BasketSum = {
    order: basket.order + delta.order, pick: basket.pick + delta.pick, cost: basket.cost + delta.cost,
    unpriced: basket.unpriced + delta.unpriced,
  };
  // "Added to" is measured from the basket on screen, whatever it holds — an earlier boost included (NOTHING REMEMBERED).
  const original: BasketSum = basket;
  const added = { order: delta.order, pick: delta.pick, cost: Math.max(0, delta.cost) }; // max: float dust can read -0.00

  // Escape closes, like the page's other dialogs. The page's own list keys are off while this is open (see useListCursor's enabled).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const minProfitFloor = 4; // Warm starts over £3, so £4 is the lowest bar that can still narrow it
  const seg = (on: boolean) => 'rounded px-2.5 py-1 text-sm font-medium tabular-nums ' + (on ? SEG_ON : SEG_OFF);
  const step = (dir: 1 | -1) => setS((p) => ({ ...p, minProfit: Math.max(minProfitFloor, p.minProfit + dir) }));

  const gbp = (v: number) => v.toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
  const notes = [
    added.pick > 0 && `${added.pick} unit${added.pick === 1 ? '' : 's'} also picked from the shelf`,
    plan.cantGet > 0 && `${plan.cantGet} Can’t get skipped`,
    after.unpriced > 0 && `${after.unpriced} unit${after.unpriced === 1 ? '' : 's'} with no cost`,
  ].filter(Boolean);

  // THREE LAYERS (owner, 2026-10-21 — "looks bolted on"): the levers on a tinted band, then the answer as TWO BIG NUMBERS — Order
  // units and cost after the boost, the figures the decision is made on — each with what the boost added underneath, then the
  // buttons. Pick has no figure of its own (rarely used); a line says so when a boost does pick. Amber is Boost's colour (the
  // panel button's bolt); emerald stays reserved for Confirm Basket, the one control that writes to the database.
  const lever = 'flex flex-col gap-1.5';
  const leverLabel = 'text-[11px] font-semibold uppercase tracking-wider text-slate-500';
  const box = 'flex items-center gap-0.5 rounded-md border border-slate-300 bg-white p-0.5 shadow-sm';
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-12" onClick={onClose}>
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label="Boost Warm" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-3 px-6 pb-4 pt-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <BoltIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight text-slate-900">Boost Warm</h2>
            <p className="text-sm text-slate-500">More stock for the high-margin Warm sizes on screen</p>
          </div>
          <button type="button" onClick={onClose} className="ml-auto self-start rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </header>

        <div className="grid grid-cols-3 gap-4 border-y border-slate-200 bg-slate-50 px-6 py-4">
          <div className={lever}>
            <span className={leverLabel}>Profit / unit</span>
            <div className={box + ' w-fit'}>
              <button type="button" onClick={() => step(-1)} disabled={s.minProfit <= minProfitFloor} aria-label="£1 less"
                className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40"><MinusIcon className="h-4 w-4" /></button>
              <span className="w-12 text-center text-sm font-semibold tabular-nums text-slate-900">£{s.minProfit}+</span>
              <button type="button" onClick={() => step(1)} aria-label="£1 more"
                className="rounded p-1 text-slate-600 hover:bg-slate-100"><PlusIcon className="h-4 w-4" /></button>
            </div>
          </div>
          <div className={lever} title="FBA Total — live, inbound, on order and picked. Stock already on its way isn't boosted.">
            <span className={leverLabel}>FBA total</span>
            <div className={box + ' w-fit'}>
              {BOOST_FBA_OPTIONS.map((n) => (
                <button key={n} type="button" onClick={() => setS((p) => ({ ...p, fbaMax: n }))} className={seg(s.fbaMax === n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className={lever}>
            <span className={leverLabel}>Boost</span>
            <div className={box + ' w-fit'}>
              {BOOST_FACTOR_OPTIONS.map((n) => (
                <button key={n} type="button" onClick={() => setS((p) => ({ ...p, factor: n }))}
                  className={'rounded px-2.5 py-1 text-sm font-medium tabular-nums ' + (s.factor === n ? 'bg-amber-100 text-amber-800' : SEG_OFF)}>
                  ×{n}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-6 py-5">
          <div className="grid grid-cols-2 gap-3">
            {([
              ['Order units', String(after.order), `${added.order} added to ${original.order}`],
              ['Order cost', gbp(after.cost), `${gbp(added.cost)} added to ${gbp(original.cost)}`],
            ] as const).map(([label, big, sub]) => (
              <div key={label} className="rounded-xl border border-slate-200 px-4 py-3">
                <p className="text-xs font-medium text-slate-500">{label} after boost</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">{big}</p>
                <p className="mt-1 text-xs tabular-nums text-amber-700">{sub}</p>
              </div>
            ))}
          </div>
          {plan.lines.length === 0 && <p className="mt-3 text-sm text-slate-500">Nothing to boost at these settings.</p>}
          {notes.length > 0 && <p className="mt-3 text-xs text-slate-500">{notes.join(' · ')}</p>}
        </div>

        <footer className="flex items-center gap-2 border-t border-slate-200 px-6 py-3">
          <button type="button" onClick={onClose}
            className="ml-auto rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
          <button type="button" onClick={() => onApply(plan, s)} disabled={plan.lines.length === 0}
            className="flex items-center gap-1.5 rounded-md bg-slate-800 px-4 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none">
            <BoltIcon className="h-4 w-4" />
            Apply boost
          </button>
        </footer>
      </div>
    </div>
  );
}

// A ref callback that keeps `set` fed with the element's live height, and zeroed when it unmounts. Used for the two pieces of
// sticky chrome (the control panel and the column-header row) — see stickyOffset in the component for what the numbers are for.
// ResizeObserver fires once on observe, so the first measurement arrives without having to take it by hand.
function measureHeight(set: (h: number) => void) {
  let ro: ResizeObserver | null = null;
  return (el: HTMLElement | null) => {
    ro?.disconnect();
    ro = null;
    if (!el) { set(0); return; }
    ro = new ResizeObserver(() => set(el.getBoundingClientRect().height));
    ro.observe(el);
  };
}

// The four coverage-fill presets — see applyCoverage in the component for what clicking one does.
const COVERAGE_OPTIONS = [0.5, 1, 2, 3] as const;

// PICK KEEP — the local-stock safety margin a rate fill leaves behind. Local stock isn't Amazon stock (it only reaches FBA once
// picked and shipped), but it IS stock already paid for and sitting on the shelf, so buying more from the supplier while it's
// there is buying the same unit twice. The keep rate says "hold back N locally for the Shopify side, and treat anything ABOVE
// that as available to cover the Amazon order" — 2 in local with a keep of 1 means 1 unit comes off the supplier line (owner,
// 2026-08-28).
//
// There is NO off state. 0 is a real keep rate, not a disable: it means hold back nothing, so ALL local stock offsets the order.
// The setting started with an off entry that ignored local stock entirely (the pre-2026-08-28 behaviour), which is a different
// thing from keeping 0 and could not honestly be labelled "0" (owner asked for that label, 2026-08-28) — so the off state went
// rather than the number lying about what it does. Every option now reads the same way: the number is what stays on the shelf.
const PICK_KEEP_OPTIONS = [0, 1, 2, 3] as const;
// Default. Keeping one back is the ordinary house rule, and it's the safe end of the scale — 0 sends every local unit at Amazon.
const PICK_KEEP_DEFAULT = 1;

// The four mutually-exclusive views a rate fill can be scoped to — the three presets plus the unfiltered list. Used to remember a
// rate PER VIEW (see coverageByView) so flicking between Winners and Potential shows each one's own rate still lit.
type ViewKey = 'all' | 'winners' | 'potential' | 'simmer' | 'ranked' | 'basket';
const NO_COVERAGE: Record<ViewKey, number | null> = { all: null, winners: null, potential: null, simmer: null, ranked: null, basket: null };

// LOCAL DRAFT SAVE — Order is still not sent anywhere until the button is pressed (owner decision), but it's now saved to THIS
// BROWSER via localStorage (debounced, see the save effect below) so a reload or an accidental tab close doesn't lose an afternoon
// of typing. Deliberately NOT server-side: per-browser only, doesn't follow an operator to a different machine, and two tabs open
// at once will clobber each other's save (last write wins) — acceptable for a solo scratchpad, revisit if that turns out to matter
// (owner, 2026-08-11).
const DRAFT_KEY = 'bcweb:amazon-order-draft';
// A draft older than this is more likely to be stale (stock/sales have moved on) than useful — dropped silently on load rather than
// resurrected, same as any other browser-only state that's outlived its relevance.
const DRAFT_MAX_AGE_MS = 48 * 60 * 60 * 1000;
// FILE MADE — groupids whose Amazon upload file was downloaded this session (see NOT ON AMAZON in the header). sessionStorage, not
// localStorage, on purpose: it should forget when the browser closes.
const FILE_MADE_KEY = 'bcweb:amazon-order-file-made';
// THE TWO HALVES of the basket, each its own column and scratchpad: ORDER (buy these in from the supplier) and PICK (send these
// from the local shelf to Amazon). Side by side since 2026-10-09 — see ORDER AND PICK in the header.
type BasketHalf = 'order' | 'pick';

// One sendable line: a quantity against a SKU, tagged with the half it came from so a single send loop can carry both and still
// know which write each row belongs to (see submitBasket).
interface BasketTarget { half: BasketHalf; code: string; qty: number; supplier: string }

// The two scratchpads are saved SEPARATELY in the one draft.
interface AmazonOrderDraft {
  orderQty?: Record<string, string>;
  pickQty?: Record<string, string>;
  savedAt?: number;
}
// 'order_qty' / 'pick_qty' are NOT row fields (they're the client-only scratchpads, keyed by code) — sortValue can't resolve them,
// so they only ever sort through a manualOrder snapshot (onSort).
type SortKey = 'code' | 'local_stock' | 'fba_live' | 'fba_total' | 'units_7d' | 'units_30d' | 'unit_profit' | 'profit_30d' | 'barcode' | 'amz_sku' | 'brand' | 'order_qty' | 'pick_qty' | 'warm_lift';
// The sort key each half's column header carries.
const HALF_SORT: Record<BasketHalf, SortKey> = { order: 'order_qty', pick: 'pick_qty' };
function isQtySort(key: SortKey): boolean {
  return key === 'order_qty' || key === 'pick_qty';
}
// Reading order: identity (SKU, then the Order scratchpad rendered right after it — see below) -> what's in stock (local, then
// FBA) -> how it's selling -> what it's made -> the identifiers you'd look up but don't need to read every time (barcode/SKU/
// brand), pushed to the end so they scroll off rather than crowd the working columns (owner request, 2026-08-07).
const COLUMNS: { key: SortKey; label: string; title?: string; align: 'left' | 'right' }[] = [
  { key: 'code', label: 'SKU (size)', align: 'left' },
  { key: 'local_stock', label: 'Local', title: 'Sellable local stock. Excludes anything staged at C3-Amazon AND anything already committed to a pick — both are counted under FBA Total instead, so a rate fill can\'t spend the same shelf stock twice', align: 'right' },
  { key: 'fba_live', label: 'FBA Live', title: 'Sellable-now FBA stock (amzfeed.amzlive)', align: 'right' },
  { key: 'fba_total', label: 'FBA Total', title: 'Live + inbound FBA stock, plus anything picked and staged at C3-Amazon awaiting DPD collection, plus not-yet-arrived Amazon order lines (TO PLACE + ON ORDER), plus units already committed to a pick and waiting to be gathered', align: 'right' },
  { key: 'units_30d', label: 'Sold (30)', title: 'Units sold, last 30 days, net of returns', align: 'right' },
  { key: 'units_7d', label: 'Sold (7)', title: 'Units sold, last 7 days', align: 'right' },
  { key: 'unit_profit', label: 'Unit profit', title: "Per-unit profit of the SKU's last Amazon sale (skumap.amzprofit)", align: 'right' },
  { key: 'profit_30d', label: 'Profit (30d)', title: 'unit_profit x Sold (30d)', align: 'right' },
  { key: 'barcode', label: 'Barcode', title: 'skumap.ean, trailing B stripped', align: 'left' },
  { key: 'amz_sku', label: 'Amazon SKU', title: 'Amazon Seller SKU (amzfeed.sku)', align: 'left' },
  { key: 'brand', label: 'Brand', title: 'skusummary.brand', align: 'left' },
];
// SIMMER'S £3 PRICE column — shown in the Simmer view only, after Profit (30d). It SORTS on the lift (the £3 price less the price to
// beat), smallest first: the smallest push is the likeliest to still sell. Lift is read off the server's queued/live price, so a price
// set this visit moves the figure on screen at once (the cell reads queuedByCode) but the order only on the next load.
const WARM_COLUMN = { key: 'warm_lift' as const, label: '£3 price', align: 'right' as const };
function priceToBeat(r: AmazonOrderRow, queued?: number): number | null {
  return queued ?? r.queued_price ?? r.price;
}
function warmLift(r: AmazonOrderRow, queued?: number): number | null {
  const now = priceToBeat(r, queued);
  return r.warm_price === null || now === null ? null : Math.round((r.warm_price - now) * 100) / 100;
}
// Text columns default A-Z; every numeric column defaults high-to-low (the biggest number is usually the interesting end).
// Where the table sits with nothing chosen — best performers first, the screen's whole premise (see the header).
const DEFAULT_SORT: SortKey = 'profit_30d';

const DEFAULT_DIR: Record<SortKey, 'asc' | 'desc'> = {
  code: 'asc', local_stock: 'desc', fba_live: 'desc', fba_total: 'desc', units_7d: 'desc', units_30d: 'desc',
  unit_profit: 'desc', profit_30d: 'desc', barcode: 'asc', amz_sku: 'asc', brand: 'asc', order_qty: 'desc', pick_qty: 'desc',
  warm_lift: 'asc',
};

// COLUMN GROUPS — the table is really four blocks wearing eleven columns: identity (SKU), stock on hand (Local / FBA Live / FBA
// Total), demand (Sold 30 / Sold 7), the operator's own input (Order, Pick), then money (Unit profit / Profit 30d). A hairline on the
// FIRST column of each block gives the eye something to anchor on when reading across an eleven-wide row, and it encodes the real
// shape of the data rather than decorating it. Deliberately not zebra striping: the rows already carry three background states
// (hover, selected, expanded) and alternating fills would fight all of them.
const GROUP_START: ReadonlySet<SortKey> = new Set<SortKey>(['local_stock', 'units_30d', 'order_qty', 'unit_profit']);

// The value a row sorts on for a given key. Nulls sort last regardless of direction (an unknown price/profit is not "small").
// The qty sorts aren't row fields — the `sorted` memo special-cases them before ever calling this — but are still valid SortKeys,
// so they're guarded here too rather than left to fall through to an `r[key]` index TypeScript can't type against AmazonOrderRow.
function sortValue(r: AmazonOrderRow, key: SortKey): number | string | null {
  if (key === 'order_qty' || key === 'pick_qty') return null;
  if (key === 'barcode' || key === 'amz_sku' || key === 'brand') return r[key] ? r[key]!.toLowerCase() : null;
  if (key === 'warm_lift') return warmLift(r);
  return r[key];
}

// Shared <th> renderer — pulled out so the SKU column can be rendered on its own (Order slot in right after it) while every
// other column still comes from one shared COLUMNS.map.
function renderColumnHeader(
  c: { key: SortKey; label: string; title?: string; align: 'left' | 'right' },
  sortKey: SortKey, sortDir: 'asc' | 'desc', onSort: (key: SortKey) => void,
) {
  const active = sortKey === c.key;
  // The SKU column gets a tighter right pad (pr-2 instead of px-4's pr-4) — it's a fixed-width code, not prose, so the usual
  // breathing room just wastes width that the data columns further right can use instead (owner request, 2026-08-07).
  const pad = c.key === 'code' ? 'pl-3 pr-2' : 'px-2';
  // The SKU column is also pinned LEFT (in addition to the whole thead being pinned TOP — see the table container below), so it
  // stays on screen through both scroll axes at once. It needs its own opaque background (sticky cells sit outside the thead's
  // normal paint order once scrolled) and a higher z-index than every other header cell so it wins the corner where both stick.
  const stickyCode = c.key === 'code' ? 'sticky left-0 z-20 bg-slate-50' : '';
  // Group hairline — see GROUP_START. A touch darker in the header than in the body, so the divider reads as part of the header
  // rule rather than as a stray cell border.
  const group = GROUP_START.has(c.key) ? 'border-l border-slate-200' : '';
  return (
    <th
      key={c.key}
      title={c.title}
      onClick={() => onSort(c.key)}
      className={
        `cursor-pointer select-none whitespace-nowrap ${pad} py-1.5 font-medium hover:text-slate-700 ${stickyCode} ${group} ` +
        (c.align === 'right' ? 'text-right' : 'text-left')
      }
    >
      <span className={'inline-flex items-center gap-0.5 ' + (c.align === 'right' ? 'flex-row-reverse' : '')}>
        {c.label}
        {active && (sortDir === 'asc'
          ? <ChevronUpIcon className="h-3 w-3 text-slate-400" />
          : <ChevronDownIcon className="h-3 w-3 text-slate-400" />)}
      </span>
    </th>
  );
}

/*
 * CAN'T GET CONTROL — the detail row's line for the row's SIZE (see CAN'T GET in the header). Same four states and the same words as
 * Shopify Order's style block: marked (until when, by whom, Release) / lapsed ("Couldn't get it", Still can't, X) / confirming / the
 * quiet "Can't get it" link. Its own component so each open detail row keeps its own confirm, busy and error state. Both writes
 * resolve to an error message, or null when it worked (the list then reloads).
 */
interface SupplyControlProps {
  row: AmazonOrderRow;
  parkUntil: string | null;   // the day a mark set now would lapse
  onPark: (codes: string[]) => Promise<string | null>;
  onClearSupply: (codes: string[]) => Promise<string | null>;
}
// THE DETAIL ROW'S ACTION BUTTONS — Can't get it, Find in Inventory and the Amazon upload file share one quiet outline look
// (owner, 2026-10-26: the Find in Inventory text link "looks out of place" beside the upload button). Same classes as
// components/AmazonExport's quiet button.
const actionBtnCls = 'inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-brand-500 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-40';

function SupplyControl({ row, parkUntil, onPark, onClearSupply }: SupplyControlProps) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [supplyError, setSupplyError] = useState<string | null>(null);
  async function run(write: () => Promise<string | null>) {
    setBusy(true); setSupplyError(null);
    const err = await write();
    setBusy(false);
    if (err) setSupplyError(err); else setChoosing(false);
  }
  const lapsed = !row.no_supply && !!row.no_supply_since;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {row.no_supply ? (
        <span className="inline-flex items-center gap-1.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-800">
          Can&rsquo;t get size {row.size} until {shortDate(row.no_supply_until)}
          {row.no_supply_by && <span className="text-amber-600">· {row.no_supply_by}</span>}
          {/* Release — Can't get's own opposite, the word Shopify Order and Seasons use. Not "Clear", not "Unpark". */}
          <button type="button" disabled={busy} onClick={() => run(() => onClearSupply([row.code]))} className="font-medium underline-offset-2 hover:underline disabled:opacity-50">
            Release
          </button>
        </span>
      ) : lapsed && !choosing ? (
        <span className="inline-flex items-center gap-1.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-800">
          Couldn&rsquo;t get size {row.size} — {shortDate(row.no_supply_since)}
          {/* "Still can't" is its own confirmation — the operator has just read the note and answered it — so it marks straight away. */}
          <button type="button" disabled={busy} onClick={() => run(() => onPark([row.code]))} className="font-medium underline-offset-2 hover:underline disabled:opacity-50">
            Still can&rsquo;t
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => onClearSupply([row.code]))}
            aria-label="I can get it — dismiss the note"
            className="rounded p-0.5 text-amber-600 hover:bg-amber-100 disabled:opacity-50"
          >
            <XMarkIcon className="h-3.5 w-3.5" />
          </button>
        </span>
      ) : choosing ? (
        <span className="inline-flex flex-wrap items-center gap-1.5 text-slate-700">
          Can&rsquo;t get size {row.size} (Shopify too) — stop ordering it until {parkUntil ? shortDate(parkUntil) : 'three months from today'}?
          <button type="button" disabled={busy} onClick={() => run(() => onPark([row.code]))} className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-medium hover:bg-slate-50 disabled:opacity-50">
            Yes
          </button>
          <button type="button" disabled={busy} onClick={() => { setChoosing(false); setSupplyError(null); }} className="px-1 text-slate-400 hover:text-slate-600">
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setChoosing(true)}
          className={actionBtnCls}
        >
          <NoSymbolIcon className="h-4 w-4" />
          Can&rsquo;t get it
        </button>
      )}
      {supplyError && <span className="text-red-600">{supplyError}</span>}
    </span>
  );
}

/*
 * DEEP LINK IN (added 2026-09-22 for the product menu, ProductNavCards). This screen took no query params at all until then: the only way to reach one
 * product's Amazon numbers was to open the page and retype its groupid into the Include box, which is exactly the hunting the menu
 * exists to remove. It now reads three:
 *   ?q=<term>   seeds ONE committed Include step, as though it had been typed and Entered. One step, not a special "filtered" mode -
 *               so Reset clears it and the operator carries on with a normal, fully working screen rather than a locked-down view.
 *   ?from=      where the back arrow goes (Inventory, or whichever screen's product menu opened it), so the trip returns instead of dead-ending.
 *   ?back=      that link's label. Both default to the dashboard, which is what every arrival before this used.
 * useSearchParams forces a Suspense boundary for Next's build (App Router), so the page body moved into AmazonOrderContent and this
 * thin wrapper is all the default export does - the same split /product, /pricing/find and the drills already use.
 */
export default function AmazonOrderHome() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-400">Loading…</div>}>
      <AmazonOrderContent />
    </Suspense>
  );
}

function AmazonOrderContent() {
  const { logout } = useAuth();
  const searchParams = useSearchParams();
  // Read ONCE, into the initial state below - not watched. A later change to the URL must not yank the operator's own narrowing out
  // from under them mid-session.
  const seedTerm = (searchParams.get('q') || '').trim();
  const from = searchParams.get('from');
  // No back link on a plain visit (owner, 2026-09-24): the header logo is the way to the dashboard.
  const backHref = from || undefined;
  // An explicit ?back= wins; otherwise derive a readable name from the origin path.
  const backLabel = searchParams.get('back') || (from ? prettyPathLabel(from) : 'Back');
  const { data, error: loadError, isLoading: loading, refresh } = useApiQuery(
    ['amazon-order-list'],
    () => getAmazonOrderList(),
  );
  const rows: AmazonOrderRow[] = data?.rows ?? NO_ROWS;
  // The Hot | Warm bars, from the server (see isHot / isWarm). hotBar null = nothing sold in 30 days, so Hot is empty.
  const hotBar = data?.hot_bar ?? null;
  const warmMin = data?.warm_min_unit_profit ?? 3;
  const rankSolid = data?.rank_solid ?? 200000;
  const rankUrgent = data?.rank_urgent ?? 100000;

  // SUPPLIER — see SUPPLIER in the header. The URL is the state (?supplier=Rieker), so the price screen's Back lands on the same
  // supplier and a link can open on one. null = All suppliers. Everything the screen narrows starts from the supplier's rows.
  const router = useRouter();
  const supplier = (searchParams.get('supplier') || '').trim() || null;
  const inSupplier = useCallback(
    (r: AmazonOrderRow) => supplier === null || supplierKey(r.supplier) === supplierKey(supplier),
    [supplier],
  );
  const supRows = useMemo(() => rows.filter(inSupplier), [rows, inSupplier]);

  // CAN'T GET — sizes of a marked style with nothing on the local shelf are off the screen (supplyHidden; see the header). The chip's
  // number is what it's hiding from the list you'd otherwise see.
  const [supplyOn, setSupplyOn] = useState(true);
  const supplyHiddenCount = useMemo(() => supRows.filter(supplyHidden).length, [supRows]);
  // The rows the screen works within: every SKU, less what you can neither order nor pick. Search and the presets narrow THIS.
  const baseRows = useMemo(
    () => (supplyOn ? supRows.filter((r) => !supplyHidden(r)) : supRows),
    [supRows, supplyOn],
  );
  // NOT ON AMAZON (owner, 2026-10-16) — stocked sizes with no Amazon listing, kept apart from `rows` so the Hot line, the counts and
  // the presets never see them. A search adds the matching ones under the listed results (see `filtered`), so looking for a style
  // that was never listed finds it rather than "Nothing found". Can't get hides them the same way as listed rows.
  const offRows: AmazonOrderRow[] = data?.off_amazon ?? NO_ROWS;
  const offBaseRows = useMemo(() => {
    const own = offRows.filter(inSupplier);
    return supplyOn ? own.filter((r) => !supplyHidden(r)) : own;
  }, [offRows, supplyOn, inSupplier]);
  // ON AMAZON | NOT ON AMAZON | BOTH — see the header. A view, like the presets: never touches the basket.
  const [listing, setListing] = useState<'on' | 'off' | 'both'>('on');
  // What a search can land on — addInclude's "does this term find anything" check has to count the unlisted rows too, or a search for
  // one would throw the steps away as if it had found nothing.
  const searchRows = useMemo(() => [...baseRows, ...offBaseRows], [baseRows, offBaseRows]);
  // Every row the basket can hold a number for — Load basket and Confirm Basket look codes up here, so a pick typed on an unlisted
  // row is shown and sent like any other. NOT supplier-scoped: Confirm Basket sends every supplier's lines (see SUPPLIER).
  const allRows = useMemo(() => [...rows, ...offRows], [rows, offRows]);
  // Reset has something to do if the Can't get cut was switched off — it's how you get back to it.
  const leftSupply = !supplyOn;
  // Amazon lines already in Order Status, not arrived — waiting to be placed, or placed and on order. The supplier bar's All line
  // (see SUPPLIER and OPEN AMAZON ORDERS in the header).
  const toPlace: AmazonOrderToPlace | null = data?.to_place ?? null;
  const onOrder: AmazonOrderOnOrder | null = data?.on_order ?? null;
  const error = loadError?.message ?? null;

  // Committed steps — each Enter/Add stacks another one; multiple of the same kind AND together.
  // A ?q= arrival starts with that one step already committed (see the deep-link note above); it behaves exactly like a typed one
  // from here on, Reset included.
  // A ?q=SUMMER / ?q=WINTER arrival seeds the season filter instead of a text step — see SEASON above.
  const seedSeason = parseSeason(seedTerm);
  const [includes, setIncludes] = useState<string[]>(seedTerm && !seedSeason ? [seedTerm] : []);
  const [seasonFilter, setSeasonFilter] = useState<Season | null>(seedSeason);
  const [excludes, setExcludes] = useState<string[]>([]);
  const [includeInput, setIncludeInput] = useState('');
  const includeInputRef = useRef<HTMLInputElement>(null);
  const [excludeInput, setExcludeInput] = useState('');

  // Stacking a new Include term on top of steps already narrowing the list can land on zero rows even though the term itself
  // exists elsewhere in the full ~520 — the earlier steps just ruled it out. Rather than silently show an empty table (the
  // operator typed a real term and has no way to tell "not found" apart from "found, but combined with what's already stacked"),
  // check the stacked result BEFORE committing: if it's empty, drop every prior Include/Exclude step and search fresh with just
  // this term (owner, 2026-08-24). If even that standalone search is empty, the empty state below says so plainly ("Nothing
  // found") rather than the misleading "No SKUs match" a stray irrelevant filter would otherwise imply.
  function addInclude() {
    const t = includeInput.trim();
    setIncludeInput('');
    if (!t) return;
    // SUMMER / WINTER set (or replace) the season filter rather than stacking a text step. Same empty-result rule as a term: if the
    // season plus the steps already stacked finds nothing, the steps go and the season stands alone.
    const season = parseSeason(t);
    if (season) {
      if (!hasSearchMatch(searchRows.filter((r) => inSeason(r, season)), includes, excludes)) { setIncludes([]); setExcludes([]); }
      setSeasonFilter(season);
      deselectAll();
      return;
    }
    if (includes.includes(t)) return;
    const stacked = [...includes, t];
    if (hasSearchMatch(searchRows.filter((r) => inSeason(r, seasonFilter)), stacked, excludes)) {
      setIncludes(stacked);
    } else {
      setIncludes([t]);
      setExcludes([]);
    }
    deselectAll();
  }
  function addExclude() {
    const t = excludeInput.trim();
    if (t && !excludes.includes(t)) { setExcludes((prev) => [...prev, t]); deselectAll(); }
    setExcludeInput('');
  }
  // Filter boxes are forced upper-case as typed (owner request, 2026-08-13) — purely cosmetic, since haystack()/matchesSearch()
  // already lowercase both sides before matching.
  function onIncludeInputChange(e: React.ChangeEvent<HTMLInputElement>) { setIncludeInput(e.target.value.toUpperCase()); }
  function onExcludeInputChange(e: React.ChangeEvent<HTMLInputElement>) { setExcludeInput(e.target.value.toUpperCase()); }

  // HOT / WARM (identifiers: winners / potential) — quick presets, not stacked steps: numeric tests on profit_30d/unit_profit, not
  // text search terms. This screen's OWN tests, deliberately NOT the pricing modules' Selling test ("≥2 units AND ≥£2/unit") and not
  // the portfolio WINNERS status. The tests are isHot / isWarm (module level); the bars live on the server (utils/portfolio.js):
  //   HOT   the top 20% of sizes that sold in 30 days, by profit_30d (owner, 2026-10-12 — was profit_30d > £30, which emptied the
  //         list in winter; a ranking keeps a Hot list all year).
  //   WARM  not Hot, unit_profit > £3 AND sold within the last 6mo — the margin is there, it just isn't among this month's best
  //         sellers; a candidate to push (stock/visibility), not a pricing problem. The 6mo check guards against unit_profit's
  //         STICKY figure (see isRecentlySold) passing the margin test on a sale from a year+ ago that's never repeated (2026-08-20).
  // Mutually exclusive (turning one on turns the other off): Warm is defined as not-Hot, so having both on at once would always
  // return nothing — a toggle GROUP reads correctly, two independent toggles would silently confuse.
  const [winnersOnly, setWinnersOnly] = useState(false);
  const [potentialOnly, setPotentialOnly] = useState(false);
  // SIMMER — sold at a profit in 30 days but under Warm's £3, and nothing at Amazon (isSimmer; see SIMMER in the header). In the
  // same group as Hot and Warm, so one preset governs the screen at a time.
  const [simmerOnly, setSimmerOnly] = useState(false);
  // RANKED (isRanked) — the fourth preset in the group.
  const [rankedOnly, setRankedOnly] = useState(false);
  // Switching preset carries the rate-fill highlight with it rather than wiping it — see coverageByView below. Deliberately leaves
  // qty itself alone: a filter is a view change, not a "wipe what I've built up" action, same reasoning as onReset above.
  function toggleWinners() { setWinnersOnly((v) => !v); if (listing === 'off') setListing('on'); setPotentialOnly(false); setSimmerOnly(false); setRankedOnly(false); setOrdersOnly(false); deselectAll(); }
  function togglePotential() { setPotentialOnly((v) => !v); if (listing === 'off') setListing('on'); setWinnersOnly(false); setSimmerOnly(false); setRankedOnly(false); setOrdersOnly(false); deselectAll(); }
  function toggleSimmer() { setSimmerOnly((v) => !v); if (listing === 'off') setListing('on'); setWinnersOnly(false); setPotentialOnly(false); setRankedOnly(false); setOrdersOnly(false); deselectAll(); }
  function toggleRanked() { setRankedOnly((v) => !v); if (listing === 'off') setListing('on'); setWinnersOnly(false); setPotentialOnly(false); setSimmerOnly(false); setOrdersOnly(false); deselectAll(); }

  // Not on Amazon has no Amazon sales for Hot / Warm / Simmer to test, so choosing it switches them off.
  function chooseListing(v: 'on' | 'off' | 'both') {
    setListing(v);
    if (v === 'off') { setWinnersOnly(false); setPotentialOnly(false); setSimmerOnly(false); setRankedOnly(false); }
    deselectAll();
  }

  // ORDERS ONLY — a third quick preset: show every row with a positive number currently sitting in the Order box, ACROSS THE WHOLE
  // ~520-row set — not just whatever search/Winners/Potential happened to be narrowing the screen down to at the time (owner,
  // 2026-08-20: a row filled while Potential was on shouldn't vanish from Load Order just because the screen's since flipped to
  // Winners). So it overrides those filters rather than stacking on top of them — see `filtered` below, which short-circuits to
  // this rule alone when ordersOnly is on. Mutually exclusive with Winners/Potential for the same reason Winners/Potential are
  // mutually exclusive with each other: combining would silently confuse which rule is actually governing the screen. Membership
  // is a SNAPSHOT taken when the preset goes on — see basketSnapshot just below.

  // THE SCRATCHPAD — quantities keyed by code, declared here (ahead of `filtered`/`sorted` below, which both need it) rather than
  // down with the rest of the basket UI state. One record PER HALF (Order, Pick), each its own column.
  const [qtyByHalf, setQtyByHalf] = useState<Record<BasketHalf, Record<string, string>>>({ order: {}, pick: {} });
  // A box edit. Applied through the functional setter so it never clobbers a concurrent update to the other half.
  const setHalfQty = useCallback((half: BasketHalf, code: string, value: string) => {
    setQtyByHalf((prev) => ({ ...prev, [half]: { ...prev[half], [code]: value } }));
  }, []);
  const [ordersOnly, setOrdersOnly] = useState(false);
  // MEMBERSHIP IS A SNAPSHOT, NOT LIVE (owner, 2026-08-27 — "don't auto filter with edits"). Load basket used to re-test every
  // row against the live qty on every keystroke, so editing quantities while it was on rearranged the list underneath the
  // hands doing the editing: zeroing a row made it vanish the moment focus left, and a row typed up elsewhere appeared mid-list.
  // The set of rows is now fixed when the filter is switched on, and only a BULK basket action changes it (a rate fill/re-tap
  // clear, Delete basket, Reset, or toggling the filter off and on again) — typing never does. null = filter off.
  const [basketSnapshot, setBasketSnapshot] = useState<Set<string> | null>(null);
  // The codes either half holds a positive quantity for right now — what a fresh snapshot is taken from.
  function basketCodes() {
    const positive = (basket: Record<string, string>) => Object.entries(basket).filter(([, v]) => (Number(v) || 0) > 0).map(([code]) => code);
    return new Set([...positive(qtyByHalf.order), ...positive(qtyByHalf.pick)]);
  }
  // TURNING IT ON RESTORES EVERY CUT ROW (owner, 2026-09-03 — "just show what's in my basket"). Load basket already overrides the
  // search steps and the other presets (see `filtered`), which left cuts as the one thing that could still hide a row the basket
  // holds a quantity for — and a cut is exactly what an operator racks up while working a long list DOWN to the rows they then
  // filled. Coming back to check the basket and finding part of it missing, with no hint that a cut made half an hour ago is the
  // reason, is the one way this preset can lie about what's about to be sent. Cuts are a view state and Reset already throws them
  // away wholesale, so there is nothing here worth preserving over an honest list.
  // Only ON does this: turning the preset back OFF has nothing to restore, and re-cutting rows while the basket view is up is a
  // normal thing to do (it's how you work down what you've filled), so those cuts survive until the next Load basket or Reset.
  function toggleOrdersOnly() {
    const next = !ordersOnly;
    setOrdersOnly(next);
    setBasketSnapshot(next ? basketCodes() : null);
    setWinnersOnly(false); setPotentialOnly(false); setSimmerOnly(false); setRankedOnly(false);
    if (next) setCut(new Set());
    deselectAll();
  }

  // RATE MEMORY, PER VIEW — the rate strip's lit button is remembered against the view it was applied to, so filling Winners at 2
  // months and Potential at 1/2 and then flicking between the two shows each list's own rate still lit (owner, 2026-08-20).
  //
  // It used to be a single value wiped on every preset switch, for a good reason: a fill is computed against whatever rows were ON
  // SCREEN when it ran (applyCoverage below), so a rate left lit after the visible set changed underneath it read as "still
  // applied" when it wasn't. Keying it by view solves that same problem more precisely — the highlight now only shows on the list
  // it was actually applied to — while keeping the answer to "what did I fill this one at?" instead of throwing it away.
  //
  // Search steps deliberately get no slot of their own: they're freeform and unbounded, so they fold into whichever preset (or the
  // unfiltered list) is governing at the time. A rate re-tap is still the clear gesture, and still clears only the current view.
  const [coverageByView, setCoverageByView] = useState<Record<ViewKey, number | null>>(NO_COVERAGE);
  const viewKey: ViewKey = winnersOnly ? 'winners' : potentialOnly ? 'potential' : simmerOnly ? 'simmer' : rankedOnly ? 'ranked' : ordersOnly ? 'basket' : 'all';
  const coverageMonths = coverageByView[viewKey];
  const anyCoverage = useMemo(() => Object.values(coverageByView).some((m) => m !== null), [coverageByView]);
  function setCoverageForView(months: number | null) {
    setCoverageByView((prev) => ({ ...prev, [viewKey]: months }));
  }
  // PICK KEEP — how many units a rate fill leaves on the local shelf before counting the rest against the Amazon order (see
  // PICK_KEEP_OPTIONS above and applyCoverage below). ONE setting for the whole screen, not per-view like the rate: it's a
  // standing stock policy ("always keep 1 back for Shopify"), not a property of the list you happen to be looking at. Always a
  // number — 0 keeps nothing back, there is no off state (see the constant). Any change refills the lit rate on the spot
  // (onPickKeep below). Deliberately NOT cleared by Reset — Reset is a VIEW reset, and this isn't a view filter.
  const [pickKeep, setPickKeep] = useState<number>(PICK_KEEP_DEFAULT);

  // The row currently focused in an Order or Pick box is EXEMPT from the Orders-only filter below, regardless of what it currently reads —
  // otherwise backspacing a value down through 0 on the way to clearing it yanks the row (and the input you're typing into) out of
  // the list mid-edit, since the filter re-evaluates on every keystroke (owner, 2026-08-11 — "won't let me backspace to clear").
  const [focusedOrderCode, setFocusedOrderCode] = useState<string | null>(null);

  // Sort state is declared up here, before onReset, because onReset reads and resets it. Declaring it below the function that uses
  // it made the React Compiler treat `sortKey` as possibly reassigned and bail out of memoizing `sorted`.
  const [chosenSortKey, setSortKey] = useState<SortKey>(DEFAULT_SORT);
  const [chosenSortDir, setSortDir] = useState<'asc' | 'desc'>(DEFAULT_DIR[DEFAULT_SORT]);
  // The £3 price column exists in the Simmer view only, so a sort on it falls back to the default the moment Simmer goes off —
  // derived here rather than reset in each of the six ways out of Simmer. Everything below reads these two.
  const sortGone = chosenSortKey === 'warm_lift' && !simmerOnly;
  const sortKey: SortKey = sortGone ? DEFAULT_SORT : chosenSortKey;
  const sortDir: 'asc' | 'desc' = sortGone ? DEFAULT_DIR[DEFAULT_SORT] : chosenSortDir;

  // MANUAL ORDER — an explicit row order, either set by a coverage-fill click (see applyCoverage below) or by picking the Order
  // column header. Both exist so the ranking is a SNAPSHOT taken at the moment of the click, not a live re-sort — editing a box
  // afterward would otherwise reorder the table out from under the operator's cursor mid-edit (owner, 2026-08-13: "confusing what
  // I'm working on"). Clicking any OTHER column header clears it — picking a different explicit sort overrides the snapshot on
  // purpose. Clicking the Order header again (to flip direction) retakes the snapshot from the current values.
  const [manualOrder, setManualOrder] = useState<string[] | null>(null);

  // Reset — clears every applied filter (and whatever's mid-typed in the box), restores every cut row, drops the selection, and
  // clears the sort/highlight the coverage fill applied. Deliberately does NOT touch the Order scratchpad itself (owner,
  // 2026-08-11) — that's a separately-saved draft (DRAFT_KEY) an operator can build up over several sittings, and Reset is a view
  // reset, not a "start the order over" action. Re-tapping an active rate button clears just the boxes it filled for the CURRENT
  // view (applyCoverage below); emptying the basket outright is Clear basket (clearBasket below), which is its own deliberate,
  // confirmed action for exactly that reason.
  function onReset() {
    setIncludes([]); setExcludes([]); setIncludeInput(''); setExcludeInput(''); setSeasonFilter(null);
    setWinnersOnly(false); setPotentialOnly(false); setSimmerOnly(false); setRankedOnly(false); setOrdersOnly(false);
    setListing('on');
    setBasketSnapshot(null);
    setCut(new Set()); deselectAll();
    // Back into the Can't get cut if it was switched off — the screen as you arrived.
    setSupplyOn(true);
    setCoverageByView(NO_COVERAGE);
    setManualOrder(null);
    // Reset drops the snapshot outright rather than re-taking it (clearManualOrder) — it's tearing down the very view the
    // snapshot describes. That leaves an Order/Pick column sort with nothing to sort by, so the sort goes home to the default
    // column too; anything else is a header still lit over rows it isn't ordering.
    if (isQtySort(sortKey)) { setSortKey(DEFAULT_SORT); setSortDir(DEFAULT_DIR[DEFAULT_SORT]); }
    setConfirmingOrder(false); setConfirmingClear(false); setOrderError(null); setOrderedBump({});
    includeInputRef.current?.focus();
  }

  const filtered = useMemo(() => {
    // Orders Only stands alone against the FULL row set — see its declaration above for why: it must not miss a row that has an
    // order just because search/Winners/Potential would otherwise have excluded it.
    // basketSnapshot is the membership list (see toggleOrdersOnly) — a fixed set, so typing in a box never adds or removes
    // a row. The focused row stays exempt as a belt-and-braces guard, and the live test is the fallback if the filter is somehow
    // on with no snapshot taken.
    if (ordersOnly) {
      return allRows.filter((r) => r.code === focusedOrderCode
        || (inSupplier(r) && (basketSnapshot
          ? basketSnapshot.has(r.code)
          : (Number(qtyByHalf.order[r.code]) || 0) > 0 || (Number(qtyByHalf.pick[r.code]) || 0) > 0)));
    }
    // Everything else narrows the working set: every SKU less what Can't get hides (baseRows, above).
    const incTerms = includes.map((t) => t.toLowerCase());
    const excTerms = excludes.map((t) => t.toLowerCase());
    const narrow = (list: AmazonOrderRow[]) => {
      let o = seasonFilter ? list.filter((r) => inSeason(r, seasonFilter)) : list;
      if (incTerms.length > 0 || excTerms.length > 0) o = o.filter((r) => matchesSearch(haystack(r), incTerms, excTerms));
      return o;
    };
    // The listing switch picks the sets (see the header). Unlisted rows never come under Hot / Warm / Simmer, which are tests of
    // Amazon sales these rows don't have.
    let out = listing === 'off' ? [] : narrow(baseRows);
    const unlisted = listing !== 'on' && !winnersOnly && !potentialOnly && !simmerOnly && !rankedOnly ? narrow(offBaseRows) : [];
    if (winnersOnly) out = out.filter((r) => isHot(r, hotBar, warmMin));
    // Warm carries the 6-month recent-sale guard (owner, 2026-08-20) inside isWarm — unit_profit is STICKY (see isRecentlySold).
    if (potentialOnly) out = out.filter((r) => isWarm(r, hotBar, warmMin));
    // Simmer reads FBA Total live from the server, so a size leaves the list once the refresh after Confirm Basket counts its unit.
    if (simmerOnly) out = out.filter((r) => isSimmer(r, hotBar, warmMin));
    // Ranked: best rank first — it has no sales to sort by, which is the point.
    if (rankedOnly) out = out.filter((r) => isRanked(r, rankSolid)).sort((a, b) => (a.amz_rank ?? 0) - (b.amz_rank ?? 0));
    return unlisted.length > 0 ? [...out, ...unlisted] : out;
  }, [allRows, inSupplier, baseRows, offBaseRows, listing, seasonFilter, includes, excludes, winnersOnly, potentialOnly, simmerOnly, rankedOnly, ordersOnly, qtyByHalf, basketSnapshot, focusedOrderCode, hotBar, warmMin, rankSolid]);

  const filtering = includes.length > 0 || excludes.length > 0 || seasonFilter !== null || winnersOnly || potentialOnly || simmerOnly || rankedOnly || ordersOnly || listing !== 'on';


  // Order/Pick box value for a row, as a sortable number — empty/non-numeric reads as null, same "unknown isn't small" rule as
  // sortValue below. Not folded into sortValue itself since it isn't a row field — it's the client-only scratchpad. Read ONLY
  // when a snapshot is being taken (onSort), never from inside `sorted` — see byNormalSort for why that distinction is the whole
  // fix. Left as a useCallback so a comparator built in a memo could still name it as a dependency without the React Compiler
  // bailing out of that memo and everything derived from it.
  const qtyValue = useCallback((half: BasketHalf, code: string): number | null => {
    const raw = qtyByHalf[half][code];
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }, [qtyByHalf]);

  const onSort = (key: SortKey) => {
    if (key === 'order_qty' || key === 'pick_qty') {
      const half: BasketHalf = key === 'pick_qty' ? 'pick' : 'order';
      const newDir: 'asc' | 'desc' = key === sortKey ? (sortDir === 'asc' ? 'desc' : 'asc') : DEFAULT_DIR[key];
      const dirMul = newDir === 'asc' ? 1 : -1;
      // Empty/unset boxes count as 0 here (not "sorts last" — see sortValue's rule for every other column), so ascending genuinely
      // starts with the untouched rows rather than burying them after every non-empty box (owner, 2026-08-13).
      const snapshot = [...filtered].sort((a, b) => {
        const av = qtyValue(half, a.code) ?? 0;
        const bv = qtyValue(half, b.code) ?? 0;
        const d = av - bv;
        if (d === 0) return a.code.localeCompare(b.code);
        return d * dirMul;
      }).map((r) => r.code);
      setManualOrder(snapshot);
      setSortKey(key);
      setSortDir(newDir);
      return;
    }
    setManualOrder(null);
    // Both set from the EFFECTIVE sort (see sortGone), so a flip after a fallen-back sort flips what's on screen.
    if (key === sortKey) { setSortKey(key); setSortDir(sortDir === 'asc' ? 'desc' : 'asc'); }
    else { setSortKey(key); setSortDir(DEFAULT_DIR[key]); }
  };

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    const byNormalSort = (a: AmazonOrderRow, b: AmazonOrderRow) => {
      // order_qty / pick_qty NEVER sort live off the basket, here or anywhere (owner, 2026-09-23 — boxes re-ordering the table as
      // they were typed into). Every route into those sorts takes a `manualOrder` snapshot instead (onSort, applyCoverage,
      // clearManualOrder), for the reason on `manualOrder` itself: reading the basket from a comparator makes every keystroke a
      // re-sort of the row being edited. So this branch is only ever reached for a row the snapshot doesn't name — one filtered
      // in AFTER it was taken — and those append in a fixed, basket-independent order rather than joining the ranking.
      if (isQtySort(sortKey)) return a.code.localeCompare(b.code);
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      // Nulls always sort last, independent of direction.
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      const d = typeof av === 'string' ? av.localeCompare(bv as string) : av - (bv as number);
      if (d === 0) return a.code.localeCompare(b.code);
      return d * dir;
    };
    // RANKED keeps its best-rank-first order (set in `filtered`) until a column is clicked — its sizes have no sales to sort by.
    if (manualOrder === null && rankedOnly && chosenSortKey === DEFAULT_SORT) return listedFirst([...filtered]);
    if (manualOrder === null) return listedFirst([...filtered].sort(byNormalSort));
    // Manual order wins for any row it names (coverage-fill's just-computed rank); anything filtered in AFTER the fill (e.g. a
    // search term typed since) wasn't ranked, so it falls back to the normal sort and is appended after the ranked rows.
    const rank = new Map(manualOrder.map((code, i) => [code, i]));
    return listedFirst([...filtered].sort((a, b) => {
      const ra = rank.get(a.code);
      const rb = rank.get(b.code);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return byNormalSort(a, b);
    }));
  }, [filtered, sortKey, sortDir, manualOrder, rankedOnly, chosenSortKey]);

  // DROPPING THE SNAPSHOT while the Order or Pick column is the active sort would leave that sort with nothing to sort BY (it has
  // no row field behind it — see byNormalSort above), so the bulk basket edits that clear it re-snapshot the order on screen
  // instead of clearing it outright: the rows stay exactly where the operator left them, and a box edited afterwards doesn't
  // move its own row. On any other sort there's a real column to fall back to, so the snapshot just goes.
  const clearManualOrder = () => {
    setManualOrder(isQtySort(sortKey) ? sorted.map((r) => r.code) : null);
  };

  // Still NOT sent anywhere until the Order button is pressed (owner decision, 2026-08-07) — but now saved to THIS BROWSER (see
  // DRAFT_KEY above) so a reload or an accidental tab close doesn't lose it. Kept as free text rather than <input type="number">
  // so a half-typed value never gets silently clamped/rounded mid-entry.

  // LOAD the saved draft once on mount, before the autosave effect below is allowed to write anything (loadedDraftRef gates it) — see
  // the header comment for why: without the gate, autosave's own first run (still seeing the empty initial state) could schedule a
  // write that clobbers a just-loaded draft before this effect's setState has flushed.
  //
  // The rule disable below is deliberate, not an oversight. This is the one case set-state-in-effect carves out in practice: a
  // mount-only read of an external store (localStorage) that can't move into a lazy useState initializer, because this page is
  // server-rendered and localStorage doesn't exist on the server — a lazy initializer would either throw during SSR or hydrate
  // with different values than the server produced. setQtyByHalf applies what was read, once, with [] deps, so there's no
  // re-render cascade for the rule to protect against. (The Date.now() age check needs no disable: purity only fires on a clock
  // read during RENDER, and this one is inside an effect.)
  const loadedDraftRef = useRef(false);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw) as AmazonOrderDraft;
        if (draft.savedAt && Date.now() - draft.savedAt <= DRAFT_MAX_AGE_MS) {
          setQtyByHalf({ order: draft.orderQty ?? {}, pick: draft.pickQty ?? {} });
        } else {
          localStorage.removeItem(DRAFT_KEY);
        }
      }
    } catch {
      localStorage.removeItem(DRAFT_KEY);
    }
    loadedDraftRef.current = true;
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // FILE MADE — styles whose upload file was downloaded this session. Read once on mount for the same SSR reason as the draft above.
  const [fileMade, setFileMade] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const raw = sessionStorage.getItem(FILE_MADE_KEY);
      if (raw) setFileMade(new Set(JSON.parse(raw) as string[]));
    } catch { /* unreadable or blocked storage — start empty */ }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const markFileMade = useCallback((groupid: string) => {
    setFileMade((prev) => {
      const next = new Set(prev).add(groupid);
      try { sessionStorage.setItem(FILE_MADE_KEY, JSON.stringify([...next])); } catch { /* reminder only — fine to lose */ }
      return next;
    });
  }, []);

  // AUTOSAVE — debounced 500ms after the last edit. Writing nothing (empty) clears any existing saved draft instead of persisting
  // an empty one, so Reset (which empties it) and simply deleting every typed number both tidy up storage.
  const draftSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!loadedDraftRef.current) return; // don't run before the load effect above has had its state update applied
    if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current);
    draftSaveTimer.current = setTimeout(() => {
      // Both baskets are saved together, and it takes BOTH being empty to clear the draft — otherwise emptying Order would throw
      // away a Pick basket that's still got numbers in it.
      if (Object.keys(qtyByHalf.order).length === 0 && Object.keys(qtyByHalf.pick).length === 0) {
        localStorage.removeItem(DRAFT_KEY);
        return;
      }
      const savedAt = Date.now();
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ orderQty: qtyByHalf.order, pickQty: qtyByHalf.pick, savedAt } satisfies AmazonOrderDraft),
      );
    }, 500);
    return () => { if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current); };
  }, [qtyByHalf]);

  // SEND — turns the scratchpad into real rows. BOTH SCRATCHPADS, in one press (owner, 2026-09-03: "confirm the picks at the same
  // time"). One rate click has filled both baskets since 2026-08-28 — the shortfall is worked out once and split, pick 2 + order 3
  // for a shortfall of 5 — so the two halves are one plan, sent by one press.
  // These are the only two DB writes on this screen:
  //   order   /order-status-add    one un-placed orderstatus row per unit, ordertype 3 (Amazon) — the same route Order Status's own
  //                                "add a line" uses.
  //   pick    /amz-pick-allocate   flags that many free shelf rows allocated='amz', which is what puts them on /pick's Amazon tab to
  //                                be gathered onto the C3-Amazon shelf.
  // Both loop one SKU per call (owner, 2026-09-02 — "do it the same as the order ... just so we know what works and not"), so a SKU
  // that fails leaves its own box filled while the rest go through — and with both halves in one run that stays true per half, so a
  // failed order line never takes its own row's pick down with it. Targets EVERY row with a positive value,
  // not just what's currently visible — a value typed before a filter/cut shouldn't silently vanish from the submission just because
  // it scrolled out of view. Birkenstock is excluded by construction (isBirkenstock) even if a value somehow ended up in its box.
  // A loss-making SKU (isLoss) is NOT blocked here — the operator can still type a manual number and send it; only the Rate Order
  // auto-fill (applyCoverage, below) skips loss-makers on its own (owner, 2026-08-11).
  const rowByCode = useMemo(() => new Map(allRows.map((r) => [r.code, r])), [allRows]);

  // SUPPLIER BAR's list — every supplier with a row on the screen (listed or not), with what the picker shows beside each name:
  // SKUs on Amazon, 30-day Amazon units (the sort), its order history (server supplier_orders) and what the basket holds for it.
  const supplierChoices = useMemo<SupplierChoice[]>(() => {
    const orders = new Map((data?.supplier_orders ?? []).map((o) => [supplierKey(o.supplier), o]));
    const by = new Map<string, SupplierChoice>();
    const entry = (r: AmazonOrderRow) => {
      const k = supplierKey(r.supplier);
      if (!k) return null;
      let c = by.get(k);
      if (!c) { c = { supplier: (r.supplier || '').trim(), skus: 0, sold30: 0, basketUnits: 0, orders: orders.get(k) ?? null }; by.set(k, c); }
      return c;
    };
    for (const r of rows) { const c = entry(r); if (c) { c.skus += 1; c.sold30 += r.units_30d; } }
    for (const r of offRows) entry(r);
    for (const half of ['order', 'pick'] as const) {
      for (const [code, v] of Object.entries(qtyByHalf[half])) {
        const n = Number(v) || 0;
        const r = n > 0 ? rowByCode.get(code) : undefined;
        const c = r ? by.get(supplierKey(r.supplier)) : undefined;
        if (c) c.basketUnits += n;
      }
    }
    return [...by.values()].sort((a, b) => (b.sold30 - a.sold30) || (b.skus - a.skus) || a.supplier.localeCompare(b.supplier));
  }, [data, rows, offRows, qtyByHalf, rowByCode]);
  const supplierTotals = useMemo(() => ({
    skus: rows.length,
    sold30: supplierChoices.reduce((n, c) => n + c.sold30, 0),
    basketUnits: supplierChoices.reduce((n, c) => n + c.basketUnits, 0),
    toPlace: toPlace?.units ?? 0,
    toPlaceOldestDays: toPlace?.oldest_days ?? null,
    onOrder: onOrder?.units ?? 0,
  }), [rows, supplierChoices, toPlace, onOrder]);

  // Choosing a supplier rewrites only ?supplier= (q / from / back stay). A view change like a preset: the basket is untouched, the
  // selection goes (it may be rows that just left), and the lit rate goes dark — a fill is a fact about the list it ran on, and
  // that list has just changed under it (the boxes it filled keep their numbers).
  function chooseSupplier(next: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set('supplier', next); else params.delete('supplier');
    const qs = params.toString();
    router.replace('/amazon-order' + (qs ? '?' + qs : ''), { scroll: false });
    deselectAll();
    setCoverageByView(NO_COVERAGE);
    clearManualOrder();
  }
  // A search that comes up empty under one supplier but would find rows under another — the empty state offers All suppliers
  // rather than leaving "Nothing found" to read as "no such style".
  const foundElsewhere = useMemo(() => {
    if (supplier === null || (includes.length === 0 && excludes.length === 0 && seasonFilter === null)) return false;
    const others = [...rows, ...offRows].filter((r) => !inSupplier(r) && inSeason(r, seasonFilter));
    return hasSearchMatch(others, includes, excludes);
  }, [supplier, includes, excludes, seasonFilter, rows, offRows, inSupplier]);
  // One half's worth of sendable rows. A function of the half so the same rules produce both — the only rule that differs between
  // them is the supplier requirement, which is order-only.
  const targetsFor = useCallback((half: BasketHalf) => {
    const out: BasketTarget[] = [];
    for (const [code, raw] of Object.entries(qtyByHalf[half])) {
      const n = Math.floor(Number(raw));
      const row = rowByCode.get(code);
      if (!row || !Number.isFinite(n) || n <= 0) continue;
      // Birkenstock is out of both halves — it never goes to Amazon (owner, 2026-08-28). A supplier is an ORDER-only requirement:
      // that's who the line gets placed against, and a pick has nobody to place it with.
      if (isBirkenstock(row)) continue;
      if (half === 'order' && !row.supplier) continue;
      out.push({ half, code, qty: n, supplier: row.supplier ?? '' });
    }
    return out;
  }, [qtyByHalf, rowByCode]);
  // BOTH halves, in send order: everything to buy in, then everything to pick. This is what the button actually writes — see
  // submitBasket. Order first so the slower, purely-additive write goes before the one that commits physical stock; if a run is
  // interrupted, un-placed order lines are editable in Order Status while an allocation has to be undone on /pick.
  const orderTargets = useMemo(() => targetsFor('order'), [targetsFor]);
  const pickTargets = useMemo(() => targetsFor('pick'), [targetsFor]);
  const sendTargets = useMemo(() => [...orderTargets, ...pickTargets], [orderTargets, pickTargets]);
  const orderUnits = useMemo(() => orderTargets.reduce((sum, t) => sum + t.qty, 0), [orderTargets]);
  const pickUnits = useMemo(() => pickTargets.reduce((sum, t) => sum + t.qty, 0), [pickTargets]);

  const [confirmingOrder, setConfirmingOrder] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [orderProgress, setOrderProgress] = useState<{ done: number; total: number } | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  // A non-error outcome worth saying out loud — currently only Pick's "the shelf couldn't supply all of it" (see submitBasket).
  // Kept apart from orderError so a partial pick doesn't read as a failure.
  const [sendNote, setSendNote] = useState<string | null>(null);
  // Session-only running total of what's just been queued per SKU, added on top of fba_total for display — an immediate "yes it
  // went in" signal while submitBasket's refresh() (below) is still in flight. fba_total itself now counts not-yet-arrived Amazon
  // orderstatus lines server-side (owner, 2026-08-13 — "otherwise we may double order"), so once that refresh lands the real
  // number already includes what was just queued and the bump is cleared to avoid double-counting on screen.
  const [orderedBump, setOrderedBump] = useState<Record<string, number>>({});

  async function submitBasket() {
    setConfirmingOrder(false);
    if (sendTargets.length === 0) return;
    setOrdering(true); setOrderError(null); setSendNote(null);
    setOrderProgress({ done: 0, total: sendTargets.length });
    let queued = 0;
    // Failures are labelled by half when both are in flight — "AB123 (pick)" — since the same SKU can legitimately sit in both
    // baskets and a bare code wouldn't say which of the two writes went wrong.
    const bothHalves = orderTargets.length > 0 && pickTargets.length > 0;
    const failed: string[] = [];
    // PICK ONLY: SKUs the shelf couldn't fully supply. NOT a failure — the mobile app and orderSync phase E take the same free rows,
    // so the stock figure this screen filled from is always a little old. Reported as a note so the operator can see which SKUs went
    // out light rather than assuming the whole basket landed.
    const shortfalls: string[] = [];
    // Styles carrying a "Can't get it" mark (live or lapsed) that just had an ORDER line land — cleared after the loop, as on Shopify
    // Order: a style you've just ordered is plainly one you can get. A pick says nothing about the supplier, so it never clears one.
    const orderedFlagged = new Set<string>(); // sizes carrying a mark (live or lapsed) that just had an order land — released after the send
    for (let i = 0; i < sendTargets.length; i++) {
      const { half, code, qty, supplier } = sendTargets[i];
      const label = bothHalves ? `${code} (${half})` : code;

      // The two writes return different shapes, so each branch reduces to the same three answers: did it land, how many units to
      // show as just-committed, and (pick only) how many the shelf couldn't supply.
      let landed = false;
      let committed = qty;
      let unauthorized = false;
      if (half === 'pick') {
        const res = await allocateAmazonPick(code, qty);
        if (res.success && res.data) {
          landed = true;
          // `allocated` is what THIS call flagged — a repeat send of a SKU already pending allocates 0, and the bump should say 0
          // rather than re-claiming units that were already committed.
          committed = res.data.allocated;
          if (res.data.short > 0) shortfalls.push(`${code} (${res.data.short} short)`);
        } else unauthorized = res.return_code === 'UNAUTHORIZED';
      } else {
        const res = await addOrderLine(supplier, code, qty, 3);
        if (res.success) {
          landed = true;
          const row = rowByCode.get(code);
          if (row && row.no_supply_since) orderedFlagged.add(row.code);
        } else unauthorized = res.return_code === 'UNAUTHORIZED';
      }

      if (unauthorized) { setOrdering(false); setOrderProgress(null); logout(); return; }

      if (landed) {
        queued++;
        // Clears the box in the half it was sent from.
        setQtyByHalf((prev) => {
          const next = { ...prev[half] };
          delete next[code];
          return { ...prev, [half]: next };
        });
        if (committed > 0) setOrderedBump((prev) => ({ ...prev, [code]: (prev[code] || 0) + committed }));
      } else {
        failed.push(label);
      }
      setOrderProgress({ done: i + 1, total: sendTargets.length });
    }
    setOrderProgress(null); setOrdering(false);
    // Best effort — the orders are what matter; a note that fails to clear just stays until the next time.
    if (orderedFlagged.size > 0) await clearNoSupply([], [...orderedFlagged]);
    if (failed.length > 0) setOrderError(`${failed.length} failed: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}`);
    if (shortfalls.length > 0) {
      setSendNote(`Shelf came up short on ${shortfalls.length} SKU${shortfalls.length === 1 ? '' : 's'}: ${shortfalls.slice(0, 5).join(', ')}${shortfalls.length > 5 ? '…' : ''}`);
    }
    // Re-fetch so fba_total picks up what was just committed — it counts not-yet-arrived orderstatus rows AND pending picks
    // (pick_pending) server-side, so once the refresh lands the real number already includes it and the client-only orderedBump,
    // which was only ever a stand-in for this round trip, is dropped to avoid double-counting on screen.
    if (queued > 0) {
      await refresh();
      setOrderedBump({});
    }
  }

  // CUT — a view-only hide, same idea as /inventory's Cut: the row stays in the DB and in `rows`, it just drops off screen until
  // Reset brings it back. Applied last, after search + sort, so cutting never fights with either. Declared HERE, ahead of
  // applyCoverage below, because that reads `visible` — the React Compiler can't preserve a memo that's consumed above its own
  // declaration (it assumes the value may still be mutated), and the bail-out cascades into the on-screen basket counts and cursorKeys.
  const [cut, setCut] = useState<Set<string>>(new Set());
  const visible = useMemo(() => sorted.filter((r) => !cut.has(r.code)), [sorted, cut]);

  // COVERAGE FILL — the 0.5/1/2/3 month buttons. units_30d is already a fixed-window monthly rate (amzfeed.amzsold — see the route
  // header), so demand for N months is simply units_30d * N. What we'd actually need to ORDER is that demand minus fba_total (live
  // + inbound — stock already at or on its way to Amazon), and then minus whatever local stock the PICK KEEP rate frees up (see
  // pickKeep above: local_stock above the keep rate is stock we already own, so it covers the shortfall instead of the supplier
  // doing it). With no keep rate set, local_stock is ignored entirely, as it was before 2026-08-28 — it doesn't satisfy Amazon
  // demand until picked. A SKU with nothing to order (already covered, or a loss-maker — isLoss, below) is left OUT of the fill entirely rather
  // than written as 0 — its box is simply left out of the fill. Fills every row CURRENTLY ON SCREEN (`visible`: after search +
  // Winners/Potential + cut), so filtering down first and then clicking a button targets exactly that working set — but ONLY those
  // rows: everything else already in the scratchpad (built up under a DIFFERENT filter view — e.g. a Potential fill, then flipping
  // to Winners and filling again) is left alone (owner, 2026-08-20 — "they should both exist"), so two different filter passes at
  // two different rates can build one combined order. Clicking the ALREADY-ACTIVE rate button is the clear gesture — it toggles
  // off, wiping just the currently-visible rows' boxes (not the whole scratchpad) back to empty. Clicking a DIFFERENT rate
  // recomputes only the visible rows, so a rate click always reflects one clean calculation for THIS view rather than layering
  // onto whatever was already typed or filled for these same rows before (owner, 2026-08-13). Also sets `manualOrder` to the
  // just-filled rows ranked biggest-need-first, so the table sorts to show what was just added without the operator having to
  // click the Order column (which isn't even a sortable header) — see the `sorted` memo above.
  function applyCoverage(months: number) {
    clearSelection();
    // Listed rows only — an unlisted row's boxes are typed by hand, so a rate re-tap must not wipe them (see fillCoverage).
    const visibleCodes = new Set(visible.filter((r) => r.on_amazon).map((r) => r.code));
    if (coverageMonths === months) {
      // A re-tap clears BOTH halves for these rows, because a fill wrote both (see fillCoverage).
      setCoverageForView(null);
      setQtyByHalf((prev) => {
        const strip = (basket: Record<string, string>) => {
          const next = { ...basket };
          for (const code of visibleCodes) delete next[code];
          return next;
        };
        return { order: strip(prev.order), pick: strip(prev.pick) };
      });
      // A rate re-tap is a bulk basket edit, so Load basket's snapshot moves with it — the rows just emptied drop out rather than
      // sitting there with blank boxes.
      if (ordersOnly) setBasketSnapshot((prev) => new Set([...(prev ?? [])].filter((c) => !visibleCodes.has(c))));
      clearManualOrder();
      return;
    }
    fillCoverage(months, pickKeep);
  }

  // The fill itself, split out of applyCoverage so a PICK KEEP change can re-run it against the lit rate without the operator
  // having to toggle the rate off and on again (owner, 2026-08-28). Takes both inputs as arguments rather than reading state,
  // because onPickKeep calls it in the same tick as its own setPickKeep — the state variable would still hold the OLD keep rate.
  //
  // ONE CLICK FILLS BOTH BASKETS (owner, 2026-08-28 — "when doing an order it should auto run the pick for it as well"). The two
  // numbers are two halves of the same answer, not two separate jobs: the shortfall is computed once per row, Pick takes as much
  // of it as the local shelf can cover, and Order buys what's left. Working them out separately would mean clicking the same rate
  // twice and hoping the keep rate hadn't moved in between — and a pick that doesn't match the order it was derived from is worse
  // than no pick at all, because the two would silently double-cover the same units.
  function fillCoverage(months: number, keep: number) {
    // NOT ON AMAZON rows are out of the fill and out of its clear: with no Amazon sales there is no demand to work a shortfall from,
    // so a fill would only write nothing over what the operator typed. Their Order and Pick are manual (owner, 2026-10-16).
    const listed = visible.filter((r) => r.on_amazon);
    const visibleCodes = new Set(listed.map((r) => r.code));
    // Birkenstock is excluded from both halves: it never goes to Amazon at all (owner, 2026-08-28), so there is nothing to buy
    // for it here and nothing to send it either. A loss-making SKU (isLoss) is skipped the same way — no point buying more of
    // something that lost money last time it sold, and no point shipping the shelf's copy to Amazon to lose money on it there.
    const filled: Record<BasketHalf, { code: string; qty: number }[]> = { order: [], pick: [] };
    // Each filled row's whole shortfall (pick + order) — what the table is ranked by afterwards.
    const need: { code: string; qty: number }[] = [];
    for (const r of listed) {
      if (isLoss(r) || isBirkenstock(r)) continue;
      const demand = r.units_30d * months;
      // What Amazon is short by, before any local stock is considered — the single number both halves come out of.
      const shortfall = Math.max(0, Math.ceil(demand - r.fba_total));
      // PICK KEEP — anything on the local shelf ABOVE the keep rate is stock we already own and can send to Amazon (owner,
      // 2026-08-28). A keep of 0 holds nothing back, so the whole local shelf counts.
      const available = Math.max(0, r.local_stock - keep);
      const pick = Math.min(shortfall, available);
      // CAN'T GET (owner, 2026-09-27): the supplier has none, so what the shelf can't cover is left unbought rather than put in Order —
      // the pick is unaffected, that stock is ours. Only a LIVE mark; a lapsed one is back to normal.
      const order = r.no_supply ? 0 : shortfall - pick; // pick <= shortfall by construction, so this can't go negative
      // A row with nothing to do on a given side is left OUT of that side rather than written as a 0.
      if (pick > 0) filled.pick.push({ code: r.code, qty: pick });
      if (order > 0) filled.order.push({ code: r.code, qty: order });
      if (pick + order > 0) need.push({ code: r.code, qty: pick + order });
    }
    setQtyByHalf((prev) => {
      const refill = (basket: Record<string, string>, rows: { code: string; qty: number }[]) => {
        const next = { ...basket };
        for (const code of visibleCodes) delete next[code]; // drop this view's old values before refilling
        rows.forEach(({ code, qty }) => { next[code] = String(qty); });
        return next;
      };
      return { order: refill(prev.order, filled.order), pick: refill(prev.pick, filled.pick) };
    });
    setCoverageForView(months);
    // Load basket follows the fill: the visible rows this rate left empty in BOTH halves (Birkenstock, loss-makers, nothing to do)
    // leave the snapshot, the rows it filled in either half join it.
    if (ordersOnly) {
      setBasketSnapshot((prev) => {
        const nextSet = new Set([...(prev ?? [])].filter((c) => !visibleCodes.has(c)));
        need.forEach(({ code }) => nextSet.add(code));
        return nextSet;
      });
    }
    // Ranked by the whole shortfall, biggest first — pick and order together are what the row needs.
    setManualOrder(
      [...need].sort((a, b) => (b.qty - a.qty) || a.code.localeCompare(b.code)).map((f) => f.code),
    );
  }

  // PICK KEEP change — the dropdown hands over the chosen keep rate. If a rate is currently lit for THIS view the fill is
  // recomputed on the spot, so the Basket always reflects the keep rate on screen (owner, 2026-08-28). Only the current view is
  // refilled, exactly as a rate click is: a fill built under a different preset was computed against rows that aren't on screen
  // now, and silently rewriting it from here would change numbers the operator can't see.
  function onPickKeep(next: number) {
    setPickKeep(next);
    clearSelection();
    if (coverageMonths !== null) fillCoverage(coverageMonths, next);
  }

  // Single-row X. Like the bulk Cut, it finishes with nothing selected (owner, 2026-08-27) — whether the X landed on the blue row
  // or on a different one, leaving a highlight behind after a cut invites the next Enter to act on a row the operator has moved on
  // from.
  function onCut(code: string) {
    setCut((prev) => {
      const next = new Set(prev);
      next.add(code);
      return next;
    });
    deselectAll();
  }

  // PRICE — the detail row's Set (PriceControl). queuedByCode holds what was set this visit, so the box and its "waiting to upload"
  // line are right at once without reloading ~520 rows; the server's queued_price says the same after the next load. The note names
  // this screen in the audit log so a change can be traced back to where it was made.
  const [queuedByCode, setQueuedByCode] = useState<Record<string, number>>({});
  // Set this visit and refused by Amazon (true) / sent (false) — overrides the server's queued_price until the next load.
  const [notSentByCode, setNotSentByCode] = useState<Record<string, boolean>>({});
  async function onSetPrice(code: string, price: number): Promise<{ error: string | null; aboveRrp: boolean; notSent?: string | null }> {
    const res = await applyAmzPrice(code, price, 'Amazon Order');
    if (res.return_code === 'UNAUTHORIZED') { logout(); return { error: 'Session expired', aboveRrp: false }; }
    if (!res.success || !res.data) return { error: res.error || 'Couldn’t set the price', aboveRrp: false };
    const set = res.data.new_price;
    setQueuedByCode((prev) => ({ ...prev, [code]: set }));
    const amazon = res.data.amazon;
    setNotSentByCode((prev) => ({ ...prev, [code]: !!amazon && !amazon.sent }));
    return { error: null, aboveRrp: res.data.warnings.includes('ABOVE_RRP'), notSent: amazon && !amazon.sent ? (amazon.message || 'unknown error') : null };
  }

  // CAN'T GET — the two writes, for the row-1 button (the selected sizes) and the detail row (SupplyControl, one size). Each reloads
  // the list and hands back an error message, or null. Marking EMPTIES those sizes' ORDER boxes — a buy against a size you've just said
  // you can't get is an order Confirm Basket would otherwise still send. Pick is left alone: that stock is on our shelf.
  async function onPark(markCodes: string[]): Promise<string | null> {
    const res = await setNoSupplySizes(markCodes);
    if (res.return_code === 'UNAUTHORIZED') { logout(); return 'Session expired'; }
    if (!res.success) return res.error || 'Couldn’t mark it';
    const codes = new Set(markCodes);
    setQtyByHalf((prev) => {
      if (!Object.keys(prev.order).some((c) => codes.has(c))) return prev;
      const order = { ...prev.order };
      codes.forEach((c) => { delete order[c]; });
      return { ...prev, order };
    });
    await refresh();
    return null;
  }
  async function onClearSupply(codes: string[]): Promise<string | null> {
    const res = await clearNoSupply([], codes);
    if (res.return_code === 'UNAUTHORIZED') { logout(); return 'Session expired'; }
    if (!res.success) return res.error || 'Couldn’t clear it';
    await refresh();
    return null;
  }

  // CLEAR BASKET — empties the whole scratchpad in one go, off-screen rows included, and (via the autosave effect above, which
  // removes the key rather than persisting an empty draft) the saved draft with it. Deliberately its OWN action rather than part
  // of Reset: Reset is a view reset and leaves the basket alone on purpose (owner, 2026-08-11 — the basket is a draft built up
  // over several sittings), and re-tapping an active rate only wipes the rows currently on screen. Neither could empty a basket
  // assembled across several different filter views, which is exactly what this is for. Wipes the record outright, so any stray
  // zeroes or half-typed values left lying around go too.
  const [confirmingClear, setConfirmingClear] = useState(false);
  function clearBasket() {
    setConfirmingClear(false);
    // BOTH halves — a rate fill writes the pair (fillCoverage), and this is the deliberate, confirmed "start again" action.
    setQtyByHalf({ order: {}, pick: {} });
    // The rate highlights and the fill-ranked sort all describe a basket that no longer exists — every view's.
    setCoverageByView(NO_COVERAGE);
    clearManualOrder();
    // Load basket would otherwise leave the operator staring at an empty list, since everything it was showing just went — drop
    // back to the unfiltered view rather than an empty one that reads like a bug.
    setOrdersOnly(false);
    setBasketSnapshot(null);
    deselectAll();
  }

  // ON SCREEN / TOTAL — the visible subset of each half, so the send button can show "18 of 24" when 6 of the half's 24 units are
  // filtered or cut away (owner, 2026-08-20 — the flat count alone didn't say whether the basket was all here or mostly hidden
  // elsewhere). The targets themselves deliberately reach off-screen — a value typed before a filter/cut shouldn't silently drop
  // out of the real submission — so this is display-only and must never gate what gets sent.
  const visibleCodeSet = useMemo(() => new Set(visible.map((r) => r.code)), [visible]);
  const orderOnScreen = useMemo(() => orderTargets.filter((t) => visibleCodeSet.has(t.code)), [orderTargets, visibleCodeSet]);
  // UNITS, not SKUs (owner, 2026-09-03). A SKU count answers "how many lines am I about to write", which nobody is asking at the
  // point of pressing the button — two SKUs of 6 each is a very different commitment from two SKUs of 1.
  const orderOnScreenUnits = useMemo(() => orderOnScreen.reduce((sum, t) => sum + t.qty, 0), [orderOnScreen]);
  const pickOnScreenUnits = useMemo(
    () => pickTargets.reduce((sum, t) => sum + (visibleCodeSet.has(t.code) ? t.qty : 0), 0),
    [pickTargets, visibleCodeSet],
  );

  // CLEAR ORDER / CLEAR PICK (owner, 2026-10-09) — empties ONE half for the rows on screen, off-screen rows untouched. Any box
  // with something in it counts, typed junk included, so the button can always tidy what it's showing.
  const halfOnScreen = useMemo(() => ({
    order: visible.some((r) => qtyByHalf.order[r.code]),
    pick: visible.some((r) => qtyByHalf.pick[r.code]),
  }), [visible, qtyByHalf]);
  function clearHalfOnScreen(half: BasketHalf) {
    const other: BasketHalf = half === 'order' ? 'pick' : 'order';
    clearSelection();
    setQtyByHalf((prev) => {
      const next = { ...prev[half] };
      for (const code of visibleCodeSet) delete next[code];
      return { ...prev, [half]: next };
    });
    // The lit rate described a fill of BOTH halves for this view; with one half gone it no longer does, so it goes out — and a
    // tap on it then refills both rather than clearing what's left.
    setCoverageForView(null);
    // A bulk basket edit, so Load basket's snapshot moves with it: a row on screen with nothing left in the other half drops out.
    if (ordersOnly) {
      setBasketSnapshot((prev) => new Set([...(prev ?? [])].filter(
        (c) => !visibleCodeSet.has(c) || (Number(qtyByHalf[other][c]) || 0) > 0,
      )));
    }
  }

  // BASKET COST — total spend of the ON-SCREEN portion of the ORDER half only (owner, 2026-08-20 — "the cost should only be for
  // what's on the screen"), so it is deliberately NOT the cost of everything the button will send. A pick spends nothing.
  // cost = skusummary.cost (CLAUDE.md: never skumap.cost) — some SKUs carry no numeric cost, so those units are flagged as unpriced rather than silently free.
  const basketCost = useMemo(() => {
    let total = 0;
    let unpriced = 0;
    for (const t of orderOnScreen) {
      const row = rowByCode.get(t.code);
      if (row?.cost === null || row?.cost === undefined) { unpriced += t.qty; continue; }
      total += t.qty * row.cost;
    }
    return { total, unpriced };
  }, [orderOnScreen, rowByCode]);

  // BOOST (owner, 2026-10-21) — see BOOST in the header and planBoost above. Warm only, listed SKUs only, Can't get on. Search,
  // season filter and cuts are all allowed (owner, 2026-12-01 — "allow boost on filtered lists"): it works on whatever Warm slice
  // is on screen, as 1 each does on Simmer.
  const boostReady = potentialOnly && listing === 'on' && supplyOn && !ordering;
  const boostWhyNot = !potentialOnly ? 'Boost works on Warm only' : !boostReady ? "Boost works on the On Amazon list with Can't get on" : undefined;
  const boostCandidates = useMemo(() => (boostReady ? visible.filter((r) => r.on_amazon) : NO_ROWS), [boostReady, visible]);
  const [boostOpen, setBoostOpen] = useState(false);
  const [boostSettings, setBoostSettings] = useState<BoostSettings>(BOOST_DEFAULTS);
  // The dialog opens on the settings last applied — a convenience only; the NUMBERS are never remembered (see the header).
  const basketSum = useMemo<BasketSum>(() => {
    const sum: BasketSum = { order: orderUnits, pick: pickUnits, cost: 0, unpriced: 0 };
    for (const t of orderTargets) {
      const cost = rowByCode.get(t.code)?.cost ?? null;
      if (cost === null) sum.unpriced += t.qty; else sum.cost += t.qty * cost;
    }
    return sum;
  }, [orderUnits, pickUnits, orderTargets, rowByCode]);

  // Writes a plan's lines into the boxes (an empty half is deleted, never written as 0). Nothing else is kept.
  function writeBoost(lines: BoostLine[]) {
    setQtyByHalf((prev) => {
      const order = { ...prev.order };
      const pick = { ...prev.pick };
      for (const l of lines) {
        if (l.after.order > 0) order[l.row.code] = String(l.after.order); else delete order[l.row.code];
        if (l.after.pick > 0) pick[l.row.code] = String(l.after.pick); else delete pick[l.row.code];
      }
      return { order, pick };
    });
  }
  function applyBoost(plan: BoostPlan, settings: BoostSettings) {
    writeBoost(plan.lines);
    setBoostSettings(settings);
    setBoostOpen(false);
    clearSelection();
  }
  const closeBoost = useCallback(() => setBoostOpen(false), []);

  // 1 EACH — Simmer's lever (see SIMMER in the header). Every Simmer size on screen gets one unit: Pick 1 when the shelf holds one above
  // Pick keep, else Order 1 (pick first, the fill's own split) — Can't get, or no supplier to place it with, leaves Order empty. It
  // rewrites both halves of those rows, as a rate fill does, so a second press is the same answer rather than a second unit. On screen
  // `visible` is already Simmer only, listed only; Birkenstock and losses can't be in it, but the guards are the fill's own and stay.
  const oneEachReady = simmerOnly && !ordering;
  function fillOneEach() {
    clearSelection();
    const rowsOnScreen = visible.filter((r) => r.on_amazon && !isBirkenstock(r) && !isLoss(r));
    const codes = new Set(rowsOnScreen.map((r) => r.code));
    const pick: string[] = [];
    const order: string[] = [];
    for (const r of rowsOnScreen) {
      if (r.local_stock - pickKeep >= 1) pick.push(r.code);
      else if (!r.no_supply && r.supplier) order.push(r.code);
    }
    setQtyByHalf((prev) => {
      const refill = (basket: Record<string, string>, ones: string[]) => {
        const next = { ...basket };
        for (const code of codes) delete next[code];
        ones.forEach((code) => { next[code] = '1'; });
        return next;
      };
      return { order: refill(prev.order, order), pick: refill(prev.pick, pick) };
    });
    // The lit rate described these rows' boxes; they've just been rewritten, so it goes out (as Reset order on screen does).
    setCoverageForView(null);
    if (ordersOnly) {
      setBasketSnapshot((prev) => new Set([...[...(prev ?? [])].filter((c) => !codes.has(c)), ...pick, ...order]));
    }
  }

  // Keyboard movement over the visible rows. Keys are the VISIBLE rows only, so a cut row can never be arrowed onto and every move
  // lands on something on screen.
  //
  // The hook's cursor no longer has a look of its own: every keyboard move WRITES THE SELECTION (onMove below), so the blue row is
  // both "where I am" and "what Cut/Enter will take". That's a deliberate departure from /inventory, which keeps the two apart —
  // there the cursor is a reading position and the selection is a batch, and they usefully disagree. Here the operator is walking
  // a list deciding what to drop, so a position that isn't the thing being acted on was just a second highlight to keep track of.
  //
  // A keyboard move REPLACES the selection with the single row moved to, which also re-anchors: arrowing to a row and then
  // Shift-clicking another extends from where the keyboard left off, the same way it would after a plain click.
  const cursorKeys = useMemo(() => visible.map((r) => r.code), [visible]);
  const cursor = useListCursor({
    keys: cursorKeys,
    // Off while the Boost dialog is open — Enter would otherwise cut the selected rows behind it.
    enabled: !loading && !error && !boostOpen,
    onMove: (code) => selectOnly(code),
    // Enter cuts what's blue — the whole selection, not one row. With a single highlight there's no longer a "current row" that
    // could differ from it, so the old single-row Enter would have been cutting an invisible subset of what the screen shows.
    onEnter: () => cutSelected(),
  });

  // DETAIL EXPAND — barcode/Amazon SKU/brand are looked up rarely, so they're not columns anymore (they were most of why the
  // table needed side-scrolling); the caret beside a SKU reveals them inline instead (owner request, 2026-08-13), with the style's
  // Can't get line. ONE row at a time since 2026-09-27 (see CLICK, SELECT, EXPAND in the header): opening another closes the first.
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  // Amazon rank answers, by code — see AmazonRankLookup. For the visit only, nothing stored.
  const [rankHits, setRankHits] = useState<Map<string, AmzBarcodeHit>>(() => new Map());
  // The Amazon price screen for one SKU, reached from either Profit figure. ?from= is this screen's own URL (its ?q/?from kept) so
  // the price screen's Back and Apply land back here — the basket survives (localStorage draft), the search steps don't.
  const selfHref = '/amazon-order' + (searchParams.toString() ? '?' + searchParams.toString() : '');
  const priceHref = (code: string) => `/amz/sku/${encodeURIComponent(code)}?from=${encodeURIComponent(selfHref)}`;
  function toggleExpanded(code: string) {
    setExpandedCode((prev) => (prev === code ? null : code));
  }

  // MULTI-SELECT for bulk cut — separate from the cursor above (see header comment). `anchorRef` is the last PLAIN click, which
  // Shift-click extends a range from; it deliberately does NOT move on a Shift or Ctrl/Cmd click, so several Shift-clicks in a row
  // keep adjusting the same range rather than re-anchoring each time.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchorRef = useRef<string | null>(null);
  // Select exactly this row and anchor on it — what a plain click does, and now what every keyboard move does too.
  function selectOnly(code: string) {
    setSelected(new Set([code]));
    anchorRef.current = code;
  }
  // Switching to a different filter (Winners/Potential/Load Order, or a search step added/removed) changes what's on screen out
  // from under the selection — the blue row could vanish from view, or land on a row the operator never chose. Rather than leave a
  // stale/invisible selection that Cut or Enter would still act on, moving filters clears it outright (owner, 2026-08-20).
  function deselectAll() {
    setSelected(new Set());
    anchorRef.current = null;
  }
  // AFTER A BULK BUTTON (owner, 2026-10-28 — "my mindset is elsewhere"): Boost, 1 each, the rates, Pick keep and the half clears
  // finish with nothing selected and no keyboard position, so a row clicked earlier can't sit blue waiting for the next Cut or
  // Enter. Buttons that ACT ON the selection (Cut, Can't get) don't call this.
  function clearSelection() {
    deselectAll();
    cursor.setCursor(null);
  }
  // THE WINDOWS RULES (owner, 2026-09-27 — see CLICK, SELECT, EXPAND in the header). Plain click = this row alone; Ctrl/Cmd =
  // add or remove it; Shift = the range from the anchor, replacing the selection; a plain click on a row already selected unselects
  // just that row. The keyboard position follows the click, so the next arrow key carries on from here — unless the click left
  // nothing selected, when it goes too (a cursor with nothing blue is invisible to the operator).
  function onRowClick(e: React.MouseEvent, code: string) {
    if (e.shiftKey && anchorRef.current) {
      const a = cursorKeys.indexOf(anchorRef.current);
      const b = cursorKeys.indexOf(code);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        setSelected(new Set(cursorKeys.slice(lo, hi + 1)));
      }
      cursor.setCursor(code);
      return;
    }
    let next: Set<string>;
    if (e.ctrlKey || e.metaKey || selected.has(code)) {
      // Ctrl toggles; a plain click on an already-selected row is the same "take this one out".
      next = new Set(selected);
      if (next.has(code)) next.delete(code); else next.add(code);
    } else {
      next = new Set([code]);
    }
    setSelected(next);
    if (next.size === 0) { cursor.setCursor(null); anchorRef.current = null; return; }
    anchorRef.current = code;
    cursor.setCursor(code);
  }
  // A cut row can't stay selected. There used to be an effect here stripping cut rows out of `selected`; it's gone (2026-09-27)
  // because both ways of cutting — the Cut button (cutSelected) and a row's own X (onCut) — already end with nothing selected, so
  // there is nothing left for it to strip.
  // Escape clears the cursor inside useListCursor. With one highlight that has to clear the selection too, or Escape would look
  // like it did nothing at all — the cursor has no separate mark left to remove. Watches the transition rather than the value, so
  // an empty selection at rest isn't constantly being re-set.
  const hadCursorRef = useRef(false);
  useEffect(() => {
    const has = cursor.cursorKey !== null;
    if (hadCursorRef.current && !has) setSelected(new Set());
    hadCursorRef.current = has;
  }, [cursor.cursorKey]);
  function cutSelected() {
    if (selected.size === 0) return;
    // A cut ends with NOTHING selected (owner, 2026-08-27) — the rows that were blue are gone, and re-selecting whatever closed up
    // into the gap risks the next Enter cutting a row the operator never chose. The keyboard position is kept, though: the cursor
    // moves to the first surviving row below the block just cut (or the last survivor if the block ran to the bottom), so the next
    // arrow key carries on from where they were rather than jumping back to the top of the list.
    const survivors = cursorKeys.filter((c) => !selected.has(c));
    const firstCutIndex = cursorKeys.findIndex((c) => selected.has(c));
    const landing = survivors.length === 0
      ? null
      : survivors[Math.min(Math.max(firstCutIndex, 0), survivors.length - 1)];
    setCut((prev) => {
      const next = new Set(prev);
      selected.forEach((c) => next.add(c));
      return next;
    });
    cursor.setCursor(landing);
    deselectAll();
  }

  // CUT 0 LOCAL (owner, 2026-10-09): one press cuts every row on screen with nothing on the shelf to pick — the rows whose Pick
  // box nothingToPick disables. A deliberate press, for working the picks, never automatic: a rate fill works over the rows on
  // screen, so a fill AFTER this press leaves their Order half alone, exactly as any other cut does. Reset brings them back.
  const noLocalCodes = useMemo(
    () => visible.filter((r) => nothingToPick(r, qtyByHalf.pick[r.code])).map((r) => r.code),
    [visible, qtyByHalf],
  );
  function cutNoLocal() {
    if (noLocalCodes.length === 0) return;
    setCut((prev) => new Set([...prev, ...noLocalCodes]));
    deselectAll();
  }

  // CAN'T GET FROM THE SELECTION (owner, 2026-09-27 — "am I not able to set Can't get from this screen?": the detail row alone was
  // too hidden). The button beside Cut acts on the selected SIZES — select the way you select for Cut (per size since 2026-11-13: "I
  // really meant we can't get that size"). If every one of them is already marked it offers Release instead, so the same button undoes
  // itself. Inline confirm, since marking hides sizes with no local stock from the screen.
  const selectedRows = useMemo(() => {
    const out: AmazonOrderRow[] = [];
    for (const code of selected) {
      const r = rowByCode.get(code);
      if (r) out.push(r);
    }
    return out;
  }, [selected, rowByCode]);
  const releasing = selectedRows.length > 0 && selectedRows.every((r) => r.no_supply);
  const [confirmingPark, setConfirmingPark] = useState(false);
  const [parkBusy, setParkBusy] = useState(false);
  const [parkError, setParkError] = useState<string | null>(null);
  async function submitPark() {
    setParkBusy(true); setParkError(null);
    const codes = selectedRows.map((r) => r.code);
    const err = releasing ? await onClearSupply(codes) : await onPark(codes);
    setParkBusy(false);
    if (err) { setParkError(err); return; }
    setConfirmingPark(false);
    cursor.setCursor(null);
    deselectAll();
  }

  // Order / Pick box: Up/Down walks rows and keeps focus in the SAME column (see the header comment for why this needs its own
  // handler rather than relying on useListCursor, which leaves focused inputs alone everywhere else). Keyed `${half}:${code}`.
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  function setInputRef(half: BasketHalf, code: string) {
    const key = `${half}:${code}`;
    return (el: HTMLInputElement | null) => {
      if (el) inputRefs.current.set(key, el); else inputRefs.current.delete(key);
    };
  }
  function onEditKeyDown(e: React.KeyboardEvent<HTMLInputElement>, half: BasketHalf, code: string) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const i = cursorKeys.indexOf(code);
    if (i < 0) return;
    const step = e.key === 'ArrowUp' ? -1 : 1;
    // Skips rows whose box in this column is disabled (Birkenstock; a Pick box with 0 local) — focus can't land on those, so
    // stopping there would strand the caret in the box being left.
    let nextI = i + step;
    while (nextI >= 0 && nextI < cursorKeys.length && inputRefs.current.get(`${half}:${cursorKeys[nextI]}`)?.disabled) nextI += step;
    if (nextI < 0 || nextI >= cursorKeys.length) return; // already at an end — leave the caret alone rather than eat the keystroke
    e.preventDefault();
    const nextCode = cursorKeys[nextI];
    // Moves the keyboard position only — typing never changes the selection (see CLICK, SELECT, EXPAND in the header). The row
    // being typed in is tinted by its own focus-within instead.
    cursor.setCursor(nextCode);
    const nextInput = inputRefs.current.get(`${half}:${nextCode}`);
    nextInput?.focus();
    nextInput?.select();
  }

  // ONE SCROLLBAR, NOT TWO — the table used to sit in its own bounded, scrollable box (max-h + overflow-auto) so the panel and
  // column headers stayed put while the rows moved. That worked, but it left two scroll contexts on one screen and the wheel did
  // different things depending on where the pointer happened to be sitting (owner, 2026-08-20 — "I keep scrolling in the wrong
  // place"). The page now has a single scrollbar, and the same two things stay put by sticking to the VIEWPORT instead: the panel
  // at the top, the column headers immediately under it.
  //
  // That second offset has to be the panel's LIVE height, not a constant: the panel grows and shrinks in normal use as search
  // chips wrap onto another line and as the send button gains its second line. A ResizeObserver keeps the number honest — hard
  // coding it would leave the headers either floating below the panel or tucked behind it, depending on the moment.
  const [panelHeight, setPanelHeight] = useState(0);
  const [headHeight, setHeadHeight] = useState(0);
  const panelRef = useMemo(() => measureHeight(setPanelHeight), []);
  const headRef = useMemo(() => measureHeight(setHeadHeight), []);

  // STICKY OFFSET — what a row has to clear to be fully visible: the panel plus the column-header row pinned under it. Every row
  // carries it as scroll-margin-top, because a browser scrolling a row into view knows nothing about position:sticky and will
  // happily park it underneath both. That's what made arrowing down lose the highlight behind the bar (owner, 2026-08-20).
  // useListCursor's header calls this out as the caller's job for exactly this reason: the hook can't know the height, the screen
  // can. The Basket input carries it too — Up/Down in a box moves focus to the next row's box (onEditKeyDown), and the browser
  // scrolls the newly focused INPUT into view, not the row around it.
  const stickyOffset = panelHeight + headHeight;

  return (
    <AppShell backHref={backHref} backLabel={backLabel}>
      {/* CONTROL PANEL — two bands, one per half of the working loop: row 1 NARROWS the list (search steps, presets, cut/reset),
          row 2 FILLS what's left and SENDS it. It used to be five: search, presets+actions, rate strip, counts, chips — each
          behind its own divider, together eating about 15rem before a single row of data. Folding it to two gives roughly seven
          more rows on screen permanently, which on a ~520-row list is the difference that matters.

          Sticky to the viewport top, so the controls never scroll out of reach while working down the list — with the table's own
          scrollbox gone (see panelHeight above) this is what keeps them there, not a nicety (owner request, 2026-08-13 — "too
          much scrolling"). */}
      <div ref={panelRef} className="sticky top-0 z-30 mb-3 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
        {/* ROW 0 — THE SUPPLIER (owner, 2026-12-04). The frame of the sitting, so it heads the panel; see SUPPLIER in the header
            and the component's own header for the layout reasoning. */}
        <AmzSupplierBar
          choices={supplierChoices} value={supplier} onChange={chooseSupplier} totals={supplierTotals}
          stockCheck={supplier ? (data?.supplier_stock ?? []).find((c) => supplierKey(c.supplier) === supplierKey(supplier)) ?? null : null}
        />
        {/* ROW 1 — NARROW. Everything that decides WHICH rows are on screen, in one band: the two search boxes, the three
            mutually-exclusive presets, then the view actions. The old layout gave search its own full-width row and then put
            Cut/Reset on the right of the preset row, opposite the presets — a left/right split that said nothing true, since both
            halves were doing the same job. The one genuinely different control (the one that writes to the database) now sits in
            row 2 instead of being grouped with them. */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {/* The search boxes are the least-touched control in a sitting — typed once, then worked against for twenty minutes —
              so they no longer stretch (flex-1) across half the panel, and the stacked labels are gone: the placeholder already
              says what each box is, and the ¬ glyph on the second is the same negation mark its committed chips carry below. */}
          <div className="relative">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={includeInputRef}
              value={includeInput}
              onChange={onIncludeInputChange}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addInclude(); } }}
              autoFocus
              placeholder="Include, then Enter"
              className="w-40 rounded-md border border-slate-300 py-1.5 pl-8 pr-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">¬</span>
            <input
              value={excludeInput}
              onChange={onExcludeInputChange}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addExclude(); } }}
              placeholder="Exclude, then Enter"
              className="w-40 rounded-md border border-slate-300 py-1.5 pl-8 pr-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          {/* ON AMAZON | NOT ON AMAZON | BOTH — on screen AMZ | NOT | BOTH (owner, 2026-10-20 — abbreviate); see the header. */}
          <div className="flex items-center gap-0.5 rounded-md border border-slate-300 bg-white p-0.5">
            {([
              ['on', 'AMZ', 'On Amazon — only SKUs listed there'],
              ['off', 'NOT', 'Not on Amazon — stocked sizes with no listing; open the tag to build the upload file'],
              ['both', 'BOTH', 'Both — listed SKUs, then the unlisted ones under them'],
            ] as const).map(([v, label, title]) => (
              <button
                key={v}
                type="button"
                onClick={() => chooseListing(v)}
                title={title}
                className={
                  'whitespace-nowrap rounded px-2 py-1 text-sm font-medium ' +
                  (listing === v ? SEG_ON : SEG_OFF)
                }
              >
                {label}
              </button>
            ))}
          </div>

          {/* CAN'T GET chip — gone (owner, 2026-10-20: "no need"). Sizes of a Can't get style with nothing to pick stay hidden, as
              always; the chip that showed the count and let you bring them back is off the panel. */}

          {/* SEASON — the one search command that gets a chip: unlike a text step it matches a hidden field (and 'Any' too), so
              without one the list would be narrowed by something nowhere on screen. X clears just the season. */}
          {seasonFilter && (
            <span
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-slate-50 py-1 pl-2.5 pr-1 text-sm text-slate-600"
            >
              Season: <span className="font-semibold text-slate-800">{seasonFilter}</span>
              <span className="text-slate-400">+ Any</span>
              <button
                type="button"
                onClick={() => { setSeasonFilter(null); deselectAll(); }}
                aria-label="Clear the season filter"
                title="Clear season"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            </span>
          )}

          {/* Row count — in row 1 since 2026-09-27, beside the controls whose result it is (in row 2 it wrapped under the Repricing
              chip). The "n cut · restore" that sat beside it is gone (owner, 2026-09-27): appearing on the first cut, it pushed row 1
              about. Reset brings cut rows back. Committed search steps (includes/excludes) deliberately show no chips of their own (owner,
              2026-08-20 — "they get messy") — Reset is the one way back to an unfiltered list. */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
            <span className="mr-1 whitespace-nowrap text-slate-500">
              {/* The rows on screen, plainly — search, presets and cuts all count (owner, 2026-09-27: "just show the row count as it
                  is"). It used to switch to "Rows: X of Y" once anything narrowed the list; the "of Y" changed its width on a click. */}
              <span className="font-semibold text-slate-800">{visible.length}</span><span className="text-slate-400"> SKUs</span>
            </span>
          </div>

          {/* Reset — the escape hatch, alone at the end of the row you might need escaping from. Cut and Can't get moved to row 2
              (2026-09-27): they ACT on the rows, and at the end of this row they wrapped onto a line of their own. */}
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              disabled={!filtering && cut.size === 0 && !anyCoverage && !leftSupply}
              className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white"
            >
              <ArrowPathIcon className="h-4 w-4" />
              Reset
            </button>
          </div>
        </div>

        {/* ROW 2 — FILL, then act on the rows. The rate strip used to sit alone on its own divided row as if it were unrelated
            furniture, when it's really the second half of the core gesture (narrow the list in row 1, then fill what's left).
            Since 2026-09-27 the selection actions (Can't get, Cut) sit after the fill controls and the row count has moved up to
            row 1; since 2026-10-09 the basket actions have row 3 — see PANEL LAYOUT in the header. */}
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          {/* The Order | Pick mode switch that led this row went 2026-10-09 — both columns are on screen now (see ORDER AND PICK). */}

          {/* PRESETS (row 2 since 2026-10-20, beside the rate they're usually filled with — row 1 is search and listing) — a segmented control, not three free-standing buttons. They are already mutually exclusive in the handlers
              (picking one clears the others); grouping them in one container makes that visible instead of leaving the operator to
              discover it. Styled identically to the rate strip in row 2 — both are "pick one", so they read as siblings — and the
              single brand fill replaces the old amber / sky / emerald trio. That mattered beyond tidiness: emerald was
              simultaneously "a filter view" here and "this writes to the database" on the send button, so one colour carried two
              very different meanings. Emerald is now reserved for the write, and nothing else on the screen wears it. */}
          <div className="flex items-center gap-0.5 rounded-md border border-slate-300 bg-white p-0.5">
            <button
              type="button"
              onClick={toggleWinners}
              title={hotBar !== null ? `Top 20% by 30-day profit (£${hotBar.toFixed(2)}+)` : 'Top 20% by 30-day profit'}
              className={
                'flex items-center gap-1.5 rounded px-2 py-1 text-sm font-medium ' +
                (winnersOnly ? SEG_ON : SEG_OFF)
              }
            >
              <FireIcon className="h-4 w-4" />
              Hot
            </button>
            <button
              type="button"
              onClick={togglePotential}
              title={`Not Hot, over £${warmMin} a unit`}
              className={
                'flex items-center gap-1.5 rounded px-2 py-1 text-sm font-medium ' +
                (potentialOnly ? SEG_ON : SEG_OFF)
              }
            >
              <SunIcon className="h-4 w-4" />
              Warm
            </button>
            <button
              type="button"
              onClick={toggleSimmer}
              title={`Sold at a profit in 6 months, but £${warmMin} a unit or less — and none at Amazon`}
              className={
                'flex items-center gap-1.5 rounded px-2 py-1 text-sm font-medium ' +
                (simmerOnly ? SEG_ON : SEG_OFF)
              }
            >
              <SparklesIcon className="h-4 w-4" />
              Simmer
            </button>
            <button
              type="button"
              onClick={toggleRanked}
              title={`Ranks under ${fmtRankK(rankSolid)} on Amazon now, none left anywhere, no sale in 30 days, and we can get it`}
              className={
                'flex items-center gap-1.5 rounded px-2 py-1 text-sm font-medium ' +
                (rankedOnly ? SEG_ON : SEG_OFF)
              }
            >
              <ArrowTrendingUpIcon className="h-4 w-4" />
              Ranked
            </button>
          </div>


          <div className="flex items-center gap-0.5 rounded-md border border-slate-300 bg-white p-0.5">
            {COVERAGE_OPTIONS.map((months) => (
              <button
                key={months}
                type="button"
                onClick={() => applyCoverage(months)}
                className={
                  'rounded px-2.5 py-1 text-sm font-medium ' +
                  (coverageMonths === months ? SEG_ON : SEG_OFF)
                }
              >
                {months === 0.5 ? '½' : months}
              </button>
            ))}
          </div>

          {/* PICK KEEP — the control names ITSELF: the box carries "Pick keep" as the text of its own options rather than sitting
              next to a separate label (owner, 2026-08-28), so the strip is one object instead of a label plus a box, and it still
              can't be mistaken for a second RATE the way the old bare 1/2/3 button group could. Every option is a real keep rate,
              0 included ("hold back nothing" — see PICK_KEEP_OPTIONS); there is no off entry.
              Changing it re-runs the lit rate against the rows on screen straight away (onPickKeep), so the Basket always matches
              what the box reads. With no rate lit there's nothing to recompute — it just arms the setting for the next rate
              click. */}
          {/* Wrapped in the SAME shell as the rate strip above — bordered white box, p-1 — with the select itself borderless and
              on the same py-1/text-sm as a rate button. The two controls sit side by side, so matching their height is matching
              their structure rather than pinning a pixel value on one of them: change the padding on one and the other has to
              follow, which is exactly the coupling that should be visible in the markup. The focus ring moves to the wrapper
              (focus-within) since that's now the thing with the border. */}
          <div className="flex items-center rounded-md border border-slate-300 bg-white p-0.5 focus-within:border-brand-400 focus-within:ring-1 focus-within:ring-brand-400">
            <select
              value={String(pickKeep)}
              onChange={(e) => onPickKeep(Number(e.target.value))}
              aria-label="Pick keep — units to hold back in local stock"
              className="rounded border-0 bg-transparent px-1.5 py-1 text-sm font-medium text-slate-600 focus:outline-none"
            >
              {PICK_KEEP_OPTIONS.map((n) => (
                <option key={n} value={n}>Pick keep {n}</option>
              ))}
            </select>
          </div>

          {/* THE PRESET'S LEVER — one fixed-width slot, always on the panel so the row never moves: 1 EACH on Simmer (see SIMMER in the
              header), BOOST otherwise — disabled (with the reason as its title) off Warm. Fixed width: a second button
              here wrapped the row (2026-10-21). It reads "Boost" whether or not a boost is live (owner, 2026-10-22 — the "Boosted ×2"
              label and its pressed look went: "we dont need anything there"); the dialog says what is boosted. See BOOST in the header. */}
          {simmerOnly ? (
            <button
              type="button"
              onClick={fillOneEach}
              disabled={!oneEachReady || visible.length === 0}
              title="One unit for every Simmer size on screen — Pick 1 if the shelf has one above Pick keep, else Order 1"
              className="flex w-[7.5rem] items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:opacity-40 disabled:hover:bg-white"
            >
              <PlusIcon className="h-4 w-4 text-amber-500" />
              1 each
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setBoostOpen(true)}
              disabled={!boostReady}
              title={boostWhyNot ?? 'Order more of the high-margin Warm sizes'}
              className="flex w-[7.5rem] items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:bg-white disabled:text-slate-400 disabled:opacity-40"
            >
              <BoltIcon className={'h-4 w-4 ' + (boostReady ? 'text-amber-500' : '')} />
              Boost
            </button>
          )}

          {/* SELECTION ACTIONS — Can't get and Cut act on the selected rows (see CLICK, SELECT, EXPAND in the header). Both are a
              FIXED width with no count: a width that moved with the selection re-wrapped this row and made the sticky panel jump. Left, straight after the fill controls, so the row reads: set up the fill, deal with the rows, then send. */}
          <div className="flex items-center gap-2">
            {/* CAN'T GET / RELEASE — see CAN'T GET FROM THE SELECTION. Acts on the selected sizes. */}
            <button
              type="button"
              onClick={() => { setParkError(null); setConfirmingPark((v) => !v); }}
              disabled={selectedRows.length === 0}
              aria-pressed={confirmingPark}
              className={
                'flex w-[7.5rem] items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-white disabled:text-slate-400 disabled:opacity-40 '
                + (confirmingPark && selectedRows.length > 0 ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-100')
              }
            >
              <NoSymbolIcon className="h-4 w-4" />
              {releasing ? 'Release' : 'Can’t get'}
            </button>
            <button
              type="button"
              onClick={cutSelected}
              disabled={selected.size === 0}
              className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:opacity-40 disabled:hover:bg-white"
            >
              <XMarkIcon className="h-4 w-4" />
              Cut
            </button>
            <button
              type="button"
              onClick={cutNoLocal}
              disabled={noLocalCodes.length === 0}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:opacity-40 disabled:hover:bg-white"
            >
              <XMarkIcon className="h-4 w-4" />
              0 local
            </button>
          </div>
        </div>

        {/* ROW 3 — THE BASKET (2026-10-09). With Order and Pick side by side row 2 no longer fitted, and the basket actions
            wrapped onto a stray line of their own; this gives that line a job. Left: clear ONE half for the rows on screen. Right:
            Load basket, Send, Clear basket (both halves, every row). */}
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          {/* CLEAR ORDER / CLEAR PICK — empties that column for the rows ON SCREEN only (owner, 2026-10-09), the half-sized
              version of a rate re-tap (which clears both). No confirm, same as the re-tap: it's scoped to what you can see. */}
          <div className="flex items-center gap-2">
            {(['order', 'pick'] as const).map((half) => (
              <button
                key={half}
                type="button"
                onClick={() => clearHalfOnScreen(half)}
                disabled={ordering || !halfOnScreen[half]}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:opacity-40 disabled:hover:bg-white"
              >
                <XMarkIcon className="h-4 w-4" />
                {half === 'order' ? 'Reset order on screen' : 'Reset pick on screen'}
              </button>
            ))}
          </div>

          {/* BASKET ACTIONS — the two things you can do with what you've built, anchored right as a pair: send it, or throw it
              away. Clear now sits at the far RIGHT end of the row, past Send, and is the bin ICON ALONE (owner, 2026-08-27): it's
              the least-used control of the three, so spending two words of the panel's widest row on it made the rarely-pressed
              button as loud as the one that does the work. Losing the label is safe because the confirm step still spells the
              action out in full before anything is emptied. Red because Clear is destructive (empties the whole basket +
              discards the draft); row 1's Cut is neutral slate — cutting a row is just a view hide, not a delete, so it doesn't
              earn the same alarm colour (owner, 2026-08-24 — "too much in your face").

              items-STRETCH, not items-center: Send grows a second line once the basket has something in it, and a short Clear
              floating centred beside a tall Send read as two unrelated controls rather than the pair they are. Stretching ties
              their heights together whichever state Send is in — each child centres its own contents, so nothing else moves. */}
          <div className="ml-auto flex items-stretch gap-2">
            {/* LOAD BASKET — moved here beside Send (owner, 2026-08-20): it's a basket action like its two neighbours,
                not a narrowing filter like Hot/Warm/Simmer, so it reads more clearly sitting with the other two things
                that act on the basket rather than in row 1's segmented preset control. Still the same toggle underneath
                (toggleOrdersOnly/ordersOnly), still mutually exclusive with Hot/Warm/Simmer. */}
            <button
              type="button"
              onClick={toggleOrdersOnly}
              className={
                'flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium ' +
                (ordersOnly
                  ? 'border-slate-400 bg-slate-200 text-slate-900'
                  : 'border-slate-300 text-slate-600 hover:bg-slate-50')
              }
            >
              <FunnelIcon className="h-4 w-4" />
              Load basket
            </button>

            {/* SEND — turns every positive box in BOTH baskets into real rows: Order via /order-status-add (one un-placed
                orderstatus row per unit, ordertype 3/Amazon), then Pick via /amz-pick-allocate. Inline confirm (not window.confirm
                — see CustomerOrderList.tsx) names every destination and its unit count before it writes anything, since this is a
                real DB write rather than more scratchpad editing.

                The only SOLID button on the screen. Everything else is a bordered or tinted control of equal weight, which left the
                one irreversible action looking like just another view toggle; a single filled control spends the page's whole colour
                budget in the one place it's earned. The LABEL is the action, not the noun: "basket" is the generic name for what
                you've built up (the "Load basket" preset, the Clear bin, this button's own count), while the COLUMNS are named
                for their halves — Order and Pick. Calling the write "Basket" too gave the one irreversible action the same word as two
                harmless things. The same verb now carries through the confirm ("Send … to Order Status?" / "Send"), the progress
                ("Sending 3/5…") and the result ("Sent 5 SKUs"). */}
            {/* PICK NOW WRITES TOO (owner, 2026-09-02), via /amz-pick-allocate — it flags that many free shelf rows allocated='amz',
                which is precisely what puts them on /pick's Amazon tab to be gathered onto the C3-Amazon shelf. Same button, same
                confirm, same per-SKU loop; only the destination and the wording change. Worth knowing at the point of pressing it:
                a pick is a REAL COMMITMENT OF PHYSICAL STOCK, not more scratchpad — orderSync phase E only allocates 'unallocated'
                rows, so a unit flagged for Amazon is a unit a Shopify customer order can no longer be picked from. That is what the
                Pick keep rate is protecting, and why the confirm states units rather than just SKUs — and why, since one press
                sends both halves (owner, 2026-09-03), the confirm and the button's own second line both name each half. */}
            {!confirmingOrder ? (
              <button
                type="button"
                onClick={() => { setConfirmingClear(false); setConfirmingOrder(true); }}
                disabled={ordering || sendTargets.length === 0}
                className="flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-1.5 text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
              >
                <ShoppingCartIcon className="h-5 w-5" />
                <span className="flex flex-col items-start leading-tight">
                  <span className="text-sm font-medium">
                    {ordering && orderProgress
                      ? `Sending ${orderProgress.done}/${orderProgress.total}…`
                      : 'Confirm Basket'}
                  </span>
                  {/* Second line: "Order 18 of 24 · £412.50 · Pick 12 of 12" — each half that holds anything, Order first as
                      the columns are. Suppressed while the button is disabled (nothing in either half) and while a send is in
                      flight, where the progress count above is the only number that matters.

                      THE FRACTION STAYS, THE WORDS "ON SCREEN" DON'T (owner, 2026-09-03 — "still do 18 out of 20"). The gap between
                      the two numbers is the whole point of it: it says whether the half is all here in front of you or mostly
                      filtered/cut away elsewhere, which matters precisely because the send ignores the filter and writes all 24. The
                      two words were spelling out what the shape "18 of 24" already says, on the widest control in the row.
                      The cost is ORDER-only — it's what the basket will cost to BUY IN, and a pick spends nothing, that stock is
                      already paid for and on the shelf — and it covers on-screen rows only. */}
                  {!ordering && sendTargets.length > 0 && (
                    <span className="whitespace-nowrap text-xs font-normal text-emerald-100">
                      {orderUnits > 0 && <>Order {orderOnScreenUnits} of {orderUnits}</>}
                      {orderUnits > 0 && basketCost.total > 0 && ` · ${money(basketCost.total)}`}
                      {orderUnits > 0 && basketCost.unpriced > 0 && ` +${basketCost.unpriced} unpriced`}
                      {orderUnits > 0 && pickUnits > 0 && ' · '}
                      {pickUnits > 0 && <>Pick {pickOnScreenUnits} of {pickUnits}</>}
                    </span>
                  )}
                </span>
              </button>
            ) : (
              <span className="flex items-center gap-2 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                {/* Every destination that's actually going to be written is named, because that's the one thing that differs
                    between the two writes and it's what makes the sentence checkable: Order Status is a queue you can still edit,
                    a pick commits stock off the Shopify shelf. Since the send covers BOTH halves (owner, 2026-09-03), a plan with
                    both filled reads as one sentence with two clauses. */}
                <span className="text-slate-700">
                  Confirm
                  {orderUnits > 0 && ` ${orderUnits} unit${orderUnits === 1 ? '' : 's'} to Order Status`}
                  {orderUnits > 0 && pickUnits > 0 && ' and'}
                  {pickUnits > 0 && ` ${pickUnits} unit${pickUnits === 1 ? '' : 's'} to Amazon, off the local shelf`}
                  ?
                </span>
                <button type="button" onClick={submitBasket} className="rounded bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">Send</button>
                <button type="button" onClick={() => setConfirmingOrder(false)} className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Cancel</button>
              </span>
            )}

            {/* CLEAR BASKET — last in the row, icon only. aria-label carries the name the label used to, so the button is still
                announced (and the title still explains the full reach of it) with nothing on screen but the bin. */}
            {!confirmingClear ? (
              <button
                type="button"
                onClick={() => { setConfirmingOrder(false); setConfirmingClear(true); }}
                disabled={ordering || sendTargets.length === 0}
                aria-label="Delete basket"
                title="Delete basket"
                className="flex items-center rounded-md border border-red-200 px-3 py-1.5 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400 disabled:opacity-40 disabled:hover:bg-white"
              >
                <TrashIcon className="h-5 w-5" />
              </button>
            ) : (
              <span className="flex items-center gap-2 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <span className="text-slate-700">
                  Delete basket — Order and Pick — for every SKU?
                </span>
                <button type="button" onClick={clearBasket} className="rounded bg-red-600 px-2 py-0.5 text-xs font-medium text-white">Delete Basket</button>
                <button type="button" onClick={() => setConfirmingClear(false)} className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Cancel</button>
              </span>
            )}
          </div>
        </div>

        {(orderError || sendNote || (confirmingPark && selectedRows.length > 0)) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-xs">
            {/* CAN'T GET / RELEASE CONFIRM — here rather than in place of the button, so a whole sentence never wraps row 2. */}
            {confirmingPark && selectedRows.length > 0 && (
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-700">
                  {releasing
                    ? `Release ${selectedRows.length} size${selectedRows.length === 1 ? '' : 's'} — back on both order screens?`
                    : `Can’t get ${selectedRows.length} size${selectedRows.length === 1 ? '' : 's'} (Shopify too) — stop ordering until ${data?.no_supply_default_until ? shortDate(data.no_supply_default_until) : 'three months from today'}? Sizes with local stock stay for picking.`}
                </span>
                {parkError && <span className="text-red-600">{parkError}</span>}
                <button type="button" disabled={parkBusy} onClick={submitPark} className="rounded bg-slate-800 px-2 py-0.5 text-xs font-medium text-white disabled:opacity-50">
                  {releasing ? 'Release' : 'Can’t get'}
                </button>
                <button type="button" disabled={parkBusy} onClick={() => { setConfirmingPark(false); setParkError(null); }} className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  Cancel
                </button>
              </span>
            )}
            {orderError && <span className="text-red-600">{orderError}</span>}
            {/* A shortfall is amber, not red: the send worked, the shelf just had less on it than the screen thought. */}
            {sendNote && <span className="text-amber-600">{sendNote}</span>}
          </div>
        )}
      </div>

      {loading && <p className="text-sm text-slate-400">Loading…</p>}
      {error && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {!loading && !error && (
        // No overflow of its own — see panelHeight above. Anything with overflow:auto here would become the sticky positioning
        // context again and put the second scrollbar back; the rows scroll with the page, and the header row below pins itself
        // under the panel instead. w-max min-w-full like the table: a SKU carrying both tags (Not on Amazon + Can't get) makes the
        // table wider than the page, and a fixed-width card left the Cut column hanging outside its border.
        <div className="w-max min-w-full rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="w-max min-w-full text-sm">
            {/* Pinned under the live bottom edge of the panel rather than at top:0, which would tuck it behind. The panel is
                z-30 and this is z-10, so the two overlap in the right order during the moment a scroll is settling. */}
            <thead
              ref={headRef}
              style={{ top: panelHeight }}
              className="sticky z-10 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"
            >
              <tr>
                {/* Order and Pick sit right after Sold (7d) — COLUMNS[0..5] is code/local_stock/fba_live/fba_total/units_30d/
                    units_7d (6 columns), then the two scratchpads, then unit_profit/profit_30d. Barcode/Amazon SKU/Brand
                    (COLUMNS[8..10]) are looked up rarely enough that they're no longer columns at all — click the caret next to a
                    SKU to reveal them inline instead (see the `expanded` detail row in the body below) — so only
                    COLUMNS.slice(6, 8) renders here now. */}
                {COLUMNS.slice(0, 6).map((c) => renderColumnHeader(c, sortKey, sortDir, onSort))}
                {renderColumnHeader(
                  {
                    key: HALF_SORT.order,
                    label: 'Order',
                    title: 'Units to buy in from the supplier — planning scratchpad, not saved server-side, this browser only',
                    align: 'right',
                  },
                  sortKey, sortDir, onSort,
                )}
                {renderColumnHeader(
                  {
                    key: HALF_SORT.pick,
                    label: 'Pick',
                    title: 'Units to send from the local shelf to Amazon — a scratchpad until Confirm Basket, which flags them on the shelf and puts them on the Pick screen to be gathered',
                    align: 'right',
                  },
                  sortKey, sortDir, onSort,
                )}
                {COLUMNS.slice(6, 8).map((c) => renderColumnHeader(c, sortKey, sortDir, onSort))}
                {simmerOnly && renderColumnHeader(
                  { ...WARM_COLUMN, title: `The Amazon price whose next sale makes over £${warmMin} a unit (Warm), and the rise on the price now — queued, else live. Sorts smallest rise first` },
                  sortKey, sortDir, onSort,
                )}
                {/* LAST SOLD — the size's last Amazon sale. Added for Ranked (the rank is the family's, this is the size's), then made
                    standard in every view (owner, 2026-11-27: "Shall we have it permanently … as standard?"). */}
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-medium" title="This size's last Amazon sale">
                  Last sold
                </th>
                {/* Cut — no sort, just a header label for the X button column. */}
                <th className="whitespace-nowrap px-1 py-1.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((r) => (
                <Fragment key={r.code}>
                <tr
                  ref={cursor.itemRef(r.code)}
                  style={{ scrollMarginTop: stickyOffset }}
                  onClick={(e) => onRowClick(e, r.code)}
                  className={
                    'group cursor-pointer select-none ' +
                    // The one highlight on the screen. A step up from the old brand-50 because it's now carrying the job the
                    // hairline cursor used to share — you have to be able to find it after looking away, not just notice it.
                    // focus-within = the row whose Order or Pick box is being typed in, which no longer selects it (see the header).
                    (selected.has(r.code) ? 'bg-brand-100' : 'hover:bg-slate-50 focus-within:bg-slate-50')
                    // A size Can't get would hide, on screen only because its chip's X was pressed — dimmed, as on Shopify Order.
                    + (supplyHidden(r) ? ' opacity-50' : '')
                  }
                >
                  {/* Pinned LEFT to match the header (see renderColumnHeader). Its background can't just inherit the row's — a
                      sticky cell paints over whatever scrolls under it, so the row's hover/select fill wouldn't show through — so
                      the same two states are re-applied here explicitly, via group-hover off the <tr>'s `group` above. The left
                      rail is part of the selected look rather than a second signal of its own: it gives the blue row a hard edge
                      to find at the point the eye starts reading from. The caret button opens the detail row (see below) on its
                      own click — stopPropagation so it doesn't also fire the row's select click underneath it. */}
                  <td className={
                    'sticky left-0 z-[1] whitespace-nowrap border-l-2 py-1.5 pl-3 pr-2 font-mono text-xs text-slate-600 ' +
                    (selected.has(r.code)
                      ? 'border-brand-500 bg-brand-100'
                      : 'border-transparent bg-white group-hover:bg-slate-50')
                  }>
                    {/* Capped and wrapping: a SKU carrying BOTH tags (No AMZ + Can't get) used to set the column's width for the whole
                        table and push it past the panel — now its second tag drops under the code on that one row. 16rem (was 14.5) fits a
                        long code + No AMZ + the Can't get icon on one line (owner, 2026-10-26). */}
                    <span className="inline-flex max-w-[16rem] flex-wrap items-center gap-1 whitespace-nowrap">
                      {/* The details caret sits LEFT of the code (owner, 2026-10-25: "I was looking for the arrow on the left"). */}
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleExpanded(r.code); }}
                        title="Details"
                        className="rounded p-0.5 text-slate-300 hover:bg-slate-200 hover:text-slate-500"
                      >
                        <ChevronDownIcon className={'h-3 w-3 transition-transform ' + (expandedCode === r.code ? 'rotate-180' : '')} />
                      </button>
                      <span title={r.title || undefined}>{r.code}</span>
                      {/* NOT ON AMAZON tag ("No AMZ" on screen, owner 2026-10-20 — kept short so the SKU column doesn't push the table wide) — opens the detail row, where the Amazon upload file is built. Stays until the Update
                          Amazon import finds the listing; turns green "File made" once the file downloads this session. */}
                      {!r.on_amazon && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); toggleExpanded(r.code); }}
                          title={fileMade.has(r.groupid)
                            ? 'Sent to Amazon this session (List on Amazon, or the backup upload file) — not shown as on Amazon until the FBA stock read finds it'
                            : 'No Amazon listing — open to list it on Amazon (FBA)'}
                          className={
                            'rounded border px-1 font-sans text-[10px] font-medium leading-4 '
                            + (fileMade.has(r.groupid) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-sky-200 bg-sky-50 text-sky-700')
                          }
                        >
                          {fileMade.has(r.groupid) ? 'Sent' : 'No AMZ'}
                        </button>
                      )}
                      {/* CAN'T GET tag — the size's mark. A button that opens the detail row, where Release /
                          Still can't live. A lapsed mark gets a quieter tag: the size is back, the note says why it was away. */}
                      {(r.no_supply || r.no_supply_since) && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); toggleExpanded(r.code); }}
                          title={r.no_supply ? `Can’t get until ${shortDate(r.no_supply_until)}` : `Couldn’t get — ${shortDate(r.no_supply_since)}`}
                          aria-label={r.no_supply ? 'Can’t get' : 'Couldn’t get'}
                          className={
                            'rounded border px-0.5 leading-4 '
                            + (r.no_supply ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-400')
                          }
                        >
                          {/* An icon, not the words (owner, 2026-10-26): with No AMZ beside it the words wrapped onto a second line.
                              The tooltip says which and until when. */}
                          <NoSymbolIcon className="h-3 w-3" />
                        </button>
                      )}
                      {/* RANKED tag (isRanked) — the rank itself, ONE quiet outlined style for both bands (owner, 2026-11-27: the dark
                          one was "too heavy … ok as standard (same as 200k)"); the number says how urgent. Only on a size that
                          qualifies, so it never sits on a row that has stock. */}
                      {isRanked(r, rankSolid) && !ordersOnly && (
                        <span
                          title={`Amazon Fashion rank #${r.amz_rank!.toLocaleString('en-GB')}${r.amz_rank! <= rankUrgent ? ' (under ' + fmtRankK(rankUrgent) + ')' : ''} — none left, and we can get it`}
                          className="rounded border border-slate-400 bg-white px-1 font-sans text-[10px] font-medium leading-4 text-slate-700"
                        >
                          #{fmtRankK(r.amz_rank!)}
                        </span>
                      )}
                      {/* BASKET RANK tag (owner, 2026-12-11: a Lunar order filled Jaden White on profit, rank 1.27m, found only by tapping
                          Get rank size by size). In the Load basket view only, EVERY basket size with a stored rank shows it — the same
                          hourly figure as Ranked (utils/amzRank.js, family rank, nothing fetched), so the quiet Ranked tag steps aside
                          there. A tag, not a column (owner: a column would be cramped and mostly empty off Amazon). THREE solid colours
                          (owner, 2026-12-11 — the outlined red "isn't strong enough"): GREEN at or under rankUrgent (100k), plain outlined
                          to rankSolid (200k), RED beyond — a weak rank stands out to cut, a strong one to add to. A rank of 0 / unread /
                          not listed shows nothing. */}
                      {ordersOnly && r.amz_rank !== null && r.amz_rank > 0 && (
                        <span
                          title={`Amazon Fashion rank #${r.amz_rank.toLocaleString('en-GB')} today (the style's rank, shared by its sizes)`}
                          className={
                            'rounded border px-1 font-sans text-[10px] font-medium leading-4 '
                            + (r.amz_rank <= rankUrgent ? 'border-emerald-600 bg-emerald-600 text-white'
                              : r.amz_rank <= rankSolid ? 'border-slate-400 bg-white text-slate-700'
                              : 'border-red-600 bg-red-600 text-white')
                          }
                        >
                          #{fmtRankK(r.amz_rank)}
                        </span>
                      )}
                      {/* THE OVERSTOCK TAG (owner, 2026-11-30 — docs/overstock/PLAN.md decision 8): the Stock ladder says this size is
                          overstocked today. Display only — the order suggestion is unchanged ("don't change the calculation yet"). */}
                      {r.overstocked && <OverstockTag compact />}
                    </span>
                  </td>
                  <td className={'whitespace-nowrap border-l border-slate-100 px-2 py-1.5 text-right ' + (r.local_stock === 0 ? 'text-slate-300' : 'text-slate-700')}>{r.local_stock}</td>
                  <td className={'whitespace-nowrap px-2 py-1.5 text-right ' + (r.fba_live === 0 ? 'text-slate-300' : 'text-slate-700')}>{r.fba_live}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right text-slate-700">
                    {r.fba_total}
                    {/* Session-only "just queued" bump — see orderedBump above. Not a DB figure, so kept visually distinct. */}
                    {orderedBump[r.code] > 0 && <span className="ml-1 text-xs text-emerald-600">+{orderedBump[r.code]}</span>}
                  </td>
                  <td className="whitespace-nowrap border-l border-slate-100 px-2 py-1.5 text-right text-slate-700">{r.units_30d || <span className="text-slate-300">0</span>}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right text-slate-700">{r.units_7d || <span className="text-slate-300">0</span>}</td>
                  {(['order', 'pick'] as const).map((half) => {
                    const value = qtyByHalf[half][r.code];
                    /* Birkenstock's boxes are disabled in BOTH halves: it never goes to Amazon (owner, 2026-08-28) — it's bought
                       separately, in bulk, six months ahead (CLAUDE.md) and sold elsewhere — so neither an order nor a pick for
                       it means anything on this screen. A Pick box with 0 local is disabled too: nothing on the shelf to pick. */
                    const off = isBirkenstock(r) || (half === 'pick' && nothingToPick(r, value));
                    return (
                      <td
                        key={half}
                        // text-right: the box sits flush right under its right-aligned ORDER / PICK heading, like the number
                        // columns either side (owner, 2026-10-22 — it sat at the left of the cell, out of line with the titles).
                        className={'whitespace-nowrap px-2 py-1.5 text-right' + (half === 'order' ? ' border-l border-slate-100' : '')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          ref={setInputRef(half, r.code)}
                          value={value || ''}
                          onChange={(e) => setHalfQty(half, r.code, e.target.value)}
                          onKeyDown={(e) => onEditKeyDown(e, half, r.code)}
                          onFocus={() => { cursor.setCursor(r.code); setFocusedOrderCode(r.code); }}
                          onBlur={() => setFocusedOrderCode((c) => (c === r.code ? null : c))}
                          inputMode="numeric"
                          style={{ scrollMarginTop: stickyOffset }}
                          disabled={off}
                          placeholder="—"
                          title={isBirkenstock(r) ? 'Birkenstock — not sold on Amazon' : undefined}
                          className={
                            'w-16 rounded-md border px-2 py-1 text-right text-sm focus:outline-none focus:ring-1 ' +
                            (off
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-300'
                              : 'border-slate-200 focus:border-brand-500 focus:ring-brand-500')
                          }
                        />
                      </td>
                    );
                  })}
                  {/* PROFIT -> the Amazon price screen for this SKU (owner, 2026-10-12), carrying ?from= so its Back, and Apply, come
                      straight back here. A link, so the click doesn't also select the row. */}
                  {/* An unlisted row has no Amazon price to change, so no link — the Amazon price screen has nothing for it. */}
                  <td className="whitespace-nowrap border-l border-slate-100 px-2 py-1.5 text-right text-slate-700">
                    {r.on_amazon ? (
                      <Link href={priceHref(r.code)} onClick={(e) => e.stopPropagation()} title="Change Amazon price" className="hover:underline">
                        {money(r.unit_profit)}
                      </Link>
                    ) : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right font-medium text-slate-800">
                    {r.on_amazon ? (
                      <Link href={priceHref(r.code)} onClick={(e) => e.stopPropagation()} title="Change Amazon price" className="hover:underline">
                        {money(r.profit_30d)}
                      </Link>
                    ) : <span className="font-normal text-slate-300">—</span>}
                  </td>
                  {/* £3 PRICE — Simmer only (see WARM_COLUMN): the price to push to, nothing else. The rise on the price now ("+1.24" /
                      "priced") was dropped from the cell 2026-10-22 (owner: it pushed the row too wide, and the detail row's price
                      control already shows live, queued and the £3 price) — it lives on in the tooltip and the sort. The caret opens
                      the price control, whose "£3 price" button puts it in the box. */}
                  {simmerOnly && (() => {
                    const lift = warmLift(r, queuedByCode[r.code]);
                    const now = `Price now ${money(priceToBeat(r, queuedByCode[r.code]))}`;
                    return (
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-slate-700"
                        title={lift === null ? now : lift > 0 ? `${now} — £${lift.toFixed(2)} to go` : `${now} — already there`}>
                        {money(r.warm_price)}
                      </td>
                    );
                  })()}
                  <td className={'whitespace-nowrap px-2 py-1.5 text-right tabular-nums ' + (r.last_sold ? 'text-slate-700' : 'text-slate-400')}>
                    {r.last_sold ? shortDate(r.last_sold) : 'never'}
                  </td>
                  <td className="whitespace-nowrap px-1 py-1.5">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onCut(r.code); }}
                      title="Cut"
                      className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600"
                    >
                      <XMarkIcon className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
                {/* Detail row — thumbnail, price control, RRP/last sold/brand, barcode/Amazon SKU, toggled by the caret next to the SKU above (see toggleExpanded). Not a
                    real column anymore (rarely needed, and was most of why the table needed side-scrolling); colSpan covers every
                    column: 6 (code..units_7d) + 2 (Order, Pick) + 2 (unit_profit, profit_30d) + 1 (Cut) = 11. Each value gets its own
                    CopyButton (same component/pattern as the style drill-down's groupid) rather than making the whole line
                    clickable — a bare click target you can't see the boundary of invites mis-clicks on a line with three values. */}
                {expandedCode === r.code && (
                  <tr className="bg-slate-50/70">
                    <td colSpan={simmerOnly ? 13 : 12} className="px-3 py-2">
                      {/* Four blocks, left to right: the picture, the price (the one thing you act on), what it's worth and last
                          went for, and the codes you copy; Can't get and Inventory sit on the action line below. Label beside value at text-sm (owner, 2026-09-28: "easier to
                          read") rather than one run-on xs line. */}
                      <div className="flex flex-wrap items-start gap-x-10 gap-y-4 py-1 pl-3">
                        <DetailThumb imagename={r.imagename} alt={r.title || r.code} />
                        {/* Unlisted: nothing to price yet — the job is the listing, so the Amazon upload file leads the action line
                            below instead (owner, 2026-10-26: the buttons were "scattered and floating"). */}
                        {r.on_amazon && (
                          <PriceControl row={r} queued={queuedByCode[r.code] ?? r.queued_price} notSent={notSentByCode[r.code] ?? r.queued_price !== null} warmMin={warmMin} onSetPrice={onSetPrice} />
                        )}
                        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm">
                          <dt className="text-slate-500">RRP</dt>
                          <dd className="font-medium tabular-nums text-slate-900">{money(r.rrp)}</dd>
                          <dt className="text-slate-500">Last sold</dt>
                          <dd className="text-slate-900">
                            {r.last_sold ? (
                              <><span className="font-medium tabular-nums">{money(r.last_price)}</span>
                                <span className="text-slate-500"> on {shortDate(r.last_sold)}</span></>
                            ) : (
                              <span className="text-slate-400">never on Amazon</span>
                            )}
                          </dd>
                          <dt className="text-slate-500">Brand</dt>
                          <dd className="flex items-center gap-0.5 text-slate-900">
                            {r.brand || '—'}
                            {r.brand && <CopyButton value={r.brand} label="brand" />}
                          </dd>
                        </dl>
                        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm">
                          <dt className="text-slate-500">Barcode</dt>
                          <dd className="flex items-center gap-0.5 font-mono text-slate-900">
                            {r.barcode || '—'}
                            {r.barcode && <CopyButton value={r.barcode} label="barcode" />}
                          </dd>
                          {/* Every size with a barcode: tap for its Amazon rank (see AmazonRankLookup). */}
                          {r.barcode && (
                            <>
                              <dt className="text-slate-500">Amazon rank</dt>
                              <dd className="text-sm">
                                <AmazonRankLookup code={r.code} hit={rankHits.get(r.code)}
                                  onHit={(h) => setRankHits((prev) => new Map(prev).set(h.code, h))} />
                              </dd>
                            </>
                          )}
                          {/* AMAZON PAGE (owner, 2026-12-11: "go to the Amazon page itself … barcode and SKU is an extra step"): our
                              listing's ASIN straight to amazon.co.uk. A size we don't list has none — its Get rank answer above links
                              to the page instead. */}
                          {r.asin && (
                            <>
                              <dt className="text-slate-500">Amazon page</dt>
                              <dd>
                                <a href={`https://www.amazon.co.uk/dp/${r.asin}`} target="_blank" rel="noopener noreferrer"
                                  className="font-mono text-sm text-brand-700 hover:underline">{r.asin} ↗</a>
                              </dd>
                            </>
                          )}
                          <dt className="text-slate-500">Amazon SKU</dt>
                          <dd className="flex items-center gap-0.5 font-mono text-slate-900">
                            {r.amz_sku || '—'}
                            {r.amz_sku && <CopyButton value={r.amz_sku} label="Amazon SKU" />}
                          </dd>
                          {r.amz_sku && (
                            <>
                              <dt className="text-slate-500" title="Comes in on Update Orders once Amazon has set the listing up">FNSKU</dt>
                              <dd className="flex items-center gap-0.5 font-mono text-slate-900">
                                {r.fnsku || <span className="font-sans text-amber-700">not yet</span>}
                                {r.fnsku && <CopyButton value={r.fnsku} label="FNSKU" />}
                              </dd>
                            </>
                          )}
                        </dl>
                      </div>
                      {/* THE ACTION LINE (owner, 2026-10-12) — under the blocks, full width, so nothing here can widen the detail row past
                          the table (Can't get's confirm sentence and the pick note both did, side by side). Can't get first; then WHERE
                          THE STOCK IS: FBA Total quietly includes units committed to a pick but still on a local shelf (pick_pending), so a
                          SKU can read FBA Total 1 while Seller Central says 0 — say so, and hand off to Inventory (sizes and racks) to find
                          the unit. ?from=/&back= is Inventory's Back convention.
                          No rule above it (owner, 2026-10-22): a border-t there read as the table's next row divider, as if Can't get
                          were outside the expanded section. Spacing alone separates it from the blocks. */}
                      {/* ONE ROW OF BUTTONS (owner, 2026-10-26): Amazon upload file (unlisted only — the same component as Add / Modify,
                          so there is one way to make the file), Can't get it, Find in Inventory — side by side, left edge on the picture's. */}
                      <div className="mt-3 flex flex-wrap items-center gap-2 pl-3 text-sm">
                        {/* List on Amazon (FBA) in place of the upload file (2026-11-11, owner); the .xlsm is the backup behind its ⋯. */}
                        {!r.on_amazon && (
                          <AmazonListFba
                            key={r.groupid}
                            groupid={r.groupid}
                            sizesCount={offRows.filter((o) => o.groupid === r.groupid).length}
                            onListed={() => markFileMade(r.groupid)}
                            quiet
                            backup={<AmazonExport key={`xlsm-${r.groupid}`} groupid={r.groupid} sizesCount={offRows.filter((o) => o.groupid === r.groupid).length} onDownloaded={markFileMade} quiet />}
                          />
                        )}
                        <SupplyControl
                          row={r}
                          parkUntil={data?.no_supply_default_until ?? null}
                          onPark={onPark}
                          onClearSupply={onClearSupply}
                        />
                        {r.pick_pending > 0 && (
                          <span
                            className="rounded bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200"
                            title="Committed to an Amazon pick but not yet gathered onto C3-Amazon — counted in FBA Total, not at Amazon yet"
                          >
                            <span className="font-medium tabular-nums">{r.pick_pending}</span> pick pending — on a local shelf, not at Amazon yet
                          </span>
                        )}
                        <Link
                          href={`/inventory?q=${encodeURIComponent(r.code)}&from=${encodeURIComponent(selfHref)}&back=${encodeURIComponent('Amazon Order')}`}
                          className={actionBtnCls}
                        >
                          <MagnifyingGlassIcon className="h-4 w-4" />
                          Find in Inventory
                        </Link>
                      </div>
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && rows.length > 0 && (
            <div className="px-4 py-6 text-center text-sm text-slate-400">
              {filtered.length === 0
                // Everything in view is a size Can't get hides — say that, not "nothing".
                ? (!ordersOnly && supplyOn && supplyHiddenCount > 0 && supRows.length === supplyHiddenCount
                  ? `Everything here is marked Can’t get with nothing to pick — ${supplyHiddenCount} hidden.`
                  : foundElsewhere && !ordersOnly
                    ? <>Nothing with {supplier} — it’s under another supplier. <button type="button" onClick={() => chooseSupplier(null)} className="text-brand-600 underline">Show all suppliers</button></>
                    : ordersOnly && supplier ? `Nothing in the basket for ${supplier}.` : 'Nothing found.')
                : 'Every matching SKU is cut.'}
              {cut.size > 0 && (
                <> <button type="button" onClick={() => { setCut(new Set()); deselectAll(); }} className="text-brand-600 underline">Restore</button> to bring {cut.size === 1 ? 'it' : 'them'} back.</>
              )}
            </div>
          )}
        </div>
      )}
      {boostOpen && boostReady && (
        <BoostDialog
          candidates={boostCandidates}
          qty={qtyByHalf}
          pickKeep={pickKeep}
          initial={boostSettings}
          basket={basketSum}
          onApply={applyBoost}
          onClose={closeBoost}
        />
      )}
    </AppShell>
  );
}
