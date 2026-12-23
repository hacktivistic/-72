/* Poultry Farm — Enhancement layer v6.
 * Runs on top of the original game and its v5 desktop layer: it only wraps existing hooks,
 * so all gameplay, saves and models stay the original ones.
 *  - Graphics: anisotropic texture filtering, cinematic colour grade + vignette, optional bloom glow.
 *  - Movement: acceleration ramp, sprint-synced animation speed, lean into turns, footstep dust.
 */
(function(){
  'use strict';
  const prevReady = window.__onPoultryBundleReady;
  const FX = { grade: true, glow: false };
  try { Object.assign(FX, JSON.parse(localStorage.getItem('pf_enh_v6') || '{}')); } catch(_){}
  const saveFX = () => { try { localStorage.setItem('pf_enh_v6', JSON.stringify(FX)); } catch(_){} };

  window.__onPoultryBundleReady = function(PF){
    if(prevReady) prevReady(PF);
    const { hn, Dn, Ue, Ye, Ti, Di } = PF;
    let scene = null, charNode = null, modelNode = null, camera = null;
    let bloomPP = null;

    /* ------------------------------------------------------------ graphics */
    const seenTex = new Set();
    function upgradeTextures(root){
      const visit = (node, depth) => {
        if(!node || depth > 12) return;
        const r = node.meshRenderer || node.skinnedMeshRenderer;
        if(r && r.sharedMaterials){
          for(const m of r.sharedMaterials){
            const tex = m && (m.albedoTexture || m.diffuseTexture);
            if(tex && !seenTex.has(tex)){
              seenTex.add(tex);
              try { tex.anisoLevel = 16; } catch(_){}
            }
          }
        }
        for(let i = 0; i < node.numChildren; i++) visit(node.getChildAt(i), depth + 1);
      };
      visit(root, 0);
    }

    function applyGrade(){
      const cv = document.querySelector('canvas');
      if(cv) cv.style.filter = FX.grade ? 'saturate(0.94) contrast(1.07) brightness(1.03)' : '';
      document.getElementById('enhVignette').style.opacity = FX.grade ? '1' : '0';
      const b = document.getElementById('btnGrade');
      if(b){ b.classList.toggle('act', FX.grade); }
    }

    function applyGlow(){
      const b = document.getElementById('btnGlow');
      if(b) b.classList.toggle('act', FX.glow);
      if(!camera) return;
      try {
        if(FX.glow){
          if(!bloomPP){
            bloomPP = new Laya.PostProcess();
            const bloom = new Laya.BloomEffect();
            bloom.intensity = 0.7; bloom.threshold = 0.82; bloom.softKnee = 0.55;
            bloom.diffusion = 6;
            bloom.color = new Laya.Color(1.0, 0.96, 0.88, 1);
            bloomPP.addEffect(bloom);
          }
          camera.postProcess = bloomPP;
        } else {
          camera.postProcess = null;
        }
      } catch(e){ console.warn('glow unavailable', e); FX.glow = false; }
    }

    function addButtons(){
      const hud = document.getElementById('pcHud');
      if(!hud || document.getElementById('btnGrade')) return;
      const sep = document.createElement('span'); sep.className = 'sep';
      const mk = (id, label, title, fn) => {
        const b = document.createElement('button'); b.id = id; b.textContent = label; b.title = title;
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(); saveFX(); });
        return b;
      };
      const help = hud.querySelector('button:last-child');
      hud.insertBefore(sep, help);
      hud.insertBefore(mk('btnGrade', '🎨', 'Cinematic colour grade + vignette', () => { FX.grade = !FX.grade; applyGrade(); }), help);
      hud.insertBefore(mk('btnGlow', '✨', 'Bloom glow (heavier on GPU)', () => { FX.glow = !FX.glow; applyGlow(); }), help);
    }

    const yeInit = Ye.prototype.init;
    Ye.prototype.init = function(light, scene3D){
      yeInit.apply(this, arguments);
      scene = scene3D;
      try {
        charNode = scene3D.getChildByName('Character');
        modelNode = charNode && charNode.getChildByName('model');
        camera = hn.Instance && hn.Instance.mainCamera;
        upgradeTextures(scene3D);
        addButtons(); applyGrade(); applyGlow();
        buildDust();
      } catch(e){ console.warn('enhance init', e); }
    };
    // newly unlocked plots bring new materials
    setInterval(() => { if(scene) upgradeTextures(scene); }, 4000);

    /* ------------------------------------------------------------ footstep dust */
    const dust = [];
    let dustMat = null, dustMesh = null;
    function buildDust(){
      if(dustMesh || !Laya.UnlitMaterial) return;
      dustMesh = Laya.PrimitiveMesh.createSphere(0.5, 8, 8);
      dustMat = new Laya.UnlitMaterial();
      dustMat.renderMode = Laya.UnlitMaterial.RENDERMODE_TRANSPARENT;
      dustMat.albedoColor = new Laya.Vector4(0.96, 0.92, 0.82, 0.5);
      for(let i = 0; i < 24; i++){
        const s = new Laya.MeshSprite3D(dustMesh);
        s.meshRenderer.sharedMaterial = dustMat.clone();
        s.meshRenderer.castShadow = false; s.meshRenderer.receiveShadow = false;
        s.name = 'enhDust'; s.active = false; scene.addChild(s);
        dust.push({ s, life: 0, age: 0, vx: 0, vy: 0, vz: 0, size: 0 });
      }
    }
    let dustIdx = 0;
    function puff(x, y, z, scale){
      if(!dust.length) return;
      const d = dust[dustIdx++ % dust.length];
      d.s.active = true; d.age = 0; d.life = 0.55 + Math.random() * 0.25;
      d.size = scale * (0.6 + Math.random() * 0.5);
      d.vx = (Math.random() - 0.5) * 0.12; d.vz = (Math.random() - 0.5) * 0.12; d.vy = 0.08 + Math.random() * 0.06;
      d.s.transform.position = new Laya.Vector3(x + d.vx * 0.3, y + 0.01, z + d.vz * 0.3);
    }
    function updateDust(dt){
      for(const d of dust){
        if(!d.s.active) continue;
        d.age += dt;
        const k = d.age / d.life;
        if(k >= 1){ d.s.active = false; continue; }
        const p = d.s.transform.position;
        p.x += d.vx * dt; p.y += d.vy * dt; p.z += d.vz * dt; d.vy *= 0.94;
        d.s.transform.position = p;
        const sc = d.size * (0.4 + k * 1.1);
        d.s.transform.localScale = new Laya.Vector3(sc, sc * 0.7, sc);
        d.s.meshRenderer.sharedMaterial.albedoColor = new Laya.Vector4(0.97, 0.93, 0.84, 0.6 * (1 - k));
      }
    }

    /* ------------------------------------------------------------ movement feel */
    let moveT = 0, stepAcc = 0, lastYaw = null, lean = 0, lastX = null, lastZ = null, baseScale = null;
    const keysDown = Object.create(null);
    addEventListener('keydown', (e) => { keysDown[e.code] = true; });
    addEventListener('keyup', (e) => { keysDown[e.code] = false; });
    addEventListener('blur', () => { for(const k in keysDown) keysDown[k] = false; });

    Laya.timer.frameLoop(1, null, function(){
      const dt = Math.min(0.05, Laya.timer.delta / 1000);
      const ue = Ue.Instance, dn = Dn.Instance;
      if(!ue || !charNode || charNode.destroyed) return;
      const moving = ue.mMoveMode === Ti.Move && !!(dn && dn.stick_flag);
      const free = ue.AllBodyActionMode === Di.None;
      const onBike = (() => { try { const b = modelNode && modelNode.getChildByName('dj_motuoche'); return !!(b && b.active); } catch(_){ return false; } })();

      // ease into full speed instead of snapping to it
      moveT = moving ? Math.min(1, moveT + dt / 0.28) : 0;
      if(moving && free && !onBike && ue.mSpeed > 0){
        const ramp = 0.45 + 0.55 * (1 - Math.pow(1 - moveT, 3));
        if(moveT < 1){
          ue.__enhTarget = Math.max(ue.__enhTarget || 0, ue.mSpeed);
          ue.mSpeed = ue.__enhTarget * ramp;
        } else if(ue.__enhTarget){ ue.mSpeed = ue.__enhTarget; ue.__enhTarget = 0; }
      } else ue.__enhTarget = 0;

      // match leg animation to actual speed so sprinting doesn't look like ice-skating
      const sprint = !!(keysDown.ShiftLeft || keysDown.ShiftRight);
      if(ue.animator && ue.animator.speed > 0 && free){
        const want = moving ? (onBike ? 1 : (sprint ? 1.3 : 0.85 + 0.15 * moveT)) : 1;
        ue.animator.speed += (want - ue.animator.speed) * Math.min(1, dt * 8);
      }

      const p = charNode.transform.position;
      const sp = lastX === null ? 0 : Math.hypot(p.x - lastX, p.z - lastZ) / Math.max(dt, 1e-3);
      lastX = p.x; lastZ = p.z;

      // lean into turns and forward while accelerating (cosmetic, model node only)
      if(modelNode && !modelNode.destroyed){
        const yaw = charNode.transform.rotationEuler.y;
        let dyaw = lastYaw === null ? 0 : yaw - lastYaw;
        if(dyaw > 180) dyaw -= 360; if(dyaw < -180) dyaw += 360;
        lastYaw = yaw;
        const targetLean = moving ? Math.max(-9, Math.min(9, -dyaw / Math.max(dt, 1e-3) * 0.025)) : 0;
        lean += (targetLean - lean) * Math.min(1, dt * 10);
        const e = modelNode.transform.localRotationEuler;
        const pitch = moving ? (1 - moveT) * 6 + (sprint ? 4 : 1.5) : 0;
        e.z += (lean - (modelNode.__lean || 0)); modelNode.__lean = lean;
        e.x += (pitch - (modelNode.__pitch || 0)); modelNode.__pitch = pitch;
        modelNode.transform.localRotationEuler = e;
      }

      // footstep dust
      if(moving && sp > 0.05 && free){
        stepAcc += dt * (sprint || onBike ? 7 : 4.6);
        if(stepAcc >= 1){ stepAcc = 0; puff(p.x, p.y, p.z, onBike ? 0.13 : 0.09); if(sprint || onBike) puff(p.x, p.y, p.z, 0.07); }
      } else stepAcc = 0.7;
      updateDust(dt);
    });
  };
})();
