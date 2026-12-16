'use client';
/*
=======================================================================================================================================
Page: /analytics/new-additions  (New Additions — Daily's "New stuff")
=======================================================================================================================================
Purpose: PROSPECT PERFORMANCE — the list behind Daily's New stuff %. Every SKU that CAME IN AT 0 STOCK in the last 90 days — its
         first delivery or a restock after selling out (THE meaning of NEW, server utils/newSince.js, owner 2026-12-06: "unite NEW";
         until then first deliveries only) — and whether it has sold since (any channel, eBay included). Owner, 2026-11-05: "our intention here is to get the 25% as high as
         possible" — so the screen is about getting the unsold new sizes sold: which they are, how long each has left, and pricing them.
         Data: GET /process-overview (bcweb-server/utils/processMap.js → NEW_SKUS_SQL) — the SAME rows Daily counts, so the tile and
         this screen always agree. Rules (who's in, what sold means, price due) live in that file's header.

BY SIZE — THE DEFAULT VIEW (owner, 2026-12-06: "I dont buy by style. I buy by size (SKU). A long list can be folded into the style
         display ONLY IF IT IS CLEAR … we will only know if it works once I see it, and try it"). One row per NEW SIZE, its own numbers
         in plain columns: Days in (since it came in at 0) · Bought (pairs in since then) · Sold (net since then, Amazon pending
         included) · Holding (every pair we own — here, set aside for Amazon, and at Amazon whether on sale, on its way in or
         processing; owner, 2026-12-06: pairs not on sale at Amazon yet count) · Shopify (the style's price — Shopify prices per style) · Amazon (the size's price).
         The style is only the start of the code, with its picture and name — no grouping, no folding: a style's sizes sit together
         when they sort together (ties go by style, then size). Two filters: ALL (THE DEFAULT, owner, same day) and NOT SOLD YET (the
         work). Both open NEWEST first, so a size that just came in at 0 is on top (Not sold yet opened oldest first until the
         controls were shared — see SHARED CONTROLS). Every
         column sorts; a third click goes back to that default. A sold size is faded (sorted). The menu, selection, Cut, Refresh and
         BUY BOX work on sizes here (?sel= / ?cut= hold codes; the menu and BUY BOX act on their styles). The style view below is one
         click away (?view=style), unchanged, while the owner tries this; switching view clears the selection and cuts.
         The size view's own drop-down (the style's sizes as boxes, 2026-12-06) went the same day once ONE STYLE below was built
         (owner: "no point having dropdown with the style filter") — git history.
         FULL WIDTH (owner, same day: "use the screen width so not to cut the groupid"): the size list is as wide as the screen and
         the Size column takes the room, so a long code is never cut.
         TWO TABS, BY STYLE FIRST (owner, 2026-12-06: "Default by STYLE and have the option as a main part of the screen and not
         feeling like its bolted on. I dont think we need the All/Not sold filter but the search is OK"): By style | By size are tabs
         across the top of the list (each with its row count), the search on the same bar after them. Both lists are FULL
         WIDTH (owner, same day), the Style / Size column taking the room — the style view was only as wide as its columns. By style opens
         (?view=size for the other). The All | Not sold yet filter (and ?sizes=) went — every new size is listed; white / faded says
         which have sold. Where the notes below speak of that filter, it is history.
         SHARED CONTROLS (owner, 2026-12-06: "Im torn by size and style. Is there room for both as long as we show the same data and
         dont confuse things?" → "share the controls"): the SEARCH box and ALL | NOT SOLD YET sit over BOTH views and stay set when you
         switch, and both open newest first — switching only changes how the same list is drawn. Each view keeps its own columns.
         By style: a style matches the search when its group id or one of its new sizes' code or name holds the text; Not sold yet =
         styles with a white (unsold new) size. Each filter's count is the rows its click shows in the view on screen (sizes or
         styles). Switching still clears the selection and cuts (their ids differ: codes vs group ids).
         ONE STYLE AND BACK (owner, 2026-12-06: "show the list for a SINGLE style and back again … without too much clicking or
         confusion"; a popup was weighed and not used — a second copy of the list with its own scroll, its price links leaving it).
         A SEARCH BOX above the list narrows it to sizes whose code or name holds the text (?q=). Clicking a row's PICTURE OR CODE
         fills it with the style's group id — the list is then that style's new sizes, same columns (the Not sold yet | All filter
         still applies; its counts follow the search) IN SIZE ORDER (owner, same day: "sort the style filter by size" — the sort
         you had comes back with the full list). The box says what is filtered. × or Esc (in the box or the list) empties it
         and goes back to the full list at the same scroll place, with the row you came from selected (in the narrowed list nothing is
         selected — owner, same day: "too many highlights"). THE WAY BACK IS OBVIOUS (owner, same day: "the X to get back is on the
         far right. Lets make getting back more obvious"): while the list is narrowed a line under the tabs, at the LEFT where the
         eye starts, said "← Back to the full list" — dropped the same day (owner: "I just dont like adding and removing lines on the
         go"). Now the search box sits on the TAB LINE just after the tabs (no longer far right) with "← Back to the full list" beside
         it — always in place, visible only while narrowed, so nothing moves. The tabs' counts say how many rows show. Esc still works;
         the box's own × went (the button does it). The rest of the row still
         selects. Browser back does not undo it (the URL is replaced, not pushed, like every view setting here).
         URL: ?view=style ?sizes=todo ?ssort= ?sdir= ?q=.

BY STYLE — ONE ROW PER STYLE, NEWEST ARRIVAL FIRST (owner, 2026-12-06: "have a single row per style as before. Let the box
         style/colour show the information but more relevance when they press the dropdown. Also sort by newest. So just arrived at
         the top"; a row per style per delivery was tried the same day and dropped). The row and its size boxes are as before. Days in
         and the default order go by the style's NEWEST arrival (the latest day one of its sizes came in at 0 — was the earliest), so
         a style a size just came back in at 0 for jumps to the top. THE DROP-DOWN (the chevron; one open at a time) lists each new
         size with its own figures — Days in · Bought · Sold · Holding · Amazon price (StyleFigures) — as one style's sizes can
         have come in on different days.

REBUILT 2026-11-05 on the SKU rule (owner: change the existing screen rather than add a second one). Until then it listed every size
of every style CREATED in 90 days with a pairs Sold %, a Profit column and its own "Look again in" review (skusummary.next_new_review,
retired — option A: "one review date, one habit"). Git history has that version.

THE LAYOUT (kept from the 2026-10-27/29 rounds — owner: "way to much going on", then "layout is a bit off"):
  - One summary line (the whole 90 days, whatever the filters): New SKUs · Sold · Sold % (Styles taken off 2026-11-05 — its 43 sat beside Sold 43 and read as related). Under it THE INTAKES: Sold % for SKUs
    first in 0–30 / 30–60 / 60–90 days ago (click one to list it).
  - ONE ROW PER STYLE with ALL its sizes as tiles (2026-11-05, flipped — see SizeState): white, outlined = a new size NOT SOLD YET,
    the only thing to work on; faded grey = sold (ticked off) or not new (first in before the window — not in the figure). The quick
    filters are hidden for now (SHOW_FILTERS); there is no Due switch (see the Review column below).
  - Each row is LED BY THE GROUP ID (large, monospace; the title small under it — owner, 2026-11-05, a trial), under a Style
    heading; then Brand in its own column. The table is only as wide as its columns (no big gap before Brand).
  - Columns: Days in (days since the style's first new size was booked in — owner, 2026-11-05, was Days left; an unsold size that
    reaches 90 drops out of the % without selling; plain, no colours — owner, 2026-11-06). Newest added at the top by default; every column sorts (a
    third click goes back to newest first) — ?sort= ?dir=), Shopify (the style's price) and Amazon (the price range of the unsold
    listed sizes) — one standard, no review dates (owner, 2026-11-05).
  - THE STANDARD PRODUCT MENU (owner, 2026-11-06: "apply the standard navigation we have in other screens ... Sticks to the top and
    is acted on with a selected row"): ProductNavCards in a sticky bar, as on Inventory — CLICK A ROW TO SELECT IT (tinted, ?sel=),
    the menu then goes to Product, Sales, Inventory, Shopify / Amazon Order and Price for it; greyed until ONE row is picked (and
    while several are — it acts on one style); Amazon greyed for Birkenstock.
  - MULTI-SELECT LIKE WINDOWS (owner, 2026-11-06: "Allow multi select like windows (Shift and ctrl etc.) Have a cut button that does
    a soft cut"): click = just that row (again = let it go), Ctrl/⌘-click = add / take off one, Shift-click = the range from the
    last plain/Ctrl click, Ctrl+Shift-click = add the range, Ctrl+A = every row on screen, Esc = none (those two once you've clicked in the list). ?sel=a,b. CUT
    soft-cuts the selected rows (the same ?cut= as a row's ×); a PERMANENT REFRESH brings every cut row back, clears the selection
    and reloads the data (owner, same day: no cut count, no "Reset · n hidden" — "just cut and have a permanent REFRESH"). Both sit
    at the right end of the sticky product menu (owner, 2026-11-13, when the bulk line under it went: "move the cut and refresh
    somewhere else and clear that whole line"); no style count.
    Because the bar is sticky, the table header no longer is (two sticky bars fought for the top).
  - A SMALL PICTURE OF THE SHOE beside the group id (owner, same day: "directly in the list if it doesnt drag it" — 56px, no taller
    than the group id + title + tiles, so the rows don't grow). No picture = an empty box, so the codes still line up.
  - NO DROP-DOWN (owner, 2026-11-05: "the dropdown on each style isnt do much for me" — option A). The shortcuts straight to pricing
    stay: the Shopify PRICE opens the Shopify drill; a WHITE TILE opens that size's Amazon drill (both with Prev / Next through this
    list). (The row itself opened the Shopify drill until 2026-11-06; it selects now.)
    An unsold size with no Amazon listing is a plain white tile, not a link (its amber dot was taken off — owner, 2026-11-05); since
    2026-11-13 the row carries a "Not in stock at Amazon" / "n not in stock at Amazon" badge (unsold new sizes with amzLive 0 —
    owner: "In stock in Amazon is what im interested in"), each such size a tiny grey corner dot, and the menu's Amazon group greys
    ("Not on Amazon yet") for a style with no size listed. Stock, sold and the Amazon price per size are in the
    tile's tooltip. AMAZON PENDING (owner, 2026-11-19): a size in a Pending Amazon order counts as sold (in the Sold %, as Daily) and
    is tinted amber until Amazon confirms it (see PENDING_TILE). THE BADGE SPLITS (owner, 2026-11-22, Repose Taupe: a size sold
    on Amazon while the row said it wasn't there — "That is misleading"): a size Amazon holds but not live yet (amztotal > 0 — on
    its way in or reserved) says "Not live at Amazon yet"; only a size with nothing at Amazon says "Not sent to Amazon".
    SPLIT AGAIN (owner, 2026-11-27, A310: Amazon showed it in stock while the row said "Not live" — "This way I know our shipment
    has arrived"): units still inbound (amzInbound > 0, from the size history) say "On its way to Amazon"; received but not on sale
    yet (reserved — Amazon processing) say "At Amazon — processing". No tooltip on these badges (owner, same day).
    BUY BOX (owner, 2026-11-22: "a button on there (not purple) called BUY BOX that gives us the list of items that are on Amazon
    and just the sizes that have not sold anything yet"): beside Cut / Refresh, plain like them — opens /amz/new-cards, the white
    tiles at Amazon (live or on the way) as price cards, the soft cuts left out, OLDEST-added style first (owner, same day: the older ones are priced first).
    With rows SELECTED it opens just those styles (?only=; owner, 2026-11-23: "If none selected, show whats on the screen") — EVERY size of
    them at Amazon, sold or not (owner, 2026-12-05: picked to reprice, so wanted whole). BACK from the cards (owner,
    2026-12-16) lands on the row you picked — any visit with ?sel= scrolls its first selected row into view (rowRef). The drop-down's sold/stock grid, Amazon upload file and product links went (the drills link on; AMZ loaded has
    the upload file) — git history.

NO DUE SWITCH — A REVIEW COLUMN INSTEAD (owner, 2026-11-06: the team sets long or short review dates on the other pricing screens,
         "But here, I want to see them all regardless of when due" … "We can even remove due completely here"). Every row is always
         listed; the Review column says how soon the style's next review is — the EARLIER of Shopify (the style's date, if it's on
         Shopify) and the earliest unsold, listed Amazon size — as "now" (passed, today, or never set: the pricing screens read no date
         as due) or "3d"; the tooltip splits it by channel. It sorts, soonest first, which is the "due within a week" view without a
         filter. Blank on a complete style (nothing left to price) or one on neither channel. Display only — dates are set on the
         drills as before. (The Due switch / ?due=1, option A of 2026-11-05, is gone — git history.)
         AMAZON GOES BY THE ONE RULE (2026-11-13, server utils/amzDue.js, docs/amz-buybox/PLAN.md decision 26): a size the Buy Box
         answers (selling at FBA, or New — most unsold new sizes once they land) has no date and is left out of the column — it is
         never due, its cards are worked on Amazon Pricing (decision 27); every other size by its review date, as before.

PREV / NEXT ON THE DRILLS (owner, same day: "price navigation back and forth"): opening a Shopify or Amazon drill from here saves the
         list as it stands (components/DrillListNav) — Shopify: the styles on Shopify in screen order; Amazon: the unsold, listed sizes
         in screen order — and the drill steps through it with ‹ Prev · Next ›.

SOFT CUT (owner, 2026-11-06: "a soft cut button which hides away and we action whats left. A reset brings them all back"). Each row
         has an × that hides it from the screen (?cut=, nothing stored; Refresh brings every row back).
NO BULK PRICE (owner, 2026-11-13: "remove the bulk pricing %. We price elsewhere now" — the drills and Amazon Pricing's cards). The
         Shopify / Amazon ± x% bar (components/BulkPercentPrice, 3-day review, its only user) is in git history.

VIEW STATE LIVES IN THE URL (owner, 2026-09-26): ?show= ?band= ?sort= ?dir= ?sel= ?cut=, read once into state and written back with
         router.replace from the handlers (never an effect). The back arrow reads ?from= / ?back=.
=======================================================================================================================================
*/

