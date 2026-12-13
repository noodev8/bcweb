/*
=======================================================================================================================================
Module: utils/shopify.js
=======================================================================================================================================
Purpose: The ONE place the bcweb server talks to the Shopify Admin API. Mirrors utils/sftp.js: a thin wrapper, credentials from
         config.shopify (env only — no hard-coded secrets), a clear Error if the config is incomplete so the calling route can return a
         meaningful return_code instead of a raw fetch failure.

         This replaces the legacy "Full/Standard product CSV" upload. The core is upsertProduct(groupid): it reads the product + its
         sizes/title/price/image from OUR database (the source of truth) and pushes them to Shopify with the GraphQL `productSet`
         mutation — a single, idempotent create-or-update of a product WITH all its option values and variants. Because productSet is
         keyed on `handle` and is idempotent, the SAME call:
           - creates a brand-new product (the old "Full" CSV), and
           - reconciles an existing product's variant list when a size is added/removed (the old "Standard" CSV).

         Identity mapping (proven by the existing Python scripts in C:\scripts):
           - product  <-> skusummary.handle
           - variant  <-> skumap.code  (= the Shopify variant SKU, e.g. '0151181-ARIZONA-36')
           - size     <-> Option1 "Size", value = the size display string ('36 EU / 3.5 UK')
           - price/rrp <-> skusummary.shopifyprice / rrp  (Shopify price / compareAtPrice) — except a size with its OWN price
                           (shopify_size_price, utils/sizePrice.js, 2026-11-08): that price, the RRP as compareAtPrice as usual
           - barcode  <-> skumap.ean with the legacy trailing 'B' stripped
         After a successful push we cache each returned variant id back into skumap.variantlink ('<id>V'), exactly like
         price_update2.py's update_variant_links_in_database, so downstream lookups stay fast.

         Scope note: this does NOT set inventory quantities. Stock is owned by utils/shopifyStockSync.js (end of every Update
         Orders since 2026-11-08 — it replaced the Python update_shopify_inventory.py; a new product's sizes get their stock on the
         next run). productSet here only establishes the product/variants/price/barcode/title/image. Ongoing PRICE
         re-sync is a separate, deferred decision — the price sent here is just the initial one a variant must have to exist.

         Nothing in this module runs until a route calls it. Wiring it into the "enable Shopify" toggle / product-sizes is the next step.
=======================================================================================================================================
*/

const { query } = require('../database');
const { safeNumeric } = require('./sql');
const { activeSizePrices } = require('./sizePrice');
const { colourFromTitle, colourMetafield } = require('./shopifyColour');
const config = require('../config/config');
const logger = require('./logger');

// Public image host that backs images.brookfieldcomfort.com (the same URL the site + Google feed use). imagename is a bare filename.
const IMAGE_BASE = 'https://images.brookfieldcomfort.com';

// Storefront collection we cross-link from every NEW Birkenstock product's seeded description (see buildSeedDescription).
const BIRKENSTOCK_COLLECTION_URL = 'https://brookfieldcomfort.com/collections/birkenstock';

// A coded error we can throw and let the route map to a return_code (mirrors the { e.code } pattern used across the routes).
function coded(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

// True when all the creds needed for a call are present. Routes use this to short-circuit with SHOPIFY_NOT_CONFIGURED.
function isConfigured() {
  const { shop, accessToken } = config.shopify;
  return Boolean(shop && accessToken);
}

// Throw a clear, actionable error if we're missing creds (named like the .env vars) BEFORE we attempt any network call.
function requireConfig() {
  const { shop, accessToken, apiVersion } = config.shopify;
  const missing = [];
  if (!shop) missing.push('SHOPIFY_SHOP');
  if (!accessToken) missing.push('SHOPIFY_ACCESS_TOKEN');
  if (missing.length) {
    throw coded('SHOPIFY_NOT_CONFIGURED', `Shopify not configured — missing ${missing.join(', ')} in .env`);
  }
  return { shop, accessToken, apiVersion };
}

/*
 * shopifyGraphQL(queryStr, variables)
 * Low-level POST to the Admin GraphQL endpoint. Copies the resilience the Python scripts use: retry on HTTP 429 (rate limit) with a
 * short backoff. Throws on transport failure or GraphQL top-level errors (the schema-level "errors" array). Returns response.data.
 * userErrors (the mutation's own validation errors) are left for the caller to inspect — they are data, not transport failures.
 */
async function shopifyGraphQL(queryStr, variables = {}) {
  const { shop, accessToken, apiVersion } = requireConfig();
  const url = `https://${shop}.myshopify.com/admin/api/${apiVersion}/graphql.json`;
  const headers = {
    'X-Shopify-Access-Token': accessToken,
    'Content-Type': 'application/json'
  };
  const payload = JSON.stringify({ query: queryStr, variables });

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body: payload });
    } catch (err) {
      // Network/DNS/timeout — genuine transport failure. Surface a coded error the route can report.
      throw coded('SHOPIFY_PUSH_FAILED', `Shopify request failed: ${err.message}`);
    }

    if (res.status === 429 && attempt < maxAttempts) {
      const retryAfter = Number(res.headers.get('Retry-After')) || 5;
      logger.info(`[shopify] rate limited (429), retrying in ${retryAfter}s (attempt ${attempt}/${maxAttempts})`);
      await new Promise((r) => setTimeout(r, retryAfter * 1000));
      continue;
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw coded('SHOPIFY_PUSH_FAILED', `Shopify HTTP ${res.status}: ${text.slice(0, 500)}`);
    }

    const json = await res.json();
    if (json.errors) {
      // Schema-level errors (bad query, wrong field, throttled cost) — not per-record validation.
      throw coded('SHOPIFY_PUSH_FAILED', `Shopify GraphQL errors: ${JSON.stringify(json.errors).slice(0, 500)}`);
    }
    return json.data;
  }
  throw coded('SHOPIFY_PUSH_FAILED', 'Shopify rate limit retries exhausted');
}

