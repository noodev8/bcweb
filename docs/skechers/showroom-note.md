# Skechers — St Albans showroom (TEMP NOTE)

Written 2026-11-29. Meeting is about **late January 2027**. Before it: re-run the Amazon check and turn this into a report.
Status: notes only, nothing changed in BCWEB. TEMP — delete this folder and bcweb-server/scripts/skechers-amazon-check.js once the report is done.

## Where we stand
- Sold Jul 2025 – Nov 2026. We **hold no Skechers stock now** (a clean start).
- Brands screen leaves Skechers out entirely (owner decision 2026-08-27, "not trading forward"). This needs revisiting if we carry on.
- Owner: the shop is not the focus. It only stocks men's trainers for walk-in asks. **The real question is Shopify and Amazon.**
- **Men's is the lean.** Online, men's sold 105 pairs against women's 35. Women's lost on both channels.

## History: online, men's (Amazon + Shopify)
| | Amazon | Shopify |
|---|---|---|
| Pairs | 71 | 34 |
| Avg price | £58 | £54.50 |
| Per pair at the old cost (£38.50) | −£3.76 | £0.00 |
| Per pair with the 10% forward-order discount (£34.65) | ~£0 | ~+£3.90 |
| Break-even price with 10% off | ~£56.50 | ~£49 |
| Returns | 13% | 6% |

- RRP was £80. We averaged about 30% off, and that's the whole problem.
- Each extra £1 on the price adds about £0.68 of profit on Amazon and about £0.83 on Shopify.
- Shopify profit **excludes Google Ads**, so the real margin is thinner than it shows.

## Styles that made money online
| Code | Name | Pairs | Avg price | Per pair |
|---|---|---|---|---|
| 205517-CDB | Men's Garza Rowan | 11 | £75 | +£2.94 (Amazon +£35 over 9 pairs) |
| 232457-DKNV | Men's Summits High Range | 7 | £54 | +£1.84 (Shopify only) |
| 205334-BBK | Men's Pollard Osgood | 13 | £70 | +£0.24 (Shopify +£16) |

Worst: **233103 Slip-ins Relaxed Fit Equalizer** (men's, our best seller) lost about £8.50 a pair on Amazon. **Avoid it.**

## Amazon live check — 2026-11-29 (cost at £34.65)
| Style | Fashion rank | Buy Box | Profit/pair | Verdict |
|---|---|---|---|---|
| 205517 Garza Rowan | ~63k (sells OK) | £84–86 on Black 11, Amazon itself at £85.77 | ~+£14.60 | **Amazon ✅** (Brown 7.5: Amazon at £55, no Buy Box, so check per colour) |
| 205334 Pollard Osgood | ~640k (barely sells) | £89–£121, only resellers posting it themselves (FBM) | +£18 to +£35 on paper | **Shopify.** High prices but almost no demand |
| 232457 Summits High Range | **157** (huge) | **£45–£61, Amazon itself holds it** | −£7.50 to +£1.70 | **Shopify only.** Can't beat Amazon |

Limits: one moment in time, one or two sizes per colour, last season's codes.

## Rules to take into the meeting
1. Amazon only where the Buy Box holds **about £65 or more** and Amazon itself isn't selling cheap. Otherwise Shopify only.
2. Men's casual leather (like Garza Rowan) for Amazon. The big Slip-ins sellers (Summits, Equalizer) are Shopify or nothing.
3. Ask the rep for this season's versions or closest replacements of 205517, 205334 and 232457. Also ask about:
   - a minimum online price (MAP): does Skechers enforce one?
   - colours or styles sold only through independent shops
   - settlement terms on top of the 10%
4. Buy small and treat it as a test.

## Before the meeting (to do)
- [ ] Re-run the Amazon check (below) on the same three codes and any new codes the rep sends ahead.
- [ ] Write the report from this note.

### How to re-run
```
cd bcweb-server
node scripts/skechers-amazon-check.js 205517 205334 232457
```
Read only (SP-API catalogue search + offers; writes nothing). Pass any Skechers style codes. Profit is worked out at the £34.65
cost. Change `COST` at the top if the terms change.
