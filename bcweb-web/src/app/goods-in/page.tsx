'use client';
/*
=======================================================================================================================================
Page: /goods-in  (Goods In — booking a delivery onto the shelf)
=======================================================================================================================================
Purpose: The far end of the Order Status errand. Stock ordered from a supplier turns up in boxes; this is where each unit is scanned,
         told which shelf it belongs on, and written into stock. It is the only screen on the platform that ADDS units.

Ported from the legacy PowerBuilder Goods In screen (source in docs/goodsin/). The BEHAVIOUR is the legacy behaviour — Amazon-bound
units go to the C3-Amazon staging shelf, everything else goes to the shelf the operator picked, an unresolvable scan stops the line.
The layout is not: see the header on GoodsInStation for why the whole screen is one enormous destination word.

EVERYTHING IT READS IS LIVE: /goods-in-expected is the real ON ORDER stage of `orderstatus` (placed, not yet arrived, every supplier)
and /goods-in-lookup resolves each scan against the real `skumap`. What does not exist yet is the WRITE that books a unit in, so the
run is held client-side and the screen says so on its face. src/lib/goodsInWrite.ts carries the contract for that route, taken off the
legacy source, and is the only file that has to change when it lands.

YOUR AMZ BOX (2026-10-16 — replaced the unlocked-box warning). Amazon units booked in here go into the user's AMZ box, which lives in
this browser until it's packed on AMZ Shipment (src/lib/amzActiveBox.ts). A strip above the station says how many shoes are in it,
with a link to go and pack it. Closable (owner, 2026-10-16: "they might not care rn"): × hides it for this tab until that box is packed.
After a Pack that came straight back here (AMZ Shipment's tick-box), a green strip says the number the box was given — the packer
writes it on the carton — until closed or the next shoe is scanned.

PACK FROM HERE (owner, 2026-10-28: "let the user pack an amz shipment box from goods in so dont need to swap screen"). The strip's
Pack box opens the same Box size pop-up as AMZ Shipment (components/AmzBoxSizeDialog) and makes the same POST /amz-shipment-pack with
the same box from src/lib/amzActiveBox.ts — a refill (an unpacked box) packs back under its own number, a stale refill is dropped with
the shoes kept, exactly as there. Then the green "that's Box n" strip. Looking at, editing, deleting and shipping boxes stay on AMZ
Shipment.

ROYAL MAIL FROM HERE (owner, 2026-12-02: "goods in page - add the royal mail option for amz boxes next to the pack box"). Beside Pack
box, the same Royal Mail as AMZ Shipment's (src/lib/amzRoyalMail.ts, THE copy; server utils/amzRoyalMailBox.js): the Box size
pop-up, then the box becomes its own Amazon shipment with a Click & Drop label, and both labels print on the Zebra by themselves. An unpacked box goes with the press and comes out of the stored boxes, as there. The strip then shows the run's steps,
then the FBA id and tracking with Print labels and Download labels (owner, 2026-12-08: "just incase"), until closed or the next box's
first shoe goes in. /amz-inbound-status is read only while there is a box or a press here.
ONE BUTTON (owner, 2026-12-02): everyone gets Pack box OR Royal Mail — one choice, set on Admin -> Users (lib/amzBoxFinish.ts, read
fresh each time this screen opens); the other is hidden. A box Royal Mail was already pressed on keeps Royal Mail, so it can be finished.
=======================================================================================================================================
*/

import Link from 'next/link';
import { useState } from 'react';
import SizeDialog from '@/components/AmzBoxSizeDialog';
import { packAmzShipmentBox, getAmzInboundStatus } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { sendRoyalMailBox, printRoyalMailLabels, downloadRoyalMailLabels, royalMailNote } from '@/lib/amzRoyalMail';
import RoyalMailProcessing from '@/components/RoyalMailProcessing';
import { useAmzBoxFinish } from '@/lib/amzBoxFinish';
import { ArrowDownTrayIcon, CheckCircleIcon, CubeIcon, PrinterIcon, TruckIcon, XMarkIcon } from '@heroicons/react/24/outline';
import AppShell from '@/components/AppShell';
import GoodsInStation from '@/components/GoodsInStation';
import { useAuth } from '@/contexts/AuthContext';
import {
  activeUnits, dismissPacked, useActiveBox, readActiveBox, setActiveDims, packedActiveBox, setRefill, type ActiveDims,
} from '@/lib/amzActiveBox';