/*
 * buildProductSetInput(product, sizes, { status, isNew, productId })
 * PURE mapping from our DB shape to a ProductSetInput. No network — unit-testable in isolation. Faithful to the legacy CSV:
 *   - one Option: "Size"; its values are the size-display strings in saved order.
 *   - one variant per size: SKU = code (on inventoryItem), price + compareAtPrice from variantPrice (the style price with "was" = rrp only
 *     if > price, else null to clear — or a size's OWN price against the style price, s.sizePrice, utils/sizePrice.js),
 *     barcode = the (already 'B'-stripped) barcode, inventory policy DENY, taxable false, requires shipping, weight 0 kg, tracked.
 *   - images: our product_images gallery, keeping live Shopify media we don't hold (see buildFiles).
 *
 * NEW vs EDIT — the ONE real difference (owner's legacy "Full" vs "Standard" CSV):
 *   - NEW (isNew): include descriptionHtml — see buildSeedDescription (delivery promise, Birkenstock collection link, then the legacy
 *     "Stock Code: <groupid>" line). This is the placeholder the owner fleshes out in the Shopify UI; mirrors the Full CSV's Body (HTML).
 *   - EDIT (!isNew): OMIT descriptionHtml entirely so the owner's hand-written Shopify description is preserved (the Standard CSV had
 *     no Body (HTML) column). Also pass productId as `id` so productSet UPDATES that product rather than trying to create a duplicate.
 * Everything else (title, image, sizes, price, barcode, vendor, type) is sent in both, exactly like the two CSVs.
 * Caller is responsible for the price>0 guard; this function assumes a valid price string is passed.
 */
/*
 * buildSeedDescription(product)
 * The descriptionHtml we seed on a NEW product only (see the NEW vs EDIT note below). Three blocks, in this order:
 *   1. the next-day delivery promise (every product — it's a store-wide service, not a brand thing);
 *   2. for Birkenstock only, a link to the Birkenstock collection (cross-sell; the owner asked for it as standard on the brand);
 *   3. the legacy "Stock Code: <groupid>" line, kept last exactly as before so the owner still finds it where they expect it.
 * The owner rewrites the middle of this in the Shopify UI; we never resend it on an edit, so nothing here can clobber their copy.
 */
function buildSeedDescription(product) {
  const parts = [
    '<p>Order by 2pm Mon - Fri for NEXT DAY delivery on this item.</p>'
  ];
  // Brand is free text on skusummary, so match loosely rather than on an exact value.
  if (String(product.brand || '').toLowerCase().includes('birkenstock')) {
    parts.push(`<p><a href="${BIRKENSTOCK_COLLECTION_URL}">Shop all Birkenstock</a></p>`);
  }
  parts.push(`<p>Stock Code: ${product.groupid}</p>`);
  return parts.join('\n');
}

/*
 * variantPrice({ price, rrp, sizePrice }) -> { price: '36.95', compareAtPrice: '50.00' | null }
 * THE rule for what a variant's price and "was" price are on Shopify. One function, so the push (buildProductSetInput) and the drift check
 * (scripts/shopify-price-check.js) can never disagree about what Shopify SHOULD show.
 *   - the price is the size's OWN price when it has one in force (utils/sizePrice.js — passed only while below the style price and
 *     in stock), else the style price;
 *   - compareAtPrice is the RRP when it is above that price, for EVERY size — a size price included (owner, 2026-11-08: "Its simply
 *     £45 from a £90 RRP" — the style price crossed out made no sense to a customer); null clears a stale "was" price (see the note
 *     in buildProductSetInput).
 * A sizePrice at or above the style price is ignored here too (belt and braces — sizePrice.ACTIVE_SQL already leaves it out).
 */
