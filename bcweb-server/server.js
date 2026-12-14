/*
=======================================================================================================================================
Module: server.js
=======================================================================================================================================
Purpose: Express application entry point for the Brookfield Comfort internal platform API (Shopify Pricing module, v1).
         Loads env, applies security middleware (helmet, CORS restricted to CLIENT_URL, rate-limit on login), gzips every response,
         wires the API logger, mounts one router per endpoint (owner convention: one file per route in routes/), and listens on PORT.

Run: `node server.js` (dev: `npm run dev` = nodemon; prod: pm2 — see docs/deploy.txt).
=======================================================================================================================================
*/

// Load environment variables from .env FIRST so every module below sees DB_*, JWT_*, PORT, CLIENT_URL, etc.
require('dotenv').config();

const express = require('express');
const compression = require('compression');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const apiLogger = require('./utils/apiLogger');
const logger = require('./utils/logger');

const app = express();

// Exactly one reverse proxy (nginx) sits between the internet and this process on the VPS, adding X-Forwarded-For. Trust exactly
// that one hop (not `true`/all hops) so req.ip resolves to the real client IP for rate-limiting, without letting a client spoof
// extra X-Forwarded-For entries to fake a different origin IP. Locally (no proxy) this setting is inert.
app.set('trust proxy', 1);

// -------------------------------------------------------------------------------------------------------------------------------
// Security & parsing middleware
// -------------------------------------------------------------------------------------------------------------------------------
app.use(helmet());                 // sensible security headers

// GZIP EVERY RESPONSE (2026-09-22). This API's payloads are large, repetitive JSON — the exact shape gzip is best at — and nothing
// was compressing them: the list routes that ship a whole table in one call (inv-styles, amazon-order-list, birk-stock, and the
// since-retired product-overview at 153kB) were going over the wire raw. product-overview measured 152.8kB raw / 21.0kB gzipped, a 7x saving, and the others are
// the same shape.
//
// WHY EXPRESS AND NOT NGINX, since nginx is already in front (docs/VPS-setup.txt). nginx CAN do this, but it was not: it reaches this
// process through proxy_pass, and stock nginx defaults `gzip_proxied` to `off`, so a proxied response is left alone no matter what
// gzip_types says — confirmed against the live API, whose /health comes back with no Content-Encoding. Fixing it there would mean the
// compression living in a file that is not in this repo, is not deployed by docs/deploy.txt, and would be silently lost the next time
// the VPS is rebuilt from that doc. Here it travels with the code.
//
// MUST SIT ABOVE THE ROUTES to see their responses, and it is placed before express.json so the ordering reads as "transport
// concerns, then parsing, then the app". Requests without Accept-Encoding are unaffected, and compression skips small bodies on its
// own (~1kB threshold), so the short envelopes most write routes return cost nothing.
app.use(compression());

app.use(express.json());           // parse JSON request bodies

// CORS restricted to the web origin(s) in CLIENT_URL (CLAUDE.md). CLIENT_URL may be a comma-separated list (local + Vercel).
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    // Allow same-origin / non-browser tools (no Origin header, e.g. Postman, health checks) and any whitelisted web origin.
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error(`CORS: origin ${origin} not allowed`));
  }
}));

// Request/response logging on every route (API-RULES).
app.use(apiLogger);

// -------------------------------------------------------------------------------------------------------------------------------
// Rate limiter for the login endpoint only (CLAUDE.md) — throttles brute-force password guessing without limiting normal API use.
// -------------------------------------------------------------------------------------------------------------------------------
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,                  // 20 login attempts per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  // Keep the HTTP-200 + return_code contract even when rate-limited (API-RULES: never send raw 4xx for API-level outcomes).
  handler: (req, res) => res.json({ return_code: 'TOO_MANY_REQUESTS', message: 'Too many login attempts. Please try again later.' })
});

// -------------------------------------------------------------------------------------------------------------------------------
// Routes — one router per file. Health is public; auth + pricing routers are added in later milestones.
// -------------------------------------------------------------------------------------------------------------------------------
app.use('/health', require('./routes/health'));
app.use('/login', loginLimiter, require('./routes/login'));

// Usage telemetry — one row per screen opened, written fire-and-forget by AppShell on every page. Registered up here beside the
// shell-level routes rather than under a module, because it belongs to no module: every screen in the app calls it.
app.use('/screen-view', require('./routes/screen-view'));

// Users (owner, 2026-11-20): who is signed in (is_admin decides which screens the web app shows — hidden on screen only, no route is
// refused on it), and the Admin -> Users screen that switches a user between admin and not admin.
app.use('/me', require('./routes/me'));                         // GET: the signed-in user's name + is_admin   READ ONLY
app.use('/users-list', require('./routes/users-list'));         // GET: every active user + is_admin (admins only)   READ ONLY
app.use('/user-set-admin', require('./routes/user-set-admin')); // POST: WRITES app_users.is_admin (admins only) + bclog
app.use('/amz-box-finish-set', require('./routes/amz-box-finish-set')); // POST: WRITES the one AMZ box button for everyone (admins only) + bclog

// eBay's Marketplace Account Deletion endpoint — PUBLIC (eBay calls it, no login); a POST only acts if eBay's signature verifies.
app.use('/ebay-account-deletion', require('./routes/ebay-account-deletion'));
// eBay listings (2026-11-01): what is live on eBay, read from eBay on Refresh and checked against our stock — READ ONLY (utils/ebayListings.js)
app.use('/ebay-listings', require('./routes/ebay-listings'));
// eBay Add, step 1 (2026-11-01): styles in stock not on eBay yet, with a readiness check against utils/ebayListingRules.js — READ ONLY
app.use('/ebay-candidates', require('./routes/ebay-candidates'));
// eBay Add, step 2: list one style (WRITES TO EBAY + ebay_listing / ebay_listing_size, material back to skusummary, bclog) and the
// profit beside the form's price box (READ ONLY)
app.use('/ebay-list', require('./routes/ebay-list'));
app.use('/ebay-profit-preview', require('./routes/ebay-profit-preview'));
// eBay: a price for one size inside a BCWEB listing (dud sizes, set by hand) — WRITES TO EBAY + ebay_listing_size.price, bclog
app.use('/ebay-size-price', require('./routes/ebay-size-price'));
// eBay Remove: end a BCWEB listing (WRITES TO EBAY + ebay_listing.ended_at, bclog)
app.use('/ebay-end', require('./routes/ebay-end'));

