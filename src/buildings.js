import * as THREE from 'three';
import { MAT, part, merge, mesh, G, hayBale, crate, makeTree } from './models.js';
import { rr } from './util.js';

const PI = Math.PI;
const WOOD = '#b77a44', WOOD_D = '#8b5a2f', WOOD_L = '#d39a5c';

export const FONT = '"Baloo 2","Nunito","Fredoka","SF Pro Rounded","Arial Rounded MT Bold",system-ui,sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function drawCoin(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, '#fff3a0'); g.addColorStop(0.6, '#ffc531'); g.addColorStop(1, '#d68a00');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, PI * 2); ctx.fill();
  ctx.strokeStyle = '#b06d00'; ctx.lineWidth = r * 0.12; ctx.stroke();
  ctx.fillStyle = '#b06d00'; ctx.font = `900 ${r * 1.1}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', x, y + r * 0.05);
}

/* Unlock / upgrade pad drawn on a canvas so the price can update live while paying. */
export function makePad({ icon, title, cost, color = '#ffb938' }) {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const group = new THREE.Group();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), mat); plane.rotation.x = -PI / 2; plane.position.y = 0.06; plane.renderOrder = 2;
  const base = mesh(new THREE.CylinderGeometry(1.55, 1.65, 0.08, 40), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, transparent: true, opacity: 0.35 }), false, true);
  base.position.y = 0.02; base.scale.z = 1; base.visible = false;
  group.add(plane);
  let last = '';
  function draw(remaining, progress, pulse = 0) {
    const key = `${Math.ceil(remaining)}|${progress.toFixed(3)}|${pulse.toFixed(2)}`; if (key === last) return; last = key;
    ctx.clearRect(0, 0, S, S);
    const m = 20 + pulse * 6;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    roundRect(ctx, m, m, S - 2 * m, S - 2 * m, 70); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fill();
    ctx.restore();
    ctx.save(); roundRect(ctx, m, m, S - 2 * m, S - 2 * m, 70); ctx.clip();
    const fh = (S - 2 * m) * progress; const gr = ctx.createLinearGradient(0, S, 0, S - fh);
    gr.addColorStop(0, '#5ed16a'); gr.addColorStop(1, '#9cf08f'); ctx.fillStyle = gr; ctx.fillRect(0, S - m - fh, S, fh); ctx.restore();
    roundRect(ctx, m + 14, m + 14, S - 2 * m - 28, S - 2 * m - 28, 58); ctx.setLineDash([34, 22]); ctx.lineWidth = 12; ctx.strokeStyle = color; ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `140px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.fillText(icon, S / 2, 150);
    ctx.fillStyle = '#4a3222'; ctx.font = `900 66px ${FONT}`; ctx.fillText(title, S / 2, 272, S - 80);
    const txt = remaining <= 0 ? 'FREE' : Math.ceil(remaining).toLocaleString('en-US');
    ctx.font = `900 84px ${FONT}`; const tw = Math.min(S - 70, ctx.measureText(txt).width + 120);
    roundRect(ctx, S / 2 - tw / 2, 330, tw, 110, 55); ctx.fillStyle = '#4a3222'; ctx.fill();
    drawCoin(ctx, S / 2 - tw / 2 + 56, 385, 36);
    ctx.fillStyle = '#ffe27a'; ctx.fillText(txt, S / 2 + 28, 389, tw - 120);
    tex.needsUpdate = true;
  }
  draw(cost, 0);
  return { group, draw, plane };
}

export function signTexture(text, { w = 512, h = 160, bg = '#7a4a26', fg = '#fff3d6', size = 86 } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d');
  roundRect(ctx, 6, 6, w - 12, h - 12, 30); ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#4e2d14'; ctx.stroke();
  ctx.fillStyle = fg; ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2 + 4, w - 40);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function signMesh(text, w, h, opts) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: signTexture(text, opts), roughness: 0.7 }));
  m.castShadow = true; return m;
}

