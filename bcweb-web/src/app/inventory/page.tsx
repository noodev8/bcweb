'use client';
/*
=======================================================================================================================================
Page: /inventory  (Inventory Management — BROWSE redesign, 2026-07-23)
=======================================================================================================================================
Purpose: "Have we got this, in my size, and where is it?" The operator filters the catalogue down, then scrolls a stack of rich cards
         — like a shop's category page — each showing the product picture, its in-stock sizes, and (on a tap) which racks a size is on.

         Why a browse and not a list-plus-detail-panel: the normal result is a dozen near-identical black Arizonas, and a browse shows
         every picture at once, which is how a human tells them apart. See InvStyleCard for the per-card behaviour.

THIS IS ALSO THE PRODUCT SEARCH (owner, 2026-10-06). The dashboard's search box lands here, and a sticky PRODUCT MENU over the cards
(ProductNavCards: Sales, Edit Product, Shopify Order / Price, Amazon Order / Price) hands the SELECTED card to whichever screen the
job turns out to need, with the groupid filled in. That menu used to live on a /product list that the search box fed (2026-09-22 to
2026-10-06); the two screens ran the same search over the same catalogue, so reaching a product's sizes cost an extra page and
click. The list was folded in here rather than the other way round because the sizes, racks and adjust are the hard part, and the
list only added the menu and its figures. /product now redirects here; /product/<groupid> (one style's sizes) stays.
  PRICE THESE (owner, 2026-11-29): beside the style count, the Shopify / Amazon price cards for EVERY style on screen (cuts left out),
  up to 20 — lib/priceThese.ts holds the rule and why it hands over group ids, not the search.
  What came across with it: the menu (see selectedKey for the selection rule, and saveReturn for how Back returns here), the Amazon
  price spread and Sold 30d on the card face, and the Shopify / Sold 30d sorts.
  What did NOT: the compact table (cards only, by choice — a list toggle can be added if price-scanning here is missed), and the
  /product meaning of STOCK LESS/MORE (local + Amazon) — here it stays shelf-only, see metricValue.

THE FILTER IS UNCHANGED — it is the proven part of this screen and the redesign leaves it exactly as it was:
  - Two boxes: Contains / Does not contain. Either or both may be filled. Enter or Find applies them, then clears them; each Find
    narrows what is ALREADY on screen ("Arizona" -> not "EVA" -> "black"). Steps are display-only; to undo, Reset.
    EXCEPT when the narrowing would empty the list: then the Find is treated as a brand-new search instead (see onFind) — the
    operator was starting a new hunt, not narrowing ("ARIZONA" then "IVES" = just IVES). And a Find on an EMPTY list (nothing
    matched, or all cut) always resets first (owner, 2026-12-16).
  - Size box: narrow to styles holding that size ON THE SHELF (local only — the shop question: what can be handed to the customer in
    front of you), and each card then LEADS with that size's shelf count plus any Amazon/on-order remainder (InvStyleCard). A
    single value kept apart from the text steps, since it is the criterion swapped mid-call.
  - Typed COMMANDS in the Contains box, consumed instead of being searched for as text: STOCK/SOLD LESS|MORE <n> (see metricValue),
    and WINTER / SUMMER (see the Season type). Season is typed rather than read off the segment NAME because only RIEKER-WIN /
    RIEKER-SUM / REMONTE-WIN encode it — 32 of 295 styles — so the old habit of hunting "-WIN" in Contains silently missed the rest.
    skusummary.season is the real tag and is fully populated. Year-round ('Any') styles answer to BOTH seasons (owner).
  - Cut: a per-row manual hide for stragglers a text step can't drop without over-matching. View-only; Reset brings them back. No cut
    count and no Restore (owner, 2026-10-06 — "just adds too many options. We can reset if needed").
  - Reset clears everything AND re-reads from the DB (the refresh), mirroring PowerBuilder.

THE LIST IS ALWAYS THERE (owner, 2026-07-28). The screen used to open blank and stay blank until the first Find. It now opens on the
WHOLE catalogue, NEWEST ADDED FIRST, and Reset returns to exactly that rather than to nothing. The filter narrows a list that already
exists instead of conjuring one. Two reasons: a blank screen reads as switched off, and "what came in recently" is a question the
operator has constantly but would never think to type. The default sort key is `created` (skusummary.created_at — see sortValue for
why it is compared as text). The sort SURVIVES filtering: narrowing changes which styles are listed, never their order, so the newest
match is always the top card.

EVERY MATCH GETS A CARD (owner, 2026-07-28). There used to be a GATE: over 50 matches the pictures were swapped for a compact title
list, on the theory that the operator should narrow further before loading images. That has been dropped — the pictures ARE the screen,
and being sent back to a text list at the moment the list gets interesting was the wrong trade. The title list is gone with it.
What keeps the browse fast instead:
  1. A RENDERED WINDOW (CARD_CHUNK). Every match is available, but only the first chunk is in the DOM; a sentinel below the last card
     extends the window as it scrolls into view, so the DOM grows only as far as the operator has actually walked. "Show all" paints
     the rest in one go for a Ctrl+F over the lot. The window resets to one chunk whenever the criteria or the sort change.
  2. Images are lazy (next/image), so the pictures fetched are the ones on screen, not the ones matched — the window mostly matters
     for paint cost, and it also keeps the load burst small (see the retry note in InvStyleCard: a big simultaneous burst is what makes
     images transiently fail).
  3. Detail is lazy. The heavy per-style /inv-stock (racks, buckets) is fetched by InvStyleCard only when a size is tapped, never on
     render. So even a full page of cards costs zero detail round-trips until someone asks a question of one.

The command bar scrolls away with the page. It was sticky until the keyboard cursor landed (below) — a pinned bar plus cards moving
under it was too much motion to read while arrowing (owner, 2026-07-27, on trial). See the bar's own comment to pin it again.

KEYBOARD CURSOR over the cards (owner, 2026-07-27): up/down move a highlight that STAYS where it was left, Enter opens the current
card's Detail. This is the legacy PowerBuilder gesture, and it is here for one reason — the operator walks off to the racks mid-task
and comes back having forgotten which of a dozen near-identical black Arizonas they were on. It walks the RENDERED window, and
arrowing onto the last rendered card extends it — so the keyboard can reach the whole list without touching the mouse, and never
points at a card that isn't painted. The mechanics live in the shared `useListCursor` hook; this page supplies the keys, when it is
enabled, what Enter does, and the look of the highlight. Detail's open/closed state had to move UP here for Enter to drive it, so
InvStyleCard now takes it as a prop. Since 2026-10-06 the cursor is also THE SELECTION the product menu acts on, so a click puts it
on a card too and it is always drawn (see selectedKey).
=======================================================================================================================================
*/

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MagnifyingGlassIcon, ArrowPathIcon, XMarkIcon, QuestionMarkCircleIcon } from '@heroicons/react/24/outline';
import AppShell from '@/components/AppShell';
import { prettyPathLabel } from '@/lib/nav';
import { getInvStyles, InvStyleRow } from '@/lib/api';
import InvStyleCard from '@/components/InvStyleCard';
import ProductNavCards from '@/components/ProductNavCards';
import Link from 'next/link';
import { PRICE_THESE_MAX, priceTheseHrefs } from '@/lib/priceThese';
import { useApiQuery } from '@/lib/useApiQuery';
import { useListCursor } from '@/lib/useListCursor';

// One applied narrowing step. `has` keeps matching rows; `not` drops them.
interface FilterStep {
  op: 'has' | 'not';
  term: string;
}

// A worded quantity command, typed in the Contains box (owner — plain-English keywords, not "<10" symbols, so they never clash with a
// future "<"/">" meaning and read the same as the SOLD pair): "STOCK LESS 10" / "SOLD MORE 5". `metric` picks which per-row number it
// compares against (see `metricValue`); `less`/`more` are strict (< / >). One per metric is active at a time; a new command for the
// same metric replaces it. Kept apart from the text steps (like the size filter) because it is a numeric compare, not a find.
type QtyMetric = 'stock' | 'sold';
interface QtyFilter {
  metric: QtyMetric;
  op: 'less' | 'more';
  n: number;
}

