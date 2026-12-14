-- =====================================================================================================================================
-- AMAZON FASHION ITEMS — star rating and review count, from Keepa (owner, 2026-12-14). Rules: utils/fashionStore.js (THE copy).
-- =====================================================================================================================================
-- Owner: "I'm simply interested in the review score and number of reviews for that asin. History not necessary." Amazon's own API
-- has no reviews; Keepa's product read with its rating option does (~1.7 tokens an item, tested 2026-12-14). Read by
-- `node scripts/keepa.js items --reviews`, top of the list down, only places with no review read yet ("--refresh D" re-reads ones
-- read D+ days ago). The date lets a later run take only the new ones, or all again. One row per item and read day.
--   rating   stars, 1.0–5.0; NULL = Keepa has no rating for the item
--   reviews  number of reviews (ratings) Amazon shows; NULL = none known
-- =====================================================================================================================================

CREATE TABLE IF NOT EXISTS fashion_review_read (
  asin     text          NOT NULL,
  read_on  date          NOT NULL,
  rating   numeric(2,1),
  reviews  integer,
  PRIMARY KEY (asin, read_on)
);
