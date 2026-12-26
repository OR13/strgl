// Battle HUD: a marble angel and a basalt demon each hold a glass orb set in a crenellated stone collar. The liquid in the
// orb is that side's keep health (blue for the castle, red for the fortress); the sockets in the stone tray beside the
// statue hold the upgrades that side has learned, and the wave clock sits in a carved pendant between the two trays.
// Original vector art on integer grids, drawn with crisp edges so it reads as pixel art at any scale.
// Read-only: it only ever looks at sim.sides[].keep / .tech and sim.active(); it never changes the simulation.
import { FACTIONS, TECH } from './data.js';
import { icon } from './icons.js';

const CX = 17, CY = 22, R = 8, TOP = CY - R, SPAN = R * 2; // the liquid lives in the inner sphere: y 14..30
// A circle built from whole grid rows, so the glass has stepped pixel edges instead of a smooth curve.
const disc = (cx, cy, r) => { let d = ''; for (let y = -r; y < r; y++) { const w = Math.round(Math.sqrt(r * r - (y + 0.5) ** 2)); d += `M${cx - w} ${cy + y}h${2 * w}v1h${-2 * w}z`; } return d; };
const paths = list => list.map(([fill, d, o]) => `<path fill="${fill}"${o ? ` fill-opacity="${o}"` : ''} d="${d}"/>`).join('');
const both = list => { const p = paths(list); return p + `<g transform="translate(34 0) scale(-1 1)">${p}</g>`; }; // left half, mirrored

const ARM = 'M10 9h3v2h-3zM8 10h2v2h-2zM7 12h2v3h-2zM6 15h2v6h-2zM7 21h2v3h-2z', ARM_LIT = 'M10 9h3v1h-3zM8 10h2v1h-2zM7 12h1v3h-1zM6 15h1v6h-1z', HAND = 'M8 23h3v2h-3z';
const BASE = 'M12 31h10v1h-10zM10 32h14v2h-14zM8 34h18v2h-18z', TRIM = 'M12 31h10v1h-10zM8 34h18v1h-18z';
const ART = [
  { // Angel: feathered wings, halo, marble and gold.
    glass: '#0a1124', lip: '#8fc2ff', stud: '#fcc84a', liquid: ['#8fc2ff', '#2f6fe0', '#132c66'], foam: '#d6ebff',
    back: [
      ['#e9e4d4', 'M12 8h-2v-2h-2v-2h-2v-1h-3v1h-1v2h-1v8h1v4h1v3h1v2h2v-3h1v-3h1v-3h2v-2h2z'],
      ['#b9b3c4', 'M2 9h1v5h-1zM4 7h1v12h-1zM6 7h1v13h-1zM8 8h1v6h-1zM10 10h2v2h-2z'],
      ['#8f8aa6', 'M3 18h1v3h-1zM4 21h2v2h-2zM7 17h1v3h-1z'],
      ['#ffffff', 'M3 3h3v1h-3zM2 4h1v2h-1zM6 4h2v1h-2zM8 6h2v1h-2z'],
    ],
    body: [
      ['#b9b3c4', 'M12 8h10v6h-10z'], ['#e9e4d4', 'M13 8h8v1h-8z'], ['#8f8aa6', 'M16 9h2v5h-2z'],
      ['#fcc84a', 'M14 3h6v2h-6zM14 5h1v3h-1zM19 5h1v3h-1zM15 2h4v1h-4z'], ['#e9e4d4', 'M15 4h4v4h-4z'], ['#4b4763', 'M15 6h1v1h-1zM18 6h1v1h-1z'], ['#b9b3c4', 'M16 8h2v1h-2z'],
      ['#fcc84a', 'M14 0h6v1h-6zM13 1h1v1h-1zM20 1h1v1h-1z'],
    ],
    front: [['#b9b3c4', ARM], ['#e9e4d4', ARM_LIT], ['#f6f4ea', HAND], ['#8f8aa6', 'M8 24h3v1h-3z']],
    base: [['#8f8aa6', BASE], ['#fcc84a', TRIM], ['#b8621a', 'M10 33h14v1h-14z'], ['#e9e4d4', 'M16 32h2v1h-2z']],
  },
  { // Demon: horns, bat wings, basalt and embers.
    glass: '#1d090c', lip: '#ff9a7a', stud: '#f58a3c', liquid: ['#ff9a7a', '#d3301f', '#5c1016'], foam: '#ffd0b8',
    back: [
      ['#7a1f24', 'M12 8h-2v-2h-2v-4h-1v-2h-1v3h-3v-1h-2v2h-1v12h1v-3h1v8h1v-4h1v-2h1v7h1v-4h1v-3h3v-3h2z'],
      ['#4a121a', 'M1 6h1v6h-1zM3 5h1v11h-1zM6 5h1v12h-1zM8 8h1v6h-1zM10 10h2v2h-2z'],
      ['#b0463a', 'M1 3h2v1h-2zM3 3h3v1h-3zM6 0h1v3h-1zM7 2h1v4h-1zM8 6h2v1h-2z'],
      ['#cfc6b0', 'M0 15h1v1h-1zM2 20h1v1h-1zM5 21h1v1h-1z'],
    ],
    body: [
      ['#3a3342', 'M12 8h10v6h-10z'], ['#5b5466', 'M13 8h8v1h-8z'], ['#1f1b28', 'M16 9h2v5h-2z'],
      ['#cfc6b0', 'M13 0h1v2h-1zM14 1h1v3h-1zM20 0h1v2h-1zM19 1h1v3h-1z'], ['#8a8170', 'M14 3h1v1h-1zM19 3h1v1h-1z'],
      ['#8f2320', 'M15 3h4v5h-4z'], ['#5c1016', 'M15 3h4v1h-4zM16 8h2v1h-2z'], ['#fcc84a', 'M15 5h1v1h-1zM18 5h1v1h-1z'], ['#2a0d10', 'M16 7h2v1h-2z'],
    ],
    front: [['#8f2320', ARM], ['#bd3427', ARM_LIT], ['#bd3427', HAND], ['#cfc6b0', 'M11 23h1v1h-1zM10 25h1v1h-1zM8 25h1v1h-1z']],
    base: [['#3a3342', BASE], ['#bd3427', TRIM], ['#f58a3c', 'M16 32h2v1h-2zM11 34h1v1h-1zM22 34h1v1h-1z'], ['#1f1b28', 'M10 33h14v1h-14z']],
  },
];

