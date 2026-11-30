/*
Component: OverstockTag  (THE OVERSTOCK TAG — owner, 2026-11-30, docs/overstock/PLAN.md decision 8)
Purpose: "I just want to see an overstock tag so I know my mindset for pricing. Once it is not overstocked, the tag simply isn't there."
         One small tag, the same look on every price screen (Amazon cards / list / drill, Buy Box cards, Shopify cards, Style price).
         It shows the Stock ladder's Overstocked label TODAY (server utils/stockLadder.js → overstockedCodes) — live, nothing stored,
         display only: it blocks nothing and suggests nothing. Small tag, no band or tint (colour restraint).
*/

const WHY = 'Overstocked today (Stock ladder): over 4 months’ worth held, or 30+ days here with no sale and 2+ pairs. A low price may be a deliberate markdown.';

export default function OverstockTag({ className = '' }: { className?: string }) {
  return (
    <span title={WHY}
      className={'inline-block rounded border border-amber-400 px-1.5 text-xs font-medium leading-5 text-amber-800 ' + className}>
      overstock
    </span>
  );
}
