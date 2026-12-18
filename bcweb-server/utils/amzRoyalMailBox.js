/*
=======================================================================================================================================
Util: utils/amzRoyalMailBox.js   — AMZ Shipment's "Royal Mail" button: ONE BOX = ONE AMAZON SHIPMENT + ONE CLICK & DROP LABEL
=======================================================================================================================================
THE copy of the rules. Owner, 2026-12-01: "royal mail is single boxes every time. SO next to the pack box button add a 'royal mail' button -
this button will do the amz shipment and click and drop label for that current box."

The box is the user's own box (in their browser, never stored in amzshipment), so it takes no box number and the packed boxes waiting for
Do shipment are not touched, renumbered or frozen by it — EXCEPT an UNPACKED box (owner, 2026-12-02: "let me unpack a box and then do
royal mail"): your box is then a refill of stored Box N (`refill` = { box, expect }, as Pack sends it). The press checks Box N is still
what the screen showed before anything is booked (STALE otherwise), and step 3 DELETES Box N from amzshipment, the boxes after it moving
down one (utils/amzShipment.js → deleteBoxAndRenumber, as Delete box), in the same transaction as the archive — so its shoes are never in
both shipments. Not while Do shipment is booked (the boxes are frozen: BOOKED). Should Box N change on another bench in the 1–3 minutes
the booking takes, it is NOT deleted and the result says so loudly (refillWarning): a person deletes it.
One press, in the background (GET /amz-inbound-status → royalMail):
  1. CHECKS    size and weight given, every code has an Amazon SKU, at most Royal Mail's 20 kg, Click & Drop answers. Nothing made yet.
  2. AMAZON    the same steps as Do shipment, from utils/amzInbound.js (makePlan / bookPlan): drafts cleared, plan, one pack group, one
               warehouse, carrier Amazon's "Other", ready TODAY. There is no confirm box, so a placement fee, or a warehouse address that
               isn't a full GB one, STOPS it and cancels the plan (free).
  3. SHIPPED   once booked, the box is archived as a shipment of its own and its units come off C3-Amazon: what Mark shipped does, for
               this box alone (utils/amzShipment.js). It leaves the user's box on the screen.
  4. LABEL     one Click & Drop order: Tracked 48, parcel (what the owner made by hand: amz-20261124, amz-20261130, read 2026-12-01), to
               the warehouse address Amazon gave, Amazon's box weight, reference = Amazon's box id (FBA15…U000001).
  5. TRACKING  the Royal Mail number sent to Amazon straight away (owner, 2026-12-01: "send the tracking to amz automatically"), unless
               Amazon has a number for the box already. Amazon holds it, nothing is stored here.
  The screen then prints Amazon's box label and the Royal Mail label. A label or tracking that fails doesn't undo the booking: Print labels
  tries again whatever is missing.

Marking it shipped on Amazon is still done in Seller Central. The manifest is the usual one (Fulfill on
Customer Orders manifests everything Click & Drop has waiting).

NEVER BOOKED TWICE. The box carries a key (made by the screen, kept with the box), written to bclog the moment the warehouse is confirmed:
  "Royal Mail box <key> booked: plan <wf…>, 16 units"           — from here the same key can only CONTINUE that plan, never make another
  "Royal Mail box <key> shipped: FBA15… to LBA4, shipment 176"  — in the same transaction as the archive + stock, so that's once only
So a lost connection, a reload or a server restart is answered by pressing Royal Mail again. bclog because there is no table (owner rule).
amzInbound.royalMailPlans() reads the first line so these shipments, still open on Amazon, don't stop the next Do shipment.
The Click & Drop order is found by its reference before one is made, so postage is never paid twice.
=======================================================================================================================================
*/

const inbound = require('./amzInbound');
const clickDrop = require('./clickDrop');
const { query } = require('../database');
const { withTransaction } = require('./transaction');
const { cleanDims, cleanLines, lookupAmzProduct, takeOffShelf, nextShipmentId, lockBoxIfUnchanged, deleteBoxAndRenumber } = require('./amzShipment');
const { logActivity, writeBcLog } = require('./bclog');
const logger = require('./logger');

const { Stop, say, get, listAll } = inbound;
const BASE = '/inbound/fba/2024-03-20';
const SECTION = 'AMZ Shipment';
const SERVICE = clickDrop.SERVICE_CODES[5]; // Tracked 48
const KEY = /^[a-z0-9]{8,24}$/;

