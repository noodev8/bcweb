"""
=======================================================================================================================================
Script: supplier-amazon-report-xlsx.py — writes the supplier vs Amazon spreadsheet (owner, 2026-12-11)
=======================================================================================================================================
Called by scripts/supplier-amazon-report.js (via PYTHON_BIN) with the data it gathered: <data.json> <out.xlsx>. Layout agreed with
the owner on the first Strive run (Downloads\\Strive vs Amazon 2026-12-11.xlsx):
  Styles — one row per style/colour, best Amazon rank first: we stock / our pairs / our FBA / supplier sizes in stock / rank + band /
           Buy Box and OUR price for the best-ranked size (owner asked for both) / our price range / FBA · FBM sellers / Amazon sells.
  Sizes  — every size: barcode, supplier in stock, our code / pairs / Amazon price, ASIN, rank.
A colour whose every barcode belongs to another colour (Strive's site reuses them, e.g. Talia "Latte/White") is flagged, not counted
as ours twice. West Midland (2026-12-12) adds its cost as a last column on Styles (only when the range carries one), and a colour
matched on Amazon by style number / name instead of barcode says so in the Note. Plain Arial, no colour bands (owner's colour restraint). Values only — a snapshot, nothing to recalculate.
=======================================================================================================================================
"""
import json
import sys
from collections import OrderedDict
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment
from openpyxl.utils import get_column_letter

data_file, out_file = sys.argv[1], sys.argv[2]
d = json.load(open(data_file, encoding='utf-8'))
sup, solid, urgent = d['supplier'], d['rank_solid'], d['rank_urgent']
rng, best = d['range'], {b['k']: b for b in d['best']}
has_cost = any(r.get('cost') is not None for r in rng)

groups = OrderedDict()
for r in rng:
    groups.setdefault(r['h'] + '|' + r['colour'], []).append(r)
first_owner = {}
for k, rs in groups.items():
    for r in rs:
        first_owner.setdefault(r['barcode'], k)


def size_key(s):
    try:
        return float(s.replace('UK ', ''))
    except ValueError:
        return 99


rows = []
for k, rs in groups.items():
    rs = sorted(rs, key=lambda r: size_key(r['size']))
    owners = {first_owner[r['barcode']] for r in rs}
    dup_of = list(owners)[0].split('|', 1)[1] if (k not in owners and len(owners) == 1) else None
    ours = [r for r in rs if r.get('our_code')] if not dup_of else []
    b = best.get(k)
    o = (b or {}).get('offers') or {}
    b_row = next((r for r in rs if b and r['barcode'] == b['barcode']), None)
    prices = [r['our_price'] for r in ours if r.get('our_price')]
    avail = [r['size'] for r in rs if r['avail']]
    rank = b['rank'] if b and b['rank'] and b['rank'] > 0 else None
    rows.append([
        rs[0]['title'], rs[0]['colour'], 'Yes' if ours else 'No', ours[0]['our_group'] if ours else '',
        sum(r.get('our_pairs') or 0 for r in ours) if ours else None,
        sum(r.get('our_fba') or 0 for r in ours) if ours else None,
        f"{len(avail)} of {len(rs)}", ', '.join(avail), rank,
        f'Urgent (≤{urgent // 1000}k)' if rank and rank <= urgent else f'Ranked (≤{solid // 1000}k)' if rank and rank <= solid else '',
        f"{sum(1 for r in rs if r.get('asin'))} of {len(rs)}", b['size'] if b else '', o.get('buybox'),
        b_row.get('our_price') if (b_row and not dup_of) else None,
        (f"{min(prices):.2f}" if min(prices) == max(prices) else f"{min(prices):.2f}–{max(prices):.2f}") if prices else '',
        o.get('fba'), o.get('fbm'), ('Yes' if o.get('amazon') else 'No') if o.get('amazon') is not None else '',
        b['asin'] if b else '',
        f"Same barcodes as {dup_of} on {sup}'s site" if dup_of else ('Not found on Amazon' if not b else ('; '.join(filter(None, [
            'On Amazon, no rank' if not rank else '',
            f"matched by {b['match']}, not barcode" if b.get('match') else ''])))),
    ] + ([rs[0].get('cost')] if has_cost else []))
