/*
=======================================================================================================================================
API Route: amz_royal_mail_labels
=======================================================================================================================================
Method: POST
Purpose: Both labels of a Royal Mail box (utils/amzRoyalMailBox.js), for the Zebra: Amazon's box label and the Click & Drop label. Print and
         reprint. A POST because it finishes what the press that booked the box couldn't: the Click & Drop order (never a second one: found by
         its reference first) and its tracking sent to Amazon (never over a number Amazon already has).

Request Body: { "planId": "wf…" }      // a box the Royal Mail button booked
Success Response: { "return_code": "SUCCESS", "fba": "FBA15…", "trackingNumber": "KT131220208GB" | null,
                    "boxPdf": "<base64>" | null, "rmPdf": "<base64>" | null, "labelError": null | "what couldn't be got" }
=======================================================================================================================================
Return Codes: "SUCCESS" · "NOT_FOUND" · "BUSY" · "UNAUTHORIZED" · "SERVER_ERROR"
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
    const r = await royalMailBox.labels({ by: req.user.display_name, planId: req.body?.planId });
    if (r.error) return res.json({ return_code: r.error, message: r.message });
    return res.json({ return_code: 'SUCCESS', fba: r.fba, trackingNumber: r.trackingNumber, boxPdf: r.boxPdf, rmPdf: r.rmPdf, labelError: r.labelError });
  } catch (err) {
    logger.error('[amz-royal-mail-labels] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: `Couldn’t get the labels: ${err.message}` });
  }
});

module.exports = router;
