import * as data from './data.js';
// Battle HUD: a kneeling stone angel and a crouching stone demon, each set in a carved castle niche, lean in toward the
// trays and cradle a glass globe. The liquid in the globe is that side's keep health (blue for the castle, red for the
// fortress); the sockets in the stone tray beside the statue hold the upgrades that side has learned, and the wave clock
// sits in a carved pendant between the two trays.
// Original pixel art: each statue is a list of simple shapes (in the angel's left-hand, facing-right frame; the demon is
// drawn mirrored so both face inward) rasterized onto a 68x72 grid with outlines, top-left light, a globe-lit rim and
// chisel pitting, then emitted as one crisp-edged path per colour.
// Read-only: it only ever looks at sim.sides[].keep / .tech and sim.active(); it never changes the simulation.
import { FACTIONS, TECH, UPGRADE_IDS, UPGRADES, HEROES } from './data.js';
import { icon, displayResources, resourceLabels } from './icons.js';

const W = 68, H = 72, GX = 44, CY = 44, R = 11, TOP = CY - R, SPAN = R * 2; // globe: glass radius 11, liquid rows 33..55
const cxOf = s => s ? W - GX : GX; // the globe sits on the inner side, toward the trays
// A circle built from whole grid rows, so the glass has stepped pixel edges instead of a smooth curve.
const disc = (cx, cy, r) => { let d = ''; for (let y = -r; y < r; y++) { const w = Math.round(Math.sqrt(r * r - (y + 0.5) ** 2)); d += `M${cx - w} ${cy + y}h${2 * w}v1h${-2 * w}z`; } return d; };
const paths = list => list.map(([fill, d, o]) => `<path fill="${fill}"${o ? ` fill-opacity="${o}"` : ''} d="${d}"/>`).join('');

// Stone ramp shared by statues, niche and clock pendant: 0 crevice .. 6 chipped highlight.
const T = ['#0d0c10', '#1b1a1f', '#2b2830', '#403c45', '#5c5762', '#7e7884', '#a49eaa'];
const GOLD = ['#1d170e', '#3a2f1c', '#5c4c2e', '#7d6a42', '#a08a5a', '#c2aa72', '#dcc690'];
const EMBER = ['#1c0a0a', '#3a1210', '#5c1c16', '#7e2a1e', '#a23c26', '#c85a32', '#e88a4a'];
const ST = T.slice(0, 6); // clock pendant ramp
const MOTTLE = [['#46424b', 'M0 0h16v16H0z'], ['#3d3942', 'M2 1h3v2H2zM9 3h4v2H9zM1 8h2v3H1zM6 10h4v2H6zM12 11h3v3h-3zM4 14h3v2H4z'],
  ['#514d57', 'M6 1h2v1H6zM13 1h2v2h-2zM3 5h3v2H3zM10 7h3v2h-3zM0 13h2v2H0zM8 14h3v1H8z'], ['#5f5a65', 'M7 1h1v1H7zM4 5h1v1H4zM11 7h1v1h-1zM14 14h1v1h-1z'],
  ['#302d35', 'M5 3h1v1H5zM13 5h1v1h-1zM2 11h1v1H2zM9 12h1v1H9zM15 9h1v1h-1z']];

