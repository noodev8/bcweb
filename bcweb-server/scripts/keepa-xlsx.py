"""
=======================================================================================================================================
Script: keepa-xlsx.py — writes the /keepa spreadsheets (owner, 2026-12-13)
=======================================================================================================================================
Called by scripts/keepa.js (via PYTHON_BIN) with <data.json> <out.xlsx>. Two kinds:
  brands — Brands (one row per brand: we carry, styles in the top 10k / 50k / 100k / 200k, best rank and style, Buy Box and sellers
           on that style, Amazon sells, a past list's count when compared) and Styles (every style, best first).
           Brands we don't carry first; a brand on ONE seller only is noted — usually the brand selling its own stock.
  shops  — Brands (the brands shops like ours carry: how many of those shops, products, best 30-day average rank, we carry) and
           Shops (each shop: name, business name, address, FBA, ratings a year, listing overlap with us, its top brands).
Plain Arial, no colour bands (owner's colour restraint). Values only — a snapshot.
=======================================================================================================================================
"""
import json
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment
from openpyxl.utils import get_column_letter

data_file, out_file = sys.argv[1], sys.argv[2]
d = json.load(open(data_file, encoding='utf-8'))
FONT = 'Arial'


def sheet(ws, title_line, cols, rows, number_formats, freeze='B3'):
    start = 1
    if title_line:
        ws.append([title_line])
        ws['A1'].font = Font(name=FONT, size=10, italic=True, color='666666')
        start = 2
    ws.append([c[0] for c in cols])
    for r in rows:
        ws.append(r)
    for row in ws.iter_rows(min_row=start):
        for c in row:
            c.font = Font(name=FONT, size=10)
    for i, (h, w) in enumerate(cols, 1):
        cell = ws.cell(row=start, column=i)
        cell.font = Font(name=FONT, size=10, bold=True)
        cell.alignment = Alignment(wrap_text=True, vertical='bottom')
        ws.column_dimensions[get_column_letter(i)].width = w
    for col, f in number_formats.items():
        for r in range(start + 1, ws.max_row + 1):
            ws.cell(row=r, column=col).number_format = f
    ws.row_dimensions[start].height = 42
    ws.freeze_panes = freeze if start == 2 else freeze.replace('3', '2')
    ws.auto_filter.ref = f"A{start}:{get_column_letter(len(cols))}{ws.max_row}"


wb = Workbook()
if d['kind'] == 'brands':
    bands = d['bands']
    k = lambda n: f'{n // 1000}k'
    cols = [('Brand', 24), ('We carry', 8)] + [(f'Styles in top {k(b)}', 9) for b in bands] + [
        ('Best rank', 10), ('Best style', 48), ('Buy Box £ (that style)', 10), ('FBA sellers', 8), ('FBM sellers', 8), ('Amazon sells', 9),
        ('ASIN', 13)]
    if d.get('cmp_label'):
        cols += [(f"Styles in top {k(d['top'])} — {d['cmp_label']}", 12), (f"Best place — {d['cmp_label']}", 11)]
    cols.append(('Note', 34))
    rows = []
    ordered = sorted(d['brands'], key=lambda b: (b['carry'], b['best_rank']))
    for b in ordered:
        o = b.get('offers') or {}
        sellers = (o.get('fba') or 0) + (o.get('fbm') or 0) if o.get('fba') is not None else None
        note = []
        if b['carry']:
            note.append('We carry this brand')
        elif sellers == 1:
            note.append('One seller only — often the brand itself')
        elif sellers is not None and sellers >= 2:
            note.append(f'{sellers} sellers')
        if o.get('amazon'):
            note.append('Amazon sells it')
        row = [b['brand'], 'Yes' if b['carry'] else 'No'] + b['bands'] + [
            b['best_rank'], b['best_title'], o.get('buybox'), o.get('fba'), o.get('fbm'),
            ('Yes' if o.get('amazon') else 'No') if o.get('amazon') is not None else '', b['best_asin']]
        if d.get('cmp_label'):
            c = b.get('cmp') or {}
            row += [c.get('n'), c.get('best')]
        row.append('; '.join(note))
        rows.append(row)
    nb = len(bands)
    ws = wb.active
    ws.title = 'Brands'
    fmts = {3 + nb: '#,##0', 5 + nb: '0.00'}
    if d.get('cmp_label'):
        fmts[11 + nb] = '#,##0'
    sheet(ws, f"{d['title']}. {d['note']} One row per brand, brands we don't carry first. "
              f"Sellers: one is often the brand selling its own stock; several can mean others buy it in wholesale (own labels have resellers too — check the name and price). Read only.", cols, rows, fmts)
    s2 = wb.create_sheet('Styles')
    scols = [('Rank', 10), ('Brand', 24), ('Style', 60), ('ASIN', 13), ('Place in Keepa list', 10), ('Amazon group', 12)]
    sheet(s2, None, scols, [[s['rank'], s['brand'], s['title'], s['asin'], s['place'], s.get('group') or ''] for s in d['styles']],
          {1: '#,##0', 5: '#,##0'}, freeze='B2')
    carry = sum(1 for b in d['brands'] if b['carry'])
    print(f"[keepa] sheet: {len(d['brands'])} brands ({len(d['brands']) - carry} we don't carry), {len(d['styles'])} styles")
