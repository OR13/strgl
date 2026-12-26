// A focused, offline lock on the two written scores (no browser, no audio): Good's notes must not drift, and Evil must be
// its own piece in the same console palette -- slower than Good, in E minor with a Phrygian F and a leading-tone D#, with a
// distinctive original opening motif, mostly different bars and a clean exact loop. Run: node tools/music-score-test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bar, BAR, BARS, DRUMS } from '../src/music.js';

const GOOD_DIGEST = '3c372db35b09dc18f29b1202ca9f8334220b6494cefa8b1faf57aba76115d354';
const bpm = th => 240 / BAR[th];
const pc = f => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; // pitch class, C = 0
const events = th => { const out = []; for (let i = 0; i < BARS[th]; i++) for (const e of bar(th, i)) out.push([i, ...e]); return out; };
const pitched = th => events(th).filter(([, , voice]) => !DRUMS.includes(voice)).map(([, , , f]) => f);

// Good is unchanged: this digest covers every event of all 64 bars.
const goodRows = [];
for (let i = 0; i < BARS[0]; i++) for (const e of bar(0, i)) goodRows.push([i, ...e.slice(0, 5)].join('|'));
assert.equal(createHash('sha256').update(goodRows.join('\n')).digest('hex'), GOOD_DIGEST, "Good's score changed");
assert.equal(BARS[0], 64, 'Good must still be 64 bars');
assert.ok(Math.abs(bpm(0) - 126) < 0.01, 'Good tempo changed: ' + bpm(0));
assert.deepEqual([...new Set(pitched(0).map(pc))].sort((a, b) => a - b), [1, 2, 4, 6, 7, 9, 11], 'Good is no longer D major');

// Evil: 64 bars at 108 in E natural minor, with the Phrygian F and the harmonic-minor D#.
assert.equal(BARS[1], 64, 'Evil must be 64 bars');
assert.ok(Math.abs(bpm(1) - 108) < 0.01, 'Evil tempo changed: ' + bpm(1));
assert.ok(bpm(1) < bpm(0) - 5, 'Evil must be slower than Good');
const evilPcs = new Set(pitched(1).map(pc));
for (const p of evilPcs) assert.ok([0, 2, 3, 4, 5, 6, 7, 9, 10, 11].includes(p), 'Evil left E minor: pitch class ' + p);
assert.ok(evilPcs.has(4), 'Evil lost its tonic E');
assert.ok(evilPcs.has(5), 'Evil lost the Phrygian F');
assert.ok(evilPcs.has(3), 'Evil lost the leading-tone D#');
assert.ok(events(1).length < events(0).length, 'Evil should be less busy than Good');

// Grok's original opening motif: C, A, F, E, D, C, A. Keep the Phrygian hook intact.
const opening = bar(1, 0).filter(e => e[1] === 'lead').map(e => e[2]);
assert.deepEqual(opening.map(pc), [0,9,5,4,2,0,9], 'Grok opening motif changed');
assert.deepEqual(bar(1,0).filter(e=>e[1]==='snare').map(e=>Math.round(e[0]/(BAR[1]/16))),[8], 'half-time backbeat');
// Evil stays inside the classic-console voices and is its own set of bars.
const evilVoices = new Set(events(1).map(([, , voice]) => voice));
for (const v of evilVoices) assert.ok(['lead', 'chime', 'tri', 'kick', 'snare', 'tom', 'hat'].includes(v), 'unexpected Evil voice ' + v);
const sig = (th, i) => JSON.stringify(bar(th, i));
const distinct = th => new Set(Array.from({ length: BARS[th] }, (_, i) => sig(th, i))).size;
assert.ok(distinct(1) >= BARS[1] * 0.9, `only ${distinct(1)} different Evil bars of ${BARS[1]}`);
assert.notEqual(sig(1, 0), sig(0, 0), 'Evil opens with Good music');
assert.ok(sig(1, 0) === sig(1, BARS[1]) && sig(0, 0) === sig(0, BARS[0]), 'a score does not repeat exactly after BARS');

console.log(`ok   scores locked: Good 126 BPM D major, 64 bars (digest ${GOOD_DIGEST.slice(0, 12)}...); Evil 108 BPM E minor with F and D#, ${distinct(1)}/${BARS[1]} different bars, opens ${opening.map(f => f.toFixed(1)).join(' > ')}`);
