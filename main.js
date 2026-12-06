import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { MAP_SHAPES, MAP_VIEWBOX } from './mapShapes.js';

/* ---------- event layout: ?event=basketball (Sydney Kings) or ?event=concert (seated floor, end stage) ---------- */
const EVENT = new URLSearchParams(location.search).get('event') === 'concert' ? 'concert' : 'basketball';
const CONCERT = EVENT === 'concert';
const DATA = CONCERT ? await import('./seats_concert.js') : await import('./seats.js');
const REAL_SEATS = CONCERT ? DATA.REAL_SEATS_CONCERT : DATA.REAL_SEATS;
const STAGE = DATA.STAGE ?? null;                           // stage outline [[x, z] x4] in metres (concert only)
{
  document.body.classList.toggle('concert', CONCERT);
  document.getElementById(CONCERT ? 'swC' : 'swB').classList.add('on');
  document.getElementById('title').innerHTML = CONCERT ? 'Afterpay Arena <span>Seat View</span>' : 'Sydney Kings <span>Seat View</span>';
  document.getElementById('subtitle').textContent = CONCERT ? 'Concert · seated floor, end stage' : 'Sydney Kings basketball · NBL';
  document.title = `${CONCERT ? 'Concert' : 'Sydney Kings'} – Afterpay Arena Seat View`;
}
const FOCUS = CONCERT ? new THREE.Vector3((STAGE[0][0] + STAGE[2][0]) / 2, 3.5, (STAGE[0][1] + STAGE[2][1]) / 2) : new THREE.Vector3(0, 1.2, 0);

/* ------------------------------------------------------------------
   Arena definition. Everything (3D bowl, seats, 2D map, camera targets)
   is generated from this one table, so they can never disagree.
   Units are metres. x = court length (+x = north end), z = court width
   (+z = east side), y = up.

   CALIBRATED from the venue's official seat map (afterpayarena.com.au,
   concert layout), assuming 0.5 m per seat:
     - bowl plan shape: rounded rectangle, core half-extents 24.8 x 8.7 m
     - where each tier starts/ends in plan, row pitch, rows per tier
     - the angular span of every numbered section (strings below)
   DERIVED, not measured: all heights/rakes (sightline rule, see below).
   BASKETBALL LAYOUT taken from the venue's Kings ticket map: the south end
   (sections 13-17) has only its 10 permanent rows, the north end (3-7) has
   the full retractable stand, and courtside is six blocks (1-2 on the west
   sideline, 3-4 north baseline, 5-6 south baseline; benches on the east).
   STILL ESTIMATED: exact courtside block sizes and what fills the south-end floor.
------------------------------------------------------------------- */
const SEAT_W = 0.5, AISLE = 1.1, EYE = 1.22;
const HX = 24.8, HZ = 8.7, ROOF_Y = 39, OUTER_R = 51.5;

// "section:fromDeg:toDeg:realSeatCount" — polar angle about centre court, 0 = north end, 90 = east side
const MAP_LOWER = '1:44.3:75.7:365 2:32.3:56.7:375 3:11.4:37.0:260 4:7.7:22.6:349 5:351.9:7.5:419 6:339.4:352.4:366 7:320.5:338.9:276 8:303.3:327.2:334 9:283.9:318.9:383 10:253.8:288.6:366 11:223.2:256.7:366 12:215.3:235.5:322 13:203.2:216.5:151 14:187.7:200.7:132 15:173.7:185.2:164 16:159.6:172.3:184 17:143.5:158.0:203 18:121.4:144.8:321 19:102.2:136.7:332 20:77.4:106.0:367';
const MAP_CLUB = '21:149.0:156.4:84 22:139.5:147.9:84 23:129.9:139.5:83 24:116.1:130.7:140 25:99.2:114.6:116 26:83.1:98.0:134 27:66.5:78.9:116 28:51.7:64.7:140 29:42.0:50.6:84 30:33.6:40.7:85 31:24.7:31.2:85 32:15.2:21.9:86 33:6.9:12.9:87 34:356.2:4.7:102 35:345.7:353.4:88 36:336.2:343.8:86 37:326.6:335.0:85 38:317.1:326.2:86 39:307.0:317.9:85 40:295.1:308.1:140 41:281.2:295.8:116 42:262.1:278.6:130 43:245.4:258.6:116 44:231.2:244.1:140 45:222.0:230.0:84 46:213.4:220.5:84 47:204.7:211.0:84 48:195.9:202.5:84 49:186.8:194.0:84 50:174.7:183.8:102 51:167.3:173.2:84 52:158.3:165.0:84';
const MAP_UPPER = '53:37.9:47.4:254 54:27.5:36.6:231 55:16.6:25.7:254 56:6.0:14.8:271 57:355.7:4.5:275 58:344.2:353.9:272 59:333.3:342.8:254 60:322.5:331.9:228 61:311.7:322.4:176 62:301.1:312.4:146 63:291.9:303.1:162 64:278.4:293.8:193 65:262.8:277.5:197 66:246.6:260.5:217 67:236.4:248.6:260 68:226.9:237.4:231 69:217.5:226.8:231 70:207.4:216.1:231 71:196.8:205.6:254 72:186.0:195.8:248 73:174.6:184.3:275 74:165.2:174.2:249 75:154.6:163.3:254 76:143.8:153.5:254 77:133.2:143.9:231 78:123.0:134.3:229 79:111.3:125.0:230 80:97.7:113.3:303 81:84.2:97.3:308 82:67.7:83.3:303 83:57.5:70.0:262 84:47.4:57.9:230';

/* ---------- bowl path: rounded rectangle (core hx x hz) offset outward by R ---------- */
const wrap180 = d => ((d + 180) % 360 + 360) % 360 - 180;
function makePath(hx, hz, rref) {
  const arc = Math.PI / 2 * rref;
  const segs = [
    { len: hz, x0: hx, z0: 0, dx: 0, dz: 1, nx: 1, nz: 0 },
    { len: arc, cx: hx, cz: hz, a0: 0 },
    { len: 2 * hx, x0: hx, z0: hz, dx: -1, dz: 0, nx: 0, nz: 1 },
    { len: arc, cx: -hx, cz: hz, a0: Math.PI / 2 },
    { len: 2 * hz, x0: -hx, z0: hz, dx: 0, dz: -1, nx: -1, nz: 0 },
    { len: arc, cx: -hx, cz: -hz, a0: Math.PI },
    { len: 2 * hx, x0: -hx, z0: -hz, dx: 1, dz: 0, nx: 0, nz: -1 },
    { len: arc, cx: hx, cz: -hz, a0: 1.5 * Math.PI },
    { len: hz, x0: hx, z0: -hz, dx: 0, dz: 1, nx: 1, nz: 0 },
  ];
  const total = segs.reduce((s, g) => s + g.len, 0);
  /** Point at perimeter fraction u (0 = north end, running towards the east side) and offset R. */
  const point = (u, R) => {
    let d = (((u % 1) + 1) % 1) * total;
    for (const g of segs) {
      if (d <= g.len) {
        if (g.cx !== undefined) {
          const a = g.a0 + (d / g.len) * Math.PI / 2, nx = Math.cos(a), nz = Math.sin(a);
          return { x: g.cx + R * nx, z: g.cz + R * nz, nx, nz };
        }
        return { x: g.x0 + g.dx * d + g.nx * R, z: g.z0 + g.dz * d + g.nz * R, nx: g.nx, nz: g.nz };
      }
      d -= g.len;
    }
    return point(0, R);
  };
  /** Perimeter fraction whose point at offset R sits at polar angle `deg`. */
  const uAt = (deg, R) => {
    let best = 0, bd = 1e9; const N = 2880;
    for (let i = 0; i < N; i++) { const p = point(i / N, R), d = Math.abs(wrap180(Math.atan2(p.z, p.x) * 180 / Math.PI - deg)); if (d < bd) { bd = d; best = i; } }
    return best / N;
  };
  return { point, uAt };
}
const MAIN = makePath(HX, HZ, 35);
/** A straight block edge from (x0,z0) to (x1,z1); R offsets away from centre court. Used for courtside blocks. */
function makeLine(x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
  let nx = dz / L, nz = -dx / L; if (nx * (x0 + x1) + nz * (z0 + z1) < 0) { nx = -nx; nz = -nz; }
  return { point: (u, R) => ({ x: x0 + dx * u + nx * R, z: z0 + dz * u + nz * R, nx, nz }) };
}
// courtside (basketball) or floor (concert) sections come straight from Ticketek's seat map: flat floor seating
const FLOOR_SECS = REAL_SEATS.filter(o => o.tier === (CONCERT ? 'floor' : 'courtside')).map(o => ({ num: o.sec, rows: o.rows.map(r => r.row) }));

