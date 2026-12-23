// ============================================================================
// 3B. PFArt: procedural geometry, sky/ocean shaders, tile grass and leafy trees
// ============================================================================
const PFArt = (function(){
  const V3 = (x, y, z) => new Laya.Vector3(x, y, z);
  const V4 = (x, y, z, w) => new Laya.Vector4(x, y, z, w);
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, t) => a + (b - a) * t;
  const mixC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const MAP = { x: -2.5, z: -0.5 };

  function rngFrom(seed){
    let s = (seed * 2654435761) >>> 0;
    return function(){ s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash(ix, iy){
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y){
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, o){ let s = 0, a = 0.5, n = 0; for(let i = 0; i < o; i++){ s += a * vnoise(x, y); n += a; x *= 2.03; y *= 2.03; a *= 0.5; } return s / n; }

  // ---------------------------------------------------------------- mesh builder
  // Vertex colour alpha carries the wind weight used by the PFWIND shader variant.
  class MB {
    constructor(){ this.v = []; this.i = []; this.n = 0; }
    vert(x, y, z, nx, ny, nz, c, w){ this.v.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], w || 0); return this.n++; }
    // orders the triangle so its front face points along the vertex normals
    tri(a, b, c){
      const v = this.v, A = a * 10, B = b * 10, C = c * 10;
      const ux = v[B] - v[A], uy = v[B + 1] - v[A + 1], uz = v[B + 2] - v[A + 2];
      const wx = v[C] - v[A], wy = v[C + 1] - v[A + 1], wz = v[C + 2] - v[A + 2];
      const d = (uy * wz - uz * wy) * (v[A + 3] + v[B + 3] + v[C + 3]) + (uz * wx - ux * wz) * (v[A + 4] + v[B + 4] + v[C + 4]) + (ux * wy - uy * wx) * (v[A + 5] + v[B + 5] + v[C + 5]);
      if(d > 0) this.i.push(a, c, b); else this.i.push(a, b, c);
    }
    quad(a, b, c, d){ this.tri(a, b, c); this.tri(a, c, d); }
    // surface of revolution: profile = [[radius, y, color], ...] from bottom to top
    lathe(profile, seg, ox, oy, oz, opt){
      const o = opt || {}, rows = [];
      for(let p = 0; p < profile.length; p++){
        const [r, y, c] = profile[p], q0 = profile[Math.max(0, p - 1)], q1 = profile[Math.min(profile.length - 1, p + 1)];
        let nr = q1[1] - q0[1], ny = q0[0] - q1[0]; const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l;
        const row = [];
        for(let k = 0; k <= seg; k++){
          const a = k / seg * TAU + (o.rot || 0), j = o.star ? 1 + (k % 2 ? -o.star : o.star) * (profile[p][3] || 0) : 1;
          row.push(this.vert(ox + Math.cos(a) * r * j, oy + y, oz + Math.sin(a) * r * j, Math.cos(a) * nr, ny, Math.sin(a) * nr, c, o.wind ? o.wind * y : 0));
        }
        rows.push(row);
      }
      for(let p = 0; p + 1 < rows.length; p++) for(let k = 0; k < seg; k++) this.quad(rows[p][k], rows[p][k + 1], rows[p + 1][k + 1], rows[p + 1][k]);
    }
    box(cx, cy, cz, sx, sy, sz, ry, c){
      const cs = Math.cos(ry || 0), sn = Math.sin(ry || 0);
      const F = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
      for(const [nx, ny, nz] of F){
        const u = nx ? [0,1,0] : [1,0,0], w = nz ? [0,1,0] : [0,0,1], id = [];
        for(const [a, b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
          const x = (nx + u[0] * a + w[0] * b) * sx / 2, y = (ny + u[1] * a + w[1] * b) * sy / 2, z = (nz + u[2] * a + w[2] * b) * sz / 2;
          id.push(this.vert(cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs, nx * cs + nz * sn, ny, -nx * sn + nz * cs, c));
        }
        this.quad(id[0], id[1], id[2], id[3]);
      }
    }
    // gabled roof along local x
    gable(cx, cy, cz, sx, h, sz, ry, roof, wall){
      const cs = Math.cos(ry), sn = Math.sin(ry), P = (x, y, z) => [cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs];
      const N = (x, y, z) => [x * cs + z * sn, y, -x * sn + z * cs], hx = sx / 2, hz = sz / 2, l = Math.hypot(hz, h);
      const face = (pts, n, c) => { const id = pts.map(p => this.vert(p[0], p[1], p[2], n[0], n[1], n[2], c)); for(let k = 1; k + 1 < id.length; k++) this.tri(id[0], id[k], id[k + 1]); };
      const t = 0.05 * sz;
      for(const s of [1, -1]){
        face([P(-hx, 0, s * hz), P(hx, 0, s * hz), P(hx, h, 0), P(-hx, h, 0)], N(0, hz / l, s * h / l), roof);
        face([P(-hx, -t, s * hz), P(hx, -t, s * hz), P(hx, 0, s * hz), P(-hx, 0, s * hz)], N(0, 0, s), mixC(roof, [0,0,0], 0.3));
        face([P(s * hx * 0.9, 0, -hz * 0.86), P(s * hx * 0.9, 0, hz * 0.86), P(s * hx * 0.9, h * 0.9, 0)], N(s, 0, 0), wall);
      }
    }
    // noisy ellipsoid
    blob(cx, cy, cz, rx, ry, rz, seg, colFn, rough, seed){
      const rows = [], H = Math.max(5, Math.round(seg * 0.65));
      for(let p = 0; p <= H; p++){
        const th = p / H * PI, row = [];
        for(let k = 0; k <= seg; k++){
          const a = (k % seg) / seg * TAU, nx = Math.sin(th) * Math.cos(a), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(a);
          const d = 1 + (fbm(nx * 1.7 + seed, nz * 1.7 + ny * 2.3 + seed * 1.7, 3) - 0.5) * rough;
          row.push(this.vert(cx + nx * rx * d, cy + ny * ry * d, cz + nz * rz * d, nx, ny, nz, colFn(ny, d)));
        }
        rows.push(row);
      }
      for(let p = 0; p < H; p++) for(let k = 0; k < seg; k++) this.quad(rows[p][k], rows[p][k + 1], rows[p + 1][k + 1], rows[p + 1][k]);
    }
    // cluster of pointed leaves hugging an ellipsoid; normals follow the ellipsoid for soft shading
    leaves(cx, cy, cz, rx, ry, rz, count, size, dark, light, rnd, wind){
      for(let q = 0; q < count; q++){
        const ny = 1 - 2 * (q + 0.5) / count, r = Math.sqrt(1 - ny * ny), a = q * 2.39996 + rnd() * 0.5;
        const nx = Math.cos(a) * r, nz = Math.sin(a) * r, k = 0.93 + rnd() * 0.16;
        const px = cx + nx * rx * k, py = cy + ny * ry * k, pz = cz + nz * rz * k;
        let tx = -nz, tz = nx, tl = Math.hypot(tx, tz); if(tl < 0.05){ tx = 1; tz = 0; tl = 1; } tx /= tl; tz /= tl;
        const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
        const ro = rnd() * TAU, c = Math.cos(ro), s = Math.sin(ro), L = size * (0.75 + rnd() * 0.6), W = L * 0.52, up = L * 0.32;
        const ux = tx * c + bx * s, uy = by * s, uz = tz * c + bz * s, wx = -tx * s + bx * c, wy = by * c, wz = -tz * s + bz * c;
        const t = clamp(0.5 + ny * 0.42 + (rnd() - 0.5) * 0.42, 0, 1), col = mixC(dark, light, t), tip = mixC(col, light, 0.45);
        const A = this.vert(px - ux * L, py - uy * L, pz - uz * L, nx, ny, nz, col, wind);
        const B = this.vert(px + wx * W + nx * up, py + wy * W + ny * up, pz + wz * W + nz * up, nx, ny, nz, col, wind);
        const C = this.vert(px + ux * L + nx * up, py + uy * L + ny * up, pz + uz * L + nz * up, nx, ny, nz, tip, wind);
        const D = this.vert(px - wx * W + nx * up, py - wy * W + ny * up, pz - wz * W + nz * up, nx, ny, nz, col, wind);
        this.i.push(A, B, C, A, C, D);
      }
    }
    // grid surface with computed normals: fn(u,v) -> {p:[x,y,z], c:[r,g,b]}
    surface(nu, nv, fn){
      const base = this.n, P = [];
      for(let a = 0; a <= nu; a++) for(let b = 0; b <= nv; b++) P.push(fn(a / nu, b / nv));
      const at = (a, b) => P[clamp(a, 0, nu) * (nv + 1) + clamp(b, 0, nv)];
      for(let a = 0; a <= nu; a++) for(let b = 0; b <= nv; b++){
        const u0 = at(a - 1, b).p, u1 = at(a + 1, b).p, v0 = at(a, b - 1).p, v1 = at(a, b + 1).p;
        const ax = u1[0] - u0[0], ay = u1[1] - u0[1], az = u1[2] - u0[2], bx = v1[0] - v0[0], by = v1[1] - v0[1], bz = v1[2] - v0[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1, s = ny < 0 ? -1 / l : 1 / l;
        nx *= s; ny *= s; nz *= s;
        const q = at(a, b); this.vert(q.p[0], q.p[1], q.p[2], nx, ny, nz, typeof q.c === 'function' ? q.c(ny) : q.c);
      }
      const id = (a, b) => base + a * (nv + 1) + b;
      for(let a = 0; a < nu; a++) for(let b = 0; b < nv; b++) this.quad(id(a, b), id(a + 1, b), id(a + 1, b + 1), id(a, b + 1));
    }
    mesh(){
      if(this.n > 65535) console.warn('PFArt mesh too large', this.n);
      return Laya.PrimitiveMesh._createMesh(Laya.VertexMesh.getVertexDeclaration('POSITION,NORMAL,COLOR'), new Float32Array(this.v), new Uint16Array(this.i));
    }
  }

  // ---------------------------------------------------------------- materials
  let mats = null, timeId = 0;
  const pid = (n) => Laya.Shader3D.propertyNameToID(n);
  function litMat(opt){
    const m = new Laya.BlinnPhongMaterial();
    m.enableVertexColor = true;
    m.albedoColor = V4(1, 1, 1, 1); m.specularColor = V4(0.03, 0.03, 0.03, 1); m.shininess = 0.2;
    if(opt && opt.wind){ m._shaderValues.addDefine(Laya.Shader3D.getDefineByName('PFWIND')); m._shaderValues.setNumber(timeId, 0); m.cull = Laya.RenderState.CULL_NONE; }
    if(opt && opt.gloss){ m.specularColor = V4(opt.gloss, opt.gloss, opt.gloss, 1); m.shininess = 0.5; }
    return m;
  }
  function materials(){
    if(mats) return mats;
    timeId = pid('u_PfTime');
    mats = { solid: litMat(), wind: litMat({ wind: true }), glossy: litMat({ gloss: 0.6 }) };
    mats.hay = litMat(); mats.hay.albedoColor = V4(1.32, 1.26, 1.12, 1);
    mats.cloud = new Laya.UnlitMaterial(); mats.cloud.enableVertexColor = true;
    return mats;
  }
  function sprite(mesh, mat, parent, name, shadow){
    const s = new Laya.MeshSprite3D(mesh, name || 'PFMesh');
    s.meshRenderer.sharedMaterial = mat; s.meshRenderer.castShadow = !!shadow; s.meshRenderer.receiveShadow = !!shadow;
    if(parent) parent.addChild(s);
    return s;
  }

  // ---------------------------------------------------------------- sky + ocean shaders
  const PREC = '#if defined(GL_FRAGMENT_PRECISION_HIGH)\nprecision highp float;\nprecision highp int;\n#else\nprecision mediump float;\nprecision mediump int;\n#endif\n';
  const NOISE = 'float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }\nfloat vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x), mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x), f.y); }\n';
  let skyMat = null, seaMat = null;
  function registerShaders(){
    const S = Laya.Shader3D, M = S.PERIOD_MATERIAL, attrs = { a_Position: Laya.VertexMesh.MESH_POSITION0 };
    const sky = S.add('PFSky');
    const s1 = new Laya.SubShader(attrs, { u_MvpMatrix: S.PERIOD_SPRITE, u_Top: M, u_Mid: M, u_Hor: M, u_SunCol: M, u_SunDir: M, u_CloudLit: M, u_CloudDark: M, u_PfTime: M });
    sky.addSubShader(s1);
    const p1 = s1.addShaderPass(
      'attribute vec4 a_Position;\nuniform mat4 u_MvpMatrix;\nvarying vec3 v_Dir;\nvoid main(){\n v_Dir=a_Position.xyz;\n gl_Position=u_MvpMatrix*a_Position;\n gl_Position.z=gl_Position.z*2.0-gl_Position.w;\n}',
      PREC + 'varying vec3 v_Dir;\nuniform vec4 u_Top;\nuniform vec4 u_Mid;\nuniform vec4 u_Hor;\nuniform vec4 u_SunCol;\nuniform vec4 u_SunDir;\nuniform vec4 u_CloudLit;\nuniform vec4 u_CloudDark;\nuniform float u_PfTime;\n' + NOISE +
      'float fb(vec2 p){ return vn(p)*0.5+vn(p*2.03+3.1)*0.26+vn(p*4.1+7.7)*0.14+vn(p*8.3+1.3)*0.07+vn(p*16.1)*0.03; }\n' +
      'void main(){\n vec3 d=normalize(v_Dir);\n float h=max(d.y,0.0);\n vec3 col=mix(u_Hor.rgb,u_Mid.rgb,smoothstep(0.0,0.22,h));\n col=mix(col,u_Top.rgb,smoothstep(0.16,0.85,h));\n' +
      ' float s=max(dot(d,normalize(u_SunDir.xyz)),0.0);\n col+=u_SunCol.rgb*(pow(s,8.0)*0.13+pow(s,90.0)*0.35);\n col=mix(col,vec3(1.0,0.99,0.93),smoothstep(0.9985,0.9992,s)*u_SunCol.a);\n' +
      ' vec2 uv=d.xz/(h+0.16)*1.15+vec2(u_PfTime*0.006,u_PfTime*0.002);\n float f=fb(uv);\n float cover=smoothstep(0.50,0.70,f)*smoothstep(0.015,0.16,h);\n' +
      ' float lit=0.0;\n if(cover>0.003) lit=clamp((f-fb(uv+normalize(u_SunDir.xz+vec2(0.001))*0.16))*3.2+0.62,0.0,1.0);\n vec3 cc=mix(u_CloudDark.rgb,u_CloudLit.rgb,lit);\n col=mix(col,cc,cover*0.92);\n gl_FragColor=vec4(col,1.0);\n}');
    p1.renderState.cull = 0;

    const sea = S.add('PFSea');
    const s2 = new Laya.SubShader(attrs, { u_WorldMat: S.PERIOD_SPRITE, u_ViewProjection: S.PERIOD_CAMERA, u_CameraPos: S.PERIOD_CAMERA, u_Shore: M, u_Caustic: M, u_Area: M, u_Deep: M, u_Shallow: M, u_SkyRef: M, u_FogCol: M, u_SunCol: M, u_SunDir: M, u_PfTime: M });
    sea.addSubShader(s2);
    const p2 = s2.addShaderPass(
      'attribute vec4 a_Position;\nuniform mat4 u_WorldMat;\nuniform mat4 u_ViewProjection;\nuniform float u_PfTime;\nvarying vec3 v_W;\nvoid main(){\n vec4 w=u_WorldMat*a_Position;\n float k=1.0-smoothstep(10.0,45.0,length(w.xz));\n w.y+=(sin(w.x*1.3+u_PfTime*1.2)*0.010+cos(w.z*1.7+u_PfTime*0.9)*0.008)*k;\n v_W=w.xyz;\n gl_Position=u_ViewProjection*w;\n gl_Position.z=gl_Position.z*2.0-gl_Position.w;\n}',
      PREC + 'varying vec3 v_W;\nuniform vec3 u_CameraPos;\nuniform sampler2D u_Shore;\nuniform sampler2D u_Caustic;\nuniform vec4 u_Area;\nuniform vec4 u_Deep;\nuniform vec4 u_Shallow;\nuniform vec4 u_SkyRef;\nuniform vec4 u_FogCol;\nuniform vec4 u_SunCol;\nuniform vec4 u_SunDir;\nuniform float u_PfTime;\n' + NOISE +
      'float wv(vec2 p){ return vn(p*1.3+vec2(u_PfTime*0.22,u_PfTime*0.13))*0.6+vn(p*3.1-vec2(u_PfTime*0.31,u_PfTime*0.12))*0.4; }\n' +
      'void main(){\n vec2 uv=(v_W.xz-u_Area.xy)/u_Area.zw+0.5;\n float inb=step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);\n float d=mix(4.0,texture2D(u_Shore,uv).r*4.0,inb);\n' +
      ' vec3 V=u_CameraPos-v_W; float dist=length(V); V/=dist;\n float nearK=1.0-smoothstep(5.0,38.0,dist);\n' +
      ' float n=wv(v_W.xz*1.4); float e=0.06; vec3 N=vec3(0.0,1.0,0.0);\n if(nearK>0.01) N=normalize(vec3(-(wv((v_W.xz+vec2(e,0.0))*1.4)-n)*0.9*nearK,1.0,-(wv((v_W.xz+vec2(0.0,e))*1.4)-n)*0.9*nearK));\n' +
      ' vec3 col=mix(u_Shallow.rgb,u_Deep.rgb,smoothstep(0.05,2.6,d+(n-0.5)*0.5));\n' +
      ' float ca=texture2D(u_Caustic,v_W.xz*0.21+vec2(u_PfTime*0.010,0.0)).r*texture2D(u_Caustic,v_W.zx*0.17-vec2(0.0,u_PfTime*0.013)).r;\n col+=u_SunCol.rgb*ca*(0.10+0.55*(1.0-smoothstep(0.0,1.8,d)))*nearK;\n' +
      ' float fr=pow(1.0-max(dot(N,V),0.0),4.0);\n col=mix(col,u_SkyRef.rgb,clamp(fr*0.75,0.0,0.75));\n' +
      ' float sp=pow(max(dot(N,normalize(V+normalize(u_SunDir.xyz))),0.0),240.0);\n col+=u_SunCol.rgb*sp*1.1;\n' +
      ' float edge=1.0-smoothstep(0.02,0.10+n*0.09,d);\n float ring=smoothstep(0.80,0.98,sin(d*13.0-u_PfTime*1.5+n*5.0)*0.5+0.5)*(1.0-smoothstep(0.10,0.75,d))*0.65;\n float foam=clamp(edge+ring,0.0,1.0);\n' +
      ' col=mix(col,vec3(0.96,0.99,1.0)*(0.35+0.65*u_SunCol.a),foam*0.9);\n col=mix(col,u_FogCol.rgb,smoothstep(26.0,170.0,dist));\n gl_FragColor=vec4(col,1.0);\n}');
    p2.renderState.cull = 0;
  }
  const setV = (m, n, c, a) => m && m._shaderValues.setVector(pid(n), V4(c[0], c[1], c[2], a === undefined ? 1 : a));

  // ---------------------------------------------------------------- shoreline distance field
  const SH = { n: 448, size: 64, reach: 4, data: null, tex: null, dirty: false, base: null };
  function shoreInit(){
    SH.data = new Float32Array(SH.n * SH.n).fill(SH.reach);
    SH.tex = new Laya.Texture2D(SH.n, SH.n, Laya.TextureFormat.R8G8B8A8, false, true);
    SH.tex.wrapModeU = SH.tex.wrapModeV = 1; SH.tex.filterMode = 1;
    SH.dirty = true;
  }
  function shoreStamp(cx, cz, half, fn){
    const n = SH.n, k = SH.size / n, x0 = MAP.x - SH.size / 2, z0 = MAP.z - SH.size / 2, pad = half + SH.reach;
    const a0 = Math.max(0, Math.floor((cx - pad - x0) / k)), a1 = Math.min(n - 1, Math.ceil((cx + pad - x0) / k));
    const b0 = Math.max(0, Math.floor((cz - pad - z0) / k)), b1 = Math.min(n - 1, Math.ceil((cz + pad - z0) / k));
    for(let b = b0; b <= b1; b++) for(let a = a0; a <= a1; a++){
      const d = Math.max(0, fn(x0 + (a + 0.5) * k - cx, z0 + (b + 0.5) * k - cz)), i = b * n + a;
      if(d < SH.data[i]) SH.data[i] = d;
    }
    SH.dirty = true;
  }
  function shoreUpload(){
    if(!SH.dirty) return; SH.dirty = false;
    const px = new Uint8Array(SH.n * SH.n * 4);
    for(let i = 0; i < SH.data.length; i++){ const v = Math.round(SH.data[i] / SH.reach * 255); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; px[i * 4 + 3] = 255; }
    SH.tex.setPixels(px, 0);
  }

  // ---------------------------------------------------------------- scenery parts
  const C = {
    sand: [0.93, 0.83, 0.60], wet: [0.72, 0.62, 0.44], g1: [0.30, 0.56, 0.17], g2: [0.46, 0.71, 0.24], g3: [0.60, 0.78, 0.30], rock: [0.50, 0.49, 0.47], rockD: [0.34, 0.34, 0.36],
    trunk: [0.45, 0.29, 0.18], trunkD: [0.31, 0.19, 0.12], white: [0.95, 0.92, 0.85], red: [0.80, 0.27, 0.21], redD: [0.58, 0.17, 0.15], wood: [0.60, 0.39, 0.22], snow: [0.97, 0.98, 1.0], glass: [1.0, 0.86, 0.52], blue: [0.28, 0.50, 0.70]
  };
  const LEAF = [[[0.13, 0.36, 0.13], [0.52, 0.76, 0.26]], [[0.16, 0.42, 0.16], [0.63, 0.81, 0.31]], [[0.10, 0.33, 0.17], [0.38, 0.68, 0.32]], [[0.62, 0.30, 0.38], [1.0, 0.74, 0.80]], [[0.62, 0.30, 0.10], [0.98, 0.70, 0.26]]];

  function addBroadleaf(sol, lf, x, y, z, s, rnd, pal){
    const [dk, lt] = LEAF[pal];
    sol.lathe([[0.085 * s, 0, C.trunkD], [0.055 * s, 0.18 * s, C.trunk], [0.045 * s, 0.62 * s, C.trunk], [0.02 * s, 0.85 * s, C.trunk]], 7, x, y, z);
    const lumps = [[0, 0.92, 0, 0.40], [0.24, 0.76, 0.08, 0.28], [-0.22, 0.80, -0.10, 0.29], [0.04, 0.74, -0.24, 0.26], [-0.06, 0.72, 0.24, 0.26]];
    for(const [lx, ly, lz, r] of lumps){
      const R = r * s * (0.9 + rnd() * 0.2), px = x + lx * s, py = y + ly * s, pz = z + lz * s;
      sol.blob(px, py, pz, R * 0.92, R * 0.84, R * 0.92, 8, (ny) => mixC(dk, lt, clamp(0.3 + ny * 0.3, 0, 1)), 0.2, x + r);
      lf.leaves(px, py, pz, R, R * 0.92, R, 46, R * 0.42, dk, lt, rnd, 0.10 * s);
    }
  }
  function addPine(sol, x, y, z, s, rnd){
    const dk = [0.09, 0.27, 0.17], lt = [0.26, 0.53, 0.27], tiers = 5;
    sol.lathe([[0.07 * s, 0, C.trunkD], [0.05 * s, 0.4 * s, C.trunk]], 6, x, y, z);
    for(let i = 0; i < tiers; i++){
      const u = i / tiers, r = (0.44 - u * 0.33) * s, y0 = (0.26 + u * 0.98) * s, h = 0.40 * s;
      sol.lathe([[r * 0.35, y0 + 0.05 * s, dk], [r, y0 - 0.05 * s, mixC(dk, lt, 0.75), 1], [r * 0.62, y0 + h * 0.30, mixC(dk, lt, 0.45), 0.5], [0.004, y0 + h, mixC(dk, lt, 0.25)]], 14, x, y, z, { star: 0.13, rot: rnd() * 3 });
    }
  }
  function addRock(sol, x, y, z, s, rnd){
    sol.blob(x, y, z, s * (0.9 + rnd() * 0.4), s * (0.55 + rnd() * 0.3), s * (0.9 + rnd() * 0.3), 9, (ny) => mixC(C.rockD, C.rock, clamp(0.55 + ny * 0.5, 0, 1)), 0.9, x * 3.1 + z);
  }
  function addHouse(sol, x, y, z, s, ry, roof){
    const cs = Math.cos(ry), sn = Math.sin(ry), at = (lx, lz) => [x + (lx * cs + lz * sn) * s, z + (-lx * sn + lz * cs) * s];
    const b = (lx, ly, lz, sx, sy, sz, c) => { const p = at(lx, lz); sol.box(p[0], y + ly * s, p[1], sx * s, sy * s, sz * s, ry, c); };
    b(0, 0.05, 0, 1.30, 0.22, 0.98, C.rock); b(0, 0.40, 0, 1.16, 0.62, 0.84, C.white);
    sol.gable(x, y + 0.70 * s, z, 1.44 * s, 0.50 * s, 1.16 * s, ry, roof, C.white);
    b(0.36, 1.02, -0.16, 0.16, 0.46, 0.16, C.redD); b(0.36, 1.27, -0.16, 0.21, 0.06, 0.21, C.rock);
    b(0, 0.32, 0.43, 0.24, 0.46, 0.04, C.wood); b(0, 0.57, 0.44, 0.32, 0.05, 0.06, C.trunkD);
    for(const lx of [-0.36, 0.36]){ b(lx, 0.45, 0.43, 0.22, 0.22, 0.03, C.glass); b(lx, 0.45, 0.445, 0.025, 0.22, 0.03, C.trunk); b(lx, 0.45, 0.445, 0.22, 0.025, 0.03, C.trunk); b(lx, 0.31, 0.46, 0.27, 0.06, 0.09, C.wood); }
    for(let i = 0; i < 3; i++) b(0, 0.02, 0.56 + i * 0.17, 0.26, 0.05, 0.13, C.sand);
  }

  const chimneys = [];
  // one island = heightfield terrain + trees, rocks and an optional building, merged into two meshes
  function buildIsland(ultra, world, spec, idx){
    const rnd = rngFrom(idx * 97 + 13), sol = new MB(), lf = new MB();
    const cx = MAP.x + Math.cos(spec.ang) * spec.rad, cz = MAP.z + Math.sin(spec.ang) * spec.rad;
    const R = (th) => 1 + (fbm(Math.cos(th) * 1.4 + idx * 3.7 + 9, Math.sin(th) * 1.4 + idx + 9, 3) - 0.5) * 0.75;
    const RX = spec.sx * 0.5, RZ = spec.sz * 0.5;
    const height = (x, z) => {
      const th = Math.atan2(z / RZ, x / RX), r = Math.hypot(x / RX, z / RZ) / R(th), n = fbm(x * 0.75 + idx * 5 + 40, z * 0.75 + 40, 4);
      let h = mix(-2.6, 0.10, sstep(1.34, 0.90, r)) + sstep(0.92, 0.70, r) * 0.22;
      h += sstep(0.78, 0.10, r) * spec.h * (0.22 + n * 0.75) * (spec.feature === 'trees' ? 1.1 : 0.62);
      return { h, r, n };
    };
    sol.surface(46, 46, (u, v) => {
      const x = (u - 0.5) * RX * 3.1, z = (v - 0.5) * RZ * 3.1, q = height(x, z);
      return { p: [x, q.h, z], c: (ny) => {
        let c = mixC(C.wet, C.sand, sstep(-0.10, 0.10, q.h));
        c = mixC(c, mixC(mixC(C.g1, C.g2, sstep(0.3, 0.55, q.n)), C.g3, sstep(0.55, 0.75, q.n)), sstep(0.17, 0.25, q.h + (q.n - 0.5) * 0.08));
        return mixC(c, mixC(C.rockD, C.rock, q.n), sstep(0.80, 0.62, ny));
      } };
    });
    let chim = null;
    const top = height(0, 0).h, face = Math.atan2(-Math.cos(spec.ang), -Math.sin(spec.ang)), keep = [];
    if(spec.feature === 'cottage'){ addHouse(sol, 0, top - 0.06, 0, 1.15, face + 0.25, idx % 2 ? C.red : C.blue); keep.push([0, 0, 1.25]); chim = [0, top + 1.30 * 1.15, 0, face + 0.25]; }
    if(spec.feature === 'windmill'){
      sol.lathe([[0.56, -0.2, C.rock], [0.55, 0.16, C.rock], [0.50, 0.17, C.white], [0.34, 1.62, C.white], [0.44, 1.62, C.trunk], [0.45, 1.72, C.red], [0.26, 2.0, C.red], [0.01, 2.22, C.redD]], 16, 0, top, 0);
      const f = [Math.sin(face), Math.cos(face)];
      sol.box(f[0] * 0.50, top + 0.32, f[1] * 0.50, 0.24, 0.46, 0.08, face, C.wood); sol.box(f[0] * 0.42, top + 0.98, f[1] * 0.42, 0.17, 0.22, 0.07, face, C.glass);
      keep.push([0, 0, 0.9]);
    }
    if(spec.feature === 'lighthouse'){
      sol.lathe([[0.70, -0.2, C.rock], [0.68, 0.14, C.rock], [0.52, 0.15, C.white], [0.47, 0.72, C.white], [0.47, 0.72, C.red], [0.43, 1.28, C.red], [0.43, 1.28, C.white], [0.39, 1.84, C.white], [0.39, 1.84, C.red], [0.35, 2.36, C.red], [0.50, 2.40, C.trunkD], [0.50, 2.48, C.trunkD], [0.27, 2.49, C.glass], [0.27, 2.86, C.glass], [0.40, 2.86, C.redD], [0.22, 3.08, C.red], [0.02, 3.26, C.red]], 18, 0, top, 0);
      addHouse(sol, 1.05, height(1.05, 0.3).h - 0.05, 0.3, 0.55, face, C.red); keep.push([0, 0, 0.95], [1.05, 0.3, 0.8]);
    }
    const count = spec.feature === 'trees' ? 17 : 11; let made = 0;
    for(let t = 0; t < 260 && made < count; t++){
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.95, x = Math.cos(a) * RX * r, z = Math.sin(a) * RZ * r, q = height(x, z);
      if(q.h < 0.24 || keep.some(k => Math.hypot(x - k[0], z - k[1]) < k[2])) continue;
      const s = 0.85 + rnd() * 0.7;
      if(rnd() < 0.42) addPine(sol, x, q.h - 0.04, z, s * 1.15, rnd); else addBroadleaf(sol, lf, x, q.h - 0.04, z, s, rnd, rnd() < 0.72 ? Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 2));
      keep.push([x, z, 0.42 * s]); made++;
    }
    for(let t = 0; t < 9; t++){ const a = rnd() * TAU, r = (0.92 + rnd() * 0.22) * R(a); addRock(sol, Math.cos(a) * RX * r, -0.04, Math.sin(a) * RZ * r, 0.10 + rnd() * 0.22, rnd); }
    const node = new Laya.Sprite3D('ScenicIsland_' + idx); node.transform.position = V3(cx, -0.13, cz); ultra.addChild(node);
    if(chim){ const cs = Math.cos(chim[3]), sn = Math.sin(chim[3]), lx = 0.36 * 1.15, lz = -0.16 * 1.15; chimneys.push({ node, x: lx * cs + lz * sn, y: chim[1] + 0.05, z: -lx * sn + lz * cs }); }
    sprite(sol.mesh(), mats.solid, node, 'terrain'); if(lf.n) sprite(lf.mesh(), mats.wind, node, 'leaves');
    shoreStamp(cx, cz, Math.max(RX, RZ) * 1.6, (x, z) => { const th = Math.atan2(z / RZ, x / RX); return (Math.hypot(x / RX, z / RZ) / R(th) - 0.93) * Math.min(RX, RZ); });

    if(spec.feature === 'windmill'){
      const hub = new Laya.Sprite3D('Hub'), piv = new Laya.Sprite3D('HubPivot'), hb = new MB();
      piv.transform.localPosition = V3(Math.sin(face) * 0.52, top + 1.55, Math.cos(face) * 0.52); piv.transform.localRotationEuler = V3(0, face * 180 / PI, 0);
      hb.box(0, 0, 0, 0.16, 0.16, 0.18, 0, C.trunkD);
      for(let b = 0; b < 4; b++){
        const a = b * PI / 2, ux = Math.sin(a), uy = Math.cos(a), vx = Math.cos(a), vy = -Math.sin(a);
        const strip = (l0, l1, w0, w1, z, c) => { const id = [[l0, w0], [l1, w0], [l1, w1], [l0, w1]].map(([l, w]) => hb.vert(ux * l + vx * w, uy * l + vy * w, z, 0, 0, 1, c)); hb.i.push(id[0], id[1], id[2], id[0], id[2], id[3]); };
        strip(0.05, 1.28, -0.03, 0.03, 0.07, C.trunk); strip(0.26, 1.24, 0.03, 0.27, 0.06, C.white);
        for(let q = 0; q < 5; q++) strip(0.30 + q * 0.22, 0.32 + q * 0.22, 0.03, 0.27, 0.08, C.wood);
      }
      const hs = sprite(hb.mesh(), mats.solidDS, hub, 'sails'); hs.transform.localPosition = V3(0, 0, 0.06);
      piv.addChild(hub); node.addChild(piv);
      world.windmills.push({ hub, speed: 26 + rnd() * 12, ang: rnd() * 360 });
    }
  }

  // continuous ridged mountain ranges replacing the old single cones
  function buildMountains(ultra){
    const range = (r0, r1, H, seed, haze) => {
      const mb = new MB(), hz = [0.56, 0.72, 0.86];
      mb.surface(260, 16, (u, v) => {
        const a = u * TAU, ca = Math.cos(a), sa = Math.sin(a), r = mix(r0, r1, v), x = ca * r, z = sa * r;
        const gate = sstep(0.36, 0.60, fbm(ca * 2.1 + seed, sa * 2.1 + seed, 3)), n = 1 - Math.abs(fbm(x * 0.075 + seed, z * 0.075 + seed * 2, 4) * 2 - 1), n2 = fbm(x * 0.22 + seed, z * 0.22, 3);
        const y = -1.2 + gate * Math.sin(PI * Math.pow(v, 0.8)) * H * (0.22 + n * n * 0.85 + (n2 - 0.5) * 0.35);
        return { p: [x, y, z], c: (ny) => {
          let c = mixC([0.20, 0.42, 0.22], [0.40, 0.58, 0.28], n2);
          c = mixC(c, mixC([0.38, 0.38, 0.44], [0.58, 0.55, 0.54], n2), Math.max(sstep(H * 0.26, H * 0.48, y + (n2 - 0.5) * 3), sstep(0.62, 0.44, ny)));
          c = mixC(c, C.snow, sstep(H * 0.52, H * 0.66, y + (n2 - 0.5) * H * 0.3) * sstep(0.20, 0.45, ny));
          return mixC(c, hz, haze);
        } };
      });
      const s = sprite(mb.mesh(), mats.solidDS, ultra, 'MountainRange'); s.transform.position = V3(MAP.x, 0, MAP.z);
    };
    range(58, 88, 15, 3.3, 0.05); range(100, 145, 32, 11.9, 0.22);
  }

  function buildClouds(root, world){
    const lit = [1, 1, 1], dark = [0.72, 0.80, 0.92];
    for(let i = 0; i < 10; i++){
      const rnd = rngFrom(i + 400), mb = new MB(), W = 3.4 + rnd() * 1.8, tilt = (rnd() - 0.5) * 0.5;
      const puff = (x, y, z, r) => mb.blob(x, y, z, r * 1.12, r, r, 18, (ny) => mixC(dark, lit, sstep(-0.7, 0.35, ny)), 0.10, i * 7 + x);
      puff(tilt * W, 1.25, 0, 1.75); puff(tilt * W - 1.55, 0.75, 0.25, 1.30); puff(tilt * W + 1.65, 0.70, -0.2, 1.22);
      puff(-W * 0.92, 0.25, 0.1, 0.82); puff(W * 0.92, 0.22, 0, 0.76); puff(tilt * W + 0.5, 0.35, 0.95, 1.05);
      // squash everything under the base line so the cloud sits flat
      for(let k = 1; k < mb.v.length; k += 10) if(mb.v[k] < 0) mb.v[k] *= 0.22;
      const node = sprite(mb.mesh(), mats.cloud, root, 'Cloud_' + i), a = i / 10 * TAU + rnd() * 0.4, rad = 34 + rnd() * 48;
      world.clouds.push({ node, x: MAP.x + Math.cos(a) * rad, y: 13 + rnd() * 13, z: MAP.z + Math.sin(a) * rad, speed: 0.25 + rnd() * 0.3, bobPh: rnd() * 6.28 });
    }
  }

  function buildBoat(parent, idx){
    const mb = new MB(), hull = idx % 2 ? C.red : C.blue, sail = [[0.98, 0.95, 0.86], [0.93, 0.55, 0.36], [0.55, 0.78, 0.92]][idx % 3];
    mb.surface(12, 8, (u, v) => { const t = u * 2 - 1, w = 0.27 * Math.pow(1 - Math.pow(Math.abs(t), 2.4), 0.7), s = v * 2 - 1; return { p: [s * w, 0.05 + Math.pow(Math.abs(s), 2.2) * 0.15 + Math.pow(Math.abs(t), 3) * 0.10, t * 0.66], c: Math.abs(s) > 0.8 ? C.white : hull }; });
    mb.box(0, 0.13, 0, 0.36, 0.03, 0.72, 0, C.wood); mb.lathe([[0.022, 0.1, C.trunk], [0.016, 1.35, C.trunk]], 6, 0, 0, 0.05);
    const tri = (a, b, c, col) => { const id = [a, b, c].map(p => mb.vert(p[0], p[1], p[2], 1, 0.2, 0, col)); mb.i.push(id[0], id[1], id[2]); };
    for(let k = 0; k < 6; k++){ const y0 = 0.32 + k * 0.16, y1 = y0 + 0.16, w0 = 0.60 * (1 - k / 6), w1 = 0.60 * (1 - (k + 1) / 6), b0 = 0.10 * Math.sin(k / 6 * PI), b1 = 0.10 * Math.sin((k + 1) / 6 * PI); tri([0, y0, 0.03], [b0, y0, 0.03 - w0], [b1, y1, 0.03 - w1], sail); tri([0, y0, 0.03], [b1, y1, 0.03 - w1], [0, y1, 0.03], sail); }
    tri([0, 0.32, 0.10], [0.05, 0.32, 0.56], [0, 1.15, 0.08], C.white);
    sprite(mb.mesh(), mats.solidDS, parent, 'boat');
  }

  // ---------------------------------------------------------------- living tiles: grass, flowers, leafy trees
  let atlas = null;
  function loadAtlas(){
    const key = Object.keys(VFS_URLS).find(k => /textures\/cj\.jpg$/.test(k)); if(!key) return;
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 512, 512); atlas = g.getImageData(0, 0, 512, 512).data; };
    im.src = VFS_URLS[key];
  }
  function atlasAt(u, v){ const x = clamp(Math.floor((u - Math.floor(u)) * 512), 0, 511), y = clamp(Math.floor((v - Math.floor(v)) * 512), 0, 511), i = (y * 512 + x) * 4; return [atlas[i] / 255, atlas[i + 1] / 255, atlas[i + 2] / 255]; }

  const crownCache = new Map(), skinned = new Set();
  const STYLE = {
    tree: { hit: (c) => c[1] > c[0] * 1.12 && c[1] > c[2] * 1.25, flat: 0.55, n: 230, size: 0.27, dark: [0.15, 0.40, 0.13], light: [0.56, 0.79, 0.27] },
    bush: { hit: (c) => c[1] > c[0] * 1.05 && c[1] > c[2] * 1.2, flat: 0.30, n: 170, size: 0.24, dark: [0.17, 0.43, 0.14], light: [0.60, 0.82, 0.30] }
  };
  // finds round green canopies inside an original tree mesh and returns a matching leaf shell
  function crownFor(mesh, kind, scale){
    if(crownCache.has(mesh)) return crownCache.get(mesh);
    const S = STYLE[kind];
    let out = null;
    try {
      const pos = [], uv = [], idx = []; mesh.getPositions(pos); mesh.getUVs(uv, 0);
      const ib = mesh.getIndices(); for(let i = 0; i < ib.length; i++) idx.push(ib[i]);
      if(pos.length && pos.length === uv.length){
        const green = uv.map(t => { return S.hit(atlasAt(t.x, t.y)); });
        const par = pos.map((_, i) => i), find = (i) => { while(par[i] !== i){ par[i] = par[par[i]]; i = par[i]; } return i; }, weld = {};
        pos.forEach((p, i) => { if(!green[i]) return; const k = p.x.toFixed(4) + '_' + p.y.toFixed(4) + '_' + p.z.toFixed(4); if(k in weld) par[find(i)] = find(weld[k]); else weld[k] = i; });
        for(let t = 0; t < idx.length; t += 3){ const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]; if(green[a] && green[b] && green[c]){ par[find(a)] = find(b); par[find(b)] = find(c); } }
        const groups = {}; pos.forEach((p, i) => { if(green[i]){ const id = kind === 'tree' ? find(i) : 0; (groups[id] = groups[id] || []).push(p); } });
        const mb = new MB(), rnd = rngFrom(pos.length);
        for(const g of Object.values(groups)){
          if(g.length < 24) continue;
          const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for(const p of g){ [p.x, p.y, p.z].forEach((q, k) => { lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }); }
          const r = lo.map((l, k) => (hi[k] - l) / 2), big = Math.max(...r), small = Math.min(...r);
          if(small < big * S.flat) continue;
          mb.leaves(lo[0] + r[0], lo[1] + r[1], lo[2] + r[2], r[0] * 0.98, r[1] * 0.98, r[2] * 0.98, big * scale < 0.13 && kind === 'tree' ? 90 : S.n, big * S.size * (big * scale < 0.13 && kind === 'tree' ? 1.5 : 1), S.dark, S.light, rnd, kind === 'tree' ? 0.02 : 0.004);
          mb.size = Math.max(mb.size || 0, big);
        }
        if(mb.n) out = { mesh: mb.mesh(), size: mb.size };
      }
    } catch(e){ console.warn('crown', e); }
    crownCache.set(mesh, out); return out;
  }
  // the haystack prop was a bare stepped cone; swap in round straw bales like the ones on the title art
  let bales = null;
  function baleMesh(){
    if(bales) return bales;
    const mb = new MB(), hay = [1.0, 0.86, 0.40], hayD = [0.93, 0.68, 0.22], core = [0.80, 0.55, 0.18], twine = [0.86, 0.36, 0.20];
    const bale = (cx, cy, cz, r, len, ry) => {
      const cs = Math.cos(ry), sn = Math.sin(ry), P = (l, a, rr) => [cx + l * cs + Math.cos(a) * rr * sn, cy + Math.sin(a) * rr, cz - l * sn + Math.cos(a) * rr * cs];
      const N = 22, rows = [[-0.5, 0.93, hayD], [-0.44, 1, hay], [-0.27, 1, hay], [-0.265, 1.025, twine], [-0.20, 1.025, twine], [-0.195, 1, hay], [0.195, 1, hay], [0.20, 1.025, twine], [0.265, 1.025, twine], [0.27, 1, hay], [0.44, 1, hay], [0.5, 0.93, hayD]];
      const id = rows.map(([l, k, c]) => { const row = []; for(let i = 0; i <= N; i++){ const a = i / N * TAU, q = P(l * len, a, r * k), t = 0.86 + 0.14 * (i % 2); row.push(mb.vert(q[0], q[1], q[2], Math.cos(a) * sn, Math.sin(a), Math.cos(a) * cs, [c[0] * t, c[1] * t, c[2] * t])); } return row; });
      for(let j = 0; j + 1 < id.length; j++) for(let i = 0; i < N; i++) mb.quad(id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j + 1][i]);
      // rolled ends: a spiral of light and dark straw
      for(const d of [-1, 1]){
        const R = 10, end = []; for(let k = 0; k <= R; k++){ const row = []; for(let i = 0; i <= N; i++){ const a = i / N * TAU, q = P(d * len * 0.5, a, r * 0.93 * Math.max(0.01, k / R)), w = ((k * 0.5 + i / N) % 1 + 1) % 1; row.push(mb.vert(q[0], q[1], q[2], d * cs, 0, -d * sn, k < 2 ? core : mixC(hayD, hay, w < 0.5 ? 1 : 0.1))); } end.push(row); }
        for(let k = 0; k < R; k++) for(let i = 0; i < N; i++) mb.quad(end[k][i], end[k][i + 1], end[k + 1][i + 1], end[k + 1][i]);
      }
    };
    bale(-0.018, 0.070, -0.040, 0.058, 0.094, 0.5); bale(0.052, 0.050, 0.062, 0.038, 0.066, -0.55);
    return bales = mb.mesh();
  }
  // runs the moment a tile appears; the slower leaf and grass dressing follows tile by tile
  function swapHay(node, depth){
    if(!node || depth > 9 || node.destroyed) return;
    if(/^cj_caoduo/.test(node.name) && node.meshRenderer && !skinned.has(node)) { dressTrees(node, 0); return; }
    for(let i = 0; i < node.numChildren; i++) swapHay(node.getChildAt(i), depth + 1);
  }
  function dressTrees(node, depth){
    if(!node || depth > 9 || node.destroyed || /^pf|^enh|LivingWorld/.test(node.name)) return;
    const mf = node.meshFilter;
    if(mf && mf.sharedMesh && node.meshRenderer && !skinned.has(node)){
      skinned.add(node);
      if(/^cj_caoduo/.test(node.name)){ const b = sprite(baleMesh(), mats.hay, node, 'pfBale', true); b.transform.localRotationEuler = V3(0, hash(Math.round(node.transform.position.x * 9), Math.round(node.transform.position.z * 9)) * 90 - 45, 0); node.meshRenderer.enable = false; return; }
      const mt = node.meshRenderer.sharedMaterial, vc = mf.sharedMesh.vertexCount;
      if(mt && /^cj(\(|$)|gn_|guoshu|shu/.test(mt.name || '') && vc > 30 && vc < 6000 && mf.sharedMesh._isReadable !== false && !/^model$|road/.test(node.name)){
        const kind = /caoduo/.test(node.name) ? null : /caodui/.test(node.name) ? 'bush' : 'tree', ws = node.transform.getWorldLossyScale(), cr = kind && crownFor(mf.sharedMesh, kind, ws.y);
        if(cr && cr.size * ws.y > (kind === 'tree' ? 0.05 : 0.02)) { const lf = sprite(cr.mesh, mats.wind, node, 'pfLeaves'); lf.meshRenderer.receiveShadow = true; leafNodes.push(lf); }
      }
    }
    for(let i = 0; i < node.numChildren; i++) dressTrees(node.getChildAt(i), depth + 1);
  }

  const G = 28;
  function occupancy(block){
    const occ = new Uint8Array(G * G), o = block.transform.position, v = V3(0, 0, 0);
    const cell = (x) => Math.floor((x + 0.5) * G);
    const visit = (n, d) => {
      if(d > 7 || !n.active || /^pf|^enh/.test(n.name)) return;
      const mf = n.meshFilter;
      if(d > 0 && n.name !== 'model' && mf && mf.sharedMesh && n.meshRenderer && mf.sharedMesh._isReadable !== false && mf.sharedMesh.vertexCount < 5000){
        const pos = []; mf.sharedMesh.getPositions(pos); const ib = mf.sharedMesh.getIndices(), wm = n.transform.worldMatrix;
        const w = pos.map(p => { Laya.Vector3.transformCoordinate(p, wm, v); return [v.x - o.x, v.z - o.z, v.y]; });
        for(let t = 0; t < ib.length; t += 3){
          const a = w[ib[t]], b = w[ib[t + 1]], c = w[ib[t + 2]]; if(Math.min(a[2], b[2], c[2]) > 0.14) continue;
          const x0 = Math.max(0, cell(Math.min(a[0], b[0], c[0]))), x1 = Math.min(G - 1, cell(Math.max(a[0], b[0], c[0]))), z0 = Math.max(0, cell(Math.min(a[1], b[1], c[1]))), z1 = Math.min(G - 1, cell(Math.max(a[1], b[1], c[1])));
          const D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          for(let z = z0; z <= z1; z++) for(let x = x0; x <= x1; x++){
            if(Math.abs(D) < 1e-7){ occ[z * G + x] = 1; continue; }
            const px = (x + 0.5) / G - 0.5 - a[0], pz = (z + 0.5) / G - 0.5 - a[1], s = (px * (c[1] - a[1]) - (c[0] - a[0]) * pz) / D, q = ((b[0] - a[0]) * pz - px * (b[1] - a[1])) / D;
            if(s >= -0.06 && q >= -0.06 && s + q <= 1.06) occ[z * G + x] = 1;
          }
        }
      }
      for(let i = 0; i < n.numChildren; i++) visit(n.getChildAt(i), d + 1);
    };
    visit(block, 0);
    return occ;
  }
  const PETALS = [[1.0, 0.96, 0.92], [1.0, 0.80, 0.24], [0.98, 0.50, 0.62], [0.68, 0.56, 0.96], [1.0, 0.46, 0.34]];
  function growTile(block, x, z, teal){
    const old = block.getChildByName('pfGrass'); if(old) old.destroy();
    const occ = occupancy(block), rnd = rngFrom(Math.round(x * 131 + z * 7919 + 5000)), mb = new MB(), seed = 60;
    const base = teal ? [0.24, 0.56, 0.39] : [0.32, 0.58, 0.16], tipA = teal ? [0.36, 0.72, 0.50] : [0.50, 0.75, 0.24], tipB = teal ? [0.52, 0.84, 0.60] : [0.68, 0.84, 0.34];
    const free = (px, pz) => { const cx = Math.floor((px + 0.5) * G), cz = Math.floor((pz + 0.5) * G); for(let b = -1; b <= 1; b++) for(let a = -1; a <= 1; a++){ const q = cx + a, w = cz + b; if(q >= 0 && w >= 0 && q < G && w < G && occ[w * G + q]) return false; } return true; };
    const blade = (px, pz, h, a, bend, c0, c1) => {
      const w = 0.0062 + rnd() * 0.003, cx = Math.cos(a) * w, cz = Math.sin(a) * w, lx = -Math.sin(a) * bend, lz = Math.cos(a) * bend;
      const A = mb.vert(px - cx, 0, pz - cz, 0, 1, 0, c0, 0), B = mb.vert(px + cx, 0, pz + cz, 0, 1, 0, c0, 0), D = mb.vert(px + lx, h, pz + lz, 0, 1, 0, c1, h * 0.35);
      mb.i.push(A, B, D);
    };
    for(let t = 0; t < 420; t++){
      const px = rnd() - 0.5, pz = rnd() - 0.5, n = fbm((x + px) * 2.3 + seed, (z + pz) * 2.3 + seed, 3);
      if(rnd() > sstep(0.30, 0.62, n) + 0.14 || !free(px, pz)) continue;
      const tall = 0.014 + n * 0.030 + (rnd() < 0.05 ? 0.026 : 0), tip = mixC(tipA, tipB, rnd()), k = 4 + Math.floor(rnd() * 3);
      for(let q = 0; q < k; q++) blade(px + (rnd() - 0.5) * 0.026, pz + (rnd() - 0.5) * 0.026, tall * (0.7 + rnd() * 0.6), rnd() * TAU, (rnd() - 0.3) * 0.022, base, tip);
    }
    const patches = Math.floor(rnd() * 3.2);
    for(let f = 0; f < patches; f++){
      const fx = rnd() - 0.5, fz = rnd() - 0.5, col = PETALS[Math.floor(rnd() * PETALS.length)], cnt = 4 + Math.floor(rnd() * 5);
      for(let q = 0; q < cnt; q++){
        const px = fx + (rnd() - 0.5) * 0.2, pz = fz + (rnd() - 0.5) * 0.2; if(Math.abs(px) > 0.5 || Math.abs(pz) > 0.5 || !free(px, pz)) continue;
        const h = 0.035 + rnd() * 0.03, r = 0.011 + rnd() * 0.005, w = h * 0.35; blade(px, pz, h, rnd() * TAU, 0, base, tipA);
        const cc = mb.vert(px, h, pz, 0, 1, 0, [1, 0.82, 0.25], w);
        for(let p = 0; p < 5; p++){ const a0 = p / 5 * TAU, a1 = a0 + TAU / 5 * 0.5, a2 = a0 + TAU / 5; const A = mb.vert(px + Math.cos(a0) * r * 0.45, h, pz + Math.sin(a0) * r * 0.45, 0, 1, 0, col, w), B = mb.vert(px + Math.cos(a1) * r, h + r * 0.35, pz + Math.sin(a1) * r, 0, 1, 0, col, w), D = mb.vert(px + Math.cos(a2) * r * 0.45, h, pz + Math.sin(a2) * r * 0.45, 0, 1, 0, col, w); mb.i.push(cc, A, B, cc, B, D); }
      }
    }
    if(!mb.n) return;
    const s = sprite(mb.mesh(), mats.wind, null, 'pfGrass'); s.meshRenderer.receiveShadow = true;
    block.addChild(s); s.transform.position = V3(x, 0.001, z); s.transform.rotationEuler = V3(0, 0, 0);
  }

  const tiles = new Map(); let lastScan = -9, scans = 0;
  function signature(n, d){ let s = n.active ? 1 : 0; if(d < 4) for(let i = 0; i < n.numChildren; i++){ const c = n.getChildAt(i); if(!/^pf|^enh/.test(c.name)) s += 1 + signature(c, d + 1); } return s; }
  let detail = 1; const leafNodes = [];
  // near tiles get grass and leaf shells; far away the original smooth canopies read the same
  function cullDetail(cam){
    if(!cam) return; const p = cam.transform.position, gr = 7.5 * detail, lr = 6 * detail;
    for(const e of tiles.values()){ const g = e.node.destroyed ? null : e.node.getChildByName('pfGrass'); if(g) g.active = Math.hypot(p.x - e.x, p.y, p.z - e.z) < gr; }
    for(let i = leafNodes.length - 1; i >= 0; i--){ const n = leafNodes[i]; if(n.destroyed){ leafNodes.splice(i, 1); continue; } const q = n.parent.transform.position; n.active = Math.hypot(p.x - q.x, p.y, p.z - q.z) < lr; }
  }
  // grows/refreshes tiles within a small time budget per call so unlocking land never hitches
  function tendTiles(dic, t, scene){
    if(!dic) return;
    if(!atlas){ for(const k in dic) if(dic[k] && dic[k].blockModel) swapHay(dic[k].blockModel, 0); return; }
    const now = performance.now() / 1000, t0 = now;
    if(now - lastScan > (scans < 24 ? 0.25 : 1.2)){
      if(tiles.size) scans++;
      lastScan = now; let gone = false;
      for(const [k, e] of tiles) if(!dic[k] || dic[k].blockModel !== e.node || e.node.destroyed){ tiles.delete(k); gone = true; }
      if(gone) SH.data.set(SH.base);
      for(const k in dic){
        const e = dic[k], node = e && e.blockModel; if(!node || node.destroyed) continue;
        let rec = tiles.get(k); if(!rec){ rec = { node, sig: -1, x: e.x, z: e.z, fresh: true }; tiles.set(k, rec); }
        if((rec.fresh || gone) && !/Bri(d)?ge/.test(node.name)) shoreStamp(rec.x, rec.z, 0.6, (x, z) => { const qx = Math.max(Math.abs(x) - 0.56, 0), qz = Math.max(Math.abs(z) - 0.56, 0); return Math.hypot(qx, qz); });
        rec.fresh = false; const sg = signature(node, 0); if(sg !== rec.sig){ rec.sig = sg; rec.dirty = true; swapHay(node, 0); }
      }
      shoreUpload();
    }
    for(const rec of tiles.values()) if(rec.dirty){
      rec.dirty = false;
      try { dressTrees(rec.node, 0); if(!/^Switch|Bri(d)?ge/.test(rec.node.name)){ const m = rec.node.getChildByName('model'), mt = m && m.meshRenderer && m.meshRenderer.sharedMaterial; growTile(rec.node, rec.x, rec.z, !!(mt && /cj-2/.test(mt.name))); } } catch(e){ console.warn('tile', e); }
      if(performance.now() / 1000 - t0 > 0.008) break;
    }
  }

  // ---------------------------------------------------------------- guide arrows
  let guide = null, chevron = null;
  function restyleArrows(scene){
    const gold = litMat({ gloss: 0.2 }); gold.albedoColor = V4(1.55, 1.5, 1.45, 1);
    const va = scene.getChildByName('VerticalArrow'), find = (n) => { if(n.meshFilter && n.meshFilter.sharedMesh) return n; for(let i = 0; i < n.numChildren; i++){ const r = find(n.getChildAt(i)); if(r) return r; } return null; };
    const v = va && find(va);
    if(v){
      const b = v.meshFilter.sharedMesh.bounds, lo = b.getMin(), hi = b.getMax(), ext = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z], ax = ext.indexOf(Math.max(...ext)), L = ext[ax];
      // chunky flat arrow (outline + face), slowly spinning
      const mb = new MB(), shape = [[0, 0], [0.30, 0.34], [0.30, 0.48], [0.14, 0.48], [0.14, 0.92], [-0.14, 0.92], [-0.14, 0.48], [-0.30, 0.48], [-0.30, 0.34]];
      const slab = (grow, half, face, side) => {
        const cy = 0.5, P = shape.map(([x, y]) => [x * (1 + grow) * L, (cy + (y - cy) * (1 + grow * 0.7)) * L]), T = [[0, 1, 8], [1, 2, 7], [1, 7, 8], [3, 4, 5], [3, 5, 6]];
        for(const z of [1, -1]){ const id = P.map(p => mb.vert(p[0], p[1], z * half * L, 0, 0, z, face)); T.forEach(t => mb.tri(id[t[0]], id[t[1]], id[t[2]])); }
        for(let k = 0; k < P.length; k++){ const a = P[k], b = P[(k + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l; mb.quad(mb.vert(a[0], a[1], -half * L, nx, ny, 0, side), mb.vert(b[0], b[1], -half * L, nx, ny, 0, side), mb.vert(b[0], b[1], half * L, nx, ny, 0, side), mb.vert(a[0], a[1], half * L, nx, ny, 0, side)); }
      };
      slab(0.34, 0.085, [1, 0.98, 0.92], [0.93, 0.84, 0.68]); slab(0, 0.115, [1.0, 0.70, 0.16], [0.90, 0.48, 0.08]);
      const s = sprite(mb.mesh(), gold, v.parent, 'pfPin'); s.transform.localPosition = v.transform.localPosition; v.meshRenderer.enable = false; { const q = v.transform.localScale; s.transform.localScale = V3(q.x * 0.8, q.y * 0.8, q.z * 0.8); } guide = s;
    }
    const ch = scene.getChildByName('Character'), ha = ch && ch.getChildByName('HorizontalArrow'), hm = ha && ha.getChildByName('model');
    if(hm && hm.meshRenderer){
      // flat double chevron gliding over the grass, pointing the way (+z)
      const mb = new MB(), V = (z, w, t, y, c) => { const L = [[0, z], [-w, z - w * 0.8], [-w, z - w * 0.8 - t], [0, z - t], [w, z - w * 0.8 - t], [w, z - w * 0.8]].map(([x, q]) => mb.vert(x, y, q, 0, 1, 0, c)); mb.quad(L[0], L[1], L[2], L[3]); mb.quad(L[0], L[3], L[4], L[5]); };
      for(const [z, w] of [[0.115, 0.060], [0.060, 0.048]]){ V(z + 0.008, w + 0.007, 0.042, 0, [1, 1, 0.96]); V(z, w, 0.026, 0.002, [1.0, 0.62, 0.10]); }
      const cm = new Laya.UnlitMaterial(); cm.enableVertexColor = true; cm.cull = Laya.RenderState.CULL_NONE;
      const c = sprite(mb.mesh(), cm, ha, 'pfChevron'); c.transform.localPosition = V3(0, 0.055, 0.10); hm.meshRenderer.enable = false; chevron = c;
    }
  }

  // ---------------------------------------------------------------- farmer gear (rides on the original skeleton)
  const bone = (n, name) => { if(n.name === name) return n; for(let i = 0; i < n.numChildren; i++){ const r = bone(n.getChildAt(i), name); if(r) return r; } return null; };
  function dressFarmer(scene){
    const ch = scene.getChildByName('Character'), model = ch && ch.getChildByName('model'); if(!model) return;
    const q = model.transform.rotationEuler.y, o = ch.transform.position;
    const warm = (n) => { const r = n.skinnedMeshRenderer, m = r && r.sharedMaterial; if(m && m.albedoColor) m.albedoColor = V4(1.24, 1.11, 1.02, 1); for(let i = 0; i < n.numChildren; i++) warm(n.getChildAt(i)); }; warm(model);
    // pose: offsets in the farmer's own space (x right, y up, z forward), pinned to a bone
    const pin = (mb, boneName, name) => {
      const b = bone(model, boneName); if(!b) return;
      const s = sprite(mb.mesh(), mats.gear, null, name, true); scene.addChild(s);
      s.transform.position = V3(o.x, o.y, o.z); s.transform.rotationEuler = V3(0, q, 0);
      const wm = s.transform.worldMatrix.clone(); b.addChild(s); s.transform.worldMatrix = wm;
    };
    const wick = [0.74, 0.50, 0.26], wickD = [0.52, 0.32, 0.15], strap = [0.45, 0.25, 0.13];
    const pack = new MB(), z = -0.052;
    pack.lathe([[0.001, 0.078, wickD], [0.026, 0.078, wickD], [0.029, 0.088, wick], [0.030, 0.096, wickD], [0.032, 0.104, wick], [0.033, 0.112, wickD], [0.035, 0.120, wick], [0.036, 0.128, wickD], [0.040, 0.131, wick], [0.040, 0.138, wick], [0.034, 0.138, wickD], [0.032, 0.126, wickD], [0.001, 0.126, wickD]], 16, 0, 0, z);
    // carrots and leaves peeking out
    for(const [x, d, h] of [[-0.012, 0.006, 0.030], [0.013, 0.002, 0.026], [0.001, -0.014, 0.022]]){ pack.lathe([[0.004, 0.118, [0.90, 0.42, 0.10]], [0.0095, 0.118 + h * 0.5, [1.0, 0.55, 0.16]], [0.001, 0.120 + h, [1.0, 0.55, 0.16]]], 8, x, 0, z + d); pack.leaves(x, 0.124 + h, z + d, 0.006, 0.011, 0.006, 9, 0.008, [0.16, 0.45, 0.14], [0.50, 0.80, 0.26], rngFrom(7), 0); }
    for(const x of [-0.021, 0.021]) pack.box(x, 0.112, z + 0.030, 0.006, 0.040, 0.008, 0, strap);
    // snug fit: scale around the shoulder-blade point
    for(let i = 0; i < pack.v.length; i += 10){ pack.v[i] *= 0.68; pack.v[i + 1] = 0.112 + (pack.v[i + 1] - 0.112) * 0.68; pack.v[i + 2] = -0.022 + (pack.v[i + 2] + 0.022) * 0.68; }
    pin(pack, 'Bip001 Spine1', 'pfPack');
  }

  // ---------------------------------------------------------------- wildlife: ducks near the farm, leaping dolphins, chimney smoke
  const SEA = -0.13, ducks = [], pods = [], smoke = []; let pond = null, pondT = 0;
  function buildWildlife(root){
    const W = [0.98, 0.97, 0.93], O = [1.0, 0.58, 0.12], K = [0.12, 0.12, 0.14], Y = [1.0, 0.84, 0.28];
    const duck = (body, wing) => { const m = new MB(); m.blob(0, 0.030, 0, 0.044, 0.036, 0.066, 14, () => body, 0, 1); m.blob(0, 0.050, -0.062, 0.018, 0.013, 0.026, 8, () => body, 0, 1);
      m.blob(0, 0.070, 0.044, 0.018, 0.034, 0.018, 10, () => body, 0, 1); m.blob(0, 0.104, 0.050, 0.027, 0.026, 0.028, 12, () => body, 0, 1); m.blob(0, 0.098, 0.082, 0.015, 0.006, 0.017, 8, () => O, 0, 1);
      for(const d of [-1, 1]){ m.blob(d * 0.022, 0.110, 0.066, 0.005, 0.006, 0.005, 6, () => K, 0, 1); m.blob(d * 0.040, 0.040, -0.008, 0.012, 0.022, 0.044, 10, () => wing, 0, 1); } return m.mesh(); };
    const big = duck(W, [0.88, 0.87, 0.84]), small = duck(Y, [0.94, 0.72, 0.18]);
    const wake = new MB(); for(let k = 0; k < 24; k++){ const q = [[k, 0.066], [k + 1, 0.066], [k + 1, 0.074], [k, 0.074]].map(([a, r]) => wake.vert(Math.cos(a / 24 * TAU) * r, 0, Math.sin(a / 24 * TAU) * r * 1.35, 0, 1, 0, [1, 1, 1])); wake.quad(q[0], q[1], q[2], q[3]); }
    const wakeMesh = wake.mesh(), foam = new Laya.UnlitMaterial(); foam.renderMode = Laya.UnlitMaterial.RENDERMODE_TRANSPARENT; foam.albedoColor = V4(1, 1, 1, 0.38);
    for(let i = 0; i < 5; i++){
      const g = new Laya.Sprite3D('pfDuck'); root.addChild(g); const b = sprite(i ? small : big, mats.solid, g, 'duck'), w = sprite(wakeMesh, foam, g, 'wake'), sz = i ? 0.62 : 1.15;
      g.transform.localScale = V3(sz, sz, sz); g.active = false; ducks.push({ g, b, w, lag: i ? 0.26 + i * 0.20 : 0, ph: i * 1.7 });
    }
    // dolphin: rings swept along z, dark back and pale belly
    const m = new MB(), B = [0.30, 0.46, 0.62], L = [0.90, 0.94, 0.97], prof = [[-0.36, 0.010, 0], [-0.30, 0.022, 0.004], [-0.20, 0.046, 0.012], [-0.06, 0.074, 0.02], [0.08, 0.080, 0.02], [0.20, 0.062, 0.014], [0.27, 0.040, 0.006], [0.30, 0.020, -0.004], [0.37, 0.012, -0.010], [0.385, 0.002, -0.010]];
    const rows = prof.map(([z, r, y]) => { const row = []; for(let k = 0; k <= 14; k++){ const a = k / 14 * TAU, sy = Math.sin(a); row.push(m.vert(Math.cos(a) * r * 0.85, y + sy * r, z, Math.cos(a), sy, 0, mixC(L, B, sstep(-0.5, 0.0, sy)))); } return row; });
    for(let j = 0; j + 1 < rows.length; j++) for(let k = 0; k < 14; k++) m.quad(rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]);
    const fin = (P, n) => { const id = P.map(p => m.vert(p[0], p[1], p[2], n[0], n[1], n[2], B)); m.tri(id[0], id[1], id[2]); };
    fin([[0, 0.085, 0.06], [0, 0.090, -0.06], [0, 0.165, -0.07]], [1, 0, 0]);
    for(const d of [-1, 1]){ fin([[0, 0.004, -0.33], [d * 0.10, 0.004, -0.43], [0, 0.004, -0.38]], [0, 1, 0]); fin([[d * 0.055, -0.02, 0.14], [d * 0.055, -0.02, 0.06], [d * 0.15, -0.07, 0.02]], [0, 1, 0]); }
    const dm = m.mesh();
    for(let i = 0; i < 3; i++){
      const g = sprite(dm, mats.solidDS, root, 'pfDolphin'), r = [0, 1].map(() => sprite(wakeMesh, foam, root, 'splash')); g.transform.localScale = V3(0.6, 0.6, 0.6); g.active = r[0].active = r[1].active = false;
      pods.push({ g, r, t: i ? 0.45 * i : 0, x: 0, z: 0, a: 0, next: 3 });
    }
    const puff = new MB(); puff.blob(0, 0, 0, 0.16, 0.15, 0.16, 12, () => [1, 1, 1], 0.12, 5); const pm = puff.mesh(), sm = new Laya.UnlitMaterial(); sm.renderMode = Laya.UnlitMaterial.RENDERMODE_TRANSPARENT; sm.albedoColor = V4(0.97, 0.97, 1, 0.42);
    for(const c of chimneys) for(let i = 0; i < 5; i++) smoke.push({ s: sprite(pm, sm, c.node, 'smoke'), c, ph: i / 5 });
  }
  const openWater = (x, z, d) => { for(const r of tiles.values()) if(Math.abs(r.x - x) < d && Math.abs(r.z - z) < d) return false; return true; };
  function updateWildlife(dt, t, scene, cam){
    const ch = scene && scene.getChildByName('Character'); if(!ch || !tiles.size || !ducks.length) return;
    const p = ch.transform.position;
    // ducks paddle a small loop on the nearest stretch of open water, clear of land and build plots
    if((pondT -= dt) <= 0){
      pondT = 2;
      if(!pond || !openWater(pond.x, pond.z, 1.9) || Math.hypot(pond.x - p.x, pond.z - p.z) > 6){
        let best = null, bd = 1e9; for(let r = 2; r <= 6; r += 0.5) for(let k = 0; k < 20; k++){ const x = p.x + Math.cos(k / 20 * TAU) * r, z = p.z + Math.sin(k / 20 * TAU) * r; if(r < bd && openWater(x, z, 1.95)){ bd = r; best = { x, z }; } }
        pond = best;
      }
    }
    for(const d of ducks){
      d.g.active = !!pond; if(!pond) continue;
      const a = (t * 0.26 - d.lag), R = 0.42 + Math.sin(a * 2) * 0.09, x = pond.x + Math.cos(a) * R, z = pond.z + Math.sin(a) * R * 0.8;
      const e = a + 0.03, R2 = 0.42 + Math.sin(e * 2) * 0.09, dx = Math.cos(e) * R2 - Math.cos(a) * R, dz = (Math.sin(e) * R2 - Math.sin(a) * R) * 0.8;
      d.g.transform.position = V3(x, SEA + 0.012 + Math.sin(t * 2.1 + d.ph) * 0.004, z); d.g.transform.rotationEuler = V3(0, Math.atan2(dx, dz) * 180 / PI, 0);
      d.b.transform.localRotationEuler = V3(Math.sin(t * 2.6 + d.ph) * 3, 0, Math.sin(t * 5 + d.ph) * 4); const k = 1 + (t * 0.7 + d.ph) % 1 * 0.5; d.w.transform.localPosition = V3(0, 0.012, -0.01); d.w.transform.localScale = V3(k, 1, k);
    }
    // a pod surfaces together, then swims off somewhere else
    const lead = pods[0]; lead.next -= dt;
    if(lead.next <= 0){
      lead.next = 9 + Math.random() * 6; const a = Math.random() * TAU, r = 6 + Math.random() * 3, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, h = a + PI / 2;
      const clear = [-1, 0, 1, 2].every(q => (!cam || Math.hypot(x - cam.transform.position.x, z - cam.transform.position.z) > 4.5) && openWater(x + Math.sin(h) * q, z + Math.cos(h) * q, 2.2)) && Math.hypot(x - MAP.x, z - MAP.z) < 14;
      if(clear) pods.forEach((o, i) => { o.a = h; o.x = x + Math.cos(h) * (i - 1) * 0.42; o.z = z - Math.sin(h) * (i - 1) * 0.42; o.t = -0.28 * i; }); else lead.next = 1;
    }
    for(const o of pods){
      if(o.t > 3) continue; o.t += dt; const u = o.t / 1.25, on = u > 0 && u < 1; o.g.active = on;
      if(on){ const s = (u - 0.5) * 1.5; o.g.transform.position = V3(o.x + Math.sin(o.a) * s, SEA - 0.16 + Math.sin(u * PI) * 0.62, o.z + Math.cos(o.a) * s); o.g.transform.rotationEuler = V3((u - 0.5) * 105, o.a * 180 / PI, 0); }
      o.r.forEach((w, i) => { const v = (o.t - (i ? 1.10 : 0.12)) / 0.9, vis = v > 0 && v < 1; w.active = vis; if(vis){ const s = (i ? 1 : -1) * 0.55, k = (1 + v * 4) * (v > 0.75 ? (1 - v) * 4 : 1); w.transform.position = V3(o.x + Math.sin(o.a) * s, SEA + 0.02, o.z + Math.cos(o.a) * s); w.transform.localScale = V3(k, 1, k); } });
    }
    for(const q of smoke){ const u = (t * 0.13 + q.ph) % 1, k = (0.35 + u * 1.5) * Math.min(1, u * 6) * (u > 0.7 ? (1 - u) / 0.3 : 1); q.s.transform.localPosition = V3(q.c.x + u * u * 1.1, q.c.y + u * 1.7, q.c.z + Math.sin(u * 5 + q.ph * 9) * 0.12); q.s.transform.localScale = V3(k, k, k); }
  }

  // ---------------------------------------------------------------- public
  let clock = 0, frame = 0;
  return {
    MB, V3, V4, rngFrom, litMat, sprite, C, materials, MAP, tiles,
    begin(scene, ultra, root, world){
      materials(); mats.solidDS = litMat(); mats.solidDS.cull = Laya.RenderState.CULL_NONE; mats.gear = litMat(); mats.gear.cull = Laya.RenderState.CULL_NONE;
      registerShaders(); shoreInit(); loadAtlas();
      skyMat = new Laya.Material(); skyMat.setShaderName('PFSky'); skyMat.renderQueue = 2400;
      const dome = sprite(Laya.PrimitiveMesh.createSphere(250, 40, 24), skyMat, root, 'pfSky'); dome.transform.position = V3(MAP.x, -4, MAP.z);
      seaMat = new Laya.Material(); seaMat.setShaderName('PFSea');
      const mb = new MB(), rings = [0]; for(let i = 1; i <= 46; i++) rings.push(Math.pow(i / 46, 2.6) * 232 + i * 0.3);
      const w = [0, 0, 0]; mb.vert(0, 0, 0, 0, 1, 0, w); const seg = 72;
      for(let r = 1; r < rings.length; r++) for(let k = 0; k < seg; k++){ const a = k / seg * TAU; mb.vert(Math.cos(a) * rings[r], 0, Math.sin(a) * rings[r], 0, 1, 0, w); }
      const id = (r, k) => 1 + (r - 1) * seg + (k % seg);
      for(let k = 0; k < seg; k++) mb.tri(0, id(1, k), id(1, k + 1));
      for(let r = 1; r < rings.length - 1; r++) for(let k = 0; k < seg; k++) mb.quad(id(r, k), id(r + 1, k), id(r + 1, k + 1), id(r, k + 1));
      this.sea = sprite(mb.mesh(), seaMat, root, 'pfSea'); this.sea.transform.position = V3(MAP.x, -0.13, MAP.z);
      const sv = seaMat._shaderValues; sv.setTexture(pid('u_Shore'), SH.tex); sv.setVector(pid('u_Area'), V4(MAP.x, MAP.z, SH.size, SH.size)); sv.setTexture(pid('u_Caustic'), Laya.Texture2D.whiteTexture);
      const old = scene.getChildByName('water');
      if(old && old.meshRenderer){ const t = old.meshRenderer.sharedMaterial && old.meshRenderer.sharedMaterial.albedoTexture; if(t) sv.setTexture(pid('u_Caustic'), t); old.meshRenderer.enable = false; }
      const specs = [
        { ang: 0.22, rad: 19.5, sx: 7.2, sz: 5.8, h: 1.4, feature: 'windmill' }, { ang: 0.85, rad: 22.0, sx: 8.6, sz: 6.6, h: 1.9, feature: 'cottage' },
        { ang: 1.48, rad: 20.5, sx: 7.0, sz: 6.0, h: 1.5, feature: 'lighthouse' }, { ang: 2.12, rad: 23.5, sx: 9.4, sz: 7.2, h: 2.6, feature: 'trees' },
        { ang: 2.75, rad: 20.5, sx: 7.4, sz: 6.2, h: 1.6, feature: 'windmill' }, { ang: 3.38, rad: 22.5, sx: 8.8, sz: 6.8, h: 2.0, feature: 'cottage' },
        { ang: 4.02, rad: 21.5, sx: 8.0, sz: 6.2, h: 2.4, feature: 'trees' }, { ang: 4.66, rad: 20.0, sx: 7.0, sz: 5.8, h: 1.4, feature: 'windmill' },
        { ang: 5.28, rad: 24.0, sx: 9.6, sz: 7.0, h: 2.1, feature: 'cottage' }, { ang: 5.88, rad: 21.5, sx: 8.0, sz: 6.4, h: 2.7, feature: 'trees' }];
      specs.forEach((s, i) => buildIsland(ultra, world, s, i));
      SH.base = SH.data.slice(); shoreUpload();
      buildMountains(ultra); buildClouds(root, world); restyleArrows(scene); buildWildlife(root); try { dressFarmer(scene); } catch(e){ console.warn('farmer', e); }
    },
    boat: buildBoat,
    // gull: tapered body plus two swept wings, pivoting at the shoulder like the original rig
    bird(body, wL, wR, i){
      if(!this.gull){
        const W = [0.97, 0.97, 0.98], G = [0.62, 0.68, 0.76], K = [0.20, 0.22, 0.27], O = [1.0, 0.62, 0.16], b = new MB();
        b.blob(0, 0, 0, 0.026, 0.024, 0.085, 10, (ny) => ny > 0.35 ? G : W, 0, 1); b.blob(0, 0.018, 0.078, 0.019, 0.019, 0.023, 8, () => W, 0, 1);
        b.blob(0, 0.014, 0.104, 0.005, 0.005, 0.015, 6, () => O, 0, 1); b.box(0, 0.004, -0.092, 0.040, 0.005, 0.040, 0, W);
        const wing = (d) => { const m = new MB(), P = [[0, 0, 0.034, G], [0, 0, -0.030, G], [0.085, 0.014, 0.046, G], [0.085, 0.014, -0.024, W], [0.175, 0.002, 0.012, K], [0.165, 0.002, -0.022, K]].map(p => m.vert(p[0] * d, p[1], p[2], 0, 1, 0, p[3])); [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4]].forEach(t => m.i.push(...t)); return m.mesh(); };
        this.gull = [b.mesh(), wing(-1), wing(1)];
      }
      sprite(this.gull[0], mats.solidDS, body, 'gull'); sprite(this.gull[1], mats.solidDS, wL, 'wing'); sprite(this.gull[2], mats.solidDS, wR, 'wing');
    },
    atmosphere(a){
      if(!skyMat) return; const day = a.day;
      setV(skyMat, 'u_Top', a.skyTop); setV(skyMat, 'u_Mid', a.skyMid); setV(skyMat, 'u_Hor', a.skyHor); setV(skyMat, 'u_SunCol', a.sun, day); setV(skyMat, 'u_CloudLit', a.cloudTop); setV(skyMat, 'u_CloudDark', a.cloudBot);
      setV(seaMat, 'u_Deep', a.seaDeep); setV(seaMat, 'u_Shallow', a.seaShallow); setV(seaMat, 'u_SkyRef', a.skyMid); setV(seaMat, 'u_FogCol', a.skyHor); setV(seaMat, 'u_SunCol', a.sun, day);
      mats.cloud.albedoColor = V4(a.cloudTop[0], a.cloudTop[1], a.cloudTop[2], 1);
    },
    sunDir(d){ setV(skyMat, 'u_SunDir', d, 0); setV(seaMat, 'u_SunDir', d, 0); },
    quality(ultra){ detail = ultra ? 1 : 0.5; },
    update(dt, t, dic, scene, cam){
      if(!mats || !skyMat) return; clock = t;
      for(const m of [mats.wind, skyMat, seaMat]) m._shaderValues.setNumber(timeId, clock);
      if(guide && !guide.destroyed && cam){ const g = guide.transform.position, c = cam.transform.position; guide.transform.rotationEuler = V3(0, Math.atan2(c.x - g.x, c.z - g.z) * 180 / PI + Math.sin(t * 2.4) * 28, 0); }
      if(chevron && !chevron.destroyed){ const k = 1 + Math.sin(t * 5) * 0.08; chevron.transform.localScale = V3(k, 1, k); }
      tendTiles(dic, t, scene); updateWildlife(dt, t, scene, cam);
      if((frame = (frame + 1) % 12) === 0) cullDetail(cam);
    }
  };
})();