function variantPrice({ price, rrp, sizePrice = null }) {
  const own = sizePrice !== null && sizePrice !== undefined && Number(sizePrice) > 0 && Number(sizePrice) < Number(price);
  const sell = own ? Number(sizePrice) : Number(price);
  const hasRrp = rrp !== null && rrp !== undefined && Number(rrp) > sell;
  return { price: sell.toFixed(2), compareAtPrice: hasRrp ? Number(rrp).toFixed(2) : null };
}

function buildProductSetInput(product, sizes, { status = 'ACTIVE', isNew = true, productId = null, gallery = [], liveMedia = null, dropMediaIds = [] } = {}) {
  const productOptions = [
    { name: 'Size', values: sizes.map((s) => ({ name: s.sizeDisplay })) }
  ];

  const variants = sizes.map((s) => {
    // Per size: a size with its own price (s.sizePrice, utils/sizePrice.js) shows it against the style price; the rest the style price.
    const { price: priceStr, compareAtPrice: compareAt } = variantPrice({ price: product.price, rrp: product.rrp, sizePrice: s.sizePrice });
    const variant = {
      optionValues: [{ optionName: 'Size', name: s.sizeDisplay }],
      price: priceStr,
      taxable: false,
      inventoryPolicy: 'DENY',
      inventoryItem: {
        sku: s.code,
        tracked: true,
        requiresShipping: true,
        measurement: { weight: { value: 0, unit: 'KILOGRAMS' } }
      }
    };
    // Always send it: null CLEARS a stale "was" price. Omitting it left Shopify's old value in place, so an RRP lowered to (or below)
    // the price never reached the store — M291AP showed "was £40" against a £50 price for a week (fixed 2026-10-13).
    variant.compareAtPrice = compareAt;
    if (s.barcode) variant.barcode = s.barcode;
    return variant;
  });

  const input = {
    handle: product.handle,
    title: product.title,
    vendor: product.brand || undefined,
    productType: product.producttype || undefined,
    status,
    productOptions,
    variants
  };

  // EDIT: target the existing product by id so productSet updates it (not creates a duplicate).
  if (productId) input.id = productId;

  // NEW only: seed the placeholder description. On EDIT we deliberately send nothing here so the owner's real Shopify description stays.
  if (isNew) input.descriptionHtml = buildSeedDescription(product);

  const files = buildFiles({ isNew, product, gallery, liveMedia, dropMediaIds });
  if (files) input.files = files;

  return input;
}

/*
 * buildFiles({ isNew, product, gallery, liveMedia, dropMediaIds }) -> the productSet `files` list, or undefined to leave images alone.
 *
 * productSet treats `files` as the product's WHOLE gallery: whatever is not in the list is deleted from Shopify. Until 2026-10-13 we sent
 * just the DB main image, so every price apply silently wiped the extra images added in the Shopify UI (171 of 196 repriced in-stock
 * products were down to one image). Since then OUR table product_images holds the gallery (docs/product-images-plan.md) and is what we send:
 *   - gallery row already on Shopify (shopify_media_id still live)  -> { id }  (kept as is — no re-download, no duplicate)
 *   - gallery row not on Shopify yet / its media was removed there   -> { originalSource: our one.com URL }  (BCWEB wins: it comes back)
 *   - live Shopify media we DON'T hold (added in the Shopify UI)      -> { id } at the END — never deleted by a push (owner's safety net).
 *     Except dropMediaIds: media BCWEB itself just removed or replaced, which must go.
 * Fallbacks: liveMedia === null (gallery can't be passed back whole, see readProductMedia) -> undefined (touch nothing). No gallery rows
 * (product not seeded yet) -> keep Shopify's media as they are, or the main image if it has none. NEW product -> our rows, else the main.
 * PURE — the caller records the media ids Shopify hands back (upsertProduct), so the next push can send { id }.
 */