function measuredSections(str, Rmid) {
  const s = str.split(' ').map(e => { const [num, lo, hi, real] = e.split(':').map(Number); return { num, lo, hi, real, mid: ((lo + wrap180(hi - lo) / 2) % 360 + 360) % 360 }; })
    .sort((a, b) => a.mid - b.mid);
  const bounds = s.map((a, i) => { const b = s[(i + 1) % s.length]; return MAIN.uAt(a.hi + wrap180(b.lo - a.hi) / 2, Rmid); });   // aisle after section i
  return s.map((a, i) => { const u0 = bounds[(i - 1 + s.length) % s.length], u1 = bounds[i]; return { num: a.num, real: a.real, u0, u1: u1 > u0 ? u1 : u1 + 1 }; });
}

const letters = (a, b) => { const o = []; for (let c = a.charCodeAt(0); c <= b.charCodeAt(0); c++) o.push(String.fromCharCode(c)); return o; };
const dbl = (a, b) => letters(a, b).map(l => l + l);
const LOWER_SIDE = [...dbl('D', 'L'), ...letters('A', 'J')];      // 19 rows: 9 retractable + 10 fixed
const LOWER_END = [...dbl('D', 'S'), ...letters('A', 'J')];       // 26 rows: 16 retractable + 10 fixed
const END_STAND = new Set([3, 4, 5, 6, 7, 13, 14, 15, 16, 17]);   // full retractable stands at both ends for basketball

// rEnd = back edge of the tier (offset from the core). Heights are not in this table: no published
// section drawing of the bowl exists, so they are DERIVED below from the calibrated plan using the
// standard sightline rule (each row's eye sees the near sideline over the head in front by C metres).
const TIERS = [
  CONCERT
    ? { id: 'floor', name: 'Floor', flat: true, path: MAIN, secs: FLOOR_SECS, rEnd: 0, depth: 0.9, color: '#e0457b', seat: 0x3a1424 }
    : { id: 'courtside', name: 'Courtside', flat: true, path: MAIN, secs: FLOOR_SECS, rEnd: 0, depth: 0.9, color: '#f5b82e', seat: 0x3a2a10 },
  { id: 'lower', name: 'Lower Bowl (Ground Level)', path: MAIN, secs: measuredSections(MAP_LOWER, 16), rowsFor: n => END_STAND.has(n) ? LOWER_END : LOWER_SIDE,
    rEnd: 24.6, depth: 0.87, C: 0.09, fixedRows: 10, fill: 0.78, color: '#6d3bb0', seat: 0x3b2470 },
  { id: 'club', name: 'Club Level (Level 1)', path: MAIN, secs: measuredSections(MAP_CLUB, 31.4), rowsFor: () => letters('A', 'H'),
    rEnd: 35.06, depth: 0.92, C: 0.09, color: '#3f6fb5', seat: 0x24345e },
  { id: 'upper', name: 'Upper Concourse (Level 3)', path: MAIN, secs: measuredSections(MAP_UPPER, 44), rowsFor: () => letters('A', 'O'),
    rEnd: 50.35, depth: 0.85, C: 0.06, color: '#4a5068', seat: 0x2c3042 },
];
TIERS.forEach(t => t.secs.forEach(s => { s.rows = s.rows ?? t.rowsFor(s.num); }));
const rowFront = (t, n, r) => t.rEnd - (n - r) * t.depth;

/* ---------- heights: sightline-derived ----------
   Focal point = the near sideline at floor level, seen from a sideline section (the closest, so the
   governing case). Riser for the next row: N = H*T/D + C*(1 + T/D), where H is the eye height above
   the focal point, D its horizontal distance, T the row depth. Capped at a 34 degree rake.
   Assumed, not measured: first lower-bowl row 1.2 m above the floor; club front row 2.9 m above the
   lower concourse; upper front row 4.7 m above the club's back row (one suite level between). */
const SIDELINE = 7.5, MAX_RAKE = Math.tan(34 * Math.PI / 180);
function sightlineRows(t, n, y0) {
  const ys = [y0];
  for (let r = 0; r < n - 1; r++) {
    const H = ys[r] + EYE, D = HZ + rowFront(t, n, r) + 0.6 * t.depth - SIDELINE;
    ys.push(ys[r] + Math.min(H * t.depth / D + t.C * (1 + t.depth / D), t.depth * MAX_RAKE));
  }
  return ys;
}
{
  const [cs, lo, cl, up] = TIERS;
  cs.base = 0; cs.secs.forEach(s => { s.ys = s.rows.map((_, r) => CONCERT ? 0.05 : 0.05 + r * 0.1); });   // concert floor is flat; courtside rows step up slightly
  // lower: permanent back rows share one profile all round; the retractable rows in front run straight
  // down to the first row, so the longer end stands are shallower than the sides
  const side = sightlineRows(lo, LOWER_SIDE.length, 1.2), nFix = lo.fixedRows, fixed = side.slice(-nFix);
  lo.base = 0; lo.secs.forEach(s => {
    const nRet = s.rows.length - nFix;
    s.ys = nRet === LOWER_SIDE.length - nFix ? side : [...Array(nRet).keys()].map(r => 1.2 + (fixed[0] - 1.2) * r / nRet).concat(fixed);
  });
  lo.yTop = side.at(-1);
  cl.y0 = lo.yTop + 2.9; cl.base = lo.yTop;
  const cy = sightlineRows(cl, 8, cl.y0); cl.secs.forEach(s => { s.ys = cy; }); cl.yTop = cy.at(-1);
  up.y0 = cl.yTop + 4.7; up.base = cl.yTop + 0.8;
  const uy = sightlineRows(up, 15, up.y0); up.secs.forEach(s => { s.ys = uy; }); up.yTop = uy.at(-1);
  cs.yTop = 0.45;
}
/** Row letters as sold: the real rows where we have them, else the model's rows (courtside). */
const rowsOf = (ti, k) => TIERS[ti].secs[k].realRows ?? TIERS[ti].secs[k].rows;
const sectionNumber = (t, k) => t.secs[k].num;

/* ---------- seat table ----------
   Every seat is a real one from Ticketek's seat map (seats.js): sections, row letters and seat numbers as
   sold, laid on the venue-map calibration. Heights come from the stepped concrete of the section each
   seat sits in; courtside is flat floor seating. */
const seats = [];                 // {t, k, r, n, x, y, z, nx, nz}; n = real seat number
const blocks = new Map();         // "t|k|r" -> {start, count, nums}
const coreR = (x, z) => Math.hypot(x - Math.max(-HX, Math.min(HX, x)), z - Math.max(-HZ, Math.min(HZ, z)));
/* Lower bowl: the stands are built from the real rows. Each row is one tread at its mean distance from the
   bowl core; tread height follows the sideline sightline profile as a function of that distance (so the
   retractable rows in front run down towards the floor). */
const LOWER_Y = (() => {
  const lo = TIERS[1], n = LOWER_SIDE.length, side = sightlineRows(lo, n, 1.2);
  const P = side.map((y, r) => [rowFront(lo, n, r) + 0.5 * lo.depth, y]);
  return R => {
    let i = P.findIndex(p => p[0] > R); i = i < 1 ? (i === 0 ? 1 : P.length - 1) : i;
    const [r0, y0] = P[i - 1], [r1, y1] = P[i];
    return Math.max(0.35, y0 + (y1 - y0) * (R - r0) / (r1 - r0));
  };
})();
for (const rs of REAL_SEATS) {
  const ti = TIERS.findIndex(t => t.id === rs.tier), t = TIERS[ti], k = t.secs.findIndex(s => s.num === rs.sec), sec = t.secs[k];
  sec.realRows = rs.rows.map(r => r.row);
  const nR = sec.rows.length, r0 = rowFront(t, nR, 0);
  let treadY = null;
  if (t.id === 'lower') {
    // rows are stored front to back; treads span the midpoints between neighbouring rows
    const Rs = rs.rows.map(r => r.seats.reduce((a, s) => a + coreR(s[0], s[1]), 0) / r.seats.length).sort((a, b) => a - b);
    const edges = Rs.map((R, i) => i ? (R + Rs[i - 1]) / 2 : R - 0.45).concat(Rs.at(-1) + 0.45);
    sec.prof = [[edges[0], 0]];
    Rs.forEach((R, i) => sec.prof.push([edges[i], LOWER_Y(R)], [edges[i + 1], LOWER_Y(R)]));
    sec.top = LOWER_Y(Rs.at(-1));
    treadY = R => { let i = 0; while (i < Rs.length - 1 && R > edges[i + 1]) i++; return LOWER_Y(Rs[i]); };
  }
  rs.rows.forEach((row, r) => {
    const start = seats.length;
    for (const [x, z, n, h] of row.seats) {
      const step = Math.max(0, Math.min(nR - 1, Math.floor((coreR(x, z) - r0) / t.depth)));
      const y = t.flat ? sec.ys[Math.min(r, nR - 1)] : treadY ? treadY(coreR(x, z)) : sec.ys[step];
      seats.push({ t: ti, k, r, n, x, y, z, nx: Math.sin(h), nz: Math.cos(h) });
    }
    blocks.set(`${ti}|${k}|${r}`, { start, count: seats.length - start, nums: row.seats.map(s => s[2]) });
  });
}

