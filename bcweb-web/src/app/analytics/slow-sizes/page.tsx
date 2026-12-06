'use client';
/*
=======================================================================================================================================
Page: /analytics/slow-sizes  (RANGE on screen — the route and the code keep "slow-sizes"; reached from Daily's Range figure)
=======================================================================================================================================
Purpose: THE STOCK LADDER (owner, 2026-11-15 — "adapt Range" rather than build a second screen; design docs/stock-ladder.md, the chart
         is the PDF in the owner's Downloads). Every SKU we hold on exactly ONE of five steps, left to right like the chart:
           STEP 1 Arrived · STEP 2 Sold 90 · STEP 3 Unsold 90 · STEP 4 Unsold 180 · STEP 5 Clearance
         and OVERSTOCKED hanging under step 2 — a LABEL, not a step: its SKUs are inside the steps' counts (any step since the 2026-12-06
         rule — the pairs of a delivery that won't be gone 90 days after it came in), so the five still add up to the total. Rules: bcweb-server/utils/stockLadder.js (THE copy) — this page only draws GET /analytics-stock-ladder.
         OVERSTOCK RETIRED (2026-12-06): the tag is hidden (lib/features.ts → OVERSTOCK_UI) and was taken out of the chart picture
         (public/stock-ladder.svg — owner, same day, "take it off"; git history has it). STEP 1 = THE NEW RULE exactly (owner: "NEW
         wins" — utils/newSince.js, read stockLadder's header).

THE LAYOUT, top to bottom: the total (SKUs held, units under it), then the five step boxes with arrows between them (each: STEP n, its
         name, its rule in a few words, its % of every SKU held as the big number, then SKUs · units), Overstocked under step 2 with
         THE OVERSTOCK HEADLINE % (lib/stockLadder → overstockPct, the same as Daily's), its SKUs and the pairs over (hidden while
         Overstock is retired). The five % add up to 100% (each rounded on its own, so a day can read 99 or 101).

A PLAIN VISUAL REPORT (owner, 2026-12-06: "Its just a visual report … remove the links and tag"): the boxes open nothing and the
         New Additions tag under step 1 is gone (its % is Daily's Sell-through) — EXCEPT step 5, which opens the Clearance screen
         (owner, same day: "Allow a click on clearance … Why not, while its there"; ?from=range so its Back returns here). Clearance
         also has its own menu tile. No box is highlighted (owner: "dont highlight the 90 days" — step 2's green shade is gone).
         Was (2026-11-15): each box opened its step list or price cards (/analytics/slow-sizes/step — still there, unlinked; git
         history has the links). Daily's In stock figure (New Additions tile) opens here — this screen's total.

THE LOOK follows the chart the owner approved: plain white boxes, STEP n as its own small line so the numbers don't read as quantities
         (owner: "it looks like they are QTYs"), all five alike (step 2's green shade removed 2026-12-06), Overstocked a small solid amber tag (colour
         as a mark, not a band — the owner's rule for working screens). No tooltips (owner, 2026-11-06: "complicating my mind").

READ-ONLY.
=======================================================================================================================================
*/

import { Fragment, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronRightIcon, ChevronDownIcon, MapIcon } from '@heroicons/react/20/solid';
import { useSearchParams } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { useApiQuery } from '@/lib/useApiQuery';
import { getStockLadder } from '@/lib/api';
import { CLEARANCE_HREF, LIST_TEXT, overstockPct } from '@/lib/stockLadder';
import { OVERSTOCK_UI } from '@/lib/features';

const n = (v: number) => v.toLocaleString('en-GB');


export default function RangePage() {
  return (
    <Suspense fallback={null}>
      <StockLadderFront />
    </Suspense>
  );
}

