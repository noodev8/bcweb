/*
=======================================================================================================================================
Module: utils/ebayReturns.js
=======================================================================================================================================
Purpose: READ eBay returns for the Update Orders run (owner, 2026-11-28: "pull it into our system of handling returns"). Network only —
         no database. The booking is utils/ebayOrderSync.js → bookReturns, inside the run's transaction; this runs BEFORE it, in the
         eBay channel's fetch(), the same split as utils/ebayOrders.js.

WHAT IT RETURNS — fetchEbayReturns(bookedReturnIds) -> { refunded, open, truncated, error }
  refunded  [{ returnId, orderId, sku, qty, refund, refundDate }] — returns where eBay has ACTUALLY paid the buyer back
            (sellerTotalRefund.actualRefundAmount present) and that we haven't booked yet (bookedReturnIds). Only these get booked —
            a return the buyer has opened but not sent, or that was closed with no refund, changes nothing in `sales`.
  open      count of returns still running (not CLOSED) — for the run's note, so a pair on its way back is visible.
  error     a message when the returns read failed. NEVER thrown: a returns problem must not stop orders being imported (the caller
            notes it and the next press tries again — every refunded return in the window is seen again until it is booked).

WHERE THE SKU COMES FROM: a return names the eBay item + transaction, not our code. One getOrder per NEW refunded return finds the
line whose lineItemId is the return's transactionId (they are the same number) and reads its SKU (our code = eBay's Custom label).
Small volumes, so the per-return call is cheap; capped at LOOKUP_CAP per press, the rest wait for the next.

REFUND DATE: the order's paymentSummary.refunds entry whose refundReferenceId is the return id (that is how eBay links them), else the
line's latest refund, else now. Written as the Europe/London date by the caller.

API: Post-Order API GET /post-order/v2/return/search. It takes the same seller OAuth token as the Fulfillment API but with the header
'Authorization: IAF <token>' (not Bearer) — probed 2026-11-28, 200 with the existing scopes, no new consent needed.
=======================================================================================================================================
*/

const { userToken, dropUserToken } = require('./ebayAuth');
const { ebayRest } = require('./ebayRest');

const SEARCH = 'https://api.ebay.com/post-order/v2/return/search';
const WINDOW_DAYS = 60;   // returns OPENED in the last 60 days (owner, 2026-11-28): opened within 30 days of delivery, refunded within weeks
const PAGE_LIMIT = 100;
const MAX_PAGES = 5;
const LOOKUP_CAP = 25;
const TIMEOUT_MS = 30000;

async function searchPage(page, fromIso) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(`${SEARCH}?limit=${PAGE_LIMIT}&offset=${page}&creation_date_range_from=${encodeURIComponent(fromIso)}`, {
      headers: { Authorization: `IAF ${await userToken()}`, Accept: 'application/json', 'Content-Type': 'application/json',
                 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_GB' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.status === 401 && attempt === 1) { dropUserToken(); continue; }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`eBay returns answered HTTP ${res.status}`);
    return body;
  }
  throw new Error('eBay rejected the seller token twice (returns)');
}

// The refund date for one return, from its order (see the header).
function refundDateOf(order, line, returnId) {
  const pay = ((order.paymentSummary && order.paymentSummary.refunds) || [])
    .find((r) => String(r.refundReferenceId) === String(returnId) && r.refundDate);
  if (pay) return pay.refundDate;
  const lineDates = ((line && line.refunds) || []).map((r) => r.refundDate).filter(Boolean).sort();
  return lineDates.length ? lineDates[lineDates.length - 1] : new Date().toISOString();
}

async function fetchEbayReturns(bookedReturnIds = []) {
  const out = { refunded: [], open: 0, truncated: false, error: null };
  try {
    const booked = new Set(bookedReturnIds.map(String));
    const fromIso = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString();
    const members = [];
    let page = 1;
    for (; page <= MAX_PAGES; page++) {
      const body = await searchPage(page, fromIso);
      const batch = Array.isArray(body.members) ? body.members : [];
      members.push(...batch);
      const pages = body.paginationOutput ? Number(body.paginationOutput.totalPages) || 1 : 1;
      if (page >= pages || !batch.length) break;
    }
    if (page > MAX_PAGES) out.truncated = true;

    out.open = members.filter((m) => m.state !== 'CLOSED').length;
    const due = members.filter((m) => m.sellerTotalRefund && m.sellerTotalRefund.actualRefundAmount && !booked.has(String(m.returnId)));

    for (const m of due.slice(0, LOOKUP_CAP)) {
      const item = (m.creationInfo && m.creationInfo.item) || {};
      const order = (await ebayRest('GET', `/sell/fulfillment/v1/order/${encodeURIComponent(m.orderId)}`)).body || {};
      const line = (order.lineItems || []).find((li) => String(li.lineItemId) === String(item.transactionId)) ||
                   (order.lineItems || []).find((li) => String(li.legacyItemId) === String(item.itemId));
      out.refunded.push({
        returnId: String(m.returnId),
        orderId: m.orderId,
        sku: line && line.sku ? String(line.sku).trim() : '',
        qty: Number(item.returnQuantity) || 1,
        refund: Number(m.sellerTotalRefund.actualRefundAmount.value) || 0,
        refundDate: refundDateOf(order, line, m.returnId)
      });
    }
    if (due.length > LOOKUP_CAP) out.truncated = true;
  } catch (err) {
    out.error = err.message;
  }
  return out;
}

module.exports = { fetchEbayReturns };
