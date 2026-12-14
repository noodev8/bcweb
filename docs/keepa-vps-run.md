# Amazon Fashion read on the VPS — instructions for Claude

The owner points Claude on the VPS at this file to start, watch and stop the Amazon Fashion read. Read it all before running anything.
Background: CLAUDE.md (Keepa line) and `.claude/skills/keepa/SKILL.md`. Written 2026-12-13.

## What this is

Keepa gave us Amazon's Fashion Best Sellers list — 500,000 places, in the database (`fashion_list`). **Nothing more is bought from
Keepa** (owner, 2026-12-13). The details are read FREE through our own Amazon access and saved in the database as they are read:

| Read | Command | Gives | Pace |
|---|---|---|---|
| Names and ranks | `items --rank-today` | brand, title, group, Fashion rank (catalog call) — every place with NO NAME yet | ~18 a second — 300k ≈ 4½ h |
| Price and sellers | `items --prices` | Buy Box £, new offers, Fashion rank (getCompetitivePricing) | ~9½ a second — 500k ≈ 15 h |

Places 1–200,000 already have names and ranks (read 2026-12-13), so the names read does the other ~300,000. The two reads use different Amazon limits, so **run them side by
side**. Neither uses Keepa tokens. The price read never touches the offers call the hourly Buy Box read depends on — do not swap it
for the offers call.

## Where

- Repo copy (start Claude here, so it sees CLAUDE.md and the skill): `/apps/bcweb`
- Run the script from the production copy (it has the `.env`): `/apps/production/bcweb-server`
- Cache, logs and stop files: `/apps/production/keepa-data/` (created by the first run; `mkdir -p` it first for the logs)

## Before starting — check, don't change

1. The deploy is done: `/apps/production/bcweb-server/scripts/keepa.js` has `--prices` in it (`grep -c "items --prices" scripts/keepa.js`).
2. The database has the list: `node scripts/keepa.js lists` shows `fashion-2026-12-13 … 500,000 places`.
3. Nothing is already running: `pgrep -af "keepa.js items"` prints nothing. **Never start a second copy of the same read.**

If any check fails, stop and tell the owner — don't fix the server yourself.

## Start (only when the owner says start)

```
cd /apps/production/bcweb-server
mkdir -p ../keepa-data
nohup node scripts/keepa.js items --rank-today >> ../keepa-data/names.log 2>&1 &
nohup node scripts/keepa.js items --prices >> ../keepa-data/prices.log 2>&1 &
nohup node scripts/keepa.js items --reviews --go >> ../keepa-data/reviews.log 2>&1 &   # PAID (Keepa tokens) — only when the owner asks for the reviews read
```

Then show the owner the first lines of each log (`tail -3 ../keepa-data/names.log ../keepa-data/prices.log`) once they appear.
Either read can be started alone if the owner only asks for one.

## Progress (when the owner asks)

**"How's the load going" / "the Amazon database load" / "the Keepa load" = the two FREE reads above** (names + prices, our own
Amazon access, hours). Answer about those first. The paid reviews read (`items --reviews --go`, Keepa tokens, ~30 days) is a
separate, slow extra: give it one line at the end, never as "the load". The names and prices are what the owner works from.
(2026-12-14: Claude answered with only the reviews read, "28 days", when the free reads had finished at lunchtime. Don't repeat that.)

Check all three, in this order:

1. **What is running:** `pgrep -af "keepa.js items"`. If a read is not listed, it has finished or been stopped.
2. **Logs:** `tail -3 /apps/production/keepa-data/{names,prices,reviews}.log`. Neither free read prints a "finished" line. A read
   that is no longer running and whose last line is `N / N` (prices: `up to place 500,000`) has finished. `stop asked (STOP file)` /
   `STOPPED` means it was stopped (often then restarted, so read the WHOLE log, not just the tail: one job can be several runs).
3. **The database:** coverage of the WHOLE newest list. Don't use "today" alone, because a run that crosses midnight saves its reads
   under two dates.

```
cd /apps/production/bcweb-server
node -e "require('dotenv').config();const {pool}=require('./database');(async()=>{const r=await pool.query(\"WITH l AS (SELECT list_name FROM fashion_list_info ORDER BY pulled_on DESC, loaded_at DESC LIMIT 1), p AS (SELECT f.place, f.asin FROM fashion_list f JOIN l USING (list_name)) SELECT (SELECT list_name FROM l) list, count(*)::int places, count(i.asin) FILTER (WHERE COALESCE(i.title,'')<>'')::int named, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM fashion_price_read r WHERE r.asin=p.asin AND r.read_on >= (SELECT pulled_on FROM fashion_list_info JOIN l USING (list_name))))::int priced, (SELECT max(read_on)::text FROM fashion_price_read) last_price_day FROM p LEFT JOIN fashion_item i ON i.asin=p.asin\");console.log(r.rows[0]);await pool.end();})()"
```

**Done** = `named` and `priced` are about equal to `places`. About 1,100 of the 500k get no name, probably because Amazon doesn't
return those listings (not checked). Reviews position: `node scripts/keepa.js items --status` (last line).

Report like this: names X / 500k and prices Y / 500k, each finished (when) or running (where it is, and when it should finish at
its pace), then one line on reviews (place reached, ~17,800 a day).

## Stop (when the owner says stop) — never kill the process

Create a stop file; the run stops within ~5 seconds, after saving what it has read:

```
touch /apps/production/keepa-data/STOP          # stops EVERY read (one file for all — owner, 2026-12-14)
```

The log then ends with `STOPPED — everything read so far is saved`. Stop files are cleared by the next start.

## Carry on (when the owner says start again)

Run the same start command again. Each read skips what it has already read **that day**. Note the day: the price read started on
one day and restarted the next day reads everything again (a new day's reading — the history). If the owner only wants it finished,
not re-read, start it with `--from <the place it reached>` (the last `up to place` in the log).

## Refreshing later (weeks or months on)

Everything is kept per item (ASIN) with the day it was read, so a refresh ADDS readings — the history grows; nothing is replaced.

**Fresh figures for the same list** (the usual refresh) — only the price read; it gives Buy Box, sellers AND the rank for every
place. Names don't change, so the names read is not needed.

```
nohup node scripts/keepa.js items --prices >> ../keepa-data/prices.log 2>&1 &      # ~15 h, free
```

**A new list, to catch new entrants** (every few months — the owner decides):
1. The owner switches Keepa on for a month. Pull the new list ON THE PC (it costs 50 tokens — ask the owner first):
   `node scripts/keepa.js fashion --go` → saved as `fashion-<today>` in the database. Keepa can be cancelled again straight after.
2. Names for the NEW entrants only — the names read with no places reads just the places that have no name yet; items already known
   keep their names and history (their place moves to the new list):
   `nohup node scripts/keepa.js items --rank-today >> ../keepa-data/names.log 2>&1 &`
3. Prices for the new list: `nohup node scripts/keepa.js items --prices >> ../keepa-data/prices.log 2>&1 &`

Both commands use the NEWEST list by default. An older list: put its name after `items` (`items fashion-2026-12-13 --prices`).

## Don't

- Don't run anything with `--go` (it spends Keepa tokens) unless the owner asks for it. The reviews read is the only one, and only while Keepa is paid up (to 13 Jan 2027).
- Don't run `items --csv` unless the owner asks for an extract (it writes to Downloads on the PC; on the VPS give `--out <path>`).
- Don't change the code, the crontab or the database schema from the VPS — tell the owner and do it on the PC.