// Shapes: poly [x,y,...] | line [x,y,...] with width w | ell [cx,cy,rx,ry] | ring [cx,cy,r0,r1] | px [[x,y],...].
// t = base tone on ramp p (default stone); c = flat colour, no shading; o:false = no outline; well = recessed shading.
const line = (w, p, more) => ({ line: p, w, ...more });
const joints = c => {
  const out = [];
  for (let y = 7; y < 60; y += 7) out.push(line(1, [0, y + .5, 8, y + .5], { c }), line(1, [61, y + .5, 68, y + .5], { c }));
  for (let y = 0, k = 0; y < 60; y += 7, k++) out.push(line(1, [k % 2 ? 2.5 : 5.5, y, k % 2 ? 2.5 : 5.5, y + 7], { c }), line(1, [k % 2 ? 64.5 : 66.5, y, k % 2 ? 64.5 : 66.5, y + 7], { c }));
  return out;
};
const NICHE = [
  { poly: [6, -1, 62, -1, 62, 61, 6, 61], t: 1, well: true }, // recessed back wall
  line(1.2, [31, 31, 32, 22, 35, 15, 39, 9.5, 44, 5], { c: T[0] }), line(1.2, [57, 31, 56, 22, 53, 15, 49, 9.5, 44, 5], { c: T[0] }), // pointed arch over the globe
  line(1, [32.5, 31, 33.5, 22, 36.5, 15.5, 40.5, 10.5, 44, 7], { c: T[3] }), line(1, [55.5, 31, 54.5, 22, 51.5, 15.5, 47.5, 10.5, 44, 7], { c: T[3] }),
  { poly: [0, -1, 8, -1, 8, 61, 0, 61], t: 3 }, { poly: [61, -1, 68, -1, 68, 61, 61, 61], t: 3 }, // outer pilaster, inner jamb
  ...joints(T[1]),
  { poly: [0, 21, 10, 21, 10, 25, 0, 25], t: 4 }, { poly: [59, 21, 68, 21, 68, 25, 59, 25], t: 4 }, // capitals
  { poly: [0, 25, 9, 25, 8, 27, 0, 27], t: 2, o: false }, { poly: [60, 25, 68, 25, 68, 27, 61, 27], t: 2, o: false },
  { poly: [0, 60, 68, 60, 68, 63, 0, 63], t: 5 }, // cornice
  { poly: [1, 63, 67, 63, 67, 68, 1, 68], t: 3 }, { poly: [6, 68, 62, 68, 60, 72, 8, 72], t: 2 }, // cut courses, stepped corbel
  ...[12, 27, 41, 56].map(x => line(1, [x + .5, 63, x + .5, 68], { c: T[1] })), ...[20, 34, 48].map(x => line(1, [x + .5, 68, x + .5, 72], { c: T[0] })),
  { poly: [GX - 6, 62, GX - 4, 58, GX - 9, 55, GX + 9, 55, GX + 4, 58, GX + 6, 62], t: 4 }, // globe cup
];

const ANGEL = { rim: '#5d7aa8', ramp: T, back: [
  { poly: [31, 21, 31, 13, 27, 6, 20, 1, 13, 0, 17, 4, 20, 9, 22, 15, 25, 22], t: 2 }, // far wing
  { poly: [30, 21, 26, 12, 19, 5, 10, 1, 3, 1, 7, 4, 3, 7, 7, 10, 2, 14, 6, 17, 1, 21, 6, 24, 1, 28, 7, 31, 3, 35, 11, 37, 19, 36, 26, 32], t: 4 }, // near wing, swept back
  ...[[25, 21, 9, 10], [24, 25, 8, 17], [24, 28, 8, 24], [23, 31, 9, 31], [22, 33, 13, 35]].map(p => line(1, p, { c: T[2] })),
  line(1, [28, 17, 22, 12, 15, 9], { c: T[5] }), line(1, [26, 20, 20, 16, 13, 14], { c: T[3] }),
  { ring: [29.5, 13, 6.2, 8], p: GOLD, t: 3 }, // halo
  { poly: [24, 36, 33, 37, 37, 46, 37, 53, 35, 61, 9, 61, 13, 54, 19, 45], t: 4 }, // robe over the kneeling legs
  { poly: [6, 58, 13, 57, 14, 61, 5, 61], t: 3 },
  ...[[31, 40, 33, 52, 32, 60], [27, 41, 25, 52, 23, 60], [21, 48, 17, 60]].map(p => line(1, p, { c: T[2] })), line(1, [33, 41, 35, 50], { c: T[5] }),
  { poly: [26, 22, 33, 20, 38, 22, 40, 27, 37, 33, 33, 38, 25, 39, 23, 33, 24, 27], t: 5 }, // torso, leaning in
  line(2, [24, 37.5, 34, 36.5], { p: GOLD, t: 2, o: false }),
  line(1, [34, 23, 36, 30], { c: T[4] }), line(1, [30, 25, 31, 33], { c: T[4] }),
  { poly: [31, 19, 35, 19, 35.5, 23, 30.5, 23], t: 3 },
  { poly: [29, 10, 33, 8.5, 37, 10, 38, 13, 39.5, 15, 38.5, 16.2, 38.5, 18, 36.5, 20.5, 33, 21, 31, 20, 29, 18, 28, 14], t: 5 }, // head in profile
  { poly: [27.5, 9, 33, 7, 37.5, 9, 37, 11, 34, 11, 32, 12.5, 31, 16, 30.5, 20, 28, 20, 27, 14], t: 4 }, // hair
  line(1, [34, 8.5, 29.5, 12.5], { c: T[2] }), line(1, [35.5, 9.5, 30.5, 16], { c: T[2] }),
  { px: [[36, 14]], c: T[1] }, { px: [[36, 13], [37, 13]], c: T[5] }, { px: [[37, 18]], c: T[2] }, { px: [[39, 15]], c: T[6] },
], front: [
  line(3.6, [36, 23, 40, 26, 44, 28.5], { t: 4 }), { poly: [40, 27, 46, 25.5, 50, 28, 48, 31.5, 41, 31.5], t: 5 }, { px: [[44, 30], [46, 30], [48, 30]], c: T[3] },
  line(5, [29, 23, 26.5, 30, 27.5, 36], { t: 5 }), line(4.4, [27.5, 36, 30, 44, 32.5, 50], { t: 5 }),
  { poly: [29.5, 47, 36, 50, 42, 55, 40, 58, 32, 56.5, 28, 51], t: 5 }, { px: [[34, 53], [36, 54], [38, 55]], c: T[3] },
] };

