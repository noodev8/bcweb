/*
=======================================================================================================================================
Module: utils/listLimit.js
=======================================================================================================================================
Purpose: One source of truth for how many rows the WINNERS / LOSERS lists return (Shopify + Amazon, four routes).

Why it exists: those lists used to default to the top 10, which was an arbitrary shortlist size — the operator would clear it and the
list would silently refill, so "10" told them nothing about how much work the segment actually held. The lists are now "show the whole
qualifying set" (today the biggest real list is ~30 rows), with a LIMIT kept purely as a safety net so a pathological segment can never
dump thousands of rows into the browser. Keeping the numbers here stops the four routes drifting apart.

parseListLimit(raw): clamp a client-supplied ?limit= into [1, MAX_LIST_LIMIT]; anything absent/non-numeric falls back to the default.
parseStyleList(raw): a ?g= of one or more group ids, comma-separated (Inventory's PRICE THESE, owner 2026-11-29 — the cards for the
                     styles on screen), lowercased, blanks dropped, at most MAX_STYLE_LIST. [] = no narrowing. The screen's own rule
                     (20 styles a sitting) lives in bcweb-web/src/lib/priceThese.ts; this cap is only a safety net.
=======================================================================================================================================
*/

const DEFAULT_LIST_LIMIT = 100;   // effectively "everything" for today's data — a cap, not a shortlist size
const MAX_LIST_LIMIT = 500;       // hard ceiling, even if a client asks for more

function parseListLimit(raw) {
  const n = Number.parseInt(raw, 10);
  if (!(n > 0)) return DEFAULT_LIST_LIMIT;
  return Math.min(n, MAX_LIST_LIMIT);
}

const MAX_STYLE_LIST = 50;        // safety cap on a ?g= style list (the screen sends at most 20)

function parseStyleList(raw) {
  if (typeof raw !== 'string') return [];
  return [...new Set(raw.slice(0, 4000).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, MAX_STYLE_LIST);
}

module.exports = { parseListLimit, parseStyleList, DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT, MAX_STYLE_LIST };