function buildFiles({ isNew, product, gallery, liveMedia, dropMediaIds }) {
  const ours = (r) => ({ originalSource: `${IMAGE_BASE}/${r.filename}`, contentType: 'IMAGE', alt: r.alt || product.title || '' });
  const mainFile = product.imagename
    ? { originalSource: `${IMAGE_BASE}/${product.imagename}`, contentType: 'IMAGE', alt: product.title || '' }
    : null;

  if (isNew) {
    if (gallery.length) return gallery.map(ours);
    return mainFile ? [mainFile] : undefined;
  }
  if (liveMedia === null) return undefined;
  if (!gallery.length) {
    if (liveMedia.length) return liveMedia.map((id) => ({ id }));
    return mainFile ? [mainFile] : undefined;
  }

  const live = new Set(liveMedia);
  const held = new Set(gallery.map((r) => r.shopify_media_id).filter(Boolean));
  const drop = new Set(dropMediaIds || []);
  const fromGallery = gallery.map((r) => (r.shopify_media_id && live.has(r.shopify_media_id) ? { id: r.shopify_media_id } : ours(r)));
  const unknown = liveMedia.filter((id) => !held.has(id) && !drop.has(id)).map((id) => ({ id }));
  return [...fromGallery, ...unknown];
}

const PRODUCT_BY_HANDLE_QUERY = `
  query productByHandle($q: String!) {
    products(first: 5, query: $q) { nodes { id handle } }
  }
`;

/*
 * findProductIdByHandle(handle)
 * Returns the Shopify product GID for an exact handle, or null if the store has no such product. Used to decide NEW vs EDIT (and to
 * pass the id into productSet for an update). Handles are unique, but `query:"handle:..."` is a search, so we confirm an EXACT match
 * rather than trusting the first fuzzy hit.
 */
async function findProductIdByHandle(handle) {
  const data = await shopifyGraphQL(PRODUCT_BY_HANDLE_QUERY, { q: `handle:${handle}` });
  const nodes = (data.products && data.products.nodes) || [];
  const exact = nodes.find((n) => n.handle === handle);
  return exact ? exact.id : null;
}

const PRODUCT_MEDIA_QUERY = `
  query productMedia($id: ID!) {
    product(id: $id) { media(first: 250) { nodes { id mediaContentType } } }
  }
`;

// Media types whose id is a File id, so productSet's `files: [{ id }]` can keep them. An EXTERNAL_VIDEO (YouTube/Vimeo link) is not a
// File and can't be passed back by id.
const KEEPABLE_MEDIA = new Set(['IMAGE', 'VIDEO', 'MODEL_3D']);

/*
 * readProductMedia(productId)
 * The product's current gallery as an ordered list of media ids, for buildProductSetInput to send back on an edit so nothing is deleted.
 * Returns null when the gallery can't be passed back whole (an external video, or 250+ items) — the caller then sends no `files` at all,
 * because a partial list would delete the rest.
 */
async function readProductMedia(productId) {
  const data = await shopifyGraphQL(PRODUCT_MEDIA_QUERY, { id: productId });
  const nodes = (data.product && data.product.media && data.product.media.nodes) || [];
  if (nodes.length >= 250 || nodes.some((m) => !KEEPABLE_MEDIA.has(m.mediaContentType))) {
    logger.error(`[shopify] ${productId}: gallery can't be passed back by id (${nodes.length} items) — leaving images untouched`);
    return null;
  }
  return nodes.map((m) => m.id);
}

const PRODUCT_SET_MUTATION = `
  mutation productSet($input: ProductSetInput!) {
    productSet(input: $input) {
      product {
        id
        handle
        variants(first: 250) { nodes { id sku } }
        media(first: 250) { nodes { id } }
      }
      userErrors { field message code }
    }
  }
`;

/*
 * PUBLISHING (sales channels) — the step productSet cannot do.
 *
 * `status: ACTIVE` only means "not draft, not archived". It says NOTHING about which sales channels the product is published to, and
 * ProductSetInput has no field for publications. So every product this module CREATED between 2026-07-08 and 2026-08-18 landed ACTIVE
 * but published to nothing: invisible on the Online Store and absent from the Google & YouTube channel, so Merchant Center had nothing
 * to advertise. The owner was fixing each one by hand in the Shopify UI (Publishing -> All channels).
 *
 * We deliberately do NOT hardcode the channel list. `publications(first: 50)` asks Shopify what the store has RIGHT NOW, and we publish
 * to all of it — so adding a channel in Shopify needs no code change here and nobody has to remember this file exists. As of 2026-08-18
 * that resolves to the six the owner ticks by hand: Online Store, Facebook & Instagram, Google & YouTube, Shop, TikTok, Inbox. (The
 * "Regions"/market catalog and "Agentic" entries visible in the UI are not product publications — a hand-published product's
 * resourcePublicationsV2 lists only those six — so there is nothing missing here.)
 *
 * Needs read_publications + write_publications on SHOPIFY_ACCESS_TOKEN (added to the custom app 2026-08-18).
 */
