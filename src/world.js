import * as THREE from 'three';
import { fbm, vnoise, islandR, smooth, rng, rr, clamp } from './util.js';
import { makeTree, makeRock, makeBush, makeFlowerGeo, part, merge, G } from './models.js';

const PI = Math.PI;
export const WATER_Y = -0.55;
export const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.42).normalize();

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export class World {
  constructor(scene, layout) {
    this.scene = scene; this.layout = layout;
    this.paths = layout.paths; this.plots = layout.plots; this.plaza = layout.plaza;
    this.colliders = [];
    this.swayers = [];
    this.buildSky(); this.buildIsland(); this.buildWater(); this.buildGrass(); this.buildDecor(); this.buildClouds(); this.buildCritters();
  }
  pathDist(x, z) {
    let d = Math.hypot(x - this.plaza.x, z - this.plaza.z) - this.plaza.r;
    for (const [a, b] of this.paths) d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1]) - 0.9);
    return d;
  }
  // signed distance to the nearest building plot rectangle
  plotDist(x, z) {
    let d = 1e9;
    for (const p of this.plots) {
      const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const qx = Math.abs(lx) - p.hw, qz = Math.abs(lz) - p.hd;
      d = Math.min(d, Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0));
    }
    return d;
  }
  blocked(x, z, pad = 0) { return this.pathDist(x, z) < pad + 0.4 || this.plotDist(x, z) < pad + 0.3; }

  buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#3b95ee') }, mid: { value: new THREE.Color('#9ad3ff') }, bottom: { value: new THREE.Color('#eaf8ff') }, sunDir: { value: SUN_DIR } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
      fragmentShader: `uniform vec3 top, mid, bottom, sunDir; varying vec3 vDir;
        void main(){ vec3 d = normalize(vDir); float h = d.y; vec3 c = mix(bottom, mid, smoothstep(-0.05, 0.2, h)); c = mix(c, top, smoothstep(0.2, 0.8, h));
        float s = max(dot(d, sunDir), 0.); c += vec3(1.,.86,.6)*pow(s, 60.)*0.8 + vec3(1.,.95,.8)*pow(s,6.)*0.18;
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), mat);
    this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog('#d4ecff', 90, 260);
  }

  buildIsland() {
    const N = 120, M = 240, verts = [], cols = [], idx = [];
    const grassA = new THREE.Color('#6fbf4a'), grassB = new THREE.Color('#9ad662'), grassC = new THREE.Color('#58a63e');
    const dirt = new THREE.Color('#e3c08a'), dirtD = new THREE.Color('#cfa36b'), plot = new THREE.Color('#b8d672');
    const sand = new THREE.Color('#f4e0a6'), wet = new THREE.Color('#cdb27a'), c = new THREE.Color(), tmp = new THREE.Color();
    for (let i = 0; i <= N; i++) {
      const s = (i / N) * 1.3;
      for (let j = 0; j < M; j++) {
        const th = (j / M) * PI * 2, R = islandR(th);
        const r = s * R, x = Math.cos(th) * r, z = Math.sin(th) * r;
        let y = (fbm(x * 0.08, z * 0.08, 2) - 0.5) * 0.25 * smooth(0.6, 0.85, s);
        y += smooth(0.82, 0.95, s) * 0.15 * (1 - smooth(0.97, 1.1, s));
        y -= smooth(0.96, 1.3, s) * 3.4;
        verts.push(x, y, z);
        const n = fbm(x * 0.12 + 11, z * 0.12 + 3, 3);
        c.copy(grassC).lerp(grassA, smooth(0.3, 0.5, n)).lerp(grassB, smooth(0.52, 0.72, n));
        if (s < 1) {
          const pd = this.pathDist(x, z), dn = vnoise(x * 1.7, z * 1.7);
          const pathMix = 1 - smooth(-0.25 + dn * 0.35, 0.45 + dn * 0.35, pd);
          if (pathMix > 0) c.lerp(tmp.copy(dirt).lerp(dirtD, vnoise(x * 3, z * 3) * 0.7), pathMix);
          const plotMix = 1 - smooth(-0.2, 0.35, this.plotDist(x, z));
          if (plotMix > 0) c.lerp(plot, plotMix * 0.4);
        }
        c.lerp(sand, smooth(0.9, 0.985, s));
        if (s > 1.02) c.lerp(wet, smooth(1.02, 1.1, s));
        cols.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const a = i * M + j, b = i * M + ((j + 1) % M), c2 = (i + 1) * M + j, d = (i + 1) * M + ((j + 1) % M);
      idx.push(a, b, c2, b, d, c2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx); g.computeVertexNormals();
    this.ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    this.ground.receiveShadow = true; this.scene.add(this.ground);
  }

  buildWater() {
    // shoreline radius lookup so the shader can draw foam rings that hug the island
    const n = 256, data = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) data[i * 4] = islandR((i / n) * PI * 2);
    const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType);
    tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true;
    const geo = new THREE.PlaneGeometry(700, 700, 200, 200); geo.rotateX(-PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uShore: { value: null }, sunDir: { value: SUN_DIR } }]),
      vertexShader: `uniform float uTime; varying vec3 vW; varying vec3 vN;
        #include <fog_pars_vertex>
        void main(){ vec4 wp = modelMatrix*vec4(position,1.);
          float a = wp.x*0.18 + uTime*1.1, b = wp.z*0.22 + uTime*0.9, c = (wp.x+wp.z)*0.45 + uTime*1.7;
          wp.y += sin(a)*0.12 + cos(b)*0.1 + sin(c)*0.04;
          vN = normalize(vec3(-(0.0216*cos(a) + 0.018*cos(c)), 1., 0.022*sin(b) - 0.018*cos(c)));
          vW = wp.xyz; vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uTime; uniform sampler2D uShore; uniform vec3 sunDir; varying vec3 vW; varying vec3 vN;
        #include <fog_pars_fragment>
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          float r = length(vW.xz); float th = atan(vW.z, vW.x); float R = texture2D(uShore, vec2(th/6.2831853, .5)).r;
          float d = r - R*1.035;
          vec3 deep = vec3(0.02,0.25,0.52), mid = vec3(0.06,0.5,0.72), shallow = vec3(0.3,0.82,0.82);
          vec3 col = mix(shallow, mid, smoothstep(0., 8., d)); col = mix(col, deep, smoothstep(8., 45., d));
          float nn = n2(vW.xz*0.35 + uTime*0.15) * 0.6 + n2(vW.xz*1.1 - uTime*0.25)*0.4;
          float ring = sin(d*2.2 - uTime*1.8 + nn*2.)*.5+.5;
          float foam = smoothstep(0.8, 1.0, ring) * (1. - smoothstep(0., 5., d)) * step(0., d) * 0.8;
          foam += 1. - smoothstep(0., 0.7 + nn*0.9, d);
          foam += smoothstep(0.8, 0.93, nn) * 0.2 * smoothstep(0., 10., d);
          vec3 V = normalize(cameraPosition - vW); vec3 H = normalize(V + sunDir);
          float spec = pow(max(dot(normalize(vN), H), 0.), 220.) * 1.6;
          float fres = pow(1. - max(dot(V, vec3(0,1,0)), 0.), 3.);
          col = mix(col, vec3(0.7,0.88,1.), fres*0.4);
          col = mix(col, vec3(1.), clamp(foam, 0., 1.)*0.9) + spec;
          float alpha = mix(0.6, 0.97, smoothstep(0., 5., d));
          gl_FragColor = vec4(col, max(alpha, clamp(foam,0.,1.)));
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    mat.uniforms.uShore.value = tex;
    this.water = new THREE.Mesh(geo, mat); this.water.position.y = WATER_Y; this.water.renderOrder = 1; this.scene.add(this.water);
  }

  buildGrass() {
    const blade = new THREE.BufferGeometry(), pos = [], col = [], nor = [];
    const dark = new THREE.Color('#4f9a3c'), light = new THREE.Color('#c6f08a');
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * PI + rr(-0.3, 0.3), w = 0.065, h = rr(0.3, 0.55), lean = rr(-0.1, 0.1);
      const ox = Math.cos(a + 1.3) * 0.08, oz = Math.sin(a + 1.3) * 0.08;
      const cx = Math.cos(a) * w, cz = Math.sin(a) * w;
      pos.push(ox - cx, 0, oz - cz, ox + cx, 0, oz + cz, ox + lean, h, oz + lean);
      col.push(dark.r, dark.g, dark.b, dark.r, dark.g, dark.b, light.r, light.g, light.b);
      for (let i = 0; i < 3; i++) nor.push(0, 1, 0);
    }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    blade.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.grassUniform = { value: 0 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.grassUniform;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ip = instanceMatrix * vec4(0.,0.,0.,1.);
        float sway = sin(uTime*1.8 + ip.x*0.35 + ip.z*0.25) * 0.5 + sin(uTime*3.1 + ip.x*1.3) * 0.2;
        transformed.x += sway * position.y * 0.35; transformed.z += sway * position.y * 0.18;`);
    };
    const max = 18000, im = new THREE.InstancedMesh(blade, mat, max);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), tint = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    let n = 0, tries = 0;
    while (n < max && tries < max * 6) {
      tries++;
      const th = rng() * PI * 2, rf = Math.sqrt(rng()) * 0.92, R = islandR(th) * rf;
      const x = Math.cos(th) * R, z = Math.sin(th) * R;
      if (this.blocked(x, z, -0.2)) continue;
      if (fbm(x * 0.15, z * 0.15, 2) < 0.4 && rng() < 0.75) continue;
      q.setFromAxisAngle(up, rng() * PI * 2);
      const sc = rr(0.55, 1.05); s.set(sc, sc * rr(0.7, 1.1), sc);
      p.set(x, 0.02, z); m.compose(p, q, s); im.setMatrixAt(n, m);
      tint.setHSL(0.26 + rr(-0.03, 0.03), 0.5, rr(0.8, 1.05)); im.setColorAt(n, tint); n++;
    }
    im.count = n; this.grassMax = n; im.receiveShadow = true; im.frustumCulled = false;
    this.grass = im; this.scene.add(im);
  }

  addCollider(c) { this.colliders.push(c); }

  buildDecor() {
    const reserved = this.layout.reserved;
    const place = (minR, maxR, pad, fn, count) => {
      let made = 0, tries = 0;
      while (made < count && tries < count * 40) {
        tries++;
        const th = rng() * PI * 2, R = islandR(th), r = rr(minR, Math.min(maxR, R * 0.9));
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        if (this.blocked(x, z, pad)) continue;
        if (reserved.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + pad)) continue;
        fn(x, z); made++;
      }
    };
    place(21, 40, 1.4, (x, z) => {
      const r = rng(), kind = r < 0.45 ? 'round' : r < 0.8 ? 'pine' : 'birch';
      const t = makeTree(kind, rr(0.85, 1.35)); t.position.set(x, 0, z); t.rotation.y = rng() * PI * 2; this.scene.add(t);
      t.userData.phase = rng() * 10; this.swayers.push(t);
      reserved.push({ x, z, r: 1.3 }); this.addCollider({ type: 'circle', x, z, r: 0.45 * t.scale.x });
    }, 95);
    place(12, 38, 0.9, (x, z) => { const b = makeBush(rr(0.7, 1.2)); b.position.set(x, 0, z); b.rotation.y = rng() * 6; this.scene.add(b); reserved.push({ x, z, r: 0.8 }); }, 40);
    place(16, 40, 0.8, (x, z) => { const r = makeRock(rr(0.5, 1.4)); r.position.set(x, 0, z); r.rotation.y = rng() * 6; this.scene.add(r); if (r.scale.x > 0.9) this.addCollider({ type: 'circle', x, z, r: 0.5 * r.scale.x }); }, 26);
    for (let i = 0; i < 46; i++) { const th = rng() * PI * 2, R = islandR(th) * rr(1.0, 1.08); const r = makeRock(rr(0.6, 1.8)); r.position.set(Math.cos(th) * R, -0.6, Math.sin(th) * R); this.scene.add(r); }
    // flowers: instanced with per-instance petal colour
    const max = 1500;
    const fm = new THREE.InstancedMesh(makeFlowerGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), max);
    const palette = ['#ff6b8b', '#ffd23f', '#ffffff', '#b38cff', '#ff9e4a', '#7fd3ff'].map((c) => new THREE.Color(c));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (let k = 0; k < 80 && n < max; k++) {
      const th = rng() * PI * 2, R = islandR(th) * rr(0.2, 0.88), cx = Math.cos(th) * R, cz = Math.sin(th) * R;
      const color = palette[Math.floor(rng() * palette.length)];
      for (let i = 0; i < 20 && n < max; i++) {
        const x = cx + rr(-1.8, 1.8), z = cz + rr(-1.8, 1.8);
        if (this.blocked(x, z, 0)) continue;
        q.setFromAxisAngle(up, rng() * 6); const sc = rr(0.8, 1.4); s.set(sc, sc, sc); p.set(x, 0, z);
        m.compose(p, q, s); fm.setMatrixAt(n, m); fm.setColorAt(n, color); n++;
      }
    }
    fm.count = n; fm.receiveShadow = true; this.scene.add(fm);
  }

  buildClouds() {
    this.clouds = [];
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#dbeeff', emissiveIntensity: 0.45, flatShading: true, fog: false });
    for (let i = 0; i < 18; i++) {
      const parts = [], n = 4 + Math.floor(rng() * 4);
      for (let k = 0; k < n; k++) parts.push(part(G.ico(rr(2, 4), 1), '#ffffff', [k * 2.4 - n * 1.2 + rr(-0.5, 0.5), rr(-0.5, 1.2), rr(-1.5, 1.5)], 0, [1, 0.72, 1]));
      const c = new THREE.Mesh(merge(parts), mat);
      const a = rng() * PI * 2, r = rr(45, 170); c.position.set(Math.cos(a) * r, rr(30, 48), Math.sin(a) * r);
      c.userData.speed = rr(0.6, 1.4); this.scene.add(c); this.clouds.push(c);
    }
  }

  buildCritters() {
    this.butterflies = [];
    const cols = ['#ff7eb6', '#ffd23f', '#8fd3ff', '#ffffff', '#ff9e4a'];
    const wg = new THREE.CircleGeometry(0.16, 8), bodyMat = new THREE.MeshStandardMaterial({ color: '#333' });
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide, roughness: 0.6 });
      const l = new THREE.Mesh(wg, mat); l.position.x = -0.14; l.rotation.x = -PI / 2; const lp = new THREE.Group(); lp.add(l);
      const r = new THREE.Mesh(wg, mat); r.position.x = 0.14; r.rotation.x = -PI / 2; const rp = new THREE.Group(); rp.add(r);
      const body = new THREE.Mesh(G.cap(0.025, 0.15, 4), bodyMat); body.rotation.x = PI / 2;
      g.add(lp, rp, body);
      const th = rng() * PI * 2, R = islandR(th) * rr(0.3, 0.85);
      g.userData = { home: new THREE.Vector3(Math.cos(th) * R, 0, Math.sin(th) * R), lp, rp, ph: rng() * 10, sp: rr(0.4, 0.8) };
      this.scene.add(g); this.butterflies.push(g);
    }
    this.birds = [];
    const bmat = new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide }), bwg = new THREE.PlaneGeometry(0.9, 0.3);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const l = new THREE.Mesh(bwg, bmat); l.position.x = -0.45; l.rotation.x = -PI / 2; const lp = new THREE.Group(); lp.add(l);
      const r = new THREE.Mesh(bwg, bmat); r.position.x = 0.45; r.rotation.x = -PI / 2; const rp = new THREE.Group(); rp.add(r);
      const body = new THREE.Mesh(G.cap(0.1, 0.4, 6), bmat); body.rotation.x = PI / 2;
      g.add(lp, rp, body);
      g.userData = { lp, rp, r: rr(30, 50), a: rng() * 6, y: rr(14, 22), sp: rr(0.12, 0.2) * (rng() < 0.5 ? 1 : -1), ph: rng() * 6 };
      this.scene.add(g); this.birds.push(g);
    }
  }

  update(dt, t) {
    this.grassUniform.value = t;
    this.water.material.uniforms.uTime.value = t;
    for (const s of this.swayers) { s.rotation.z = Math.sin(t * 1.3 + s.userData.phase) * 0.018; s.rotation.x = Math.cos(t * 1.1 + s.userData.phase) * 0.012; }
    for (const c of this.clouds) { c.position.x += c.userData.speed * dt; if (c.position.x > 190) c.position.x = -190; }
    for (const b of this.butterflies) {
      const u = b.userData; u.ph += dt * u.sp;
      const x = u.home.x + Math.sin(u.ph * 1.3) * 3 + Math.sin(u.ph * 3.1) * 0.6, z = u.home.z + Math.cos(u.ph * 0.9) * 3, y = 0.8 + Math.sin(u.ph * 4) * 0.35;
      const dx = x - b.position.x, dz = z - b.position.z; b.position.set(x, y, z); if (dx || dz) b.rotation.y = Math.atan2(dx, dz);
      const f = Math.sin(t * 22 + u.ph * 9) * 1.1; u.lp.rotation.z = f; u.rp.rotation.z = -f;
    }
    for (const b of this.birds) {
      const u = b.userData; u.a += u.sp * dt;
      b.position.set(Math.cos(u.a) * u.r, u.y + Math.sin(t + u.ph) * 1.5, Math.sin(u.a) * u.r);
      b.rotation.y = -u.a + (u.sp > 0 ? PI : 0);
      const f = Math.sin(t * 6 + u.ph) * 0.5; u.lp.rotation.z = f; u.rp.rotation.z = -f;
    }
  }
}