// The per-row number each metric compares against:
//  - stock = row.local ONLY — units physically in the building (owner, 2026-09-02). The question this filter answers is "what is on
//    OUR shelf", so neither Amazon-held nor the Birk pre-order book counts: both are stock we cannot pick today. It used to compare
//    local + Amazon; that made "STOCK LESS 5" return styles with nothing here but plenty at FBA, which is the opposite of the hunt.
//    NB the card FACE prints row.total (local + Amazon + Birk) so the browse agrees with the drill's Total column — so a card in a
//    STOCK LESS 5 list can legitimately read 12. That is not a bug: the gap between the two IS the Amazon + Birk holding.
//  - sold = sold30: units sold in the last 30 days (all channels), the "is it moving" figure weighed against stock to decide a drop.
function metricValue(r: InvStyleRow, metric: QtyMetric): number {
  return metric === 'stock' ? r.local : r.sold30;
}

// SORTING (owner). A visible, click-to-reverse control rather than a worded command: sorting is a MODE you sit in and flip, not a
// one-shot action like the STOCK/SOLD filters, so it needs a standing affordance that shows the current key + direction. Client-side —
// the whole list is already in memory, same as the filters. Each key clicks in at a sensible default direction (see DEFAULT_DIR);
// clicking the active key again reverses it. The Local and Sold sorts were removed on 2026-09-24 along with the figures on the card
// face; SOLD 30D and SHOPIFY price came back on 2026-10-06 (owner) with the /product list's figures, because this is now where a
// pricing hunt starts ("what is selling", "what is dearest"). Local stays off — stock is read off the size chips, not ranked.
type SortKey = 'created' | 'title' | 'price' | 'sold';
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'created', label: 'Added' },
  { key: 'title', label: 'Title' },
  { key: 'price', label: 'Shopify' },
  { key: 'sold', label: 'Sold 30d' },
];
// The direction a key adopts when first picked: Added newest first, Title A→Z, the numbers biggest first. Re-clicking the active key
// toggles from here.
const DEFAULT_DIR: Record<SortKey, 'asc' | 'desc'> = { created: 'desc', title: 'asc', price: 'desc', sold: 'desc' };

// Compare two rows on a key, ascending; the caller flips it for descending. 0 = tie (the caller breaks it on groupid).
function compareOn(a: InvStyleRow, b: InvStyleRow, key: SortKey): number {
  // `created` is skusummary.created_at, already rendered server-side as 'YYYYMMDD HH24:MI:SS' — that shape sorts correctly as plain
  // text, so no Date parsing here and no BST day-shift. An unstamped style reads as '' and lands at the bottom of newest-first, which
  // is where an unknown date belongs.
  if (key === 'created') return (a.created || '').localeCompare(b.created || '');
  if (key === 'sold') return a.sold30 - b.sold30;
  // A junk price (null) sorts as the lowest, so it sinks on the default biggest-first rather than heading the list.
  if (key === 'price') return (a.price ?? -1) - (b.price ?? -1);
  // Title falls back to groupid so an untitled style still lands somewhere sensible.
  return (a.title || a.groupid).toLowerCase().localeCompare((b.title || b.groupid).toLowerCase());
}

// How many cards are painted at a time (see the window note in the header). Every match is shown eventually; this is only how far the
// DOM has been built so far. One chunk comfortably overfills a screen, so the next is painted well before the operator reaches it.
const CARD_CHUNK = 40;
// How early the sentinel extends the window — about a screen of slack, so the next chunk is already there when it is scrolled to and
// the list never visibly stops.
const CHUNK_ROOT_MARGIN = '800px';

// The text a filter step is matched against. Built once per row and cached. Lowercased here so each step is a plain indexOf.
// Includes `codes`: the style's Amazon Seller SKUs (skumap.sku) so a pasted Amazon SKU like 17659-23-42-2607 — which doesn't share the
// internal code — still finds its style (owner, 2026-07-25), and its internal size codes (2026-10-06), so a pasted B710AP-05 or
// FLE030-IVES-WHITE-05 finds it too: parseContains splits off the size only for digit-led codes, which ~10% of live codes are not.
// Includes supplier (skusummary.supplier, e.g. "UKD") so typing the supplier code
// finds every style under it — a brand name is already in the title, but a supplier that groups several brands (Goor, Roamers, Dek…
// all UKD) isn't, and there was previously no way to pull that set up in one search (owner, 2026-09-07). Same rule as the other three
// Contains sites (Amazon Order, amz-find.js, analytics-sales.js, pricing/vs-amazon) — keep them in step.
function haystack(r: InvStyleRow): string {
  return `${r.title || ''} ${r.groupid} ${r.segment || ''} ${r.codes || ''} ${r.supplier || ''}`.toLowerCase();
}

// Normalise a size token for matching, so a typed "5" finds a stored "05" and "41" finds "41".
function normSize(s: string): string {
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? String(n) : s.trim().toLowerCase();
}

// Stable "no rows yet" identity — the list feeds the `indexed` useMemo, so a fresh [] each render would rebuild the whole
// search index on every render.
const NO_ROWS: InvStyleRow[] = [];

// An indexed row: the row plus its pre-built lowercase haystack (see `haystack`).
interface IndexedRow { row: InvStyleRow; hay: string }

// The full set of narrowings in force. Bundled into one shape because onFind has to be able to TRY a set of criteria (see the
// start-fresh rule there) before committing it to state — so the filter pass has to be callable on criteria that aren't the
// current state yet.
interface Criteria {
  steps: FilterStep[];
  sizeTarget: string | null;
  sizeStrict: boolean;
  qty: QtyFilter[];
  season: Season | null;
}

// SEASON (owner, 2026-09-02). Typed as a word — WINTER / SUMMER — because the alternative was trusting the segment NAME: only
// RIEKER-WIN / RIEKER-SUM / REMONTE-WIN encode it (32 styles), so a Contains hunt for "-WIN" quietly missed the other 263 and made a
// naming convention the source of truth. This reads skusummary.season instead, which is 100% populated and written by Add/Modify.
type Season = 'Winter' | 'Summer';

// Does this style belong to the named season? 'Any' is YEAR-ROUND and answers YES to BOTH (owner) — in December you want the 29 Winter
// styles AND the 62 Any, because those are the shoes you can actually sell that day. So this is "could I sell it this season", not a
// literal tag equality. An untagged style (never seen on live data, but possible) falls out of both rather than defaulting into one.
function inSeason(r: InvStyleRow, season: Season | null): boolean {
  if (season === null) return true;
  const tag = (r.season || '').trim().toLowerCase();
  return tag === season.toLowerCase() || tag === 'any';
}

// Stock a style holds in the filtered size — LOCAL ONLY, i.e. what is on the shelf in the shop.
//
// THIS IS THE SHOP QUESTION and it is why the size filter does not follow the chips onto total (owner, 2026-09-02): a customer is
// standing there in a 44, and the list has to be what can be put on their foot in the next minute. A style whose only 44 is at an FBA
// warehouse is not an offer you can make — including it wastes the one thing the operator hasn't got, which is the customer's patience.
//
// So this deliberately DISAGREES with the size chips, which count total: a style can show "44 1" on its face and still be filtered out
// of a Size 44 hunt, because that 1 is at Amazon. The chip hover and the card's lead line ("0 on the shelf, 1 at Amazon / on order")
// are what explain the gap, and the active-filter chip says "on the shelf" so the basis is never guessed at.
function sizeQtyIn(r: InvStyleRow, sizeTarget: string | null): number {
  if (sizeTarget === null) return 0;
  let q = 0;
  for (const [k, v] of Object.entries(r.localSizes)) {
    if (normSize(k) === sizeTarget) q += v;
  }
  return q;
}

