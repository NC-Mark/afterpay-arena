"""Trace section outlines from the ticket-map screenshot. Usage: python -I trace.py image.png out.json debug.png [radius]"""
import sys, json, math
from collections import deque
from PIL import Image, ImageDraw
import numpy as np

src, out_json, out_png = sys.argv[1:4]
RAD = int(sys.argv[4]) if len(sys.argv) > 4 else 15
X0, Y0, X1, Y1 = 540, 255, 1350, 1300
im = np.array(Image.open(src).convert('RGB')).astype(int)[Y0:Y1, X0:X1]
H, W = im.shape[:2]
near = lambda c, tol: (np.abs(im - np.array(c)).sum(axis=2) <= tol)
masks = {'blue': near((71, 121, 246), 60), 'grey': near((234, 234, 234), 6)}

def label(mask):
    lab = np.zeros(mask.shape, np.int32); n = 0
    ys, xs = np.nonzero(mask)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if lab[y, x]: continue
        n += 1; lab[y, x] = n; q = deque([(y, x)])
        while q:
            cy, cx = q.popleft()
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = n; q.append((ny, nx))
    return lab, n

def fill_holes(mask):
    """Fill enclosed holes (the white section numbers)."""
    comp = ~mask
    pad = np.zeros((H + 2, W + 2), bool); pad[1:-1, 1:-1] = comp; pad[0, :] = pad[-1, :] = pad[:, 0] = pad[:, -1] = True
    seen = np.zeros_like(pad); seen[0, 0] = True; q = deque([(0, 0)])
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
            if 0 <= ny < H + 2 and 0 <= nx < W + 2 and pad[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    return mask | ~seen[1:-1, 1:-1]

def shift(m, dy, dx, fill):
    o = np.full_like(m, fill)
    ys = slice(max(dy, 0), H + min(dy, 0)); yd = slice(max(-dy, 0), H + min(-dy, 0))
    xs = slice(max(dx, 0), W + min(dx, 0)); xd = slice(max(-dx, 0), W + min(-dx, 0))
    o[yd, xd] = m[ys, xs]; return o
disc = lambda r: [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1) if dy * dy + dx * dx <= r * r + r]
def erode(m, r):
    o = m.copy()
    for dy, dx in disc(r): o &= shift(m, dy, dx, False)
    return o
def dilate(m, r):
    o = m.copy()
    for dy, dx in disc(r): o |= shift(m, dy, dx, False)
    return o

def outline(mask):
    """Outer boundary of a binary region as a pixel-edge polygon (longest loop)."""
    nxt = {}
    ys, xs = np.nonzero(mask)
    g = lambda y, x: 0 <= y < H and 0 <= x < W and mask[y, x]
    for y, x in zip(ys.tolist(), xs.tolist()):          # clockwise edges around each boundary pixel
        if not g(y - 1, x): nxt.setdefault((x, y), []).append((x + 1, y))
        if not g(y, x + 1): nxt.setdefault((x + 1, y), []).append((x + 1, y + 1))
        if not g(y + 1, x): nxt.setdefault((x + 1, y + 1), []).append((x, y + 1))
        if not g(y, x - 1): nxt.setdefault((x, y + 1), []).append((x, y))
    best = []
    while nxt:
        start = next(iter(nxt)); loop = [start]; cur = start
        while True:
            lst = nxt[cur]; n = lst.pop()
            if not lst: del nxt[cur]
            if n == start: break
            loop.append(n); cur = n
        if len(loop) > len(best): best = loop
    return best