/* ---------- renderer / scene ---------- */
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06070d);
scene.fog = new THREE.FogExp2(0x0a0b16, 0.0042);          // arena haze: far stands fall away slightly
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
const HOME = new THREE.Vector3(60, 36, 0), HOME_FOV = 55;   // from the north end, matching the seat map's orientation
camera.position.copy(HOME);

// Event lighting: the stands sit in a dim cool fill, the floor is lit hard from the roof rig.
scene.add(new THREE.HemisphereLight(0xcfd6ff, 0x1a1830, 0.85));
scene.add(new THREE.AmbientLight(0xffffff, 0.22));
const sun = new THREE.DirectionalLight(0xfff2e0, 0.7); sun.position.set(8, 40, 12); scene.add(sun);
[[-9, -7, 1], [9, 7, 1], [-9, 7, 0], [9, -7, 0]].forEach(([x, z, shadow]) => {
  const sp = new THREE.SpotLight(0xfff4e2, 1900, 90, 0.52, 0.7, 2);
  sp.position.set(x, ROOF_Y - 2.5, z); sp.target.position.set(x * 0.6, 0, z * 0.25);
  if (shadow) { sp.castShadow = true; sp.shadow.mapSize.set(2048, 2048); sp.shadow.camera.near = 12; sp.shadow.camera.far = 50; sp.shadow.bias = -0.0004; sp.shadow.radius = 4; }
  scene.add(sp, sp.target);
});