const PUBLICATIONS_QUERY = `
  query publications {
    publications(first: 50) { nodes { id name } }
  }
`;

const PUBLISHABLE_PUBLISH_MUTATION = `
  mutation publishablePublish($id: ID!, $input: [PublicationInput!]!) {
    publishablePublish(id: $id, input: $input) {
      userErrors { field message }
    }
  }
`;

/*
 * publishToAllChannels(productId)
 * Publish one product to every publication the store currently has. NEVER THROWS — the product already exists and our DB is already
 * correct by the time this runs, so a publishing failure must not turn a successful create into a failure. It reports instead, and the
 * operator can fall back to the manual toggle for that one product.
 * Returns { published: <count>, channels: [names] } or { published: 0, error, message }.
 */
async function publishToAllChannels(productId) {
  try {
    const pubData = await shopifyGraphQL(PUBLICATIONS_QUERY);
    const pubs = (pubData.publications && pubData.publications.nodes) || [];
    if (!pubs.length) {
      // No publications at all is not an error we can act on, but it IS worth seeing in the log — it usually means a missing scope.
      logger.error('[shopify] publishToAllChannels: store returned no publications (read_publications scope missing?)');
      return { published: 0, error: 'NO_PUBLICATIONS', message: 'Shopify returned no publications' };
    }

    // publishablePublish is idempotent: re-publishing to a channel the product is already on is a no-op, not an error.
    const data = await shopifyGraphQL(PUBLISHABLE_PUBLISH_MUTATION, {
      id: productId,
      input: pubs.map((p) => ({ publicationId: p.id }))
    });

    const errs = (data.publishablePublish && data.publishablePublish.userErrors) || [];
    if (errs.length) {
      const msg = errs.map((e) => `${(e.field || []).join('.')}: ${e.message}`).join('; ');
      logger.error(`[shopify] publish failed for ${productId}: ${msg}`);
      return { published: 0, error: 'SHOPIFY_USER_ERRORS', message: msg };
    }

    const names = pubs.map((p) => p.name);
    logger.info(`[shopify] published ${productId} to ${names.length} channels: ${names.join(', ')}`);
    return { published: names.length, channels: names };
  } catch (err) {
    logger.error(`[shopify] publish failed for ${productId}: ${err.code || ''} ${err.message}`);
    return { published: 0, error: err.code || 'SHOPIFY_PUSH_FAILED', message: err.message };
  }
}

/*
 * upsertProduct(groupid, { status })
 * The main entry point. Reads the product from OUR DB, builds the input, calls productSet, then caches variant ids back into
 * skumap.variantlink. Throws a coded error on any problem so the route can map it to a return_code:
 *   NOT_FOUND | NO_SIZES | PRICE_REQUIRED | SHOPIFY_NOT_CONFIGURED | SHOPIFY_PUSH_FAILED | SHOPIFY_USER_ERRORS
 * Returns { productId, handle, variantCount, isNew } on success (isNew = it was created, not updated).
 *
 * NOTE: DB and Shopify cannot share one transaction (different systems). The DB is already the source of truth by the time this runs;
 * this pushes that truth outward. If the push fails the DB is untouched and the caller can safely retry (productSet is idempotent).
 */