// Stone shared by the orb collars and the clock pendant: a 16x16 mottle tile (the same one style.css uses as --mottle).
const ST = ['#111014', '#1e1c22', '#2d2a31', '#46424b', '#66616b', '#8d8792'];
const MOTTLE = [['#46424b', 'M0 0h16v16H0z'], ['#3d3942', 'M2 1h3v2H2zM9 3h4v2H9zM1 8h2v3H1zM6 10h4v2H6zM12 11h3v3h-3zM4 14h3v2H4z'],
  ['#514d57', 'M6 1h2v1H6zM13 1h2v2h-2zM3 5h3v2H3zM10 7h3v2h-3zM0 13h2v2H0zM8 14h3v1H8z'], ['#5f5a65', 'M7 1h1v1H7zM4 5h1v1H4zM11 7h1v1h-1zM14 14h1v1h-1z'],
  ['#302d35', 'M5 3h1v1H5zM13 5h1v1h-1zM2 11h1v1H2zM9 12h1v1H9zM15 9h1v1h-1z']];
// Collar: four merlons on the upper arc (left pair, mirrored), mortar joints, and a 2-unit bevelled stone ring.
const MERLON = 'M10 9h4v4h-4zM6 12h4v4h-4z', MERLON_FACE = 'M11 10h2v2h-2zM7 13h2v2h-2z', MERLON_LIT = 'M11 10h2v1h-2zM7 13h2v1h-2z', STUD = 'M11 10h1v1h-1zM7 13h1v1h-1z';
const JOINTS = 'M7 21h2v1h-2zM9 28h3v1h-3zM12 13h1v2h-1z';

