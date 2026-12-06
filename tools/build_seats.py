"""Build the real seat list: positions from the venue's seat map, row letters and seat numbers from the
mapaplan seat-number chart. Usage: python -I build_seats.py rows.json chart_rows.txt out.js report.txt"""
import json, math, re, statistics as st, sys

rows_json, chart_txt, out_js, report = sys.argv[1:5]
SECS = {o['tier'] + str(o['sec']): o for o in json.load(open(rows_json))}
TIER = {'L': 'lower', 'M': 'club', 'U': 'upper'}

# First seat number of row A in each section, read off the chart. None = not on the chart (south end,
# hidden behind its stage), filled in below from the neighbouring sections.
S = {
 'L': {1: 1, 2: 23, 3: 50, 4: 72, 5: 96, 6: 112, 7: 136, 8: 158, 9: 185, 10: 207, 11: 227, 12: 249, 13: 276,
       14: None, 15: None, 16: None, 17: 362, 18: 384, 19: 411, 20: 433},
 'M': {21: 1, 22: 13, 23: 25, 24: 37, 25: 56, 26: 72, 27: 90, 28: 106, 29: 125, 30: 137, 31: 149, 32: 161, 33: 173,
       34: 185, 35: 199, 36: 211, 37: 223, 38: 235, 39: 247, 40: 259, 41: 278, 42: 294, 43: 312, 44: 328, 45: 347,
       46: 359, 47: 371, 48: None, 49: None, 50: None, 51: None, 52: None},
 'U': {53: 1, 54: 25, 55: 49, 56: 73, 57: 99, 58: 121, 59: 146, 60: 170, 61: 190, 62: 212, 63: 231, 64: 252, 65: 276,
       66: 301, 67: 325, 68: 350, 69: 374, 70: 398, 71: None, 72: None, 73: None, 74: None, 75: None, 76: 543,
       77: 567, 78: 591, 79: 612, 80: 638, 81: 662, 82: 687, 83: 711, 84: 736},
}

dbl = lambda a, b: [chr(c) * 2 for c in range(ord(a), ord(b) + 1)]
sgl = lambda a, b: [chr(c) for c in range(ord(a), ord(b) + 1)]
def letters(t, sec, n):
    """Row letters front-to-back for a section with n rows."""
    if t == 'M': return sgl('A', 'H')[:n]
    if t == 'U': return sgl('A', 'O')[:n]
    if sec in (14, 15, 16): return sgl('A', 'J')[:n]                          # south end: permanent rows only
    if sec in (1, 9, 10, 11, 19, 20): return (dbl('D', 'L') + sgl('A', 'J'))[:n]  # sidelines, counted from the front
    seq = dbl('D', 'S' if sec in (3, 4, 5, 6, 7) else 'L') + sgl('A', 'J')      # ends and corners: counted from the back
    return seq[-n:] if n <= len(seq) else ['?'] * (n - len(seq)) + seq

def unit(a, b):
    d = math.hypot(b[0] - a[0], b[1] - a[1]) or 1; return ((b[0] - a[0]) / d, (b[1] - a[1]) / d)

def number(key, S0):
    """Seat numbers for every row of a section, given row A's first number."""
    o = SECS[key]; R = [r['seats'] for r in o['rows']]
    p = st.median([b[2] - a[2] for r in R for a, b in zip(r, r[1:])])
    L = letters(key[0], int(key[1:]), len(R))
    a = L.index('A') if 'A' in L else 0
    base = [0] * len(R)
    def jump(k, j):                       # first-seat shift from row j to row k, in whole seats
        t = unit(R[k][0], R[k][-1]) if len(R[k]) > 1 else unit(R[j][0], R[j][-1])
        d = ((R[k][0][0] - R[j][0][0]) * t[0] + (R[k][0][1] - R[j][0][1]) * t[1]) / p
        return 0 if abs(d) < 1.5 else math.floor(d + 0.25)
    for k in range(a + 1, len(R)): base[k] = base[k - 1] + jump(k, k - 1)
    for k in range(a - 1, -1, -1): base[k] = base[k + 1] + jump(k, k + 1)
    def seq(row, b):                       # consecutive seats count up by one; a real gap (aisle) skips numbers
        out = [b]
        for x, y in zip(row, row[1:]):
            g = (y[2] - x[2]) / p
            out.append(out[-1] + (1 if g < 1.5 else round(g)))
        return out
    return [seq(R[k], S0 + base[k]) for k in range(len(R))], L