rows.sort(key=lambda r: (r[8] is None, r[8] or 0, r[19] == 'Not found on Amazon', r[0], r[1]))

FONT = 'Arial'
wb = Workbook()
ws = wb.active
ws.title = 'Styles'
cols = [('Style', 28), ('Colour', 18), ('We stock', 9), ('Our style code', 20), ('Our pairs', 9), ('Our FBA', 8),
        (f'{sup} in stock (sizes)', 12), (f'{sup} sizes in stock', 26), ('Amazon rank (Fashion)', 12), ('Rank band', 15),
        ('Sizes on Amazon', 10), ('Best-ranked size', 10), ('Buy Box £ (that size)', 11), ('Our price £ (that size)', 11),
        ('Our price £ (our sizes)', 13), ('FBA sellers', 8), ('FBM sellers', 8), ('Amazon sells', 9), ('ASIN', 13), ('Note', 32)]
if has_cost:
    cols.append((f'{sup} cost £ (sale price if on sale)', 12))
ws.append([f"{sup} range vs Amazon — {d['date']}. {sup} stock from {d.get('source') or 'its website'}; Amazon via the Selling Partner API (rank = Fashion best "
           f"sellers, shared by a style's colours; Buy Box for each colour's best-ranked size). Read only — nothing marked; the supplier range is kept per machine in supplier-data/."])
ws.append([c[0] for c in cols])
for r in rows:
    ws.append(r)
for row in ws.iter_rows():
    for c in row:
        c.font = Font(name=FONT, size=10)
ws['A1'].font = Font(name=FONT, size=10, italic=True, color='666666')
for i, (h, w) in enumerate(cols, 1):
    cell = ws.cell(row=2, column=i)
    cell.font = Font(name=FONT, size=10, bold=True)
    cell.alignment = Alignment(wrap_text=True, vertical='bottom')
    ws.column_dimensions[get_column_letter(i)].width = w
for r in range(3, ws.max_row + 1):
    ws.cell(row=r, column=9).number_format = '#,##0'
    ws.cell(row=r, column=13).number_format = '0.00'
    ws.cell(row=r, column=14).number_format = '0.00'
    if has_cost:
        ws.cell(row=r, column=21).number_format = '0.00'
ws.row_dimensions[2].height = 42
ws.freeze_panes = 'C3'
ws.auto_filter.ref = f"A2:{get_column_letter(len(cols))}{ws.max_row}"

s2 = wb.create_sheet('Sizes')
scol = [('Style', 28), ('Colour', 18), ('Size (UK)', 8), ('Barcode', 15), (f'{sup} in stock', 9), ('Our code', 22), ('Our pairs', 8),
        ('Our Amazon price £', 11), ('ASIN', 13), ('Amazon rank', 11)]
s2.append([c[0] for c in scol])
for k, rs in groups.items():
    for r in sorted(rs, key=lambda r: size_key(r['size'])):
        s2.append([r['title'], r['colour'], r['size'], r['barcode'], 'Yes' if r['avail'] else 'No', r.get('our_code') or '',
                   r.get('our_pairs'), r.get('our_price'), r.get('asin') or '', r['rank'] if r.get('rank') else None])
for row in s2.iter_rows():
    for c in row:
        c.font = Font(name=FONT, size=10)
for i, (h, w) in enumerate(scol, 1):
    s2.cell(row=1, column=i).font = Font(name=FONT, size=10, bold=True)
    s2.column_dimensions[get_column_letter(i)].width = w
for r in range(2, s2.max_row + 1):
    s2.cell(row=r, column=4).number_format = '0'
    s2.cell(row=r, column=8).number_format = '0.00'
    s2.cell(row=r, column=10).number_format = '#,##0'
s2.freeze_panes = 'C2'
s2.auto_filter.ref = f"A1:J{s2.max_row}"
wb.save(out_file)

ranked = [r for r in rows if r[8]]
print(f"[report] {len(rows)} style/colours, {len(ranked)} ranked, {sum(1 for r in ranked if r[8] <= solid)} within {solid // 1000}k "
      f"({sum(1 for r in ranked if r[8] <= urgent)} within {urgent // 1000}k); we stock {sum(1 for r in rows if r[2] == 'Yes')}")