/* Fence ring with posts + two rails, merged into one mesh. Gap at front centre optional. */
export function fenceParts(w, d, gap = 0, color = WOOD, rail = WOOD_L) {
  const p = [], step = 1.15;
  const side = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(len / step)), ang = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 0; i <= n; i++) { const t = i / n; p.push(part(G.box(0.16, 0.95, 0.16), color, [x1 + (x2 - x1) * t, 0.47, z1 + (z2 - z1) * t], [0, ang + 0.05 * Math.sin(i * 7), 0]), part(G.cone(0.12, 0.14, 4), color, [x1 + (x2 - x1) * t, 1.0, z1 + (z2 - z1) * t], [0, PI / 4, 0])); }
    for (const y of [0.38, 0.74]) p.push(part(G.box(0.07, 0.12, len), rail, [(x1 + x2) / 2, y, (z1 + z2) / 2], [0, ang, 0]));
  };
  const hw = w / 2, hd = d / 2;
  side(-hw, -hd, hw, -hd); side(-hw, -hd, -hw, hd); side(hw, -hd, hw, hd);
  if (gap > 0) { side(-hw, hd, -gap / 2, hd); side(gap / 2, hd, hw, hd); } else side(-hw, hd, hw, hd);
  return p;
}

function roofParts(w, d, h, y, color, over = 0.25) {
  const half = Math.hypot(w / 2 + over, h), ang = Math.atan2(h, w / 2 + over);
  return [
    part(G.box(half, 0.12, d + over * 2), color, [-(w / 2 + over) / 2, y + h / 2, 0], [0, 0, ang]),
    part(G.box(half, 0.12, d + over * 2), color, [(w / 2 + over) / 2, y + h / 2, 0], [0, 0, -ang]),
    part(G.box(0.16, 0.16, d + over * 2 + 0.05), '#f6efe2', [0, y + h + 0.02, 0]),
  ];
}
function gable(w, h, y, z, color) {
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false }); return part(g, color, [0, y, z - 0.05]);
}
export function houseParts({ w, d, h, roofH, wall, roof, trim = '#f6efe2', door = '#7a4224', x = 0, z = 0, ry = 0 }) {
  const p = [
    part(G.box(w, h, d), wall, [0, h / 2, 0]),
    part(G.box(w + 0.12, 0.18, d + 0.12), trim, [0, 0.09, 0]),
    gable(w, roofH, h, d / 2 - 0.05, wall), gable(w, roofH, h, -d / 2 + 0.05, wall),
    ...roofParts(w, d, roofH, h, roof),
    part(G.box(0.8, 1.2, 0.08), door, [0, 0.6, d / 2 + 0.03]),
    part(G.box(0.95, 0.1, 0.1), trim, [0, 1.25, d / 2 + 0.05]),
    part(G.box(0.56, 0.5, 0.06), '#9fd8ff', [w / 2 - 0.55, h * 0.6, d / 2 + 0.02]),
    part(G.box(0.66, 0.08, 0.1), trim, [w / 2 - 0.55, h * 0.6 - 0.29, d / 2 + 0.05]),
    part(G.box(0.08, 0.6, 0.08), trim, [w / 2 - 0.55, h * 0.6, d / 2 + 0.06]),
  ];
  if (w > 2.4) p.push(part(G.box(0.56, 0.5, 0.06), '#9fd8ff', [-w / 2 + 0.55, h * 0.6, d / 2 + 0.02]), part(G.box(0.66, 0.08, 0.1), trim, [-w / 2 + 0.55, h * 0.6 - 0.29, d / 2 + 0.05]), part(G.box(0.08, 0.6, 0.08), trim, [-w / 2 + 0.55, h * 0.6, d / 2 + 0.06]));
  if (x || z || ry) { const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z); p.forEach((g) => g.applyMatrix4(m)); }
  return p;
}
const xform = (parts, x, z, ry = 0, y = 0) => { const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z); parts.forEach((g) => g.applyMatrix4(m)); return parts; };

function troughParts(x, z, ry = 0, fill = '#e6c157') {
  return xform([part(G.box(1.6, 0.35, 0.55), WOOD_D, [0, 0.3, 0]), part(G.box(1.45, 0.06, 0.42), fill, [0, 0.46, 0]), part(G.box(0.12, 0.3, 0.6), WOOD, [-0.7, 0.15, 0]), part(G.box(0.12, 0.3, 0.6), WOOD, [0.7, 0.15, 0])], x, z, ry);
}

