/*
=======================================================================================================================================
Util: fashionStore — THE one place the Amazon Fashion item tables are written and read (owner, 2026-12-13)
=======================================================================================================================================
Purpose: Keepa's Fashion Best Sellers items and what we learn about them over time, in the database (owner: "put it in the database"
         — weeks of Keepa runs and months of free rank readings are worth the nightly backup; keepa-data/ on one PC has none).
         Tables (migrations/20261213_fashion_items.sql): fashion_item (what each ASIN is), fashion_keepa_read (Keepa's sales figures,
         one row per read — history), fashion_rank (every rank reading: asin, day, source); fashion_review_read (Keepa's stars + review count,
         migrations/20261214_fashion_review_read.sql). Used by scripts/keepa.js (the /keepa
         skill). Later (owner, 2026-12-13, not built): every rank BCWEB reads on a press is saved here too via saveRanks — no new
         button. Read only towards the rest of BCWEB: nothing here feeds pricing, ordering or a screen.

Rules:
  - A detail never goes blank: an 'amazon' read (brand / title / group only) fills gaps but never wipes what a Keepa read gave.
  - The list place follows the NEWEST list the item was seen in (lists are named by date: 'fashion-2026-12-13').
  - One rank reading per item, day and source — a second read the same day replaces the first. NULL rank = Amazon gave no Fashion
    rank, or the item is gone.
  - One Keepa read per item and day — a second the same day replaces the first.
  - Writes go in batches of 2,000 rows (unnest arrays), each batch in its own transaction (withTransaction).
=======================================================================================================================================
Exports:
  saveItems(rows)        rows: { asin, list_name, list_place, brand, title, amazon_group, item_type, category, colour, size,
                                 parent_asin, listed_since, variations, source }
  saveKeepaReads(rows)   rows: { asin, read_on, rank, rank90, new_low, new_low90, amazon_price, offers, monthly_sold, monthly_change,
                                 drops30, drops90, referral_pct }
  saveRanks(rows)        rows: { asin, read_on, source, rank }
  savePriceReads(rows)   rows: { asin, read_on, buybox, offers, ours } — our own Amazon read of price and sellers
  pricesReadOn(day, asins) -> Set of those asins already price-read that day
  saveReviewReads(rows)  rows: { asin, read_on, rating, reviews } — Keepa's star rating and review count (fashion_review_read)
  lastReviewReads(listName, from, to) -> [{ place, asin, last_read }] — a band of the list with the day its reviews were last read
  reviewStatus(listName) -> { read, with_reviews, deepest, oldest, newest }
  saveList(info, asins)  a pulled Keepa list (info: list_name, label, pulled_on, month, year, category, list_updated) — replaces that list
  loadList(listName)     -> { label, pulled_on, month, year, category, list_updated, asins } or null
  lists()                -> [{ list_name, label, pulled_on, places }]
  lastKeepaReads(listName, from, to) -> [{ place, asin, last_read }] — a band of the list with the day Keepa last read each (null = never)
  csvRows(listName, fromPlace, toPlace)  -> items of that list with a Keepa read, between two places, in place order, each with its
                                 latest Keepa read and its latest 'amazon' rank (the CSV's rows)
  status(listName)       -> { items, keepa_read, keepa_oldest, keepa_newest, ranks, rank_days, bands: [{ band, keepa_read, oldest, newest }] }
=======================================================================================================================================
*/

const { pool } = require('../database');
const { withTransaction } = require('./transaction');

const BATCH = 2000;

// columns: [name, pg array type]
const ITEM_COLS = [['asin', 'text'], ['list_name', 'text'], ['list_place', 'int'], ['brand', 'text'], ['title', 'text'], ['amazon_group', 'text'],
  ['item_type', 'text'], ['category', 'text'], ['colour', 'text'], ['size', 'text'], ['parent_asin', 'text'], ['listed_since', 'date'],
  ['variations', 'int'], ['source', 'text']];
const READ_COLS = [['asin', 'text'], ['read_on', 'date'], ['rank', 'int'], ['rank90', 'int'], ['new_low', 'numeric'], ['new_low90', 'numeric'],
  ['amazon_price', 'numeric'], ['offers', 'int'], ['monthly_sold', 'int'], ['monthly_change', 'int'], ['drops30', 'int'], ['drops90', 'int'],
  ['referral_pct', 'numeric']];
