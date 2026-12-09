'use client';
/*
=======================================================================================================================================
Page: /dashboard
=======================================================================================================================================
Purpose: The platform's front page. Guarded by AppShell.

DAILY IS THE MAIN THING (owner, 2026-10-26: "i want daily to be the main thing so its clear what to work on ... i dont want
duplicates"). The page reads top to bottom in order of importance:

  1. DAILY — the day's jobs, the first block on the page (one white surface, owner 2026-11-13 — the deep brand band went). SIZED BY WEIGHT (owner, 2026-10-26: "sales can be
     smaller"): the five jobs are equal tiles in one row; Sales is a compact figure in the band's header bar. Each says how much is waiting, so it is clear where to start:
       Sales      today's profit and units, all channels (GET /analytics-sales?window=today — the Sales screen's own headline).
                  Moved here from the menu (owner, 2026-10-26: "add sales to daily").
       Pricing    Shopify due · AMAZON TO PRICE — the counts of the home lists' Due view (GET /pricing-all-list, /amz-all-list — in
                  stock OR on a Repricing status list, 0-stock included, so nothing Repricing calls Due is missed; owner 2026-10-28),
                  each a link to its list. No cross-channel total, as on Repricing. AMAZON (docs/amz-buybox/PLAN.md decision 27,
                  2026-11-13 — owner: "remove the 1 number rule now ... leave with due and a secondary number of BUY BOX MOVES so they
                  can address them when have time. But they will focus on due down to zero"): the big number is the sizes DUE by review
                  date (Buy Box sizes are never due — THE one rule, server utils/amzDue.js), opening the due list; under it a quieter
                  line, "Buy Box moves n", the Chilled cards, opening the Amazon Pricing home. (For a few hours on 2026-11-13 it was one
                  number, "Amazon to price" = cards + due; a queue that refills hourly made it feel like going round in circles.) The Buy Box and Fast
                  sellers tiles left the Pricing group the same day (the Buy Box screen became the Amazon Pricing home; Fast sellers
                  was retired).
       Ordering   Amazon Order (no count — its Hot / Warm / Simmer presets are the work list).
       Selling    ONE card, the two figures to keep AS HIGH AS POSSIBLE (owner, 2026-11-06: "25% as high as possible, and the longer
                  term 40% as high as possible. Do one, will help the other" — and "combine the cards so not too much highlights"):
                  New stuff — prospect performance: of the SKUs first booked in on Goods In in 90 days, the % sold since (any channel)
                  (owner, 2026-11-05) (GET /process-overview — the same rows New Additions lists) -> New Additions;
                  Range — the Stock ladder's STEP 2 (Sold 90): of every SKU we hold, the % on step 2 (owner, 2026-11-15: "So it matches
                  our new screen"); new stock (step 1) pulls it down until it sells. Same request and key as Range (GET
                  /analytics-stock-ladder, rules utils/stockLadder.js) -> Range.
                  Selling a new SKU moves it into Range's sold part, so the first lifts the second. Range was tried as its own tile
                  beside New stuff first (the 2026-11-05 SKU HEALTH lesson: a whole-range figure can read as comparable — the shared card
                  and its heading say how they relate). Slow movers left the menu for it (no duplicates). CLEARANCE is NOT on Daily
                  (owner: "Clearance is a different thought") — it is the Slow movers front screen's last part.
       Prospects  finds on the list (same request as New stuff). Opens Prospects.
       AMZ loaded styles in stock with no size on Amazon, Birkenstock aside, still due a look (GET /amz-loaded-list, shared SWR
                  key with the screen). Opens /amz-loaded. Was a placeholder until the screen was built the same day.
     It replaced the /daily screen (that route now redirects here) and the Daily card that opened it — one home for the four.
  1b. SKU HEALTH strip — REMOVED 2026-11-05 (owner: "Take it off the dashboard"; "688 skus sold just sounds like a lot more" than New
     stuff's 25% — a whole-range count beside a new-arrivals % read as comparable). The screen stays on its Admin tile.
  2. SEARCH — the product lookup (components/ProductSearchBox). It sits ABOVE Daily, first on the page (owner, 2026-10-26).
  3. EVERYTHING ELSE — the menu, EVERY SCREEN ONCE (Sales is in Daily, so not here). Until 2026-10-26 screens were deliberately repeated across "mindset" groups
     and a second find-by-part row; the owner asked for no duplicates, so the two rows were merged into one set of groups, each
     screen filed where it is used, and anything in Daily taken out of the menu. Repricing's Status tab is the old "Winners" tile
     (both opened /segments), so that tile went. Each card opens in place, one at a time, with its contents named on the closed
     card. The Today card (/process, a map of the new-sizes funnel) was removed 2026-10-26 — Daily carries its numbers now.

NOT ADMIN (owner, 2026-11-20): a non-admin's dashboard is ONLY their five screens as big buttons (lib/userAccess.ts) — no search, no
Daily, no warnings, no menu (and none of their requests run). Admins see everything below as before. Who is which: Admin -> Users.

COMING BACK. Every menu tile links with `?from=<group id>`; AppShell points the header logo at /dashboard?g=<group id>, and this page
re-opens that group on arrival (read from the URL, nothing remembered between visits).
=======================================================================================================================================
*/