/* Each pen: local space, front (tray side) faces +z. */
export function makePenModel(type, w, d) {
  const group = new THREE.Group(); const p = [], extra = [];
  const floor = { chicken: '#e8cf86', duck: '#8fcf63', sheep: '#86c95a', pig: '#9b7550', cow: '#7fc256', apiary: '#8fd067' }[type];
  p.push(part(G.box(w - 0.2, 0.05, d - 0.2), floor, [0, 0.025, 0]));
  const colliders = [{ x: 0, z: 0, hw: w / 2 + 0.1, hd: d / 2 + 0.1 }];
  let bounds = { x0: -w / 2 + 0.8, x1: w / 2 - 0.8, z0: -d / 2 + 2.6, z1: d / 2 - 0.8 };
  let pond = null;
  if (type !== 'apiary') p.push(...fenceParts(w, d, 0));
  if (type === 'chicken') {
    // raised coop on stilts
    const c = houseParts({ w: 2.6, d: 1.7, h: 1.3, roofH: 0.8, wall: '#e0874b', roof: '#c9433a' });
    xform(c, -1.6, -d / 2 + 1.25, 0, 0.45); p.push(...c);
    for (const [x, z] of [[-2.7, -2.8], [-0.5, -2.8], [-2.7, -1.6], [-0.5, -1.6]]) p.push(part(G.box(0.14, 0.5, 0.14), WOOD_D, [x, 0.25, z * d / 7]));
    p.push(part(G.box(0.7, 0.06, 1.3), WOOD_L, [-1.6, 0.25, -d / 2 + 2.6], [-0.35, 0, 0]));
    p.push(...troughParts(1.8, -d / 2 + 1.2, 0), part(G.box(1.2, 0.4, 0.8), WOOD, [2.2, 0.2, 0.6]));
    for (let i = 0; i < 3; i++) p.push(part(G.cyl(0.3, 0.32, 0.18, 12), '#f0d27a', [2.2 + (i - 1) * 0.36, 0.48, 0.6]), part(G.sph(0.09, 8, 6), '#fff3e2', [2.2 + (i - 1) * 0.36, 0.6, 0.6], 0, [1, 1.2, 1]));
  } else if (type === 'duck') {
    pond = { x: 0.8, z: 0.3, r: 1.9 };
    p.push(part(G.cyl(pond.r + 0.25, pond.r + 0.35, 0.08, 28), '#d9c896', [pond.x, 0.04, pond.z]));
    for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; p.push(part(G.dod(0.22), '#a9a59c', [pond.x + Math.cos(a) * (pond.r + 0.3), 0.08, pond.z + Math.sin(a) * (pond.r + 0.3)], [i, i * 2, 0], [1, 0.6, 1])); }
    const water = new THREE.Mesh(new THREE.CircleGeometry(pond.r, 40), new THREE.MeshStandardMaterial({ color: '#4fc3e8', roughness: 0.08, metalness: 0.25, emissive: '#0d4f6b', emissiveIntensity: 0.25 }));
    water.rotation.x = -PI / 2; water.position.set(pond.x, 0.1, pond.z); water.receiveShadow = true; extra.push(water);
    for (let i = 0; i < 3; i++) p.push(part(G.cyl(0.25, 0.25, 0.02, 10, 1), '#5cbf4a', [pond.x + rr(-1, 1), 0.12, pond.z + rr(-1, 1)]));
    p.push(...houseParts({ w: 2.0, d: 1.4, h: 1.0, roofH: 0.6, wall: '#7fb7e0', roof: '#3d6fb6', x: -2.3, z: -d / 2 + 1.0 }));
    p.push(part(G.cyl(0.05, 0.05, 1.0, 6), '#4c9a3a', [pond.x - 1.6, 0.5, pond.z - 1.2]), part(G.cyl(0.09, 0.09, 0.35, 8), '#6b4423', [pond.x - 1.6, 1.05, pond.z - 1.2]));
    bounds.z0 = -d / 2 + 1.9;
  } else if (type === 'sheep') {
    // open-front shed
    const sx = -1.2, sz = -d / 2 + 1.2;
    p.push(part(G.box(3.4, 1.4, 0.12), '#c96c5a', [sx, 0.7, sz - 0.65]), part(G.box(0.12, 1.4, 1.4), '#c96c5a', [sx - 1.65, 0.7, sz]), part(G.box(0.12, 1.4, 1.4), '#c96c5a', [sx + 1.65, 0.7, sz]));
    p.push(part(G.box(3.8, 0.12, 1.9), '#f4efe4', [sx, 1.55, sz + 0.05], [0.18, 0, 0]));
    p.push(part(G.box(0.14, 1.5, 0.14), '#f4efe4', [sx - 1.65, 0.75, sz + 0.7]), part(G.box(0.14, 1.5, 0.14), '#f4efe4', [sx + 1.65, 0.75, sz + 0.7]));
    const b1 = hayBale(0.8); b1.position.set(2.3, 0, -d / 2 + 1.0); b1.rotation.y = 0.3; extra.push(b1);
    const b2 = hayBale(0.8); b2.position.set(2.6, 0, -d / 2 + 2.1); b2.rotation.y = 1.4; extra.push(b2);
    p.push(...troughParts(2.4, 0.8, PI / 2, '#bfe28a'));
  } else if (type === 'pig') {
    pond = { x: 0.9, z: 0.6, r: 1.6, mud: true };
    p.push(part(G.cyl(1.6, 1.75, 0.06, 26), '#6a4630', [0.9, 0.07, 0.6], 0, [1.15, 1, 0.9]));
    for (let i = 0; i < 6; i++) p.push(part(G.sph(0.16, 8, 6), '#5a3a26', [0.9 + rr(-1.3, 1.3), 0.1, 0.6 + rr(-1, 1)], 0, [1, 0.3, 1]));
    p.push(...houseParts({ w: 2.4, d: 1.6, h: 1.0, roofH: 0.6, wall: '#c99a6b', roof: '#8b5a2f', x: -2.0, z: -d / 2 + 1.1 }));
    p.push(...troughParts(2.4, -d / 2 + 1.1, 0, '#c9a36a'));
  } else if (type === 'cow') {
    const bw = 4.2, bd = 2.6, bh = 2.2;
    const b = houseParts({ w: bw, d: bd, h: bh, roofH: 1.3, wall: '#c9443b', roof: '#5d4a44', door: '#f5ecdc' });
    p.push(...xform(b, -1.2, -d / 2 + 1.5));
    p.push(part(G.box(0.08, 1.5, 0.06), '#c9443b', [-1.2, 0.75, -d / 2 + 1.5 + bd / 2 + 0.08], [0, 0, 0.55]), part(G.box(0.08, 1.5, 0.06), '#c9443b', [-1.2, 0.75, -d / 2 + 1.5 + bd / 2 + 0.08], [0, 0, -0.55]));
    p.push(part(G.box(1.0, 0.7, 0.06), '#f5ecdc', [-1.2, bh + 0.45, -d / 2 + 1.5 + bd / 2 + 0.02]));
    const b1 = hayBale(0.9); b1.position.set(2.6, 0, -d / 2 + 1.1); extra.push(b1);
    p.push(...troughParts(2.7, 0.6, PI / 2, '#bfe28a'));
    bounds.z0 = -d / 2 + 3.4;
  } else if (type === 'apiary') {
    p.length = 0; colliders.length = 0;
    p.push(...fenceParts(w, d, 0, '#e8e0cf', '#f6f1e6'));
    colliders.push({ x: 0, z: 0, hw: w / 2 + 0.1, hd: d / 2 + 0.1 });
    p.push(part(G.box(w - 0.2, 0.05, d - 0.2), floor, [0, 0.025, 0]));
  }
  // front tray where produce piles up
  const trayZ = d / 2 + 1.25;
  p.push(part(G.box(2.3, 0.14, 1.5), WOOD, [0, 0.07, trayZ]), part(G.box(2.4, 0.2, 0.12), WOOD_D, [0, 0.12, trayZ + 0.75]), part(G.box(2.4, 0.2, 0.12), WOOD_D, [0, 0.12, trayZ - 0.75]), part(G.box(0.12, 0.2, 1.5), WOOD_D, [-1.15, 0.12, trayZ]), part(G.box(0.12, 0.2, 1.5), WOOD_D, [1.15, 0.12, trayZ]));
  const m = mesh(merge(p), MAT.flat, true, true); group.add(m, ...extra);
  extra.forEach((e) => { e.castShadow = e.castShadow ?? true; });
  return { group, colliders, bounds, pond, trayLocal: new THREE.Vector3(0, 0.14, trayZ) };
}

