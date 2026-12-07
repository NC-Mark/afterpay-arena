/* A little basketball game for the court: two teams running possessions (dribble, pass, shoot, rebound),
   referees, benches, coaches, the scorer's table, cheer squads and courtside camera operators.
   It is decoration, not a rules engine. Metres; x = court length, z = court width; hoops at x = ±12.43. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HOOP_X = 12.425, RIM_Y = 3.05, BALL_R = 0.12;
const SKIN = [0x8d5a3b, 0x5c3a25, 0xc68b62, 0x3f2718, 0xe0ac86, 0xf1c7a5];
const HAIR = [0x100c0a, 0x100c0a, 0x2b1c12, 0x6b4a28, 0xb58f4c];
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turn = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

const mats = new Map();
const mat = c => mats.get(c) ?? mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })).get(c);
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8);
const G = {
  chest: new THREE.CylinderGeometry(0.21, 0.15, 0.55, 10).scale(1, 1, 0.64), shoulders: new THREE.SphereGeometry(0.21, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 0.64),
  hips: new THREE.CylinderGeometry(0.15, 0.16, 0.2, 10).scale(1, 1, 0.7), head: new THREE.SphereGeometry(0.115, 14, 10).scale(0.94, 1.1, 1),
  hair: new THREE.SphereGeometry(0.122, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.95, 1.1, 1.02), neck: new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8),
  thigh: capsule(0.085, 0.34), short: new THREE.CylinderGeometry(0.1, 0.095, 0.34, 9), shin: capsule(0.062, 0.36), shoe: new THREE.BoxGeometry(0.13, 0.1, 0.3),
  upper: capsule(0.052, 0.24), fore: capsule(0.04, 0.24), hand: new THREE.SphereGeometry(0.05, 8, 6), plate: new THREE.PlaneGeometry(0.2, 0.2),
};

/* To keep draw calls down, everything rigid on one joint is baked into a single vertex-coloured mesh. */
const clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
const tint = new THREE.Color(), flat = new Map();
function baked(geo, colour) {
  let src = flat.get(geo); if (!src) flat.set(geo, src = geo.index ? geo.toNonIndexed() : geo);
  const g = src.clone(), n = g.attributes.position.count, c = new Float32Array(n * 3);
  tint.setHex(colour); for (let i = 0; i < n; i++) tint.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}

/* A soft disc under each moving player: far cheaper than re-rendering shadow maps every frame. */
const blobGeo = new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });

/** Collapse people who never move into one mesh (one draw call instead of a dozen each). */
function freeze(scene, people) {
  const parts = [];
  for (const p of people) {
    p.root.updateMatrixWorld(true);
    p.root.traverse(o => { if (o.isMesh && o.material === clothMat) parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld)); });
    scene.remove(p.root);
  }
  scene.add(new THREE.Mesh(mergeGeometries(parts), clothMat));
}

const numberTex = new Map();
function numberMaterial(n, colour) {
  const key = `${n}${colour}`;
  if (!numberTex.has(key)) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = colour; g.font = 'bold 50px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 32, 36);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    numberTex.set(key, new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8 }));
  }
  return numberTex.get(key);
}

