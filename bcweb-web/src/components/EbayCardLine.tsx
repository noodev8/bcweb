'use client';
/*
=======================================================================================================================================
Component: EbayCardLine  (eBay FROM THE PRICE CARD — owner, 2026-11-28)
=======================================================================================================================================
Purpose: Owner: "I look through the overstock or clearance and try and drop the price. Sometimes I am already the Buy Box owner and
         I'm wondering what else I could do … would it make sense to send it to eBay from the card itself?" — one quiet line on the
         Amazon price cards (components/AmzPriceCards, one SIZE) and the Shopify price cards (components/ShopifyPriceCards, one STYLE),
         so a style goes on eBay without copying the code over to the eBay screen.

WHOLE STYLE (owner, 2026-11-28): an eBay listing is one per style, and Update Orders adds every in-stock size of a listed style by
         itself (utils/ebayPublish.js → addSizes) — so List here lists the WHOLE style, never one size.
THE PRICES: the size on an Amazon card goes on at the CARD'S price (today's, or what was just Set on the card); every other size — and
         every size from a Shopify card — at its eBay default (utils/ebayListingRules.js → sizePriceFor, THE copy: its Amazon price,
         else the Shopify price + £4.50, a clearance size 50% of RRP). Shown on the confirm line before anything is sent.
THE STATES (server routes/style-price.js — the Style price screen's read, rules as utils/clearanceList.js):
  never   Birkenstock — a greyed-out "List on eBay", no words (owner, 2026-11-28: as the Clearance screen)
  could   not on eBay → List on eBay → Style + Material (prefilled from utils/ebayCandidates.js) → confirm → POST /ebay-list. Blocked
          (`missing`) = the reasons + the eBay screen; no stock to list = said so.
  style   the style is listed, this size isn't on it — Update Orders adds it once it's in stock
  on      this size's eBay price, a box to change it (POST /ebay-size-price, price only) · listing →
  Shopify cards (no size) read 'on' / 'style' as "On eBay" with the sizes' price range.
The read is per STYLE, cached by SWR (sister-size cards share it) and re-read when List is opened, so a price just Set is in the
defaults. Nothing here changes a pricing rule — the writes are the eBay screen's own routes.
NO "eBay noted" LINE (owner, 2026-12-05: eBay's publish notices — e.g. about when sale funds are paid out — "I no longer want to see
         that there"): the card says Listed + the link only. The eBay screen's Not on eBay list still shows them (NotOnEbay.tsx).
=======================================================================================================================================
*/

import { useState } from 'react';
import Link from 'next/link';
import RrpStepper from '@/components/RrpStepper';
import { getStylePrice, listOnEbay, setEbaySizePrice, type EbayListResult } from '@/lib/api';
import { EBAY_MISSING } from '@/lib/ebayMissing';
import { useApiQuery } from '@/lib/useApiQuery';

const money = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `£${v.toFixed(2)}`);
const parse = (t: string) => { const v = Number(t); return t.trim() !== '' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null; };
const range = (vals: number[]) => {
  if (!vals.length) return '—';
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  return lo === hi ? money(lo) : `${money(lo)}–${money(hi)}`;
};
const inputCls = 'h-8 rounded-md border border-slate-300 px-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500';
const btnCls = 'inline-flex h-7 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40';