# fill the sections the chart doesn't show
def extent(key):
    nums, _ = number(key, 0); allv = [n for r in nums for n in r]; return min(allv), max(allv)
for t in S:
    keys = sorted(S[t])
    k = 0
    while k < len(keys):
        if S[t][keys[k]] is not None: k += 1; continue
        j = k
        while j < len(keys) and S[t][keys[j]] is None: j += 1
        prev = keys[k - 1]
        if j < len(keys):            # gap between two known sections: share the columns out by width
            span = S[t][keys[j]] - S[t][prev]
            widths = [extent(t + str(s)) for s in keys[k - 1:j]]
            w = [hi - lo + 1 for lo, hi in widths]; tot = sum(w); acc = 0
            for i, s in enumerate(keys[k:j]):
                acc += w[i]; S[t][s] = S[t][prev] + round(span * acc / tot) - (widths[i + 1][0])
        else:                        # after the last known section: numbering runs on contiguously
            for s in keys[k:j]:
                lo_p, hi_p = extent(t + str(keys[keys.index(s) - 1]))
                lo, _ = extent(t + str(s))
                S[t][s] = S[t][keys[keys.index(s) - 1]] + (hi_p - 0) + 1 - lo
        k = j

out, lines = [], []
chart = {}
for line in open(chart_txt):
    if line[:1] in 'LCU':
        t, rest = line.split(' ', 1); sec, spec = rest.split(':', 1)
        chart[{'L': 'L', 'C': 'M', 'U': 'U'}[t] + sec.strip()] = spec.strip()
for t in ('L', 'M', 'U'):
    for sec in sorted(S[t]):
        key = t + str(sec); o = SECS[key]
        nums, L = number(key, S[t][sec])
        rows = []
        for r, n, letter in zip(o['rows'], nums, L):
            pts = r['seats']
            seats = []
            for i, (s, num) in enumerate(zip(pts, n)):
                a = pts[max(i - 1, 0)]; b = pts[min(i + 1, len(pts) - 1)]
                tx, tz = unit(a, b) if len(pts) > 1 else (1, 0)
                nx, nz = tz, -tx                                   # perpendicular; flip to face away from the court
                if nx * s[0] + nz * s[1] < 0: nx, nz = -nx, -nz
                seats.append([round(s[0], 2), round(s[1], 2), num, round(math.atan2(nx, nz), 3)])
            rows.append({'row': letter, 'seats': seats})
        out.append({'tier': TIER[t], 'sec': sec, 'rows': rows})
        lines.append(f"{key:4} S={S[t][sec]:4} " + ' '.join(f"{r['row']}:{r['seats'][0][2]}-{r['seats'][-1][2]}" for r in rows))
        if key in chart: lines.append(f"     chart: {chart[key]}")
open(out_js, 'w').write('// Real seats: positions from the venue seat map (afterpayarena.com.au), row letters and seat numbers\n'
    '// from the mapaplan seat-number chart. x = north, z = east, metres from centre court; h = facing angle.\n'
    'export const REAL_SEATS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
open(report, 'w').write('\n'.join(lines) + '\n')
print('sections', len(out), 'seats', sum(len(r['seats']) for o in out for r in o['rows']))
print('filled S:', {t: {s: S[t][s] for s in S[t] if s in (14, 15, 16, 48, 49, 50, 51, 52, 71, 72, 73, 74, 75)} for t in S})