const RANK_COLS = [['asin', 'text'], ['read_on', 'date'], ['source', 'text'], ['rank', 'int']];
const PRICE_COLS = [['asin', 'text'], ['read_on', 'date'], ['buybox', 'numeric'], ['offers', 'int'], ['ours', 'boolean']];

const blank = (v) => (v === undefined || v === '' ? null : v);
const arrays = (cols, rows) => cols.map(([c]) => rows.map((r) => blank(r[c])));
const unnest = (cols) => `SELECT * FROM unnest(${cols.map(([, t], i) => `$${i + 1}::${t}[]`).join(', ')}) AS t(${cols.map(([c]) => c).join(', ')})`;

// Keep the last row per key in a batch (Postgres refuses ON CONFLICT hitting the same row twice in one statement).
function lastPerKey(rows, key) {
  const m = new Map();
  for (const r of rows) m.set(key(r), r);
  return [...m.values()];
}

async function inBatches(rows, key, sql, cols) {
  const unique = lastPerKey(rows, key);
  for (let i = 0; i < unique.length; i += BATCH) {
    const part = unique.slice(i, i + BATCH);
    await withTransaction((client) => client.query(sql, arrays(cols, part)));
  }
  return unique.length;
}

async function saveItems(rows) {
  const keep = (c) => `${c} = COALESCE(EXCLUDED.${c}, fashion_item.${c})`;
  const sql = `INSERT INTO fashion_item (${ITEM_COLS.map(([c]) => c).join(', ')}) ${unnest(ITEM_COLS)}
    ON CONFLICT (asin) DO UPDATE SET
      list_name  = CASE WHEN EXCLUDED.list_name IS NOT NULL AND (fashion_item.list_name IS NULL OR EXCLUDED.list_name >= fashion_item.list_name)
                        THEN EXCLUDED.list_name ELSE fashion_item.list_name END,
      list_place = CASE WHEN EXCLUDED.list_name IS NOT NULL AND (fashion_item.list_name IS NULL OR EXCLUDED.list_name >= fashion_item.list_name)
                        THEN EXCLUDED.list_place ELSE fashion_item.list_place END,
      ${['brand', 'title', 'amazon_group', 'item_type', 'category', 'colour', 'size', 'parent_asin', 'listed_since', 'variations'].map(keep).join(',\n      ')},
      source = CASE WHEN EXCLUDED.source = 'keepa' OR fashion_item.source IS NULL THEN EXCLUDED.source ELSE fashion_item.source END,
      updated_at = now()`;
  return inBatches(rows.filter((r) => r.asin), (r) => r.asin, sql, ITEM_COLS);
}

async function saveKeepaReads(rows) {
  const sql = `INSERT INTO fashion_keepa_read (${READ_COLS.map(([c]) => c).join(', ')}) ${unnest(READ_COLS)}
    ON CONFLICT (asin, read_on) DO UPDATE SET ${READ_COLS.slice(2).map(([c]) => `${c} = EXCLUDED.${c}`).join(', ')}`;
  return inBatches(rows.filter((r) => r.asin && r.read_on), (r) => `${r.asin}|${r.read_on}`, sql, READ_COLS);
}

async function saveRanks(rows) {
  const sql = `INSERT INTO fashion_rank (${RANK_COLS.map(([c]) => c).join(', ')}) ${unnest(RANK_COLS)}
    ON CONFLICT (asin, read_on, source) DO UPDATE SET rank = EXCLUDED.rank`;
  return inBatches(rows.filter((r) => r.asin && r.read_on && r.source), (r) => `${r.asin}|${r.read_on}|${r.source}`, sql, RANK_COLS);
}