/** An articulated person facing +z, about 1.95 m tall at scale 1. */
function person(scene, { top, bottom, shoes, trim, number, long = false, sleeves = false, scale = 1, shadow = true }) {
  const skin = SKIN[Math.floor(Math.random() * SKIN.length)];
  const root = new THREE.Group(), hips = new THREE.Group(), torso = new THREE.Group();
  const joints = new Map();
  const add = (parent, geo, colour, x, y, z, rx = 0) => {
    if (!joints.has(parent)) joints.set(parent, []);
    joints.get(parent).push(baked(geo, colour).rotateX(rx).translate(x, y, z));
  };
  const plate = (z, ry, y) => { const o = new THREE.Mesh(G.plate, numberMaterial(number, trim)); o.position.set(0, y, z); o.rotation.y = ry; torso.add(o); };
  root.add(hips); hips.add(torso); hips.position.y = 0.98;
  add(hips, G.hips, bottom, 0, 0, 0);
  add(torso, G.chest, top, 0, 0.35, 0); add(torso, G.shoulders, top, 0, 0.625, 0); add(torso, G.neck, skin, 0, 0.72, 0);
  add(torso, G.head, skin, 0, 0.86, 0); add(torso, G.hair, HAIR[Math.floor(Math.random() * HAIR.length)], 0, 0.875, -0.012, -0.35);
  if (number !== undefined) {
    plate(0.137, 0, 0.4); plate(-0.137, Math.PI, 0.44);
  }
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(), knee = new THREE.Group(); hip.position.set(s * 0.105, -0.02, 0); knee.position.y = -0.46; hips.add(hip); hip.add(knee);
    add(hip, G.thigh, long ? bottom : skin, 0, -0.23, 0); if (!long) add(hip, G.short, bottom, 0, -0.16, 0);
    add(knee, G.shin, long ? bottom : skin, 0, -0.23, 0); add(knee, G.shoe, shoes, 0, -0.45, 0.06);
    legs.push({ hip, knee });
    const shoulder = new THREE.Group(), elbow = new THREE.Group(); shoulder.position.set(s * 0.245, 0.57, 0); elbow.position.y = -0.31; torso.add(shoulder); shoulder.add(elbow);
    add(shoulder, G.upper, sleeves ? top : skin, 0, -0.155, 0); add(elbow, G.fore, sleeves ? top : skin, 0, -0.15, 0); add(elbow, G.hand, skin, 0, -0.32, 0);
    arms.push({ shoulder, elbow, side: s });
  }
  for (const [joint, parts] of joints) { joint.add(new THREE.Mesh(mergeGeometries(parts), clothMat)); }
  root.scale.setScalar(scale); scene.add(root);
  if (shadow) { const blob = new THREE.Mesh(blobGeo, blobMat); blob.position.y = 0.035; root.add(blob); }
  return { root, hips, torso, legs, arms };
}

/** Joint angles. Negative x swings a limb forward; z on a shoulder lifts it out to the side. */
const arm = (p, i, fwd, out, bend) => { const a = p.arms[i]; a.shoulder.rotation.set(-fwd, 0, a.side * out); a.elbow.rotation.x = -bend; };
const leg = (p, i, fwd, bend) => { p.legs[i].hip.rotation.x = -fwd; p.legs[i].knee.rotation.x = bend; };
const crouch = (p, k, lean) => { p.hips.position.y = 0.98 - 0.16 * k; p.torso.rotation.x = lean; };
function sit(p) {
  p.hips.position.y = 0.58; p.torso.rotation.x = 0.08;
  for (const i of [0, 1]) { leg(p, i, 1.5, 1.5); arm(p, i, 0.45, 0.08, 0.9); }
}

