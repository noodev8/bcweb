-- =====================================================================================================================================
-- AMAZON FASHION ITEMS — the Keepa store in the database (owner, 2026-12-13). Rules: utils/fashionStore.js (THE copy).
-- =====================================================================================================================================
-- Amazon's Fashion Best Sellers (Keepa's list, up to 500,000 items, every group — clothes, bags, shoes …) and what we learn about
-- each item over time. Owner: "put it in the database" — the data takes weeks of Keepa runs and months of free rank readings to build,
-- and the database is backed up nightly (keepa-data/ on one PC is not). Replaces the first "Keepa: no table" rule.
-- Written by scripts/keepa.js (the /keepa skill). Read-only towards everything else: no screen, no pricing, no ordering.
-- Keepa's full raw record per item (~2.6 KB) is NOT stored here (500k ≈ 1.3 GB) — it stays as a cache in keepa-data/<list>.items/.
--
-- fashion_item         one row per ASIN — what the item IS (latest known)
--   list_name / list_place   the newest Keepa list the item was in ('fashion-2026-12-13') and its place there
--   brand, title, amazon_group, item_type, category, colour, size, parent_asin, listed_since, variations
--   source           where the details came from last: 'keepa' (a Keepa read) or 'amazon' (our own free Amazon read)
-- fashion_keepa_read   one row per Keepa read of an item (asin + read_on) — the SALES figures, kept as history
--   rank / rank90     Keepa's Fashion rank that day and its 90-day average
--   new_low / new_low90 / amazon_price   £ — lowest new offer now / 90-day avg, Amazon's own price
--   offers            sellers; monthly_sold = Amazon's "bought in past month" (a floor: 50 = 50+); monthly_change = % vs the
--                     90-day average, + = up (Keepa's own figure runs backwards — flipped at load)
--   drops30 / drops90 times the rank jumped (≈ a sale each); referral_pct = Amazon's referral fee
-- fashion_rank         one row per rank reading — asin, read_on (day), source, rank (NULL = no Fashion rank / gone from Amazon)
--   source 'keepa' (from a Keepa read) or 'amazon' (our own Amazon read: `items --rank-today`, the brand sheet's read; later every
--   rank BCWEB reads on a press — owner, 2026-12-13, not built yet). One reading per item, day and source: a second read that day
--   replaces the first.
-- =====================================================================================================================================

CREATE TABLE IF NOT EXISTS fashion_item (
  asin          text        PRIMARY KEY,
  list_name     text,
  list_place    integer,
  brand         text,
  title         text,
  amazon_group  text,
  item_type     text,
  category      text,
  colour        text,
  size          text,
  parent_asin   text,
  listed_since  date,
  variations    integer,
  source        text        NOT NULL,
  first_seen    date        NOT NULL DEFAULT CURRENT_DATE,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fashion_item_list_idx ON fashion_item (list_name, list_place);
CREATE INDEX IF NOT EXISTS fashion_item_brand_idx ON fashion_item (lower(brand));

CREATE TABLE IF NOT EXISTS fashion_keepa_read (
  asin            text          NOT NULL,
  read_on         date          NOT NULL,
  rank            integer,
  rank90          integer,
  new_low         numeric(10,2),
  new_low90       numeric(10,2),
  amazon_price    numeric(10,2),
  offers          integer,
  monthly_sold    integer,
  monthly_change  integer,
  drops30         integer,
  drops90         integer,
  referral_pct    numeric(5,2),
  PRIMARY KEY (asin, read_on)
);

CREATE TABLE IF NOT EXISTS fashion_rank (
  asin     text    NOT NULL,
  read_on  date    NOT NULL,
  source   text    NOT NULL,
  rank     integer,
  PRIMARY KEY (asin, read_on, source)
);
