/*
=======================================================================================================================================
Module: utils/shopifyColour.js — THE copy of "which colour does a product go under on the shop's Colour filter"
=======================================================================================================================================
Purpose: The shop's Colour filter (Search & Discovery → Filters → "Colour") reads the product metafield custom.colour. BCWEB never
         sent it, so every product put on Shopify had its colour typed by hand afterwards, and the odd one was missed — 20 live
         products had none on 2026-12-13 and didn't show when a customer filtered by colour (filled by hand that day). Owner,
         2026-12-13: "have BCWEB fill the colour from the title".

THE RULE: the LAST colour word in title.shopifytitle ("… Leather Shoes Navy", "… Slippers Navy Combi", "… Sandals White Regular Fit"),
mapped onto a colour the filter already offers. Only on a NEW product (utils/shopify.js → upsertProduct, after the create) — never
on an edit, so a colour picked by hand (Emmy Chesnut → Tan) is never overwritten. No colour word in the title = left blank, and the
push result says so (colour: null), to be typed in Shopify as before.

FILTER_COLOURS are the 17 values on the filter on 2026-12-13 — a product only ever goes under one of them, so the filter grows no
near-duplicates ("Gray" next to "Grey"). WORDS maps a title word onto one of them, read off the colours chosen BY HAND for the titles
the 17 don't cover (2026-12-13: Sandcastle → Beige 4 of 4, Pecan → Brown 3 of 3, …) plus Pewter → Silver (owner, 2026-12-13).
Words the hand choices were split on get the commoner pick — "a guess is fine, not a big deal for the odd colours" (owner,
2026-12-13): Latte → Grey (Grey ×2, Silver), Chestnut / Chesnut → Brown (Brown, Tan), Cream → White (Beige ×2, White ×2 — the
owner's pick that day), Eggshell → White (Beige, White ×2), Khaki → Green (Beige, Green ×3), Rose → Pink (White, Pink ×3).

Checked against all 324 styles on Shopify, 2026-12-13: every one gets a colour, 298 of them (92%) the one already set by hand.
The other 26 are mostly two-colour titles or the split words above, where the hand pick went the other way ("Sand Brown" →
Beige by hand, Brown here; "Dark Blue Navy" → Blue by hand, Navy here) — still a fair colour, and only ever on a new product,
where it can be changed in Shopify.

To add a colour the filter doesn't have yet, add it to FILTER_COLOURS (it then appears as a new filter option once a product has it).
=======================================================================================================================================
*/

const FILTER_COLOURS = ['Black', 'Brown', 'White', 'Blue', 'Grey', 'Beige', 'Navy', 'Green', 'Taupe', 'Tan', 'Pink', 'Red',
  'Gold', 'Silver', 'Purple', 'Nude', 'Yellow'];

const WORDS = {
  gray: 'Grey',
  pewter: 'Silver',                                                                         // owner, 2026-12-13
  sandcastle: 'Beige', stone: 'Beige', coin: 'Grey', pecan: 'Brown', chocolate: 'Brown',   // as set by hand on the live products
  bark: 'Brown', olive: 'Green', burgundy: 'Red', popcorn: 'Yellow',
  // Hand picks were split on these — a guess is fine (owner, 2026-12-13): the commoner pick, else the owner's that day.
  cream: 'White', eggshell: 'White', khaki: 'Green', rose: 'Pink', latte: 'Grey', chestnut: 'Brown', chesnut: 'Brown'
};

const BY_LOWER = new Map(FILTER_COLOURS.map((c) => [c.toLowerCase(), c]));

/** The filter colour for a Shopify title, or null when no word in it names one. Reads from the END ("Stone Coin" → Coin → Grey). */
function colourFromTitle(title) {
  const words = String(title || '').split(/[^A-Za-z]+/).filter(Boolean).reverse();
  for (const w of words) {
    const l = w.toLowerCase();
    const c = BY_LOWER.get(l) || WORDS[l];
    if (c) return c;
  }
  return null;
}

/** The metafieldsSet input for one product — custom.colour is a list field on this shop (one value). */
function colourMetafield(productId, colour) {
  return { ownerId: productId, namespace: 'custom', key: 'colour', type: 'list.single_line_text_field', value: JSON.stringify([colour]) };
}

module.exports = { FILTER_COLOURS, colourFromTitle, colourMetafield };
