import * as THREE from 'three';
import { World, SUN_DIR } from './world.js';
import { makeFarmer, animateFarmer, makeAnimal, animateAnimal, makeItem, makeCoin, ITEMS, MAT, merge } from './models.js';
import * as B from './buildings.js';
import { FX } from './fx.js';
import { initAudio, sfx, setSfx, setMusic, audio } from './audio.js';
import { clamp, damp, fmt, islandR, easeOutBack, easeOutElastic, rr } from './util.js';

const PI = Math.PI;
const $ = (s) => document.querySelector(s);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SAVE_KEY = 'poultry-farm-reimagined-v1';

/* ------------------------------------------------------------------ content */
const RING = 16;
const STATIONS = [
  { id: 'chicken', kind: 'pen', name: 'Chicken Coop', icon: '🐔', cost: 10, ang: 247.5, animal: 'chicken', item: 'egg', count: 3, interval: 4.2, w: 8, d: 7, add: 'Hen', voice: 'cluck' },
  { id: 'wheat', kind: 'field', name: 'Wheat Field', icon: '🌾', cost: 60, ang: 292.5, item: 'wheat', w: 8, d: 7, grow: 8 },
  { id: 'duck', kind: 'pen', name: 'Duck Pond', icon: '🦆', cost: 180, ang: 337.5, animal: 'duck', item: 'duckegg', count: 3, interval: 5, w: 8, d: 7, add: 'Duck', voice: 'quack' },
  { id: 'orchard', kind: 'orchard', name: 'Apple Orchard', icon: '🍎', cost: 450, ang: 22.5, item: 'apple', w: 8, d: 7, grow: 2.6 },
  { id: 'sheep', kind: 'pen', name: 'Sheep Meadow', icon: '🐑', cost: 1000, ang: 67.5, animal: 'sheep', item: 'wool', count: 2, interval: 5.5, w: 8, d: 7, add: 'Sheep', voice: 'baa' },
  { id: 'pig', kind: 'pen', name: 'Pig Sty', icon: '🐷', cost: 2200, ang: 112.5, animal: 'pig', item: 'truffle', count: 2, interval: 6, w: 8, d: 7, add: 'Pig', voice: 'oink' },
  { id: 'cow', kind: 'pen', name: 'Dairy Barn', icon: '🐄', cost: 4500, ang: 157.5, animal: 'cow', item: 'milk', count: 2, interval: 7, w: 9, d: 8, add: 'Cow', voice: 'moo' },
  { id: 'apiary', kind: 'pen', name: 'Bee Garden', icon: '🐝', cost: 8000, ang: 202.5, animal: 'hive', item: 'honey', count: 2, interval: 8, w: 8, d: 7, add: 'Hive', voice: 'buzz' },
];
const MAX_EXTRA = 3, TRAY_CAP = 16;
const BASKET_COST = [40, 120, 320, 800, 2000, 5000];
const SHOES_COST = [70, 220, 600, 1600, 4200];
const HELPER_COST = [400, 2500];
for (const s of STATIONS) {
  const a = (s.ang * PI) / 180; s.x = Math.sin(a) * RING; s.z = -Math.cos(a) * RING; s.ry = Math.atan2(-s.x, -s.z);
}
const toWorld = (s, lx, lz) => V3(s.x + lx * Math.cos(s.ry) + lz * Math.sin(s.ry), 0, s.z - lx * Math.sin(s.ry) + lz * Math.cos(s.ry));

const MARKET = { x: 0, z: -1.5 }, SELL = V3(0, 0, 1.15);
const NAV = [V3(-3.9, 0, 0.9), V3(3.9, 0, 0.9), V3(-3.8, 0, -4.1), V3(3.8, 0, -4.1)];
const SHED = { x: -6.3, z: -4.4, ry: 0.4 }, HUT = { x: 6.3, z: -4.4, ry: -0.4 };
const FARMHOUSE = { x: -3, z: -27 }, WINDMILL = { x: -15, z: -24 };

function buildLayout() {
  const paths = [], plots = [], reserved = [];
  for (const s of STATIONS) {
    const t = toWorld(s, 0, s.d / 2 + 1.25);
    paths.push([[0, 0], [t.x, t.z]]);
    plots.push({ x: s.x, z: s.z, ry: s.ry, hw: s.w / 2 + 0.2, hd: s.d / 2 + 0.2 });
    if (s.kind === 'pen') { const u = toWorld(s, 3.45, s.d / 2 + 1.25); plots.push({ x: u.x, z: u.z, ry: s.ry, hw: 1.1, hd: 1.1 }); }
  }
  for (const dx of [-1.15, 1.25]) plots.push({ x: SHED.x + Math.cos(SHED.ry) * dx + Math.sin(SHED.ry) * 3.1, z: SHED.z - Math.sin(SHED.ry) * dx + Math.cos(SHED.ry) * 3.1, ry: 0, hw: 1.1, hd: 1.1 });
  plots.push({ x: HUT.x + Math.sin(HUT.ry) * 3.1, z: HUT.z + Math.cos(HUT.ry) * 3.1, ry: 0, hw: 1.1, hd: 1.1 });
  paths.push([[0, -6], [FARMHOUSE.x, FARMHOUSE.z + 3]], [[FARMHOUSE.x, FARMHOUSE.z + 3], [WINDMILL.x + 1, WINDMILL.z + 1.5]]);
  const dockZ = islandR(PI / 2) * 0.96; paths.push([[0, 6], [0, dockZ]]);
  plots.push({ x: MARKET.x, z: MARKET.z, ry: 0, hw: 3.2, hd: 1.2 }, { x: SHED.x, z: SHED.z, ry: SHED.ry, hw: 1.4, hd: 1.2 }, { x: HUT.x, z: HUT.z, ry: HUT.ry, hw: 1.4, hd: 1.2 });
  reserved.push({ x: FARMHOUSE.x, z: FARMHOUSE.z, r: 5 }, { x: WINDMILL.x, z: WINDMILL.z, r: 3.5 }, { x: 0, z: dockZ, r: 4 });
  return { paths, plots, reserved, plaza: { x: 0, z: 0, r: 7.6 }, dockZ };
}

/* ------------------------------------------------------------------ game */
class Game {
  constructor() {
    this.state = 'title'; this.t = 0; this.coins = 0; this.quality = 'high';
    this.setupRenderer();
    this.layout = buildLayout();
    this.world = new World(this.scene, this.layout);
    this.colliders = this.world.colliders;
    this.fx = new FX(this.scene, this.camera, $('#fx'));
    this.buildStatic();
    this.createPlayer();
    this.createStations();
    this.createUpgrades();
    this.createGuide();
    this.helpers = [];
    this.setupInput();
    this.setupUI();
    this.load();
    this.refreshPads(true);
    this.updateHUD(true);
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
    setInterval(() => this.state === 'play' && this.save(), 4000);
    addEventListener('visibilitychange', () => document.hidden && this.save());
  }