// Segments module — overview heatmap read (registry-backed; self-heals via reconcile). Requires verifyToken (inside the router).
app.use('/segments', require('./routes/segments'));
app.use('/segment', require('./routes/segment'));   // detail read: header stats + per-area clocks + recent work-log (lazy)
app.use('/segment-work', require('./routes/segment-work'));     // W-seg-1: log a work event + optionally set that area's review clock
app.use('/segment-rename', require('./routes/segment-rename')); // W-seg-2: rewrite skusummary.segment + registry name atomically

// Pricing routes (all require verifyToken, applied inside each router).
app.use('/pricing-triage', require('./routes/pricing-triage'));
app.use('/pricing-losers', require('./routes/pricing-losers'));
app.use('/pricing-campaigns', require('./routes/pricing-campaigns'));  // Segments screen, campaign view (Shopify only)
// Repricing's STATUS tab (2026-09-24, replaced Top earners — its route was removed the same day): the stored portfolio status tag
// (skusummary.portfolio_status). Overview = per-status tiles for both channels; lists = every style (Shopify) / SKU (Amazon) with the
// status, UNSPLIT and out-of-stock included.
app.use('/pricing-status-overview', require('./routes/pricing-status-overview')); // GET: per-status, per-channel due / parked counts
app.use('/pricing-status-list', require('./routes/pricing-status-list'));         // GET ?status=: the Shopify list behind a status
app.use('/amz-status-list', require('./routes/amz-status-list'));                 // GET ?status=: the Amazon (SKU) list behind a status
app.use('/pricing-drill', require('./routes/pricing-drill'));
app.use('/pricing-find', require('./routes/pricing-find'));
app.use('/pricing-apply', require('./routes/pricing-apply'));
app.use('/pricing-vs-amazon', require('./routes/pricing-vs-amazon'));             // GET: Shopify style price vs Amazon's dearest in-stock size
app.use('/pricing-vs-amazon-match', require('./routes/pricing-vs-amazon-match')); // POST: set Shopify to Amazon, or Amazon to Shopify (one style)
app.use('/pricing-match-toggle', require('./routes/pricing-match-toggle')); // turn Shopify "match Amazon price" autopilot on/off for a style
app.use('/pricing-park', require('./routes/pricing-park'));
app.use('/pricing-size-price-set', require('./routes/pricing-size-price-set'));     // a size's own Shopify price (utils/sizePrice.js)
app.use('/pricing-overstock-set', require('./routes/pricing-overstock-set'));     // an overstock card's Set: style + size prices + review (docs/overstock/PLAN.md)
app.use('/pricing-size-price-clear', require('./routes/pricing-size-price-clear')); // that size back to the style price
app.use('/pricing-park-bulk', require('./routes/pricing-park-bulk')); // bulk W2: batch "just set review" — park a selection of un-changed styles
app.use('/pricing-history', require('./routes/pricing-history')); // drill report: recent Shopify price changes (audit log, lazy)
app.use('/pricing-sales', require('./routes/pricing-sales'));     // drill report: recent raw Shopify sales w/ sold price (lazy)

// Add / Modify Product module (all routes require verifyToken, applied inside each router).
app.use('/product-search', require('./routes/product-search'));    // Stage 1: search
app.use('/product-get', require('./routes/product-get'));          // Stage 2a: load one product's header
app.use('/product-lookups', require('./routes/product-lookups'));  // edit Stage 1: dropdown option lists
app.use('/product-create', require('./routes/product-create'));    // create: brand-new product (header basics)
app.use('/product-copy', require('./routes/product-copy'));        // copy: clone an existing product to a new groupid (barcodes blanked)
app.use('/product-delete', require('./routes/product-delete'));    // delete: permanently remove a product (Shopify + skusummary/title/attributes/skumap + image)
app.use('/product-update', require('./routes/product-update'));    // edit: save header attribute/enum fields + title
app.use('/product-price', require('./routes/product-price'));      // edit: save price fields (cost/rrp/tax/shopifyprice)
app.use('/product-sizes', require('./routes/product-sizes'));      // edit: save the size list (skumap) + re-push if live on Shopify
app.use('/product-image', require('./routes/product-image'));     // edit: upload/convert/SFTP the main image + set imagename
// Product gallery (product_images — docs/product-images-plan.md): list / add extra images / delete / reorder, each re-pushing if live.
app.use('/product-images', require('./routes/product-images'));               // GET: the whole gallery, main first
app.use('/product-images-add', require('./routes/product-images-add'));       // POST multipart: add extra images
app.use('/product-images-delete', require('./routes/product-images-delete')); // POST {groupid, id}: remove an extra image
app.use('/product-images-move', require('./routes/product-images-move'));     // POST {groupid, id, direction}: reorder an extra image
app.use('/product-images-single-ok', require('./routes/product-images-single-ok')); // POST {groupid, ok}: TEMP "only one image" mark
app.use('/images-missing', require('./routes/images-missing'));               // GET: Missing Images screen (single-image products)
app.use('/product-shopify', require('./routes/product-shopify')); // toggle Shopify on/off; on enable, push the product via Admin API
app.use('/product-amazon', require('./routes/product-amazon'));   // produce the Amazon Seller Central upload .xlsm for one groupid
app.use('/amz-list', require('./routes/amz-list'));               // List on Amazon (FBA) — check, then list one style via SP-API (2026-11-10)

// Product hub (/product) — the product-FIRST front door (owner, 2026-09-22). Read-only: find the style, read the four numbers that
// decide which screen you actually want, then jump there with the groupid already in hand. Deliberately NOT a replacement for
// pricing-find / amz-find, which answer "which SKU am I repricing"; these answer "which product am I working on at all".
app.use('/product-variants', require('./routes/product-variants')); // one style opened out to its sizes + barcode (named for product-sizes, the WRITE)
app.use('/style-price', require('./routes/style-price'));               // GET: READ ONLY — the Style price screen: one style, every size, every channel's price