import { useState, type ComponentType, type SVGProps } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { useUrlParam } from '@/lib/useUrlParam';
import { useApiQuery } from '@/lib/useApiQuery';
import { useAdCost } from '@/lib/useAdCost';
import { SKU_HEALTH } from '@/lib/features';
import { getAmzImportLast, getAmzLoadedList, getBackupLast, getPricingDueCounts, getProcessOverview, getSalesReport, getShopifySellersList, getStockLadder } from '@/lib/api';
import { overstockPct } from '@/lib/stockLadder';
import { OVERSTOCK_UI } from '@/lib/features';
import ModuleTile from '@/components/ModuleTile';
import UpdateShopifyTile from '@/components/UpdateShopifyTile';
import ProductSearchBox from '@/components/ProductSearchBox';
import { useAuth } from '@/contexts/AuthContext';
import { NON_ADMIN_SCREENS } from '@/lib/userAccess';
import {
  ShoppingCartIcon, TagIcon, Squares2X2Icon, SignalIcon,
  UserGroupIcon, MegaphoneIcon, HandRaisedIcon, ClipboardDocumentListIcon, InboxArrowDownIcon, CalendarDaysIcon,
  CursorArrowRaysIcon, MapPinIcon, TruckIcon, DocumentMagnifyingGlassIcon, ArchiveBoxIcon, ArchiveBoxXMarkIcon,
  ChevronDownIcon, ChevronRightIcon, PresentationChartLineIcon, CubeIcon, SparklesIcon, ArrowsRightLeftIcon, ScaleIcon, SunIcon, CurrencyPoundIcon,
  ChartPieIcon, CalculatorIcon, CloudArrowDownIcon, CalendarIcon, ShoppingBagIcon, BuildingStorefrontIcon, PrinterIcon, PhotoIcon,
  RectangleStackIcon, LightBulbIcon, Cog6ToothIcon, InboxStackIcon, GlobeAltIcon, MagnifyingGlassIcon, UsersIcon, ArrowUpTrayIcon,
} from '@heroicons/react/24/outline';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

interface Tile {
  title: string;
  subtitle: string;      // the short line under the title; owner's wording to edit
  description: string;   // the full sentence — the tile's reference wording (not shown on the dashboard)
  href: string;          // ignored when `action` is set
  icon: Icon;
  // A card that DOES something instead of opening a screen — Update Shopify (components/UpdateShopifyTile.tsx).
  action?: 'update-shopify';
}

interface Group {
  id: string;            // also the ?from= / ?g= id — keep stable ('ops', 'reports' are linked from other screens)
  title: string;
  blurb: string;         // one line under the heading
  icon: Icon;
  tiles: Tile[];
}

