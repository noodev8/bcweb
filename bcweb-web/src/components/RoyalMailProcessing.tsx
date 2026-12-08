/*
=======================================================================================================================================
Component: RoyalMailProcessing — the Royal Mail box's notice WHILE IT GOES (AMZ Shipment and Goods In)
=======================================================================================================================================
Owner, 2026-12-08: "make that RED and big word box processing so its clear. once labels are printed clear it". Shown from the press
(Amazon, then Click & Drop) until both labels are sent to the printer; the screens then close the notice themselves. A label that
fails to print keeps the finished notice (with Print labels) instead. `step` = the server's step, small under the big word.
=======================================================================================================================================
*/

export default function RoyalMailProcessing({ units, step, className = '' }: { units: number; step: string; className?: string }) {
  return (
    <div role="status" className={'border-2 border-red-600 bg-red-600 px-4 py-4 text-white ' + className}>
      <div className="text-3xl font-extrabold uppercase tracking-wide">Box processing</div>
      <div className="mt-1 text-sm text-red-50">Royal Mail box, {units} units: {step}…</div>
    </div>
  );
}