// post-processing: bloom so LED ribbons, light banks and the scoreboard actually glow
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, flatShading: true, ...extra });
/** Unlit emissive surface; k > 1 pushes it into HDR so the bloom pass picks it up. */
const glow = (color, k = 2.4, extra = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide, fog: false, ...extra });
const scrollers = [];                                      // [texture, speed] animated in the render loop
/** A tiling LED-ribbon texture with repeated text. */
function ledTexture(text, bg, fg, w = 1024, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = `bold ${h * 0.62}px system-ui, "Segoe UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h * 0.54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** Sweep a 2D profile [[R, y], ...] along the bowl path from u0 to u1. `capY` closes the two ends down to that height. */
function sweep(profile, material, { path = MAIN, u0 = 0, u1 = 1, NU = 256, capY, uRep = 1 } = {}) {
  const P = profile.length, pos = [], idx = [], uv = [];
  for (let i = 0; i <= NU; i++) for (let j = 0; j < P; j++) { const p = path.point(u0 + (u1 - u0) * i / NU, profile[j][0]); pos.push(p.x, profile[j][1], p.z); uv.push(i / NU * uRep, j / (P - 1)); }
  for (let i = 0; i < NU; i++) for (let j = 0; j < P - 1; j++) { const a = i * P + j, b = a + 1, c = a + P, d = c + 1; idx.push(a, c, b, b, c, d); }
  if (capY !== undefined) for (const i of [0, NU]) {
    const base = pos.length / 3;
    for (let j = 0; j < P; j++) { const p = path.point(u0 + (u1 - u0) * i / NU, profile[j][0]); pos.push(p.x, capY, p.z); uv.push(0, 0); }
    for (let j = 0; j < P - 1; j++) { const a = i * P + j, b = a + 1, c = base + j, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, material); scene.add(m); return m;
}

/* ---------- bowl structure ---------- */
const concrete = std(0x3a3d4c);
TIERS.forEach(t => !t.flat && t.secs.forEach(sec => {
  const n = sec.rows.length, prof = sec.prof ?? [[rowFront(t, n, 0), t.base]];
  if (!sec.prof) for (let r = 0; r < n; r++) { const y = sec.ys[r]; prof.push([rowFront(t, n, r), y], [rowFront(t, n, r + 1), y]); }
  else if (prof.at(-1)[0] < t.rEnd) prof.push([t.rEnd, prof.at(-1)[1]]);         // fill to the concourse
  sweep(prof, concrete, { path: sec.path ?? t.path, u0: sec.u0, u1: sec.u1, NU: Math.max(6, Math.round((sec.u1 - sec.u0) * 300)), capY: t.base });
}));
const [CS, LO, CL, UP] = TIERS;
const CL_R0 = CL.rEnd - 8 * CL.depth, UP_R0 = UP.rEnd - 15 * UP.depth;
sweep([[LO.rEnd, LO.yTop], [CL_R0, LO.yTop]], std(0x2a2c38));                                // lower concourse walkway
{
  const ribbon = (text, bg, fg, R, y0, y1, reps, speed) => {
    const tex = ledTexture(text, bg, fg); scrollers.push([tex, speed]);
    sweep([[R, y0], [R, y1]], glow(0xffffff, 1.9, { map: tex }), { NU: 512, uRep: reps });
  };
  if (CONCERT) {
    ribbon('AFTERPAY ARENA   ◆   LIVE   ◆', '#3a0d24', '#ff7aa8', CL_R0 - 0.04, CL.y0 - 1.1, CL.y0 - 0.2, 21, 0.012);
    ribbon('SYDNEY OLYMPIC PARK   ◆   LIVE MUSIC   ◆', '#ff7aa8', '#2a0a1c', UP_R0 - 0.06, UP.y0 - 1.0, UP.y0 - 0.15, 27, -0.01);
  } else {
    ribbon('SYDNEY KINGS   ◆   GO KINGS   ◆', '#4b2482', '#f5b82e', CL_R0 - 0.04, CL.y0 - 1.1, CL.y0 - 0.2, 21, 0.012);    // club LED ribbon
    ribbon('MAKE SOME NOISE   ◆   DE-FENCE   ◆', '#f5b82e', '#2a1450', UP_R0 - 0.06, UP.y0 - 1.0, UP.y0 - 0.15, 27, -0.01); // upper LED ribbon
  }
}
sweep([[CL.rEnd, CL.yTop], [UP_R0, CL.yTop], [UP_R0, UP.base]], std(0x23252f));                 // behind club
{
  // suite level (Level 2): warm-lit glass boxes divided by mullions
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#ffd9a0'); gr.addColorStop(0.55, '#b9824a'); gr.addColorStop(1, '#2a1d14');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128); g.fillStyle = '#0c0d14'; g.fillRect(0, 0, 10, 128); g.fillRect(246, 0, 10, 128); g.fillRect(0, 0, 256, 8); g.fillRect(0, 100, 256, 28);
  g.fillStyle = 'rgba(20,14,10,.75)'; for (let i = 0; i < 5; i++) { const x = 40 + i * 42; g.beginPath(); g.arc(x, 78, 9, 0, 7); g.fill(); g.fillRect(x - 12, 86, 24, 20); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 8;
  sweep([[UP_R0 - 0.05, UP.base], [UP_R0 - 0.05, UP.y0 - 1.1]], glow(0xffffff, 0.95, { map: tex }), { NU: 512, uRep: 52 });
}
{
  // glass balustrades at the front of the club and upper tiers
  const glass = new THREE.MeshStandardMaterial({ color: 0xa8c8ff, transparent: true, opacity: 0.13, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  sweep([[CL_R0 - 0.04, CL.y0 - 0.2], [CL_R0 - 0.04, CL.y0 + 0.75]], glass);
  sweep([[UP_R0 - 0.06, UP.y0 - 0.15], [UP_R0 - 0.06, UP.y0 + 0.8]], glass);
  const rail = std(0x8d93a8, { roughness: 0.4, metalness: 0.6, flatShading: false });
  sweep([[CL_R0 - 0.08, CL.y0 + 0.75], [CL_R0, CL.y0 + 0.75]], rail); sweep([[UP_R0 - 0.1, UP.y0 + 0.8], [UP_R0 - 0.02, UP.y0 + 0.8]], rail);
}
sweep([[UP.rEnd, UP.yTop], [OUTER_R, UP.yTop], [OUTER_R, ROOF_Y]], std(0x1b1c26));           // back wall

// roof + trusses + light banks
{
  const shape = new THREE.Shape();
  for (let i = 0; i < 128; i++) { const p = MAIN.point(i / 128, OUTER_R + 0.5); i ? shape.lineTo(p.x, p.z) : shape.moveTo(p.x, p.z); }
  const g = new THREE.ShapeGeometry(shape); g.rotateX(Math.PI / 2); g.translate(0, ROOF_Y, 0);
  scene.add(new THREE.Mesh(g, std(0x14151d)));
  const v = [];
  for (const R of [4, 15, 26, 37, 48]) for (let i = 0; i < 96; i++) { const a = MAIN.point(i / 96, R), b = MAIN.point((i + 1) / 96, R); v.push(a.x, ROOF_Y - 1.2, a.z, b.x, ROOF_Y - 1.2, b.z); }
  for (let i = 0; i < 18; i++) { const a = MAIN.point(i / 18, 0), b = MAIN.point(i / 18, OUTER_R); v.push(a.x, ROOF_Y - 1.2, a.z, b.x, ROOF_Y - 1.2, b.z); }  // 18 mast lines
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x4a4d60 })));
  const bank = new THREE.BoxGeometry(3, 0.25, 1.2), bm = glow(0xfff1d6, 5), housing = new THREE.BoxGeometry(3.4, 0.5, 1.6), hm = std(0x0c0d12);
  for (let x = -27; x <= 27; x += 9) for (const z of [-12, 12]) {
    const m = new THREE.Mesh(bank, bm); m.position.set(x, ROOF_Y - 2.2, z); scene.add(m);
    const h = new THREE.Mesh(housing, hm); h.position.set(x, ROOF_Y - 1.85, z); scene.add(h);
  }
  // rigging truss the scoreboard hangs from, and its cables
  const truss = new THREE.Mesh(new THREE.BoxGeometry(16, 0.5, 16), new THREE.MeshBasicMaterial({ color: 0x23252f, wireframe: true })); truss.position.y = ROOF_Y - 3; scene.add(truss);
  const cv = []; for (const [x, z] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) cv.push(x, 27.75, z, x * 1.4, ROOF_Y - 3, z * 1.4);
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cv, 3));
  scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x6a6e82 })));
}

/* ---------- floor, court, hoops, scoreboard, players ---------- */
{
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(110, 80), std(CONCERT ? 0x1b1418 : 0x15161f)); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; floor.receiveShadow = true; scene.add(floor);
  if (CONCERT) buildStage();
  else {

  const S = 64, W = 32, H = 19, c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
  const g = c.getContext('2d'), X = x => (x + W / 2) * S, Z = z => (z + H / 2) * S;
  g.fillStyle = '#4b2482'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#d9a866'; g.fillRect(X(-14), Z(-7.5), 28 * S, 15 * S);
  for (let i = 0; i < 28 * 8; i++) { g.fillStyle = `rgba(90,50,10,${0.03 + Math.random() * 0.06})`; g.fillRect(X(-14) + i * S / 8, Z(-7.5), S / 8, 15 * S); }
  g.lineWidth = 0.06 * S; g.strokeStyle = '#fff';
  for (const sgn of [-1, 1]) {
    const bx = sgn * 14, hoop = sgn * (14 - 1.575);
    g.fillStyle = '#4b2482'; g.fillRect(Math.min(X(bx), X(bx - sgn * 5.8)), Z(-2.45), 5.8 * S, 4.9 * S);
    g.strokeRect(Math.min(X(bx), X(bx - sgn * 5.8)), Z(-2.45), 5.8 * S, 4.9 * S);
    g.beginPath(); g.arc(X(bx - sgn * 5.8), Z(0), 1.8 * S, 0, Math.PI * 2); g.stroke();
    const a = Math.acos((7.5 - 0.9) / 6.75);                       // three-point line
    g.beginPath();
    g.moveTo(X(bx), Z(-6.6)); g.lineTo(X(hoop - sgn * 6.75 * Math.sin(a)), Z(-6.6));
    if (sgn > 0) g.arc(X(hoop), Z(0), 6.75 * S, Math.PI + (Math.PI / 2 - a), Math.PI - (Math.PI / 2 - a), true);
    else g.arc(X(hoop), Z(0), 6.75 * S, -(Math.PI / 2 - a), Math.PI / 2 - a, false);
    g.lineTo(X(bx), Z(6.6)); g.stroke();
    g.beginPath(); g.arc(X(hoop), Z(0), 1.25 * S, Math.PI / 2, -Math.PI / 2, sgn < 0); g.stroke();
  }
  g.strokeRect(X(-14), Z(-7.5), 28 * S, 15 * S);
  g.beginPath(); g.moveTo(X(0), Z(-7.5)); g.lineTo(X(0), Z(7.5)); g.stroke();
  g.fillStyle = '#f5b82e'; g.beginPath(); g.arc(X(0), Z(0), 1.8 * S, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#4b2482'; g.font = `bold ${1.1 * S}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SK', X(0), Z(0.05));
  g.fillStyle = '#f5b82e'; g.font = `bold ${1.2 * S}px system-ui, sans-serif`;
  g.fillText('S Y D N E Y', X(0), Z(8.55));
  g.save(); g.translate(X(0), Z(-8.55)); g.rotate(Math.PI); g.fillText('S Y D N E Y', 0, 0); g.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const court = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32 }));   // polished hardwood: picks up a sheen from the rig
  court.rotation.x = -Math.PI / 2; court.position.y = 0.02; court.receiveShadow = true; scene.add(court);
  const cast = o => { o.traverse(m => { if (m.isMesh) m.castShadow = true; }); return o; };

  for (const sgn of [-1, 1]) {                                       // hoops
    const grp = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.05, 1.8), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, roughness: 0.1 }));
    board.position.set(14 - 1.2, 3.42, 0); grp.add(board);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.06, 1.05, 1.8)), new THREE.LineBasicMaterial({ color: 0xffffff })); edge.position.copy(board.position); grp.add(edge);
    const sq = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.59, 0.45)), new THREE.LineBasicMaterial({ color: 0xffffff })); sq.rotation.y = Math.PI / 2; sq.position.set(14 - 1.235, 3.28, 0); grp.add(sq);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.02, 8, 24), glow(0xff5a1f, 1.3)); rim.rotation.x = Math.PI / 2; rim.position.set(14 - 1.575, 3.05, 0); grp.add(rim);
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.14, 0.42, 12, 3, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.7 })); net.position.set(14 - 1.575, 2.84, 0); grp.add(net);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 0.25), std(0x222222)); arm.position.set(14 + 0.1, 3.3, 0); arm.rotation.z = 0.25; grp.add(arm);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3, 1.2), std(0x4b2482)); post.position.set(14 + 1.6, 1.5, 0); grp.add(post);
    for (const m of [arm, post]) m.castShadow = true;
    grp.scale.x = sgn; scene.add(grp);
  }

  // sideline LED advertising boards + scorer's table
  for (const sgn of [1]) {                                           // east side only: the west sideline has courtside seats
    const tex = ledTexture(sgn > 0 ? 'SYDNEY KINGS   ◆   HOME COURT   ◆' : 'GO KINGS   ◆   SYDNEY   ◆', sgn > 0 ? '#1a0d36' : '#f5b82e', sgn > 0 ? '#f5b82e' : '#2a1450');
    tex.repeat.x = 3; scrollers.push([tex, 0.03 * sgn]);
    const b = new THREE.Mesh(new THREE.BoxGeometry(24, 0.75, 0.12), [std(0x111118), std(0x111118), std(0x111118), std(0x111118), glow(0xffffff, 1.7, { map: tex }), glow(0xffffff, 1.7, { map: tex })]);
    b.position.set(0, 0.4, sgn * 9.3); b.castShadow = true; scene.add(b);
  }

  // east sideline: team benches either side of the scorer's table (the LED board above)
  for (const sx of [-1, 1]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(8, 0.45, 0.55), std(0x2a1450)); bench.position.set(sx * 8, 0.25, 10.4); bench.castShadow = true; scene.add(bench);
    const back = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 0.08), std(0x4b2482)); back.position.set(sx * 8, 0.7, 10.7); scene.add(back);
  }

  // centre-hung scoreboard with a running game clock
  const sc = document.createElement('canvas'); sc.width = 1024; sc.height = 512;
  const s = sc.getContext('2d'), st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8;
  let clock = 151, lastTick = -1;
  const drawBoard = () => {
    s.fillStyle = '#07070d'; s.fillRect(0, 0, 1024, 512);
    const gr = s.createLinearGradient(0, 0, 1024, 0); gr.addColorStop(0, '#4b2482'); gr.addColorStop(0.5, '#6d3bb0'); gr.addColorStop(1, '#4b2482');
    s.fillStyle = gr; s.fillRect(0, 0, 1024, 92); s.fillStyle = '#f5b82e'; s.fillRect(0, 92, 1024, 6);
    s.textAlign = 'center'; s.textBaseline = 'middle'; s.font = 'bold 54px system-ui'; s.fillText('SYDNEY KINGS  ·  HOME GAME', 512, 48);
    s.fillStyle = '#12121c'; s.fillRect(60, 130, 392, 290); s.fillRect(572, 130, 392, 290);
    s.fillStyle = '#fff'; s.font = 'bold 200px system-ui'; s.fillText('88', 256, 250); s.fillText('84', 768, 250);
    s.font = 'bold 44px system-ui'; s.fillStyle = '#f5b82e'; s.fillText('KINGS', 256, 385); s.fillStyle = '#b8bacb'; s.fillText('VISITORS', 768, 385);
    s.fillStyle = '#ff4433'; s.font = 'bold 72px system-ui'; s.fillText(`Q4  ${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`, 512, 462);
    st.needsUpdate = true;
  };
  drawBoard();
  scrollers.tick = now => { const sec = Math.floor(now / 1000); if (sec !== lastTick) { lastTick = sec; clock = clock > 0 ? clock - 1 : 720; drawBoard(); } };
  const face = glow(0xffffff, 1.5, { map: st, side: THREE.FrontSide }), dark = std(0x0d0d14);
  const board = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 11), [face, face, dark, dark, face, face]); board.position.y = 25; scene.add(board);
  const ringTex = ledTexture('KINGS   ◆   KINGS   ◆', '#4b2482', '#ffffff'); ringTex.repeat.x = 6; scrollers.push([ringTex, 0.05]);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.9, 64, 1, true), glow(0xffffff, 2, { map: ringTex })); ring.position.y = 21.3; scene.add(ring);
  const ring2 = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 8.4, 0.35, 64, 1, true), glow(0xf5b82e, 2.2)); ring2.position.y = 28.3; scene.add(ring2);

  // players, for scale
  const SKIN = [0x8d5a3b, 0x5c3a25, 0xc68b62, 0x3f2718, 0xe0ac86];
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 });
  const G = { torso: new THREE.CapsuleGeometry(0.19, 0.42, 4, 10), shorts: new THREE.CylinderGeometry(0.2, 0.22, 0.34, 10), leg: new THREE.CapsuleGeometry(0.075, 0.72, 3, 8),
    arm: new THREE.CapsuleGeometry(0.055, 0.58, 3, 8), head: new THREE.SphereGeometry(0.12, 14, 10), shoe: new THREE.BoxGeometry(0.12, 0.09, 0.3) };
  [[-9, -2, 0], [-6, 3, 0], [-11, 1, 0], [-4, -4, 0], [-7.5, 0, 0], [-8, -3, 1], [-5, 2, 1], [-11.5, -0.5, 1], [-3, -3, 1], [-6.5, 5, 1]].forEach(([x, z, team], i) => {
    const p = new THREE.Group(), jersey = mat(team ? 0xf4f4f6 : 0x5b2d90), skin = mat(SKIN[i % SKIN.length]), shoe = mat(team ? 0x22232b : 0xf5b82e);
    const add = (g, m, px, py, pz, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(px, py, pz); o.rotation.z = rz; p.add(o); return o; };
    add(G.torso, jersey, 0, 1.42, 0); add(G.shorts, jersey, 0, 1.0, 0); add(G.head, skin, 0, 1.93, 0);
    for (const sd of [-1, 1]) { add(G.leg, skin, sd * 0.11, 0.48, 0); add(G.shoe, shoe, sd * 0.11, 0.05, 0.05); add(G.arm, skin, sd * 0.27, 1.38, 0, sd * (i % 3 === 0 ? 2.6 : 0.16)); }
    p.position.set(x, 0.02, z); p.rotation.y = Math.atan2(-12.4 - x, -z) + (team ? Math.PI : 0) + (i * 1.7 % 1 - 0.5);
    p.scale.setScalar(1 + (i % 4) * 0.02); scene.add(cast(p));
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), mat(0xd9682a)); ball.position.set(-7.25, 1.25, 0.3); ball.castShadow = true; scene.add(ball);
  }
}