export function makeBeehive() {
  const p = [part(G.box(0.9, 0.3, 0.9), '#f4efe2', [0, 0.35, 0]), part(G.box(0.86, 0.3, 0.86), '#ffcf4a', [0, 0.65, 0]), part(G.box(0.86, 0.3, 0.86), '#f4efe2', [0, 0.95, 0]), part(G.box(1.05, 0.1, 1.05), '#d1453b', [0, 1.15, 0]), part(G.box(0.3, 0.06, 0.05), '#3a2a1a', [0, 0.25, 0.46])];
  for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) p.push(part(G.box(0.08, 0.22, 0.08), WOOD_D, [x, 0.11, z]));
  return mesh(merge(p), MAT.flat, true, true);
}
export function makeBee() {
  const g = new THREE.Group();
  g.add(mesh(merge([part(G.sph(0.09, 10, 8), '#ffcc22', 0, 0, [1, 1, 1.3]), part(G.cyl(0.092, 0.092, 0.04, 10), '#2a1f12', [0, 0, 0.02], [PI / 2, 0, 0]), part(G.cyl(0.08, 0.08, 0.04, 10), '#2a1f12', [0, 0, -0.06], [PI / 2, 0, 0])]), MAT.smooth, false));
  const wm = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  const w1 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.08), wm); w1.position.set(-0.07, 0.07, 0); w1.rotation.x = -PI / 2;
  const w2 = w1.clone(); w2.position.x = 0.07; g.add(w1, w2); g.userData.wings = [w1, w2];
  return g;
}

