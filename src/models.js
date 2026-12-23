import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rr } from './util.js';

const V = THREE.Vector3;
export const MAT = {
  smooth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 }),
  flat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, flatShading: true }),
  glossy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05 }),
  gold: new THREE.MeshStandardMaterial({ color: '#ffc531', roughness: 0.3, metalness: 0.85, emissive: '#7a4a00', emissiveIntensity: 0.35 }),
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
// Transform + bake a flat vertex colour into a geometry so many parts can merge into one draw call.
export function part(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!Array.isArray(p)) p = [0, 0, 0];
  if (!Array.isArray(r)) r = [0, 0, 0];
  _m.compose(new V(...p), _q.setFromEuler(_e.set(...r)), new V(...(typeof s === 'number' ? [s, s, s] : s)));
  g.applyMatrix4(_m);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export const merge = (parts) => mergeGeometries(parts.filter(Boolean));
export function mesh(geo, mat = MAT.smooth, cast = true, recv = false) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; return m;
}
export const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  sph: (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h),
  cyl: (rt, rb, h, s = 14) => new THREE.CylinderGeometry(rt, rb, h, s),
  cone: (r, h, s = 12) => new THREE.ConeGeometry(r, h, s),
  cap: (r, l, s = 12) => new THREE.CapsuleGeometry(r, l, 6, s),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  dod: (r) => new THREE.DodecahedronGeometry(r, 0),
  tor: (r, t, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 16, a),
};
const PI = Math.PI;