/** Concert end stage, from Ticketek's stage outline: deck, LED backdrop and side screens, lighting truss with
    beams, a crowd barrier, and the front-of-house mixing desk in the gap Ticketek leaves behind floor section H. */
function buildStage() {
  const xs = STAGE.map(p => p[0]), zs = STAGE.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), cz = (z0 + z1) / 2, W = z1 - z0, D = x1 - x0;
  const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  add(new THREE.Mesh(new THREE.BoxGeometry(D, 1.8, W), std(0x0d0d12)), (x0 + x1) / 2, 0.9, cz);                 // deck
  add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.25, W), glow(0xff3d7f, 2.2)), x1 + 0.05, 1.7, cz);          // deck edge light
  const screen = ledTexture('◆   AFTERPAY ARENA   ◆   LIVE   ', '#14051f', '#ff5fa2', 1024, 256); scrollers.push([screen, 0.015]);
  const back = add(new THREE.Mesh(new THREE.PlaneGeometry(W * 0.8, 8), glow(0xffffff, 1.4, { map: screen })), x0 + 0.6, 7.5, cz); back.rotation.y = Math.PI / 2;
  for (const s of [-1, 1]) {                                                                                     // side screens
    const t = ledTexture('◆ LIVE ◆', '#14051f', '#7ad7ff', 512, 512);
    const m = add(new THREE.Mesh(new THREE.PlaneGeometry(4.5, 6), glow(0xffffff, 1.3, { map: t })), x1 - 1.5, 9, cz + s * (W / 2 + 3.5)); m.rotation.y = Math.PI / 2;
  }
  const truss = std(0x2a2c38, { metalness: 0.6, roughness: 0.4 });
  add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, W + 4), truss), x1 - 1, 14, cz);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, W + 4), truss), (x0 + x1) / 2, 15, cz);
  for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 14, 0.6), truss), x1 - 1, 7, cz + s * (W / 2 + 2));
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xff6fb0, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {                                                                                  // light beams onto the stage
    const z = z0 + 2 + i * (W - 4) / 6, beam = new THREE.Mesh(new THREE.ConeGeometry(1.8, 12, 20, 1, true), beamMat);
    beam.position.set(x1 - 1 - 3, 8, z); beam.rotation.z = -0.25; scene.add(beam);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.5, 10), glow(0xffd1e6, 3)), x1 - 1, 13.6, z);
  }
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });                                   // band, for scale
  [[x1 - 2.5, cz], [x1 - 5, cz - 4], [x1 - 5, cz + 4], [x0 + 3, cz]].forEach(([x, z], i) => {
    const p = new THREE.Group(), body = mat([0x111111, 0x2b2b33, 0x3b1d2b, 0x1d2b3b][i]);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.5, 4, 10), body); torso.position.y = 1.25;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), mat(0xc68b62)); head.position.y = 1.8;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 0.2), body); legs.position.y = 0.4;
    p.add(torso, head, legs); p.position.set(x, 1.8, z); p.rotation.y = Math.PI / 2; scene.add(p);
  });
  add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, W + 6), std(0x6a6e82, { metalness: 0.5 })), x1 + 2.6, 0.55, cz);   // crowd barrier
  // front-of-house mix position: the block Ticketek leaves out of floor section H
  const foh = REAL_SEATS.find(o => o.tier === 'floor' && o.sec === 'H'), hb = foh.rows.flatMap(r => r.seats);
  const hx = Math.max(...hb.map(s => s[0])) + 3.2, hz = hb.reduce((a, s) => a + s[1], 0) / hb.length;
  add(new THREE.Mesh(new THREE.BoxGeometry(4, 0.6, 7), std(0x1a1b24)), hx, 0.3, hz);
  add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 5), std(0x0b0b10)), hx, 1.15, hz);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 4.6), glow(0x7ad7ff, 1.2)), hx - 0.72, 1.5, hz);
}

/* ---------- seats + crowd (instanced) ---------- */
const seatGeo = mergeGeometries([
  new THREE.BoxGeometry(0.44, 0.08, 0.42).translate(0, 0.42, 0),
  new THREE.BoxGeometry(0.44, 0.5, 0.06).translate(0, 0.68, 0.22),
]);
const seatMesh = new THREE.InstancedMesh(seatGeo, new THREE.MeshLambertMaterial(), seats.length);
const crowdGeo = mergeGeometries([
  new THREE.CapsuleGeometry(0.17, 0.3, 3, 8).scale(1.15, 1, 0.75).translate(0, 0.76, 0.02),   // torso + shoulders
  new THREE.BoxGeometry(0.36, 0.14, 0.4).translate(0, 0.5, -0.16),                             // lap
]);
const crowdMesh = new THREE.InstancedMesh(crowdGeo, new THREE.MeshLambertMaterial(), seats.length);
// heads are a second instanced mesh sharing the same transforms, so they can carry skin and hair tones
const headGeo = mergeGeometries([
  new THREE.SphereGeometry(0.105, 10, 8).translate(0, 1.17, 0),
  new THREE.CylinderGeometry(0.045, 0.05, 0.1, 6).translate(0, 1.05, 0),
]);
const headMesh = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial(), seats.length);
headMesh.instanceMatrix = crowdMesh.instanceMatrix;
const SKINS = [0xf1c7a5, 0xe0ac86, 0xc68b62, 0x9a6442, 0x6b4129, 0x4a2c1b, 0xf6d6bd, 0xd9a47c];
const SHIRTS = [0x5b2d90, 0x5b2d90, 0x7a3fd0, 0xf5b82e, 0xf5b82e, 0xffffff, 0x1b1b22, 0x777b88, 0xc8553d, 0x2d5fa8];
const occupied = new Uint8Array(seats.length);
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(0, 0, 0), col = new THREE.Color();
  let rnd = 12345; const rand = () => (rnd = (rnd * 1664525 + 1013904223) >>> 0) / 4294967296;
  seats.forEach((s, i) => {
    q.setFromAxisAngle(up, Math.atan2(s.nx, s.nz));
    m.compose(new THREE.Vector3(s.x, s.y, s.z), q, one); seatMesh.setMatrixAt(i, m);
    seatMesh.setColorAt(i, col.setHex(TIERS[s.t].seat).offsetHSL(0, 0, (rand() - 0.5) * 0.03));
    occupied[i] = rand() < 0.78 ? 1 : 0;
    m.compose(new THREE.Vector3(s.x, s.y, s.z), q, occupied[i] ? one : zero); crowdMesh.setMatrixAt(i, m);
    crowdMesh.setColorAt(i, col.setHex(SHIRTS[Math.floor(rand() * SHIRTS.length)]).offsetHSL(0, 0, (rand() - 0.5) * 0.1));
    headMesh.setColorAt(i, col.setHex(SKINS[Math.floor(rand() * SKINS.length)]));
  });
}
scene.add(seatMesh, crowdMesh, headMesh);

