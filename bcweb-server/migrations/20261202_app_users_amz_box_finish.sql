-- =====================================================================================================================================
-- AMZ BOX: PACK BOX OR ROYAL MAIL, PER USER (owner, 2026-12-02: "a swap for pack box or for royal mail for amz shipment - goods in amz.
-- so admin can swap what is available for the users. whichever one isnt selected gets hidden").
-- =====================================================================================================================================
-- Which finish a login gets for its AMZ box on AMZ Shipment and Goods In: 'pack' (Pack box) or 'royalmail' (Royal Mail). The other
-- button is hidden. Set on Admin -> Users (routes/user-set-amz-box.js). Read with is_admin by middleware/verifyToken.js on EVERY request,
-- so RUN THIS BEFORE DEPLOYING THE SERVER. Default 'pack': everyone keeps Pack box until switched.
-- =====================================================================================================================================

ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS amz_box_finish text NOT NULL DEFAULT 'pack'
  CHECK (amz_box_finish IN ('pack', 'royalmail'));
