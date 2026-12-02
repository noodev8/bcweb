/*
=======================================================================================================================================
API Route: user_set_amz_box
=======================================================================================================================================
Method: POST
Purpose: Which AMZ box button one login gets — Pack box or Royal Mail — the swap on the Admin -> Users screen (owner, 2026-12-02: "a
         swap for pack box or for royal mail for amz shipment - goods in amz. so admin can swap what is available for the users.
         whichever one isnt selected gets hidden"). Applies on AMZ Shipment and Goods In. Hidden on screen only, like is_admin: the
         pack / Royal Mail routes refuse nothing on it.

GUARDS
  - Admins only (NOT_ADMIN), as the other Users write.
  - Your own row IS allowed (unlike Admin / Not admin): it can't lock anyone out.

WRITES app_users.amz_box_finish, and one bclog row (section 'Users', who = the admin). Applies on the user's next page load (GET /me).
=======================================================================================================================================
Request Payload:
{
  "user_id": 12,                 // number, required
  "amz_box_finish": "royalmail"  // "pack" | "royalmail", required
}

Success Response:
{
  "return_code": "SUCCESS",
  "id": 12,
  "display_name": "Dougie",
  "amz_box_finish": "royalmail"
}
=======================================================================================================================================
Return Codes:
"SUCCESS"
"MISSING_FIELDS"
"NOT_ADMIN"
"NOT_FOUND"
"UNAUTHORIZED"   (from verifyToken)
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { withTransaction } = require('../utils/transaction');
const { verifyToken } = require('../middleware/verifyToken');
const { writeBcLog } = require('../utils/bclog');
const logger = require('../utils/logger');

router.use(verifyToken);

const FINISH_NAME = { pack: 'Pack box', royalmail: 'Royal Mail' };

router.post('/', async (req, res) => {
  const { user_id, amz_box_finish } = req.body || {};
  const id = Number(user_id);

  if (!Number.isInteger(id) || id <= 0 || !Object.prototype.hasOwnProperty.call(FINISH_NAME, amz_box_finish)) {
    return res.json({ return_code: 'MISSING_FIELDS', message: 'user_id and amz_box_finish ("pack" or "royalmail") are required' });
  }
  if (!req.user.is_admin) {
    return res.json({ return_code: 'NOT_ADMIN', message: 'Only an admin can change this' });
  }

  try {
    const out = await withTransaction(async (client) => {
      const r = await client.query(
        `UPDATE app_users SET amz_box_finish = $1 WHERE id = $2 AND active = true RETURNING id, display_name, amz_box_finish`,
        [amz_box_finish, id]
      );
      if (r.rowCount === 0) return null;
      const u = r.rows[0];
      await writeBcLog(client, {
        who: req.user.display_name,
        section: 'Users',
        log: `${u.display_name} AMZ box set to ${FINISH_NAME[u.amz_box_finish]}`,
      });
      return u;
    });

    if (!out) return res.json({ return_code: 'NOT_FOUND', message: 'No active user with that id' });
    return res.json({ return_code: 'SUCCESS', id: out.id, display_name: out.display_name, amz_box_finish: out.amz_box_finish });
  } catch (err) {
    logger.error('[user-set-amz-box] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to change the user' });
  }
});

module.exports = router;