function StockLadderFront() {
  const sp = useSearchParams();
  // ← Back: ?from= when another screen sent us here (same-site paths only), else the dashboard.
  const raw = sp.get('from');
  const from = raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : null;
  const back = from ? sp.get('back') || 'Back' : null;

  const q = useApiQuery('analytics-stock-ladder', () => getStockLadder());
  // THE LADDER PICTURE (owner, 2026-11-15: "a small image of the step ladder … clicking it makes it bigger"): the agreed chart
  // (public/stock-ladder.svg, the same drawing as the PDF) behind a small button; a click opens it full size, Esc or a click closes it.
  const [bigChart, setBigChart] = useState(false);
  useEffect(() => {
    if (!bigChart) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setBigChart(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bigChart]);
  const d = q.data;
  const pctOf = (v: number) => (d && d.held.skus > 0 ? Math.round((v / d.held.skus) * 100) : 0);

  return (
    <AppShell backHref={from ?? '/dashboard'} backLabel={back ?? 'Dashboard'}>
      {/* BACK IN USE (owner, 2026-12-06, the same day it was marked decommissioned): Daily's In stock figure (New Additions tile) opens
          here — this screen's total, the same request. The "decommissioned" line is gone. */}
      {q.error && <div className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{q.error.message}</div>}
      {!d && !q.error && <p className="text-sm text-slate-400">Loading…</p>}
      {d && (
        <section className="rounded-lg border border-slate-200 bg-white px-5 py-6">
          {/* THE TOTAL — what the five steps add up to. */}
          <div className="text-center">
            <span className="text-5xl font-semibold text-slate-900">{n(d.held.skus)}</span>
            <span className="ml-2 text-lg text-slate-500">SKUs</span>
            <div className="mt-1 text-sm tabular-nums text-slate-600">{n(d.held.units)} in stock</div>
          </div>

          {/* THE FIVE STEPS — one row on a wide screen with arrows between (the chart's direction of travel), stacked on a phone. */}
          <div className="mt-8 flex flex-col items-stretch gap-2 lg:flex-row lg:items-start">
            {d.steps.map((s, i) => {
              const t = LIST_TEXT[s.key];   // each step's name and its rule in a few words — the chart's wording
              const sweet = s.key === 'sold';
              return (
                <Fragment key={s.key}>
                  {i > 0 && (
                    <div className="flex items-center justify-center text-slate-300 lg:mt-[4.5rem]" aria-hidden>
                      <ChevronRightIcon className="hidden h-6 w-6 lg:block" />
                      <ChevronDownIcon className="h-6 w-6 lg:hidden" />
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col items-center">
                    {(() => {
                      const body = (
                        <>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Step {s.step}</div>
                          <div className="mt-0.5 text-base font-semibold text-slate-900">{t.name}</div>
                          <div className="text-xs text-slate-500">{t.rule}</div>
                          <div className="mt-3 text-4xl font-semibold text-slate-900">{pctOf(s.skus)}%</div>
                          <div className="mt-1 text-sm tabular-nums text-slate-600">
                            <span className="font-semibold text-slate-900">{n(s.skus)}</span> SKU{s.skus === 1 ? '' : 's'}
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span className="font-semibold text-slate-900">{n(s.units)}</span> in stock
                          </div>
                        </>
                      );
                      const box = 'block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-4 text-center';
                      // CLEARANCE — the one box that opens a screen (header).
                      return s.key === 'clearance'
                        ? <Link href={`${CLEARANCE_HREF}?from=range`} title="Open the Clearance screen"
                            className={box + ' transition hover:border-slate-400 hover:bg-slate-50'}>{body}</Link>
                        : <div className={box}>{body}</div>;
                    })()}
                    {/* OVERSTOCKED — hangs off step 2 like the chart's tag: a label, not a sixth step (its SKUs sit on any step).
                        RETIRED 2026-12-06 (lib/features.ts → OVERSTOCK_UI). */}
                    {sweet && OVERSTOCK_UI && (
                      <>
                        <div className="h-3 w-0.5 bg-amber-400" aria-hidden />
                        <div className="rounded-full border-2 border-amber-400 bg-amber-400 px-4 py-1.5 text-center text-slate-900">
                          <div className="text-sm font-semibold">Overstocked{overstockPct(d.overstocked) !== null ? ` ${overstockPct(d.overstocked)}%` : ''}</div>
                          <div className="text-xs tabular-nums">
                            <span className="font-semibold">{n(d.overstocked.skus)}</span> SKU{d.overstocked.skus === 1 ? '' : 's'}
                            <span className="mx-1">·</span>
                            <span className="font-semibold">{n(d.overstocked.over)}</span> pairs over
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>
          {/* THE LADDER PICTURE — a small button on its own line under the steps, right-aligned (owner, 2026-12-06: it overlapped the
              Clearance box when it sat in the corner; 2026-11-15: a thumbnail top right sat on Step 5 and was too small to read). */}
          <div className="mt-6 flex justify-center lg:justify-end">
            <button type="button" onClick={() => setBigChart(true)}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
              <MapIcon className="h-4 w-4 text-slate-500" aria-hidden />
              How the steps work
            </button>
          </div>
        </section>
      )}
      {bigChart && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setBigChart(false)}>
          <div role="dialog" aria-modal="true" aria-label="The stock ladder" className="w-full max-w-5xl rounded-xl bg-white p-3 shadow-xl">
            <Image src="/stock-ladder.svg" alt="The stock ladder: five steps" width={760} height={392} unoptimized
              className="h-auto w-full" />
          </div>
        </div>
      )}
    </AppShell>
  );
}
