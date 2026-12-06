"""Real seats from Ticketek's seat map (rows, seat numbers, layout), placed on our metre frame
(x = north, z = east). A global similarity fit puts Ticketek's map on ours; then each section is
refined by ICP against the venue-map seat positions we already had, so the seats sit on the
calibrated bowl. Seats the venue map lacked (e.g. retractable wedge rows) follow their section's fit.
Usage: python -I tk_build.py ssd.json old_seats.js out_seats.js report.txt [concert summary.json]
With `concert`, builds the seated-concert layout instead: floor sections A-J and the stage (from the
Ticketek summary's section outlines), no courtside, and no mirrored south stand (it sits behind the stage)."""
import json, sys, math, statistics as st
tk = json.load(open(sys.argv[1]))
src = open(sys.argv[2]).read(); ours = json.loads(src[src.index('['):src.rindex(']') + 1])
out_js, report = sys.argv[3], sys.argv[4]
CONCERT = len(sys.argv) > 5 and sys.argv[5] == 'concert'
EXPORT = 'REAL_SEATS_CONCERT' if CONCERT else 'REAL_SEATS'
TIER = lambda n: 'lower' if n <= 20 else 'club' if n <= 52 else 'upper'
HX, HZ = 24.8, 8.7
coreR = lambda x, z: math.hypot(x - max(-HX, min(HX, x)), z - max(-HZ, min(HZ, z)))

def simfit(P, Q):
    pm = sum(P) / len(P); qm = sum(Q) / len(Q)
    a = sum((q - qm) * (p - pm).conjugate() for p, q in zip(P, Q)) / sum(abs(p - pm) ** 2 for p in P)
    return a, qm - a * pm

def afffit(P, Q):
    """Least-squares affine map P -> Q (complex points), returned as a function."""
    import itertools
    n = len(P); X = [(p.real, p.imag, 1.0) for p in P]
    def solve(ys):
        M = [[sum(a[i] * a[j] for a in X) for j in range(3)] for i in range(3)]; v = [sum(a[i] * y for a, y in zip(X, ys)) for i in range(3)]
        for c in range(3):                      # Gauss-Jordan
            piv = max(range(c, 3), key=lambda r: abs(M[r][c])); M[c], M[piv] = M[piv], M[c]; v[c], v[piv] = v[piv], v[c]
            for r in range(3):
                if r != c:
                    f = M[r][c] / M[c][c]; M[r] = [x - f * y for x, y in zip(M[r], M[c])]; v[r] -= f * v[c]
        return [v[i] / M[i][i] for i in range(3)]
    cx, cz = solve([q.real for q in Q]), solve([q.imag for q in Q])
    return lambda p: complex(cx[0] * p.real + cx[1] * p.imag + cx[2], cz[0] * p.real + cz[1] * p.imag + cz[2])

secs = {int(o['n'][1:]): o for o in tk if o['n'][1:].isdigit()}
COURTS = {int(o['n'][7:]): o for o in tk if o['n'].startswith('SCOURTS')}
venue = {o['sec']: [complex(s[0], s[1]) for r in o['rows'] for s in r['seats']] for o in ours}
cen = lambda v: sum(v) / len(v)
TK = {n: [(r['n'], s['n'], complex(o['x'] + s['x'], o['y'] + s['y'])) for r in o['r'] for s in r['s']] for n, o in secs.items()}
common = sorted(set(TK) & set(venue))
A, B = simfit([cen([p for *_, p in TK[n]]) for n in common], [cen(venue[n]) for n in common])
S = abs(A)
lines, out, placed = [], [], {}
FLOOR = {o['n'][1:]: o for o in tk if o['n'][1:].isalpha() and len(o['n']) == 2}
jobs = [(n, 'S', TK[n]) for n in sorted(TK)] + \
       [(n, 'C', [(r['n'], s['n'], complex(o['x'] + s['x'], o['y'] + s['y'])) for r in o['r'] for s in r['s']]) for n, o in sorted(COURTS.items())] + \
       [(n, 'F', [(r['n'], s['n'], complex(o['x'] + s['x'], o['y'] + s['y'])) for r in o['r'] for s in r['s']]) for n, o in sorted(FLOOR.items())]