export default function EbayCardLine({ groupid, brand, code, price, rrp }: {
  groupid: string | null; brand: string | null;
  code?: string | null;          // an Amazon card's size; none on a Shopify card (one style)
  price?: number | null;         // the card's price for that size — it goes on eBay at this
  rrp: number | null;
}) {
  const birk = /^birk/i.test(brand ?? '');   // the eBay rule (utils/ebayCandidates.js) — known without a read
  const { data, error, refresh } = useApiQuery(groupid && !birk ? ['ebay-card', groupid] : null, () => getStylePrice(groupid as string),
    { revalidateOnFocus: false });
  const [open, setOpen] = useState(false);
  const [listed, setListed] = useState<EbayListResult | null>(null);

  const label = <span className="w-12 shrink-0 text-slate-500">eBay</span>;
  const wrap = (children: React.ReactNode) => <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{label}{children}</div>;
  const listingLink = (
    <Link href={`/ebay?q=${encodeURIComponent(groupid ?? '')}`} className="text-xs font-medium text-brand-700 hover:underline">listing →</Link>
  );

  if (!groupid) return null;
  if (birk) {
    return wrap(
      <span aria-disabled="true" title="Not sold on eBay"
        className="inline-flex h-7 cursor-not-allowed items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-300">
        List on eBay
      </span>,
    );
  }
  if (listed) {
    return wrap(
      <span className="text-emerald-700">
        Listed — {listed.sizes} size{listed.sizes === 1 ? '' : 's'}, {listed.pairs} pair{listed.pairs === 1 ? '' : 's'}, free postage.{' '}
        <a href={listed.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-emerald-900">Open it on eBay ↗</a>
      </span>,
    );
  }
  if (error) return wrap(<span className="text-red-600">{error.message}</span>);
  if (!data) return wrap(<span className="text-slate-400">…</span>);

  const { header: h, rows } = data;
  const row = code ? rows.find((r) => r.code === code) ?? null : null;
  const onRows = rows.filter((r) => r.ebay.state === 'on');

  // On eBay already.
  if (h.ebay.item_id) {
    if (row?.ebay.state === 'on') return wrap(<SizePrice code={row.code} start={row.ebay.price} cardPrice={price ?? null} rrp={rrp} onSet={() => refresh()} link={listingLink} />);
    if (row) return wrap(<><span className="text-slate-500">style listed, not this size — Update Orders adds it once it&apos;s in stock</span>{listingLink}</>);
    return wrap(<><span className="text-slate-700">On eBay · {onRows.length} size{onRows.length === 1 ? '' : 's'} at {range(onRows.map((r) => r.ebay.price).filter((v): v is number => v !== null))}</span>{listingLink}</>);
  }

  // Not on eBay.
  const l = h.ebay_list;
  if (!l) return wrap(<span className="text-slate-400">Not on eBay — no stock to list</span>);
  if (l.status === 'missing') {
    return wrap(<>
      <span className="min-w-0 text-amber-700">Not ready for eBay — {l.missing.map((m) => EBAY_MISSING[m] || m).join(' · ')}</span>
      <Link href={`/ebay?view=not&q=${encodeURIComponent(groupid)}`} className="text-xs font-medium text-brand-700 hover:underline">eBay screen →</Link>
    </>);
  }
  if (!open) {
    return wrap(<>
      <span className="text-slate-500">Not on eBay</span>
      <button type="button" className={btnCls} onClick={() => { setOpen(true); void refresh(); }}
        title="List the WHOLE style on eBay — free postage, each size at its own price (this size at the card's price)">List on eBay</button>
    </>);
  }
  return wrap(<ListForm groupid={groupid} list={l} code={code ?? null} price={price ?? null} onCancel={() => setOpen(false)}
    onListed={(res) => { setListed(res); void refresh(); }} />);
}

// THE LIST — Style + Material (prefilled), then a confirm line with what goes on, then POST /ebay-list.
function ListForm({ groupid, list: l, code, price, onCancel, onListed }: {
  groupid: string; list: { style: string; material: string | null; sizes: Record<string, number | null> };
  code: string | null; price: number | null; onCancel: () => void; onListed: (res: EbayListResult) => void;
}) {
  const [style, setStyle] = useState(l.style || '');
  const [material, setMaterial] = useState(l.material || '');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // This size at the card's price (only when it is one the List would send); the rest at their defaults.
  const mine = code && price !== null && price > 0 && code in l.sizes ? { [code]: Math.round(price * 100) / 100 } : {};
  const prices = Object.entries(l.sizes).map(([c, p]) => (c in mine ? mine[c] : p)).filter((v): v is number => v !== null && v > 0);
  const n = Object.keys(l.sizes).length;
  const ok = style.trim() !== '' && material.trim() !== '' && prices.length === n;

  async function go() {
    setBusy(true); setErr(null);
    const res = await listOnEbay(groupid, mine, style.trim(), material.trim());
    setBusy(false); setConfirming(false);
    if (res.success && res.data) { onListed(res.data); return; }
    setErr(res.error || 'Could not list it on eBay');
  }

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <input value={style} maxLength={65} placeholder="Style" title="eBay's Style" onChange={(e) => { setStyle(e.target.value); setConfirming(false); }}
        className={inputCls + ' w-28'} />
      <input value={material} maxLength={65} placeholder="Material" title={l.material ? "eBay's Upper Material" : 'Needed — saved to the style'}
        onChange={(e) => { setMaterial(e.target.value); setConfirming(false); }} className={inputCls + ' w-28 ' + (material.trim() === '' ? 'border-amber-400' : '')} />
      {!confirming ? (
        <>
          <button type="button" className={btnCls} disabled={!ok || busy} onClick={() => setConfirming(true)}>List on eBay</button>
          <button type="button" className="text-xs text-slate-500 hover:underline" onClick={onCancel}>Cancel</button>
        </>
      ) : (
        <span className="flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2 py-1 text-amber-900 ring-1 ring-amber-200">
          <span>
            List the whole style — {n} size{n === 1 ? '' : 's'} at {range(prices)}, free postage
            {code && code in mine ? <> · this size {money(mine[code])}</> : null}?
          </span>
          <button type="button" disabled={busy} onClick={go}
            className="h-7 rounded-md bg-brand-600 px-2.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50">{busy ? 'Listing…' : 'Yes, list it'}</button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="text-xs text-slate-600 hover:underline">Cancel</button>
        </span>
      )}
      {err && <span className="w-full text-red-600">{err}</span>}
    </span>
  );
}

