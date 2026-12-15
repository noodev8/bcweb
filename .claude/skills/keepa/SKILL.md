---
name: keepa
description: Amazon from the RANKING side, through Keepa — find new brands to approach for an account. Pulls Keepa's Fashion Best Sellers list (today's or a past month's), turns it into a brand sheet (shoe brands in the top 10k / 50k / 100k / 200k we don't carry, with sellers and Buy Box), finds Amazon shops like ours and the brands they carry, says who sells a brand in the UK (business name, address), and holds the whole list in the database (names, Buy Box, sellers, rank, style, reviews). A spreadsheet in Downloads; nothing goes in the database. Use when the owner asks to "pull the Fashion list", "run Keepa", "which brands rank on Amazon that we don't carry", "top 10k / 50k / 200k on Amazon", "shops like ours", "who sells <brand> on Amazon", "who is seller A3R36S", "is Keepa on", or "what Keepa lists have we got".
---

# Keepa — new brands from Amazon's rankings

What it's for (owner, 2026-12-13): "flip this on its head … look at it from the Amazon ranking point of view … My job would then see
if I can source." The supplier reports start from a supplier's range; this starts from Amazon's Fashion rank and finds **brands we
don't carry** — Shepherd slippers (Fashion 10,672, sold out before Christmas) is the kind of find. **Only the overall Fashion rank
matters** ("Best Sellers Rank: 399,528 in Fashion"), never the sub-category's. Rank alone mostly surfaces Chinese own labels we can't
buy, so the sheet shows **sellers**: one seller is usually the brand itself; two or more = others buy it in wholesale.

Everything runs from `bcweb-server`: `node scripts/keepa.js <command>` (header has every detail; Keepa calls only through
`utils/keepaApi.js`). **Read only** — it writes `keepa-data/` (repo root, gitignored: the repo is public) and a spreadsheet in Downloads.

## Keepa is a month-at-a-time subscription

The owner subscribes and cancels as needed (Starter, €49 a month, 20 tokens a minute — owner: "it's the tokens per month that worries
me", time is fine, overnight is OK). So:
- **Keepa off is normal.** A command that needs Keepa then prints one line ("Keepa is off — subscribe at keepa.com/api …") and stops.
  Say so plainly; offer what works without it (`brands` on a stored list, `lists`).
- **Not set up on this machine** → `KEEPA_API_KEY` is missing from `bcweb-server/.env`. The owner pastes it there (keepa.com → API →
  Your key) — never ask for the key in chat and never copy it out of the browser.
- **The data is in the database** (owner, 2026-12-13): the lists (`fashion_list`), items, Keepa reads and rank readings — any machine with BCWEB's `.env` works on them, nothing to copy. `keepa-data/` (per machine, gitignored) is only a cache: Keepa's raw record per item (lets a new column be filled free — lost = pay again for that column) and the brand sheet's Amazon / offers reads (lost = a slower re-run). A list file on this machine is copied into the database the first time it is used.
- **Spending tokens needs `--go`.** Without it a paid command prints what it would cost and stops. Run the dry run first, tell the
  owner the cost in one line, then `--go` — the owner already said yes to the job by asking for it, so no second question for a
  cost under ~200 tokens; above that, say the cost and ask. Each run ends with the tokens used and what's left — pass it on.
- Tokens last 60 minutes, so the Starter plan never holds more than 1,200 at once; the scripts wait for the refill (minutes).

## Look again before pulling again (owner, 2026-12-13: "so we dont have to re-run every time we analyse")

Every pull is kept, dated, never overwritten: `keepa-data/fashion-<date>.json` (Keepa's list), `….amazon.json` (each style's brand,
title, Fashion rank and group as read that day) and `….offers.json` (sellers / Buy Box). So, cheapest first:
1. **A question about the figures** ("which slipper brands were in the top 10k", "how many styles has Hotter") — answer from those
   files or the spreadsheet in Downloads. Nothing run.
2. **A different cut** (`--top 50000`, `--all-groups` for bags and clothes, `--compare` with a past list) — `brands` again on the
   same list: it reads nothing it has already read, so the sheet is back in seconds (except offers for brands not yet read).
3. **Fresher ranks** — a new `fashion --go` (50 tokens) and a new overnight `brands`. The stored ranks are a snapshot of the read
   day; say that date. Unlike `supplier-data/` (latest only), old pulls stay — they are the history for `--compare`.

## Commands — pick the one that answers the question

| Ask | Command | Keepa tokens | Time |
|---|---|---|---|
| "Is Keepa on?" | `status` | 1 | seconds |
| "What lists have we got?" | `lists` | 0 | — |
| "Pull the Fashion list" | `fashion --go` | 50 | seconds |
| "Last November's list" (any of the last 36 months, not the current one) | `fashion --month 11 --year 2025 --go` | 50 | seconds |
| "Which brands rank that we don't carry?" | `brands` (newest Fashion list) — `--top 50000` for a quicker, shorter run | **0** | ~3 h for 200k (overnight), saved as it goes |
| "…and did they rank last winter?" | `brands --compare fashion-2025-11` | 0 | + the past list's own Amazon read |
| "Shops like ours" | `shops --go` | ~60 | a minute |
| "Who sells Shepherd?" | `who-sells "Shepherd" --go` | ~60 | a minute |
| "Who is seller A3R36S…?" | `seller <ID> --go` | 1 each | seconds |
| "Where's the item store up to?" | `items --status` | 0 | seconds |
| "Names" for new places / "fresh ranks" for a band | `items --rank-today` (every place with no name yet — after a new list, only the new entrants) · `items --rank-today --from 190000 --to 195000` (any band) | **0** (our Amazon access) | 5k ≈ 5 min · 200k ≈ 3 h |
| "Start / watch / stop the read on the VPS", "how is the (Amazon / Keepa) database load going" (= the free names + prices reads, not the reviews) | follow `docs/keepa-vps-run.md` (the owner points Claude on the VPS at it) | 0 | — |
| "Reviews" — stars + review count (owner, 2026-12-14) | `items --reviews` (top down, only items not read yet) · `--refresh 90` (again) · `--from/--to/--max` · dry run first, then `--go` | **~1.7 an item** (Keepa rating option) → `fashion_review_read` | 20 tokens a minute: 500k ≈ 29½ days |
| "Price and sellers" for the list (free) | `items --prices` (all) · `--from 1 --to 50000` (a band) | **0** (our Amazon access, getCompetitivePricing) | ~9½ items a second: 500k ≈ 15 h |
| "Group into styles" (owner, 2026-12-15) — parent ASIN + colour + size | `items --parents` (places 1–200k with no style yet) · `--from/--to` (a band) | **0** (our Amazon access, catalog) | ~18 items a second: 200k ≈ 3 h; ONE read per item — after a new list, only new entrants |

- **`items`** — the list in the DATABASE (fashion_item / fashion_rank / fashion_price_read / fashion_review_read through
  `utils/fashionStore.js`, THE copy): names / brand / group (`--rank-today`), Buy Box / new offers / rank (`--prices`, its own Amazon
  limit — never the offers call the Buy Box screen uses), style = parent ASIN + colour + size (`--parents`), stars + reviews
  (`--reviews`, the one Keepa read). **Keepa's product read (sales figures, "bought in past month", rank drops) and `monthly` were
  REMOVED** (owner, 2026-12-15) with their table. **NO MORE KEEPA BEYOND THE LIST** (owner, 2026-12-13) except reviews; a NEW list
  = Keepa for new entrants only. **CSV only on request** (owner, 2026-12-13): `items --csv` → `Downloads\Amazon Fashion items <list
  date>.csv`. Answer the owner's questions from the DATABASE (fashion_* tables, read only). **Start / watch / stop**: start a long
  read in the background; position = `items --status` (any machine); stop = create `keepa-data/STOP` on the machine running it —
  never kill it. What is left to read comes from the database, so a run on the VPS carries on from one here.

- **`brands`** reads each style of the list on Amazon (free, our own access) — brand, Fashion rank today, Amazon's display group —
  and keeps **shoes only** (`--all-groups` for all of Fashion: bags, clothes…). A long run is resumable: run the same command again
  and it carries on. Offers (Buy Box, FBA / FBM sellers, Amazon sells) are read for the best style of each brand we don't carry,
  best first, up to `--offers-max` (default 2,000 brands, ~20 min). For a **past month's** list the rank is the style's place in that
  month's list (Amazon can't say what a rank was then) — the sheet says which.