// Price and sellers from our own Amazon read (migrations/20261213c_fashion_price_read.sql) — one row per item and day.
async function savePriceReads(rows) {
  const sql = `INSERT INTO fashion_price_read (${PRICE_COLS.map(([c]) => c).join(', ')}) ${unnest(PRICE_COLS)}
    ON CONFLICT (asin, read_on) DO UPDATE SET buybox = EXCLUDED.buybox, offers = EXCLUDED.offers, ours = EXCLUDED.ours`;
  return inBatches(rows.filter((r) => r.asin && r.read_on), (r) => `${r.asin}|${r.read_on}`, sql, PRICE_COLS);
}
const REVIEW_COLS = [['asin', 'text'], ['read_on', 'date'], ['rating', 'numeric'], ['reviews', 'int']];
async function saveReviewReads(rows) {
  const sql = `INSERT INTO fashion_review_read (${REVIEW_COLS.map(([c]) => c).join(', ')}) ${unnest(REVIEW_COLS)}
    ON CONFLICT (asin, read_on) DO UPDATE SET rating = EXCLUDED.rating, reviews = EXCLUDED.reviews`;
  return inBatches(rows.filter((r) => r.asin && r.read_on), (r) => `${r.asin}|${r.read_on}`, sql, REVIEW_COLS);
}

// A band of the list with the day each item's reviews were last read (null = never) — what `items --reviews` has left to do.
async function lastReviewReads(listName, fromPlace, toPlace) {
  const { rows } = await pool.query(
    `SELECT l.place, l.asin, (SELECT max(v.read_on) FROM fashion_review_read v WHERE v.asin = l.asin)::text AS last_read
       FROM fashion_list l WHERE l.list_name = $1 AND l.place BETWEEN $2 AND $3 ORDER BY l.place`, [listName, fromPlace, toPlace]);
  return rows;
}

async function reviewStatus(listName) {
  const { rows } = await pool.query(
    `SELECT count(DISTINCT v.asin)::int AS read, count(DISTINCT v.asin) FILTER (WHERE v.reviews IS NOT NULL)::int AS with_reviews,
            max(l.place)::int AS deepest, min(v.read_on)::text AS oldest, max(v.read_on)::text AS newest
       FROM fashion_review_read v JOIN fashion_list l ON l.asin = v.asin AND l.list_name = $1`, [listName]);
  return rows[0];
}

async function pricesReadOn(day, asins) {
  const { rows } = await pool.query('SELECT asin FROM fashion_price_read WHERE read_on = $1 AND asin = ANY($2)', [day, asins]);
  return new Set(rows.map((r) => r.asin));
}

// THE LISTS (migrations/20261213b_fashion_list.sql): a pulled Keepa list, place by place — never changed after it is saved.
async function saveList(info, asins) {
  await withTransaction(async (client) => {
    await client.query('DELETE FROM fashion_list WHERE list_name = $1', [info.list_name]);
    for (let i = 0; i < asins.length; i += 20000) {
      const part = asins.slice(i, i + 20000);
      await client.query(`INSERT INTO fashion_list (list_name, place, asin)
        SELECT $1, i + $2, a FROM unnest($3::text[]) WITH ORDINALITY AS t(a, i)`, [info.list_name, i, part]);
    }
    await client.query(`INSERT INTO fashion_list_info (list_name, label, pulled_on, month, year, category, list_updated, places)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (list_name) DO UPDATE SET label = EXCLUDED.label, pulled_on = EXCLUDED.pulled_on, month = EXCLUDED.month, year = EXCLUDED.year,
        category = EXCLUDED.category, list_updated = EXCLUDED.list_updated, places = EXCLUDED.places, loaded_at = now()`,
    [info.list_name, info.label || null, info.pulled_on, info.month || null, info.year || null, info.category == null ? null : String(info.category),
      info.list_updated || null, asins.length]);
  });
}
async function loadList(listName) {
  const head = await pool.query('SELECT *, pulled_on::text AS pulled_on FROM fashion_list_info WHERE list_name = $1', [listName]);
  if (!head.rows.length) return null;
  const { rows } = await pool.query('SELECT asin FROM fashion_list WHERE list_name = $1 ORDER BY place', [listName]);
  const h = head.rows[0];
  return { kind: 'bestsellers', label: h.label, category: h.category, month: h.month, year: h.year, pulled_on: h.pulled_on,
    list_updated: h.list_updated ? h.list_updated.toISOString() : null, asins: rows.map((r) => r.asin) };
}
async function lists() {
  const { rows } = await pool.query(`SELECT list_name, label, pulled_on::text AS pulled_on, places FROM fashion_list_info ORDER BY list_name`);
  return rows;
}