// ON eBay — this size's price and a box to change it (POST /ebay-size-price, price only; the stock sync's quantity untouched).
function SizePrice({ code, start, cardPrice, rrp, onSet, link }: {
  code: string; start: number | null; cardPrice: number | null; rrp: number | null; onSet: () => void; link: React.ReactNode;
}) {
  const [text, setText] = useState(start !== null ? start.toFixed(2) : '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const want = parse(text);
  const changed = want !== null && (start === null || Math.round(want * 100) !== Math.round(start * 100));

  async function go() {
    if (want === null) return;
    setBusy(true); setMsg(null);
    const res = await setEbaySizePrice(code, want);
    setBusy(false);
    if (!res.success) { setMsg({ ok: false, text: res.error || 'Not set' }); return; }
    setMsg({ ok: true, text: `set ${money(res.data?.new_price ?? want)}` });
    onSet();
  }

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="tabular-nums text-slate-900">{money(start)}</span>
      {link}
      <RrpStepper text={text} rrp={rrp} onChange={(v) => { setText(v); setMsg(null); }}>
        <input inputMode="decimal" value={text} onChange={(e) => { setText(e.target.value); setMsg(null); }} className={inputCls + ' w-20 tabular-nums'} />
      </RrpStepper>
      {cardPrice !== null && Math.round(cardPrice * 100) !== Math.round((want ?? 0) * 100) && (
        <button type="button" className="text-xs text-brand-700 hover:underline" onClick={() => { setText(cardPrice.toFixed(2)); setMsg(null); }}
          title="Put the card's price in the eBay box">card {money(cardPrice)}</button>
      )}
      <button type="button" className={btnCls} disabled={!changed || busy} onClick={go}>{busy ? 'Setting…' : 'Set on eBay'}</button>
      {msg && <span className={msg.ok ? 'text-emerald-700' : 'text-red-600'}>{msg.text}</span>}
    </span>
  );
}