def simplify(pts, eps):
    """Douglas-Peucker on a closed loop."""
    def dp(p):
        if len(p) < 3: return p
        (x1, y1), (x2, y2) = p[0], p[-1]; L = math.hypot(x2 - x1, y2 - y1) or 1e-9
        dmax, idx = 0, 0
        for i in range(1, len(p) - 1):
            d = abs((x2 - x1) * (y1 - p[i][1]) - (x1 - p[i][0]) * (y2 - y1)) / L
            if d > dmax: dmax, idx = d, i
        if dmax <= eps: return [p[0], p[-1]]
        return dp(p[:idx + 1])[:-1] + dp(p[idx:])
    # split at the two farthest-apart points so the closed loop simplifies cleanly
    a = max(range(len(pts)), key=lambda i: (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2)
    return dp(pts[:a + 1])[:-1] + dp(pts[a:] + [pts[0]])[:-1]

SLIVER = int(sys.argv[5]) if len(sys.argv) > 5 else 60
def dilate_small(r):
    o = r.copy(); o[1:] |= r[:-1]; o[:-1] |= r[1:]; o[:, 1:] |= r[:, :-1]; o[:, :-1] |= r[:, 1:]; return o
RAYS = int(sys.argv[6]) if len(sys.argv) > 6 else 30
LABELS = json.load(open('labels.json'))
ANY = masks['blue'] | masks['grey']
def corridor(D, NDIR=32):
    """White pixels with a straight white run of at least D px in two opposite directions: the gaps between
    sections. The strokes of a printed number are short dead ends, so they fail this and can be filled in."""
    white = ~ANY; out = np.zeros_like(ANY)
    for i in range(NDIR):
        a = math.pi * i / NDIR; ux, uy = math.cos(a), math.sin(a)
        fwd = white.copy(); bwd = white.copy()
        for k in range(1, D + 1):
            dx, dy = round(ux * k), round(uy * k)
            fwd &= shift(white, dy, dx, True); bwd &= shift(white, -dy, -dx, True)
        out |= fwd & bwd
    return out
ENC = ~corridor(RAYS)
digit_fix = {k: np.zeros_like(ANY) for k in masks}
for key, (lx, ly) in LABELS.items():
    if key.startswith('courtside'): continue
    sl = (slice(max(ly - Y0 - 18, 0), ly - Y0 + 19), slice(max(lx - X0 - 30, 0), lx - X0 + 31))
    kind = max(masks, key=lambda k: masks[k][sl].sum())
    digit_fix[kind][sl] = ENC[sl] & ~ANY[sl]

def regions(kind, fix, rad):
    """Split one colour into sections. Returns (label image, decoration regions, hole-filled raw mask)."""
    raw = fill_holes(masks[kind]); m = raw
    if fix: m = fill_holes(m | digit_fix[kind])           # number strokes that overflow a narrow section
    core = dilate(erode(m, rad), rad) & m                 # opening: removes the small entry tabs bridging neighbours
    lab, n = label(core)
    lab2, n2 = label(m & ~core)
    decor = []
    for i in range(1, n2 + 1):
        reg = lab2 == i; area = int(reg.sum()); ys, xs = np.nonzero(reg)
        if area < SLIVER:                                 # a corner the opening rounded off: give it back to its section
            y0, y1, x0, x1 = max(ys.min() - 1, 0), min(ys.max() + 2, H), max(xs.min() - 1, 0), min(xs.max() + 2, W)
            nl = np.unique(lab[y0:y1, x0:x1][dilate_small(reg[y0:y1, x0:x1])]); nl = nl[nl > 0]
            if len(nl) == 1: lab[reg] = nl[0]; continue
        if area >= 40: decor.append(reg)
    return lab, decor, raw

def hull(points):
    pts = sorted(set(points))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]
def at(lab, lx, ly):
    """Label under a point, or the nearest one within 12 px."""
    x, y = lx - X0, ly - Y0
    if lab[y, x]: return int(lab[y, x])
    for r in range(1, 13):
        w = lab[max(y - r, 0):y + r + 1, max(x - r, 0):x + r + 1]; v = w[w > 0]
        if len(v): return int(np.bincount(v).argmax())
    return 0
def poly_of(reg, eps=1.6): return [[x + X0, y + Y0] for x, y in simplify(outline(reg), eps)]
def inside(p, poly):
    x, y = p; c = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c

# narrow club sections whose printed number overflows the outline: rebuilt as the convex hull of their own pixels
NARROW = {f'club:{n}' for n in (21, 22, 23, 29, 30, 31, 32, 33, 35, 36, 37, 38, 39, 45, 46, 47, 48, 49, 51, 52)}
REFILL = {'lower:13', 'lower:14', 'lower:16', 'lower:17'}   # number overflows, shape not convex: use the stroke-filled trace
kind_of = {}
for key, (lx, ly) in LABELS.items():
    if key.startswith('courtside'): continue
    sl = (slice(ly - Y0 - 18, ly - Y0 + 19), slice(lx - X0 - 30, lx - X0 + 31))
    kind_of[key] = max(masks, key=lambda k: masks[k][sl].sum())