const DEMON = { rim: '#8e3a2e', ramp: T, back: [
  { poly: [33, 20, 30, 9, 26, 1, 20, 0, 22, 5, 21, 10, 24, 15, 26, 22], t: 2 }, line(2, [33, 20, 30, 9, 26, 1], { t: 3, o: false }), // far wing
  { poly: [30, 21, 19, 9, 12, 3, 1, 1, 5, 7, 1, 13, 6, 19, 2, 26, 8, 29, 11, 35, 18, 34, 25, 31], t: 2 }, // bat wing membrane, swept back
  ...[[12, 3, 1, 1], [12, 3, 1, 13], [12, 3, 2, 26], [12, 3, 11, 35]].map(p => line(1.6, p, { t: 4, o: false })),
  line(2.6, [30, 21, 19, 9, 12, 3], { t: 4, o: false }), { px: [[12, 2], [13, 1]], c: T[5] },
  line(2.4, [22, 48, 12, 52, 6, 57, 9, 60], { t: 3 }), { poly: [7, 58, 12, 57, 11, 61.5, 5, 61.5], p: EMBER, t: 2 }, // tail
  line(4, [24, 44, 17, 52, 15, 59], { t: 3 }), { poly: [11, 58, 18, 58, 18, 61.5, 11, 61.5], t: 1 }, // rear leg, hoof
  { poly: [24, 37, 33, 38, 37, 47, 34, 53, 26, 50], t: 3 }, line(3.6, [35, 51, 33, 56, 30, 59.5], { t: 3 }), { poly: [26, 58, 33, 58, 33, 61.5, 26, 61.5], t: 1 },
  { poly: [26, 21, 34, 19, 40, 22, 42, 28, 38, 35, 33, 39, 24, 39, 22, 32, 23, 26], t: 3 }, // hunched torso
  line(1, [33, 24, 38, 26], { c: T[2] }), line(1, [32, 29, 34, 35], { c: T[2] }), line(1, [27, 30, 29, 33], { c: T[2] }), line(1, [26, 34, 28, 36], { c: T[2] }),
  { poly: [31, 18, 36, 18, 37, 23, 30, 23], t: 3 },
  { poly: [30, 13, 25, 10, 29, 16.5], t: 3 }, // pointed ear
  { poly: [29, 10, 34, 9, 38, 11, 39, 13, 41, 15, 40, 17, 39, 19, 37, 21, 32, 21, 29, 18, 28, 14], t: 3 }, // head in profile
  line(1.5, [34, 12.2, 39.5, 13.2], { t: 5, o: false }), { px: [[37, 14], [38, 14]], c: '#ff7a36' }, { px: [[36, 14]], c: EMBER[3] },
  { px: [[40, 18], [39, 18]], c: T[0] }, { px: [[39, 19]], c: '#9a928a' },
  { poly: [35, 10, 35.5, 6, 33.5, 3, 31, 2, 32.5, 5, 33, 9], t: 3 }, // far horn
  { poly: [32, 10.5, 30, 6, 27, 3, 23, 1.5, 20.5, 2.5, 24, 4, 27, 7, 29, 11], t: 4 }, { px: [[21, 2], [22, 2]], c: EMBER[3] }, // near horn swept back
  line(1, [26.5, 3.5, 26, 5], { c: T[2] }), line(1, [29, 6, 28, 8], { c: T[2] }),
], front: [
  line(3.8, [37, 23, 42, 26, 45, 28.5], { t: 4 }), { poly: [42, 27, 47, 26, 50, 28, 48, 31, 43, 31], t: 4 }, { px: [[48, 31], [50, 29], [45, 31]], c: '#9a928a' },
  line(5.2, [29, 23, 25.5, 30, 26.5, 36], { t: 4 }), line(4.6, [26.5, 36, 29.5, 44, 32.5, 50], { t: 4 }),
  { poly: [31, 48, 36, 51, 40, 55, 38, 57, 32, 55, 29, 51], t: 4 }, { px: [[40, 56], [38, 57], [36, 56]], c: '#9a928a' },
] };

