'use client';
/*
=======================================================================================================================================
Component: AmzSupplierBar — Amazon Order's SUPPLIER bar (owner, 2026-12-04)
=======================================================================================================================================
"I want to be able to focus on suppliers. We might order based on a supplier mindset so what I need is a simple way to choose a
supplier and know if it has already been ordered recently. All searches and filters will be based on that supplier unless the list
is set to All."

WHERE IT SITS: the top band of the sticky control panel, above search. The supplier is the FRAME of the sitting, not one filter among
the others, so it reads like a heading (bigger, plain text, no box) rather than another bordered control in rows 1–3 — and, being in
the sticky panel, the name stays on screen however far down the list you are. It replaced the yellow "There are Amazon orders already
in Order Status" banner: the bar carries the same warning on one line, so the panel lost a band rather than gaining one.

BESIDE THE NAME — ONLY THE OPEN ORDERS (owner, 2026-12-04 — "Lets not have the recent ordered at the top but ensure we know there are
open orders in order status with the link"): "● In Order Status: 12 on order · 3 waiting to be placed  Open ↗", for the chosen
supplier, or for all of them on All. Nothing when nothing is open. The amber dot is the "already coming, don't double it" signal the
banner carried; Order Status opens in a NEW TAB, as the banner's link did, because the basket here is an unsaved scratchpad. A first
cut also printed Last ordered / Shop order / an "Ordered lately" list here — taken out the same day; when it was last ordered lives in
the picker.

STOCK CHECKED (owner, 2026-12-11): for a supplier whose stock BCWEB loads, a grey line after the open orders says how fresh it is —
Can't get on its sizes is only as good as the last load. Strive: "Stock checked today 16:48", or "Stock checked 3d ago" in amber once
it isn't today (its website is read on request, just before ordering — the cue to ask for a check). Rieker: "Stock list 9 Dec (2d)",
the date printed on the PDF. Nothing for a supplier without a list. Lunar (GRS's website, 2026-12-11) reads like Strive.

THE PICKER: one button opens a short list (10-ish suppliers), each row with what you'd want before choosing it — SKUs on Amazon, units
sold in 30 days (the sort), last ordered AS DAYS AGO, "3d" (owner: "replace the actual date with days last ordered", then "3d"), open lines, and what
the basket already holds for it. Type to narrow, ↑/↓ and Enter to choose, Esc to close. It carries data-list-cursor="off" so the
table's own arrow keys stay out of it (lib/useListCursor.ts).
=======================================================================================================================================
*/

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDownIcon, XMarkIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import type { AmazonSupplierOrders, AmazonSupplierStockCheck } from '@/lib/api';

export interface SupplierChoice {
  supplier: string;
  skus: number;          // listed on Amazon (the screen's AMZ view)
  sold30: number;        // Amazon units, 30 days, net
  basketUnits: number;   // Order + Pick boxes holding a number for this supplier's sizes
  orders: AmazonSupplierOrders | null;
}

export interface SupplierTotals {
  skus: number; sold30: number; basketUnits: number;
  toPlace: number; toPlaceOldestDays: number | null; onOrder: number;
}

// Last ordered, as days ago: "0d" is today (owner, 2026-12-04 — "3d instead of 3 days ago").
function ago(days: number | null): string {
  return days === null ? '' : `${Math.max(0, days)}d`;
}
// A waiting line this old turns its words amber (the same 3 days the old "waiting to be placed" chip used).
const STALE_DAYS = 3;

