"""Sanity-check the seat data files. Run from anywhere: python tools/check_data.py
Exits with status 1 if anything looks wrong, so it can run in CI."""
import json, math, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = (  # file, export name, allowed tiers
    ('seats.js', 'REAL_SEATS', {'courtside', 'lower', 'club', 'upper'}),
    ('seats_concert.js', 'REAL_SEATS_CONCERT', {'floor', 'lower', 'club', 'upper'}),
)

def load(name, export):
    text = (ROOT / name).read_text(encoding='utf-8')
    start = text.index('[', text.index(f'export const {export}'))
    return json.JSONDecoder().raw_decode(text[start:])[0]

problems = []
for name, export, tiers in FILES:
    data, total, seen_sections = load(name, export), 0, set()
    for sec in data:
        label = f"{name}: {sec['tier']} {sec['sec']}"
        if sec['tier'] not in tiers: problems.append(f'{label}: unknown tier')
        if (sec['tier'], sec['sec']) in seen_sections: problems.append(f'{label}: section listed twice')
        seen_sections.add((sec['tier'], sec['sec']))
        if not sec['rows']: problems.append(f'{label}: no rows')
        seen_rows = set()
        for row in sec['rows']:
            if row['row'] in seen_rows: problems.append(f"{label}: row {row['row']} listed twice")
            seen_rows.add(row['row'])
            if not row['seats']: problems.append(f"{label} row {row['row']}: empty row")
            numbers = set()
            for x, z, num, heading in row['seats']:
                total += 1
                if num in numbers: problems.append(f"{label} row {row['row']}: seat {num} appears twice")
                numbers.add(num)
                if not (math.isfinite(x) and math.isfinite(z)) or abs(x) > 80 or abs(z) > 60:
                    problems.append(f"{label} row {row['row']} seat {num}: position ({x}, {z}) is outside the building")
                if not (-math.pi - 0.001 <= heading <= math.pi + 0.001):      # headings are rounded to 3 decimals
                    problems.append(f"{label} row {row['row']} seat {num}: heading {heading} is not in radians")
    print(f'{name}: {len(data)} sections, {total} seats')
    if total < 15000: problems.append(f'{name}: only {total} seats, expected 17,000 or more')

if problems:
    print(f'\n{len(problems)} problem(s):'); [print(' -', p) for p in problems[:40]]
    sys.exit(1)
print('OK')
