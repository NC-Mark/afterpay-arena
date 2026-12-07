/* The seated crowd: three instanced meshes (clothes, skin, hair) that share one set of transforms.
   People face local -z. Arm raising, standing up and idle sway all happen in the vertex shader, so
   17,000 fans cost nothing on the CPU. Keep each person low-poly: every triangle here is drawn ~13,000 times. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), SHOULDER_Y = 0.99, SHOULDER_Z = 0.02;

/** Tag a part with a brightness (multiplies the instance colour) and which arm it belongs to (0 = none). */
function part(geo, shade = 1, arm = 0) {
  const g = geo, n = g.attributes.position.count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(shade), 3));
  g.setAttribute('aArm', new THREE.Float32BufferAttribute(new Array(n).fill(arm), 1));
  return g;
}
/** A tapered limb from a to b. */
function limb(a, b, r0, r1, sides = 5) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

function geometries() {
  const body = [
    part(new THREE.CylinderGeometry(0.19, 0.135, 0.46, 8, 1, true).scale(1, 1, 0.62).translate(0, 0.77, 0.02)),   // chest, wider at the shoulders
    part(new THREE.SphereGeometry(0.19, 8, 2, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 0.62).translate(0, 1.0, 0.02)),   // rounded shoulders
  ];
  const skin = [
    part(new THREE.SphereGeometry(0.1, 8, 5).scale(0.93, 1.12, 0.98).translate(0, 1.19, 0)),
    part(new THREE.CylinderGeometry(0.043, 0.05, 0.09, 5, 1, true).translate(0, 1.07, 0.005)),
  ];
  for (const s of [-1, 1]) {
    const shoulder = V(s * 0.2, SHOULDER_Y, SHOULDER_Z), elbow = V(s * 0.235, 0.74, 0.0), wrist = V(s * 0.11, 0.65, -0.2);
    body.push(part(limb(shoulder, elbow, 0.062, 0.048), 0.86, s));                          // sleeve
    skin.push(part(limb(elbow, wrist, 0.042, 0.03), 1, s));                                 // forearm
    skin.push(part(new THREE.SphereGeometry(0.042, 4, 2).translate(s * 0.095, 0.645, -0.23), 1, s));   // hand
    body.push(part(limb(V(s * 0.09, 0.53, 0.05), V(s * 0.1, 0.53, -0.34), 0.085, 0.065), 0.28));     // thigh (dark jeans)
    body.push(part(limb(V(s * 0.1, 0.53, -0.34), V(s * 0.1, 0.1, -0.36), 0.062, 0.045), 0.24));      // shin
  }
  const hair = part(new THREE.SphereGeometry(0.108, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.95, 1.1, 1.02).rotateX(0.38).translate(0, 1.2, 0.006));
  return { body: mergeGeometries(body), skin: mergeGeometries(skin), hair };
}

