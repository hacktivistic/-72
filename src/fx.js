import * as THREE from 'three';
import { rr } from './util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

/* Pooled instanced particles: confetti, dust, sparkles, smoke. */
class ParticlePool {
  constructor(scene, geo, mat, max) {
    this.max = max; this.p = [];
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    _c.set('#fff'); for (let i = 0; i < max; i++) this.mesh.setColorAt(i, _c);
    scene.add(this.mesh);
  }
  spawn(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push(Object.assign({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), g: -9, drag: 1, life: 1, age: 0, size: 1, grow: 0, spin: new THREE.Vector3(), rot: new THREE.Vector3(rr(0, 6), rr(0, 6), 0), color: '#fff', floor: 0 }, o));
  }
  update(dt) {
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i]; p.age += dt;
      if (p.age >= p.life) { this.p.splice(i, 1); continue; }
    }
    for (const p of this.p) {
      p.vel.y += p.g * dt; p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < p.floor) { p.pos.y = p.floor; p.vel.y *= -0.3; p.vel.x *= 0.6; p.vel.z *= 0.6; }
      p.rot.addScaledVector(p.spin, dt);
      const k = p.age / p.life, sc = p.size * (p.grow ? 1 + p.grow * k : 1) * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : Math.min(1, p.age * 12));
      _m.compose(p.pos, _q.setFromEuler(_e.set(p.rot.x, p.rot.y, p.rot.z)), _s.set(sc, sc, sc));
      this.mesh.setMatrixAt(n, _m); this.mesh.setColorAt(n, _c.set(p.color)); n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class FX {
  constructor(scene, camera, layer) {
    this.scene = scene; this.camera = camera; this.layer = layer;
    this.confetti = new ParticlePool(scene, new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 700);
    this.puffs = new ParticlePool(scene, new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), 500);
    this.sparks = new ParticlePool(scene, new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), 400);
    this.flyers = []; this.texts = [];
    this._v = new THREE.Vector3();
  }
  burst(pos, n = 40, colors = ['#ff5d73', '#ffd23f', '#5ed16a', '#4aa8ff', '#b38cff', '#ffffff']) {
    for (let i = 0; i < n; i++) {
      const a = rr(0, Math.PI * 2), sp = rr(3, 8);
      this.confetti.spawn({ pos: pos.clone(), vel: new THREE.Vector3(Math.cos(a) * sp * 0.6, rr(6, 12), Math.sin(a) * sp * 0.6), g: -12, drag: 1.6, life: rr(1.4, 2.4), size: rr(0.8, 1.6), spin: new THREE.Vector3(rr(-10, 10), rr(-10, 10), rr(-10, 10)), color: colors[i % colors.length] });
    }
  }
  dust(pos, n = 6, color = '#e6d3ad', spread = 1) {
    for (let i = 0; i < n; i++) this.puffs.spawn({ pos: pos.clone().add(new THREE.Vector3(rr(-0.3, 0.3) * spread, 0.1, rr(-0.3, 0.3) * spread)), vel: new THREE.Vector3(rr(-1, 1) * spread, rr(0.5, 1.8), rr(-1, 1) * spread), g: 0, drag: 3, life: rr(0.4, 0.8), size: rr(0.6, 1.2), grow: 0.8, color });
  }
  smoke(pos) { this.puffs.spawn({ pos: pos.clone(), vel: new THREE.Vector3(rr(0.2, 0.6), rr(0.8, 1.3), rr(-0.2, 0.2)), g: 0.2, drag: 0.4, life: rr(2.5, 3.5), size: rr(1, 1.6), grow: 2.2, color: '#eeeeee', floor: -99 }); }
  sparkle(pos, n = 10, color = '#ffe27a', speed = 3) {
    for (let i = 0; i < n; i++) this.sparks.spawn({ pos: pos.clone(), vel: new THREE.Vector3(rr(-1, 1), rr(0.3, 1.5), rr(-1, 1)).normalize().multiplyScalar(rr(1, speed)), g: -3, drag: 2, life: rr(0.4, 0.9), size: rr(0.7, 1.4), spin: new THREE.Vector3(0, 8, 0), color, floor: -99 });
  }
  ring(pos, color = '#ffffff', n = 18, r = 0.4) {
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.puffs.spawn({ pos: pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.1, Math.sin(a) * r)), vel: new THREE.Vector3(Math.cos(a) * 4, 0.6, Math.sin(a) * 4), g: 0, drag: 4, life: 0.6, size: 0.9, grow: 0.5, color }); }
  }

  /* Arc an object from A to a (possibly moving) target. */
  fly(obj, from, to, { dur = 0.45, arc = 1.6, spin = true, scaleTo = 1, onDone } = {}) {
    obj.position.copy(from); this.scene.add(obj);
    this.flyers.push({ obj, from: from.clone(), to, dur, arc, spin, t: 0, onDone, s0: obj.scale.x, scaleTo, r0: obj.rotation.clone() });
  }

  text(pos, str, cls = '', life = 1.1) {
    const el = document.createElement('div'); el.className = 'ftext ' + cls; el.textContent = str; this.layer.appendChild(el);
    this.texts.push({ el, pos: pos.clone(), age: 0, life });
  }

  update(dt) {
    this.confetti.update(dt); this.puffs.update(dt); this.sparks.update(dt);
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i]; f.t += dt / f.dur;
      const k = Math.min(f.t, 1), e = k * k * (3 - 2 * k);
      const target = typeof f.to === 'function' ? f.to() : f.to;
      f.obj.position.lerpVectors(f.from, target, e); f.obj.position.y += Math.sin(Math.PI * k) * f.arc;
      if (f.spin) { f.obj.rotation.y = f.r0.y + k * Math.PI * 2; }
      const s = f.s0 + (f.scaleTo - f.s0) * k; f.obj.scale.setScalar(s * (1 + Math.sin(Math.PI * k) * 0.25));
      if (f.t >= 1) { this.flyers.splice(i, 1); f.obj.rotation.copy(f.r0); f.obj.scale.setScalar(f.scaleTo); f.onDone && f.onDone(f.obj); }
    }
    const w = innerWidth, h = innerHeight;
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.age += dt;
      if (t.age > t.life) { t.el.remove(); this.texts.splice(i, 1); continue; }
      this._v.copy(t.pos); this._v.y += t.age * 1.6; this._v.project(this.camera);
      const k = t.age / t.life;
      t.el.style.transform = `translate(-50%,-50%) translate(${(this._v.x * 0.5 + 0.5) * w}px,${(-this._v.y * 0.5 + 0.5) * h}px) scale(${Math.min(1, t.age * 8) * (1 - Math.max(0, k - 0.75))})`;
      t.el.style.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    }
  }
}