export function makeMarket() {
  const g = new THREE.Group(), p = [];
  p.push(part(G.box(3.6, 1.0, 1.4), WOOD, [0, 0.5, 0]), part(G.box(3.8, 0.12, 1.6), WOOD_L, [0, 1.06, 0]));
  for (let i = 0; i < 5; i++) p.push(part(G.box(0.06, 0.9, 0.04), WOOD_D, [-1.6 + i * 0.8, 0.5, 0.71]));
  for (const x of [-1.75, 1.75]) for (const z of [-0.6, 0.6]) p.push(part(G.cyl(0.07, 0.08, 2.6, 8), '#f4efe2', [x, 1.3, z]));
  for (let i = 0; i < 8; i++) p.push(part(G.box(0.5, 0.08, 2.1), i % 2 ? '#ffffff' : '#ef4b4b', [-1.75 + i * 0.5, 2.68, 0.15], [0.25, 0, 0]));
  for (let i = 0; i < 8; i++) p.push(part(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 10, 1, false, 0, PI), i % 2 ? '#ffffff' : '#ef4b4b', [-1.75 + i * 0.5, 2.47, 1.2], [0, 0, PI / 2], [1, 1, 0.6]));
  const fills = ['#e8343d', '#ffd23f', '#fff3e2', '#ffab1f', '#7ad15b'];
  fills.forEach((f, i) => p.push(...xform([part(G.box(0.6, 0.12, 0.6), WOOD_D, [0, 0.06, 0]), ...Array.from({ length: 6 }, (_, k) => part(G.sph(0.11, 10, 8), f, [-0.18 + (k % 3) * 0.18, 0.17, k < 3 ? -0.1 : 0.12]))], -1.4 + i * 0.7, -0.05, 0, 1.12)));
  g.add(mesh(merge(p), MAT.smooth, true, true));
  const c1 = crate(1, '#e8343d'); c1.position.set(-2.4, 0, 0.4); c1.rotation.y = 0.3;
  const c2 = crate(1, '#fff3e2'); c2.position.set(2.4, 0, 0.3); c2.rotation.y = -0.2;
  const c3 = crate(0.9); c3.position.set(2.45, 0.5, 0.3);
  const sign = signMesh('MARKET', 2.4, 0.7, { bg: '#2f8a4a' }); sign.position.set(0, 3.25, 0.2);
  const signBack = sign.clone(); signBack.rotation.y = PI; signBack.position.z = 0.18;
  g.add(c1, c2, c3, sign, signBack);
  return { group: g, colliders: [{ x: 0, z: 0, hw: 2.1, hd: 0.9 }, { x: -2.4, z: 0.4, hw: 0.5, hd: 0.45 }, { x: 2.4, z: 0.3, hw: 0.5, hd: 0.45 }] };
}

export function makeShed(label, wall, roof) {
  const g = new THREE.Group();
  g.add(mesh(merge(houseParts({ w: 2.4, d: 2.0, h: 1.6, roofH: 0.9, wall, roof })), MAT.flat, true, true));
  const s = signMesh(label, 1.8, 0.5, { size: 70 }); s.position.set(0, 2.15, 1.08); g.add(s);
  return { group: g, colliders: [{ x: 0, z: 0, hw: 1.35, hd: 1.15 }] };
}

