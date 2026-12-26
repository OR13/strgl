// Battle HUD: a marble angel and a basalt demon each hold a glass orb. The liquid in the orb is that side's keep health
// (blue for the castle, red for the fortress) and the tiles beside the statue are the upgrades that side has learned.
// Original vector art on a 34x36 integer grid, drawn with crisp edges so it reads as pixel art at any scale.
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
    rim: '#31476f', liquid: ['#8fc2ff', '#2f6fe0', '#132c66'], foam: '#d6ebff',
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
    rim: '#6b2a22', liquid: ['#ff9a7a', '#d3301f', '#5c1016'], foam: '#ffd0b8',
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

function art(s) {
  const a = ART[s], inner = disc(CX, CY, R);
  return `<svg viewBox="0 0 34 36" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
<defs><clipPath id="orb-clip${s}"><path d="${inner}"/></clipPath>
<linearGradient id="orb-liq${s}" gradientUnits="userSpaceOnUse" x1="0" y1="${TOP}" x2="0" y2="${TOP + SPAN}"><stop offset="0" stop-color="${a.liquid[0]}"/><stop offset=".3" stop-color="${a.liquid[1]}"/><stop offset="1" stop-color="${a.liquid[2]}"/></linearGradient></defs>
${both(a.back)}${paths(a.body)}
<path class="rim" fill="${a.rim}" d="${disc(CX, CY, R + 1)}"/><path class="glass" fill="#0b0a12" fill-opacity=".72" d="${inner}"/>
<g clip-path="url(#orb-clip${s})"><rect class="liquid" x="${CX - R}" y="${TOP}" width="${SPAN}" height="${SPAN}" fill="url(#orb-liq${s})" fill-opacity=".94"/><rect class="surface" x="${CX - R}" y="${TOP}" width="${SPAN}" height="1" fill="${a.foam}" fill-opacity=".8"/>
<path fill="#0b0a12" fill-opacity=".26" fill-rule="evenodd" d="${inner}${disc(CX - 2, CY - 2, R - 1)}"/></g>
<path fill="#fff" fill-opacity=".62" d="M12 17h2v1h-2zM11 18h1v3h-1z"/><path fill="#fff" fill-opacity=".2" d="M22 27h1v1h-1zM21 28h1v1h-1z"/>
${both(a.front)}${paths(a.base)}</svg>`;
}

const sides = [];
export function mountHud() {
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
