'use client';
/*
=======================================================================================================================================
Page: /amz/sku/[code]  (Stage 2 drill-down + Stage 3 set price)
=======================================================================================================================================
Purpose: The decision screen for one Amazon SKU (one size), mirroring the Shopify /pricing/style/[groupid] drill. Shows:
           - Header: current price, cost, FBA fee, RRP, floor, net margin, FBA live/inbound stock.
           - The AmzPriceSetter control (price + nudges + note → Apply).
           - Recent sales (open) + Price history (collapsed), both lazily loaded.
           (Supporting detail — 6-week velocity + units-by-price bands — REMOVED 2026-09-27, owner: not used. Mirrors the Shopify drill.)
         On Apply -> POST /amz-apply (writes the amz_price_log audit row) AND queues the change into the session upload basket. There is
         NO live push and NO review/park (Amazon differences): the price reaches Amazon only when the operator downloads + uploads the
         basket file. After a successful apply the drill refreshes in place and the change shows as "queued".
=======================================================================================================================================
*/

import { Suspense, useState } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import AppShell from '@/components/AppShell';
import DrillListNav from '@/components/DrillListNav';
import CopyButton from '@/components/CopyButton';
import AmzBasketBar, { AmzUploadButton } from '@/components/AmzBasketBar';
import AmzPriceSetter from '@/components/AmzPriceSetter';
import AmzHistory from '@/components/AmzHistory';
import AmzSales from '@/components/AmzSales';
import { getAmzDrill, applyAmzPrice, markAmzReviewed } from '@/lib/api';
import { prettyPathLabel } from '@/lib/nav';
import { useAuth } from '@/contexts/AuthContext';
import { useApiQuery } from '@/lib/useApiQuery';
import { useScopedState } from '@/lib/useScopedState';
import { useAmzBasket } from '@/contexts/AmzBasketContext';
import OverstockTag from '@/components/OverstockTag';

export default function AmzDrillPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-400">Loading…</div>}>
      <KeyedDrill />
    </Suspense>
  );
}

// One drill per size: keyed on the route param so ‹ Prev / Next › (components/DrillListNav) — which moves between sizes on the SAME
// route — starts each one fresh, never carrying a typed price, a notice or a review pick across to the next size.
function KeyedDrill() {
  const params = useParams<{ code: string }>();
  return <DrillContent key={params.code} />;
}