export function makeFarmhouse() {
  const g = new THREE.Group();
  const p = houseParts({ w: 5, d: 3.6, h: 2.6, roofH: 1.7, wall: '#f4e3c3', roof: '#d1573e', door: '#6d3d22' });
  p.push(part(G.box(0.6, 1.6, 0.6), '#b0605a', [1.4, 3.6, -0.6]), part(G.box(0.75, 0.15, 0.75), '#8f4a44', [1.4, 4.45, -0.6]));
  p.push(part(G.box(2.2, 0.12, 1.2), WOOD, [0, 0.06, 2.4]), part(G.box(2.4, 0.1, 1.4), '#c9443b', [0, 2.15, 2.4], [-0.25, 0, 0]));
  for (const x of [-1.05, 1.05]) p.push(part(G.cyl(0.06, 0.06, 2.0, 6), '#f6efe2', [x, 1.05, 2.95]));
  for (const x of [-2.1, 2.1]) p.push(part(G.box(0.7, 0.2, 0.3), '#7a4a26', [x, 0.9, 1.95]), part(G.sph(0.15, 8, 6), '#ff6b8b', [x - 0.2, 1.1, 1.95]), part(G.sph(0.15, 8, 6), '#ffd23f', [x + 0.2, 1.1, 1.95]), part(G.sph(0.12, 8, 6), '#ffffff', [x, 1.12, 1.95]));
  g.add(mesh(merge(p), MAT.flat, true, true));
  return { group: g, chimney: new THREE.Vector3(1.4, 4.6, -0.6), colliders: [{ x: 0, z: 0.2, hw: 2.7, hd: 2.1 }] };
}

export function makeWindmill() {
  const g = new THREE.Group();
  const p = [part(G.cyl(0.9, 1.5, 5, 8), '#f4efe2', [0, 2.5, 0]), part(G.cone(1.25, 1.4, 8), '#c9443b', [0, 5.7, 0]), part(G.box(0.7, 1.1, 0.1), '#7a4224', [0, 0.55, 1.42], [-0.11, 0, 0]),
    part(G.box(0.4, 0.4, 0.1), '#9fd8ff', [0, 3.0, 1.12], [-0.11, 0, 0]), part(G.box(0.4, 0.4, 0.1), '#9fd8ff', [0, 4.2, 0.98], [-0.11, 0, 0])];
  g.add(mesh(merge(p), MAT.flat, true, true));
  const rotor = new THREE.Group(); rotor.position.set(0, 4.8, 1.25);
  const rp = [part(G.cyl(0.22, 0.22, 0.4, 10), '#7a4224', [0, 0, 0], [PI / 2, 0, 0])];
  for (let i = 0; i < 4; i++) { const a = i * PI / 2; rp.push(part(G.box(0.12, 3.4, 0.06), WOOD_D, [Math.sin(a) * 1.7, Math.cos(a) * 1.7, 0.2], [0, 0, -a]), part(G.box(0.7, 2.6, 0.04), '#fbf6ea', [Math.sin(a) * 1.9 + Math.cos(a) * 0.4, Math.cos(a) * 1.9 - Math.sin(a) * 0.4, 0.22], [0, 0, -a])); }
  rotor.add(mesh(merge(rp), MAT.flat)); g.add(rotor);
  return { group: g, rotor, colliders: [{ x: 0, z: 0, hw: 1.4, hd: 1.4 }] };
}