  setupRenderer() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(innerWidth, innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    $('#app').appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.3, 900);
    this.camera.position.set(0, 30, 30);
    const hemi = new THREE.HemisphereLight('#cfe9ff', '#5d8a3e', 0.85); this.scene.add(hemi);
    const sun = this.sun = new THREE.DirectionalLight('#fff0d8', 2.9);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 120;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight('#bcd8ff', 0.45); fill.position.set(-20, 15, -10); this.scene.add(fill);
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); r.setSize(innerWidth, innerHeight); });
  }
  setQuality(q) {
    this.quality = q; const hi = q === 'high';
    this.renderer.setPixelRatio(hi ? Math.min(devicePixelRatio, 2) : 1);
    this.sun.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.world.grass.count = hi ? this.world.grassMax : Math.floor(this.world.grassMax * 0.35);
  }

  addBoxColliders(list, x, z, ry, owner) {
    const out = [];
    for (const c of list) {
      const w = { type: 'box', x: x + c.x * Math.cos(ry) + c.z * Math.sin(ry), z: z - c.x * Math.sin(ry) + c.z * Math.cos(ry), ry, hw: c.hw, hd: c.hd, owner };
      this.colliders.push(w); out.push(w);
    }
    return out;
  }

  buildStatic() {
    const S = this.scene;
    const m = B.makeMarket(); m.group.position.set(MARKET.x, 0, MARKET.z); S.add(m.group); this.addBoxColliders(m.colliders, MARKET.x, MARKET.z, 0);
    const shed = B.makeShed('UPGRADES', '#7fb7e0', '#3d6fb6'); shed.group.position.set(SHED.x, 0, SHED.z); shed.group.rotation.y = SHED.ry; S.add(shed.group); this.addBoxColliders(shed.colliders, SHED.x, SHED.z, SHED.ry);
    const hut = B.makeShed('HELPERS', '#f0c36a', '#c9643b'); hut.group.position.set(HUT.x, 0, HUT.z); hut.group.rotation.y = HUT.ry; S.add(hut.group); this.addBoxColliders(hut.colliders, HUT.x, HUT.z, HUT.ry);
    const fh = B.makeFarmhouse(); fh.group.position.set(FARMHOUSE.x, 0, FARMHOUSE.z); S.add(fh.group); this.addBoxColliders(fh.colliders, FARMHOUSE.x, FARMHOUSE.z, 0);
    this.chimney = fh.chimney.clone().add(V3(FARMHOUSE.x, 0, FARMHOUSE.z));
    const wm = B.makeWindmill(); wm.group.position.set(WINDMILL.x, 0, WINDMILL.z); wm.group.rotation.y = 0.5; S.add(wm.group); this.addBoxColliders(wm.colliders, WINDMILL.x, WINDMILL.z, 0.5); this.rotor = wm.rotor;
    for (const [x, z, ry] of [[-11.5, -22, 0.2], [-10.2, -21.2, 1.3], [1.5, -24.5, 0.6]]) { const b = makeHayAt(x, z, ry); S.add(b); this.colliders.push({ type: 'circle', x, z, r: 0.6 }); }
    const dock = B.makeDock(); dock.group.position.set(0, 0.12, this.layout.dockZ - 0.5); S.add(dock.group); this.boat = dock.boat;
    // sell zone decal
    this.sellZone = makeZoneDecal(); this.sellZone.position.copy(SELL); S.add(this.sellZone);
  }

  /* ---------------------------------------------------------------- player */
  createPlayer() {
    const f = makeFarmer(); this.scene.add(f.root);
    f.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.player = { f, pos: V3(0, 0, 4.2), vel: V3(), heading: PI, stack: [], inflight: 0, sway: [], cap: 8, speed: 6.4, r: 0.45 };
    // ring under player
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }));
    ring.rotation.x = -PI / 2; ring.position.y = 0.05; this.scene.add(ring); this.playerRing = ring;
    this.maxBubble = $('#maxBubble');
  }
  carrierCap(c) { return c.cap; }

  /* ---------------------------------------------------------------- stations */
  createStations() {
    this.stations = STATIONS.map((def, i) => ({ def, i, unlocked: false, extra: 0, tray: [], inflight: 0, producers: [], group: null, colliders: [], trayCenter: toWorld(def, 0, def.d / 2 + 1.25) }));
    this.pads = [];
    for (const st of this.stations) {
      const d = st.def;
      st.pad = this.addPad({
        id: 'st_' + d.id, icon: d.icon, title: d.name, cost: d.cost, pos: st.trayCenter.clone(),
        visible: () => !st.unlocked && (st.i === 0 || this.stations[st.i - 1].unlocked),
        onDone: () => { this.unlockStation(st, true); },
      });
      if (d.kind === 'pen') {
        st.upPad = this.addPad({
          id: 'up_' + d.id, icon: d.icon, title: '+1 ' + d.add, cost: this.extraCost(st), pos: toWorld(d, 3.45, d.d / 2 + 1.25), small: true,
          visible: () => st.unlocked && st.extra < MAX_EXTRA,
          onDone: () => { st.extra++; this.addProducer(st, true); sfx.upgrade(); st.upPad.reset(this.extraCost(st)); },
        });
      }
    }
  }
  extraCost(st) { return Math.round(Math.max(30, st.def.cost * 0.45) * (st.extra + 1) / 5) * 5; }

  unlockStation(st, animate) {
    st.unlocked = true;
    const d = st.def, g = new THREE.Group(); g.position.set(d.x, 0, d.z); g.rotation.y = d.ry; this.scene.add(g); st.group = g;
    if (d.kind === 'pen') {
      const pm = B.makePenModel(d.animal === 'hive' ? 'apiary' : d.animal, d.w, d.d); g.add(pm.group);
      st.bounds = pm.bounds; st.pond = pm.pond; st.trayLocal = pm.trayLocal;
      st.colliders = this.addBoxColliders(pm.colliders, d.x, d.z, d.ry, st);
      const n = d.count + st.extra; for (let i = 0; i < n; i++) this.addProducer(st, animate, i);
    } else if (d.kind === 'field') {
      g.add(B.makeFieldBorder(d.w, d.d));
      const sc = B.makeScarecrow(); sc.position.set(d.w / 2 - 0.5, 0, -d.d / 2 + 0.5); g.add(sc);
      st.tiles = []; const geo = B.wheatGeo();
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, color: '#7fc94f' });
        const m = new THREE.Mesh(geo, mat); m.castShadow = true; const lx = (c - 1.5) * 1.8, lz = (r - 1) * 1.9 + 0.2;
        m.position.set(lx, 0.08, lz); m.rotation.y = rr(0, 6); g.add(m);
        st.tiles.push({ m, g: rr(0.4, 1), world: toWorld(d, lx, lz), ph: rr(0, 6) });
      }
    } else if (d.kind === 'orchard') {
      st.trees = [];
      for (const [lx, lz] of [[-2.3, -1.7], [2.3, -1.7], [0, 0.1], [-2.3, 1.9], [2.3, 1.9]]) {
        const t = B.makeOrchardTree(); t.group.position.set(lx, 0, lz); t.group.rotation.y = rr(0, 6); g.add(t.group);
        const w = toWorld(d, lx, lz); this.colliders.push({ type: 'circle', x: w.x, z: w.z, r: 0.5 });
        st.trees.push({ ...t, world: w, apples: t.slots.map(() => null), growT: rr(0, 2), shake: 0 });
      }
      const fenceG = new THREE.Mesh(merge(B.fenceParts(d.w, d.d, 2.4, '#e8e0cf', '#f6f1e6').map((p) => { p.scale(1, 0.55, 1); return p; })), MAT.flat);
      fenceG.castShadow = true; g.add(fenceG);
      const hw = d.w / 2, hd = d.d / 2, side = (hw - 1.2) / 2;
      st.colliders = this.addBoxColliders([{ x: 0, z: -hd, hw, hd: 0.12 }, { x: -hw, z: 0, hw: 0.12, hd }, { x: hw, z: 0, hw: 0.12, hd }, { x: -1.2 - side, z: hd, hw: side, hd: 0.12 }, { x: 1.2 + side, z: hd, hw: side, hd: 0.12 }], d.x, d.z, d.ry, st);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    if (animate) {
      g.scale.setScalar(0.01); st.buildT = 0;
      this.fx.burst(st.trayCenter.clone().add(V3(0, 1, 0)), 70); this.fx.ring(V3(d.x, 0, d.z), '#f4e3c3', 28, 2);
      sfx.build(); this.toast(`${d.icon} ${d.name} unlocked!`);
      this.shake = 0.35;
      if (this.stations.every((s) => s.unlocked) && !this.won) setTimeout(() => this.win(), 1500);
    }
  }

  addProducer(st, animate, idx = st.producers.length) {
    const d = st.def;
    let p;
    if (d.animal === 'hive') {
      const hive = B.makeBeehive(); const n = st.producers.length;
      const lx = -2.5 + (n % 3) * 2.5, lz = -1.8 + Math.floor(n / 3) * 2.2;
      hive.position.set(lx, 0, lz); st.group.add(hive);
      const bees = []; for (let i = 0; i < 4; i++) { const b = B.makeBee(); st.group.add(b); bees.push({ b, ph: rr(0, 6), r: rr(0.6, 1.3), sp: rr(1.5, 3), h: rr(0.9, 1.8) }); }
      p = { root: hive, hive: true, bees, baseScale: 1 };
    } else {
      const a = makeAnimal(d.animal); a.baseScale = a.root.scale.x;
      a.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      const b = st.bounds; a.root.position.set(rr(b.x0, b.x1), 0, rr(b.z0, b.z1)); a.root.rotation.y = rr(0, 6);
      st.group.add(a.root); a.target = a.root.position.clone(); a.wait = rr(0, 2);
      p = a;
    }
    p.prodT = d.interval * rr(0.4, 1.1);
    st.producers.push(p);
    if (animate) { p.drop = 0; p.root.position.y = 6; this.fx.sparkle(st.group.localToWorld(p.root.position.clone().setY(1)), 14); }
  }

  traySlot(st, i) {
    const layer = Math.floor(i / 12), k = i % 12, col = k % 4, row = Math.floor(k / 4);
    const h = ITEMS[st.def.item].h * 0.9;
    return st.group.localToWorld(V3((col - 1.5) * 0.5, 0.15 + layer * h, st.trayLocal.z + (row - 1) * 0.44));
  }

  updateStations(dt) {
    const P = this.player;
    for (const st of this.stations) {
      if (!st.unlocked) continue;
      const d = st.def;
      if (st.buildT !== undefined) { st.buildT += dt / 0.9; st.group.scale.setScalar(Math.max(0.01, easeOutElastic(Math.min(st.buildT, 1)))); if (st.buildT >= 1) { st.group.scale.setScalar(1); delete st.buildT; } }
      if (d.kind === 'pen') this.updatePen(st, dt);
      else if (d.kind === 'field') this.updateField(st, dt);
      else if (d.kind === 'orchard') this.updateOrchard(st, dt);
    }
  }

  updatePen(st, dt) {
    const d = st.def, b = st.bounds, t = this.t, P = this.player;
    for (const a of st.producers) {
      if (a.drop !== undefined) { a.drop += dt; a.root.position.y = Math.max(0, 6 - a.drop * a.drop * 30); if (a.root.position.y <= 0) { delete a.drop; a.squash = -0.35; this.fx.dust(st.group.localToWorld(a.root.position.clone()), 6); } }
      if (a.hive) {
        const hp = a.root.position;
        for (const bee of a.bees) {
          bee.ph += dt * bee.sp; const x = hp.x + Math.cos(bee.ph) * bee.r, z = hp.z + Math.sin(bee.ph * 1.3) * bee.r, y = bee.h + Math.sin(bee.ph * 2.7) * 0.3;
          bee.b.lookAt(st.group.localToWorld(V3(x, y, z))); bee.b.position.set(x, y, z);
          const f = Math.sin(t * 60 + bee.ph) * 0.6; bee.b.userData.wings[0].rotation.z = f; bee.b.userData.wings[1].rotation.z = -f;
        }
        a.root.scale.setScalar(1 + (a.squash || 0)); if (a.squash) a.squash = Math.max(0, a.squash - dt * 1.5);
      } else if (a.drop === undefined) {
        const pos = a.root.position; let moving = false;
        if (a.wait > 0) a.wait -= dt;
        else {
          const dx = a.target.x - pos.x, dz = a.target.z - pos.z, dist = Math.hypot(dx, dz);
          if (dist < 0.1) { a.wait = rr(0.8, 3.5); a.target.set(rr(b.x0, b.x1), 0, rr(b.z0, b.z1)); }
          else {
            const want = Math.atan2(dx, dz); let diff = ((want - a.root.rotation.y + PI * 3) % (PI * 2)) - PI;
            a.root.rotation.y += diff * Math.min(1, dt * 6);
            if (Math.abs(diff) < 0.8) { const sp = a.speed * dt; pos.x += (dx / dist) * Math.min(sp, dist); pos.z += (dz / dist) * Math.min(sp, dist); moving = true; }
          }
        }
        if (st.pond && !st.pond.mud) {
          const inPond = Math.hypot(pos.x - st.pond.x, pos.z - st.pond.z) < st.pond.r - 0.2;
          pos.y = inPond ? -0.12 + Math.sin(t * 2 + a.phase) * 0.03 : 0; a.legs.forEach((l) => (l.visible = !inPond));
        }
        animateAnimal(a, moving, dt, t);
      }
      // production
      a.prodT -= dt;
      if (a.prodT <= 0 && a.drop === undefined) {
        if (st.tray.length + st.inflight < TRAY_CAP) {
          a.prodT = d.interval * rr(0.85, 1.15);
          const item = makeItem(d.item); const from = st.group.localToWorld(a.root.position.clone().setY(a.hive ? 1.3 : 0.7));
          const idx = st.tray.length + st.inflight; st.inflight++;
          a.squash = 0.3; a.flap = 0.4;
          this.fx.fly(item, from, this.traySlot(st, idx), { dur: 0.6, arc: 2.2, onDone: (o) => { st.inflight--; o.position.copy(this.traySlot(st, st.tray.length)); o.rotation.y = rr(-0.3, 0.3); st.tray.push(o); this.fx.sparkle(o.position, 4, '#ffffff', 1.5); } });
          if (P.pos.distanceTo(st.trayCenter) < 14 && Math.random() < 0.35) sfx[d.voice]();
        } else a.prodT = 0.5;
      }
    }
    // collect from tray
    const near = this.player.pos.distanceTo(st.trayCenter) < 1.75;
    if (near) this.collectFromTray(st, this.player, dt);
    // full tray indicator bob
    st.full = st.tray.length >= TRAY_CAP;
  }

  collectFromTray(st, c, dt) {
    c.pickT = (c.pickT || 0) - dt;
    while (c.pickT <= 0 && st.tray.length && c.stack.length + c.inflight < c.cap) {
      c.pickT += 0.07;
      const item = st.tray.pop(); this.toStack(c, item);
    }
    if (c === this.player && st.tray.length && c.stack.length + c.inflight >= c.cap) this.flagFull();
  }
  toStack(c, item, from = item.position.clone()) {
    const idx = c.stack.length + c.inflight; c.inflight++;
    this.fx.fly(item, from, () => this.stackPos(c, idx), { dur: 0.32, arc: 1.2, onDone: (o) => { c.inflight--; c.stack.push(o); c.sway.push(V3()); } });
    if (c === this.player) sfx.pick(1 + Math.min(c.stack.length, 30) * 0.03);
  }
  // Produce is carried in two side-by-side columns so big baskets stay readable.
  stackPos(c, idx) {
    const a = c.f.anchor.getWorldPosition(V3()), col = idx % 2, off = col ? 0.2 : -0.2;
    let h = 0; for (let i = col; i < idx; i += 2) h += i < c.stack.length ? ITEMS[c.stack[i].userData.type].h : 0.42;
    return a.set(a.x + Math.cos(c.heading) * off, a.y + h, a.z - Math.sin(c.heading) * off);
  }
  stackHeight(c) { const h = [0, 0]; c.stack.forEach((it, i) => (h[i % 2] += ITEMS[it.userData.type].h)); return Math.max(h[0], h[1]); }
  layoutStack(c, dt) {
    if (!c.stack.length) return;
    const a = c.f.anchor.getWorldPosition(V3()), h = [0, 0], rx = Math.cos(c.heading), rz = -Math.sin(c.heading);
    for (let i = 0; i < c.stack.length; i++) {
      const it = c.stack[i], s = c.sway[i], col = i % 2, off = col ? 0.2 : -0.2, k = i / 8, lam = 10 - Math.min(i, 12) * 0.5;
      s.x = damp(s.x, -c.vel.x * 0.035 * k, lam, dt); s.z = damp(s.z, -c.vel.z * 0.035 * k, lam, dt);
      it.position.set(a.x + rx * off + s.x, a.y + h[col], a.z + rz * off + s.z);
      it.rotation.set(s.z * 0.6, c.heading + i * 0.15, -s.x * 0.6);
      h[col] += ITEMS[it.userData.type].h;
    }
  }
  flagFull() {
    if (this.t - (this.lastFull || 0) > 1.4) { this.lastFull = this.t; sfx.full(); this.maxBubble.classList.remove('pop'); void this.maxBubble.offsetWidth; this.maxBubble.classList.add('pop'); }
  }

  updateField(st, dt) {
    const d = st.def, P = this.player;
    const green = new THREE.Color('#7fcf4f'), gold = new THREE.Color('#f4c44f');
    for (const tile of st.tiles) {
      if (tile.g < 1) tile.g = Math.min(1, tile.g + dt / d.grow);
      const g = tile.g, ripe = g >= 1;
      tile.m.scale.set(0.55 + 0.45 * g, 0.12 + 0.88 * g, 0.55 + 0.45 * g);
      tile.m.material.color.copy(green).lerp(gold, Math.pow(g, 3));
      tile.m.rotation.z = Math.sin(this.t * 2 + tile.ph) * 0.05 * g;
      if (ripe && tile.pop === undefined) tile.pop = 0;
      if (tile.pop !== undefined && tile.pop < 1) { tile.pop += dt * 3; tile.m.scale.y *= 1 + Math.sin(tile.pop * PI) * 0.2; }
      if (ripe && P.stack.length + P.inflight < P.cap && Math.hypot(P.pos.x - tile.world.x, P.pos.z - tile.world.z) < 1.05) {
        tile.g = 0; delete tile.pop;
        const item = makeItem('wheat'); this.toStack(P, item, tile.world.clone().setY(0.6));
        this.fx.dust(tile.world.clone(), 7, '#f4d675'); this.fx.sparkle(tile.world.clone().setY(0.8), 5, '#fff3a0', 2); sfx.rustle();
      } else if (ripe && P.stack.length + P.inflight >= P.cap && Math.hypot(P.pos.x - tile.world.x, P.pos.z - tile.world.z) < 1.05) this.flagFull();
    }
  }

  updateOrchard(st, dt) {
    const d = st.def, P = this.player;
    for (const tr of st.trees) {
      tr.growT += dt;
      if (tr.growT > d.grow) {
        tr.growT = 0; const i = tr.apples.findIndex((a) => !a);
        if (i >= 0) { const ap = makeItem('apple'); ap.position.copy(tr.slots[i]); ap.scale.setScalar(0.01); tr.group.add(ap); tr.apples[i] = { m: ap, g: 0 }; }
      }
      for (const a of tr.apples) if (a && a.g < 1) { a.g = Math.min(1, a.g + dt * 0.8); a.m.scale.setScalar(easeOutBack(a.g) * 0.9); }
      const near = Math.hypot(P.pos.x - tr.world.x, P.pos.z - tr.world.z) < 2.1;
      if (near) {
        tr.pickT = (tr.pickT || 0) - dt;
        const i = tr.apples.findIndex((a) => a && a.g >= 1);
        if (i >= 0 && tr.pickT <= 0) {
          if (P.stack.length + P.inflight < P.cap) {
            tr.pickT = 0.12; tr.shake = 0.5; const a = tr.apples[i]; tr.apples[i] = null;
            const wp = a.m.getWorldPosition(V3()); tr.group.remove(a.m); a.m.scale.setScalar(1); this.toStack(P, a.m, wp);
            if (Math.random() < 0.4) this.fx.puffs.spawn({ pos: wp.clone(), vel: V3(rr(-1, 1), -1, rr(-1, 1)), g: -6, drag: 1, life: 1.2, size: 0.4, color: '#5cbf4a', spin: V3(3, 3, 3) });
          } else this.flagFull();
        }
      }
      if (tr.shake > 0) { tr.shake -= dt; tr.crown.rotation.z = Math.sin(this.t * 40) * 0.05 * tr.shake * 2; tr.crown.rotation.x = Math.cos(this.t * 37) * 0.04 * tr.shake * 2; } else { tr.crown.rotation.z = Math.sin(this.t * 1.2 + tr.world.x) * 0.012; }
    }
  }

  /* ---------------------------------------------------------------- pads */
  addPad(o) {
    const pad = Object.assign({ paid: 0, stand: 0, payAcc: 0, coinT: 0, shown: false, appear: 0 }, o);
    pad.build = () => {
      if (pad.obj) this.scene.remove(pad.obj.group);
      pad.obj = B.makePad({ icon: pad.icon, title: pad.title, cost: pad.cost - pad.paid, color: pad.small ? '#4aa8ff' : '#ffb938' });
      pad.obj.group.position.copy(pad.pos); pad.obj.group.scale.setScalar(pad.small ? 0.8 : 1); pad.obj.group.visible = false;
      this.scene.add(pad.obj.group);
    };
    pad.reset = (cost, title) => { pad.cost = cost; pad.paid = 0; if (title) pad.title = title; pad.build(); pad.shown = false; };
    pad.build();
    this.pads.push(pad);
    return pad;
  }
  refreshPads(instant) {
    for (const p of this.pads) {
      const vis = p.visible();
      if (vis && !p.shown) { p.shown = true; p.appear = instant ? 1 : 0; p.obj.group.visible = true; if (!instant && this.state === 'play') this.fx.sparkle(p.pos.clone().setY(0.3), 12, '#fff3a0', 3); }
      if (!vis && p.shown) { p.shown = false; p.obj.group.visible = false; }
    }
  }
  updatePads(dt) {
    const P = this.player;
    for (const p of this.pads) {
      if (!p.shown) continue;
      const g = p.obj.group, s0 = p.small ? 0.8 : 1;
      if (p.appear < 1) { p.appear = Math.min(1, p.appear + dt * 2.5); }
      const remaining = p.cost - p.paid;
      const afford = this.coins >= remaining;
      const inside = Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z) < (p.small ? 1.0 : 1.25);
      const pulse = afford ? (Math.sin(this.t * 5) * 0.5 + 0.5) : 0;
      g.scale.setScalar(s0 * easeOutBack(p.appear) * (inside ? 1.06 : 1));
      if (inside && this.state === 'play') {
        p.stand += dt;
        if (p.stand > 0.25 && this.coins > 0 && remaining > 0) {
          const rate = Math.max(p.cost / 1.4, 20);
          p.payAcc += rate * dt;
          const amt = Math.min(Math.floor(p.payAcc), remaining, Math.floor(this.coins));
          if (amt > 0) { p.payAcc -= amt; p.paid += amt; this.coins -= amt; this.updateHUD(); }
          p.coinT -= dt;
          if (p.coinT <= 0) {
            p.coinT = 0.05; const c = makeCoin();
            this.fx.fly(c, P.pos.clone().setY(1.6), p.pos.clone().setY(0.2), { dur: 0.35, arc: 1.5, onDone: (o) => this.scene.remove(o) });
            sfx.pay();
          }
        }
        if (p.paid >= p.cost) {
          p.shown = false; g.visible = false; p.stand = 0;
          this.fx.sparkle(p.pos.clone().setY(0.4), 26, '#ffe27a', 5);
          p.onDone(); this.save(); this.refreshPads(); this.updateHUD();
          continue;
        }
      } else { p.stand = 0; p.payAcc = 0; }
      p.obj.draw(p.cost - p.paid, p.paid / p.cost, pulse);
      p.obj.plane.position.y = 0.06 + (afford ? Math.abs(Math.sin(this.t * 4)) * 0.0 : 0);
    }
  }

  /* ---------------------------------------------------------------- upgrades */
  createUpgrades() {
    this.basket = 0; this.shoes = 0; this.helperCount = 0;
    const shedFront = (dx) => V3(SHED.x + Math.cos(SHED.ry) * dx + Math.sin(SHED.ry) * 3.1, 0, SHED.z - Math.sin(SHED.ry) * dx + Math.cos(SHED.ry) * 3.1);
    this.basketPad = this.addPad({ id: 'basket', icon: '🧺', title: 'Bigger Basket', cost: BASKET_COST[0], pos: shedFront(-1.15), small: true,
      visible: () => this.stations[0].unlocked && this.basket < BASKET_COST.length,
      onDone: () => { this.basket++; this.applyUpgrades(); sfx.upgrade(); this.toast(`🧺 Basket holds ${this.player.cap}!`); if (this.basket < BASKET_COST.length) this.basketPad.reset(BASKET_COST[this.basket]); } });
    this.shoesPad = this.addPad({ id: 'shoes', icon: '👟', title: 'Speedy Boots', cost: SHOES_COST[0], pos: shedFront(1.25), small: true,
      visible: () => this.stations[0].unlocked && this.shoes < SHOES_COST.length,
      onDone: () => { this.shoes++; this.applyUpgrades(); sfx.upgrade(); this.toast('👟 Faster feet!'); if (this.shoes < SHOES_COST.length) this.shoesPad.reset(SHOES_COST[this.shoes]); } });
    const hp = V3(HUT.x + Math.sin(HUT.ry) * 3.1, 0, HUT.z + Math.cos(HUT.ry) * 3.1);
    this.helperPad = this.addPad({ id: 'helper', icon: '🧑‍🌾', title: 'Hire Helper', cost: HELPER_COST[0], pos: hp, small: true,
      visible: () => this.stations[2].unlocked && this.helperCount < HELPER_COST.length,
      onDone: () => { this.helperCount++; this.spawnHelper(true); sfx.upgrade(); this.toast('🧑‍🌾 A helper joined your farm!'); if (this.helperCount < HELPER_COST.length) this.helperPad.reset(HELPER_COST[this.helperCount]); } });
  }
  applyUpgrades() {
    this.player.cap = 8 + this.basket * 4;
    this.player.speed = 6.4 * (1 + this.shoes * 0.1);
    for (const h of this.helpers) h.cap = 6 + Math.floor(this.basket / 2) * 2;
  }

  spawnHelper(animate) {
    const colors = [{ shirt: '#4caf6a', pants: '#8a5a30', hat: '#ffb938', band: '#e8573f', cap: true, skin: '#e9b48a', hair: '#2b1d16' }, { shirt: '#9a6bd8', pants: '#3f72c0', hat: '#ff6b8b', band: '#ffffff', cap: true, skin: '#c98d62', hair: '#1d140f' }];
    const f = makeFarmer(colors[this.helpers.length % 2]);
    f.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(f.root);
    const h = { f, pos: V3(HUT.x + 1, 0, HUT.z + 2.4), vel: V3(), heading: 0, stack: [], inflight: 0, sway: [], cap: 6, speed: 4.6, r: 0.4, state: 'idle', wait: 0.5 };
    f.root.position.copy(h.pos);
    this.helpers.push(h); this.applyUpgrades();
    if (animate) { this.fx.burst(h.pos.clone().setY(1), 40); }
  }
  updateHelpers(dt) {
    for (const h of this.helpers) {
      let goal = null;
      if (h.state === 'idle') {
        h.wait -= dt;
        if (h.wait <= 0) {
          const taken = new Set(this.helpers.filter((o) => o !== h && o.target).map((o) => o.target));
          const cands = this.stations.filter((s) => s.unlocked && s.def.kind === 'pen' && s.tray.length >= 2 && !taken.has(s)).sort((a, b) => b.tray.length - a.tray.length);
          if (cands.length) { h.target = cands[0]; h.state = 'toTray'; } else h.wait = 0.8;
        }
      }
      if (h.state === 'toTray') {
        const tc = h.target.trayCenter; goal = this.routeVia(h.pos, tc);
        if (h.pos.distanceTo(tc) < 1.5) {
          this.collectFromTray(h.target, h, dt);
          if (h.stack.length + h.inflight >= h.cap || !h.target.tray.length) { if (h.stack.length + h.inflight > 0) { h.state = 'toMarket'; } else { h.state = 'idle'; h.target = null; } }
        }
      }
      if (h.state === 'toMarket') {
        h.target = null;
        const sp = SELL.clone().add(V3(h === this.helpers[0] ? -1.2 : 1.2, 0, 0.3)); goal = this.routeVia(h.pos, sp);
        if (h.pos.distanceTo(sp) < 0.9 && !h.inflight) {
          this.sellFrom(h, dt);
          if (!h.stack.length) { h.state = 'idle'; h.wait = 0.4; }
        }
      }
      this.moveCarrier(h, goal, dt, h.speed);
    }
  }
  // tiny waypoint graph around the market stall (the only obstacle inside the plaza)
  routeVia(from, to) {
    const blocked = (a, b) => {
      const n = Math.ceil(a.distanceTo(b) / 0.3);
      for (let i = 1; i < n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; if (Math.abs(x - MARKET.x) < 3.3 && Math.abs(z - MARKET.z) < 1.4) return true; }
      return false;
    };
    if (!blocked(from, to)) return to;
    const nodes = NAV.filter((n) => n.distanceTo(from) > 0.6);
    let best = to, bc = 1e9;
    for (const n of nodes) {
      if (blocked(from, n)) continue;
      let c = from.distanceTo(n);
      if (blocked(n, to)) { let m2 = 1e9; for (const m of NAV) if (m !== n && !blocked(n, m) && !blocked(m, to)) m2 = Math.min(m2, n.distanceTo(m) + m.distanceTo(to)); c += m2; } else c += n.distanceTo(to);
      if (c < bc) { bc = c; best = n; }
    }
    return best;
  }

  moveCarrier(c, goal, dt, speed, input) {
    let dx = 0, dz = 0;
    if (input) { dx = input.x; dz = input.z; }
    else if (goal) { const ex = goal.x - c.pos.x, ez = goal.z - c.pos.z, d = Math.hypot(ex, ez); if (d > 0.35) { dx = ex / d; dz = ez / d; } }
    const tv = V3(dx * speed, 0, dz * speed);
    c.vel.x = damp(c.vel.x, tv.x, 12, dt); c.vel.z = damp(c.vel.z, tv.z, 12, dt);
    c.pos.addScaledVector(c.vel, dt);
    this.collide(c.pos, c.r);
    const sp = Math.hypot(c.vel.x, c.vel.z);
    if (sp > 0.3) { const want = Math.atan2(c.vel.x, c.vel.z); const diff = ((want - c.heading + PI * 3) % (PI * 2)) - PI; c.heading += diff * Math.min(1, dt * 14); }
    c.f.root.position.copy(c.pos); c.f.root.rotation.y = c.heading;
    animateFarmer(c.f, clamp(sp / 6.4, 0, 1.2), dt, this.t, c.stack.length > 0);
    c.stepT = (c.stepT || 0) - dt * sp;
    if (c.stepT <= 0 && sp > 2) { c.stepT = 1.3; this.fx.dust(c.pos.clone(), 2, '#eadbb8', 0.6); }
    this.layoutStack(c, dt);
    return sp;
  }

  collide(pos, r) {
    for (let it = 0; it < 2; it++) for (const c of this.colliders) {
      if (c.type === 'circle') {
        const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
        if (d < m && d > 1e-5) { pos.x = c.x + (dx / d) * m; pos.z = c.z + (dz / d) * m; }
      } else {
        const cs = Math.cos(c.ry), sn = Math.sin(c.ry), dx = pos.x - c.x, dz = pos.z - c.z;
        let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) > c.hw + r || Math.abs(lz) > c.hd + r) continue;
        const qx = clamp(lx, -c.hw, c.hw), qz = clamp(lz, -c.hd, c.hd), ox = lx - qx, oz = lz - qz, d = Math.hypot(ox, oz);
        if (d >= r) continue;
        if (d > 1e-5) { lx = qx + (ox / d) * r; lz = qz + (oz / d) * r; }
        else { const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz); if (px < pz) lx = Math.sign(lx || 1) * (c.hw + r); else lz = Math.sign(lz || 1) * (c.hd + r); }
        pos.x = c.x + lx * cs + lz * sn; pos.z = c.z - lx * sn + lz * cs;
      }
    }
    const th = Math.atan2(pos.z, pos.x), R = islandR(th) * 0.92, d = Math.hypot(pos.x, pos.z);
    if (d > R) { pos.x *= R / d; pos.z *= R / d; }
  }

  /* ---------------------------------------------------------------- selling */
  sellFrom(c, dt) {
    c.sellT = (c.sellT || 0) - dt;
    while (c.sellT <= 0 && c.stack.length) {
      c.sellT += 0.055;
      const item = c.stack.pop(); c.sway.pop();
      const v = ITEMS[item.userData.type].value;
      this.fx.fly(item, item.position.clone(), V3(MARKET.x + rr(-1.2, 1.2), 1.3, MARKET.z + rr(-0.2, 0.3)), { dur: 0.35, arc: 1.3, scaleTo: 0.5, onDone: (o) => {
        this.scene.remove(o);
        this.coins += v; this.earned = (this.earned || 0) + v;
        this.fx.text(o.position.clone().add(V3(0, 0.6, 0)), '+' + v, 'gold');
        this.fx.sparkle(o.position, 5, '#ffe27a', 2);
        sfx.coin(); this.coinFly(o.position); this.updateHUD();
      } });
    }
  }
  coinFly(pos) {
    if ((this.coinFlies || 0) > 14) return;
    const v = pos.clone().project(this.camera);
    const el = document.createElement('div'); el.className = 'coinfly';
    el.style.left = (v.x * 0.5 + 0.5) * innerWidth + 'px'; el.style.top = (-v.y * 0.5 + 0.5) * innerHeight + 'px';
    document.body.appendChild(el); this.coinFlies = (this.coinFlies || 0) + 1;
    const target = $('#coinIcon').getBoundingClientRect();
    requestAnimationFrame(() => { el.style.left = target.left + target.width / 2 + 'px'; el.style.top = target.top + target.height / 2 + 'px'; el.style.transform = 'translate(-50%,-50%) scale(.6)'; });
    setTimeout(() => { el.remove(); this.coinFlies--; const c = $('#coins'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }, 620);
  }

  /* ---------------------------------------------------------------- guide */
  createGuide() {
    const mat = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ff9f1a', emissiveIntensity: 0.6, roughness: 0.4 });
    const arrow = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 4), mat); cone.rotation.x = PI; cone.position.y = 0.35;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.6, 0.28), mat); shaft.position.y = 0.95;
    arrow.add(cone, shaft); arrow.traverse((o) => (o.castShadow = true)); this.scene.add(arrow); this.arrow = arrow;
    const sh = new THREE.Shape(); sh.moveTo(0, 0.55); sh.lineTo(0.38, 0.05); sh.lineTo(0.14, 0.05); sh.lineTo(0.14, -0.4); sh.lineTo(-0.14, -0.4); sh.lineTo(-0.14, 0.05); sh.lineTo(-0.38, 0.05); sh.closePath();
    const ga = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }));
    ga.rotation.x = -PI / 2; const gg = new THREE.Group(); gg.add(ga); this.scene.add(gg); this.groundArrow = gg;
  }
  guideTarget() {
    const P = this.player, free = P.cap - P.stack.length - P.inflight;
    if (free <= 0) return SELL;
    let best = null, bd = 1e9;
    for (const p of this.pads) if (p.shown && this.coins >= p.cost - p.paid) { const d = p.pos.distanceTo(P.pos) + (p.small ? 6 : 0); if (d < bd) { bd = d; best = p.pos; } }
    if (best) return best;
    for (const s of this.stations) {
      if (!s.unlocked) continue;
      let ready = 0;
      if (s.def.kind === 'pen') ready = s.tray.length >= 3 ? s.tray.length : 0;
      else if (s.def.kind === 'field') ready = s.tiles.filter((t) => t.g >= 1).length >= 4 ? 4 : 0;
      else ready = s.trees.reduce((n, t) => n + t.apples.filter((a) => a && a.g >= 1).length, 0) >= 4 ? 4 : 0;
      if (ready) { const d = s.trayCenter.distanceTo(P.pos) - ready * 0.4; if (d < bd) { bd = d; best = s.def.kind === 'pen' ? s.trayCenter : V3(s.def.x, 0, s.def.z).lerp(s.trayCenter, 0.35); } }
    }
    if (P.stack.length >= Math.max(3, P.cap * 0.5) || (!best && P.stack.length)) return SELL;
    return best;
  }
  updateGuide(dt) {
    const tgt = this.state === 'play' ? this.guideTarget() : null, P = this.player;
    const show = !!tgt && tgt.distanceTo(P.pos) > 1.6;
    this.arrow.visible = show;
    if (show) { this.arrow.position.set(tgt.x, 2.3 + Math.abs(Math.sin(this.t * 3.5)) * 0.6, tgt.z); this.arrow.rotation.y += dt * 2.5; }
    const far = !!tgt && tgt.distanceTo(P.pos) > 5;
    this.groundArrow.visible = far;
    if (far) { const a = Math.atan2(tgt.x - P.pos.x, tgt.z - P.pos.z); this.groundArrow.position.set(P.pos.x + Math.sin(a) * 1.5, 0.07, P.pos.z + Math.cos(a) * 1.5); this.groundArrow.rotation.y = a + PI; this.groundArrow.children[0].rotation.z = 0; this.groundArrow.children[0].material.opacity = 0.55 + Math.sin(this.t * 6) * 0.3; }
  }

  /* ---------------------------------------------------------------- input */
  setupInput() {
    this.keys = new Set();
    addEventListener('keydown', (e) => { this.keys.add(e.code); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    const cv = this.renderer.domElement, joy = $('#joy'), knob = $('#knob');
    this.joy = { active: false, x: 0, z: 0 };
    let id = null, ox = 0, oy = 0;
    cv.addEventListener('pointerdown', (e) => {
      if (this.state !== 'play') return; id = e.pointerId; ox = e.clientX; oy = e.clientY; this.joy.active = true;
      joy.style.left = ox + 'px'; joy.style.top = oy + 'px'; joy.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
      cv.setPointerCapture(id);
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy), max = 56;
      if (d > max) { dx *= max / d; dy *= max / d; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.joy.x = d > 4 ? dx / max : 0; this.joy.z = d > 4 ? dy / max : 0;
    });
    const end = (e) => { if (e.pointerId !== id) return; id = null; this.joy.active = false; this.joy.x = this.joy.z = 0; joy.classList.remove('on'); };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    this.zoom = 1;
    cv.addEventListener('wheel', (e) => { this.zoom = clamp(this.zoom + e.deltaY * 0.0012, 0.7, 1.45); }, { passive: true });
  }
  inputVector() {
    let x = 0, z = 0; const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) z -= 1; if (k.has('KeyS') || k.has('ArrowDown')) z += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1; if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (this.joy.active) { x += this.joy.x; z += this.joy.z; }
    const d = Math.hypot(x, z); if (d > 1) { x /= d; z /= d; }
    return { x, z };
  }

  /* ---------------------------------------------------------------- UI */
  setupUI() {
    $('#playBtn').addEventListener('click', () => this.start());
    $('#btnSfx').addEventListener('click', () => { setSfx(!audio.sfx); sfx.click(); this.syncButtons(); this.save(); });
    $('#btnMusic').addEventListener('click', () => { initAudio(); setMusic(!audio.music); sfx.click(); this.syncButtons(); this.save(); });
    $('#btnQuality').addEventListener('click', () => { this.setQuality(this.quality === 'high' ? 'low' : 'high'); sfx.click(); this.syncButtons(); this.save(); });
    $('#btnReset').addEventListener('click', () => { if (confirm('Start a brand-new farm? Your progress will be erased.')) { localStorage.removeItem(SAVE_KEY); this.noSave = true; location.reload(); } });
    $('#winBtn').addEventListener('click', () => { $('#win').classList.remove('show'); sfx.click(); });
  }
  syncButtons() {
    $('#btnSfx').classList.toggle('off', !audio.sfx); $('#btnMusic').classList.toggle('off', !audio.music);
    $('#btnQuality').textContent = this.quality === 'high' ? 'HD' : 'SD';
  }
  start() {
    initAudio(); sfx.click();
    $('#title').classList.add('hide'); $('#hud').classList.add('show');
    this.state = 'play'; this.refreshPads();
    if (!this.toldIntro) { this.toldIntro = true; setTimeout(() => this.toast(this.stations[0].unlocked ? 'Welcome back, farmer! 🌻' : 'Step on the glowing pad to build your first coop!'), 600); }
  }
  toast(msg) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; $('#toasts').appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600); setTimeout(() => el.remove(), 3100);
  }
  updateHUD(force) {
    const c = Math.floor(this.coins);
    if (force || c !== this._c) { this._c = c; $('#coins').textContent = fmt(c); }
    const P = this.player, n = P.stack.length;
    const key = n + '/' + P.cap;
    if (force || key !== this._s) { this._s = key; $('#stackTxt').textContent = key; $('#stackPill').classList.toggle('full', n >= P.cap); }
    const next = this.stations.find((s) => !s.unlocked);
    const goal = $('#goal');
    if (next) {
      const rem = next.def.cost - next.pad.paid;
      const k = next.def.id + '|' + c + '|' + rem;
      if (force || k !== this._g) {
        this._g = k;
        $('#goalIcon').textContent = next.def.icon; $('#goalName').textContent = next.def.name;
        $('#goalCost').textContent = fmt(rem);
        $('#goalBar').style.width = Math.min(100, (c / Math.max(1, rem)) * 100) + '%';
        goal.classList.toggle('ready', c >= rem);
        $('#progress').textContent = `${this.stations.filter((s) => s.unlocked).length}/${this.stations.length}`;
      }
    } else if (force || this._g !== 'done') { this._g = 'done'; $('#goalIcon').textContent = '🏆'; $('#goalName').textContent = 'Farm complete!'; $('#goalCost').textContent = '∞'; $('#goalBar').style.width = '100%'; $('#progress').textContent = '8/8'; }
  }
  win() {
    this.won = true; sfx.win(); this.save();
    for (let i = 0; i < 5; i++) setTimeout(() => this.fx.burst(this.player.pos.clone().add(V3(rr(-4, 4), 2, rr(-4, 4))), 60), i * 250);
    $('#win').classList.add('show');
  }

  /* ---------------------------------------------------------------- save */
  save() {
    if (this.noSave) return;
    const data = {
      coins: Math.floor(this.coins), basket: this.basket, shoes: this.shoes, helpers: this.helperCount, won: !!this.won,
      st: this.stations.map((s) => ({ u: s.unlocked, e: s.extra, paid: s.pad.paid, upPaid: s.upPad ? s.upPad.paid : 0 })),
      pads: { basket: this.basketPad.paid, shoes: this.shoesPad.paid, helper: this.helperPad.paid },
      sfx: audio.sfx, music: audio.music, q: this.quality,
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) { /* storage may be blocked in file:// sandboxes */ }
  }
  load() {
    let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { d = null; }
    if (!d) { this.coins = 10; this.syncButtons(); return; }
    this.coins = d.coins || 0; this.basket = d.basket || 0; this.shoes = d.shoes || 0; this.won = !!d.won;
    setSfx(d.sfx !== false); setMusic(d.music !== false); if (d.q === 'low') this.setQuality('low');
    (d.st || []).forEach((s, i) => {
      const st = this.stations[i]; if (!st) return;
      st.extra = s.e || 0;
      if (s.u) this.unlockStation(st, false); else st.pad.paid = s.paid || 0;
      if (st.upPad) { st.upPad.cost = this.extraCost(st); st.upPad.paid = s.upPaid || 0; st.upPad.build(); }
      st.pad.build();
    });
    if (this.basket < BASKET_COST.length) this.basketPad.reset(BASKET_COST[this.basket]); this.basketPad.paid = d.pads?.basket || 0; this.basketPad.build();
    if (this.shoes < SHOES_COST.length) this.shoesPad.reset(SHOES_COST[this.shoes]); this.shoesPad.paid = d.pads?.shoes || 0; this.shoesPad.build();
    for (let i = 0; i < (d.helpers || 0); i++) { this.helperCount++; this.spawnHelper(false); }
    if (this.helperCount < HELPER_COST.length) this.helperPad.reset(HELPER_COST[this.helperCount]); this.helperPad.paid = d.pads?.helper || 0; this.helperPad.build();
    this.applyUpgrades(); this.syncButtons();
  }

  /* ---------------------------------------------------------------- loop */
  frame() {
    const now = performance.now(), dt = Math.min((now - this.last) / 1000, 1 / 20); this.last = now; this.t += dt;
    const P = this.player;
    const inp = this.state === 'play' ? this.inputVector() : { x: 0, z: 0 };
    this.moveCarrier(P, null, dt, P.speed, inp);
    this.playerRing.position.set(P.pos.x, 0.05, P.pos.z); this.playerRing.scale.setScalar(1 + Math.sin(this.t * 4) * 0.05);
    if (this.state === 'play') {
      this.updateStations(dt); this.updatePads(dt); this.updateHelpers(dt);
      if (P.pos.distanceTo(SELL) < 1.5 && P.stack.length) this.sellFrom(P, dt);
      this.refreshPads();
    } else {
      this.updateStations(dt);
    }
    this.sellZone.children[0].material.opacity = 0.75 + Math.sin(this.t * 4) * 0.2;
    this.sellZone.scale.setScalar(P.stack.length ? 1 + Math.sin(this.t * 6) * 0.04 : 1);
    this.updateGuide(dt);
    this.world.update(dt, this.t);
    this.fx.update(dt);
    if (this.rotor) this.rotor.rotation.z += dt * 0.8;
    if (this.boat) { this.boat.position.y = -0.45 + Math.sin(this.t * 1.5) * 0.08; this.boat.rotation.z = Math.sin(this.t * 1.2) * 0.05; }
    this.smokeT = (this.smokeT || 0) - dt; if (this.smokeT <= 0) { this.smokeT = 0.35; this.fx.smoke(this.chimney); }
    // MAX bubble above the player
    const full = P.stack.length >= P.cap;
    this.maxBubble.style.display = full && this.state === 'play' ? 'block' : 'none';
    if (full) { const v = P.f.anchor.getWorldPosition(V3()); v.y += this.stackHeight(P) + 0.6; v.project(this.camera); this.maxBubble.style.left = (v.x * 0.5 + 0.5) * innerWidth + 'px'; this.maxBubble.style.top = (-v.y * 0.5 + 0.5) * innerHeight + 'px'; }
    this.updateHUD();
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
  updateCamera(dt) {
    const P = this.player, cam = this.camera;
    let target, want;
    if (this.state === 'title') {
      const a = this.t * 0.06; target = V3(0, 0, 0); want = V3(Math.sin(a) * 34, 24, Math.cos(a) * 34);
      cam.position.lerp(want, 1 - Math.exp(-dt * 2)); this.camTarget = (this.camTarget || target.clone()).lerp(target, 1 - Math.exp(-dt * 2));
    } else {
      const z = this.zoom * (cam.aspect < 1 ? 1.25 + (1 - cam.aspect) * 0.9 : 1); target = P.pos.clone().add(V3(P.vel.x * 0.25, 0.6, P.vel.z * 0.25));
      want = target.clone().add(V3(0, 15.5 * z, 13 * z));
      cam.position.lerp(want, 1 - Math.exp(-dt * 4)); this.camTarget.lerp(target, 1 - Math.exp(-dt * 6));
    }
    if (this.shake > 0) { this.shake -= dt; cam.position.x += rr(-1, 1) * this.shake * 0.3; cam.position.y += rr(-1, 1) * this.shake * 0.3; }
    cam.lookAt(this.camTarget);
    const f = this.state === 'title' ? V3() : this.camTarget;
    this.sun.position.copy(f).addScaledVector(SUN_DIR, 60); this.sun.target.position.copy(f);
    this.sun.shadow.camera.updateProjectionMatrix();
  }
}

function makeHayAt(x, z, ry) { const b = B.hayBale(1); b.position.set(x, 0, z); b.rotation.y = ry; return b; }
function makeZoneDecal() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const ctx = cv.getContext('2d');
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 16, 0, PI * 2); ctx.fillStyle = 'rgba(94,209,106,.35)'; ctx.fill();
  ctx.setLineDash([40, 26]); ctx.lineWidth = 18; ctx.strokeStyle = '#ffffff'; ctx.stroke(); ctx.setLineDash([]);
  B.drawCoin(ctx, S / 2, S / 2 - 50, 70);
  ctx.fillStyle = '#ffffff'; ctx.font = `900 92px ${B.FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 10; ctx.fillText('SELL', S / 2, S / 2 + 90);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -PI / 2; m.position.y = 0.06; m.renderOrder = 2; const g = new THREE.Group(); g.add(m); return g;
}

window.__game = new Game();
document.getElementById('boot')?.remove();
