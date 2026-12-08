/*
=======================================================================================================================================
API Route: supplier_stock_update_status
=======================================================================================================================================
Method: GET
Purpose: Products & stock → Rieker stock (owner, 2026-12-08): the Update run this server remembers (utils/supplierStockUpdate.js), and
         what is stored whatever it remembers — the list's date and style count, when Amazon was last read and how many ranked.
         Polled by the screen while a run goes. READ ONLY.

Query: ?supplier=rieker
Success Response: { "return_code": "SUCCESS", "job": { ... } | null,
                    "stored": { "list_date": "2026-12-05", "styles": 812, "scanned_at": "2026-12-05T10:12:00Z", "scanned_list_date": "2026-12-05", "ranked": 214 } }
=======================================================================================================================================
Return Codes: "SUCCESS" · "BAD_SUPPLIER" · "UNAUTHORIZED" · "SERVER_ERROR"
=======================================================================================================================================
*/

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/verifyToken');
const update = require('../utils/supplierStockUpdate');
const { SUPPLIERS } = require('../utils/supplierStockLoad');
const logger = require('../utils/logger');

router.use(verifyToken);

router.get('/', async (req, res) => {
  try {
    const supplier = String(req.query.supplier || '');
    if (!SUPPLIERS.includes(supplier)) return res.json({ return_code: 'BAD_SUPPLIER', message: `No stock list reader for "${supplier}"` });
    const job = update.status();
    const stored = await update.stored(supplier);
    return res.json({ return_code: 'SUCCESS', job: job && job.supplier === supplier ? job : null, stored });
  } catch (err) {
    logger.error('[supplier-stock-update-status] error:', err.message);
    return res.json({ return_code: 'SERVER_ERROR', message: `Couldn’t read the update: ${err.message}` });
  }
});

module.exports = router;