for n, kind, pts in jobs:
    # Ticketek lists a few rows twice (courtside); keep one copy of each seat
    seen = set(); pts = [t for t in pts if (t[0], t[1]) not in seen and not seen.add((t[0], t[1]))]
    a, b = A, B; T = lambda p: a * p + b
    V = venue.get(n, []) if kind == 'S' else []
    MIRROR = {} if CONCERT else {17: 3, 16: 4, 15: 5, 14: 6, 13: 7}
    if kind == 'S' and n in MIRROR:
        # South-end stand: Ticketek draws it squashed and the venue map only shows its back rows, but it is the
        # north stand mirrored (same rows, near-identical seat counts). Fit each row's centre to the mirrored
        # north row with the same letter, then lay the seats out along it as Ticketek has them.
        # Correspondences: each shared row's two end seats (row centres alone are collinear at the end stand).
        north = placed[MIRROR[n]]
        mine = {}
        for r, s, p in pts: mine.setdefault(r, []).append((int(s) if s.isdigit() else 0, p))
        best = None
        for flip in (False, True):
            P, Q = [], []
            for r, ps in mine.items():
                if r not in north or len(ps) < 2: continue
                ps.sort(key=lambda t: t[0]); ends = [complex(-q.real, q.imag) for q in (north[r][0], north[r][-1])]
                if flip: ends.reverse()
                P += [ps[0][1], ps[-1][1]]; Q += ends
            T = afffit(P, Q); res = [abs(T(p) - q) for p, q in zip(P, Q)]
            if best is None or sum(res) < best[0]: best = (sum(res), T, res, P)
        _, T, res, P = best
        lines.append(f"S{n:<3} tk {len(pts):4} mirrored from S{MIRROR[n]}: {len(P) // 2} rows, row-end rms {math.sqrt(sum(x * x for x in res) / len(res)):.2f} m")
        V = []
    elif V:
        for it in range(12):          # ICP, rigid (keep global scale), nearest venue seat
            P, Q = [], []
            for *_, p in pts:
                q = a * p + b; m = min(V, key=lambda v: abs(v - q))
                if abs(m - q) < (1.5 if it < 4 else 0.6): P.append(p); Q.append(m)
            if len(P) < 6: break
            a2, b2 = simfit(P, Q); a2 = a2 / abs(a2) * S       # rotation from the fit, global scale
            pm, qm = cen(P), cen(Q); b2 = qm - a2 * pm
            a, b = a2, b2
        T = lambda p, a=a, b=b: a * p + b
        if n <= 20:
            # lower bowl: Ticketek draws some stands squashed (the south end's rows at half pitch), so finish with
            # an affine fit, which takes each section's own row pitch from the rows the venue map shows
            for it in range(8):
                P, Q = [], []
                for *_, p in pts:
                    q = T(p); m = min(V, key=lambda v: abs(v - q))
                    if abs(m - q) < 0.6: P.append(p); Q.append(m)
                if len(P) < 12: break
                T = afffit(P, Q)
        res = [min(abs(v - T(p)) for v in V) for *_, p in pts]
        matched = sum(r < 0.3 for r in res)
        lines.append(f"S{n:<3} tk {len(pts):4} venue {len(V):4} matched<0.3m {matched:4} median {st.median(res):.2f}")
    elif kind == 'C':
        # Courtside: Ticketek draws extra floor round the court, so keep each block's shape but slide it in
        # until its front row sits just off the court: 1.5 m off the sideline (west), behind the team
        # benches (east), and clear of the hoop stanchions at the ends (court is 28 x 15 m).
        q = [a * p + b for *_, p in pts]; mx = cen(q)
        if abs(mx.imag) > 12:                         # sideline block
            side = 1 if mx.imag > 0 else -1; front = min(abs(v.imag) for v in q)
            d = complex(0, side * ((11.4 if side > 0 else 9.0) - front))
        else:                                         # baseline block
            side = 1 if mx.real > 0 else -1; front = min(abs(v.real) for v in q)
            d = complex(side * (16.6 - front), 0)
        T = lambda p, a=a, b=b, d=d: a * p + b + d
        lines.append(f"C{n:<3} tk {len(pts):4} global fit, slid {abs(d):.1f} m towards the court")
    elif not (kind == 'S' and n in MIRROR):
        lines.append(f"{kind}{n:<3} tk {len(pts):4} (no venue seats: global fit)")
    # rows: seat numbers in order; facing = perpendicular to the row, away from the court
    rows = {}
    for r, s, p in pts: q = T(p); rows.setdefault(r, []).append((int(s) if s.isdigit() else s, q))
    if kind == 'S': placed[n] = {r: [q for _, q in sorted(ss, key=lambda t: t[0] if isinstance(t[0], int) else 0)] for r, ss in rows.items()}
    rr = []
    for r, ss in rows.items():
        ss.sort(key=lambda t: t[0] if isinstance(t[0], int) else 0)
        seats = []
        for i, (num, q) in enumerate(ss):
            u = ss[min(i + 1, len(ss) - 1)][1] - ss[max(i - 1, 0)][1]
            if abs(u) < 1e-6: u = complex(-q.imag, q.real)       # single seat: tangent to its radius
            nrm = complex(u.imag, -u.real) / abs(u)
            if nrm.real * q.real + nrm.imag * q.imag < 0: nrm = -nrm
            seats.append([round(q.real, 2), round(q.imag, 2), num, round(math.atan2(nrm.real, nrm.imag), 3)])
        rr.append({'row': r, 'R': st.mean(coreR(s[0], s[1]) for s in seats), 'seats': seats})
    rr.sort(key=lambda r: int(r['row']) if kind == 'F' else r['R'])
    out.append({'tier': {'S': TIER(n) if kind == 'S' else '', 'C': 'courtside', 'F': 'floor'}[kind] or TIER(n), 'sec': n, 'rows': [{'row': r['row'], 'seats': r['seats']} for r in rr]})