// Amazon Pricing module (SKU-grain; mirrors the Shopify Pricing flow — segment picker -> WINNERS|LOSERS lists -> per-SKU drill).
// Read side + the one write. All routes require verifyToken, applied inside each router. Amazon has no park/review concept and no live
// price push: a price change is logged to amz_price_log and reaches Amazon via the client-built one-file Seller Central upload.
app.use('/amz-winners', require('./routes/amz-winners'));    // Stage 1: WINNERS — top in-stock SKUs by units sold (price up / harvest)
app.use('/amz-losers', require('./routes/amz-losers'));      // Stage 1: LOSERS — dead/slow FBA stock at risk (price down / cut)
app.use('/amz-drill', require('./routes/amz-drill'));        // Stage 2: one SKU's header + 6-week velocity + 60d price bands
app.use('/amz-history', require('./routes/amz-history'));    // drill report (lazy): recent amz_price_log changes for the SKU
app.use('/amz-sales', require('./routes/amz-sales'));        // drill report (lazy): recent raw Amazon sales (incl. returns) for the SKU
app.use('/amz-find', require('./routes/amz-find'));          // direct SKU search across all managed segments
app.use('/amz-buybox', require('./routes/amz-buybox'));               // Buy Box screen: the last stored reading, grouped (utils/amzBuyBox.js) — READ ONLY
app.use('/amz-buybox-team', require('./routes/amz-buybox-team'));     // Buy Box Team week: each person's moves vs the Buy Box (utils/amzBuyBoxTeam.js) — READ ONLY
app.use('/amz-buybox-deck', require('./routes/amz-buybox-deck'));     // Buy Box "Go through": every in-stock size's answer for a mood + the cards (utils/amzBuyBoxDeck.js) — READ ONLY
app.use('/amz-buybox-leave', require('./routes/amz-buybox-leave'));   // Go through Leave: Due date 4 weeks out (W-A2, later kept) + the press record
app.use('/amz-buybox-read', require('./routes/amz-buybox-read'));     // start a Buy Box read (whole list / one style) in the background (2026-11-12)
app.use('/amz-apply', require('./routes/amz-apply'));        // W-A1: record a new Amazon price + auto-park the SKU (skumap.next_amz_price_review)
app.use('/amz-review', require('./routes/amz-review'));      // W-A2: batch mark-reviewed — park a selection of un-changed SKUs at once
app.use('/amz-basket', require('./routes/amz-basket'));      // rebuild today's upload basket from amz_price_log (survives browser close)
app.use('/amz-mark-uploaded', require('./routes/amz-mark-uploaded')); // confirm a Seller Central upload -> stamp those rows uploaded_at (clears them from the basket, team-wide)
app.use('/amz-price-push', require('./routes/amz-price-push'));     // Send to Amazon — pending Amazon prices sent live via SP-API (2026-11-11)

// --- Amazon Order module (landing list only, so far) — flat "every product" view of REALISED Amazon profit (sales.profit, 30d), NOT
// the live price-cost-fbafee margin Amazon Pricing shows. Its own module/tile rather than a corner of Amazon Pricing since it's a
// profit report, not a pricing-decision screen.
app.use('/amazon-order-list', require('./routes/amazon-order-list')); // every managed SKU + 30d realised profit / unit profit
app.use('/amz-pick-allocate', require('./routes/amz-pick-allocate')); // the Pick basket's write: flag free shelf units allocated='amz' -> they appear on /pick
// Shopify Order — the local-shelf counterpart: every Shopify style with its size curve (shelf / on order / Shopify sold). Read only;
// its basket writes through /order-status-add with ordertype 2 (local), the same route Amazon Order and Order Status use.
app.use('/shopify-order-list', require('./routes/shopify-order-list'));
// Shopify Order's Sellers view: every non-Birkenstock size that sold on Shopify in 30 days, with local / on order / FBA, and the
// Missed rule (nothing anywhere) the Daily tile counts. Read only.
app.use('/shopify-sellers-list', require('./routes/shopify-sellers-list'));
// "Don't order" one size on that view (a dud) — out of Missed until it sells again on Shopify. Writes shopify_dont_order only.
app.use('/shopify-dont-order-set', require('./routes/shopify-dont-order-set'));
app.use('/shopify-dont-order-clear', require('./routes/shopify-dont-order-clear'));
// "Can't get it" — the supplier has none of a style: park it off the order screens for three months, and clear it again. A style
// fact, not a channel one (utils/noSupply.js) — Shopify Order reads it now, Amazon Order will.
app.use('/no-supply-set', require('./routes/no-supply-set'));
app.use('/no-supply-clear', require('./routes/no-supply-clear'));

// --- Update Amazon module (data ingest; replaces the PowerBuilder UPDATE AMAZON button — see _amz-port/design/update-amazon-port.md) ---
// Two stages over the same uploaded files: preview reads and writes nothing, commit does the lot in one transaction. Files are
// identified by HEADER, never filename (Seller Central names them 118981020662.txt). Any subset of the four reports may be uploaded.
app.use('/amz-import-preview', require('./routes/amz-import-preview')); // stage 1: what a commit would do — READ ONLY
app.use('/amz-import-commit', require('./routes/amz-import-commit'));   // stage 2: ingest -> derive -> project, one transaction
app.use('/amz-import-last', require('./routes/amz-import-last'));       // when was this last run — READ ONLY
app.use('/backup-last', require('./routes/backup-last'));               // has the nightly DB backup worked — READ ONLY (dashboard warning)
app.use('/brand-price-requests', require('./routes/brand-price-requests')); // brands that asked for RRP on a channel — READ ONLY (a reminder)
app.use('/amz-delete-file', require('./routes/amz-delete-file')); // build the Seller Central .xlsm that de-lists dead SKUs — WRITES NOTHING
app.use('/amz-shipment-boxes', require('./routes/amz-shipment-boxes')); // AMZ Shipment: boxes packed so far (amzshipment) — READ ONLY
app.use('/amz-shipment-scan', require('./routes/amz-shipment-scan'));   // AMZ Shipment: resolve a scan (code/EAN/FNSKU) + its FNSKU — READ ONLY
app.use('/amz-shipment-ship',require('./routes/amz-shipment-ship'));   // Mark shipped: archive the shipment, stock off C3-Amazon, clear
app.use('/amz-shipment-pack', require('./routes/amz-shipment-pack'));   // AMZ Shipment: Pack — store the user's box, give it its number
app.use('/amz-shipment-box-delete', require('./routes/amz-shipment-box-delete')); // AMZ Shipment: delete a stored box, later boxes move down
app.use('/amz-shipment-box-arrived', require('./routes/amz-shipment-box-arrived')); // AMZ Shipment: mark a stored box's shoes arrived in Order Status (orderstatus only)
app.use('/amz-shipment-goods-in', require('./routes/amz-shipment-goods-in')); // AMZ Shipment: put your box's shoes through Goods In (those not on C3-Amazon already)
app.use('/amz-inbound-start', require('./routes/amz-inbound-start')); // AMZ Shipment: Do shipment — plan, boxes, ONE warehouse worked out, waits at the confirm box (nothing that costs)
app.use('/amz-inbound-status', require('./routes/amz-inbound-status')); // AMZ Shipment: Do shipment progress — READ ONLY
app.use('/amz-inbound-carriers', require('./routes/amz-inbound-carriers')); // AMZ Shipment: the confirm box — our own DPD / Amazon's DPD + price for the date (nothing confirmed)
app.use('/amz-inbound-confirm', require('./routes/amz-inbound-confirm')); // AMZ Shipment: the confirm box — books warehouse, (delivery window,) the DPD chosen
app.use('/amz-inbound-cancel', require('./routes/amz-inbound-cancel')); // AMZ Shipment: the confirm box's Cancel — cancels the unconfirmed plan (free)
app.use('/amz-inbound-labels', require('./routes/amz-inbound-labels')); // AMZ Shipment: box labels of the booked shipment (PDF for the Zebra) — READ ONLY
app.use('/amz-dpd-book', require('./routes/amz-dpd-book')); // AMZ Shipment: Book DPD — our own DPD consignment for the booked shipment + tracking to Amazon
app.use('/amz-royal-mail-box', require('./routes/amz-royal-mail-box')); // AMZ Shipment: the Royal Mail button — one box = its own Amazon shipment + Click & Drop label (books for real)
app.use('/amz-royal-mail-labels', require('./routes/amz-royal-mail-labels')); // AMZ Shipment: a Royal Mail box's two labels, print / reprint
app.use('/amz-dpd-label', require('./routes/amz-dpd-label')); // AMZ Shipment: the DPD labels (raw printer commands for the DPD printer) — READ ONLY