async function upsertProduct(groupid, { status = 'ACTIVE', dropMediaIds = [] } = {}) {
  requireConfig(); // fail fast with SHOPIFY_NOT_CONFIGURED before doing DB work

  // Header — same tables/derivations as product-get. safeNumeric guards the legacy VARCHAR price columns (NULL on junk).
  const header = await query(`
    SELECT
      ss.handle,
      ss.brand,
      ss.imagename,
      a.producttype,
      t.shopifytitle                     AS title,
      ${safeNumeric('ss.shopifyprice')}  AS price,
      ${safeNumeric('ss.rrp')}           AS rrp
    FROM skusummary ss
    LEFT JOIN title t      ON t.groupid = ss.groupid
    LEFT JOIN attributes a ON a.groupid = ss.groupid
    WHERE ss.groupid = $1
  `, [groupid]);

  if (header.rows.length === 0) throw coded('NOT_FOUND', `No product with groupid ${groupid}`);
  const h = header.rows[0];

  // Price guard — a variant cannot exist without a price, and we must never push a live product at 0.00 (the open "unpriced product"
  // decision). Refuse rather than create something mispriced.
  if (h.price === null || Number(h.price) <= 0) {
    throw coded('PRICE_REQUIRED', 'Set a Shopify price greater than 0 before pushing this product to Shopify');
  }
  if (!h.handle) throw coded('NOT_FOUND', `Product ${groupid} has no handle`);
  if (!h.title) throw coded('NOT_FOUND', `Product ${groupid} has no title`);

  // Sizes — same read as product-get (barcode 'B'-stripped, size display de-prefixed, in saved order).
  const sizeRes = await query(`
    SELECT
      code,
      NULLIF(regexp_replace(ean, 'B$', ''), '')    AS barcode,
      regexp_replace(optionsize, '^[0-9]+--', '')  AS sizedisplay
    FROM skumap
    WHERE groupid = $1 AND COALESCE(deleted, 0) = 0
    ORDER BY (split_part(optionsize, '--', 1))::int
  `, [groupid]);

  if (sizeRes.rows.length === 0) throw coded('NO_SIZES', `Product ${groupid} has no sizes to push`);
  // Size prices in force right now (utils/sizePrice.js — below the style price and in stock). Read HERE, in the one choke point every
  // push goes through, so no price change, image save or size edit can ever wipe a size price off Shopify.
  const own = await activeSizePrices({ query }, groupid);
  const sizes = sizeRes.rows.map((s) => ({
    code: s.code,
    barcode: s.barcode || null,
    sizeDisplay: s.sizedisplay || null,
    sizePrice: own.has(s.code) ? own.get(s.code) : null
  }));

  const product = {
    groupid,
    handle: h.handle,
    title: h.title,
    brand: h.brand || null,
    producttype: h.producttype || null,
    imagename: h.imagename || null,
    price: Number(h.price),
    rrp: h.rrp === null ? null : Number(h.rrp)
  };

  // Ground truth for NEW vs EDIT: does the store already have this handle? If so we UPDATE it (and must NOT resend the description,
  // which the owner curates in the Shopify UI). If not, this is a fresh create and we seed the "Stock Code: <groupid>" placeholder.
  const existingId = await findProductIdByHandle(product.handle);
  const isNew = !existingId;

  // Images: our gallery (product_images, main first) + on an edit the live Shopify media, so the push keeps what we don't hold (buildFiles).
  const galleryRes = await query(`
    SELECT id, position, filename, alt, shopify_media_id FROM product_images WHERE groupid = $1 ORDER BY position
  `, [groupid]);
  const gallery = galleryRes.rows;
  const liveMedia = isNew ? [] : await readProductMedia(existingId);

  const input = buildProductSetInput(product, sizes, { status, isNew, productId: existingId, gallery, liveMedia, dropMediaIds });
  const data = await shopifyGraphQL(PRODUCT_SET_MUTATION, { input });

  const result = data.productSet;
  if (result.userErrors && result.userErrors.length) {
    // Per-record validation failures (e.g. duplicate handle owned by another product, bad option). Surface them verbatim.
    throw coded('SHOPIFY_USER_ERRORS', result.userErrors.map((e) => `${(e.field || []).join('.')}: ${e.message}`).join('; '));
  }

  const shopProduct = result.product;
  const returnedVariants = (shopProduct.variants && shopProduct.variants.nodes) || [];

  // Record the media id Shopify gave each gallery row, so the next push sends { id } instead of re-uploading (which would duplicate).
  // Shopify returns media in `files` order and our rows lead that list. Only when the gallery was actually sent.
  const returnedMedia = (shopProduct.media && shopProduct.media.nodes) || [];
  if (input.files && gallery.length && returnedMedia.length >= gallery.length) {
    for (let i = 0; i < gallery.length; i++) {
      if (gallery[i].shopify_media_id === returnedMedia[i].id) continue;
      try {
        await query(`UPDATE product_images SET shopify_media_id = $2 WHERE id = $1`, [gallery[i].id, returnedMedia[i].id]);
      } catch (err) {
        logger.error(`[shopify] failed to record media id for image ${gallery[i].id}: ${err.message}`);
      }
    }
  }

  // Cache variant ids back into skumap.variantlink ('<numericId>V'), matched by SKU = code. Best-effort: a failure here does not
  // undo a successful Shopify push (the product is live; the cache just repopulates on the next lookup).
  let linked = 0;
  for (const v of returnedVariants) {
    if (!v.sku) continue;
    const numericId = String(v.id).split('/').pop();
    try {
      const upd = await query(`UPDATE skumap SET variantlink = $1 WHERE code = $2`, [`${numericId}V`, v.sku]);
      linked += upd.rowCount || 0;
    } catch (err) {
      logger.error(`[shopify] failed to cache variantlink for ${v.sku}: ${err.message}`);
    }
  }

  /*
   * Publish to the sales channels — ON CREATE ONLY (see publishToAllChannels above for why productSet can't do it).
   *
   * Why not on an edit too: pushIfLive re-pushes on every price change, so publishing here would silently RE-PUBLISH any product the
   * owner had deliberately unpublished (a discontinued line, something held back) the next time its price moved. Publishing is an
   * intent that belongs to "this product is new", not to "this product was saved". A create is also the only case that is broken today.
   * Best-effort: never let a publish failure fail a create that already succeeded.
   */
  let publishResult = null;
  if (isNew) publishResult = await publishToAllChannels(shopProduct.id);

  // The shop's Colour filter value (custom.colour), from the title — ON CREATE ONLY, so a colour picked by hand in Shopify is never
  // overwritten by a later price / image push (rule: utils/shopifyColour.js, THE copy). Best-effort like the publish: a failure here
  // leaves the product live with a blank colour, to be typed in Shopify as before.
  let colour;
  if (isNew) colour = await setColourOnCreate(shopProduct.id, product.title);

  logger.info(`[shopify] upsert ${groupid}: ${isNew ? 'CREATED' : 'updated'} product ${shopProduct.id}, ${returnedVariants.length} variants, ${linked} links cached`);
  return {
    productId: shopProduct.id,
    handle: shopProduct.handle,
    variantCount: returnedVariants.length,
    isNew,
    published: publishResult,
    ...(isNew ? { colour } : {})        // the Colour filter value set on a create; null = none found in the title (type it in Shopify)
  };
}

