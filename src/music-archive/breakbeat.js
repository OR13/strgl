// Original STRGL score archived verbatim from d6e521d (local project history).
// Two original chiptune scores, written here as notes and synthesized with WebAudio; nothing to download.
// The palette is an old console's: pulse waves at 12.5, 25 and 50% duty, a 4-bit stepped triangle bass, 1-bit noise for
// drums, and arpeggios where a band would have chords. No samples, no reverb; one short echo on the lead.
// Good, "Hearthlight": D major, 4/4 at 126. A rising pulse tune over a harp-like arpeggio and a bouncing triangle bass; A A' B A''.
// Evil, "Ashen Drum": E phrygian, 4/4 at 174. A drum-and-bass breakbeat leads: clear backbeat, syncopated double kick,
// ghost snares and accented hats over a rolling stepped-saw bass, with a buzzing lead, an arpeggiated counterline and a
// breakdown that builds back into the drop; 48 bars that repeat exactly.
// The game (audio.js) and the offline preview (render, below) both play the same bars through the same voices.
const SCALE = [[0, 2, 4, 5, 7, 9, 11], [0, 1, 3, 5, 7, 8, 10]];
const hz = (th, base, d, acc = 0) => { const o = Math.floor(d / 7); return 440 * 2 ** ((base + o * 12 + SCALE[th][d - o * 7] + acc - 69) / 12); };
// "4 - 7 - 8 . 4b -": one token per sixteenth. A number is a scale degree (b flattens it), - holds the note, . rests.
const line = s => { const out = []; let cur; s.split(' ').forEach((k, i) => { if (k === '-') cur && cur[1]++; else if (k === '.' || !k) cur = null; else out.push(cur = [i, 1, parseInt(k), k.endsWith('b') ? -1 : 0]); }); return out; };
const S = [60 / 126 / 4, 60 / 174 / 4]; // one sixteenth of each score, seconds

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

