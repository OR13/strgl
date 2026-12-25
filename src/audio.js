// Small synthesized sound effects; nothing to download.
let ctx, out, noise; const last = {};
export const sound = { on: true };
export function wake() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = 0.22; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}
function tone(f, len, { type = 'square', to = f, v = 0.3, at = 0 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
function hiss(len, f, v = 0.4, type = 'lowpass') {
  const t = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain(), q = ctx.createBiquadFilter(); s.buffer = noise; q.type = type; q.frequency.value = f;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(q).connect(g).connect(out); s.start(t, Math.random() * 0.4, len);
}
const FX = {
  hit: [70, k => { tone(700 * k, 0.05, { v: 0.1, to: 380 }); hiss(0.04, 3500, 0.12, 'highpass'); }],
  shoot: [90, k => hiss(0.07, 1800 * k, 0.1, 'bandpass')],
  boom: [90, k => { hiss(0.4, 500 * k, 0.6); tone(110, 0.3, { type: 'sine', to: 35, v: 0.5 }); }],
  heal: [220, k => { tone(780 * k, 0.16, { type: 'triangle', to: 1170, v: 0.11 }); }],
  razed: [200, () => { hiss(1, 380, 0.9); tone(70, 0.7, { type: 'sine', to: 28, v: 0.7 }); }],
  built: [200, () => { tone(330, 0.08, { v: 0.12 }); tone(495, 0.12, { v: 0.12, at: 0.08 }); }],
  wave: [500, () => { tone(147, 0.5, { type: 'sawtooth', v: 0.2 }); tone(220, 0.7, { type: 'sawtooth', v: 0.18, at: 0.22 }); }],
  tech: [100, () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.14, { v: 0.14, at: i * 0.07 }))],
  point: [300, () => { tone(880, 0.08, { type: 'triangle', v: 0.2 }); tone(1320, 0.18, { type: 'triangle', v: 0.2, at: 0.08 }); }],
  no: [100, () => tone(130, 0.12, { v: 0.15 })],
  win: [0, () => [392, 392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, { v: 0.16, at: i * 0.15 }))],
  lose: [0, () => [392, 349, 311, 233].forEach((f, i) => tone(f, 0.45, { type: 'sawtooth', v: 0.13, at: i * 0.28 }))],
};
export function play(name) {
  const f = FX[name]; if (!f || !ctx || !sound.on || ctx.state !== 'running') return;
  const now = performance.now(); if (now - (last[name] || -1e9) < f[0]) return; last[name] = now; f[1](0.9 + Math.random() * 0.2);
}