/* =====================================================================================================================================
   THE MENU — every screen ONCE (owner, 2026-10-26). Daily's screens (the pricing cards, Amazon Order, New Additions, Prospects) are
   not in it. ORDER IS THE OWNER'S; don't sort. Since 2026-12-06 Daily's Pricing buttons open the CARDS, so the two pricing HOMES
   (Amazon Pricing — Buy Box strip, Search, lists, Send to Amazon; Shopify Pricing — the list) are no longer Daily screens and sit
   at the top of the Pricing group.
===================================================================================================================================== */
const GROUPS: Group[] = [
  {
    id: 'ops',
    title: 'Operations',
    blurb: 'Stock in, orders out, buying',
    icon: TruckIcon,
    tiles: [
      { title: 'Goods In', subtitle: 'Book in a delivery', description: "Book in what's arrived from a supplier and put it on the shelf.", href: '/goods-in', icon: InboxArrowDownIcon },
      { title: 'Customer Orders', subtitle: 'Fulfil what customers bought', description: "Fulfil what customers have bought — what's picked, what's short, what's waiting.", href: '/customer-orders', icon: UserGroupIcon },
      { title: 'Pick', subtitle: 'What to take off the shelf', description: 'What has to come off a shelf — customer picks, and stock to gather for Amazon.', href: '/pick', icon: HandRaisedIcon },
      { title: 'AMZ Shipment', subtitle: 'Pack the Amazon boxes', description: 'Pack what has been gathered on C3-Amazon into boxes for the next FBA shipment.', href: '/amz-shipment', icon: CubeIcon },
      { title: 'Shop Sale', subtitle: 'Record a sale in the shop', description: 'Record anything sold in the shop (CM3) — a product, in stock or not, or a misc item.', href: '/shop-sale', icon: BuildingStorefrontIcon },
      { title: 'Shopify Order', subtitle: 'What to buy in for the shelf', description: 'Read each style’s size curve — shelf stock, on order, Shopify sales — and order the sizes the shelf needs.', href: '/shopify-order', icon: ShoppingBagIcon },
      // Renamed from "Order Status" on the menu (owner, 2026-09-24) — beside Customer Orders, it has to say WHOSE order.
      { title: 'Supplier Orders', subtitle: 'What’s placed, what’s coming', description: "Place supplier orders and chase what's on its way.", href: '/order-status', icon: ShoppingCartIcon },
    ],
  },
  {
    id: 'pricing',
    title: 'Pricing',
    blurb: 'Groups, rules and price checks',
    icon: TagIcon,
    tiles: [
      // The two pricing homes (header, THE MENU — 2026-12-06): Daily's buttons go straight to the cards; these hold the rest.
      { title: 'Amazon Pricing', subtitle: 'Buy Box, search, lists', description: 'Where we win and lose the Buy Box, search any size into cards, the full lists, and Send to Amazon.', href: '/amz', icon: Squares2X2Icon },
      { title: 'Shopify Pricing', subtitle: 'Every style, one list', description: 'Every Shopify style in stock with its price and review date — Due on or off — and the price cards.', href: '/pricing', icon: TagIcon },
      // Style price (owner, 2026-11-18): one style, every size, every channel — set one price, adjust any cell, commit once.
      { title: 'Style price', subtitle: 'One style, every channel', description: 'Find a style, set one price on Shopify, Amazon and eBay, adjust any size, then send.', href: '/pricing/style-price', icon: CurrencyPoundIcon },
      { title: 'Shopify vs Amazon', subtitle: 'Find the prices that differ', description: 'Shopify’s price against Amazon’s dearest size in stock — higher, lower or the same — and match one side to the other.', href: '/pricing/vs-amazon', icon: ScaleIcon },
      { title: 'Collections', subtitle: 'Shopify collection tags', description: 'Put styles in Shopify collections, or take them out — up to 3 per style.', href: '/collections', icon: RectangleStackIcon },
      { title: 'Price Changes', subtitle: 'Recent moves, and what shifted', description: 'The latest price moves across Shopify & Amazon — before → after, who & when, and units sold since.', href: '/analytics/price-changes', icon: ArrowsRightLeftIcon },
    ],
  },
  {
    id: 'products',
    title: 'Products & stock',
    blurb: 'The range, where it sits, how it moves',
    icon: ArchiveBoxIcon,
    tiles: [
      { title: 'Inventory', subtitle: 'Browse without searching', description: 'Browse and filter the whole catalogue when you have no term to search for.', href: '/inventory', icon: ArchiveBoxIcon },
      { title: 'Location', subtitle: "What's on a rack", description: "Work from the shelf, not the product — what's on a rack, and moving stock on and off it.", href: '/locations', icon: MapPinIcon },
      { title: 'Add / Modify', subtitle: 'Edit or create a product', description: 'Find an existing product to edit, or create a new one.', href: '/products', icon: TagIcon },
      { title: 'Missing Images', subtitle: 'Products with one image', description: 'Every Shopify product with a single image, Winners and in-stock first.', href: '/images-missing', icon: PhotoIcon },
      { title: 'Stock Position', subtitle: 'Are we selling what we buy?', description: 'Stock in and out, 90-day stock against a year ago, stock held against stock sold.', href: '/analytics/stock-position', icon: ScaleIcon },
      // Range (owner, 2026-11-30): its % left Daily, so the screen's door is here (Products & stock, not Admin) — on no other group.
      // BACK IN USE (owner, 2026-12-06 — marked decommissioned earlier the same day, then "Un-Decommission that"): Daily's In stock
      // figure opens it too (its total). Overstocked is retired, so the description no longer names it.
      { title: 'Range', subtitle: 'Stock ladder', description: 'Every SKU held on the five stock ladder steps — new, sold, unsold, clearance.', href: '/analytics/slow-sizes', icon: PresentationChartLineIcon },
      // CLEARANCE (owner, 2026-12-06: "Clearance gets its own tile") — Range is a plain report now (no links), so this is the screen's
      // only door. Step 5 of the ladder worked by hand: Shopify · Amazon · eBay side by side (slow-sizes/clearance/page.tsx).
      { title: 'Clearance', subtitle: 'No sale for 9 months +', description: 'Every Clearance size with Shopify, Amazon and eBay side by side — clear the lot.', href: '/analytics/slow-sizes/clearance', icon: ArchiveBoxXMarkIcon },
      // Deep sellers (2026-11-06) is NOT a tile: it opens from Range's green panel (owner), like Range's own lists — one door, no duplicates.
      // Slow movers LEFT THE MENU 2026-11-06 for the Daily Range card; that card left Daily 2026-11-30, so Range is the tile above.
      // eBay listings (2026-11-01) — read only for now: what's live on eBay, checked against our stock. Next to Slow movers: eBay is
      // where the clearance stock goes.
      { title: 'eBay listings', subtitle: "What's live on eBay", description: 'Every live eBay listing, read from eBay and checked against our stock and the postage rules.', href: '/ebay', icon: GlobeAltIcon },
      { title: 'Seasons', subtitle: 'Summer, winter or all year', description: 'Each style’s year of sales against its season — re-season in bulk.', href: '/seasons', icon: CalendarIcon },
      { title: 'Brands', subtitle: 'What each brand earned', description: 'Revenue, profit and margin per brand over the last year or six months.', href: '/brands', icon: ChartPieIcon },
      { title: 'Shop Labels', subtitle: 'Print shop price labels', description: 'Pick styles and print their price labels for the shop.', href: '/shop-labels', icon: PrinterIcon },
      // Rieker stock (owner, 2026-12-08: "in products and stock … a section/button that runs the scripts for updating rieker stock and
      // rankings") — "load the Rieker list" from a screen. On no other group.
      { title: 'Rieker stock', subtitle: 'Load the stock list PDF', description: 'Load Rieker’s stock list — Can’t get set on Rieker and Remonte sizes — then refresh the Amazon rankings.', href: '/supplier-stock', icon: ArrowUpTrayIcon },
    ],
  },
  {
    id: 'birk',
    title: 'Birkenstock',
    blurb: 'Order it, track it, keep sizes in',
    icon: CalendarDaysIcon,
    tiles: [
      { title: 'Birk Order Book', subtitle: 'Next season’s order sheet', description: 'Sold in 365 days against what we hold, size by size.', href: '/birkenstock', icon: CalendarDaysIcon },
      { title: 'Birk Tracker', subtitle: 'Placed to delivered', description: 'Track the Birkenstock order from placed to landed.', href: '/birk-tracker', icon: TruckIcon },
      { title: 'Birk Availability', subtitle: 'Size range', description: 'How many Birkenstock styles are core-size complete in stock right now.', href: '/analytics/birk-availability', icon: PresentationChartLineIcon },
    ],
  },
  {
    id: 'google',
    title: 'Google',
    blurb: 'Campaigns, and what the spend earns',
    icon: CursorArrowRaysIcon,
    tiles: [
      { title: 'Google Ads', subtitle: 'Shopping campaigns and spend', description: 'Sort products into Shopping campaigns — spend, profit after ad spend.', href: '/google-ads', icon: CursorArrowRaysIcon },
      { title: 'Ad Efficiency', subtitle: 'What survives Google spend', description: "How much of each month's Shopify profit survived Google ad spend.", href: '/analytics/ad-efficiency', icon: ScaleIcon },
      { title: 'Ad Daily', subtitle: 'Spend vs sales, day by day', description: 'Google spend against Shopify sales, day by day over a fortnight.', href: '/analytics/ad-daily', icon: SunIcon },
      // SEO (2026-11-07): the tracker first (free sales, visits vs 30 a day), then its Birkenstock work list. READ ONLY.
      { title: 'SEO', subtitle: 'Sales we didn’t pay Google for', description: 'Free sales and visits against last year, then the Birkenstock work list.', href: '/seo', icon: MagnifyingGlassIcon },
    ],
  },
  {
    // id stays 'reports' (it was Back Office's id) so existing ?from=reports / ?g=reports links still open a group.
    id: 'reports',
    title: 'Admin',
    blurb: 'Data updates, month end, the daily post',
    icon: Cog6ToothIcon,
    tiles: [
      { title: 'Update Shopify', subtitle: 'Pull in new orders now', description: 'Run the Shopify order update now rather than waiting for the scheduled run.', href: '/customer-orders', icon: CloudArrowDownIcon, action: 'update-shopify' },
      { title: 'Amazon status', subtitle: 'Read from Amazon automatically', description: 'Amazon sales, FBA stock, prices, returns and fees come in by themselves — check they are, and last night’s listings check.', href: '/update-amazon', icon: SignalIcon },
      { title: 'Finance', subtitle: 'Close the month', description: 'Close the month: Amazon, Shopify, PayPal and the shop, out to the two QuickFile files.', href: '/finance', icon: CalculatorIcon },
      // Portfolio (/segments) — was Repricing in the Pricing group; moved here 2026-11-13 (owner: "It is more like a finance screen").
      { title: 'Portfolio', subtitle: 'Winners, steady, new, losers', description: 'Winners, steady, new and losers per channel, stock now, winners by brand and 12-month revenue.', href: '/segments', icon: Squares2X2Icon },
      { title: 'Facebook', subtitle: 'Social post', description: 'Queue and publish the daily Facebook post.', href: '/social', icon: MegaphoneIcon },
      // Hidden while SKU_HEALTH is false (lib/features.ts, owner 2026-11-05).
      ...(SKU_HEALTH ? [{ title: 'SKU health', subtitle: 'Sellers, stock and what has not sold', description: 'Three numbers: SKUs that sold in 90 days, SKUs in stock, and SKUs not sold in 12 months.', href: '/sku-health', icon: PresentationChartLineIcon }] : []),
      { title: 'Log', subtitle: 'Who did what, and when', description: 'Every Goods In, stock adjustment, order sync and import. Search and filter by section or person.', href: '/analytics/activity-log', icon: DocumentMagnifyingGlassIcon },
      // Users (owner, 2026-11-20): admin sees every screen, not admin only the five warehouse screens (lib/userAccess.ts).
      { title: 'Users', subtitle: 'Who can see everything', description: 'Switch each login between admin (every screen) and not admin (the five warehouse screens only).', href: '/users', icon: UsersIcon },
    ],
  },
];