- **`shops`** = our own seller record's top-5 overlapping shops + Keepa's Seller Finder (shops whose listings overlap ours), each
  with its top 10 brands. Brands several such shops carry and we don't are proven wholesale brands for a shop like us.
- **`who-sells`** finds sellers with the brand among their top 10 brands — a brand's UK distributor often sells on Amazon too, and
  its business name / address is the company to ring.
- **`seller <ID>`** answers "who is seller A3R36S…" (the IDs in the Buy Box screen's offers) — name, business, address, top brands,
  1 token each.

## Reporting

- **Keepa's sales figures are NOT used** (owner, 2026-12-15: "We are not interested in keepa estimated sales … The 2700 is of no
  use to us") — removed with their table. Selling power = the Fashion rank (our own
  read); price = the Buy Box (fashion_price_read); styles = fashion_item.parent_asin (`items --parents`, one read per item).
- **Sourcing look (owner, 2026-12-15):** any Fashion group we can profit on (shoes, clothing, bags, slippers…), top 200k, Buy Box
  £40+ first (then £25–40). Count by STYLE (parent), never by ASIN. Brands we carry = real accounts (several styles stocked / on
  Amazon), not a one-off style. Margin is a guess: the Buy Box is the selling price — a Buy Box far below the list price (deep
  discount) is flagged as no profit left. Short lists first, to check the direction.

- Lead with the brands worth a call: **not carried, ranked well (top 50k), two or more sellers**. One line each — brand, styles in
  the top 10k / 50k, best style and its Buy Box, sellers. Then say how many more are in the sheet. One decision at a time.
- Say the dates: when the list was pulled (Keepa) and that ranks are Amazon's today (or the month's place, for a past list).
- Own labels (one seller, odd names, £10–20 Buy Box) are noise — mention the count, don't list them. They can have 2–3 sellers
  too (the 2026-12-13 test: EverFoams, Litfun), so judge by the name and price as well as the seller count.
- No links to pricing or ordering, no sales figures of ours (Prospects' rule) — this is a sourcing look. A brand worth chasing can go
  on Prospects by hand.

## Not here (on purpose)

Deals, lightning deals, price alerts / webhooks, graph images, rivals' stock levels, product search and barcode lookups (Amazon's
own access does those free) — owner, 2026-12-13: "no need to have all of their features as that would be noise". No screen, no
cron, no database table. Keepa's own chat connector (keepa.com/mcp) is an option the owner may add later for one-off questions.