// Apply every text step in order (ANDed), then the size filter, then the numeric commands. The one place the narrowing is defined,
// so the on-screen list and onFind's "would this find anything?" probe can never drift apart.
function applyCriteria(indexed: IndexedRow[], c: Criteria): IndexedRow[] {
  let out = indexed;
  for (const s of c.steps) {
    const t = s.term.toLowerCase();
    if (s.op === 'has') {
      // CONTAINS stays a plain substring — the operator types partials ("ARIZ" must find "Arizona"), so narrowing has to be loose.
      out = out.filter((x) => x.hay.includes(t));
    } else {
      // DOES NOT CONTAIN is the exact mirror of CONTAINS — a plain substring over the whole haystack. This is the legacy PowerBuilder
      // rule the operator has worked to for years (`Pos(ls_title, ls_findtext) > 0` → drop the row): match anywhere in the string, and
      // if anything takes it out, it is out.
      //
      // This deliberately REPLACES a \b…\b whole-word test that stood from 2026-07-23 to 2026-08-25. That test was added because
      // excluding the colour "SAND" also binned every "SANDALS" — but it broke the far more common gesture: ¬WOMEN could not drop
      // "Womens …", because the trailing \b falls between "n" and "s" and never matches. Since CONTAINS "MEN" matches "Womens" as a
      // substring too, a RIEKER > MEN > ¬WOMEN stack returned womens stock — the filter looked simply broken (owner, 2026-08-25).
      // The ¬SAND / SANDALS over-match is the knowingly accepted cost: the operator narrows with a longer term instead.
      out = out.filter((x) => !x.hay.includes(t));
    }
  }
  if (c.sizeTarget !== null && c.sizeStrict) out = out.filter((x) => sizeQtyIn(x.row, c.sizeTarget) > 0);
  // SEASON, alongside the size narrowing: it is a standing mode like the size box, not one of the ordered text steps, so it can be
  // cleared on its own without unpicking the hunt that got you here.
  if (c.season !== null) out = out.filter((x) => inSeason(x.row, c.season));
  // STOCK / SOLD commands, last: numeric compares (ANDed). Strict (< / >), so "STOCK LESS 10" excludes exactly-10.
  for (const f of c.qty) {
    out = out.filter((x) => {
      const v = metricValue(x.row, f.metric);
      return f.op === 'less' ? v < f.n : v > f.n;
    });
  }
  return out;
}

// PARSING ONE CONTAINS TERM. Pulled out of onFind so the ?q= seed (below) and the box itself run the SAME rules — a term arriving
// from the dashboard search box must behave exactly as if it had been typed here, or the two searches drift apart.
// Returns what the term MEANS: a text term to match, a size split off a pasted SKU, or a worded quantity command.
function parseContains(raw: string): { term: string; size: string; qty: QtyFilter | null; season: Season | null } {
  let term = raw.trim();
  let size = '';
  let qty: QtyFilter | null = null;
  // WINTER / SUMMER is a season command, matched before the text logic for the same reason STOCK is: as a title substring it would
  // find nothing and read as a broken search. Consumes the term, like the quantity commands.
  const seasonMatch = term.match(/^(WINTER|SUMMER)$/);
  if (seasonMatch) {
    return { term: '', size: '', qty: null, season: seasonMatch[1] === 'WINTER' ? 'Winter' : 'Summer' };
  }
  // FIRST CHECK (owner): a worded "STOCK/SOLD LESS <n>" / "…MORE <n>" is a quantity filter, not a text find, so it is matched BEFORE
  // the text/SKU logic — otherwise "STOCK" would leak through as a title substring and match nothing. The keyword is caps because the
  // box force-uppercases input. Any integer or one decimal place is accepted.
  const qtyMatch = term.match(/^(STOCK|SOLD)\s+(LESS|MORE)\s+(\d+(?:\.\d+)?)$/);
  if (qtyMatch) {
    qty = { metric: qtyMatch[1] === 'STOCK' ? 'stock' : 'sold', op: qtyMatch[2] === 'LESS' ? 'less' : 'more', n: Number(qtyMatch[3]) };
    return { term: '', size: '', qty, season: null };
  }
  // A trailing "-38" / "-42.5" on a groupid-shaped term is a SIZE, not part of the code (operators paste a full SKU like
  // 0151183-ARIZONA-38 when they mean "that style, in 38"). The groupid never carries the size, so the raw term matches nothing.
  // Only fires when the term STARTS with a code (a digit then a dash, i.e. a real groupid), so a hyphen in ordinary title text isn't
  // mistaken for a size.
  const sizeMatch = term.match(/^(\d[\dA-Z]*-.+?)-(\d{1,2}(?:\.\d)?)$/);
  if (sizeMatch) { term = sizeMatch[1]; size = sizeMatch[2]; }
  return { term, size, qty, season: null };
}

// ---- RETURN TO YOUR PLACE (owner, 2026-09-24) ----------------------------------------------------------------------------------
// The product menu (ProductNavCards) and Detail's Send to Social leave in the SAME tab — the owner allowed that only if coming back puts you exactly where
// you were, with the Detail still open. Everything on this screen is component state, so a same-tab trip would otherwise return to the
// default catalogue at the top. So just before leaving we write the whole view to sessionStorage — filters, sort, cuts, which Details
// are open, how far the window is painted, and the card you left from plus where it sat on screen — and the next mount reads it back.
//
// sessionStorage, not the URL: it is this tab's private breadcrumb, not something to share or bookmark. It is used ONCE (cleared after
// the restore) and goes stale after RETURN_TTL_MS, so a trip that never comes back can't hijack the screen hours later. A ?q= seed from
// the dashboard wins over it — that is a new question, not a return. Every access is wrapped: storage can be blocked, and then the
// screen simply opens fresh.
const RETURN_KEY = 'inv-return';
const RETURN_TTL_MS = 60 * 60 * 1000;
interface ReturnSnapshot {
  at: number;
  steps: FilterStep[];
  sizeFilter: string | null;
  sizeStrict: boolean;
  seasonFilter: Season | null;
  qtyFilters: Partial<Record<QtyMetric, QtyFilter>>;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  cut: string[];
  detailOpen: string[];
  shown: number;
  anchor: string;        // the card the operator left from
  anchorTop: number;     // its distance from the top of the viewport at that moment, so it comes back to the same spot
}
function readReturn(): ReturnSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(RETURN_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as ReturnSnapshot;
    return Date.now() - snap.at < RETURN_TTL_MS ? snap : null;
  } catch {
    return null;
  }
}
function clearReturn() {
  try { window.sessionStorage.removeItem(RETURN_KEY); } catch { /* storage blocked: nothing to clear */ }
}

// The painted window's criteria stamp (see the window note in the page). A function so the restore can stamp the window it builds
// before the first render with exactly the key the page will compute.
function windowKey(
  steps: FilterStep[], sizeFilter: string | null, sizeStrict: boolean, activeQty: QtyFilter[], season: Season | null,
  sortKey: SortKey, sortDir: 'asc' | 'desc',
): string {
  return JSON.stringify([steps, sizeFilter, sizeStrict, activeQty, season, sortKey, sortDir]);
}
const activeQtyOf = (q: Partial<Record<QtyMetric, QtyFilter>>) => Object.values(q).filter(Boolean) as QtyFilter[];

// useSearchParams must sit inside a Suspense boundary for Next's build (App Router). Thin wrapper does that.
export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-400">Loading…</div>}>
      <InventoryPageContent />
    </Suspense>
  );
}