extra = ''
if CONCERT:
    # stage: the summary draws section outlines in its own frame; fit that frame to ours by section centres
    summ = json.load(open(sys.argv[6]))
    ours_c = {('S' + str(o['sec'])): cen([complex(s[0], s[1]) for r in o['rows'] for s in r['seats']]) for o in out if o['tier'] != 'floor'}
    keys = [k for k in summ['sections'] if k in ours_c]
    a2, b2 = simfit([complex(*summ['sections'][k]) for k in keys], [ours_c[k] for k in keys])
    err = math.sqrt(st.mean(abs(a2 * complex(*summ['sections'][k]) + b2 - ours_c[k]) ** 2 for k in keys))
    stage = [a2 * complex(*p) + b2 for p in summ['stage']]
    sc = cen(stage)
    lines.append(f"stage fit rms {err:.2f} m; stage centre ({sc.real:.1f}, {sc.imag:.1f}); corners " + ' '.join(f"({p.real:.1f},{p.imag:.1f})" for p in stage))
    # floor seats face the stage
    for o in out:
        if o['tier'] != 'floor': continue
        for r in o['rows']:
            for s in r['seats']:
                d = complex(s[0], s[1]) - sc; d /= abs(d); s[3] = round(math.atan2(d.real, d.imag), 3)
    extra = 'export const STAGE = ' + json.dumps([[round(p.real, 2), round(p.imag, 2)] for p in stage]) + ';\n'
open(out_js, 'w').write(f'// Real seats from Ticketek\'s Afterpay Arena seat map ({"seated concert" if CONCERT else "basketball"} layout): row letters,\n'
    '// seat numbers and layout as sold, placed on the venue-map calibration. x = north, z = east, metres from centre court; h = facing.\n'
    f'export const {EXPORT} = ' + json.dumps(out, separators=(',', ':')) + ';\n' + extra)
open(report, 'w').write('\n'.join(lines) + '\n')
print('\n'.join(lines))
print('sections', len(out), 'seats', sum(len(r['seats']) for o in out for r in o['rows']), 'scale m/unit', S)
