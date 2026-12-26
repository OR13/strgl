// Original STRGL score archived verbatim from 6a56b4a (local project history).
// Two original chiptune scores, written here as notes and synthesized with WebAudio; nothing to download.
// The palette is an old console's: pulse waves at 12.5, 25 and 50% duty, a 4-bit stepped triangle bass, 1-bit noise for
// drums, and arpeggios where a band would have chords. No samples, no reverb; one short echo on the lead.
// Good, "Hearthlight": D major, 4/4 at 126. A rising pulse tune over a harp-like arpeggio and a bouncing triangle bass; A A' B A''.
// Evil, "Hollow Crown": E minor with a Phrygian F natural and a harmonic-minor D#, 4/4 at 116. A descending pulse motif
// over a plucked pulse arpeggio, a stepped triangle bass and a sparse march with accented toms; A A' B A''.
// The game (audio.js) and the offline preview (render, below) both play the same bars through the same voices.
const SCALE = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10]];
const hz = (th, base, d, acc = 0) => { const o = Math.floor(d / 7); return 440 * 2 ** ((base + o * 12 + SCALE[th][d - o * 7] + acc - 69) / 12); };
// "4 - 7 - 8 . 4b 6#": one token per sixteenth. A number is a scale degree (b flattens it, # raises it), - holds the note, . rests.
const line = s => { const out = []; let cur; s.split(' ').forEach((k, i) => { if (k === '-') cur && cur[1]++; else if (k === '.' || !k) cur = null; else out.push(cur = [i, 1, parseInt(k), k.endsWith('b') ? -1 : k.endsWith('#') ? 1 : 0]); }); return out; };
const S = [60 / 126 / 4, 60 / 116 / 4]; // one sixteenth of each score, seconds