/* ---------------------------------------------------------------- Farmer */
export function makeFarmer(o = {}) {
  const c = Object.assign({ shirt: '#e8573f', pants: '#3f72c0', hat: '#f1c75b', band: '#d1453b', skin: '#f6c7a1', hair: '#7a4a2a', boots: '#5a3a24', cap: false }, o);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  body.add(mesh(merge([
    part(G.cap(0.3, 0.32), c.shirt, [0, 0.98, 0]),
    part(G.cyl(0.315, 0.33, 0.36, 16), c.pants, [0, 0.74, 0]),
    part(G.box(0.36, 0.3, 0.08), c.pants, [0, 1.02, 0.27]),
    part(G.box(0.07, 0.36, 0.05), c.pants, [-0.15, 1.15, 0.24], [0.25, 0, 0]),
    part(G.box(0.07, 0.36, 0.05), c.pants, [0.15, 1.15, 0.24], [0.25, 0, 0]),
    part(G.sph(0.035, 8, 6), '#ffd34d', [-0.15, 1.12, 0.31]),
    part(G.sph(0.035, 8, 6), '#ffd34d', [0.15, 1.12, 0.31]),
    part(G.box(0.12, 0.08, 0.04), c.pants, [0, 0.98, 0.32]),
    // woven basket on the back
    part(G.cyl(0.26, 0.2, 0.42, 12), '#b9824a', [0, 1.02, -0.36]),
    part(G.tor(0.26, 0.035), '#8f5c2e', [0, 1.23, -0.36], [PI / 2, 0, 0]),
    part(G.cyl(0.24, 0.24, 0.02, 12), '#6b4423', [0, 1.21, -0.36]),
  ])));
  const limb = (x, y, len, r, color, end, endColor) => {
    const g = new THREE.Group(); g.position.set(x, y, 0);
    g.add(mesh(merge([part(G.cap(r, len, 8), color, [0, -len / 2 - r * 0.4, 0]), end && part(end, endColor, [0, -len - r * 0.9, 0.03])])));
    return g;
  };
  const legL = limb(-0.15, 0.6, 0.26, 0.11, c.pants, G.box(0.2, 0.14, 0.3), c.boots);
  const legR = limb(0.15, 0.6, 0.26, 0.11, c.pants, G.box(0.2, 0.14, 0.3), c.boots);
  const armL = limb(-0.38, 1.22, 0.3, 0.085, c.shirt, G.sph(0.1, 10, 8), c.skin);
  const armR = limb(0.38, 1.22, 0.3, 0.085, c.shirt, G.sph(0.1, 10, 8), c.skin);
  armL.rotation.z = -0.15; armR.rotation.z = 0.15;
  body.add(legL, legR, armL, armR);
  const head = new THREE.Group(); head.position.set(0, 1.58, 0); body.add(head);
  const hp = [
    part(G.sph(0.36, 24, 18), c.skin, [0, 0, 0]),
    part(G.sph(0.37, 20, 14, 0), c.hair, [0, 0.04, -0.06], [0, 0, 0], [1, 0.92, 0.98]),
    part(G.sph(0.05, 10, 8), '#2b1d16', [-0.13, 0.03, 0.31]),
    part(G.sph(0.05, 10, 8), '#2b1d16', [0.13, 0.03, 0.31]),
    part(G.sph(0.016, 6, 4), '#ffffff', [-0.115, 0.05, 0.355]),
    part(G.sph(0.016, 6, 4), '#ffffff', [0.145, 0.05, 0.355]),
    part(G.sph(0.065, 10, 8), '#ff9a8a', [-0.22, -0.07, 0.25], [0, 0, 0], [1, 0.6, 0.5]),
    part(G.sph(0.065, 10, 8), '#ff9a8a', [0.22, -0.07, 0.25], [0, 0, 0], [1, 0.6, 0.5]),
    part(G.sph(0.06, 10, 8), '#f0a882', [0, -0.03, 0.36]),
    part(G.tor(0.06, 0.014, PI), '#7a3b2a', [0, -0.12, 0.33], [0, 0, PI]),
  ];
  if (c.cap) {
    hp.push(part(new THREE.SphereGeometry(0.385, 20, 12, 0, PI * 2, 0, PI / 2), c.hat, [0, 0.08, 0]));
    hp.push(part(G.box(0.42, 0.04, 0.3), c.band, [0, 0.1, 0.36], [0.1, 0, 0]));
    hp.push(part(G.sph(0.05, 8, 6), c.band, [0, 0.46, 0]));
  } else {
    hp.push(part(G.cyl(0.62, 0.62, 0.04, 28), c.hat, [0, 0.2, 0], [0.06, 0, 0]));
    hp.push(part(G.cyl(0.29, 0.34, 0.28, 20), c.hat, [0, 0.34, 0]));
    hp.push(part(G.cyl(0.345, 0.345, 0.07, 20), c.band, [0, 0.25, 0]));
  }
  head.add(mesh(merge(hp)));
  const anchor = new THREE.Object3D(); anchor.position.set(0, 1.26, -0.36); body.add(anchor);
  return { root, body, legL, legR, armL, armR, head, anchor, phase: 0 };
}
export function animateFarmer(f, speedRatio, dt, t, carrying) {
  f.phase += dt * (4 + speedRatio * 9);
  const a = speedRatio, s = Math.sin(f.phase);
  f.legL.rotation.x = s * 0.8 * a; f.legR.rotation.x = -s * 0.8 * a;
  const armBase = carrying ? -0.5 : 0;
  f.armL.rotation.x = armBase - s * 0.7 * a * (carrying ? 0.3 : 1); f.armR.rotation.x = armBase + s * 0.7 * a * (carrying ? 0.3 : 1);
  f.body.position.y = Math.abs(Math.cos(f.phase)) * 0.09 * a + Math.sin(t * 2.2) * 0.012 * (1 - a);
  f.body.rotation.x = 0.08 * a;
  f.head.rotation.y = Math.sin(t * 0.7) * 0.15 * (1 - a);
}

/* ---------------------------------------------------------------- Animals */
function legSet(group, positions, len, r, color, hoof) {
  const legs = [];
  for (const [x, y, z] of positions) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    g.add(mesh(merge([part(G.cyl(r, r * 0.9, len, 8), color, [0, -len / 2, 0]), hoof && part(G.cyl(r * 1.05, r * 1.1, len * 0.18, 8), hoof, [0, -len + len * 0.09, 0])])));
    group.add(g); legs.push(g);
  }
  return legs;
}
const eyes = (x, y, z, r = 0.045) => [part(G.sph(r, 8, 6), '#1d1410', [-x, y, z]), part(G.sph(r, 8, 6), '#1d1410', [x, y, z]), part(G.sph(r * 0.35, 6, 4), '#fff', [-x + r * 0.3, y + r * 0.35, z + r * 0.8]), part(G.sph(r * 0.35, 6, 4), '#fff', [x + r * 0.3, y + r * 0.35, z + r * 0.8])];