function InventoryPageContent() {



  // THE ?q= SEED (owner, 2026-08-27). The dashboard opens on a product search box, which hands its term here as ?q= rather than
  // running a search of its own (see ProductSearchBox) — so the operator types once, on the screen they start the day on, and lands
  // here already narrowed. Read ONCE, into the initial state, not in an effect: the page must never paint the whole catalogue and
  // then visibly snap to the match.
  // Uppercased to match what the Contains box does to typed input, so a seeded step and a typed one read identically in the breadcrumb.
  const searchParams = useSearchParams();
  const [seed] = useState(() => {
    const q = (searchParams.get('q') || '').trim().toUpperCase();
    return q ? parseContains(q) : null;
  });
  // Coming back from a same-tab jump? (See RETURN TO YOUR PLACE.) Read, not removed, here — the removal waits for the restore effect,
  // because StrictMode runs this initialiser twice and a take-on-read would hand the second run nothing.
  const [back] = useState<ReturnSnapshot | null>(() => (searchParams.get('q') ? null : readReturn()));

  // WHERE "BACK" GOES, threaded via ?from=/&back= - the convention the pricing, Amazon, Add/Modify and Amazon Order screens already
  // use. Added 2026-09-22: Inventory is a hand-off card on other screens (the /product/<groupid> page, Sales, New Additions), and a
  // screen you are sent INTO needs a way back out to the list you were working (owner - "when going to INVENTORY, need to come back
  // easy"). Landing here from the header tab, the dashboard search or a bare URL passes no params - no back arrow at all.
  const from = searchParams.get('from');
  const backParam = searchParams.get('back');
  const backLabel = backParam || (from ? prettyPathLabel(from) : undefined);
  // THIS SCREEN'S ADDRESS for the return trip — what the menu hands on as ?from=, and what saveReturn rewrites the history entry to.
  // Its own ?from=/&back= are kept, so after a round trip this screen's Back still leads where it did. NO ?q=, on purpose: the filter
  // comes back from the RETURN snapshot (which holds the whole view — every step, cuts, scroll, open Details, the selection), and a
  // ?q= would override the snapshot with just the first term.
  const selfUrl = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (backParam) p.set('back', backParam);
    const qs = p.toString();
    return qs ? `/inventory?${qs}` : '/inventory';
  }, [from, backParam]);

  // The two input boxes, and the ordered list of steps applied so far.
  const [contains, setContains] = useState('');
  const [notContains, setNotContains] = useState('');
  const [steps, setSteps] = useState<FilterStep[]>(back?.steps ?? (seed?.term ? [{ op: 'has', term: seed.term }] : []));

  // SIZE filter — a SINGLE value kept apart from the text steps so it can be swapped or cleared on its own (41 -> 40 as the customer
  // asks) without re-typing the text hunt. Filters to styles holding that size locally; each card then leads with that size's count.
  const [sizeInput, setSizeInput] = useState('');
  const [sizeFilter, setSizeFilter] = useState<string | null>(back ? back.sizeFilter : seed?.size || null);
  const sizeTarget = useMemo(() => (sizeFilter ? normSize(sizeFilter) : null), [sizeFilter]);
  // Does the size filter EXCLUDE styles that are sold out in that size? True for the standalone Size box (a "who's got a 41?" browse —
  // a style with none is noise). FALSE when the size was inferred from a pasted SKU like 0151183-ARIZONA-38: that is a targeted lookup
  // of ONE style, so we must still show its card (leading with 38, greyed at 0) rather than "No styles match" (owner, 2026-07-23).
  // A SEEDED size can only have come off a pasted SKU (the dashboard search box has no size box of its own), i.e. a targeted lookup of
  // ONE style — so it starts NON-strict, or the card would be hidden exactly when that size happens to be out.
  const [sizeStrict, setSizeStrict] = useState(back ? back.sizeStrict : !seed?.size);

  // SEASON filter (WINTER / SUMMER), a standing mode like the size box rather than one of the ordered text steps — so it survives a
  // fresh Contains hunt and is cleared by its own ✕. Seeded from ?q= so the dashboard box can hand one straight over.
  const [seasonFilter, setSeasonFilter] = useState<Season | null>(back ? back.seasonFilter : seed?.season || null);

  // STOCK / SOLD worded filters — one active per metric, keyed by metric so a STOCK command and a SOLD command can both be on at once
  // (e.g. "loads of stock, barely selling" = STOCK MORE 20 + SOLD LESS 3). Each ✕ clears just its own.
  const [qtyFilters, setQtyFilters] = useState<Partial<Record<QtyMetric, QtyFilter>>>(
    back?.qtyFilters ?? (seed?.qty ? { [seed.qty.metric]: seed.qty } : {}),
  );
  const setQtyFilter = useCallback((f: QtyFilter) => setQtyFilters((prev) => ({ ...prev, [f.metric]: f })), []);
  const clearQtyFilter = useCallback((metric: QtyMetric) => setQtyFilters((prev) => {
    const next = { ...prev };
    delete next[metric];
    return next;
  }), []);

  // The command cheatsheet, behind an "i" — the search commands are a niche power feature, so they live in a toggle rather than a
  // permanent hint that shouts at every operator (owner). Grows as more commands land (SOLD MORE, …).
  const [showHelp, setShowHelp] = useState(false);

  // Sort mode — default NEWEST ADDED FIRST (owner, 2026-07-28). Now that the screen opens on the whole catalogue rather than a blank
  // box, the opening order is a real editorial choice: what has just come in is what the operator most often has a question about,
  // and it puts the styles nobody has looked at yet in front of them without anyone searching for something they don't know is there.
  // A return snapshot saved before Local/Sold were removed could still name one; anything not on the menu falls back to Added.
  const [sortKey, setSortKey] = useState<SortKey>(back && back.sortKey in DEFAULT_DIR ? back.sortKey : 'created');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(back?.sortDir ?? 'desc');
  // Pick a key: re-clicking the active one reverses; a new key adopts its default direction. Written as two plain setState calls off the
  // CURRENT sortKey (not nested inside a setSortKey updater) — nesting made the reverse toggle twice under React StrictMode's double-invoke
  // and appear to do nothing.
  const onSort = useCallback((key: SortKey) => {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir(DEFAULT_DIR[key]); }
  }, [sortKey]);

  // CUT: groupids the operator has hidden by hand — the manual trim for a straggler a text step can't drop without over-matching.
  // Purely view state: nothing is written, Reset brings them back (there is deliberately no separate Restore — see the header).
  const [cut, setCut] = useState<Set<string>>(() => new Set(back?.cut ?? []));

  // Reset hands focus straight back to Contains so the next hunt starts by typing.
  const containsRef = useRef<HTMLInputElement>(null);

  // Fetch the whole list. On mount, and again on Reset — Reset is the "start a fresh hunt" moment, so it doubles as refresh-from-DB
  // (mirrors PowerBuilder). Between refreshes the list is a snapshot filtered in the browser with no round-trip. `busy` (not
  // isLoading) drives the spinner so a Reset re-fetch shows it too, matching the old setLoading(true) at the top of the loader.
  const { data, error: loadError, busy: loading, refresh: loadStyles } = useApiQuery(
    ['inv-styles'],
    () => getInvStyles(),
  );
  const rows: InvStyleRow[] = data?.rows ?? NO_ROWS;
  const error = loadError?.message ?? null;

  // Pre-compute each row's haystack once per fetch, not once per filter pass.
  const indexed = useMemo(() => rows.map((r) => ({ row: r, hay: haystack(r) })), [rows]);

  // THE LIST IS THE OPENING VIEW (owner, 2026-07-28). It used to stay blank until the first Find, on the reasoning that a wall of
  // pictures nobody asked for was noise. That is reversed: the catalogue newest-first IS a useful thing to land on, and the blank box
  // made the screen feel switched off. So filters now narrow a list that is always there, and Reset returns to the whole catalogue
  // rather than to nothing. (Which is affordable because of the rendered window below — only a chunk is ever painted.)
  const activeQty = useMemo(() => activeQtyOf(qtyFilters), [qtyFilters]);

  const filtered = useMemo(
    () => applyCriteria(indexed, { steps, sizeTarget, sizeStrict, qty: activeQty, season: seasonFilter }).map((x) => x.row),
    [indexed, steps, sizeTarget, sizeStrict, activeQty, seasonFilter],
  );

  // What actually shows = the text-filtered rows minus the hand-cut ones.
  const visible = useMemo(() => filtered.filter((r) => !cut.has(r.groupid)), [filtered, cut]);

  // Apply the sort mode to what's on screen. groupid is the stable tie-break (always ascending) so equal rows keep a fixed
  // order rather than jittering between renders.
  const sortedVisible = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...visible].sort((a, b) => {
      const d = compareOn(a, b, sortKey);
      if (d === 0) return a.groupid.localeCompare(b.groupid);
      return d * dir;
    });
  }, [visible, sortKey, sortDir]);

  // ---- The rendered window (owner, 2026-07-28) ---------------------------------------------------------------------------------
  // How many of the matches are actually in the DOM. Every match is reachable — this is paint budget, not a filter, so nothing here
  // may ever change WHICH styles count (the breadcrumb still reports the full match count).
  //
  // The window is STAMPED WITH THE CRITERIA it was grown under, and a stamp that no longer matches simply reads as one chunk. That
  // makes "start again at the top when the search changes" a derived value rather than a reset effect — no second render, and no
  // window of one render where a new result set is still showing the old scroll depth. Deliberately keyed on the CRITERIA and not on
  // `visible`/`sortedVisible`: cutting one straggler must not throw away everything already scrolled, which is the opposite of what a
  // cut is for.
  const criteriaKey = useMemo(
    () => windowKey(steps, sizeFilter, sizeStrict, activeQty, seasonFilter, sortKey, sortDir),
    [steps, sizeFilter, sizeStrict, activeQty, seasonFilter, sortKey, sortDir],
  );
  // A return re-paints as far down as the operator had got, stamped with the restored criteria so it counts as the current window.
  const [win, setWin] = useState<{ key: string; n: number }>(() => (back
    ? {
      key: windowKey(back.steps, back.sizeFilter, back.sizeStrict, activeQtyOf(back.qtyFilters), back.seasonFilter, back.sortKey, back.sortDir),
      n: Math.max(back.shown, CARD_CHUNK),
    }
    : { key: '', n: CARD_CHUNK }));
  const shown = win.key === criteriaKey ? win.n : CARD_CHUNK;
  const rendered = useMemo(() => sortedVisible.slice(0, shown), [sortedVisible, shown]);
  const moreCount = sortedVisible.length - rendered.length;
  const extend = useCallback(
    () => setWin((w) => ({ key: criteriaKey, n: (w.key === criteriaKey ? w.n : CARD_CHUNK) + CARD_CHUNK })),
    [criteriaKey],
  );
  const showAll = useCallback(() => setWin({ key: criteriaKey, n: sortedVisible.length }), [criteriaKey, sortedVisible.length]);

  // ---- Keyboard cursor over the cards (owner, 2026-07-27) --------------------------------------------------------------------
  // The operators work this screen from the keyboard and walk away from it mid-task ("find the 39, go to the rack, come back") —
  // and were losing their place in the stack. So the browse gets the legacy list gesture back: up/down moves a highlight that STAYS
  // until moved, Enter opens the current card's Detail. Keys are the RENDERED rows only — the cursor must never point at a card that
  // isn't painted (it would scroll to nothing) — and landing on the last one extends the window, so ↓ alone walks the whole list.
  const cursorKeys = useMemo(() => rendered.map((r) => r.groupid), [rendered]);

  // Detail open/closed now lives HERE rather than inside each card, so Enter can drive it (InvStyleCard takes it as a prop). A set,
  // not a single id, because cards open independently — one card's Detail must never collapse another's.
  const [detailOpen, setDetailOpen] = useState<Set<string>>(() => new Set(back?.detailOpen ?? []));
  const toggleDetail = useCallback((groupid: string) => {
    setDetailOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(groupid)) next.add(groupid);
      return next;
    });
  }, []);

  // Arrowing onto the LAST rendered card pulls the next chunk in, so the keyboard can walk the whole list without ever touching the
  // mouse. It hangs off the cursor's own move event (which reports the row being moved TO) rather than watching cursorKey in an
  // effect — the growth is caused by the keypress, and doing it in the handler avoids a cascading render. Extending only ADDS keys,
  // so the cursor keeps its place.
  const lastRenderedKey = rendered.length > 0 ? rendered[rendered.length - 1].groupid : null;
  const onCursorMove = useCallback(
    (key: string) => {
      if (moreCount > 0 && key === lastRenderedKey) extend();
    },
    [moreCount, lastRenderedKey, extend],
  );

  const cursor = useListCursor({
    keys: cursorKeys,
    enabled: !loading && !error,
    onEnter: toggleDetail,
    onMove: onCursorMove,
    // 'center': the list moves under a highlight that sits mid-screen, the way the legacy grid felt — you always have the next few
    // cards in view rather than arrowing into the bottom edge. Trying this against the default 'nearest' (owner, 2026-07-27); the
    // cards are tall, which is what makes the difference noticeable here.
    scrollBlock: 'center',
  });

  // THE SELECTED PRODUCT — what the sticky menu acts on (owner, 2026-10-06, when the /product list was folded into this screen).
  // It IS the cursor: a click or an arrow puts it on a card, Escape or Reset takes it off, so mouse and keyboard can never disagree
  // about which product the menu will open. This reverses the 2026-09-24 rule that the mouse never showed a selection ("not sure
  // there is a need for a selection") — with a menu above the cards there now is one, and an invisible target behind a row of
  // buttons is the "right 95% of the time, silently wrong the rest" control ProductNavCards' header warns against. So the selected
  // card is always drawn, and the menu bar names it.
  // ONE MATCH IS SELECTED WITHOUT A CLICK: a search that lands on a single product (the dashboard box with a groupid or a pasted SKU,
  // the common case) lights the menu straight away, so Shopify Price / Amazon Order is one click from the search.
  // Derived, not set in an effect: nothing is stored until the operator actually picks something.
  const selectedKey = cursor.cursorKey ?? (sortedVisible.length === 1 ? sortedVisible[0].groupid : null);
  const selectedRow = useMemo(
    () => (selectedKey ? sortedVisible.find((r) => r.groupid === selectedKey) ?? null : null),
    [selectedKey, sortedVisible],
  );

  // CLICKING A CARD (owner, 2026-09-24). A click on EMPTY space opens or closes the card's Detail, the same as the arrow: the
  // whole card is the target, not just the chevron. A click on a control inside it (a size chip, the arrow, a button or link, the
  // picture) just does that control's job. A drag that selected some text (copying a code) is not a click and changes nothing. The
  // zoomed picture sits inside the card's DOM, so its overlay (data-list-cursor="off") counts as a control too; closing the zoom
  // must not also close the Detail behind it.
  // ANY click on a card — a control included — also SELECTS it (see selectedKey), so tapping a size chip and then a menu card acts
  // on the product whose size you just looked at.
  const onCardClick = useCallback((e: React.MouseEvent, groupid: string) => {
    cursor.setCursor(groupid);
    const target = e.target as Element;
    if (target.closest('button, a, input, select, textarea, label, [role="button"], [data-list-cursor="off"]')) return;
    if (window.getSelection()?.toString()) return;
    toggleDetail(groupid);
  }, [cursor, toggleDetail]);

  // Save the view just before a same-tab jump out of a card's Detail (see RETURN TO YOUR PLACE). Called from the click, so it records
  // exactly what is on screen at that moment.
  const saveReturn = useCallback((groupid: string) => {
    const el = document.querySelector(`[data-inv-card="${CSS.escape(groupid)}"]`);
    // WHERE THE CARD COMES BACK. Normally exactly where it sat on screen as you left, so the page looks untouched. But the menu is
    // sticky, so you can select a card, scroll on, and leave from the menu with that card far off-screen — and an exact return then
    // lands you somewhere the selected card isn't (owner, 2026-10-06: "should we also scroll to it?"). So when the card was not
    // meaningfully in view below the pinned menu, the return places it mid-screen instead (top-aligned under the menu when it is
    // taller than the screen, e.g. with Detail open).
    let anchorTop = 0;
    if (el) {
      const r = el.getBoundingClientRect();
      const menuH = document.querySelector('[data-inv-menu]')?.getBoundingClientRect().height ?? 0;
      const inView = r.bottom > menuH + 40 && r.top < window.innerHeight - 40;
      anchorTop = inView
        ? r.top
        : Math.max(menuH + 12, (window.innerHeight - Math.min(r.height, window.innerHeight)) / 2);
    }
    const snap: ReturnSnapshot = {
      at: Date.now(),
      steps, sizeFilter, sizeStrict, seasonFilter, qtyFilters, sortKey, sortDir,
      cut: [...cut],
      detailOpen: [...detailOpen],
      shown,
      anchor: groupid,
      anchorTop,
    };
    try { window.sessionStorage.setItem(RETURN_KEY, JSON.stringify(snap)); } catch { /* storage blocked: they just come back fresh */ }
    // ...and make the BROWSER's Back land on the snapshot too, not just the destination's "← Back" link. This history entry may still
    // carry the dashboard's ?q=, and a ?q= seed deliberately wins over a snapshot (it is a new question) — so the browser's Back would
    // rebuild only that first term, dropping every later step, the cuts and the selection. Rewriting this entry to selfUrl (same
    // ?from=/&back=, no q) before leaving makes both Backs the same return trip. A plain history rewrite rather than a router call:
    // nothing should re-render on the way out, and Next's router stays in step with replaceState.
    try { window.history.replaceState(window.history.state, '', selfUrl); } catch { /* cannot rewrite: browser Back re-seeds ?q= */ }
    // The browser's own Back scroll memory would put this entry back where the page was SCROLLED when you left — which is not
    // where the selected card is when you left from the sticky menu with it off-screen — and it can land AFTER the placement
    // loop (seen 2026-10-06 when the tab was in the background on return). scrollRestoration is per history entry, so 'manual' here
    // hands this one entry's scroll to the restore effect alone; every other page keeps the browser's normal behaviour.
    try { window.history.scrollRestoration = 'manual'; } catch { /* unsupported: the placement loop still runs */ }
  }, [steps, sizeFilter, sizeStrict, seasonFilter, qtyFilters, sortKey, sortDir, cut, detailOpen, shown, selfUrl]);

  // ...and put the operator back: scroll the card they left from to the same height on screen, with the keyboard cursor on it.
  //
  // ONE scroll is not enough (found in Chrome, 2026-09-24). On a same-tab return the list is not on the page yet when this first runs
  // (the app shell paints its loading state first), and Next's own navigation scroll-to-top can land after us. Either one left the
  // operator at the top of the list. So it keeps placing the card every frame for RESTORE_MS, which covers the shell, the list and the
  // open Detail settling its height. It stops at once if the operator scrolls, taps or presses a key, so it never fights a real hand
  // on the page. Runs once per return; the snapshot is cleared so a later visit opens fresh.
  // (Not data fetching: everything here is already in memory. This only moves the scroll position.)
  const restoredRef = useRef(false);
  const { setCursor } = cursor;
  useEffect(() => {
    if (!back || restoredRef.current || loading || error) return;
    restoredRef.current = true;
    clearReturn();
    // Cursor (= the selection) back on the card left from, so the menu and the arrows carry on from there.
    setCursor(back.anchor);
    // ...and take focus OFF the Contains box, which autoFocus grabbed on mount. A return is "carry on where I was", not a new search:
    // with the box focused the arrows typed into it instead of moving the cursor, and the browser scrolled the focused box back
    // into view (the top of the page) whenever the window regained focus, undoing the placement below (found 2026-10-06).
    containsRef.current?.blur();
    const RESTORE_MS = 1500;
    // Placed straight away, AND again for a fresh window once the page is VISIBLE if it isn't yet. A background tab (another window
    // in front) pauses animation frames, so the first window can run out before a frame is drawn, and the browser then settles the
    // scroll wherever it likes when the tab is shown (found 2026-10-06).
    let until = performance.now() + RESTORE_MS;
    let raf = 0;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', onVisible);
      until = performance.now() + RESTORE_MS;
      place();
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
      window.removeEventListener('mousedown', stop);
    };
    const place = () => {
      const el = document.querySelector(`[data-inv-card="${CSS.escape(back.anchor)}"]`);
      if (el) {
        const off = el.getBoundingClientRect().top - back.anchorTop;
        if (Math.abs(off) > 1) window.scrollTo({ top: window.scrollY + off, behavior: 'instant' });
      }
      if (performance.now() < until) raf = requestAnimationFrame(place);
      // Out of time: end the loop, but leave the visibility listener armed while the page is still hidden.
      else if (document.visibilityState === 'visible') stop();
    };
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    window.addEventListener('mousedown', stop);
    place();
    if (document.visibilityState !== 'visible') document.addEventListener('visibilitychange', onVisible);
    // No cleanup that cancels the loop: restoredRef makes a StrictMode re-run a no-op, so cancelling here would kill the only loop.
  }, [back, loading, error, setCursor]);

  // Auto-extend on scroll: a sentinel below the last card, watched with an IntersectionObserver. Re-armed on each `shown` change
  // because the sentinel moves down the page as the window grows. (No data fetching here — everything is already in memory; this only
  // decides how much of it is painted.)
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || moreCount === 0) return;
    const io = new IntersectionObserver(
      (entries) => { if (entries[0]?.isIntersecting) extend(); },
      { rootMargin: CHUNK_ROOT_MARGIN },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [moreCount, shown, extend]);

  // FIND: turn whatever is in the boxes into steps, then clear the boxes. Blank boxes are ignored.
  function onFind(e: React.FormEvent) {
    e.preventDefault();
    const next: FilterStep[] = [];
    // What the term means (quantity command / SKU-with-size / plain text) is decided by the shared parser, so a term typed here and
    // one arriving as ?q= from the dashboard search box behave identically. A matched quantity command consumes the term
    // (no text step); STOCK compares LOCAL stock only, SOLD the 30-day sold count. A size split off a pasted SKU narrows to that
    // style AND makes each card lead with that size's count / rack (owner, 2026-07-23) — but an explicitly typed Size box wins over it.
    const parsed = parseContains(contains);
    const containsTerm = parsed.term;
    const sizeFromTerm = parsed.size;
    const nextQty = parsed.qty;
    const nextSeason = parsed.season;
    if (containsTerm) next.push({ op: 'has', term: containsTerm });
    if (notContains.trim()) next.push({ op: 'not', term: notContains.trim() });
    const size = sizeInput.trim() || sizeFromTerm;
    if (next.length === 0 && !size && !nextQty && !nextSeason) return;

    // Strict (exclude sold-out) only when the size was typed in its own box; a size split off a pasted SKU is a targeted lookup, so
    // it must not hide the one style it points at just because that size is out.
    const nextStrict = !!sizeInput.trim();

    // START FRESH WHEN THE NARROWING WOULD EMPTY THE LIST (owner, 2026-07-27). Each Find normally narrows what is already on screen,
    // but the operator often uses the box to start a NEW hunt ("ARIZONA" … then "IVES"), and stacked on the old steps that can only
    // ever find nothing. So: probe the merged criteria first; if they match no styles AND something was already applied, treat this
    // Find as a brand-new entry — drop every existing step/size/qty/cut and run the new terms alone. Only if THAT is also empty does
    // "No styles match" appear. Probing (rather than reacting to an empty render) means the dead intermediate state never paints.
    const hadFilters = steps.length > 0 || sizeFilter !== null || activeQty.length > 0 || seasonFilter !== null;
    const mergedQty = nextQty ? { ...qtyFilters, [nextQty.metric]: nextQty } : qtyFilters;
    const merged: Criteria = {
      steps: [...steps, ...next],
      sizeTarget: size ? normSize(size) : sizeTarget,
      sizeStrict: size ? nextStrict : sizeStrict,
      qty: Object.values(mergedQty).filter(Boolean) as QtyFilter[],
      // A newly typed season REPLACES the standing one — there is only ever one season in force, so "WINTER" after "SUMMER" is a
      // change of mind, not an impossible both-at-once (which would match only the year-round 'Any' styles and look broken).
      season: nextSeason ?? seasonFilter,
    };
    // AN EMPTY LIST ALWAYS STARTS FRESH (owner, 2026-12-16: a search found nothing, the next one "is searching on an empty list"):
    // when nothing is on screen (no match, or every match cut) the next Find resets first, whatever the probe says. The probe counts
    // the CUTS too, so narrowing to only cut styles counts as empty as well.
    const emptyNow = visible.length === 0 && (hadFilters || cut.size > 0);
    const startFresh = emptyNow || (hadFilters && applyCriteria(indexed, merged).every((x) => cut.has(x.row.groupid)));

    if (startFresh) {
      setSteps(next);
      setQtyFilters(nextQty ? { [nextQty.metric]: nextQty } : {});
      setSizeFilter(size || null);
      setSizeStrict(size ? nextStrict : true);
      setSeasonFilter(nextSeason);
      setCut(new Set());
      // No announcement (owner, 2026-07-27): the breadcrumb already shows exactly the one step now in force, and the operator has the
      // rows they wanted — a banner explaining what didn't happen is just something to read.
    } else {
      if (nextQty) setQtyFilter(nextQty);
      if (nextSeason) setSeasonFilter(nextSeason);
      if (next.length > 0) setSteps((prev) => [...prev, ...next]);
      if (size) {
        setSizeFilter(size);
        setSizeStrict(nextStrict);
      }
    }
    setContains('');
    setNotContains('');
    setSizeInput('');
    // A Find changes WHICH products are listed, so it drops the selection rather than letting the cursor slide to whichever card
    // survived — the menu would then act on a product nobody picked. A Find that leaves one match re-selects it (see selectedKey).
    cursor.setCursor(null);
    containsRef.current?.focus();
  }

  // Cut one row from the view. (No row click to stop propagating from anymore — the card owns its own clicks — so this is a plain hide.)
  function onCut(groupid: string) {
    // Cutting the selected card drops the selection, for the same reason a Find does: the cursor would otherwise slide onto the next
    // card and the menu would quietly change product.
    if (cursor.cursorKey === groupid) cursor.setCursor(null);
    setCut((prev) => {
      const next = new Set(prev);
      next.add(groupid);
      return next;
    });
  }

  // Reset = back to the opening view: the WHOLE catalogue, newest first. Not a blank screen — the list is the resting state of this
  // screen now, so Reset is "show me everything again", the same thing the operator sees on arrival.
  function onReset() {
    setSteps([]);
    setContains('');
    setNotContains('');
    setSizeInput('');
    setSizeFilter(null);
    setSizeStrict(true);
    setQtyFilters({});
    setSeasonFilter(null);
    setSortKey('created');
    setSortDir('desc');
    setCut(new Set());
    // Drop the keyboard cursor and any open Detail (owner, 2026-07-28). Clearing the steps does NOT empty the underlying list — with no
    // filters `sortedVisible` is every style — so the cursor's row survives Reset and the highlight would reappear on the previous
    // hunt's row. Reset means "start again", so the place-keeping the cursor exists to provide is exactly what should go.
    cursor.setCursor(null);
    setDetailOpen(new Set());
    // Stamp the window with a key no criteria can produce, so it reads as one chunk again from a standing start.
    setWin({ key: '', n: CARD_CHUNK });
    // Reset also RE-READS the list from the DB, so stock figures are fresh at the start of a new hunt (owner — as in PowerBuilder).
    loadStyles();
    containsRef.current?.focus();
  }

  return (
    <AppShell backHref={from || undefined} backLabel={backLabel}>
      {/* ---- Command bar ---------------------------------------------------------------------------------------------------
          NOT sticky (owner, 2026-07-27, on trial). It used to stay pinned so the filter was always to hand mid-browse, but once the
          keyboard cursor arrived the bar sat still while cards streamed under it — too much happening at once to read comfortably
          while arrowing. Scrolling it away leaves the moving cards as the only thing moving. To pin it again: `sticky top-0 z-20`
          plus the solid backdrop (`bg-slate-50/95 backdrop-blur`) that stops cards showing through. */}
      <div className="-mx-4 mb-4 border-b border-slate-200 px-4 pb-3 pt-1">
        <form onSubmit={onFind} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Contains</label>
              <div className="relative">
                <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-2.5 h-5 w-5 text-slate-400" />
                <input
                  ref={containsRef}
                  value={contains}
                  onChange={(e) => setContains(e.target.value.toUpperCase())}
                  autoFocus
                  placeholder="e.g. ARIZONA"
                  className="w-full rounded-md border border-slate-300 py-2 pl-10 pr-3 text-sm uppercase placeholder:normal-case focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                />
              </div>
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Does not contain</label>
              <input
                value={notContains}
                onChange={(e) => setNotContains(e.target.value.toUpperCase())}
                placeholder="e.g. EVA"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase placeholder:normal-case focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            {/* Size — its own box. Filters on LOCAL stock in that size: this is the counter-service hunt, so the answer must be what is
                in the building. The chips beside it count total, so a filtered-out style can still be seen holding that size at Amazon
                when you scroll past it — the chip hover and lead line spell the split out. */}
            <div className="w-24">
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Size</label>
              <input
                value={sizeInput}
                onChange={(e) => setSizeInput(e.target.value)}
                inputMode="decimal"
                placeholder="e.g. 41"
                title="Show only styles with this size on the shelf (excludes stock at Amazon)"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <button type="submit" className="rounded-md bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700">
              Find
            </button>
            <button
              type="button"
              onClick={onReset}
              title="Clear the search and re-read stock from the database"
              className="flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <ArrowPathIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Reset
            </button>
            {/* Command cheatsheet toggle — quiet "i" rather than a permanent tip line (owner: the commands are a power feature, don't
                shout them at everyone). Opens the brief list below. */}
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              title="Search commands"
              aria-expanded={showHelp}
              className={`flex items-center rounded-md border px-2 py-2 ${showHelp ? 'border-slate-400 bg-slate-100 text-slate-600' : 'border-slate-300 text-slate-400 hover:bg-slate-50'}`}
            >
              <QuestionMarkCircleIcon className="h-5 w-5" />
            </button>
          </div>

          {/* The cheatsheet — hidden until the "i" is pressed. Kept VERY brief (owner); one line per command. Grows with more commands. */}
          {showHelp && (
            <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <div className="mb-1 font-medium uppercase tracking-wide text-slate-400">Commands — type in Contains, then Find</div>
              <ul className="space-y-1">
                <li>
                  <span className="font-mono text-slate-700">STOCK LESS 10</span> · <span className="font-mono text-slate-700">STOCK MORE 5</span>
                  <span className="text-slate-400"> — filter by local stock only (what is on our shelf)</span>
                </li>
                <li>
                  <span className="font-mono text-slate-700">SOLD LESS 3</span> · <span className="font-mono text-slate-700">SOLD MORE 10</span>
                  <span className="text-slate-400"> — filter by units sold in the last 30 days</span>
                </li>
                <li>
                  <span className="font-mono text-slate-700">WINTER</span> · <span className="font-mono text-slate-700">SUMMER</span>
                  <span className="text-slate-400"> — filter by season (year-round styles show in both)</span>
                </li>
              </ul>
            </div>
          )}

          {/* The style count + the applied steps, at the top where the operator uses them to decide whether to narrow again.
              KEPT SPARE (owner, 2026-10-06 — "I don't think we need this much detail"): just "N styles", what is on screen now (a cut
              moves it). The "Rows: N of 295" catalogue total, the keyboard hint and the | separators came out; the filter chips stay,
              as the only record of WHY the list is what it is. */}
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-slate-100 pt-3 text-sm">
            <span className="mr-1 whitespace-nowrap text-slate-500">
              <span className="font-semibold text-slate-800">{visible.length}</span>
              <span className="text-slate-400"> {visible.length === 1 ? 'style' : 'styles'}</span>
            </span>
            {/* PRICE THESE (owner, 2026-11-29 — lib/priceThese.ts, THE copy): the price cards for every style on screen, cuts
                left out, up to PRICE_THESE_MAX; over it greyed with "narrow to 20". Its own button beside the count, never the
                product menu's (which is the selected style only). */}
            {visible.length > 0 && (visible.length <= PRICE_THESE_MAX ? (() => {
              const hrefs = priceTheseHrefs(sortedVisible.map((r) => r.groupid), selfUrl, 'Inventory');
              const leave = () => saveReturn(selectedRow ? selectedRow.groupid : sortedVisible[0].groupid);
              const cls = 'font-medium text-brand-700 hover:underline';
              return (
                <span className="mr-1 whitespace-nowrap text-slate-500">
                  Price these:{' '}
                  <Link href={hrefs.shopify} onClick={leave} className={cls} title={`Shopify price cards for the ${visible.length} styles on screen`}>Shopify</Link>
                  <span className="text-slate-300"> · </span>
                  <Link href={hrefs.amazon} onClick={leave} className={cls} title={`Amazon price cards for every size of the ${visible.length} styles on screen`}>Amazon</Link>
                </span>
              );
            })() : (
              <span className="mr-1 whitespace-nowrap text-slate-400" title={`Price cards work on up to ${PRICE_THESE_MAX} styles at a time`}>
                Price these: narrow to {PRICE_THESE_MAX}
              </span>
            ))}
            {/* Only the STRICT size filter (typed in its own box) earns a removable chip here — it actually narrows the list, so its ✕
                changes the result. A size split off a pasted SKU narrows nothing (it only leads the one card with that size), so a
                removable "filter" chip would be a no-op affordance — ✕ leaves the same rows on screen (owner, 2026-07-23). That size is
                shown ON the card instead ("Size 38 — 0 on the shelf"); to drop it, Reset. */}
            {sizeFilter && sizeStrict && (
              <>
                <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                  Size {sizeFilter} · on the shelf
                  <button
                    type="button"
                    // Clearing hands focus straight back to Contains, so the next hunt starts by typing — same as the stock chip (owner).
                    onClick={() => { setSizeFilter(null); containsRef.current?.focus(); }}
                    title="Clear size filter"
                    className="ml-0.5 rounded text-indigo-400 hover:text-indigo-700"
                  >
                    <XMarkIcon className="h-3.5 w-3.5" />
                  </button>
                </span>
              </>
            )}
            {/* SEASON chip — same removable treatment as the others. Labelled "+ year-round" so it is visible on screen that the 'Any'
                styles are folded in, rather than being a rule you have to remember or go and read. */}
            {seasonFilter && (
              <>
                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
                  {seasonFilter} + year-round
                  <button
                    type="button"
                    onClick={() => { setSeasonFilter(null); containsRef.current?.focus(); }}
                    title="Clear season filter"
                    className="ml-0.5 rounded text-amber-400 hover:text-amber-700"
                  >
                    <XMarkIcon className="h-3.5 w-3.5" />
                  </button>
                </span>
              </>
            )}
            {/* STOCK / SOLD chips — real narrowing filters, so each earns a removable ✕ like the size chip: clearing changes the result.
                One chip per active metric; the ✕ clears just that metric and hands focus back to Contains for the next command (owner). */}
            {activeQty.map((f) => (
              <span key={f.metric} className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                  {f.metric === 'stock' ? 'Local' : 'Sold 30d'} {f.op === 'less' ? '<' : '>'} {f.n}
                  <button
                    type="button"
                    onClick={() => { clearQtyFilter(f.metric); containsRef.current?.focus(); }}
                    title={`Clear ${f.metric} filter`}
                    className="ml-0.5 rounded text-emerald-400 hover:text-emerald-700"
                  >
                    <XMarkIcon className="h-3.5 w-3.5" />
                  </button>
                </span>
              </span>
            ))}
            {steps.length > 0 && (
              <>
                {steps.map((s, i) => (
                  <span key={i} className="flex items-center gap-1.5">
                    {i > 0 && <span className="text-slate-300">›</span>}
                    <span
                      className={
                        s.op === 'has'
                          ? 'rounded bg-brand-50 px-2 py-0.5 font-medium text-brand-700'
                          : 'rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-500 line-through decoration-slate-400'
                      }
                    >
                      {s.op === 'not' && <span className="mr-0.5 no-underline">¬</span>}
                      {s.term}
                    </span>
                  </span>
                ))}
              </>
            )}

            {/* SORT — inside the command box, pushed to the RIGHT of the breadcrumb (ml-auto) so the filter badges keep the left (owner).
                Only shown once there is something to sort. Active key is filled and carries its ↑/↓; clicking it again reverses (onSort). */}
            {filtered.length > 0 && (
              <span className="ml-auto flex items-center gap-1 whitespace-nowrap">
                <span className="mr-0.5 text-xs text-slate-400">Sort</span>
                {SORTS.map((s) => {
                  const active = sortKey === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => onSort(s.key)}
                      className={
                        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition ' +
                        (active
                          ? 'border-brand-500 bg-brand-50 text-brand-700'
                          : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50')
                      }
                    >
                      {s.label}
                      {active && <span className="text-brand-500">{sortDir === 'asc' ? '↑' : '↓'}</span>}
                    </button>
                  );
                })}
              </span>
            )}
          </div>
        </form>
      </div>

      {/* ---- The product menu (owner, 2026-10-06) -------------------------------------------------------------------------
          Every other screen for the SELECTED product (see selectedKey), greyed until one is picked. Moved here from the retired
          /product list with the same look. STICKY, unlike the command bar above: the owner asked for it on /product ("I'm further
          down the list, click and then don't know what to do so I scroll up"), and what got the command bar unstuck — a tall
          pinned box with cards streaming under it while arrowing — is kept small here: one caption line and one row of buttons.
          bg matches the page so cards scrolling underneath do not show through. Inventory is excluded: it is this screen.
          onLeave saves the whole view first (saveReturn), so either Back lands on the same cards, filter, scroll and selection. */}
      {!loading && !error && (
        <div data-inv-menu className="sticky top-0 z-20 -mx-4 mb-3 border-b border-slate-200 bg-slate-100 px-4 pb-3 pt-1">
          {/* NO CAPTION LINE (owner, 2026-10-06). It said "Click a product to choose…" until picked, then named the product; both
              came out and the space went back to the cards. The highlighted card is what says which product the menu acts on. */}
          <ProductNavCards
            groupid={selectedRow ? selectedRow.groupid : null}
            from={selfUrl}
            exclude={['Inventory']}
            // Birkenstock isn't sold on Amazon, so its Amazon Order / Price fade out (owner, 2026-10-27). Same test as Amazon Order's
            // isBirkenstock.
            amazonOff={(selectedRow?.supplier || '').toUpperCase() === 'BIRKENSTOCK' ? 'Birkenstock — not sold on Amazon' : undefined}
            onLeave={() => { if (selectedRow) saveReturn(selectedRow.groupid); }}
          />
        </div>
      )}

      {/* ---- Results ----------------------------------------------------------------------------------------------------- */}
      {loading && <p className="text-sm text-slate-400">Loading stock…</p>}
      {error && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}


      {/* The browse. Shown from the first paint, whether or not anything is filtering — EVERY match gets a card, and `rendered` is
          just how far the window has been painted (see the header). */}
      {!loading && !error && (
        <div className="space-y-3">
          {rendered.map((r) => (
            <div
              key={r.groupid}
              data-inv-card={r.groupid}
              ref={cursor.itemRef(r.groupid)}
              onClick={(e) => onCardClick(e, r.groupid)}
              // scroll-mt is the clearance for the STICKY product menu (a card scrolled to the viewport top would otherwise sit
              // under it). 'center' scrolling barely uses it; it matters for any 'nearest'-style scroll.
              className={
                'group relative scroll-mt-36 cursor-pointer rounded-lg ' +
                (selectedKey === r.groupid ? 'ring-2 ring-brand-500' : '')
              }
            >
              {/* The "you are here" bar on the SELECTED card. The ring alone reads as focus; this reads across a room, which is the
                  actual job — the operator comes back from the racks and has to re-find their place at a glance. */}
              {selectedKey === r.groupid && (
                <div className="absolute left-0 top-0 z-10 h-full w-1 rounded-l-lg bg-brand-500" />
              )}
              <InvStyleCard
                row={r}
                sizeFilter={sizeFilter}
                detailOpen={detailOpen.has(r.groupid)}
                onToggleDetail={() => toggleDetail(r.groupid)}
                onLeave={() => saveReturn(r.groupid)}
                onCut={() => onCut(r.groupid)}
              />
            </div>
          ))}

          {/* The window's foot. The sentinel sits here and pulls the next chunk in as it nears the viewport, so scrolling just works;
              the line is what the operator sees while that happens, and "Show all" paints the remainder in one go for a Ctrl+F over
              the whole result. Rendered only while there IS more — at the end of the list there is nothing to say. */}
          {moreCount > 0 && (
            <div ref={sentinelRef} className="flex items-center justify-center gap-3 py-4 text-sm text-slate-400">
              <span>
                Showing {rendered.length} of {sortedVisible.length} — loading more…
              </span>
              <button
                type="button"
                onClick={showAll}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
              >
                Show all {sortedVisible.length}
              </button>
            </div>
          )}

          {/* Every match cut by hand: say so rather than leave a blank screen, and point at Reset — the one way back (no Restore). */}
          {visible.length === 0 && filtered.length > 0 && (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-400 shadow-sm">
              Everything here is cut. <button type="button" onClick={onReset} className="text-brand-600 underline">Reset</button> to start again.
            </div>
          )}
          {filtered.length === 0 && (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-400 shadow-sm">
              No styles match. <button type="button" onClick={onReset} className="text-brand-600 underline">Reset</button> to start again.
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