// Each item of a band of a list's places with the day Keepa last read it (null = never) — what a run has left to read. From the
// database, so a run on any machine (this PC, the VPS) carries on where the last one stopped.
async function lastKeepaReads(listName, fromPlace, toPlace) {
  const { rows } = await pool.query(
    `SELECT l.place, l.asin, (SELECT max(k.read_on) FROM fashion_keepa_read k WHERE k.asin = l.asin)::text AS last_read
       FROM fashion_list l WHERE l.list_name = $1 AND l.place BETWEEN $2 AND $3 ORDER BY l.place`, [listName, fromPlace, toPlace]);
  return rows;
}

// The extract's rows: every place of a list we hold ANY data for (details, our price read, a Keepa read), in place order, each with
// its latest Keepa read, latest price read and latest rank reading of our own (not Keepa's).
async function csvRows(listName, fromPlace, toPlace) {
  const { rows } = await pool.query(
    `SELECT l.place AS list_place, l.asin, i.brand, i.title, i.amazon_group, i.item_type, i.category, i.colour, i.size, i.parent_asin, i.variations,
            i.listed_since::text AS listed_since_text,
            k.read_on::text AS keepa_read_on, k.rank, k.rank90, k.new_low::float AS new_low, k.new_low90::float AS new_low90,
            k.amazon_price::float AS amazon_price, k.offers, k.monthly_sold, k.monthly_change, k.drops30, k.drops90, k.referral_pct::float AS referral_pct,
            p.buybox::float AS our_buybox, p.offers AS our_offers, p.read_on::text AS price_read_on,
            r.rank AS rank_today, r.read_on::text AS rank_today_on
       FROM fashion_list l
       LEFT JOIN fashion_item i ON i.asin = l.asin
       LEFT JOIN LATERAL (SELECT * FROM fashion_keepa_read k WHERE k.asin = l.asin ORDER BY read_on DESC LIMIT 1) k ON true
       LEFT JOIN LATERAL (SELECT * FROM fashion_price_read p WHERE p.asin = l.asin ORDER BY read_on DESC LIMIT 1) p ON true
       LEFT JOIN LATERAL (SELECT rank, read_on FROM fashion_rank r WHERE r.asin = l.asin AND r.source <> 'keepa'
                           ORDER BY read_on DESC LIMIT 1) r ON true
      WHERE l.list_name = $1 AND l.place BETWEEN $2 AND $3
        AND (i.asin IS NOT NULL OR p.asin IS NOT NULL OR k.asin IS NOT NULL)
      ORDER BY l.place`, [listName, fromPlace, toPlace]);
  return rows;
}

async function status(listName) {
  const head = await pool.query(
    `SELECT (SELECT count(*) FROM fashion_item WHERE list_name = $1)::int AS items,
            (SELECT count(DISTINCT k.asin) FROM fashion_keepa_read k JOIN fashion_item i USING (asin) WHERE i.list_name = $1)::int AS keepa_read,
            (SELECT min(k.read_on)::text FROM fashion_keepa_read k JOIN fashion_item i USING (asin) WHERE i.list_name = $1) AS keepa_oldest,
            (SELECT max(k.read_on)::text FROM fashion_keepa_read k JOIN fashion_item i USING (asin) WHERE i.list_name = $1) AS keepa_newest,
            (SELECT count(*) FROM fashion_rank r JOIN fashion_item i USING (asin) WHERE i.list_name = $1)::int AS ranks,
            (SELECT count(DISTINCT r.read_on) FROM fashion_rank r JOIN fashion_item i USING (asin) WHERE i.list_name = $1)::int AS rank_days`,
    [listName]);
  const bands = await pool.query(
    `SELECT ((i.list_place - 1) / 10000) AS band, count(DISTINCT k.asin)::int AS keepa_read, min(k.read_on)::text AS oldest, max(k.read_on)::text AS newest
       FROM fashion_item i JOIN fashion_keepa_read k USING (asin)
      WHERE i.list_name = $1 GROUP BY 1 ORDER BY 1`, [listName]);
  return { ...head.rows[0], bands: bands.rows.map((b) => ({ ...b, band: Number(b.band) })) };
}

module.exports = { saveItems, saveKeepaReads, saveRanks, savePriceReads, saveReviewReads, lastReviewReads, reviewStatus, pricesReadOn, saveList, loadList, lists, lastKeepaReads, csvRows, status };
