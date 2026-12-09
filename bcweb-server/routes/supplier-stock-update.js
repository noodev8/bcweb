/*
=======================================================================================================================================
API Route: supplier_stock_update
=======================================================================================================================================
Method: POST (multipart/form-data, one file in field "pdf")
Purpose: Products & stock → Rieker stock's Update button (owner, 2026-12-08 — rules in utils/supplierStockUpdate.js): the supplier's
         stock list PDF → supplier_stock + Can't get set / released, then every style we can get looked up on Amazon (Prospects →
         Rieker list). REAL: it writes. Runs IN THE BACKGROUND (~5–10 minutes): answers at once, the screen follows
         GET /supplier-stock-update-status.

Request: form field "supplier" ("rieker", the only one with a list reader) + file "pdf"
Success Response: { "return_code": "SUCCESS", "job": { ...see utils/supplierStockUpdate.js → job } }
=======================================================================================================================================
Return Codes:
"SUCCESS" · "NO_FILE" · "NOT_PDF" · "FILE_TOO_LARGE" · "BAD_SUPPLIER" · "BUSY" (a run is going) · "UNAUTHORIZED" · "SERVER_ERROR".
Every one but SUCCESS = nothing started.
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const multer = require('multer');
const { verifyToken } = require('../middleware/verifyToken');
const update = require('../utils/supplierStockUpdate');
const { SUPPLIERS } = require('../utils/supplierStockLoad');
const logger = require('../utils/logger');

router.use(verifyToken);

// Rieker's list runs ~50MB (the 09/12/2026 one was 47MB), so 100MB. nginx on the VPS must allow the same for this path
// (docs/deploy.txt) — the site-wide 25M answers a bare 413 before Node sees the file.
const MAX_MB = 100;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });

router.post('/', (req, res) => {
  upload.single('pdf')(req, res, async (uploadErr) => {
    try {
      if (uploadErr) {
        if (uploadErr.code === 'LIMIT_FILE_SIZE') return res.json({ return_code: 'FILE_TOO_LARGE', message: `The PDF is larger than ${MAX_MB}MB` });
        return res.json({ return_code: 'SERVER_ERROR', message: uploadErr.message || 'Upload failed' });
      }
      const supplier = String((req.body && req.body.supplier) || '');
      if (!SUPPLIERS.includes(supplier)) return res.json({ return_code: 'BAD_SUPPLIER', message: `No stock list reader for "${supplier}"` });
      if (!req.file) return res.json({ return_code: 'NO_FILE', message: 'Pick the stock list PDF first' });
      const r = await update.start({ by: req.user.display_name, supplier, pdf: req.file.buffer, fileName: req.file.originalname });
      if (r.error) return res.json({ return_code: r.error, message: r.message });
      return res.json({ return_code: 'SUCCESS', job: r.job });
    } catch (err) {
      logger.error('[supplier-stock-update] error:', err.message);
      return res.json({ return_code: 'SERVER_ERROR', message: `Couldn’t start the update: ${err.message}` });
    }
  });
});

module.exports = router;
