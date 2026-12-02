/*
=======================================================================================================================================
API Route: amz_royal_mail_box
=======================================================================================================================================
Method: POST
Purpose: AMZ Shipment's "Royal Mail" button (owner, 2026-12-01 — rules in utils/amzRoyalMailBox.js): the user's box becomes ONE Amazon
         shipment of its own, booked on Amazon's "Other", marked shipped here, with ONE Click & Drop label, its tracking sent to Amazon. REAL: it books.
         Runs IN THE BACKGROUND (1–3 minutes): answers at once, the screen follows GET /amz-inbound-status → royalMail.
         The same key never books twice: pressed again it returns the run, or continues the plan already booked.

Request Body: { "key": "k3f9…", "lines": [ { "code": "1010551-039", "qty": 2 } ],
                "dims": { "length": "46", "width": "46", "height": "33", "weight": "12.5" },
                "refill": { "box": 7, "expect": [ { "code": "1010551-039", "qty": 2 } ] } }   // optional: an UNPACKED Box 7 — taken out of
                                                                                              // the stored boxes on success (owner, 2026-12-02)
Success Response: { "return_code": "SUCCESS", "royalMail": { ...see utils/amzRoyalMailBox.js → job } }
=======================================================================================================================================
Return Codes:
"SUCCESS" · "MISSING_FIELDS" · "NOT_MEASURED" · "BAD_WEIGHT" (over Royal Mail's limit) · "NO_SKU" · "BUSY" (another box, or Do shipment) ·
"STALE" (the unpacked box changed on another screen) · "BOOKED" (Do shipment booked, the stored boxes are frozen) ·
"CLICKDROP_ERROR" (not answering; nothing booked) · "UNAUTHORIZED" · "SERVER_ERROR". Every one but SUCCESS / SERVER_ERROR = nothing started.
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/verifyToken');
const royalMailBox = require('../utils/amzRoyalMailBox');
const logger = require('../utils/logger');

router.use(verifyToken);

router.post('/', async (req, res) => {
  try {
    const { key, lines, dims, refill } = req.body || {};
    const r = await royalMailBox.start({ by: req.user.display_name, key, lines, dims, refill });
    if (r.error) return res.json({ return_code: r.error, message: r.message });
    return res.json({ return_code: 'SUCCESS', royalMail: r.job });
  } catch (err) {
    logger.error('[amz-royal-mail-box] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: `Couldn’t start the Royal Mail box: ${err.message}` });
  }
});

module.exports = router;
