/*
=======================================================================================================================================
API Route: me
=======================================================================================================================================
Method: GET
Purpose: Who is signed in — the display name and whether they are an admin. The web app (contexts/AuthContext.tsx) reads this on
         each page load, so switching someone on the Users screen takes effect on their next page load without a new login (the
         login response also carries is_admin, but only once).

ADMIN vs NOT ADMIN (owner, 2026-11-20): an admin sees every screen; not admin sees only the five warehouse screens (Customer Orders,
         Goods In, AMZ Shipment, Pick, Location — the list is bcweb-web/src/lib/userAccess.ts). HIDDEN ON SCREEN ONLY: no API route is
         refused on it (owner: "don't need to worry about server") apart from the Users screen's own write, /user-set-admin.

AMZ BOX FINISH (owner, 2026-12-02): 'pack' or 'royalmail' — ONE choice for everyone (utils/amzBoxFinish.js, THE copy): Pack box or
         Royal Mail on AMZ Shipment and Goods In, the other hidden. Those two screens read /me fresh each time they open, so a switch
         on the Users screen shows the next time they're opened. Hidden on screen only.

READ ONLY. The user comes from verifyToken, which reads app_users fresh on every request; the AMZ box choice is read here.
=======================================================================================================================================
Success Response:
{
  "return_code": "SUCCESS",
  "id": 12,
  "display_name": "Dougie",
  "is_admin": false,
  "amz_box_finish": "pack"      // or "royalmail"
}
=======================================================================================================================================
Return Codes:
"SUCCESS"
"UNAUTHORIZED"   (from verifyToken)
"SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/verifyToken');
const { query } = require('../database');
const { readAmzBoxFinish } = require('../utils/amzBoxFinish');
const logger = require('../utils/logger');

router.use(verifyToken);

router.get('/', async (req, res) => {
  try {
    return res.json({
      return_code: 'SUCCESS',
      id: req.user.id,
      display_name: req.user.display_name,
      is_admin: req.user.is_admin === true,
      amz_box_finish: await readAmzBoxFinish({ query }),
    });
  } catch (err) {
    logger.error('[me] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: 'Failed to read who is signed in' });
  }
});

module.exports = router;
