/*
Component: OverstockTag  (THE OVERSTOCK TAG — owner, 2026-11-30, docs/overstock/PLAN.md decision 8)
Purpose: "I just want to see an overstock tag so I know my mindset for pricing. Once it is not overstocked, the tag simply isn't there."
         One small tag, the same look on every price screen (Amazon cards / list / drill, Buy Box cards, Shopify cards, Style price).
         It shows the Stock ladder's Overstocked label TODAY (server utils/stockLadder.js → overstockedCodes) — live, nothing stored,
         display only: it blocks nothing and suggests nothing. Small tag, no band or tint (colour restraint).
*/

const WHY = 'Overstocked today (Stock ladder): pairs of its latest delivery won’t be gone 90 days after it came in (or none sold since). A low price may be a deliberate markdown.';

import { OVERSTOCK_UI } from '@/lib/features';

// compact = the 10px size of the tags in a dense table cell (Amazon Order's SKU column: No AMZ, Can't get, the rank).
export default function OverstockTag({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  if (!OVERSTOCK_UI) return null;   // OVERSTOCK RETIRED 2026-12-06 (lib/features.ts) — the tag shows nowhere
  return (
    <span title={WHY}
      className={'inline-block rounded border border-amber-400 font-sans font-medium text-amber-800 '
        + (compact ? 'px-1 text-[10px] leading-4 ' : 'px-1.5 text-xs leading-5 ') + className}>
      overstock
    </span>
  );
}