// ---------- Good: 32 bars, A A' B A''; the second pass re-voices every section ----------
const G = {
  root: [0, 4, 5, 3, 0, 3, 1, 4, 0, 4, 5, 3, 0, 3, [1, 4], 0, 5, 5, 3, 0, 5, 3, 1, 4, 0, 4, 5, 3, 0, [3, 4], 0, 0], // chords as scale degrees; two share a bar
  tune: ['4 - 7 - 8 - 9 - - - 8 - 7 - - -', '8 - - - 6 - 4 - - - - - 6 - 8 -', '9 - 7 - 5 - 7 - - - 9 - 11 - - -', '10 - - - 9 - 7 - 5 - - - - - 4 -', // A
    '4 - 7 - 8 - 9 - - - 11 - 9 - - -', '10 - - - 9 - 10 - 12 - - - 10 - 9 -', '8 - - - 7 - 8 - 10 - - - 8 - 7 -', '8 - - - - - 6 - 8 - - - . . 4 -',
    '8 - 7 - 8 - 10 - 9 - 8 - 6 - 8 -', '7 - - - - - - - . . 4 - 7 - 8 -', // how A' ends
    '9 - - - - - 7 - 5 - - - - - 7 -', '9 - - - 8 - 7 - 8 - - - 5 - - -', '10 - - - - - 9 - 7 - - - - - 9 -', '11 - - - 9 - 7 - 9 - - - - - . .', // B
    '12 - - - - - 11 - 9 - - - - - 11 -', '12 - - - 10 - 9 - 10 - - - 7 - - -', '8 - - - 10 - 8 - 7 - 8 - 10 - 12 -', '11 - - - - - - - 8 - 6 - 4 - 6 -',
    '4 - 7 - 8 - 9 - - - 11 - 14 - - -', '12 - - - 10 - 12 - 11 - - - 8 - 11 -', '9 - - - - - 8 - 7 - - - - - - -', '7 - . . 4 - 2 - 0 - . . . . 4 -'], // how A'' ends
  at: k => k < 8 ? k : k < 14 ? k - 8 : k < 16 ? k - 6 : k < 24 ? k - 6 : k < 28 ? k - 24 : k - 10,
  arp: { a: [0, , 4, , 7, , 9, , 11, , 9, , 7, , 4, , ], b: [0, 4, 7, 9, 7, 4, 7, 9, 11, 9, 7, 4, 7, 9, 7, 4], c: [, , 7, , 9, , 7, , , , 9, , 11, , 9, , ], d: [0, 2, 4, 7, 9, 7, 4, 2, 0, 2, 4, 7, 9, 11, 9, 7] },
  bass: ['0 - - - . . 4 - 7 - - - 4 - . .', '0 - - - 4 - 7 - 0 - - - 7 - 4 -', '0 - - - - - - - 0 - - - 4 - - -', '0 - 0 - 4 - 7 - 0 - 7 - 4 - 2 -'],
  beat: { none: ['', ''], soft: ['T...............', '..t...t...t...t.'], beat: ['T...B...T.T.B...', 't.t.t.t.t.t.t.t.'], half: ['T.........T.B...', '..t...t...t...t.'],
    full: ['T...B..TT...B...', 't.ttt.ttt.ttt.tt'], fill: ['T...B...T.B.BBBB', 't.t.t.t.t.......'], end: ['T...B..TT.B.B.BB', 't.ttt.tt........'] },
  // per pass and section: lead duty (from, to), lead shift, harmony shift, arpeggio and its shift, bass, drums
  plan: [[[[1, 1], 0, 0, 'a', 0, 0, 'soft'], [[1, 2], 0, 0, 'b', 0, 1, 'beat'], [[2, 2], 0, 0, 'c', 0, 2, 'half'], [[0, 1], 0, -2, 'd', 0, 3, 'full']],
    [[[2, 2], -7, 0, 'b', 7, 1, 'beat'], [[1, 1], 0, -2, 'd', 0, 3, 'full'], [[0, 2], 0, 0, 'c', 2, 2, 'half'], [[1, 2], 0, -5, 'b', 7, 3, 'full']]],
  hit: { T: ['thump', 1], B: ['brush', 1], t: ['tap', 0.7] },
};
function good(n) {
  const k = n % 32, pass = (n >> 5) & 1, sec = k >> 3, j = k & 7, s = S[0], ev = [], r = [].concat(G.root[k]), at = i => r[i < 8 ? 0 : r.length - 1];
  const [duty, shift, harm, arp, up, bass, beat] = G.plan[pass][sec], drums = G.beat[!pass && !sec && j < 4 ? 'none' : j < 7 || (!pass && !sec) ? beat : sec === 3 ? 'end' : 'fill'];
  for (const [i, len, d] of line(G.tune[G.at(k)])) {
    ev.push([i * s, 'lead', hz(0, 62, d + shift), 1, len * s * 0.92, duty]);
    if (harm && len > 1) ev.push([i * s, 'lead', hz(0, 62, d + harm), 0.45, len * s * 0.88, [0, 0]]); // a second pulse a third or a sixth under the tune
  }
  G.arp[arp].forEach((o, i) => { if (o != null) ev.push([i * s, 'chime', hz(0, 50, at(i) + o + up), i % 4 ? 0.7 : 1, s * 1.7, pass]); });
  for (const [i, len, d] of line(G.bass[bass])) ev.push([i * s, 'tri', hz(0, 38, at(i) + d), 1, len * s * 0.9]);
  drums.forEach(row => [...row].forEach((c, i) => { const h = G.hit[c]; if (h) ev.push([i * s, h[0], 0, h[1] * (c === 't' && i % 4 === 0 ? 1.3 : 1), 0]); }));
  return ev;
}