export function makeAnimal(type) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const head = new THREE.Group(); let legs = [], wings = [], scale = 1, gait = 'walk', speed = 1.1;
  if (type === 'chicken' || type === 'duck') {
    const duck = type === 'duck';
    const bc = duck ? '#fff4cf' : '#fffaf2';
    body.add(mesh(merge([
      part(G.sph(0.34, 18, 14), bc, [0, 0.46, 0], [0, 0, 0], duck ? [1, 0.8, 1.3] : [1, 0.95, 1.1]),
      part(G.cone(0.2, 0.36, 10), bc, [0, duck ? 0.58 : 0.72, -0.34], [duck ? -1.1 : -0.6, 0, 0]),
      duck ? null : part(G.cone(0.13, 0.28, 8), '#f2ece0', [0, 0.82, -0.3], [-0.3, 0, 0]),
    ])));
    for (const sx of [-1, 1]) {
      const w = new THREE.Group(); w.position.set(sx * 0.3, 0.52, 0.02);
      w.add(mesh(part(G.sph(0.2, 12, 8), duck ? '#f3e2a8' : '#efe6d6', [sx * 0.04, -0.04, -0.04], [0, 0, 0], [0.35, 0.75, 1.1])));
      body.add(w); wings.push(w);
    }
    head.position.set(0, duck ? 0.82 : 0.86, duck ? 0.32 : 0.24);
    const hp = [part(G.sph(0.21, 16, 12), duck ? '#ffe680' : bc), ...eyes(0.11, 0.05, 0.16, 0.035)];
    if (duck) hp.push(part(G.box(0.17, 0.06, 0.22), '#ff9c2a', [0, -0.04, 0.23]), part(G.sph(0.05, 8, 6), '#ff9a8a', [-0.14, -0.04, 0.12], 0, [1, 0.6, 0.6]), part(G.sph(0.05, 8, 6), '#ff9a8a', [0.14, -0.04, 0.12], 0, [1, 0.6, 0.6]));
    else hp.push(part(G.cone(0.07, 0.16, 8), '#ffae2b', [0, -0.02, 0.24], [PI / 2, 0, 0]),
      part(G.sph(0.07, 8, 6), '#e8383d', [0, 0.22, 0.02]), part(G.sph(0.06, 8, 6), '#e8383d', [0, 0.2, -0.09]), part(G.sph(0.06, 8, 6), '#e8383d', [0, 0.19, 0.11]),
      part(G.sph(0.05, 8, 6), '#e8383d', [0, -0.14, 0.18], 0, [0.7, 1.2, 0.7]));
    head.add(mesh(merge(hp)));
    legs = legSet(body, [[-0.11, 0.26, 0], [0.11, 0.26, 0]], 0.24, 0.03, '#ffa12b');
    for (const l of legs) l.add(mesh(part(G.box(duck ? 0.16 : 0.12, 0.03, duck ? 0.16 : 0.12), '#ffa12b', [0, -0.23, 0.04])));
    scale = duck ? 0.85 : 0.8; gait = 'hop'; speed = duck ? 1.0 : 1.3;
  } else if (type === 'sheep') {
    const wool = [];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * PI * 2;
      wool.push(part(G.ico(0.26, 1), i % 2 ? '#fbf8f2' : '#f1ede4', [Math.cos(a) * 0.28, 0.72 + Math.sin(i * 2.3) * 0.08, Math.sin(a) * 0.42], 0, rr(0.9, 1.15)));
    }
    wool.push(part(G.ico(0.42, 1), '#f7f3eb', [0, 0.78, 0], 0, [1, 0.9, 1.3]), part(G.ico(0.25, 1), '#fbf8f2', [0, 1.02, 0.1]));
    body.add(mesh(merge(wool), MAT.flat));
    head.position.set(0, 0.86, 0.58);
    head.add(mesh(merge([part(G.sph(0.22, 14, 10), '#3d3230', 0, 0, [0.9, 1, 1.15]), ...eyes(0.1, 0.06, 0.2, 0.04),
      part(G.sph(0.09, 8, 6), '#3d3230', [-0.22, 0.04, -0.02], [0, 0, 0.5], [1.4, 0.5, 0.8]), part(G.sph(0.09, 8, 6), '#3d3230', [0.22, 0.04, -0.02], [0, 0, -0.5], [1.4, 0.5, 0.8]),
      part(G.ico(0.15, 1), '#fbf8f2', [0, 0.18, -0.04], 0, [1.2, 0.7, 1])])));
    legs = legSet(body, [[-0.18, 0.5, 0.28], [0.18, 0.5, 0.28], [-0.18, 0.5, -0.28], [0.18, 0.5, -0.28]], 0.5, 0.065, '#3d3230');
    speed = 0.9;
  } else if (type === 'pig') {
    body.add(mesh(merge([
      part(G.cap(0.36, 0.5, 16), '#f7aab9', [0, 0.6, 0], [PI / 2, 0, 0]),
      part(G.tor(0.07, 0.025, PI * 1.6), '#ee95a8', [0, 0.72, -0.62], [0, PI / 2, 0]),
    ])));
    head.position.set(0, 0.72, 0.55);
    head.add(mesh(merge([part(G.sph(0.3, 16, 12), '#f7aab9'), ...eyes(0.12, 0.08, 0.25, 0.04),
      part(G.cyl(0.13, 0.14, 0.12, 14), '#f08aa0', [0, -0.04, 0.3], [PI / 2, 0, 0]),
      part(G.sph(0.025, 6, 4), '#a8505f', [-0.05, -0.04, 0.36]), part(G.sph(0.025, 6, 4), '#a8505f', [0.05, -0.04, 0.36]),
      part(G.cone(0.1, 0.18, 4), '#f08aa0', [-0.17, 0.27, 0], [0.3, 0, 0.4]), part(G.cone(0.1, 0.18, 4), '#f08aa0', [0.17, 0.27, 0], [0.3, 0, -0.4])])));
    legs = legSet(body, [[-0.18, 0.34, 0.3], [0.18, 0.34, 0.3], [-0.18, 0.34, -0.3], [0.18, 0.34, -0.3]], 0.34, 0.09, '#f7aab9', '#8a5560');
    speed = 1.0;
  } else if (type === 'cow') {
    const bp = [part(G.cap(0.48, 0.85, 18), '#fbfbf7', [0, 0.98, 0], [PI / 2, 0, 0]),
      part(G.sph(0.18, 12, 10), '#ffb3c0', [0, 0.52, -0.15], 0, [1.2, 0.8, 1.2]),
      part(G.cyl(0.03, 0.02, 0.5, 6), '#fbfbf7', [0, 1.0, -0.92], [-0.5, 0, 0])];
    const spots = [[0.3, 1.15, 0.2], [-0.25, 1.25, -0.3], [0.2, 0.9, -0.5], [-0.38, 0.95, 0.35], [0, 1.44, 0.1]];
    for (const [x, y, z] of spots) { const n = new V(x, y - 0.98, z).normalize(); spots.length; bp.push(part(G.sph(0.22, 10, 8), '#2b2626', [x, y, z], [0, Math.atan2(n.x, n.z), 0], [1.2, 0.9, 0.35])); }
    body.add(mesh(merge(bp)));
    head.position.set(0, 1.22, 0.88);
    head.add(mesh(merge([part(G.sph(0.3, 16, 12), '#fbfbf7', 0, 0, [0.95, 0.95, 1.15]), part(G.sph(0.22, 14, 10), '#ffc2cc', [0, -0.12, 0.28], 0, [1.2, 0.8, 0.8]),
      part(G.sph(0.03, 6, 4), '#9a5864', [-0.08, -0.1, 0.45]), part(G.sph(0.03, 6, 4), '#9a5864', [0.08, -0.1, 0.45]), ...eyes(0.14, 0.1, 0.24, 0.045),
      part(G.cone(0.05, 0.22, 8), '#efe2c0', [-0.2, 0.3, -0.02], [0, 0, 0.6]), part(G.cone(0.05, 0.22, 8), '#efe2c0', [0.2, 0.3, -0.02], [0, 0, -0.6]),
      part(G.sph(0.1, 8, 6), '#2b2626', [-0.32, 0.12, -0.05], [0, 0, 0.3], [1.6, 0.5, 0.9]), part(G.sph(0.1, 8, 6), '#fbfbf7', [0.32, 0.12, -0.05], [0, 0, -0.3], [1.6, 0.5, 0.9]),
      part(G.sph(0.14, 10, 8), '#2b2626', [0.1, 0.12, 0.12], 0, [1, 0.8, 0.6])])));
    legs = legSet(body, [[-0.26, 0.62, 0.5], [0.26, 0.62, 0.5], [-0.26, 0.62, -0.5], [0.26, 0.62, -0.5]], 0.62, 0.1, '#fbfbf7', '#3a2e2a');
    speed = 0.8;
  }
  body.add(head);
  root.scale.setScalar(scale);
  return { root, body, head, legs, wings, gait, speed, type, phase: Math.random() * 10 };
}
export function animateAnimal(a, moving, dt, t) {
  a.phase += dt * (moving ? 10 : 3);
  const s = Math.sin(a.phase);
  if (a.gait === 'hop') {
    a.body.position.y = moving ? Math.abs(s) * 0.12 : 0;
    a.legs.forEach((l, i) => (l.rotation.x = moving ? (i ? s : -s) * 0.6 : 0));
    const flap = a.flap > 0 ? Math.sin(t * 40) * 0.7 : 0;
    a.wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * (0.05 + flap)));
    if (!moving) a.head.rotation.x = Math.max(0, Math.sin(t * 2.5 + a.phase * 0.2)) ** 6 * 0.9;
    else a.head.rotation.x = 0;
  } else {
    a.legs.forEach((l, i) => (l.rotation.x = moving ? ((i === 0 || i === 3) ? s : -s) * 0.5 : 0));
    a.body.position.y = moving ? Math.abs(s) * 0.04 : Math.sin(t * 1.5 + a.phase) * 0.01;
    a.head.rotation.x = moving ? 0 : Math.max(0, Math.sin(t * 0.6 + a.phase)) ** 3 * 0.55;
    a.head.rotation.y = moving ? 0 : Math.sin(t * 0.4 + a.phase) * 0.3;
  }
  if (a.flap > 0) a.flap -= dt;
  a.root.scale.y = a.baseScale * (1 + (a.squash || 0));
  if (a.squash) a.squash = Math.max(0, a.squash - dt * 1.5);
}

