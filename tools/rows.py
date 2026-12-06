"""Group the venue's seats into rows and in-row segments, ordered the way seat numbers run.
Usage: python -I rows.py venue_seats.json out.json"""
import json, math, sys

SC, CX, CY = 8.06, 980.0, 1000.5          # svg units per metre, centre court
HX, HZ = 24.8, 8.7                        # core rectangle of the bowl
data = json.load(open(sys.argv[1]))

def R_of(x, z):
    cx, cz = max(-HX, min(HX, x)), max(-HZ, min(HZ, z))
    return math.hypot(x - cx, z - cz)

def components(P, d):
    par = list(range(len(P)))
    def f(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for i in range(len(P)):
        for j in range(i + 1, len(P)):
            if math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]) < d: par[f(i)] = f(j)
    g = {}
    for i in range(len(P)): g.setdefault(f(i), []).append(P[i])
    return list(g.values())

def fit(segs, gx, gz):
    """Common circle (rows concentric) or, failing that, common line direction for a section."""
    a11 = a12 = a22 = b1 = b2 = sxx = sxz = szz = 0.0
    for c in segs:
        if len(c) < 3: continue
        q = [(x - gx, z - gz) for x, z in c]
        mx = sum(p[0] for p in q) / len(q); mz = sum(p[1] for p in q) / len(q); mw = sum(p[0] ** 2 + p[1] ** 2 for p in q) / len(q)
        for px, pz in q:
            x, z, w = px - mx, pz - mz, -(px * px + pz * pz - mw)
            a11 += x * x; a12 += x * z; a22 += z * z; b1 += x * w; b2 += z * w
    det = a11 * a22 - a12 * a12
    if abs(det) > 1e-6 * (a11 + a22) ** 2:
        a, b = (b1 * a22 - b2 * a12) / det, (a11 * b2 - a12 * b1) / det
        cx, cz = -a / 2 + gx, -b / 2 + gz
        if math.hypot(cx - gx, cz - gz) < 400: return ('c', cx, cz)
    th = 0.5 * math.atan2(2 * a12, a11 - a22)
    nx, nz = -math.sin(th), math.cos(th)
    if nx * gx + nz * gz < 0: nx, nz = -nx, -nz
    return ('l', gx, gz, nx, nz)

out = []
for g in data:
    P = []
    for x, y in g['pts']:                               # the venue map draws a few seats twice
        p = ((x - CX) / SC, (y - CY) / SC)
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) > 0.1 for q in P): P.append(p)
    gx = sum(p[0] for p in P) / len(P); gz = sum(p[1] for p in P) / len(P)
    segs = components(P, 0.69)
    geo = fit(segs, gx, gz)
    if geo[0] == 'c':
        _, cx, cz = geo
        dep = lambda p: math.hypot(p[0] - cx, p[1] - cz)
        a0 = math.atan2(gz - cz, gx - cx)
        def along(p):
            a = math.atan2(p[1] - cz, p[0] - cx) - a0
            a = (a + math.pi) % (2 * math.pi) - math.pi
            return a                                   # angle; arc = angle * depth
    else:
        _, px, pz, nx, nz = geo
        dep = lambda p: (p[0] - px) * nx + (p[1] - pz) * nz
        along = lambda p: (p[0] - px) * (-nz) + (p[1] - pz) * nx
    S = [{'pts': c, 'd': sum(dep(p) for p in c) / len(c), 'R': sum(R_of(*p) for p in c) / len(c)} for c in segs]
    S.sort(key=lambda s: s['d'])
    flip = S[0]['R'] > S[-1]['R']
    if flip:
        for s in S: s['d'] = -s['d']
        S.sort(key=lambda s: s['d'])
    rows = []
    for s in S:
        if rows and s['d'] - rows[-1]['d'] < 0.42:
            r = rows[-1]; n = r['n'] + len(s['pts'])
            r['d'] = (r['d'] * r['n'] + s['d'] * len(s['pts'])) / n; r['n'] = n; r['segs'].append(s)
        else: rows.append({'d': s['d'], 'n': len(s['pts']), 'segs': [s]})
    # seat numbers increase towards the next-higher section: work out which way that is along the row
    tang = lambda p, e=1e-3: (along((p[0], p[1])),)
    def numdir(p):
        """Unit vector of increasing seat number at p: clockwise seen from above with +z east, +x north
        (sections run 20 -> 1 -> 2 ... northwards on the east side)."""
        x, z = p; return (z, -x) if True else None
    for r in rows:
        pts = [p for s in r['segs'] for p in s['pts']]
        if geo[0] == 'c':
            rad = abs(r['d']); key = lambda p: along(p) * rad
        else: key = along
        # orient so the key increases in the seat-number direction
        mx = sum(p[0] for p in pts) / len(pts); mz = sum(p[1] for p in pts) / len(pts)
        p1 = min(pts, key=key); p2 = max(pts, key=key)
        vx, vz = p2[0] - p1[0], p2[1] - p1[1]
        ux, uz = numdir((mx, mz))
        sgn = 1 if vx * ux + vz * uz >= 0 else -1
        r['seats'] = sorted(([round(p[0], 3), round(p[1], 3), round(key(p) * sgn, 3)] for p in pts), key=lambda t: t[2])
        del r['segs']
    out.append({'tier': g['tier'], 'sec': g['sec'], 'geo': geo[0], 'rows': [{'d': round(r['d'], 3), 'R': round(sum(R_of(s[0], s[1]) for s in r['seats']) / len(r['seats']), 2), 'seats': r['seats']} for r in rows]})
json.dump(out, open(sys.argv[2], 'w'))
for o in out:
    print(o['tier'] + str(o['sec']), o['geo'], len(o['rows']), [len(r['seats']) for r in o['rows']])