// ---------- Evil: 32 bars in four 8-bar sections, a four-bar intro at the top and a coda at the end; the second pass re-voices them ----------
const E = {
  root: [0, 0, 5, 4, 0, 5, 2, 6, 0, 5, 4, 0, 5, 6, 0, 0, 5, 6, 4, 4, 0, 5, 2, 6, 0, 5, 4, 0, 0, 5, 4, 0], // E minor: i VI III VII, with v and a Phrygian F in the tune
  tune: ['. . . . . . . . . . . . . . . .',
    '7 - 6 - 4 - 2 - 0 - - - . . . .', '7 - 6 - 4 - 2 - 0 - - - 2 - 4 -', '6 - 1b - 4 - 3 - 0 - - - . . . .', // the descending opening motif
    '0 - - - 3 - 4 - 4 - - - 3 - 2 -', '4 - - - 6 - 4 - 2 - - - 0 - - -', '7 - 6 - 4 - 2 - 4 - - - 2 - 4 -', '6 - - - 4 - 2 - 0 - - - . . . .',
    '0 - 2 - 3 - 4 - 4 - 3 - 2 - 0 -', '4 - - - 5 - 4 - 3 - - - 2 - - -', '6# - - - 4 - 3 - 2 - - - 4 - - -', '0 - - - - - 2 - 4 - - - . . . .',
    '9 - - - 8 - 7 - 7 - - - 5 - - -', '10 - - - 9 - 8 - 7 - - - 5 - - -', '11 - - - 10 - 9 - 8 - - - 7 - - -', '11 - - 10 9 - 7 - 7 - - - . . . .',
    '12 - - - 11 - 9 - 9 - - - 7 - - -', '12 - - - 11 - 10 - 9 - - - 7 - - -', '11 - - - 10 - 9 - 8 - 3# - 6# - - -', '6# - - - 4 - 3 - 2 - - - 0 - - -',
    '0 - - - 3 - 4 - 4 - - - 6 - 4 -', '4 - - - 6 - 4 - 2 - - - 0 - - -', '7 - 6 - 4 - 2 - 4 - - - 6 - 7 -', '8 - - - 7 - 6 - 4 - - - . . . .',
    '0 - 2 - 3 - 4 - 6 - 4 - 3 - 2 -', '4 - - - 5 - 4 - 3 - - - 2 - - -', '6# - - - 4 - 3 - 2 - - - 0 - - -', '0 - - - - - 2 - 4 - - - . . . .',
    '7 - 6 - 4 - 2 - 0 - - - . . . .', '7 - 6 - 4 - 2 - 0 - - - 2 - 4 -', '6# - - - 4 - 3 - 2 - - - 0 - - -', '0 - - - - - - - . . . . . . . .'],
  arp: { a: [0, null, 4, null, 7, null, 4, null, 0, null, 4, null, 7, null, 9, null], b: [0, null, null, 4, null, null, 7, null, null, 4, null, null, 0, null, 7, null],
    c: [0, null, 4, null, 7, null, 9, null, 11, null, 9, null, 7, null, 4, null], d: [7, null, 4, null, 2, null, 0, null, 4, null, 2, null, 0, null, 6, null] },
  bass: ['0 - - - . . 0 - . . 4 - . . 0 -', '0 - - - 4 - - - 0 - - - 4 - 0 -', '0 - 0 - 4 - 7 - 0 - 4 - 7 - 4 -', '0 - - - . . 4 - . . 7 - . . 4 -'],
  drum: { // kick and snare, then hats; L/M are accented toms
    none: ['................', '................'], soft: ['K.......K.......', '....h.......h...'],
    march: ['K...S...K...S...', 'h.h.h.h.h.h.h.h.'], march2: ['K...S...K..lS...', 'h.h.h.h.h.h.h.h.'],
    tom: ['K...S...K..L.M..', 'h.h.h.h.h.h.h...'], fill: ['K...S...K.S.LMS.', 'h.h.h.h.........'],
    end: ['K...S...K...S...', 'h.h.h.h.........'] },
  // per pass and section: lead duty (from, to), lead shift, harmony shift, arpeggio and its shift, bass, whether the drums open up
  plan: [[[[1, 1], 0, 0, 'b', 0, 0, 0], [[1, 2], 0, 0, 'a', 0, 0, 0], [[2, 2], 0, 0, 'c', 0, 1, 1], [[1, 1], 0, -2, 'd', 0, 2, 0]],
    [[[1, 2], 0, 0, 'b', 2, 0, 0], [[2, 2], 0, -2, 'a', 0, 1, 1], [[1, 2], 0, 0, 'c', 2, 2, 1], [[1, 2], 0, -2, 'd', 0, 3, 0]]],
  hit: { K: ['kick', 0, 1, 0], S: ['snare', 0, 1, 0], l: ['tom', 82, 0.9, 0], m: ['tom', 110, 0.9, 0], u: ['tom', 147, 0.9, 0], L: ['tom', 82, 1.15, 0], M: ['tom', 110, 1.15, 0], U: ['tom', 147, 1.15, 0], h: ['hat', 0, 0.6, 0], H: ['hat', 0, 0.8, 0.15] },
};
function evil(n) {
  const k = n % 32, pass = (n >> 5) & 1, sec = k >> 3, j = k & 7, s = S[1], ev = [], r = [].concat(E.root[k]), at = i => r[i < 8 ? 0 : r.length - 1];
  const [duty, shift, harm, arp, up, bass, open] = E.plan[pass][sec], s0 = sec === 0, s1 = sec === 1, s2 = sec === 2;
  const bk = s0 ? (pass ? (j < 2 ? 'soft' : j < 4 ? 'march' : j < 7 ? 'march2' : 'fill') : j < 1 ? 'none' : j < 2 ? 'soft' : j < 3 ? 'march' : 'fill')
    : s1 ? (j === 7 ? 'fill' : j === 3 || j === 6 ? 'march2' : 'march')
      : s2 ? (j === 7 ? 'fill' : j === 1 || j === 5 ? 'tom' : 'march2') : (j === 7 ? 'end' : j === 3 || j === 5 ? 'march2' : 'march');
  for (const [i, len, d, a] of line(E.tune[k])) {
    ev.push([i * s, 'lead', hz(1, 52, d + shift, a), 1, len * s * 0.92, duty]);
    if (harm && len > 1) ev.push([i * s, 'lead', hz(1, 52, d + harm, a), 0.45, len * s * 0.88, [0, 0]]); // a sparse third under the tune
  }
  E.arp[arp].forEach((o, i) => { if (o != null) ev.push([i * s, 'chime', hz(1, 52, at(i) + o + up), i % 4 ? 0.7 : 1, s * 1.7, pass]); });
  for (const [i, len, d] of line(E.bass[bass])) ev.push([i * s, 'tri', hz(1, 40, at(i) + d), 1, len * s * 0.9]);
  E.drum[bk].forEach((row, hats) => [...row].forEach((c, i) => {
    const h = E.hit[c]; if (!h) return;
    ev.push([i * s, h[0], h[1], h[2] * (hats && i % 4 === 0 ? 1.3 : 1) * (c === 'K' && open && i % 8 === 0 ? 1.15 : 1), h[3]]);
  }));
  return ev;
}
export const BAR = [16 * S[0], 16 * S[1]], BARS = [64, 64]; // seconds in a bar; bars before a score repeats exactly
export const DRUMS = ['thump', 'brush', 'tap', 'kick', 'snare', 'tom', 'hat']; // voices without a pitch in the scale
export const bar = (th, n) => (th ? evil(n) : good(n)).sort((a, b) => a[0] - b[0]); // [seconds into the bar, voice, hz, loudness, length, voice setting]

