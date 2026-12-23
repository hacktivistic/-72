// Tiny synthesized sound kit, no audio files needed.
let ctx = null, master = null, sfxBus = null, musicBus = null;
export const audio = { sfx: true, music: true };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp); comp.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = audio.sfx ? 1 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = audio.music ? 0.55 : 0; musicBus.connect(master);
  startMusic();
}
export function setSfx(on) { audio.sfx = on; if (sfxBus) sfxBus.gain.value = on ? 1 : 0; }
export function setMusic(on) { audio.music = on; if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, 0.2); }

function tone({ f = 440, f2 = null, type = 'sine', dur = 0.15, vol = 0.2, at = 0, attack = 0.005, bus = sfxBus, q = 0, filter = 0 }) {
  if (!ctx || !bus) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = filter; fl.Q.value = q; o.connect(fl); node = fl; }
  node.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
let noiseBuf = null;
function noise({ dur = 0.1, vol = 0.15, freq = 1200, type = 'bandpass', q = 1, at = 0 }) {
  if (!ctx) return;
  if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(sfxBus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}

let combo = 0, comboT = 0;
export const sfx = {
  pop(p = 1) { tone({ f: 520 * p, f2: 900 * p, dur: 0.09, vol: 0.18, type: 'sine' }); },
  pick(p = 1) { tone({ f: 700 * p, f2: 1200 * p, dur: 0.07, vol: 0.12, type: 'triangle' }); },
  coin() {
    const now = performance.now();
    combo = now - comboT < 300 ? Math.min(combo + 1, 14) : 0; comboT = now;
    const k = Math.pow(2, combo / 24);
    tone({ f: 988 * k, dur: 0.06, vol: 0.09, type: 'square', filter: 4000 });
    tone({ f: 1319 * k, dur: 0.16, vol: 0.08, type: 'square', filter: 4000, at: 0.05 });
  },
  pay() { tone({ f: 660, f2: 760, dur: 0.05, vol: 0.06, type: 'triangle' }); },
  build() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ f, dur: 0.25, vol: 0.14, type: 'triangle', at: i * 0.07 }));
    noise({ dur: 0.35, vol: 0.12, freq: 500, type: 'lowpass' });
  },
  upgrade() { [392, 523, 659, 784].forEach((f, i) => tone({ f, dur: 0.18, vol: 0.12, type: 'square', filter: 2500, at: i * 0.06 })); },
  cluck() { tone({ f: 900, f2: 600, dur: 0.06, vol: 0.05, type: 'sawtooth', filter: 1800 }); tone({ f: 1000, f2: 700, dur: 0.08, vol: 0.05, type: 'sawtooth', filter: 1800, at: 0.09 }); },
  moo() { tone({ f: 140, f2: 110, dur: 0.7, vol: 0.09, type: 'sawtooth', filter: 600, attack: 0.1 }); },
  baa() { tone({ f: 420, f2: 380, dur: 0.45, vol: 0.06, type: 'sawtooth', filter: 1400, attack: 0.04 }); },
  oink() { tone({ f: 260, f2: 180, dur: 0.12, vol: 0.08, type: 'square', filter: 900 }); tone({ f: 250, f2: 170, dur: 0.12, vol: 0.08, type: 'square', filter: 900, at: 0.15 }); },
  quack() { tone({ f: 500, f2: 350, dur: 0.12, vol: 0.07, type: 'sawtooth', filter: 1200, q: 6 }); },
  buzz() { tone({ f: 220, f2: 240, dur: 0.4, vol: 0.03, type: 'sawtooth', filter: 800 }); },
  rustle() { noise({ dur: 0.18, vol: 0.12, freq: 3000, q: 0.8 }); },
  full() { tone({ f: 330, f2: 220, dur: 0.2, vol: 0.1, type: 'square', filter: 1500 }); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => tone({ f, dur: 0.3, vol: 0.13, type: 'triangle', at: i * 0.11 })); },
  click() { tone({ f: 1200, dur: 0.04, vol: 0.08, type: 'triangle' }); },
};

// Gentle procedural pentatonic loop.
function startMusic() {
  const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
  const scale = [523.3, 587.3, 659.3, 784, 880, 1046.5];
  const beat = 0.42;
  let next = ctx.currentTime + 0.3, step = 0;
  setInterval(() => {
    if (!ctx || ctx.state !== 'running') return;
    while (next < ctx.currentTime + 0.6) {
      const at = next - ctx.currentTime;
      const ch = chords[Math.floor(step / 8) % chords.length];
      if (step % 8 === 0) ch.forEach((f) => tone({ f: f / 2, dur: beat * 7.5, vol: 0.035, type: 'sine', at, attack: 0.4, bus: musicBus }));
      if (step % 2 === 0) tone({ f: ch[0] / 4, dur: beat * 1.6, vol: 0.06, type: 'triangle', at, bus: musicBus, attack: 0.02 });
      if (Math.random() < 0.55) {
        const f = scale[Math.floor(Math.random() * scale.length)];
        tone({ f, dur: 0.5, vol: 0.035, type: 'triangle', at, bus: musicBus, filter: 2500 });
      }
      next += beat; step++;
    }
  }, 120);
}
