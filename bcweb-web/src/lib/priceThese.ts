/*
=======================================================================================================================================
Module: lib/priceThese.ts  (PRICE THESE — THE copy; owner 2026-11-29)
=======================================================================================================================================
Purpose: Inventory's "Price these: Shopify · Amazon" by the style count — the price cards for EVERY style on screen, not just the
         selected one (owner: "I want them all"). It hands over the on-screen group ids (?g=a,b,c), not the search words: the Inventory
         filter is steps, excludes, size, commands and cuts, which no card list can re-run, so the ids are the only way the cards are
         exactly what you were looking at.

THE CAP: up to PRICE_THESE_MAX styles (owner: "20 is good"). Over it the buttons grey out with "narrow to 20" — the list itself is
         never limited; the cap is a sitting's worth, and keeps the Amazon cards under their 500-size safety cap. The server's own cap
         (utils/listLimit.js → parseStyleList, 50) is a safety net only.

A SEPARATE BUTTON, never the product menu's (ProductNavCards greys until a row is picked; one button meaning "this style" or "all of
         them" depending on the selection is the "right 95% of the time" control its header warns against). The count beside it says
         what you'll get.

The cards' order is their own (due first, then most stock), each walked start to end: a not-due card's Leave is "Next" (nothing
         written, its review date kept), as on the search cards.
=======================================================================================================================================
*/

export const PRICE_THESE_MAX = 20;

export function priceTheseHrefs(groupids: string[], from: string, back: string) {
  const g = encodeURIComponent(groupids.join(','));
  const f = encodeURIComponent(from);
  const b = encodeURIComponent(back);
  return {
    shopify: `/pricing/cards?g=${g}&from=${f}`,
    amazon: `/amz/search-cards?g=${g}&from=${f}&back=${b}`,
  };
}

/** The card screens' heading for a ?g= list: one style by name, several by count. */
export function priceTheseTitle(g: string) {
  const n = g.split(',').filter(Boolean).length;
  return n > 1 ? `${n} styles` : `Style ${g}`;
}