// ---------- voices ----------
// A gain that is shut until `t` (a new gain is open, and would leak the sample before its first event), then follows the points.
const env = (d, to, t, pts) => { const g = d.ac.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t); for (const [dt, v, exp] of pts) exp ? g.gain.exponentialRampToValueAtTime(v, t + dt) : g.gain.linearRampToValueAtTime(v, t + dt); g.connect(to); return g; };
const osc = (d, type, f, t, end, to, cents = 0) => { const o = d.ac.createOscillator(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type); o.frequency.value = f; o.detune.value = cents; o.connect(to); o.start(t); o.stop(end); d.track(o); return o; };
const hiss = (d, k, t, end, to) => { const s = d.ac.createBufferSource(); s.buffer = d.bits[k]; s.loop = true; s.connect(to); s.start(t, t * 7.3 % 0.9); s.stop(end); d.track(s); }; // 1-bit noise: 0 bright, 1 crunchy, 2 coarse
const filt = (d, type, f, q, to) => { const b = d.ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
const step = (d, curve, to) => { const w = d.ac.createWaveShaper(); w.curve = curve; w.connect(to); return w; }; // squashes a smooth wave onto a few levels
// One pulse channel. The duty is [from, to] (0 is 12.5%, 1 is 25%, 2 is 50%): two pulses locked in phase, crossfaded while the note sounds.
function pulse(d, t, end, f, [a, b], to) {
  if (a === b) return [osc(d, d.waves[a], f, t, end, to)];
  const x = d.ac.createGain(), y = d.ac.createGain(), m = t + (end - t) * 0.6; x.connect(to); y.connect(to); y.gain.value = 0;
  x.gain.setValueAtTime(1, t); x.gain.linearRampToValueAtTime(0, m); y.gain.setValueAtTime(0, t); y.gain.linearRampToValueAtTime(1, m);
  return [osc(d, d.waves[a], f, t, end, x), osc(d, d.waves[b], f, t, end, y)];
}
const wobble = (d, os, t, end, f, rate, depth, after) => { const g = d.ac.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t + after); g.gain.linearRampToValueAtTime(f * depth, t + after + 0.2); for (const o of os) g.connect(o.frequency); osc(d, 'sine', rate, t, end, g); };
const drop = (o, t, from, to, secs) => { o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + secs); };
const VOICE = {
  lead(d, t, f, v, len, duty) { // Good's tune: a pulse with a soft edge, vibrato on the long notes, and an echo
    const g = env(d, d.left, t, [[0.005, v * 0.2], [0.07, v * 0.14], [len, v * 0.12], [len + 0.03, 0]]), os = pulse(d, t, t + len + 0.04, f, len > 0.2 ? duty : [duty[0], duty[0]], g);
    g.connect(d.echo); if (len > 0.4) wobble(d, os, t, t + len + 0.04, f, 5.5, 0.006, 0.2);
  },
  chime(d, t, f, v, len, duty) { osc(d, d.waves[duty], f, t, t + len + 0.01, env(d, d.right, t, [[0.002, v * 0.2], [len, v * 0.0006, 1]])); }, // arpeggio: a thin pulse, plucked
  tri(d, t, f, v, len) { osc(d, 'triangle', f, t, t + len + 0.03, step(d, d.stair, env(d, d.mid, t, [[0.003, v * 0.12], [len, v * 0.105], [len + 0.02, 0]]))); }, // 4-bit triangle bass
  thump(d, t, f, v) { drop(osc(d, 'triangle', 55, t, t + 0.2, env(d, d.mid, t, [[0.002, v * 0.2], [0.18, v * 0.0003, 1]])), t, 170, 55, 0.07); }, // a soft triangle kick
  brush(d, t, f, v) { hiss(d, 1, t, t + 0.12, filt(d, 'bandpass', 3000, 0.7, env(d, d.air, t, [[0.002, v * 0.12], [0.1, v * 0.0003, 1]]))); },
  tap(d, t, f, v) { hiss(d, 0, t, t + 0.05, filt(d, 'highpass', 6000, 0.7, env(d, d.air, t, [[0.001, v * 0.1], [0.035, v * 0.0003, 1]]))); },
  kick(d, t, f, v) { // the triangle channel dropped two octaves in a blink, with a 1-bit click on the front
    drop(osc(d, 'triangle', 44, t, t + 0.2, step(d, d.stair, env(d, d.mid, t, [[0.001, v * 0.34], [0.17, v * 0.0004, 1]]))), t, 200, 44, 0.065);
    hiss(d, 2, t, t + 0.02, env(d, d.mid, t, [[0.001, v * 0.07], [0.015, v * 0.0002, 1]]));
  },
  snare(d, t, f, v) { // crunchy noise over a short falling body
    hiss(d, 1, t, t + 0.16, filt(d, 'highpass', 1100, 0.7, env(d, d.air, t, [[0.001, v * 0.13], [0.14, v * 0.0003, 1]])));
    drop(osc(d, 'triangle', 150, t, t + 0.09, env(d, d.mid, t, [[0.001, v * 0.14], [0.08, v * 0.0003, 1]])), t, 250, 150, 0.05);
  },
  hat(d, t, f, v, len) { hiss(d, 0, t, t + len + 0.05, filt(d, 'highpass', 7500, 0.7, env(d, d.air, t, [[0.001, v * 0.09], [len + 0.035, v * 0.0002, 1]]))); }, // closed, or open when it has a length
  tom(d, t, f, v) { drop(osc(d, 'triangle', f, t, t + 0.25, step(d, d.stair, env(d, d.mid, t, [[0.002, v * 0.3], [0.22, v * 0.0004, 1]]))), t, f * 1.7, f, 0.1); },
};
export const note = (d, t, e) => VOICE[e[1]](d, t, e[2], e[3], e[4], e[5]);