export default function DashboardPage() {
  // Re-open the group you left from (?g=, see the header). An unknown id just leaves the menu closed.
  const g = useUrlParam('g');
  const urlGroup = g && GROUPS.some((x) => x.id === g) ? g : null;
  // undefined = no click yet, so the ?g= group (or nothing) shows; null = every group closed.
  const [chosenId, setOpenId] = useState<string | null | undefined>(undefined);
  const openId = chosenId === undefined ? urlGroup : chosenId;
  const { isAdmin } = useAuth();

  if (isAdmin === false) {
    return (
      <AppShell>
        <StaffButtons />
      </AppShell>
    );
  }

  return (
    <AppShell>
      {/* Search first, then Daily (owner, 2026-10-26: "put the search bar above daily"). */}
      <div className="mb-6">
        <ProductSearchBox />
      </div>

      <Daily />

      <AmzReadWarning />
      <AmzHistoryWarning />
      <BackupWarning />

      {/* Two rows of three; each row's panel opens directly under it. No heading (owner, 2026-11-01: remove "Everything else") —
          the first row keeps the gap below Daily that the heading used to give. */}
      {[0, 3].map((i) => (
        <div key={i} className={i === 0 ? 'mt-8' : 'mt-3'}>
          <GroupRow groups={GROUPS.slice(i, i + 3)} openId={openId} onToggle={setOpenId} />
        </div>
      ))}
    </AppShell>
  );
}