const METAFIELDS_SET_MUTATION = `
  mutation metafieldsSet($m: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $m) { metafields { id } userErrors { field message } }
  }
`;

/*
 * setColourOnCreate(productId, title)
 * Sets a new product's custom.colour from its title (utils/shopifyColour.js). Returns the colour set, or null when the title names none
 * or the write failed — never throws, so the create it follows still succeeds.
 */
async function setColourOnCreate(productId, title) {
  const colour = colourFromTitle(title);
  if (!colour) {
    logger.info(`[shopify] ${productId}: no colour in the title "${title}" — Colour filter left blank`);
    return null;
  }
  try {
    const data = await shopifyGraphQL(METAFIELDS_SET_MUTATION, { m: [colourMetafield(productId, colour)] });
    const errs = (data.metafieldsSet && data.metafieldsSet.userErrors) || [];
    if (errs.length) throw new Error(errs.map((e) => e.message).join('; '));
    return colour;
  } catch (err) {
    logger.error(`[shopify] ${productId}: failed to set colour ${colour}: ${err.message}`);
    return null;
  }
}

const PRODUCT_DELETE_MUTATION = `
  mutation productDelete($input: ProductDeleteInput!) {
    productDelete(input: $input) { deletedProductId userErrors { field message } }
  }
`;

/*
 * deleteByHandle(handle)
 * Delete a product from the Shopify store by its handle (used by the "Delete product" flow — a product being removed from our catalogue
 * must not be left live on Shopify). Idempotent-ish: if the store has no product with that handle we return { deleted:false } rather than
 * erroring, so deleting a product that was never pushed is a no-op. Throws a coded error (SHOPIFY_USER_ERRORS / SHOPIFY_PUSH_FAILED /
 * SHOPIFY_NOT_CONFIGURED) on a real failure so the caller can ABORT and leave our DB untouched (never orphan a live listing).
 * Returns { deleted, id }.
 */
async function deleteByHandle(handle) {
  requireConfig(); // SHOPIFY_NOT_CONFIGURED before any network call
  if (!handle) return { deleted: false, id: null };
  const id = await findProductIdByHandle(handle);
  if (!id) return { deleted: false, id: null }; // nothing on Shopify to delete
  const data = await shopifyGraphQL(PRODUCT_DELETE_MUTATION, { input: { id } });
  const result = data.productDelete;
  if (result.userErrors && result.userErrors.length) {
    throw coded('SHOPIFY_USER_ERRORS', result.userErrors.map((e) => `${(e.field || []).join('.')}: ${e.message}`).join('; '));
  }
  logger.info(`[shopify] deleted product ${result.deletedProductId} (handle ${handle})`);
  return { deleted: true, id: result.deletedProductId };
}

/*
 * pushIfLive(groupid, { status })
 * The one helper every "save" route uses to keep Shopify in step: if the product is flagged live (skusummary.shopify = 1) and Shopify
 * is configured, re-push the whole product (productSet is whole-product, so one call reconciles whatever field just changed — title,
 * price, sizes, barcodes, image; never the description on an edit). Best-effort by design: it NEVER throws, so a Shopify hiccup can't
 * fail or roll back a DB save that already succeeded. Returns:
 *    null                                           -> not live, or Shopify not configured (nothing to do; caller shows nothing)
 *    { pushed: true, isNew, variantCount, published } -> pushed OK (published = the sales-channel result, null unless it was a create)
 *    { pushed: false, error, message }              -> live but the push failed (caller surfaces it; the DB save still stands)
 * Call it AFTER the DB write has committed.
 */