// ---------- plumbing shared by the game and the preview ----------
export const LEVEL = 0.15, IN = 1.5, OUT = 1.2; // music master: the full mix peaks near 0.1 of full scale, under the louder effects; fade in and fade out, seconds
export function rig(ac, to) { // one per audio context: master level, the pulse shapes, the stepped curves and the 1-bit noise
  const out = ac.createGain(), sr = ac.sampleRate; let s = 7;
  const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const bits = [1, 4, 12].map(hold => { const b = ac.createBuffer(1, sr, sr), a = b.getChannelData(0); for (let i = 0, v = 1; i < sr; i++) a[i] = i % hold ? v : v = rnd() < 0.5 ? -1 : 1; return b; });
  const wave = duty => { const N = 64, re = new Float32Array(N), im = new Float32Array(N); for (let k = 1; k < N; k++) { re[k] = Math.sin(2 * Math.PI * k * duty) / k; im[k] = (1 - Math.cos(2 * Math.PI * k * duty)) / k; } return ac.createPeriodicWave(re, im); };
  const steps = n => Float32Array.from({ length: 2048 }, (_, i) => (Math.min(n - 1, Math.floor(i / 2048 * n)) + 0.5) / n * 2 - 1);
  out.gain.value = LEVEL; out.connect(to);
  return { ac, out, bits, waves: [0.125, 0.25, 0.5].map(wave), stair: steps(16) };
}
export function deck(R, th) { // one playing score: its channels, its echo and one fader over all of it, so a fade ends in true silence
  const { ac } = R, fade = ac.createGain(), air = filt(R, 'lowpass', 10000, 0.5, fade), mid = filt(R, 'lowpass', 6500, 0.5, fade), echo = ac.createDelay(1), back = ac.createGain(), tail = ac.createGain(), live = new Set(), all = [fade, air, mid, echo, back, tail];
  const pan = v => { const p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); if (p.pan) p.pan.value = v; p.connect(mid); all.push(p); return p; };
  const left = pan(-0.4), right = pan(0.4); // the tune on one side, its harmony and its echo on the other; bass and drums in the middle
  fade.gain.value = 0; fade.connect(R.out); echo.delayTime.value = 3 * S[th]; back.gain.value = 0.3; tail.gain.value = 0.3; echo.connect(tail).connect(th ? left : right); echo.connect(back).connect(echo);
  return { ac, th, mid, air, left, right, echo, fade, live, bits: R.bits, waves: R.waves, stair: R.stair, lv: [0, 0, 0, 0], n: 0,
    track(s) { live.add(s); s.onended = () => live.delete(s); },
    kill() { for (const s of live) { s.onended = null; try { s.stop(); } catch { /* never started */ } } live.clear(); for (const x of all) x.disconnect(); } };
}
// The fader's level is tracked here, not read back from the node, so a fade can be turned around mid-way on any browser.
export function fadeTo(d, v, t, secs) {
  const [a, b, t0, t1] = d.lv, now = t <= t0 ? a : t >= t1 ? b : a + (b - a) * (t - t0) / (t1 - t0), g = d.fade.gain;
  g.cancelScheduledValues(t); g.setValueAtTime(now, t); g.linearRampToValueAtTime(v, t + secs); d.lv = [now, v, t, t + secs];
}
// The same score through the same voices, rendered offline: `secs` of theme `th` from bar `from`, with the game's own fade in and out.
// `only` keeps a single voice, to hear or measure it alone.
export function render(th, secs, from = 0, rate = 48000, only) {
  const ac = new OfflineAudioContext(2, secs * rate, rate), d = deck(rig(ac, ac.destination), th);
  fadeTo(d, 1, 0, IN); for (let n = from, t = 0.08; t < secs; n++, t += BAR[th]) for (const e of bar(th, n)) if (t + e[0] < secs && (!only || e[1] === only)) note(d, t + e[0], e);
  fadeTo(d, 0, secs - OUT - 0.1, OUT); return ac.startRendering();
}
