'use client';
/*
=======================================================================================================================================
Page: /supplier-stock  (RIEKER STOCK — Products & stock tile)
=======================================================================================================================================
Purpose: Owner, 2026-12-08: "in products and stock can we add a section/button that runs the scripts for updating rieker stock and
         rankings". Pick Rieker's Available Stock List PDF, press Update: the server (utils/supplierStockUpdate.js) loads the list and
         sets / releases Can't get on Rieker + Remonte sizes, then looks every style we can get up on Amazon for Prospects → Rieker
         list — the two scripts "load the Rieker list" ran, in the same order, the same code. Takes ~5–10 minutes (the Amazon part):
         the screen says so before the press and shows the step while it goes; leaving the page doesn't stop it.
         The top line is what's stored now (the list's date, when Amazon was last read), whatever this server remembers.
=======================================================================================================================================
*/

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowPathIcon, ArrowUpTrayIcon, CheckCircleIcon, DocumentIcon } from '@heroicons/react/24/outline';
import AppShell from '@/components/AppShell';
import { useApiQuery } from '@/lib/useApiQuery';
import { getSupplierStockUpdate, startSupplierStockUpdate } from '@/lib/api';

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtWhen = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

export default function SupplierStockPage() {
  const q = useApiQuery(['supplier-stock-update', 'rieker'], () => getSupplierStockUpdate('rieker'), {
    refreshInterval: (d) => (d?.job?.state === 'running' ? 3000 : 0),
  });
  const job = q.data?.job ?? null;
  const stored = q.data?.stored;
  const running = job?.state === 'running';
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // PICK FROM DOWNLOADS (owner, 2026-12-08: "the rieker stock pdf will need to be chosen from downloads"): a web page can't read a
  // folder by itself, so the picker OPENS in Downloads (showOpenFilePicker startIn — Chrome / Edge). Anywhere else, or if it's
  // refused, the plain file input (the browser's own last folder).
  async function onPick() {
    const w = window as Window & { showOpenFilePicker?: (o: object) => Promise<{ getFile: () => Promise<File> }[]> };
    if (w.showOpenFilePicker) {
      try {
        const [h] = await w.showOpenFilePicker({ startIn: 'downloads', multiple: false, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
        setFile(await h.getFile());
        setError(null);
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return; // closed the picker
      }
    }
    fileRef.current?.click();
  }

  async function onUpdate() {
    if (!file || running || starting) return;
    setStarting(true);
    setError(null);
    const res = await startSupplierStockUpdate(file, 'rieker');
    setStarting(false);
    if (!res.success) { setError(res.error || 'Couldn’t start the update'); return; }
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
    await q.refresh();
  }

  return (
    <AppShell title="Rieker stock">
      <div className="max-w-3xl space-y-4">
        <p className="text-sm text-slate-600">
          {stored?.list_date ? <>Rieker list {fmtDate(stored.list_date)} ({stored.styles} styles)</> : 'No Rieker list loaded yet'}
          {stored?.scanned_at && <> · Amazon rankings {fmtWhen(stored.scanned_at)} ({stored.ranked} ranked)</>}
          {stored?.list_date && stored.scanned_list_date && stored.scanned_list_date !== stored.list_date && (
            <span className="font-semibold text-amber-700"> · the rankings are for an older list</span>
          )}
          {' · '}<Link href="/prospects/rieker-list" className="font-medium text-brand-700 underline">Rieker list</Link>
        </p>

        <div className="space-y-3 rounded-lg border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Update Rieker stock and rankings</h2>
            <p className="text-sm text-slate-500">
              Loads Rieker&rsquo;s Available Stock List, sets or releases Can&rsquo;t get on Rieker and Remonte sizes, then looks every
              style we can get up on Amazon. Takes about 10 minutes; you can leave this page while it runs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }} />
            <button type="button" disabled={running || starting} onClick={() => void onPick()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
              <DocumentIcon className="h-4 w-4 text-slate-400" />{file ? 'Pick another PDF' : 'Pick the PDF from Downloads'}
            </button>
            {file && <span className="min-w-0 truncate text-sm text-slate-700">{file.name}</span>}
            <button type="button" disabled={!file || running || starting} onClick={onUpdate}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40">
              <ArrowUpTrayIcon className="h-4 w-4" />{starting ? 'Sending…' : 'Update'}
            </button>
          </div>
          {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
          {q.error && <p className="text-sm text-red-700">{q.error.message}</p>}
        </div>

        {job && (
          <div role="status" className={'space-y-2 rounded-lg border px-5 py-4 text-sm '
            + (running ? 'border-slate-300 bg-slate-50 text-slate-700' : job.state === 'done' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-800')}>
            <div className="flex items-center gap-2 font-semibold">
              {running ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : job.state === 'done' ? <CheckCircleIcon className="h-5 w-5" /> : null}
              {running
                ? <>{job.step}{job.progress && <> — {job.progress.done} of {job.progress.total} codes</>}…</>
                : job.state === 'done' ? 'Updated' : 'Update failed'}
              <span className="ml-auto text-xs font-normal opacity-70">{job.by}, {fmtWhen(job.startedAt)}</span>
            </div>
            {job.list && (
              <div>
                List of {fmtDate(job.list.listDate)}: {job.list.styles} styles, {job.list.inStock} with stock.
                Can&rsquo;t get: {job.list.marked} sizes marked, {job.list.released} released.
              </div>
            )}
            {job.scan && (
              <div>
                Amazon: {job.scan.found} of {job.scan.styles} styles found, {job.scan.ranked} ranked
                {job.scan.failed > 0 && <>, {job.scan.failed} searches failed</>}.
              </div>
            )}
            {job.message && <div className="font-semibold">{job.message}</div>}
            {job.log.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs opacity-70">Details</summary>
                <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap text-xs">{job.log.map((l) => l.text).join('\n')}</pre>
              </details>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
