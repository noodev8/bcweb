'use client';
/*
=======================================================================================================================================
Page: /pricing/vs-amazon  (Shopify vs Amazon — rebuilt 2026-12-09, owner)
=======================================================================================================================================
Purpose: Find the styles where Shopify and Amazon DIFFER and match one side to the other with one press. The owner no longer minds
         which is dearer (the old "Shopify never under Amazon" screen was dropped the same day). Every rule is server-side in
         utils/shopifyAmazonMatch.js (THE copy); this page only shows it:
           - the Amazon figure is the DEAREST size in stock at Amazon, compared to the penny with the Shopify style price —
             Shopify higher / lower / same;
           - "Set Shopify to £X" = the style price becomes Amazon's dearest in-stock size;
           - "Set Amazon to £Y" = every Amazon size, in stock or not, gets the Shopify price — offered ONLY when Amazon has one price across its
             in-stock sizes (otherwise it would flatten what the Amazon cards set size by size). HIDDEN since 2026-12-09 behind
             lib/features.ts → VS_AMAZON_SET_AMAZON: Amazon is priced on its cards, this screen lines Shopify up with them.
         No review date, no confirm: the button says what it writes. Shopify is live at once; Amazon is sent straight away.

Opens on Different (higher + lower); busiest Amazon sellers first (30 days), headers re-sort. A matched row stays on screen with what
was done until Reset, so it doesn't vanish from under the press. SET ALL (owner, 2026-12-15): "Set Shopify to Amazon on all N" presses
Set Shopify on every row on screen that still differs — after the search and the cuts, in the view shown — one style at a time through
the same route, each row getting its own outcome line. The cut is how a style is kept out of it. CUT (✕, owner 2026-12-09): a soft hide off this view only — nothing is
written, the counts drop it, and Reset is the only way back (the same plain hide as Inventory / Amazon Order).

Search: the Inventory Contains / Does not contain rule — plain substrings, stacked steps, ANDed — over title, groupid, segment, codes
        and supplier. If the haystack rule in inventory/page.tsx changes, change it here too.
=======================================================================================================================================
*/

import { Suspense, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowPathIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import AppShell from '@/components/AppShell';
import PricingCrumb from '@/components/PricingCrumb';
import { SortableTh, useTableSort } from '@/components/SortableTh';
import { useAuth } from '@/contexts/AuthContext';
import { getVsAmazon, matchVsAmazon, VsAmazonCompare, VsAmazonMatchData, VsAmazonRow } from '@/lib/api';
import { VS_AMAZON_SET_AMAZON } from '@/lib/features';
import { useApiQuery } from '@/lib/useApiQuery';

const NO_ROWS: VsAmazonRow[] = [];
const SELF_URL = '/pricing/vs-amazon';

type View = 'different' | VsAmazonCompare;
const VIEWS: { key: View; label: string }[] = [
  { key: 'different', label: 'Different' },
  { key: 'higher', label: 'Price Shopify down' },
  { key: 'lower', label: 'Price Shopify up' },
  { key: 'same', label: 'Same' },
];
const inView = (r: VsAmazonRow, v: View) => (v === 'different' ? r.compare === 'higher' || r.compare === 'lower' : r.compare === v);


interface Step { op: 'has' | 'not'; term: string }

// Same haystack as Inventory (inventory/page.tsx → haystack): title, groupid, segment, codes, supplier — lowercased once per row.
function haystack(r: VsAmazonRow): string {
  return `${r.title || ''} ${r.groupid} ${r.segment || ''} ${r.codes || ''} ${r.supplier || ''}`.toLowerCase();
}

const money = (v: number | null) => (v === null ? '—' : `£${v.toFixed(2)}`);
const cents = (v: number) => Math.round(v * 100);

// "Shopify £3.20 higher" — the difference in pounds, in words, no sign.
function diffText(r: VsAmazonRow): string {
  if (r.compare === null || r.shopify_price === null || r.amazon_top === null) return '—';
  if (r.compare === 'same') return 'Same';
  const d = Math.abs(cents(r.shopify_price) - cents(r.amazon_top)) / 100;
  return `Shopify £${d.toFixed(2)} ${r.compare}`;
}

const WARN_TEXT: Record<string, string> = { BELOW_COST: 'below cost', BELOW_FLOOR: 'below break-even', ABOVE_RRP: 'above RRP' };

// One line saying what the press did — and anything that didn't go through.
function outcomeText(d: VsAmazonMatchData): { ok: boolean; text: string } {
  const warn = d.warnings.map((w) => WARN_TEXT[w] || w);
  const flags = warn.length ? ` (${warn.join(', ')})` : '';
  if (d.side === 'shopify') {
    if (d.shopify && !d.shopify.pushed) return { ok: false, text: `Shopify saved at ${money(d.price)}${flags} but not sent to the shop — ${d.shopify.message || 'press again'}` };
    return { ok: true, text: `Shopify set to ${money(d.price)}${flags}` };
  }
  const a = d.amazon;
  if (a && a.skipped) return { ok: false, text: `Amazon saved at ${money(d.price)}${flags} — ${a.skipped}` };
  if (a && a.failed.length) {
    return { ok: false, text: `Amazon set to ${money(d.price)}${flags}; not taken by Amazon: ${a.failed.map((f) => `${f.size} (${f.message})`).join(' · ')} — Send to Amazon tries again` };
  }
  return { ok: true, text: `Amazon set to ${money(d.price)}${flags}` };
}

export default function VsAmazonPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-400">Loading…</div>}>
      <VsAmazonContent />
    </Suspense>
  );
}