/* =====================================================================================================================================
   NOT ADMIN — the five warehouse screens as big buttons, nothing else (owner, 2026-11-20). Big enough to hit from a step away at the
   bench; the list and its order are lib/userAccess.ts.
===================================================================================================================================== */
function StaffButtons() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {NON_ADMIN_SCREENS.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          className="group flex min-h-[11rem] flex-col items-center justify-center gap-3 rounded-2xl bg-white p-6 text-center shadow-sm outline-none ring-1 ring-slate-200 transition hover:shadow-md hover:ring-2 hover:ring-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-500 group-hover:text-white">
            <s.icon className="h-7 w-7" />
          </span>
          <span className="text-xl font-semibold tracking-tight text-slate-900">{s.label}</span>
          <span className="text-sm text-slate-500">{s.subtitle}</span>
        </Link>
      ))}
    </div>
  );
}

/* =====================================================================================================================================
   DAILY — the hero. One white surface: Sales as a compact figure in its header bar, then the five jobs as equal cells on hairlines, each with how much is waiting. Counts load on their own
   (the menu never waits for them); a count that fails shows a dash, never an error over the page.
===================================================================================================================================== */
function Daily() {
  const due = useApiQuery('dashboard-pricing-due', () => getPricingDueCounts());
  // The new SKUs New Additions lists (GET /process-overview) — the tile's figure is counted from the same rows.
  const overview = useApiQuery('process-overview', () => getProcessOverview());
  // PROSPECT PERFORMANCE (owner, 2026-11-05): of every SKU FIRST booked in on Goods In in the last 90 days, the % that has made a sale
  // (any channel, eBay included). Once sold it is ticked off — buying or selling more changes nothing; new stock landing pulls it down
  // on purpose ("tells me to slow down getting new stuff until the percentage is healthy"). Rules: bcweb-server/utils/processMap.js →
  // NEW_SKUS_SQL. New Additions lists the same SKUs (2026-11-05).
  const newSkus = overview.data ? overview.data.newSkus : null;
  const soldPct = newSkus ? `${newSkus.total > 0 ? Math.round((newSkus.sold / newSkus.total) * 100) : 0}%` : null;
  const prospects = overview.data ? overview.data.prospects : null;
  // RANGE = the Stock ladder's STEP 2 (owner, 2026-11-15): of every SKU we hold, the % on step 2 (Sold 90) — the same request and key
  // as Range's screen, so the two always agree. Up only when SKUs sell; new stock (step 1) pulls it down until it sells, the same
  // signal New stuff gives. (Was Slow movers' Sold part, lib/slowBands, 2026-11-06 — that also counted restocks not yet sold.)
  const ladder = useApiQuery('analytics-stock-ladder', () => getStockLadder());
  // OVERSTOCK (owner, 2026-11-26; the figure redefined 2026-12-06, docs/overstock/PLAN.md decision 12): THE OVERSTOCK HEADLINE — the
  // pairs that won't be gone 90 days after their delivery, as a % of the pairs we hold now in the sizes being judged (lib/stockLadder →
  // overstockPct, the same % Range shows). This one is to keep LOW. Opens the OVERSTOCK LIST (/analytics/overstock — owner, 2026-12-06:
  // the over-buy first, a price click second; was the two-door page Amazon | Shopify cards, which confused him).
  const overOf = ladder.data?.overstocked;
  const overN = overstockPct(overOf);
  const overPct = overN !== null ? `${overN}%` : null;
  // Today's headline from the Sales screen's own route (all channels). limit 1: only the summary is read, not the lines.
  const sales = useApiQuery('dashboard-sales-today', () => getSalesReport({ window: 'today', limit: 1 }));
  const today = sales.data?.summary ?? null;
  // Less the estimated Google ad cost, as on the Sales screen (lib/useAdCost.ts).
  const ads = useAdCost({ channel: 'all', window: 'today', searchActive: false, summary: today });
  const todayProfit = today ? today.profit - (ads.cost ?? 0) : null;
  // Shared with the AMZ loaded screen (same key) — its due count is the styles not looked at yet (or whose date has come round).
  const amzLoaded = useApiQuery('amz-loaded-list', () => getAmzLoadedList());
  const amzLoadedDue = amzLoaded.data ? amzLoaded.data.filter((r) => !r.parked).length : null;
  // Shared with Shopify Order's Sellers view (same key) — Missed is the server's rule, so the tile and the list can't disagree.
  const sellers = useApiQuery('shopify-sellers-list', () => getShopifySellersList());
  const shopifyMissed = sellers.data ? sellers.data.missed_count : null;

  return (
    <section aria-labelledby="daily-heading" className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      {/* Header bar: the title, and SALES as a compact figure — a glance, not a job (owner, 2026-10-26: "sales can be smaller"). */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-brand-500" />
          <h1 id="daily-heading" className="text-xl font-semibold tracking-tight text-slate-900">Daily</h1>
          <p className="hidden text-sm text-slate-500 sm:block">The numbers are what&apos;s waiting.</p>
        </div>
        <Link
          href="/analytics/sales"
          className="group inline-flex items-baseline gap-2 rounded-full bg-slate-50 px-4 py-1.5 text-sm text-slate-500 outline-none ring-1 ring-inset ring-slate-200 transition hover:bg-white hover:ring-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <span className="font-medium text-slate-700">Sales today</span>
          <span className="text-base font-semibold tabular-nums text-slate-900">{todayProfit !== null ? gbp(todayProfit) : '–'}</span>
          <span>profit{today ? ` on ${today.unitsNet} units` : ''}</span>
          <ChevronRightIcon className="h-4 w-4 self-center text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
        </Link>
      </div>

      {/* THE JOBS — five equal cells on hairline dividers (gap-px over a slate fill), one white surface rather than a coloured band
          (owner, 2026-11-13: the blue band and its gradient were "not good"; colour stays a small mark — the dot by the title). */}
      {/* Widths on a 12-col grid (owner, 2026-11-26: Selling's three % were squashed — take room from Prospects / AMZ loaded): the
          three-box cells (Pricing, Selling) get 3, the one- and two-box cells 2. */}
      <div className="grid grid-cols-1 gap-px bg-slate-100 sm:grid-cols-2 lg:grid-cols-12">
        {/* PRICING — two lists, two counts, two links (no cross-channel total). */}
        <div className={jobCell + ' lg:col-span-3'}>
          <TileHead icon={Squares2X2Icon} title="Pricing" sub="Prices to look at" />
          <div className="mt-auto grid grid-cols-3 gap-2 pt-4">
            {/* STRAIGHT TO THE CARDS (owner, 2026-12-06: "we no longer use lists. We always use cards now" … "point them straight at the
                cards"): Shopify → the Shopify price cards on Due; Amazon → the Due cards; Buy Box → the Buy Box cards (New · Raise · Cut).
                Each Back returns here. The two homes (/pricing list, /amz tiles) stay in the menu for search, the full lists and Send to
                Amazon (prices also go to Amazon at the next Update Orders). Was: Shopify → the list; Amazon and Buy Box → the Amazon home. */}
            <CountLink href={`/pricing/cards?from=${encodeURIComponent('/dashboard')}`} label="Shopify" n={due.data?.shopify ?? null} unit="due" />
            {/* AMAZON (decision 27, owner 2026-11-13): DUE (by review date, worked to zero) and BUY BOX MOVES (the Chilled cards)
                side by side; each says under it how many it worked today. BOTH open the Amazon Pricing home (owner, 2026-11-13: "same
                navigation as its neighbour") — Due's tile there opens the Due cards; the list is under Look up. */}
            <CountLink href={`/amz/due-cards?from=${encodeURIComponent('/dashboard')}&back=Dashboard`} label="Amazon" n={due.data?.amazon ?? null} unit="due" done={due.data?.amazonDoneDue ?? null} />
            <CountLink href={`/amz/buybox/deck?from=${encodeURIComponent('/dashboard')}`} label="Buy Box" n={due.data?.amazonMoves ?? null} unit="moves" done={due.data?.amazonDoneMoves ?? null} />
          </div>
        </div>

        {/* ORDERING — two screens, two links, like Pricing (owner, 2026-10-27: "will have to choose which one they want"). Amazon has
            no count; Shopify's is the Sellers view's Sold out (missed in code) — sold in 30 days with nothing local, on order or at FBA. */}
        <div className={jobCell + ' lg:col-span-2'}>
          <TileHead icon={ClipboardDocumentListIcon} title="Ordering" sub="What needs buying in or sending" />
          <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
            <Link
              href="/amazon-order"
              className={innerBox}
            >
              <span className={innerLabel}>Amazon</span>
              <span className="mt-auto block pt-1 text-sm font-semibold text-brand-600">Open Amazon Order</span>
            </Link>
            <CountLink href="/shopify-order" label="Shopify" n={shopifyMissed} unit="sizes sold out" />
          </div>
        </div>

        {/* SELLING — the two figures to keep AS HIGH AS POSSIBLE, one card (owner, 2026-11-06: "25% as high as possible, and the
            longer term 40% as high as possible. Do one, will help the other"): New stuff — of the new SKUs (first in 90 days) the %
            sold -> New Additions; Range — of every size we hold the % sold in the last 90 days -> the Slow movers front screen. Selling
            a new SKU moves it into the Range's sold part, so pushing the first lifts the second. */}
        <div className={jobCell + ' lg:col-span-3'}>
          {/* Range's % taken off Daily (owner, 2026-11-30): New stuff and Overstock only; Range opens from the Admin group. */}
          {/* OVERSTOCK RETIRED 2026-12-06 (lib/features.ts → OVERSTOCK_UI): New stuff only. */}
          {/* PROFESSIONAL WORDING (owner, 2026-12-06: "re-word … New Stuff. Lets use a more professional wording"): the tile is named after
              its screen, New Additions; the figure is its SELL-THROUGH — the share of the new sizes sold. Was "Selling" / "New stuff" /
              "n of m new". */}
          {/* IN STOCK beside Sell-through (owner, 2026-12-06: "a total … unique skus so we can see what we have in total to sell and decide to
              push prospects or not" — "Whole range. Everything we have." — "under the sell through section. It goes down as we sell. We
              use prospects and add stock to increase."): every SKU held, any brand, local + Amazon, pairs under it — the Range screen's
              total (held, from the stock ladder request read above), so the two can't disagree. Opens Range, where the number lives.
              Tried first on the Prospects tile (same day) — moved here at the owner's word. The Prospects screen still has no link to
              our stock but the DUPLICATE warning. */}
          <TileHead icon={SparklesIcon} title="New Additions" sub={OVERSTOCK_UI ? 'Sell-through high, Overstock low' : 'New sizes sold, and all we hold'} />
          <div className={'mt-auto grid gap-2 pt-4 ' + (OVERSTOCK_UI ? 'grid-cols-3' : 'grid-cols-2')}>
            <CountLink href="/analytics/new-additions" label="Sell-through" n={soldPct} unit={newSkus ? `${newSkus.sold} of ${newSkus.total} new sizes sold (90 days)` : 'new sizes'} />
            <CountLink href="/analytics/slow-sizes" label="In stock" n={ladder.data ? ladder.data.held.skus.toLocaleString('en-GB') : null}
              unit={ladder.data ? `SKUs · ${ladder.data.held.units.toLocaleString('en-GB')} pairs` : 'SKUs'} />
            {OVERSTOCK_UI && <CountLink href="/analytics/overstock" label="Overstock" n={overPct}
              unit={overOf && overOf.judged !== undefined ? `${overOf.over.toLocaleString('en-GB')} of ${overOf.judged.toLocaleString('en-GB')} pairs` : 'pairs'} />}
          </div>
        </div>

        {/* PROSPECTS and AMZ LOADED — one figure each, in the SAME inner box as the paired cards (owner, 2026-11-06: "align the 7 and 0
            … to match the other boxes"), so every number on Daily sits at one height and size. */}
        <div className={jobCell + ' lg:col-span-2'}>
          <TileHead icon={LightBulbIcon} title="Prospects" sub="New products to look into" />
          <div className="mt-auto grid grid-cols-1 gap-2 pt-4">
            <CountLink href="/prospects" label="On the list" n={prospects} unit="finds" />
          </div>
        </div>

        <div className={jobCell + ' sm:col-span-2 lg:col-span-2'}>
          <TileHead icon={InboxStackIcon} title="AMZ loaded" sub="In stock, not on Amazon yet" />
          <div className="mt-auto grid grid-cols-1 gap-2 pt-4">
            <CountLink href="/amz-loaded" label="To look at" n={amzLoadedDue} unit="styles" />
          </div>
        </div>
      </div>
    </section>
  );
}

/* =====================================================================================================================================
   AMAZON SIZE HISTORY WARNING — shown ONLY when the history has gone stale: more than 3 days with no FBA Inventory import (owner,
   2026-11-03: Update Amazon's status line + a dashboard warning, so it isn't forgotten). When all is well it renders nothing, so Daily
   doesn't get busier. Same read (and SWR key) as the Update Amazon screen's status line.
===================================================================================================================================== */
function AmzHistoryWarning() {
  const last = useApiQuery('amz-import-last', getAmzImportLast);
  const h = last.data?.history ?? null;
  // The red Amazon read warning below says it first (a stale history means a read has stopped) — never both.
  if (!h || !h.stale || (last.data?.amazonApi?.problems?.length ?? 0) > 0) return null;
  return (
    <Link
      href="/update-amazon"
      className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 outline-none transition hover:border-amber-400 focus-visible:ring-2 focus-visible:ring-amber-200"
    >
      <span className="font-semibold">No Amazon stock reading for {h.daysSince} days</span>
      <span className="text-amber-800">Last {h.lastDay}. The automatic Amazon stock read isn&apos;t running — see Update Amazon for the error. These days have no stock or price history.</span>
      <ChevronRightIcon className="ml-auto h-4 w-4 self-center text-amber-600" />
    </Link>
  );
}

/* =====================================================================================================================================
   AMAZON READ WARNING — red, shown ONLY when an automatic Amazon read needs attention (owner, 2026-11-09, with the uploads gone):
   its last attempt failed (stock / orders in Update orders, or a nightly report), or the nightly job hasn't run for 36 hours.
   Server-side rule (routes/amz-import-last.js → problems); same read and SWR key as the Amazon status screen it links to.
===================================================================================================================================== */
function AmzReadWarning() {
  const last = useApiQuery('amz-import-last', getAmzImportLast);
  const problems = last.data?.amazonApi?.problems ?? [];
  if (problems.length === 0) return null;
  return (
    <Link
      href="/update-amazon"
      className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-900 outline-none transition hover:border-red-400 focus-visible:ring-2 focus-visible:ring-red-200"
    >
      <span className="font-semibold">Amazon data not coming in</span>
      <span className="text-red-800">{problems.join(' · ')}. See Amazon status for the error.</span>
      <ChevronRightIcon className="ml-auto h-4 w-4 self-center text-red-600" />
    </Link>
  );
}

/* =====================================================================================================================================
   DATABASE BACKUP WARNING — shown ONLY when the nightly backup needs attention (owner, 2026-11-08): the last run FAILED, no good backup
   for 2 days, or none has ever reported. The crontab has no MAILTO, so this is the only place a failed backup is seen (in 2026 backups
   silently stopped reaching Google Drive for 109 days). Red, not amber: without a backup a bad day can't be undone. It needs the VPS —
   the fix is never on this screen — so it links to the Activity log, where the 'Backup' rows say what went wrong.
===================================================================================================================================== */
function BackupWarning() {
  const q = useApiQuery('backup-last', getBackupLast);
  const b = q.data ?? null;
  if (!b || !b.stale) return null;
  const head = b.lastFailed ? 'Last night’s database backup FAILED'
    : b.lastOk ? `No database backup for ${b.daysSince} days` : 'No database backup has reported yet';
  const detail = b.lastFailed ? `${b.lastFailed.log}. ${b.lastOk ? `Last good backup ${b.lastOk}.` : ''}`
    : b.lastOk ? `Last good backup ${b.lastOk}. The backup runs at 1am — check it on the server.`
      : 'The backup reports here after each night’s run (1am). If this stays, check the backup on the server.';
  return (
    <Link
      href="/analytics/activity-log"
      className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm text-rose-900 outline-none transition hover:border-rose-400 focus-visible:ring-2 focus-visible:ring-rose-200"
    >
      <span className="font-semibold">{head}</span>
      <span className="text-rose-800">{detail}</span>
      <ChevronRightIcon className="ml-auto h-4 w-4 self-center text-rose-600" />
    </Link>
  );
}

// Daily's look (owner, 2026-11-13 refresh, frontend-design pass): one white surface, cells on hairlines, inner boxes as soft grey wells
// that take a brand edge on hover. THE NUMBERS ARE THE ONE LOUD THING — everything around them is quiet: plain icons (no tinted chips),
// sentence-case labels (no all caps), no hover shadows. Shared so the Ordering link box and the count boxes can't drift apart.
const jobCell = 'flex flex-col bg-white p-5';
// ONE HEIGHT FOR EVERY INNER BOX (owner, 2026-12-06: "have the same height for internal boxes please") — fixed, so a box with the
// "✓ n" line (Pricing's Amazon / Buy Box) and one without, or the Open Amazon Order box, are all the same; CountLink keeps an empty
// line where "✓ n" would be, so every big number sits at one height too.
const innerBox = 'flex h-[7.5rem] flex-col items-center rounded-xl bg-slate-50 px-3 py-3 text-center outline-none ring-1 ring-inset ring-slate-200/70 transition-colors hover:bg-white hover:ring-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500';
const innerLabel = 'block text-xs font-medium text-slate-500';

function TileHead({ icon: I, title, sub }: { icon: Icon; title: string; sub: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <I aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-snug text-slate-900">{title}</h2>
        <p className="mt-0.5 text-xs leading-snug text-slate-500">{sub}</p>
      </div>
    </div>
  );
}

function gbp(v: number) {
  return `${v < 0 ? '-' : ''}£${Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}


// One channel's count inside the Pricing tile — its own link.
// Every inner box on Daily is centred — label, figure, unit (owner, 2026-11-06: "center those inner values and text inside their box").
// done (Amazon only, owner 2026-11-13 — "so she knows she's done some Buy Box today too"): sizes worked today, a line under the unit —
// green "✓ n" once something is done today (hover: "n done today"), a grey "✓ 0" before — no word, the boxes are narrow; so the two Amazon boxes stay the same height.
function CountLink({ href, label, n, unit, done }: { href: string; label: string; n: number | string | null; unit: string; done?: number | null }) {
  return (
    <Link
      href={href}
      className={innerBox}
    >
      <span className={innerLabel}>{label}</span>
      {/* Nothing waiting reads faint (a 0, or the dash while loading), so the eye lands only on the numbers that are work. */}
      <span className={'mt-1 block text-3xl font-semibold tabular-nums leading-none tracking-tight ' + (n === null || n === 0 ? 'text-slate-300' : 'text-slate-900')}>{n === null ? '–' : n}</span>
      <span className="mt-1.5 block text-xs text-slate-500">{unit}</span>
      {done !== undefined ? (done
        ? <span className="block text-xs font-medium text-emerald-700" title={`${done} done today`}>✓ {done}</span>
        : <span className="block text-xs text-slate-400" title="None done today yet">✓ 0</span>)
        : <span className="invisible block text-xs" aria-hidden>✓ 0</span>}
    </Link>
  );
}

// A row of menu cards with its expand-in-place panel below. Group cards name their contents, so you can see where a screen lives
// without opening anything.
function GroupRow({ groups, openId, onToggle }: { groups: Group[]; openId: string | null; onToggle: (id: string | null) => void }) {
  const open = groups.find((g) => g.id === openId) ?? null;
  const card = 'flex h-full flex-col rounded-2xl border bg-white p-4 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-brand-500 ';
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {groups.map((g) => {
          const isOpen = g.id === openId;
          return (
            <button
              key={g.id}
              type="button"
              // Clicking the open group closes it — the same click puts the page back.
              onClick={() => onToggle(isOpen ? null : g.id)}
              aria-expanded={isOpen}
              aria-controls={'group-panel-' + g.id}
              className={card + (isOpen ? 'border-brand-500 shadow-md ring-1 ring-brand-500' : 'border-slate-200 shadow-sm hover:border-slate-300 hover:shadow-md')}
            >
              <div className="flex items-center gap-3">
                <span className={'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ' + (isOpen ? 'bg-brand-500 text-white' : 'bg-brand-50 text-brand-600')}>
                  <g.icon className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-semibold leading-snug text-slate-900">{g.title}</h3>
                <ChevronDownIcon className={'ml-auto h-4 w-4 text-slate-400 transition-transform ' + (isOpen ? 'rotate-180' : '')} />
              </div>
              <p className="mt-2 text-xs leading-snug text-slate-500">{g.blurb}</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">{g.tiles.map((t) => t.title).join(', ')}</p>
            </button>
          );
        })}
      </div>

      {/* THE PANEL — one, full width below the row. */}
      {open && (
        <section id={'group-panel-' + open.id} className="mt-3 rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {open.tiles.map((t) => t.action === 'update-shopify' ? (
              <UpdateShopifyTile key={open.id + t.title} title={t.title} subtitle={t.subtitle} />
            ) : (
              // `?from=` is the return ticket AppShell reads (see the header).
              <ModuleTile
                key={open.id + t.href}
                title={t.title}
                subtitle={t.subtitle}
                href={t.href + (t.href.includes('?') ? '&' : '?') + 'from=' + open.id}
                icon={t.icon}
                live
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
