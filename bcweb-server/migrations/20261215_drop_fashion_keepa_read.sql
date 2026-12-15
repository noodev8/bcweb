-- =====================================================================================================================================
-- AMAZON FASHION ITEMS — Keepa's sales figures removed (owner, 2026-12-15). Rules: utils/fashionStore.js (THE copy).
-- =====================================================================================================================================
-- Owner: "We are not interested in keepa estimated sales. We can calculate/estimate that ourselves if needed. Remove it … The 2700
-- is of no use to us." fashion_keepa_read (20261213_fashion_items.sql) held Keepa's product read for the top 2,700 items: monthly
-- sold, rank drops, lowest new price, 90-day averages. The code that wrote and read it is gone (scripts/keepa.js items --top,
-- monthly, --load-db). Rank (fashion_rank, our own read) is the sales signal. Keepa's rank readings in fashion_rank (source 'keepa')
-- and the item details Keepa filled in fashion_item stay — they are ranks and descriptions, not sales figures.
-- =====================================================================================================================================

DROP TABLE IF EXISTS fashion_keepa_read;
