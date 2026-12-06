'use client';
/*
=======================================================================================================================================
Page: /analytics/overstock  (OVERSTOCK — Daily's Overstock figure, the list behind it)
=======================================================================================================================================
Purpose: SEE WHAT WE BOUGHT TOO MUCH OF, THEN MAYBE PRICE IT DOWN (owner, 2026-12-06: pressing Overstock opened two doors — Amazon
         price cards | Shopify price cards — and "I am … immediately confused. I know I shouldnt be, but if I am, an operator will be
         too. What is my intention in pressing overstock? To be aware of what I have bought too much of and possibly reprice
         downwards"). So the screen is the LIST first; the channel only comes up when a price is clicked.
         Data: GET /overstock-list (server routes/overstock-list.js) — every SKU carrying the Overstocked label, ANY brand, any channel.
         THE RULE is the Stock ladder's (server utils/stockLadder.js, docs/overstock/PLAN.md decisions 9–14): a size's LATEST Goods In
         delivery, judged on day 30–89, that won't be gone by day 90 — no sale since it (every pair of it we hold) or selling too slowly
         (the pairs left at day 90 at its pace, one may stay); never a new size not sold yet (that's New Additions).

THE LAYOUT (laid out like New Additions' By size, owner, same day: "yes lay it out like that"):
  - The title and ONE summary line: Overstock % (THE HEADLINE — Daily's figure: pairs over ÷ pairs held now in the sizes being judged)
    · Pairs over · Sizes. Nothing per channel, no "due" (review dates play no part here — decision 11), no tally.
  - ONE ROW PER SIZE, full width: Size (picture, code, name) · Came in (days since its latest delivery) · Bought (that delivery's
    pairs) · Sold since (net, any channel) · Holding (every pair we own — hover: here · at Amazon) · OVER (the pairs too many, bold) ·
    Why (No sale since | Selling too slowly — a small grey tag) · Shopify (the style's price) · Amazon (the size's price).
    Opens MOST PAIRS OVER first; every column sorts (a third click goes back).
  - PRICING = CLICK A PRICE. Shopify → the Shopify OVERSTOCK cards on that style (a size price box per overstocked size — decision 1)
    when the style is on them (live on Shopify with shop stock), else its Shopify price screen. Amazon → the Amazon overstock cards
    on that size when it is live at FBA (not Birkenstock — utils/stockLadderList.js), else its Amazon price screen. The cards' Back
    returns here; their Prev / Next walk their own overstock lists.
  - SEARCH + ONE STYLE AND BACK, as New Additions: the search box (code or name) and a fixed "← Back to the full list" beside it
    (visible only while narrowed — nothing is added or removed on the go); a click on a row's picture or code narrows to its style
    in size order; Back / Esc returns to the same scroll place.
  - No selection, Cut or product menu (not asked for — the prices are the action).
The old two-door page (/analytics/slow-sizes/step?key=overstocked) still renders; nothing links to it from Daily.
VIEW STATE IN THE URL: ?q= ?sort= ?dir= (router.replace from the handlers, never an effect).
READ ONLY — the cards do the writing.
=======================================================================================================================================
*/

import { Suspense, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeftIcon } from '@heroicons/react/20/solid';
import AppShell from '@/components/AppShell';
import ListTitle from '@/components/ListTitle';
import StyleThumb from '@/components/StyleThumb';
import { getOverstockList, type OverstockRow } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { OVERSTOCK_UI } from '@/lib/features';

const LABEL = 'Overstock';
const NO_ROWS: OverstockRow[] = [];
const fig = (v: number) => v.toLocaleString('en-GB');
const gbp = (v: number) => `£${v.toFixed(2)}`;
const WHY: Record<'unsold' | 'selling', { label: string; tip: string }> = {
  unsold: { label: 'No sale since', tip: 'Not one sale since this delivery came in — every pair of it we hold is over' },
  selling: { label: 'Selling too slowly', tip: 'At its pace since this delivery, these pairs will still be here at day 90 (one may stay)' },
};