/* ---------- camera modes: orbit -> fly -> seat ---------- */
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0); controls.enableDamping = true; controls.minDistance = 8; controls.maxDistance = 78; controls.maxPolarAngle = 1.45;
let mode = 'orbit', fly = null, yaw = 0, pitch = 0, selected = -1;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const inward = s => V(-s.nx, 0, -s.nz);
const eyeOf = s => V(s.x - s.nx * 0.12, s.y + EYE, s.z - s.nz * 0.12);

function currentLook() {
  if (mode === 'orbit') return controls.target.clone();
  return camera.position.clone().add(camera.getWorldDirection(V(0, 0, 0)).multiplyScalar(25));
}
function startFly(p3, look, fov, p1, p2, dur, done) {
  fly = { t0: performance.now(), dur, p0: camera.position.clone(), p1, p2, p3, l0: currentLook(), l1: look, f0: camera.fov, f1: fov, done };
  mode = 'fly'; controls.enabled = false;
}
function flyToSeat(i, quick = false) {
  const s = seats[i], eye = eyeOf(s), f = inward(s);
  const p2 = eye.clone().addScaledVector(f, quick ? 3 : 14).add(V(0, quick ? 1.5 : 7, 0));
  let p1;
  if (quick) p1 = camera.position.clone().add(V(0, 1.5, 0)).addScaledVector(f, 3);
  else if (selected >= 0 && mode !== 'orbit') p1 = camera.position.clone().addScaledVector(inward(seats[selected]), 12).add(V(0, 8, 0));
  else p1 = camera.position.clone().lerp(p2, 0.4).add(V(0, 4, 0));
  startFly(eye, FOCUS.clone(), 62, p1, p2, quick ? 1100 : 3400, () => {
    const d = FOCUS.clone().sub(eye).normalize(); yaw = Math.atan2(-d.x, -d.z); pitch = Math.asin(d.y); mode = 'seat';
  });
}
function flyHome() {
  const p0 = camera.position.clone();
  const p1 = selected >= 0 && mode === 'seat' ? p0.clone().addScaledVector(inward(seats[selected]), 12).add(V(0, 8, 0)) : p0.clone().lerp(HOME, 0.3);
  startFly(HOME.clone(), V(0, 1, 0), HOME_FOV, p1, HOME.clone().lerp(p0, 0.3).setY(HOME.y), 2600, () => {
    controls.target.set(0, 1, 0); controls.enabled = true; mode = 'orbit'; setHud();
  });
}

/* ---------- selection + UI ---------- */
const $ = id => document.getElementById(id);
const selTier = $('selTier'), selSec = $('selSec'), selRow = $('selRow'), selSeat = $('selSeat'), hud = $('hud'), map = $('map');
const fill = (sel, items, value) => { sel.innerHTML = items.map(([v, l]) => `<option value="${v}">${l}</option>`).join(''); if (value !== undefined) sel.value = value; };
const tmpM = new THREE.Matrix4(), tmpC = new THREE.Color();
const setScale = (i, on) => { crowdMesh.getMatrixAt(i, tmpM); const p = V(0, 0, 0), q = new THREE.Quaternion(), s = V(0, 0, 0); tmpM.decompose(p, q, s); tmpM.compose(p, q, on ? V(1, 1, 1) : V(0, 0, 0)); crowdMesh.setMatrixAt(i, tmpM); crowdMesh.instanceMatrix.needsUpdate = true; };

const distLabel = s => CONCERT
  ? `${Math.round(Math.hypot(s.x - FOCUS.x, s.z - FOCUS.z))} m from the stage`
  : `${Math.round(Math.hypot(s.x, s.y + EYE, s.z))} m from centre court`;
function setHud() {
  if (selected < 0) { hud.textContent = 'Pick a section on the map, or click any seat'; return; }
  const s = seats[selected], t = TIERS[s.t];
  hud.innerHTML = `<b>${t.name}</b> · Section ${sectionNumber(t, s.k)} · Row ${rowsOf(s.t, s.k)[s.r]} · Seat ${s.n}`;
  // seat card
  $('tkSec').textContent = sectionNumber(t, s.k); $('tkRow').textContent = rowsOf(s.t, s.k)[s.r]; $('tkSeat').textContent = s.n;
  $('tkMeta').innerHTML = `<b>${t.name}</b> · ${distLabel(s)}${s.y > 0.5 ? ` · ${s.y.toFixed(0)} m up` : ''}`;
  const b = blocks.get(`${s.t}|${s.k}|${s.r}`), nRows = rowsOf(s.t, s.k).length;
  $('nPrev').disabled = selected <= b.start; $('nNext').disabled = selected >= b.start + b.count - 1;
  $('nFwd').disabled = s.r <= 0; $('nBack').disabled = s.r >= nRows - 1;
  // shareable link + keep the section when switching layouts (bowl sections exist in both)
  const q = new URLSearchParams({ event: EVENT, level: t.id, sec: sectionNumber(t, s.k), row: rowsOf(s.t, s.k)[s.r], seat: s.n });
  history.replaceState(null, '', `?${q}`);
  for (const [id, ev] of [['swB', 'basketball'], ['swC', 'concert']]) $(id).href = t.flat ? `?event=${ev}` : `?event=${ev}&level=${t.id}&sec=${sectionNumber(t, s.k)}`;
}
/** Move along the row (d = ±1 seat) or between rows (dr = ±1, + is further back), keeping the nearest seat number. */
function nudge(d, dr = 0) {
  if (selected < 0) return;
  const s = seats[selected], b = blocks.get(`${s.t}|${s.k}|${s.r}`), quick = mode !== 'orbit';
  if (dr) { const r = s.r + dr; if (r < 0 || r >= rowsOf(s.t, s.k).length) return; select(seatAt(s.t, s.k, r, s.n), { quick }); return; }
  const j = selected + d; if (j < b.start || j >= b.start + b.count) return;
  select(j, { quick });
}
$('nPrev').onclick = () => nudge(-1); $('nNext').onclick = () => nudge(1);
$('nFwd').onclick = () => nudge(0, -1); $('nBack').onclick = () => nudge(0, 1);
addEventListener('keydown', e => {
  if (e.target.closest?.('select, input, textarea')) return;
  const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (k) { e.preventDefault(); nudge(...k); }
  else if (e.key === 'Escape' && mode === 'seat') flyHome();
});
$('btnShare').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); toast('Link copied — it opens this exact seat'); }
  catch { toast('Copy the address bar to share this seat'); }
};
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2200); }
const ctrl = $('ctrl'); let ctrlMode = '';
function setCtrl() {
  if (mode === ctrlMode) return; ctrlMode = mode;
  ctrl.style.display = mode === 'fly' ? 'none' : '';
  ctrl.innerHTML = mode === 'seat'
    ? 'Drag to look around · Scroll to zoom · <kbd>←</kbd><kbd>→</kbd> seats · <kbd>↑</kbd><kbd>↓</kbd> rows · <kbd>Esc</kbd> overview'
    : 'Drag to orbit · Scroll to zoom · Click any seat to sit there';
}
function select(i, { quick = false, go = true } = {}) {
  if (selected >= 0) { seatMesh.setColorAt(selected, tmpC.setHex(TIERS[seats[selected].t].seat)); setScale(selected, occupied[selected]); }
  selected = i; const s = seats[i], t = TIERS[s.t];
  seatMesh.setColorAt(i, tmpC.setHex(0xffc400)); seatMesh.instanceColor.needsUpdate = true; setScale(i, false);
  fill(selTier, TIERS.map((x, j) => [j, x.name]), s.t);
  fill(selSec, t.secs.map((sec, k) => [k, sec.num]).sort((a, b) => String(a[1]).localeCompare(String(b[1]), undefined, { numeric: true })), s.k);
  fill(selRow, rowsOf(s.t, s.k).map((r, j) => [j, r]), s.r);
  fill(selSeat, blocks.get(`${s.t}|${s.k}|${s.r}`).nums.map(n => [n, n]), s.n);
  map.querySelectorAll('.sel').forEach(e => e.classList.remove('sel'));
  map.querySelector(`[data-t="${s.t}"][data-k="${s.k}"]`)?.classList.add('sel');
  const dot = $('dot'), mc = mapCentre.get(`${s.t}|${s.k}`); if (mc) { dot.setAttribute('cx', mc[0]); dot.setAttribute('cy', mc[1] + 17); dot.style.display = ''; }
  drawSeatChart(s.t, s.k);
  setHud(); if (go) flyToSeat(i, quick);
}
/** Pick a seat by row index and real seat number inside a section; with no number (or one this row
    doesn't have) it takes the nearest number, and with no row the middle row's middle seat. */