const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function inside(sh, x, y) {
  if (sh.poly) { const p = sh.poly; let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }
  if (sh.line) { const p = sh.line, r = sh.w / 2; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)); if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= r * r) return true; } return false; }
  if (sh.ell) { const [cx, cy, rx, ry] = sh.ell; return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1; }
  if (sh.ring) { const [cx, cy, r0, r1] = sh.ring, d = Math.hypot(x - cx, y - cy); return d >= r0 && d <= r1; }
  return false;
}
// Rasterize one layer of shapes for side s (1 = mirrored) into a W*H array of colours (null = clear).
function raster(list, s, rim, g = new Array(W * H).fill(null)) {
  const gx = cxOf(s), toward = s ? -1 : 1;
  for (const sh of list) {
    const m = new Uint8Array(W * H);
    if (sh.px) for (const [x, y] of sh.px) m[y * W + (s ? W - 1 - x : x)] = 1;
    else for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = inside(sh, s ? W - x - 0.5 : x + 0.5, y + 0.5) ? 1 : 0;
    const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x];
    if (sh.o !== false && !sh.c) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!m[y * W + x] && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) g[y * W + x] = T[0];
    const ramp = sh.p || T;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!m[y * W + x]) continue;
      if (sh.c) { g[y * W + x] = sh.c; continue; }
      const lit = !at(x - 1, y) + !at(x, y - 1), dark = !at(x + 1, y) || !at(x, y + 1);
      let t = sh.t;
      if (sh.well) t += dark ? 1 : lit ? -1 : 0;
      else if (lit) t += lit; else if (dark) t -= 1;
      if (!lit && !dark && !sh.well) { const n = hash(x + s * 97, y); if (n < 0.07) t -= 1; else if (n > 0.97) t += 1; }
      let col = ramp[Math.max(0, Math.min(6, t))];
      if (rim && !sh.well && !at(x + toward, y) && Math.hypot(x + 0.5 - gx, y + 0.5 - CY) < R + 7 && ramp === T) col = rim;
      g[y * W + x] = col;
    }
  }
  return g;
}
// One <path> per colour, merging horizontal runs.
function emit(g) {
  const by = new Map();
  for (let y = 0; y < H; y++) for (let x = 0; x < W;) {
    const c = g[y * W + x]; if (!c) { x++; continue; }
    let e = x + 1; while (e < W && g[y * W + e] === c) e++;
    by.set(c, (by.get(c) || '') + `M${x} ${y}h${e - x}v1h${x - e}z`); x = e;
  }
  return [...by].map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('');
}
export function statueLayers(s) {
  const a = s ? DEMON : ANGEL;
  return { back: raster(a.back, s, a.rim, raster(NICHE, s, null)), front: raster(a.front, s, a.rim) };
}