// The last press (in memory): { id, key, by, state: 'running'|'done'|'stopped'|'failed', step, log, warnings, message, lines, units,
//   placed, refillBox, result: { planId, fba, warehouse, town, shipmentNo, units, short, trackingNumber, trackingSent, labelError,
//   sellerCentral, removedBox, refillWarning } }   refillBox = the stored box this one was unpacked from (null = a new box).
// `placed` = Amazon has it booked, so the box may only be continued (the screen keeps it locked).
let job = null;
let seq = 0;
const status = () => (job ? JSON.parse(JSON.stringify(job)) : null);

// The plan this key has already booked, or null.
async function bookedPlan(key) {
  const { rows } = await query(
    `SELECT log FROM bclog WHERE section = $1 AND log LIKE $2 ORDER BY created_at DESC LIMIT 1`,
    [SECTION, `Royal Mail box ${key} booked: plan %`]
  );
  return rows[0] ? (rows[0].log.match(/ booked: plan (\S+),/) || [])[1] || null : null;
}

// Returns { error, message } | { job }.
async function start({ by, key, lines, dims, refill }) {
  if (!KEY.test(String(key || ''))) return { error: 'MISSING_FIELDS', message: 'key is required' };
  if (job && job.key === key && (job.state === 'running' || job.state === 'done')) return { job: status() };
  const rf = refill == null ? null : cleanRefill(refill);
  if (rf === false) return { error: 'MISSING_FIELDS', message: 'refill must be { box, expect }' };
  const qtyByCode = cleanLines(lines);
  if (!qtyByCode || !qtyByCode.size) return { error: 'MISSING_FIELDS', message: 'The box is empty' };
  const d = cleanDims(dims);
  if (!d.length || !d.width || !d.height || !d.weight) return { error: 'NOT_MEASURED', message: 'Put in the length, width, height and weight first' };
  if (Number(d.weight) > clickDrop.MAX_KG) return { error: 'BAD_WEIGHT', message: `Royal Mail takes up to ${clickDrop.MAX_KG} kg and this box is ${d.weight} kg` };

  // One line per Amazon SKU, as amzshipment keeps them (two codes can share one).
  const bySku = new Map();
  for (const [code, qty] of qtyByCode) {
    const p = await lookupAmzProduct({ query }, code);
    if (!p || !p.sku || !p.fnsku) return { error: 'NO_SKU', message: `${code} has no Amazon SKU/FNSKU, so the box can't go — take it out first` };
    const had = bySku.get(p.sku);
    if (had) had.qty += qty; else bySku.set(p.sku, { ...p, qty });
  }
  inbound.shipFrom(); // throws when the phone is missing, before anything is sent
  // An unpacked box: it comes out of the stored shipment on success, so it must still be there as shown, and the boxes not frozen.
  // A box already booked by an earlier press is let through (it must be finished): markShipped checks again and warns if it can't.
  if (rf && !(await bookedPlan(key))) {
    const booked = inbound.frozen();
    if (booked) return { error: 'BOOKED', message: `The shipment is booked with Amazon${booked.fba ? ` (${booked.fba})` : ''}, so Box ${rf.box} can't come out of it until it's marked shipped` };
    const same = await withTransaction((client) => lockBoxIfUnchanged(client, rf.box, rf.expect));
    if (!same) return { error: 'STALE', message: `Box ${rf.box} has changed on another screen, so nothing was booked` };
  }
  try {
    await clickDrop.findByReference(`rm-${key}`); // is Click & Drop answering? Asked before Amazon is booked.
  } catch (e) {
    return { error: 'CLICKDROP_ERROR', message: `Click & Drop isn't answering, so nothing was booked: ${e.message}` };
  }
  const busy = inbound.lockRm(); // nothing awaited between this and newJob
  if (busy) return { error: 'BUSY', message: busy };
  seq += 1;
  const box = {
    box: 1, dims: { length: Number(d.length), width: Number(d.width), height: Number(d.height), weight: Number(d.weight) },
    lines: [...bySku.values()].map((p) => ({ sku: p.sku, code: p.code, qty: p.qty })),
  };
  const units = box.lines.reduce((n, l) => n + l.qty, 0);
  job = {
    id: seq, key, by, startedAt: new Date().toISOString(), state: 'running', step: 'Starting', log: [], warnings: [], message: null,
    lines: [...qtyByCode].map(([code, qty]) => ({ code, qty })), units, placed: false, refillBox: rf ? rf.box : null, result: null,
  };
  run(job, box, { products: [...bySku.values()], d, qtyByCode, refill: rf }).catch((e) => logger.error('[amzRoyalMailBox]', e.message)); // never throws
  return { job: status() };
}