// Inventory Management module (docs/inventory-spec.md). Read-only stock lookup: "have we got this, and where is it?".
// Slice 1 = the style list only; the client fetches it once and does the Contains / Does-not-contain filtering in the browser.
app.use('/inv-styles', require('./routes/inv-styles'));  // full style list + headline Local / Order / Total per style
app.use('/inv-stock', require('./routes/inv-stock'));    // one style's size grid (Order / Total / Local per size) + image
app.use('/inv-adjust', require('./routes/inv-adjust'));  // phase 2: +/- local stock at one location, audited to bclog (WRITES)
app.use('/inv-locations', require('./routes/inv-locations')); // phase 2: the real shelf locations, for the "add to a location" picker

// Shop Sale — record an item sold in the shop (CM3): the sales row + one free unit off the count when there is one, in one
// transaction. Misc items too. Replaces the PowerBuilder offline-sold window.
app.use('/shop-sale-list', require('./routes/shop-sale-list'));     // every style with its sizes' free counts               READ ONLY
app.use('/shop-sale-record', require('./routes/shop-sale-record')); // POST: book one CM3 sale (product or misc)              WRITES

// Birkenstock module — the seasonal re-order screen (port of the legacy PowerBuilder Birkenstock grid). Sold 365 held against stock,
// size by size, with a LIVE / FULL switch: LIVE = on the shelf now, FULL = shelf + what is still to come on the birktracker order
// book (so an already-placed order can't be ordered twice). One call ships all ~176 styles; filtering/sorting is client-side.
app.use('/birk-stock', require('./routes/birk-stock'));
app.use('/birk-planner', require('./routes/birk-planner')); // one style's still-to-come units by delivery month + size (the drill)
app.use('/birk-review', require('./routes/birk-review')); // park a style out of the sheet for 1/2/3 months (the legacy 1 2 3 buttons)

// --- Google Ads module (campaign assignment — docs/google-ads-spec.md) ---
// The screen decides which STYLES sit in which Google Ads campaign bucket, writing skusummary.googlecampaign, which the nightly
// merchant feed ships as Google's custom_label_0. (skusummary.custom_label_0 is a DIFFERENT, DEAD column — see its DB comment.)
// Ad performance arrives by uploading the two Report editor exports here; there is deliberately NO scheduled job. Same two-stage
// preview/commit shape as the Amazon import, files identified by HEADER not filename, and the window comes from the file's own Day
// column — so any date range can be imported at any time, and a gap can be backfilled after the fact.
app.use('/google-ads-import-preview', require('./routes/google-ads-import-preview')); // stage 1: what a commit would do — READ ONLY
app.use('/google-ads-import-commit', require('./routes/google-ads-import-commit'));   // stage 2: upsert both reports, one transaction
app.use('/google-ads-import-last', require('./routes/google-ads-import-last'));       // coverage + GAPS in what we hold — READ ONLY

// Reads. One payload of every sellable style with four pre-aggregated windows (incl. the same 30 days LAST year — the winter
// comparison the module exists for), so the screen's window switch is client-side. The campaign panel returns OUR buckets and
// GOOGLE's campaigns separately and on purpose: a bucket is a set of styles and has no impression share; only a real Ads campaign
// does. The drill adds what the list cannot — which buckets a style has actually served under, and what each one cost.
app.use('/google-ads-styles', require('./routes/google-ads-styles'));
app.use('/google-ads-campaigns', require('./routes/google-ads-campaigns'));
app.use('/google-ads-drill', require('./routes/google-ads-drill'));
// The Google allowance — Google spend per Shopify unit over 90 days, fixed, re-measured quarterly by button (utils/googleAllowance.js).
// Moved here from the Today screen when it was removed (2026-10-26). RETIRED 2026-11-15: off the screen, routes kept unused — see
// routes/google-allowance.js.
app.use('/google-allowance', require('./routes/google-allowance'));                   // GET: the figure in force — READ ONLY
app.use('/google-allowance-measure', require('./routes/google-allowance-measure'));   // GET: what a re-measure would give — READ ONLY
app.use('/google-allowance-accept', require('./routes/google-allowance-accept'));     // POST: make the shown figure the one in force — WRITES google_allowance
// SEO work list (2026-11-07): Birkenstock styles with their description length, Google searches (Search Console) and profit — READ ONLY
app.use('/seo-styles', require('./routes/seo-styles'));
// SEO tracker (2026-11-07): the main SEO page — free sales, visits vs the 30 a day target, AI, Google's view, by month — READ ONLY
app.use('/seo-tracker', require('./routes/seo-tracker'));

// Writes. google-ads-assign is the ONLY write this module makes to product data — it sets skusummary.googlecampaign and nothing
// else (a style is pulled out of Google by assigning it 'pause', never by touching googlestatus). Bulk is one transaction rather
// than a client-side loop: unlike a price move there is no per-row external push to fire. Campaign names are a controlled list
// because a typo reaches Google, matches nothing, and never announces itself.
app.use('/google-ads-assign', require('./routes/google-ads-assign'));
app.use('/google-ads-campaign-create', require('./routes/google-ads-campaign-create'));
app.use('/google-ads-campaign-update', require('./routes/google-ads-campaign-update'));
app.use('/google-ads-campaign-delete', require('./routes/google-ads-campaign-delete'));