function DrillContent() {
  const router = useRouter();
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();
  const code = decodeURIComponent(params.code);
  // Where we came from (a segment list or the find page), so a successful apply returns to that exact list. Falls back to the picker.
  const backTo = searchParams.get('from') || '/amz';
  const { logout } = useAuth();
  const { items, add } = useAmzBasket();

  // Readable back label from the `from` path: "SEGMENT · Winners/Losers/All", "Search", or "Segments" for a deep link.
  const backLabel = (() => {
    if (!backTo || backTo === '/amz') return 'Amazon Pricing';
    if (backTo.startsWith('/amz/find')) return 'Search';
    if (backTo.startsWith('/amz/due-cards')) return 'Due cards';
    if (backTo.startsWith('/amz/search-cards')) return 'Search cards';
    // Reached from outside the Amazon segment lists (e.g. an Analytics screen linked straight in) — a plain readable name, no mode.
    if (!backTo.startsWith('/amz/')) return prettyPathLabel(backTo);
    const [path, qs = ''] = backTo.split('?');
    const seg = decodeURIComponent(path.replace('/amz/', ''));
    // A status list (?by=status) is ONE unsplit list — no Selling / Stuck / Both — so its name alone ("← WINNERS"), plus the dial
    // mark when it was opened at one ("← WINNERS · over £2,500").
    if (/(?:^|&)by=status(?:&|$)/.test(qs)) {
      const b = /(?:^|&)bar=(d+)(?:&|$)/.exec(qs);
      return b ? `${seg} · over £${Number(b[1]).toLocaleString('en-GB')}` : seg;
    }
    const m = /(?:^|&)mode=(winners|losers|all)(?:&|$)/.exec(qs);
    const modeLabel = m && m[1] === 'losers' ? 'Stuck' : m && m[1] === 'all' ? 'Both' : 'Selling';
    return `${seg} · ${modeLabel}`;
  })();

  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // Bumped after a successful write so the setter remounts (empty) and the lazy reports re-fetch with the fresh change.
  const [reloadKey, setReloadKey] = useState(0);
  // Product image is purely for eyeballing what's being priced (same picture the Shopify/stock screens show). Track a load failure so a
  // missing/dead filename simply shows nothing rather than a broken-image icon. SCOPED to the SKU, so changing SKU clears it during
  // render instead of via a reset effect.
  const [imgFailed, setImgFailed] = useScopedState<boolean>(code, false);

  // `isLoading` (not `busy`) is the full-page "Loading…" gate, which gives the old load(silent) split for free: SWR only reports
  // isLoading when there is no cached data, so a post-write refresh() revalidates underneath the existing content with no flash --
  // exactly what silent=true was hand-rolling.
  const { data, error: loadError, isLoading: loading, refresh } = useApiQuery(
    ['amz-drill', code],
    () => getAmzDrill(code),
  );
  const error = loadError?.message ?? null;

  function goBackToList() {
    router.push(backTo);
  }

  async function handleApply(newPrice: number, note: string, reviewDays: number | null) {
    if (!data) return;
    setApplying(true);
    setNotice(null);
    const res = await applyAmzPrice(code, newPrice, note, reviewDays);
    setApplying(false);
    if (res.success && res.data) {
      const d = res.data;
      // Queue the change into the session upload basket (built into the one Seller Central file on download). The apply response carries
      // amz_sku + rrp; size/title/segment come from the loaded header.
      add({
        id: d.log_id,
        code: d.code,
        amz_sku: d.amz_sku,
        size: data.header.size,
        title: data.header.title,
        segment: data.header.segment,
        old_price: d.old_price,
        new_price: d.new_price,
        rrp: d.rrp,
      });
      const warn = d.warnings.includes('ABOVE_RRP') ? ' (above RRP — check)' : '';
      // Plain "Saved", mirroring the Shopify drill — plus the next review date (or "No review set"). The basket bar above owns the
      // "download the file" affordance, so we don't restate it on every apply.
      const reviewMsg = d.next_review ? ` Next review ${d.next_review}.` : ' No review set.';
      // Sent to Amazon straight after the save (2026-11-11). A refusal is shown here with Amazon's reason (nothing stored — owner); the
      // price is saved and stays on the header's Send to Amazon button.
      if (d.amazon && !d.amazon.sent) {
        setNotice({ kind: 'err', text: `Saved £${d.new_price.toFixed(2)}, but NOT sent to Amazon: ${d.amazon.message || 'unknown error'}${warn}` });
      } else {
        const sentMsg = d.amazon?.sent ? ' Sent to Amazon — live in a few minutes.' : '';
        setNotice({ kind: 'ok', text: `Saved £${d.new_price.toFixed(2)}.${sentMsg}${reviewMsg}${warn}` });
      }
      await refresh();
      setReloadKey((k) => k + 1);
    } else {
      if (res.return_code === 'UNAUTHORIZED') { logout(); return; }
      setNotice({ kind: 'err', text: res.error || 'Failed to apply price' });
    }
  }

  // Set a review date only, price unchanged (mirrors Shopify's W2 park). Parks this one SKU via the batch endpoint (codes:[code]); no
  // price change means nothing is queued to the upload basket. Reloads so the header reflects the new review date.
  async function handlePark(reviewDays: number) {
    setApplying(true);
    setNotice(null);
    const res = await markAmzReviewed([code], reviewDays);
    setApplying(false);
    if (res.success && res.data) {
      setNotice({ kind: 'ok', text: `Review set for ${res.data.nextReview} (price unchanged).` });
      await refresh();
      setReloadKey((k) => k + 1);
    } else {
      if (res.return_code === 'UNAUTHORIZED') { logout(); return; }
      setNotice({ kind: 'err', text: res.error || 'Failed to set review' });
    }
  }

  const queuedPrice = items[code] ? items[code].new_price : null;
  const title = data?.header.title || code;

  // Product thumbnail rendered flush-right of the page title (AppShell headerRight slot) — a small "what am I pricing?" anchor that
  // uses the title row's empty right side, so it never pushes the price setter down. Same image the Shopify/stock screens use.
  const thumb = data && data.header.imagename && !imgFailed ? (
    <div className="relative h-20 w-20 overflow-hidden rounded-md border border-slate-200 bg-white sm:h-24 sm:w-24">
      <Image
        src={`https://images.brookfieldcomfort.com/${data.header.imagename}`}
        alt={data.header.title || code}
        fill
        sizes="96px"
        onError={() => setImgFailed(true)}
        className="object-contain"
      />
    </div>
  ) : null;

  // Identity block rendered under the title (AppShell subtitleNode) — Group ID (the style) and Amazon SKU (the Seller Central listing
  // id) together, each LABELLED and one-click copyable. Keeping both here (rather than one in the subtitle and one orphaned in the body)
  // fills the header's left column beside the thumbnail, so the image is anchored to real content instead of floating over empty space.
  const identity = data && (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-1.5">
        <span className="text-slate-500">Group ID</span>
        <span className="font-mono font-semibold text-slate-800">{data.header.groupid}</span>
        <CopyButton value={data.header.groupid} label="Group ID" />
      </span>
      {data.header.amz_sku && (
        <span className="inline-flex items-center gap-1.5">
          <span className="text-slate-500">Amazon SKU</span>
          <span className="font-mono font-semibold text-slate-800">{data.header.amz_sku}</span>
          <CopyButton value={data.header.amz_sku} label="Amazon SKU" />
        </span>
      )}
      {/* THE OVERSTOCK TAG (owner, 2026-11-30 — docs/overstock/PLAN.md decision 8): today's Stock ladder label */}
      {data.header.overstocked && <OverstockTag />}
    </div>
  );

  return (
    <AppShell title={title} subtitleNode={identity} backHref={backTo} backLabel={backLabel} headerRight={<div className="flex items-start gap-3"><AmzUploadButton />{thumb}</div>}>
      {/* Read-only heads-up: this style's Shopify price auto-follows Amazon's lowest in-stock size. Reminds the operator that an Amazon
          price change here will pull Shopify down at the next amz-match sync (Amazon itself is priced normally below). Only when on. */}
      {data && data.header.match_amazon && (
        <div className="mb-5">
          <span
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
            title="This style's Shopify price is auto-matched to Amazon's cheapest in-stock size (synced twice daily)."
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Shopify auto-matches Amazon
          </span>
        </div>
      )}

      <AmzBasketBar />

      {/* ‹ Prev · n of N · Next › when opened from a list that saved one (New Additions) — nothing otherwise. */}
      <div className="mb-3 flex justify-end empty:hidden"><DrillListNav current={code} /></div>

      {loading && <p className="text-sm text-slate-400">Loading…</p>}
      {error && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

      {data && (
        <div className="space-y-6">
          {/* Notice — on success carries a "Back to list" button so the user returns when ready (no auto-nav). */}
          {notice && (
            <div className={'flex flex-wrap items-center justify-between gap-3 rounded-md px-3 py-2 text-sm ' + (notice.kind === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700')}>
              <span>{notice.text}</span>
              {notice.kind === 'ok' && (
                <button
                  onClick={goBackToList}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
                >
                  ← Back to {backLabel}
                </button>
              )}
            </div>
          )}

          {/* Set-price control — kept high so the action is reachable without scrolling past the evidence below. The card's own
              channel banner labels it, so no separate heading. */}
          <section>
            <AmzPriceSetter
              key={reloadKey}
              header={data.header}
              applying={applying}
              queuedPrice={queuedPrice}
              onApply={handleApply}
              onPark={handlePark}
              onCancel={() => router.push(backTo)}
            />
          </section>

          {/* Recent sales — the report the operator goes straight to. Open by default and up top, mirroring the Shopify drill. */}
          <AmzSales key={`sales-${reloadKey}`} code={code} defaultOpen />

          {/* Price history — the other main report, high but collapsed. */}
          <AmzHistory key={`hist-${reloadKey}`} code={code} />
        </div>
      )}
    </AppShell>
  );
}