elif d['kind'] == 'items':
    # Streaming (write-only) workbook: the item store grows towards 200k rows (owner's plan, 2026-12-13), too big for a normal
    # openpyxl sheet. Only the title and header cells are styled; Arial is made the workbook's default font.
    from openpyxl.cell import WriteOnlyCell
    from openpyxl.utils.indexed_list import IndexedList
    wb = Workbook(write_only=True)
    wb._fonts = IndexedList([Font(name=FONT, size=10)])
    ws = wb.create_sheet('Items')
    cols = [('Place in Keepa list', 9), ('Fashion rank now', 10), ('Rank 90-day avg', 10), ('Brand', 20), ('We carry brand', 8),
            ('Title', 60), ('Amazon group', 12), ('Type', 14), ('Category', 40), ('Lowest new £ now', 9), ('Lowest new £ 90-day avg', 9),
            ('Amazon sells £', 9), ('Sellers', 7), ('Bought in past month', 9), ('Bought: % vs 90-day avg (+ = up)', 9),
            ('Rank drops 30 days', 8), ('Rank drops 90 days', 8), ('Referral fee %', 7), ('Listed since', 11), ('Sizes / colours', 8),
            ('Colour', 14), ('Size', 12), ('ASIN', 13), ('Parent ASIN', 13), ('Read on', 11)]
    for i, (h, w) in enumerate(cols, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = 'D3'
    n = len(d['rows'])
    ws.auto_filter.ref = f"A2:{get_column_letter(len(cols))}{n + 2}"
    t = WriteOnlyCell(ws, value=f"{d['title']}. One row per item, in Keepa's order. Rank = Amazon's Fashion rank (Keepa). Lowest new = the cheapest new offer "
                                f"(stands in for the Buy Box, which Keepa charges extra for). Bought in past month = Amazon's own figure (a floor: 50 = 50+), "
                                f"blank = Amazon shows none. Rank drops = times the rank jumped up, roughly one sale each. Read on = the day Keepa's figures were read. Read only.")
    t.font = Font(name=FONT, size=10, italic=True, color='666666')
    ws.append([t])
    hdr = []
    for h, _ in cols:
        c = WriteOnlyCell(ws, value=h)
        c.font = Font(name=FONT, size=10, bold=True)
        c.alignment = Alignment(wrap_text=True, vertical='bottom')
        hdr.append(c)
    ws.append(hdr)
    for r in d['rows']:
        ws.append([r['place'], r['rank'], r['rank90'], r['brand'], 'Yes' if r['carry'] else 'No', r['title'], r['group'], r['type'], r['category'],
                   r['new_low'], r['new_low90'], r['amazon'], r['offers'], r['monthly'], r['monthly_change'], r['drops30'], r['drops90'],
                   r['referral'], r['listed'], r['variations'], r['colour'], r['size'], r['asin'], r['parent'], r.get('read_on')])
    print(f"[keepa] sheet: {n} items")
else:
    ws = wb.active
    ws.title = 'Brands'
    cols = [('Brand', 24), ('We carry', 8), ('Shops like ours carrying it', 10), ('Their products', 10), ('Best 30-day avg rank', 12), ('Shops', 60)]
    rows = [[b['brand'], 'Yes' if b['carry'] else 'No', len(b['shops']), b['products'], b['best_avg30'], ', '.join(b['shops'])] for b in d['brands']]
    sheet(ws, f"{d['title']}. Brands carried by Amazon shops whose listings overlap most with ours (Keepa; each shop's top 10 brands by "
              f"product count — Keepa's offers data, often incomplete). Brands we don't carry first. Read only.", cols, rows, {5: '#,##0'})
    s2 = wb.create_sheet('Shops')
    scols = [('Shop', 26), ('Business name', 28), ('Address', 40), ('Country', 7), ('FBA', 6), ('Ratings a year', 9),
             ('Overlap with us %', 9), ('Seller ID', 16), ('Top brands', 70)]
    srows = [[s['name'], s['business'], s['address'], s['country'], 'Yes' if s['fba'] else 'No', s['ratings_year'], s.get('overlap'), s['id'],
              ', '.join(f"{b['brand']} ({b['products']})" for b in s['brands'])] for s in d['shops']]
    sheet(s2, None, scols, srows, {6: '#,##0'}, freeze='B2')
    print(f"[keepa] sheet: {len(d['shops'])} shops, {len(d['brands'])} brands ({sum(1 for b in d['brands'] if not b['carry'])} we don't carry)")
wb.save(out_file)