import { Fragment, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, CheckIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/react/20/solid';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/components/AppShell';
import ProductNavCards from '@/components/ProductNavCards';
import StyleThumb from '@/components/StyleThumb';
import ListTitle from '@/components/ListTitle';
import { saveDrillList, drillListHref } from '@/components/DrillListNav';
import { useApiQuery } from '@/lib/useApiQuery';
import { getProcessOverview, type ProcessOtherSize, type ProcessSizeRow } from '@/lib/api';
import { isSold, pendingOnly, unitsSold } from '@/lib/process';

// Fixed 90-day window (server-side, utils/newSince.js) — a SKU leaves the list 90 days after it came in at 0, sold or not.
const DAYS = 90;
const LIST_LABEL = 'New Additions';
const SHP_LIST = 'new-shp';   // DrillListNav ids
const AMZ_LIST = 'new-amz';

// THE QUICK FILTERS ARE HIDDEN (owner, 2026-11-05: "Remove (Hide) the filter for now. Let me see how it feels") — their style counts
// (All 43 …) sat under the SKU figures (Sold 43 …) and read as the same numbers. Flip back to true to bring them back; while hidden the
// list is always All (a ?show= in an old link is ignored).
const SHOW_FILTERS = false;
// THE INTAKE CARDS ARE HIDDEN too (owner, 2026-11-05: "Lets get rid of some noise. The 3 boxes and bars above the list can go"). Kept,
// not deleted — flip to true to bring them back; while hidden a ?band= in an old link is ignored.
const SHOW_INTAKES = false;
// Today in London as YYYY-MM-DD (en-CA formats as ISO) — date strings only, never a Date at local midnight (CLAUDE.md).
const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
// Days from today to a review date (both YYYY-MM-DD). No date = 0, due now — the pricing screens read a missing review as due.
const isoDay = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const daysTo = (review: string | null, today: string) => (review ? Math.round(isoDay(review) - isoDay(today)) : 0);

// The quick filters: how far through its sizes a style is.
type Show = 'all' | 'none' | 'part' | 'done' | 'noamz';
const SHOWS: { id: Show; label: string; hint: string }[] = [
  { id: 'all', label: 'All', hint: 'Every style with a new SKU' },
  { id: 'none', label: 'Nothing sold', hint: 'Not one new size has sold yet (net of returns)' },
  { id: 'part', label: 'Part sold', hint: 'Some new sizes sold, some not yet' },
  { id: 'done', label: 'All sold', hint: 'Every new size has sold — ticked off' },
  { id: 'noamz', label: 'Not on Amazon', hint: 'An unsold new size with no Amazon listing (Birkenstock left out — it cannot go on Amazon)' },
];
const isBirk = (brand: string | null) => !!brand && brand.trim().toLowerCase().startsWith('birk');

// Stable identity for "nothing loaded yet" — a fresh [] each render would defeat the memos below.
const NO_ROWS: ProcessSizeRow[] = [];
const NO_OTHERS: ProcessOtherSize[] = [];

// One tile of a style's size run: a NEW size (row set — counted) or one of its other sizes (row null — shown, never counted).
interface RunSize { code: string; size: string; firstIn: string | null; row: ProcessSizeRow | null }
// Sizes in size order: numeric where they are numbers (37.5 between 37 and 38), else as text.
const sizeNum = (s: string) => (/^[0-9]+([.][0-9]+)?$/.test(s) ? Number(s) : null);
const sizeCmp = (a: string, b: string) => {
  const x = sizeNum(a), y = sizeNum(b);
  if (x !== null && y !== null) return x - y;
  if (x !== null) return -1;
  if (y !== null) return 1;
  return a.localeCompare(b);
};
const bySize = (a: RunSize, b: RunSize) => sizeCmp(a.size, b.size);

// BY SIZE (see the header) — one row per new size.
type View = 'size' | 'style';
interface SizeLine { r: ProcessSizeRow; sold: number; held: number; done: boolean }
type SizeSortKey = 'code' | 'age' | 'bought' | 'sold' | 'held' | 'shp' | 'amz';
const SIZE_SORT_KEYS: SizeSortKey[] = ['code', 'age', 'bought', 'sold', 'held', 'shp', 'amz'];
const SIZE_SORT_VALUE: Record<Exclude<SizeSortKey, 'code'>, (x: SizeLine) => number | null> = {
  age: (x) => x.r.ageDays,
  bought: (x) => x.r.bought,
  sold: (x) => x.sold,
  held: (x) => x.held,
  shp: (x) => (x.r.shpLive ? x.r.shpPrice : null),
  amz: (x) => (x.r.onAmz ? x.r.amzPrice : null),
};
// Ties (and the Size column's own sort): by style, then size — so a style's sizes sit together.
const byCode = (a: SizeLine, b: SizeLine) => a.r.groupid.localeCompare(b.r.groupid) || sizeCmp(a.r.size, b.r.size);
// The default order: Not sold yet = oldest first (nearest day 90); All = newest first (just came in at 0).
// Both filters open newest first — Days in low to high (header, SHARED CONTROLS).
const SIZE_DEFAULT_DIR = 'asc' as const;
const uniq = (xs: string[]) => [...new Set(xs)];
// A style's whole size range for the drop-downs: every size, new or not, in size order, and how many of its new sizes sold.
interface StyleRun { run: RunSize[]; sold: number; total: number }
// Pairs we own that are at Amazon or set aside for it: set aside here (fbaStock less Amazon's live count) + everything Amazon holds
// (amzTotal — on sale, on its way in, processing). Holding = localStock + this (header, BY SIZE).
const amzOwned = (r: ProcessSizeRow) => Math.max(r.fbaStock - r.amzLive, 0) + r.amzTotal;

// A style and its NEW sizes, with what its row shows and sorts by.
interface StyleGroup {
  key: string;                                  // the row id — the group id (header, BY STYLE)
  groupid: string; title: string | null; brand: string | null; sizes: ProcessSizeRow[];
  run: RunSize[];                               // every size to draw: the new ones and the style's other sizes, in size order
  sold: number; unsold: number;                 // new sizes sold / not yet
  daysLeft: number | null;                      // fewest days left of an UNSOLD size (null = all sold)
  firstIn: string; ageDays: number;             // the NEWEST arrival among its new sizes (header, BY STYLE)
  unlisted: number;                             // unsold sizes with no Amazon listing
  shpIn: number | null; amzIn: number | null;   // days to the next review per channel (≤ 0 = now; null = not on it / nothing to price)
  reviewIn: number | null;                      // the earlier of the two — the Review column / sort
  amzLow: number | null; amzHigh: number | null; // Amazon price range over the unsold listed sizes (the Amazon column / sort)
}
// THE COLUMN SORTS. null = nothing to sort on (goes last). Shopify by its price, Amazon by the low end of its range.
type SortKey = 'style' | 'brand' | 'age' | 'review' | 'rrp' | 'shp' | 'amz';
const SORT_KEYS: SortKey[] = ['style', 'brand', 'age', 'review', 'rrp', 'shp', 'amz'];
const SORT_VALUE: Record<SortKey, (g: StyleGroup) => number | string | null> = {
  style: (g) => g.groupid,
  brand: (g) => g.brand,
  age: (g) => g.ageDays,
  review: (g) => (g.reviewIn === null ? null : Math.max(g.reviewIn, 0)),   // every "now" ties, then newest first
  rrp: (g) => g.sizes[0].rrp,
  shp: (g) => (g.sizes[0].shpLive ? g.sizes[0].shpPrice : null),
  amz: (g) => g.amzLow,
};

// The Amazon price range over the UNSOLD listed sizes — what is still to sell there; when none is unsold and listed, over every
// listed new size (owner, 2026-11-06: no "All sold" — "Show price or Not on amazon"). Both null when nothing is listed or priced.
function amzRange(unsold: ProcessSizeRow[]) {
  const prices = unsold.filter((x) => x.onAmz && x.amzPrice !== null).map((x) => x.amzPrice as number);
  return prices.length ? { amzLow: Math.min(...prices), amzHigh: Math.max(...prices) } : { amzLow: null, amzHigh: null };
}

const SHOW_TEST: Record<Show, (g: StyleGroup) => boolean> = {
  all: () => true,
  none: (g) => g.sold === 0,
  part: (g) => g.sold > 0 && g.unsold > 0,
  done: (g) => g.unsold === 0,
  noamz: (g) => g.unlisted > 0 && !isBirk(g.brand),
};

// THE SIZE RUN — FLIPPED (owner, 2026-11-05: "Light faded grey means it is sorted … Show all sizes and enable the sizes that still
// havnt sold"). The one thing a tile has to say is "still to sell": a NEW size not sold yet is the only white, outlined tile; everything
// else is faded grey — a new size that has sold (done, ticked off) and the style's other sizes (first in before the 90 days, or never
// booked in but holding stock — not counted here). The tooltip says which. (Was green for sold — solid sold out / light still in stock
// — and only the new sizes drawn, so Capri 4 Black showed one lone tile.)
// Old sizes are NOT told apart (owner, 2026-11-06): a dashed outline for old sizes that never sold was tried and dropped — "too much
// to absorb here … Just that it doesnt belong here"; the size is shown for completeness only.
type SizeState = 'todo' | 'done' | 'old';
const sizeState = (t: RunSize): SizeState => (!t.row ? 'old' : isSold(t.row) ? 'done' : 'todo');
const SIZE_TILE: Record<SizeState, string> = {
  todo: 'bg-white text-slate-900 font-semibold ring-1 ring-inset ring-slate-400',
  done: 'bg-slate-100 text-slate-400',
  old: 'bg-slate-100 text-slate-400',
};
// AMAZON PENDING (owner, 2026-11-19: "show pending orders on the new additions as well", then "count the amz pending ones in the %"):
// a new size sold only by an Amazon order still Pending (lib/process.ts → pendingOnly) COUNTS AS SOLD — in the Sold % and Daily's, off
// the unsold lists, no Amazon drill link — but is tinted AMBER rather than grey, as it isn't confirmed. The next Update Orders after
// Amazon confirms books it and the tile goes grey; a cancelled order drops out of the pending list on that run and the size is white
// (unsold) again. The one tile with a tooltip besides the dot's — amber alone doesn't say "pending".
const PENDING_TILE = 'bg-amber-50 text-amber-900 font-semibold ring-1 ring-inset ring-amber-400';
// NO TOOLTIP ON A TILE (owner, 2026-11-06: "not feeling the size hover. Lets try without any hover text at all"). Tried and dropped
// the same day, in order: a full line (sold / days left / stock / Amazon price / review), "n sold", "Over 90 days", "Not counted
// here". The colour is the whole message: white = still to sell (a link to its Amazon drill when listed), grey = nothing to do here.

// THE INTAKES — the 90 days in three 30-day bands by the SKU's FIRST arrival, newest first, each with its own Sold % (one figure
// mixes stock that landed yesterday with stock that's had 80 days). Click a card to list the styles with a SKU in it.
type BandId = 'new' | 'mid' | 'old';
const BANDS: { id: BandId; label: string; from: number; to: number }[] = [
  { id: 'new', label: 'Last 30 days', from: 0, to: 30 },
  { id: 'mid', label: '30–60 days ago', from: 30, to: 60 },
  { id: 'old', label: '60–90 days ago', from: 60, to: Infinity },
];
const inBand = (b: { from: number; to: number }, ageDays: number) => ageDays >= b.from && ageDays < b.to;
const pct = (sold: number, total: number) => (total > 0 ? Math.round((sold / total) * 100) : null);

export default function NewAdditionsPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-400">Loading…</div>}>
      <NewAdditionsPageInner />
    </Suspense>
  );
}