// THE COLUMN SORTS. null = nothing to sort on (goes last). 'code' = style, then size (also the narrowed order).
type SortKey = 'code' | 'in' | 'bought' | 'sold' | 'held' | 'over' | 'why' | 'shp' | 'amz';
const SORT_KEYS: SortKey[] = ['code', 'in', 'bought', 'sold', 'held', 'over', 'why', 'shp', 'amz'];
const sizeNum = (s: string) => (/^[0-9]+([.][0-9]+)?$/.test(s) ? Number(s) : null);
const byCode = (a: OverstockRow, b: OverstockRow) => {
  const g = a.groupid.localeCompare(b.groupid);
  if (g) return g;
  const x = sizeNum(a.size), y = sizeNum(b.size);
  if (x !== null && y !== null) return x - y;
  return x !== null ? -1 : y !== null ? 1 : a.size.localeCompare(b.size);
};
const VALUE: Record<Exclude<SortKey, 'code'>, (r: OverstockRow) => number | string | null> = {
  in: (r) => r.in_days, bought: (r) => r.bought, sold: (r) => r.sold_since, held: (r) => r.held, over: (r) => r.over,
  why: (r) => r.why, shp: (r) => (r.shp_live ? r.shp_price : null), amz: (r) => (r.on_amz ? r.amz_price : null),
};
// The default order: most pairs over first.
const DEFAULT: { key: SortKey; dir: 'asc' | 'desc' } = { key: 'over', dir: 'desc' };

export default function OverstockPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-400">Loading…</div>}>
      <OverstockInner />
    </Suspense>
  );
}

function OverstockInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [sortBy, setSortBy] = useState<SortKey | null>(() => SORT_KEYS.find((k) => k === searchParams.get('sort')) ?? null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(() => (searchParams.get('dir') === 'desc' ? 'desc' : 'asc'));
  const returnTo = useRef<{ y: number; sort: SortKey | null; dir: 'asc' | 'desc' } | null>(null);

  const viewUrl = (v: { q: string; sort: SortKey | null; dir: 'asc' | 'desc' }) => {
    const p = new URLSearchParams();
    if (v.q) p.set('q', v.q);
    if (v.sort) { p.set('sort', v.sort); if (v.dir === 'desc') p.set('dir', 'desc'); }
    const qs = p.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const current = { q: search, sort: sortBy, dir: sortDir };
  const selfUrl = viewUrl(current);
  const setView = (patch: Partial<typeof current>) => {
    const next = { ...current, ...patch };
    setSearch(next.q); setSortBy(next.sort); setSortDir(next.dir);
    router.replace(viewUrl(next), { scroll: false });
  };

  const { data, error, isLoading } = useApiQuery('overstock-list', () => getOverstockList());
  const rows = data?.rows ?? NO_ROWS;

  // SEARCH, then SORT (header).
  const shown = useMemo(() => {
    const t = search.trim().toLowerCase();
    const list = t ? rows.filter((r) => r.code.toLowerCase().includes(t) || (r.title || '').toLowerCase().includes(t)) : [...rows];
    const key = sortBy ?? DEFAULT.key;
    const sign = (sortBy ? sortDir : DEFAULT.dir) === 'desc' ? -1 : 1;
    if (key === 'code') return list.sort((a, b) => sign * byCode(a, b));
    const val = VALUE[key];
    return list.sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return x === y ? byCode(a, b) : x === null ? 1 : -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sign * c || byCode(a, b);
    });
  }, [rows, search, sortBy, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortBy !== key) setView({ sort: key, dir: 'asc' });
    else if (sortDir === 'asc') setView({ dir: 'desc' });
    else setView({ sort: null, dir: 'asc' });
  };
  const sortBtn = (key: SortKey, label: string) => {
    const on = sortBy === key || (!sortBy && key === DEFAULT.key);
    const dir = sortBy ? sortDir : DEFAULT.dir;
    return (
      <button type="button" onClick={() => toggleSort(key)}
              className={'inline-flex items-center gap-1 rounded transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' + (on ? 'text-slate-900' : '')}>
        {label}
        {on && <span className="text-[9px]">{dir === 'asc' ? '▲' : '▼'}</span>}
      </button>
    );
  };

  // ONE STYLE AND BACK (header).
  const narrowTo = (r: OverstockRow) => {
    returnTo.current = { y: window.scrollY, sort: sortBy, dir: sortDir };
    setView({ q: r.groupid, sort: 'code', dir: 'asc' });
    window.scrollTo(0, 0);
  };
  const backToList = () => {
    const back = returnTo.current;
    returnTo.current = null;
    setView({ q: '', ...(back ? { sort: back.sort, dir: back.dir } : {}) });
    if (back) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, back.y)));
  };

  // WHERE A PRICE OPENS (header, PRICING = CLICK A PRICE).
  const from = encodeURIComponent(selfUrl);
  const shpHref = (r: OverstockRow) => (r.shp_card
    ? `/pricing/cards?step=overstocked&pending=1&at=${encodeURIComponent(r.groupid)}&from=${from}`
    : `/pricing/style/${encodeURIComponent(r.groupid)}?from=${from}&back=${LABEL}`);
  const amzHref = (r: OverstockRow) => (r.amz_card
    ? `/amz/step-cards?step=overstocked&when=all&at=${encodeURIComponent(r.code)}&from=${from}&back=${LABEL}`
    : `/amz/sku/${encodeURIComponent(r.code)}?from=${from}`);

  const pct = data && data.judged > 0 ? Math.round((data.over / data.judged) * 100) : null;
  const th = 'border-l border-slate-200 py-2.5 pl-3 pr-4 font-medium';
  const price = 'tabular-nums font-medium text-slate-900 underline-offset-2 hover:text-brand-700 hover:underline';
  const none = 'text-xs text-slate-400';

  return (
    <AppShell backHref="/dashboard" backLabel="Dashboard" crumb={<span className="font-medium text-slate-800">{LABEL}</span>}>
      {error && <div className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error.message}</div>}
      {isLoading && <p className="text-sm text-slate-400">Loading…</p>}
      {data && (
        <>
          <ListTitle tone="over" title={LABEL}
            rule="Pairs we bought too many of — from a delivery 30 to 89 days old that won't be gone 90 days after it came in." />
          {/* RETIRED 2026-12-06 (lib/features.ts → OVERSTOCK_UI): nothing links here; the page still works from its URL. */}
          {!OVERSTOCK_UI && (
            <p className="mb-3 text-sm text-slate-500">Overstock is retired — not in use, kept for now. Sizes are priced by the Buy Box and their review dates.</p>
          )}

          {/* THE SUMMARY — Daily's figure, from the same rule. */}
          <dl className="mb-4 flex flex-wrap divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
            {[
              ['Overstock', pct === null ? '–' : `${pct}%`],
              ['Pairs over', `${fig(data.over)} of ${fig(data.judged)}`],
              ['Sizes', fig(rows.length)],
            ].map(([label, value]) => (
              <div key={label} className="min-w-[7rem] px-4 py-2 text-center">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
              </div>
            ))}
            <div className="flex items-end px-4 py-2 text-xs text-slate-400">
              of the pairs we hold in sizes whose latest delivery is 30–89 days old · new sizes not sold yet are on New Additions
            </div>
          </dl>

          {/* THE SEARCH + THE WAY BACK (header) — always on this line; Back shows only while narrowed. */}
          <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            <input type="text" value={search} placeholder="Search code or name"
                   onChange={(e) => setView({ q: e.target.value })}
                   onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); backToList(); } }}
                   className={'w-72 rounded-lg border bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-400 ' +
                     (search ? 'border-brand-400 font-mono' : 'border-slate-300')} />
            <button type="button" onClick={backToList} tabIndex={search ? 0 : -1} aria-hidden={!search}
                    className={'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ' +
                      (search ? '' : 'invisible')}>
              <ArrowLeftIcon className="h-4 w-4" />
              Back to the full list
            </button>
            <span className="ml-auto text-sm text-slate-500">{search.trim() ? `${fig(shown.length)} of ${fig(rows.length)} sizes` : ''}</span>
          </div>

          <div tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape' && search) backToList(); }}
               className="w-full overflow-clip rounded-xl border border-slate-200 bg-white focus:outline-none">
            {shown.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500">
                {rows.length === 0 ? 'Nothing is overstocked.' : 'No sizes match — press Back to the full list.'}
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 shadow-[0_1px_0_0_theme(colors.slate.200)]">
                  <tr>
                    <th className="py-2.5 pl-4 pr-3 text-left font-medium">{sortBtn('code', 'Size')}</th>
                    <th className={th + ' text-right'} title="Days since its latest Goods In delivery — judged from day 30, off the list at 90">{sortBtn('in', 'Came in')}</th>
                    <th className={th + ' text-right'} title="Pairs in that delivery">{sortBtn('bought', 'Bought')}</th>
                    <th className={th + ' text-right'} title="Pairs sold since that delivery, any channel, net of returns">{sortBtn('sold', 'Sold since')}</th>
                    <th className={th + ' text-right'} title="Every pair we own now — here and at Amazon (hover a figure for each)">{sortBtn('held', 'Holding')}</th>
                    <th className={th + ' text-right'} title="Pairs of that delivery that won't be gone by day 90">{sortBtn('over', 'Over')}</th>
                    <th className={th + ' text-left'}>{sortBtn('why', 'Why')}</th>
                    <th className={th + ' text-left'} title="The style's Shopify price (Shopify prices per style) — click it to price it">{sortBtn('shp', 'Shopify')}</th>
                    <th className={th + ' text-left'} title="This size's Amazon price — click it to price it">{sortBtn('amz', 'Amazon')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const cell = 'border-l border-slate-100 py-2 pl-3 pr-4 align-middle tabular-nums';
                    return (
                      <tr key={r.code} className="border-t border-slate-100 first:border-t-0">
                        <td className="py-2 pl-4 pr-3 align-middle">
                          <div className="flex items-center gap-3">
                            <button type="button" onClick={() => narrowTo(r)} title={`Show only ${r.groupid}`}
                                    className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                              <StyleThumb imagename={r.imagename} alt={r.title || r.groupid} />
                            </button>
                            <div className="min-w-0">
                              <button type="button" onClick={() => narrowTo(r)} title={`Show only ${r.groupid}`}
                                      className="whitespace-nowrap rounded font-mono text-base font-semibold text-slate-900 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                                {r.code}
                              </button>
                              <div className="text-xs text-slate-500">{r.title || 'Untitled'}</div>
                            </div>
                          </div>
                        </td>
                        <td className={cell + ' text-right text-slate-700'}>{r.in_days ?? '–'}</td>
                        <td className={cell + ' text-right text-slate-700'}>{r.bought ?? '–'}</td>
                        <td className={cell + ' text-right text-slate-700'}>{r.sold_since ?? '–'}</td>
                        <td className={cell + ' text-right text-slate-700'} title={`${r.held_here} here · ${r.held_amz} at Amazon`}>{r.held}</td>
                        <td className={cell + ' text-right font-semibold text-slate-900'}>{r.over}</td>
                        <td className={'whitespace-nowrap ' + cell}>
                          {r.why && (
                            <span title={WHY[r.why].tip}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
                              {WHY[r.why].label}
                            </span>
                          )}
                        </td>
                        <td className={'whitespace-nowrap ' + cell}>
                          {!r.shp_live ? <span className={none}>Not on Shopify</span>
                            : <Link href={shpHref(r)} className={price}>{r.shp_price === null ? '–' : gbp(r.shp_price)}</Link>}
                        </td>
                        <td className={'whitespace-nowrap ' + cell}>
                          {!r.on_amz ? <span className={none}>Not on Amazon</span>
                            : <Link href={amzHref(r)} className={price}>{r.amz_price === null ? '–' : gbp(r.amz_price)}</Link>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </AppShell>
  );
}