async function run(j, box, parts) {
  let planId = null; // a plan of this run's own that may still be cancelled
  let b;
  try {
    say('Checking Amazon', j);
    const prior = await bookedPlan(j.key);
    if (prior) {
      j.placed = true;
      b = await resume(prior, box);
    } else {
      for (const d of (await inbound.activePlanDetails()).filter((x) => !inbound.isBooked(x))) {
        say(`Cancelling an old draft${d.name ? ` (${d.name})` : ''}`, j);
        await inbound.cancelPlan(d.inboundPlanId);
      }
      const p = await inbound.makePlan([box], { boxes: 1, units: j.units }, j, (id) => { planId = id; });
      const fee = inbound.feeTotal(p.place.fees);
      if (fee > 0) throw new Stop(`Amazon wants a £${fee.toFixed(2)} fee for this shipment, so nothing was booked.`);
      checkAddress(p.dest);
      const r = await inbound.bookPlan({
        plan: p, warehouse: p.dest.warehouseId || 'the warehouse', readyDate: inbound.todayLondon(), carrier: 'royalmail', maxCost: null, j,
        onPlaced: async () => {
          j.placed = true;
          await logActivity({ who: j.by, section: SECTION, log: `Royal Mail box ${j.key} booked: plan ${planId}, ${j.units} units` });
        },
      });
      b = r.b;
    }
    if (!b || !b.fba) throw new Stop('Amazon booked it but hasn’t given the FBA number yet.');

    say('Marking it shipped', j);
    const shipped = await markShipped(j, b, parts);
    j.result = {
      planId: b.planId, fba: b.fba, warehouse: b.warehouse, town: b.town, shipmentNo: shipped.shipmentNo, short: shipped.short,
      units: j.units, trackingNumber: null, trackingSent: false, labelError: null, sellerCentral: b.sellerCentral,
      removedBox: shipped.removedBox, refillWarning: shipped.refillWarning,
    };
    say('Making the Royal Mail label', j);
    try {
      const o = await ensureLabel(b, j.by);
      j.result.trackingNumber = o.trackingNumber || null;
      say('Sending the tracking to Amazon', j);
      await ensureTracking(b, o, j.by);
      j.result.trackingSent = true;
    } catch (e) {
      logger.error('[amzRoyalMailBox] label:', e.message, JSON.stringify(e.body || null).slice(0, 1000));
      j.result.labelError = e.message;
    }
    j.state = 'done';
    say('Done', j);
  } catch (e) {
    const stopped = e instanceof Stop;
    if (!stopped) logger.error('[amzRoyalMailBox] failed:', e.message);
    j.message = e.message;
    if (j.placed) {
      j.message += ' It IS booked with Amazon, so nothing was cancelled. If its carrier isn’t set, set it in Seller Central; then press Royal Mail again to finish it (it won’t book twice).';
      const id = planId || (await bookedPlan(j.key).catch(() => null));
      if (id) j.sellerCentral = inbound.sellerCentral(id);
    } else if (planId) {
      try {
        await inbound.cancelPlan(planId);
        j.message += ' The plan was cancelled, nothing booked.';
      } catch (ce) {
        j.message += ` Cancelling the plan failed too (${ce.message}). The next press clears it.`;
      }
    }
    logActivity({ who: j.by, section: SECTION, log: `Royal Mail box ${j.key} ${stopped ? 'stopped' : 'failed'}: ${j.message}` });
    j.state = stopped ? 'stopped' : 'failed';
  } finally {
    inbound.releaseRm();
  }
}

// This box was booked by an earlier press: the same shoes, with its carrier set, or it can't go on.
async function resume(planId, box) {
  const plan = await get(`${BASE}/inboundPlans/${planId}`);
  const b = await inbound.describeBooked(plan);
  if (!(await inbound.planMatches(plan, inbound.skuTotals([box])))) {
    throw new Stop(`This box was booked as ${b.fba || 'an Amazon shipment'} with different shoes in it. Put it back as it was and press again.`);
  }
  if (!b.carrierSet) throw new Stop('Its carrier isn’t set on Amazon yet.');
  return b;
}

// refill as the screen sends it → { box, expect }, or false when it isn't one.
function cleanRefill(r) {
  const box = Number(r && r.box);
  if (!Number.isInteger(box) || box < 1 || !Array.isArray(r.expect) || !r.expect.length) return false;
  return { box, expect: r.expect.map((l) => ({ code: String((l && l.code) || '').trim(), qty: Number(l && l.qty) })) };
}