function NewAdditionsPageInner() {
  const searchParams = useSearchParams();
  const backHref = searchParams.get('from') || undefined;
  const backLabel = searchParams.get('back') || 'Back';
  const router = useRouter();
  const pathname = usePathname();

  const [show, setShow] = useState<Show>(() => (SHOW_FILTERS && SHOWS.find((s) => s.id === searchParams.get('show'))?.id) || 'all');
  const [band, setBand] = useState<BandId | null>(() => (SHOW_INTAKES && BANDS.find((b) => b.id === searchParams.get('band'))?.id) || null);
  // THE SELECTION (?sel=a,b) — Windows-style multi-select (see the header). The product menu acts on it only when it is ONE row.
  const [selected, setSelected] = useState<string[]>(() => (searchParams.get('sel') || '').split(',').filter(Boolean));
  // The Shift-click anchor: the row of the last plain / Ctrl click. Not in the URL (a fresh visit anchors on the last selected row).
  const [anchor, setAnchor] = useState<string | null>(() => (searchParams.get('sel') || '').split(',').filter(Boolean).pop() ?? null);
  // No sort = newest added first. A header click sorts by it, a second click flips it, a third goes back to newest first.
  const [sortBy, setSortBy] = useState<SortKey | null>(() => SORT_KEYS.find((k) => k === searchParams.get('sort')) ?? null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(() => (searchParams.get('dir') === 'desc' ? 'desc' : 'asc'));
  // THE SOFT CUT — group ids hidden from the screen (?cut=a,b). Nothing stored; Refresh (or a fresh visit) brings them all back.
  const [cut, setCut] = useState<string[]>(() => (searchParams.get('cut') || '').split(',').filter(Boolean));
  // BY SIZE (see the header): the view, its filter and its own sort. In the size view ?sel= / ?cut= hold codes, not group ids.
  const [view, setViewMode] = useState<View>(() => (searchParams.get('view') === 'size' ? 'size' : 'style'));   // BY STYLE FIRST (header)
  // THE STYLE'S SIZES drop-down (see the header): the one open row's code. Not in the URL.
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [sSort, setSSort] = useState<SizeSortKey | null>(() => SIZE_SORT_KEYS.find((k) => k === searchParams.get('ssort')) ?? null);
  const [sDir, setSDir] = useState<'asc' | 'desc'>(() => (searchParams.get('sdir') === 'desc' ? 'desc' : 'asc'));
  // ONE STYLE AND BACK (header): the search text, and where to go back to (scroll + the row) after a click narrowed the list.
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const returnTo = useRef<{ y: number; code: string; ssort: SizeSortKey | null; sdir: 'asc' | 'desc' } | null>(null);

  // The URL for a given view. from/back are carried through untouched so this screen's own back arrow survives the round trip.
  const viewUrl = (v: { show: Show; band: BandId | null; sort: SortKey | null; dir: 'asc' | 'desc'; sel: string[]; cut: string[];
                         view: View; ssort: SizeSortKey | null; sdir: 'asc' | 'desc'; q: string }) => {
    const q = new URLSearchParams();
    const from = searchParams.get('from');
    const back = searchParams.get('back');
    if (from) q.set('from', from);
    if (back) q.set('back', back);
    if (v.show !== 'all') q.set('show', v.show);
    if (v.band) q.set('band', v.band);
    if (v.sort) { q.set('sort', v.sort); if (v.dir === 'desc') q.set('dir', 'desc'); }
    if (v.sel.length) q.set('sel', v.sel.join(','));
    if (v.cut.length) q.set('cut', v.cut.join(','));
    if (v.view === 'size') q.set('view', 'size');
    if (v.ssort) { q.set('ssort', v.ssort); if (v.sdir === 'desc') q.set('sdir', 'desc'); }
    if (v.q) q.set('q', v.q);
    const qs = q.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const current = { show, band, sort: sortBy, dir: sortDir, sel: selected, cut, view, ssort: sSort, sdir: sDir, q: search };
  const selfUrl = viewUrl(current);
  const setView = (patch: Partial<typeof current>) => {
    const next = { ...current, ...patch };
    setShow(next.show); setBand(next.band); setSortBy(next.sort); setSortDir(next.dir); setSelected(next.sel); setCut(next.cut);
    setViewMode(next.view); setSSort(next.ssort); setSDir(next.sdir); setSearch(next.q);
    router.replace(viewUrl(next), { scroll: false });
  };

  // GET /process-overview under Daily's own key, so the tile and this screen share one fetch.
  const { data, error: loadError, isLoading: loading, refresh } = useApiQuery('process-overview', () => getProcessOverview());
  const rows: ProcessSizeRow[] = data?.rows ?? NO_ROWS;
  const others: ProcessOtherSize[] = data?.others ?? NO_OTHERS;
  const error = loadError?.message ?? null;

  // EVERY SIZE OF EACH STYLE, new or not, in size order — the style view's size boxes and its drop-down.
  const styleRuns = useMemo(() => {
    const m = new Map<string, StyleRun>();
    const at = (g: string) => { let x = m.get(g); if (!x) { x = { run: [], sold: 0, total: 0 }; m.set(g, x); } return x; };
    for (const r of rows) {
      const x = at(r.groupid);
      x.run.push({ code: r.code, size: r.size, firstIn: r.firstIn, row: r });
      x.total += 1; if (isSold(r)) x.sold += 1;
    }
    for (const o of others) at(o.groupid).run.push({ code: o.code, size: o.size, firstIn: o.firstIn, row: null });
    for (const x of m.values()) x.run.sort(bySize);
    return m;
  }, [rows, others]);

  // GROUP every new size under its style, with the style's other sizes drawn beside them (styleRuns).
  const allGroups = useMemo(() => {
    const today = londonToday();
    const groups: StyleGroup[] = [];
    const byId = new Map<string, ProcessSizeRow[]>();
    for (const r of rows) {
      const list = byId.get(r.groupid);
      if (list) list.push(r); else byId.set(r.groupid, [r]);
    }
    for (const [key, sizes] of byId) {
      const groupid = key;
      const run = styleRuns.get(groupid)?.run ?? [];
      const unsoldSizes = sizes.filter((r) => !isSold(r));
      const first = sizes.reduce((a, r) => (r.firstIn > a.firstIn ? r : a), sizes[0]);   // the NEWEST arrival (header, BY STYLE)
      // THE REVIEW (see the header): Shopify per style while it's on Shopify; Amazon = the earliest unsold, listed size. Nothing left
      // to sell = nothing to price = blank.
      const left = unsoldSizes.length > 0;
      const shpIn = left && sizes[0].shpLive ? daysTo(sizes[0].shpReview, today) : null;
      // THE one Amazon due rule (server utils/amzDue.js): a size the Buy Box decides has no date — it is never due (decision 27).
      const amzDays = unsoldSizes.filter((r) => r.onAmz && !r.amzBb).map((r) => daysTo(r.amzReview, today));
      const amzIn = amzDays.length ? Math.min(...amzDays) : null;
      const both = [shpIn, amzIn].filter((x): x is number => x !== null);
      groups.push({
        key, groupid, title: sizes[0].title, brand: sizes[0].brand, sizes, run,
        sold: sizes.length - unsoldSizes.length, unsold: unsoldSizes.length,
        daysLeft: unsoldSizes.length ? Math.min(...unsoldSizes.map((r) => r.daysLeft)) : null,
        firstIn: first.firstIn, ageDays: first.ageDays,
        unlisted: unsoldSizes.filter((r) => !r.onAmz).length,
        shpIn, amzIn, reviewIn: both.length ? Math.min(...both) : null,
        ...amzRange(unsoldSizes.some((r) => r.onAmz) ? unsoldSizes : sizes),
      });
    }
    return groups;
  }, [rows, styleRuns]);

  // The ONE selected row the product menu acts on — null when none or several are picked. Its style is for the Birkenstock check.
  // In the size view the selection is codes: the menu acts on their style when they are all one style.
  const codeGroup = useMemo(() => new Map(rows.map((r) => [r.code, r.groupid])), [rows]);
  const selectedStyles = uniq(view === 'size' ? selected.map((c) => codeGroup.get(c) ?? c) : selected);
  const menuGroupid = selectedStyles.length === 1 ? selectedStyles[0] : null;
  const selectedGroup = useMemo(() => allGroups.find((g) => g.groupid === menuGroupid) ?? null, [allGroups, menuGroupid]);

  // The summary line and the intakes — the whole window, whatever the filters (a number that moves when you flip a switch isn't a stat).
  const totals = useMemo(() => ({ skus: rows.length, sold: rows.filter(isSold).length }), [rows]);
  const intakes = useMemo(() => BANDS.map((b) => {
    const mine = rows.filter((r) => inBand(b, r.ageDays));
    return { ...b, skus: mine.length, sold: mine.filter(isSold).length };
  }), [rows]);

  // The intake picked on a card, then the quick filter. The filter counts are of that view, so each says what its click will show.
  const bandGroups = useMemo(() => {
    const b = BANDS.find((x) => x.id === band);
    return b ? allGroups.filter((g) => g.sizes.some((r) => inBand(b, r.ageDays))) : allGroups;
  }, [allGroups, band]);
  const showCounts = useMemo(() => {
    const c: Record<Show, number> = { all: 0, none: 0, part: 0, done: 0, noamz: 0 };
    for (const g of bandGroups) for (const s of SHOWS) if (SHOW_TEST[s.id](g)) c[s.id] += 1;
    return c;
  }, [bandGroups]);

  // THE SHARED SEARCH on the style view (header, SHARED CONTROLS): the group id, or a new size's code or name, holds the text.
  const styleMatch = useCallback((g: StyleGroup) => {
    const t = search.trim().toLowerCase();
    return !t || g.groupid.toLowerCase().includes(t)
      || g.sizes.some((r) => r.code.toLowerCase().includes(t) || (r.title || '').toLowerCase().includes(t));
  }, [search]);
  const styleCount = useMemo(() => bandGroups.filter(styleMatch).length, [bandGroups, styleMatch]);
  const sortedGroups = useMemo(() => {
    // NEWEST ARRIVAL FIRST (owner, 2026-12-06: "So just arrived at the top"). Ties: by style.
    const newest = (a: StyleGroup, b: StyleGroup) => b.firstIn.localeCompare(a.firstIn) || a.groupid.localeCompare(b.groupid);
    const groups = bandGroups.filter(SHOW_TEST[show]).filter(styleMatch);
    if (!sortBy) return groups.sort(newest);
    const val = SORT_VALUE[sortBy];
    return groups.sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return x === y ? newest(a, b) : x === null ? 1 : -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return (sortDir === 'desc' ? -c : c) || newest(a, b);
    });
  }, [bandGroups, show, sortBy, sortDir, styleMatch]);

  // Header click: a new column sorts ascending, the same one flips to descending, a third click goes back to newest first.
  const toggleSort = (key: SortKey) => {
    if (sortBy !== key) setView({ sort: key, dir: 'asc' });
    else if (sortDir === 'asc') setView({ dir: 'desc' });
    else setView({ sort: null, dir: 'asc' });
  };
  const sortBtn = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      className={'inline-flex items-center gap-1 rounded transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' +
        (sortBy === key ? 'text-slate-900' : '')}
    >
      {label}
      {sortBy === key && <span className="text-[9px]">{sortDir === 'asc' ? '▲' : '▼'}</span>}
    </button>
  );

  // WHAT'S ON SCREEN — the sorted list less the soft cuts. The drill lists act on exactly this.
  const visibleGroups = useMemo(() => {
    const hidden = new Set(cut);
    return sortedGroups.filter((g) => !hidden.has(g.key));
  }, [sortedGroups, cut]);
  const cutHere = sortedGroups.length - visibleGroups.length;
  // The selected rows that are ON SCREEN — what Cut acts on (a cut row can still sit in ?sel=).
  const selectedHere = useMemo(() => {
    const s = new Set(selected);
    return visibleGroups.filter((g) => s.has(g.key)).map((g) => g.key);
  }, [visibleGroups, selected]);

  // BY SIZE (see the header): every new size, filtered, sorted, less the cuts (codes).
  const allSizeLines = useMemo(() => rows.map((r): SizeLine => ({
    r, sold: unitsSold(r) + r.amzPending, held: r.localStock + amzOwned(r), done: isSold(r),
  })), [rows]);
  // THE SEARCH (header, ONE STYLE AND BACK): code or name holds the text, any case.
  const sizeLines = useMemo(() => {
    const t = search.trim().toLowerCase();
    return t ? allSizeLines.filter((x) => x.r.code.toLowerCase().includes(t) || (x.r.title || '').toLowerCase().includes(t)) : allSizeLines;
  }, [allSizeLines, search]);
  const sortedSizes = useMemo(() => {
    const list = [...sizeLines];
    const key = sSort ?? 'age';
    const sign = (sSort ? sDir : SIZE_DEFAULT_DIR) === 'desc' ? -1 : 1;
    if (key === 'code') return list.sort((a, b) => sign * byCode(a, b));
    const val = SIZE_SORT_VALUE[key];
    return list.sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return x === y ? byCode(a, b) : x === null ? 1 : -1;   // nothing to sort on goes last
      return sign * (x - y) || byCode(a, b);
    });
  }, [sizeLines, sSort, sDir]);
  const visibleSizes = useMemo(() => {
    const hidden = new Set(cut);
    return sortedSizes.filter((x) => !hidden.has(x.r.code));
  }, [sortedSizes, cut]);
  const sizeCutHere = sortedSizes.length - visibleSizes.length;
  // The selected sizes on screen (what Cut acts on in the size view).
  const selectedSizesHere = useMemo(() => {
    const sel = new Set(selected);
    return visibleSizes.filter((x) => sel.has(x.r.code)).map((x) => x.r.code);
  }, [visibleSizes, selected]);
  // The view's row ids in screen order, and the selected ones on screen.
  const visibleIds = view === 'size' ? visibleSizes.map((x) => x.r.code) : visibleGroups.map((g) => g.key);
  const selectedIdsHere = view === 'size' ? selectedSizesHere : selectedHere;
  // BUY BOX acts on styles: the selected rows' styles (in the size view, the styles of the selected sizes).
  const buyBoxOnly = uniq(view === 'size' ? selectedSizesHere.map((c) => codeGroup.get(c) ?? c) : selectedHere);

  // Switching view starts clean: nothing selected, nothing cut.
  // The search and the filter stay (header, SHARED CONTROLS); the selection and cuts don't (codes vs group ids).
  const switchView = (v: View) => { setAnchor(null); setOpenCode(null); setView({ view: v, sel: [], cut: [] }); };
  // ONE STYLE (header): a click on a row's picture or code narrows the list to its style; remember where we were.
  const narrowTo = (r: ProcessSizeRow) => {
    returnTo.current = { y: window.scrollY, code: r.code, ssort: sSort, sdir: sDir };
    setAnchor(r.code);
    // NOTHING SELECTED in the narrowed list (owner, 2026-12-06: "too many highlights" — was the size you clicked; may come back).
    setView({ q: r.groupid, sel: [], ssort: 'code', sdir: 'asc' });   // one style IN SIZE ORDER (header)
    window.scrollTo(0, 0);
  };
  // AND BACK: the full list, the same scroll place, the row we came from selected (after the list has drawn again).
  const backToList = () => {
    const back = returnTo.current;
    returnTo.current = null;
    setView({ q: '', ...(back ? { sel: [back.code], ssort: back.ssort, sdir: back.sdir } : {}) });
    if (back) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, back.y)));
  };
  // A size column click: a new column sorts ascending, the same one flips, a third click goes back to the default order.
  const toggleSizeSort = (key: SizeSortKey) => {
    if (sSort !== key) setView({ ssort: key, sdir: 'asc' });
    else if (sDir === 'asc') setView({ sdir: 'desc' });
    else setView({ ssort: null, sdir: 'asc' });
  };
  const sizeSortBtn = (key: SizeSortKey, label: string) => {
    const on = sSort === key || (!sSort && key === 'age');
    const dir = sSort ? sDir : SIZE_DEFAULT_DIR;
    return (
      <button
        type="button"
        onClick={() => toggleSizeSort(key)}
        className={'inline-flex items-center gap-1 rounded transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' +
          (on ? 'text-slate-900' : '')}
      >
        {label}
        {on && <span className="text-[9px]">{dir === 'asc' ? '▲' : '▼'}</span>}
      </button>
    );
  };

  // A ROW CLICK — Windows rules (see the header). The range is in screen order, from the anchor (or this row, if the anchor has gone).
  const clickRow = (e: ReactMouseEvent, groupid: string) => {
    const add = e.ctrlKey || e.metaKey;
    if (e.shiftKey) {
      const ids = visibleIds;
      const from = anchor ? ids.indexOf(anchor) : -1;
      const to = ids.indexOf(groupid);
      const range = from < 0 ? [groupid] : ids.slice(Math.min(from, to), Math.max(from, to) + 1);
      setView({ sel: add ? [...new Set([...selected, ...range])] : range });   // the anchor stays put
      return;
    }
    setAnchor(groupid);
    if (add) setView({ sel: selected.includes(groupid) ? selected.filter((x) => x !== groupid) : [...selected, groupid] });
    else setView({ sel: selected.length === 1 && selected[0] === groupid ? [] : [groupid] });
  };
  // Shift / Ctrl-click would otherwise select the page's text across the rows.
  const noTextSelect = (e: ReactMouseEvent) => { if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault(); };
  // CUT — soft-cut the selected rows on screen (the same ?cut= as a row's ×). Refresh brings them back.
  const cutSelected = () => {
    const gone = new Set(selectedIdsHere);
    setView({ cut: [...cut, ...selectedIdsHere], sel: selected.filter((x) => !gone.has(x)) });
  };
  // REFRESH — the whole screen: cuts gone, selection gone, data reloaded. The sort is the view's setting and stays.
  const refreshScreen = () => {
    setAnchor(null);
    setView({ cut: [], sel: [] });
    void refresh();
  };

  // CTRL+A selects every row on screen, ESC clears. On the list itself (focusable, so a row click focuses it) — not the whole page,
  // so Ctrl+A in any other box still selects its text. No effect needed.
  const onListKey = (e: ReactKeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setView({ sel: visibleIds }); }
    else if (e.key === 'Escape') { if (search) backToList(); else setView({ sel: [] }); }
  };

  // THE DRILL LISTS — saved on the click that opens a drill, so its ‹ Prev / Next › walks this screen's list as it stands.
  // In the size view: the styles of the sizes on screen (Shopify prices per style), and every listed size on screen.
  const openShopify = () => saveDrillList(SHP_LIST, {
    base: '/pricing/style/', from: selfUrl, label: LIST_LABEL,
    keys: view === 'size' ? uniq(visibleSizes.filter((x) => x.r.shpLive).map((x) => x.r.groupid))
      : uniq(visibleGroups.filter((g) => g.sizes[0].shpLive).map((g) => g.groupid)),
  });
  const openAmazon = () => saveDrillList(AMZ_LIST, {
    base: '/amz/sku/', from: selfUrl, label: LIST_LABEL,
    keys: view === 'size' ? visibleSizes.filter((x) => x.r.onAmz).map((x) => x.r.code)
      : visibleGroups.flatMap((g) => g.sizes.filter((r) => r.onAmz && !isSold(r)).map((r) => r.code)),
  });
  const shpHref = (groupid: string) => drillListHref(SHP_LIST, { base: '/pricing/style/', from: selfUrl }, groupid);
  const amzHref = (code: string) => drillListHref(AMZ_LIST, { base: '/amz/sku/', from: selfUrl }, code);

  // THE MENU'S HEIGHT, for the sticky table header to sit under it. Measured by a callback ref + ResizeObserver (the menu wraps on a
  // narrow screen) — no effect needed; React runs the returned cleanup when the element goes.
  const [menuH, setMenuH] = useState(0);
  const menuRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => setMenuH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // BACK TO THE ROW YOU CAME FROM (owner, 2026-12-16: back from the Buy Box cards "puts me at the top of the list"): a page opened
  // with ?sel= (the Buy Box cards' and the drills' Back carry it in ?from=) scrolls its first selected row to the middle of the
  // screen, once, when that row first draws. A callback ref, no effect; two frames so it lands after the router's scroll to the top.
  const scrollTo = useRef<string | null>(selected[0] ?? null);
  const rowRef = useCallback((id: string) => (el: HTMLTableRowElement | null) => {
    if (!el || scrollTo.current !== id) return;
    scrollTo.current = null;
    requestAnimationFrame(() => requestAnimationFrame(() => el.scrollIntoView({ block: 'center' })));
  }, []);

  const soldPct = pct(totals.sold, totals.skus);

  return (
    <AppShell backHref={backHref} backLabel={backLabel}>
      {error && <div className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {loading && <p className="text-sm text-slate-400">Loading…</p>}

      {!loading && !error && (
        <>
          {/* THE TITLE — name, colour (Range's grey "Not sold yet" card) and the rule (components/ListTitle; owner, 2026-11-06: title
              and colour on all four list screens, "I'm starting to get confused which one I'm looking at" — replaces the 2026-10-26
              "no page title"). */}
          <ListTitle tone="new" title="New Additions"
            rule={'Sizes that came in at 0 stock in the last 90 days — first delivery, or back after selling out.' +
              (view === 'style' ? ' White sizes haven’t sold yet.' : '')} />

          {/* THE SUMMARY — the whole 90 days. Sold % is Daily's New stuff figure, from the same rows. */}
          <dl className="mb-4 flex flex-wrap divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
            {[
              ['New SKUs', String(totals.skus)],
              ['Sold', String(totals.sold)],
              ['Sold %', soldPct === null ? '–' : `${soldPct}%`],
            ].map(([label, value]) => (
              <div key={label} className="min-w-[7rem] px-4 py-2 text-center">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
              </div>
            ))}
            <div className="flex items-end px-4 py-2 text-xs text-slate-400">
              came in at 0 stock in the last {DAYS} days · sold on any channel since
            </div>
          </dl>

          {/* THE INTAKES — Sold % per 30-day band of first arrival, newest first. Hidden (SHOW_INTAKES). */}
          {SHOW_INTAKES && rows.length > 0 && (
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              {intakes.map((b) => {
                const p = pct(b.sold, b.skus);
                const picked = band === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setView({ band: picked ? null : b.id })}
                    aria-pressed={picked}
                    title={picked ? 'Show every intake again' : `List the styles with a SKU first in ${b.label.toLowerCase()}`}
                    className={'rounded-lg border bg-white px-4 py-3 text-left transition hover:border-brand-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' +
                      (picked ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200')}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-slate-500">First in {b.label.toLowerCase()}</span>
                      <span className="text-lg font-semibold tabular-nums text-emerald-700">{p === null ? '–' : `${p}%`}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${p ?? 0}%` }} />
                    </div>
                    <div className="mt-1.5 text-xs tabular-nums text-slate-500">{b.sold} of {b.skus} SKUs sold</div>
                  </button>
                );
              })}
            </div>
          )}

          {rows.length === 0 ? (
            <p className="text-sm text-slate-400">Nothing came in at 0 stock (new, or back after selling out) in the last {DAYS} days.</p>
          ) : (
            <>
              {/* THE PRODUCT MENU — sticky, acts on the selected row (see the header). Same bar as Inventory's; the page background so rows
                  scrolling under it don't show through. */}
              <div ref={menuRef} className="sticky top-0 z-20 -mx-4 mb-3 border-b border-slate-200 bg-slate-100 px-4 pb-3 pt-1">
                <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                  <ProductNavCards
                    groupid={menuGroupid}
                    from={selfUrl}
                    showProduct
                    // NOT ON AMAZON YET (owner, 2026-11-13: "no point [clicking to price] if not there yet") — the Amazon group greys
                    // for a style with no size listed, as it does for Birkenstock.
                    amazonOff={!selectedGroup ? undefined : isBirk(selectedGroup.brand) ? 'Birkenstock — not sold on Amazon'
                      : !selectedGroup.sizes.some((r) => r.onAmz) ? 'Not on Amazon yet' : undefined}
                  />
                  {/* CUT + REFRESH — at the menu's right end (owner, 2026-11-13: the bulk line went; "the refresh sorts them out"). No
                      count, no restore. Cut = the selected rows (Ctrl / Shift-click for several), greyed with nothing picked; Refresh
                      (owner, 2026-11-06: "a permanent REFRESH") = every cut row back, nothing selected, the data fetched again. */}
                  <div className="ml-auto flex items-center gap-2">
                    {/* BUY BOX (see the header) — plain, not the brand colour (owner). THE SELECTED ROWS ONLY when any are picked
                        (?only=), else what's on screen (owner, 2026-11-23). */}
                    <Link href={`/amz/new-cards?${new URLSearchParams({
                            ...(buyBoxOnly.length ? { only: buyBoxOnly.join(',') } : {}),
                            from: selfUrl, back: LIST_LABEL })}`}
                          title={buyBoxOnly.length ? `Buy Box cards for the ${buyBoxOnly.length === 1 ? 'selected style' : `${buyBoxOnly.length} selected styles`}` : 'Buy Box cards for every new style'}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50">
                      Buy Box
                    </Link>
                    <button type="button" onClick={cutSelected} disabled={selectedIdsHere.length === 0}
                            title="Hide the selected rows — Ctrl / Shift-click to pick several, Ctrl+A for all, Esc for none"
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none">
                      Cut
                    </button>
                    <button type="button" onClick={refreshScreen}
                            title="Bring every cut row back, clear the selection and reload the list"
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50">
                      Refresh
                    </button>
                  </div>
                </div>
              </div>

              {/* THE TWO TABS (header, TWO TABS, BY STYLE FIRST) — part of the list, not a switch beside it: By style | By size with
                  their row counts, then the shared search and the way back on the same line. */}
              <div className="mb-4 flex flex-wrap items-end gap-x-8 gap-y-2 border-b border-slate-200">
                {([['style', 'By style', styleCount], ['size', 'By size', sizeLines.length]] as const).map(([id, label, n]) => (
                  <button key={id} type="button" onClick={() => { if (view !== id) switchView(id); }} aria-pressed={view === id}
                          className={'-mb-px inline-flex items-baseline gap-2 border-b-2 px-1 pb-2.5 text-base font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' +
                            (view === id ? 'border-brand-600 text-slate-900' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800')}>
                    {label}
                    <span className={'text-sm font-normal tabular-nums ' + (view === id ? 'text-slate-500' : 'text-slate-400')}>{n}</span>
                  </button>
                ))}
                {/* THE SEARCH + THE WAY BACK (header, ONE STYLE AND BACK) — on the tab line, just after the tabs, so nothing is added or
                    taken away on the go: the box says what the list is narrowed to (the tabs' counts follow it); "Back to the full
                    list" sits beside it, always in its place, shown only while narrowed (invisible, not removed — nothing moves). */}
                <div className="flex items-center gap-2 pb-2">
                  <input type="text" value={search} placeholder="Search code or name"
                         onChange={(e) => setView({ q: e.target.value })}
                         onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); backToList(); } }}
                         className={'w-72 rounded-lg border bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-400 ' +
                           (search ? 'border-brand-400 font-mono' : 'border-slate-300')} />
                  <button type="button" onClick={backToList} tabIndex={search ? 0 : -1} aria-hidden={!search}
                          className={'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' +
                            (search ? '' : 'invisible')}>
                    <ArrowLeftIcon className="h-4 w-4" />
                    Back to the full list
                  </button>
                </div>
              </div>

              {view === 'size' && (
                <div tabIndex={-1} onKeyDown={onListKey}
                     className="w-full overflow-clip rounded-xl border border-slate-200 bg-white focus:outline-none">
                  {visibleSizes.length === 0 ? (
                    <p className="px-4 py-10 text-center text-sm text-slate-500">
                      {sizeCutHere > 0 ? 'Every row is cut — press Refresh to bring them back.'
                        : search ? 'No new sizes match — press × to go back to the full list.' : 'Every new size has sold.'}
                    </p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="sticky z-10 bg-slate-50 text-xs text-slate-500 shadow-[0_1px_0_0_theme(colors.slate.200)]" style={{ top: menuH }}>
                        <tr>
                          <th className="py-2.5 pl-4 pr-3 text-left font-medium">{sizeSortBtn('code', 'Size')}</th>
                          <th className={SIZE_TH + ' text-right'} title="Days since it came in at 0 stock — it leaves the list at 90">{sizeSortBtn('age', 'Days in')}</th>
                          <th className={SIZE_TH + ' text-right'} title="Pairs booked in on Goods In since it came in at 0">{sizeSortBtn('bought', 'Bought')}</th>
                          <th className={SIZE_TH + ' text-right'} title="Pairs sold since it came in at 0, any channel, net of returns — Amazon orders still pending included">{sizeSortBtn('sold', 'Sold')}</th>
                          <th className={SIZE_TH + ' text-right'} title="Every pair we own now — here, set aside for Amazon, and at Amazon (on sale, on its way in or processing)">{sizeSortBtn('held', 'Holding')}</th>
                          <th className={SIZE_TH + ' text-left'} title="The style’s Shopify price (Shopify prices per style) — click it to price it">{sizeSortBtn('shp', 'Shopify')}</th>
                          <th className={SIZE_TH + ' text-left'} title="This size’s Amazon price — click it to price it">{sizeSortBtn('amz', 'Amazon')}</th>
                          <th className="w-10 border-l border-slate-200 py-2.5"><span className="sr-only">Hide</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleSizes.map((x) => {
                          const r = x.r;
                          const isSel = selected.includes(r.code);
                          const fade = x.done ? 'opacity-50' : '';   // sold = sorted (faded), as on the style view
                          const cell = 'border-l border-slate-100 py-2 pl-3 pr-4 align-middle tabular-nums ' + fade;
                          return (
                            <tr key={r.code} ref={rowRef(r.code)} onMouseDown={noTextSelect} onClick={(e) => clickRow(e, r.code)} aria-selected={isSel}
                                className={'cursor-pointer border-t border-slate-100 first:border-t-0 ' + (isSel ? 'bg-brand-50' : '')}>
                              <td className="py-2 pl-4 pr-3 align-middle">
                                <div className={'flex items-center gap-3 ' + fade}>
                                  {/* ONE STYLE (header): the picture and the code narrow the list to this style. */}
                                  <button type="button" onClick={(e) => { e.stopPropagation(); narrowTo(r); }} title={`Show only ${r.groupid}`}
                                          className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                                    <StyleThumb imagename={r.imagename} alt={r.title || r.groupid} />
                                  </button>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <button type="button" onClick={(e) => { e.stopPropagation(); narrowTo(r); }} title={`Show only ${r.groupid}`}
                                              className="whitespace-nowrap rounded font-mono text-base font-semibold text-slate-900 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                                        {r.code}
                                      </button>
                                      {/* NOT ON SALE AT AMAZON YET — the style view's badge, by the code (owner, 2026-12-06: under the price it
                                          pushed the prices out of line). Unsold, listed, nothing live at FBA; never Birkenstock. */}
                                      {!x.done && r.onAmz && r.amzLive === 0 && !isBirk(r.brand) && (
                                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
                                          {r.amzTotal === 0 ? 'Not sent to Amazon' : r.amzInbound > 0 ? 'On its way to Amazon' : 'At Amazon — processing'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs text-slate-500">{r.title || 'Untitled'}</div>
                                  </div>
                                </div>
                              </td>
                              <td className={cell + ' text-right text-slate-700'}>{r.ageDays}</td>
                              <td className={cell + ' text-right text-slate-700'}>{r.bought}</td>
                              <td className={cell + ' text-right text-slate-700'}
                                  title={r.amzPending > 0 ? `${r.amzPending} in Amazon orders still pending` : undefined}>{x.sold}</td>
                              <td className={cell + ' text-right text-slate-700'}
                                  title={`${r.localStock} here · ${amzOwned(r)} at Amazon or set aside for it`}>{x.held}</td>
                              <td className={'whitespace-nowrap ' + cell}>
                                {!r.shpLive ? <span className={NONE}>Not on Shopify</span> : (
                                  <Link href={shpHref(r.groupid)} onClick={(e) => { e.stopPropagation(); openShopify(); }}
                                        className={PRICE + ' underline-offset-2 hover:text-brand-700 hover:underline'}>
                                    {r.shpPrice === null ? '–' : gbp(r.shpPrice)}
                                  </Link>
                                )}
                              </td>
                              <td className={'whitespace-nowrap ' + cell}>
                                {!r.onAmz ? <span className={NONE}>Not on Amazon</span> : (
                                  <Link href={amzHref(r.code)} onClick={(e) => { e.stopPropagation(); openAmazon(); }}
                                        className={PRICE + ' underline-offset-2 hover:text-brand-700 hover:underline'}>
                                    {r.amzPrice === null ? '–' : gbp(r.amzPrice)}
                                  </Link>
                                )}
                              </td>
                              <td className="border-l border-slate-100 px-2 py-2 text-center align-middle">
                                <button type="button" aria-label={`Hide ${r.code}`}
                                        onClick={(e) => { e.stopPropagation(); setView({ cut: [...cut, r.code], sel: selected.filter((c) => c !== r.code) }); }}
                                        className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                                  <XMarkIcon className="h-4 w-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* THE QUICK FILTERS — hidden (SHOW_FILTERS); their row only exists when they're shown. */}
              {view === 'style' && SHOW_FILTERS && <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100/70 p-0.5">
                  {SHOWS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setView({ show: s.id })}
                      title={s.hint}
                      aria-pressed={show === s.id}
                      className={'inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' +
                        (show === s.id ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800')}
                    >
                      {s.label}
                      <span className={'tabular-nums text-xs ' + (show === s.id ? 'text-slate-500' : 'text-slate-400')}>{showCounts[s.id]}</span>
                    </button>
                  ))}
                </div>
                {/* No tile legend (owner, 2026-11-06: "I was trying to click them") — the tiles' tooltips say what each one is. */}
              </div>}

              {/* overflow-clip keeps the rounded corners without a scroll box, which would trap the sticky header. w-fit: the table is only
                  as wide as its columns — at full width the Style column stretched and left a big gap before Brand (owner, 2026-11-05). */}
              {view === 'style' && <div tabIndex={-1} onKeyDown={onListKey}
                   className="w-full overflow-clip rounded-xl border border-slate-200 bg-white focus:outline-none">
                {visibleGroups.length === 0 ? (
                  <p className="px-4 py-10 text-center text-sm text-slate-500">
                    {cutHere > 0 ? 'Every row is cut — press Refresh to bring them back.'
                      : search ? 'No styles match — press × to go back to the full list.' : 'Every new style has sold.'}
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    {/* THE HEADER STICKS TOO (owner, 2026-11-06), just under the sticky product menu — its top is the menu's measured height. */}
                    <thead className="sticky z-10 bg-slate-50 text-xs text-slate-500 shadow-[0_1px_0_0_theme(colors.slate.200)]" style={{ top: menuH }}>
                      <tr>
                        <th className="py-2.5 pl-4 pr-3 text-left font-medium">{sortBtn('style', 'Style')}</th>
                        <th className="w-32 border-l border-slate-200 py-2.5 pl-3 pr-4 text-left font-medium">{sortBtn('brand', 'Brand')}</th>
                        <th className="w-24 border-l border-slate-200 py-2.5 pl-3 pr-4 text-right font-medium"
                            title={`Days since the style's newest arrival at 0 stock (first delivery, or a restock after selling out) — open the row for each size's own; an unsold size leaves the list at ${DAYS}`}>
                          {sortBtn('age', 'Days in')}
                        </th>
                        <th className="w-24 border-l border-slate-200 py-2.5 pl-3 pr-4 text-right font-medium"
                            title="Days to the next price review — the earlier of Shopify and Amazon (hover a row's figure for each)">
                          {sortBtn('review', 'Review')}
                        </th>
                        <th className="w-24 border-l border-slate-200 py-2.5 pl-3 pr-4 text-left font-medium"
                            title="The style's RRP — read the Shopify and Amazon prices against it">{sortBtn('rrp', 'RRP')}</th>
                        <th className="w-32 border-l border-slate-200 py-2.5 pl-3 pr-4 text-left font-medium"
                            title="The style's Shopify price — click it to price it">{sortBtn('shp', 'Shopify')}</th>
                        <th className="w-32 border-l border-slate-200 py-2.5 pl-3 pr-4 text-left font-medium"
                            title="Amazon price range of the unsold sizes — click a white size tile to price it">{sortBtn('amz', 'Amazon')}</th>
                        <th className="w-10 border-l border-slate-200 py-2.5"><span className="sr-only">Hide</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleGroups.map((g) => {
                        // Clicking a row SELECTS it for the product menu; clicking it again lets it go. No hover tint (owner, 2026-11-06) — only the
                        // selected row is tinted, so a hover can't be mistaken for a second selection.
                        const isSel = selected.includes(g.key);
                        const isOpen = openCode === g.key;
                        // COMPLETE = every new size has sold (owner, 2026-11-06, option C): the row FADES — like a grey tile, faded means
                        // sorted — with a green tick by the group id, so the eye goes to the rows still to work. It still selects as normal.
                        const done = g.unsold === 0;
                        const fade = done ? 'opacity-50' : '';
                        return (
                          <Fragment key={g.key}>
                          <tr
                            ref={rowRef(g.key)}
                            onMouseDown={noTextSelect}
                            onClick={(e) => clickRow(e, g.key)}
                            aria-selected={isSel}
                            className={'cursor-pointer border-t border-slate-100 first:border-t-0 ' + (isSel ? 'bg-brand-50' : '')}
                          >
                            <td className="py-3 pl-2 pr-3 align-top">
                              <div className="flex items-start gap-2">
                              {/* THE DROP-DOWN (header, BY STYLE): each new size's own figures. One open at a time. */}
                              <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} the sizes of ${g.groupid}`}
                                      onClick={(e) => { e.stopPropagation(); setOpenCode(isOpen ? null : g.key); }}
                                      className="mt-5 shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                                <ChevronRightIcon className={'h-4 w-4 transition-transform ' + (isOpen ? 'rotate-90' : '')} />
                              </button>
                              <div className={'shrink-0 ' + fade}><StyleThumb imagename={g.sizes[0].imagename} alt={g.title || g.groupid} /></div>
                              <div className="min-w-0 flex-1">
                              {/* LED BY THE GROUP ID (owner, 2026-11-05: "Lead by GROUPID to see what it looks like") — the code large, the
                                  title small under it; brand in its own column. The "first in n days ago · x of y new sizes sold" words
                                  were taken off (owner, same day: cut them down) — the order and Days in say the age, the white tiles
                                  say what's unsold. NO TOOLTIP on the group id (owner, same day: it showed across the whole row). */}
                              <div className="flex items-center gap-1.5">
                                <span className={'whitespace-nowrap font-mono text-base font-semibold text-slate-900 ' + fade}>{g.groupid}</span>
                                {done && <CheckIcon className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Every new size sold" />}
                                {/* NOT LIVE AT AMAZON BADGES (owner, 2026-11-13: "a badge on the row to make it obvious we havnt sent
                                    them yet" … "In stock in Amazon is what im interested in"): the unsold new sizes with nothing sellable
                                    at FBA (amzLive 0) — the whole style, or how many — SPLIT (2026-11-22, see the header) into "not live
                                    yet" (Amazon holds some: on its way in or reserved) and "not sent" (nothing at Amazon); the first SPLIT
                                    again (2026-11-27, header) into "on its way" and "at Amazon — processing". Small slate tags (colour
                                    restraint), no tooltip; never on Birkenstock or a complete style. When some sizes are on their
                                    way and others processing, only "At Amazon — processing" shows (owner, 2026-12-11). */}
                                {!done && !isBirk(g.brand) && (() => {
                                  const unsold = g.sizes.filter((r) => !isSold(r));
                                  const out = unsold.filter((r) => r.amzLive === 0);
                                  const coming = out.filter((r) => r.amzTotal > 0 && r.amzInbound > 0).length;
                                  const arrived = out.filter((r) => r.amzTotal > 0 && !(r.amzInbound > 0)).length;
                                  const notSent = out.length - coming - arrived;
                                  const tag = 'shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200';
                                  return (
                                    <>
                                      {notSent > 0 && <span className={tag}>Not sent to Amazon</span>}
                                      {coming > 0 && arrived === 0 && <span className={tag}>On its way to Amazon</span>}
                                      {arrived > 0 && <span className={tag}>At Amazon — processing</span>}
                                    </>
                                  );
                                })()}
                              </div>
                              <div className={'mt-0.5 truncate text-xs text-slate-500 ' + fade}><span title={g.title || undefined}>{g.title || 'Untitled'}</span></div>
                              <div className={fade}><SizeRun g={g} amzHref={amzHref} onAmz={openAmazon} /></div>
                              </div>
                              </div>
                            </td>
                            <td className={'border-l border-slate-100 py-3 pl-3 pr-4 align-top text-slate-700 ' + fade}>
                              {g.brand || <span className="text-slate-300">–</span>}
                            </td>
                            <td className={'border-l border-slate-100 py-3 pl-3 pr-4 text-right align-top tabular-nums ' + fade}>
                              <DaysIn g={g} />
                            </td>
                            <td className="border-l border-slate-100 py-3 pl-3 pr-4 text-right align-top tabular-nums">
                              <ReviewCell g={g} />
                            </td>
                            <td className={'whitespace-nowrap border-l border-slate-100 py-3 pl-3 pr-4 align-top ' + fade}>
                              {g.sizes[0].rrp === null ? <span className={NONE}>–</span> : <span className="tabular-nums text-slate-500">{gbp(g.sizes[0].rrp)}</span>}
                            </td>
                            <td className={'whitespace-nowrap border-l border-slate-100 py-3 pl-3 pr-4 align-top ' + fade}>
                              <ShopifyCell g={g} href={shpHref(g.groupid)} onOpen={openShopify} />
                            </td>
                            <td className={'whitespace-nowrap border-l border-slate-100 py-3 pl-3 pr-4 align-top ' + fade}>
                              <AmazonCell g={g} />
                            </td>
                            {/* SOFT CUT — hide this row from the screen. Refresh brings it back. */}
                            <td className="border-l border-slate-100 px-2 py-3 text-center align-top">
                              <button type="button" aria-label={`Hide ${g.groupid}`}
                                      onClick={(e) => { e.stopPropagation(); setView({ cut: [...cut, g.key], sel: selected.filter((x) => x !== g.key) }); }}
                                      className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                                <XMarkIcon className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                          {isOpen && (
                            <tr className="bg-slate-50/60">
                              <td colSpan={8} className="py-3 pl-12 pr-4">
                                <StyleFigures g={g} amzHref={amzHref} onAmz={openAmazon} />
                              </td>
                            </tr>
                          )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>}
            </>
          )}
        </>
      )}
    </AppShell>
  );
}

// THE SIZE RUN — every size of the style as a tile (see SizeState). A WHITE tile listed on Amazon is a link to that size's Amazon drill
// (Prev / Next walks the unsold listed sizes of this list; its blue "due" ring went with the Due switch, 2026-11-06); a white tile with no listing is plain and
// not a link (the amber "not on Amazon" dot was removed — owner, 2026-11-05). No tooltip (owner, 2026-11-06).
function SizeRun({ g, amzHref, onAmz }: { g: StyleGroup; amzHref: (code: string) => string; onAmz: () => void }) {
  const tile = 'relative flex h-6 w-9 items-center justify-center rounded text-[11px] tabular-nums ';
  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {g.run.map((t) => {
        const state = sizeState(t);
        const r = t.row;
        // NO CORNER DOT (owner, 2026-12-06: "dont like the dot. Just say on its way to amazon. Let the dropdown give the detail") — the
        // grey dot for an unsold size not on sale at Amazon (2026-11-13) went; the row's badge says it, the drop-down says which size.
        // AMAZON PENDING (see PENDING_TILE): amber, with a tooltip saying so.
        const pending = state === 'done' && r && pendingOnly(r);
        const look = pending ? PENDING_TILE : SIZE_TILE[state];
        const tip = pending ? `Amazon order pending (${r.amzPending}) — counted as sold; back to unsold if Amazon cancels` : undefined;
        if (state === 'todo' && r && r.onAmz) {
          return (
            <Link key={t.code} href={amzHref(t.code)} aria-label={`Size ${t.size} — price it on Amazon`} title={tip}
                  onClick={(e) => { e.stopPropagation(); onAmz(); }}
                  className={tile + look +
                    ' transition hover:bg-brand-50 hover:ring-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400'}>
              {t.size}
            </Link>
          );
        }
        return (
          <span key={t.code} onClick={(e) => e.stopPropagation()} className={tile + look} title={tip}>
            {t.size}
          </span>
        );
      })}
    </div>
  );
}

// DAYS IN (owner, 2026-11-05: "switch days left to days added" — was Days left, 90 − this): days since the style's first new size was
// booked in. PLAIN, NO COLOURS (owner, 2026-11-06: "dont have the colours. Keep them all normal") — amber/red for unsold sizes near 90
// days, and grey once all sold, were tried and taken off.
function DaysIn({ g }: { g: StyleGroup }) {
  return <span className="text-slate-700">{g.ageDays}</span>;
}

// REVIEW (owner, 2026-11-06 — see the header): "now" or "3d" to the earlier channel's review, plain like Days in; the tooltip splits it.
const inWords = (d: number) => (d <= 0 ? 'now' : `in ${d} day${d === 1 ? '' : 's'}`);
function ReviewCell({ g }: { g: StyleGroup }) {
  if (g.reviewIn === null) return <span className={NONE}>–</span>;
  const tip = [g.shpIn !== null && `Shopify ${inWords(g.shpIn)}`, g.amzIn !== null && `Amazon ${inWords(g.amzIn)}`].filter(Boolean).join(' · ');
  return <span title={tip} className="text-slate-700">{g.reviewIn <= 0 ? 'now' : `${g.reviewIn}d`}</span>;
}

// THE RRP COLUMN (owner, 2026-11-05: "just an extra RRP column that covers both. Leave the prices there") — the style's RRP, grey,
// so the two prices beside it show at a glance whether a price has been moved off RRP (action taken) or not (action maybe needed).
// THE PRICE COLUMNS, ONE STANDARD (owner, 2026-11-05: "Standardise the Shopify and Amazon columns. Both show the respective prices
// (Amazon has a range). Dont show the due date"). The same plain price in both; a grey note when there's no price to show. Review dates
// and Due notes were taken off — the Review column (ReviewCell) says how soon, once, for both channels.
const PRICE = 'tabular-nums font-medium text-slate-900';
const NONE = 'text-xs text-slate-400';
const gbp = (n: number) => `£${n.toFixed(2)}`;

// Shopify: the style's one price — a link to its drill (Prev / Next walks this screen's styles).
function ShopifyCell({ g, href, onOpen }: { g: StyleGroup; href: string; onOpen: () => void }) {
  const r = g.sizes[0];
  if (!r.shpLive) return <span className={NONE}>Not on Shopify</span>;
  return (
    <Link href={href} onClick={(e) => { e.stopPropagation(); onOpen(); }}
          className={PRICE + ' underline-offset-2 hover:text-brand-700 hover:underline'}>
      {r.shpPrice === null ? '–' : gbp(r.shpPrice)}
    </Link>
  );
}

// Amazon: the price range of the unsold listed sizes (one price when they match; every listed size once all have sold), else
// "Not on Amazon". Per size it's on the tiles, which open each drill.
function AmazonCell({ g }: { g: StyleGroup }) {
  if (g.amzLow !== null && g.amzHigh !== null) {
    return <span className={PRICE}>{g.amzLow === g.amzHigh ? gbp(g.amzLow) : `${gbp(g.amzLow)}–${gbp(g.amzHigh)}`}</span>;
  }
  if (!g.sizes.some((r) => r.onAmz)) return <span className={NONE}>Not on Amazon</span>;
  return <span className={NONE}>–</span>;   // listed, but no price in the feed
}

// The size view's column header cell.
const SIZE_TH = 'w-24 border-l border-slate-200 py-2.5 pl-3 pr-4 font-medium';

// THE STYLE VIEW'S DROP-DOWN (header, BY STYLE) — each NEW size of the style with its own figures, in size order: Days in (since it
// came in at 0 — a style's sizes can have come in on different days) · Bought (since then) · Sold (net, Amazon pending included) ·
// Holding (every pair we own) · Amazon (its price — a link to its drill). A sold size is faded, as on the size view.
// EVERY SIZE (owner, 2026-12-06: "show all sizes in dropdown with a note"): the style's other sizes sit in size order among them, faded,
// with one note and no figures — "Not new" (not in at 0 in the 90 days: in before them, or only topped up while we held pairs).
function StyleFigures({ g, amzHref, onAmz }: { g: StyleGroup; amzHref: (code: string) => string; onAmz: () => void }) {
  const th = 'px-3 py-1 text-right font-medium';
  const td = 'px-3 py-1 text-right tabular-nums text-slate-700';
  return (
    <table className="text-sm" onClick={(e) => e.stopPropagation()}>
      <thead className="text-xs text-slate-500">
        <tr>
          <th className="py-1 pr-3 text-left font-medium">Size</th>
          <th className={th}>Days in</th><th className={th}>Bought</th><th className={th}>Sold</th><th className={th}>Holding</th>
          <th className="px-3 py-1 text-left font-medium">Amazon</th>
          <th className="px-3 py-1"><span className="sr-only">At Amazon</span></th>
        </tr>
      </thead>
      <tbody>
        {g.run.map((t) => {
          const r = t.row;
          if (!r) return (
            <tr key={t.code} className="opacity-50">
              <td className="py-1 pr-3 font-mono font-semibold text-slate-900">{t.size}</td>
              <td colSpan={6} className="px-3 py-1 text-xs text-slate-500">Not new — didn’t come in at 0 in the last {DAYS} days</td>
            </tr>
          );
          return (
          <tr key={r.code} className={isSold(r) ? 'opacity-50' : ''}>
            <td className="py-1 pr-3 font-mono font-semibold text-slate-900">{r.size}</td>
            <td className={td}>{r.ageDays}</td>
            <td className={td}>{r.bought}</td>
            <td className={td}>{unitsSold(r) + r.amzPending}</td>
            <td className={td}>{r.localStock + amzOwned(r)}</td>
            <td className="whitespace-nowrap px-3 py-1">
              {!r.onAmz ? <span className={NONE}>Not on Amazon</span> : (
                <Link href={amzHref(r.code)} onClick={(e) => { e.stopPropagation(); onAmz(); }}
                      className={PRICE + ' underline-offset-2 hover:text-brand-700 hover:underline'}>
                  {r.amzPrice === null ? '–' : gbp(r.amzPrice)}
                </Link>
              )}
            </td>
            {/* WHICH SIZE isn't on sale at Amazon yet (the row's badge says only that some aren't) — unsold, nothing live at FBA. */}
            <td className="whitespace-nowrap px-3 py-1 text-xs text-slate-500">
              {!isSold(r) && r.onAmz && r.amzLive === 0 && !isBirk(r.brand)
                ? (r.amzTotal === 0 ? 'Not sent to Amazon' : r.amzInbound > 0 ? 'On its way to Amazon' : 'At Amazon — processing') : null}
            </td>
          </tr>
          );
        })}
      </tbody>
    </table>
  );
}
