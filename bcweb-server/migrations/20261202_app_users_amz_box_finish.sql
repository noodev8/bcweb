-- =====================================================================================================================================
-- AMZ BOX: PACK BOX OR ROYAL MAIL, PER USER (owner, 2026-12-02: "a swap for pack box or for royal mail for amz shipment - goods in amz.
-- so admin can swap what is available for the users. whichever one isnt selected gets hidden").
-- =====================================================================================================================================
-- The AMZ box button on AMZ Shipment and Goods In: 'pack' (Pack box) or 'royalmail' (Royal Mail). The other button is hidden.
-- ONE CHOICE FOR EVERYONE (owner, same day: "its just one choice - not per user"): set on every row, read from the oldest — rules in
-- utils/amzBoxFinish.js. Set on Admin -> Users (routes/amz-box-finish-set.js), read by GET /me. Applied to the live DB 2026-12-02.
-- =====================================================================================================================================

ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS amz_box_finish text NOT NULL DEFAULT 'pack'
  CHECK (amz_box_finish IN ('pack', 'royalmail'));