/* ---------------------------------------------------------------- Produce */
export const ITEMS = {
  egg: { name: 'Egg', value: 3, h: 0.42, icon: '🥚' },
  wheat: { name: 'Wheat', value: 5, h: 0.4, icon: '🌾' },
  duckegg: { name: 'Duck Egg', value: 9, h: 0.44, icon: '🪺' },
  apple: { name: 'Apple', value: 14, h: 0.4, icon: '🍎' },
  wool: { name: 'Wool', value: 20, h: 0.42, icon: '🧶' },
  truffle: { name: 'Truffle', value: 32, h: 0.34, icon: '🍄' },
  milk: { name: 'Milk', value: 55, h: 0.55, icon: '🥛' },
  honey: { name: 'Honey', value: 85, h: 0.5, icon: '🍯' },
};
const itemGeo = {};
function buildItemGeo(t) {
  switch (t) {
    case 'egg': return merge([part(G.sph(0.17, 16, 12), '#fff3e2', [0, 0.2, 0], 0, [1, 1.25, 1])]);
    case 'duckegg': return merge([part(G.sph(0.18, 16, 12), '#cfeaf2', [0, 0.22, 0], 0, [1, 1.25, 1]), part(G.sph(0.03, 6, 4), '#8fb0b8', [0.1, 0.3, 0.12]), part(G.sph(0.025, 6, 4), '#8fb0b8', [-0.12, 0.18, 0.1]), part(G.sph(0.025, 6, 4), '#8fb0b8', [0.02, 0.34, -0.15])]);
    case 'wheat': {
      const p = [part(G.cyl(0.13, 0.17, 0.42, 10), '#f2c14e', [0, 0.21, 0], [0, 0, PI / 2]), part(G.cyl(0.18, 0.18, 0.07, 10), '#b5652d', [0, 0.21, 0], [0, 0, PI / 2])];
      for (let i = 0; i < 5; i++) p.push(part(G.sph(0.07, 8, 6), '#ffd76a', [0.28, 0.21 + Math.sin(i * 1.3) * 0.09, Math.cos(i * 1.3) * 0.09], 0, [1.6, 0.8, 0.8]));
      return merge(p);
    }
    case 'apple': return merge([part(G.sph(0.19, 16, 12), '#e8343d', [0, 0.19, 0], 0, [1.05, 0.95, 1.05]), part(G.cyl(0.015, 0.02, 0.1, 6), '#6b4423', [0, 0.4, 0]), part(G.sph(0.06, 8, 6), '#5cbf4a', [0.06, 0.4, 0], [0, 0, 0.6], [1.4, 0.4, 0.8]), part(G.sph(0.05, 6, 4), '#ff8f8a', [0.1, 0.26, 0.12])]);
    case 'wool': return merge([part(G.ico(0.16, 1), '#fbf8f2', [-0.08, 0.17, 0]), part(G.ico(0.15, 1), '#f3efe6', [0.1, 0.17, 0.05]), part(G.ico(0.14, 1), '#ffffff', [0, 0.27, -0.04]), part(G.ico(0.13, 1), '#f3efe6', [0.02, 0.15, -0.12])]);
    case 'truffle': return merge([part(G.dod(0.16), '#6d4a33', [0, 0.16, 0], [0.4, 0.2, 0], [1.15, 0.9, 1]), part(G.dod(0.1), '#5a3b28', [0.12, 0.12, 0.06])]);
    case 'milk': return merge([part(G.cyl(0.15, 0.16, 0.34, 14), '#ffffff', [0, 0.17, 0]), part(G.cyl(0.08, 0.15, 0.1, 14), '#ffffff', [0, 0.39, 0]), part(G.cyl(0.085, 0.085, 0.08, 14), '#3d86e8', [0, 0.47, 0]), part(G.cyl(0.155, 0.165, 0.12, 14), '#5aa2ff', [0, 0.16, 0])]);
    case 'honey': return merge([part(G.cyl(0.17, 0.17, 0.3, 14), '#ffab1f', [0, 0.15, 0]), part(G.cyl(0.185, 0.185, 0.08, 14), '#c9542d', [0, 0.34, 0]), part(G.cyl(0.175, 0.175, 0.1, 14), '#fff2c4', [0, 0.17, 0])]);
  }
}
export function makeItem(t) {
  if (!itemGeo[t]) itemGeo[t] = buildItemGeo(t);
  const m = new THREE.Mesh(itemGeo[t], t === 'honey' || t === 'apple' || t === 'egg' || t === 'duckegg' ? MAT.glossy : MAT.smooth);
  m.castShadow = true; m.userData.type = t;
  return m;
}
const coinGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 18);
export function makeCoin() { const m = new THREE.Mesh(coinGeo, MAT.gold); m.rotation.x = PI / 2; return m; }

