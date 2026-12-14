'use client';
/*
=======================================================================================================================================
Page: /amz-shipment  (AMZ Shipment — packing the Amazon boxes)
=======================================================================================================================================
Purpose: Where the FBA boxes get packed. Pick's Amazon tab gathers the units flagged for Amazon onto the C3-Amazon shelf; this screen is
         the next step — scanning those shoes into boxes, packing each box, then sending the shipment.

YOUR BOX, THEN PACK (owner, 2026-10-16: "dont want the box saved until its locked. change the word locked to packed. dont even give
them a box num till they press pack. then tell them their box num. swapping between goods in and amz doesnt start a new box. just
throw into the users active box - once they save /lock it they start a new active box").
  - YOUR BOX is the one being filled. One per user, held in THIS BROWSER (src/lib/amzActiveBox.ts) and shared with Goods In, which
    puts the Amazon units it books in into the same box. It has no number and isn't in the DB. Going to Goods In and back, or
    reloading, keeps it.
  - PACK (POST /amz-shipment-pack) stores it in amzshipment in one go, under the next number, and says the number — "Packed — that's
    Box 14, write 14 on the carton". Your box is then empty and the next scan starts the next one. Only a measured and weighed box can
    be packed (all four sizes). Enter on weight with all four filled packs, as Lock did.
  - PACKED BOXES are the stored ones (amzshipment; the column is still `locked`, the word on screen is "packed"). They can't be
    changed in place. UNPACK KEEPS THE NUMBER (owner, 2026-10-16: "unpack should keep the number - it just loads that box to the users
    box so they can add or remove if needed. then packing it saves the new shoes but keeps that num"): your box becomes "Box 7" with
    its shoes and size, and Pack writes it back as Box 7. Nothing is written until then — the stored Box 7 keeps its old contents, so
    its number can't be taken; Cancel leaves it as it was. EMPTY (in the ⋯ menu) is the same with no shoes: rescan it, keep the
    number. Both need your box empty, so nothing gets mixed. A stored box that ISN'T packed (one the legacy app wrote) shows "not
    packed"; Unpack then Pack packs it under its number.
  - DELETE (⋯ menu, asks first; POST /amz-shipment-box-delete) is the ONLY thing that changes numbers (owner, 2026-10-16): the box
    goes for good and the ones after it move down one, so the numbers stay 1..n (Amazon's B1..Bn). Delete and a refill's Pack check
    the box still holds what this screen showed — numbers move when another bench deletes — and refuse if not.
  - MARK ARRIVED (⋯ menu on a stored box, asks first; POST /amz-shipment-box-arrived — owner, 2026-11-03: "if forgot to scan on goods
    in ... literally just mark as arrived"): the box's shoes are marked arrived in Order Status, picking lines as Goods In does
    (Amazon before local, oldest first). Order Status only — no stock, no locations. A second press finds nothing left to mark.
  - PUT ALL THROUGH GOODS IN (your box's ⋯ menu, asks first; POST /amz-shipment-goods-in — owner, 2026-12-14): every shoe in your box
    that isn't on C3-Amazon already is booked in as a Goods In scan would (order line arrived, shelf, arrival record), for a delivery
    boxed without Goods In. A Royal Mail box is never stored, so Mark arrived can't reach it. Off once Royal Mail is pressed.
  - AUTO BACK (owner, 2026-10-16): the tick-box in the header's Goods In button sends a Pack straight back to Goods In, which then
    shows the box's number. Unticked, the Packed panel here offers Back to Goods In.

ROYAL MAIL (owner, 2026-12-01: "royal mail is single boxes every time ... next to the pack box button add a 'royal mail' button - this
button will do the amz shipment and click and drop label for that current box"). Your box → its size → ONE Amazon shipment of its own,
marked shipped here (archived, off C3-Amazon), and ONE Click & Drop label, its tracking sent to Amazon; both labels print on the Zebra by themselves (owner, 2026-12-02 — not the "Labels print on" choice). It never becomes a
packed box, so the packed boxes and Do shipment are untouched. Rules: server utils/amzRoyalMailBox.js; the press and its labels:
lib/amzRoyalMail.ts, shared with Goods In's Royal Mail button (owner, 2026-12-02). ONE BUTTON (owner, 2026-12-02): everyone gets Pack
box OR Royal Mail — one choice, set on Admin -> Users (lib/amzBoxFinish.ts); the other is hidden here and on Goods In. While the box carries a shipKey it
may be booked already, so it can't be scanned into or packed, only finished with Royal Mail (the same key never books twice).
UNPACK THEN ROYAL MAIL (owner, 2026-12-02: "let me unpack a box and then do royal mail"): on an unpacked Box N the refill goes with the
press, and once Amazon has it Box N is DELETED from the stored boxes (the later ones move down one, as Delete box) — its shoes never go
in both. Its Cancel (stop refilling) is hidden once Royal Mail is pressed, so finishing it always takes Box N out.

MARK SHIPPED (owner, 2026-10-01: "the shipped button should clear the whole shipment"). Live. POST /amz-shipment-ship, one transaction:
the stored shipment is archived to amzshipment_archive under a new shipment id, the boxed units come off the C3-Amazon shelf
(soft-deleted), and amzshipment is emptied. It sends the boxes and units it showed, so the server refuses if the stored shipment differs.
Your box isn't stored, so it doesn't go — the confirm says so when it has shoes in it. Codes boxed with nothing on C3-Amazon to take
are no longer listed in the notice (owner, 2026-11-03). See the route header for the detail.

FRESH ON ARRIVAL. The packed boxes are read under a new cache key every visit, so a box packed on the other bench is seen. Pack and
Unpack re-read them after they write.

FIND (owner, 2026-10-01). "Which box is this SKU in?" — the box above the list narrows it to boxes holding a match (code, Amazon SKU,
FNSKU or title — your box too) and names the matching codes under each; the matching lines are highlighted in the open box.

KEPT SIMPLE (owner, 2026-10-16: "dont want them to really need to think"). Your box's rare actions (Print labels switch, Empty) sit in
a ⋯ menu beside Undo, a small "labels off" shows by the box name while printing is off; THE BOX IS THE SCREEN (owner, 2026-10-22:
"dont need to see all the boxes on the side") — the open box is full width, and the page's own ⋯ (top right, by the shipment totals)
opens a side panel: Box details (every box, Find) or Do shipment (the three finishing steps); and a good scan flashes its line green and pops the qty (the animations are in
tailwind.config.js). FIND IT IN 3 SECONDS (owner, 2026-10-19): the contents are ONE LINE PER SHOE — "each scan is its own line", never a qty
stacked on one line — groupid, then the title on the same line, then the size big; in SCAN ORDER, NEWEST AT THE TOP, never sorted by
anything else. Your box keeps a line per scan (src/lib/amzActiveBox.ts); a stored box comes back as code + qty, so it is shown one row
per unit (unitRows).

SCANNING. A barcode scanner types the code and presses Enter, so the scan box is just an input that commits on Enter and keeps focus —
scan, scan, scan with no clicks. Every scan goes into YOUR BOX. While a stored box is on show, a scan is REFUSED red (owner,
2026-11-04: "if im on a packed box dont let me scan" — someone left on a packed box by mistake would think the shoe went into it);
go back to your box first. The same code scanned twice is two lines (FIND IT IN 3 SECONDS). − takes that shoe out; Undo takes off the last scan made on this screen.

SCAN CHECK (owner, 2026-10-02). Every scan is looked up (GET /amz-shipment-scan — our code, the EAN or the FNSKU all resolve to the
product) BEFORE it goes in the box, and is refused if it isn't a product we know, or if Amazon hasn't given it an FNSKU ("it needs to have
an fnsku to go in an amz box"). A refused scan goes in no box: the scan field turns red, the reason shows under it with the product's name,
and the browser beeps — the packer is looking at the shoe, not the screen. It clears on the next good scan. A line made by a good scan
carries the product's code, Amazon SKU, FNSKU, groupid and title, so an EAN and an FNSKU scan of the same shoe are the same product.

FNSKU LABELS (owner, 2026-10-02: "print a fnsku label when its scanned"). Every good scan prints one 54 × 25 mm Dymo label — the FNSKU's image from the
barcode folder, as the old system printed, with our code under it (2026-10-08) — via src/lib/fnskuLabel.ts (silent on the packing PC's --kiosk-printing Chrome shortcut, a print dialog anywhere else).
A refused scan prints nothing, and NEITHER DOES SCANNING THE FNSKU ITSELF (owner, 2026-10-09): a shoe whose FNSKU barcode can be scanned
is already labelled, so a scan that matches the product's FNSKU boxes it without printing. "Print labels" switches it off for shoes already labelled; the switch is remembered in this browser, as
it belongs to the bench, not the shipment. The printer icon on a line reprints that line's label (a jam, a smudge, a test).

MEASUREMENTS (owner, 2026-09-28). A box's length, width and height (cm) and weight (kg) — Amazon wants all four for every carton, and
Pack needs them. NOT ON THE CONTENTS (owner, 2026-10-19: "dont want you to stack sizes on the table of whats in an amz box ... if a user
tries to lock a box with no sizes bring the size thing up as a modal"): EVERY Pack opens the Box size pop-up (components/AmzBoxSizeDialog, shared with Goods In) — sized
already or not, e.g. an unpacked box being edited (owner, 2026-10-20: "always load the measurement modal when packing a box") — and
its Pack button stores the box. The pop-up edits a draft: the size reaches your box only on Pack, so a Cancel keeps nothing typed.
Your box shows no size in the header (the chip was removed, owner 2026-10-20); a stored box's size shows as text. Amazon's standard-carton limits (63.5 cm on any side,
23 kg) are shown in it as a warning only. Two quick fills (owner, 2026-10-01): "Birk box" puts in the Birkenstock carton's sides
(BIRK_BOX — weight left blank, it depends on the contents; "Small box" 57 × 36 × 36 and "Large box" 61 × 46 × 46 the same way,
2026-12-08 / 2026-12-11), and "Set" (one click, 2026-10-15) saves your box's typed size in this
browser, or fills an empty size with the saved one — the same box size packed again and again isn't retyped.

DO SHIPMENT (part 1 2026-11-12, part 2 2026-11-13 — docs/amz-inbound/PLAN.md, server utils/amzInbound.js). Step 1 of the Shipment
panel: ONE press sends the stored packed boxes to Amazon through the SP-API instead of the two files below. On the server, in the
background (polled every 2 s): Amazon's unconfirmed drafts are cancelled (Seller Central's too, so every press starts clean — owner),
prep set per SKU as Amazon allows, the plan made, ONE pack group only, every box's contents and size sent, the ONE warehouse worked out
(never split). Then it STOPS at THE ONE CONFIRM BOX: the warehouse, Amazon's fee, boxes / units, and a ready-to-ship date picked here
(no default, owner). Picking the date asks Amazon for the carriers for it and shows them to choose from (owner 2026-11-17, was our
own DPD only): OUR OWN DPD (Amazon charges nothing), PARCEL FORCE (2026-12-01: Amazon's "Other" own courier,
the name is ours; no Book DPD, tracking in Seller Central) and AMAZON'S DPD with Amazon's price (Amazon's UPS was offered 2026-11-23, removed 2026-11-27 —
owner: "we wont be using them going forward"). No carrier
is pre-picked. Confirm books it (the carrier, and for our own DPD the delivery window, are worked out first, then the warehouse, window
and carrier are confirmed; Amazon's DPD is never booked above the price shown — dearer, and the box comes back with the new
price) and the box labels print on the Zebra
straight away (one 4 × 6 page per box, the Royal Mail label's QZ Tray path). The printer is a choice (owner 2026-11-17), "Labels
print on" in the confirm box and on the booked notice: the Zebra by default, any printer QZ Tray sees, or the browser's print dialog;
remembered per PC (BOX LABEL PRINTER below). No copy to Downloads (owner 2026-12-08: saving it opened the PDF reader, and the labels
auto print); Download labels beside Reprint labels saves it, just in case.
Cancel drops the plan, free. Booked = the boxes are FROZEN (Pack / Delete refuse) until Mark shipped; the booked notice keeps Reprint
labels. BOOK DPD (2026-11-19, its own button on the booked notice, our own DPD only): one DPD Parcel Next Day consignment to the
warehouse, the DPD labels on the DPD printer (raw through QZ Tray — never the Zebra; printer + EPL/CLP remembered per PC), and the
tracking sent to Amazon straight away (server utils/amzInbound.js → BOOK DPD). Sends the boxes / units shown; a box changed on another bench →
STALE, the boxes are re-read. Not with a refill open in your box (it would send the old contents). The two files below are KEPT as the
backup, behind a "Backup: files" link (owner).

SHIPPING PLAN — backup (owner, 2026-10-01: "a button that makes my amz shipping plan file ... essentially just a list of whats in all the boxes").
Downloads Amazon-ShippingPlan.txt, the Seller Central shipping-plan upload, in the legacy app's exact layout: the template's header block,
then "Merchant SKU<TAB>Quantity", one line per Amazon SKU totalled across every stored box, CRLF line ends. No measurements in this
file, so it doesn't wait for them.

AMAZON UPLOAD — backup (owner, 2026-10-06: "we need the amz upload to fill in the details for this file ... they need to know what items are in
what boxes and all box sizes"). Pick the box contents .xlsx Amazon gives you in Send to Amazon; the screen fills in the box count,
each SKU's quantity per box and every box's weight and size from the stored boxes, and downloads it as <name>-filled.xlsx to upload
back. Done in the browser by src/lib/amzBoxUpload.ts (read its header) — the file never goes to our server. Problems (quantities that
don't match Amazon's expected, missing sizes…) are listed but the file is still made; only a file it can't fill is refused. Our boxes
are Amazon's B1..Bn in order, which is why Delete renumbers.
=======================================================================================================================================
*/

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  MinusIcon, CubeIcon, ArchiveBoxXMarkIcon, ArrowUturnLeftIcon, TruckIcon, ArrowDownTrayIcon, ArrowUpTrayIcon, MagnifyingGlassIcon, PrinterIcon,
  InboxArrowDownIcon, EllipsisHorizontalIcon, CheckCircleIcon, ArrowUturnUpIcon, TrashIcon, ClipboardDocumentCheckIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { useAuth } from '@/contexts/AuthContext';