// "9 Dec" from YYYY-MM-DD, read as a calendar day (no time zone shift).
function dayMonth(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** After the open orders: how fresh the supplier's stock list is (see the header). */
function StockChecked({ check }: { check: AmazonSupplierStockCheck }) {
  if (check.kind === 'site') {
    const stale = check.days > 0;
    return (
      <span
        title={`The supplier's website, read on request — ask Claude to check ${check.supplier} stock. Can't get on its sizes follows it.`}
        className={'whitespace-nowrap ' + (stale ? 'font-medium text-amber-700' : 'text-slate-500')}
      >
        Stock checked {stale ? `${check.days}d ago` : `today${check.time ? ` ${check.time}` : ''}`}
      </span>
    );
  }
  return (
    <span
      title="The date on the supplier's stock list PDF — load a newer one on Products & stock. Can't get on its sizes follows it."
      className="whitespace-nowrap text-slate-500"
    >
      Stock list {dayMonth(check.list_date)} ({ago(check.days)})
    </span>
  );
}

/** Beside the name: "● In Order Status: 12 on order · 3 waiting to be placed (oldest 9d)  Open ↗". Nothing when nothing is open. */
function OpenLines({ toPlace, oldest, onOrder }: { toPlace: number; oldest: number | null; onOrder: number }) {
  if (toPlace + onOrder === 0) return null;
  const stale = toPlace > 0 && oldest !== null && oldest >= STALE_DAYS;
  return (
    <a
      href={toPlace > 0 ? '/order-status?stage=place' : '/order-status'}
      target="_blank"
      rel="noopener noreferrer"
      title="Open Order Status (new tab)"
      className="group inline-flex items-center gap-1.5 whitespace-nowrap text-slate-600"
    >
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
      <span className="text-slate-400">In Order Status:</span>
      {onOrder > 0 && <span>{onOrder} on order</span>}
      {onOrder > 0 && toPlace > 0 && <span className="text-slate-300">·</span>}
      {toPlace > 0 && (
        <span className={stale ? 'font-medium text-amber-700' : ''}>
          {toPlace} waiting to be placed{stale && ` (oldest ${oldest}d)`}
        </span>
      )}
      <span className="ml-1 font-medium text-slate-700 underline underline-offset-2 group-hover:text-slate-900">
        Open Order Status <span aria-hidden>&#8599;</span>
      </span>
    </a>
  );
}

export default function AmzSupplierBar({
  choices, value, onChange, totals, stockCheck = null,
}: {
  choices: SupplierChoice[];
  stockCheck?: AmazonSupplierStockCheck | null;   // the chosen supplier's list freshness, if it has one
  value: string | null;            // null = All suppliers
  onChange: (supplier: string | null) => void;
  totals: SupplierTotals;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const chosen = value ? choices.find((c) => c.supplier === value) ?? null : null;

  // The picker's list: "All suppliers" first, then the suppliers matching what's typed (already sorted by the caller).
  const listed = useMemo(() => {
    const t = typed.trim().toLowerCase();
    const sups = t ? choices.filter((c) => c.supplier.toLowerCase().includes(t)) : choices;
    return t ? sups : [null, ...sups];
  }, [choices, typed]);

  // Close on a click anywhere outside the picker.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  function openPicker() {
    setTyped('');
    // Start the highlight on the current choice, so Enter straight away changes nothing.
    setActive(value ? Math.max(0, choices.findIndex((c) => c.supplier === value) + 1) : 0);
    setOpen(true);
  }
  function choose(c: SupplierChoice | null) {
    setOpen(false);
    onChange(c ? c.supplier : null);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, listed.length - 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (listed.length > 0) choose(listed[Math.min(active, listed.length - 1)]);
    }
  }

  const o = chosen?.orders ?? null;

  return (
    <div className="flex min-h-[2.25rem] flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 pb-2 text-sm">
      {/* THE NAME + PICKER */}
      <div ref={boxRef} className="relative flex items-center gap-1" data-list-cursor={open ? 'off' : undefined}>
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Supplier</span>
        <button
          type="button"
          onClick={() => (open ? setOpen(false) : openPicker())}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-base font-semibold text-slate-900 hover:bg-slate-100"
        >
          {chosen ? chosen.supplier : value ?? 'All suppliers'}
          <ChevronDownIcon className="h-4 w-4 text-slate-500" />
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            title="Back to all suppliers"
            aria-label="Back to all suppliers"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}

        {open && (
          <div className="absolute left-0 top-full z-40 mt-1 w-[36rem] rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
            <div className="relative mb-2">
              <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                autoFocus
                value={typed}
                onChange={(e) => { setTyped(e.target.value); setActive(0); }}
                onKeyDown={onKey}
                placeholder="Type a supplier, Enter to choose"
                className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <table className="w-full text-sm" role="listbox">
              <thead className="text-left text-[11px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-2 py-1 font-medium">Supplier</th>
                  <th className="px-2 py-1 text-right font-medium">SKUs</th>
                  <th className="px-2 py-1 text-right font-medium">Sold 30d</th>
                  <th className="px-2 py-1 font-medium">Last ordered</th>
                  <th className="px-2 py-1 text-right font-medium">Open</th>
                  <th className="px-2 py-1 text-right font-medium">In basket</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((c, i) => {
                  const isOn = c ? c.supplier === value : value === null;
                  const ord = c?.orders ?? null;
                  const openUnits = c ? (ord ? ord.to_place + ord.on_order : 0) : totals.toPlace + totals.onOrder;
                  return (
                    <tr
                      key={c ? c.supplier : '__all'}
                      role="option"
                      aria-selected={isOn}
                      onMouseEnter={() => setActive(i)}
                      onMouseDown={(e) => { e.preventDefault(); choose(c); }}
                      className={'cursor-pointer ' + (i === active ? 'bg-slate-100' : '')}
                    >
                      <td className={'rounded-l px-2 py-1.5 ' + (isOn ? 'font-semibold text-slate-900' : 'text-slate-700')}>
                        {c ? c.supplier : 'All suppliers'}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{c ? c.skus : totals.skus}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{c ? c.sold30 : totals.sold30}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-slate-600">
                        {c
                          ? (ord?.last_placed
                            ? ago(ord.last_days)
                            : <span className="text-slate-300">none on record</span>)
                          : ''}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {openUnits > 0
                          ? <span className="inline-flex items-center gap-1 text-slate-700"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />{openUnits}</span>
                          : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="rounded-r px-2 py-1.5 text-right tabular-nums">
                        {(c ? c.basketUnits : totals.basketUnits) > 0
                          ? <span className="text-slate-700">{c ? c.basketUnits : totals.basketUnits}</span>
                          : <span className="text-slate-300">—</span>}
                      </td>
                    </tr>
                  );
                })}
                {listed.length === 0 && (
                  <tr><td colSpan={6} className="px-2 py-2 text-slate-400">No supplier matches “{typed}”.</td></tr>
                )}
              </tbody>
            </table>
            <p className="mt-1.5 px-2 text-[11px] text-slate-400">
              Open = Amazon units waiting to be placed or on order. Last ordered = the last Amazon order placed (records start 2 Nov 2026).
            </p>
          </div>
        )}
      </div>

      {/* BESIDE THE NAME — only the open orders, with the link (see the header). */}
      {value
        ? (o && <OpenLines toPlace={o.to_place} oldest={o.to_place_oldest_days} onOrder={o.on_order} />)
        : <OpenLines toPlace={totals.toPlace} oldest={totals.toPlaceOldestDays} onOrder={totals.onOrder} />}
      {value && stockCheck && <StockChecked check={stockCheck} />}
    </div>
  );
}