function seatAt(t, k, r, n) {
  const rows = rowsOf(t, k); r = Math.min(r ?? Math.floor(rows.length / 2), rows.length - 1);
  let b = blocks.get(`${t}|${k}|${r}`);
  while (!b.count && r < rows.length - 1) b = blocks.get(`${t}|${k}|${++r}`);
  if (n == null || Number.isNaN(n)) return b.start + Math.floor(b.count / 2);
  let best = 0; b.nums.forEach((m, j) => { if (Math.abs(m - n) < Math.abs(b.nums[best] - n)) best = j; });
  return b.start + best;
}
const sameSection = (t, k) => selected >= 0 && mode === 'seat' && seats[selected].t === t && seats[selected].k === k;
selTier.onchange = () => { const t = +selTier.value; select(seatAt(t, TIERS[t].secs.reduce((b, s, k, a) => s.num < a[b].num ? k : b, 0))); };
selSec.onchange = () => select(seatAt(+selTier.value, +selSec.value));
selRow.onchange = () => select(seatAt(+selTier.value, +selSec.value, +selRow.value, +selSeat.value), { quick: sameSection(+selTier.value, +selSec.value) });
selSeat.onchange = () => select(seatAt(+selTier.value, +selSec.value, +selRow.value, +selSeat.value), { quick: sameSection(+selTier.value, +selSec.value) });
$('btnGo').onclick = () => selected >= 0 && flyToSeat(selected);
$('btnHome').onclick = flyHome;
$('chkCrowd').onchange = e => { crowdMesh.visible = headMesh.visible = e.target.checked; };

/* ---------- 2D seat map: outlines traced from the Kings ticket map (mapShapes.js) ----------
   The ticket map is a schematic, not to scale, so it is only the picker; the 3D bowl keeps its own
   calibrated geometry and the two are linked by section number. */
const mapCentre = new Map();      // "t|k" -> [x, y] in map coordinates, for the selected-seat marker
{
  const tierIndex = Object.fromEntries(TIERS.map((t, i) => [t.id, i]));
  map.setAttribute('viewBox', MAP_VIEWBOX);
  let svg = CONCERT ? '' : `<rect x="890" y="688" width="94" height="175" fill="#d9a866" stroke="#4b2482" stroke-width="5"/>`
    + `<line x1="890" y1="775.5" x2="984" y2="775.5" stroke="#fff" stroke-width="1.5"/><circle cx="937" cy="775.5" r="11" fill="#f5b82e"/>`, labels = '';
  for (const sh of MAP_SHAPES) {
    if (!sh.key) { svg += `<polygon class="${sh.tab ? 'tab' : 'blk'}" points="${sh.pts}"/>`; continue; }
    const [id, num] = sh.key.split(':'), ti = tierIndex[id], t = TIERS[ti], k = t?.secs.findIndex(x => x.num === +num);
    if (ti === undefined || k < 0) continue;                       // courtside blocks are not there in concert mode
    mapCentre.set(`${ti}|${k}`, sh.label ?? sh.c);
    svg += `<polygon class="sec" data-t="${ti}" data-k="${k}" fill="${t.color}" points="${sh.pts}"><title>${t.name} – ${id === 'courtside' ? 'Courtside' : 'Section'} ${num}</title></polygon>`;
    if (sh.label) labels += `<text x="${sh.label[0]}" y="${sh.label[1]}">${num}</text>`;
  }
  if (CONCERT) {
    // The traced ticket map has no floor plan, so draw the stage and floor sections from their real positions,
    // placed with a similarity fit (reflection allowed) from lower-bowl seat centres to their map labels.
    const P = [], Q = [];
    TIERS[1].secs.forEach((sec, k) => {
      const mc = mapCentre.get(`1|${k}`); if (!mc) return;
      const ss = seats.filter(s => s.t === 1 && s.k === k);
      P.push([ss.reduce((a, s) => a + s.x, 0) / ss.length, ss.reduce((a, s) => a + s.z, 0) / ss.length]); Q.push(mc);
    });
    const fit = flip => {
      const p = P.map(([x, z]) => [x, flip ? -z : z]), n = p.length;
      const pm = p.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n], [0, 0]), qm = Q.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n], [0, 0]);
      let sa = 0, sb = 0, sp = 0;
      p.forEach((q, i) => { const px = q[0] - pm[0], pz = q[1] - pm[1], qx = Q[i][0] - qm[0], qy = Q[i][1] - qm[1]; sa += px * qx + pz * qy; sb += px * qy - pz * qx; sp += px * px + pz * pz; });
      const a = sa / sp, b = sb / sp, f = ([x, z]) => { const zz = flip ? -z : z, dx = x - pm[0], dz = zz - pm[1]; return [qm[0] + a * dx - b * dz, qm[1] + b * dx + a * dz]; };
      return { f, err: p.reduce((e, _, i) => e + Math.hypot(...[0, 1].map(j => f(P[i])[j] - Q[i][j])), 0) };
    };
    const { f: toMap } = [fit(false), fit(true)].sort((a, b) => a.err - b.err)[0];
    const poly = pts => pts.map(p => toMap(p).map(v => v.toFixed(1)).join(',')).join(' ');
    svg += `<polygon points="${poly(STAGE)}" fill="#2a2c3c" stroke="#ff5fa2" stroke-width="3"/>`;
    const sc = toMap([FOCUS.x, FOCUS.z]); labels += `<text x="${sc[0]}" y="${sc[1]}" style="font-size:15px;letter-spacing:2px">STAGE</text>`;
    TIERS[0].secs.forEach((sec, k) => {
      const ss = seats.filter(s => s.t === 0 && s.k === k), xs = ss.map(s => s.x), zs = ss.map(s => s.z);
      const [ax, bx, az, bz] = [Math.min(...xs) - 0.3, Math.max(...xs) + 0.3, Math.min(...zs) - 0.3, Math.max(...zs) + 0.3];
      const c = toMap([(ax + bx) / 2, (az + bz) / 2]); mapCentre.set(`0|${k}`, [c[0], c[1] - 17]);
      svg += `<polygon class="sec" data-t="0" data-k="${k}" fill="${TIERS[0].color}" points="${poly([[ax, az], [bx, az], [bx, bz], [ax, bz]])}"><title>Floor – Section ${sec.num}</title></polygon>`;
      labels += `<text x="${c[0]}" y="${c[1]}">${sec.num}</text>`;
    });
  }
  map.innerHTML = svg + labels + `<circle id="dot" r="9" fill="#fff" stroke="#000" stroke-width="3" style="display:none;pointer-events:none"/>`;
  map.addEventListener('click', e => {
    const el = e.target.closest('.sec'); if (!el) return;
    select(seatAt(+el.dataset.t, +el.dataset.k));
    // on phones the seat chart is below the map: bring it into view
    if (matchMedia('(max-width: 760px)').matches) $('seatBlock').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const tip = $('mapTip');
  map.addEventListener('pointerover', e => {
    const el = e.target.closest('.sec'); if (!el) return;
    const t = TIERS[+el.dataset.t], sec = t.secs[+el.dataset.k], n = rowsOf(+el.dataset.t, +el.dataset.k).length;
    tip.textContent = `${t.name.replace(/ \(.*\)/, '')} ${sec.num} · ${n} rows`;
  });
  map.addEventListener('pointerleave', () => { tip.textContent = ''; });
  $('legend').innerHTML = TIERS.map(t => { const n = t.secs.map(s => s.num); return `<span><i style="background:${t.color}"></i>${t.name}${t.id === 'courtside' ? '' : t.flat ? ` ${n[0]}–${n.at(-1)}` : ` ${Math.min(...n)}–${Math.max(...n)}`}</span>`; }).join('');
  fill(selTier, [['', 'Choose…'], ...TIERS.map((x, j) => [j, x.name])], '');
  fill(selSec, [['', '—']]); fill(selRow, [['', '—']]); fill(selSeat, [['', '—']]);
}

/* ---------- section seat chart: every seat of the chosen section at its real position, court at the bottom ----------
   Coordinates are metres, turned so you look at the chart the way you'd face the court from the section. */
const chart = $('seatChart'), chartBox = $('seatBlock'), chartCap = $('chartCap');
let chartKey = '', chartVB = null, chartFull = null;
const CHART_HINT = 'Tap a seat · scroll to zoom';
const seatLabel = i => { const s = seats[i]; return `Row ${rowsOf(s.t, s.k)[s.r]} · Seat ${s.n}`; };
const setVB = vb => { chartVB = vb; chart.setAttribute('viewBox', vb.join(' ')); };
function drawSeatChart(t, k) {
  const key = `${t}|${k}`;
  if (key !== chartKey) {
    chartKey = key;
    const rows = rowsOf(t, k), all = [];
    let fx = 0, fz = 0;
    rows.forEach((_, r) => {
      const b = blocks.get(`${t}|${k}|${r}`), row = [];
      for (let i = b.start; i < b.start + b.count; i++) { row.push(i); fx -= seats[i].nx; fz -= seats[i].nz; }
      all.push(row);
    });
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;            // facing the court
    if (CONCERT && TIERS[t].flat) { fx = Math.sign(FOCUS.x - seats[all.flat()[0]].x) || -1; fz = 0; }   // floor grid: square to the stage
    const P = i => [-seats[i].x * fz + seats[i].z * fx, seats[i].x * fx + seats[i].z * fz];
    const pts = all.flat().map(P), us = pts.map(p => p[0]), vs = pts.map(p => p[1]);
    const u0 = Math.min(...us) - 1.4, u1 = Math.max(...us) + 1.4, v0 = Math.min(...vs) - 0.8, v1 = Math.max(...vs) + 1.6;
    const col = TIERS[t].color;
    let svg = `<line x1="${u0 + 0.6}" x2="${u1 - 0.6}" y1="${v1 - 0.55}" y2="${v1 - 0.55}" stroke="${col}" stroke-width=".12" opacity=".6"/>`
      + `<text x="${(u0 + u1) / 2}" y="${v1 - 0.2}" font-size=".42" style="letter-spacing:.2px">${CONCERT ? 'STAGE' : 'COURT'}</text>`;
    all.forEach((row, r) => {
      if (!row.length) return;
      const ends = [row[0], row[row.length - 1]].map(P).sort((a, b) => a[0] - b[0]);
      svg += `<text x="${ends[0][0] - 0.65}" y="${ends[0][1]}" font-size=".42">${rows[r]}</text><text x="${ends[1][0] + 0.65}" y="${ends[1][1]}" font-size=".42">${rows[r]}</text>`;
      for (const i of row) { const [u, v] = P(i); svg += `<circle class="st" data-i="${i}" cx="${u.toFixed(2)}" cy="${v.toFixed(2)}" r=".23" fill="${col}"/>`; }
    });
    chart.innerHTML = svg;
    chartFull = [u0, v0, u1 - u0, v1 - v0]; setVB(chartFull);
    chartBox.classList.add('on');
  }
  chart.querySelector('.st.sel')?.classList.remove('sel');
  chart.querySelector(`.st[data-i="${selected}"]`)?.classList.add('sel');
  chartCap.textContent = CHART_HINT;
}
{
  // hover shows the seat, click flies there; wheel zooms and drag pans the chart
  let drag = null;
  const toChart = e => { const r = chart.getBoundingClientRect(), s = Math.max(chartVB[2] / r.width, chartVB[3] / r.height);
    return [chartVB[0] + chartVB[2] / 2 + (e.clientX - r.left - r.width / 2) * s, chartVB[1] + chartVB[3] / 2 + (e.clientY - r.top - r.height / 2) * s, s]; };
  chart.addEventListener('pointerover', e => { const c = e.target.closest('.st'); if (c) chartCap.textContent = seatLabel(+c.dataset.i); });
  chart.addEventListener('pointerleave', () => { chartCap.textContent = CHART_HINT; });
  chart.addEventListener('wheel', e => {
    e.preventDefault(); if (!chartVB) return;
    const [mx, my] = toChart(e), f = Math.exp(e.deltaY * 0.0015), [x, y, w, h] = chartVB;
    const nw = Math.min(chartFull[2] * 1.5, Math.max(3, w * f)), g = nw / w;
    setVB([mx - (mx - x) * g, my - (my - y) * g, nw, h * g]);
  }, { passive: false });
  chart.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: 0, target: e.target }; chart.setPointerCapture(e.pointerId); });
  chart.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (drag.moved > 4) { const s = toChart(e)[2]; setVB([chartVB[0] - dx * s, chartVB[1] - dy * s, chartVB[2], chartVB[3]]); }
  });
  chart.addEventListener('pointerup', () => {
    const c = drag && drag.moved <= 4 && drag.target.closest?.('.st'); drag = null;
    if (c && +c.dataset.i !== selected) { const s = seats[+c.dataset.i]; select(+c.dataset.i, { quick: sameSection(s.t, s.k) }); }
  });
  chart.addEventListener('dblclick', () => chartFull && setVB(chartFull));
}