/** hooks.score(home, away) when points go up; hooks.cheer(level, ms) to rouse the crowd. */
export function createGame(scene, hooks = {}) {
  const teams = [
    { top: 0x5b2d90, bottom: 0x5b2d90, shoes: 0xf5b82e, trim: '#f5b82e', numbers: [3, 7, 11, 23, 32] },     // Kings, attack +x
    { top: 0xf4f4f6, bottom: 0xf4f4f6, shoes: 0x22232b, trim: '#c1272d', numbers: [0, 5, 14, 21, 44] },     // visitors, attack -x
  ];
  const players = teams.flatMap((t, team) => t.numbers.map((number, i) => {
    const p = person(scene, { ...t, number, scale: 1.0 + i * 0.018 });
    Object.assign(p, { team, i, x: rand(-4, 4), z: rand(-6, 6), tx: 0, tz: 0, heading: 0, speed: 0, phase: rand(0, 6), jump: 0, shooting: 0, repick: 0 });
    return p;
  }));
  const refs = [-1, 1].map(s => Object.assign(person(scene, { top: 0x8b8f99, bottom: 0x15151a, shoes: 0x111111, long: true, sleeves: true, scale: 0.97 }), { x: 0, z: s * 6.9, side: s, heading: 0, speed: 0, phase: 0 }));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 18, 14), mat(0xd9682a)); scene.add(ball);
  for (const r of [0, Math.PI / 2]) { const seam = new THREE.Mesh(new THREE.TorusGeometry(BALL_R, 0.006, 4, 24), mat(0x2a150a)); seam.rotation.y = r; ball.add(seam); }

  /* ---------- sidelines (the east side, +z, holds the benches and the scorer's table) ---------- */
  const seated = [];
  for (const [sx, team] of [[-1, 1], [1, 0]]) {
    for (let i = 0; i < 7; i++) { const p = person(scene, { ...teams[team], shadow: false, scale: 0.98 }); p.root.position.set(sx * (5 + i * 0.95), 0, 10.4); p.root.rotation.y = Math.PI; sit(p, 0); seated.push(p); }
  }
  const coaches = [-1, 1].map(s => { const p = person(scene, { top: 0x1b1c26, bottom: 0x1b1c26, shoes: 0x111111, long: true, sleeves: true }); p.root.position.set(s * 4.2, 0, 8.4); return { p, x: s * 4.2, phase: s * 2 }; });
  const officials = [-1.5, 0, 1.5].map(x => { const p = person(scene, { top: 0x23252f, bottom: 0x15151a, shoes: 0x111111, long: true, sleeves: true, shadow: false, scale: 0.95 }); p.root.position.set(x, 0, 10.2); p.root.rotation.y = Math.PI; sit(p, 0); return p; });
  const crew = [];
  const squad = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 4; i++) {
    const p = person(scene, { top: i % 2 ? 0xf5b82e : 0x7a3fd0, bottom: 0x2a1450, shoes: 0xffffff, scale: 0.9, shadow: false });
    p.root.position.set(sx * 15.35, 0, sz * (2.6 + i * 1.05)); p.root.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (const a of p.arms) { const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), mat(i % 2 ? 0x7a3fd0 : 0xf5b82e)); pom.position.y = -0.36; a.elbow.add(pom); }
    squad.push({ p, i });
  }
  for (const [x, z] of [[15.3, 8], [-15.3, -8]]) {                    // courtside camera operators
    const p = person(scene, { top: 0x121218, bottom: 0x121218, shoes: 0x111111, long: true, sleeves: true, shadow: false });
    p.root.position.set(x, 0, z); p.root.rotation.y = Math.atan2(-x, -z);
    p.hips.position.y = 0.6; leg(p, 0, 1.4, 1.5); leg(p, 1, 0, 1.6); arm(p, 0, 1.3, 0, 1.1); arm(p, 1, 1.3, 0, 1.1);
    const cam = new THREE.Mesh(baked(new THREE.BoxGeometry(0.22, 0.24, 0.5), 0x0b0b10), clothMat); cam.position.set(0, 0.7, 0.45); p.torso.add(cam);
    crew.push(p);
  }
  freeze(scene, [...seated, ...officials, ...crew]);

  /* ---------- possession state ---------- */
  let attack = 0, holder = players[0], state = 'bring', timer = 0, passes = 0, flight = null, home = 88, away = 84, celebrate = 0, lastCall = 0;
  const dir = () => attack === 0 ? 1 : -1;                              // which end the attacking team shoots at
  const side = team => players.filter(p => p.team === team);
  const SPOTS = [[7.4, 0], [4.8, -5.4], [4.8, 5.4], [1.1, -6.2], [1.6, 2.2]];   // [distance out from the hoop, z]

  function choose(p, now) {
    const d = dir(), hx = d * HOOP_X;
    if (p.team === attack) {
      const [out, z] = SPOTS[p.i];
      p.tx = hx - d * clamp(out + rand(-1.4, 1.4), 0.6, 9); p.tz = clamp(z + rand(-1.6, 1.6), -6.9, 6.9);
    }
    p.repick = now + rand(900, 2600);
  }
  function launch(from, to, dur, arc, done) { flight = { from: from.clone(), to, t: 0, dur, arc, done }; }
  const chest = p => new THREE.Vector3(p.x + Math.sin(p.heading) * 0.3, 1.35, p.z + Math.cos(p.heading) * 0.3);

  function turnover(next) {
    attack = next; const guards = side(attack); holder = guards[0]; state = 'bring'; timer = 0; passes = 1 + Math.floor(Math.random() * 4);
    for (const p of players) p.repick = 0;
  }
  function shoot() {
    const shooter = holder, d = dir(), rim = new THREE.Vector3(d * HOOP_X, RIM_Y, 0);
    const dist = Math.hypot(shooter.x - rim.x, shooter.z), made = Math.random() < (dist > 6.75 ? 0.4 : 0.6), points = dist > 6.75 ? 3 : 2;
    holder = null; state = 'shot'; shooter.shooting = 0.7; shooter.jump = 0.55;
    const to = made ? rim : rim.clone().add(new THREE.Vector3(rand(-0.25, 0.25), 0.12, rand(-0.25, 0.25)));
    launch(new THREE.Vector3(shooter.x, 2.45, shooter.z), () => to, 0.55 + dist * 0.07, 1.1 + dist * 0.17, () => {
      if (made) {
        if (attack === 0) { home += points; celebrate = 2.4; hooks.cheer?.(points === 3 ? 1 : 0.75, 2600); } else { away += points; hooks.cheer?.(0.12, 900); }
        hooks.score?.(home, away);
        launch(rim, () => new THREE.Vector3(d * HOOP_X, 0.15, 0), 0.55, 0, () => turnover(1 - attack));
      } else {
        const loose = new THREE.Vector3(d * rand(8.5, 11), 1.9, rand(-3, 3));
        const rebounder = players.reduce((a, b) => Math.hypot(a.x - loose.x, a.z - loose.z) + rand(0, 2) < Math.hypot(b.x - loose.x, b.z - loose.z) + rand(0, 2) ? a : b);
        rebounder.jump = 0.6; rebounder.tx = loose.x; rebounder.tz = loose.z;
        launch(to, () => chest(rebounder).setY(2.1), 0.8, 1.0, () => {
          if (rebounder.team === attack) { holder = rebounder; state = 'set'; timer = 0; passes = 1; }
          else { turnover(rebounder.team); holder = rebounder; }
        });
      }
    });
  }
  turnover(0);

  /* ---------- per-frame ---------- */
  function move(p, tx, tz, max, dt) {
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), want = Math.min(max, d * 2.2);
    p.speed += (want - p.speed) * Math.min(1, dt * 5);
    if (d > 0.05) { p.x += dx / d * Math.min(d, p.speed * dt); p.z += dz / d * Math.min(d, p.speed * dt); }
    p.phase += dt * (3 + p.speed * 2.1);
    return d;
  }
  function stride(p) {
    const k = clamp(p.speed / 3.5, 0, 1), s = Math.sin(p.phase);
    for (const [i, sg] of [[0, 1], [1, -1]]) { leg(p, i, sg * s * 0.8 * k + 0.18 * (1 - k), 0.35 * (1 - k) + k * (0.35 + Math.max(0, -sg * Math.cos(p.phase)) * 1.1)); arm(p, i, -sg * s * 0.75 * k + 0.15, 0.14, 0.4 + 0.8 * k); }
    crouch(p, 0.3 * (1 - k), 0.1 + 0.18 * k);
  }

  let last = 0;
  function update(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016), t = now / 1000; last = now; timer += dt; celebrate = Math.max(0, celebrate - dt);
    const d = dir(), hx = d * HOOP_X;

    for (const p of players) {
      if (now > p.repick) choose(p, now);
      let tx = p.tx, tz = p.tz, max = 3.4;
      if (p.team !== attack) {                                          // guard the matching attacker, goal side
        const m = side(attack)[p.i], gap = m === holder ? 0.9 : 1.5, vx = hx - m.x, vz = -m.z, l = Math.hypot(vx, vz) || 1;
        tx = m.x + vx / l * gap; tz = m.z + vz / l * gap; max = 3.8;
      }
      if (state === 'bring') max = 5.2;
      if (p.shooting > 0) max = 0;
      move(p, tx, tz, max, dt);
    }
    for (const a of players) for (const b of players) {                 // keep out of each other
      if (a === b) continue;
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      if (l < 0.75 && l > 0.001) { const push = (0.75 - l) / 2; a.x -= dx / l * push; a.z -= dz / l * push; b.x += dx / l * push; b.z += dz / l * push; }
    }
    if (holder) {
      if (state === 'bring' && Math.abs(hx - holder.x) < 8.5) { state = 'set'; timer = 0; }
      if (state === 'set' && timer > rand(0.7, 1.6) + (passes > 0 ? 0 : 0.5)) {
        if (passes > 0) {
          const from = chest(holder), mates = side(attack).filter(p => p !== holder), next = mates[Math.floor(Math.random() * mates.length)];
          passes--; holder = null; state = 'pass';
          launch(from, () => chest(next), clamp(from.distanceTo(chest(next)) / 11, 0.25, 0.9), 0.35, () => { holder = next; state = 'set'; timer = 0; });
        } else shoot();
      }
    }

    for (const p of players) {
      const target = holder === p ? Math.atan2(hx - p.x, -p.z) : p.team !== attack ? Math.atan2(side(attack)[p.i].x - p.x, side(attack)[p.i].z - p.z)
        : p.speed > 1.2 ? Math.atan2(p.tx - p.x, p.tz - p.z) : Math.atan2(ball.position.x - p.x, ball.position.z - p.z);
      p.heading = turn(p.heading, target, Math.min(1, dt * 7));
      stride(p);
      if (p.team !== attack && p.speed < 2.2) {                          // defensive stance
        crouch(p, 1, 0.38); for (const i of [0, 1]) { leg(p, i, 0.6, 1.0); arm(p, i, 0.55, 1.05 + 0.15 * Math.sin(t * 5 + p.i), 0.45); }
      }
      if (holder === p) { arm(p, 1, 0.55 + 0.25 * Math.sin(t * 11), 0.2, 0.75 + 0.45 * Math.sin(t * 11)); arm(p, 0, 0.6, 0.5, 0.9); }
      p.jump = Math.max(0, p.jump - dt); p.shooting = Math.max(0, p.shooting - dt);
      const hop = p.jump > 0 ? Math.sin(p.jump / 0.6 * Math.PI) * 0.45 : 0;
      if (p.shooting > 0 || hop > 0) { crouch(p, 0, 0); for (const i of [0, 1]) { arm(p, i, 2.75, 0.12, 0.35); leg(p, i, 0.12, 0.3); } }
      p.root.position.set(p.x, hop, p.z); p.root.rotation.y = p.heading;
    }

    if (flight) {
      flight.t += dt / flight.dur;
      const k = Math.min(1, flight.t), to = flight.to();
      ball.position.lerpVectors(flight.from, to, k); ball.position.y += Math.sin(k * Math.PI) * flight.arc;
      ball.rotation.x -= dt * 9 * d;
      if (k >= 1) { const done = flight.done; flight = null; done(); }
    } else if (holder) {
      const h = holder.heading, bounce = Math.abs(Math.cos(t * 5.5));
      ball.position.set(holder.x + Math.sin(h) * 0.42 - Math.cos(h) * 0.22, BALL_R + bounce * 0.95, holder.z + Math.cos(h) * 0.42 + Math.sin(h) * 0.22);
    }

    for (const r of refs) {
      move(r, clamp(ball.position.x - d * 2.5 * r.side, -12.5, 12.5), r.z, 3.6, dt); stride(r);
      r.heading = turn(r.heading, Math.atan2(ball.position.x - r.x, ball.position.z - r.z), Math.min(1, dt * 6));
      r.root.position.set(r.x, 0, r.z); r.root.rotation.y = r.heading;
    }
    for (const c of coaches) {
      const x = c.x + Math.sin(t * 0.35 + c.phase) * 1.3;
      c.p.root.position.x = x; c.p.root.rotation.y = Math.atan2(ball.position.x - x, ball.position.z - 8.4);
      const point = Math.sin(t * 0.9 + c.phase * 3) > 0.55;
      arm(c.p, 0, point ? 1.5 : 0.1, 0.15, point ? 0.1 : 0.2); arm(c.p, 1, 0.1, 0.15, 0.2);
    }
    for (const { p, i } of squad) {                                     // cheer squads: a routine, bigger after a Kings basket
      const beat = t * 5 + i * 0.8, big = celebrate > 0 ? 1 : 0, w = Math.sin(beat);
      p.root.position.y = big * Math.max(0, Math.sin(t * 9 + i)) * 0.28;
      for (const j of [0, 1]) { const v = j ? -w : w; arm(p, j, 0.3, big ? 2.7 + 0.2 * w : 1.15 + v * 0.9, 0.25); leg(p, j, 0, Math.max(0, v) * 0.25); }
    }
    if (celebrate <= 0 && attack === 1 && state === 'set' && now - lastCall > 14000) { lastCall = now; hooks.cheer?.(0.35, 2200); }   // "DE-FENCE"
  }
  return { update, get score() { return [home, away]; } };
}