import {
  getAmzShipmentBoxes, shipAmzShipment, lookupAmzShipmentScan, packAmzShipmentBox, deleteAmzShipmentBox, markAmzShipmentBoxArrived, putAmzBoxThroughGoodsIn,
  startAmzInbound, getAmzInboundStatus, getAmzInboundCarriers, confirmAmzInbound, cancelAmzInbound, getAmzInboundLabels,
  bookAmzDpd, getAmzDpdLabel,
  type AmzBox, type AmzShipResult, type AmzScanHit, type AmzInboundCarriers, type AmzInboundCarrier,
} from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { printFnskuLabel, printFnskuLabels, printFnskuTestStrip } from '@/lib/fnskuLabel';
import { printPdfBase64, BROWSER_PRINT } from '@/lib/printPdf';
import { listPrinters, defaultPrinter, defaultDpdPrinter, printRawTo, isZebra } from '@/lib/labelPrinter';
import { fillAmazonBoxFile } from '@/lib/amzBoxUpload';
import SizeDialog, { dimsComplete } from '@/components/AmzBoxSizeDialog';
import {
  useActiveBox, addToActiveBox, takeFromActiveBox, setActiveDims, emptyActiveBox, packedActiveBox, packedFor, dismissPacked, startRefill, setRefill,
  activeUnits, type ActiveLine, type ActiveDims,
} from '@/lib/amzActiveBox';
import { sendRoyalMailBox, printRoyalMailLabels, downloadRoyalMailLabels, royalMailNote } from '@/lib/amzRoyalMail';
import RoyalMailProcessing from '@/components/RoyalMailProcessing';
import { useAmzBoxFinish } from '@/lib/amzBoxFinish';

type BoxLine = ActiveLine;
type BoxDims = ActiveDims;
// A STORED box (packed, or one the legacy app wrote and didn't pack). `locked` is the DB column; on screen it's "packed".
interface Box { id: number; lines: BoxLine[]; dims: BoxDims; locked: boolean; }

// The box's small square button (the ⋯ menu).
const ICON_BTN = 'flex items-center gap-1 rounded-md border p-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ';
// The Do shipment steps — full width, quiet: outline, numbered, nothing that shouts before it's time.
const FINISH_BTN = 'flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white';
// A row in the box's ⋯ menu.
const MENU_ITEM = 'flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ';
const boxUnits = (b: { lines: BoxLine[] }) => b.lines.reduce((n, l) => n + l.qty, 0);
// The Do shipment carriers as the screen names them (the confirm box, the booked notice).
const CARRIER_NAME: Record<AmzInboundCarrier, string> = { own: 'Our own DPD', parcelforce: 'Parcel Force', amazon: 'Amazon’s DPD' };
// Parcel Force: our name for Amazon's "Other" own courier (Royal Mail is the same one, but has its own button: ROYAL MAIL in the header).
const OTHER_CARRIERS = ['parcelforce'] as const;
const isOtherCarrier = (c: AmzInboundCarrier | null | undefined): c is (typeof OTHER_CARRIERS)[number] => c === 'parcelforce';
// Our own courier (own DPD / Parcel Force): Amazon charges nothing. Amazon's DPD is at its price.
const isOwnCarrier = (c: AmzInboundCarrier | null | undefined) => c === 'own' || isOtherCarrier(c);
// What the screen shows in a stored box — sent with Delete / a refill's Pack so the server can check it's still that box.
// The contents as one row per shoe (see FIND IT IN 3 SECONDS): a line with qty 3 is three rows, the order kept.
const unitRows = (lines: BoxLine[]) => lines.flatMap((l) => Array.from({ length: l.qty }, () => l));
const expectOf = (b: Box) => b.lines.map((l) => ({ code: l.code, qty: l.qty }));
// Size = the code's suffix after the last '-' (CLAUDE.md: not the last two characters — half sizes and UK sizes).
const sizeOf = (code: string) => code.slice(code.lastIndexOf('-') + 1);
// A YYYY-MM-DD day as "Fri 14 Nov" (noon UTC, so no time zone can move it a day).
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });
const money = (n: number) => `£${n.toFixed(2)}`;
const fromDb = (b: AmzBox): Box => ({
  id: b.box,
  lines: b.lines.map((l) => ({ code: l.code, qty: l.qty, sku: l.sku, fnsku: l.fnsku, groupid: l.groupid, title: l.title })),
  dims: { length: b.length, width: b.width, height: b.height, weight: b.weight },
  locked: !!b.locked,
});

// A refused scan's alert sound: two short low beeps, distinct from a scanner's own beep. Web Audio needs no file; any failure (no
// audio device, autoplay policy before the first click) is ignored — the red on screen still says it.
function beepError() {
  try {
    const ctx = new AudioContext();
    for (const at of [0, 0.22]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 220;
      gain.gain.value = 0.15;
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.15);
    }
    setTimeout(() => ctx.close(), 600);
  } catch { /* silent; the screen still goes red */ }
}

// Print labels on/off — remembered per browser (the bench's setting, see FNSKU LABELS). Default on; storage failures just mean on.
const PRINT_KEY = 'amzShipment.printLabels';
function loadPrintOn(): boolean {
  try { return localStorage.getItem(PRINT_KEY) !== '0'; } catch { return true; }
}
function savePrintOn(on: boolean) {
  try { localStorage.setItem(PRINT_KEY, on ? '1' : '0'); } catch { /* not remembered */ }
}

// BOX LABEL PRINTER (owner, 2026-11-17: "let user choose a printer"). Where Do shipment's box labels print: '' = the Zebra, found by
// name (the default, as before); BROWSER_PRINT = the browser's print; anything else = that printer by name through QZ Tray. Remembered
// per PC like Print labels. A picked printer that's gone falls back to the browser's print, never a lost label (lib/labelPrinter.ts).
// Royal Mail's labels don't use it: always the Zebra (lib/amzRoyalMail.ts, owner 2026-12-02).
const BOX_PRINTER_KEY = 'amzShipment.boxLabelPrinter';
function loadBoxPrinter(): string {
  try { return localStorage.getItem(BOX_PRINTER_KEY) || ''; } catch { return ''; }
}
function saveBoxPrinter(p: string) {
  try { if (p) localStorage.setItem(BOX_PRINTER_KEY, p); else localStorage.removeItem(BOX_PRINTER_KEY); } catch { /* not remembered */ }
}