function VsAmazonContent() {
  const { logout } = useAuth();
  const { data, error: loadError, isLoading, busy, refresh } = useApiQuery(['vs-amazon'], () => getVsAmazon());
  const all = data ?? NO_ROWS;

  // --- search: stacked Contains / Does not contain steps ---
  const [contains, setContains] = useState('');
  const [notContains, setNotContains] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const containsRef = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<View>('different');

  // Presses: the row's outcome line, and the rows pressed this visit — kept on screen whatever the view, until Reset.
  const [rowMsg, setRowMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [cut, setCut] = useState<Set<string>>(new Set());

  function onFind(e: React.SyntheticEvent) {
    e.preventDefault();
    const next = [...steps];
    if (contains.trim()) next.push({ op: 'has', term: contains.trim() });
    if (notContains.trim()) next.push({ op: 'not', term: notContains.trim() });
    setSteps(next);
    setContains(''); setNotContains('');
    containsRef.current?.focus();
  }

  function onReset() {
    setSteps([]); setContains(''); setNotContains(''); setView('different'); setRowMsg({}); setCut(new Set());
    containsRef.current?.focus();
    void refresh();
  }

  const indexed = useMemo(() => all.map((row) => ({ row, hay: haystack(row) })), [all]);
  const searched = useMemo(() => {
    let out = cut.size ? indexed.filter((x) => !cut.has(x.row.groupid)) : indexed;
    for (const s of steps) {
      const t = s.term.toLowerCase();
      out = s.op === 'has' ? out.filter((x) => x.hay.includes(t)) : out.filter((x) => !x.hay.includes(t));
    }
    // Default order: busiest Amazon sellers first (30 days), then by groupid.
    return out.map((x) => x.row).sort((a, b) => b.amz_30d - a.amz_30d || a.groupid.localeCompare(b.groupid));
  }, [indexed, steps, cut]);

  const counts = useMemo(() => {
    const c: Record<View, number> = { different: 0, higher: 0, lower: 0, same: 0 };
    for (const r of searched) for (const v of VIEWS) if (inView(r, v.key)) c[v.key]++;
    return c;
  }, [searched]);
  const shown = useMemo(() => searched.filter((r) => inView(r, view) || rowMsg[r.groupid]), [searched, view, rowMsg]);

  const { sorted, sort, onSort } = useTableSort(shown, {
    style: (r) => r.groupid,
    shopify: (r) => r.shopify_price,
    amazon: (r) => r.amazon_top,
    diff: (r) => (r.shopify_price === null || r.amazon_top === null ? null : r.shopify_price - r.amazon_top),
    amz: (r) => r.amz_30d,
  });

  // One press on one row; false = logged out, stop. The re-read is left to the caller so Set all re-reads once at the end.
  async function matchOne(r: VsAmazonRow, side: 'shopify' | 'amazon'): Promise<boolean> {
    setBusyRow(r.groupid);
    const res = await matchVsAmazon(r.groupid, side);
    setBusyRow(null);
    if (res.return_code === 'UNAUTHORIZED') { logout(); return false; }
    const msg = res.success && res.data ? outcomeText(res.data) : { ok: false, text: res.error || 'Failed' };
    setRowMsg((m) => ({ ...m, [r.groupid]: msg }));
    return true;
  }

  async function onMatch(r: VsAmazonRow, side: 'shopify' | 'amazon') {
    if (await matchOne(r, side)) await refresh();
  }

  // Set all: every row on screen that still differs and hasn't been pressed this visit, in screen order, one at a time.
  const toSetAll = sorted.filter((r) => (r.compare === 'higher' || r.compare === 'lower') && r.amazon_top !== null && !rowMsg[r.groupid]);
  async function onSetAll() {
    const rows = toSetAll;
    if (!rows.length) return;
    setBulk({ done: 0, total: rows.length });
    for (let i = 0; i < rows.length; i++) {
      if (!(await matchOne(rows[i], 'shopify'))) break;
      setBulk({ done: i + 1, total: rows.length });
    }
    setBulk(null);
    await refresh();
  }

  return (
    <AppShell backHref="/pricing" backLabel="Shopify Pricing" crumb={<PricingCrumb name="Shopify vs Amazon" channel="shopify" />}>
      {/* Search — the Inventory / Amazon Order bar: Enter (or tabbing out of the form) applies, plain Reset. */}
      <form
        onSubmit={onFind}
        onBlur={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          if (!contains.trim() && !notContains.trim()) return;
          onFind(e);
        }}
        className="mb-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
      >
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Contains</label>
            <div className="relative">
              <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-2.5 h-5 w-5 text-slate-400" />
              <input
                ref={containsRef}
                value={contains}
                onChange={(e) => setContains(e.target.value.toUpperCase())}
                onKeyDown={(e) => { if (e.key === 'Enter') onFind(e); }}
                autoFocus
                placeholder="e.g. IVES"
                className="w-full rounded-md border border-slate-300 py-2 pl-10 pr-3 text-sm uppercase placeholder:normal-case focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Does not contain</label>
            <input
              value={notContains}
              onChange={(e) => setNotContains(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === 'Enter') onFind(e); }}
              placeholder="e.g. BLACK"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase placeholder:normal-case focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <button
            type="button"
            onClick={onReset}
            title="Clear the search and cuts, and re-read from the database"
            className="flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            <ArrowPathIcon className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            Reset
          </button>
        </div>
      </form>

      {steps.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          {steps.map((s, i) => (
            <span key={i} className={'inline-flex items-center gap-1 rounded-full px-2 py-0.5 ' + (s.op === 'has' ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600')}>
              {s.op === 'not' && '¬ '}{s.term}
              <button type="button" onClick={() => setSteps(steps.filter((_, j) => j !== i))} aria-label="Remove step"><XMarkIcon className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      )}

      {/* The four views — one at a time. */}
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            onClick={() => setView(v.key)}
            className={'rounded-full border px-3 py-1 font-medium ' + (view === v.key ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-slate-500')}
          >
            {v.label} · {counts[v.key]}
          </button>
        ))}
        {(toSetAll.length > 0 || bulk) && (
          <button
            type="button"
            disabled={!!bulk || busyRow !== null}
            onClick={onSetAll}
            title="Set Shopify to Amazon's price on every row shown below — cut (✕) the ones to leave alone first"
            className="whitespace-nowrap rounded-md bg-slate-800 px-3 py-1 text-xs font-medium text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {bulk ? `Setting ${bulk.done} of ${bulk.total}…` : `Set Shopify to Amazon on all ${toSetAll.length}`}
          </button>
        )}
        <span className="text-xs text-slate-400">Amazon = its dearest size in stock there. Shopify changes go live at once{VS_AMAZON_SET_AMAZON ? '; Amazon is sent straight away' : ''}.</span>
      </div>

      {isLoading && <p className="text-sm text-slate-400">Loading…</p>}
      {loadError && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{loadError.message}</div>}
      {!isLoading && !loadError && sorted.length === 0 && <p className="text-sm text-slate-400">Nothing here.</p>}

      {sorted.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <SortableTh label="Style" sortKey="style" sort={sort} onSort={onSort} firstDir="asc" />
                <th className="px-4 py-2 font-medium">Amazon sizes in stock</th>
                <SortableTh label="Shopify" sortKey="shopify" sort={sort} onSort={onSort} align="right" />
                <SortableTh label="Amazon" sortKey="amazon" sort={sort} onSort={onSort} align="right" title="Amazon's dearest size in stock there" />
                <SortableTh label="Difference" sortKey="diff" sort={sort} onSort={onSort} align="right" title="Shopify against Amazon, to the penny" />
                <SortableTh label="Sold 30d" sortKey="amz" sort={sort} onSort={onSort} align="right" title="Units sold in the last 30 days (sorts by Amazon)" />
                <th className="px-4 py-2 font-medium">Match</th>
                <th className="px-1 py-2"><span className="sr-only">Cut</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.map((r) => {
                const msg = rowMsg[r.groupid];
                const differs = r.compare === 'higher' || r.compare === 'lower';
                const working = busyRow === r.groupid;
                const locked = working || !!bulk;
                return (
                  <tr key={r.groupid} className="align-top hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <div className="w-44 min-w-0">
                        <Link href={`/pricing/style/${encodeURIComponent(r.groupid)}?from=${encodeURIComponent(SELF_URL)}`} className="break-all font-medium text-slate-800 hover:text-brand-700 hover:underline">
                          {r.groupid}
                        </Link>
                        {r.title && <div className="truncate text-xs text-slate-500" title={r.title}>{r.title}</div>}
                      </div>
                    </td>
                    {/* Each in-stock Amazon size and its price — green when it is the Shopify price. */}
                    <td className="px-4 py-2">
                      <div className="flex max-w-md flex-wrap gap-1.5 text-xs">
                        {r.sizes.map((s) => {
                          const same = r.shopify_price !== null && cents(s.price) === cents(r.shopify_price);
                          return (
                            <span key={s.code} title={`${s.live} in stock at Amazon`}
                              className={'rounded border px-1.5 py-0.5 tabular-nums ' + (same ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600')}>
                              <span className="font-medium">{s.size}</span> {money(s.price)}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums text-slate-800">{money(r.shopify_price)}</td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums text-slate-800">{money(r.amazon_top)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      {r.compare
                        ? <span className="text-xs text-slate-700">{diffText(r)}</span>
                        : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right text-xs text-slate-600">
                      <div>SHP <span className="font-medium text-slate-800">{r.shp_30d}</span></div>
                      <div>AMZ <span className="font-medium text-slate-800">{r.amz_30d}</span></div>
                    </td>
                    <td className="px-4 py-2">
                      {differs && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={locked || r.amazon_top === null}
                            onClick={() => onMatch(r, 'shopify')}
                            // Green = the press puts Shopify UP, red = DOWN (owner, 2026-12-09).
                            className={'whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300 '
                              + (r.compare === 'lower' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700')}
                          >
                            Set Shopify to {money(r.amazon_top)}
                          </button>
                          {/* Only when Amazon has one price — otherwise it would undo the Amazon cards' size-by-size prices. */}
                          {VS_AMAZON_SET_AMAZON && r.amazon_single && r.shopify_price !== null && (
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => onMatch(r, 'amazon')}
                              className="whitespace-nowrap rounded-md bg-amber-500 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                            >
                              Set Amazon to {money(r.shopify_price)}
                            </button>
                          )}
                        </div>
                      )}
                      {working && <div className="mt-1 text-xs text-slate-500">Working…</div>}
                      {msg && <div className={'mt-1 max-w-xs text-xs ' + (msg.ok ? 'text-emerald-700' : 'text-red-600')}>{msg.text}</div>}
                    </td>
                    <td className="px-1 py-2">
                      <button
                        type="button"
                        onClick={() => setCut((prev) => new Set(prev).add(r.groupid))}
                        title="Cut — hide from this view (Reset brings it back)"
                        className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600"
                      >
                        <XMarkIcon className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
