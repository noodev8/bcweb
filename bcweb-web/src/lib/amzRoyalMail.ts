/*
=======================================================================================================================================
amzRoyalMail — ROYAL MAIL on the user's AMZ box, in the browser (THE copy; server rules: utils/amzRoyalMailBox.js)
=======================================================================================================================================
One box → its own Amazon shipment + one Click & Drop label (owner, 2026-12-01). AMZ Shipment and Goods In (owner, 2026-12-02: "goods
in page - add the royal mail option for amz boxes next to the pack box") both press it on the same box (src/lib/amzActiveBox.ts), so
the press and the label print live here once:
  - sendRoyalMailBox: the box's shipKey (the same key on a second press — the server never books it twice), POST /amz-royal-mail-box,
    then follow the server's run until it ends. Booked → the shoes that went come out of the box. An unpacked box (refill) goes with
    the press; STALE = it changed on another screen, nothing booked, the box stops refilling and keeps its shoes.
  - printRoyalMailLabels: the box's two labels (Amazon's, then Royal Mail's) to the box label printer, a copy of each to Downloads.
  - The box label printer is the one picked on AMZ Shipment ("Labels print on"), remembered per PC — Goods In uses the same choice.
=======================================================================================================================================
*/

import { startAmzRoyalMailBox, getAmzRoyalMailLabels, type AmzRoyalMailJob } from './api';
import { printPdfBase64, BROWSER_PRINT } from './printPdf';
import { readActiveBox, setActiveDims, startShipKey, clearShipKey, setRefill, shippedActiveBox, type ActiveDims } from './amzActiveBox';

// BOX LABEL PRINTER (owner, 2026-11-17: "let user choose a printer"): '' = the Zebra, found by name (the default); BROWSER_PRINT = the
// browser's print; anything else = that printer by name through QZ Tray. A picked printer that's gone falls back to the browser's print.
const BOX_PRINTER_KEY = 'amzShipment.boxLabelPrinter';
export function loadBoxPrinter(): string {
  try { return localStorage.getItem(BOX_PRINTER_KEY) || ''; } catch { return ''; }
}
export function saveBoxPrinter(p: string) {
  try { if (p) localStorage.setItem(BOX_PRINTER_KEY, p); else localStorage.removeItem(BOX_PRINTER_KEY); } catch { /* not remembered */ }
}
export const boxPrinterName = (p: string) => (p === BROWSER_PRINT ? 'the browser’s print' : p || 'the Zebra');

// What the Box size pop-up says under the fields when it's opened by Royal Mail. refillNo = the unpacked box being sent, if any.
export const royalMailNote = (refillNo: number | null) =>
  `Books this box with Amazon as its own shipment, makes its Royal Mail label (up to 20 kg), sends Amazon the tracking and marks it shipped here.${refillNo !== null ? ` Box ${refillNo} comes out of the shipment, the boxes after it move down one.` : ''} It can’t be undone here.`;

export type RoyalMailOutcome =
  | { ok: true; job: AmzRoyalMailJob & { result: NonNullable<AmzRoyalMailJob['result']> } }
  | { ok: false; error: string; staleBox?: number };

// `poll` re-reads /amz-inbound-status (the screen's own query, so its notice updates as the run goes).
export async function sendRoyalMailBox(
  user: string, dims: ActiveDims, poll: () => Promise<{ royalMail: AmzRoyalMailJob | null } | undefined>,
): Promise<RoyalMailOutcome> {
  setActiveDims(user, dims);
  const box = readActiveBox(user);
  const hadKey = box.shipKey !== null;
  const key = startShipKey(user);
  const res = await startAmzRoyalMailBox(key, box.lines.map((l) => ({ code: l.code, qty: l.qty })), dims, box.refill);
  if (!res.success) {
    // An unpacked box that changed on another screen: as Pack's STALE — stop refilling, keep the shoes, nothing booked.
    if (res.return_code === 'STALE' && box.refill && !hadKey) {
      clearShipKey(user);
      setRefill(user, null);
      await poll();
      return { ok: false, staleBox: box.refill.box,
        error: `Box ${box.refill.box} has changed on another screen, so nothing was booked. Your box is now a new box: press Royal Mail again to send it.` };
    }
    // Refused before anything started: an ordinary box again. No answer, or a box pressed before: it may be booked, so it keeps its key.
    const refused = res.return_code !== undefined && !['NETWORK_ERROR', 'SERVER_ERROR'].includes(res.return_code);
    if (refused && !hadKey) clearShipKey(user);
    await poll();
    return { ok: false, error: `Royal Mail: ${res.error || 'error'}${refused && !hadKey ? '' : ' Press Royal Mail again: it never books twice.'}` };
  }
  let j = (await poll())?.royalMail ?? null;
  for (let i = 0; i < 150 && (!j || (j.key === key && j.state === 'running')); i += 1) {
    await new Promise((r) => setTimeout(r, 2000));
    const now = await poll();
    j = now?.royalMail ?? null;
    if (now && !j) break; // the server restarted and has lost it
  }
  if (!j || j.key !== key || j.state === 'running') {
    return { ok: false, error: 'Royal Mail: lost track of it. Press Royal Mail again: it never books twice.' };
  }
  if (j.state !== 'done' || !j.result) {
    if (!j.placed) clearShipKey(user);
    return { ok: false, error: `Royal Mail: ${j.message || 'it didn’t work'}` };
  }
  shippedActiveBox(user, j.lines);
  return { ok: true, job: { ...j, result: j.result } };
}

function saveFile(b64: string, name: string) {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// The two labels → `printer` (see BOX LABEL PRINTER), and a copy of each to Downloads. Amazon's first, then Royal Mail's. `onPrinted`
// hands focus back to the screen's scan box.
export async function printRoyalMailLabels(planId: string, printer: string, onPrinted?: () => void): Promise<{ ok?: string; error?: string }> {
  const res = await getAmzRoyalMailLabels(planId);
  if (!res.success || !res.data) return { error: `${res.error || 'Couldn’t get the labels'}. Press Print labels.` };
  const { boxPdf, rmPdf, fba, labelError } = res.data;
  if (boxPdf) saveFile(boxPdf, `Amazon box label ${fba}.pdf`);
  if (rmPdf) saveFile(rmPdf, `Royal Mail label ${fba}.pdf`);
  const to = printer || undefined;
  // The browser's print replaces its frame each time, so the second waits for the first to be taken.
  const second = () => { if (rmPdf) setTimeout(() => printPdfBase64(rmPdf, onPrinted, to), 2500); };
  if (boxPdf) printPdfBase64(boxPdf, second, to);
  else second();
  const n = (boxPdf ? 1 : 0) + (rmPdf ? 1 : 0);
  if (labelError) return { error: `${labelError}. Press Print labels to try again.` };
  return { ok: `${n} labels sent to ${boxPrinterName(printer)}, and saved to Downloads.` };
}
