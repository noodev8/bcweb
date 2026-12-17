/*
=======================================================================================================================================
Module: src/lib/api.ts
=======================================================================================================================================
Purpose: The single axios instance + typed client functions for talking to the bcweb-server API. Implements the API-RULES
         frontend contract exactly:
           - Every server response is HTTP 200 with a `return_code`. So we branch on return_code, NOT on HTTP status.
           - Client functions NEVER throw on API-level errors (non-SUCCESS return_code). They return a structured
             ApiResult<T> = { success, data?, error?, return_code? } and let the calling component decide (toast / inline / redirect).
           - Only genuine network failures (server unreachable, timeout) throw / are caught into a NETWORK_ERROR result here.
         The axios instance attaches the stored JWT as `Authorization: Bearer <token>` (CLAUDE.md).
=======================================================================================================================================
*/

import axios, { AxiosRequestConfig } from 'axios';

// -------------------------------------------------------------------------------------------------------------------------------
// Token storage. We keep the JWT in localStorage (CLAUDE.md "persist token in localStorage/cookie"). AuthContext is the primary
// manager; these helpers exist so the axios interceptor can read the token without importing React.
// -------------------------------------------------------------------------------------------------------------------------------
const TOKEN_KEY = 'bc_token';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null; // SSR guard
  return window.localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken(): void {
  if (typeof window !== 'undefined') window.localStorage.removeItem(TOKEN_KEY);
}

// -------------------------------------------------------------------------------------------------------------------------------
// The shared axios instance. baseURL comes from NEXT_PUBLIC_API_URL (.env / Vercel env).
// -------------------------------------------------------------------------------------------------------------------------------
const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3020',
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

// Attach the JWT to every request if present.
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// -------------------------------------------------------------------------------------------------------------------------------
// Result envelope returned to callers. success=false carries error + return_code; success=true carries data.
// -------------------------------------------------------------------------------------------------------------------------------
export interface ApiResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  return_code?: string;
}

// Core request helper. Runs the call, then translates the return_code envelope into an ApiResult. Never throws for API errors;
// only network/timeout failures land in the catch and become a NETWORK_ERROR result (we choose to surface, not rethrow, so pages
// have one uniform shape to handle — matching the "let the caller decide" philosophy without red console noise).
// The response body is untyped JSON (the return_code envelope + arbitrary data fields), so `any` here is deliberate: each caller's
// `pick` narrows it to a typed shape. This is the one sanctioned `any` in the client, hence the scoped disable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function request<T>(config: AxiosRequestConfig, pick: (body: any) => T): Promise<ApiResult<T>> {
  try {
    const res = await api.request({ ...config });
    const body = res.data || {};
    if (body.return_code === 'SUCCESS') {
      return { success: true, data: pick(body), return_code: 'SUCCESS' };
    }
    return { success: false, error: body.message || 'Request failed', return_code: body.return_code || 'UNKNOWN' };
  } catch {
    // Genuine network failure (server down, DNS, timeout). No return_code envelope available (and we don't need the error object).
    return { success: false, error: 'Network error - please check your connection', return_code: 'NETWORK_ERROR' };
  }
}

// =============================================================================================================================
// Domain types (mirror the server response shapes in routes/*)
// =============================================================================================================================
// WINNERS: styles that sold >= 2 units in the window AND averaged >= £2 realised net profit per unit. Same bar on Amazon.
export interface TriageRow {
  rank: number; groupid: string; title: string | null; brand: string | null; units: number; stock: number; price: number | null; match_amazon: boolean;
  rrp: number | null;           // skusummary.rrp (safeNumeric) — the bulk bar's "Reset to RRP" target; null = junk/blank, row skipped
  next_review: string | null;   // YYYY-MM-DD or null
  parked: boolean;              // review date still in the future ("pending review") — only ever true when fetched with includeParked
}
// LOSERS: styles that sold NOTHING in the window (default 30d), most stock first. u90/cover_weeks/is_dead were dropped when the rule
// was simplified to that single test — every row is "dead" by definition, so they carried no information. u30 is always 0 and is kept
// only because the LOSERS table shares its column layout with WINNERS and renders it into the shared "Units (30d)" cell.
export interface LoserRow {
  rank: number; groupid: string; title: string | null; brand: string | null; price: number | null;
  rrp: number | null;           // skusummary.rrp (safeNumeric) — the bulk bar's "Reset to RRP" target
  stock: number; u30: number;
  match_amazon: boolean;        // auto-matched to Amazon — badged; review-only (switch matching off to price/cut manually)
  next_review: string | null;   // YYYY-MM-DD or null
  parked: boolean;              // review date still in the future ("pending review") — only ever true when fetched with includeParked
}
// --- Amazon Pricing module (SKU-grain; mirrors the Shopify flow — segment picker -> WINNERS|LOSERS -> per-SKU drill) -----------
// Stage 1 WINNERS: in-stock SKUs that sold >= 2 units in the window AND averaged >= £2 net profit per unit (candidates to price UP /
// harvest). Same bar as Shopify's TriageRow — the owner's instruction is that both channels share one definition of a winner.
export interface AmzWinnerRow {
  rank: number; code: string; amz_sku: string; groupid: string; size: string; title: string | null; brand: string | null;
  price: number | null; fba: number; fba_inbound: number; u7: number; units: number; last_sold: string | null;
  asin?: string | null;         // amzfeed.asin — the price card's Amazon badge links to the product page
  rrp: number | null;           // skusummary.rrp (safeNumeric) — the bulk bar's "Reset to RRP" target
  next_review: string | null;   // YYYY-MM-DD or null
  parked: boolean;              // review date still in the future ("pending review") — only ever true when fetched with includeParked
  // Buy Box, latest reading (amz_buybox_now) — sent by the Due / status lists only (owner, 2026-11-12); absent elsewhere
  bb_share?: number | null;     // % of page views showing OUR offer
  bb_lead?: number | null;      // the lead offer's price incl. postage
  bb_rivals?: number | null;    // 0 = Alone
  bb_holder?: string | null;
  bb_read_at?: string | null;   // UK time, "12 Nov 13:28"
  overstocked?: boolean;        // /amz-all-list only: the Stock ladder's Overstocked label today — THE OVERSTOCK TAG (components/OverstockTag)
  // THE one Amazon "due" rule (server utils/amzDue.js, PLAN.md decision 26) — sent by every Amazon list (all, status, Selling | Stuck):
  // which half decides this size, and (Buy Box half) its Chilled answer. `parked` then means NOT DUE by that rule.
  due_by?: 'buybox' | 'review';
  bb_answer?: 'new' | 'raise' | 'cut' | 'leave' | null;
  bb_reason?: string | null;
  bb_card?: boolean;            // a Buy Box size with a card in Chilled — a Buy Box move (never due, decision 27)
}
// Stage 1 LOSERS: FBA stock that sold NOTHING in the window (default 30d), most stock first. Same simplification as the Shopify
// LoserRow above — u90/u14/cover_weeks/is_dead dropped. u7/u30 are always 0, kept for the shared table layout; last_sold /
// days_since_sale are the useful signal here (every row is quiet — these say for how long).
export interface AmzLoserRow {
  rank: number; code: string; amz_sku: string; groupid: string; size: string; title: string | null; brand: string | null;
  price: number | null; fba: number; fba_inbound: number; u7: number; u30: number;
  rrp: number | null;           // skusummary.rrp (safeNumeric) — the bulk bar's "Reset to RRP" target
  last_sold: string | null; days_since_sale: number | null;
  next_review: string | null;   // YYYY-MM-DD or null
  parked: boolean;              // NOT DUE by THE one Amazon rule (server utils/amzDue.js) — only ever true when fetched with includeParked
  due_by?: 'buybox' | 'review'; // which half decides (as AmzWinnerRow)
  bb_answer?: 'new' | 'raise' | 'cut' | 'leave' | null;
  bb_card?: boolean;            // a Buy Box move (as AmzWinnerRow)
}
// --- Amazon Order module (landing list only, so far) — flat "every product" view of Amazon profit, read from columns already
// maintained by the Update Amazon import rather than recomputed: unit_profit = skumap.amzprofit (per-unit profit of the SKU's LAST
// sale, sticky), units_30d = amzfeed.amzsold - amzreturn, floored at 0 — NET of returns (both are the same fixed 30-day window).
// profit_30d = unit_profit * units_30d, null if unit_profit unknown. fba_total/fba_live = amzfeed.amztotal/amzlive (live+inbound vs
// sellable-now FBA stock). units_7d = amzfeed.amzsold7, the same fixed-window idea as units_30d but 7 days — GROSS (amzfeed has no
// matching 7-day returns figure to net it against); read together as a trend (accelerating vs gone quiet). barcode = skumap.ean (trailing
// 'B' stripped), amz_sku = amzfeed.sku (Amazon Seller SKU), supplier = skumap.supplier (kept because an order line is placed
// against it), brand = skusummary.brand (what the detail row actually shows). title stays (used for search) even though
// the landing table itself no longer renders a Product column (owner request, 2026-08-07). local_stock = current sellable localstock
// (CLAUDE.md: ordernum='#FREE', not deleted, qty>0), NEVER skusummary.stockvariants. cost = skusummary.cost (CLAUDE.md: order cost
// is ALWAYS skusummary.cost, never skumap.cost) — used to total the on-screen proposed Order. Order/Pick QUANTITIES are NOT server
// fields — the web page keeps them as a session-only scratchpad, not persisted (owner decision, 2026-08-07). pick_pending IS a server
// field and is the CONFIRMED half: units already flagged allocated='amz' and awaiting gathering on /pick. They're counted inside
// fba_total and excluded from local_stock, so a rate fill can't plan a pick that's already been committed.
export interface AmazonOrderRow {
  code: string; groupid: string; size: string; title: string | null;
  price: number | null; units_7d: number; units_30d: number; unit_profit: number | null; profit_30d: number | null;
  fba_total: number; fba_live: number; pick_pending: number;
  barcode: string | null; amz_sku: string | null; fnsku: string | null; supplier: string | null; brand: string | null;
  local_stock: number; cost: number | null;
  last_sold: string | null; // YYYY-MM-DD, most recent Amazon sale — null if the SKU has never sold on Amazon
  season: string | null; // skusummary.season — Summer | Winter | Any; drives the SUMMER / WINTER search command
  last_price: number | null; // unit price of that most recent Amazon sale
  rrp: number | null; // skusummary.rrp (safeNumeric — null when junk)
  imagename: string | null; // bare filename on images.brookfieldcomfort.com
  queued_price: number | null; // a price set but not yet uploaded to Seller Central (the /amz basket's pending rule)
  floor: number | null; // cost + FBA fee — /amz-apply blocks below it; null when either part is unknown
  warm_price: number | null; // the Amazon price whose next sale would count as Warm (Simmer's "£3 price"); null = no cost, or not listed

  // "Can't get it" (utils/noSupply.js) — the SIZE's mark (one store, per size). since/by outlive it, for the "Couldn't get it" note.
  no_supply: boolean;
  no_supply_since: string | null;
  no_supply_until: string | null;
  no_supply_by: string | null;

  // false = a stocked size with no Amazon listing (the list's off_amazon array) — Amazon-only fields are null/0. Shown only under a
  // search; Order and Pick are open on it, rate fills skip it.
  on_amazon: boolean;
  // AMAZON RANK (2026-11-27) — the size's Fashion rank today (family figure), read for every listing by the hourly Buy Box read
  // (server utils/amzRank.js). 0 = Amazon gave none, null = not read / not on Amazon.
  amz_rank: number | null;
  asin: string | null;    // the listing's ASIN (2026-12-11) — the detail row's link to the Amazon page; null off Amazon
  overstocked: boolean;   // THE OVERSTOCK TAG (2026-11-30) — the Stock ladder's label today, display only
}
// Screen-level, not per row: Amazon order lines queued from this screen that nobody has actually placed with a supplier yet
// (orderstatus, ordertype 3, arrived=0, orderdate=''). Drives the "waiting to be placed" indicator on /amazon-order.
export interface AmazonOrderToPlace { units: number; skus: number; suppliers: number; oldest_days: number | null; }
// Amazon order lines already placed with a supplier and not yet arrived (orderstatus, ordertype 3, arrived=0, orderdate<>'').
export interface AmazonOrderOnOrder { units: number; skus: number; }
// Per supplier (server header: supplier_orders) — the supplier bar's "has it been ordered recently". last_* = newest PLACED day
// (live + archived lines); to_place / on_order = open Amazon lines, the per-supplier split of to_place / on_order above.
export interface AmazonSupplierOrders {
  supplier: string;
  last_placed: string | null; last_days: number | null; last_units: number;   // Amazon (ordertype 3); YYYY-MM-DD, days ago
  to_place: number; to_place_oldest_days: number | null; on_order: number;
}
// How fresh a supplier's stock list is (server utils/supplierStock.js → stockChecks): 'site' = a website read on request (Strive, Lunar/GRS),
// 'list' = the Rieker PDF. days = days since list_date (London); time = when it was loaded (London HH:MI).
export interface AmazonSupplierStockCheck {
  supplier: string; kind: 'site' | 'list'; list_date: string; days: number; time: string | null;
}
// Stage 2 drill: header economics + the two evidence datasets. Margin here is NET (price - cost - FBA fee).
export interface AmzDrillHeader {
  code: string; amz_sku: string; groupid: string; segment: string | null; size: string; title: string | null;
  imagename: string | null;             // product image filename (served from images.brookfieldcomfort.com); null = no image
  price: number | null; cost: number | null; fbafee: number | null; rrp: number | null;
  floor: number | null;                 // cost + FBA fee (breakeven)
  margin: number | null; margin_pct: number | null;
  fba_live: number; fba_inbound: number;
  match_amazon: boolean;                 // read-only: the parent STYLE auto-matches its Shopify price to Amazon lowest in-stock
  next_review: string | null;            // YYYY-MM-DD or null
  overstocked: boolean;                  // the Stock ladder's Overstocked label today — THE OVERSTOCK TAG
}
// VelocityWeek is the weekly-pace shape the Shopify drill still returns (drill-evidence-spec §4). Zero-filled, oldest→newest. profit is
// NET (from sales.profit). No screen renders it since both drills dropped their supporting detail.
export interface VelocityWeek { week_start: string; units: number; avg_price: number | null; profit: number; }
// PriceBand is the units-by-price shape the Shopify drill still returns (drill-evidence-spec §3/§4). profit_per_unit is NET per unit.
export interface PriceBand { price: number | null; units: number; profit_per_unit: number | null; first: string; last: string; }
// Header only — the weeks / bands evidence was removed 2026-09-27 (owner: not used).
export interface AmzDrillData { header: AmzDrillHeader; }
// Drill reports (lazy — fetched only when their section is opened). Both bounded by most-recent-N rows; `truncated` = more exist.
export interface AmzHistoryRow { log_date: string; old_price: number | null; new_price: number | null; direction: string; notes: string; changed_by: string | null; }
export interface AmzHistoryData { rows: AmzHistoryRow[]; limit: number; truncated: boolean; }
export interface AmzSaleRow { solddate: string | null; size: string | null; qty: number; soldprice: number | null; profit: number | null; }
export interface AmzSalesData { rows: AmzSaleRow[]; limit: number; truncated: boolean; }
export interface AmzFindRow {
  code: string; amz_sku: string; groupid: string; segment: string | null; size: string; title: string | null;
  price: number | null; rrp: number | null; fba: number;
}
// One committed narrowing step on the Amazon Find screen. Same idea as SalesFilterStep but kept as its own type (owner, 2026-07-25):
// the two screens are deliberately NOT sharing a search implementation, so they can diverge without breaking each other.
export interface AmzFindStep {
  op: 'has' | 'not';
  term: string;
}
// `total` is the TRUE match count, uncapped — the page shows "N of total" and warns before a bulk action when truncated, because
// select-all only ever reaches the rows actually returned.
export interface AmzFindData {
  rows: AmzFindRow[];
  total: number;
  count: number;
  limit: number;
  truncated: boolean;
}
// Apply result (W-A1). Writes amz_price_log only; the price reaches Amazon via the client-built upload file, not this call.
// amz_sku + rrp let the session basket build that file straight from this response.
// amazon = what happened when the price was sent to Amazon straight after the save (2026-11-11): null when nothing needed sending (a hold).
export interface AmzSendOutcome { sent: boolean; message?: string; }
export interface AmzApplyResult { log_id: number; code: string; amz_sku: string; new_price: number; old_price: number | null; rrp: number | null; next_review: string | null; warnings: string[]; amazon: AmzSendOutcome | null; }

export interface DrillHeader {
  groupid: string; title: string | null;
  brand?: string | null;                // the brand's RRP request reminder (components/BrandRrpNote)
  now: number | null; cost: number | null; rrp: number | null; minp: number | null; maxp: number | null;
  margin: number | null; margin_pct: number | null;   // GROSS (now - cost); net reasoning lives in the timeline profit/wk
  stock: number; colour: string | null; width: string | null; season: string | null;
  imagename: string | null;             // product image filename (served from images.brookfieldcomfort.com); null = no image
  next_review: string | null;
  match_amazon: boolean;                // RETIRED 2026-09-15 — the autopilot is off (lib/features.ts AMZ_MATCH_UI); always false
  // Amazon as ADVISORY CONTEXT for a Shopify decision (it replaced the autopilot): the live price spread across in-stock sizes and
  // the units behind it. Amazon prices per SIZE, so low/high is the honest summary — the per-size detail is on SizeRow. Nothing here
  // constrains the price; the setter warns on undercutting and never blocks.
  amazon_lowest: number | null;         // cheapest live Amazon size (null when no size is in stock on Amazon)
  amazon_highest: number | null;        // dearest live Amazon size (null likewise)
  amazon_live_total: number;            // units Amazon holds across in-stock sizes (0 when none)
  // Ad floor (server: utils/adFloor.js) — the price below which the style stops paying for its own Google advertising.
  // ADVISORY: pricing-apply does NOT enforce it, so the UI warns and never blocks. null when there isn't enough ad data to say.
  ad_floor: number | null;
  ad_cost_per_sale: number | null;      // Google spend / units over the window — what one customer cost
  ad_floor_confidence: 'own' | 'segment' | 'none';   // 'segment' is an ESTIMATE from neighbours; render it as one
  ad_floor_basis: { clicks: number; units: number; spend: number; days: number } | null;
  below_ad_floor: boolean;              // current price < ad_floor (precomputed server-side; false when the floor is null)
  size_price_default: number | null;    // what the Size prices panel fills in: 50% of RRP (server: utils/sizePrice.js)
}
export interface TimelineRow {
  price: number; units: number;
  profit: number | null;                // NET era total (from sales.profit), null if the era has no profit data
  profit_wk: number | null;             // NET £/wk = margin × pace in one number — the "best price" ranking
  first_at: string | null; last_at: string | null;
  span_days: number; weeks: number; per_wk: number; is_current: boolean;
}
export interface SizeRow {
  size: string;
  qty: number;                          // our sellable stock in that size (0 = sold out — shown, not hidden)
  amz_price: number | null;             // what Amazon charges for THAT size; null = size not on Amazon FBA. Render "—", never 0.
  amz_live: number;                     // Amazon's stock in that size; 0 = listed but out of stock (a different fact from null price)
  code: string;                         // skumap.code — what a size price is set on
  own_price: number | null;             // the size's OWN Shopify price (utils/sizePrice.js); null = sells at the style price
  own_active: boolean;                  // own_price is in force now (below the style price and in stock) — what Shopify shows
}
export interface DrillData { header: DrillHeader; timeline: TimelineRow[]; weeks: VelocityWeek[]; bands: PriceBand[]; sizes: SizeRow[]; days: number; }
// Drill reports (lazy — fetched only when their section is opened). Both bounded by most-recent-N rows; `truncated` = more exist.
export interface PriceHistoryRow { change_date: string | null; changed_time: string | null; old_price: number | null; new_price: number | null; note: string; changed_by: string | null; }
export interface PriceHistoryData { rows: PriceHistoryRow[]; limit: number; truncated: boolean; }
export interface SaleRow { solddate: string | null; ordertime: string | null; size: string | null; qty: number; soldprice: number | null; profit: number | null; }
export interface SalesData { rows: SaleRow[]; limit: number; truncated: boolean; }
export interface FindRow { groupid: string; title: string | null; segment: string | null; now: number | null; }
export interface ProductRow { groupid: string; title: string | null; }
// amz (2026-11-10, product-get only): 'on' = in amzfeed (Amazon's FBA read has it); 'sent' = List on Amazon (FBA) sent it (its bclog
// row) and Amazon hasn't confirmed it yet, amzSentAt = when; null = not on Amazon. Never from skumap.status (the old .xlsm stamps it
// even when the file isn't uploaded).
export interface ProductSize {
  code: string; barcode: string | null; sizeDisplay: string | null; uksize: string | null;
  amz?: 'on' | 'sent' | null; amzSentAt?: string | null; amzLive?: number | null; amzTotal?: number | null;
}
export interface ProductLookups {
  brands: string[]; colours: string[]; productTypes: string[]; segments: string[]; genders: string[]; seasons: string[];
}
// Editable header fields. Mirrors the POST /product-update payload (minus groupid).
export interface ProductEditFields {
  brand: string; colour: string; season: string; gender: string; producttype: string; title: string;   // no segment: not set by hand any more (owner, 2026-12-16)
  material: string;   // skusummary.material — eBay's "Upper Material" (2026-11-01)
}
// Suggested price prefill from the birktracker order book — present only for an UNPRICED Birkenstock style with a match.
export interface BirkPriceHint { rrp: number | null; cost: number | null; }
export interface ProductDetail {
  groupid: string;
  brand: string | null; colour: string | null; segment: string | null; season: string | null;
  width: string | null; material: string | null; gender: string | null; producttype: string | null;
  imagename: string | null;
  title: string | null;
  cost: number | null; rrp: number | null; price: number | null;
  tax: boolean; shopify: boolean;
  stock: number;          // current sellable stock (units) — the Delete guard blocks while this is > 0
  birkPrice?: BirkPriceHint | null;   // order-book RRP/cost suggestion (see BirkPriceHint); absent/null when not applicable
  sizes: ProductSize[];   // one row per variant (skumap)
}
export interface LoginData { token: string; display_name: string; is_admin: boolean; }
// No `google` field: pricing-apply is decoupled from Google (a periodic server sweep pushes SHP changes to Google Merchant — see
// scripts/google-jobs.js --prices). Only the Shopify push happens inline. (Add/Modify's updateProductPrice still returns a google result.)
// A size price a style-price write ended (the style price went to or below it — server utils/sizePrice.js → styleDrop).
export interface SizePriceEnded { code: string; size: string; price: number; }
export interface ApplyData { groupid: string; new_price: string; old_price: number | null; next_review: string | null; warnings: string[]; size_prices_ended: SizePriceEnded[]; shopify?: ShopifyPushResult | null; }
export interface ParkData { groupid: string; next_review: string; }

// =============================================================================================================================
// Client functions — one per endpoint. All return ApiResult<...>.
// =============================================================================================================================

export function login(username: string, password: string) {
  return request<LoginData>(
    { url: '/login', method: 'POST', data: { username, password } },
    (b) => ({ token: b.token, display_name: b.display_name, is_admin: b.is_admin === true })
  );
}

// --- Users (owner, 2026-11-20): admin sees every screen, not admin only the five in lib/userAccess.ts (hidden on screen only) ------
// AMZ box finish (owner, 2026-12-02): ONE choice for everyone — Pack box or Royal Mail on AMZ Shipment and Goods In, the other hidden
// (server utils/amzBoxFinish.js; screens read it through lib/amzBoxFinish.ts).
export type AmzBoxFinish = 'pack' | 'royalmail';
const toFinish = (v: unknown): AmzBoxFinish => (v === 'royalmail' ? 'royalmail' : 'pack');
export interface MeData { id: number; display_name: string; is_admin: boolean; amz_box_finish: AmzBoxFinish; }
export interface AppUserRow { id: number; display_name: string; username: string; is_admin: boolean; is_you: boolean; }

// Who is signed in (server routes/me.js) — AuthContext reads it each page load so a switch on the Users screen applies without a login.
export function getMe() {
  return request<MeData>(
    { url: '/me', method: 'GET' },
    (b) => ({ id: Number(b.id), display_name: String(b.display_name ?? ''), is_admin: b.is_admin === true, amz_box_finish: toFinish(b.amz_box_finish) })
  );
}
// The AMZ box button for everyone (routes/amz-box-finish-set.js — WRITES + bclog). Admins only.
export function setAmzBoxFinish(finish: AmzBoxFinish) {
  return request<{ amz_box_finish: AmzBoxFinish }>(
    { url: '/amz-box-finish-set', method: 'POST', data: { amz_box_finish: finish } },
    (b) => ({ amz_box_finish: toFinish(b.amz_box_finish) })
  );
}
// Every active login + is_admin (routes/users-list.js — admins only, NOT_ADMIN otherwise).
export function getUsers() {
  return request<AppUserRow[]>({ url: '/users-list', method: 'GET' }, (b) => (b.users || []) as AppUserRow[]);
}
// Switch one login (routes/user-set-admin.js — WRITES app_users.is_admin + bclog). Failure codes: NOT_ADMIN, SELF, NOT_FOUND, LAST_ADMIN.
export function setUserAdmin(userId: number, isAdmin: boolean) {
  return request<{ id: number; display_name: string; is_admin: boolean }>(
    { url: '/user-set-admin', method: 'POST', data: { user_id: userId, is_admin: isAdmin } },
    (b) => ({ id: Number(b.id), display_name: String(b.display_name ?? ''), is_admin: b.is_admin === true })
  );
}

// Which group a WINNERS / LOSERS list is scoped to — a segment, a Google campaign bucket (skusummary.googlecampaign, 2026-09-23,
// SHOPIFY ONLY), or a portfolio STATUS (2026-09-24 — the stored skusummary.portfolio_status; the name is WINNERS | STEADY | NEW |
// LOSERS). `by` becomes the query param name (?segment= / ?campaign= / ?status=). The Amazon list functions take the same
// shape but the server refuses a campaign there.
// A status is NOT read through the Selling/Stuck pair: it is one unsplit list, out-of-stock included (getStatusList /
// getAmzStatusList). It REPLACED Top earners (removed 2026-09-24) as Repricing's first tab.
// 'sitting' (2026-10-10, SHOPIFY ONLY) = the sitting styles from Winners → Slow (path name 'sitting'), also one unsplit
// list (getSittingList). Reached ONLY from the Slow link — no tab or tile on Repricing (owner: don't disturb navigation).
// 'all' (2026-10-26) = every in-stock style, not one segment (path name 'all') — Shopify Pricing's home (/pricing redirects there),
// one unsplit list (getAllList). Amazon reads ?by=all on its own (getAmzAllList).
export type PricingGroupBy = 'segment' | 'campaign' | 'status' | 'sitting' | 'all';
export interface PricingGroup { by: PricingGroupBy; name: string }

// Read a list page's grouping from its ?by= param. Unknown / absent = segment.
export function parseGroupBy(v: string | null): PricingGroupBy {
  return v === 'campaign' || v === 'status' || v === 'sitting' || v === 'all' ? v : 'segment';
}

// Repricing STATUS tab — per status, per channel. The counts follow the status lists' rules exactly, so `due` IS the length of the
// list a tile opens (Due switch on). Out-of-stock styles / SKUs are LISTED (owner, 2026-09-24: price ahead of stock arriving, not at an
// old clearance price) — outOfStock only says how many.
export interface StatusChannelCounts {
  total: number;                  // Shopify: styles with the status (= the Winners card). Amazon: amzfeed SKUs of those styles
  due: number;
  parked: number;
  outOfStock: number;
  styles: number;                 // styles behind the rows — = total on Shopify; on Amazon the rows are sizes (SKUs)
  dueStyles: number;              // styles with at least one row due (one due size makes the style due) — = due on Shopify
}
export interface StatusOverviewRow {
  status: PortfolioStatusName;
  shopify: StatusChannelCounts;
  amazon: StatusChannelCounts;
}
// The WINNERS tile at one dial mark (£1,500 / £2,500 / …): tagged winners whose STAMPED all-channel 12m revenue is over `bar`. Same
// unit rules as StatusChannelCounts (Amazon total/due are sizes, styles are styles). bars[0] equals the WINNERS tile.
export interface WinnerBarCounts { total: number; due: number; styles: number; dueStyles: number }
// `share`: ALL-CHANNEL pairs held in those winners and their stamped 12m revenue; ShareTotals are the denominators (all stock — the
// same total Slow divides by — and every tagged style's 12m revenue). Drives "N% of stock · N% of revenue". heldStyles = styles WITH
// stock (in the totals: every style with stock — the base the Stock now card prints Winners' and Slow's style % on).
export interface WinnerShare { units: number; revenue: number; styles: number; heldStyles: number }
export interface WinnerBarRow { bar: number; shopify: WinnerBarCounts; amazon: WinnerBarCounts; share: WinnerShare }

function mapChannelCounts(c: Record<string, unknown> | undefined): StatusChannelCounts {
  return {
    total: Number(c?.total) || 0,
    due: Number(c?.due) || 0,
    parked: Number(c?.parked) || 0,
    outOfStock: Number(c?.out_of_stock) || 0,
    styles: Number(c?.styles) || 0,
    dueStyles: Number(c?.due_styles) || 0,
  };
}

export function getStatusOverview() {
  const bar = (c: Record<string, unknown> | undefined): WinnerBarCounts =>
    ({ total: Number(c?.total) || 0, due: Number(c?.due) || 0, styles: Number(c?.styles) || 0, dueStyles: Number(c?.due_styles) || 0 });
  const share = (c: Record<string, unknown> | undefined): WinnerShare => ({ units: Number(c?.units) || 0, revenue: Number(c?.revenue) || 0, styles: Number(c?.styles) || 0,
    heldStyles: Number(c?.held_styles) || 0 });
  return request<{ updatedAt: string | null; statuses: StatusOverviewRow[]; winnerBars: WinnerBarRow[]; shareTotals: WinnerShare }>(
    { url: '/pricing-status-overview', method: 'GET' },
    (b) => ({
      updatedAt: (b.updated_at as string | null) ?? null,
      statuses: ((b.statuses as Record<string, unknown>[]) || []).map((s) => ({
        status: s.status as PortfolioStatusName,
        shopify: mapChannelCounts(s.shopify as Record<string, unknown> | undefined),
        amazon: mapChannelCounts(s.amazon as Record<string, unknown> | undefined),
      })),
      winnerBars: ((b.winner_bars as Record<string, unknown>[]) || []).map((w) => ({
        bar: Number(w.bar) || 0,
        shopify: bar(w.shopify as Record<string, unknown> | undefined),
        amazon: bar(w.amazon as Record<string, unknown> | undefined),
        share: share(w.share as Record<string, unknown> | undefined),
      })),
      shareTotals: share(b.share_totals as Record<string, unknown> | undefined),
    })
  );
}

// A status list asks for the server's MAXIMUM safety cap, not the default 100: it is the whole status, and STEADY alone is ~175 styles
// / ~300 Amazon SKUs. The page still flags `truncated` if even this bites.
const STATUS_LIST_LIMIT = 500;

// The ONE Shopify list behind a status: every style carrying it, unsplit, out of stock included (stock 0), sellers first. Same row shape
// as getLosers (u30 = Shopify units in 30 days), so the list page's table, drill and bulk bar take it unchanged. Always fetched with
// parked included — the page's Due switch filters client-side, like the other lists.
// `bar` (WINNERS only) = a Winners-screen dial mark: keep the winners whose STAMPED 12m revenue is over it, so a card read at £2,500
// opens exactly the styles behind its number. The server refuses any value the dial doesn't offer.
export function getStatusList(status: string, bar?: number | null) {
  return request<{ status: string; total: number; truncated: boolean; outOfStock: number; rows: LoserRow[] }>(
    { url: '/pricing-status-list', method: 'GET', params: { status, bar: bar ?? undefined, limit: STATUS_LIST_LIMIT, parked: 'include' } },
    (b) => ({
      status: String(b.status || status),
      total: Number(b.total) || 0,
      truncated: !!b.truncated,
      outOfStock: Number(b.out_of_stock) || 0,
      rows: b.rows || [],
    })
  );
}

// The ONE Shopify list of the SITTING styles — the same styles as the Slow page's sitting box (server: utils/stockSitting.js), most
// pairs first, Shopify-live only. Same row shape as getStatusList; stock = local + Amazon. Parked included; the Due switch filters.
export function getSittingList() {
  return request<{ total: number; truncated: boolean; rows: LoserRow[] }>(
    { url: '/pricing-sitting-list', method: 'GET', params: { limit: STATUS_LIST_LIMIT, parked: 'include' } },
    (b) => ({
      total: Number(b.total) || 0,
      truncated: !!b.truncated,
      rows: b.rows || [],
    })
  );
}

// Shopify Pricing's home list (2026-10-26) — every in-stock Shopify style, parked included (the Due switch filters client-side).
// `step` = a Stock ladder step key: only the styles holding a SKU on that step (Range's Arrived choice, 2026-11-15).
// Each row then carries step_skus: the style's SKU codes on that step.
export function getAllList(step?: LadderListKey) {
  return request<{ total: number; truncated: boolean; outOfStock: number; rows: (LoserRow & { step_skus?: string[] })[] }>(
    { url: '/pricing-all-list', method: 'GET', params: { limit: STATUS_LIST_LIMIT, parked: 'include', ...(step ? { step } : {}) } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, outOfStock: Number(b.out_of_stock) || 0, rows: b.rows || [] })
  );
}

// SHOPIFY PRICE CARDS (2026-11-15, docs/shopify-cards/PLAN.md) — the same list as getAllList (GET /pricing-all-list, parked included,
// the same order), each row with its card (server utils/shopifyCards.js). The cards page applies the list's Due switch itself.
export interface ShopifyCardSize {
  code: string; size: string;
  stock: number;                 // local free stock
  fba: number;                   // Amazon live
  benchmark: number | null;      // Google's price benchmark for this size (others' click-weighted average); null = none
  own_price: number | null;      // a size price in force (utils/sizePrice.js); null = sells at the style price
  own_kind?: 'clearance' | 'overstock' | null;   // where that size price was set (docs/overstock/PLAN.md decision 2)
  overstocked?: boolean;         // the Stock ladder's Overstocked label today, every size — THE OVERSTOCK TAG (decision 8)
}
// One OVERSTOCKED size on an overstock card (server utils/overstockCards.js): pairs held (local + Amazon), of them at Amazon, pairs of
// its latest delivery that won't be gone by day 90, days since that delivery, units sold since it (any channel, net).
export interface OverstockSize { code: string; size: string; held: number; fba: number; over: number; in_days?: number | null; sold_since?: number | null }
export interface ShopifyCard {
  imagename: string | null; handle: string | null;
  profit_line: { per_pound: number; at_zero: number } | null;   // profit a pair = per_pound * price + at_zero (server shopifyProfit)
  last_change: AmzLastChange | null;
  sizes: ShopifyCardSize[];
}
// step_skus / step_idle_days only with ?step= (server pricing-all-list): the style's SKUs on the step, its freshest held SKU's idle days.
// step_held = sizes of the style we hold; style_last_sale_days = days since ANY size of it sold (sold-out sizes too), null = never.
export type ShopifyCardRow = LoserRow & {
  card: ShopifyCard | null; step_skus?: string[]; step_idle_days?: number | null;
  step_held?: number; style_last_sale_days?: number | null;
  over_sizes?: OverstockSize[];   // ?step=overstocked only
};

// SET on an OVERSTOCK card (docs/overstock/PLAN.md decision 5, server routes/pricing-overstock-set.js): the style price (W1 when moved,
// else W2) and each size sent — below the style price = an overstock size price, else back to the style price — in ONE transaction,
// with the review date; then one Shopify push.
export interface OverstockSetData {
  style: { old_price: number | null; new_price: string; moved: boolean };
  sizes_set: { code: string; size: string; price: number; old_price: number | null }[];
  sizes_ended: SizePriceEnded[]; size_prices_ended: SizePriceEnded[];
  warnings: string[]; next_review: string | null; shopify: ShopifyPushResult | null;
}
export function setOverstockCard(groupid: string, price: number, sizes: { code: string; price: number | null }[], reviewDays: number) {
  return request<OverstockSetData>(
    { url: '/pricing-overstock-set', method: 'POST', data: { groupid, price, sizes, reviewDays, note: 'Overstock card' } },
    (b) => ({
      style: b.style, sizes_set: b.sizes_set || [], sizes_ended: b.sizes_ended || [], size_prices_ended: b.size_prices_ended || [],
      warnings: b.warnings || [], next_review: b.next_review ?? null, shopify: b.shopify ?? null,
    })
  );
}
// g = THESE STYLES only, comma-separated group ids (Inventory's PRICE THESE, owner 2026-11-29 — lib/priceThese.ts).
export function getShopifyCards(step?: LadderListKey, g?: string) {
  return request<{ total: number; truncated: boolean; benchmarkDay: string | null; rows: ShopifyCardRow[] }>(
    { url: '/pricing-all-list', method: 'GET', params: { limit: STATUS_LIST_LIMIT, parked: 'include', cards: '1', ...(step ? { step } : {}), ...(g ? { g } : {}) } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, benchmarkDay: b.benchmark_day ?? null, rows: b.rows || [] })
  );
}

// AMZ LOADED (2026-10-26) — styles held locally with no size on Amazon (no amzfeed row), Birkenstock left out, each with a "looked
// at" review date (skusummary.next_amz_load_review). Server: routes/amz-loaded-list.js / amz-loaded-review.js.
export interface AmzLoadedRow {
  groupid: string; title: string | null; brand: string | null;
  units: number; sizes: number;            // local stock held: pairs, and sizes with stock
  price: number | null; rrp: number | null; // Shopify price / RRP
  u90: number;                              // Shopify units sold in 90 days
  next_review: string | null;               // 'YYYY-MM-DD' or null
  parked: boolean;                          // review date in the future (hidden from the Due view)
  // Every live size (skumap), size order: its barcode (trailing B stripped) and local stock — the drop-down's rows.
  sizes_list: { code: string; size: string; ean: string | null; local: number }[];
}
// Parked included — the Due switch filters client-side, so the count and the list come from one fetch.
export function getAmzLoadedList() {
  return request<AmzLoadedRow[]>({ url: '/amz-loaded-list', method: 'GET', params: { parked: 'include' } }, (b) => b.rows || []);
}
// SEO WORK LIST (2026-11-07) — one row per Birkenstock style: its product pages, description length, Google searches (Search
// Console, 28 days) and 12-month Shopify profit; plus its pages and top searches for the drop-down. READ ONLY.
// Server: routes/seo-styles.js.
export interface SeoSearch { query: string; impressions: number; clicks: number; position: number | null }
export interface SeoPage {
  handle: string; groupid: string;
  words: number | null;                     // words in its Shopify description (null = not fetched yet)
  impressions: number; clicks: number; position: number | null; profit: number;
}
export interface SeoStyleRow {
  style: string; pages: number;
  words: number | null;                     // median across its pages
  impressions: number; clicks: number; position: number | null; profit: number;
  page_list: SeoPage[]; queries: SeoSearch[];
}
export interface SeoStyles { data_to: string; window_days: number; descriptions_fetched: string | null; rows: SeoStyleRow[] }
export function getSeoStyles(refresh = false) {
  return request<SeoStyles>(
    { url: '/seo-styles', method: 'GET', params: refresh ? { refresh: 1 } : undefined },
    (b) => ({ data_to: b.data_to, window_days: Number(b.window_days) || 28, descriptions_fetched: b.descriptions_fetched ?? null, rows: b.rows || [] })
  );
}

// SEO TRACKER (2026-11-07) — the main SEO page: free sales (everything not paid), Shopify visits (no target shown), AI, Google's view,
// month by month; each against the same period a year earlier. READ ONLY. Server: routes/seo-tracker.js.
export interface SeoOrders { orders: number; gbp: number; from: string; to: string }
export interface SeoTrackerMonth { month: number; label: string; now: { orders: number; gbp: number; visits: number } | null; ly: { orders: number; gbp: number; visits: number } }
export interface SeoTracker {
  today: string; paid_split_from: string;
  sales: {
    d28: { now: SeoOrders; ly: SeoOrders }; ytd: { now: SeoOrders; ly: SeoOrders };
    by_source: { came_from: string; orders: number; gbp: number; free: boolean }[];
    unknown_share: number | null;
  };
  visits: {
    avg7: number;
    avg7_free: number;      // visits not from an ad (NOT_FREE rule), a day over the same 7 days
    d28: { now: number; ly: number; from: string; to: string };
    per100: { now: number | null; ly: number | null };
    by_source: { came_from: string; visits: number }[];
  };
  ai: { ytd: { now: { visits: number; orders: number; gbp: number }; ly: { visits: number; orders: number; gbp: number }; from: string; to: string } };
  google: { to: string; now: { clicks: number; impressions: number; position: number | null }; ly: { clicks: number; impressions: number; position: number | null } } | null;
  months: SeoTrackerMonth[];
}
export function getSeoTracker() {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return request<SeoTracker>({ url: '/seo-tracker', method: 'GET' }, ({ return_code, ...rest }) => rest as SeoTracker);
}

// Mark styles looked at for `reviewDays` days (0 = clear the date, due again).
export function markAmzLoadedReview(groupids: string[], reviewDays: number) {
  return request<{ updated: number; nextReview: string | null }>(
    { url: '/amz-loaded-review', method: 'POST', data: { groupids, reviewDays } },
    (b) => ({ updated: Number(b.updated) || 0, nextReview: b.next_review ?? null })
  );
}

// How many styles / SKUs are DUE on the Shopify / Amazon Pricing home lists — the dashboard's Daily pricing tile. Asks for one row
// without parked ones: `total` is the server's pre-cap count, i.e. the due list's length (the Due switch's default view).
// AMAZON (decision 27, 2026-11-13 — owner: "remove the 1 number rule ... leave with due and a secondary number of BUY BOX MOVES"):
// `amazon` = the sizes DUE by review date (Buy Box sizes are never due — server utils/amzDue.js), worked down to zero; `amazonMoves` =
// the Chilled cards (`buybox_moves`, same response), Daily's secondary line into the Amazon Pricing home.
export function getPricingDueCounts() {
  type Counts = { shopify: number; amazon: number; amazonMoves: number; amazonDoneDue: number; amazonDoneMoves: number };
  return Promise.all([
    request<number>({ url: '/pricing-all-list', method: 'GET', params: { limit: 1 } }, (b) => Number(b.total) || 0),
    request<{ due: number; moves: number; doneDue: number; doneMoves: number }>({ url: '/amz-all-list', method: 'GET', params: { limit: 1 } },
      (b) => ({ due: Number(b.total) || 0, moves: Number(b.buybox_moves) || 0,
        doneDue: Number(b.done_today?.due) || 0, doneMoves: Number(b.done_today?.buybox) || 0 })),
  ]).then(([shp, amz]) => {
    if (shp.return_code === 'UNAUTHORIZED' || amz.return_code === 'UNAUTHORIZED') {
      return { success: false, return_code: 'UNAUTHORIZED', error: 'Session expired' } as ApiResult<Counts>;
    }
    if (!(shp.success && amz.success)) {
      return { success: false, return_code: shp.return_code || amz.return_code, error: shp.error || amz.error || 'Failed to load counts' } as ApiResult<Counts>;
    }
    return { success: true, return_code: 'SUCCESS', data: { shopify: shp.data ?? 0, amazon: amz.data?.due ?? 0, amazonMoves: amz.data?.moves ?? 0,
      amazonDoneDue: amz.data?.doneDue ?? 0, amazonDoneMoves: amz.data?.doneMoves ?? 0 } } as ApiResult<Counts>;
  });
}

// Amazon's full list (/amz/all?by=all — every in-stock FBA SKU + every status SKU), not-due included. Due = THE one Amazon rule
// (server utils/amzDue.js). half 'review' = only the sizes the Buy Box doesn't answer — the Amazon Pricing home's "Not selling · due".
export function getAmzAllList(half?: 'review') {
  return request<{ total: number; truncated: boolean; outOfStock: number; rows: AmzWinnerRow[] }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: STATUS_LIST_LIMIT, parked: 'include', ...(half ? { half } : {}) } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, outOfStock: Number(b.out_of_stock) || 0, rows: b.rows || [] })
  );
}

// The Amazon Pricing home's "Not selling · due" tile (PLAN.md decision 23): how many sizes of the review half are due — one row asked
// for, `total` is the server's pre-cap due count.
export function getAmzNotSellingDue() {
  return request<number>({ url: '/amz-all-list', method: 'GET', params: { limit: 1, half: 'review' } }, (b) => Number(b.total) || 0);
}

// PRICE CARDS (components/AmzPriceCards, owner 2026-11-13): a size with what a card shows (server /amz-all-list ?cards=1).
//   Due cards    (/amz/due-cards)    the Not selling · due sizes.
//   Search cards (/amz/search-cards) every size the Amazon Pricing search matches, due or not, nothing hidden (?q=).
export interface AmzPriceCard extends AmzWinnerRow {
  imagename: string | null;
  u12: number;                                                  // Amazon pairs sold, 12 months
  breakeven: number | null; walk: number | null;                // profit £0 / the £3 walk-away price (null = no cost)
  profit_line: { per_pound: number; at_zero: number } | null;   // profit a pair = per_pound × price + at_zero
  profit_now: number | null;
  // A Buy Box move (search cards only): the Buy Box cards' suggestion, shown — never applied by itself.
  bb_suggest?: number | null; bb_suggest_note?: string | null; bb_deck?: AmzDeckKind | null;
  // The same as the Buy Box cards (owner, 2026-11-14): the latest reading's sellers (the sellers pop-up) and the last real price move.
  offers?: AmzBuyBoxOffer[]; featured?: AmzBuyBoxFeatured[];
  sales_rank?: number | null;   // Amazon Fashion Best Sellers Rank (the parent's — a family figure), latest Buy Box read
  last_change?: AmzLastChange | null;
  // A Stock ladder list's sizes (?step=) also carry these (server utils/stockLadderList.js).
  when?: LadderWhen; ladder_idle_days?: number; ladder_over?: number; ladder_over_why?: LadderOverWhy; ladder_in_days?: number | null; ladder_units?: number;
  bb_gap?: number | null;   // ?lost= only: our price − the Buy Box holder's, postage included
  days_left?: number | null; // ?new=1 only: days before the size leaves New Additions (90 − days since its first Goods In)
}
export function getAmzDueCards() {
  return request<{ total: number; truncated: boolean; rows: AmzPriceCard[] }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: 500, half: 'review', cards: 1 } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, rows: b.rows || [] })
  );
}
// `g` = one style exactly (the product menu's Amazon Price card) instead of the text search `q`.
export function getAmzSearchCards(search: { q?: string; g?: string }) {
  return request<{ total: number; truncated: boolean; rows: AmzPriceCard[] }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: 500, parked: 'include', cards: 1, ...(search.g ? { g: search.g } : { q: search.q }) } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, rows: b.rows || [] })
  );
}
// WHERE WE DON'T HAVE THE BUY BOX (owner, 2026-11-21): the Amazon Pricing strip's three parts, as cards — exactly the sizes the
// headline counts (server utils/amzBuyBox.js → lostPart). cheaper comes biggest price gap first; level / nobody in the usual order.
export type AmzLostPart = 'cheaper' | 'level' | 'nobody';
export const isLostPart = (v: string | null): v is AmzLostPart => v === 'cheaper' || v === 'level' || v === 'nobody';
export function getAmzLostCards(part: AmzLostPart) {
  return request<{ total: number; truncated: boolean; rows: AmzPriceCard[] }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: 500, cards: 1, lost: part } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, rows: b.rows || [] })
  );
}
// NEW ADDITIONS' BUY BOX CARDS (server ?new=1): the unsold new sizes at Amazon, live or on the way — oldest-added style first.
// `only` = the styles picked on New Additions (comma-separated): EVERY size of them at Amazon, sold or not (owner, 2026-12-05).
export function getAmzNewCards(only?: string) {
  return request<{ total: number; truncated: boolean; rows: AmzPriceCard[] }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: 500, cards: 1, new: 1, ...(only ? { g: only } : {}) } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, rows: b.rows || [] })
  );
}
// The Amazon Pricing home's SEARCH CARD: how many sizes the search matches and how they split — due (worked by review date), a Buy Box
// move (a card in Chilled), the rest not due. Counted from the plain list rows (no card figures), split by the server's own flags.
export function getAmzSearchSummary(q: string) {
  return request<{ q: string; total: number; due: number; moves: number; notDue: number }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: 500, parked: 'include', q } },
    (b) => {
      const rows: AmzWinnerRow[] = b.rows || [];
      const due = rows.filter((r) => !r.parked).length;
      const moves = rows.filter((r) => r.parked && r.bb_card).length;
      const total = Number(b.total) || 0;
      return { q, total, due, moves, notDue: Math.max(0, total - due - moves) };
    }
  );
}

// The Amazon twin — every amzfeed SKU whose style carries the status, 0 FBA included, same row shape as getAmzWinners (units = 30d).
// `bar` works as on getStatusList (WINNERS only, a dial mark, on the stamped revenue).
export function getAmzStatusList(status: string, bar?: number | null) {
  return request<{ status: string; total: number; truncated: boolean; outOfStock: number; rows: AmzWinnerRow[] }>(
    { url: '/amz-status-list', method: 'GET', params: { status, bar: bar ?? undefined, limit: STATUS_LIST_LIMIT, parked: 'include' } },
    (b) => ({
      status: String(b.status || status),
      total: Number(b.total) || 0,
      truncated: !!b.truncated,
      outOfStock: Number(b.out_of_stock) || 0,
      rows: b.rows || [],
    })
  );
}


// WINNERS / LOSERS return the WHOLE qualifying list, not a top-10 shortlist: `limit` is only a safety cap (server default 100), and
// `total`/`truncated` report the pre-cap count so the page can say "showing 100 of N" on the rare segment that overflows.
// includeParked = also return styles whose review date is still in the future, flagged parked:true (server ?parked=include).
export function getTriage(group: PricingGroup, days?: number, limit?: number, includeParked?: boolean) {
  return request<{ segment: string; days: number; total: number; truncated: boolean; rows: TriageRow[] }>(
    { url: '/pricing-triage', method: 'GET', params: { [group.by]: group.name, days, limit, parked: includeParked ? 'include' : undefined } },
    (b) => ({ segment: b.segment, days: b.days, total: b.total ?? (b.rows || []).length, truncated: !!b.truncated, rows: b.rows || [] })
  );
}

// LOSERS = sold nothing in `days` (server default 30). `coverWeeks` is gone — there is no cover calculation left to threshold.
export function getLosers(group: PricingGroup, days?: number, limit?: number, includeParked?: boolean) {
  return request<{ segment: string; days: number; total: number; truncated: boolean; rows: LoserRow[] }>(
    { url: '/pricing-losers', method: 'GET', params: { [group.by]: group.name, days, limit, parked: includeParked ? 'include' : undefined } },
    (b) => ({ segment: b.segment, days: b.days, total: b.total ?? (b.rows || []).length, truncated: !!b.truncated, rows: b.rows || [] })
  );
}

// ALL list for a segment — every style, unfiltered, most-recently-changed first (browse/lookup view).
// Amazon Pricing — Stage 1 WINNERS: in-stock SKUs that sold in `days` (default 30), best first. Mirrors getTriage(), incl. total/truncated.
export function getAmzWinners(group: PricingGroup, days?: number, limit?: number, includeParked?: boolean) {
  return request<{ segment: string; days: number; total: number; truncated: boolean; rows: AmzWinnerRow[] }>(
    { url: '/amz-winners', method: 'GET', params: { [group.by]: group.name, days, limit, parked: includeParked ? 'include' : undefined } },
    (b) => ({ segment: b.segment, days: b.days, total: b.total ?? (b.rows || []).length, truncated: !!b.truncated, rows: b.rows || [] })
  );
}

// Amazon Pricing — Stage 1 LOSERS: FBA stock that sold nothing in `days` (server default 30). Mirrors getLosers(), coverWeeks dropped.
export function getAmzLosers(group: PricingGroup, days?: number, limit?: number, includeParked?: boolean) {
  return request<{ segment: string; days: number; total: number; truncated: boolean; rows: AmzLoserRow[] }>(
    { url: '/amz-losers', method: 'GET', params: { [group.by]: group.name, days, limit, parked: includeParked ? 'include' : undefined } },
    (b) => ({ segment: b.segment, days: b.days, total: b.total ?? (b.rows || []).length, truncated: !!b.truncated, rows: b.rows || [] })
  );
}

// Optional fields defaulted so an older server reads as blanks, not undefined. on_amazon says which of the two arrays the row came from.
function normaliseAmazonOrderRow(r: AmazonOrderRow, onAmazon: boolean): AmazonOrderRow {
  return {
    ...r,
    season: r.season ?? null,
    last_price: r.last_price ?? null,
    rrp: r.rrp ?? null,
    imagename: r.imagename ?? null,
    queued_price: r.queued_price ?? null,
    floor: r.floor ?? null,
    warm_price: r.warm_price ?? null,
    no_supply: r.no_supply === true,
    amz_rank: r.amz_rank ?? null,
    asin: r.asin ?? null,
    overstocked: r.overstocked === true,
    no_supply_since: r.no_supply_since ?? null,
    no_supply_until: r.no_supply_until ?? null,
    no_supply_by: r.no_supply_by ?? null,
    on_amazon: onAmazon,
  };
}

// Amazon Buy Box (/amz/buybox, server routes/amz-buybox.js + amz-buybox-read.js, rules utils/amzBuyBox.js, 2026-11-12) — the LAST
// STORED reading of who holds the Buy Box on each Amazon size, grouped. Opening the screen never asks Amazon; a read is the cron, or
// startAmzBuyBoxRead (whole list, or one style), which runs in the background — follow it through `running`.
export type AmzBuyBoxGroup = 'can_match' | 'room' | 'cant_match' | 'tie' | 'dearer' | 'no_bb' | 'top' | 'alone' | 'not_live' | 'unknown' | 'error';
export type AmzBuyBoxHolder = 'US' | 'US_SHARED' | 'OTHER_FBA' | 'OTHER_MFN' | 'AMAZON' | 'NONE';
// us = our own offer; elig = Amazon's IsFeaturedMerchant (will it consider the offer for the Buy Box at all) — absent on readings stored before it was saved (2026-11-12)
export interface AmzBuyBoxOffer { seller: string; us?: boolean; fba: boolean; price: number | null; bb: boolean; elig?: boolean | null }
// One featured offer (competitiveSummary): its share of page views, and the customer groups it is featured to.
export interface AmzBuyBoxFeatured {
  seller: string; us: boolean; fba: boolean; price: number | null; share: number; segments: { who: string; pct: number }[];
}
export interface AmzBuyBoxRow {
  code: string; groupid: string | null; title: string | null; brand: string | null; asin: string | null; read_at: string;
  live: number; total: number; sold30: number; weeks_left: number | null;
  our_price: number | null;     // our offer as Amazon showed it at the read, postage included
  set_since: number | null;     // a price set AFTER this reading (amz_price_log, newest) — null when none
  rrp: number | null;
  holder: AmzBuyBoxHolder; bb_price: number | null; rivals: number; rival_price: number | null; rival_seller: string | null;
  next_up: number | null; rival_at_our_price: boolean; amazon_retail: boolean;
  our_eligible: boolean | null;  // our offer's IsFeaturedMerchant — false = Amazon won't feature us whatever the price; null = not known
  // SHARE OF VIEWS (2026-11-12): our_share = % of page views where we are the featured offer (null = not known this read);
  // lead_share = the share of the offer featured to the most views — holder / bb_price are that offer's.
  our_share: number | null; lead_share: number | null; featured: AmzBuyBoxFeatured[];
  sales_rank: number | null;     // Amazon Fashion Best Sellers Rank (the parent's), 0 = Amazon gave none, null = not read
  competitive_price: number | null;
  offers: AmzBuyBoxOffer[]; error: string | null;
  group: AmzBuyBoxGroup; target: number | null; kept: number | null; walk: number | null;
  breakeven: number | null;   // profit £0 — New's floor before its first sale
}
export interface AmzBuyBoxRun {
  id: number; scope?: string; status?: string; started_at: string; finished_at?: string | null; by_name: string;
  total: number; done?: number; changed?: number | null; error?: string | null;
}
// The headline (utils/amzBuyBox.js HEADLINE): over the sizes LIVE at FBA with a known share of views.
export interface AmzBuyBoxHeadline {
  sizes: number;
  avg_share: number | null;       // our share of views, averaged per size
  weighted_share: number | null;  // the same, weighted by pairs sold in 30 days
  full: number; part: number; none: number;   // sizes we are shown to on all / part / none of the views
  // Where we win and lose, same sizes, all or nothing (server HEADLINE): us = we have the Buy Box; cheaper / level = a rival has it
  // below / at-or-over our price; nobody featured. The screen's % is us / sizes. Missing on an old server.
  lead?: { us: number; cheaper: number; level: number; nobody: number };
}
export interface AmzBuyBoxData {
  rows: AmzBuyBoxRow[]; counts: Record<AmzBuyBoxGroup, number>; headline: AmzBuyBoxHeadline | null;
  last_all: AmzBuyBoxRun | null; last_run: AmzBuyBoxRun | null; running: AmzBuyBoxRun | null;
}
export function getAmzBuyBox() {
  return request<AmzBuyBoxData>(
    { url: '/amz-buybox', method: 'GET' },
    (b) => ({
      rows: (b.rows || []) as AmzBuyBoxRow[], counts: (b.counts || {}) as Record<AmzBuyBoxGroup, number>,
      headline: (b.headline ?? null) as AmzBuyBoxHeadline | null,
      last_all: b.last_all ?? null, last_run: b.last_run ?? null, running: b.running ?? null,
    })
  );
}
// Buy Box PRICING, the cards (was "Go through"; /amz/buybox/deck; server routes/amz-buybox-deck.js, THE rules utils/amzBuyBoxDeck.js — answers and New,
// PLAN.md decisions 13–20; one way of pricing since the Fierce / Climb moods were dropped, 2026-11-21). READ ONLY. Every size IN STOCK AT AMAZON gets ONE answer; New / Raise / Cut sizes that are ready
// make cards. A Set is applyAmzPrice with `buybox`; a Leave is leaveAmzBuyBox.
export type AmzDeckKind = 'new' | 'raise' | 'cut';
export type AmzAnswer = AmzDeckKind | 'leave' | 'off';
// A size's last real price move (server utils/amzBuyBoxDeck.js → lastChanges) and net Amazon pairs sold since that day.
export interface AmzLastChange { at: string; by: string | null; old_price: number; new_price: number; sold_since: number }
export interface AmzDeckCard {
  deck: AmzDeckKind; group: AmzBuyBoxGroup; code: string; groupid: string | null; title: string | null; brand: string | null; asin: string | null;
  imagename: string | null; read_at: string;
  overstocked?: boolean;               // /amz-buybox-deck: the Stock ladder's Overstocked label today — THE OVERSTOCK TAG
  live: number; total: number; sold30: number; weeks_left: number | null;
  landed_ago: number | null;           // New only: days since the size came in at 0 stock (the one NEW, utils/newSince.js)
  on_order: number; at_home: number;   // placed with the supplier, not arrived · sellable local stock — shown, never in the suggestion
  next_review: string | null;           // the Amazon review date, YYYY-MM-DD — a later one than a Set / Leave's 4 weeks is kept
  // The last real price move (holds skipped) and net Amazon pairs sold since that day; null = never changed.
  last_change: AmzLastChange | null;
  // The 30-day strip: sold[i] = net Amazon pairs that UK day (oldest first, today last); moves = real price changes by day index;
  // last_sold_ago = days since the last pair sold (any time), null = never sold on Amazon.
  strip: { sold: number[]; moves: { day: number; by: string | null; old_price: number; new_price: number }[]; last_sold_ago: number | null };
  // PRICED → SOLD (server utils/sellSpeed.js, moved from the retired Fast sellers, PLAN.md decision 22): days from the price the last
  // Amazon sale went at going live to that sale; null = nothing to measure from.
  speed: { priced_to_sold: number | null; sold_on: string | null; sold_price: number | null };
  our_price: number; rrp: number | null; walk: number | null; breakeven: number | null;
  floor: number | null;   // the card's floor: break-even on New, the £3 walk-away everywhere else
  holder: AmzBuyBoxHolder; bb_price: number | null; lead_share: number | null; our_share: number | null; next_up: number | null; rivals: number;
  rival_at_our_price: boolean; amazon_retail: boolean; offers: AmzBuyBoxOffer[]; featured: AmzBuyBoxFeatured[];
  sales_rank: number | null;     // Amazon Fashion Best Sellers Rank ("Rank:" on the card)
  suggest: number; suggest_note: string;
  profit_now: number | null; profit_suggest: number | null;
  profit_line: { per_pound: number; at_zero: number } | null;   // profit a pair = per_pound × price + at_zero (amzProfit is linear)
  gain_week: number | null;   // raise only: pairs a week × the extra profit a pair at the suggestion
  stake: number;
}
// One answer's sizes: total, how many are ready (cards), and the count per reason (ready / left / changed / raised, or the old group).
export interface AmzAnswerSum { total: number; ready: number; reasons: Record<string, number> }
export interface AmzDeckData {
  cards: AmzDeckCard[]; counts: Record<AmzDeckKind, number>; in_stock: number;
  answers: Record<AmzAnswer, AmzAnswerSum>;
  answer_of: Record<string, [AmzAnswer, string]>;   // every in-stock size: [answer, reason]
  last_all: AmzBuyBoxRun | null; running: AmzBuyBoxRun | null;
}
const EMPTY_SUM: AmzAnswerSum = { total: 0, ready: 0, reasons: {} };
export function getAmzBuyBoxDeck() {
  return request<AmzDeckData>(
    { url: '/amz-buybox-deck', method: 'GET' },
    (b) => ({
      cards: (b.cards || []) as AmzDeckCard[], counts: (b.counts || { new: 0, raise: 0, cut: 0 }) as Record<AmzDeckKind, number>,
      in_stock: b.in_stock ?? 0,
      answers: { new: EMPTY_SUM, raise: EMPTY_SUM, cut: EMPTY_SUM, leave: EMPTY_SUM, off: EMPTY_SUM, ...(b.answers || {}) } as Record<AmzAnswer, AmzAnswerSum>,
      answer_of: (b.answer_of || {}) as Record<string, [AmzAnswer, string]>,
      last_all: b.last_all ?? null, running: b.running ?? null,
    })
  );
}
// Go through's press details, recorded with a Set / Undo (applyAmzPrice `buybox`) or a Leave — the agree rate, read later.
export interface AmzBuyBoxPress { tab: AmzDeckKind; our_price: number; suggested: number }
// LEAVE on Go through: nothing to Amazon; the Due date moves 4 weeks out (a later one kept) and the press is recorded.
export function leaveAmzBuyBox(code: string, press: AmzBuyBoxPress) {
  return request<{ next_review: string | null; recorded: boolean }>(
    { url: '/amz-buybox-leave', method: 'POST', data: { code, ...press } },
    (b) => ({ next_review: b.next_review ?? null, recorded: !!b.recorded })
  );
}

// Buy Box "Team week" (2026-11-12; server utils/amzBuyBoxTeam.js — THE rules). READ ONLY.
export type AmzTeamWhy = 'held' | 'under' | 'tie' | 'not_live' | 'walk';
export interface AmzTeamPerson {
  name: string; changes: number; cuts: number; raises: number; holds: number;
  won_back: number; raises_kept: number; kept_pairs: number; kept_profit: number;
  to_look: number; waiting: number; superseded: number; not_judged: number;
}
export interface AmzTeamLook {
  id: number; code: string; title: string | null; by: string; changed_at: string; old_price: number; new_price: number;
  why: AmzTeamWhy[]; walk: number | null; result: 'won_back' | 'raise_kept' | null;
  before: { share: number | null; holder: AmzBuyBoxHolder; lead_price: number | null; our_price: number | null };
  after: { share: number | null } | null;
}
export interface AmzTeamWeek { people: AmzTeamPerson[]; look: AmzTeamLook[] }
export interface AmzTeamData { this_start: string; last_start: string; history_from: string | null; weeks: { this: AmzTeamWeek; last: AmzTeamWeek } }
export function getAmzBuyBoxTeam() {
  return request<AmzTeamData>(
    { url: '/amz-buybox-team', method: 'GET' },
    (b) => ({ this_start: b.this_start, last_start: b.last_start, history_from: b.history_from ?? null, weeks: b.weeks })
  );
}
export function startAmzBuyBoxRead(groupid?: string) {
  return request<{ run: { id: number; scope: string; total: number } }>(
    { url: '/amz-buybox-read', method: 'POST', data: groupid ? { groupid } : {} },
    (b) => ({ run: b.run })
  );
}

// Amazon Order — landing list: every managed SKU + Amazon profit / unit profit, best performers first. No server-side search or cap —
// the ~520-row set ships whole and is searched client-side (mirrors getInvStyles).
export function getAmazonOrderList() {
  return request<{
    count: number; no_supply_default_until: string | null; rows: AmazonOrderRow[];
    // Stocked sizes not listed on Amazon (server header: off_amazon) — a search finds them, nothing else reads them.
    off_amazon: AmazonOrderRow[];
    to_place: AmazonOrderToPlace; on_order: AmazonOrderOnOrder;
    supplier_orders: AmazonSupplierOrders[];
    supplier_stock: AmazonSupplierStockCheck[];
    // The Hot | Warm bars (server utils/portfolio.js). hot_bar = the 30-day profit at the top-20% line of sizes that sold in 30
    // days — Hot is profit_30d >= it; null when nothing sold (Hot empty). warm_min_unit_profit = Warm's unit-profit floor.
    hot_bar: number | null; warm_min_unit_profit: number;
    rank_solid: number; rank_urgent: number;   // the Ranked flag's bands (server utils/amzRank.js) — 200k / 100k
  }>(
    { url: '/amazon-order-list', method: 'GET' },
    (b) => ({
      count: b.count ?? (b.rows || []).length,
      // The day a "Can't get it" pressed today would last until (three months out — utils/noSupply.js), for the confirm's wording.
      no_supply_default_until: b.no_supply_default_until ?? null,
      rows: ((b.rows || []) as AmazonOrderRow[]).map((r) => normaliseAmazonOrderRow(r, true)),
      off_amazon: ((b.off_amazon || []) as AmazonOrderRow[]).map((r) => normaliseAmazonOrderRow(r, false)),
      // Absent (an older server) reads as "nothing waiting" rather than NaN — the indicator then simply doesn't appear.
      to_place: {
        units: Number(b.to_place?.units) || 0,
        skus: Number(b.to_place?.skus) || 0,
        suppliers: Number(b.to_place?.suppliers) || 0,
        oldest_days: b.to_place?.oldest_days === null || b.to_place?.oldest_days === undefined ? null : Number(b.to_place.oldest_days),
      },
      on_order: { units: Number(b.on_order?.units) || 0, skus: Number(b.on_order?.skus) || 0 },
      // Absent (the VPS not yet deployed) reads as "no order on record" for every supplier — the bar still works as a picker.
      supplier_orders: (b.supplier_orders || []) as AmazonSupplierOrders[],
      supplier_stock: (b.supplier_stock || []) as AmazonSupplierStockCheck[],
      hot_bar: b.hot_bar === null || b.hot_bar === undefined ? null : Number(b.hot_bar),
      warm_min_unit_profit: Number(b.warm_min_unit_profit) || 3,
      rank_solid: Number(b.rank_solid) || 200000,
      rank_urgent: Number(b.rank_urgent) || 100000,
    })
  );
}

// Shopify Order — the local-shelf counterpart of Amazon Order, at STYLE grain with the full size curve nested (routes/shopify-order-list.js).
// stock = sellable shelf (#FREE, less anything committed to Amazon); on_order = un-arrived LOCAL lines (ordertype 2, TO PLACE + ON ORDER);
// sold_30 / sold_90 / sold_365 = Shopify units (SHP, qty > 0). Per-style figures are the sum of the sizes. supplier on a size is skumap.supplier —
// what /order-status-add validates the line against. Order quantities are the page's own scratchpad, not a server field.
export interface ShopifyOrderSize {
  code: string; size: string; supplier: string | null;
  stock: number; on_order: number; sold_30: number; sold_90: number; sold_365: number;
  // The size's "Can't get it" mark (utils/noSupply.js — one store, per size). since/until/by outlive it, for the "Couldn't get it" note.
  no_supply: boolean; no_supply_since: string | null; no_supply_until: string | null; no_supply_by: string | null;
}
export interface ShopifyOrderStyle {
  groupid: string; title: string | null; brand: string | null; supplier: string | null; season: string | null; status: string | null;
  // "Can't get it" summed up for the style (utils/noSupply.js — marks are per size). no_supply = marked WHOLE (every size marked now);
  // no_supply_sizes = how many of its sizes are marked now. since/until/by = the mark that speaks for it (newest live; with none live,
  // newest lapsed, so a style that has come back can say why it was away). Dates 'YYYY-MM-DD' (London), null when never marked.
  no_supply: boolean;
  no_supply_sizes: number;
  no_supply_since: string | null;
  no_supply_until: string | null;
  no_supply_by: string | null;
  price: number | null; cost: number | null;
  stock: number; on_order: number; sold_30: number; sold_90: number; sold_365: number;
  sizes: ShopifyOrderSize[];
}
// Same two screen-level backlog figures as Amazon Order, for ordertype 2 (local) instead of 3.
export type ShopifyOrderToPlace = AmazonOrderToPlace;
export type ShopifyOrderOnOrder = AmazonOrderOnOrder;

// One call, whole list (~300 styles / ~2,100 sizes) — searched client-side, like getAmazonOrderList.
export function getShopifyOrderList() {
  return request<{
    count: number; no_supply_default_until: string | null; styles: ShopifyOrderStyle[];
    to_place: ShopifyOrderToPlace; on_order: ShopifyOrderOnOrder;
  }>(
    { url: '/shopify-order-list', method: 'GET' },
    (b) => ({
      count: b.count ?? (b.styles || []).length,
      // The day a "Can't get it" pressed today would last until (three months out — utils/noSupply.js), for the confirm's wording.
      no_supply_default_until: b.no_supply_default_until ?? null,
      styles: ((b.styles || []) as ShopifyOrderStyle[]).map((st) => ({
        ...st,
        no_supply: st.no_supply === true,
        no_supply_sizes: Number(st.no_supply_sizes) || 0,
        no_supply_since: st.no_supply_since ?? null,
        no_supply_until: st.no_supply_until ?? null,
        no_supply_by: st.no_supply_by ?? null,
        sizes: (st.sizes || []).map((z) => ({
          ...z,
          no_supply: z.no_supply === true,
          no_supply_since: z.no_supply_since ?? null,
          no_supply_until: z.no_supply_until ?? null,
          no_supply_by: z.no_supply_by ?? null,
        })),
      })),
      to_place: {
        units: Number(b.to_place?.units) || 0,
        skus: Number(b.to_place?.skus) || 0,
        suppliers: Number(b.to_place?.suppliers) || 0,
        oldest_days: b.to_place?.oldest_days === null || b.to_place?.oldest_days === undefined ? null : Number(b.to_place.oldest_days),
      },
      on_order: { units: Number(b.on_order?.units) || 0, skus: Number(b.on_order?.skus) || 0 },
    })
  );
}

// Shopify Order's SELLERS view (routes/shopify-sellers-list.js): one row per non-Birkenstock size that sold on Shopify in 30 days (net).
// fba_total = live + inbound + Amazon-bound, as Amazon Order counts it. missed = nothing anywhere (no local, nothing on local order, none at
// FBA, not Can't get) — the server's rule, read by the page's Missed preset and the Daily tile alike.
export interface ShopifySellerRow {
  code: string; groupid: string; size: string; title: string | null; brand: string | null; supplier: string | null;
  price: number | null; cost: number | null;
  units_30: number; units_90: number; unit_profit: number | null;
  local_stock: number; on_order: number; on_amazon: boolean; fba_live: number; fba_total: number;
  last_sold: string | null;
  no_supply: boolean; no_supply_since: string | null; no_supply_until: string | null; no_supply_by: string | null;
  // "Don't order" — a dud size, out of Missed until it sells again on Shopify (the server lapses it; false once lapsed).
  dont_order: boolean; dont_order_at: string | null; dont_order_by: string | null;
  missed: boolean;
}
export function getShopifySellersList() {
  return request<{ count: number; missed_count: number; rows: ShopifySellerRow[] }>(
    { url: '/shopify-sellers-list', method: 'GET' },
    (b) => ({
      count: b.count ?? (b.rows || []).length,
      missed_count: Number(b.missed_count) || 0,
      rows: ((b.rows || []) as ShopifySellerRow[]).map((r) => ({
        ...r, no_supply: r.no_supply === true, dont_order: r.dont_order === true, missed: r.missed === true,
      })),
    })
  );
}
// Mark / undo "Don't order" on one size (routes/shopify-dont-order-set.js / -clear.js). Who and when are stamped server-side.
export function setShopifyDontOrder(code: string) {
  return request<{ code: string }>({ url: '/shopify-dont-order-set', method: 'POST', data: { code } }, (b) => ({ code: b.code }));
}
export function clearShopifyDontOrder(code: string) {
  return request<{ cleared: boolean }>({ url: '/shopify-dont-order-clear', method: 'POST', data: { code } }, (b) => ({ cleared: b.cleared === true }));
}

// "Can't get it" (utils/noSupply.js — ONE store, per size; off both order screens for three months). WHOLE STYLES: a mark on every live
// size of each — Shopify Order's style view, a ticked batch on Back Office → Seasons. The server stamps the dates and who did it; nothing
// else changes (season, status, pricing). `updated` = the SIZES actually marked.
export function setNoSupply(groupids: string[]) {
  return request<{ since: string; until: string; by: string | null; updated: string[] }>(
    { url: '/no-supply-set', method: 'POST', data: { groupids } },
    (b) => ({ since: String(b.since || ''), until: String(b.until || ''), by: b.by ?? null, updated: b.updated || [] })
  );
}
// Single SIZES (owner, 2026-11-13) — Amazon Order, which lists by size; "Still can't" on a size.
export function setNoSupplySizes(codes: string[]) {
  return request<{ since: string; until: string; by: string | null; updated: string[] }>(
    { url: '/no-supply-set', method: 'POST', data: { codes } },
    (b) => ({ since: String(b.since || ''), until: String(b.until || ''), by: b.by ?? null, updated: b.updated || [] })
  );
}
// Release — the supplier came back, or the note on a size / style whose park has lapsed, or an order just landed for it. `groupids`
// releases every size of each style; `codes` single sizes; both in one call is fine. Idempotent; `cleared` = what actually carried a mark.
export function clearNoSupply(groupids: string[], codes: string[] = []) {
  return request<{ cleared: string[] }>(
    { url: '/no-supply-clear', method: 'POST', data: { groupids, codes } },
    (b) => ({ cleared: b.cleared || [] })
  );
}

// Amazon Pricing — Stage 2 drill: one SKU's header. Mirrors getDrill().
export function getAmzDrill(code: string) {
  return request<AmzDrillData>(
    { url: '/amz-drill', method: 'GET', params: { code } },
    (b) => ({ header: b.header })
  );
}

// Amazon Pricing — drill report (lazy): recent amz_price_log changes for one SKU. Mirrors getPriceHistory().
export function getAmzHistory(code: string, limit?: number) {
  return request<AmzHistoryData>(
    { url: '/amz-history', method: 'GET', params: { code, limit } },
    (b) => ({ rows: b.rows || [], limit: b.limit, truncated: !!b.truncated })
  );
}

// Amazon Pricing — drill report (lazy): recent raw Amazon sales (incl. returns) for one SKU. Mirrors getSales().
export function getAmzSales(code: string, limit?: number) {
  return request<AmzSalesData>(
    { url: '/amz-sales', method: 'GET', params: { code, limit } },
    (b) => ({ rows: b.rows || [], limit: b.limit, truncated: !!b.truncated })
  );
}

// Amazon Pricing — direct SKU search across all managed segments (and un-segmented styles). Narrowing steps go over as repeatable
// has=/not= params; the route still accepts the legacy single `term`, which is what cross-module ?q= deep links rely on.
export function findAmzSkus(steps: AmzFindStep[]) {
  const has = steps.filter((s) => s.op === 'has').map((s) => s.term);
  const not = steps.filter((s) => s.op === 'not').map((s) => s.term);
  return request<AmzFindData>(
    { url: '/amz-find', method: 'GET', params: { has: has.length > 0 ? has : undefined, not: not.length > 0 ? not : undefined } },
    (b) => ({
      rows: (b.results as AmzFindRow[]) || [],
      total: b.total ?? (b.results ? b.results.length : 0),
      count: b.count ?? (b.results ? b.results.length : 0),
      limit: b.limit ?? 200,
      truncated: !!b.truncated,
    })
  );
}

// Amazon Pricing — record a new price for one SKU (W-A1). Since 2026-11-11 the server then SENDS it to Amazon (utils/amzPricePush.js);
// the result is in `amazon`. Optionally parks the SKU (skumap.next_amz_price_review) so it drops off the winners/losers queue — reviewDays mirrors
// Shopify W1: null/omitted = "None" (leave the review date untouched, SKU stays in the list); an integer >= 1 parks until today+N.
// Returns amz_sku + rrp (so the session basket can build the upload file straight from the response) + next_review (null when None).
// buybox (Go through only): the press to record — a Set also moves the Due date 4 weeks out (a later one kept), server-side.
export function applyAmzPrice(code: string, newPrice: number, note?: string, reviewDays?: number | null,
  buybox?: AmzBuyBoxPress & { action: 'set' | 'undo' }) {
  return request<AmzApplyResult>(
    // Only send reviewDays when it's a real period, so a "None" never reaches the server as a stray value (matches updateProductPrice).
    { url: '/amz-apply', method: 'POST', data: { code, newPrice, note, ...(reviewDays != null ? { reviewDays } : {}), ...(buybox ? { buybox } : {}) } },
    (b) => ({ log_id: b.log_id, code: b.code, amz_sku: b.amz_sku, new_price: b.new_price, old_price: b.old_price, rrp: b.rrp ?? null, next_review: b.next_review ?? null, warnings: b.warnings || [], amazon: (b.amazon ?? null) as AmzSendOutcome | null })
  );
}

// Amazon Pricing — rebuild the upload basket from the audit log (amz_price_log), so it survives a browser close / machine restart. Returns
// the whole team's price changes in the last 12h (latest price per SKU, any operator), each carrying the fields the upload file needs — so
// whoever is at the desk can upload a colleague's pending change. The item shape matches AmzBasketItem so the context can hydrate from it.
export interface AmzBasketFetchItem { id: number; code: string; amz_sku: string | null; size: string; title: string | null; segment: string | null; old_price: number | null; new_price: number; rrp: number | null; }
// The last confirmed Seller Central upload (any operator): when, who, how many SKUs — so the UI can reassure "already uploaded" even when
// the basket is empty. null if nothing has ever been marked uploaded.
export interface AmzLastUpload { at: string; by: string | null; count: number; }
// Amazon Pricing — "Send to Amazon": send every pending price (the basket) live through the SP-API. Nothing is stored about a failure —
// the reasons come back here for the screen (owner, 2026-11-11).
export interface AmzPushFailure { code: string; price: number; message: string; }
export function pushAmzPrices(codes?: string[]) {
  return request<{ sent: { code: string; price: number }[]; failed: AmzPushFailure[] }>(
    { url: '/amz-price-push', method: 'POST', data: codes && codes.length ? { codes } : {}, timeout: 180000 },
    (b) => ({ sent: b.sent || [], failed: (b.failed || []) as AmzPushFailure[] })
  );
}

export function getAmzBasket() {
  return request<{ items: AmzBasketFetchItem[]; lastUpload: AmzLastUpload | null }>(
    { url: '/amz-basket', method: 'GET' },
    (b) => ({ items: (b.items || []) as AmzBasketFetchItem[], lastUpload: (b.lastUpload ?? null) as AmzLastUpload | null })
  );
}

// Amazon Pricing — confirm a downloaded file has been uploaded to Seller Central. `ids` are the amz_price_log row ids the file covered
// (latest pending row per SKU); the server stamps those + older same-code pending rows as uploaded, clearing them from the basket team-wide.
export function markAmzUploaded(ids: number[]) {
  return request<{ updated: number }>(
    { url: '/amz-mark-uploaded', method: 'POST', data: { ids } },
    (b) => ({ updated: b.updated })
  );
}

// Amazon Pricing — batch "mark reviewed" (W-A2). Parks a selection of SKUs left UNCHANGED (no price applied) so they drop off the
// winners/losers queue and the derived Amazon segment clock advances. Returns how many rows were parked + the review date set.
export function markAmzReviewed(codes: string[], reviewDays: number, note?: string) {
  return request<{ updated: number; nextReview: string | null }>(
    { url: '/amz-review', method: 'POST', data: { codes, reviewDays, ...(note ? { note } : {}) } },
    (b) => ({ updated: b.updated, nextReview: b.nextReview ?? null })
  );
}

export function getDrill(groupid: string, days?: number) {
  return request<DrillData>(
    { url: '/pricing-drill', method: 'GET', params: { groupid, days } },
    (b) => ({ header: b.header, timeline: b.timeline || [], weeks: b.weeks || [], bands: b.bands || [], sizes: b.sizes || [], days: b.days })
  );
}

export function findProducts(term: string) {
  return request<FindRow[]>({ url: '/pricing-find', method: 'GET', params: { term } }, (b) => b.results || []);
}

// Shopify vs Amazon (/pricing/vs-amazon, rebuilt 2026-12-09 — rules in server utils/shopifyAmazonMatch.js): every style live on Shopify
// with a size in stock at Amazon; Shopify's style price against Amazon's DEAREST in-stock size, to the penny.
export type VsAmazonCompare = 'higher' | 'lower' | 'same';
export interface VsAmazonSize { code: string; size: string; price: number; live: number; }
export interface VsAmazonRow {
  groupid: string; title: string | null; segment: string | null; supplier: string | null; codes: string | null;
  shopify_price: number | null; amazon_top: number | null;
  amazon_single: boolean;            // every in-stock Amazon size at one price — only then is "Set Amazon to" offered
  compare: VsAmazonCompare | null;   // Shopify higher / lower / same as amazon_top
  shp_30d: number; amz_30d: number;
  sizes: VsAmazonSize[];             // in-stock Amazon sizes only
}
export function getVsAmazon() {
  return request<VsAmazonRow[]>({ url: '/pricing-vs-amazon', method: 'GET' }, (b) => b.rows || []);
}
// One press: side 'shopify' = set Shopify to Amazon's dearest in-stock size; 'amazon' = set every Amazon size (in stock or not) to Shopify's.
// The server re-reads the style and picks the price itself.
export interface VsAmazonMatchData {
  groupid: string; side: 'shopify' | 'amazon'; price: number; warnings: string[];
  shopify?: { pushed: boolean; message?: string } | null;
  amazon?: { sent: number; failed: { size: string; message: string }[]; skipped: string | null };
}
export function matchVsAmazon(groupid: string, side: 'shopify' | 'amazon') {
  return request<VsAmazonMatchData>({ url: '/pricing-vs-amazon-match', method: 'POST', data: { groupid, side } }, (b) => ({
    groupid: b.groupid, side: b.side, price: Number(b.price), warnings: b.warnings || [], shopify: b.shopify ?? null, amazon: b.amazon,
  }));
}

// Drill report: recent Shopify price changes for a style (audit log). Lazy — called when the "Price history" section is opened.
export function getPriceHistory(groupid: string, limit?: number) {
  return request<PriceHistoryData>(
    { url: '/pricing-history', method: 'GET', params: { groupid, limit } },
    (b) => ({ rows: b.rows || [], limit: b.limit, truncated: !!b.truncated })
  );
}

// Drill report: recent raw Shopify sales for a style, each with its sold price. Lazy — called when the "Recent sales" section is opened.
export function getSales(groupid: string, limit?: number) {
  return request<SalesData>(
    { url: '/pricing-sales', method: 'GET', params: { groupid, limit } },
    (b) => ({ rows: b.rows || [], limit: b.limit, truncated: !!b.truncated })
  );
}

// Add / Modify Product — Stage 1 search. Matches a groupid fragment against skusummary; results come back in groupid sort order.
// `limited` is true when the server trimmed the set (more matches exist) so the page can prompt the user to narrow the search.
export function searchProducts(term: string) {
  return request<{ results: ProductRow[]; limited: boolean }>(
    { url: '/product-search', method: 'GET', params: { term } },
    (b) => ({ results: b.results || [], limited: !!b.limited })
  );
}

// Add / Modify Product — Stage 2a. Load one product's full header (skusummary + title + attributes) for the edit panel. Read-only.
export function getProduct(groupid: string) {
  // Server returns the header (product) and sizes separately; fold them into one ProductDetail for the caller.
  return request<ProductDetail>(
    { url: '/product-get', method: 'GET', params: { groupid } },
    (b) => ({ ...b.product, sizes: b.sizes || [] }) as ProductDetail
  );
}

// Edit Stage 1 — dropdown option lists for the attribute fields.
export function getProductLookups() {
  return request<ProductLookups>({ url: '/product-lookups', method: 'GET' }, (b) => b.lookups as ProductLookups);
}

// Create a brand-new product (header basics). Sends the same fields as an edit; server rejects if the groupid already exists or the
// generated handle clashes (return_code ALREADY_EXISTS / HANDLE_TAKEN). On success returns the (upper-cased) groupid + its handle.
export function createProduct(groupid: string, fields: ProductEditFields) {
  return request<{ groupid: string; handle: string }>(
    { url: '/product-create', method: 'POST', data: { groupid, ...fields } },
    (b) => ({ groupid: b.groupid, handle: b.handle })
  );
}

// Copy an existing product to a brand-new groupid (the legacy "Copy" button). Clones the header + pricing + sizes; BLANKS the barcodes;
// forces Shopify OFF; for Birkenstock swaps the title's width word for the <Narrow/Regular> placeholder; clones the image under a new
// name (best-effort). Server rejects a target that exists / a clashing handle (ALREADY_EXISTS / HANDLE_TAKEN). Returns the new groupid.
export interface ProductCopyData { groupid: string; handle: string; image: { copied: boolean; imagename: string | null }; }
export function copyProduct(sourceGroupid: string, newGroupid: string) {
  return request<ProductCopyData>(
    { url: '/product-copy', method: 'POST', data: { sourceGroupid, newGroupid } },
    (b) => ({ groupid: b.groupid, handle: b.handle, image: b.image })
  );
}

// PERMANENTLY delete a product (irreversible, no archive). Removes the Shopify listing + skusummary/title/attributes/skumap + image;
// keeps sales/report data. `confirm` must equal the groupid (the operator re-typed it) — the server re-checks. On a Shopify failure the
// server aborts and deletes nothing (return_code SHOPIFY_DELETE_FAILED) so the operator can retry.
export interface ProductDeleteData { groupid: string; shopifyDeleted: boolean; imageDeleted: boolean; }
export function deleteProduct(groupid: string, confirm: string) {
  return request<ProductDeleteData>(
    { url: '/product-delete', method: 'POST', data: { groupid, confirm } },
    (b) => ({ groupid: b.groupid, shopifyDeleted: Boolean(b.shopifyDeleted), imageDeleted: Boolean(b.imageDeleted) })
  );
}

// Edit Stage 1 — save the attribute/enum fields (brand, colour, season -> skusummary; gender, producttype -> attributes).
export function updateProduct(groupid: string, fields: ProductEditFields) {
  return request<{ groupid: string; saved: ProductEditFields; shopify?: ShopifyPushResult }>(
    { url: '/product-update', method: 'POST', data: { groupid, ...fields } },
    (b) => ({ groupid: b.groupid, saved: b.saved as ProductEditFields, shopify: b.shopify })
  );
}

// Image uploads carry up to 25MB per file, then process + SFTP + a Shopify push server-side — far past the shared 15s timeout.
const IMAGE_UPLOAD_TIMEOUT = 120000;

// Upload/replace a product's main image (multipart). The server converts it to a square JPEG (2048 max, never enlarged), SFTPs it to
// the image host, and updates skusummary.imagename + the main product_images row — returning the new filename + public URL. `title`
// (the on-screen title) seeds the SEO filename server-side.
// NOTE: Content-Type is set to multipart/form-data so axios keeps the FormData intact (the shared instance defaults to JSON) and adds
// the multipart boundary itself.
export interface ProductImageData { groupid: string; imagename: string; url: string; shopify?: ShopifyPushResult; }
export function uploadProductImage(groupid: string, file: File, title?: string) {
  const form = new FormData();
  form.append('image', file);
  form.append('groupid', groupid);
  if (title) form.append('title', title);
  return request<ProductImageData>(
    { url: '/product-image', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: IMAGE_UPLOAD_TIMEOUT },
    (b) => ({ groupid: b.groupid, imagename: b.imagename, url: b.url, shopify: b.shopify })
  );
}

// --- Product gallery (product_images — docs/product-images-plan.md). Position 1 = the main image (changed only via uploadProductImage);
// 2.. = extra images, added / deleted / moved here. Every write returns the whole gallery and re-pushes to Shopify when the product is live.
export interface GalleryImage {
  id: number;
  position: number;            // 1 = main
  filename: string;            // served at https://images.brookfieldcomfort.com/<filename>
  view: string | null;         // whitelisted view word from the source filename ('sole', 'side', …)
  alt: string | null;
  width: number | null;
  height: number | null;
  on_shopify: boolean;         // linked to a Shopify media item
}
// single_ok (GET only): the TEMPORARY "only one image available" mark — see setSingleImageOk.
export interface GalleryResult { groupid: string; images: GalleryImage[]; shopify?: ShopifyPushResult | null; single_ok?: boolean; }
export interface GalleryAddResult extends GalleryResult { added: number; failed: { name: string; message: string }[]; }

export function getProductImages(groupid: string) {
  return request<GalleryResult>(
    { url: '/product-images', method: 'GET', params: { groupid } },
    (b) => ({ groupid: b.groupid, images: b.images || [], single_ok: !!b.single_ok })
  );
}
export function addProductImages(groupid: string, files: File[], title?: string) {
  const form = new FormData();
  files.forEach((f) => form.append('images', f));
  form.append('groupid', groupid);
  if (title) form.append('title', title);
  return request<GalleryAddResult>(
    { url: '/product-images-add', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: IMAGE_UPLOAD_TIMEOUT },
    (b) => ({ groupid: b.groupid, images: b.images || [], shopify: b.shopify, added: b.added || 0, failed: b.failed || [] })
  );
}
export function deleteProductImage(groupid: string, id: number) {
  return request<GalleryResult>(
    { url: '/product-images-delete', method: 'POST', data: { groupid, id }, timeout: IMAGE_UPLOAD_TIMEOUT },
    (b) => ({ groupid: b.groupid, images: b.images || [], shopify: b.shopify })
  );
}
export function moveProductImage(groupid: string, id: number, direction: 'left' | 'right') {
  return request<GalleryResult>(
    { url: '/product-images-move', method: 'POST', data: { groupid, id, direction }, timeout: IMAGE_UPLOAD_TIMEOUT },
    (b) => ({ groupid: b.groupid, images: b.images || [], shopify: b.shopify })
  );
}
// TEMPORARY (owner, 2026-10-13): mark a product "only one image available" so the Missing Images counter treats it as done. Goes with
// skusummary.single_image_ok_at once the re-imaging push is finished.
export function setSingleImageOk(groupid: string, ok: boolean) {
  return request<{ single_ok: boolean }>(
    { url: '/product-images-single-ok', method: 'POST', data: { groupid, ok } },
    (b) => ({ single_ok: !!b.single_ok })
  );
}

// Missing Images screen (Back Office): every Shopify-live product with how many images we hold. done = image_count >= min_images, or
// single_ok (marked "only one image available" — temporary); low_res_main is an optional filter only. shopify_count > image_count = images added in the Shopify UI we don't hold.
export interface MissingImageRow {
  groupid: string; title: string | null; brand: string | null; imagename: string | null; status: string | null; stock: number;
  image_count: number; main_side: number | null; low_res_main: boolean; done: boolean; added_today: boolean; single_ok: boolean;
  shopify_count: number | null;
}
export interface MissingImagesData {
  min_images: number; min_main_side: number;
  summary: { products: number; single: number; single_in_stock: number; done_today: number; added_in_shopify: number; shopify_ok: boolean };
  rows: MissingImageRow[];
}
export function getImagesMissing() {
  return request<MissingImagesData>(
    { url: '/images-missing', method: 'GET', timeout: 30000 },
    (b) => ({ min_images: b.min_images, min_main_side: b.min_main_side, summary: b.summary, rows: b.rows || [] })
  );
}

// Save the price fields (cost, rrp, tax, base shopify price) on skusummary. Enforces legacy rules server-side (cost>0, rrp>0, rrp>=cost)
// and pushes live to Shopify (Admin API) when the product is on. Logs a price_change_log ('SHP') row whenever the Shopify price actually
// changes; `extras.note` (optional) rides on that row, `extras.reviewDays` (optional int >= 1) parks the style until today+N. Returns the
// numbers actually written (shopify price defaults to rrp if left blank), whether a log row was written, and the review date (if any).
export interface ProductPriceFields { cost: string; rrp: string; shopifyPrice: string; }
export interface ProductPriceExtras { reviewDays?: number | null; note?: string; }
export interface ProductPriceSaved { cost: number; rrp: number; price: number; }
export function updateProductPrice(groupid: string, fields: ProductPriceFields, extras?: ProductPriceExtras) {
  return request<{ groupid: string; saved: ProductPriceSaved; logged: boolean; next_review: string | null; size_prices_ended: SizePriceEnded[]; shopify?: ShopifyPushResult; google?: GooglePushResult }>(
    {
      url: '/product-price',
      method: 'POST',
      data: {
        groupid,
        ...fields,
        // Only send the extras that are actually set, so an unused review/note never reaches the server as a stray value.
        ...(extras?.reviewDays != null ? { reviewDays: extras.reviewDays } : {}),
        ...(extras?.note ? { note: extras.note } : {}),
      },
    },
    (b) => ({
      groupid: b.groupid,
      saved: b.saved as ProductPriceSaved,
      logged: Boolean(b.logged),
      next_review: (b.next_review ?? null) as string | null,
      size_prices_ended: (b.size_prices_ended || []) as SizePriceEnded[],
      shopify: b.shopify,
      google: b.google,
    })
  );
}

// Save the size list (skumap). Client sends the full desired list in order; server reconciles (reorder/update/insert/delete).
export function updateProductSizes(groupid: string, sizes: { code: string; sizeDisplay: string; barcode: string; uksize: string }[]) {
  return request<{ groupid: string; sizes: ProductSize[]; shopify?: ShopifyPushResult }>(
    { url: '/product-sizes', method: 'POST', data: { groupid, sizes } },
    (b) => ({ groupid: b.groupid, sizes: b.sizes || [], shopify: b.shopify })
  );
}

// Toggle a product's Shopify listing on/off. Turning ON pushes the product to Shopify via the Admin API (create-or-update) and, only
// if that push succeeds, sets shopify=1; the response carries `push` (what happened on Shopify). Turning OFF just clears the flag
// (non-destructive — it does not unpublish). `status` lets a caller create as a DRAFT for testing; omitted -> server default ACTIVE.
// Non-SUCCESS return_codes the caller should surface: PRICE_REQUIRED, NO_SIZES, SHOPIFY_NOT_CONFIGURED, SHOPIFY_PUSH_FAILED,
// SHOPIFY_USER_ERRORS, NOT_FOUND.
export interface ShopifyPushData { productId: string; handle: string; variantCount: number; isNew: boolean; }
export interface ShopifyToggleData { groupid: string; shopify: boolean; push?: ShopifyPushData; }

// Outcome of the automatic "re-push to Shopify on save" that the edit routes (update/price/sizes/image) run when a product is live.
// null/absent means "not live or Shopify off — nothing pushed"; pushed=false means the DB save succeeded but the Shopify push failed.
export interface ShopifyPushResult { pushed: boolean; isNew?: boolean; variantCount?: number; error?: string; message?: string; }

// Outcome of the automatic "re-push price to Google Merchant Center on save" that pricing-apply and product-price run when a product
// is live on Google. null/absent means "not live on Google, Google not configured, or no googleid yet — nothing pushed"; pushed=false
// means the DB save stands but the whole push failed (updated/failed/total cover PARTIAL success — a groupid can have several
// googleids, one per size). Unlike Shopify, a failed Google push isn't urgent to retry — the nightly scripts/google-jobs.js --nightly cron
// is still an eventual fallback.
export interface GooglePushResult { pushed: boolean; updated?: number; failed?: number; total?: number; error?: string; message?: string; }
export function setProductShopify(groupid: string, shopify: boolean, status?: 'ACTIVE' | 'DRAFT') {
  return request<ShopifyToggleData>(
    { url: '/product-shopify', method: 'POST', data: { groupid, shopify, ...(status ? { status } : {}) } },
    (b) => ({ groupid: b.groupid, shopify: b.shopify, push: b.push })
  );
}

// Produce the Amazon Seller Central upload file (.xlsm) for one product. The server shells out to a Python helper that injects rows
// into the SHOES.xlsm template and returns the file base64-encoded (kept in the standard envelope). Side effect (mirrors the batch
// script): stamps skumap sku/status and skips variants already on Amazon. Caller decodes `file` to a Blob to trigger a download.
// Non-SUCCESS codes to surface: NOT_FOUND, NO_BRAND, INVALID_RRP, NO_SIZES, NO_ROWS, GENERATE_FAILED.
export interface AmazonUploadData {
  groupid: string; filename: string; variants: number; skipped: number; skumapUpdated: number; file: string;
}
export function generateAmazonUpload(groupid: string) {
  return request<AmazonUploadData>(
    { url: '/product-amazon', method: 'POST', data: { groupid } },
    (b) => ({
      groupid: b.groupid, filename: b.filename, variants: b.variants,
      skipped: b.skipped, skumapUpdated: b.skumapUpdated, file: b.file,
    })
  );
}

// List on Amazon (FBA), 2026-11-10 (server utils/amzListing.js): commit false = Amazon CHECKS each size (nothing created); true = lists
// them for real at the RRP, Fulfilled by Amazon, and stamps the accepted sizes in skumap. One style per press.
// Non-SUCCESS codes: MISSING_FIELDS, NOT_FOUND, INVALID_RRP, NO_SIZES, NOT_CONFIGURED, AMAZON_ERROR.
export type AmzListState = 'on_amazon' | 'no_barcode' | 'not_in_catalogue' | 'ready' | 'listed' | 'refused';
export interface AmzListSize {
  code: string; ean: string | null; sku: string; asin: string | null; productType: string | null; title: string | null;
  state: AmzListState; message: string | null;
}
export interface AmzListData { groupid: string; committed: boolean; price: number; sizes: AmzListSize[]; counts: Partial<Record<AmzListState, number>> }
// codes = only those sizes of the style (the Clearance screen lists ONE size per press — owner, 2026-11-15); omitted = every size.
export function amazonList(groupid: string, commit: boolean, codes?: string[]) {
  return request<AmzListData>(
    // Amazon validates each size (~3 s each, 5 at a time) — past the shared 15s timeout.
    { url: '/amz-list', method: 'POST', data: { groupid, commit, ...(codes ? { codes } : {}) }, timeout: 120000 },
    (b) => ({ groupid: b.groupid, committed: b.committed, price: b.price, sizes: b.sizes || [], counts: b.counts || {} })
  );
}

// Build the Seller Central .xlsm that DE-LISTS the given SKUs — the counterpart to generateAmazonUpload above, for the zero-stock
// "on Amazon, unknown to us" listings the Update Amazon import turns up. Writes NOTHING: the server is a pure formatter and the delete
// only happens when the operator uploads the file to Seller Central. Caller decodes `file` to a Blob to trigger a download.
// Non-SUCCESS codes to surface: MISSING_FIELDS, NO_ROWS, TOO_MANY, GENERATE_FAILED.
export interface AmzDeleteFileData { filename: string; skus: number; file: string }
export function generateAmzDeleteFile(skus: string[]) {
  return request<AmzDeleteFileData>(
    { url: '/amz-delete-file', method: 'POST', data: { skus } },
    (b) => ({ filename: b.filename, skus: b.skus, file: b.file })
  );
}

// reviewDays null = "None" (leave the review date untouched). note optional -> price_change_log.reason_notes.
export function applyPrice(groupid: string, newPrice: number, reviewDays: number | null, note?: string) {
  return request<ApplyData>(
    { url: '/pricing-apply', method: 'POST', data: { groupid, newPrice, reviewDays, note } },
    (b) => ({ groupid: b.groupid, new_price: b.new_price, old_price: b.old_price, next_review: b.next_review, warnings: b.warnings || [], size_prices_ended: b.size_prices_ended || [], shopify: b.shopify ?? null })
  );
}

// Shopify SIZE prices (2026-11-08, server utils/sizePrice.js): one size of a style at its own price, shown on Shopify against the style
// price; must be below the style price, the size in stock. Ends by itself when the size sells out or the style price reaches it.
export interface SizePriceSetData { code: string; groupid: string; size: string; price: number; old_price: number | null; style_price: number; warnings: string[]; shopify?: ShopifyPushResult | null; }
export function setSizePrice(code: string, price: number) {
  return request<SizePriceSetData>(
    { url: '/pricing-size-price-set', method: 'POST', data: { code, price } },
    (b) => ({ code: b.code, groupid: b.groupid, size: b.size, price: b.price, old_price: b.old_price ?? null, style_price: b.style_price, warnings: b.warnings || [], shopify: b.shopify ?? null })
  );
}
// Back to the style price for one size.
export function clearSizePrice(code: string) {
  return request<{ code: string; size: string; old_price: number; shopify?: ShopifyPushResult | null }>(
    { url: '/pricing-size-price-clear', method: 'POST', data: { code } },
    (b) => ({ code: b.code, size: b.size, old_price: b.old_price, shopify: b.shopify ?? null })
  );
}

export function parkStyle(groupid: string, reviewDays: number) {
  return request<ParkData>(
    { url: '/pricing-park', method: 'POST', data: { groupid, reviewDays } },
    (b) => ({ groupid: b.groupid, next_review: b.next_review })
  );
}

// Turn the Shopify "match Amazon price" autopilot on/off for a style. This flips the flag only — the price itself is (re)matched by the
// amz-match cron at its next afternoon sync. amazon_lowest = the current match target (Amazon lowest in stock), null if none in stock.
export interface MatchAmazonData { groupid: string; match_amazon: boolean; amazon_lowest: number | null; }
export function setMatchAmazon(groupid: string, enabled: boolean) {
  return request<MatchAmazonData>(
    { url: '/pricing-match-toggle', method: 'POST', data: { groupid, enabled } },
    (b) => ({ groupid: b.groupid, match_amazon: b.match_amazon, amazon_lowest: b.amazon_lowest ?? null })
  );
}

// Bulk W2 — park a whole SELECTION of styles at once (batch "just set review", no price change). The Shopify mirror of markAmzReviewed.
// Returns how many rows were parked + the review date set. A bulk PRICE change instead loops applyPrice() per style (so each style's
// live Shopify + Google push still runs), which is why there's no bulk-apply endpoint here.
export function parkStyleBulk(groupids: string[], reviewDays: number) {
  return request<{ updated: number; next_review: string | null }>(
    { url: '/pricing-park-bulk', method: 'POST', data: { groupids, reviewDays } },
    (b) => ({ updated: b.updated, next_review: b.next_review ?? null })
  );
}

// =============================================================================================================================
// Brands module — brand overview (revenue/profit per brand over a long window, against the window before it).
// =============================================================================================================================
// One row per brand, biggest revenue first, with a single "Others" row (isOthers) always last that folds every brand below the
// server's share threshold — `brands` lists what's inside it. Skechers never appears at all (see `excluded`). Percentages are
// null, not 0, where there's no divisor: marginPct on zero revenue, share on a zero total, and change% where the prior window had
// no trade (a brand's first season is "new", not "+100%").
export interface BrandOverviewRow {
  brand: string;
  isOthers: boolean;
  brands: string[] | null;   // the folded brand names — only on the Others row
  revenue: number;           // GROSS, VAT-inclusive — the figure that reconciles with Shopify/Seller Central and the bank
  netRevenue: number;        // the same trade ex-VAT (revenue / 1.2) — the denominator of marginPct
  profit: number;
  marginPct: number | null;  // profit / netRevenue: profit is already ex-VAT, so the denominator has to be too
  profitPerUnit: number | null;  // per NET unit (returns netted out)
  unitsSold: number;
  unitsReturned: number;
  returnRatePct: number | null;
  unitsNet: number;
  lines: number;
  revenueSharePct: number | null;
  profitSharePct: number | null;
  priorRevenue: number;
  priorProfit: number;
  revenueChangePct: number | null;
  profitChangePct: number | null;
}

export interface BrandOverviewTotals {
  revenue: number; netRevenue: number; profit: number; marginPct: number | null;
  unitsSold: number; unitsReturned: number; unitsNet: number; returnRatePct: number | null;
  priorRevenue: number; priorProfit: number;
  brands: number;            // how many brands actually traded in the window (Skechers excluded, Others counted individually)
}

export interface BrandOverviewData {
  months: number;
  channel: string;                      // 'all' (incl. the minor CM3 channel) | 'shp' | 'amz'
  from: string; to: string;             // current window, 'YYYY-MM-DD'
  priorFrom: string; priorTo: string;   // the same length immediately before it
  excluded: string[];                   // brands deliberately left out of every number on the screen
  othersSharePct: number;               // the fold threshold, so the UI can say what Others means
  totals: BrandOverviewTotals;
  rows: BrandOverviewRow[];
}

// Load the brand overview. `months` is 12 (default) or 6 and `channel` is 'all' | 'shp' | 'amz' — the server falls back to the
// defaults (12 / all) for anything else.
export function getBrandOverview(months?: number, channel?: string) {
  return request<BrandOverviewData>(
    { url: '/brand-overview', method: 'GET', params: { months, channel } },
    (b) => ({
      months: b.months,
      channel: b.channel,
      from: b.from, to: b.to, priorFrom: b.priorFrom, priorTo: b.priorTo,
      excluded: b.excluded || [],
      othersSharePct: b.othersSharePct,
      totals: b.totals,
      rows: b.rows || [],
    })
  );
}

// =============================================================================================================================
// Analytics module — Birk Availability (daily snapshot of Birkenstock core-size availability; the Google-Ads push/scale-back
// gauge). Called "Birk Tracker" until Sep 2026; renamed to end the clash with the Birk Tracker ORDER BOOK further down this file.
// =============================================================================================================================
// One daily snapshot row. full = Birk styles with all 3 core sizes (38/39/40) in FREE stock (the decision number);
// styles = all in-range Birk styles (grid offers 38/39/40, the ceiling); full_pct = full/styles (trend gauge).
// units7 = trailing 7-day all-channel Birk units sold ending on that date, computed live from `sales` (not stored).
// total_free = ALL Birk FREE units on hand that day (the whole tank); core_free = FREE units at core sizes 38/39/40. Both STORED,
// nullable (pre-totals rows are null). cover_weeks = total_free / units7 (whole tank / weekly burn) — the push/scale-back gauge; null
// when stock level or recent sales are unknown.
export interface BirkSnapshot {
  date: string; full: number; styles: number; full_pct: number; units7: number;
  total_free: number | null; core_free: number | null; cover_weeks: number | null;
}

// Read the stored history (default last 90 days) + the latest row for the headline. Oldest -> newest.
export function getBirkAvailability(days?: number) {
  return request<{ days: number; latest: BirkSnapshot | null; rows: BirkSnapshot[] }>(
    { url: '/birk-availability', method: 'GET', params: { days } },
    (b) => ({ days: b.days, latest: b.latest ?? null, rows: b.rows || [] })
  );
}

// "Update" button — recompute the current snapshot, upsert today's row (latest run of the day wins), prune rows older than 2 years.
export function updateBirkAvailability() {
  return request<{ latest: BirkSnapshot; pruned: number }>(
    { url: '/birk-availability-update', method: 'POST' },
    // The POST recomputes stock (full/styles/total_free/core_free) only; units7 & cover (live sales reads) aren't returned here —
    // default them. The page reloads via GET /birk-availability straight after, which carries the real units7 + cover.
    (b) => ({
      latest: {
        ...b.latest,
        units7: b.latest?.units7 ?? 0,
        total_free: b.latest?.total_free ?? null,
        core_free: b.latest?.core_free ?? null,
        cover_weeks: b.latest?.cover_weeks ?? null,
      },
      pruned: b.pruned ?? 0,
    })
  );
}

// =============================================================================================================================
// Analytics module — Slow (is the stock we buy shifting?).
// =============================================================================================================================
// One month or week (weeks start Monday). stock = units owned at the END of it (its last nightly stock_daily reading; the open period
// shows the latest) — null if no reading landed in it. sold = units sold in it, all channels, net of returns.
export interface StockSalesPeriod {
  start: string;          // YYYY-MM-DD, first day of the period
  stock: number | null;
  sold: number;
  partial: boolean;       // the current, still-open period
}

export interface StockSalesData {
  expected_date: string;  // the reading the nightly job should have written by now (DB's yesterday)
  latest: { date: string; units: number } | null;
  months: StockSalesPeriod[]; // oldest -> newest (the chart, and the list's Month view)
  weeks: StockSalesPeriod[];  // oldest -> newest (the list's Week view)
}

export function getStockSales() {
  return request<StockSalesData>(
    { url: '/analytics-stock-sales', method: 'GET' },
    (b) => ({
      expected_date: b.expected_date,
      latest: b.latest ?? null,
      months: b.months || [],
      weeks: b.weeks || [],
    })
  );
}

// Sell-through — the unit ledger (server utils/unitAge.js): pairs in / out / held, each held pair dated oldest-sells-first.
// Age bands: m0_3 = up to 3 months, m3_6, m6_12, m12 = over a year, pre = arrived before Goods In logging began (Jan 2025).
export interface AgeBands { m0_3: number; m3_6: number; m6_12: number; m12: number; pre: number }

export interface SellThroughMonth {
  month: string;      // YYYY-MM
  end: string;        // YYYY-MM-DD — the month end the held pairs are aged at (today for the open month)
  partial: boolean;
  in: number;         // pairs booked in by Goods In
  sold: number;       // pairs sold, all channels, net of returns
  profit: number;     // £, all channels
  held: number;       // pairs held at month end (rebuilt backwards from today)
  bands: AgeBands;
}

export interface SellThroughCohort {
  month: string;             // the arrival month
  in: number;
  left_3m: number | null;    // still held 3 month-ends later (null = not reached yet)
  left_6m: number | null;
  left_now: number;
}

export interface SellThroughStyle {
  groupid: string;
  title: string | null;
  brand: string | null;
  units: number;
  bands: AgeBands;
  oldest: string | null;     // oldest logged arrival among the held pairs; null when any predate the log
  sold_90: number;
}

export interface SellThroughData {
  today: string;
  recent: { d1: { in: number; sold: number }; d7: { in: number; sold: number }; d30: { in: number; sold: number }; d90: { in: number; sold: number } };
  months: SellThroughMonth[];      // oldest -> newest
  cohorts: SellThroughCohort[];    // oldest -> newest
  styles: SellThroughStyle[];      // oldest-heavy first
}

export function getSellThrough() {
  return request<SellThroughData>(
    { url: '/analytics-sell-through', method: 'GET' },
    (b) => ({
      today: b.today,
      recent: b.recent,
      months: b.months || [],
      cohorts: b.cohorts || [],
      styles: b.styles || [],
    })
  );
}

// Stock Position — the at-a-glance summary of Sell-through (server routes/analytics-stock-position.js). "_ya" = the same day a year ago.
export interface StockPositionData {
  today: string;
  year_ago: string;
  position: { held: number; held_ya: number; past90: number; past90_ya: number; cover: number | null; cover_ya: number | null };
  progress: { sold: number; sold_prev: number; bought: number; bought_prev: number | null };   // rolling 12 months vs the 12 before
  recent: SellThroughData['recent'];   // the moves boxes: today / 7 / 30 / 90 days, pairs in and out
  trend: { month: string; held: number; sold90: number; partial: boolean }[];   // every ledger month end, oldest first; sold90 = 90 days to it
  act: {
    slow_styles: number;
    slow_units: number;
    top: { groupid: string; title: string | null; units: number; past90: number; sold_90: number }[];
  };
}

export function getStockPosition() {
  return request<StockPositionData>(
    { url: '/analytics-stock-position', method: 'GET' },
    (b) => ({
      today: b.today,
      year_ago: b.year_ago,
      position: b.position,
      progress: b.progress,
      recent: b.recent,
      trend: b.trend || [],
      act: b.act,
    })
  );
}

// Revenue — rolling 12 months by channel against the 12 before (server routes/analytics-revenue.js). £, VAT-inclusive, net of returns.
export interface RevenueChannel {
  channel: string;        // 'SHP' | 'AMZ' | 'CM3' (whatever sales.channel holds)
  revenue: number;        // sold + returns
  sold: number;
  returns: number;        // negative
  units: number;          // net of returns
  prev_revenue: number;   // the same four, the 12 months before
  prev_sold: number;
  prev_returns: number;
  prev_units: number;
  off_file: number;       // of `revenue`, styles no longer in skusummary / shop items with no style — why the Winners box is lower
  cogs: number;           // cost of goods, ex VAT, at TODAY's skusummary.cost; returns put back
  prev_cogs: number;
  no_cost: number;        // revenue with no usable cost (not in cogs)
  prev_no_cost: number;
  cogs_filled: number;      // Amazon / CM3: deleted styles' cost at the channel's own cost ratio (already in cogs)
  prev_cogs_filled: number;
}

// A fee (or ads) line for one window: `real` from stored figures, `est` for days not covered (its own rate x Shopify revenue).
export interface RevenueFee {
  amount: number | null; real: number; est: number | null; rate: number | null;
  real_days: { from: string; to: string } | null;
}
// Royal Mail / packing bags: each window = that window's average per pair (from the owner's figure for it) x its pairs sold.
export interface RevenueOverhead { name: string; cur: number | null; prev: number | null }   // whole business, ex VAT (P&L)
export interface ShopifyExpenses {
  shopify_payments: { cur: RevenueFee; prev: RevenueFee };
  paypal: { cur: RevenueFee; prev: RevenueFee };
  advertising: RevenueOverhead;   // QuickFile P&L 6201, all Shopify's (was the Google Ads import)
  shipping: RevenueOverhead;      // QuickFile P&L 7501 Postage + 5003 Packaging (was hand-typed Royal Mail + bags)
  delivery: { cur: number; prev: number };   // INCOME: delivery customers paid, net of refunds, inc. VAT (free postage only ~5–25 Oct 26)
}

export interface RevenueData {
  from: string; to: string; prev_from: string; prev_to: string;   // YYYY-MM-DD, inclusive
  channels: RevenueChannel[];                                     // largest first
  shopify_expenses: ShopifyExpenses | null;
  amazon_expenses: { fees: { cur: number | null; prev: number | null } } | null;   // P&L seller fees less Shopify's + PayPal's
  overheads: RevenueOverhead[];
  accounts_turnover: { cur: number | null; prev: number | null } | null;   // P&L 4000 General Sales, ex VAT — a check, not summed                                   // whole business (P&L), [] until typed in
  // Stock at cost now / a year ago, the year's average, and turn = the year's cost of goods / that average
  stock: { value: number; units: number; prev_value: number | null; avg_value: number | null; turn: number | null } | null;
}

export function getRevenue() {
  return request<RevenueData>(
    { url: '/analytics-revenue', method: 'GET' },
    (b) => ({ from: b.from, to: b.to, prev_from: b.prev_from, prev_to: b.prev_to, channels: b.channels || [],
              shopify_expenses: b.shopify_expenses || null, amazon_expenses: b.amazon_expenses || null, overheads: b.overheads || [],
              accounts_turnover: b.accounts_turnover || null, stock: b.stock || null })
  );
}

// Revenue month by month — the last 12 complete calendar months (server routes/analytics-revenue-months.js). Each month is shaped
// like RevenueData's figures with the month in `cur` and nothing in `prev`, so the page adds it up with the same channelList().
export interface RevenueMonth extends Pick<RevenueData, 'channels' | 'shopify_expenses' | 'amazon_expenses' | 'overheads'> {
  month: string;      // 'YYYY-MM'
  from: string; to: string;
  year_before: boolean;   // the comparison month a year before the latest (first in the list) — shown, NOT in the total
  has_pl: boolean;    // false = the month's QuickFile P&L isn't imported yet, so no profit can be given
}

export function getRevenueMonths() {
  return request<RevenueMonth[]>({ url: '/analytics-revenue-months', method: 'GET' }, (b) => b.months || []);
}

// Sitting stock — styles held with no sale on any channel for `days` (or never sold). Live, per style.
export interface SittingStyle {
  groupid: string;
  title: string | null;
  brand: string | null;
  units: number;             // local + Amazon, one number
  last_sale: string | null;  // YYYY-MM-DD
  idle_days: number | null;  // days since the last sale; null = never sold
}

// Stock now split three ways that add up to total_units: selling (sold in `days`) | new (unsold, created under `new_days` ago) | sitting.
export interface StockSittingData {
  days: number;
  new_days: number;
  total_units: number;    // all stock, live (can differ from last night's stock_daily reading by today's movement)
  selling_units: number;
  new_units: number;
  sitting_units: number;
  styles: SittingStyle[]; // the sitting styles only, most pairs first
}

export function getStockSitting() {
  return request<StockSittingData>(
    { url: '/analytics-stock-sitting', method: 'GET' },
    (b) => ({
      days: b.days ?? 90,
      new_days: b.new_days ?? 90,
      total_units: b.total_units ?? 0,
      selling_units: b.selling_units ?? 0,
      new_units: b.new_units ?? 0,
      sitting_units: b.sitting_units ?? 0,
      styles: b.styles || [],
    })
  );
}

// Slow -> Sizes: every held size (code), longest without a sale first (server: routes/analytics-slow-sizes.js).
export interface SlowSize {
  code: string;
  groupid: string;
  size: string;
  title: string | null;
  brand: string | null;
  units: number;              // local + Amazon, one number
  last_sale: string | null;   // YYYY-MM-DD; null = never sold
  idle_days: number;          // since the LATER of the last sale and the oldest held pair's arrival
  idle_from: 'sale' | 'arrival';   // which of the two started the clock
  on_shelf: string;           // oldest held pair's arrival, YYYY-MM-DD ('2024-12-31' = before the log)
  on_shelf_days: number;
  style_sold_12m: number;     // the whole style, net, last 12 months
  sold_12m: number;           // THIS size, net, last 12 months
  uk: string | null;          // UK size ("5.5"); null = child size or none recorded
  clearance: boolean;         // idle 9+ calendar months — Slow movers' Clearance box
  size_price: number | null;  // its own Shopify price in force (server utils/sizePrice.js); null = sells at the style price
}
// A size of a listed style that we DON'T hold (ever arrived on Goods In or ever sold) — a grey tile on Slow movers.
export interface SlowOtherSize { groupid: string; code: string; size: string }

export function getSlowSizes() {
  return request<{ today: string; sizes: SlowSize[]; styles: { groupid: string; imagename: string | null }[]; others: SlowOtherSize[] }>(
    { url: '/analytics-slow-sizes', method: 'GET' },
    (b) => ({ today: b.today, sizes: b.sizes || [], styles: b.styles || [], others: b.others || [] })
  );
}

// THE STOCK LADDER (server: routes/analytics-stock-ladder.js, rules in utils/stockLadder.js; design docs/stock-ladder.md) — every held
// SKU on one of five steps, plus the Overstocked label (any step; its SKUs are INSIDE the steps' counts). Counts only for now.
export type LadderStepKey = 'arrived' | 'sold' | 'unsold90' | 'unsold180' | 'clearance';
// Why a size is Overstocked (server utils/stockLadder.js, 2026-12-06): 'unsold' = no sale since its latest delivery; 'selling' = it
// sells, but pairs of that delivery won't be gone by its day 90. ('cover' = the old 4 months' rule, an old server.)
export type LadderOverWhy = 'selling' | 'unsold' | 'cover' | null;
export interface StockLadder {
  today: string;
  held: { skus: number; units: number };
  steps: { step: number; key: LadderStepKey; skus: number; units: number }[];
  // over = the delivery pairs that won't be gone by day 90; judged = the pairs we hold now in the sizes being judged (day 30–89 of
  // their delivery). THE HEADLINE = over ÷ judged (docs/overstock/PLAN.md decisions 12–13). judged is absent from an old server.
  overstocked: { skus: number; units: number; over: number; judged?: number };
}
// ---- THE OVERSTOCK LIST (GET /overstock-list, server routes/overstock-list.js) — every Overstocked SKU, any brand, with its figures and
// both prices; the Overstock screen (/analytics/overstock, owner 2026-12-06: the over-buy first, prices second). Rules: utils/stockLadder.js.
export interface OverstockRow {
  code: string; groupid: string; size: string; title: string | null; brand: string | null; imagename: string | null;
  in_on: string | null; in_days: number | null;   // its latest Goods In delivery (YYYY-MM-DD) and days since
  bought: number | null;                          // pairs in that delivery
  sold_since: number | null;                      // net units sold since it, any channel
  held: number; held_here: number; held_amz: number;   // every pair we own now = here + everything Amazon holds
  over: number;                                   // that delivery's pairs that won't be gone by day 90
  why: 'unsold' | 'selling' | null;               // no sale since the delivery | selling too slowly
  shp_live: boolean; shp_price: number | null;    // the STYLE's Shopify price
  shp_card: boolean;                              // on the Shopify overstock cards
  on_amz: boolean; amz_price: number | null;      // this size's current Amazon price
  amz_card: boolean;                              // on the Amazon overstock cards (live at FBA, not Birkenstock)
}
export interface OverstockList { today: string; over: number; judged: number; rows: OverstockRow[] }
export function getOverstockList() {
  return request<OverstockList>({ url: '/overstock-list', method: 'GET' }, (b) => ({
    today: b.today, over: Number(b.over) || 0, judged: Number(b.judged) || 0, rows: b.rows || [],
  }));
}
export function getStockLadder() {
  return request<StockLadder>({ url: '/analytics-stock-ladder', method: 'GET' }, (b) => ({
    today: b.today, held: b.held, steps: b.steps || [], overstocked: b.overstocked,
  }));
}

// A STOCK LADDER LIST (owner, 2026-11-15; server /amz-all-list ?step=, membership utils/stockLadderList.js): the step's sizes live at
// Amazon, Birkenstock left out, in the step's order. `when` = the list's chip (due · week · later · buybox). `stepSkus` = every SKU on
// the step, any channel (the screen says how many the list shows).
export type LadderListKey = LadderStepKey | 'overstocked';
export type LadderWhen = 'due' | 'week' | 'later' | 'buybox';
export interface LadderListRow extends AmzWinnerRow {
  when: LadderWhen; ladder_idle_days: number; ladder_over: number; ladder_over_why?: LadderOverWhy; ladder_in_days?: number | null; ladder_units: number;
}
export function getLadderList(step: LadderListKey) {
  return request<{ total: number; truncated: boolean; stepSkus: number; rows: LadderListRow[] }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: 500, step } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, stepSkus: Number(b.step_skus) || 0, rows: b.rows || [] })
  );
}
// THE CLEARANCE SCREEN (owner, 2026-11-15; server /clearance-list, rules utils/clearanceList.js): every SKU on step 5, any brand, with
// Shopify | Amazon | eBay side by side. eBay state: never (Birkenstock) · on (this size on a live BCWEB listing) · style (the style is
// listed, this size isn't on it) · could (List opens the eBay listing form for the style).
export type ClearanceEbayState = 'never' | 'on' | 'style' | 'could';
export interface ClearanceRow {
  code: string; groupid: string; size: string; title: string; brand: string | null;
  units: number; idle_days: number; last_sale: string | null; cost: number | null; rrp: number | null;
  shopify: { live: boolean; style_price: number | null; size_price: number | null; review: string | null };
  // listed = an amzfeed row; listable = not listed by us and not Birkenstock (List on Amazon / Look up / Could go on Amazon)
  // pick_free = free shelf pairs a pick may take (0 for Birkenstock); pick_pending = already picked, waiting on /pick's Amazon tab
  amazon: { open: boolean; listed: boolean; listable: boolean; fba: number; price: number | null; review: string | null;
            pick_free: number; pick_pending: number };
  ebay: { state: ClearanceEbayState; price: number | null; item_id: string | null };
}
export function getClearanceList() {
  return request<{ today: string; rows: ClearanceRow[] }>(
    { url: '/clearance-list', method: 'GET' },
    (b) => ({ today: b.today, rows: b.rows || [] })
  );
}

// LOOK UP ON AMAZON (owner, 2026-11-15; server /clearance-amz-lookup, utils/amzBarcodeLookup.js): each size found in Amazon's catalogue
// by its barcode — whoever sells it. found: true (asin + rank; rank 0 = Amazon gives none) · false = not on Amazon at all · null =
// couldn't ask (no barcode, or Amazon refused the call). At the owner's request only; nothing stored.
export interface AmzBarcodeHit { code: string; ean: string | null; found: boolean | null; asin: string | null; title: string | null; rank: number | null }
export function lookupOnAmazon(codes: string[]) {
  return request<{ results: AmzBarcodeHit[]; failed: number }>(
    { url: '/clearance-amz-lookup', method: 'POST', data: { codes }, timeout: 120000 },
    (b) => ({ results: b.results || [], failed: Number(b.failed) || 0 })
  );
}

// The STEP CARDS (/amz/step-cards): the price cards for what the list shows — one chip, or all; never a Buy Box size (server).
export function getAmzStepCards(step: LadderListKey, when: LadderWhen | 'all') {
  return request<{ total: number; truncated: boolean; rows: AmzPriceCard[] }>(
    { url: '/amz-all-list', method: 'GET', params: { limit: 500, step, when, cards: 1 } },
    (b) => ({ total: Number(b.total) || 0, truncated: !!b.truncated, rows: b.rows || [] })
  );
}

// DEEP SELLERS (server: routes/analytics-deep-sizes.js, rules in utils/deepSizes.js) — sizes that sell (Range's green card) but hold
// 3+ more than 90 days' worth at their 12-month pace.
export interface DeepSize {
  code: string;
  groupid: string;
  size: string;
  title: string | null;
  brand: string | null;
  units: number;              // local + Amazon, one number
  last_sale: string | null;   // YYYY-MM-DD, last NET sale
  idle_days: number;
  sold_12m: number;           // net of returns
  sold_90d: number;           // net of returns
  first_seen: string | null;  // earlier of first Goods In arrival / first sale; null = before the log
  days_here: number | null;
  keep: number;               // 90 days' worth at its pace, at least 1
  over: number;               // units − keep
  on_order: number;           // supplier lines not yet arrived
  on_amazon: boolean;
  size_price: number | null;  // its own Shopify price in force (server utils/sizePrice.js); null = sells at the style price
}
export type DeepWayOut = 'shopify' | 'amazon' | 'off';
export interface DeepStyle { groupid: string; imagename: string | null; units: number; deep_units: number; way_out: DeepWayOut }

export function getDeepSizes() {
  return request<{ today: string; rule: { range_days: number; new_days: number; min_over: number };
    sizes: DeepSize[]; held: DeepSize[]; styles: DeepStyle[]; others: SlowOtherSize[] }>(
    { url: '/analytics-deep-sizes', method: 'GET' },
    (b) => ({ today: b.today, rule: b.rule, sizes: b.sizes || [], held: b.held || [], styles: b.styles || [], others: b.others || [] })
  );
}

// LIST DECISIONS — the action chosen BY HAND for a style on Deep sellers or Clearance (server: utils/listDecision.js; routes
// list-decisions / list-decision-set / list-decision-clear). Wording and the To decide test: lib/listDecisions.ts.
export type DecisionList = 'deep' | 'clearance';
export interface ListDecision {
  groupid: string;
  action: string;
  look_again: string;         // YYYY-MM-DD
  measure: number;            // the style's measure when decided (deep: qty over; clearance: qty in stock in its 9-month+ sizes)
  decided_at: string;         // ISO timestamp
  decided_by: string | null;
}

export function getListDecisions(list: DecisionList) {
  return request<{ today: string; spring: string; decisions: ListDecision[] }>(
    { url: '/list-decisions', method: 'GET', params: { list } },
    (b) => ({ today: b.today, spring: b.spring, decisions: b.decisions || [] })
  );
}

export function setListDecision(body: { list: DecisionList; groupids: string[]; action: string; days?: number; spring?: boolean }) {
  return request<{ saved: number; look_again: string; skipped: string[] }>(
    { url: '/list-decision-set', method: 'POST', data: body },
    (b) => ({ saved: b.saved || 0, look_again: b.look_again, skipped: b.skipped || [] })
  );
}

export function clearListDecision(body: { list: DecisionList; groupids: string[] }) {
  return request<{ cleared: number }>(
    { url: '/list-decision-clear', method: 'POST', data: body },
    (b) => ({ cleared: b.cleared || 0 })
  );
}

// SIZE GAPS (2026-11-08) — sizes missing from styles we sell, as SKU prospects (server: utils/sizeGaps.js — THE rules; routes
// size-gaps / size-gap-mark / size-gap-release). Ordered by the style's best size's profit a pair (owner, 2026-11-09).
export type SizeGapState = 'gap' | 'held' | 'onorder' | 'selling';
export type SizeGapMarkKind = 'park' | 'notmade' | 'ordered';
export type SizeGapChoice = 'park14' | 'park30' | 'park90' | 'park180' | 'notmade' | 'ordered';   // all in days (owner, 2026-11-09)
export interface SizeGapSize {
  uk: number;                   // THE size, off the end of the code — UK for Lunar, EU for Rieker / Remonte / Strive (style.sizing)
  code: string | null;          // null = not on our system yet
  state: SizeGapState;          // gap = the work; the rest are shown grey
  is_new: boolean;              // not on our system
  units: number;                // local + Amazon (incl. inbound)
  on_order: number;             // supplier lines not yet arrived
  last_sale: string | null;     // YYYY-MM-DD, last NET sale
  per_pair: number | null;      // 12-month net profit a pair, online channels (no CM3); null = none sold online (net)
  pairs: number;                // 12-month net pairs, online channels (no CM3), pending Amazon orders included
  mark: { mark: SizeGapMarkKind; until: string | null; marked_on: string; marked_by: string | null } | null;   // in force today; marked_on = London day
}
export interface SizeGapStyle {
  groupid: string; title: string | null; brand: string | null; imagename: string | null; asin: string | null;
  sizing?: 'UK' | 'EU';         // the label for its sizes (2026-11-09; missing from an older server = UK)
  best: { per_pair: number; size: string } | null;   // the style's best size by 12-month profit a pair — THE ORDER
  pairs_12m?: number;           // the style's 12-month net pairs, online — shown under Best size, never sorts (missing from an older server)
  sizes: SizeGapSize[];         // every size of the brand's range, in order
}
export interface SizeGapsData {
  today: string;
  ranges: { brand: string; who?: string; uk_from: number; uk_to: number; sizing?: 'UK' | 'EU' }[];
  styles: SizeGapStyle[];       // best size by profit a pair first; nothing sold in 12 months last
  counts: { open_styles: number; open_sizes: number; park: number; ordered: number; notmade: number };
}

export function getSizeGaps() {
  return request<SizeGapsData>(
    { url: '/size-gaps', method: 'GET' },
    (b) => ({ today: b.today, ranges: b.ranges || [], styles: b.styles || [],
      counts: b.counts || { open_styles: 0, open_sizes: 0, park: 0, ordered: 0, notmade: 0 } })
  );
}

export function markSizeGaps(body: { mark: SizeGapChoice; sizes: { groupid: string; uk: number }[] }) {
  return request<{ saved: number; until: string | null; skipped: string[] }>(
    { url: '/size-gap-mark', method: 'POST', data: body },
    (b) => ({ saved: b.saved || 0, until: b.until ?? null, skipped: b.skipped || [] })
  );
}

export function releaseSizeGaps(body: { sizes: { groupid: string; uk: number }[] }) {
  return request<{ released: number }>(
    { url: '/size-gap-release', method: 'POST', data: body },
    (b) => ({ released: b.released || 0 })
  );
}

// Slow Sizes -> click a style (its own screen): every size of the style (0-stock included), stock and last sale (server: routes/analytics-style-sizes.js).
export interface StyleSizeRow {
  code: string;
  size: string;
  units: number;              // local + Amazon, one number
  last_sale: string | null;   // YYYY-MM-DD; null = never sold
  idle_days: number | null;   // as SlowSize.idle_days; null = none held
  idle_from: 'sale' | 'arrival' | null;
  clearance: boolean;         // as SlowSize.clearance; false = none held
  on_shelf_days: number | null;   // null = none held
  sold_12m: number;           // this size, last 12 months, net of returns
}

export function getStyleSizes(groupid: string) {
  return request<{ groupid: string; title: string | null; brand: string | null; imagename: string | null; sizes: StyleSizeRow[] }>(
    { url: '/analytics-style-sizes', method: 'GET', params: { groupid } },
    (b) => ({ groupid: b.groupid, title: b.title ?? null, brand: b.brand ?? null, imagename: b.imagename ?? null, sizes: b.sizes || [] })
  );
}

// The Shopify `clearance` collection (server: utils/clearanceTag.js). Only the owner puts styles in or takes them out (setClearance);
// Slow's one-click "Update collection" (POST /shopify-clearance-apply) was removed 2026-10-14 — the Collections screen does it with
// the list in view.

// 120s, not the shared 15s: the server makes one Shopify call per product, and the first live run (+32 −30, 2026-10-10) outlasted 15s —
// the browser reported a network error while the server finished the job. A big bulk tag would be slower still.
const CLEARANCE_TIMEOUT = 120000;

// What is in the collection now — from the database since 2026-10-14 (collection_member; it was a live Shopify read before). groupid
// is never null any more (the type keeps it for old callers). units = live pairs (local + Amazon); sitting = still on the sitting list.
export interface ClearanceCollectionItem {
  groupid: string | null; handle: string; title: string | null; price: number | null; units: number | null; sitting: boolean;
}
export function getClearanceCollection() {
  return request<ClearanceCollectionItem[]>({ url: '/shopify-clearance-list', method: 'GET' }, (b) => b.items || []);
}

// Put chosen styles into the collection (inCollection=true) or take them out (false). A new price on Remove is a separate applyPrice the
// screen sends after. failed = styles Shopify didn't take (sending them again is safe).
export interface ClearanceSetResult { done: string[]; failed: { groupid: string; error: string }[] }
export function setClearance(groupids: string[], inCollection: boolean) {
  return request<ClearanceSetResult>(
    { url: '/shopify-clearance-set', method: 'POST', data: { groupids, in: inCollection }, timeout: CLEARANCE_TIMEOUT },
    (b) => ({ done: b.done || [], failed: b.failed || [] })
  );
}

// ---- Collections (server: utils/collectionTags.js) ------------------------------------------------------------------------------
// The Shopify collection tags, stored in the database (owner, 2026-10-14). Up to max_tags per style. The owner builds each smart
// collection in Shopify admin; these calls only manage the tags.
export interface CollectionSummary { tag: string; styles: number; off: number }   // off = members not live on Shopify
export interface CollectionListData { collections: CollectionSummary[]; max_tags: number }
export function getCollections() {
  return request<CollectionListData>(
    { url: '/collection-list', method: 'GET' },
    (b) => ({ collections: b.collections || [], max_tags: b.max_tags ?? 3 })
  );
}

// Every style the Collections screen can work on: live on Shopify OR tagged (a tagged style switched OFF must stay visible so its tag
// can come off). slow / new = the Slow screen's 90-day rule. pairs = local #FREE + Amazon; sold30 = all channels, 30 days.
export interface CollectionStyleRow {
  groupid: string;
  title: string | null;
  brand: string | null;
  segment: string | null;
  supplier: string | null;
  season: string | null;      // 'Summer' | 'Winter' | 'Any' | null
  codes: string | null;       // internal size codes + Amazon SKUs, space-joined — for the Contains search
  price: number | null;
  pairs: number;
  sold30: number;
  created: string;            // 'YYYYMMDD HH24:MI:SS' (sortable text); '' if unstamped
  shopify: boolean;
  in_bcweb: boolean;          // false = a tagged groupid no longer in skusummary
  slow: boolean;
  new: boolean;
  tags: string[];
}
export function getCollectionStyles() {
  return request<CollectionStyleRow[]>({ url: '/collection-styles', method: 'GET' }, (b) => b.rows || []);
}

export function createCollection(tag: string) {
  return request<{ tag: string }>({ url: '/collection-create', method: 'POST', data: { tag } }, (b) => ({ tag: b.tag }));
}

// Tag (inCollection=true) or untag chosen styles. failed = refused / not taken by Shopify, per row (sending again is safe);
// notes = removed here only because Shopify no longer has the product. One Shopify call per style, so the long timeout.
export interface CollectionSetResult {
  done: string[];
  failed: { groupid: string; error: string }[];
  notes: { groupid: string; note: string }[];
}
export function setCollectionTag(groupids: string[], tag: string, inCollection: boolean) {
  return request<CollectionSetResult>(
    { url: '/collection-tag-set', method: 'POST', data: { groupids, tag, in: inCollection }, timeout: CLEARANCE_TIMEOUT },
    (b) => ({ done: b.done || [], failed: b.failed || [], notes: b.notes || [] })
  );
}

// Production trend on the New screen — one month of the creation log. `created` is every product made that month; `new` vs `copy`
// splits built-from-scratch from cloned colourway, and both read 0 for months before the log went live (backfilled rows can't know
// which way a style was born). `deleted` is products removed that month.
export interface AdditionsTrendMonth { month: number; created: number; new: number; copy: number; deleted: number; }
export interface AdditionsTrendYear { year: number; total: number; months: AdditionsTrendMonth[]; }

// `logLiveFrom` is the date product_event_log was installed and seeded. Months BEFORE it count survivors only (a product created and
// deleted before that date left no trace), so they are a floor, not a true count — the chart is obliged to say so.
// THE HEADLINE FIGURES, and they are ROLLING — never the calendar year. The same metric read on a different ruler from the Winners
// screen is the drift the 2026-09-22 work existed to remove: "PRODUCTS MADE IN 2026" was 122 while Winners' "added" tile said 132,
// both correct and never equal. These come from product_event_log with the same predicates portfolio.js uses, so they match the
// Winners tile by construction. The monthly CHART stays calendar — months only mean anything against the same months last year.
export interface AdditionsTrendPace {
  rolling12: number;            // created in the last 12 months
  rollingPrior12: number;       // the 12 months before that — a like-for-like span, so the delta is honest
  thisMonth: number;            // this calendar month so far (Europe/London)
  monthlyAvg12: number;         // rolling12 / 12, rounded — what an ordinary month looks like
  lastAdded: string | null;     // 'YYYY-MM-DD' of the most recent creation; null if nothing has ever been created
  daysSinceLast: number | null; // THE PROMPT — it grows every quiet day. null when lastAdded is null
}

export interface AdditionsTrendData {
  logLiveFrom: string;
  throughMonth: number;   // 1-12; the current year's line stops here rather than flatlining across months that haven't happened
  pace: AdditionsTrendPace;
  years: AdditionsTrendYear[];
}

// Load the creations-per-month trend (default: this year and last).
export function getNewAdditionsTrend(years?: number) {
  return request<AdditionsTrendData>(
    { url: '/analytics-new-additions-trend', method: 'GET', params: { years } },
    (b) => {
      const p = (b.pace as Record<string, unknown>) || {};
      return {
        logLiveFrom: b.logLiveFrom || '',
        throughMonth: b.throughMonth ?? 12,
        pace: {
          rolling12: Number(p.rolling12) || 0,
          rollingPrior12: Number(p.rollingPrior12) || 0,
          thisMonth: Number(p.thisMonth) || 0,
          monthlyAvg12: Number(p.monthlyAvg12) || 0,
          // Null-safe on purpose: a `|| 0` on daysSinceLast would read as "added today" on an empty log.
          lastAdded: (p.lastAdded as string | null) ?? null,
          daysSinceLast:
            p.daysSinceLast === null || p.daysSinceLast === undefined ? null : Number(p.daysSinceLast),
        },
        years: b.years || [],
      };
    }
  );
}

// One bclog row (Reports -> Activity Log). `who` is the `workstation` column, which honestly holds BOTH a PowerBuilder machine name
// (WS1…) and a bcweb login name (Summer) — see routes/analytics-activity-log.js. `date` is 'YYYY-MM-DD', `time` 'HH:MM', London-local.
export interface ActivityLogRow {
  id: number;
  who: string;
  section: string;
  date: string;
  time: string;
  log: string;
}

export interface ActivityLogData {
  total: number;
  truncated: boolean;
  rows: ActivityLogRow[];
  sections: string[];
  people: string[];
}

export interface ActivityLogFilters {
  days: number;      // 0 = the whole log
  section: string;   // '' = all
  who: string;       // '' = all
  q: string;         // '' = no search
  limit?: number;
}

// Load the activity log, newest first. Empty filters are dropped so the URL only carries what is actually set.
export function getActivityLog(f: ActivityLogFilters) {
  return request<ActivityLogData>(
    {
      url: '/analytics-activity-log',
      method: 'GET',
      params: { days: f.days, section: f.section || undefined, who: f.who || undefined, q: f.q || undefined, limit: f.limit },
    },
    (b) => ({
      total: b.total ?? 0,
      truncated: !!b.truncated,
      rows: b.rows || [],
      sections: b.sections || [],
      people: b.people || [],
    })
  );
}

// One recent price change (Analytics -> Price Changes). Unified across channels: `channel` is 'SHP' | 'AMZ'. Shopify rows are style-grain
// (groupid, no amzCode/size); Amazon rows are SKU-grain (amzCode + size, groupid resolved via amzfeed). `oldPrice`/`newPrice` are the
// before/after. `unitsSince` = units sold from the change date to today (same channel + key); `daysSince` = whole days since the change
// (0 = same-day, treat unitsSince as indicative). `changedAt` is an ISO instant; `note` is the operator's free-text reason (may be '').
export interface PriceChangeRow {
  channel: 'SHP' | 'AMZ';
  groupid: string | null;
  amzCode: string | null;
  size: string | null;
  title: string | null;
  oldPrice: number | null;
  newPrice: number | null;
  note: string;
  changedBy: string | null;
  changedAt: string | null;
  daysSince: number | null;
  unitsSince: number;
  // The bounded view of the same row — what THIS move can actually be credited with. `unitsLive` counts only what sold while this price
  // was live (up to the next change on the same item), so a twice-repriced style doesn't credit both moves with the same sales;
  // `cashImpact` is signed by direction (+ cash taken on a raise, − discount handed over on a cut), null when a price is missing.
  // `settled` = old enough to judge (see `settleDays`); below that the figures are real but too early to read anything into.
  settled: boolean;
  unitsLive: number;
  cashImpact: number | null;
  // Profit on the latest sale made AT THE NEW PRICE — bounded to the same run as `unitsLive` (the change date up to the next change on this
  // item), so it reads "what is this price earning?" rather than "what has this style ever earned". null = nothing sold since the change,
  // which always pairs with unitsLive 0. `lastSold` is that sale's date ('YYYY-MM-DD'), shown as the tooltip on the profit.
  lastProfit: number | null;
  lastSold: string | null;
  // The VERDICT — did the change leave the item earning more or less PER WEEK? Profit/wk over the old price's last stretch (up to 28 days)
  // against the new price's run (up to 28 days), with the old figure scaled by `season` (the whole channel's profit/day after ÷ before, 1 =
  // no adjustment) so a seasonal slump isn't blamed on the price. 'SAME' = within ±10%; 'UNCLEAR' = a window under 7 days or fewer than 3
  // units across both. All null when the row isn't scored (too recent, a hold, or a first price). pwBefore is the RAW figure.
  verdict: PriceChangeVerdict | null;
  daysBefore: number | null;
  daysAfter: number | null;
  unitsBefore: number | null;
  unitsAfter: number | null;
  pwBefore: number | null;
  pwAfter: number | null;
  season: number | null;
}

export type PriceChangeVerdict = 'MORE' | 'LESS' | 'SAME' | 'UNCLEAR';

// Verdict counts for one kind of change (raises or cuts) on one channel. more/less/same are the JUDGED changes; unclear couldn't be rated.
export interface PriceChangeVerdictCounts {
  more: number;
  less: number;
  same: number;
  unclear: number;
}

// One operator's repricing activity in the window. `user` is null for unattributed legacy rows. `up`/`down` are the direction split
// (rows with an unknown or unchanged price are in neither); `shp`/`amz` split the same total by channel.
export interface PriceChangeUserStat {
  user: string | null;
  total: number;
  up: number;
  down: number;
  shp: number;
  amz: number;
}

// The window's report layer — every change in the last `days` (channel filter applied, user filter NOT), so the per-operator breakdown
// stays whole while you drill into one operator's rows. `flat` = changes that were neither up nor down.
export interface PriceChangeSummary {
  total: number;
  up: number;
  down: number;
  flat: number;
  shp: number;
  amz: number;
  byUser: PriceChangeUserStat[];
}

// One channel's worth of an operator's scored changes. Counts, never averages — see PriceChangeScorecard for why.
export interface PriceChangeChannelBlock {
  raises: number;          // raises made
  raiseVerdicts: PriceChangeVerdictCounts; // ...split by whether they earned more per week (see PriceChangeRow.verdict)
  raiseUnits: number;      // units sold at raised prices
  raiseCash: number;       // £ those units brought in above the old price. Gross, VAT-inclusive
  cuts: number;
  cutVerdicts: PriceChangeVerdictCounts;
  cutUnits: number;        // units cleared
  cutDiscount: number;     // £ given up. Context only — NEVER net this against raiseCash, they're different jobs
}

// One operator's STAFF SCORECARD — "did their repricing time pay for itself?". Own fixed basis: last `scoreWindowDays`, both channels,
// every user, regardless of the window/channel/user filters above. Settled changes only, each credited solely with sales made while its
// price was live. GROSS: a raise is credited with units that sold at the raised price, assuming they'd have sold anyway.
//
// The headline is a HIT RATE — changes that EARNED MORE per week, of those that could be judged — always rendered with its denominator.
// (Until 2026-09-26 it was "sold at least one", which a raise that halved a style's profit/wk still passed.) Money-per-change
// was tried and removed: "£7.46 per raise" had a £1.40 median behind it, 94 of 277 raises sold nothing, and ten raises made 47% of the
// quarter's cash. Counts and totals survive that skew; an average implies a typical case that doesn't exist. Do not reintroduce one.
//
// RAISE RATES MUST STAY SPLIT BY CHANNEL — Shopify 51% vs Amazon 76% over the same period, so a blended figure mostly measures channel
// mix and can't be compared between operators. Cut rates matched (81/82), so the UI sums the blocks for display; the data stays split so
// a future divergence is visible. The Amazon-match cron is excluded server-side — a cron has no time to justify.
export interface PriceChangeScorecard {
  user: string | null;     // null = unattributed legacy rows
  settled: number;         // scored changes across both channels — the sample size behind every rate on the row
  // Changes made inside the same window but still under `settleDays` old, so they appear NOWHERE in the figures on this row. Rendered
  // beside `settled` because the gap between the two is what makes a busy month look like an empty scorecard: someone who repriced 92
  // styles in the last three weeks is scored on none of them. settled + pending = everything they logged in the window.
  pending: number;
  shp: PriceChangeChannelBlock;
  amz: PriceChangeChannelBlock;
  // Logged, but not a reprice, so excluded from every RATE above — and counted over the whole window rather than settled-only, since
  // neither is waiting on a sale to prove itself. `level` = a HOLD: price deliberately left alone, usually with the reasoning in the note
  // (park sets a review date but can't store one, so Apply-at-the-same-price is how a hold gets recorded). Shown because it evidences
  // that someone looked. `newPrice` = first price on a new product, no "before" to compare against.
  excluded: { level: number; newPrice: number };
}

// Detail-list filter: 'all' = every change, 'settled' = only those old enough to judge, 'moved' = settled AND something sold at that
// price ("show me the changes that did something"). Applied server-side before the row limit, so it cuts the whole window.
export type PriceChangeImpactFilter = 'all' | 'settled' | 'moved';

export interface PriceChangesData {
  channel: 'all' | 'shp' | 'amz';
  user: string | null;
  days: number;
  impact: PriceChangeImpactFilter;
  limit: number;
  count: number;             // detail rows returned (<= limit)
  total: number;             // changes matching window + channel + user, before the limit
  truncated: boolean;        // total > count -> the table is the newest slice, the summary is the whole window
  summary: PriceChangeSummary;
  settleDays: number;        // a change must be this old to reach the scorecards
  scoreWindowDays: number;   // the scorecards' OWN look-back, fixed and independent of `days` (which only drives summary + rows)
  scorecards: PriceChangeScorecard[]; // per-operator staff read, best yield first
  users: string[];           // distinct operators across both logs, for the "filter by user" dropdown
  rows: PriceChangeRow[];
}

// Load the Price Changes report — a WINDOW of repricing activity: `summary` covers every change in the last `days` (default 30) for the
// selected `channel`, and `rows` is the newest `limit` (default 50) of it, optionally filtered to one `user`, each with units sold since
// the change. `channel`: 'all' | 'shp' | 'amz'.
export function getPriceChanges(
  channel: 'all' | 'shp' | 'amz' = 'all',
  user?: string | null,
  days?: number,
  limit?: number,
  impact: PriceChangeImpactFilter = 'all',
) {
  return request<PriceChangesData>(
    { url: '/analytics-change-impact', method: 'GET', params: { channel, user: user || undefined, days, limit, impact } },
    (b) => ({
      channel: (b.channel as 'all' | 'shp' | 'amz') || 'all',
      user: b.user ?? null,
      days: b.days ?? 30,
      impact: (b.impact as PriceChangeImpactFilter) || 'all',
      limit: b.limit ?? 50,
      count: b.count ?? 0,
      total: b.total ?? 0,
      truncated: !!b.truncated,
      summary: (b.summary as PriceChangeSummary) || { total: 0, up: 0, down: 0, flat: 0, shp: 0, amz: 0, byUser: [] },
      settleDays: b.settleDays ?? 21,
      scoreWindowDays: b.scoreWindowDays ?? 90,
      scorecards: (b.scorecards as PriceChangeScorecard[]) || [],
      users: b.users || [],
      rows: b.rows || [],
    })
  );
}

// --- Analytics -> Sales (windowed sales ledger + net-profit summary) -----------------------------------------------------------
// (Named SalesReport* to avoid colliding with the drill's own SaleRow/SalesData/getSales for pricing-sales.)
// One sale line. `channel` includes the minor 'CM3' alongside 'SHP'/'AMZ'. Returns are negative-`qty` (and negative-`profit`) lines.
// `marginPct` is that line's profit over its EX-VAT revenue (soldprice*qty / 1.2) — `profit` already has the VAT taken out of it, so
// the denominator does too; null when revenue is 0.
export interface SalesReportRow {
  solddate: string | null;   // 'YYYY-MM-DD'
  ordertime: string | null;  // 'HH:MM' (may be null on legacy rows)
  channel: 'SHP' | 'AMZ' | 'EBY' | 'CM3';
  code: string | null;       // full SKU code
  size: string | null;       // EU size (RIGHT(code,2))
  groupid: string | null;    // style key
  productname: string | null;
  imagename: string | null;  // the style's picture file (skusummary.imagename) — the row's small thumbnail
  brand: string | null;      // stamped on the sale line at booking; null on legacy rows
  rrp: number | null;        // RRP stamped on the sale at booking (sales.rrp), else the style's current RRP; null if neither
  ordernum: string | null;
  qty: number;               // negative on a return
  soldprice: number | null;  // per unit, GROSS (VAT-inclusive, as the customer paid)
  profit: number | null;     // net, downstream-computed; negative on a return
  marginPct: number | null;
  onCostPct: number | null; // RETURN ON COST: profit / (style's current cost × qty) — pence kept per £1 spent; null on returns / no cost
  pending?: boolean;         // Amazon order not confirmed yet — price / profit are ESTIMATES (amz_pending_order)
}
// Headline totals over the WHOLE window (never bounded by the row cap). Units split sold / returned / net (mirrors the legacy footer).
export interface SalesReportSummary {
  unitsSold: number;
  unitsReturned: number;
  unitsNet: number;
  // THE RETURN RATE — pairs sold 3 weeks to 3 months ago (from..to) and how many came back. Fixed band: follows channel + search,
  // never the window, so it is NOT to be divided against unitsSold / unitsReturned (owner, 2026-11-17). pct null = nothing sold.
  returnRate?: { sold: number; back: number; pct: number | null; from: string | null; to: string | null };
  orders: number;
  lines: number;             // matched lines BEFORE the row cap ("latest 200 of 318")
  revenue: number;           // GROSS, VAT-inclusive — the figure that reconciles with Shopify/Seller Central and the bank
  netRevenue: number;        // the same trade ex-VAT (revenue / 1.2) — the denominator of marginPct
  profit: number;            // the hero number
  marginPct: number | null;  // profit / netRevenue: profit is already ex-VAT, so the denominator has to be too
  onCostPct: number | null;  // RETURN ON COST over the lines with a cost (net of returns) — no longer on the tile (profit a pair is)
  products: number;          // distinct styles in the matched set (product mode: >1 = total spans multiple products)
  pendingUnits?: number;     // of the totals, Amazon units not yet confirmed (estimated price / profit)
  pendingProfit?: number;
}
// Short windows carry the line list; long windows (7/30/90d) are summary-only (totals, no rows).
export type SalesWindow = 'today' | 'yesterday' | '3d' | '7d' | '30d' | '90d';
// One committed narrowing step on the Sales screen (same shape as the Inventory filter). `has` = loose substring, `not` = whole-word
// exclusion. Applied SERVER-side (see routes/analytics-sales.js) so the headline totals stay an uncapped aggregate of the narrowed set
// rather than a sum over whichever page of lines happens to be loaded.
export interface SalesFilterStep {
  op: 'has' | 'not';
  term: string;
}
// Which column the ledger is ordered by, and which way. Applied SERVER-side too, and for the same reason as the steps: the table is a
// capped page, so an ascending sort done in the browser would return the oldest of the LATEST 200 rather than the oldest rows.
export type SalesSort = 'date' | 'product';
export type SalesSortDir = 'asc' | 'desc';
export interface SalesReportData {
  channel: 'all' | 'shp' | 'amz' | 'eby' | 'cm3';
  window: SalesWindow;
  searchActive: boolean;     // true = product mode (window ignored, all-time match capped at 50); false = window pulse mode
  summaryOnly: boolean;      // true = long window: totals only, no rows fetched (UI hides the table and explains)
  from: string | null;       // resolved bounds (echoed for display) — window bounds in pulse mode, item's first→last sale in product mode
  to: string | null;
  search: string | null;
  sort: SalesSort;           // echoed back after the server's fallback — the truncation badge is worded off these two
  dir: SalesSortDir;
  summary: SalesReportSummary;
  rows: SalesReportRow[];
  limit: number;
  count: number;
  truncated: boolean;        // true when more rows exist than the cap (UI notes it; export still covers the loaded rows)
}

// Load the Sales report — sale lines for the selected channel + window plus a product search, with the net-profit summary. Returns
// included. Short windows (today/yesterday/3d) carry the lines; long windows (7/30/90d) come back summary-only (totals, no rows).
export function getSalesReport(params: {
  channel?: 'all' | 'shp' | 'amz' | 'eby' | 'cm3';
  window?: SalesWindow;
  steps?: SalesFilterStep[];
  limit?: number;
  sort?: SalesSort;
  dir?: SalesSortDir;
}) {
  // Steps go over as repeatable has=/not= params (axios sends `has[]=A&has[]=B`; the route accepts either spelling). Empty arrays are
  // dropped so a stepless request is byte-identical to the old one.
  const has = (params.steps || []).filter((s) => s.op === 'has').map((s) => s.term);
  const not = (params.steps || []).filter((s) => s.op === 'not').map((s) => s.term);
  return request<SalesReportData>(
    {
      url: '/analytics-sales',
      method: 'GET',
      params: {
        channel: params.channel || 'all',
        window: params.window || 'today',
        has: has.length > 0 ? has : undefined,
        not: not.length > 0 ? not : undefined,
        limit: params.limit,
        // Omitted when they're the defaults, so a stepless newest-first request stays byte-identical to the pre-sort one.
        sort: params.sort && params.sort !== 'date' ? params.sort : undefined,
        dir: params.dir && params.dir !== 'desc' ? params.dir : undefined,
      },
    },
    (b) => ({
      channel: (b.channel as 'all' | 'shp' | 'amz' | 'eby' | 'cm3') || 'all',
      window: (b.window as SalesWindow) || 'today',
      searchActive: !!b.searchActive,
      summaryOnly: !!b.summaryOnly,
      from: b.from ?? null,
      to: b.to ?? null,
      search: b.search ?? null,
      sort: (b.sort as SalesSort) || 'date',
      dir: (b.dir as SalesSortDir) || 'desc',
      summary: (b.summary as SalesReportSummary) || { unitsSold: 0, unitsReturned: 0, unitsNet: 0, orders: 0, lines: 0, revenue: 0, netRevenue: 0, profit: 0, marginPct: null, onCostPct: null, products: 0 },
      rows: (b.rows as SalesReportRow[]) || [],
      limit: b.limit ?? 500,
      count: b.count ?? 0,
      truncated: !!b.truncated,
    })
  );
}

// =============================================================================================================================
// Inventory Management (docs/inventory-spec.md) — read-only stock lookup.
// =============================================================================================================================

// One style with its headline stock numbers, rolled up across all sizes.
//   local   = SUM(localstock.qty), ALL states — includes stock already picked for an order (it is still on the shelf).
//   onOrder = COUNT of not-yet-arrived order lines (local + Amazon).
//   total   = local + Amazon-held (live at Amazon + inbound + boxed + in transit).
export interface InvStyleRow {
  groupid: string;
  title: string | null;
  segment: string | null;
  // skusummary.supplier ('UKD', 'BIRKENSTOCK', …) — folded into the Contains haystack so the supplier code finds every style under
  // it, which the title alone can't do (title carries the brand, e.g. "Roamers", not the supplier that groups several brands).
  supplier: string | null;
  // skusummary.season — 'Summer' | 'Winter' | 'Any', or null if untagged. Drives the browse's typed WINTER / SUMMER commands. 'Any'
  // means year-round and counts as BOTH seasons there; the folding happens on the client, so this stays the raw tag.
  season: string | null;
  imagename: string | null;
  // Live Shopify price + RRP for the card face. Either can be null (junk in the legacy varchar columns → safeNumeric returned NULL);
  // RRP is only worth showing struck-through when it is above price.
  price: number | null;
  rrp: number | null;
  // The Amazon price SPREAD across sizes, never an average — Amazon prices per SIZE, and CLAUDE.md records that the retired
  // match_amazon_price autopilot died because one thin size could set the whole style's price. Equal low/high = one price across
  // every priced size; null = no priced amzfeed row at all. amzLive=false: no FBA stock, so the spread is over all feed rows (what it
  // WOULD sell at) and the card dims it. amzSizes = how many priced sizes the spread covers.
  priceLow: number | null;   // lowest Shopify size price in force (server utils/sizePrice.js); null = one price
  amzLow: number | null;
  amzHigh: number | null;
  amzLive: boolean;
  amzSizes: number;
  local: number;
  // Stock held AT Amazon (live + inbound + in-transit). Part of `total`, which is what the browse card's stock pill shows. NOT part of
  // the STOCK LESS / STOCK MORE filter or the Local sort — those compare `local` alone, since their question is what we can pick today.
  amazon: number;
  // {size: localQty} for EVERY size in skumap (0 = sold out) — so the browse card can show a chip for each size and grey the empty
  // ones, and the "Size XX" filter (membership = qty > 0) works off the same map. Keys are the code's size suffix as stored, so they
  // can carry a leading zero ("05") — the client normalises numerically when matching, so a typed "5" still finds "05".
  localSizes: Record<string, number>;
  // {size: local + Amazon-held + Birk pre-order} over the same keys — the per-size mirror of `total`, and the same definition as the
  // drill's TOTAL column. This is what the size CHIPS print, so a size held only at Amazon shows a count instead of greying out as if
  // we had none anywhere. localSizes is still the pickable figure: the chip hover splits the two, and +/- only ever moves local.
  totalSizes: Record<string, number>;
  onOrder: number;
  // Units sold in the last 30 days, all channels (positive sales only). Shown on the card and filtered by SALES LESS / SALES MORE —
  // weighed against stock to decide what to drop. A plain 30-day gross count; velocity/per-channel nuance lives on the pricing screens.
  sold30: number;
  total: number;
  // Space-joined internal size codes AND full Amazon Seller SKUs under this style (skumap.code + skumap.sku, e.g. "B710AP-05 …
  // 17659-23-42-2607 …"), so the Contains box finds a style by either one pasted. Never displayed. Null when the style has no skumap rows.
  codes: string | null;
  // When the style was added: skusummary.created_at, rendered server-side as 'YYYYMMDD HH24:MI:SS' (Europe/London) — a plain string,
  // NOT a Date, and it sorts correctly as one. The Inventory browse opens newest-first on this. Null only if the style has no
  // created_at, which sorts it to the bottom.
  created: string | null;
}

// The WHOLE style list in one call. Deliberately unfiltered: ~280 styles, so the Inventory screen fetches once on mount and does all
// its Contains / Does-not-contain narrowing client-side — no round-trip per FIND, and Reset is instant.
export function getInvStyles() {
  return request<{ count: number; rows: InvStyleRow[] }>(
    { url: '/inv-styles', method: 'GET' },
    (b) => ({
      count: b.count ?? 0,
      // Default localSizes to {} per row so the client never has to guard for a missing map on an older payload.
      // Default both size maps per row so the client never guards for a missing map on an older payload. totalSizes falls back to
      // localSizes rather than {}: a server that predates it still draws correct chips, just without the Amazon/Birk part.
      rows: ((b.rows as InvStyleRow[]) || []).map((r) => ({
        ...r,
        localSizes: r.localSizes || {},
        totalSizes: r.totalSizes || r.localSizes || {},
        // The Amazon spread arrived 2026-10-06. The web deploys separately from the server, so an older server reads as "no Amazon
        // price" (a dash on the card) rather than undefined.
        priceLow: r.priceLow ?? null,
        amzLow: r.amzLow ?? null,
        amzHigh: r.amzHigh ?? null,
        amzLive: !!r.amzLive,
        amzSizes: r.amzSizes ?? 0,
      })),
    })
  );
}

// ---- Product page (/product/<groupid>) -------------------------------------------------------------------------------------------
// One style opened out to its sizes. The /product LIST that used to sit in front of it was folded into /inventory on 2026-10-06 (its
// numbers moved onto the Inventory card - see InvStyleRow's amz* fields); this page is still reached from the Product card on other
// screens (ProductNavCards showProduct).

// One SIZE of one style, on /product/<groupid>. No Shopify price here on purpose — see ProductVariantsHeader.
export interface ProductVariantRow {
  code: string;
  eu: string | null;
  size: string;                  // the operator's own label from Add/Modify ('5 UK', '36 EU / 3.5 UK'); falls back to the EU size
  stock: number;                 // local + Amazon-held, same definition as the list — the rows sum back to the header
  local: number;
  amazon: number;
  amz_price: number | null;      // THIS size's Amazon price; null when the size has no FBA row
  amz_live: number;              // units a customer can buy today. 0 with a price = listed but out of stock
  sold30: number;
  barcode: string | null;        // skumap.ean, trailing legacy 'B' stripped (CLAUDE.md)
  amz_sku: string | null;        // full Amazon Seller SKU
}

// The style-level frame for the drill. THE SHOPIFY PRICE LIVES HERE, not on the rows: skusummary.shopifyprice is style grain, so a
// per-size Shopify column would repeat one number down the table and imply the sizes could differ. Amazon's genuinely can, and does,
// so amz_price stays a real row column — the asymmetry between the two channels is the point, not a gap to paper over.
export interface ProductVariantsHeader {
  groupid: string;
  title: string | null;
  segment: string | null;
  imagename: string | null;
  price: number | null;          // live Shopify price
  rrp: number | null;
  cost: number | null;
  stock: number;
  local: number;
  amazon: number;
  sold30: number;
}

export function getProductVariants(groupid: string) {
  return request<{ header: ProductVariantsHeader; rows: ProductVariantRow[] }>(
    { url: '/product-variants', method: 'GET', params: { groupid } },
    (b) => ({ header: b.header as ProductVariantsHeader, rows: (b.rows as ProductVariantRow[]) || [] })
  );
}

// ---- Birkenstock module (the seasonal re-order screen) --------------------------------------------------------------------------
// One Birkenstock style, with the two quantities that make the screen work kept SEPARATE per size: what is on the shelf, and what is
// still to arrive on the pre-order book. The LIVE / FULL switch is a pure display choice over this one payload (live vs live+incoming),
// which is why the server does not pre-sum them.
export interface BirkStockRow {
  groupid: string;
  title: string | null;          // title.shopifytitle
  segment: string | null;
  // skusummary.check_stock as 'YYYY-MM-DD' — the "ask me again on" date the 1/2/3 buttons stamp; null if the style has never been
  // parked. A plain string on purpose: compared against today as a string (exact for ISO dates, and it cannot pick up a timezone the
  // way `new Date(dateOnly)` does, which reads as local midnight and slides back a day under BST).
  review: string | null;
  // Units sold in the last 365 days = skumap.shp365 + cmb365 (Shopify + the CM3 shop), summed over the style's variants. These are
  // the maintained counters the legacy screen read, NOT a live count off `sales`.
  sold365: number;
  // 365-day GROSS PROFIT in whole pounds: (qty-weighted avg sold price EX VAT - cost) x units, SHP + CM3. Shown as "Profit". VAT is out
  // (our cost is net of it); selling expenses are NOT — so it still reads above the net figure on the Pricing screens, by design. An
  // indication for ranking and for the "at least £1000" bands. null = no sales in the window or an unusable cost; never render as 0.
  // Can legitimately be NEGATIVE where a style has sold below cost.
  gross: number | null;
  // KEPT — THE BANDED MEASURE (owner, 2026-09-08). 365-day NET profit (sales.profit: VAT, cost, payment fee, packing, postage and the
  // returns haircut all already in it) LESS the Google spend that went on the style over the same window. This is what the screen
  // shows and bands on; `gross` above is retained in the payload but no longer rendered. Same null discipline as gross — null means
  // no sales in the window or an unusable cost, never 0. Legitimately NEGATIVE: 57 of 172 styles are, and that is the finding.
  kept: number | null;
  adSpend: number;               // Google spend over the same 365 days. A real 0 when the style was never advertised — never estimated.
  // TOP (owner, 2026-12-04 — routes/birk-stock.js holds the rule): keeps £3+ a pair AND sells — 80%+ of its delivery gone inside 90
  // days of landing ('fast'), or 20+ pairs over the year ('year'). Top is decided by the server; High / Mid / Low stay on Kept.
  // null from a server that predates the field — the page then falls back to the old Kept >= £300 Top.
  top: boolean | null;
  topBy: 'year' | 'fast' | null;
  next: boolean | null;          // NEXT: not Top, £3+ a pair, 10-19 sold a year. null from a server that predates it
  fast: boolean;                 // passed the 90-day share at £3+ a pair, whichever way it is Top
  keptPerPair: number | null;    // kept / pairs sold in the 365 days; null when kept is null
  firstArrival: string | null;   // 'YYYY-MM-DD' — first Goods In arrival 365-90 days ago; null if none in that window
  delivered: number;             // pairs landed in that window
  sold90: number;                // net pairs sold in the 90 days from firstArrival
  live: number;                  // FREE local units, all sizes — on the shelf, sellable now
  incoming: number;              // still to arrive on the Birkenstock order book (requested - arrived)
  liveSizes: Record<string, number>;      // {size: units} for EVERY size the style carries (0 = none)
  incomingSizes: Record<string, number>;  // same key set as liveSizes, so one map's keys index the other
  soldSizes: Record<string, number>;      // Sold 365 by size (same skumap counters, same key set) — the SOLD switch
}

// The whole Birkenstock catalogue in one call (~176 styles) — no term/mode/sort params by design: the screen fetches once and does its
// Contains / Does-not-contain narrowing, sorting and LIVE/FULL switching in the browser.
export function getBirkStock() {
  return request<{ count: number; rows: BirkStockRow[]; adsAsOf: string | null; adsDaysOld: number | null }>(
    { url: '/birk-stock', method: 'GET' },
    (b) => ({
      count: b.count ?? 0,
      // The last COMPLETE day of Google ad data behind every `kept` in this payload. Null-defaulted rather than dated to today: an
      // older server that does not send it must read as "unknown", never as "fresh".
      adsAsOf: (b.adsAsOf as string) ?? null,
      adsDaysOld: b.adsDaysOld === null || b.adsDaysOld === undefined ? null : Number(b.adsDaysOld),
      // Default both maps per row so the grid never guards for a missing map.
      rows: ((b.rows as BirkStockRow[]) || []).map((r) => ({
        ...r,
        top: typeof r.top === 'boolean' ? r.top : null,
        topBy: r.topBy ?? null,
        next: typeof r.next === 'boolean' ? r.next : null,
        fast: r.fast === true,
        keptPerPair: r.keptPerPair ?? null,
        firstArrival: r.firstArrival ?? null,
        delivered: r.delivered ?? 0,
        sold90: r.sold90 ?? 0,
        liveSizes: r.liveSizes || {},
        incomingSizes: r.incomingSizes || {},
      })),
    })
  );
}

// One delivery month on the Birkenstock Planner: how many units of a style are STILL TO COME that month, and in which sizes.
export interface BirkPlannerMonth {
  // Birkenstock's own 3-letter due code ('MAY'), with no year on it — the order book runs a season at a time. '' = no code recorded.
  due: string;
  units: number;                    // still-to-come units that month, all sizes
  sizes: Record<string, number>;    // {size: units} — ONLY the sizes with units due; a size with none is absent, not 0
}

// One style's still-to-come units broken down by delivery month (the Planner panel under a /birkenstock row). Every figure is
// requested − arrived, so `total` is exactly what the grid's FULL switch adds to that style's Stock; a delivery that has fully landed
// shows nothing, because those units are on the shelf and already counted in the grid.
export function getBirkPlanner(groupid: string) {
  return request<{ groupid: string; total: number; months: BirkPlannerMonth[] }>(
    { url: '/birk-planner', method: 'GET', params: { groupid } },
    (b) => ({ groupid: b.groupid, total: b.total ?? 0, months: b.months || [] })
  );
}

// Park styles out of the Birkenstock re-order sheet until the 1st of the month N months ahead — the legacy screen's "1 2 3" buttons.
// WRITES: stamps skusummary.check_stock on every id in one transaction. `months` is 1, 2 or 3 and nothing else (the server rejects the
// rest). `updated` can be lower than the ids sent if one matched no style. There is no unpark: park again over the top, or let it
// expire. See routes/birk-review.js for why the date is the 1st of a month rather than today + 30N days.
export function setBirkReview(groupids: string[], months: 1 | 2 | 3) {
  return request<{ months: number; review: string | null; updated: number }>(
    { url: '/birk-review', method: 'POST', data: { groupids, months } },
    (b) => ({ months: b.months, review: b.review ?? null, updated: b.updated ?? 0 })
  );
}

// The twelve places a unit can be (docs/inventory-spec.md §3b, from order-status-lifecycle.docx p6/p7).
// The compact local/onOrder/total figures are DERIVED from these server-side, so the two views always reconcile.
export interface InvBuckets {
  free: number;          // HERE: unallocated, unpicked
  picked: number;        // HERE: committed to an order, still on the shelf
  amzAlloc: number;      // HERE: allocated to Amazon (in practice always the C3-Amazon bay). Reserved-vs-bay was merged 2026-07-20 —
                         // the only difference was the location, which the locations table prints anyway. STILL pickable for a
                         // Shopify customer (lifecycle doc p5) — never present it as unavailable.
  onOrderLocal: number;  // INCOMING: ordertype 2, not arrived
  onOrderAmz: number;    // INCOMING: ordertype 3, not arrived
  arrivedLocal: number;  // INCOMING: ordertype 2, arrived, not yet shelved
  arrivedAmz: number;    // INCOMING: ordertype 3, arrived (held 7 days)
  amzLive: number;       // AT AMAZON: sellable FBA stock
  amzInbound: number;    // AT AMAZON: booked in, not yet live
  boxed: number;         // AT AMAZON: in a box awaiting DPD
  transit: number;       // AT AMAZON: collected by DPD within the last 2 days
}

// One size's stock position. `total` = local + Amazon-held; `local` includes stock already picked for an order.
export interface InvSizeRow {
  code: string;
  eu: string;          // RIGHT(code,2) — drives ordering; NOT a display value (on a UK-sized brand it is the UK size)
  uksize: string | null;
  // The human-entered customer-facing label from skumap.optionsize ("38 EU / 5 UK", or just "5 UK" on a UK-sized brand). This is
  // what the grid prints. Free text, so the UI keeps a fallback — but 100% populated across the catalogue as of 2026-07-20.
  sizeDisplay: string | null;
  local: number;
  onOrder: number;
  total: number;
  buckets: InvBuckets;
  amazonTotal: number;   // The re-order figure — everything at OR heading to Amazon, incl. earmarked stock still in our building.
                         // Excludes amzshipment: boxed units are still in localstock as allocated 'amz', so they are already counted.
  demand: number;        // ordertype 1: a CLAIM on stock, not stock. Never add this into a stock figure.
  // Birkenstock pre-order book (birktracker): requested MINUS arrived, since an arrived unit is already counted in Local.
  // A separate notion of incoming from orderstatus, which knows nothing about these seasonal POs. NOT part of Total — we do not
  // have these units yet.
  birkOnOrder: number;
}

// One physical localstock row — which rack a unit is on, and what state it is in.
//   FREE         = unallocated and unpicked
//   PICKED       = committed to a customer order, but still on the shelf until packed
//   AMZ          = allocated to Amazon. Still pickable for a Shopify customer (order-status-lifecycle.docx p5) — do NOT present
//                  this as unavailable. The rack vs C3-Amazon-bay distinction lives in `location`, not in the state.
export type InvLocationState = 'FREE' | 'PICKED' | 'AMZ';

export interface InvLocationRow {
  id: string;            // stable key; phase 2 edits these rows in place
  code: string;
  eu: string;
  uksize: string | null;
  location: string | null;
  qty: number;
  ordernum: string | null;
  state: InvLocationState;
}

export interface InvStockData {
  groupid: string;
  title: string | null;
  imagename: string | null;
  handle: string | null;   // Shopify product-URL slug (brookfieldcomfort.com/products/<handle>); null when the style has no handle
  price: number | null;   // live Shopify price; null when the legacy varchar column holds junk/blank
  rrp: number | null;     // recommended retail, same caveat
  totals: {
    local: number; onOrder: number; total: number;
    amazonTotal: number; demand: number; birkOnOrder: number; buckets: InvBuckets;
  };
  sizes: InvSizeRow[];
  locations: InvLocationRow[];
}

// One style's stock position at size grain. Sizes come from skumap, so sold-out sizes are present reading 0.
export function getInvStock(groupid: string) {
  return request<InvStockData>(
    { url: '/inv-stock', method: 'GET', params: { groupid } },
    (b) => ({
      groupid: b.groupid,
      title: b.title ?? null,
      imagename: b.imagename ?? null,
      handle: b.handle ?? null,
      price: typeof b.price === 'number' ? b.price : null,
      rrp: typeof b.rrp === 'number' ? b.rrp : null,
      totals: b.totals || {
        local: 0, onOrder: 0, total: 0, amazonTotal: 0, demand: 0, birkOnOrder: 0,
        buckets: {
          free: 0, picked: 0, amzAlloc: 0,
          onOrderLocal: 0, onOrderAmz: 0, arrivedLocal: 0, arrivedAmz: 0,
          amzLive: 0, amzInbound: 0, boxed: 0, transit: 0,
        },
      },
      sizes: (b.sizes as InvSizeRow[]) || [],
      locations: (b.locations as InvLocationRow[]) || [],
    })
  );
}

// Phase 2 WRITE — the result of a +/- stock adjustment at one location. `units` is that line's new unit total at the code+location;
// `local` is the size's new local total across every location (drives the card's chip count).
export interface InvAdjustResult {
  added: number;
  removed: number;
  units: number;
  local: number;
  // Exactly which rows the call wrote, for the Location screen's undo: the row an add minted, and the rows a remove changed.
  addedId: string | null;
  touched: RemovedRow[];
}

// A row a removal changed — soft-deleted whole, or decremented by `units`. Handed back verbatim to restoreStock() to undo it.
export interface RemovedRow { id: string; units: number; deleted: boolean }

// Phase 2 WRITE — +/- local stock at ONE location for ONE size. `ids` are every localstock row in that (code, location) cluster (the
// locations panel already holds them). Positive delta adds units, negative removes them; the server audits each change to bclog.
// `ids` may be EMPTY when adding to a location this size isn't on yet — the server mints a fresh free row from the catalogue.
export function adjustStock(args: { code: string; location: string; delta: number; ids: string[] }) {
  return request<InvAdjustResult>(
    { url: '/inv-adjust', method: 'POST', data: args },
    (b) => ({
      added: b.added ?? 0, removed: b.removed ?? 0, units: b.units ?? 0, local: b.local ?? 0,
      addedId: (b.addedId as string | null) ?? null, touched: (b.touched as RemovedRow[]) || [],
    })
  );
}

// Phase 2 — the real shelf locations, grouped by area, for the "add to a location" picker. Fetched once and cached client-side.
export interface InvLocationsData {
  areas: { area: string; locations: string[] }[];
  all: string[];
}
export function getInvLocations() {
  return request<InvLocationsData>(
    { url: '/inv-locations', method: 'GET' },
    (b) => ({ areas: (b.areas as InvLocationsData['areas']) || [], all: (b.all as string[]) || [] })
  );
}

// =============================================================================================================================
// Order Status module — supplier orders in orderstatus (local=2, amazon=3). See docs/order-status-lifecycle.docx.
//
// TWO STAGES of one lifecycle (Chosen -> Placed -> Arrived), split on the `orderdate` stamp:
//   TO PLACE — chosen in the legacy request screen but not yet bought from the supplier. A work queue: export the CSV, place the
//              order, mark it. Nothing is coming until someone does.
//   ON ORDER — genuinely with the supplier; a waiting/chasing job.
// The supplier picker carries both so the module home can headline the un-ordered backlog without a second call.
// =============================================================================================================================
export interface OrderStatusSupplierRow {
  supplier: string;
  to_place_units: number; to_place_skus: number; to_place_styles: number;
  to_place_cost: number | null;   // est. order value; null when nothing to place (or no unit's cost parsed)
  to_place_nocost: number;        // units whose cost wouldn't parse — excluded from to_place_cost, so it reads "est. £X (+N unpriced)"
  to_place_oldest_days: number;   // ages from createddate: how long it's sat un-ordered
  on_order_batches: number; on_order_units: number;
  on_order_oldest_days: number;   // ages from the orderdate stamp: how long the SUPPLIER has had it
}

export function getOrderStatusSuppliers() {
  return request<OrderStatusSupplierRow[]>(
    { url: '/order-status-suppliers', method: 'GET' },
    (b) => (b.suppliers as OrderStatusSupplierRow[]) || []
  );
}

// --- TO PLACE ----------------------------------------------------------------------------------------------------------------
// One row per SKU, aggregated across every createddate (the supplier gets one line for 2 pairs, not two orders) and across both
// ordertypes (Amazon/Local is our internal routing, not theirs — amz_qty/local_qty keep the split visible).
export interface OrderToPlaceRow {
  code: string; groupid: string | null; title: string | null; size: string; uksize: string | null;
  barcode: string;        // skumap.ean with the legacy trailing 'B' already stripped server-side
  has_barcode: boolean;   // false = no EAN on file; blocked from the CSV rather than exported blank
  qty: number; amz_qty: number; local_qty: number;
  unit_cost: number | null; line_cost: number | null;
  oldest_days: number;
  ordernums: string[];    // every underlying one-row-per-unit id — what the place write stamps and +/- acts on
}
export interface OrderToPlaceTotals {
  units: number; skus: number; styles: number; cost: number; nocost_units: number; nobarcode_units: number;
}

export function getOrderToPlace(supplier: string) {
  return request<{ rows: OrderToPlaceRow[]; totals: OrderToPlaceTotals }>(
    { url: '/order-status-to-place', method: 'GET', params: { supplier } },
    (b) => ({
      rows: (b.rows as OrderToPlaceRow[]) || [],
      totals: (b.totals as OrderToPlaceTotals) || { units: 0, skus: 0, styles: 0, cost: 0, nocost_units: 0, nobarcode_units: 0 },
    })
  );
}

// SKU picker for "add a line" — scoped to the supplier's own SKUs, so a typo, a non-existent code and another supplier's style are
// all impossible by construction. `already` = units of this SKU already sitting in the queue (still selectable; the add folds in).
export interface OrderFindRow {
  code: string; groupid: string | null; title: string | null; size: string; uksize: string | null;
  barcode: string; has_barcode: boolean; cost: number | null; already: number;
}

export function findOrderSkus(supplier: string, term: string) {
  return request<OrderFindRow[]>(
    { url: '/order-status-find', method: 'GET', params: { supplier, term } },
    (b) => (b.results as OrderFindRow[]) || []
  );
}

// Add a NEW SKU line to the TO PLACE queue — the "supplier offered a deal mid-order" case. Inserts one un-placed orderstatus row per
// unit (mirroring the legacy request write). TO PLACE only: it can't add to an order that's already gone in, by construction.
export function addOrderLine(supplier: string, code: string, qty: number, ordertype: 2 | 3) {
  return request<{ added: number; code: string; qty: number }>(
    { url: '/order-status-add', method: 'POST', data: { supplier, code, qty, ordertype } },
    (b) => ({ added: Number(b.added) || 0, code: String(b.code || ''), qty: Number(b.qty) || 0 })
  );
}

// Amazon Order, PICK half — commit units of one SKU to Amazon: flags that many free shelf rows allocated='amz', which is what puts
// them on /pick's Amazon tab to be gathered onto the C3-Amazon shelf. One SKU per call, looped by Confirm Basket exactly like
// addOrderLine (owner, 2026-09-02). `short` (asked for 3, shelf could only supply 2) is a NORMAL outcome reported back, not an error
// — the mobile app and orderSync phase E are taking the same rows. A repeat call is safe: the route counts what's already pending for
// the SKU and only tops up the difference. Undo is /pick's own Unallocate.
export function allocateAmazonPick(code: string, qty: number) {
  return request<{ code: string; requested: number; already_pending: number; allocated: number; pending_total: number; short: number }>(
    { url: '/amz-pick-allocate', method: 'POST', data: { code, qty } },
    (b) => ({
      code: String(b.code || ''),
      requested: Number(b.requested) || 0,
      already_pending: Number(b.already_pending) || 0,
      allocated: Number(b.allocated) || 0,
      pending_total: Number(b.pending_total) || 0,
      short: Number(b.short) || 0,
    })
  );
}

// Stamp orderdate on the ticked units — "I've actually put this order in with the supplier". Mints one shared BC-YYYYMMDD-NNN
// reference for the placement. Already-placed units are skipped, so a double-click can't restamp (and lose the original PO/age).
export function placeOrder(ordernums: string[]) {
  return request<{ placed: number; ponumber: string; orderdate: string; placed_time: string }>(
    { url: '/order-status-place', method: 'POST', data: { ordernums } },
    (b) => ({
      placed: Number(b.placed) || 0, ponumber: String(b.ponumber || ''),
      orderdate: String(b.orderdate || ''), placed_time: String(b.placed_time || ''),
    })
  );
}

// Undo a placement (the CSV bounced, wrong supplier, mis-click) — clears the stamp and returns the units to the TO PLACE queue.
// Server-side rail: only orders THIS app placed (BC- prefixed) can be undone; legacy supplier-numbered ones are untouchable.
export function unplaceOrder(ordernums: string[]) {
  return request<{ unplaced: number }>(
    { url: '/order-status-unplace', method: 'POST', data: { ordernums } },
    (b) => ({ unplaced: Number(b.unplaced) || 0 })
  );
}

// --- ON ORDER ----------------------------------------------------------------------------------------------------------------
export interface OrderStatusLine {
  ordernum: string; code: string; groupid: string | null; title: string | null; size: string;
  arrived: boolean; ponumber: string | null;
}
export interface OrderStatusBatch {
  // Batches key on the PLACED date (the day the order actually went in), not createddate — see routes/order-status-list.js.
  ordertype: 2 | 3; placeddate: string; placedtime: string | null; days: number | null; ponumbers: string[];
  total: number; arrived: number; waiting: number; lines: OrderStatusLine[];
}

export function getOrderStatusList(supplier: string) {
  return request<OrderStatusBatch[]>(
    { url: '/order-status-list', method: 'GET', params: { supplier } },
    (b) => (b.batches as OrderStatusBatch[]) || []
  );
}

// Re-flag a set of orderstatus rows local <-> amazon (whole batch or a hand-picked subset of its lines).
export function switchOrderType(ordernums: string[], newOrderType: 2 | 3) {
  return request<{ updated: number }>(
    { url: '/order-status-switch-type', method: 'POST', data: { ordernums, newOrderType } },
    (b) => ({ updated: Number(b.updated) || 0 })
  );
}

// +/- the unit count for one SKU/size group. ordernums = every ordernum currently in that group (from OrderStatusBatch.lines);
// delta > 0 duplicates one of them (new units land in the same batch); delta < 0 archives+removes up to |delta| units, waiting
// ones first and falling back to arrived ones once waiting runs out.
// `removed_ordernums` is what a zeroed line's "+" needs: at qty 0 there's no surviving row for the add path to clone, so the UI keeps
// the line on screen showing 0 and restores these exact archived ids instead (restoreOrderStatus, below).
export function adjustOrderStatusQty(ordernums: string[], delta: number) {
  return request<{ added: number; removed: number; removed_ordernums: string[]; qty: number; arrived: number; waiting: number }>(
    { url: '/order-status-adjust-qty', method: 'POST', data: { ordernums, delta } },
    (b) => ({
      added: Number(b.added) || 0, removed: Number(b.removed) || 0,
      removed_ordernums: b.removed_ordernums || [],
      qty: Number(b.qty) || 0, arrived: Number(b.arrived) || 0, waiting: Number(b.waiting) || 0,
    })
  );
}

// Undo a removal: move archived units back into orderstatus exactly as they were (same batch / orderdate / ponumber / arrived state).
// Drives the "+" on a line that has been walked down to 0.
export function restoreOrderStatus(ordernums: string[], code: string) {
  return request<{ restored: number }>(
    // `code` completes the key: (ordernum, shopifysku) is the real PK on both tables, and an ordernum alone can cover several SKUs.
    { url: '/order-status-restore', method: 'POST', data: { ordernums, code } },
    (b) => ({ restored: Number(b.restored) || 0 })
  );
}

// Archive + delete an explicit selection of orderstatus rows (whole batch or a subset), any arrival status.
export function archiveOrderStatus(ordernums: string[]) {
  return request<{ archived: number }>(
    { url: '/order-status-archive', method: 'POST', data: { ordernums } },
    (b) => ({ archived: Number(b.archived) || 0 })
  );
}

// --- CUSTOMER ORDERS (ordertype 1) ---------------------------------------------------------------------------------------------
// The FULFILMENT stage, ported from the legacy PowerBuilder Status screen. Everything above this line is PROCUREMENT (what we're
// buying from suppliers); this is what the customer bought and whether we can send it. They share the `orderstatus` table and very
// little else — server-side, utils/customerOrders.js documents why `orderdate` means something different for ordertype 1.
//
// One row per PHYSICAL UNIT (orderstatus grain, qty always 1), so a 2-pair order is two lines sharing an ordernum. Returned flat and
// grouped in the UI, because customer/postcode/courier/note are per-order while code/state are per-unit.

// The six states, derived server-side by utils/customerOrders.js rowState() so nothing derives them twice. Ordered here by the same
// priority the server uses for an order's overall state: worst first.
//
// `pending` means ALLOCATED and waiting on us — phase E reserved a shelf unit against the line. It does NOT mean picked, and this
// screen has no way to know whether something has been picked: `pickedqty` is redundant legacy (0 on all 3,177 archived rows;
// picking is tracked through `localstock` now), and a genuinely picked order leaves Shopify's unfulfilled list and is archived off
// this screen entirely. See the warning in utils/customerOrders.js.
// pending -> picked -> packed is one progression and the three must not be conflated:
//   pending  a shelf unit is RESERVED against the line (orderstatus.localstock > 0). Nobody has moved.
//   picked   it has physically left the shelf — every held localstock row is at qty 0. Derived from the localstock TABLE, which is
//            the only place that signal exists; orderstatus has no pick column at all.
//   packed   boxed (orderstatus.batch = '2'). Still on this screen until Shopify reports the order fulfilled and it archives.
// See utils/customerOrders.js on the server for the evidence behind each.
export type CustomerOrderState =
  'parked' | 'no_stock' | 'waiting' | 'sourcing' | 'fba' | 'packed' | 'picked' | 'pending';

export interface CustomerOrderLine {
  ordernum: string;
  code: string;
  title: string | null;
  qty: number;
  // TWO TIMESTAMPS, DIFFERENT QUESTIONS — see the route header for the evidence:
  created: string;             // when the CUSTOMER ordered. Always a full 'YYYYMMDD HH24:MI:SS'. This is the "Ordered" column.
  orderdate: string;           // when WE last acted: '' when unallocated, or the free text 'Do Not Order'. State marker, not a date
                               // to print — it matches `created` on only ~63% of rows.
  supplier: string | null;
  customer: string | null;
  postcode: string | null;
  fba: number;                 // units coming from Amazon FBA
  courier: string | null;      // code, not label — '0' | '4' | '5'; see COURIERS in orderStatusUi.ts
  note: string;
  state: CustomerOrderState;
  sent_amz?: boolean;          // `packed` because Amazon ships it (MCF file made), not boxed here — reads "Sent with AMZ" (owner,
                               // 2026-12-02). Optional so a server not yet deployed just keeps reading Packed.
}

export interface CustomerOrderList { lines: CustomerOrderLine[]; total: number; truncated: boolean }

// No filter params: the status chips and search are client-side over the whole set (a few hundred rows at most). `limit` is the
// server's safety cap only, surfaced through `truncated` so a clipped list is visible rather than quietly short.
export function getCustomerOrders() {
  return request<CustomerOrderList>(
    { url: '/order-status-customer-list', method: 'GET' },
    (b) => ({
      lines: (b.lines as CustomerOrderLine[]) || [],
      total: Number(b.total) || 0,
      truncated: !!b.truncated,
    })
  );
}

// All four writes are PER ORDER — they hit every line sharing the ordernum. That's the grain the operator thinks in, and it's what
// the legacy screen did.

// '' clears the note. There is no separate delete.
export function setCustomerOrderNote(ordernum: string, note: string) {
  return request<{ updated: number }>(
    { url: '/order-status-customer-note', method: 'POST', data: { ordernum, note } },
    (b) => ({ updated: Number(b.updated) || 0 })
  );
}

// Explicit value, not a toggle — two operators on one order would otherwise race to the opposite of what either wanted.
export function setCustomerOrderWaiting(ordernum: string, waiting: boolean) {
  return request<{ updated: number }>(
    { url: '/order-status-customer-waiting', method: 'POST', data: { ordernum, waiting } },
    (b) => ({ updated: Number(b.updated) || 0 })
  );
}

// Do Not Order = don't source it (the order sync skips it); it still scans and packs. Explicit value, like Waiting.
export function setCustomerOrderDoNotOrder(ordernum: string, doNotOrder: boolean) {
  return request<{ updated: number }>(
    { url: '/order-status-customer-do-not-order', method: 'POST', data: { ordernum, doNotOrder } },
    (b) => ({ updated: Number(b.updated) || 0 })
  );
}

export function setCustomerOrderCourier(ordernum: string, courier: string) {
  return request<{ updated: number }>(
    { url: '/order-status-customer-courier', method: 'POST', data: { ordernum, courier } },
    (b) => ({ updated: Number(b.updated) || 0 })
  );
}

// Sets amz > 0, which removes the line from the order-sync's candidate set; resetCustomerOrder is the undo. Returns FBA_GROUP for a
// multi-line order, which the legacy guard also refused.
export function setCustomerOrderFba(ordernum: string) {
  return request<{ picksReleased: number; fba: number }>(
    { url: '/order-status-customer-fba', method: 'POST', data: { ordernum } },
    (b) => ({ picksReleased: Number(b.picksReleased) || 0, fba: Number(b.fba) || 0 })
  );
}

// The Amazon MCF order file for an FBA order — the tab-separated text the operator uploads to Seller Central. A WRITE: making it
// stamps the order as done (orderdate, the legacy marker), so the line turns Packed. The caller turns `content` into the download
// (see /order-status-customer-fba-file for the column sources and the stamp).
export function getCustomerOrderFbaFile(ordernum: string) {
  return request<{ filename: string; content: string }>(
    { url: '/order-status-customer-fba-file', method: 'POST', data: { ordernum } },
    (b) => ({ filename: String(b.filename || `AMZ-Order-${ordernum}.txt`), content: String(b.content || '') })
  );
}

// Back to new: every sourcing flag and the orderdate stamp cleared, shelf picks released — the next Update orders sorts it again
// (shelf, then FBA, then supplier). PACKED when a line has a label; cancel that first.
export function resetCustomerOrder(ordernum: string) {
  return request<{ lines: number; picksReleased: number }>(
    { url: '/order-status-customer-reset', method: 'POST', data: { ordernum } },
    (b) => ({ lines: Number(b.lines) || 0, picksReleased: Number(b.picksReleased) || 0 })
  );
}

// Plain delete, no archive — the order still exists in Shopify and the next sync re-inserts it. That's the point: it's how you ask
// for a corrected order to be re-read.
export function deleteCustomerOrder(ordernum: string) {
  return request<{ deleted: number }>(
    { url: '/order-status-customer-delete', method: 'POST', data: { ordernum } },
    (b) => ({ deleted: Number(b.deleted) || 0 })
  );
}

// --- Scan to label (Royal Mail Click & Drop) — docs/clickdrop-labels-plan.md --------------------------------------------------
// Nothing about a label is stored in bcweb: packed is batch '2', the label lives in Click & Drop, found by ordernum.

// Barcode (our code or EAN) -> our code. Read only. An unknown value comes back as-is with known=false.
export function resolveCustomerScan(scan: string) {
  return request<{ code: string; known: boolean }>(
    { url: '/order-status-customer-scan', method: 'GET', params: { scan } },
    (b) => ({ code: String(b.code || ''), known: !!b.known })
  );
}

export interface CustomerLabel {
  pdf: string;                   // base64 PDF
  reprint: boolean;
  existing: boolean;             // Click & Drop already had the order (PowerBuilder's, or an earlier attempt) — its label was reused
  trackingNumber: string | null;
  weightKg: number | null;
}

// First print: `codes` are the order's scanned codes (the server checks they cover it). return_code WEIGHT_NEEDED means no stored
// weight for some shoe — ask for the parcel's kg and call again with weightKg. Reprint: just the ordernum.
export function printCustomerLabel(ordernum: string, opts: { codes?: string[]; weightKg?: number; reprint?: boolean }) {
  return request<CustomerLabel>(
    { url: '/order-status-customer-label', method: 'POST', data: { ordernum, ...opts }, timeout: 60000 },
    (b) => ({
      pdf: String(b.pdf || ''),
      reprint: !!b.reprint,
      existing: !!b.existing,
      trackingNumber: b.trackingNumber || null,
      weightKg: b.weightKg == null ? null : Number(b.weightKg),
    })
  );
}

export interface CustomerManifest {
  id: string;
  status: string;                // InProgress | Completed | Failed
  orders: string[];              // ordernums on this manifest
  pdf: string | null;            // base64, once Click & Drop has made the document
  pending: boolean;              // still processing when the server stopped waiting — collect it with its id
  failed: boolean;
  errorReference: string | null;
  readError: string | null;      // Click & Drop couldn't be read for it (after retries) — pending, collect again
  number: string | null;         // Click & Drop's manifest number, when its reply gave one (it sends the PDF straight back with it)
}

// The Fulfill button, manifest step: manifests everything Click & Drop has waiting (irreversible). Pass `manifestIds` to collect
// manifests a previous call left pending instead of starting a new one. return_code NOTHING_TO_MANIFEST = nothing was waiting.
export function manifestCustomerOrders(manifestIds?: string[]) {
  return request<CustomerManifest[]>(
    // 2 minutes (owner, 2026-10-15). The route always answers inside this — see HARD_MS in routes/order-status-customer-manifest.js.
    { url: '/order-status-customer-manifest', method: 'POST', data: manifestIds?.length ? { manifestIds } : {}, timeout: 120000 },
    (b) => (Array.isArray(b.manifests) ? b.manifests : []).map((m: Record<string, unknown>) => ({
      id: String(m.id || ''),
      status: String(m.status || ''),
      orders: Array.isArray(m.orders) ? m.orders.map(String) : [],
      pdf: m.pdf ? String(m.pdf) : null,
      pending: !!m.pending,
      failed: !!m.failed,
      errorReference: m.errorReference ? String(m.errorReference) : null,
      readError: m.readError ? String(m.readError) : null,
      number: m.number ? String(m.number) : null,
    }))
  );
}

export interface CustomerFulfilResult {
  ordernum: string;
  channel: string | null;   // 'Shopify' | 'eBay' — where it was marked shipped
  outcome: 'fulfilled' | 'already' | 'skipped' | 'failed';
  reason: string | null;
  kind: 'royalmail' | 'fba' | null;
  tracking: string | null;
}

// Mark shipped on the order's own marketplace (Shopify fulfilled / eBay shipped) with tracking — the marketplace emails the customer
// (irreversible). With `ordernum`, just that order (its own button);
// without, every packed order on the list. Already-fulfilled orders come back `already`, so a second press is safe.
export function fulfilCustomerOrders(ordernum?: string) {
  return request<CustomerFulfilResult[]>(
    // The route stops starting new orders at 90s — see BUDGET_MS in routes/order-status-customer-fulfil.js.
    { url: '/order-status-customer-fulfil', method: 'POST', data: ordernum ? { ordernum } : {}, timeout: 120000 },
    (b) => (Array.isArray(b.results) ? b.results : []).map((r: Record<string, unknown>) => ({
      ordernum: String(r.ordernum || ''),
      outcome: (['fulfilled', 'already', 'skipped', 'failed'].includes(String(r.outcome)) ? r.outcome : 'failed') as CustomerFulfilResult['outcome'],
      reason: r.reason ? String(r.reason) : null,
      kind: r.kind === 'royalmail' || r.kind === 'fba' ? r.kind : null,
      tracking: r.tracking ? String(r.tracking) : null,
    }))
  );
}

// Voids the Click & Drop order (refused once Royal Mail has manifested it) and un-packs the order so it can be scanned again.
export function cancelCustomerLabel(ordernum: string) {
  return request<{ unpacked: number }>(
    { url: '/order-status-customer-label-cancel', method: 'POST', data: { ordernum }, timeout: 60000 },
    (b) => ({ unpacked: Number(b.unpacked) || 0 })
  );
}

// -------------------------------------------------------------------------------------------------------------------------------
// Update Amazon — the data-ingest module (_amz-port/design/update-amazon-port.md).
//
// Two calls over the SAME uploaded files: preview writes nothing, commit does the lot in one transaction. The files are sent twice
// on purpose — nothing is stashed server-side between the two, so there is no temp-file lifecycle to expire or leak, and the commit
// re-derives its plan from the database inside its own transaction rather than trusting a preview that may now be stale.
//
// Reports are identified by their HEADER, never by filename: Seller Central hands them over as opaque numbers (118981020662.txt).
// Any subset of the four may be uploaded — whatever is absent simply isn't touched.
// -------------------------------------------------------------------------------------------------------------------------------

export interface AmzSkipReason { reason: string; label: string; count: number; examples: string[] }
export interface AmzFileSummary {
  type: 'ORDERS' | 'INVENTORY' | 'RETURNS' | 'FEES';
  label: string;
  rowsInFile: number;
  usable: number;
  skipped: number;
  skipReasons: AmzSkipReason[];
  window: { from: string; to: string } | null;
  newColumns: string[];
  droppedColumns: string[];
}
export interface AmzUnknownSku { sku: string; lines?: number; units?: number; fnsku?: string; asin?: string; live?: number; total?: number }
export interface AmzImportSummary {
  committed: boolean;
  files: AmzFileSummary[];
  sales: { written: number; units: number; value: number; alreadyImported: number; alreadyInDbFromLegacy: number; withoutProfit: number; unknownSku: AmzUnknownSku[] };
  returns: {
    written: number; units: number; alreadyImported: number; alreadyInDbFromLegacy: number;
    withoutOriginalSale: number; unknownSku: AmzUnknownSku[];
    // Stock that came back DEFECTIVE / CUSTOMER_DAMAGED — never resells, so the whole cost of goods is lost, not just the margin.
    writeOffUnits: number; writeOffValue: number; dispositions: Record<string, number>;
  };
  cancellations: { rows: number; units: number; value: number; detail: { id: number; ordernum: string; code: string; qty: number; solddate: string; soldprice: number }[] };
  fees: { updated: number; unchanged: number; firstRealFee: number; unknownSku: string[]; biggestMoves: { sku: string; from: number; to: number; delta: number }[] };
  stock: {
    rowsInReport: number; matched: number; liveUnits: number; totalUnits: number;
    // Prices changed outside BCWEB (in Seller Central) — logged to amz_price_log as 'Manual' on apply.
    manualPrices: { code: string; sku: string; from: number; to: number }[];
  };
  reconciliation: {
    unknownSku: AmzUnknownSku[]; unknownSkuCount: number;
    // The de-listable subset of unknownSku (afn-total-quantity = 0), computed server-side because `unknownSku` above is capped at 200
    // and sorted most-stock-first — the zero-stock rows are the first to be truncated. Feeds the "Delete file" button.
    deletableSku: string[]; deletableSkuCount: number;
    virtual: { sku: string; live: number; total: number }[]; virtualCount: number;
    goneFromAmazon: { code: string; sku: string }[]; goneFromAmazonCount: number;
  };
}
export interface AmzRejectedFile { filename: string; reason: string }
export interface AmzImportPreview { rejected: AmzRejectedFile[]; summary: AmzImportSummary }
export interface AmzImportCommit extends AmzImportPreview {
  applied: {
    salesInserted: number; returnsInserted: number; salesRetracted: number; feesUpdated: number; stockRowsWritten: number; stockRowsZeroed: number; manualPricesLogged: number;
    // The size history (server utils/amzSizeHistory.js). null = no inventory report written; failed = the history didn't save (the
    // import itself still did). changed = sizes whose price/stock moved today.
    sizeHistory: { day: string; sizes: number; changed: number; imports: number } | { failed: true; error: string } | null;
  };
  derived: { skusTouched: number; skumapTouched: number; windowDays: number };
}

function amzImportForm(files: File[]): FormData {
  const form = new FormData();
  files.forEach((f) => form.append('files', f));
  return form;
}

// A 12-month backfill (decision D7 allows any window) is a much bigger job than the usual 30 days, and the shared instance's 15s
// timeout is sized for ordinary reads. 120s here so a legitimate large import isn't killed mid-flight — which for the COMMIT would
// leave the operator unsure whether it landed, even though the transaction guarantees it either did or didn't.
const AMZ_IMPORT_TIMEOUT = 120000;

const pickAmzImport = (b: Record<string, unknown>): AmzImportPreview => ({
  rejected: (b.rejected as AmzRejectedFile[]) || [],
  summary: b.summary as AmzImportSummary,
});

// Stage 1: what a commit WOULD do. Writes nothing.
export function previewAmzImport(files: File[]) {
  return request<AmzImportPreview>(
    {
      url: '/amz-import-preview', method: 'POST', data: amzImportForm(files),
      headers: { 'Content-Type': 'multipart/form-data' }, timeout: AMZ_IMPORT_TIMEOUT,
    },
    pickAmzImport
  );
}

// Stage 2: do it. One transaction — a run either lands completely or not at all.
export function commitAmzImport(files: File[]) {
  return request<AmzImportCommit>(
    {
      url: '/amz-import-commit', method: 'POST', data: amzImportForm(files),
      headers: { 'Content-Type': 'multipart/form-data' }, timeout: AMZ_IMPORT_TIMEOUT,
    },
    (b) => ({
      ...pickAmzImport(b),
      applied: b.applied as AmzImportCommit['applied'],
      derived: b.derived as AmzImportCommit['derived'],
    })
  );
}

// When this last ran (bclog row written by the commit above) — for the "last processed" line on the page — plus the SIZE HISTORY
// status: Update Amazon's status line, and the dashboard's warning (shown only when `stale`: more than staleAfterDays days with no
// inventory import). history null = the table isn't there yet.
export interface AmzSizeHistoryStatus {
  lastDay: string | null; firstDay: string | null; historyFrom: string | null; days: number; daysSince: number | null; rows: number; bytes: number;
  stale: boolean; staleAfterDays: number;
}
// SP-API stock reads (2026-11-09): stock = the quick read inside Update Orders, report = the nightly FBA Inventory report.
export interface AmzApiJobStatus { lastOk: string | null; note: string | null; error: string | null; errorAt: string | null }
// reconciliation = the nightly report's buckets (unknown SKUs + Delete file …) — the panel the inventory upload used to show.
// problems = the dashboard's red warning lines (any read whose last attempt failed, or the nightly job not run for 36h).
export interface AmzApiStatus {
  stock: AmzApiJobStatus | null; orders: AmzApiJobStatus | null; report: AmzApiJobStatus | null;
  returns: AmzApiJobStatus | null; fees: AmzApiJobStatus | null; listings: AmzApiJobStatus | null;
  // The nightly dead-listing clean-up's last result (bcweb-server/utils/amzDeadListings.js).
  deadListings: {
    deleted: { sku: string; asin: string | null; name: string | null; gone?: boolean }[];
    refused: { sku: string; message: string }[];
    kept: { sku: string; why: string }[];
  } | null;
  reconciliation: AmzImportSummary['reconciliation'] | null; problems: string[];
}
export interface AmzImportLast { lastRun: string | null; by: string | null; history: AmzSizeHistoryStatus | null; amazonApi: AmzApiStatus | null }
export function getAmzImportLast() {
  return request<AmzImportLast>({ url: '/amz-import-last', method: 'GET' }, (b) => ({
    lastRun: (b.lastRun as string) || null,
    by: (b.by as string) || null,
    history: (b.history as AmzSizeHistoryStatus) || null,
    amazonApi: (b.amazonApi as AmzApiStatus) || null,
  }));
}

// Nightly database backup status (GET /backup-last, READ ONLY) — the dashboard warns only when stale: the last run failed, or no good
// backup for 2 days, or none ever reported. The backup script writes one bclog row per run (scripts repo db-maint/pg_backup.sh).
export interface BackupStatus { lastOk: string | null; daysSince: number | null; lastFailed: { at: string; log: string } | null; stale: boolean }
export function getBackupLast() {
  return request<BackupStatus>({ url: '/backup-last', method: 'GET' }, (b) => ({
    lastOk: (b.lastOk as string) || null,
    daysSince: typeof b.daysSince === 'number' ? b.daysSince : null,
    lastFailed: (b.lastFailed as BackupStatus['lastFailed']) || null,
    stale: b.stale === true,
  }));
}

// Brands that asked for RRP on a channel (GET /brand-price-requests, READ ONLY; rules bcweb-server/utils/brandPriceRequest.js).
// A reminder only — shown by components/BrandRrpNote, never a rule.
export interface BrandPriceRequest { brand: string; channel: 'SHP' | 'AMZ'; request: 'RRP'; note: string | null }
export function getBrandPriceRequests() {
  return request<BrandPriceRequest[]>({ url: '/brand-price-requests', method: 'GET' }, (b) => (b.requests as BrandPriceRequest[]) || []);
}

// AMZ Shipment — the Amazon boxes packed so far (amzshipment), with each box's contents and measurements. READ ONLY.
// Measurements come through as the strings the legacy table holds ('' when unset).
export interface AmzBoxLine { code: string; sku: string; fnsku: string; supplier: string; groupid: string; title: string; qty: number }
export interface AmzBox { box: number; weight: string; length: string; width: string; height: string; locked: boolean; lines: AmzBoxLine[] }
export function getAmzShipmentBoxes() {
  return request<{ boxes: AmzBox[] }>({ url: '/amz-shipment-boxes', method: 'GET' }, (b) => ({
    boxes: (b.boxes as AmzBox[]) || [],
  }));
}

// A scan on AMZ Shipment, resolved: code, EAN or FNSKU -> the product. NOT_FOUND when it's nothing we know; fnsku is '' when Amazon
// hasn't given the product one (the screen refuses those — no FNSKU, no Amazon box).
export interface AmzScanHit { code: string; sku: string; fnsku: string; groupid: string; title: string }
export function lookupAmzShipmentScan(scan: string) {
  return request<AmzScanHit>({ url: '/amz-shipment-scan', method: 'GET', params: { scan } }, (b) => ({
    code: b.code, sku: b.sku || '', fnsku: b.fnsku || '', groupid: b.groupid || '', title: b.title || '',
  }));
}

// "Mark shipped" — archives the STORED shipment, takes the boxed units off C3-Amazon and empties amzshipment, in one transaction.
// `boxes`/`units` are what the screen showed when the operator confirmed; the server refuses (STALE) if the stored shipment differs.
export interface AmzShipResult {
  shipmentId: number; boxes: number; lines: number; units: number; stockRemoved: number;
  shortfall: { code: string; boxed: number; removed: number }[];   // boxed codes the C3-Amazon shelf couldn't fully cover
}
export function shipAmzShipment(boxes: number, units: number) {
  return request<AmzShipResult>({ url: '/amz-shipment-ship', method: 'POST', data: { boxes, units } }, (b) => ({
    shipmentId: Number(b.shipmentId), boxes: Number(b.boxes), lines: Number(b.lines), units: Number(b.units),
    stockRemoved: Number(b.stockRemoved) || 0, shortfall: b.shortfall || [],
  }));
}

// The user's box lives in the browser until it's packed (src/lib/amzActiveBox.ts); Pack stores it and returns its number.
export interface AmzBoxDims { length: string; width: string; height: string; weight: string }
// What the screen showed in a stored box — the server acts on that box by number only if it still holds exactly this (STALE otherwise).
export type AmzBoxExpect = { code: string; qty: number }[];
// `refill`: repack that stored box under its own number, replacing what's in it (Unpack / Empty on a stored box).
export function packAmzShipmentBox(lines: { code: string; qty: number }[], dims: AmzBoxDims, refill?: { box: number; expect: AmzBoxExpect } | null) {
  return request<{ box: number; units: number }>({ url: '/amz-shipment-pack', method: 'POST', data: { lines, dims, refill: refill ?? null } }, (b) => ({
    box: Number(b.box), units: Number(b.units) || 0,
  }));
}
// Delete a stored box for good; later boxes move down one.
export function deleteAmzShipmentBox(box: number, expect: AmzBoxExpect) {
  return request<{ removed: number }>({ url: '/amz-shipment-box-delete', method: 'POST', data: { box, expect } }, (b) => ({
    removed: Number(b.removed) || 0,
  }));
}

// Mark a stored box's shoes ARRIVED in Order Status (orderstatus only — for a delivery boxed without a Goods In scan).
// `short` = codes with fewer open order lines than units boxed.
export interface AmzBoxArrived { marked: number; short: { code: string; boxed: number; marked: number }[] }
export function markAmzShipmentBoxArrived(box: number, expect: AmzBoxExpect) {
  return request<AmzBoxArrived>({ url: '/amz-shipment-box-arrived', method: 'POST', data: { box, expect } }, (b) => ({
    marked: Number(b.marked) || 0, short: b.short || [],
  }));
}

// Your box's ⋯ menu: book in every shoe in it that isn't on C3-Amazon already, as a Goods In scan would. `refillBox` = the stored box
// being refilled, if any. `notOnOrder` = booked in, but no order line was waiting for it.
export interface AmzBoxGoodsIn { booked: number; alreadyIn: number; notOnOrder: { code: string; qty: number }[]; birkProblems: string[] }
export function putAmzBoxThroughGoodsIn(lines: { code: string; qty: number }[], refillBox: number | null) {
  return request<AmzBoxGoodsIn>({ url: '/amz-shipment-goods-in', method: 'POST', data: { lines, refillBox } }, (b) => ({
    booked: Number(b.booked) || 0, alreadyIn: Number(b.alreadyIn) || 0, notOnOrder: b.notOnOrder || [], birkProblems: b.birkProblems || [],
  }));
}

// "Do shipment": drafts cleared, plan made, boxes sent, ONE warehouse worked out — then the job WAITS (state 'confirm') for the one
// confirm box: pick the ready-to-ship date → the two DPDs for it (getAmzInboundCarriers: our own, Amazon's with its price) → pick one →
// Confirm books it (warehouse, delivery window for our own DPD, the DPD chosen); Cancel drops the plan.
// All in the background on the server (utils/amzInbound.js, docs/amz-inbound/PLAN.md), polled while it runs. Held in server memory.
export interface AmzInboundBooked {
  planId: string; shipmentId: string | null; fba: string | null; warehouse: string | null; town: string;
  carrierSet: boolean; window: { start: string; end: string } | null; readyDate?: string;
  boxes: number; units: number; already: boolean; sellerCentral: string;
  carrier?: AmzInboundCarrier; carrierCost?: number | null;  // set when booked by this run (not after a restart)
  tracking?: { boxId: string; trackingId: string }[];        // the tracking Amazon holds per box (Book DPD sends it)
  dpd?: AmzDpdBooking | null;                                // Book DPD's booking, since the server last started
}
// BOOK DPD (owner, 2026-11-19 — server utils/amzInbound.js → BOOK DPD): our own DPD consignment for the booked shipment, the tracking
// sent to Amazon straight away, the labels for the DPD printer.
export interface AmzDpdBooking { consignment: string; parcels: string[]; trackingSent: boolean; canReprint: boolean; }
export function bookAmzDpd() {
  // DPD's check + booking, then Amazon's tracking operation: can run well past the shared 15s timeout.
  return request<{ dpd: AmzDpdBooking | null; trackingError: string | null }>(
    { url: '/amz-dpd-book', method: 'POST', data: {}, timeout: 300000 },
    (b) => ({ dpd: (b.dpd as AmzDpdBooking) || null, trackingError: (b.trackingError as string) || null }));
}
// The DPD labels as raw printer commands (base64) for the DPD printer — never the Zebra.
export function getAmzDpdLabel(format: 'epl' | 'clp') {
  return request<{ data: string; consignment: string; parcels: number; fba: string }>(
    { url: '/amz-dpd-label', method: 'GET', params: { format }, timeout: 60000 },
    (b) => ({ data: String(b.data || ''), consignment: String(b.consignment || ''), parcels: Number(b.parcels || 0), fba: String(b.fba || '') }));
}
export interface AmzInboundJob {
  id: number; by: string; startedAt: string; finishedAt: string | null;
  state: 'running' | 'confirm' | 'done' | 'stopped' | 'failed'; step: string;
  log: { at: string; text: string }[]; warnings: string[]; message: string | null; sellerCentral?: string;
  notice?: string | null;   // back at the confirm box: Amazon's DPD got dearer than the price shown (nothing booked)
  totals: { boxes: number; units: number; kg?: number };   // kg = the boxes' weights added up
  confirm: {
    warehouse: string; town: string; fee: number; fees: { text: string; amount: number; currency: string }[];
    expires: string | null; skus: number; sellerPrep: number; today: string;
  } | null;
  result: AmzInboundBooked | null;
}
const inboundJob = (b: Record<string, unknown>) => ({ job: (b.job as AmzInboundJob) || null });
// ROYAL MAIL (owner, 2026-12-01 — server utils/amzRoyalMailBox.js): one box = its own Amazon shipment + a Click & Drop label.
// placed = Amazon has it booked: the box can only be finished (press again with the same key), never booked twice.
export interface AmzRoyalMailJob {
  id: number; key: string; by: string; state: 'running' | 'done' | 'stopped' | 'failed'; step: string; message: string | null;
  lines: { code: string; qty: number }[]; units: number; placed: boolean; sellerCentral?: string; warnings: string[];
  refillBox?: number | null;
  result: {
    planId: string; fba: string; warehouse: string | null; town: string; shipmentNo: number | null; short: number; units: number;
    trackingNumber: string | null; trackingSent: boolean; labelError: string | null; sellerCentral: string;
    removedBox?: number | null; refillWarning?: string | null;   // an unpacked box: the stored box taken out (or why not)
  } | null;
}
// refill = your box is an unpacked stored box: it comes out of the stored boxes when this one ships (owner, 2026-12-02).
export function startAmzRoyalMailBox(key: string, lines: { code: string; qty: number }[], dims: { length: string; width: string; height: string; weight: string },
  refill: { box: number; expect: { code: string; qty: number }[] } | null = null) {
  return request<{ royalMail: AmzRoyalMailJob | null }>(
    { url: '/amz-royal-mail-box', method: 'POST', data: { key, lines, dims, refill }, timeout: 60000 },
    (b) => ({ royalMail: (b.royalMail as AmzRoyalMailJob) || null }));
}
export function getAmzRoyalMailLabels(planId: string) {
  return request<{ boxPdf: string | null; rmPdf: string | null; fba: string; trackingNumber: string | null; labelError: string | null }>(
    { url: '/amz-royal-mail-labels', method: 'POST', data: { planId }, timeout: 120000 },
    (b) => ({
      boxPdf: (b.boxPdf as string) || null, rmPdf: (b.rmPdf as string) || null, fba: String(b.fba || ''),
      trackingNumber: (b.trackingNumber as string) || null, labelError: (b.labelError as string) || null,
    }));
}
export function startAmzInbound(boxes: number, units: number) {
  return request<{ job: AmzInboundJob | null }>({ url: '/amz-inbound-start', method: 'POST', data: { boxes, units } }, inboundJob);
}
export function getAmzInboundStatus() {
  return request<{ job: AmzInboundJob | null; royalMail: AmzRoyalMailJob | null }>({ url: '/amz-inbound-status', method: 'GET' },
    (b) => ({ ...inboundJob(b), royalMail: (b.royalMail as AmzRoyalMailJob) || null }));
}
// The carriers Amazon offers for the date picked (nothing confirmed): our own DPD, Amazon's DPD with its price, and Other (our own
// courier that isn't DPD), shown as Parcel Force (2026-12-01; Royal Mail is its own button, startAmzRoyalMailBox). amazon = null when Amazon doesn't offer it. (Amazon's UPS removed 2026-11-27, owner.)
export type AmzInboundCarrier = 'own' | 'parcelforce' | 'amazon';
export interface AmzCarrierPrice { cost: number; currency: string; voidableUntil: string | null; expires: string | null }
export interface AmzInboundCarriers {
  readyDate: string; own: boolean; other?: boolean;   // other: absent from a server older than 2026-11-24
  amazon: AmzCarrierPrice | null;
}
export function getAmzInboundCarriers(id: number, readyDate: string) {
  // Amazon works the carriers out while this waits (generateTransportationOptions, often 20s+; the server waits up to 4 minutes), far
  // past the shared 15s timeout — which showed "Network Error" while the server finished quietly (Padders, 2026-11-17).
  return request<{ carriers: AmzInboundCarriers | null }>({ url: '/amz-inbound-carriers', method: 'POST', data: { id, readyDate }, timeout: 300000 },
    (b) => ({ carriers: (b.carriers as AmzInboundCarriers) || null }));
}
// carrier = the carrier chosen; maxCost = Amazon's DPD price shown (the server never books it dearer).
export function confirmAmzInbound(id: number, readyDate: string, carrier: AmzInboundCarrier, maxCost: number | null, boxes: number, units: number) {
  return request<{ job: AmzInboundJob | null }>({ url: '/amz-inbound-confirm', method: 'POST', data: { id, readyDate, carrier, maxCost, boxes, units } }, inboundJob);
}
export function cancelAmzInbound(id: number) {
  return request<{ job: AmzInboundJob | null }>({ url: '/amz-inbound-cancel', method: 'POST', data: { id } }, inboundJob);
}
// The booked shipment's box labels: one PDF, a 4 × 6 page per box, for the Zebra (src/lib/printPdf.ts).
export function getAmzInboundLabels() {
  return request<{ pdf: string; fba: string; boxes: number }>({ url: '/amz-inbound-labels', method: 'GET' }, (b) => ({
    pdf: String(b.pdf || ''), fba: String(b.fba || ''), boxes: Number(b.boxes || 0),
  }));
}

// =============================================================================================================================
// Order sync — the "Update orders" button (Analytics -> Sales, Customer Orders, the dashboard tile; the LABEL is the legacy term,
// this route/fn keeps the sync naming — see components/UpdateOrdersButton.tsx).
//
// One POST runs the whole order run for EVERY sales channel (Shopify, eBay, …): new orders -> orderstatus, sales booked, posted /
// cancelled orders archived, picks allocated against free stock, housekeeping — one transaction. The cron runs the same server code
// (bcweb-server/scripts/order-sync.js); see bcweb-server/utils/orderSync.js.
// =============================================================================================================================

// Same 120s ceiling the Amazon import uses: a big run walks every order line and every pick one at a time, and the default axios
// timeout would give up on a run that is actually succeeding.
const ORDER_SYNC_TIMEOUT = 120000;

// Per-channel outcome. The button shows none of this (owner, 2026-11-01: the total only) — it's here for anyone debugging a run.
export interface OrderSyncChannel {
  name: string;
  checked: boolean;          // false = couldn't be read this run (error says why); it wrote nothing and the rest still ran
  error: string | null;
  newOrders: number;
  log: string;
  detail: Record<string, unknown> | null;
}
export interface OrderSyncResult {
  headline: string;          // the one line the button shows: '3 new orders' or 'No new orders' — every channel together
  newOrders: number;
  channels: OrderSyncChannel[];
  notes: string[];           // per-line warnings (unmatched SKUs, partial picks, …), channel-labelled
}

// Run it now. Writes — but it is safe to press twice: an order already in orderstatus is refreshed rather than re-inserted, and its
// sale is not re-booked. A failure rolls the whole run back, so a retry after an error starts from a clean slate.
export function runOrderSync() {
  return request<OrderSyncResult>(
    { url: '/order-sync', method: 'POST', timeout: ORDER_SYNC_TIMEOUT },
    (b) => ({
      headline: (b.headline as string) || '',
      newOrders: Number(b.newOrders) || 0,
      channels: (b.channels as OrderSyncChannel[]) || [],
      notes: (b.notes as string[]) || [],
    })
  );
}

// When orders were last updated — a button press or the cron (`by` is 'cron' then); both write the same audit row.
export interface OrderSyncLast { lastRun: string | null; lastRunIso: string | null; by: string | null; log: string | null }
export function getOrderSyncLast() {
  return request<OrderSyncLast>({ url: '/order-sync-last', method: 'GET' }, (b) => ({
    lastRun: (b.lastRun as string) || null,
    lastRunIso: (b.lastRunIso as string) || null,
    by: (b.by as string) || null,
    log: (b.log as string) || null,
  }));
}

// =============================================================================================================================
// Social (Marketing module) — compose a post, queue it, let the sweep publish it to the Facebook Page.
//
// The flow is two steps on purpose: upload the image FIRST (it goes to one.com and gets a public URL), then create the post
// referencing that asset. Meta fetches the image from that public URL at publish time — it is never uploaded through this API.
// =============================================================================================================================

export interface SocialAsset {
  id: number;
  filename: string;
  public_url: string;
  width: number;
  height: number;
  bytes: number;
  uploaded_by?: string;
  created_at?: string;
}

// One platform's copy of a post. A post can succeed on Facebook and fail on Instagram, which is why status lives here and not on
// the post. `metrics` is Meta's raw insights blob (Phase 2) — read known keys defensively, it is not a fixed shape.
export type SocialStatus = 'SCHEDULED' | 'PUBLISHING' | 'POSTED' | 'FAILED' | 'CANCELLED';
export interface SocialTarget {
  id: number;
  platform: 'FB' | 'IG';
  status: SocialStatus;
  remote_id: string | null;
  published_at: string | null;
  error: string | null;
  attempts: number;
  metrics: Record<string, unknown> | null;
  metrics_at: string | null;
}

export interface SocialPost {
  id: number;
  caption: string;
  link_url: string | null;
  campaign: string | null;
  angle: string | null;
  scheduled_at: string;
  created_by: string;
  created_at: string;
  updated_at?: string;
  asset: SocialAsset;
  targets: SocialTarget[];
}

// Upload one finished graphic (multipart). Server converts to JPEG, enforces Instagram's size/aspect rules from day one (even though
// v1 is FB-only), SFTPs it to social.brookfieldcomfort.com and returns the row including the public URL.
// NOTE: Content-Type is set explicitly so axios keeps the FormData intact and adds the multipart boundary itself.
export function uploadSocialAsset(file: File) {
  const form = new FormData();
  form.append('image', file);
  return request<SocialAsset>(
    { url: '/social-asset-upload', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 },
    (b) => b.asset as SocialAsset
  );
}

// Same endpoint, but the source is a URL on images.brookfieldcomfort.com (the inventory image CDN) rather than a browser File —
// used by Inventory's "Send to Social" handoff. The server fetches it directly; the browser never does, because that host sends
// no CORS headers and a client-side fetch() of it is silently blocked. See routes/social-asset-upload.js for the host allowlist.
export function uploadSocialAssetFromUrl(sourceUrl: string) {
  const form = new FormData();
  form.append('source_url', sourceUrl);
  return request<SocialAsset>(
    { url: '/social-asset-upload', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 },
    (b) => b.asset as SocialAsset
  );
}

// Compose. `scheduled_at` must be a future ISO string WITH a zone — a bare local string would be read as UTC and silently shift the
// post by an hour during BST. `link_url` is the BARE collection URL: the UTM is added per platform at publish time.
export interface CreateSocialPostInput {
  caption: string;
  asset_id: number;
  scheduled_at: string;
  platforms: Array<'FB' | 'IG'>;
  link_url?: string;
  campaign?: string;
  angle?: string;
}
export function createSocialPost(input: CreateSocialPostInput) {
  return request<{ id: number; scheduled_at: string }>(
    { url: '/social-post-create', method: 'POST', data: input },
    (b) => ({ id: b.post.id as number, scheduled_at: b.post.scheduled_at as string })
  );
}

// The Queue. `counts` covers the WHOLE table (not the returned page), so it can drive the tile badge and the group headings.
export interface SocialPostsData { counts: Partial<Record<SocialStatus, number>>; posts: SocialPost[] }
export function getSocialPosts(status?: SocialStatus) {
  return request<SocialPostsData>(
    { url: '/social-posts', method: 'GET', params: status ? { status } : {} },
    (b) => ({ counts: (b.counts || {}) as SocialPostsData['counts'], posts: (b.posts || []) as SocialPost[] })
  );
}

// Remove a queued post. If it NEVER published, the server deletes it outright (and drops the orphaned image from one.com) — the queue
// is a worklist, not an archive, and who removed what is recorded in `bclog`. If it published on any platform the post survives and
// only still-pending targets are cancelled, because a POSTED row records something publicly visible.
// `deleted` tells you which happened.
export function cancelSocialPost(postId: number, platform?: 'FB' | 'IG') {
  return request<{ deleted: boolean; cancelled: number }>(
    { url: '/social-post-cancel', method: 'POST', data: { post_id: postId, ...(platform ? { platform } : {}) } },
    (b) => ({ deleted: !!b.deleted, cancelled: (b.cancelled as number) || 0 })
  );
}

// Fire one target now, ignoring its schedule. This is the Queue's Retry button and the escape hatch when the sweep has died.
// Calls the same publish path the cron sweep uses — there is only one implementation of "post this" server-side.
export function publishSocialNow(targetId: number) {
  return request<{ remote_id: string }>(
    { url: '/social-post-publish-now', method: 'POST', data: { target_id: targetId }, timeout: 60000 },
    (b) => ({ remote_id: (b.remote_id as string) || '' })
  );
}

// Save an asset's image file. Goes through the server (routes/social-asset-download.js) rather than fetching public_url directly:
// the image hosts (one.com, the inventory CDN) send neither CORS nor Content-Disposition: attachment, so a browser-side fetch of
// the public URL is blocked by CORS and a plain <a download> just navigates instead of saving. The server fetches server-side
// (no CORS involved) and re-serves the bytes with an attachment header; going through `api` here attaches the JWT the route needs.
export async function downloadSocialAsset(publicUrl: string): Promise<ApiResult<Blob>> {
  try {
    const res = await api.get('/social-asset-download', { params: { url: publicUrl }, responseType: 'blob' });
    // A failure comes back as the JSON envelope (return_code) but responseType 'blob' means axios hands it to us as a Blob anyway —
    // sniff the type to tell an actual image apart from a JSON error body.
    if (res.data.type === 'application/json') {
      const text = await res.data.text();
      const body = JSON.parse(text);
      return { success: false, error: body.message || 'Could not download image', return_code: body.return_code };
    }
    return { success: true, data: res.data as Blob };
  } catch {
    return { success: false, error: 'Network error - please check your connection', return_code: 'NETWORK_ERROR' };
  }
}

// -------------------------------------------------------------------------------------------------------------------------------
// Pick — the physical shelf. `localstock` rows someone has to walk to and take, ported from the legacy PowerBuilder Pick screen.
//
// TWO MODES, TWO DIFFERENT KINDS OF ROW, and the server treats the distinction as a safety boundary rather than a view (it re-checks
// the mode inside the UPDATE's own WHERE — see utils/pick.js). `shopify` is units reserved against a customer order; `amazon` is
// '#FREE' units flagged for FBA that still need gathering onto the C3-Amazon shelf. They take different actions, hence two action
// unions rather than one.
//
// The whole data model is one column, `localstock.qty`: 0 picked, 1 waiting, -1 not found, -2 re-stock. The server turns it into
// `state` so nothing here has to know the numbers. Rows do NOT drop off the list when actioned — that's what makes Unpick reachable.
// -------------------------------------------------------------------------------------------------------------------------------

export type PickMode = 'shopify' | 'amazon';
export type PickState = 'waiting' | 'picked' | 'not_found' | 'restock';
export type PickShopifyAction = 'pick' | 'unpick' | 'not_found' | 'restock';
export type PickAmazonAction = 'to_amazon' | 'unallocate';
export type PickAction = PickShopifyAction | PickAmazonAction;

export interface PickRow {
  id: string;                 // localstock.id — the ONLY thing that separates two identical units on the same shelf
  code: string;
  groupid: string;
  size: string;
  qty: number;
  state: PickState;
  ordernum: string;           // the BC… on a Shopify pick; '#FREE' on an Amazon one
  location: string;
  brand: string | null;
  colour: string | null;
  title: string | null;
  barcode: string | null;     // skumap.ean with the legacy trailing 'B' already stripped server-side
  fnsku: string | null;
  amzsku: string | null;
  shippingname: string | null;
  age_days: number | null;    // days since the CUSTOMER ordered; null on Amazon rows (no order behind them)
  packed: boolean;            // orderstatus.batch = '2' — already boxed
  allocated: string | null;
}

export interface PickList {
  mode: PickMode;
  counts: { shopify: number; amazon: number };  // OUTSTANDING (qty > 0) per mode — both badges from one call, so the tab you left
                                                // never shows a stale number
  total: number;
  outstanding: number;
  rows: PickRow[];
}

export function getPickList(mode: PickMode) {
  return request<PickList>(
    { url: '/pick-list', method: 'GET', params: { mode } },
    (b) => ({
      mode: (b.mode as PickMode) || mode,
      counts: { shopify: Number(b.counts?.shopify) || 0, amazon: Number(b.counts?.amazon) || 0 },
      total: Number(b.total) || 0,
      outstanding: Number(b.outstanding) || 0,
      rows: (b.rows as PickRow[]) || [],
    })
  );
}

// `updated` can legitimately be less than the number of ids sent: the mobile app picks the same rows and order-sync deletes them when
// the order ships, so a row can vanish between the list loading and the button being pressed. The caller reports the shortfall and
// refetches; it is not an error.
export function pickAction(mode: PickMode, action: PickAction, ids: string[]) {
  return request<{ requested: number; updated: number; ids: string[] }>(
    { url: '/pick-action', method: 'POST', data: { mode, action, ids } },
    (b) => ({ requested: Number(b.requested) || 0, updated: Number(b.updated) || 0, ids: (b.ids as string[]) || [] })
  );
}

// -------------------------------------------------------------------------------------------------------------------------------
// GOODS IN — the receiving end of the ON ORDER stage: a delivery is scanned unit by unit onto a shelf.
// -------------------------------------------------------------------------------------------------------------------------------

// Every rack a delivery can be put on, from the authoritative `location` table — EMPTY racks included, which is the whole reason this
// is not getInvLocations(). That one derives from localstock and so can only ever offer a rack something is already sitting on.
// Ordered by the racks' own pickorder (the walking sequence), zones in the same order. `barcode` is the rack's own scannable label.
export interface GoodsInShelf { location: string; barcode: string | null; pickorder: number | null }
export interface GoodsInShelvesData { areas: { area: string; locations: GoodsInShelf[] }[]; all: string[] }

export function getGoodsInShelves() {
  return request<GoodsInShelvesData>(
    { url: '/goods-in-shelves', method: 'GET' },
    (b) => ({ areas: (b.areas as GoodsInShelvesData['areas']) || [], all: (b.all as string[]) || [] })
  );
}

// One line of the delivery note: a SKU that is on order and not yet booked in. `units` is how many are still expected, `ordertype`
// decides where they go — 3 (Amazon) stages on C3-Amazon, 2 (local) goes to the shelf the operator picked.
export interface GoodsInExpectedRow {
  code: string;
  groupid: string | null;
  title: string | null;
  size: string;
  barcode: string;          // skumap.ean with the trailing 'B' stripped; '' when the SKU has no barcode on file
  supplier: string | null;
  ordertype: 2 | 3;
  units: number;
  days: number | null;      // days since the order was placed with the supplier
}
export interface GoodsInExpectedData { total_units: number; rows: GoodsInExpectedRow[] }

export function getGoodsInExpected() {
  return request<GoodsInExpectedData>(
    { url: '/goods-in-expected', method: 'GET' },
    (b) => ({ total_units: Number(b.total_units) || 0, rows: (b.rows as GoodsInExpectedRow[]) || [] })
  );
}

// THE WRITE. One scan books one physical unit in: the order line it arrived against is marked arrived, the unit is placed on a shelf,
// the arrival is recorded and the whole thing is logged — one transaction server-side (routes/goods-in-book.js).
//
// It takes the RAW SCAN rather than a resolved code, so a scan costs ONE round-trip on a screen whose entire job is scanning. Two
// non-SUCCESS codes are normal outcomes rather than faults, and the screen treats them differently:
//   NOT_FOUND  nothing in the catalogue matches — the label is unreadable or the SKU was never set up. This STOPS the line.
//   BAD_SHELF  the shelf isn't a rack in `location`. (The Amazon bay used to be refused here too; it is a normal destination now.)
export interface GoodsInBooking {
  code: string;
  title: string | null;
  destination: string;        // where the operator must physically put it
  amazon: boolean;            // claimed an Amazon line, so it is staged for FBA rather than shelved locally
  expected: boolean;          // false = nothing was on order; booked in as free stock
  supplier: string | null;
  ordernum: string | null;    // the claimed order line, null when nothing was on order
  incomingId: number;         // handles for goodsInCancel
  localstockId: string;
  birk: GoodsInBirk | null;   // the Birk Tracker step — null when the toggle was off or the shoe is nothing to do with the book
  amzBox: GoodsInAmzBox | null; // an Amazon unit also goes into an AMZ box — null when it isn't an Amazon unit
}
// What the AMZ box step did. `boxed: false` is a WARNING — the unit still booked in to the Amazon bay, it just isn't in a box.
// `boxed: true` carries what the screen adds to the user's AMZ box (src/lib/amzActiveBox.ts) — nothing is stored until it's packed.
export type GoodsInAmzBox =
  | { boxed: true; sku: string; fnsku: string; groupid: string; title: string }
  | { boxed: false; message: string };
// What the Birk Tracker step did — it runs on every scan. A `marked: false` is a WARNING, not a failure: the unit was still
// booked onto its shelf.
export type GoodsInBirk =
  | { marked: true; ordernum: string; code: string; requested: number; invoiced: number; arrived: number; invoicenum: string | null }
  | { marked: false; reason: 'NOT_ON_TRACKER' | 'ALL_ARRIVED' | 'ERROR'; message: string };

export function goodsInBook(args: { scan: string; shelf: string }) {
  return request<GoodsInBooking>(
    { url: '/goods-in-book', method: 'POST', data: args },
    (b) => ({
      code: b.code, title: b.title ?? null, destination: b.destination,
      amazon: Boolean(b.amazon), expected: Boolean(b.expected),
      supplier: b.supplier ?? null, ordernum: b.ordernum ?? null,
      incomingId: Number(b.incomingId), localstockId: String(b.localstockId),
      birk: (b.birk as GoodsInBirk | null) ?? null,
      amzBox: (b.amzBox as GoodsInAmzBox | null) ?? null,
    })
  );
}

// Undo one booked-in unit — deletes the shelf row and the arrival record, and puts the claimed order line back to not-arrived.
// NOT_FOUND means it was already undone, which is what a double-tapped undo looks like. `birk` names the Birk Tracker line the booking
// ticked, so that comes back off too; a `birk.undone: false` in the answer is a warning — the unit itself was still undone.
export function goodsInCancel(args: {
  incomingId: number; localstockId: string; ordernum: string | null; code: string;
  birk?: { ordernum: string; code: string } | null;
}) {
  type Undone = { undone: boolean; message?: string } | null;
  return request<{ code: string; target: string; reopened: boolean; birk: Undone }>(
    { url: '/goods-in-cancel', method: 'POST', data: args },
    (b) => ({
      code: b.code, target: b.target, reopened: Boolean(b.reopened),
      birk: (b.birk as Undone) ?? null,
    })
  );
}

// ---- Reports: ad efficiency ------------------------------------------------------------------------------------------------------
// One row per month. `pctKept` and `keptPerUnit` are the point: absolute spend is the wrong yardstick, because it screams at you for
// spending more in a growing month (correct) and reassures you in a quiet one while efficiency collapses. These two are scale-free.
export interface AdEfficiencyMonth {
  month: string;                  // 'YYYY-MM', sortable
  label: string;                  // 'Aug 26'
  units: number;
  profit: number;                 // Shopify net profit
  spend: number;                  // Google ad spend
  kept: number;                   // profit - spend
  pctKept: number | null;         // null when there was no profit to take a share of
  adCostPerUnit: number | null;   // null when nothing sold
  keptPerUnit: number | null;
  partial: boolean;               // the month in progress — ratios are violent and mean nothing yet
}
export function getAdEfficiency(months?: number) {
  return request<{ months: AdEfficiencyMonth[] }>(
    { url: '/analytics-ad-efficiency', method: 'GET', params: months ? { months } : undefined },
    (b) => ({ months: b.months || [] })
  );
}

// ---- Reports: ad daily -------------------------------------------------------------------------------------------------------
// One row per day: what Google spent, what Shopify sold. Replaced Ad Payback (2026-09-10) — its per-style rows and trailing 30-day
// columns put two time periods on one row, which is what made it unexplainable to staff.
//
// TWO RULES CARRY OVER FROM THE ROUTE HEADER AND THE UI MUST RESPECT BOTH:
//   1. A ROW'S `kept` IS ALWAYS A NUMBER, including on a no-ads day, where it equals profit — with nothing spent, we kept all of
//      it. It was briefly nulled there and that broke the column's reconciliation with its own total. The `adsRan` chip and the
//      £0.00 spend cell supply the context instead. Daily kept IS noisy (units are a small count against smooth spend), so a row's
//      kept is never coloured: colour is a verdict and only the total earns one.
//   2. `adsRan` FALSE IS NOT A FREE DAY. A deliberate pause and a day of free advertising both read £0.00 in a spend column. Read
//      the totals against `daysWithAds`, never `days`.
// The series ends at the last COMPLETE day of ad data, not today — `adDaysOld` says how far back that necessarily is.
export interface AdDailyRow {
  day: string;                    // 'YYYY-MM-DD'
  label: string;                  // 'Sun 06 Sep'
  spend: number;                  // Google cost for the day
  clicks: number;                 // beside costPerSale it separates "no traffic" from "traffic that didn't convert"
  spendOnSellers: number;         // of the day's spend, what went to styles that sold THAT DAY (same-day, returns excluded)
  spendOnNonSellers: number;      // and what did not. The two sum to `spend`
  pctOnSellers: number | null;    // share of the day's spend that reached a style which SOLD that day. Higher is better and the
                                  // owner tracks it for growth — but 100% is unreachable (~200 styles charged, 3-13 sell); the
                                  // measured ceiling to 9 Sep 2026 was 41%, median 19%. NULL when nothing was spent.
  stylesSold: number;             // charged styles that sold that day
  stylesCharged: number;          // styles that drew any cost that day
  units: number;                  // units SOLD. Returns are excluded entirely (qty > 0), not netted off — a refund lands on the
                                  // day it came back, so it would be charged to advertising that ran weeks later
  revenue: number;                // SUM(soldprice * qty). Deliberately will NOT match analytics-sales, which includes returns
  profit: number;                 // sales.profit — net of fees, packing, postage and returns, but BEFORE ad spend
  kept: number;                   // profit - spend. Equals profit on a no-ads day — see rule 1 above
  costPerSale: number | null;     // spend / units. NULL when nothing sold: undefined, not zero — a day that spent £18 for no sale
                                  // must never render as the cheapest day on the screen. Render a dash.
  adsRan: boolean;                // false = no impressions at all that day
}
export interface AdDailyTotals {
  days: number;
  daysWithAds: number;            // the honest denominator when a pause falls inside the period
  spend: number;
  clicks: number;
  spendOnSellers: number;
  spendOnNonSellers: number;
  pctOnSellers: number | null;
  units: number;
  revenue: number;
  profit: number;
  kept: number;                   // profit - spend. The verdict, at the only grain that supports one
  costPerSale: number | null;     // spend / units across the whole window
}
export interface AdDaily {
  from: string;                   // the series, inclusive
  to: string;                     // = the newest COMPLETE day of ad data
  adDaysOld: number;              // CURRENT_DATE - to. 0 = the series reaches today
  totals: AdDailyTotals;
  rows: AdDailyRow[];             // newest first
}
export function getAdDaily(days?: number) {
  return request<AdDaily>(
    { url: '/analytics-ad-daily', method: 'GET', params: days ? { days } : undefined },
    (b) => ({
      from: b.from, to: b.to, adDaysOld: Number(b.adDaysOld) || 0,
      // Every money/count field is coerced rather than passed through. pg returns numerics as STRINGS, and a field the server has
      // not shipped yet (an API running an older build than the web app — the usual state during a dev restart) arrives undefined
      // and formats as "£NaN" on screen. `|| 0` turns both into a figure that is at least readable and obviously wrong.
      totals: {
        days: Number(b.totals?.days) || 0,
        daysWithAds: Number(b.totals?.daysWithAds) || 0,
        spend: Number(b.totals?.spend) || 0,
        clicks: Number(b.totals?.clicks) || 0,
        spendOnSellers: Number(b.totals?.spendOnSellers) || 0,
        spendOnNonSellers: Number(b.totals?.spendOnNonSellers) || 0,
        pctOnSellers: b.totals?.pctOnSellers === null || b.totals?.pctOnSellers === undefined ? null : Number(b.totals.pctOnSellers),
        units: Number(b.totals?.units) || 0,
        revenue: Number(b.totals?.revenue) || 0,
        profit: Number(b.totals?.profit) || 0,
        kept: Number(b.totals?.kept) || 0,
        costPerSale: b.totals?.costPerSale === null || b.totals?.costPerSale === undefined ? null : Number(b.totals.costPerSale),
      },
      rows: (b.rows || []).map((r: Record<string, unknown>) => ({
        day: String(r.day ?? ''),
        label: String(r.label ?? ''),
        spend: Number(r.spend) || 0,
        clicks: Number(r.clicks) || 0,
        spendOnSellers: Number(r.spendOnSellers) || 0,
        spendOnNonSellers: Number(r.spendOnNonSellers) || 0,
        pctOnSellers: r.pctOnSellers === null || r.pctOnSellers === undefined ? null : Number(r.pctOnSellers),
        stylesSold: Number(r.stylesSold) || 0,
        stylesCharged: Number(r.stylesCharged) || 0,
        units: Number(r.units) || 0,
        revenue: Number(r.revenue) || 0,
        profit: Number(r.profit) || 0,
        kept: Number(r.kept) || 0,
        // null is meaningful here (nothing sold) and must survive the coercion that protects the rest of the row from NaN.
        costPerSale: r.costPerSale === null || r.costPerSale === undefined ? null : Number(r.costPerSale),
        adsRan: Boolean(r.adsRan),
      })),
    })
  );
}

// ---- Google Ads module (campaign assignment — docs/google-ads-spec.md) -----------------------------------------------------------
// The screen decides which STYLES sit in which Google Ads campaign bucket, writing skusummary.googlecampaign, which the nightly
// merchant feed ships as Google's custom_label_0. Ad performance arrives nightly from the Google Ads API
// (scripts/google-jobs.js (ads)).
//
// TWO KINDS OF NUMBER LIVE ON THIS SCREEN AND THE TYPES KEEP THEM APART:
//   OURS     units / revenue / profit — from `sales`, Shopify channel only, profit NET (after fees, postage, returns).
//   GOOGLE'S impressions / clicks / spend / conversions / convValue — as Google reported them.
// `profitAfterSpend` is the one figure that crosses the line, and it is the number the screen leads on.

// One window's figures for a style. Every field is zero rather than null when there is nothing, so the grid can sort on any column
// without null handling. `roas` is the exception — null when spend is 0, because "no spend" is not a ratio and a 0 would sort as if
// the style had performed terribly.
export interface GoogleAdsWindow {
  units: number;
  revenue: number;
  profit: number;          // OURS: net Shopify profit (sales.profit)
  impressions: number;
  clicks: number;
  spend: number;           // GOOGLE'S: cost
  conversions: number;
  convValue: number;       // GOOGLE'S attributed revenue — never tie this to `revenue`, they measure different things
  profitAfterSpend: number;
  roas: number | null;     // convValue / spend, both sides Google's
  // THE TARGET, NOT A RESULT. revenue / profit — both OURS, no Google figure in it: the revenue ROAS this style must earn before an
  // ad on it pays for itself, which is the tROAS you would set for a bucket built out of styles like it. Comparable with `roas`
  // above because both are ratios over VAT-inclusive revenue.
  //
  // NULL means profit <= 0 (or nothing sold) — no target rescues a style that loses money before a penny of ad spend, and that is a
  // different verdict from "needs 25x". A CEILING, not a point estimate: shopifyProfit.js estimates costs high on purpose.
  breakEvenRoas: number | null;
}

export interface GoogleAdsStyleRow {
  groupid: string;
  title: string | null;
  segment: string;
  season: string;          // skusummary.season — set by the owner on Back Office → Seasons
  brand: string;
  campaign: string;        // skusummary.googlecampaign — what WE say
  googleLabel: string | null;   // what GOOGLE last reported; null if never seen
  googleLabelAt: string | null; // 'YYYY-MM-DD' that label was last seen
  googleLive: boolean;     // googlestatus = 1 AND shopify = 1
  stock: number;
  // HOW MUCH OF THE SIZE RUN IS BUYABLE. The pair separates "losing money because the shelf is empty" (pause it) from "losing money
  // fully stocked" (reprice it) — identical on every other column, opposite actions.
  sizesListed: number;
  sizesInStock: number;
  price: number | null;
  rrp: number | null;
  cost: number | null;
  // Ad floor (server: utils/adFloor.js) — the price below which the style stops paying for its own Google advertising.
  // NOT per-window on purpose: it is a property of the style, fixed at 90 days, and the window switch leaves it alone. Where
  // profitAfterSpend says a style LOST money, the floor says what the price would have to be for it to stop.
  adFloor: number | null;
  adCostPerSale: number | null;
  adFloorConfidence: 'own' | 'segment' | 'none';  // 'segment' is an ESTIMATE from neighbours; render it as one
  belowAdFloor: boolean;   // price < adFloor (precomputed; false when the floor is null). Advisory — nothing enforces it.
  // The week just gone. The only window that can see a change made last week — and the noisiest, because a style selling two a
  // month reads 0 across most of them. Free of Google's conversion revision lag: nothing the grid draws comes from `conversions`
  // or `convValue`. See the route header.
  d7: GoogleAdsWindow;
  d30: GoogleAdsWindow;
  d90: GoogleAdsWindow;
  d365: GoogleAdsWindow;
  ly30: GoogleAdsWindow;   // the SAME 30 days one year ago — the winter comparison the module exists for
}

export type GoogleAdsWindowKey = 'd7' | 'd30' | 'd90' | 'd365' | 'ly30';
export interface GoogleAdsWindowMeta { from: string; to: string; label: string }

// The whole payload: every sellable style with all five windows pre-aggregated, so the window switch is a display change with no
// round-trip (same reasoning as birk-stock's LIVE/FULL).
//
// EVERY WINDOW ENDS AT `asOf`, NOT AT TODAY. asOf is the newest COMPLETE day of Google ad data — a part day is excluded, because a
// report downloaded at 14:38 contains that day only up to 14:38. Both the sales side and the ad side of every window are cut off
// there; otherwise the window would hold sales carrying no ad cost and Kept would read high by exactly that much. With the
// nightly sweep the gap is normally one day. Trust `windows.*.from` / `.to` for what was actually measured; do not
// assume a window runs to today. Full reasoning in the google-ads-styles route header.
export function getGoogleAdsStyles() {
  return request<{
    count: number;
    asOf: string;      // 'YYYY-MM-DD' — the last COMPLETE day both sales and ad spend can speak for
    daysOld: number;   // today minus asOf; 2 is normal after a same-day import, larger means the import is behind
    windows: Record<GoogleAdsWindowKey, GoogleAdsWindowMeta>;
    rows: GoogleAdsStyleRow[];
  }>(
    { url: '/google-ads-styles', method: 'GET' },
    (b) => ({
      count: b.count ?? 0,
      asOf: b.asOf,
      daysOld: b.daysOld ?? 0,
      windows: b.windows,
      rows: (b.rows as GoogleAdsStyleRow[]) || [],
    })
  );
}

// OUR bucket: a set of styles. Real money, but NO impression share — a bucket is not a campaign in Google's account.
export interface GoogleAdsBucket {
  name: string;
  archived: boolean;
  notes: string | null;
  managed: boolean;        // false = the name is on skusummary but has no row in google_campaign (usually a typo). Never hidden.
  styles: number;
  stock: number;
  units: number;
  revenue: number;
  profit: number;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  convValue: number;
  profitAfterSpend: number;   // "Kept" — the bucket's verdict. No ROAS here on purpose; see the route header.
  adTake: number | null;      // spend as a % of profit. Lower is better; >= 100 means the ads outran the profit. null when profit <= 0.
  stale: number;           // members whose last Google-reported label is not this bucket
}

// GOOGLE'S campaign: the real entity in the Ads account. Impression share and lost-IS exist ONLY here.
export interface GoogleAdsCampaign {
  campaign: string;
  days: number;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number | null;
  convValue: number | null;
  searchImpShare: number | null;   // null where Google censored it ('--', '< 10%', '> 90%')
  lostIsRank: number | null;
  lostIsBudget: number | null;     // 0.0 means NOT budget-constrained — more budget buys nothing
  censoredDays: number;
}

export function getGoogleAdsCampaigns(days?: number) {
  // `window.to` is the anchor, not today — the same one getGoogleAdsStyles reports, so the panel and the grid always cover the same
  // calendar window. `daysOld` is how far behind today that is.
  return request<{ window: { from: string; to: string; days: number; daysOld: number }; buckets: GoogleAdsBucket[]; adsCampaigns: GoogleAdsCampaign[] }>(
    { url: '/google-ads-campaigns', method: 'GET', params: days ? { days } : undefined },
    (b) => ({ window: b.window, buckets: b.buckets || [], adsCampaigns: b.adsCampaigns || [] })
  );
}

// One bucket a style has actually served under, as Google reported it, with what it cost. This is the module's evidence.
export interface GoogleAdsLabelRun {
  label: string | null;    // null = Google reported no label
  from: string;
  to: string;
  days: number;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  convValue: number;
  roas: number | null;
}
export interface GoogleAdsAssignment { from: string | null; to: string; by: string; at: string }
export interface GoogleAdsSize { size: string; qty: number }
export interface GoogleAdsDay {
  date: string;
  impressions: number; clicks: number; spend: number; conversions: number; convValue: number;
  units: number; revenue: number; profit: number;
}
export interface GoogleAdsDrillHeader {
  title: string | null;
  imagename: string | null;   // bare filename; the client builds https://images.brookfieldcomfort.com/<imagename>
  segment: string; season: string; brand: string;
  campaign: string; googleLabel: string | null; googleLive: boolean;
  stock: number; price: number | null; rrp: number | null; cost: number | null;
  // Ad floor (server: utils/adFloor.js). Fixed 90-day basis — it does NOT move with this drill's `days` window. Advisory only.
  adFloor: number | null;
  adCostPerSale: number | null;
  adFloorConfidence: 'own' | 'segment' | 'none';
  belowAdFloor: boolean;
}

export function getGoogleAdsDrill(groupid: string, days?: number) {
  return request<{
    groupid: string;
    header: GoogleAdsDrillHeader;
    sizes: GoogleAdsSize[];
    labelRuns: GoogleAdsLabelRun[];
    assignments: GoogleAdsAssignment[];
    daily: GoogleAdsDay[];
  }>(
    { url: '/google-ads-drill', method: 'GET', params: { groupid, ...(days ? { days } : {}) } },
    (b) => ({
      groupid: b.groupid, header: b.header, sizes: b.sizes || [],
      labelRuns: b.labelRuns || [], assignments: b.assignments || [], daily: b.daily || [],
    })
  );
}

// THE ONLY WRITE TO PRODUCT DATA. Sets skusummary.googlecampaign and nothing else — a style is pulled out of Google by assigning it
// `pause`, never by touching googlestatus. The whole batch is one transaction server-side.
export function googleAdsAssign(args: { groupids: string[]; campaign: string }) {
  return request<{ campaign: string; moved: number; unchanged: number; notFound: string[]; movedFrom: Record<string, number> }>(
    { url: '/google-ads-assign', method: 'POST', data: args },
    (b) => ({
      campaign: b.campaign, moved: b.moved ?? 0, unchanged: b.unchanged ?? 0,
      notFound: b.notFound || [], movedFrom: b.movedFrom || {},
    })
  );
}

// Add a name to the controlled list. Max 20 characters — that is skusummary.googlecampaign's column width, not a style choice.
export const GOOGLE_CAMPAIGN_MAX_NAME = 20;
export function googleAdsCampaignCreate(args: { name: string; notes?: string }) {
  return request<{ name: string; notes: string | null; archived: boolean }>(
    { url: '/google-ads-campaign-create', method: 'POST', data: args },
    (b) => b.campaign
  );
}

// Rename / edit notes / archive. A rename rewrites every member's googlecampaign and logs each one — to Google it IS a bucket move.
export function googleAdsCampaignUpdate(args: { name: string; newName?: string; notes?: string; archived?: boolean }) {
  return request<{ campaign: { name: string; notes: string | null; archived: boolean }; renamed: boolean; membersRewritten: number }>(
    { url: '/google-ads-campaign-update', method: 'POST', data: args },
    (b) => ({ campaign: b.campaign, renamed: Boolean(b.renamed), membersRewritten: b.membersRewritten ?? 0 })
  );
}

// PERMANENTLY REMOVE a bucket's definition. Refused only when the bucket still HOLDS styles, or is 'standard' / 'pause'. Google
// report history does NOT block it (owner, 2026-09-07): the report tables key on a text label with no foreign key, so the rows keep
// reading and the name just becomes a historical label — the state 'birk-winner' has been in since May, harmlessly.
//
// Both counts come back on success so the operator can see what the name still touches, and NEITHER is deleted:
//   logRowsKept    google_campaign_assignment_log rows naming it. That log is the only record of what a style's bucket was on a
//                  given day, and erasing the middle step would make a style that went standard -> thin -> pause look like it never
//                  moved. History is not configuration.
//   reportRowsKept rows in Google's own report tables still carrying the name. Information, never a veto.
export function googleAdsCampaignDelete(args: { name: string }) {
  return request<{ deleted: string; logRowsKept: number; reportRowsKept: number }>(
    { url: '/google-ads-campaign-delete', method: 'POST', data: args },
    (b) => ({ deleted: b.deleted, logRowsKept: b.logRowsKept ?? 0, reportRowsKept: b.reportRowsKept ?? 0 })
  );
}

// How fresh the ad data is (and where the holes are — not shown on screen). The nightly API sweep keeps the newest day at yesterday;
// older means the sweep has stopped (components/GoogleAdsFreshness.tsx). The CSV upload's client calls were removed 2026-11-15 with the
// panel; the server routes remain, unused.
export interface GoogleAdsCoverage {
  from: string; to: string; rows: number; days: number; daysOld: number | null;
  gaps: { from: string; to: string; days: number }[];
}
export function getGoogleAdsImportLast() {
  return request<{ lastRun: string | null; by: string | null; product: GoogleAdsCoverage | null; campaign: GoogleAdsCoverage | null }>(
    { url: '/google-ads-import-last', method: 'GET' },
    (b) => ({ lastRun: b.lastRun ?? null, by: b.by ?? null, product: b.product ?? null, campaign: b.campaign ?? null })
  );
}

// -------------------------------------------------------------------------------------------------------------------------------
// LOCATIONS — the warehouse from the shelf end: what is on a rack, and moving stock on and off it.
// -------------------------------------------------------------------------------------------------------------------------------

// One rack. `units` is what is on it right now, `known` says whether it is a real rack from the `location` table (false = stock is
// sitting somewhere that is not a shelf, most often the 'Ordered' marker — surfaced rather than hidden, see locations-racks.js).
export interface LocationRack {
  location: string;
  barcode: string | null;      // the rack's own printed label, 'LC-58' — what the gun scans
  pickorder: number | null;    // the walking sequence; the list is sorted by it, so scrolling is walking the aisle
  units: number;
  known: boolean;
}

export function getLocationRacks() {
  return request<{ racks: LocationRack[]; total: number }>(
    { url: '/locations-racks', method: 'GET' },
    (b) => ({ racks: (b.racks as LocationRack[]) || [], total: Number(b.total) || 0 })
  );
}

// One line of a rack: a code in one state, already collapsed server-side across however many localstock rows hold it. `ids` are those
// rows, carried so a later write adjusts exactly them.
export interface LocationStockLine {
  key: string;
  code: string;
  groupid: string | null;
  title: string | null;
  size: string;
  uksize: string | null;
  qty: number;
  state: InvLocationState;     // the same three states as the Inventory panel, from the same rules — see locations-stock.js
  ids: string[];
}

export function getLocationStock(location: string) {
  return request<{ location: string; lines: LocationStockLine[]; units: number }>(
    { url: '/locations-stock', method: 'POST', data: { location } },
    (b) => ({
      location: (b.location as string) || location,
      lines: (b.lines as LocationStockLine[]) || [],
      units: Number(b.units) || 0,
    })
  );
}

// Take everything off one rack. `units` is the count the operator was shown and is a GUARD, not data — the route refuses (CHANGED) if
// the rack no longer holds exactly that, so a shelf someone else picked from between the warning and the button is never cleared
// blind. Picked and Amazon-allocated units go too, which is why the screen must show those counts before it calls this.
export interface LocationEmptyResult {
  location: string; units: number; rows: number; codes: number; picked: number; amz: number;
  touched: RemovedRow[];       // every row cleared — restoreStock() puts the rack back
}

export function emptyLocation(location: string, units: number) {
  return request<LocationEmptyResult>(
    { url: '/locations-empty', method: 'POST', data: { location, units } },
    (b) => ({
      location: (b.location as string) || location,
      units: Number(b.units) || 0,
      rows: Number(b.rows) || 0,
      codes: Number(b.codes) || 0,
      picked: Number(b.picked) || 0,
      amz: Number(b.amz) || 0,
      touched: (b.touched as RemovedRow[]) || [],
    })
  );
}

// Undo a removal (a Remove scan, a chip's minus, an Empty rack) by reversing exactly the rows it changed, so each unit comes back with
// its own ordernum/allocated rather than as a fresh free pair. See locations-restore.js for the guards.
export function restoreStock(location: string, rows: RemovedRow[]) {
  return request<{ restored: number; skipped: number }>(
    { url: '/locations-restore', method: 'POST', data: { location, rows } },
    (b) => ({ restored: Number(b.restored) || 0, skipped: Number(b.skipped) || 0 })
  );
}

// Undo a rack just added. Recent and empty only — this takes back a mistake, it does not retire a rack.
export function undoAddLocation(location: string, barcode: string) {
  return request<{ location: string; barcode: string }>(
    { url: '/locations-add-undo', method: 'POST', data: { location, barcode } },
    (b) => ({ location: (b.location as string) || location, barcode: (b.barcode as string) || barcode })
  );
}

// Add a new rack. Only the name is sent: the LC- label and the walking order are chosen server-side (see locations-add.js), and the
// label comes back so the screen can say what to print.
export function addLocation(location: string) {
  return request<{ rack: { location: string; barcode: string; pickorder: number } }>(
    { url: '/locations-add', method: 'POST', data: { location } },
    (b) => ({ rack: b.rack as { location: string; barcode: string; pickorder: number } })
  );
}

// Resolve a scan to the one size code a stock write needs. The add box on the Locations screen takes a BARCODE, inv-adjust takes a
// code, and this is what sits between them — so an unreadable scan is caught before anything is written rather than after. Matching is
// Goods In's rule: the code exactly, or skumap.ean with the trailing 'B' stripped.
export interface LocationSku { code: string; groupid: string | null; title: string | null; size: string }

export function findLocationSku(scan: string) {
  return request<LocationSku>(
    { url: '/locations-find-sku', method: 'POST', data: { scan } },
    (b) => ({
      code: (b.code as string) || '',
      groupid: (b.groupid as string) ?? null,
      title: (b.title as string) ?? null,
      size: (b.size as string) || '',
    })
  );
}

// Move stock from one rack to another. NOT a remove plus an add: the row changes shelf and keeps `ordernum`/`allocated`, so a unit
// picked for a customer order — or allocated to Amazon — is still promised to it afterwards. `ids` is the whole cluster behind the
// line, as inv-adjust takes it. The destination must be a real rack in `location`; a stray like 'Ordered' can be moved OFF, not ONTO.
export interface LocationTransferResult {
  moved: number; code: string; from: string; to: string; fromUnits: number; toUnits: number;
  // The rows that landed at the destination because of this call. Hand them straight back — swapping from and to — to undo it exactly,
  // rather than moving back whatever happens to be sitting there under the same code with a different promise on it.
  movedIds: string[];
}

export function transferStock(args: { code: string; from: string; to: string; ids: string[]; units?: number }) {
  return request<LocationTransferResult>(
    { url: '/locations-transfer', method: 'POST', data: args },
    (b) => ({
      moved: Number(b.moved) || 0,
      code: (b.code as string) || args.code,
      from: (b.from as string) || args.from,
      to: (b.to as string) || args.to,
      fromUnits: Number(b.fromUnits) || 0,
      toUnits: Number(b.toUnits) || 0,
      movedIds: (b.movedIds as string[]) || [],
    })
  );
}

// -------------------------------------------------------------------------------------------------------------------------------
// Finance -> Month End. Close the books: upload the month's files, read the figures, download the two QuickFile import files.
//
// STATELESS (owner, 2026-09-11). Nothing is stored server-side between the two calls, so the SCREEN holds the month's state and
// sends it back to /finance-quickfile. That is why the figures make a round trip: they include what the operator typed, which only
// the screen has. The Amazon FILE makes the same round trip for a different reason — kidsvatcharged.csv is a verbatim subset of its
// rows, so it is re-read server-side rather than shipping hundreds of raw CSV rows to the browser and back.
// -------------------------------------------------------------------------------------------------------------------------------

export interface FinanceRejectedFile { filename: string; reason: string }

export interface FinanceCheck {
  key: string;
  level: 'ok' | 'warn';
  message: string;
}

// One row of the per-type breakdown behind the Amazon figures — the drill-down evidence.
export interface FinanceAmazonType {
  type: string;
  rows: number;
  net: number;
  vat: number;
  fees: number;
  other: number;
  total: number;
  excluded: boolean;
  income: boolean;
}

export interface FinanceAmazon {
  present: boolean;
  filename?: string;
  rowCount?: number;
  window?: { from: string | null; to: string | null };
  // `gross` is what customers paid, INCLUDING VAT charged on zero-rated items; `vatDeclared` excludes it. The two differ on purpose
  // — see utils/financeAmazon.js. `vatZeroRated` is the difference, shown on screen as the Kids VAT line.
  net?: number;
  vatCharged?: number;
  vatZeroRated?: number;
  vatDeclared?: number;
  gross?: number;
  fees?: number;
  reimbursements?: number;
  byType?: FinanceAmazonType[];
  zeroRated?: { rows: number; vat: number; examples: { sku: string; code: string; description: string; vat: number }[] };
  unmatched?: { sku: string; rows: number; value: number; description?: string }[];
  liquidationUnmatched?: { rows: number; vat: number };
  reconciliation?: { fileTotal: number; allocated: number; difference: number; excludedRows: number; excludedTotal: number };
  extraColumns?: string[];
  droppedColumns?: string[];
}

export interface FinancePayPal {
  present: boolean;
  filename?: string;
  fees?: number;
  count?: number;
  rowCount?: number;
  currencies?: { code: string; rows: number }[];
}

// Sign convention, and the Phase 2 API port must honour it: sales/salesVat POSITIVE, refund/refundVat NEGATIVE, fees NEGATIVE.
// Pulled live from the Shopify API by the server (Phase 2) — never typed on the screen, never sent up.
// Sign convention: sales/salesVat POSITIVE, refund/refundVat NEGATIVE, fees NEGATIVE.
// `fees` is null (not 0) when the sales pull succeeded but the FEES call failed — a different token and a different scope, so it can
// fail on its own, and a null says so where a 0 would quietly become a missing purchase line.
// VAT is derived server-side from the size's VAT flag (utils/vat.js), NOT from Shopify, which reports 0.00 tax on every line for this shop.
export interface FinanceShopify {
  present: boolean;
  source: 'api';
  // true when the screen asked the server NOT to pull (it already holds a good read of this month). The client then merges its own
  // cached block over this one — the figures never make the round trip, because the CSV alone is 128KB.
  skipped?: boolean;
  sales: number;
  salesVat: number;
  refund: number;
  refundVat: number;
  fees: number | null;
  feesError?: string | null;
  error?: string | null;
  csv?: string;
  rowCount?: number;
  orderCount?: number;
  truncated?: boolean;
  zeroRated?: { rows: number; value: number };
  unmatched?: { sku: string; rows: number; value: number }[];
  window?: { start: string; end: string };
}

// Read live from eBay's Finances API on every Calculate (utils/financeEbay.js) — GROSS sales (what buyers paid), fees as a cost.
// Same sign convention as Shopify: sales/salesVat POSITIVE, refund/refundVat NEGATIVE, fees NEGATIVE. `movement` is what the eBay
// balance moved by — tick it against the statement's closing funds less opening funds, before payouts.
export interface FinanceEbay {
  present: boolean;
  error?: string | null;
  sales: number;
  salesVat: number;
  refund: number;
  refundVat: number;
  fees: number;
  movement?: number;
  zeroRated?: number;
  feeBreakdown?: { label: string; amount: number }[];
  counts?: { sale: number; refund: number; charge: number; excluded: number; other: number };
  orders?: { orderId: string; type: string; date: string; gross: number; vat: number; fees: number; net: number; codes: string[]; status: string }[];
  mismatches?: { orderId: string; type: string; amount: number; fees: number; basis: number; collectedTax: number }[];
  other?: { type: string; date: string; amount: number; orderId: string; memo: string }[];
  unmatched?: { orderId: string; type: string; value: number; reason: string }[];
  window?: { start: string; end: string };
}

export interface FinanceManual {
  sumupSales: number;
  sumupFees: number;
  cashSales: number;
  car: number;
}

// The car mileage sheet, read for one month by /finance-car. A SUGGESTION for the Car box, never an authority: `configured` false
// (no sheet set up) and an error are both ordinary outcomes the screen absorbs, because the month still has to close by hand.
export interface FinanceCar {
  month: string;
  configured: boolean;
  total: number;
  journeys: number;
  miles: number;
  skipped: number;
  rows: { date: string; miles: number; description: string; amount: number }[];
}

export interface FinanceMonth {
  month: string;
  rejected: FinanceRejectedFile[];
  amazon: FinanceAmazon;
  paypal: FinancePayPal;
  shopify: FinanceShopify;
  ebay: FinanceEbay;
  manual: FinanceManual;
  stock: { units: number; value: number } | null;
  checks: FinanceCheck[];
}

export interface FinanceFile {
  name: string;
  csv: string;
  rows: Record<string, unknown>[];
  note?: string;
  rowCount?: number;
}

// Three minutes, and it needs them. Since Phase 2 the calculate call walks every Shopify order created in the month plus 90 days of
// refund lookback — ~540 orders for August 2026, about 28 seconds — then the balance-transactions pages on top. The shared 15s
// timeout would kill a perfectly good run halfway through.
const FINANCE_TIMEOUT = 180000;

function financeForm(files: File[], fields: Record<string, string>): FormData {
  const form = new FormData();
  files.forEach((f) => form.append('files', f));
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  return form;
}

// Stage 1: the month's figures, with the evidence behind each one. Writes nothing.
export function calculateFinanceMonth(args: {
  files: File[];
  month: string;
  manual: FinanceManual;
  /** false = skip the Shopify pull (about half a minute) and reuse what the screen already has. Default true. */
  includeShopify?: boolean;
}) {
  return request<FinanceMonth>(
    {
      url: '/finance-calculate',
      method: 'POST',
      data: financeForm(args.files, {
        month: args.month,
        manual: JSON.stringify(args.manual),
        includeShopify: args.includeShopify === false ? 'false' : 'true',
      }),
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: FINANCE_TIMEOUT,
    },
    (b) => ({
      month: b.month as string,
      rejected: (b.rejected as FinanceRejectedFile[]) || [],
      amazon: (b.amazon as FinanceAmazon) || { present: false },
      paypal: (b.paypal as FinancePayPal) || { present: false },
      shopify: b.shopify as FinanceShopify,
      ebay: (b.ebay as FinanceEbay) || { present: false, sales: 0, salesVat: 0, refund: 0, refundVat: 0, fees: 0 },
      manual: b.manual as FinanceManual,
      stock: (b.stock as { units: number; value: number } | null) ?? null,
      checks: (b.checks as FinanceCheck[]) || [],
    })
  );
}

// The mileage sheet's address, for the Finance screen's Open button (route: finance-car-sheet). No sheet read involved.
export function getFinanceCarSheet() {
  return request<{ sheetUrl: string | null }>(
    { url: '/finance-car-sheet', method: 'GET' },
    (b) => ({ sheetUrl: (b.sheetUrl as string) || null }),
  );
}

// Car mileage for the month, from the owner's Google Sheet — what the Car box is pre-filled with (route: finance-car).
// SHEET_UNAVAILABLE comes back as a normal failed envelope; the page shows it as a note and leaves the box typeable.
export function getFinanceCar(month: string) {
  return request<FinanceCar>(
    { url: '/finance-car', method: 'GET', params: { month } },
    (b) => ({
      month: b.month as string,
      configured: !!b.configured,
      total: Number(b.total) || 0,
      journeys: Number(b.journeys) || 0,
      miles: Number(b.miles) || 0,
      skipped: Number(b.skipped) || 0,
      rows: (b.rows as FinanceCar['rows']) || [],
    })
  );
}

// Stage 2: the files. Returns CSV TEXT in the envelope rather than a file body, so a failure can still be an ordinary return_code
// (docs/API-RULES.md) and the browser builds the download from something it already holds.
export function buildFinanceQuickFile(args: {
  files: File[];
  month: string;
  figures: { amazon: FinanceAmazon; shopify: FinanceShopify; ebay: FinanceEbay; paypal: FinancePayPal; manual: FinanceManual };
}) {
  return request<{ month: string; files: FinanceFile[] }>(
    {
      url: '/finance-quickfile',
      method: 'POST',
      data: financeForm(args.files, { month: args.month, figures: JSON.stringify(args.figures) }),
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: FINANCE_TIMEOUT,
    },
    (b) => ({ month: b.month as string, files: (b.files as FinanceFile[]) || [] })
  );
}

// =============================================================================================================================
// Birk Tracker — the Birkenstock ORDER BOOK (module at /birk-tracker).
//
// NOT the analytics availability gauge — that used to share this name and is now Birk Availability, at /analytics/birk-availability
// off getBirkAvailability* further up this file. This one is the season's orders line by line, out of the legacy `birktracker` table:
// what was requested, what Birkenstock has invoiced, what has physically arrived.
//
// Every date here is a DISPLAY STRING passed through verbatim from the legacy table, and the two are in different formats —
// `placed` is dd/MM/yyyy (ours), `invoice_date` is dd.MM.yyyy (Birkenstock's, off their invoice). Don't feed either to `new
// Date()`; the server's route header explains why they are not parsed anywhere. `due` is a month NAME ('MAY') or ''.
// =============================================================================================================================
export interface BirkTrackerLine {
  ordernum: string;
  code: string;
  placed: string;        // dd/MM/yyyy, or '' — display string, see above
  bksize: string;        // Birkenstock's own size label, e.g. '225/2.5'
  requested: number;
  invoiced: number;
  arrived: number;
  invoice_date: string;  // dd.MM.yyyy, or '' — display string, see above
  invoice_num: string;
  due: string;           // month name ('MAY') or '' — the window quoted, not a date
  ean: string;
  cost: number | null;   // null when the legacy varchar column holds junk or is blank
  rrp: number | null;
  complete: boolean;     // requested > 0 && arrived >= requested — the legacy screen's green row
}
export interface BirkTrackerLinesData {
  total: number;
  truncated: boolean;
  ordernums: string[];
  invoices: string[];
  totals: { requested: number; invoiced: number; arrived: number };
  rows: BirkTrackerLine[];
}

// No filter arguments on purpose: the whole book comes over once and the screen filters it in the browser. See the route header —
// the rails are a click and the Find box types a letter at a time, and neither should cost a round trip.
export function getBirkTrackerLines() {
  return request<BirkTrackerLinesData>(
    { url: '/birk-tracker-lines', method: 'GET' },
    (b) => ({
      total: Number(b.total) || 0,
      truncated: Boolean(b.truncated),
      ordernums: (b.ordernums as string[]) || [],
      invoices: (b.invoices as string[]) || [],
      totals: (b.totals as BirkTrackerLinesData['totals']) || { requested: 0, invoiced: 0, arrived: 0 },
      rows: (b.rows as BirkTrackerLine[]) || [],
    })
  );
}

// THE WRITE. Keys what an invoice says and what turned up, for a batch of lines — one transaction server-side. `invoice_num` /
// `invoice_date` are stamped across EVERY row in the batch, because that is the job: one invoice, many sizes.
//
// `over` is the point of the invoiced column, not an error: it lists lines Birkenstock has billed (or delivered) above what we
// ordered. The save still went through — you have to be able to key what the invoice actually says in order to argue with it.
// `missing` lists lines that no longer exist; the legacy PowerBuilder screen writes this table too and may have deleted them.
export interface BirkTrackerSaveRow { ordernum: string; code: string; invoiced: number; arrived: number }
export interface BirkTrackerOver { code: string; requested: number; invoiced: number; arrived: number }
export interface BirkTrackerSaveResult { saved: number; missing: string[]; over: BirkTrackerOver[] }

export function saveBirkTrackerLines(args: { rows: BirkTrackerSaveRow[]; invoice_num?: string; invoice_date?: string }) {
  return request<BirkTrackerSaveResult>(
    { url: '/birk-tracker-save', method: 'POST', data: args },
    (b) => ({ saved: Number(b.saved) || 0, missing: (b.missing as string[]) || [], over: (b.over as BirkTrackerOver[]) || [] })
  );
}

// The legacy "Delete Green" — but it no longer deletes (2026-09-16). The rows MOVE to an archive table and can be put back with
// restoreBirkTrackerLines below; `batch_id` identifies this one press, which is what an undo is addressed by.
//
// `expected` is a guard, not bookkeeping: the server refuses the write if its own count differs from what the screen is showing,
// which is how a stale screen is stopped from taking rows nobody looked at. It is kept even now there is an undo — the rows an
// operator never saw go are exactly the ones they will not think to restore. A mismatch comes back as return_code 'CHANGED' (a
// normal outcome — reload and ask again), so the caller must branch on it.
export function clearBirkTrackerArrived(args: { scope: 'all' | 'order' | 'invoice'; value?: string; expected: number }) {
  return request<{ deleted: number; batch_id: string }>(
    { url: '/birk-tracker-clear-arrived', method: 'POST', data: args },
    (b) => ({ deleted: Number(b.deleted) || 0, batch_id: String(b.batch_id || '') })
  );
}

// =============================================================================================================================
// Birk Tracker — THE ARCHIVE. What "Archive arrived" has taken off the book, and the way back.
//
// GROUPED BY BATCH because one press is one act: the question asked is "what did that press take?", not "where is this line?".
// Each batch carries who pressed it, when, and the scope they had filtered to at the time.
//
// `restorable` IS THE IMPORTANT FIELD. The book is keyed on (ordernum, code) and the archive is not, so a style cleared this season
// and ordered again next season has its pair back in use — that line cannot go back without overwriting a live order line, which the
// server refuses to do. Offer the button only where this is true; the batch's own `restorable` count is how many of its lines can go.
// =============================================================================================================================
export interface BirkArchiveLine {
  id: number;            // archive row id — what a per-line restore is addressed by
  ordernum: string;
  code: string;
  placed: string;        // dd/MM/yyyy, or '' — display string, same as the book
  bksize: string;
  requested: number;
  invoiced: number;
  arrived: number;
  invoice_date: string;  // dd.MM.yyyy, or ''
  invoice_num: string;
  due: string;
  ean: string;
  cost: number | null;
  rrp: number | null;
  restorable: boolean;   // false when the pair is live in the book again — see above
}
export interface BirkArchiveBatch {
  batch_id: string;
  archived_at: string | null;  // ISO timestamp — a real timestamptz, unlike every other date in this module
  archived_by: string;
  scope: string;               // as the operator saw it: 'all', or 'order 0001927328'
  lines: number;
  pairs: number;
  restorable: number;
  rows: BirkArchiveLine[];
}
export interface BirkTrackerArchiveData { total: number; truncated: boolean; batches: BirkArchiveBatch[] }

export function getBirkTrackerArchive() {
  return request<BirkTrackerArchiveData>(
    { url: '/birk-tracker-archive', method: 'GET' },
    (b) => ({
      total: Number(b.total) || 0,
      truncated: Boolean(b.truncated),
      batches: (b.batches as BirkArchiveBatch[]) || [],
    })
  );
}

// THE UNDO. `batch` puts a whole press back (the common case — wrong button, wrong filter); `lines` puts back specific archive ids
// (the press was right, but one line turns out to be short after all).
//
// `skipped` is a normal outcome, not a failure: those lines' pairs are live in the book again, so the archive row was KEPT rather
// than overwriting somebody's current order. `expected` counts only the RESTORABLE lines in scope — the number on the button.
export interface BirkRestoreSkip { ordernum: string; code: string }
export interface BirkRestoreResult { restored: number; skipped: BirkRestoreSkip[] }

export function restoreBirkTrackerLines(
  args: { scope: 'batch'; batch_id: string; expected: number } | { scope: 'lines'; ids: number[]; expected: number }
) {
  return request<BirkRestoreResult>(
    { url: '/birk-tracker-restore', method: 'POST', data: args },
    (b) => ({ restored: Number(b.restored) || 0, skipped: (b.skipped as BirkRestoreSkip[]) || [] })
  );
}

// =============================================================================================================================
// Birk Tracker — LOAD INVOICE. A port of the live Python tool (C:\projects\birk-tracker\birk-tracker.py); see utils/birkInvoice.js
// on the server for why the parse rules must stay in step with it.
//
// TWO STEPS ON PURPOSE. The Python asks its questions at a terminal prompt and a web request cannot block, so preview returns the
// WHOLE plan read-only, the screen asks everything at once, and commit applies the answers. Nothing is written until commit.
// =============================================================================================================================
export interface BirkInvoiceRow {
  code: string; ordernum: string; bksize: string;
  requested: number | null; invoiced: number | null; invoicedate: string; invoicenum: string;
}

// One invoice line, matched against the order book. `kind` is what the screen has to ask, if anything:
//   update            one row matched — just add the quantity. No question.
//   already_invoiced  that row already carries THIS invoice number; almost always the same PDF loaded twice. Skipped by default.
//   ambiguous         several rows matched — the operator picks one. Never guessed.
//   missing           no row matched — accept the suggested code, type another, or skip the line.
export interface BirkInvoiceEntry {
  kind: 'update' | 'already_invoiced' | 'ambiguous' | 'missing';
  article: string;
  ordernum: string;
  size: string;          // Birkenstock's own label, e.g. "240/4.5"
  eu: string;            // the EU size it maps to, e.g. "37" — '' if the label is not in the map
  qty: number;
  row?: BirkInvoiceRow;
  candidates: BirkInvoiceRow[];
  suggested_code?: string;
}

export interface BirkInvoicePreview {
  invoice: { invoice_number: string; invoice_date: string; order_number: string; total_invoiced: number | null };
  parsed_pairs: number;
  // False when the lines read do not add up to the invoice's own "Sum of pos." total — the parse missed something, and the operator
  // needs to see that before applying it.
  totals_agree: boolean;
  entries: BirkInvoiceEntry[];
}

export function previewBirkInvoice(file: File) {
  const form = new FormData();
  form.append('file', file);
  return request<BirkInvoicePreview>(
    { url: '/birk-invoice-preview', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 },
    (b) => ({
      invoice: b.invoice as BirkInvoicePreview['invoice'],
      parsed_pairs: Number(b.parsed_pairs) || 0,
      totals_agree: Boolean(b.totals_agree),
      entries: (b.entries as BirkInvoiceEntry[]) || [],
    })
  );
}

// The RESOLVED plan — the operator's answers, not the PDF. The server does not re-parse, so what lands is exactly what was approved.
export interface BirkInvoiceAction { op: 'update' | 'insert'; code: string; ordernum: string; qty: number; size?: string }

export function commitBirkInvoice(args: { invoice_num: string; invoice_date: string; actions: BirkInvoiceAction[] }) {
  return request<{ updated: number; inserted: number; pairs: number; missing: string[] }>(
    { url: '/birk-invoice-commit', method: 'POST', data: args },
    (b) => ({
      updated: Number(b.updated) || 0,
      inserted: Number(b.inserted) || 0,
      pairs: Number(b.pairs) || 0,
      missing: (b.missing as string[]) || [],
    })
  );
}

// =============================================================================================================================
// Birk Tracker — LOAD ORDER. The Birkenstock portal's order export (.xlsx) into the book; the port of the PowerBuilder "Bulk
// Upload". Same two steps as Load invoice: preview is read-only, commit applies the lines the operator approved. The transforms
// (code, bksize, due month) are server-side in utils/birkOrder.js.
// =============================================================================================================================

// How the style part of the codes was decided — see utils/birkOrder.js. 'rule' and 'guess' mean the style is new to the system,
// so the screen offers it for correction before loading.
export type BirkOrderStyleSource = 'skumap' | 'book' | 'rule' | 'guess';

export interface BirkOrderLine {
  code: string;
  size: string;             // EU size, the code's suffix
  bksize: string;           // Birkenstock's mm/UK label — '' when the size is off the table
  requested: number;        // the CONFIRMED quantity
  cost: string | null;      // 2dp strings, as the book stores them
  rrp: string | null;
  due: string;              // JAN..DEC
  placedate: string;        // dd/MM/yyyy
  ean: string;
  in_skumap: boolean;
  // new: not in the book — inserted. changed: in the book with different order fields — restated. same: nothing to do.
  kind: 'new' | 'changed' | 'same';
  existing?: {
    placedate: string; bksize: string; requested: number | null; cost: string; rrp: string; due: string; ean: string;
    invoiced: number; arrived: number;
  };
}

export interface BirkOrderStyle {
  ordernum: string;
  article: string;
  material: string;
  colour: string;
  width: string;
  style: string;
  style_source: BirkOrderStyleSource;
  cost: string | null;
  rrp: string | null;
  currency: string;
  due: string;
  placedate: string;
  lines: BirkOrderLine[];
}

export interface BirkOrderPreview {
  orders: string[];
  lines_read: number;
  skipped_unconfirmed: number;
  pairs: number;
  currencies: string[];
  styles: BirkOrderStyle[];
  // Book rows for these orders the file does not mention. Reported only — nothing deletes them.
  not_in_file: { ordernum: string; code: string; requested: number | null; invoiced: number; arrived: number }[];
}

export function previewBirkOrder(file: File) {
  const form = new FormData();
  form.append('file', file);
  return request<BirkOrderPreview>(
    { url: '/birk-order-preview', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 },
    (b) => ({
      orders: (b.orders as string[]) || [],
      lines_read: Number(b.lines_read) || 0,
      skipped_unconfirmed: Number(b.skipped_unconfirmed) || 0,
      pairs: Number(b.pairs) || 0,
      currencies: (b.currencies as string[]) || [],
      styles: (b.styles as BirkOrderStyle[]) || [],
      not_in_file: (b.not_in_file as BirkOrderPreview['not_in_file']) || [],
    })
  );
}

export interface BirkOrderCommitLine {
  op: 'insert' | 'update';
  ordernum: string; code: string; placedate: string; bksize: string; requested: number;
  cost: string | null; rrp: string | null; due: string; ean: string;
}

export function commitBirkOrder(args: { lines: BirkOrderCommitLine[] }) {
  return request<{ inserted: number; updated: number; pairs: number; conflicts: string[]; missing: string[] }>(
    { url: '/birk-order-commit', method: 'POST', data: args },
    (b) => ({
      inserted: Number(b.inserted) || 0,
      updated: Number(b.updated) || 0,
      pairs: Number(b.pairs) || 0,
      conflicts: (b.conflicts as string[]) || [],
      missing: (b.missing as string[]) || [],
    })
  );
}

// ---- Reports: Winners screen (portfolio) -----------------------------------------------------------------------------------------
// The business as a portfolio of earning assets. The screen reads the STORED status tags (GET /portfolio-status, below); the
// live winner count (GET /portfolio-winners), its trend and the Contenders model were removed 2026-09-25, so every "winners"
// number is the tag.

// PORTFOLIO STATUS — the STORED tag on every style (skusummary.portfolio_status), set by "Update now" and read by everything else.
// Rules, in order, first match wins: WINNERS (> £1,500 revenue net of returns in 12m) → STEADY (sold in 3m) → NEW (created < 90 days)
// → LOSERS. No season anywhere, and no HARVEST — both retired 2026-09-26 (see bcweb-server/utils/portfolioStatus.js for why).
export const PORTFOLIO_STATUSES = ['WINNERS', 'STEADY', 'NEW', 'LOSERS'] as const;
export type PortfolioStatusName = (typeof PORTFOLIO_STATUSES)[number];

// A style's LEAD CHANNEL (2026-09-25, stamped at Update beside its status): which channel's pricing lists it sits on. BOTH = mixed
// seller, or unsold but listed on Amazon — it is on both. See bcweb-server/utils/portfolioStatus.js (LEAD_SHARE).
export type PortfolioChannel = 'SHP' | 'AMZ' | 'BOTH';
// The two channels a Winners-screen view can be narrowed to. Counts per channel = its own styles + BOTH, so they can overlap.
export type PortfolioChannelKey = 'SHP' | 'AMZ';

export interface PortfolioStatusCount {
  status: PortfolioStatusName;
  count: number;
  pct: number | null;             // of `total`, one decimal. null only on an empty catalogue
  channels: Record<PortfolioChannelKey, number>;   // on each channel's lists — may sum to more than count (BOTH styles)
}

export interface PortfolioStatusSummary {
  total: number;                  // every style in skusummary
  updatedAt: string | null;       // 'YYYY-MM-DD HH:MM' London time of the last Update; null = never run
  addedSince: number;             // created since that Update — tagged NEW, not yet assessed
  untagged: number;               // no tag at all (pre-column rows no Update has reached)
  statuses: PortfolioStatusCount[]; // always all five, in rule order
  channelTotals: Record<PortfolioChannelKey, number>; // styles on each channel's lists — a channel view's denominator
}

function mapStatusSummary(s: Record<string, unknown> | undefined): PortfolioStatusSummary {
  const rows = (s?.statuses as Record<string, unknown>[]) || [];
  return {
    total: Number(s?.total) || 0,
    updatedAt: (s?.updated_at as string | null) ?? null,
    addedSince: Number(s?.added_since) || 0,
    untagged: Number(s?.untagged) || 0,
    // Built from the fixed list, not from whatever arrived, so the screen always draws five cards in rule order.
    statuses: PORTFOLIO_STATUSES.map((status) => {
      const r = rows.find((x) => x.status === status);
      return {
        status,
        count: Number(r?.count) || 0,
        pct: r?.pct === null || r?.pct === undefined ? null : Number(r.pct),
        channels: {
          SHP: Number((r?.channels as Record<string, unknown> | undefined)?.SHP) || 0,
          AMZ: Number((r?.channels as Record<string, unknown> | undefined)?.AMZ) || 0,
        },
      };
    }),
    channelTotals: {
      SHP: Number((s?.channel_totals as Record<string, unknown> | undefined)?.SHP) || 0,
      AMZ: Number((s?.channel_totals as Record<string, unknown> | undefined)?.AMZ) || 0,
    },
  };
}

// A tagged winner with the revenue/units STAMPED at the last Update — what the screen's bar dial filters and its brand list
// groups. Also the rows a winners list / "reprice these" jump will use.
export interface TaggedWinner {
  groupid: string;
  title: string | null;
  brand: string | null;
  revenue12m: number;
  units12m: number;
  channel: PortfolioChannel;
}

// GET /portfolio-status — the Status tab's winners-by-brand and Reports → New's strip. Stored data only, nothing live.
export function getPortfolioStatus() {
  return request<{
    status: PortfolioStatusSummary;
    bars: number[];               // the dial; bars[0] is the tag's own bar (£1,500)
    winners: TaggedWinner[];      // stamped revenue descending
  }>(
    { url: '/portfolio-status', method: 'GET' },
    (b) => ({
      status: mapStatusSummary(b.status as Record<string, unknown> | undefined),
      bars: ((b.bars as unknown[]) || []).map(Number).filter((n) => n > 0),
      winners: ((b.winners as Record<string, unknown>[]) || []).map((w) => ({
        groupid: String(w.groupid),
        title: (w.title as string | null) ?? null,
        brand: (w.brand as string | null) ?? null,
        revenue12m: Number(w.revenue_12m) || 0,
        units12m: Number(w.units_12m) || 0,
        channel: (w.channel === 'SHP' || w.channel === 'AMZ' ? w.channel : 'BOTH') as PortfolioChannel,
      })),
    })
  );
}

// "Update now" — the deliberate act: re-tags every style's portfolio status (skusummary.portfolio_status). Callers re-read the
// screens afterwards, so nothing from the response is mapped. (The name is historic — it no longer records a trend point.)
// Also tops up the Shopify Payments fees for Reports → Revenue; `feesError` is set when that part failed (the re-tag still succeeded).
export function updatePortfolioSnapshot() {
  return request<{ feesError: string | null }>(
    { url: '/portfolio-snapshot-update', method: 'POST' },
    (b) => ({ feesError: b.fees && b.fees.ok === false ? String(b.fees.error || 'failed') : null })
  );
}

// ---- Back Office: Seasons -----------------------------------------------------------------------------------------------------------
// Every style's season beside its year of monthly sales, and a bulk setter. Season no longer affects the portfolio status (2026-09-26);
// it feeds Inventory's WINTER / SUMMER commands and the Google Ads season filter. The same screen manages "Can't get it".
export type SeasonName = 'Summer' | 'Winter' | 'Any';

export interface SeasonRow {
  groupid: string;
  title: string | null;
  brand: string | null;
  season: SeasonName;
  status: PortfolioStatusName | null;
  months: number[];                 // 12 values, JANUARY first — units sold in that calendar month over the window
  months_sold: number;
  off_sold: number | null;          // off-season months with a sale (null on Any)
  off_total: number | null;         // off-season months there are: 7 for Summer, 5 for Winter (null on Any)
  revenue_12m: number;
  units_12m: number;
  rev_summer: number;               // the same revenue, sold in April–August (whatever the style's season)
  rev_winter: number;               // sold in September–March
  in_stock: boolean;                // any sellable size now
  added_12m: boolean;               // record created in the last 12 months
  suggested: boolean;
  suggested_season: SeasonName | null;
  // "Can't get it" (utils/noSupply.js — marks are per size) — a separate fact from the season, listed on this screen's Can't get tab.
  // no_supply = marked WHOLE (every size marked now); no_supply_sizes = how many sizes are marked now; since/by outlive the park.
  // Dates 'YYYY-MM-DD' (London).
  no_supply: boolean;
  no_supply_sizes: number;
  no_supply_since: string | null;
  no_supply_until: string | null;
  no_supply_by: string | null;
}

export interface SeasonsData {
  window: { from: string; to: string } | null;   // 'YYYY-MM' first and last month of the window
  last_change: { at: string; who: string } | null;
  rows: SeasonRow[];
}

export function getProductSeasons() {
  return request<SeasonsData>(
    { url: '/product-seasons', method: 'GET' },
    (b) => ({ window: b.window || null, last_change: b.last_change || null, rows: b.rows || [] })
  );
}

export function setProductSeasons(groupids: string[], season: SeasonName) {
  return request<{ changed: string[]; unchanged: number }>(
    { url: '/product-season-bulk', method: 'POST', data: { groupids, season } },
    (b) => ({ changed: b.changed || [], unchanged: Number(b.unchanged) || 0 })
  );
}

// ---- Shop Sale (/shop-sale) -----------------------------------------------------------------------------------------------------
// Record an item sold in the shop (CM3). See routes/shop-sale-list.js and routes/shop-sale-record.js.

// One size of a style, with its free units by shelf. Any size can be sold; with none free the sale moves no stock. When `lines` has
// more than one shelf the screen asks which one the pair came off, so the right shelf's count drops.
export interface ShopSaleSize { code: string; size: string; free: number; lines: { location: string; units: number }[] }

export interface ShopSaleStyle {
  groupid: string;
  title: string | null;
  brand: string | null;
  imagename: string | null;
  rrp: number | null;     // the shop price default — the shop charges RRP
  price: number | null;   // the WEBSITE price, shown for reference only
  codes: string;          // every size code, space-joined, for the search box
  sizes: ShopSaleSize[];
}

export function getShopSaleList() {
  return request<{ styles: ShopSaleStyle[] }>(
    { url: '/shop-sale-list', method: 'GET' },
    (b) => ({ styles: b.styles || [] })
  );
}

export type ShopPaytype = 'card' | 'cash';

// One basket line. Send `code` for a product (one free unit comes off the count if there is one — from `location` when the size is on
// more than one shelf) or `description` for a misc item (groupid 'misc', no stock move). noStock = book it with no stock move even though
// the system shows some (the pair was already taken off its shelf by hand). price = what was paid for THIS item.
export interface ShopSaleItem { code?: string; location?: string; noStock?: boolean; description?: string; price: number }

export interface ShopSaleBasket {
  ordernum: string;   // the basket's number — every line's sales.ordernum
  paytype: string;
  total: number;
  solddate: string;
  ordertime: string;
  lines: { id: number; code: string; price: number; takenFrom: string | null }[];   // takenFrom null = no stock move
}

// WRITE — books ONE shop sale (CM3): every item in one transaction, all or nothing, one payment. NO_STOCK / NOT_FOUND = nothing was
// recorded; the message names the item.
export function recordShopSale(args: { items: ShopSaleItem[]; paytype: ShopPaytype }) {
  return request<{ basket: ShopSaleBasket }>(
    { url: '/shop-sale-record', method: 'POST', data: args },
    (b) => ({ basket: b.basket })
  );
}

/*
Usage telemetry — record that the signed-in operator opened a screen. Written by AppShell on every page (see the note there).

DELIBERATELY NOT AN ApiResult. Every other function here returns the envelope so a page can decide what to show; this one has no
caller that could act on a failure and no UI to put one in, so it resolves void and swallows everything. The server is built the same
way round — it returns SUCCESS even when it stored nothing — so there would be nothing to branch on even if a caller wanted to.
The path is sent RAW: normalising it (and dropping the query string) is the server's job, in utils/screenPath.js.
*/
export async function logScreenView(path: string): Promise<void> {
  try {
    await api.post('/screen-view', { path });
  } catch {
    // Usage bookkeeping must never be able to make a working page look broken.
  }
}

// --- Prospects (2026-10-21) — the shared notepad of possible NEW products found on Amazon. One line = one style; checks are rank /
// price / sellers typed by hand (size optional — rank differs by size); notes are a thread. A decided line is ARCHIVED as Ordered /
// Dropped and kept 6 months (2026-10-26); a delete is a real delete, for a line added by mistake.
export type ProspectRating = 'diamond' | 'good' | 'sketchy';
export type ProspectOutcome = 'ordered' | 'dropped';
export interface ProspectCheck {
  id: number; size: string | null; asin: string | null; rank: string | null; price: string | null; sellers: string | null;   // free text, as typed
  checked_by: string; checked_at: string;
}
export interface ProspectNote { id: number; body: string; created_by: string; created_at: string }
export interface Prospect {
  id: number; name: string; asin: string | null; rating: ProspectRating | null; owner: string;
  rrp: string | null;                 // typed by hand, free text — to guess the profit
  cost: string | null;                // typed by hand, free text — what it would cost us
  // RETURN ON COST (2026-10-27): a pair's keep on Amazon at the latest check's price (THE Amazon formula), over the cost. null unless
  // both a price and a cost read as numbers.
  return_on_cost: { price: number; cost: number; profit: number; on_cost_pct: number } | null;
  created_at: string; updated_at: string | null;
  updated_by: string | null;          // who last edited the line (2026-10-28); NULL = never edited
  archived_at: string | null;         // set = in the Archive
  archived_by: string | null;
  outcome: ProspectOutcome | null;
  have: { groupid: string } | null;   // one of our Amazon listings carries an ASIN on this line
  checks: ProspectCheck[];            // oldest first
  notes: ProspectNote[];              // oldest first
  // The supplier's stock list matched by the line's name (2026-11-27) — Rieker-group codes only; null = no match. Read live.
  supplier: { colour_sure: boolean; styles: SupplierStyle[] } | null;
}
export function getProspects() {
  return request<Prospect[]>({ url: '/prospect-list', method: 'GET' }, (b) => b.rows || []);
}
// Duplicate check for an ASIN, asked as soon as a link is pasted: listed = already a line on Prospects (or in its Archive — then with
// the outcome and the archive comment); have = one of our Amazon listings.
export interface ProspectAsinCheck {
  listed: {
    id: number; name: string; owner: string;
    archived_at: string | null; archived_by: string | null; outcome: ProspectOutcome | null; last_note: string | null;
  } | null;
  have: { groupid: string } | null;
}
export function checkProspectAsin(asin: string, exclude?: number) {
  return request<ProspectAsinCheck>(
    { url: '/prospect-asin-check', method: 'GET', params: { asin, ...(exclude ? { exclude } : {}) } },
    (b) => ({ listed: b.listed ?? null, have: b.have ?? null })
  );
}
// amazon = an ASIN or any Amazon product URL ('' clears it). ALREADY_LISTED = that ASIN is on another line (the message names it).
// check = the first check, on add only (saved in the same transaction).
export function saveProspect(args: {
  id?: number; name: string; amazon: string; rating: ProspectRating | null;
  comment?: string;   // the first comment, add only
  rrp?: string;       // omit = leave it as it is
  cost?: string;      // omit = leave it as it is
  check?: { size: string; rank: string; price: string; sellers: string };
}) {
  return request<{ id: number }>({ url: '/prospect-save', method: 'POST', data: args }, (b) => ({ id: b.id }));
}
export function addProspectCheck(args: { prospect_id: number; size: string; amazon: string; rank: string; price: string; sellers: string }) {
  return request<{ id: number }>({ url: '/prospect-check-add', method: 'POST', data: args }, (b) => ({ id: b.id }));
}
// CHECK ON AMAZON (2026-11-27): the line's listing read from Amazon (Fashion rank, Buy Box, sellers, size) and saved as a check by the
// server — the button instead of typing. NO_ASIN = the line has no Amazon link; EMPTY = Amazon showed nothing, nothing saved.
export function checkProspectOnAmazon(prospect_id: number) {
  return request<{ id: number }>({ url: '/prospect-check-amazon', method: 'POST', data: { prospect_id } }, (b) => ({ id: b.id }));
}
export function addProspectNote(prospect_id: number, body: string) {
  return request<{ id: number }>({ url: '/prospect-note-add', method: 'POST', data: { prospect_id, body } }, (b) => ({ id: b.id }));
}
export function deleteProspectItem(kind: 'prospect' | 'check' | 'note', id: number) {
  return request<null>({ url: '/prospect-delete', method: 'POST', data: { kind, id } }, () => null);
}
// Into the Archive with an outcome; the reason (optional) goes in as the line's last comment, after the outcome.
export function archiveProspect(id: number, outcome: ProspectOutcome, reason: string) {
  return request<null>({ url: '/prospect-archive', method: 'POST', data: { id, outcome, reason } }, () => null);
}
export function reopenProspect(id: number) {
  return request<null>({ url: '/prospect-reopen', method: 'POST', data: { id } }, () => null);
}
// SEARCH AMAZON (2026-11-27) — one search page (20 sizes) from Amazon's own API: rank, Buy Box, sellers, our two duplicate checks and
// the supplier's stock list match. Rules in bcweb-server/routes/prospect-amazon-search.js (no reviews, no RRP — Amazon gives neither).
export type SupplierLevel = 'limited' | 'substantial';
export interface SupplierStyle {
  supplier: string; style: string; season: string | null; cost: number | null;
  sizes: Record<string, SupplierLevel>;   // only sizes in stock
  list_date: string;                      // YYYY-MM-DD printed on the list
}
export interface AmazonSearchItem {
  asin: string; parent: string | null; title: string; brand: string | null; size: string | null; colour: string | null;
  image: string | null;                                      // Amazon's MAIN photo (~500 px), for the row's thumbnail
  rank: { category: string; rank: number } | null;          // its own category ("Women's Boots")
  group_rank: { category: string; rank: number } | null;    // the broad group ("Fashion")
  buybox: number | null; lowest: number | null;
  fba: number | null; fbm: number | null;                    // null = offers not read
  amazon: boolean | null; amazon_buybox: boolean | null;     // Amazon itself sells the size / holds its Buy Box; null = not read
  have: string | null;                                       // ours already — the amzfeed groupid
  listed: { id: number; name: string; archived: boolean } | null;
  supplier: { colour_sure: boolean; styles: SupplierStyle[] } | null;
  // What a pair keeps on Amazon at this size's price with the list's cost (THE Amazon formula) — one-style matches only.
  return_on_cost: { price: number; cost: number; profit: number; on_cost_pct: number } | null;
}
export interface AmazonSearchPage {
  total: number; next_token: string | null; offers_error: string | null;
  hidden: number;   // sizes the server left out — Rieker / Remonte surely not on the Rieker list
  supplier_lists: Record<string, string>;
  items: AmazonSearchItem[];
}
// RIEKER LIST (2026-11-27) — every supplier style we can get and don't stock, with how it sells on Amazon as the last scan found it
// (bcweb-server/routes/supplier-prospects.js). Read only; the scan runs after "load the Rieker list", never from the screen.
export interface SupplierProspect {
  style: string; season: string | null; cost: number | null; sizes: Record<string, SupplierLevel>;
  rrp_est: number | null;   // ESTIMATED RRP from the cost (Rieker × 2.34), whole pounds — until we buy it and set the real one
  asin: string | null; title: string | null; size: string | null;
  rank: number | null; rank_category: string | null;
  buybox: number | null; lowest: number | null; fba: number | null; fbm: number | null;
  return_on_cost: { price: number; cost: number; profit: number; on_cost_pct: number } | null;
  listed: { id: number; archived: boolean } | null;
  scanned: boolean;   // false = added by a newer load, not yet looked up on Amazon
}
export interface SupplierProspects { list_date: string | null; scanned_at: string | null; rows: SupplierProspect[] }
// --- Rieker stock (owner, 2026-12-08): Products & stock's Update — the list PDF in, Can't get set, then Amazon ranks, in the background.
// Server: utils/supplierStockUpdate.js (POST /supplier-stock-update, GET /supplier-stock-update-status).
export interface SupplierStockJob {
  id: number; supplier: string; by: string; fileName: string | null; startedAt: string; finishedAt: string | null;
  state: 'running' | 'done' | 'failed'; step: string; progress: { done: number; total: number } | null;
  log: { at: string; text: string }[]; message: string | null;
  list: { listDate: string; styles: number; inStock: number; sizes: number; noCost: number; liveSizes: number; marked: number; released: number } | null;
  scan: { styles: number; codes: number; found: number; ranked: number; failed: number } | null;
}
export interface SupplierStockStored { list_date: string | null; styles: number; scanned_at: string | null; scanned_list_date: string | null; ranked: number }
export function getSupplierStockUpdate(supplier = 'rieker') {
  return request<{ job: SupplierStockJob | null; stored: SupplierStockStored }>(
    { url: '/supplier-stock-update-status', method: 'GET', params: { supplier } },
    (b) => ({ job: b.job ?? null, stored: b.stored })
  );
}
export function startSupplierStockUpdate(file: File, supplier = 'rieker') {
  const form = new FormData();
  form.append('supplier', supplier);
  form.append('pdf', file);
  return request<{ job: SupplierStockJob }>(
    // ~50MB PDF: 10 minutes so a slow shop upload isn't cut off (the run itself is in the background).
    { url: '/supplier-stock-update', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 600000 },
    (b) => ({ job: b.job })
  );
}

export function getSupplierProspects(supplier = 'rieker') {
  return request<SupplierProspects>(
    { url: '/supplier-prospects', method: 'GET', params: { supplier } },
    (b) => ({ list_date: b.list_date ?? null, scanned_at: b.scanned_at ?? null, rows: b.rows || [] })
  );
}
export function searchAmazonProspects(q: string, next_token?: string) {
  return request<AmazonSearchPage>(
    { url: '/prospect-amazon-search', method: 'GET', params: { q, ...(next_token ? { next_token } : {}) } },
    (b) => ({ total: b.total, next_token: b.next_token ?? null, offers_error: b.offers_error ?? null, hidden: Number(b.hidden) || 0, supplier_lists: b.supplier_lists || {}, items: b.items || [] })
  );
}

// ---- New SKUs (GET /process-overview) — Daily's New stuff / Prospects counts and New Additions' list (the same SKUs, 2026-11-05).
// Rules in bcweb-server/utils/processMap.js. (The Today screen they were built for was removed 2026-10-26; the route kept its name.) ----
export type ProcessChannel = 'AMZ' | 'SHP' | 'CM3' | 'EBY';
export interface ProcessSizeChannel {
  net: number;               // units NET of returns since the SKU's first Goods In arrival
  sold: number;              // positive units
}
export interface ProcessSizeRow {
  code: string; groupid: string; title: string | null; brand: string | null; size: string;
  firstIn: string;               // the day it CAME IN AT 0 STOCK (YYYY-MM-DD) — server utils/newSince.js
  ageDays: number;               // days since then (London date)
  daysLeft: number;              // 90 − ageDays: days before it leaves the list (sold or not)
  localStock: number; fbaStock: number;
  amzLive: number;   // sellable at FBA now (amzfeed.amzlive) — fbaStock also counts Amazon-bound local pairs
  amzTotal: number;  // amzfeed.amztotal — live + on its way / reserved at Amazon (0 = nothing at Amazon: not sent)
  amzInbound: number; // units still on their way IN to Amazon (size history) — > 0 "On its way to Amazon", else "At Amazon — processing"
  bought: number;                // pairs booked in on Goods In since it came in at 0
  onAmz: boolean;                // the size has an amzfeed listing (FBA, 0-stock ones too)
  // PRICE DUE — the pricing screens' own Due. Amazon per SIZE; Shopify per STYLE (the same on each of its sizes).
  amzPrice: number | null;       // the CURRENT Amazon price — a pending / uploaded change since the last import beats the feed
  amzReview: string | null; amzDue: boolean;
  // THE one Amazon due rule (server utils/amzDue.js, PLAN.md decision 26): true = the Buy Box decides this size (selling at FBA, or
  // New) — never due (decision 27: its cards are Daily's Buy Box moves), and its review date doesn't count.
  amzBb: boolean;
  // Units in Amazon orders still Pending (not yet in sales — Amazon gives no price until it confirms). COUNTS AS SOLD (lib/process.ts
  // → isSold; server utils/processMap.js → AMAZON PENDING); New Additions tints the tile amber. Gone on the next Update Orders once
  // confirmed (then in net) or cancelled (unsold again).
  amzPending: number;
  rrp: number | null;            // the style's RRP (per style) — read against the two prices
  cost: number | null;           // the style's cost — New Additions' bulk preview flags a Shopify price below it
  amzFbaFee: number | null;      // the size's FBA fee — with cost, the Amazon break-even the bulk preview flags
  imagename: string | null;      // the style's picture, a bare filename on images.brookfieldcomfort.com (per style)
  shpLive: boolean; shpPrice: number | null; shpReview: string | null; shpDue: boolean;
  net: number;                   // net units over every channel — sold = net > 0
  channels: Record<ProcessChannel, ProcessSizeChannel>;
}
export interface ProcessOverview {
  newDays: number;
  prospects: number;
  newSkus: { total: number; sold: number };   // counted from rows by the server — Daily's figure
  styles: number;
  rows: ProcessSizeRow[];
  others: ProcessOtherSize[];                 // the same styles' other sizes — New Additions' size run only, never counted
}
// A size of a listed style that is NOT a new SKU: first booked in before the 90 days (aged out), or never booked in but holding stock.
export interface ProcessOtherSize { groupid: string; code: string; size: string; firstIn: string | null }
// ---- SKU health (GET /sku-health-overview) — the Admin screen's three numbers. Rules in bcweb-server/routes/sku-health-overview.js.
export interface SkuHealth {
  sellers90: number;     // SKUs with a sale on any channel in the last 90 days
  inStock: number;       // SKUs with stock now (local #FREE or FBA)
  notSold12m: number;    // SKUs in the size map with no sale in 12 months
}
export function getSkuHealth() {
  return request<SkuHealth>({ url: '/sku-health-overview', method: 'GET' }, (b) => ({
    sellers90: Number(b.sellers90 || 0), inStock: Number(b.inStock || 0), notSold12m: Number(b.notSold12m || 0),
  }));
}
// Weekly figures (GET /sku-health-history, newest first, 53 Mondays) — worked out live from sales, nothing saved (2026-11-05).
// In stock has no history (can't be rebuilt), so it isn't here.
export interface SkuHealthRow {
  date: string;              // the week's Monday, YYYY-MM-DD
  sellers90: number;
  notSold12m: number;
}
export function getSkuHealthHistory() {
  // The raw row as the server sends it (counts can arrive as strings from pg), typed so nothing slips through as `any`.
  type RawRow = { date: string; sellers90?: number | string | null; notSold12m?: number | string | null };
  return request<SkuHealthRow[]>({ url: '/sku-health-history', method: 'GET' }, (b) => (b.rows || []).map((r: RawRow) => ({
    date: r.date, sellers90: Number(r.sellers90 || 0), notSold12m: Number(r.notSold12m || 0),
  })));
}

export function getProcessOverview() {
  return request<ProcessOverview>({ url: '/process-overview', method: 'GET' }, (b) => ({
    newDays: b.newDays, prospects: b.prospects, newSkus: b.newSkus || { total: 0, sold: 0 }, styles: b.styles, rows: b.rows || [], others: b.others || [],
  }));
}
// ---- The Google allowance (google_allowance) — Google spend per Shopify unit over 90 days, fixed, re-measured quarterly by button.
// Shown on the Google Ads screen (components/GoogleAllowanceBar) since 2026-10-26. Rules in bcweb-server/utils/googleAllowance.js.
export interface GoogleAllowance {
  perUnit: number; spend: number | null; units: number | null; windowFrom: string | null; windowTo: string | null;
  acceptedBy: string; acceptedOn: string; dueOn: string; due: boolean;
}
export interface GoogleAllowanceMeasure { windowFrom: string; windowTo: string; spend: number; units: number; perUnit: number | null }
// The figure in force (null only if the table is empty).
export function getGoogleAllowance() {
  return request<GoogleAllowance | null>({ url: '/google-allowance', method: 'GET' }, (b) => b.allowance ?? null);
}
// What a re-measure would give — nothing saved.
export function measureGoogleAllowance() {
  return request<GoogleAllowanceMeasure>({ url: '/google-allowance-measure', method: 'GET' }, (b) => b.measure);
}
// Accept the figure the screen SHOWED. MEASURE_CHANGED = it moved since (late sales / a re-import) — re-measure and show it again.
export function acceptGoogleAllowance(perUnit: number, windowTo: string) {
  return request<GoogleAllowance>(
    { url: '/google-allowance-accept', method: 'POST', data: { perUnit, windowTo } }, (b) => b.allowance
  );
}

// =============================================================================================================================
// eBay listings (/ebay, server routes/ebay-listings.js → utils/ebayListings.js) — what is live on eBay, read from eBay, each line
// matched to our code and stock and checked. READ ONLY. Flag codes are the server's (checkLine); the screen owns their wording.
// =============================================================================================================================
export type EbayFlag =
  | 'unknown' | 'birkenstock' | 'oversell'             // problems
  | 'postage_rule'                                     // check against the postage rule (FREE on every listing since 2026-11-02)
  | 'size_not_listed'                                  // a size in stock isn't on this BCWEB listing (normally added next run)
  | 'sold_out' | 'more_held';                          // info
export interface EbayListingLine {
  sku: string | null; size: string | null; ebay_size: string | null;
  ebay_price: number | null; ebay_qty: number; ebay_sold: number; ebay_available: number;
  known: boolean; groupid: string | null; brand: string | null; shopify_title: string | null; shopify_price: number | null;
  local: number; fba: number;
  sold_30d: number;        // OUR eBay sales (EBY) of this code in the last 30 days, net — not eBay's since-listed count
  last_sale: string | null;   // last NET sale, any channel (YYYY-MM-DD); null = never
  idle_days: number | null;   // THE Slow movers measure (server utils/onShelf.js); null when nothing is held
  own_price: number | null;   // the size's own eBay price on a BCWEB listing (ebay_listing_size.price); null = the listing's price
  profit: number | null;   // one sale at eBay's price (utils/ebayProfit.js)
  flags: EbayFlag[];
}
export interface EbayListing {
  item_id: string; title: string; url: string | null; format: 'fixed';   // fixed price only — the server leaves auctions out
  started: string | null; ends: string | null;   // ISO; Good 'Til Cancelled = the next monthly renewal
  duration: string | null; watchers: number; category: string | null;
  postage: { service: string | null; cost: number | null; free: boolean; policy: string | null; dispatch_days: number | null };
  returns: { within: string | null; paid_by: string | null };
  flags: EbayFlag[];
  not_listed: string[];   // codes of the style in stock but not on this BCWEB listing (flag size_not_listed)
  bcweb: boolean;         // made by BCWEB's List button — its sizes can be priced one by one
  traffic: EbayTraffic | null;   // last 30 days, per LISTING (server utils/ebayTraffic.js); null = views couldn't be read
  lines: EbayListingLine[];
}
// eBay's traffic report for one listing (owner, 2026-11-04 — Views). views = listing page views; impressions = times shown to a buyer
// (search, store, eBay pages); ctr = eBay's click-through % from search; sold = sales eBay counted. Per listing, never per size.
export interface EbayTraffic { views: number | null; impressions: number | null; ctr: number | null; sold: number | null }
export interface EbayTrafficInfo { days: number | null; from: string | null; to: string | null; updated: string | null; error: string | null }
export interface EbayListingsSummary {
  listings: number; skipped: number; problems: number; checks: number; watchers: number;   // skipped = auctions (not shown)
  views: number | null; impressions: number | null;   // totals over the traffic window; null = views couldn't be read
}
// The "Not on eBay" view (server routes/ebay-candidates.js, rules utils/ebayListingRules.js) — styles in stock not on eBay yet, each
// with a readiness check. READ ONLY. missing = blocks listing; todo = the listing form will ask (material).
export type EbayMissing = 'category' | 'photos' | 'description' | 'price' | 'uk_size' | 'uk_size_dup' | 'barcode' | 'title' | 'title_long';
// price = THE default eBay price of the size (owner, 2026-11-02): its Amazon price (amz_price), else the Shopify price + £4.50 — FREE
// postage; a CLEARANCE size (unsold 9+ months — THE Slow Sizes measure) starts at 50% of RRP, never a raise. profit = one eBay sale
// at it (EBY formula).
export interface EbayCandidateSize {
  code: string; uk_size: string | null; ean: string | null; local: number; fba: number;
  idle_days: number | null; clearance: boolean;
  amz_price: number | null; price: number | null; price_from: 'amazon' | 'shopify' | 'clearance' | null; profit: number | null;
}
export interface EbayCandidate {
  groupid: string; title: string | null; brand: string | null; gender: string | null; producttype: string | null;
  category: { id: number; name: string } | null; department: string | null;
  style: { value: string; from: 'title' | 'default' } | null;
  material: { value: string; from: 'stored' | 'title' } | null;
  type: string | null; colour: string | null;
  price: number | null; rrp: number | null;   // price = the SHOPIFY price, for reference — eBay prices are per size
  clearance_sizes: number;                     // sizes unsold 9+ months (priced at 50% of RRP)
  price_low: number | null; price_high: number | null;     // the sizes' eBay prices, low–high
  profit_low: number | null; profit_high: number | null;   // the sizes' eBay profits, low–high
  photos: number; has_description: boolean; title_length: number;
  local: number; fba: number; stock: number;
  sizes: EbayCandidateSize[];
  missing: EbayMissing[]; todo: 'material'[]; status: 'ready' | 'todo' | 'missing';
}
export function getEbayCandidates() {
  return request<{ read_at: string; on_ebay_styles: number; summary: { styles: number; ready: number; todo: number; missing: number }; rows: EbayCandidate[] }>(
    { url: '/ebay-candidates', method: 'GET', timeout: 120000 },
    (b) => ({ read_at: b.read_at, on_ebay_styles: b.on_ebay_styles ?? 0, summary: b.summary, rows: (b.rows || []) as EbayCandidate[] })
  );
}

// List one style on eBay (server routes/ebay-list.js — WRITES TO EBAY, then records it). Failure codes: ALREADY_ON_EBAY, NOT_READY,
// NOT_A_CANDIDATE, EBAY_SETUP_MISSING, EBAY_ERROR (eBay's own words in `error`), RECORD_FAILED (live on eBay but not recorded).
export interface EbayListResult { item_id: string; url: string; sizes: number; pairs: number; warnings: string[] }
// prices: code -> £ for each size (the form's figures; a size left out goes on at its default).
export function listOnEbay(groupid: string, prices: Record<string, number>, style: string, material: string) {
  return request<EbayListResult>(
    { url: '/ebay-list', method: 'POST', data: { groupid, prices, style, material }, timeout: 180000 },
    (b) => ({ item_id: b.item_id, url: b.url, sizes: b.sizes, pairs: b.pairs, warnings: b.warnings || [] })
  );
}
// The Style price screen (/pricing/style-price, server routes/style-price.js — READ ONLY): one style, every size, every channel. open =
// the screen may set a price in that cell (else grey). Commits go through each channel's own write (applyPrice, setSizePrice /
// clearSizePrice, applyAmzPrice, markAmzReviewed, parkStyle, setEbaySizePrice, listOnEbay).
export interface StylePriceRow {
  code: string; size: string; local: number; fba: number;
  overstocked: boolean;          // the Stock ladder's Overstocked label today — THE OVERSTOCK TAG
  shopify: { open: boolean; size_price: number | null; kind: string | null };
  amazon: { open: boolean; price: number | null; fbafee: number | null; review: string | null };
  ebay: { state: 'never' | 'on' | 'style' | 'could'; open: boolean; price: number | null };
}
export interface StylePriceHeader {
  groupid: string; title: string | null; imagename: string | null; brand: string | null; birk: boolean;
  cost: number | null; rrp: number | null;
  shopify: { live: boolean; price: number | null; review: string | null };
  ebay: { item_id: string | null; uplift: number };
  ebay_list: { status: 'ready' | 'todo' | 'missing'; missing: EbayMissing[]; style: string; material: string | null; sizes: Record<string, number | null> } | null;
}
export function getStylePrice(groupid: string) {
  return request<{ header: StylePriceHeader; rows: StylePriceRow[] }>(
    { url: '/style-price', method: 'GET', params: { groupid } },
    (b) => ({ header: b.header, rows: (b.rows || []) as StylePriceRow[] })
  );
}

// The eBay profit at a typed price, free postage (server routes/ebay-profit-preview.js — THE EBY formula).
export function getEbayProfitPreview(groupid: string, price: number) {
  return request<number | null>(
    { url: '/ebay-profit-preview', method: 'GET', params: { groupid, price } },
    (b) => (b.profit === null || b.profit === undefined ? null : Number(b.profit))
  );
}

// The eBay price of ONE size inside a BCWEB listing (server routes/ebay-size-price.js — WRITES TO EBAY, price only). Dud sizes, set by
// hand (owner, 2026-11-01). Failure codes: NOT_ON_EBAY, EBAY_ERROR (eBay's words), RECORD_FAILED (live on eBay, not recorded).
export function setEbaySizePrice(code: string, price: number) {
  return request<{ code: string; old_price: number | null; new_price: number }>(
    { url: '/ebay-size-price', method: 'POST', data: { code, price } },
    (b) => ({ code: b.code, old_price: b.old_price ?? null, new_price: Number(b.new_price) })
  );
}

// End a BCWEB eBay listing (server routes/ebay-end.js — WRITES TO EBAY, the whole listing). Failure codes: NOT_BCWEB_LISTING,
// EBAY_ERROR (eBay's words), RECORD_FAILED (off eBay, not recorded).
export function endEbayListing(itemId: string) {
  return request<{ item_id: string; groupid: string; already_ended: boolean }>(
    { url: '/ebay-end', method: 'POST', data: { item_id: itemId } },
    (b) => ({ item_id: b.item_id, groupid: b.groupid, already_ended: b.already_ended === true })
  );
}

export function getEbayListings() {
  return request<{ read_at: string; truncated: boolean; summary: EbayListingsSummary; traffic: EbayTrafficInfo; listings: EbayListing[] }>(
    { url: '/ebay-listings', method: 'GET', timeout: 120000 },
    (b) => ({ read_at: b.read_at, truncated: b.truncated === true, summary: b.summary, traffic: b.traffic || { days: null, from: null, to: null, updated: null, error: null }, listings: (b.listings || []) as EbayListing[] })
  );
}

// =============================================================================================================================
// QZ Tray label printing (src/lib/labelPrinter.ts, docs/qz-tray-plan.md)
// =============================================================================================================================
// The public certificate QZ Tray checks against each PC's override.crt.
export function getQzCertificate() {
  return request<string>({ url: '/qz-cert', method: 'GET' }, (b) => String(b.certificate || ''));
}
// Sign one QZ Tray request with the server's key (the key never leaves the server).
export function signQzRequest(toSign: string) {
  return request<string>({ url: '/qz-sign', method: 'POST', data: { request: toSign } }, (b) => String(b.signature || ''));
}

export default api;