// --- Order Status module (supplier orders in orderstatus: local=2, amazon=3 — see docs/order-status-lifecycle.docx) ---
// Two stages of one lifecycle, split on the `orderdate` stamp (utils/orderStatus.js): TO PLACE = chosen but not yet bought from the
// supplier; ON ORDER = placed and now being chased. The picker carries both; the rest of the routes belong to one stage or the other.
app.use('/order-status-suppliers', require('./routes/order-status-suppliers'));   // Stage 0: suppliers, both stages' counts + order cost
app.use('/order-status-to-place', require('./routes/order-status-to-place'));     // TO PLACE: one supplier's order-build sheet (SKU grain)
app.use('/order-status-find', require('./routes/order-status-find'));             // TO PLACE: SKU picker for "add a line", scoped to the supplier
app.use('/order-status-add', require('./routes/order-status-add'));               // TO PLACE: insert a NEW SKU line into the queue (un-placed)
app.use('/order-status-place', require('./routes/order-status-place'));           // TO PLACE write: stamp orderdate + mint a BC- ponumber
app.use('/order-status-unplace', require('./routes/order-status-unplace'));       // TO PLACE undo: clear the stamp (our own orders only)
app.use('/order-status-list', require('./routes/order-status-list'));             // ON ORDER: one supplier's placed orders, as batches
app.use('/order-status-switch-type', require('./routes/order-status-switch-type')); // re-flag rows local <-> amazon
app.use('/order-status-archive', require('./routes/order-status-archive'));       // archive+delete an explicit selection
app.use('/order-status-adjust-qty', require('./routes/order-status-adjust-qty')); // +/- units for one SKU/size within a batch
app.use('/order-status-restore', require('./routes/order-status-restore'));       // undo: pull archived units back (the "+" on a 0 line)

// --- Goods In (the receiving end of the ON ORDER stage above) ---
// A delivery lands and each unit is scanned onto a shelf. The write is the port of the legacy of_save (docs/goodsin/): one scan marks
// the order line arrived, places the unit on a shelf, records the arrival and logs it — all in one transaction, because half of it
// landing is worse than none.
app.use('/goods-in-expected', require('./routes/goods-in-expected')); // the delivery note: placed + un-arrived, every supplier
app.use('/goods-in-shelves', require('./routes/goods-in-shelves'));   // every rack that EXISTS, from `location` — empty ones included
app.use('/goods-in-book', require('./routes/goods-in-book'));         // WRITES: arrived + localstock + incoming_stock + bclog
app.use('/goods-in-cancel', require('./routes/goods-in-cancel'));     // WRITES: undo one booking, and reopen the order line

// --- Locations (the warehouse read from the shelf end: what is on a rack, and moving stock on and off it) ---
// The reads are two because the screen is two panels: the rack list is loaded once and stays put, the contents change with every
// click. Racks come from `location` FULL JOINed to localstock so neither an empty rack nor stock parked somewhere off-list can go
// missing — see the header of locations-racks.js, and utils/locations.js for why the two sources are not the same question.
app.use('/locations-racks', require('./routes/locations-racks'));     // every rack + how many units are on it
app.use('/locations-stock', require('./routes/locations-stock'));     // what is on ONE rack, collapsed by code + state
app.use('/locations-empty', require('./routes/locations-empty'));     // WRITES: soft-delete every unit on one rack, picked and Amazon included
app.use('/locations-find-sku', require('./routes/locations-find-sku')); // resolve a scanned barcode (or typed SKU) to a code, before the add
app.use('/locations-transfer', require('./routes/locations-transfer')); // WRITES: one shelf to another, keeping ordernum/allocated — a move, not a remove+add
app.use('/locations-add', require('./routes/locations-add'));         // WRITES: a new rack in `location` — name typed, LC- label and pickorder chosen server-side
app.use('/locations-restore', require('./routes/locations-restore')); // WRITES: undo a removal — reverse exactly the rows inv-adjust/locations-empty reported
app.use('/locations-add-undo', require('./routes/locations-add-undo')); // WRITES: undo a rack just added — recent and empty only

// --- Order Status module, CUSTOMER ORDERS stage (ordertype 1 — Shopify customer orders being fulfilled) ---
// The FULFILMENT side, ported from the legacy PowerBuilder Status screen; the routes above are the PROCUREMENT side. They share the
// `orderstatus` table and little else — utils/customerOrders.js opens with why `orderdate` must NOT be read through
// utils/orderStatus.js here (it means "allocated off the shelf" for ordertype 1, "bought from the supplier" for 2/3).
// Every write is per-ORDER (all lines sharing the ordernum) and scoped to ordertype = 1 in its own WHERE clause.
app.use('/order-status-customer-list', require('./routes/order-status-customer-list'));       // the dense fulfilment grid
app.use('/order-status-customer-note', require('./routes/order-status-customer-note'));       // the working note (legacy's top bar)
app.use('/order-status-customer-waiting', require('./routes/order-status-customer-waiting')); // hold flag — the legacy yellow row
app.use('/order-status-customer-do-not-order', require('./routes/order-status-customer-do-not-order')); // don't source it (still packs)
app.use('/order-status-customer-courier', require('./routes/order-status-customer-courier')); // override the derived shipping service
app.use('/order-status-customer-fba', require('./routes/order-status-customer-fba'));         // re-route to FBA (undo: Reset below)
app.use('/order-status-customer-reset', require('./routes/order-status-customer-reset'));     // back to new — the next sync re-sorts it
app.use('/order-status-customer-fba-file', require('./routes/order-status-customer-fba-file')); // Amazon MCF order file (read only)
app.use('/order-status-customer-delete', require('./routes/order-status-customer-delete'));   // plain delete; Shopify re-feeds it
// Scan to label (Royal Mail Click & Drop). No bcweb table: packed = batch '2', the label lives in Click & Drop (utils/clickDrop.js).
app.use('/order-status-customer-scan', require('./routes/order-status-customer-scan'));       // barcode -> our code (read only)
app.use('/order-status-customer-label', require('./routes/order-status-customer-label'));     // WRITES: first print (packs) / reprint
app.use('/order-status-customer-label-cancel', require('./routes/order-status-customer-label-cancel')); // WRITES: void + un-pack
// QZ Tray silent label printing (docs/qz-tray-plan.md): the public certificate, and signing each print request with the .env key.
app.use('/qz-cert', require('./routes/qz-cert'));
app.use('/qz-sign', require('./routes/qz-sign'));
app.use('/order-status-customer-manifest', require('./routes/order-status-customer-manifest')); // WRITES (Click & Drop only): manifest
app.use('/order-status-customer-fulfil', require('./routes/order-status-customer-fulfil')); // WRITES (Shopify only): fulfil packed orders