async function pushIfLive(groupid, { status = 'ACTIVE', dropMediaIds = [] } = {}) {
  if (!isConfigured()) return null;
  const r = await query(`SELECT shopify FROM skusummary WHERE groupid = $1`, [groupid]);
  if (!r.rows.length || r.rows[0].shopify !== 1) return null;
  try {
    const res = await upsertProduct(groupid, { status, dropMediaIds });
    return { pushed: true, isNew: res.isNew, variantCount: res.variantCount, published: res.published };
  } catch (err) {
    logger.error(`[shopify] pushIfLive failed for ${groupid}: ${err.code || ''} ${err.message}`);
    return { pushed: false, error: err.code || 'SHOPIFY_PUSH_FAILED', message: err.message };
  }
}

const PRODUCT_PRICES_QUERY = `
  query productPrices($q: String!) {
    products(first: 5, query: $q) { nodes { handle variants(first: 250) { nodes { sku price compareAtPrice } } } }
  }
`;

/*
 * pushIfStale(groupid, price)
 * The push for a SAME-PRICE Apply (a W1 "hold" — utils/priceWrite.js). A hold has nothing new to tell Shopify, so it used to send nothing
 * (owner, 2026-09-30) — but that also made "Press Apply again to retry" after a FAILED push a silent no-op: the DB already held the new
 * price, the re-Apply was a hold, and the store kept the old price. Fixed 2026-10-17 (owner chose compare-to-live over always-resend): read
 * the product's live variant prices — one small query — and push only if any differs from what it should be. A true hold still sends
 * nothing; a retry actually retries.
 * Since 2026-11-08 EACH SIZE is compared with its own expected price + "was" price from variantPrice — a size with its own price
 * (utils/sizePrice.js) is not at the style price — rather than every variant against one price.
 * Same contract as pushIfLive (null = not live / nothing sent; never throws). If the live prices can't be read it pushes anyway: that is
 * the safe direction, and the push reports its own failure if Shopify is down.
 */
async function pushIfStale(groupid, price) {
  if (!isConfigured()) return null;
  const r = await query(`SELECT shopify, handle, ${safeNumeric('rrp')} AS rrp FROM skusummary WHERE groupid = $1`, [groupid]);
  if (!r.rows.length || r.rows[0].shopify !== 1 || !r.rows[0].handle) return null;
  const live = await liveVariantPrices(r.rows[0].handle);
  const rrp = r.rows[0].rrp === null ? null : Number(r.rows[0].rrp);
  let stale = live === null || live.length === 0;
  if (!stale) {
    const own = await activeSizePrices({ query }, groupid);
    stale = live.some((v) => {
      const want = variantPrice({ price, rrp, sizePrice: own.has(v.sku) ? own.get(v.sku) : null });
      return v.price !== want.price || v.compareAtPrice !== want.compareAtPrice;
    });
  }
  if (!stale) return null;   // already live at these prices — a real hold
  logger.info(`[shopify] ${groupid}: same-price apply but Shopify ${live === null ? 'is unreadable' : live.length ? 'differs' : 'has no product'} — re-pushing`);
  return pushIfLive(groupid);
}

/*
 * liveVariantPrices(handle) -> [{ sku, price: '36.95', compareAtPrice: '50.00' | null }]  ([] = no such product on the store)
 *                              | null (couldn't read — Shopify down). 2dp strings, the shape variantPrice returns.
 * Read-only: what the store is actually charging. Never throws.
 */
async function liveVariantPrices(handle) {
  const money = (v) => (v === null || v === undefined ? null : Number(v).toFixed(2));
  try {
    const data = await shopifyGraphQL(PRODUCT_PRICES_QUERY, { q: `handle:${handle}` });
    const node = ((data.products && data.products.nodes) || []).find((n) => n.handle === handle);
    return node && node.variants
      ? node.variants.nodes.map((v) => ({ sku: v.sku, price: money(v.price), compareAtPrice: money(v.compareAtPrice) }))
      : [];
  } catch (err) {
    logger.error(`[shopify] couldn't read live prices for ${handle}: ${err.message}`);
    return null;
  }
}

module.exports = { isConfigured, variantPrice, buildProductSetInput, buildFiles, upsertProduct, shopifyGraphQL, findProductIdByHandle, deleteByHandle, publishToAllChannels, pushIfLive, pushIfStale, liveVariantPrices };
