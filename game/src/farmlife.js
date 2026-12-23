// ============================================================================
// 4G. Farm life gameplay: golden eggs with combos, farm quests, jumping
//     (coins are paid through the game's own wallet, so saves and UI stay in sync)
// ============================================================================
(function(){
  'use strict';
  const prevReady = window.__onPoultryBundleReady;
  const KEY = 'pf_life_v7';
  const st = { quest: 0, base: null, eggs: 0, earned: 0, wood: 0, best: 0 };
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(_){}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch(_){} };
  const $ = (id) => document.getElementById(id);

  // quests scale forever: each lap through the list raises targets and rewards
  const QUESTS = [
    { icon: '🥚', text: (n) => `Find ${n} golden eggs`, stat: 'eggs', n: 3, pay: 15 },
    { icon: '🪓', text: (n) => `Chop ${n} wood`, stat: 'wood', n: 5, pay: 20 },
    { icon: '🏝️', text: (n) => `Unlock ${n} new land`, stat: 'land', n: 1, pay: 25 },
    { icon: '💰', text: (n) => `Earn ${n} coins`, stat: 'earned', n: 60, pay: 30 },
    { icon: '🔥', text: (n) => `Reach a x${n} egg combo`, stat: 'combo', n: 3, pay: 30 }
  ];

  window.__onPoultryBundleReady = function(PF){
    if(prevReady) prevReady(PF);
    const { hn, Dn, Ue, Ye, In, Tn, Di, Ti } = PF;
    let scene = null, charNode = null, model = null, ready = false;

    const coins = () => { try { return Tn.Instance.getGoldCoins(); } catch(_){ return 0; } };
    const lands = () => Object.keys((In.Instance && In.Instance.baseBlockDataDic) || {}).length;
    let lastCoins = null, lastWood = null, selfPaid = 0;
    function pay(n){ selfPaid += n; try { Tn.Instance.coverGoldCoins(coins() + n); } catch(e){ console.warn('pay', e); } }

    // ---------------------------------------------------------------- floating labels
    const layer = $('pfFloat'), v4 = () => new Laya.Vector4();
    function floatText(pos, str, cls){
      const cam = hn.Instance.mainCamera, o = v4(); cam.viewport.project(pos, cam.projectionViewMatrix, o);
      const el = document.createElement('div'), sx = innerWidth / cam.viewport.width, sy = innerHeight / cam.viewport.height;
      el.className = 'pfPop ' + (cls || ''); el.textContent = str; el.style.left = o.x * sx + 'px'; el.style.top = o.y * sy + 'px';
      layer.appendChild(el); setTimeout(() => el.remove(), 1100);
    }

    // ---------------------------------------------------------------- golden eggs
    const eggs = [], sparks = []; let combo = 0, comboT = 0;
    const bonus = () => 2 + Math.floor(lands() / 6) * 2;
    function buildEggs(){
      const mb = new PFArt.MB(), prof = [];
      for(let i = 0; i <= 14; i++){ const a = i / 14 * Math.PI, y = -Math.cos(a); prof.push([Math.max(0.0005, Math.sin(a) * 0.034 * (1 - y * 0.14)), 0.046 + y * 0.046, [1.0, 0.70 + 0.16 * (y + 1) / 2, 0.16 + 0.2 * (y + 1) / 2]]); }
      mb.lathe(prof, 18, 0, 0, 0);
      const mesh = mb.mesh(), mat = PFArt.litMat({ gloss: 0.45 }); mat.albedoColor = PFArt.V4(1.5, 1.42, 1.3, 1);
      const rb = new PFArt.MB(), gold = [1, 0.84, 0.36];
      for(let k = 0; k < 28; k++){ const a0 = k / 28 * 6.2832, a1 = (k + 1) / 28 * 6.2832, q = [[a0, 0.050], [a1, 0.050], [a1, 0.064], [a0, 0.064]].map(([a, r]) => rb.vert(Math.cos(a) * r, 0, Math.sin(a) * r, 0, 1, 0, gold)); rb.quad(q[0], q[1], q[2], q[3]); }
      const ringMesh = rb.mesh(), ringMat = new Laya.UnlitMaterial(); ringMat.enableVertexColor = true;
      for(let i = 0; i < 6; i++){
        const g = new Laya.Sprite3D('enhEgg'); scene.addChild(g);
        const egg = PFArt.sprite(mesh, mat, g, 'egg', true), ring = PFArt.sprite(ringMesh, ringMat, g, 'ring');
        ring.transform.localPosition = PFArt.V3(0, 0.006, 0); g.active = false;
        eggs.push({ g, egg, ring, wait: 1 + i * 1.5, ph: i * 1.1, x: 0, z: 0, born: 0 });
      }
      const sm = new Laya.UnlitMaterial(); sm.albedoColor = PFArt.V4(1, 0.88, 0.42, 1);
      const smesh = Laya.PrimitiveMesh.createSphere(0.5, 6, 5);
      for(let i = 0; i < 30; i++){ const s = PFArt.sprite(smesh, sm, scene, 'enhSpark'); s.active = false; sparks.push({ s, life: 0 }); }
    }
    // only on tiles without pens or buildings, so an egg is always reachable
    function place(e){
      const dic = In.Instance.baseBlockDataDic, open = Object.keys(dic).filter(k => dic[k].blockModel && /^CommonBlock/.test(dic[k].blockModel.name)), p = charNode.transform.position;
      for(let t = 0; t < 14 && open.length; t++){
        const b = dic[open[Math.floor(Math.random() * open.length)]], x = b.x + (Math.random() - 0.5) * 0.7, z = b.z + (Math.random() - 0.5) * 0.7;
        if(Math.hypot(x - p.x, z - p.z) < 0.7 || eggs.some(q => q !== e && q.g.active && Math.hypot(x - q.x, z - q.z) < 0.35)) continue;
        e.x = x; e.z = z; e.born = 0; e.g.active = true; return;
      }
      e.wait = 2;
    }
    function burst(x, y, z){
      let n = 10;
      for(const s of sparks){ if(!n) break; if(s.life > 0) continue; n--; const a = Math.random() * 6.28, v = 0.25 + Math.random() * 0.4; s.life = 0.5 + Math.random() * 0.25; s.max = s.life; s.x = x; s.y = y; s.z = z; s.vx = Math.cos(a) * v; s.vz = Math.sin(a) * v; s.vy = 0.5 + Math.random() * 0.7; s.s.active = true; }
    }
    function updateEggs(dt, t){
      const p = charNode.transform.position; comboT -= dt; if(comboT <= 0) combo = 0;
      for(const e of eggs){
        if(!e.g.active){ e.wait -= dt; if(e.wait <= 0) place(e); continue; }
        e.born += dt; const sc = Math.min(1, e.born * 3) * 0.72, pulse = 1 + Math.sin(t * 3 + e.ph) * 0.12;
        e.g.transform.position = PFArt.V3(e.x, 0.004, e.z); e.g.transform.localScale = PFArt.V3(sc, sc, sc);
        e.egg.transform.localPosition = PFArt.V3(0, 0.035 + Math.sin(t * 2.4 + e.ph) * 0.014, 0); e.egg.transform.localRotationEuler = PFArt.V3(12, (t * 70 + e.ph * 50) % 360, 0); e.ring.transform.localScale = PFArt.V3(pulse, 1, pulse);
        if(Math.hypot(p.x - e.x, p.z - e.z) < 0.15){
          e.g.active = false; e.wait = 7 + Math.random() * 6; combo = Math.min(9, combo + 1); comboT = 9; st.eggs++; if(combo > st.best) st.best = combo;
          const n = bonus() * combo; pay(n); st.earned += n; burst(e.x, 0.06, e.z); chime(combo);
          floatText(PFArt.V3(e.x, 0.2, e.z), `+${n}` + (combo > 1 ? `  x${combo}` : ''), combo > 2 ? 'hot' : ''); comboNow = combo; refresh();
        }
      }
      for(const s of sparks) if(s.life > 0){ s.life -= dt; if(s.life <= 0){ s.s.active = false; continue; } s.vy -= 2.4 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const k = 0.016 * s.life / s.max; s.s.transform.position = PFArt.V3(s.x, Math.max(0.005, s.y), s.z); s.s.transform.localScale = PFArt.V3(k, k, k); }
    }
    function chime(c){
      if(FarmAudio.muted) return;
      try { FarmAudio.init(); [0, 4, 7].forEach((n, i) => setTimeout(() => FarmAudio.tone(660 * Math.pow(2, (n + Math.min(c, 8)) / 12), 0.2, 0.07, 'triangle'), i * 60)); } catch(_){}
    }

    // ---------------------------------------------------------------- quests
    let comboNow = 0, done = false;
    const cur = () => { const q = QUESTS[st.quest % QUESTS.length], lap = Math.floor(st.quest / QUESTS.length); return { q, n: q.stat === 'land' ? 1 + Math.min(lap, 3) : q.stat === 'combo' ? Math.min(9, q.n + lap) : Math.round(q.n * (1 + lap * 0.8)), pay: Math.round(q.pay * Math.pow(1.7, Math.min(lap, 9))) }; };
    const stat = (s) => s === 'land' ? lands() : s === 'combo' ? comboNow : st[s];
    function progress(){ const c = cur(); if(c.q.stat === 'combo') return Math.min(c.n, comboNow); if(st.base === null || stat(c.q.stat) < st.base) st.base = stat(c.q.stat); return Math.min(c.n, stat(c.q.stat) - st.base); }
    function refresh(){
      const c = cur(), p = progress(); $('pfQIcon').textContent = c.q.icon; $('pfQText').textContent = c.q.text(c.n); $('pfQPay').textContent = '+' + c.pay; $('pfQNum').textContent = `${p}/${c.n}`; $('pfQBar').style.width = (p / c.n * 100) + '%';
      if(p >= c.n && !done){
        done = true; pay(c.pay); $('pfQuest').classList.add('done'); showToast(`Quest complete! +${c.pay} coins`); chime(7); const cp = charNode.transform.position; burst(cp.x, 0.3, cp.z); burst(cp.x, 0.2, cp.z);
        setTimeout(() => { st.quest++; comboNow = 0; st.base = null; done = false; $('pfQuest').classList.remove('done'); save(); refresh(); }, 1800);
      }
    }
    function poll(){
      const c = coins(), w = (Tn.Instance && Tn.Instance.woodAmount) || 0;
      if(lastCoins !== null && c > lastCoins){ const gain = c - lastCoins - selfPaid; if(gain > 0) st.earned += gain; }
      if(lastWood !== null && w > lastWood) st.wood += w - lastWood;
      lastCoins = c; lastWood = w; selfPaid = 0; refresh(); save();
    }

    // ---------------------------------------------------------------- jump
    let jv = 0, jy = 0, air = false, squash = 0, applied = 0;
    window.addEventListener('keydown', (e) => {
      if(e.code !== 'Space' || e.repeat || !ready || air) return;
      const ue = Ue.Instance; if(!ue || ue.AllBodyActionMode !== Di.None || Dn.Instance.banMove) return;
      air = true; jv = 1.55; squash = -0.12;
    });
    function updateJump(dt){
      if(!model || model.destroyed) return;
      if(air){ jy += jv * dt; jv -= 6.2 * dt; if(jy <= 0){ jy = 0; air = false; squash = 0.2; } }
      squash += (0 - squash) * Math.min(1, dt * 10);
      const lp = model.transform.localPosition; model.transform.localPosition = PFArt.V3(lp.x, lp.y - applied + jy, lp.z); applied = jy;
      const k = Math.abs(squash) < 0.004 ? 0 : squash; model.transform.localScale = PFArt.V3(1 + k * 0.5, 1 - k, 1 + k * 0.5);
    }

    const yeInit = Ye.prototype.init;
    Ye.prototype.init = function(light, scene3D){
      yeInit.apply(this, arguments);
      try {
        scene = scene3D; charNode = scene.getChildByName('Character'); model = charNode.getChildByName('model');
        if(!eggs.length) buildEggs();
        $('pfQuest').hidden = false; document.body.classList.add('pfPlaying'); ready = true; poll(); setInterval(poll, 1000);
      } catch(e){ console.warn('farm life init', e); }
    };
    Laya.timer.frameLoop(1, null, () => {
      if(!ready || !charNode || charNode.destroyed) return;
      const dt = Math.min(0.05, Laya.timer.delta / 1000); clock += dt;
      updateEggs(dt, clock); updateJump(dt);
    });
    let clock = 0;
  };
})();
