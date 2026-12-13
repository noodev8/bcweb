-- =====================================================================================================================================
-- AMAZON FASHION ITEMS — price and sellers, from OUR Amazon access (owner, 2026-12-13). Rules: utils/fashionStore.js (THE copy).
-- =====================================================================================================================================
-- Owner: "The result, 500k products with their titles, rank and price and sellers" — read free through our own Amazon access, no
-- Keepa (the Keepa list gave the 500,000 best sellers; the details we read ourselves, as often as we like). Read by
-- `node scripts/keepa.js items --prices` with Amazon's getCompetitivePricing (20 items a call, its own rate limit — NOT the offers
-- call the hourly Buy Box read uses, so a 500k scan never starves the Buy Box screen). One row per item and day — a history, like
-- the ranks (the same call's Fashion rank goes into fashion_rank, source 'amazon').
--   buybox        £ the Buy Box price, postage included (CompetitivePriceId 1, new); NULL = no Buy Box shown
--   offers        new offers on the item (Amazon's NumberOfOfferListings, condition New); 0 = none
--   ours          true when the Buy Box offer is ours (belongsToRequester)
-- =====================================================================================================================================

CREATE TABLE IF NOT EXISTS fashion_price_read (
  asin     text          NOT NULL,
  read_on  date          NOT NULL,
  buybox   numeric(10,2),
  offers   integer,
  ours     boolean,
  PRIMARY KEY (asin, read_on)
);