const GLASS = [
  { glass: '#0a1124', lip: '#8fc2ff', stud: '#c2aa72', liquid: ['#8fc2ff', '#2f6fe0', '#132c66'], foam: '#d6ebff' },
  { glass: '#1d090c', lip: '#ff9a7a', stud: '#c85a32', liquid: ['#ff9a7a', '#d3301f', '#5c1016'], foam: '#ffd0b8' },
];
function art(s) {
  const a = GLASS[s], cx = cxOf(s), inner = disc(cx, CY, R), ring = disc(cx, CY, R + 2), L = statueLayers(s);
  const studs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => `M${cx + u * 9 - (u > 0)} ${CY + v * 9 - (v > 0)}h1v1h-1z`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
<defs><clipPath id="orb-clip${s}"><path d="${inner}"/></clipPath><clipPath id="orb-ring${s}"><path d="${ring}"/></clipPath>
<linearGradient id="orb-liq${s}" gradientUnits="userSpaceOnUse" x1="0" y1="${TOP}" x2="0" y2="${TOP + SPAN}"><stop offset="0" stop-color="${a.liquid[0]}"/><stop offset=".3" stop-color="${a.liquid[1]}"/><stop offset="1" stop-color="${a.liquid[2]}"/></linearGradient></defs>
${emit(L.back)}
<path fill="${T[0]}" d="${disc(cx, CY, R + 3)}"/>
<g clip-path="url(#orb-ring${s})"><path fill="${T[4]}" d="${ring}"/><path fill="${T[2]}" fill-rule="evenodd" d="${ring}${disc(cx + 1, CY + 1, R + 2)}"/><path fill="${T[6]}" fill-rule="evenodd" d="${ring}${disc(cx - 1, CY - 1, R + 2)}"/></g>
<path fill="${a.stud}" d="${studs}"/>
<path class="glass" fill="${a.glass}" fill-opacity=".88" d="${inner}"/>
<g clip-path="url(#orb-clip${s})"><rect class="liquid" x="${cx - R}" y="${TOP}" width="${SPAN}" height="${SPAN}" fill="url(#orb-liq${s})" fill-opacity=".95"/><rect class="surface" x="${cx - R}" y="${TOP}" width="${SPAN}" height="1" fill="${a.foam}" fill-opacity=".8"/>
<path fill="#0b0a12" fill-opacity=".3" fill-rule="evenodd" d="${inner}${disc(cx - 2, CY - 2, R - 1)}"/>
<path fill="#000" fill-opacity=".5" fill-rule="evenodd" d="${inner}${disc(cx + 1, CY + 1, R)}"/><path fill="${a.lip}" fill-opacity=".7" fill-rule="evenodd" d="${inner}${disc(cx - 1, CY - 1, R)}"/></g>
<path fill="#fff" fill-opacity=".62" d="M${cx - 6} ${CY - 6}h3v1h-3zM${cx - 7} ${CY - 5}h1v4h-1z"/><path fill="#fff" fill-opacity=".9" d="M${cx - 5} ${CY - 4}h1v1h-1z"/><path fill="#fff" fill-opacity=".22" d="M${cx - 3} ${CY - 8}h6v1h-6z"/>
<path fill="${a.foam}" fill-opacity=".45" d="M${cx + 6} ${CY + 5}h1v1h-1zM${cx + 5} ${CY + 6}h1v1h-1zM${cx + 7} ${CY + 3}h1v2h-1z"/>
${emit(L.front)}</svg>`;
}

// Clock pendant: a carved stone block hung from the top edge with a stepped gothic point, a string course under the
// timer window and an engraved knot. 46 units wide; taller than it ever shows so a notch's safe area never bares it.
const CW = 46, CH = 72, POINT = [1, 2, 4, 6, 9, 12, 16, 19];
function housing() {
  const hw = y => y < CH - POINT.length ? CW / 2 : CW / 2 - POINT[y - (CH - POINT.length)];
  const span = (y, w) => [CW / 2 - w, CW / 2 + w - 1], rect = (x0, x1, y) => x1 < x0 ? '' : `M${x0} ${y}h${x1 - x0 + 1}v1h${-(x1 - x0 + 1)}z`;
  let out = '', face = '', lit = '', dark = '';
  const faceW = y => y >= CH - 1 ? 0 : Math.min(hw(y), hw(y + 1)) - 1;
  for (let y = 0; y < CH; y++) {
    const [o0, o1] = span(y, hw(y)); out += rect(o0, o1, y);
    const w = faceW(y); if (w <= 0) continue;
    const [a, b] = span(y, w); face += rect(a, b, y); lit += rect(a, a, y); dark += rect(b, b, y);
    const nw = faceW(y + 1); if (nw < w) { const [c, d] = nw > 0 ? span(y + 1, nw) : [CW, CW - 1]; dark += rect(a + 1, Math.min(b, c - 1), y) + rect(Math.max(a + 1, d + 1), b - 1, y); }
  }
  const course = CH - POINT.length - 2, [ca, cb] = span(course, CW / 2 - 1);
  const knot = [[21, 0], [22, 0], [24, 0], [25, 0], [20, 1], [23, 1], [26, 1], [21, 2], [22, 2], [24, 2], [25, 2]], ky = CH - POINT.length + 1;
  const kd = new Set(knot.map(([x, y]) => x + ',' + y)), px = list => list.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('');
  return `<svg class="housing" viewBox="0 0 ${CW} ${CH}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
<defs><pattern id="clock-stone" width="16" height="16" patternUnits="userSpaceOnUse">${paths(MOTTLE)}</pattern></defs>
<path fill="${ST[0]}" d="${out}"/><path fill="url(#clock-stone)" d="${face}"/><path fill="${ST[4]}" d="${lit}"/><path fill="${ST[2]}" d="${dark}"/>
<path fill="${ST[0]}" d="${rect(ca + 1, cb - 1, course)}"/><path fill="${ST[4]}" d="${rect(ca + 1, cb - 1, course + 1)}"/>
<path fill="#a08a5f" d="M3 ${course - 3}h1v1h-1zM${CW - 4} ${course - 3}h1v1h-1z"/><path fill="${ST[0]}" d="M3 ${course - 2}h1v1h-1zM${CW - 4} ${course - 2}h1v1h-1z"/>
<path fill="${ST[4]}" d="${px(knot.map(([x, y]) => [x + 1, y + 1]).filter(([x, y]) => !kd.has(x + ',' + y)).map(([x, y]) => [x, y + ky]))}"/><path fill="${ST[0]}" d="${px(knot.map(([x, y]) => [x, y + ky]))}"/></svg>`;
}

// The same compact socket and read-only state in both factions; blue-gold enamel for
// the castle, scorched iron and a small green glint for the fortress. No new HUD controls.
export const researchStyle = (s,active=true) => !active?{state:'dormant',accent:'#7e7884',background:null,shadow:null}:s?{
  state:'active',accent:'#e07b4b',background:'linear-gradient(145deg,#492c2d,#25191d 65%,#171b14)',
  shadow:'inset 1px 1px 0 #9a5145,inset -1px -1px 0 #170d12,inset 0 0 0 2px #582e2d'
}:{
  state:'active',accent:'#8bc8f5',background:'linear-gradient(145deg,#303f56,#1c2735 65%,#211b18)',
  shadow:'inset 1px 1px 0 #b49b62,inset -1px -1px 0 #101721,inset 0 0 0 2px #365b7c'
};
function researchSocket(li,s,active) {
  const a=researchStyle(s,active);
  li.dataset.state=a.state;li.style.setProperty('--gold',a.accent);
  li.style.background=a.background||'';
  li.style.boxShadow=a.shadow||'';
}
const sides = [];
export function mountHud() {
  const clock = document.querySelector('#clock');
  if (!clock.querySelector('.housing')) clock.insertAdjacentHTML('afterbegin', housing());
  for (const s of [0, 1]) {
    const orb = document.querySelector('#orb' + s), ups = document.querySelector('#ups' + s);
    orb.innerHTML = art(s);
    const tray = document.createElement('div'), resources = document.createElement('ul'), counters = {};
    tray.className = 'keep-tray';
    resources.className = 'resources hud-resources';
    resources.setAttribute('aria-label', FACTIONS[s].name + ' resources');
    for (const key of displayResources) {
      const label = resourceLabels[key];
      const li = document.createElement('li'), ic = document.createElement('i'), n = document.createElement('b');
      ic.className = key; ic.setAttribute('aria-hidden','true'); n.textContent = '0';
      li.dataset.resource = key; li.title = label; li.setAttribute('aria-label', label + ': 0');
      li.append(ic, n); resources.append(li); counters[key] = { li, n, label };
    }
    const roster = document.createElement('ul');
    roster.className = 'hero-roster';
    roster.setAttribute('aria-label', FACTIONS[s].name + ' heroes');
    const heroRows = {};
    for (const [type, hero] of Object.entries(HEROES)) {
      const li = document.createElement('li'), portrait = icon('hero:' + type, s), level = document.createElement('b');
      li.dataset.hero = type; li.hidden = true;
      portrait.setAttribute('aria-hidden', 'true'); level.className = 'hero-level'; level.setAttribute('aria-hidden','true');
      li.append(portrait, level); roster.append(li); heroRows[type] = {li, level, lastLevel:0};
    }
    roster.hidden = true;
    ups.before(tray); tray.append(resources, ups, roster);
    sides[s] = { orb, ups, counters, roster, heroRows, seenHeroes: new Set(), heroSim: null, liquid: orb.querySelector('.liquid'), surface: orb.querySelector('.surface'), f: -1, key: null };
  }
}
// Keep one durable slot per real hero type. Unrecruited heroes stay off the
// battlefield HUD. The icon and level are the only visible contents;
// the actual name, status and level remain available to assistive tech.
function updateHeroHud(sim, s, h, living, training) {
  if (h.heroSim !== sim) { h.heroSim = sim; h.seenHeroes.clear(); for(const row of Object.values(h.heroRows))row.lastLevel=0; }
  let count = 0;
  for (const [type, row] of Object.entries(h.heroRows)) {
    const {li,level}=row;
    const hero = living[s][type], queued = training[s][type];
    if (hero || queued || sim.sides[s].heroRecruitments?.[type] > 0) h.seenHeroes.add(type);
    const visible = h.seenHeroes.has(type);
    if (li.hidden === visible) li.hidden = !visible;
    if (!visible) continue;
    count++;
    const state = hero ? 'active' : queued ? 'training' : 'fallen';
    if(hero)row.lastLevel=hero.level||1;
    // A newly queued/training hero begins at level one; a fallen icon
    // retains the last observed level, visibly struck through in CSS.
    const value=hero?row.lastLevel:queued?1:row.lastLevel;
    const text=value?String(value):'–';
    const status=hero?'level '+value:queued?(queued==='next'?'queued':'training')+', starting level 1':value?'fallen, last level '+value:'fallen, level unknown';
    const label=HEROES[type].names[s]+', '+status;
    if(li.dataset.state!==state)li.dataset.state=state;
    if(level.textContent!==text)level.textContent=text;
    if(li.title!==label){li.title=label;li.setAttribute('aria-label',label);}
  }
  h.roster.hidden = count === 0;
}
export function updateHud(sim) {
  // One small pass over the armies and the training queues, independent of
  // upgrade changes. A dead unit lingering before sim cleanup is never active.
  const living = [{}, {}], training = [{}, {}];
  for (const u of sim.units || []) if ((u.s === 0 || u.s === 1) && u.hp > 0 && HEROES[u.type]) living[u.s][u.type] = u;
  for (const b of sim.buildings || []) if ((b.s === 0 || b.s === 1) && b.hp > 0) {
    if (HEROES[b.next]) training[b.s][b.next] = 'next';
    if (HEROES[b.train]) training[b.s][b.train] = 'train';
  }
  for (const S of sim.sides) {
    const h = sides[S.s], F = FACTIONS[S.s], f = Math.max(0, Math.min(1, S.keep.hp / S.keep.max));
    updateHeroHud(sim, S.s, h, living, training);
    for (const [key, { li, n, label }] of Object.entries(h.counters)) {
      const count = String(Math.floor(S[key] ?? 0));
      if (n.textContent !== count) { n.textContent = count; li.style.setProperty('--digits',count.length); li.toggleAttribute('data-wide',count.length>3); li.setAttribute('aria-label', label + ': ' + count); }
    }
    if (f !== h.f) {
      const y = TOP + SPAN * (1 - f); h.f = f;
      h.liquid.setAttribute('y', y); h.liquid.setAttribute('height', SPAN * f); h.surface.setAttribute('y', y); h.surface.setAttribute('height', f > 0 ? 1 : 0);
      h.orb.dataset.frac = f.toFixed(4); h.orb.classList.toggle('low', f < 0.25);
      h.orb.setAttribute('aria-label', `${F.name} ${F.buildings.keep.toLowerCase()} health ${Math.ceil(f * 100)}%. Inspect ${F.name} town`);
    }
    // Learned upgrades in the order they were researched; one whose building has fallen is shown dormant.
    const techKey = [...S.tech].map(id => id + (sim.active(S.s, id) ? '' : '-')).join();
    const local = UPGRADE_IDS.map(id => [id, sim.upBought(S.s, id), sim.upLevel(S.s, id)]).filter(([, n]) => n > 0);
    const key = techKey + '|' + local.map(([id, n, active]) => id + ':' + n + ':' + active).join();
    if (key === h.key) continue;
    const had = h.key === null ? null : new Set(h.key.split('|')[0].split(',').map(k => k.replace('-', '')));
    h.key = key; h.ups.replaceChildren();
    for (const id of S.tech) {
      const li = document.createElement('li'), name = document.createElement('span'), on = sim.active(S.s, id);
      researchSocket(li,S.s,on);li.dataset.id = id; li.title = TECH[id].name[S.s]; li.className = (on ? '' : 'dormant') + (had && !had.has(id) ? ' new' : '');
      name.className = 'sr'; name.textContent = TECH[id].name[S.s] + (on ? '' : ' (building lost)');
      li.append(icon(id, S.s), name); h.ups.append(li);
    }
    // One compact total for local improvements, rather than one HUD icon per repeatable level.
    if (local.length) {
      const li = document.createElement('li'), name = document.createElement('span'), count = document.createElement('span');
      const total = local.reduce((n, [, levels]) => n + levels, 0);
      researchSocket(li,S.s,local.some(([,n,active])=>active>0));li.dataset.id = 'up:local'; li.className = 'local-levels'+(local.every(([,n,active])=>!active)?' dormant':'');
      li.title = local.map(([id, n, active]) => UPGRADES[id].name[S.s] + ' · ' + n + (active ? '' : ' (building lost)')).join('; ');
      name.className = 'sr'; name.textContent = li.title;
      count.className = 'local-count'; count.textContent = total > 99 ? '99+' : String(total); count.setAttribute('aria-hidden', 'true');
      li.append(icon('up:melee', S.s), name, count); h.ups.append(li);
    }
  }
}


export const powers = data.GOD_POWERS || {};
// The strip is anchored by CSS to the statue's own size. Only reflow the supporting
// panels when their natural rectangles collide; observe layout changes, never the tick.
function keepPowerAnchor(row) {
  const keep=row.closest('.keep'),orb=keep.querySelector('.orb'),ups=keep.querySelector('.ups'),resources=keep.querySelector('.hud-resources'),roster=keep.querySelector('.hero-roster');
  let last='';
  const intersects=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
  function layout(){
    const key=[keep.clientWidth,innerWidth,innerHeight,ups.childElementCount,...[...resources.children].map(li=>li.querySelector('b').textContent.length),...[...roster.children].map(li=>li.hidden?'':li.textContent),...Array.from(row.children,b=>b.hidden?0:1)].join('|');
    if(key===last)return;last=key;
    keep.classList.remove('hud-stacked','hud-shifted','hud-roster-below');
    const p=row.getBoundingClientRect(),o=orb.getBoundingClientRect(),u=ups.getBoundingClientRect(),r=resources.getBoundingClientRect();
    if(intersects(p,u)||intersects(p,r)){
      const overhang=Math.max(0,p.width-o.width);
      if(!intersects(p,r)&&keep.clientWidth-p.width>=Math.min(120,u.width)){
        keep.style.setProperty('--power-overhang',overhang+'px');keep.classList.add('hud-shifted');
      }else keep.classList.add('hud-stacked');
    }else if(intersects(p,roster.getBoundingClientRect()))keep.classList.add('hud-roster-below');
  }
  const observer=new ResizeObserver(layout);for(const el of [keep,orb,ups,resources,roster,row])observer.observe(el);
  window.addEventListener('resize',layout);layout();
}
export function mountPowers(select, challenge) {
  const slots = [], calls = [];
  for (const side of [0, 1]) {
    const row = document.createElement('div');
    row.className = 'power-row';
    for (const [id, power] of Object.entries(powers)) {
      if (power.side !== side) continue;
      const button = document.createElement('button'), badge = document.createElement('small');
      button.dataset.power = id;button.style.setProperty('--gold',researchStyle(side).accent);
      button.disabled = true;
      button.append(icon(id, side), badge);
      button.onclick = () => select(id);
      row.append(button);
      slots.push({ id, power, button, badge });
    }
    if(challenge){
      const button=document.createElement('button'),badge=document.createElement('small');
      button.dataset.challenge=side;button.hidden=true;button.disabled=true;button.append(icon('up:melee',side),badge);
      button.onclick=()=>challenge(side);row.append(button);calls.push({side,button,badge});
    }
    if (row.childElementCount) { document.querySelector('#orb' + side).after(row); keepPowerAnchor(row); }
  }
  return (sim, player, armed) => {
    for(const {side,button,badge} of calls){
      button.hidden=player!==side;const state=player===side?sim.challengeState?.(side):null;
      badge.textContent=state?.remaining?Math.ceil(state.remaining)+'s':'Duel';
      button.disabled=!state?.ready;button.title=state?.reason||'Call a hero duel';
      button.setAttribute('aria-label','Duel challenge: '+button.title);
    }
    for (const { id, power, button, badge } of slots) {
      const state = sim.powerState?.(power.side, id);
      const status = !state?.unlocked ? 'Locked' : state.remaining > 0 ? Math.ceil(state.remaining) + 's' : state.ready ? 'Ready' : 'Unavailable';
      badge.textContent = status;
      const st=!state?.unlocked?'locked':state.remaining>0?'cooldown':state.ready?'ready':'unavailable';
      if(button.dataset.state!==st){
        button.dataset.state=st;
        button.style.borderColor=st==='ready'?(power.side?'#a57b49':'#79a9ce'):st==='cooldown'?'#736d77':'#4d4852';
        button.style.background=st==='ready'?researchStyle(power.side).background:'';
      }
      button.disabled = player !== power.side || !state?.ready || !state.unlocked || !sim.castPower;
      button.setAttribute('aria-pressed', armed === id);
      button.title = [power.name, status, state?.reason, state?.unlocked ? power.target : 'Win a hero duel to unlock'].filter(Boolean).join(' · ');
      button.setAttribute('aria-label', button.title);
    }
  };
}