// The archive + stock, once per key (the bclog line is written in the same transaction, and read under amzshipment's lock). An unpacked
// box's stored Box N is deleted in the same transaction (see the header), so it is taken out exactly once, with the shipping.
async function markShipped(j, b, { products, d, qtyByCode, refill }) {
  return withTransaction(async (client) => {
    // Pack / Delete's lock first, then the table's (the order they take them in), so the stored box numbers can't move under this.
    if (refill) await client.query(`SELECT pg_advisory_xact_lock(hashtext('amzshipment:new-box'))`);
    const shipmentNo = await nextShipmentId(client); // takes the lock
    const done = (await client.query(
      `SELECT log FROM bclog WHERE section = $1 AND log LIKE $2 LIMIT 1`, [SECTION, `Royal Mail box ${j.key} shipped: %`]
    )).rows[0];
    if (done) {
      const removed = (done.log.match(/Box (\d+) taken out/) || [])[1];
      return { shipmentNo: Number((done.log.match(/shipment (\d+)/) || [])[1]) || null, short: 0, removedBox: removed ? Number(removed) : null, refillWarning: null };
    }
    let removedBox = null;
    let refillWarning = null;
    if (refill) {
      const booked = inbound.frozen();
      if (!booked && (await lockBoxIfUnchanged(client, refill.box, refill.expect))) {
        await deleteBoxAndRenumber(client, refill.box);
        removedBox = refill.box;
      } else {
        refillWarning = `Box ${refill.box} was NOT taken out of the shipment (${booked ? 'the shipment is booked with Amazon' : 'it changed on another screen'}). Delete it there, or its shoes go twice.`;
      }
    }
    for (const p of products) {
      await client.query(
        `INSERT INTO amzshipment_archive (id, box, supplier, code, sku, fnsku, qty, weight, length, height, width)
         VALUES ($1, 1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [shipmentNo, p.supplier, p.code, p.sku, p.fnsku, p.qty, d.weight, d.length, d.height, d.width]
      );
    }
    const taken = await takeOffShelf(client, qtyByCode);
    const short = [...qtyByCode].reduce((n, [code, qty]) => n + Math.max(0, qty - (taken.get(code) || 0)), 0);
    const fromBox = removedBox ? `, Box ${removedBox} taken out of the stored boxes` : refill ? `, Box ${refill.box} NOT taken out (changed)` : '';
    await writeBcLog(client, { who: j.by, section: SECTION, log: `Royal Mail box ${j.key} shipped: ${b.fba} to ${b.warehouse || '?'}, shipment ${shipmentNo}, ${j.units} units, ${short} not on C3-Amazon${fromBox}` });
    return { shipmentNo, short, removedBox, refillWarning };
  });
}

function checkAddress(dest) {
  const a = (dest && dest.address) || {};
  if (a.countryCode !== 'GB' || !a.addressLine1 || !a.city || !a.postalCode) throw new Stop('Amazon gave no full UK address for the warehouse.');
  return a;
}

// The town line. Royal Mail prints the town but NOT the county field (read on a real label 2026-12-01: Amazon's DONCASTER was left off), and
// the owner wants it on the label ("we want doncaster on the royal mail label too"), so it goes on the town: "New Rossington, Doncaster".
function townLine(a) {
  const city = String(a.city || '').trim();
  const county = String(a.stateOrProvinceCode || '').trim();
  // Nothing to add: none given, a region code ('ENG'), or the town already says it.
  if (!county || /^[A-Z]{2,3}$/.test(county) || city.toLowerCase().includes(county.toLowerCase())) return city;
  return `${city}, ${inbound.titleCase(county)}`;
}

// The box's Click & Drop order, made if it isn't there. Returns { boxId, orderIdentifier, trackingNumber }.
async function ensureLabel(b, by) {
  const sh = await get(`${BASE}/inboundPlans/${b.planId}/shipments/${b.shipmentId}`);
  const boxes = (await listAll(`${BASE}/inboundPlans/${b.planId}/shipments/${b.shipmentId}/boxes`, { pageSize: 100 }, 'boxes')).filter((x) => x.boxId);
  if (boxes.length !== 1) throw new Error(`Amazon has ${boxes.length} boxes on ${b.fba}, not 1`);
  const ref = boxes[0].boxId;
  const there = await clickDrop.findByReference(ref);
  if (there) return { boxId: ref, orderIdentifier: there.orderIdentifier, trackingNumber: there.trackingNumber || null };
  if (inbound.trackingOf(sh).length) throw new Error('Amazon already has tracking for this box, so no new Royal Mail label was made');
  const a = checkAddress(sh.destination);
  const kg = inbound.kgOf(boxes[0].weight);
  if (!(kg > 0 && kg <= clickDrop.MAX_KG)) throw new Error(`Amazon has the box at ${kg} kg; Royal Mail takes up to ${clickDrop.MAX_KG} kg`);
  const made = await clickDrop.createOrder({
    ordernum: ref, serviceCode: SERVICE, weightKg: kg, company: a.name || a.companyName || `Amazon ${b.warehouse || ''}`,
    address1: a.addressLine1, address2: a.addressLine2, city: townLine(a), postcode: a.postalCode,
  });
  logActivity({ who: by, section: SECTION, log: `Royal Mail label: ${ref} to ${b.warehouse || a.postalCode}, ${made.trackingNumber || 'no tracking yet'}, ${kg} kg, Tracked 48` });
  return { boxId: ref, orderIdentifier: made.orderIdentifier, trackingNumber: made.trackingNumber };
}

// The label's tracking on Amazon. A number Amazon already has is never overwritten: ours = done, another = said, for a person to sort out.
async function ensureTracking(b, o, by) {
  const has = inbound.trackingOf(await get(`${BASE}/inboundPlans/${b.planId}/shipments/${b.shipmentId}`)).find((x) => x.boxId === o.boxId);
  if (has && has.trackingId === o.trackingNumber) return;
  if (has) throw new Error(`Amazon has tracking ${has.trackingId} for this box, not ${o.trackingNumber || 'this label’s'}. Check it in Seller Central`);
  const trackingId = o.trackingNumber || ((await clickDrop.findByReference(o.boxId)) || {}).trackingNumber;
  if (!trackingId) throw new Error('Click & Drop hasn’t given the tracking number yet, so it isn’t on Amazon');
  if (!(await inbound.royalMailPlans()).has(b.planId)) throw new Error('this isn’t a Royal Mail box, so no tracking was sent'); // the guard asks too
  inbound.vetRmPlan(b.planId);
  try {
    await inbound.sendTracking(b, [{ boxId: o.boxId, trackingId }], 'Sending the Royal Mail tracking to Amazon');
  } catch (e) {
    throw new Error(`The tracking ${trackingId} isn’t on Amazon: ${e.message}`, { cause: e });
  }
  o.trackingNumber = trackingId;
  logActivity({ who: by, section: SECTION, log: `Royal Mail tracking sent to Amazon: ${o.boxId} ${trackingId}` });
}

// Both labels of a Royal Mail box, to print or reprint, and its tracking sent if it isn't on Amazon yet: { boxPdf, rmPdf, fba,
// trackingNumber, labelError }. Either PDF can be null. Only a plan this button booked.
let labelling = false;
async function labels({ by, planId }) {
  if (!(await inbound.royalMailPlans()).has(String(planId || ''))) return { error: 'NOT_FOUND', message: 'That isn’t a Royal Mail box' };
  if (labelling) return { error: 'BUSY', message: 'The labels are being made. Wait a moment.' };
  labelling = true;
  try {
    const b = await inbound.describeBooked(await get(`${BASE}/inboundPlans/${planId}`));
    const errors = [];
    let boxPdf = null;
    let rmPdf = null;
    let trackingNumber = null;
    let trackingSent = false;
    try { boxPdf = (await inbound.boxLabels(b)).pdf; } catch (e) { errors.push(`Amazon box label: ${e.message}`); }
    try {
      const o = await ensureLabel(b, by);
      trackingNumber = o.trackingNumber || null;
      try { rmPdf = (await clickDrop.getLabel(o.orderIdentifier)).toString('base64'); } catch (e) { errors.push(`Royal Mail label: ${e.message}`); }
      try {
        await ensureTracking(b, o, by);
        trackingSent = true;
        trackingNumber = o.trackingNumber;
      } catch (e) { errors.push(e.message); }
    } catch (e) { errors.push(`Royal Mail label: ${e.message}`); }
    if (job && job.result && job.result.planId === planId) {
      job.result.trackingNumber = trackingNumber || job.result.trackingNumber;
      job.result.trackingSent = trackingSent;
      job.result.labelError = rmPdf && trackingSent ? null : errors.join('. ');
    }
    return { boxPdf, rmPdf, fba: b.fba, trackingNumber, labelError: errors.join('. ') || null };
  } finally {
    labelling = false;
  }
}

module.exports = { start, status, labels, townLine };