// --- Pick module (the physical shelf: localstock rows someone has to walk to and take) ---
// Ported from the legacy PowerBuilder Pick screen, which is STILL LIVE, as is the mobile app that does the actual picking — so these
// rows change under us and every write reports what it actually hit rather than assuming it got them all. utils/pick.js holds the two
// list filters and the qty magic numbers (0 picked / 1 waiting / -1 not found / -2 re-stock) that are the whole data model.
app.use('/pick-list', require('./routes/pick-list'));       // GET: one mode's shelf rows (shopify = customer picks, amazon = FBA gather)
app.use('/pick-action', require('./routes/pick-action'));   // POST: action a selection — mode re-checked in the UPDATE's own WHERE

// --- Birk Tracker module (the Birkenstock ORDER BOOK) ---
// The season's orders line by line: requested vs invoiced vs arrived, with the invoice that did it. Port of the legacy PowerBuilder
// screen, reading the same legacy `birktracker` table that screen still writes. Read-only for now (owner: screen first, writes after).
// The name "Birk Tracker" now belongs to THIS module alone: the Analytics availability snapshot used to share it, and was renamed to
// Birk Availability (`/birk-availability`) in Sep 2026 precisely so the two could never be confused again. `/birk-stock` is a third,
// unrelated thing (the Birkenstock screen's size-by-size read, mounted far above) — check which you mean before adding to any of them.
app.use('/birk-tracker-lines', require('./routes/birk-tracker-lines')); // GET: the whole order book + filter lists + totals
app.use('/birk-tracker-save', require('./routes/birk-tracker-save'));   // WRITES: key invoiced + arrived, stamp an invoice across them
// WRITES: one beep = one pair arrived. TRACKER ONLY — it never touches localstock, and it is NOT Goods In for Birkenstock (that
// supplier has never been in `orderstatus`). The hard part is that a barcode does not identify an order line; the route header sets
// out the four-step resolution and why it asks rather than guesses.
app.use('/birk-tracker-scan', require('./routes/birk-tracker-scan'));
// Load invoice: read a Birkenstock invoice PDF and apply it to the order book. Split in two because the Python tool this ports
// (C:\projects\birk-tracker\birk-tracker.py, STILL LIVE) asks questions at a terminal prompt and a web request cannot block —
// preview computes the whole plan read-only, the screen asks everything at once, commit applies the answers in one transaction.
// utils/birkInvoice.js holds the parse, and opens with why the rules there must stay in step with that script.
app.use('/birk-invoice-preview', require('./routes/birk-invoice-preview')); // READ ONLY: what applying this PDF would do
app.use('/birk-invoice-commit', require('./routes/birk-invoice-commit'));   // WRITES: invoiced += qty + stamp, or add a missing row
// Load order: the Birkenstock portal's order export (.xlsx) into the book — the port of the PowerBuilder "Bulk Upload". Same two-step
// shape as Load invoice. utils/birkOrder.js holds the transforms; utils/xlsxRead.js is the dependency-free spreadsheet reader.
app.use('/birk-order-preview', require('./routes/birk-order-preview')); // READ ONLY: new / changed / same per line
app.use('/birk-order-commit', require('./routes/birk-order-commit'));   // WRITES: insert new lines, restate order fields on revised ones
// Clearing finished lines off the book, and the undo for it (2026-09-16). The clear MOVES rows to `birktracker_archive` rather than
// deleting them, so restore can put them back; both are guarded by a count the client must get right — read the route headers before
// touching either guard. The archive is a separate TABLE, not a status column, because the book is shared with the legacy
// PowerBuilder app: see migrations/20260916_birktracker_archive.sql.
app.use('/birk-tracker-clear-arrived', require('./routes/birk-tracker-clear-arrived')); // WRITES: fully-arrived lines → archive
app.use('/birk-tracker-archive', require('./routes/birk-tracker-archive'));             // READ ONLY: what has been cleared, by batch
app.use('/birk-tracker-restore', require('./routes/birk-tracker-restore'));             // WRITES: archive → book (whole batch, or lines)