export default function GoodsInPage() {
  return (
    // The two C3-Amazon benches link to each other (owner, 2026-10-15): Amazon-bound units booked in here are boxed there.
    <AppShell title="Goods In" bigTitle headerRight={
        <Link href="/amz-shipment"
          className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-50">
          <CubeIcon className="h-4 w-4" />AMZ Shipment
        </Link>
      }>
      <YourAmzBox />
      <GoodsInStation />
    </AppShell>
  );
}

// See YOUR AMZ BOX in the header. The hide flag is per tab (sessionStorage), every access guarded — blocked storage just means it isn't
// remembered across a visit to AMZ Shipment.
const HIDE_KEY = 'goodsIn.hideAmzBox';
function loadHidden(): boolean {
  try { return sessionStorage.getItem(HIDE_KEY) === '1'; } catch { return false; }
}
function YourAmzBox() {
  const user = useAuth().displayName || '';
  const { finish } = useAmzBoxFinish();
  const box = useActiveBox(user);
  const units = activeUnits(box);
  const [hidden, setHidden] = useState(loadHidden);
  // The box was packed (empty again) -> forget the close, so the next box shows. Setting state while rendering is React's pattern for
  // state that follows other values (no effect needed); the guard stops it repeating.
  if (units === 0 && hidden) {
    setHidden(false);
    try { sessionStorage.removeItem(HIDE_KEY); } catch { /* nothing to forget */ }
  }
  function hide() {
    setHidden(true);
    try { sessionStorage.setItem(HIDE_KEY, '1'); } catch { /* not remembered */ }
  }
  const [sizeOpen, setSizeOpen] = useState<'pack' | 'royalmail' | null>(null);
  const [packing, setPacking] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);
  // ROYAL MAIL (see the header): the server's run — read only while there's a box or a press to follow, polled while it goes; the
  // press in flight; the finished box shown (its key) and its labels.
  const [rmBusy, setRmBusy] = useState(false);
  const [rmDone, setRmDone] = useState<string | null>(null);
  const [rmPrinting, setRmPrinting] = useState(false);
  const [rmMsg, setRmMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [rmSaving, setRmSaving] = useState(false);
  // The box's shoes when the Royal Mail notice went up: one more = the next box has started, and the notice clears (owner, 2026-12-08).
  const [rmBaseUnits, setRmBaseUnits] = useState(0);
  const inbound = useApiQuery(units > 0 || rmBusy || rmDone ? ['amz-inbound-status'] : null, getAmzInboundStatus, {
    refreshInterval: (d) => (d?.royalMail?.state === 'running' ? 2000 : 0),
  });
  const rmJob = inbound.data?.royalMail ?? null;
  const shownJob = rmDone && rmJob?.key === rmDone && rmJob.result ? { ...rmJob, result: rmJob.result } : null;
  // The next box's first shoe → the notice clears. Set while rendering, as `hidden` above; the guard stops it repeating.
  if (shownJob && !rmPrinting && units > rmBaseUnits) { setRmDone(null); setRmMsg(null); }
  const canRoyalMail = units > 0 && !packing && !rmBusy && rmJob?.state !== 'running';
  // One button, set on Admin -> Users — as AMZ Shipment (see ROYAL MAIL FROM HERE).
  const showPack = finish === 'pack';
  const showRoyalMail = finish === 'royalmail' || box.shipKey !== null;
  // Focus back to the scan box (GoodsInStation's only input) so the gun keeps working after the pop-up.
  const refocus = () => setTimeout(() => document.querySelector<HTMLInputElement>('input[aria-label="Scan a barcode"]')?.focus(), 0);

  // PACK (see the header) — AMZ Shipment's pack(), minus that screen's own state. Read fresh from the store: a shoe scanned while the
  // pop-up was open is in the box too.
  async function pack(d: ActiveDims) {
    const now = readActiveBox(user);
    if (packing || rmBusy || activeUnits(now) === 0 || now.shipKey !== null) return;
    setActiveDims(user, d);
    setSizeOpen(null);
    setPacking(true);
    setPackError(null);
    const res = await packAmzShipmentBox(now.lines.map((l) => ({ code: l.code, qty: l.qty })), d, now.refill);
    setPacking(false);
    if (!res.success || !res.data) {
      if (res.return_code === 'STALE' && now.refill) {
        setRefill(user, null);
        setPackError(`Box ${now.refill.box} has changed on another screen, so it wasn’t replaced. Press Pack box again to pack this as a new box.`);
      } else {
        setPackError(`Not packed: ${res.error || 'error'}`);
      }
      refocus();
      return;
    }
    packedActiveBox(user, res.data.box, '/goods-in');
    refocus();
  }

  // ROYAL MAIL (see the header) — lib/amzRoyalMail.ts does the press; here only this screen's state. The labels print straight after.
  async function royalMail(d: ActiveDims) {
    if (!canRoyalMail) return;
    setSizeOpen(null);
    setRmBusy(true);
    setPackError(null);
    setRmMsg(null);
    setRmDone(null);
    const r = await sendRoyalMailBox(user, d, inbound.refresh);
    if (!r.ok) { setRmBusy(false); setPackError(r.error); refocus(); return; }
    setRmPrinting(true); // BOX PROCESSING stays up until the labels are printed (printLabels)
    setRmBaseUnits(activeUnits(readActiveBox(user)));
    setRmBusy(false);
    setRmDone(r.job.key);
    await printLabels(r.job.result.planId);
    refocus();
  }

  // Printed → BOX PROCESSING goes and the notice stays, with Print labels and Download labels, until the next box's first shoe goes in
  // or × (owner, 2026-12-08 — was: closed as soon as the labels printed).
  async function printLabels(planId: string) {
    setRmPrinting(true);
    setRmMsg(null);
    const msg = await printRoyalMailLabels(planId, refocus);
    setRmPrinting(false);
    setRmMsg(msg);
  }

  // Its own busy flag: rmPrinting would put BOX PROCESSING back up.
  async function downloadLabels(planId: string) {
    setRmSaving(true);
    const msg = await downloadRoyalMailLabels(planId);
    setRmSaving(false);
    if (msg.error) setRmMsg(msg);
    refocus();
  }

  return (
    <>
      {/* BOX PROCESSING (owner, 2026-12-08): red and big from the press until the labels are printed (components/RoyalMailProcessing). */}
      {((rmBusy && rmJob?.state === 'running') || (shownJob && rmPrinting)) && rmJob && (
        <RoyalMailProcessing units={rmJob.units} step={rmJob.state === 'running' ? rmJob.step : 'Printing the labels'} className="mb-3 rounded-lg" />
      )}
      {shownJob && !rmPrinting && (
        <div role="status" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border-2 border-emerald-300 bg-emerald-50 px-4 py-3 text-base text-emerald-900">
          <TruckIcon className="h-6 w-6 shrink-0" />
          <span className="flex-1">
            <span className="font-bold">Sent by Royal Mail: {shownJob.result.fba}{shownJob.result.warehouse ? ` to ${shownJob.result.warehouse}` : ''}</span>, {shownJob.result.units} units.
            {shownJob.result.trackingNumber && <> Tracking <span className="select-all font-mono font-semibold">{shownJob.result.trackingNumber}</span>{shownJob.result.trackingSent ? ', sent to Amazon.' : ': NOT on Amazon yet.'}</>}
            {shownJob.result.removedBox != null && <> Box {shownJob.result.removedBox} taken out of the shipment.</>}
            {' '}<a href={shownJob.result.sellerCentral} target="_blank" rel="noreferrer" className="font-semibold underline">Open in Seller Central</a>
            {shownJob.result.refillWarning && <span className="block font-semibold text-red-700">{shownJob.result.refillWarning}</span>}
          </span>
          <button type="button" disabled={rmPrinting} onClick={() => void printLabels(shownJob.result.planId)}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 py-1 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
            <PrinterIcon className="h-4 w-4" />{rmPrinting ? 'Getting labels…' : 'Print labels'}
          </button>
          <button type="button" disabled={rmPrinting || rmSaving} onClick={() => void downloadLabels(shownJob.result.planId)}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 py-1 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
            <ArrowDownTrayIcon className="h-4 w-4" />{rmSaving ? 'Getting labels…' : 'Download labels'}
          </button>
          <button type="button" onClick={() => { setRmDone(null); setRmMsg(null); refocus(); }} aria-label="Close"
            className="shrink-0 rounded-md p-1 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-900">
            <XMarkIcon className="h-5 w-5" />
          </button>
          {rmMsg?.ok && <div className="w-full text-sm">{rmMsg.ok}</div>}
          {(rmMsg?.error || (shownJob.result.labelError && !rmPrinting)) && (
            <div className="w-full text-sm font-semibold text-red-700">{rmMsg?.error || shownJob.result.labelError}</div>
          )}
        </div>
      )}
      {box.lastPacked !== null && (
        <div role="status" className="mb-3 flex items-center gap-3 rounded-lg border-2 border-emerald-300 bg-emerald-50 px-4 py-3 text-lg text-emerald-900">
          <CheckCircleIcon className="h-6 w-6 shrink-0" />
          <span className="flex-1"><span className="font-bold">Packed — that’s Box {box.lastPacked}.</span> Write {box.lastPacked} on the carton.</span>
          <button type="button" onClick={() => dismissPacked(user)} aria-label="Close"
            className="shrink-0 rounded-md p-1 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-900">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
      )}
      {units > 0 && !hidden && (
        <div role="status" className="mb-3 flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-base text-slate-700">
          <CubeIcon className="h-5 w-5 shrink-0 text-slate-500" />
          <span className="flex-1"><span className="font-semibold">Your AMZ box: {units} {units === 1 ? 'shoe' : 'shoes'}</span>, not packed yet.</span>
          {packError && <span className="text-sm font-medium text-red-700">{packError}</span>}
          {showRoyalMail && <button type="button" onClick={() => { setPackError(null); setSizeOpen('royalmail'); }} disabled={!canRoyalMail}
            title={box.refill ? `Send Box ${box.refill.box} by Royal Mail instead: its own Amazon shipment and Click & Drop label, and Box ${box.refill.box} comes out of the shipment (the boxes after it move down one)`
              : 'Send this one box by Royal Mail: its own Amazon shipment and its own Click & Drop label'}
            className="flex shrink-0 items-center gap-2.5 rounded-lg border-2 border-red-300 bg-white px-7 py-3.5 text-lg font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40">
            <TruckIcon className="h-6 w-6" />{rmBusy || rmJob?.state === 'running' ? 'Royal Mail…' : box.shipKey !== null ? 'Finish Royal Mail' : 'Royal Mail'}
          </button>}
          {showPack && <button type="button" onClick={() => { setPackError(null); setSizeOpen('pack'); }} disabled={packing || rmBusy || box.shipKey !== null}
            title={box.shipKey !== null ? 'Royal Mail was pressed on this box: finish it (Royal Mail)' : undefined}
            className="flex shrink-0 items-center gap-2.5 rounded-lg bg-brand-600 px-7 py-3.5 text-lg font-semibold text-white hover:bg-brand-700 disabled:opacity-40">
            <CheckCircleIcon className="h-6 w-6" />{packing ? 'Packing…' : box.refill ? `Pack as Box ${box.refill.box}` : 'Pack box'}
          </button>}
          <button type="button" onClick={hide} aria-label="Close" title="Hide this until the box is packed"
            className="shrink-0 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
      )}
      {sizeOpen && units > 0 && (
        <SizeDialog
          initial={box.dims}
          packLabel={sizeOpen === 'royalmail' ? 'Send by Royal Mail' : box.refill ? `Pack as Box ${box.refill.box}` : 'Pack box'}
          canPack={sizeOpen === 'royalmail' ? canRoyalMail : !packing}
          note={sizeOpen === 'royalmail' ? royalMailNote(box.refill?.box ?? null) : undefined}
          onPack={(d) => void (sizeOpen === 'royalmail' ? royalMail(d) : pack(d))}
          onClose={() => { setSizeOpen(null); refocus(); }}
        />
      )}
    </>
  );
}