function art(s) {
  const a = ART[s], inner = disc(CX, CY, R), ring = disc(CX, CY, R + 2);
  return `<svg viewBox="0 0 34 36" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
<defs><clipPath id="orb-clip${s}"><path d="${inner}"/></clipPath><clipPath id="orb-ring${s}"><path d="${ring}"/></clipPath>
<linearGradient id="orb-liq${s}" gradientUnits="userSpaceOnUse" x1="0" y1="${TOP}" x2="0" y2="${TOP + SPAN}"><stop offset="0" stop-color="${a.liquid[0]}"/><stop offset=".3" stop-color="${a.liquid[1]}"/><stop offset="1" stop-color="${a.liquid[2]}"/></linearGradient></defs>
${both(a.back)}${paths(a.body)}
${both([[ST[0], MERLON], [ST[3], MERLON_FACE], [ST[5], MERLON_LIT], [a.stud, STUD]])}
<path fill="${ST[0]}" d="${disc(CX, CY, R + 3)}"/>
<g clip-path="url(#orb-ring${s})"><path fill="${ST[3]}" d="${ring}"/><path fill="${ST[5]}" fill-rule="evenodd" d="${ring}${disc(CX + 1, CY + 1, R + 2)}"/><path fill="${ST[2]}" fill-rule="evenodd" d="${ring}${disc(CX - 1, CY - 1, R + 2)}"/></g>
${both([[ST[0], JOINTS]])}
<path class="glass" fill="${a.glass}" fill-opacity=".86" d="${inner}"/>
<g clip-path="url(#orb-clip${s})"><rect class="liquid" x="${CX - R}" y="${TOP}" width="${SPAN}" height="${SPAN}" fill="url(#orb-liq${s})" fill-opacity=".94"/><rect class="surface" x="${CX - R}" y="${TOP}" width="${SPAN}" height="1" fill="${a.foam}" fill-opacity=".8"/>
<path fill="#0b0a12" fill-opacity=".3" fill-rule="evenodd" d="${inner}${disc(CX - 2, CY - 2, R - 1)}"/>
<path fill="#000" fill-opacity=".5" fill-rule="evenodd" d="${inner}${disc(CX + 1, CY + 1, R)}"/><path fill="${a.lip}" fill-opacity=".7" fill-rule="evenodd" d="${inner}${disc(CX - 1, CY - 1, R)}"/></g>
<path fill="#fff" fill-opacity=".62" d="M12 17h2v1h-2zM11 18h1v3h-1z"/><path fill="#fff" fill-opacity=".9" d="M13 19h1v1h-1z"/><path fill="#fff" fill-opacity=".22" d="M14 16h4v1h-4z"/>
<path fill="${a.foam}" fill-opacity=".45" d="M22 27h1v1h-1zM21 28h1v1h-1zM23 25h1v2h-1z"/>
${both(a.front)}${paths(a.base)}</svg>`;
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

const sides = [];
export function mountHud() {
  const clock = document.querySelector('#clock');
  if (!clock.querySelector('.housing')) clock.insertAdjacentHTML('afterbegin', housing());
  for (const s of [0, 1]) {
    const orb = document.querySelector('#orb' + s), ups = document.querySelector('#ups' + s);
    orb.innerHTML = art(s);
    sides[s] = { orb, ups, liquid: orb.querySelector('.liquid'), surface: orb.querySelector('.surface'), f: -1, key: null };
  }
}
export function updateHud(sim) {
  for (const S of sim.sides) {
    const h = sides[S.s], F = FACTIONS[S.s], f = Math.max(0, Math.min(1, S.keep.hp / S.keep.max));
    if (f !== h.f) {
      const y = TOP + SPAN * (1 - f); h.f = f;
      h.liquid.setAttribute('y', y); h.liquid.setAttribute('height', SPAN * f); h.surface.setAttribute('y', y); h.surface.setAttribute('height', f > 0 ? 1 : 0);
      h.orb.dataset.frac = f.toFixed(4); h.orb.classList.toggle('low', f < 0.25);
      h.orb.setAttribute('aria-label', `${F.name} ${F.buildings.keep.toLowerCase()} health ${Math.ceil(f * 100)}%`);
    }
    // Learned upgrades in the order they were researched; one whose building has fallen is shown dormant.
    const key = [...S.tech].map(id => id + (sim.active(S.s, id) ? '' : '-')).join();
    if (key === h.key) continue;
    const had = h.key === null ? null : new Set(h.key.split(',').map(k => k.replace('-', '')));
    h.key = key; h.ups.replaceChildren();
    for (const id of S.tech) {
      const li = document.createElement('li'), name = document.createElement('span'), on = sim.active(S.s, id);
      li.dataset.id = id; li.title = TECH[id].name[S.s]; li.className = (on ? '' : 'dormant') + (had && !had.has(id) ? ' new' : '');
      name.className = 'sr'; name.textContent = TECH[id].name[S.s] + (on ? '' : ' (building lost)');
      li.append(icon(id, S.s), name); h.ups.append(li);
    }
  }
}