/* ---------- pointer: look-around in seat mode, click-to-pick everywhere ---------- */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
const el = renderer.domElement;
el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, moved: 0 }; });
addEventListener('pointermove', e => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down.moved += Math.abs(dx) + Math.abs(dy); down.x = e.clientX; down.y = e.clientY;
  if (mode === 'seat') { const k = 0.0028 * camera.fov / 60; yaw += dx * k; pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * k)); }
});
addEventListener('pointerup', e => {
  if (down && down.moved < 5 && e.target === el && mode !== 'fly') {
    const r = el.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera); const hit = ray.intersectObject(seatMesh)[0];
    if (hit && hit.instanceId !== selected) select(hit.instanceId);
  }
  down = null;
});
el.addEventListener('wheel', e => { if (mode === 'seat') { e.preventDefault(); camera.fov = Math.max(18, Math.min(80, camera.fov + e.deltaY * 0.03)); camera.updateProjectionMatrix(); } }, { passive: false });

/* ---------- loop ---------- */
function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(stage); resize();

const bez = (a, b, c, d, t) => { const u = 1 - t; return a.clone().multiplyScalar(u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t); };
renderer.setAnimationLoop(now => {
  if (mode === 'fly' && fly) {
    const raw = Math.min(1, (now - fly.t0) / fly.dur), t = ease(raw);
    camera.position.copy(bez(fly.p0, fly.p1, fly.p2, fly.p3, t));
    camera.lookAt(fly.l0.clone().lerp(fly.l1, ease(Math.min(1, raw * 1.6))));
    camera.fov = fly.f0 + (fly.f1 - fly.f0) * t; camera.updateProjectionMatrix();
    if (raw >= 1) { const d = fly.done; fly = null; d(); }
  } else if (mode === 'seat') camera.rotation.set(pitch, yaw, 0, 'YXZ');
  else controls.update();
  for (const [tex, speed] of scrollers) tex.offset.x = (now / 1000 * speed) % 1;
  scrollers.tick?.(now);
  composer.render();
  setCtrl();
  if (!renderer.shown) { renderer.shown = true; $('loader').classList.add('gone'); }
});

/* ---------- open a shared seat: ?event=..&level=..&sec=..&row=..&seat=.. ---------- */
{
  const q = new URLSearchParams(location.search), ti = TIERS.findIndex(t => t.id === q.get('level'));
  const k = ti >= 0 ? TIERS[ti].secs.findIndex(s => String(s.num) === q.get('sec')) : -1;
  if (k >= 0) {
    const r = q.has('row') ? rowsOf(ti, k).indexOf(q.get('row')) : -1;
    setTimeout(() => select(seatAt(ti, k, r >= 0 ? r : undefined, q.has('seat') ? +q.get('seat') : undefined)), 400);
  }
}

/** Model-vs-official seat counts per section, for checking the calibration. */
function compare() {
  return TIERS.filter(t => t.secs[0].real).map(t => {
    const rows = t.secs.map((s, k) => ({ num: s.num, real: s.real, model: s.rows.reduce((a, _, r) => a + blocks.get(`${TIERS.indexOf(t)}|${k}|${r}`).count, 0) }));
    return { tier: t.id, real: rows.reduce((a, r) => a + r.real, 0), model: rows.reduce((a, r) => a + r.model, 0), rows };
  });
}
window.__arena = { seats, TIERS, select, seatAt, flyHome, compare, camera, renderer, composer, get mode() { return mode; }, get selected() { return selected; } };