// Analytics module. Birk Availability: a daily snapshot of Birkenstock core-size availability (Full = styles with all 3 core sizes in
// FREE stock; the Google-Ads push/scale-back gauge). GET reads the stored history; POST recomputes + upserts today's row (manual
// Update). Called "Birk Tracker" until Sep 2026 — renamed to end the clash with the order-book module above.
app.use('/birk-availability', require('./routes/birk-availability'));         // GET: stored daily snapshot history (trend)
app.use('/birk-availability-update', require('./routes/birk-availability-update')); // POST: recompute + upsert today's snapshot, prune >2yr
// Stock vs Sales: units owned at the end of each week/month (stock_daily, written nightly by scripts/stock-daily.js) beside units sold
// (live from `sales`, all channels, net of returns). Replaced the Stock Position gauge and its "Update now" snapshot (2026-10-09).
app.use('/analytics-stock-sales', require('./routes/analytics-stock-sales'));   // GET: READ ONLY
app.use('/analytics-stock-sitting', require('./routes/analytics-stock-sitting'));   // GET: READ ONLY
app.use('/analytics-slow-sizes', require('./routes/analytics-slow-sizes'));       // GET: READ ONLY
app.use('/analytics-deep-sizes', require('./routes/analytics-deep-sizes'));       // GET: READ ONLY — deep sellers (utils/deepSizes.js)
app.use('/analytics-stock-ladder', require('./routes/analytics-stock-ladder'));     // GET: READ ONLY — the Stock ladder (utils/stockLadder.js)
app.use('/overstock-list', require('./routes/overstock-list'));                     // GET: READ ONLY — every Overstocked SKU with its figures + prices (Overstock screen)
app.use('/clearance-list', require('./routes/clearance-list'));                         // GET: READ ONLY — the Clearance screen (utils/clearanceList.js)
app.use('/clearance-amz-lookup', require('./routes/clearance-amz-lookup'));             // POST: READ ONLY — Clearance: find sizes in Amazon's catalogue by barcode (utils/amzBarcodeLookup.js)
app.use('/list-decisions', require('./routes/list-decisions'));                   // GET: READ ONLY — Deep sellers / Clearance decisions
app.use('/list-decision-set', require('./routes/list-decision-set'));             // POST: WRITES list_decision (+ bclog)
app.use('/list-decision-clear', require('./routes/list-decision-clear'));         // POST: WRITES list_decision (delete, + bclog)
app.use('/analytics-style-sizes', require('./routes/analytics-style-sizes'));       // GET: READ ONLY
// Sell-through: the unit ledger — pairs in, out and held, each pair dated oldest-sells-first (utils/unitAge.js, nothing stored).
app.use('/analytics-sell-through', require('./routes/analytics-sell-through'));     // GET: READ ONLY
app.use('/analytics-stock-position', require('./routes/analytics-stock-position')); // GET: READ ONLY
// Revenue: 12 months by channel against the 12 before — the breakdown behind Repricing's "12m revenue" box.
app.use('/analytics-revenue', require('./routes/analytics-revenue'));                 // GET: READ ONLY
app.use('/analytics-revenue-months', require('./routes/analytics-revenue-months'));   // GET: READ ONLY — its Profit tile, month by month
app.use('/pricing-sitting-list', require('./routes/pricing-sitting-list'));         // GET: READ ONLY — Repricing list of the sitting styles
app.use('/shopify-clearance-list', require('./routes/shopify-clearance-list'));       // GET: what is in the clearance collection now (collection_member)
app.use('/shopify-clearance-set', require('./routes/shopify-clearance-set'));         // POST: WRITES SHOPIFY TAGS — put chosen styles in / take them out of the clearance collection
app.use('/collection-list', require('./routes/collection-list'));                     // GET: the collections (tags) with style counts
app.use('/collection-styles', require('./routes/collection-styles'));                 // GET: every live / tagged style with its tags, for the Collections screen
app.use('/collection-create', require('./routes/collection-create'));                 // POST: new collection tag (DB only; the owner builds the Shopify collection)
app.use('/collection-tag-set', require('./routes/collection-tag-set'));               // POST: WRITES SHOPIFY TAGS + collection_member — tag / untag chosen styles

// --- Prospects (2026-10-21): the shared notepad of possible NEW products found on Amazon. Light on purpose; a delete is a real delete.
// Nothing here touches our products or prices — the only link to our stock is the read-only DUPLICATE check (amzfeed ASINs).
app.use('/prospect-list', require('./routes/prospect-list'));               // GET: every line + its checks, notes and "have it" — READ ONLY
app.use('/prospect-asin-check', require('./routes/prospect-asin-check'));   // GET ?asin: on the list already / one of ours? — READ ONLY
app.use('/prospect-save', require('./routes/prospect-save'));               // POST: add / edit a line — WRITES prospect
app.use('/prospect-check-add', require('./routes/prospect-check-add'));     // POST: rank / price / sellers seen — WRITES prospect_check
app.use('/prospect-note-add', require('./routes/prospect-note-add'));       // POST: a note on a line — WRITES prospect_note
app.use('/prospect-delete', require('./routes/prospect-delete'));           // POST: delete a line / check / note for good — WRITES
app.use('/prospect-archive', require('./routes/prospect-archive'));         // POST: archive a line as Ordered / Dropped (+ purge > 6 months) — WRITES
app.use('/prospect-reopen', require('./routes/prospect-reopen'));           // POST: an archived line back onto the list — WRITES prospect
app.use('/prospect-amazon-search', require('./routes/prospect-amazon-search')); // GET ?q, brand: Amazon search — rank, Buy Box, sellers, supplier stock — READ ONLY
app.use('/prospect-check-amazon', require('./routes/prospect-check-amazon'));   // POST: read the line's listing from Amazon, save it as a check — WRITES prospect_check
app.use('/supplier-prospects', require('./routes/supplier-prospects'));         // GET: Rieker list — styles we can get, how they sell on Amazon — READ ONLY
// Rieker stock (owner, 2026-12-08): Products & stock's button for "load the Rieker list" — rules utils/supplierStockUpdate.js.
app.use('/supplier-stock-update', require('./routes/supplier-stock-update'));   // POST pdf: load the list + Can't get, then Amazon ranks (background) — WRITES
app.use('/supplier-stock-update-status', require('./routes/supplier-stock-update-status')); // GET: the run, and what's stored — READ ONLY
// Size gaps (2026-11-08): sizes missing from styles we sell, as SKU prospects — rules utils/sizeGaps.js, reached from Prospects.
app.use('/size-gaps', require('./routes/size-gaps'));                       // GET: the list + Prospects' link count — READ ONLY
app.use('/size-gap-mark', require('./routes/size-gap-mark'));               // POST: Park 3/6 months · Not made · Ordered — WRITES size_gap_mark (+ bclog)
app.use('/size-gap-release', require('./routes/size-gap-release'));         // POST: release marks — WRITES size_gap_mark (delete, + bclog)

// --- New sizes (2026-10-25; built for the Today screen, removed 2026-10-26): Daily's New stuff / Prospects counts and New Additions'
// list (utils/processMap.js has the rules).
app.use('/process-overview', require('./routes/process-overview'));                   // GET: prospects total + new SKUs (first Goods In in 90 days) — READ ONLY
app.use('/sku-health-overview', require('./routes/sku-health-overview'));             // GET: sellers (90d), in stock, not sold 12m — Admin screen — READ ONLY
app.use('/sku-health-history', require('./routes/sku-health-history'));              // GET: last 52 weeks + this one, worked out live from sales — Admin screen — READ ONLY
app.use('/pricing-all-list', require('./routes/pricing-all-list'));                     // GET: Shopify Pricing home — every in-stock Shopify style — READ ONLY
app.use('/amz-all-list', require('./routes/amz-all-list'));                             // GET: Amazon Pricing home — every in-stock FBA SKU — READ ONLY
// --- AMZ loaded (2026-10-26): styles held locally with no size on Amazon, Birkenstock left out, with a "looked at" review date.
app.use('/amz-loaded-list', require('./routes/amz-loaded-list'));                       // GET: styles not on Amazon yet — READ ONLY
app.use('/amz-loaded-review', require('./routes/amz-loaded-review'));                   // POST: mark looked at — WRITES skusummary.next_amz_load_review