/* ---------------------------------------------------------------- Scenery */
export function makeTree(kind = 'round', s = 1) {
  const p = [], green = ['#5fb544', '#6cc24e', '#4ea33c', '#7bcf5a'][Math.floor(Math.random() * 4)];
  if (kind === 'pine') {
    p.push(part(G.cyl(0.14, 0.2, 1.0, 7), '#7a4b2a', [0, 0.5, 0]));
    const dg = ['#2f8a4a', '#3a9a54', '#2b7d44'][Math.floor(Math.random() * 3)];
    for (let i = 0; i < 3; i++) p.push(part(G.cone(1.2 - i * 0.3, 1.3, 8), dg, [0, 1.3 + i * 0.75, 0], [0, i * 0.4, 0]));
  } else if (kind === 'birch') {
    p.push(part(G.cyl(0.1, 0.14, 2.2, 7), '#f1ece2', [0, 1.1, 0]), part(G.box(0.21, 0.06, 0.21), '#3a3a3a', [0, 0.8, 0], [0, 0.4, 0]), part(G.box(0.18, 0.05, 0.18), '#3a3a3a', [0, 1.5, 0], [0, 1.1, 0]));
    p.push(part(G.ico(0.8, 1), '#9ad65c', [0, 2.5, 0], 0, [1, 1.3, 1]), part(G.ico(0.55, 1), '#b5e26a', [0.35, 2.2, 0.2]));
  } else {
    p.push(part(G.cyl(0.16, 0.26, 1.3, 7), '#86532f', [0, 0.65, 0]), part(G.cyl(0.07, 0.1, 0.6, 6), '#86532f', [0.25, 1.2, 0], [0, 0, -0.7]));
    p.push(part(G.ico(1.0, 1), green, [0, 2.0, 0]), part(G.ico(0.75, 1), green, [0.6, 1.7, 0.25]), part(G.ico(0.7, 1), green, [-0.5, 1.8, -0.3]), part(G.ico(0.6, 1), '#8ad866', [0.1, 2.6, 0.2]));
  }
  const m = mesh(merge(p), MAT.flat); m.scale.setScalar(s); return m;
}
export function makeRock(s = 1) {
  const g = G.dod(0.6); const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * rr(0.8, 1.2), pos.getY(i) * rr(0.6, 0.9), pos.getZ(i) * rr(0.8, 1.2));
  g.computeVertexNormals();
  const m = mesh(merge([part(g, ['#a6a29a', '#9a968e', '#b3aea4'][Math.floor(Math.random() * 3)], [0, 0.2, 0])]), MAT.flat, true, true);
  m.scale.setScalar(s); return m;
}
export function makeFlowerGeo() {
  const g = merge([part(G.cyl(0.015, 0.015, 0.3, 4), '#4c9a3a', [0, 0.15, 0]), ...[0, 1, 2, 3, 4].map((i) => part(G.sph(0.06, 6, 4), '#ffffff', [Math.cos(i * 1.256) * 0.07, 0.32, Math.sin(i * 1.256) * 0.07], 0, [1, 0.4, 1])), part(G.sph(0.045, 6, 4), '#ffd23f', [0, 0.33, 0])]);
  return g;
}
export function makeBush(s = 1) {
  const c = ['#4ea33c', '#5cb246', '#3f9238'][Math.floor(Math.random() * 3)];
  const p = [part(G.ico(0.6, 1), c, [0, 0.4, 0]), part(G.ico(0.45, 1), c, [0.5, 0.3, 0.1]), part(G.ico(0.42, 1), c, [-0.45, 0.3, -0.1])];
  if (Math.random() < 0.5) for (let i = 0; i < 5; i++) p.push(part(G.sph(0.07, 6, 4), Math.random() < 0.5 ? '#ff5d73' : '#ffffff', [rr(-0.6, 0.6), rr(0.4, 0.85), rr(-0.4, 0.4)]));
  const m = mesh(merge(p), MAT.flat); m.scale.setScalar(s); return m;
}
export function hayBale(s = 1) {
  const m = mesh(merge([part(G.cyl(0.55, 0.55, 0.9, 18), '#efc95d', [0, 0.55, 0], [PI / 2, 0, 0]), part(G.cyl(0.42, 0.42, 0.92, 18), '#d9ad42', [0, 0.55, 0], [PI / 2, 0, 0]), part(G.tor(0.555, 0.03), '#a87c28', [0, 0.55, 0.22]), part(G.tor(0.555, 0.03), '#a87c28', [0, 0.55, -0.22])]));
  m.scale.setScalar(s); return m;
}
export function crate(s = 1, fill = null) {
  const p = [part(G.box(0.8, 0.5, 0.6), '#b07a45', [0, 0.25, 0]), part(G.box(0.84, 0.08, 0.64), '#8a5a30', [0, 0.46, 0]), part(G.box(0.84, 0.08, 0.64), '#8a5a30', [0, 0.06, 0])];
  if (fill) for (let i = 0; i < 6; i++) p.push(part(G.sph(0.13, 10, 8), fill, [-0.24 + (i % 3) * 0.24, 0.52, i < 3 ? -0.12 : 0.12]));
  const m = mesh(merge(p)); m.scale.setScalar(s); return m;
}
