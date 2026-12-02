/*
=======================================================================================================================================
API Route: amz_box_finish_set
=======================================================================================================================================
Method: POST
Purpose: The AMZ box button for EVERYONE — Pack box or Royal Mail — the switch on the Admin -> Users screen (owner, 2026-12-02: "a
         swap for pack box or for royal mail for amz shipment - goods in amz ... whichever one isnt selected gets hidden"; "its just
         one choice - not per user"). Applies on AMZ Shipment and Goods In the next time they're opened. Rules and where it's stored:
         utils/amzBoxFinish.js (THE copy). Hidden on screen only: the pack / Royal Mail routes refuse nothing on it.

GUARDS  Admins only (NOT_ADMIN), as the other Users write.
WRITES  app_users.amz_box_finish on every row (see the util), and one bclog row (section 'Users', who = the admin).
=======================================================================================================================================
Request Payload:
{ "amz_box_finish": "royalmail" }      // "pack" | "royalmail", required

Success Response:
{ "return_code": "SUCCESS", "amz_box_finish": "royalmail" }
=======================================================================================================================================
Return Codes:
"SUCCESS"
"MISSING_FIELDS"
"NOT_ADMIN"
"UNAUTHORIZED"   (from verifyToken)
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { withTransaction } = require('../utils/transaction');
const { verifyToken } = require('../middleware/verifyToken');
const { writeBcLog } = require('../utils/bclog');
const { FINISHES, setAmzBoxFinish, readAmzBoxFinish } = require('../utils/amzBoxFinish');
const logger = require('../utils/logger');

router.use(verifyToken);

router.post('/', async (req, res) => {
  const { amz_box_finish } = req.body || {};
  if (!Object.prototype.hasOwnProperty.call(FINISHES, amz_box_finish)) {
    return res.json({ return_code: 'MISSING_FIELDS', message: 'amz_box_finish ("pack" or "royalmail") is required' });
  }
  if (!req.user.is_admin) {
    return res.json({ return_code: 'NOT_ADMIN', message: 'Only an admin can change this' });
  }

  try {
    const saved = await withTransaction(async (client) => {
      await setAmzBoxFinish(client, amz_box_finish);
      await writeBcLog(client, {
        who: req.user.display_name,
        section: 'Users',
        log: `AMZ box button set to ${FINISHES[amz_box_finish]} for everyone`,
      });
      return readAmzBoxFinish(client);
    });
    return res.json({ return_code: 'SUCCESS', amz_box_finish: saved });
  } catch (err) {
    logger.error('[amz-box-finish-set] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to change the AMZ box button' });
  }
});

module.exports = router;