/** The same person at a quarter of the triangles, for everyone more than a few rows away. */
function farGeometries() {
  const body = [part(new THREE.CylinderGeometry(0.19, 0.135, 0.52, 5, 1).scale(1, 1, 0.65).translate(0, 0.79, 0.02)),
    part(new THREE.BoxGeometry(0.34, 0.14, 0.4).translate(0, 0.5, -0.16), 0.26)];
  const skin = [part(new THREE.SphereGeometry(0.108, 5, 4).translate(0, 1.18, 0))];
  for (const s of [-1, 1]) {
    const shoulder = V(s * 0.2, SHOULDER_Y, SHOULDER_Z), elbow = V(s * 0.235, 0.74, 0.0);
    body.push(part(limb(shoulder, elbow, 0.062, 0.048, 3), 0.86, s));
    skin.push(part(limb(elbow, V(s * 0.1, 0.65, -0.22), 0.045, 0.036, 3), 1, s));
  }
  const hair = part(new THREE.SphereGeometry(0.114, 5, 2, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(0.38).translate(0, 1.2, 0.006));
  return { body: mergeGeometries(body), skin: mergeGeometries(skin), hair };
}

/** Lambert material with the crowd animation patched into its vertex shader. */
function fanMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aArm; attribute vec2 aFan; uniform float uTime, uHype;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = aFan.x, keen = aFan.y;
        float cheer = smoothstep(keen, keen + 0.18, uHype);                     // the keen ones go up first
        float solo = smoothstep(0.97, 1.0, sin(uTime * 0.23 + ph * 17.0));      // now and then someone claps or waves
        float near = smoothstep(3.0, 8.0, distance(instanceMatrix[3].xyz, cameraPosition));  // never jump up in the viewer's face
        cheer *= near;
        float up = max(cheer, solo * step(0.55, keen) * near);
        if (aArm != 0.0) {
          float a = up * (2.45 + 0.35 * sin(uTime * 9.0 + ph * 40.0 + aArm));
          vec2 d = transformed.yz - vec2(${SHOULDER_Y.toFixed(3)}, ${SHOULDER_Z.toFixed(3)});
          transformed.yz = vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)) + vec2(${SHOULDER_Y.toFixed(3)}, ${SHOULDER_Z.toFixed(3)});
        }
        float high = smoothstep(0.45, 1.2, transformed.y);                      // lean and bob from the hips up
        transformed.x += high * 0.022 * sin(uTime * (0.7 + keen) + ph * 6.2831);
        transformed.y += high * cheer * (0.13 + 0.04 * abs(sin(uTime * 7.0 + ph * 20.0)));`);
  };
  return m;
}

const SKINS = [0xf1c7a5, 0xe0ac86, 0xc68b62, 0x9a6442, 0x6b4129, 0x4a2c1b, 0xf6d6bd, 0xd9a47c];
const HAIRS = [0x14100d, 0x14100d, 0x2b1c12, 0x2b1c12, 0x4d3320, 0x8a6535, 0xc9a45c, 0x8f8f94, 0x8e3b1c];
const CAPS = [0x5b2d90, 0x3f1f73, 0x16161c, 0x16161c, 0xb9892a];
const KINGS_SHIRTS = [0x5b2d90, 0x5b2d90, 0x5b2d90, 0x7a3fd0, 0x3f1f73, 0xf5b82e, 0xf5b82e, 0xffffff, 0x1b1b22, 0x777b88, 0xc8553d, 0x2d5fa8];
const GIG_SHIRTS = [0x15151b, 0x15151b, 0x23232c, 0xffffff, 0xe0457b, 0x9c2a58, 0x2d5fa8, 0x777b88, 0xc8553d, 0x3d7a5a, 0x7a3fd0, 0xd9c7a0];

/** seats: [{x, y, z, nx, nz}] with (nx, nz) pointing away from the court. About 78% are taken. */
export function createCrowd(seats, { concert = false } = {}) {
  const uniforms = { uTime: { value: 0 }, uHype: { value: 0 } }, material = fanMaterial(uniforms);
  const N = seats.length, NEAR = 15, NEAR_MAX = 1600, occupied = new Uint8Array(N), hidden = new Uint8Array(N);
  const fan = new Float32Array(N * 2), colours = [0, 1, 2].map(() => new Float32Array(N * 3));
  // two levels of detail; each is three instanced meshes (clothes, skin, hair) sharing transforms
  const level = (geo, capacity) => {
    const aFan = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    const meshes = [geo.body, geo.skin, geo.hair].map(g => {
      g.setAttribute('aFan', aFan);
      const m = new THREE.InstancedMesh(g, material, capacity); m.frustumCulled = false;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3); return m;
    });
    meshes[1].instanceMatrix = meshes[2].instanceMatrix = meshes[0].instanceMatrix;
    return { meshes, aFan, capacity };
  };
  const near = level(geometries(), NEAR_MAX), far = level(farGeometries(), N);

  let rnd = 12345; const rand = () => (rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = a => a[Math.floor(rand() * a.length)];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), size = V(1, 1, 1), zero = V(0, 0, 0);
  const matrices = seats.map((s, i) => {
    occupied[i] = rand() < 0.78 ? 1 : 0;
    q.setFromAxisAngle(UP, Math.atan2(s.nx, s.nz) + (rand() - 0.5) * 0.3);        // nobody sits perfectly square
    const k = 0.9 + rand() * 0.16;                                                // kids to tall people
    size.set(k * (0.94 + rand() * 0.12), k, k);
    m.compose(V(s.x, s.y + (1 - k) * 0.5, s.z), q, size);
    const tone = pick(SKINS), r = rand();
    col.setHex(pick(concert ? GIG_SHIRTS : KINGS_SHIRTS)).offsetHSL(0, 0, (rand() - 0.5) * 0.08).toArray(colours[0], i * 3);
    col.setHex(tone).toArray(colours[1], i * 3);
    col.setHex(r < 0.07 ? tone : r < 0.19 ? pick(CAPS) : pick(HAIRS)).toArray(colours[2], i * 3);   // a few bald, a few in caps
    fan[i * 2] = rand(); fan[i * 2 + 1] = 0.05 + rand() * 0.9;
    return m.clone();
  });

  /** Split the crowd by distance from the camera: detailed people close by, simple ones elsewhere. */
  const from = V(Infinity, 0, 0); let dirty = true;
  function sort(eye) {
    from.copy(eye); dirty = false;
    let n = 0, f = 0;
    for (let i = 0; i < N; i++) {
      if (!occupied[i] || hidden[i]) continue;
      const s = seats[i], close = (s.x - eye.x) ** 2 + (s.y + 1 - eye.y) ** 2 + (s.z - eye.z) ** 2 < NEAR * NEAR;
      const L = close && n < NEAR_MAX ? near : far, j = L === near ? n++ : f++;
      matrices[i].toArray(L.meshes[0].instanceMatrix.array, j * 16);
      L.meshes.forEach((mesh, c) => mesh.instanceColor.array.set(colours[c].subarray(i * 3, i * 3 + 3), j * 3));
      L.aFan.array[j * 2] = fan[i * 2]; L.aFan.array[j * 2 + 1] = fan[i * 2 + 1];
    }
    for (const [L, count] of [[near, n], [far, f]]) {
      L.meshes.forEach(mesh => { mesh.count = count; mesh.instanceColor.needsUpdate = true; });
      L.meshes[0].instanceMatrix.needsUpdate = true; L.aFan.needsUpdate = true;
    }
  }
  const meshes = [...near.meshes, ...far.meshes];

  let hype = 0, target = 0, until = 0, last = 0;
  return {
    meshes, occupied,
    /** Show or hide the person in seat i (the viewer's own seat is emptied). */
    show(i, on) { hidden[i] = on ? 0 : 1; dirty = true; },
    setVisible(on) { meshes.forEach(x => { x.visible = on; }); },
    /** Get the crowd on its feet: level 0..1 for `ms` milliseconds. */
    cheer(level, ms = 2600) { target = level; until = performance.now() + ms; },
    update(now, eye) {
      if (dirty || from.distanceToSquared(eye) > 9) sort(eye);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const want = now < until ? target : concert ? 0.22 + 0.16 * Math.sin(now / 2300) : 0;
      hype += (want - hype) * Math.min(1, dt * (want > hype ? 4 : 1.3));
      uniforms.uTime.value = now / 1000; uniforms.uHype.value = hype;
    },
  };
}