// The production read on the same screen: creations per month from product_event_log (which survives a delete, unlike
// skusummary.created_at), this year against last.
app.use('/analytics-new-additions-trend', require('./routes/analytics-new-additions-trend'));
// Activity Log: read-only view of `bclog`, the "who did what, when" ledger written by both bcweb and PowerBuilder. Search + filters.
app.use('/analytics-activity-log', require('./routes/analytics-activity-log'));

// Brands module — revenue/profit per brand over a long window (12 or 6 months) against the window before it. Skechers is excluded
// outright and the sub-1%-of-revenue tail folds into one "Others" row; both rules live in the route.
app.use('/brand-overview', require('./routes/brand-overview'));   // GET: per-brand revenue, profit, margin, units + prior-period deltas
// Price Changes: recent price moves across BOTH channels (before->after, who/when) + units sold since each change. Filterable by
// channel (all/shp/amz) and user; per-channel limit. Read-only.
app.use('/analytics-change-impact', require('./routes/analytics-change-impact'));
// Ad efficiency — one row per month: units, Shopify net profit, Google spend, and the SHARE of that profit which survived it. The
// share is the point: 2026 grew on every measure the business normally watches while it fell 57% -> 8% between March and August,
// and nothing else on the platform is shaped to show that. Absolute spend is the wrong yardstick in both directions.
app.use('/analytics-ad-efficiency', require('./routes/analytics-ad-efficiency'));
// Sales: the windowed sales ledger (raw lines + a net-profit summary). Filter by channel (all/shp/amz) and window (today/…/90d/custom),
// search to one product, returns included & netted. Read-only; the front end builds the CSV export from these rows.
app.use('/analytics-sales', require('./routes/analytics-sales'));
// Ad Daily: one row per day — what Google spent, what Shopify sold — over a short series with one total across it. Replaced Ad
// Payback (2026-09-10), whose per-style rows and trailing 30-day columns put two time periods on one row and could not be explained
// to staff. Fills the gap between Ad Efficiency (monthly, too slow to show a decision working) and the Google Ads grid (per style,
// never totals the book). No kept column on a ROW: daily units are a small count and the swing would be noise. Read-only.
app.use('/analytics-ad-daily', require('./routes/analytics-ad-daily'));

// Winners screen — the business as a portfolio of earning assets, read from the STORED status tags. (GET /portfolio-winners and
// GET /portfolio-contenders, both computed live, were removed 2026-09-25 — see utils/portfolio.js.)
// "Update now" — the deliberate act that RE-TAGS every style's portfolio status. (It also recorded a status trend point until
// 2026-09-25, when the trend was removed.) Viewing a screen never writes.
app.use('/portfolio-snapshot-update', require('./routes/portfolio-snapshot-update')); // POST: re-tag statuses
// The Winners screen's own source since 2026-09-24: the STORED portfolio status tags (skusummary.portfolio_status), the tagged
// winners for the bar dial + brands. Read-only; "Update now" above is what writes the tags.
app.use('/portfolio-status', require('./routes/portfolio-status'));                   // GET: status counts, tagged winners
// Back Office → Seasons: every style's season beside its year of monthly sales, and a bulk season setter. Season decides whether a high
// earner is a WINNER or HARVEST out of season (utils/portfolioStatus.js). The setter does NOT re-tag — the screen offers Update now after.
app.use('/product-seasons', require('./routes/product-seasons'));                     // GET: styles, season, units per month, suggestion
app.use('/product-season-bulk', require('./routes/product-season-bulk'));             // POST {groupids, season}: set season in bulk

// --- Order sync (the "Update orders" button) ---
// One POST runs the whole order run for every sales channel (utils/orderChannels.js) — orders, sales, archive, pick allocation,
// cleanup — in a single transaction. The cron runs the same code: scripts/order-sync.js -> utils/orderSync.js runOrderSync().
app.use('/order-sync', require('./routes/order-sync'));           // POST: run it now — WRITES
app.use('/order-sync-last', require('./routes/order-sync-last')); // GET: when orders were last updated (button or cron) — READ ONLY

// --- Social (Marketing -> Social): compose, queue and publish to the Facebook Page ---
// Publishing itself is NOT here: it lives in utils/socialPublish.js, called by BOTH the cron sweep
// (scripts/social-publish-sweep.js) and /social-post-publish-now, so there is only ever one implementation of "post this".
app.use('/social-asset-upload', require('./routes/social-asset-upload'));     // POST multipart: image -> one.com -> social_asset  WRITES
app.use('/social-asset-download', require('./routes/social-asset-download')); // GET: proxy an asset back with Content-Disposition READ ONLY
app.use('/social-post-create', require('./routes/social-post-create'));       // POST: compose a post + its per-platform targets WRITES
app.use('/social-posts', require('./routes/social-posts'));                   // GET: the Queue (posts + targets + counts) READ ONLY
app.use('/social-post-cancel', require('./routes/social-post-cancel'));       // POST: SCHEDULED targets -> CANCELLED       WRITES
app.use('/social-post-publish-now', require('./routes/social-post-publish-now')); // POST: fire one target now (Retry)      WRITES

// --- Finance -> Month End: close the books and produce the two QuickFile import files (docs/finance-month-end-spec.md) ---
// Replaces the PowerBuilder Finance window (CALCULATE Accounts + QUICKFILE Invoice). STATELESS by decision (owner, 2026-09-11):
// no tables, no history, nothing stored between the two calls. Both routes are READ ONLY — the only DB reads are skusummary.tax for
// the VAT treatment and the stock valuation. Uploads are identified by HEADER, never filename, which retires two rename rituals:
// Amazon's 'AMAZON-Sales.csv' and PayPal's exact-case 'Download.CSV'.
app.use('/finance-calculate', require('./routes/finance-calculate')); // POST multipart: files + typed figures -> the month  READ ONLY
app.use('/finance-quickfile', require('./routes/finance-quickfile')); // POST multipart: figures -> the CSVs as text         READ ONLY
app.use('/finance-car', require('./routes/finance-car'));             // GET ?month -> car mileage total from the Sheet     READ ONLY
app.use('/finance-car-sheet', require('./routes/finance-car-sheet'));  // GET -> the mileage sheet's URL (for the Open button)  READ ONLY

// Fallback for unknown routes — still return the return_code envelope, not a bare 404.
app.use((req, res) => {
  res.json({ return_code: 'NOT_FOUND', message: `No such endpoint: ${req.method} ${req.originalUrl}` });
});

const PORT = process.env.PORT || 3020;
app.listen(PORT, () => {
  logger.info(`[server] Brookfield API listening on port ${PORT} (NODE_ENV=${process.env.NODE_ENV || 'development'})`);
});