// BOX LABELS PDF to Downloads — only on the Download labels button beside Reprint labels (owner, 2026-12-08: "just incase"), never
// with a print (that opened the PDF reader). Named by the FBA15 id; Chrome adds " (1)" to a second copy rather than overwriting.
function downloadBoxLabels(base64: string, fba: string) {
  const url = URL.createObjectURL(new Blob([fromBase64(base64)], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `Amazon box labels ${fba || 'shipment'}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000); // after the download has started
}

// DPD LABEL PRINTER + FORMAT (owner, 2026-11-19: "dpd labels need to go to the dpd printer NOT zebra"). '' = the DPD printer found by
// name (TSC / DA200, lib/labelPrinter.ts); anything else = that printer by name. A Zebra is never offered and is refused if picked.
// Format: EPL (tried first on the TSC) or CLP, whichever the DPD printer prints. Both remembered per PC.
const DPD_PRINTER_KEY = 'amzShipment.dpdLabelPrinter';
const DPD_FORMAT_KEY = 'amzShipment.dpdLabelFormat';
function loadDpdPrinter(): string {
  try { return localStorage.getItem(DPD_PRINTER_KEY) || ''; } catch { return ''; }
}
function saveDpdPrinter(p: string) {
  try { if (p) localStorage.setItem(DPD_PRINTER_KEY, p); else localStorage.removeItem(DPD_PRINTER_KEY); } catch { /* not remembered */ }
}
function loadDpdFormat(): 'epl' | 'clp' {
  try { return localStorage.getItem(DPD_FORMAT_KEY) === 'clp' ? 'clp' : 'epl'; } catch { return 'epl'; }
}
function saveDpdFormat(f: 'epl' | 'clp') {
  try { localStorage.setItem(DPD_FORMAT_KEY, f); } catch { /* not remembered */ }
}
// A file to Downloads (the DPD label commands).
function saveFile(data: BlobPart, name: string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// AUTO BACK TO GOODS IN (owner, 2026-10-16: "if they working goods in they may not want to keep needing to click"). Ticked: packing a
// box goes straight back there. Unticked: the Packed panel offers it. Remembered per browser like Print labels — it's the bench's way
// of working. Default unticked; storage failures just mean unticked.
const BACK_KEY = 'amzShipment.autoBackToGoodsIn';
function loadAutoBack(): boolean {
  try { return localStorage.getItem(BACK_KEY) === '1'; } catch { return false; }
}
function saveAutoBack(on: boolean) {
  try { localStorage.setItem(BACK_KEY, on ? '1' : '0'); } catch { /* not remembered */ }
}

// SHIPPING PLAN — the legacy Amazon-ShippingPlan.txt byte for byte in layout (see the header): the template's preamble, then one
// "SKU<TAB>qty" line per Amazon SKU summed over all boxes, in first-seen order (box, then code). Every stored line has a sku on live data;
// a blank one is skipped rather than sent as an empty SKU.
function downloadShippingPlan(boxes: Box[]) {
  const totals = new Map<string, number>();
  for (const b of boxes) for (const l of b.lines) {
    const sku = (l.sku || '').trim();
    if (sku) totals.set(sku, (totals.get(sku) || 0) + l.qty);
  }
  const lines = [
    'Please review the Example tab before you complete this sheet\t', '\t',
    'Default prep owner\tSeller', 'Default labeling owner\tSeller', '\t', '\t', '\t',
    'Merchant SKU\tQuantity',
    ...[...totals].map(([sku, qty]) => `${sku}\t${qty}`),
  ];
  const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Amazon-ShippingPlan.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Loads the stored boxes, then hands them to Packing as its starting list (so Packing's useState seeds from real data, no effect).
// FRESH ON ARRIVAL: every visit reads under its OWN cache key, so the list is never the one SWR cached last visit (see the header).
// After Mark shipped the boxes are re-read and Packing is REMOUNTED (key = round) so it re-seeds from the DB.
export default function AmzShipmentPage() {
  const [visit] = useState(() => Math.random());
  // Held here because its tick-box sits in the header, in the Goods In button.
  const [autoBack, setAutoBack] = useState(loadAutoBack);
  const { data, error, isLoading, refresh } = useApiQuery(['amz-shipment-boxes', visit], getAmzShipmentBoxes);
  const [round, setRound] = useState(0);
  const [shipped, setShipped] = useState<AmzShipResult | null>(null);

  async function onShipped(r: AmzShipResult) {
    setShipped(r);
    await refresh();
    setRound((n) => n + 1);
  }

  return (
    // Goods In and this screen link to each other (owner, 2026-10-15).
    // The AUTO BACK tick-box sits INSIDE the Goods In button — one bordered pill holding the tick-box and the link side by side (a
    // checkbox can't go inside the <a>, or ticking it would navigate).
    <AppShell title="AMZ Shipment" headerRight={
        <div className="flex items-center rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:border-slate-400">
          <input
            type="checkbox"
            checked={autoBack}
            onChange={(e) => { setAutoBack(e.target.checked); saveAutoBack(e.target.checked); }}
            title={autoBack ? 'Packing a box goes straight back to Goods In — untick to stay here' : 'Tick to go straight back to Goods In after packing a box'}
            aria-label="Go straight back to Goods In after packing a box"
            className="ml-2.5 h-4 w-4 cursor-pointer rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <Link href="/goods-in" className="flex items-center gap-1.5 rounded-md px-3 py-1.5 hover:bg-slate-50">
            <InboxArrowDownIcon className="h-4 w-4" />Goods In
          </Link>
        </div>
      }>
      {shipped && <ShippedNotice result={shipped} onClose={() => setShipped(null)} />}
      {isLoading ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading boxes…</div>
      ) : error || !data ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error?.message || 'Failed to load the Amazon boxes'}</div>
      ) : (
        <Packing key={round} initial={data.boxes.map(fromDb)} autoBack={autoBack} onShipped={onShipped} />
      )}
    </AppShell>
  );
}

// What Mark shipped did. Stays until closed — it's the only record on screen of what just went. The shortfall (codes boxed with nothing
// on C3-Amazon to take) is NOT shown (owner, 2026-11-03: "dont need this message"); it's still in the response if ever wanted.
function ShippedNotice({ result, onClose }: { result: AmzShipResult; onClose: () => void }) {
  return (
    <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
      <div className="flex items-start gap-2">
        <TruckIcon className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="flex-1">
          Shipment {result.shipmentId} marked shipped: {result.boxes} {result.boxes === 1 ? 'box' : 'boxes'}, {result.units} units.{' '}
          {result.stockRemoved} taken off C3-Amazon.
        </div>
        <button type="button" onClick={onClose} className="text-xs text-emerald-700 hover:text-emerald-900">Close</button>
      </div>
    </div>
  );
}

function Packing({ initial, autoBack, onShipped }: {
  initial: Box[]; autoBack: boolean; onShipped: (r: AmzShipResult) => Promise<void>;
}) {
  const router = useRouter();
  const user = useAuth().displayName || '';
  const { finish } = useAmzBoxFinish();
  // YOUR BOX — in this browser until Pack (see the header). Every change goes through src/lib/amzActiveBox.ts, which re-renders this.
  const mine = useActiveBox(user);
  const mineUnits = activeUnits(mine);
  // The STORED boxes, re-read after a Pack or Unpack.
  const [boxes, setBoxes] = useState<Box[]>(initial);
  // Which box is on show: 'mine', or a stored box's number.
  const [view, setView] = useState<'mine' | number>('mine');
  const [scan, setScan] = useState('');
  // This visit's scans in order, so Undo can take off the last one.
  const [history, setHistory] = useState<string[]>([]);
  // `printed` says whether that scan printed a label, so the confirmation line doesn't claim one when it didn't. `n` numbers the scan
  // so the same shoe scanned twice still replays the line's green flash (the row is re-keyed by it).
  const [lastScan, setLastScan] = useState<{ code: string; printed?: boolean; n: number } | null>(null);
  const scanCount = useRef(0);
  // The last scan refused by SCAN CHECK — drives the red scan field and the message under it.
  const [scanError, setScanError] = useState<{ scan: string; message: string; title?: string } | null>(null);
  // Good lookups this visit, by what was scanned, so a run of the same shoe is one round trip. Only products WITH an FNSKU are kept:
  // a refused one is asked again next time, in case Amazon's import has given it one since.
  const scanCache = useRef(new Map<string, AmzScanHit>());
  // Lazy initialiser: read once on mount (this component only renders client-side after the boxes load), no effect needed.
  const [printOn, setPrintOn] = useState(loadPrintOn);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmGoodsIn, setConfirmGoodsIn] = useState(false);
  // The Box size pop-up (see MEASUREMENTS) — opened by Pack on an unsized box, or by the size chip.
  const [sizeOpen, setSizeOpen] = useState<'pack' | 'royalmail' | null>(null);
  // A stored box's ⋯ menu: which of Empty / Delete is waiting for its second click.
  const [confirmStored, setConfirmStored] = useState<'empty' | 'delete' | 'arrived' | null>(null);
  // TEMP (2026-11-02): "Print all labels" on a stored box — the box id waiting for the confirming click, and whether it's printing.
  const [confirmPrintAll, setConfirmPrintAll] = useState<number | null>(null);
  const [printingAll, setPrintingAll] = useState(false);
  // The box's ⋯ menu (print switch, Empty) — the rarely-used actions, out of the packer's way (owner, 2026-10-16).
  const [menuOpen, setMenuOpen] = useState(false);
  // The side panel, opened from the page's ⋯ menu (owner, 2026-10-22 — see THE BOX IS THE SCREEN): the box list, or the shipment steps.
  const [panel, setPanel] = useState<'boxes' | 'ship' | null>(null);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [confirmShip, setConfirmShip] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [shipError, setShipError] = useState<string | null>(null);
  // PACK / UNPACK in flight, and what went wrong (shown under the box header).
  const [working, setWorking] = useState(false);
  const [boxError, setBoxError] = useState<string | null>(null);
  // The result of Mark arrived / Put all through Goods In, shown above the scan box until another box is opened or a shoe is scanned.
  const [boxNotice, setBoxNotice] = useState<string | null>(null);
  // FIND — which box is a SKU in? Matches code, Amazon SKU, FNSKU or title, case-insensitive, across every box (yours too).
  const [find, setFind] = useState('');
  const scanRef = useRef<HTMLInputElement>(null);
  // AMAZON UPLOAD: the hidden file picker, and what the last fill did (warnings stay on screen until closed).
  const uploadRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [upload, setUpload] = useState<{ error?: string; done?: string; warnings: string[] } | null>(null);
  // DO SHIPMENT (see the header): the server's run, polled every 2 s while it's going; the press in flight / its refusal; the backup files.
  const inbound = useApiQuery(['amz-inbound-status'], getAmzInboundStatus, {
    refreshInterval: (d) => (d?.job?.state === 'running' || d?.royalMail?.state === 'running' ? 2000 : 0),
  });
  const inboundJob = inbound.data?.job ?? null;
  // ROYAL MAIL (see the header): the last one on the server, the labels in flight, and the one closed here.
  const rmJob = inbound.data?.royalMail ?? null;
  const [rmPrinting, setRmPrinting] = useState(false);
  const [rmMsg, setRmMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [rmClosed, setRmClosed] = useState<string | null>(null);
  const [rmSaving, setRmSaving] = useState(false);
  const [inboundStarting, setInboundStarting] = useState(false);
  const [inboundError, setInboundError] = useState<string | null>(null);
  const [showFiles, setShowFiles] = useState(false);
  // THE CONFIRM BOX: the ready-to-ship date (picked, never defaulted — owner), a Confirm / Cancel in flight; the box labels' print.
  const [readyDate, setReadyDate] = useState('');
  // The two DPDs Amazon offers for that date (asked when the date is picked), and which one is chosen (never pre-picked).
  const [carriersAll, setCarriers] = useState<(AmzInboundCarriers & { jobId: number }) | null>(null);
  const carriers = carriersAll && inboundJob && carriersAll.jobId === inboundJob.id ? carriersAll : null; // never a past run's price
  const [carriersBusy, setCarriersBusy] = useState(false);
  const [carriersError, setCarriersError] = useState<string | null>(null);
  const [carrier, setCarrier] = useState<AmzInboundCarrier | null>(null);
  const [inboundBusy, setInboundBusy] = useState(false);
  const [labelsBusy, setLabelsBusy] = useState(false);
  const [labelsMsg, setLabelsMsg] = useState<{ ok?: string; error?: string } | null>(null);
  // BOX LABEL PRINTER: the choice (remembered per PC), and this PC's printers — asked of QZ Tray when the picker is first opened
  // (null = not asked yet; qz false = QZ Tray isn't running here, so only the browser's print is on offer).
  const [boxPrinter, setBoxPrinter] = useState(loadBoxPrinter);
  const [printers, setPrinters] = useState<{ qz: boolean; names: string[]; zebra: string | null; dpd: string | null } | null>(null);
  async function loadPrinters() {
    if (printers) return;
    const names = await listPrinters();
    setPrinters({
      qz: names !== null, names: names ?? [],
      zebra: names ? await defaultPrinter('royalMail') : null, dpd: names ? await defaultDpdPrinter() : null,
    });
  }
  // BOOK DPD (owner, 2026-11-19 — server utils/amzInbound.js → BOOK DPD): the booking in flight and what it said; the DPD labels' print.
  const [dpdPrinter, setDpdPrinter] = useState(loadDpdPrinter);
  const [dpdFormat, setDpdFormat] = useState(loadDpdFormat);
  const [dpdBusy, setDpdBusy] = useState(false);
  const [dpdMsg, setDpdMsg] = useState<{ error?: string } | null>(null);
  const [dpdLabelBusy, setDpdLabelBusy] = useState(false);
  const [dpdPrintMsg, setDpdPrintMsg] = useState<{ ok?: string; error?: string } | null>(null);
  // The DPD printer + format picker, on the booked notice (Book DPD). Never lists a Zebra.
  const dpdPicker = (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="shrink-0 text-slate-500">DPD labels print on</span>
      <select
        value={dpdPrinter}
        onFocus={() => void loadPrinters()}
        onMouseDown={() => void loadPrinters()}
        onChange={(e) => { setDpdPrinter(e.target.value); saveDpdPrinter(e.target.value); }}
        className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <option value="">The DPD printer{printers?.dpd ? ` (${printers.dpd})` : printers?.qz ? ' (not found by name: pick it)' : ''}</option>
        {printers?.names.filter((n) => !isZebra(n) && (n !== printers.dpd || dpdPrinter === n)).map((n) => <option key={n} value={n}>{n}</option>)}
        {dpdPrinter && !printers?.names.includes(dpdPrinter) && (
          <option value={dpdPrinter}>{dpdPrinter}{printers ? ' (not found on this PC)' : ''}</option>
        )}
        {printers && !printers.qz && <option disabled value="__noqz__">QZ Tray isn’t running: no printer list</option>}
      </select>
      <select
        value={dpdFormat}
        onChange={(e) => { const f = e.target.value === 'clp' ? 'clp' : 'epl'; setDpdFormat(f); saveDpdFormat(f); }}
        title="DPD's label language: EPL (Eltron) or CLP (Citizen) — whichever the DPD printer prints"
        className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <option value="epl">EPL</option>
        <option value="clp">CLP</option>
      </select>
    </div>
  );
  // The printer DPD labels go to now: the one picked, else the DPD printer found by name. Null = none on this PC.
  async function dpdTarget(): Promise<string | null> {
    return dpdPrinter || printers?.dpd || (await defaultDpdPrinter());
  }
  const pickBoxPrinter = (p: string) => { setBoxPrinter(p); saveBoxPrinter(p); };
  const boxPrinterLabel = boxPrinter === BROWSER_PRINT ? 'the browser’s print' : boxPrinter || 'the Zebra';
  // The picker: shown in the confirm box (labels print straight after Confirm) and on the booked notice (Reprint).
  const printerPicker = (
    <label className="flex items-center gap-1.5">
      <span className="shrink-0 text-slate-500">Labels print on</span>
      <select
        value={boxPrinter}
        onFocus={() => void loadPrinters()}
        onMouseDown={() => void loadPrinters()}
        onChange={(e) => pickBoxPrinter(e.target.value)}
        className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <option value="">The Zebra{printers?.zebra ? ` (${printers.zebra})` : ''}</option>
        {printers?.names.filter((n) => n !== printers.zebra || boxPrinter === n).map((n) => <option key={n} value={n}>{n}</option>)}
        {boxPrinter && boxPrinter !== BROWSER_PRINT && !printers?.names.includes(boxPrinter) && (
          <option value={boxPrinter}>{boxPrinter}{printers ? ' (not found on this PC)' : ''}</option>
        )}
        <option value={BROWSER_PRINT}>Browser print dialog</option>
        {printers && !printers.qz && <option disabled value="__noqz__">QZ Tray isn’t running: no printer list</option>}
      </select>
    </label>
  );

  const refocus = () => scanRef.current?.focus();
  const shown: Box | null = view === 'mine' ? null : boxes.find((b) => b.id === view) ?? null;
  const onMine = shown === null;
  const lines = onMine ? mine.lines : shown.lines;
  const dims = onMine ? mine.dims : shown.dims;

  const q = find.trim().toLowerCase();
  const lineMatches = (l: BoxLine) => q !== '' && [l.code, l.sku, l.fnsku, l.groupid, l.title].some((v) => (v || '').toLowerCase().includes(q));
  const mineHits = q ? mine.lines.filter(lineMatches) : [];
  const hits = q ? boxes.map((b) => ({ box: b, lines: b.lines.filter(lineMatches) })).filter((h) => h.lines.length > 0) : [];

  // What Mark shipped sends: the stored boxes and units on screen. The server refuses if its own counts differ.
  const totalUnits = boxes.reduce((n, b) => n + boxUnits(b), 0);
  // Total weight of the stored boxes, to 0.1 kg (as the Do shipment confirm box adds it up). A box with no weight yet adds nothing.
  const totalKg = Math.round(boxes.reduce((n, b) => n + (Number(b.dims.weight) || 0), 0) * 10) / 10;
  const notPacked = boxes.filter((b) => !b.locked);
  // The stored box your box will replace when packed (Unpack / Empty) — see the header.
  const refillNo = mine.refill?.box ?? null;
  const allPacked = boxes.length > 0 && notPacked.length === 0 && mineUnits === 0 && refillNo === null;
  // Pack is pressable with anything in your box; an unsized box opens the Box size pop-up instead of packing.
  const canPack = mineUnits > 0 && !working && mine.shipKey === null;
  // Royal Mail: any box of your own — an unpacked stored box too, which then comes out of the shipment (owner, 2026-12-02).
  const canRoyalMail = mineUnits > 0 && !working && rmJob?.state !== 'running';
  // ONE BUTTON (owner, 2026-12-02 — set on Admin -> Users, lib/amzBoxFinish.ts): Pack box or Royal Mail, the other hidden. A box Royal
  // Mail was already pressed on keeps Royal Mail, so it can always be finished. Neither shows until the choice has been read.
  const showPack = finish === 'pack';
  const showRoyalMail = finish === 'royalmail' || mine.shipKey !== null;

  async function rereadBoxes(): Promise<boolean> {
    const res = await getAmzShipmentBoxes();
    if (!res.success || !res.data) return false;
    setBoxes(res.data.boxes.map(fromDb));
    return true;
  }

  function showMine() {
    setView('mine');
    setMenuOpen(false);
    setConfirmEmpty(false);
    setConfirmGoodsIn(false);
    setConfirmStored(null);
    setBoxError(null);
    setBoxNotice(null);
    setScanError(null);  // a "you're on Box N" refusal is answered by coming back
  }

  // SCAN CHECK (see the header): look the scan up, refuse it red if it's unknown or has no FNSKU, otherwise put it in your box under its
  // real code. Always your box — and only while your box is on show: on a stored box the scan is refused (see SCANNING).
  async function onScan() {
    const raw = scan.trim().toUpperCase();
    setScan('');
    if (!raw) return;
    if (shown) {
      refuse({ scan: raw, message: `You’re on Box ${shown.id}, not your box. Go back to your box to scan. Not added.` });
      return;
    }
    if (mine.shipKey !== null) {
      refuse({ scan: raw, message: 'Royal Mail was pressed on this box. Finish it (Royal Mail) before scanning more. Not added.' });
      return;
    }
    let hit = scanCache.current.get(raw);
    if (!hit) {
      const res = await lookupAmzShipmentScan(raw);
      if (!res.success || !res.data) {
        const message = res.return_code === 'NOT_FOUND'
          ? 'Product not found — not a code, barcode or FNSKU we know. Not added.'
          : `Couldn’t check this scan (${res.error || 'error'}) — scan it again. Not added.`;
        refuse({ scan: raw, message });
        return;
      }
      if (!res.data.fnsku) {
        refuse({ scan: raw, message: `${res.data.code} has no FNSKU, so it can’t go in an Amazon box. Not added.`, title: res.data.title });
        return;
      }
      hit = res.data;
      scanCache.current.set(raw, hit);
    }
    const { code, sku, fnsku, groupid, title } = hit;
    addToActiveBox(user, { code, sku, fnsku, groupid, title });
    setHistory((h) => [...h, code]);
    // Scanned the FNSKU itself -> the shoe already wears its label; don't print another (see FNSKU LABELS in the header).
    const printed = printOn && raw !== fnsku.toUpperCase();
    setLastScan({ code, printed, n: ++scanCount.current });
    setScanError(null);
    setBoxNotice(null);
    // The Royal Mail notice stays up after its labels print (Print labels / Download labels, just in case) and clears with the first
    // shoe of the next box (owner, 2026-12-08).
    if (rmJob && rmJob.state !== 'running') { setRmClosed(rmJob.key); setRmMsg(null); }
    if (printed) printLabel(fnsku, code);
  }

  // Print, then hand focus back to the scan field (printing focuses the label's iframe).
  function printLabel(fnsku: string, code: string) {
    printFnskuLabel(fnsku, code, refocus);
  }

  function togglePrint() {
    setPrintOn((on) => { savePrintOn(!on); return !on; });
    refocus();
  }

  function refuse(err: { scan: string; message: string; title?: string }) {
    setScanError(err);
    setLastScan(null);
    beepError();
  }

  function takeOne(code: string) {
    takeFromActiveBox(user, code);
    // Drop this visit's most recent scan of that code too, so Undo never re-removes it.
    setHistory((h) => {
      const i = h.lastIndexOf(code);
      return i < 0 ? h : [...h.slice(0, i), ...h.slice(i + 1)];
    });
    setLastScan(null);
    refocus();
  }

  function undo() {
    const last = history[history.length - 1];
    if (!last) return;
    takeFromActiveBox(user, last);
    setHistory((h) => h.slice(0, -1));
    showMine();
    setLastScan(null);
    refocus();
  }

  // Empty your box: everything out, the measurements kept. Confirmed inline first. Its scans leave Undo's history.
  function emptyMine() {
    if (mineUnits === 0) return;
    if (!confirmEmpty) { setConfirmEmpty(true); return; }
    emptyActiveBox(user);
    setHistory([]);
    setConfirmEmpty(false);
    setMenuOpen(false);
    setLastScan(null);
    refocus();
  }

  // PACK (see the header): store your box, get its number — or, refilling, write it back under the stored box's own number. Your box is
  // emptied only once the server has it — a refusal leaves it as it is and says why. AUTO BACK goes straight to Goods In, which shows
  // the number from the same store. Only the Box size pop-up calls it, with the size it holds — that size is written to your box here,
  // the first time it reaches the box (see MEASUREMENTS).
  async function pack(d: BoxDims) {
    if (!canPack || !dimsComplete(d)) return;
    setActiveDims(user, d);
    setSizeOpen(null);
    setWorking(true);
    setBoxError(null);
    const res = await packAmzShipmentBox(mine.lines.map((l) => ({ code: l.code, qty: l.qty })), d, mine.refill);
    if (!res.success || !res.data) {
      // A refill whose box moved or changed on another screen: stop refilling, keep the shoes — the next Pack makes it a new box.
      if (res.return_code === 'STALE' && mine.refill) {
        const was = mine.refill.box;
        setRefill(user, null);
        await rereadBoxes();
        setWorking(false);
        setBoxError(`Box ${was} has changed on another screen, so it wasn’t replaced. Press Pack box again to pack this as a new box.`);
        return;
      }
      setWorking(false);
      setBoxError(`Not packed: ${res.error || 'error'}`);
      return;
    }
    packedActiveBox(user, res.data.box, '/amz-shipment');
    setHistory([]);
    setLastScan(null);
    setMenuOpen(false);
    if (autoBack) { packedFor(user, '/goods-in'); router.push('/goods-in'); return; }
    await rereadBoxes();
    setWorking(false);
    refocus();
  }

  // ROYAL MAIL (see the header): your box → its own Amazon shipment and Click & Drop label, on the server in the background; the shoes
  // leave your box once Amazon has it, and both labels print. Pressed again on a box that's already booked it carries on from there.
  // The press and its labels are lib/amzRoyalMail.ts (THE copy — Goods In presses the same one).
  async function royalMail(d: BoxDims) {
    if (!canRoyalMail || !dimsComplete(d)) return;
    setSizeOpen(null);
    setWorking(true);
    setBoxError(null);
    setRmMsg(null);
    const r = await sendRoyalMailBox(user, d, inbound.refresh);
    if (!r.ok) {
      if (r.staleBox !== undefined) await rereadBoxes();
      setWorking(false);
      setBoxError(r.error);
      return;
    }
    setRmPrinting(true); // BOX PROCESSING stays up until the labels are printed (printLabels)
    setWorking(false);
    setHistory([]);
    setLastScan(null);
    setScanError(null);  // a "Royal Mail was pressed on this box" refusal is over: the next box can be scanned
    setMenuOpen(false);
    if (r.job.refillBox != null) await rereadBoxes(); // an unpacked box: its stored box is gone, the later ones renumbered
    await printLabels(r.job.result.planId);
    refocus();
  }

  // Printed → BOX PROCESSING goes and the notice stays, with Print labels and Download labels, until the next box's first shoe is
  // scanned or × (owner, 2026-12-08 — was: closed as soon as the labels printed).
  async function printLabels(planId: string) {
    setRmPrinting(true);
    setRmMsg(null);
    const msg = await printRoyalMailLabels(planId, refocus);
    await inbound.refresh();
    setRmPrinting(false);
    setRmMsg(msg);
  }

  // Its own busy flag: rmPrinting would put BOX PROCESSING back up.
  async function downloadRmLabels(planId: string) {
    setRmSaving(true);
    const msg = await downloadRoyalMailLabels(planId);
    setRmSaving(false);
    if (msg.error) setRmMsg(msg);
    refocus();
  }

  // UNPACK / EMPTY (see the header): your box becomes a refill of the stored box — with its shoes (Unpack) or none (Empty) — and Pack
  // writes it back under the same number. Nothing is written now. Your box must be empty first. Empty asks first (second click).
  function refill(b: Box, withShoes: boolean) {
    if (mineUnits > 0) return;
    if (!withShoes && confirmStored !== 'empty') { setConfirmStored('empty'); return; }
    startRefill(user, { box: b.id, expect: expectOf(b) }, withShoes ? b.lines : [], b.dims);
    setHistory([]);
    setLastScan(null);
    showMine();
    refocus();
  }

  // DELETE a stored box for good; the boxes after it move down one — the only thing that changes numbers. Second click confirms. If
  // your box is refilling a later box its number follows the move; if it was refilling this one, the refill is dropped (your shoes
  // stay, to pack as a new box).
  async function deleteStored(b: Box) {
    if (working) return;
    if (confirmStored !== 'delete') { setConfirmStored('delete'); return; }
    setWorking(true);
    setBoxError(null);
    const res = await deleteAmzShipmentBox(b.id, expectOf(b));
    if (!res.success) {
      await rereadBoxes();
      setWorking(false);
      setConfirmStored(null);
      setBoxError(res.error || `Box ${b.id} couldn’t be deleted`);
      return;
    }
    if (mine.refill && mine.refill.box === b.id) setRefill(user, null);
    else if (mine.refill && mine.refill.box > b.id) setRefill(user, { ...mine.refill, box: mine.refill.box - 1 });
    await rereadBoxes();
    setWorking(false);
    showMine();
    refocus();
  }

  // MARK ARRIVED (owner, 2026-11-03): the shoes in a stored box marked arrived in Order Status — for a delivery boxed without a Goods
  // In scan. Order Status only (no stock, no locations); see routes/amz-shipment-box-arrived.js. Second click confirms.
  async function markArrived(b: Box) {
    if (working) return;
    if (confirmStored !== 'arrived') { setConfirmStored('arrived'); return; }
    setWorking(true);
    setBoxError(null);
    setBoxNotice(null);
    const res = await markAmzShipmentBoxArrived(b.id, expectOf(b));
    setWorking(false);
    setConfirmStored(null);
    setMenuOpen(false);
    if (!res.success || !res.data) {
      await rereadBoxes();
      setBoxError(res.error || `Box ${b.id} couldn’t be marked arrived`);
      return;
    }
    const { marked, short } = res.data;
    setBoxNotice(marked === 0
      ? `Nothing in Box ${b.id} was on order — nothing to mark.`
      : `Marked ${marked} ${marked === 1 ? 'shoe' : 'shoes'} arrived in Order Status`
        + (short.length > 0 ? ` · ${short.reduce((n, x) => n + x.boxed - x.marked, 0)} not on order` : '') + '.');
    refocus();
  }

  // PUT ALL THROUGH GOODS IN (see the header): your box's shoes booked in, skipping any Goods In already did. Second click confirms.
  async function goodsInMine() {
    if (working || mineUnits === 0 || mine.shipKey !== null) return;
    if (!confirmGoodsIn) { setConfirmGoodsIn(true); setConfirmEmpty(false); return; }
    setWorking(true);
    setBoxError(null);
    setBoxNotice(null);
    const res = await putAmzBoxThroughGoodsIn(mine.lines.map((l) => ({ code: l.code, qty: l.qty })), refillNo);
    setWorking(false);
    setConfirmGoodsIn(false);
    setMenuOpen(false);
    refocus();
    if (!res.success || !res.data) { setBoxError(res.error || 'Couldn’t put the box through Goods In'); return; }
    const { booked, alreadyIn, notOnOrder, birkProblems } = res.data;
    setBoxNotice([
      booked === 0 ? 'Everything in this box was already through Goods In.' : `${booked} put through Goods In.`,
      booked > 0 && alreadyIn > 0 ? `${alreadyIn} already through.` : '',
      notOnOrder.length > 0 ? `Not on order: ${notOnOrder.map((x) => x.code + (x.qty > 1 ? ` × ${x.qty}` : '')).join(', ')}.` : '',
      ...birkProblems.map((m) => `${m}.`),
    ].filter(Boolean).join(' '));
  }

  async function ship() {
    setShipping(true);
    setShipError(null);
    const res = await shipAmzShipment(boxes.length, totalUnits);
    setShipping(false);
    setConfirmShip(false);
    if (!res.success || !res.data) { setShipError(res.error || 'Couldn’t mark the shipment shipped'); return; }
    await inbound.refresh(); // the booked notice clears on the server with Mark shipped
    await onShipped(res.data);
  }

  // DO SHIPMENT (see the header). Sends what this screen shows; a STALE answer re-reads the boxes so the next press sends the right ones.
  async function doShipment() {
    setInboundStarting(true);
    setInboundError(null);
    const res = await startAmzInbound(boxes.length, totalUnits);
    setInboundStarting(false);
    if (!res.success) {
      if (res.return_code === 'STALE') {
        await rereadBoxes();
        setInboundError('The boxes changed on another bench. They have been reloaded: check them and press again.');
      } else {
        setInboundError(res.error || 'Couldn’t start Do shipment');
      }
    }
    await inbound.refresh();
  }

  // Follows the server's run from a press until it stops running (the panel's own poll shows the steps meanwhile).
  async function waitForInbound() {
    for (let i = 0; i < 150; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      const j = (await inbound.refresh())?.job ?? null;
      if (!j || j.state !== 'running') return j;
    }
    return null;
  }

  // THE CONFIRM BOX's carriers: picking a date asks Amazon which DPDs it offers for it, and Amazon's price. The choice is cleared,
  // so a price is never confirmed for a date it wasn't shown for. A slower answer for an older date is dropped.
  const carriersFor = useRef('');
  async function loadCarriers(date: string) {
    carriersFor.current = date;
    setCarriers(null);
    setCarrier(null);
    setCarriersError(null);
    if (!inboundJob || !date) return;
    const jobId = inboundJob.id;
    setCarriersBusy(true);
    const res = await getAmzInboundCarriers(jobId, date);
    if (carriersFor.current !== date) return;
    setCarriersBusy(false);
    if (!res.success || !res.data?.carriers) { setCarriersError(res.error || 'Couldn’t get the carriers from Amazon'); return; }
    setCarriers({ ...res.data.carriers, jobId });
  }

  // THE CONFIRM BOX's Confirm: books it, then prints the box labels on the Zebra as soon as it's booked.
  async function confirmInbound() {
    if (!inboundJob || !readyDate || !carrier || !carriers || carriers.readyDate !== readyDate) return;
    const maxCost = carrier === 'amazon' ? carriers.amazon?.cost ?? null : null;
    if (!isOwnCarrier(carrier) && maxCost === null) return;
    setInboundBusy(true);
    setInboundError(null);
    setLabelsMsg(null);
    const res = await confirmAmzInbound(inboundJob.id, readyDate, carrier, maxCost, boxes.length, totalUnits);
    if (!res.success) {
      setInboundBusy(false);
      setInboundError(res.error || 'Couldn’t confirm');
      await inbound.refresh();
      return;
    }
    const j = await waitForInbound();
    setInboundBusy(false);
    if (j?.state === 'confirm') { await loadCarriers(readyDate); return; } // Amazon's DPD got dearer: the new price, choose again
    setReadyDate('');
    setCarriers(null);
    setCarrier(null);
    if (j?.state === 'done' && j.result?.fba) await printBoxLabels();
  }

  async function cancelInbound() {
    if (!inboundJob) return;
    setInboundBusy(true);
    setInboundError(null);
    const res = await cancelAmzInbound(inboundJob.id);
    setInboundBusy(false);
    setReadyDate('');
    setCarriers(null);
    setCarrier(null);
    if (!res.success) setInboundError(res.error || 'Couldn’t cancel');
    await inbound.refresh();
  }

  // The booked shipment's box labels → the Zebra (QZ Tray, else the browser's print). Reprint any time until Mark shipped.
  async function printBoxLabels() {
    setLabelsBusy(true);
    setLabelsMsg(null);
    const res = await getAmzInboundLabels();
    setLabelsBusy(false);
    if (!res.success || !res.data) { setLabelsMsg({ error: res.error || 'Couldn’t get the box labels' }); return; }
    printPdfBase64(res.data.pdf, refocus, boxPrinter || undefined);
    setLabelsMsg({ ok: `${res.data.boxes} box ${res.data.boxes === 1 ? 'label' : 'labels'} sent to ${boxPrinterLabel}` });
  }

  // Download labels: the same box labels PDF to Downloads, no print.
  async function saveBoxLabels() {
    setLabelsBusy(true);
    const res = await getAmzInboundLabels();
    setLabelsBusy(false);
    if (!res.success || !res.data) { setLabelsMsg({ error: res.error || 'Couldn’t get the box labels' }); return; }
    downloadBoxLabels(res.data.pdf, res.data.fba);
    refocus();
  }

  // BOOK DPD: our own DPD consignment + the tracking to Amazon (server), then the DPD labels on the DPD printer.
  async function bookDpd() {
    setDpdBusy(true);
    setDpdMsg(null);
    setDpdPrintMsg(null);
    const res = await bookAmzDpd();
    setDpdBusy(false);
    await inbound.refresh();
    if (!res.success || !res.data) { setDpdMsg({ error: res.error || 'Couldn’t book DPD' }); return; }
    if (res.data.trackingError) setDpdMsg({ error: res.data.trackingError });
    if (res.data.dpd?.canReprint) await printDpdLabels();
  }

  // The DPD labels → the DPD printer (QZ Tray, raw), and a copy to Downloads. Never the Zebra.
  async function printDpdLabels() {
    setDpdLabelBusy(true);
    setDpdPrintMsg(null);
    const res = await getAmzDpdLabel(dpdFormat);
    if (!res.success || !res.data) { setDpdLabelBusy(false); setDpdPrintMsg({ error: res.error || 'Couldn’t get the DPD labels' }); return; }
    const { data, consignment, parcels } = res.data;
    saveFile(fromBase64(data), `DPD labels ${consignment}.${dpdFormat}`);
    const printer = await dpdTarget();
    const err = printer ? await printRawTo(printer, data) : 'No DPD printer found on this PC: pick it under "DPD labels print on"';
    setDpdLabelBusy(false);
    setDpdPrintMsg(err
      ? { error: `${err}. The label file is in Downloads.` }
      : { ok: `${parcels} DPD ${parcels === 1 ? 'label' : 'labels'} sent to ${printer}, and saved to Downloads. DPD label 1 goes on Box 1, label 2 on Box 2, and so on.` });
  }

  // AMAZON UPLOAD (see the header). Fills from the stored boxes and downloads.
  async function onUploadFile(file: File | undefined) {
    if (uploadRef.current) uploadRef.current.value = '';   // so picking the same file again still fires
    if (!file) return;
    setUploading(true);
    const res = await fillAmazonBoxFile(file, boxes);
    setUploading(false);
    if (!res.ok) { setUpload({ error: res.error, warnings: [] }); return; }
    const url = URL.createObjectURL(res.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setUpload({
      done: `Downloaded ${res.fileName}: ${res.boxes} ${res.boxes === 1 ? 'box' : 'boxes'}, ${res.units} units — upload it in Send to Amazon.`,
      warnings: res.warnings,
    });
  }

  const listCard = (on: boolean) => 'flex w-full flex-wrap items-center gap-x-3 rounded-lg border px-3 py-2.5 text-left '
    + (on ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-slate-200 bg-white hover:bg-slate-50');
  // Find's per-box summary — added up by code here (your box holds one line per scan).
  const matchedList = (matched: BoxLine[]) => matched.length > 0 && (
    <span className="mt-1.5 w-full space-y-0.5">
      {[...matched.reduce((m, l) => m.set(l.code, (m.get(l.code) || 0) + l.qty), new Map<string, number>())].map(([code, qty]) => (
        <span key={code} className="flex justify-between gap-2 font-mono text-xs text-amber-900">
          <span className="truncate">{code}</span>
          <span className="tabular-nums">×{qty}</span>
        </span>
      ))}
    </span>
  );

  // Closing the box list goes back to your box — a stored box on view with no list beside it would leave no way back but a scan.
  function openPanel(p: 'boxes' | 'ship' | null) {
    setPanel(p);
    setPageMenuOpen(false);
    if (p !== 'boxes') { setFind(''); if (!onMine) showMine(); }
    refocus();
  }

  return (
    <>
      {/* TOP LINE: the shipment totals (stored boxes only — your box has its own count) and the ⋯ menu that opens the side panel. */}
      <div className="mb-3 flex items-center gap-3 px-1 text-sm text-slate-500">
        <span><span className="text-base font-semibold text-slate-900">{boxes.length}</span> packed {boxes.length === 1 ? 'box' : 'boxes'}</span>
        <span><span className="text-base font-semibold text-slate-900">{totalUnits}</span> {totalUnits === 1 ? 'unit' : 'units'}</span>
        <span><span className="text-base font-semibold text-slate-900">{totalKg}</span> kg</span>
        {allPacked && (
          <span className="flex items-center gap-1 text-xs font-medium text-emerald-700">
            <CheckCircleIcon className="h-4 w-4" />All packed — ready to ship
          </span>
        )}
        <div className="relative ml-auto">
          <button
            type="button"
            onClick={() => setPageMenuOpen((o) => !o)}
            aria-label="Shipment options"
            aria-expanded={pageMenuOpen}
            title="Box details, or do the shipment"
            className={ICON_BTN + 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}
          >
            <EllipsisHorizontalIcon className="h-5 w-5" />
          </button>
          {pageMenuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => { setPageMenuOpen(false); refocus(); }} />
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
                <button type="button" onClick={() => openPanel(panel === 'boxes' ? null : 'boxes')}
                  className={MENU_ITEM + (panel === 'boxes' ? 'bg-slate-50 font-medium text-slate-900' : 'text-slate-700')}>
                  <MagnifyingGlassIcon className="h-4 w-4 text-slate-400" />
                  <span className="flex-1">Box details</span>
                  {panel === 'boxes' && <span className="text-xs text-slate-400">open</span>}
                </button>
                <button type="button" onClick={() => openPanel(panel === 'ship' ? null : 'ship')}
                  className={MENU_ITEM + (panel === 'ship' ? 'bg-slate-50 font-medium text-slate-900' : 'text-slate-700')}>
                  <TruckIcon className="h-4 w-4 text-slate-400" />
                  <span className="flex-1">Do shipment</span>
                  {panel === 'ship' && <span className="text-xs text-slate-400">open</span>}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* THE BOX IS THE SCREEN (owner, 2026-10-22: "dont need to see all the boxes on the side"). The open box is full width; the box
          list (Box details) or the shipment steps (Do shipment) open beside it on the RIGHT only when picked from the ⋯ menu. The panel
          stays first in the source so a phone, one column, shows it above the box; md:order-last moves it right on a wider screen. */}
      <div className={panel ? 'grid gap-4 md:grid-cols-[1fr_260px]' : ''}>
        {panel && (
        <div className="space-y-2 md:order-last">
          <div className="flex items-center justify-between px-1">
            <span className="text-sm font-semibold text-slate-900">{panel === 'boxes' ? 'Box details' : 'Shipment'}</span>
            <button type="button" onClick={() => openPanel(null)} aria-label="Close"
              className="rounded px-2 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700">×</button>
          </div>
          {panel === 'boxes' && (<>
          {/* FIND — "which box is this SKU in?". Its own input, NOT the scan box — a scan here would otherwise go into a box. */}
          <div className="relative">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={find}
              onChange={(e) => setFind(e.target.value.toUpperCase())}
              placeholder="Find a SKU…"
              aria-label="Find which box a SKU is in"
              className="h-9 w-full rounded-md border border-slate-300 bg-white pl-8 pr-7 text-sm uppercase placeholder:normal-case placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            {find && (
              <button type="button" onClick={() => setFind('')} aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-sm text-slate-400 hover:text-slate-700">×</button>
            )}
          </div>
          {q && (
            <div className="px-1 text-xs text-slate-500">
              {hits.length === 0 && mineHits.length === 0
                ? 'Not in any box'
                : `In ${hits.length + (mineHits.length ? 1 : 0)} ${hits.length + (mineHits.length ? 1 : 0) === 1 ? 'box' : 'boxes'}`}
            </div>
          )}

          {/* YOUR BOX — always at the top of the list (unless Find leaves it out). */}
          {(!q || mineHits.length > 0) && (
            <button type="button" onClick={() => { showMine(); refocus(); }} className={listCard(onMine)}>
              <CubeIcon className={'h-5 w-5 ' + (onMine ? 'text-brand-600' : 'text-slate-400')} />
              <span className="font-semibold text-slate-900">Your box</span>
              {refillNo !== null && <span className="text-xs font-medium text-brand-700">Box {refillNo}</span>}
              <span className="ml-auto text-right text-sm tabular-nums text-slate-500">
                {mineUnits} {mineUnits === 1 ? 'unit' : 'units'}
                {mineUnits > 0 && !dimsComplete(mine.dims) && <span className="block text-xs text-amber-700">needs size</span>}
              </span>
              {matchedList(mineHits)}
            </button>
          )}

          {/* PACKED BOXES — the stored ones, by number. A stored box that isn't packed (the legacy app's) says so in amber. */}
          {(q ? hits.map((h) => h.box) : boxes).map((b) => {
            const on = view === b.id;
            const units = boxUnits(b);
            return (
              <button key={b.id} type="button" onClick={() => { setView(b.id); setMenuOpen(false); setConfirmStored(null); setBoxError(null); setBoxNotice(null); refocus(); }}
                className={listCard(on)}>
                {b.locked
                  ? <CheckCircleIcon className={'h-5 w-5 ' + (on ? 'text-brand-600' : 'text-emerald-600')} aria-label="Packed" />
                  : <CubeIcon className="h-5 w-5 text-amber-600" />}
                <span className="font-medium text-slate-900">Box {b.id}</span>
                <span className="ml-auto text-right text-sm tabular-nums text-slate-500">
                  {units} {units === 1 ? 'unit' : 'units'}
                  {b.id === refillNo ? <span className="block text-xs text-brand-700">in your box</span>
                    : !b.locked && <span className="block text-xs text-amber-700">not packed</span>}
                </span>
                {q && matchedList(b.lines.filter(lineMatches))}
              </button>
            );
          })}

          </>)}

          {/* SHIPMENT — the end of the job, in the order it's done: 1 Do shipment (to Amazon through the API; the old shipping-plan
              file and box-contents upload sit behind "Backup: files"), 2 Mark shipped. Opened from the ⋯ menu (owner, 2026-10-22); green once everything is packed. The status line is a guide
              only; the steps are usable any time, Mark shipped still behind its confirm. */}
          {panel === 'ship' && (
          <div className={'overflow-hidden rounded-lg border bg-white ' + (allPacked ? 'border-emerald-300' : 'border-slate-200')}>
            <div className={'flex items-center gap-2 px-3 py-2.5 text-xs ' + (allPacked ? 'text-emerald-700' : 'text-slate-500')}>
              {allPacked ? <CheckCircleIcon className="h-4 w-4 shrink-0" /> : <TruckIcon className="h-4 w-4 shrink-0" />}
              {boxes.length === 0 ? 'Nothing packed yet'
                : allPacked ? 'All packed — ready'
                : refillNo !== null ? `Box ${refillNo} is open in your box`
                : mineUnits > 0 ? 'Your box isn’t packed yet'
                : `${notPacked.length} ${notPacked.length === 1 ? 'box' : 'boxes'} not packed`}
            </div>
            <div className="space-y-2 border-t border-slate-200 bg-slate-50 p-2">
            {/* DO SHIPMENT — one press: Amazon's unconfirmed drafts cleared, the plan made, one pack group, the boxes sent, the ONE
                warehouse worked out (server, utils/amzInbound.js); then THE CONFIRM BOX below. Hidden while a shipment waits at the
                confirm box or is booked (pressing again would only find the same thing). */}
            {inboundJob?.state !== 'confirm' && inboundJob?.state !== 'done' && (
            <button
              type="button"
              disabled={totalUnits === 0 || inboundStarting || inboundJob?.state === 'running' || refillNo !== null}
              onClick={doShipment}
              title={totalUnits === 0 ? 'No packed boxes yet'
                : refillNo !== null ? `Box ${refillNo} is open in your box — pack it first`
                : `Send ${boxes.length} ${boxes.length === 1 ? 'box' : 'boxes'} (${totalUnits} units) to Amazon`}
              className="flex w-full items-center gap-2 rounded-lg border border-brand-600 bg-brand-600 px-3 py-2 text-left text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="w-4 text-center text-xs font-semibold text-white/70">1</span>
              <ArrowUpTrayIcon className="h-4 w-4 text-white/80" />
              {inboundStarting || inboundJob?.state === 'running' ? 'Sending to Amazon…' : 'Do shipment'}
            </button>
            )}
            {refillNo === null && mineUnits > 0 && inboundJob?.state !== 'done' && (
              <div className="text-xs text-slate-500">Your box ({mineUnits} {mineUnits === 1 ? 'shoe' : 'shoes'}) isn’t packed, so it won’t go.</div>
            )}
            {inboundError && (
              <div className="rounded-md border border-red-300 bg-red-50 px-2.5 py-2 text-xs text-red-800">{inboundError}</div>
            )}
            {inboundJob?.state === 'running' && (
              <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700">{inboundJob.step}…</div>
            )}

            {/* THE CONFIRM BOX — everything that costs or commits, ONE press (PLAN.md). The date is picked, never defaulted (owner). */}
            {inboundJob?.state === 'confirm' && inboundJob.confirm && (
              <div role="alertdialog" className="space-y-2 rounded-md border-2 border-brand-500 bg-white p-2.5 text-xs text-slate-700">
                <div className="text-sm font-semibold text-slate-900">Book this shipment?</div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
                  <dt className="text-slate-500">Warehouse</dt>
                  <dd>
                    <span className="font-semibold text-slate-900">{inboundJob.confirm.warehouse}</span>{inboundJob.confirm.town && ` · ${inboundJob.confirm.town}`}
                    <span className="block text-slate-500">One shipment, not split</span>
                  </dd>
                  <dt className="text-slate-500">Amazon fee</dt>
                  <dd className={inboundJob.confirm.fee > 0 ? 'font-semibold text-amber-800' : ''}>
                    {money(inboundJob.confirm.fee)}
                    {inboundJob.confirm.fee > 0 && inboundJob.confirm.fees.filter((f) => f.amount > 0).map((f) => (
                      <span key={f.text} className="block font-normal">{f.text}: {money(f.amount)}</span>
                    ))}
                  </dd>
                  <dt className="text-slate-500">Sending</dt>
                  <dd>{inboundJob.totals.boxes} {inboundJob.totals.boxes === 1 ? 'box' : 'boxes'}, {inboundJob.totals.units} units{inboundJob.totals.kg != null ? `, ${inboundJob.totals.kg} kg` : ''}</dd>
                </dl>
                <label className="block">
                  <span className="mb-0.5 block font-medium text-slate-900">Ready to ship</span>
                  <input
                    type="date"
                    value={readyDate}
                    min={inboundJob.confirm.today}
                    disabled={inboundBusy}
                    onChange={(e) => { setReadyDate(e.target.value); void loadCarriers(e.target.value); }}
                    className="h-8 w-full rounded-md border border-slate-300 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </label>
                {/* CARRIER — our own DPD, Parcel Force and Amazon's DPD for the date picked (owner 2026-11-17; UPS removed 2026-11-27). Never pre-picked. */}
                <fieldset className="space-y-1" disabled={inboundBusy}>
                  <legend className="mb-0.5 font-medium text-slate-900">Carrier</legend>
                  {inboundJob.notice && <div className="font-semibold text-amber-800">{inboundJob.notice}</div>}
                  {!readyDate && <div className="text-slate-500">Pick the date first: Amazon prices its DPD for that day.</div>}
                  {readyDate && carriersBusy && <div className="text-slate-500">Asking Amazon…</div>}
                  {readyDate && !carriersBusy && carriersError && (
                    <div className="text-red-700">{carriersError} <button type="button" onClick={() => loadCarriers(readyDate)} className="font-semibold underline">Try again</button></div>
                  )}
                  {readyDate && !carriersBusy && !carriersError && !carriers && (
                    <button type="button" onClick={() => loadCarriers(readyDate)} className="font-semibold text-brand-700 underline">Get the carriers for {dayLabel(readyDate)}</button>
                  )}
                  {carriers && carriers.readyDate === readyDate && !carriersBusy && (
                    <>
                      <label className={`flex items-start gap-2 rounded border px-2 py-1.5 ${carrier === 'own' ? 'border-brand-500 bg-brand-50' : 'border-slate-200'} ${carriers.own ? 'cursor-pointer' : 'opacity-50'}`}>
                        <input type="radio" name="amz-carrier" className="mt-0.5" checked={carrier === 'own'} disabled={!carriers.own} onChange={() => setCarrier('own')} />
                        <span>
                          <span className="font-semibold text-slate-900">Our own DPD</span>
                          <span className="block text-slate-500">{carriers.own ? 'Our DPD account. Amazon charges nothing.' : 'Amazon didn’t offer it for this date.'}</span>
                        </span>
                      </label>
                      {/* PARCEL FORCE — Amazon's "Other" (owner 2026-12-01). No Book DPD; tracking goes in Seller Central. */}
                      {OTHER_CARRIERS.map((k) => (
                        <label key={k} className={`flex items-start gap-2 rounded border px-2 py-1.5 ${carrier === k ? 'border-brand-500 bg-brand-50' : 'border-slate-200'} ${carriers.other ? 'cursor-pointer' : 'opacity-50'}`}>
                          <input type="radio" name="amz-carrier" className="mt-0.5" checked={carrier === k} disabled={!carriers.other} onChange={() => setCarrier(k)} />
                          <span>
                            <span className="font-semibold text-slate-900">{CARRIER_NAME[k]}</span>
                            <span className="block text-slate-500">{carriers.other ? 'Booked by us. Amazon charges nothing. Tracking goes in Seller Central.' : 'Amazon didn’t offer it for this date.'}</span>
                          </span>
                        </label>
                      ))}
                      {(['amazon'] as const).map((k) => {
                        const p = carriers[k];
                        return (
                          <label key={k} className={`flex items-start gap-2 rounded border px-2 py-1.5 ${carrier === k ? 'border-brand-500 bg-brand-50' : 'border-slate-200'} ${p ? 'cursor-pointer' : 'opacity-50'}`}>
                            <input type="radio" name="amz-carrier" className="mt-0.5" checked={carrier === k} disabled={!p} onChange={() => setCarrier(k)} />
                            <span>
                              <span className="font-semibold text-slate-900">{CARRIER_NAME[k]}{p && <> · {money(p.cost)}</>}</span>
                              <span className="block text-slate-500">
                                {p
                                  ? <>Amazon books it and charges this to the account.{p.voidableUntil && <> Can be voided in Seller Central until {new Date(p.voidableUntil).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</>}</>
                                  : 'Amazon didn’t offer it for this date.'}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </>
                  )}
                </fieldset>
                {printerPicker}
                <div className="text-slate-500">Once booked the boxes can’t change until Mark shipped. The box labels print straight away.</div>
                <div className="flex gap-2">
                  <button type="button" disabled={!readyDate || !carrier || !carriers || carriers.readyDate !== readyDate || carriersBusy || inboundBusy} onClick={confirmInbound}
                    title={!readyDate ? 'Pick the ready-to-ship date first' : !carrier ? 'Pick the carrier' : `Book ${inboundJob.confirm.warehouse}, ${carrier === 'own' ? 'our own DPD' : isOtherCarrier(carrier) ? CARRIER_NAME[carrier] : `${CARRIER_NAME[carrier]} (${money(carriers?.[carrier]?.cost ?? 0)})`}, ready ${dayLabel(readyDate)}`}
                    className="rounded bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40">
                    {inboundBusy ? 'Working…' : 'Confirm'}
                  </button>
                  <button type="button" disabled={inboundBusy} onClick={cancelInbound}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">Cancel</button>
                </div>
              </div>
            )}

            {/* BOOKED — the FBA15 shipment, its labels (printed on Confirm; Reprint any time until Mark shipped). */}
            {inboundJob?.state === 'done' && inboundJob.result && (
              <div className="space-y-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs text-emerald-800">
                <div className="font-semibold">
                  Booked{inboundJob.result.fba ? `: ${inboundJob.result.fba}` : ''}
                  {inboundJob.result.warehouse ? ` to ${inboundJob.result.warehouse}` : ''}{inboundJob.result.town ? ` · ${inboundJob.result.town}` : ''}
                </div>
                <div>
                  {inboundJob.result.boxes} {inboundJob.result.boxes === 1 ? 'box' : 'boxes'}, {inboundJob.result.units} units
                  {inboundJob.result.carrier === 'amazon'
                    ? <> · {CARRIER_NAME.amazon}{inboundJob.result.carrierCost != null && <> ({money(inboundJob.result.carrierCost)})</>}</>
                    : inboundJob.result.carrier === 'own' ? <> · our own DPD</>
                    : isOtherCarrier(inboundJob.result.carrier) ? <> · {CARRIER_NAME[inboundJob.result.carrier]}</> : null}
                  {inboundJob.result.readyDate && <> · ready {dayLabel(inboundJob.result.readyDate)}</>}
                  {inboundJob.result.window && <> · delivery {dayLabel(inboundJob.result.window.start)} – {dayLabel(inboundJob.result.window.end)}</>}
                </div>
                {!inboundJob.result.carrierSet && (
                  <div className="font-semibold text-amber-800">The carrier and date aren’t set on Amazon yet: finish them in Seller Central.</div>
                )}
                <button type="button" disabled={labelsBusy || !inboundJob.result.fba} onClick={printBoxLabels}
                  className="flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
                  <PrinterIcon className="h-4 w-4" />{labelsBusy ? 'Getting labels…' : labelsMsg?.ok ? 'Reprint labels' : 'Print labels'}
                </button>
                <button type="button" disabled={labelsBusy || !inboundJob.result.fba} onClick={saveBoxLabels}
                  className="flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
                  <ArrowDownTrayIcon className="h-4 w-4" />Download labels
                </button>
                {printerPicker}
                {labelsMsg?.ok && <div>{labelsMsg.ok}.</div>}
                {labelsMsg?.error && <div className="font-semibold text-red-700">{labelsMsg.error}</div>}
                {/* BOOK DPD — our own DPD only (Amazon's DPD makes its own labels, Parcel Force is booked by us; the server checks the carrier on Amazon too). */}
                {inboundJob.result.carrier !== 'amazon' && !isOtherCarrier(inboundJob.result.carrier) && (() => {
                  const r = inboundJob.result;
                  if (!r) return null;
                  const d = r.dpd ?? null;
                  const tracked = r.tracking?.length ?? 0;
                  return (
                    <div className="space-y-1.5 border-t border-emerald-200 pt-1.5">
                      {d ? (
                        <div className={d.trackingSent ? '' : 'font-semibold text-amber-800'}>
                          DPD {d.consignment} booked, {d.parcels.length} {d.parcels.length === 1 ? 'parcel' : 'parcels'}
                          {d.trackingSent ? ' · tracking sent to Amazon' : ' · the tracking is NOT on Amazon yet'}
                        </div>
                      ) : tracked > 0 && (
                        <div>Amazon has the tracking for {tracked} {tracked === 1 ? 'box' : 'boxes'}. DPD labels: reprint from MyDPD.</div>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {(tracked === 0 || (d && !d.trackingSent)) && (
                          <button type="button" disabled={dpdBusy} onClick={bookDpd}
                            title={d ? 'The DPD consignment is booked: this sends its tracking to Amazon again (never books twice)'
                              : 'Books our own DPD (Parcel Next Day) to this warehouse, prints the DPD labels and sends the tracking to Amazon'}
                            className="flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
                            <TruckIcon className="h-4 w-4" />{dpdBusy ? 'Booking DPD…' : d ? 'Send tracking to Amazon again' : 'Book DPD'}
                          </button>
                        )}
                        {d?.canReprint && (
                          <button type="button" disabled={dpdLabelBusy} onClick={printDpdLabels}
                            className="flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
                            <PrinterIcon className="h-4 w-4" />{dpdLabelBusy ? 'Getting DPD labels…' : dpdPrintMsg?.ok ? 'Reprint DPD labels' : 'Print DPD labels'}
                          </button>
                        )}
                      </div>
                      {dpdPicker}
                      {dpdMsg?.error && <div className="font-semibold text-red-700">{dpdMsg.error}</div>}
                      {dpdPrintMsg?.ok && <div>{dpdPrintMsg.ok}</div>}
                      {dpdPrintMsg?.error && <div className="font-semibold text-red-700">{dpdPrintMsg.error}</div>}
                    </div>
                  );
                })()}
                <div className="text-emerald-700">
                  {inboundJob.result.carrier === 'amazon'
                    ? `${CARRIER_NAME.amazon}: check the collection and tracking in Seller Central. When DPD collects: Mark shipped here.`
                    : isOtherCarrier(inboundJob.result.carrier)
                    ? `${CARRIER_NAME[inboundJob.result.carrier]}: send it and put the tracking in Seller Central. When it goes: Mark shipped here.`
                    : 'Book DPD prints the DPD labels on the DPD printer and sends the tracking to Amazon. When DPD collects: Mark shipped here.'}
                </div>
                <a href={inboundJob.result.sellerCentral} target="_blank" rel="noreferrer" className="font-semibold underline">Open in Seller Central</a>
              </div>
            )}

            {(inboundJob?.state === 'stopped' || inboundJob?.state === 'failed') && (
              <div className="rounded-md border border-red-300 bg-red-50 px-2.5 py-2 text-xs text-red-800">
                <span className="font-semibold">{inboundJob.state === 'stopped' ? 'Stopped' : 'Didn’t work'}:</span> {inboundJob.message}
                {inboundJob.sellerCentral && (
                  <a href={inboundJob.sellerCentral} target="_blank" rel="noreferrer" className="mt-1 block font-semibold underline">Open in Seller Central</a>
                )}
              </div>
            )}
            {inboundJob && inboundJob.warnings.length > 0 && inboundJob.state !== 'running' && (
              <ul className="list-disc space-y-0.5 rounded-md border border-amber-200 bg-amber-50 py-1.5 pl-6 pr-2 text-xs text-amber-800">
                {inboundJob.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
            {/* BACKUP: the old two files (shipping plan .txt, box contents .xlsx), kept for when the API can't be used. */}
            <button type="button" onClick={() => setShowFiles((v) => !v)} className="text-xs text-slate-400 hover:text-slate-600">
              {showFiles ? 'Hide backup files' : 'Backup: files'}
            </button>
            {showFiles && (<>
              <button
                type="button"
                disabled={totalUnits === 0}
                onClick={() => downloadShippingPlan(boxes)}
                title={totalUnits === 0 ? 'No packed boxes yet' : `Amazon shipping plan: ${totalUnits} units across ${boxes.length} ${boxes.length === 1 ? 'box' : 'boxes'}`}
                className={FINISH_BTN}
              >
                <ArrowDownTrayIcon className="h-4 w-4 text-slate-400" />
                Shipping plan
              </button>
              {/* AMAZON UPLOAD — pick Amazon's box contents .xlsx, get it back filled in (see the header). */}
              <input ref={uploadRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => onUploadFile(e.target.files?.[0])} />
              <button
                type="button"
                disabled={totalUnits === 0 || uploading}
                onClick={() => { setUpload(null); uploadRef.current?.click(); }}
                title={totalUnits === 0 ? 'No packed boxes yet' : 'Pick the box contents file from Send to Amazon — it comes back filled in'}
                className={FINISH_BTN}
              >
                <ArrowUpTrayIcon className="h-4 w-4 text-slate-400" />
                {uploading ? 'Filling…' : 'Amazon upload'}
              </button>
              {upload && (
                <div className={'flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs '
                  + (upload.error ? 'border-red-300 bg-red-50 text-red-800'
                    : upload.warnings.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800')}>
                  <div className="flex-1">
                    {upload.error ? <>Amazon upload: {upload.error}</> : upload.done}
                    {upload.warnings.length > 0 && (
                      <ul className="mt-1 list-disc space-y-0.5 pl-4">
                        {upload.warnings.map((w) => <li key={w}>{w}</li>)}
                      </ul>
                    )}
                  </div>
                  <button type="button" onClick={() => setUpload(null)} className="opacity-70 hover:opacity-100">×</button>
                </div>
              )}
            </>)}
            {/* MARK SHIPPED — clears the WHOLE stored shipment (owner, 2026-10-01): archive, stock off C3-Amazon, boxes emptied.
                RED, behind an inline confirm naming the boxes, units and the stock it takes; and that your box doesn't go. */}
            {confirmShip ? (
              <div role="alertdialog" className="space-y-2 rounded-md border-2 border-red-400 bg-red-50 p-2.5 text-sm">
                <div className="font-semibold text-red-800">Mark all {boxes.length} {boxes.length === 1 ? 'box' : 'boxes'} ({totalUnits} units) shipped?</div>
                <div className="text-xs text-red-700">Takes them off the C3-Amazon shelf and clears every box. This can’t be undone.</div>
                {refillNo !== null ? (
                  <div className="text-xs font-semibold text-red-800">
                    Box {refillNo} is open in your box — it would go with its OLD contents. Pack it first.
                  </div>
                ) : mineUnits > 0 && (
                  <div className="text-xs font-semibold text-red-800">
                    Your box ({mineUnits} {mineUnits === 1 ? 'shoe' : 'shoes'}) isn’t packed, so it won’t go — it stays as your box.
                  </div>
                )}
                <div className="flex gap-2">
                  <button type="button" disabled={shipping} onClick={ship}
                    className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                    {shipping ? 'Shipping…' : 'Yes, mark shipped'}
                  </button>
                  <button type="button" disabled={shipping} onClick={() => setConfirmShip(false)}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={totalUnits === 0}
                onClick={() => { setConfirmShip(true); setShipError(null); }}
                title={totalUnits === 0 ? 'No packed boxes to ship' : 'The boxes have gone — clear the whole shipment (asks first)'}
                className="flex w-full items-center gap-2 rounded-lg border border-red-300 bg-white px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white"
              >
                <span className="w-4 text-center text-xs font-semibold text-red-400">2</span>
                <TruckIcon className="h-4 w-4 text-red-500" />
                Mark shipped
              </button>
            )}
            {shipError && <div className="px-1 text-xs text-red-700">{shipError}</div>}
            </div>
          </div>
          )}
        </div>
        )}

        {/* THE OPEN BOX — your box (scan into it, size it, Pack), or a stored box (look, reprint, Unpack). */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {/* No "Your box" heading (owner, 2026-10-19) — the unit count leads. A box NUMBER still shows: a stored box on view, or
                  the one your box is refilling, so it's clear which carton this is. */}
              {(!onMine || refillNo !== null) && (
                <h2 className="text-xl font-bold text-slate-900">Box {onMine ? refillNo : shown.id}</h2>
              )}
              <span className="text-xl font-semibold tabular-nums text-slate-700">{boxUnits({ lines })} {boxUnits({ lines }) === 1 ? 'unit' : 'units'}</span>
              {/* A STORED box's size, as text (see MEASUREMENTS). Your box shows none — Pack opens the Box size pop-up every time. */}
              {!onMine && (
                <span className={'text-xs tabular-nums ' + (dimsComplete(dims) ? 'text-slate-500' : 'text-amber-700')}>
                  {dimsComplete(dims) ? `${dims.length} × ${dims.width} × ${dims.height} cm · ${dims.weight} kg` : 'not measured'}
                </span>
              )}
              {!onMine && (shown.locked
                ? <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800"><CheckCircleIcon className="h-3 w-3" />PACKED</span>
                : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">NOT PACKED</span>)}
              {/* Not once Royal Mail was pressed: it may be booked, and finishing it is what takes the stored box out. */}
              {onMine && refillNo !== null && mine.shipKey === null && (
                <button type="button" onClick={() => { setRefill(user, null); refocus(); }}
                  title={`Leave Box ${refillNo} as it is stored — what's in your box stays, to pack as a new box`}
                  className="text-xs font-medium text-slate-500 underline hover:text-slate-800">Cancel</button>
              )}
              {onMine && !printOn && <span className="text-xs text-slate-400">labels off</span>}
              <div className="ml-auto flex items-center gap-1.5">
                {onMine ? (
                  <>
                    <button
                      type="button"
                      onClick={undo}
                      disabled={history.length === 0}
                      title="Undo the last scan"
                      className="flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUturnLeftIcon className="h-4 w-4" />
                      Undo
                    </button>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => { setMenuOpen((o) => !o); setConfirmEmpty(false); setConfirmGoodsIn(false); }}
                        aria-label="More box actions"
                        aria-expanded={menuOpen}
                        title="More"
                        className={ICON_BTN + 'border-slate-300 text-slate-500 hover:bg-slate-50'}
                      >
                        <EllipsisHorizontalIcon className="h-4 w-4" />
                      </button>
                      {menuOpen && (
                        <>
                          {/* Click anywhere else closes it. */}
                          <div className="fixed inset-0 z-10" onClick={() => { setMenuOpen(false); setConfirmEmpty(false); setConfirmGoodsIn(false); refocus(); }} />
                          <div className="absolute right-0 z-20 mt-1 w-72 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
                            <button type="button" onClick={togglePrint} className={MENU_ITEM + 'text-slate-700'}>
                              <PrinterIcon className="h-4 w-4 text-slate-400" />
                              <span className="flex-1">Print labels</span>
                              <span className={'text-xs font-medium ' + (printOn ? 'text-emerald-700' : 'text-slate-400')}>{printOn ? 'On' : 'Off'}</span>
                            </button>
                            <button type="button" onClick={goodsInMine} disabled={mineUnits === 0 || working || mine.shipKey !== null}
                              title="For shoes boxed without a Goods In scan. Any already through Goods In are skipped"
                              className={MENU_ITEM + (confirmGoodsIn ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700')}>
                              <InboxArrowDownIcon className="h-4 w-4 shrink-0 text-slate-400" />
                              {working && confirmGoodsIn ? 'Putting through…' : confirmGoodsIn ? `Put all ${mineUnits} through Goods In? Click again` : 'Put all through Goods In'}
                            </button>
                            <button type="button" onClick={emptyMine} disabled={mineUnits === 0}
                              className={MENU_ITEM + (confirmEmpty ? 'bg-amber-50 text-amber-800' : 'text-slate-700')}>
                              <ArchiveBoxXMarkIcon className="h-4 w-4 text-slate-400" />
                              {confirmEmpty ? `Take all ${mineUnits} out? Click again` : 'Empty box'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                    {showRoyalMail && <button
                      type="button"
                      onClick={() => setSizeOpen('royalmail')}
                      disabled={!canRoyalMail}
                      title={mineUnits === 0 ? 'Nothing in your box yet'
                        : refillNo !== null ? `Send Box ${refillNo} by Royal Mail instead: its own Amazon shipment and Click & Drop label, and Box ${refillNo} comes out of the shipment (the boxes after it move down one)`
                        : 'Send this one box by Royal Mail: its own Amazon shipment and its own Click & Drop label'}
                      className="flex items-center gap-2.5 rounded-lg border-2 border-red-300 bg-white px-7 py-3.5 text-lg font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <TruckIcon className="h-6 w-6" />
                      {rmJob?.state === 'running' ? 'Royal Mail…' : mine.shipKey !== null && !working ? 'Finish Royal Mail' : 'Royal Mail'}
                    </button>}
                    {showPack && <button
                      type="button"
                      onClick={() => setSizeOpen('pack')}
                      disabled={!canPack}
                      title={mineUnits === 0 ? 'Nothing in your box yet'
                        : mine.shipKey !== null ? 'Royal Mail was pressed on this box: finish it'
                        : 'Box done — check its size, then store it and get its number'}
                      className="flex items-center gap-2.5 rounded-lg bg-brand-600 px-7 py-3.5 text-lg font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <CheckCircleIcon className="h-6 w-6" />
                      {working ? 'Packing…' : refillNo !== null ? `Pack as Box ${refillNo}` : 'Pack box'}
                    </button>}
                  </>
                ) : (
                  <>
                    {/* TEMP (2026-11-02): reprint every label in this box, sorted by code — relabelling the boxes scanned before the
                        1-dot bar thinning. Asks first (it can be a lot of labels). Remove once those boxes are redone. */}
                    {(() => {
                      const labels = unitRows(shown.lines)
                        .filter((l) => l.fnsku)
                        .map((l) => ({ fnsku: l.fnsku!, code: l.code }))
                        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
                      const asking = confirmPrintAll === shown.id;
                      return (
                        <button
                          type="button"
                          disabled={labels.length === 0 || printingAll}
                          onClick={() => {
                            if (!asking) { setConfirmPrintAll(shown.id); return; }
                            setConfirmPrintAll(null);
                            setPrintingAll(true);
                            void printFnskuLabels(labels).finally(() => { setPrintingAll(false); refocus(); });
                          }}
                          title={`Print every label in Box ${shown.id}, sorted by code`}
                          className={'flex items-center gap-1 rounded-md border px-2.5 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-40 '
                            + (asking ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-300 text-slate-700 hover:bg-slate-50')}
                        >
                          <PrinterIcon className="h-4 w-4" />
                          {printingAll ? 'Printing…' : asking ? `Print ${labels.length} labels? Click again` : 'Print all labels'}
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => refill(shown, true)}
                      disabled={mineUnits > 0 || working || shown.id === refillNo}
                      title={mineUnits > 0 ? 'Pack or empty your box first' : `Loads Box ${shown.id} into your box to add or take out — packing keeps the number`}
                      className="flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUturnUpIcon className="h-4 w-4" />
                      Unpack
                    </button>
                    {/* Empty (rescan it, keep the number) and Delete (gone — the only thing that renumbers), each asking first. */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => { setMenuOpen((o) => !o); setConfirmStored(null); }}
                        aria-label="More box actions"
                        aria-expanded={menuOpen}
                        title="More"
                        className={ICON_BTN + 'border-slate-300 text-slate-500 hover:bg-slate-50'}
                      >
                        <EllipsisHorizontalIcon className="h-4 w-4" />
                      </button>
                      {menuOpen && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => { setMenuOpen(false); setConfirmStored(null); refocus(); }} />
                          <div className="absolute right-0 z-20 mt-1 w-72 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
                            <button type="button" onClick={() => refill(shown, false)} disabled={mineUnits > 0 || working || shown.id === refillNo}
                              title={mineUnits > 0 ? 'Pack or empty your box first' : undefined}
                              className={MENU_ITEM + (confirmStored === 'empty' ? 'bg-amber-50 text-amber-800' : 'text-slate-700')}>
                              <ArchiveBoxXMarkIcon className="h-4 w-4 shrink-0 text-slate-400" />
                              {confirmStored === 'empty' ? `Empty Box ${shown.id} to rescan it? Click again` : 'Empty box — rescan, keeps its number'}
                            </button>
                            <button type="button" onClick={() => deleteStored(shown)} disabled={working}
                              className={MENU_ITEM + (confirmStored === 'delete' ? 'bg-red-50 text-red-700' : 'text-slate-700')}>
                              <TrashIcon className="h-4 w-4 shrink-0 text-slate-400" />
                              {confirmStored === 'delete'
                                ? `Delete Box ${shown.id}? Click again` + (boxes.some((x) => x.id > shown.id) ? ' (later boxes move down one)' : '')
                                : 'Delete box'}
                            </button>
                            <button type="button" onClick={() => markArrived(shown)} disabled={working}
                              title="For shoes boxed without a Goods In scan — marks them arrived in Order Status, nothing else"
                              className={MENU_ITEM + (confirmStored === 'arrived' ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700')}>
                              <ClipboardDocumentCheckIcon className="h-4 w-4 shrink-0 text-slate-400" />
                              {confirmStored === 'arrived' ? `Mark Box ${shown.id} arrived? Click again` : 'Mark arrived in Order Status'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
            {!onMine && mineUnits > 0 && (
              <p className="mb-2 text-xs text-slate-500">To change this box, pack or empty your box first — then Unpack loads it into yours.</p>
            )}
            {boxError && <div className="mb-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{boxError}</div>}
            {boxNotice && <div className="mb-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{boxNotice}</div>}
            <input
              ref={scanRef}
              autoFocus
              value={scan}
              onChange={(e) => setScan(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onScan(); } }}
              placeholder="Scan a shoe into your box"
              aria-label="Scan into your box"
              aria-invalid={scanError ? true : undefined}
              className={'h-12 w-full rounded-md border px-4 font-mono text-lg uppercase text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:text-base placeholder:text-slate-400 focus:outline-none focus:ring-2 '
                + (scanError ? 'border-red-500 bg-red-50 focus:ring-red-500' : 'border-slate-300 focus:ring-brand-500')}
            />
            {/* Always mounted (a live region must exist before its message arrives), but takes no space until there is one. */}
            <div className={scanError || lastScan ? 'mt-1.5 text-sm' : ''} role="status" aria-live="assertive">
              {scanError ? (
                <div className="rounded-md border border-red-300 bg-red-100 px-3 py-2 font-medium text-red-800">
                  <span className="font-mono">{scanError.scan}</span>: {scanError.message}
                  {scanError.title && <div className="text-xs font-normal text-red-700">{scanError.title}</div>}
                </div>
              ) : lastScan && (
                <span className="text-emerald-700">
                  Added <span className="font-mono">{lastScan.code}</span> to your box
                  {lastScan.printed && ' · label printed'}
                </span>
              )}
            </div>
          </div>

          {/* PACKED — the number the box was just given (owner, 2026-10-16: "then tell them their box num"). JUST THE NUMBER, huge, so
              it gets written on the carton (owner, 2026-10-29: "get rid of the unneeded text"). Goes when closed, the next shoe goes in, or the
              screen is left; never survives a closed browser (owner, 2026-11-04 — lib/amzActiveBox.ts, lastPacked). */}
          {onMine && mine.lastPacked !== null && (
            <div role="status" aria-label={`Packed as Box ${mine.lastPacked}`}
              className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-emerald-50 px-4 py-3">
              <CheckCircleIcon className="h-14 w-14 text-emerald-600" />
              <span className="flex-1 text-9xl font-bold leading-none tabular-nums text-emerald-900">{mine.lastPacked}</span>
              <button type="button" onClick={() => { packedFor(user, '/goods-in'); router.push('/goods-in'); }}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <InboxArrowDownIcon className="h-4 w-4" />Back to Goods In
              </button>
              <button type="button" onClick={() => { dismissPacked(user); refocus(); }} aria-label="Close"
                className="rounded px-2 py-1 text-lg text-emerald-700 hover:bg-emerald-100">×</button>
            </div>
          )}

          {/* ROYAL MAIL — the last box: BOX PROCESSING while it runs and prints; then, only if a label failed or it stopped once
              booked, the tracking (sent to Amazon by the server) and Print labels. */}
          {/* BOX PROCESSING (owner, 2026-12-08): red and big from the press until the labels are printed (components/RoyalMailProcessing). */}
          {onMine && rmJob && rmClosed !== rmJob.key && (rmJob.state === 'running' || (rmPrinting && rmJob.result)) && (
            <RoyalMailProcessing units={rmJob.units} step={rmJob.state === 'running' ? rmJob.step : 'Printing the labels'} />
          )}
          {onMine && rmJob && rmClosed !== rmJob.key && rmJob.state !== 'running' && !(rmPrinting && rmJob.result) && rmJob.placed && (
            <div role="status" className={'flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-200 px-4 py-3 text-sm '
              + (rmJob.result ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-800')}>
              {!rmJob.result ? (
                  <span className="flex-1">
                    Royal Mail: {rmJob.message}
                    {rmJob.sellerCentral && <> <a href={rmJob.sellerCentral} target="_blank" rel="noreferrer" className="font-semibold underline">Open in Seller Central</a></>}
                  </span>
                ) : (
                  <>
                    <span className="flex-1">
                      <span className="font-semibold">Sent by Royal Mail: {rmJob.result.fba}{rmJob.result.warehouse ? ` to ${rmJob.result.warehouse}` : ''}</span>, {rmJob.result.units} units.
                      {rmJob.result.trackingNumber && <> Tracking <span className="select-all font-mono font-semibold">{rmJob.result.trackingNumber}</span>{rmJob.result.trackingSent ? ', sent to Amazon.' : ': NOT on Amazon yet.'}</>}
                      {rmJob.result.removedBox != null && <> Box {rmJob.result.removedBox} taken out of the shipment.</>}
                      {' '}<a href={rmJob.result.sellerCentral} target="_blank" rel="noreferrer" className="font-semibold underline">Open in Seller Central</a>
                      {rmJob.result.refillWarning && <span className="block font-semibold text-red-700">{rmJob.result.refillWarning}</span>}
                    </span>
                    <button type="button" disabled={rmPrinting} onClick={() => rmJob.result && printLabels(rmJob.result.planId)}
                      className="flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
                      <PrinterIcon className="h-4 w-4" />{rmPrinting ? 'Getting labels…' : 'Print labels'}
                    </button>
                    <button type="button" disabled={rmPrinting || rmSaving} onClick={() => rmJob.result && downloadRmLabels(rmJob.result.planId)}
                      className="flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40">
                      <ArrowDownTrayIcon className="h-4 w-4" />{rmSaving ? 'Getting labels…' : 'Download labels'}
                    </button>
                  </>
                )}
              <button type="button" onClick={() => { setRmClosed(rmJob.key); setRmMsg(null); refocus(); }} aria-label="Close"
                className="rounded px-2 py-1 text-lg hover:bg-white/60">×</button>
              {rmMsg?.ok && <div className="w-full">{rmMsg.ok}</div>}
              {(rmMsg?.error || (rmJob.result?.labelError && !rmPrinting)) && (
                <div className="w-full font-semibold text-red-700">{rmMsg?.error || rmJob.result?.labelError}</div>
              )}
            </div>
          )}

          {onMine && sizeOpen && (
            <SizeDialog
              initial={mine.dims}
              packLabel={sizeOpen === 'royalmail' ? 'Send by Royal Mail' : refillNo !== null ? `Pack as Box ${refillNo}` : 'Pack box'}
              canPack={sizeOpen === 'royalmail' ? canRoyalMail : canPack}
              note={sizeOpen === 'royalmail' ? royalMailNote(refillNo) : undefined}
              onPack={(d) => void (sizeOpen === 'royalmail' ? royalMail(d) : pack(d))}
              onClose={() => { setSizeOpen(null); refocus(); }}
            />
          )}

          {lines.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-400">
              {onMine ? 'Nothing in your box yet — scan a shoe to start.' : `Nothing in Box ${shown.id}.`}
            </div>
          ) : (
            // CONTENTS: ONE LINE PER SHOE (owner, 2026-10-19 — see FIND IT IN 3 SECONDS), newest scan at the top: groupid, the title
            // beside it, the size big. A good scan's line is the top one and flashes green — re-keyed by the scan's number so a repeat
            // scan of the same shoe replays it.
            <table className="w-full table-fixed">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-4 py-2 font-medium">Shoe</th>
                  <th className="w-20 px-4 py-2 text-center font-medium">Size</th>
                  <th className="w-20 px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {unitRows(lines).map((l, i) => {
                  const justScanned = onMine && i === 0 && lastScan?.code === l.code;
                  return (
                  <tr key={justScanned ? `${i}#${lastScan?.n}` : i}
                    className={'border-b border-slate-100 last:border-0 ' + (lineMatches(l) ? 'bg-amber-50' : justScanned ? 'animate-scan-flash' : '')}>
                    <td className="px-4 py-2" title={l.title ? `${l.code} — ${l.title}` : l.code}>
                      {/* Led by the groupid (owner, 2026-10-16) — the packer reads the style off the box, the title is the reminder, on the
                          same line and cut short rather than wrapped under it. */}
                      <div className="truncate">
                        <span className="font-semibold text-slate-900">{l.groupid || l.code}</span>
                        {l.title && <span className="ml-2 text-sm text-slate-500">{l.title}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-center text-xl font-bold tabular-nums text-slate-900">{sizeOf(l.code)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      {l.fnsku && (
                        <button
                          type="button"
                          onClick={(e) => (e.shiftKey ? printFnskuTestStrip(l.fnsku!, l.code, refocus) : printLabel(l.fnsku!, l.code))}
                          aria-label={`Print a label for ${l.code}`}
                          title={`Print one ${l.fnsku} label`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <PrinterIcon className="h-4 w-4" />
                        </button>
                      )}
                      {onMine && <button
                        type="button"
                        onClick={() => takeOne(l.code)}
                        aria-label={`Take one ${l.code} out`}
                        title="Take this one out"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <MinusIcon className="h-4 w-4" />
                      </button>}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