// ---------- Evil: 48 bars that repeat exactly; intro 8, drop 16, breakdown/build 8, drop 16 ----------
// E phrygian, 4/4 at 174. The breakbeat leads, the bass rolls under it, the lead states the motif, and the whirl answers.
const E = {
  root: [0, 0, 0, 0, 0, 1, 0, 1,
    0, 0, 1, 0, 0, 4, 0, 1, 0, 0, 1, 0, 3, 0, 4, 0,
    0, 1, 0, 1, 0, 3, 4, 1,
    0, 0, 1, 0, 0, 4, 0, 3, 0, 0, 1, 0, 3, 4, 0, 0],
  rows: { // the motif and its developments: one token per sixteenth
    L0: '0 . 0 1 . 0 . . 3 . 0 . 1 . 0 .', L1: '3 . 3 4b . 3 . . 1 . 0 . . . . .',
    L2: '0 . 0 1 . 0 . . 3 . 0 . 4b . 3 .', L3: '0 - - - . . 1 . 0 - - - . . . .',
    L4: '3 . 3 5 . 3 . . 7 . 3 . 5 . 3 .', L5: '7 . 7 8 . 7 . . 5 . 3 . . . . .',
    L6: '0 0 1 0 . 0 1 0 3 0 1 0 . 0 1 0', L7: '4b - - - 3 - - - 1 - - - 0 - - -',
    L8: '0 . 0 . 3 . 4b . 3 . 0 . 1 . 0 .', L9: '0 - - 0 . . 1 . 3 - - 3 . . 1 .',
  },
  tune: [null, null, 'L7', 'L7', 'L0', 'L1', 'L8', 'L2',
    'L0', 'L1', 'L8', 'L2', 'L4', 'L5', 'L6', 'L2',
    'L0', 'L1', 'L4', 'L5', 'L8', 'L2', 'L6', 'L8',
    null, 'L7', 'L7', 'L9', 'L9', 'L6', 'L7', null,
    'L0', 'L1', 'L8', 'L2', 'L4', 'L5', 'L6', 'L9',
    'L0', 'L1', 'L4', 'L5', 'L6', 'L2', 'L8', 'L3'],
  bassRows: {
    r0: '0 . 0 . . 0 . 0 0 . . 0 . 0 . .', r1: '0 . . 0 . 0 . . 0 . . 0 . 0 . .',
    r2: '0 - - - . . 0 - - - . . 0 . . .', r3: '0 0 . 0 . . 0 0 . 0 . . 0 . 0 .',
    r4: '0 . 0 . 0 . 0 . 0 . 0 . 0 . 0 .', r5: '0 - - - . . . . 0 - - - . . . .',
  },
  bass: ['r5', 'r5', 'r5', 'r5', 'r0', 'r0', 'r2', 'r4',
    'r0', 'r1', 'r2', 'r3', 'r0', 'r1', 'r3', 'r4',
    'r1', 'r2', 'r0', 'r3', 'r1', 'r2', 'r1', 'r3',
    'r5', 'r5', 'r2', 'r2', 'r4', 'r4', 'r4', 'r3',
    'r0', 'r1', 'r2', 'r3', 'r0', 'r1', 'r3', 'r0',
    'r1', 'r2', 'r2', 'r3', 'r4', 'r4', 'r0', 'r4'],
  stabs: { // the whirl's answering chords: [step, scale degrees over the bar's root]
    S0: [[0, [0, 3, 4]], [6, [0, 3, 4]], [10, [0, 2, 4]]],
    S1: [[2, [0, 3, 4]], [8, [0, 2, 4]], [14, [0, 3, 4]]],
    S2: [[0, [0, 3, 4]], [4, [0, 3, 4]], [8, [0, 2, 4]], [12, [0, 3, 4]]],
    S3: [[0, [0, 2, 4]], [3, [0, 2, 4]], [6, [0, 3, 4]], [10, [0, 2, 4]], [12, [0, 2, 4]]],
    S4: [[0, [0, 4]], [2, [0, 4]], [4, [0, 4]], [6, [0, 4]], [8, [0, 4]], [10, [0, 4]], [12, [0, 4]], [14, [0, 4]]],
  },
  arp: ['S1', null, 'S0', null, 'S0', 'S1', 'S2', null,
    'S2', 'S1', 'S3', 'S0', 'S2', 'S1', 'S3', null,
    'S2', 'S3', 'S0', 'S1', 'S2', 'S3', 'S1', null,
    'S0', 'S1', 'S0', 'S1', 'S4', 'S4', 'S4', 'S4',
    'S2', 'S3', 'S0', 'S1', 'S2', 'S3', 'S0', 'S1',
    'S2', 'S3', 'S4', 'S4', 'S2', 'S3', 'S0', null],
  beats: { // kick; snare, with ghosts; hats, open when it has a length; toms for the fills
    i00: ['K...............', 'h.h.h.h.h.h.h.h.', 'S...............'],
    i0: ['K...............', 'h.h.h.h.h.h.h.h.'],
    i1: ['K.......K.......', 'H.h.h.h.H.h.h.h.'],
    i2: ['K......k..K.....', 'H.h.h.h.H.h.h.h.', '..........s.....'],
    i3: ['K......k..K...k.', 'H.h.h.h.H.h.h.h.', '...s....s...s..s'],
    b0: ['K......k..K...k.', 'H.h.H.h.H.h.H.h.', '...sS....s..S..s'],
    b1: ['K.....k.K..K..k.', 'H.hhh.hH.hhh.hH.', '..s.S....s..S.s.'],
    b2: ['K..k...KK..k..K.', 'H.hhH.hhH.hhH.hh', '.s..S...s.s..S..'],
    b3: ['K..k..K.K..k..K.', 'H.hhh.hH.hhh.H.h', 's..sS..ss..sS..s'],
    d0: ['K.......K.......', 'h.h.h.h.h.h.h.h.'],
    d1: ['K.......K.....k.', 'h.h.h.h.h.h.h.h.'],
    r0: ['K...............', 'h.h.h.h.h.h.h.h.'],
    r1: ['K.......K.......', 'h.h.h.h.h.h.h.h.', '..s.s.s.s.s.s.s.'],
    r2: ['K...k...K...k...', '................', 's.s.s.s.s.s.s.s.'],
    r3: ['K...k...K...k...', '................', 'sSsSsSsSsSsSsSsS'],
    f0: ['K......k..K.....', 'H.h.H.h.H.h.....', '...sS....s..S...', '..............Tt'],
    f1: ['K......k..K...k.', 'H.h.H.h.H.h.....', '...sS....s..Ssss'],
  },
  beat: ['i00', 'i0', 'i1', 'i1', 'i2', 'i2', 'i3', 'f0',
    'b0', 'b1', 'b0', 'b2', 'b0', 'b1', 'b2', 'b3',
    'b0', 'b1', 'b0', 'b2', 'b3', 'b1', 'b2', 'f1',
    'd0', 'd0', 'd1', 'd1', 'r0', 'r1', 'r2', 'r3',
    'b0', 'b1', 'b2', 'b3', 'b0', 'b2', 'b1', 'b3',
    'b0', 'b1', 'b0', 'b2', 'b1', 'b3', 'b2', 'f0'],
  hit: {
    K: ['kick', 0, 1, 0], k: ['kick', 0, 0.62, 0],
    S: ['snare', 0, 0.95, 0], s: ['snare', 0, 0.4, 0],
    T: ['tom', 82, 0.9, 0], t: ['tom', 123, 0.6, 0],
    h: ['hat', 0, 0.42, 0], H: ['hat', 0, 0.72, 0],
  },
};
function evil(n) {
  const k = n % 48, s = S[1], ev = [], rt = E.root[k], intro = k < 8, brk = k >= 24 && k < 32, drop2 = k >= 32;
  const duty = drop2 ? [2, 2] : intro || brk ? [1, 1] : [1, 2];
  const leadV = intro || brk ? 0.72 : drop2 ? 0.92 : 0.84, bassV = intro ? 0.9 : brk ? 0.72 : drop2 ? 0.86 : 0.8;
  if (E.tune[k]) for (const [i, len, d, a] of line(E.rows[E.tune[k]])) ev.push([i * s, 'buzz', hz(1, 52, rt + d, a), leadV, len * s * 0.92, duty]);
  for (const [i, len, d, a] of line(E.bassRows[E.bass[k]])) ev.push([i * s, 'grind', hz(1, 40, rt + d, a), bassV, len * s * 0.8]);
  if (E.arp[k]) for (const [i, degs] of E.stabs[E.arp[k]]) {
    const chord = degs.map(d => hz(1, 64, rt + d)); // the counterline answers the motif as fast arpeggios
    ev.push([i * s, 'whirl', chord[0], drop2 ? 0.62 : 0.55, s * 1.7, chord]);
  }
  for (const row of E.beats[E.beat[k]]) [...row].forEach((c, i) => {
    const h = E.hit[c];
    if (h) ev.push([i * s, h[0], h[1], h[2] * (c === 'h' && i % 4 === 0 ? 1.15 : 1), h[3]]);
  });
  return ev;
}
export const BAR = [16 * S[0], 16 * S[1]], BARS = [64, 48]; // seconds in a bar; bars before a score repeats exactly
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
  grind(d, t, f, v, len) { // bass riff: a saw crushed onto eight levels with a pulse on top, biting down onto each note
    const g = env(d, d.mid, t, [[0.003, v * 0.2], [len, v * 0.155], [len + 0.02, 0]]), top = d.ac.createGain(); top.gain.value = 0.45; top.connect(g);
    for (const o of [osc(d, 'sawtooth', f, t, t + len + 0.03, step(d, d.crush, g)), osc(d, d.waves[1], f, t, t + len + 0.03, top)]) drop(o, t, f * 1.04, f, 0.03);
  },
  buzz(d, t, f, v, len, duty) { // Evil's lead: a hard-edged pulse that scoops up into the note, with a wide late vibrato
    const g = env(d, d.right, t, [[0.002, v * 0.19], [0.05, v * 0.14], [len, v * 0.115], [len + 0.02, 0]]), os = pulse(d, t, t + len + 0.03, f, len > 0.2 ? duty : [duty[0], duty[0]], g);
    g.connect(d.echo); for (const o of os) drop(o, t, f * 0.944, f, 0.03); if (len > 0.4) wobble(d, os, t, t + len + 0.03, f, 6.5, 0.01, 0.15);
  },
  whirl(d, t, f, v, len, chord) { // three notes on one channel, changed fifty times a second
    const o = osc(d, d.waves[0], f, t, t + len + 0.02, env(d, d.left, t, [[0.002, v * 0.11], [len, v * 0.08], [len + 0.015, 0]]));
    for (let i = 0; i * 0.02 < len; i++) o.frequency.setValueAtTime(chord[i % chord.length], t + i * 0.02);
  },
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
  return { ac, out, bits, waves: [0.125, 0.25, 0.5].map(wave), stair: steps(16), crush: steps(8) };
}
export function deck(R, th) { // one playing score: its channels, its echo and one fader over all of it, so a fade ends in true silence
  const { ac } = R, fade = ac.createGain(), air = filt(R, 'lowpass', 10000, 0.5, fade), mid = filt(R, 'lowpass', 6500, 0.5, fade), echo = ac.createDelay(1), back = ac.createGain(), tail = ac.createGain(), live = new Set(), all = [fade, air, mid, echo, back, tail];
  const pan = v => { const p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); if (p.pan) p.pan.value = v; p.connect(mid); all.push(p); return p; };
  const left = pan(-0.4), right = pan(0.4); // the tune on one side, its harmony and its echo on the other; bass and drums in the middle
  fade.gain.value = 0; fade.connect(R.out); echo.delayTime.value = 3 * S[th]; back.gain.value = 0.3; tail.gain.value = 0.3; echo.connect(tail).connect(th ? left : right); echo.connect(back).connect(echo);
  return { ac, th, mid, air, left, right, echo, fade, live, bits: R.bits, waves: R.waves, stair: R.stair, crush: R.crush, lv: [0, 0, 0, 0], n: 0,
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