export function makeDock() {
  const g = new THREE.Group(), p = [];
  for (let i = 0; i < 9; i++) p.push(part(G.box(2.0, 0.12, 0.5), i % 2 ? WOOD : WOOD_L, [0, 0.0, i * 0.55]));
  for (let i = 0; i < 5; i++) for (const x of [-0.95, 0.95]) p.push(part(G.cyl(0.1, 0.1, 1.8, 8), WOOD_D, [x, -0.6, i * 1.1]));
  g.add(mesh(merge(p), MAT.flat, true, true));
  const boat = new THREE.Group();
  const hull = new THREE.Shape(); hull.moveTo(-0.8, 0); hull.quadraticCurveTo(-0.9, 1.4, 0, 2.2); hull.quadraticCurveTo(0.9, 1.4, 0.8, 0); hull.closePath();
  const hg = new THREE.ExtrudeGeometry(hull, { depth: 0.5, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  boat.add(mesh(merge([part(hg, '#e85d4a', [0, 0.5, -1.0], [PI / 2, 0, 0]), part(G.box(1.3, 0.08, 1.6), '#d39a5c', [0, 0.25, 0.1]), part(G.box(1.4, 0.1, 0.2), '#f6efe2', [0, 0.35, -0.2])]), MAT.smooth));
  boat.position.set(2.0, -0.45, 3.0); g.add(boat);
  return { group: g, boat };
}

export function makeScarecrow() {
  return mesh(merge([part(G.cyl(0.06, 0.06, 2.0, 6), WOOD_D, [0, 1.0, 0]), part(G.box(1.4, 0.08, 0.08), WOOD_D, [0, 1.45, 0]), part(G.box(0.55, 0.7, 0.3), '#5b8fd1', [0, 1.35, 0]), part(G.sph(0.24, 12, 10), '#e9c25a', [0, 1.95, 0]), part(G.cyl(0.42, 0.42, 0.04, 16), '#b5652d', [0, 2.12, 0]), part(G.cyl(0.2, 0.24, 0.24, 12), '#b5652d', [0, 2.25, 0]), part(G.sph(0.04, 6, 4), '#222', [-0.08, 2.0, 0.21]), part(G.sph(0.04, 6, 4), '#222', [0.08, 2.0, 0.21]), part(G.box(0.3, 0.3, 0.3), '#d1453b', [-0.75, 1.42, 0]), part(G.box(0.3, 0.3, 0.3), '#d1453b', [0.75, 1.42, 0])]), MAT.flat);
}

export function makeFieldBorder(w, d) {
  const p = [part(G.box(w - 0.2, 0.06, d - 0.2), '#7a5236', [0, 0.03, 0])];
  const rows = Math.round(d / 1.0);
  for (let i = 0; i < rows; i++) p.push(part(G.box(w - 0.6, 0.1, 0.35), '#8b6040', [0, 0.07, -d / 2 + 0.6 + i * ((d - 1.2) / (rows - 1))]));
  // low log border; the field stays walkable so the farmer can harvest by running through it
  for (const [x, z, l, r] of [[0, -d / 2, w, [0, 0, PI / 2]], [0, d / 2, w, [0, 0, PI / 2]], [-w / 2, 0, d, [PI / 2, 0, 0]], [w / 2, 0, d, [PI / 2, 0, 0]]]) p.push(part(G.cyl(0.09, 0.09, l, 8), '#9a6a3c', [x, 0.09, z], r));
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) p.push(part(G.box(0.2, 0.6, 0.2), '#8b5a2f', [x, 0.3, z]));
  return mesh(merge(p), MAT.flat, true, true);
}
export function wheatGeo() {
  const p = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = i === 0 ? 0 : 0.28, x = Math.cos(a) * r, z = Math.sin(a) * r, h = rr(0.7, 1.0);
    p.push(part(G.cyl(0.02, 0.025, h, 4), '#ffffff', [x, h / 2, z], [rr(-0.1, 0.1), 0, rr(-0.1, 0.1)]), part(G.sph(0.07, 6, 4), '#ffffff', [x, h + 0.08, z], 0, [0.8, 2.2, 0.8]));
  }
  return merge(p);
}
export function makeOrchardTree() {
  const g = new THREE.Group();
  const t = mesh(merge([part(G.cyl(0.18, 0.26, 1.4, 8), '#86532f', [0, 0.7, 0]), part(G.ico(1.15, 1), '#4fae45', [0, 2.1, 0]), part(G.ico(0.85, 1), '#5cbf4a', [0.55, 1.85, 0.35]), part(G.ico(0.8, 1), '#57b847', [-0.55, 1.95, -0.3]), part(G.ico(0.7, 1), '#6dcc58', [0.05, 2.75, 0.1])]), MAT.flat);
  g.add(t);
  const slots = [];
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, y = 1.75 + (i % 3) * 0.4; slots.push(new THREE.Vector3(Math.cos(a) * 1.05, y, Math.sin(a) * 1.05)); }
  return { group: g, crown: t, slots };
}
export { makeTree, hayBale };
