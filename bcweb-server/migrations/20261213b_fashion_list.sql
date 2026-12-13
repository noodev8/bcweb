-- =====================================================================================================================================
-- AMAZON FASHION LISTS — Keepa's Best Sellers lists in the database (owner, 2026-12-13). Rules: utils/fashionStore.js (THE copy).
-- =====================================================================================================================================
-- The ranked list itself (up to 500,000 places), so any machine with the database can grow the item store, refresh a band of
-- places or write the CSV — keepa-data/ becomes only a cache (owner: "so moving between machines is easier"). A list is pulled
-- once (50 Keepa tokens) and never changed: a new pull is a new list.
--
-- fashion_list_info    one row per list — list_name ('fashion-2026-12-13', 'fashion-2025-11'), label, pulled_on, month / year (a past
--                      month's list), category (Keepa's node), list_updated (Keepa's own last update), places (how many)
-- fashion_list         one row per place — list_name, place (1 = best seller), asin
-- =====================================================================================================================================

CREATE TABLE IF NOT EXISTS fashion_list_info (
  list_name     text        PRIMARY KEY,
  label         text,
  pulled_on     date        NOT NULL,
  month         integer,
  year          integer,
  category      text,
  list_updated  timestamptz,
  places        integer     NOT NULL,
  loaded_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fashion_list (
  list_name  text    NOT NULL,
  place      integer NOT NULL,
  asin       text    NOT NULL,
  PRIMARY KEY (list_name, place)
);
