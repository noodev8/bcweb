"""
=======================================================================================================================================
Script: supplier-barcodes-xlsx.py — read a supplier's barcode spreadsheet(s) to JSON (owner, 2026-12-12)
=======================================================================================================================================
Called by scripts/supplier-amazon-report.js (via PYTHON_BIN) for West Midland: <file.xlsx> [<file.xlsx> …] → stdout JSON
[{ "barcode", "style", "size", "name" }]. West Midland's layout (Free_Spirit_Barcodes_SS27.xlsx / _AW24.xlsx, from
wmsc.co.uk → Retailer Resources → Free Spirit): a title row, a blank row, then
   Barcode | Product Name ("Free Spirit 41900 Aruba Monks Robe Sandal Size 3") | Description ("Size 3") | Brand | SKU (41900)
The header row is found by its 'Barcode' cell, so a title row more or less doesn't matter. Read only.
=======================================================================================================================================
"""
import json
import sys
from openpyxl import load_workbook

out = []
for f in sys.argv[1:]:
    ws = load_workbook(f, read_only=True, data_only=True).worksheets[0]
    head = None
    for row in ws.iter_rows(values_only=True):
        cells = [str(c).strip() if c is not None else '' for c in row]
        if head is None:
            if 'Barcode' in cells:
                head = {h: i for i, h in enumerate(cells)}
            continue
        bc, sku = cells[head['Barcode']], cells[head.get('SKU', -1)] if 'SKU' in head else ''
        if not bc.isdigit():
            continue
        size = cells[head['Description']].replace('Size', '').strip() if 'Description' in head else ''
        out.append({'barcode': bc, 'style': sku.split('.')[0], 'size': size, 'name': cells[head.get('Product Name', 0)]})
    if head is None:
        sys.exit(f'No Barcode header row in {f}')
print(json.dumps(out))