shapes = []; problems = []
for kind in masks:
    labA, decorA, raw = regions(kind, False, RAD)
    keys = [k for k in LABELS if kind_of.get(k) == kind]
    used = {}                                              # labA id -> section key
    for k in keys:
        if k in NARROW or k in REFILL: continue
        i = at(labA, *LABELS[k])
        if not i or i in used: problems.append(('plain', k, i, used.get(i))); continue
        used[i] = k
    refill = {}
    if any(k in REFILL for k in keys):
        labR, _, _ = regions(kind, True, RAD)
        for k in keys:
            if k in REFILL:
                i = at(labR, *LABELS[k]); refill[k] = labR == i
                if not i: problems.append(('refill', k))
    plain = np.isin(labA, list(used))
    for reg in refill.values(): plain |= reg                      # pixels of sections traced directly
    narrow = [k for k in keys if k in NARROW]
    hulls = {}
    if narrow:
        labB, _, _ = regions(kind, True, RAD)
        own = raw & ~dilate(plain, 1)                      # true section pixels not already claimed
        ids = {k: at(labB, *LABELS[k]) for k in narrow}
        for i in set(ids.values()):
            group = [k for k in narrow if ids[k] == i]
            if not i: problems.append(('narrow-none', group)); continue
            fl, fn = label(own & (labB == i))
            pts = {k: [] for k in group}
            for f in range(1, fn + 1):
                reg = fl == f; ys, xs = np.nonzero(reg)
                if len(xs) < 6: continue
                cx, cy = xs.mean() + X0, ys.mean() + Y0
                k = min(group, key=lambda g: (LABELS[g][0] - cx) ** 2 + (LABELS[g][1] - cy) ** 2)
                pts[k] += outline(reg)
            for k in group:
                if len(pts[k]) < 3: problems.append(('narrow-empty', k)); continue
                hulls[k] = [[x + X0, y + Y0] for x, y in hull(pts[k])]
    for i, k in used.items(): shapes.append({'key': k, 'kind': kind, 'pts': poly_of(labA == i)})
    for k, reg in refill.items(): shapes.append({'key': k, 'kind': kind, 'pts': poly_of(reg)})
    for k, h in hulls.items(): shapes.append({'key': k, 'kind': kind, 'pts': h})
    covered = lambda reg: (reg & plain).sum() > 0.5 * reg.sum() and not any(labA[reg][0] == i for i in used) or any(inside((float(np.nonzero(reg)[1].mean()) + X0, float(np.nonzero(reg)[0].mean()) + Y0), h) for h in hulls.values())
    for i in range(1, int(labA.max()) + 1):               # unnumbered blocks (top band, floor boxes)
        reg = labA == i
        if i in used or reg.sum() < 120 or covered(reg): continue
        shapes.append({'key': None, 'kind': kind, 'pts': poly_of(reg)})
    for reg in decorA:                                     # entry tabs and small floor blocks
        if covered(reg): continue
        shapes.append({'key': None, 'kind': kind, 'pts': poly_of(reg), 'tab': True})

# courtside labels are small text plates: take the bounding box of the blue pixels around each
for n, (x0, y0, x1, y1) in {1: (1024, 650, 1046, 775), 2: (1024, 775, 1046, 900), 3: (955, 940, 1002, 960), 4: (878, 940, 924, 960), 5: (876, 590, 924, 610), 6: (955, 590, 1002, 610)}.items():
    ys, xs = np.nonzero(masks['blue'][y0 - Y0:y1 - Y0, x0 - X0:x1 - X0])
    if not len(xs): problems.append(('courtside', n)); continue
    a, b, c, d = int(xs.min()) + x0, int(ys.min()) + y0, int(xs.max()) + x0 + 1, int(ys.max()) + y0 + 1
    shapes = [s for s in shapes if s['key'] or not all(a - 2 <= x <= c + 2 and b - 2 <= y <= d + 2 for x, y in s['pts'])]
    shapes.append({'key': f'courtside:{n}', 'kind': 'blue', 'pts': [[a, b], [c, b], [c, d], [a, d]]})

json.dump(shapes, open(out_json, 'w'))
im2 = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(im2)
for s in shapes:
    col = (120, 200, 120) if s.get('tab') else (70, 120, 245) if s['kind'] == 'blue' else (225, 225, 225)
    if s['key'] is None and not s.get('tab'): col = (250, 200, 90)
    d.polygon([(x - X0, y - Y0) for x, y in s['pts']], fill=col, outline=(0, 0, 0))
for s in shapes:
    if s['key'] and not s['key'].startswith('courtside'): lx, ly = LABELS[s['key']]; d.text((lx - X0 - 6, ly - Y0 - 5), s['key'].split(':')[1], fill=(0, 0, 0))
im2.save(out_png)
got = {s['key'] for s in shapes if s['key']}
print(len(shapes), 'shapes; labelled', len(got), 'of', len(LABELS), '; missing', sorted(set(LABELS) - got)); print('problems', problems)
