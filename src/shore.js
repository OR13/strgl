// Riverbank dressing: rooted rush beds, broken wet outcrops and low silt bars.
// Every clump follows the seeded river edge and the carved bank beneath it, with
// clean gaps at lanes and bridges. Purely visual and deterministic on its own stream.
import { W, H, rng, distToLane, riverX, bankHalf, standEdge, CAMPS, ISLE } from './map.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const groundY = d => -0.9 * (1 - smooth(-0.7, 0.35, d)); // same dip makeGround() carves
const bankY = (x, z) => groundY(Math.abs(x - riverX(z)) - bankHalf(z));
const pick = (r, a) => a[(r() * a.length) | 0];
const ROCK = [
  { wet: ['#303c39', '#37443f', '#3d4942'], face: ['#4b5750', '#536058', '#46534d'], edge: ['#626c60', '#59645a'], moss: ['#35532d', '#426135', '#4b6838'] },
  { wet: ['#25272b', '#2c2d31', '#323237'], face: ['#3c393e', '#454146', '#38363b'], edge: ['#50494c', '#494448'], moss: ['#514b43', '#49453f'] },
];
const REED = [
  ['#435d2e', '#506b32', '#60763a', '#718044'],
  ['#5b4d3e', '#6c5843', '#79644b', '#4e453b'],
];
const HEAD = [['#91805a', '#a08c60'], ['#55493e', '#655443']];
const SILT = [
  { mud: ['#514b3b', '#5d5440', '#685c43'], gravel: ['#88795e', '#978364', '#7d725b'] },
  { mud: ['#373236', '#40383a', '#493e3e'], gravel: ['#575053', '#615659', '#4c464a'] },
];
// Long, irregular runs and genuine empty reaches, rather than a prop on every row.
const patch = t => 0.5 + 0.5 * Math.sin(t * 0.83 + 1.7) * Math.sin(t * 0.29 + 4.2);

export function shore(p, map) {
  const r = rng(map.seed + 4177);
  // Camps and trails use a footprint margin; established road/deck clearance is unchanged.
  const clear = (x, y, pad) => {
    if (standEdge(x, y) < pad + 0.5 || distToLane(x, y) < 3.6) return false;
    if (Math.abs(y - ISLE.y) < 0.75 + pad && Math.abs(x - ISLE.x) < bankHalf(y) + 1.5 + pad) return false; // the duel isle and its stones keep their own shore
    for (const c of CAMPS) {
      if (Math.abs(x - c.x) <= 2 + pad && Math.abs(y - c.y) <= 2 + pad) return false;
      const cy = c.y | 0, y0 = Math.min(cy, H >> 1) - 1, y1 = Math.max(cy, H >> 1) + 1;
      if (y >= y0 - pad && y <= y1 + pad) for (const tx of [(c.x | 0) - 1, c.x | 0, (c.x | 0) + 1, W - 2 - (c.x | 0), W - 1 - (c.x | 0), W - (c.x | 0)])
        if (Math.abs(x - tx) <= pad) return false;
    }
    return true;
  };

  for (let y = 0; y < H; y++) for (const side of [-1, 1]) {
    const cy = y + 0.5, evil = side > 0 ? 1 : 0;
    // The duel approaches reserve a large part of the bank; fill more of the remaining safe habitat.
    if (r() >= 0.88 + 0.11 * patch(cy + side * 3.1)) continue;
    // Neighbouring clumps favour the same habitat, but never form an even stripe.
    const drift = Math.sin(cy * 0.47 + side * 2.4), kind = r();
    const type = kind < 0.36 + drift * 0.1 ? 0 : kind < 0.76 ? 1 : 2;
    const sd = type === 0 ? 0.09 + r() * 0.34 : type === 1 ? 0.1 + r() * 0.3 : 0.07 + r() * 0.43;
    const x = riverX(cy) + side * (bankHalf(cy) + sd) + (r() - 0.5) * 0.14;
    const z = cy + (r() - 0.5) * 0.42, pad = type === 1 ? 0.5 : 0.38;
    if (!clear(x, z, pad)) continue;
    const base = bankY(x, z), C = ROCK[evil];
    p.at(x, base, z);
    const gy = (dx, dz) => bankY(x + dx, z + dz) - base;
    // Each fragment is grounded at its own centre instead of bridging the slope.
    const lay = (dx, dz, w, h, d, c, sink = 0.035) =>
      p.box(dx, gy(dx, dz) + h / 2 - sink, dz, w, h, d, c);

    if (type === 0) { // dense rushes rising from one shared, irregular wet root
      const S = SILT[evil];
      lay(0, 0, 0.3 + r() * 0.2, 0.07, 0.46 + r() * 0.24, pick(r, S.mud), 0.045);
      const n = 4 + ((r() * 3) | 0), a = pick(r, REED[evil]), b = pick(r, REED[evil]);
      for (let i = 0; i < n; i++) {
        const dx = (r() - 0.5) * 0.42, dz = (r() - 0.5) * 0.62;
        let h = (evil ? 0.34 : 0.48) + r() * (evil ? 0.62 : 0.65);
        if (evil && r() < 0.28) h *= 0.45; // snapped dead stems between the tall ones
        if (i === n - 1) h *= 0.62; // a low outer leaf gives the bed a ragged skirt
        const w = 0.045 + r() * 0.027, rx = (r() - 0.5) * (evil ? 0.55 : 0.34), rz = (r() - 0.5) * (evil ? 0.65 : 0.44);
        const root = gy(dx, dz) - 0.04;
        p.box(dx, root + h / 2, dz, w, h, w, r() < 0.76 ? a : b, rx, 0, rz);
        if (i === 0 && r() < (evil ? 0.28 : 0.72)) {
          const tx = dx - Math.sin(rz) * h * 0.5, tz = dz + Math.sin(rx) * h * 0.5;
          const ty = root + h * 0.5 + Math.cos(rx) * Math.cos(rz) * h * 0.5;
          p.box(tx, ty + 0.025, tz, w * 1.65, 0.09 + r() * 0.035, w * 1.5, pick(r, HEAD[evil]), rx, 0, rz);
        }
      }
    } else if (type === 1 && r() < 0.38) { // broad, low ledges with a broken landward step
      const wet = pick(r, C.wet), face = pick(r, C.face), dz = (r() - 0.5) * 0.16;
      lay(-side * 0.12, 0, 0.5 + r() * 0.16, 0.13 + r() * 0.05, 0.82 + r() * 0.28, wet, 0.065);
      const dx = side * 0.08, w = 0.4 + r() * 0.16, h = 0.15 + r() * 0.07, d = 0.5 + r() * 0.2, y0 = gy(dx, dz) - 0.025;
      p.box(dx, y0 + h / 2, dz, w, h, d, face);
      p.box(dx - side * 0.025, y0 + h + 0.012, dz - 0.035, w * 0.84, 0.035, d * 0.74, pick(r, C.edge));
      lay(-side * 0.04, dz + (r() < 0.5 ? -1 : 1) * d * 0.43, w * 0.58, h * 0.7, d * 0.28, wet, 0.025);
      if (r() < (evil ? 0.12 : 0.68)) { // moss is attached to the actual upper ledge
        const mh = 0.025 + r() * 0.018;
        p.box(dx + side * w * 0.08, y0 + h + 0.027 + mh / 2, dz + d * 0.06, w * 0.5, mh, d * 0.42, pick(r, C.moss));
      }
    } else if (type === 1) { // an asymmetric cluster, not a ring of identical pebbles
      const n = 3 + ((r() * 2) | 0);
      for (let i = 0; i < n; i++) {
        const main = i === 0, dx = (r() - 0.5) * 0.42 - side * (main ? 0.07 : 0);
        const dz = (i - (n - 1) / 2) * 0.22 + (r() - 0.5) * 0.15;
        const w = (main ? 0.34 : 0.2) + r() * (main ? 0.18 : 0.15);
        const h = (main ? 0.25 : 0.14) + r() * (main ? 0.18 : 0.13), d = 0.24 + r() * 0.22;
        const sink = 0.045 + r() * 0.025, c = pick(r, i === n - 1 ? C.wet : C.face);
        lay(dx, dz, w, h, d, c, sink);
        if (r() < (evil ? 0.12 : 0.58)) {
          const mh = 0.025 + r() * 0.02, top = gy(dx, dz) + h - sink;
          p.box(dx + side * w * 0.06, top + mh / 2 - 0.008, dz, w * (0.48 + r() * 0.2), mh, d * (0.45 + r() * 0.2), pick(r, C.moss));
        }
      }
    } else { // a connected, low silt bar with only a few embedded gravel chips
      const S = SILT[evil], n = 3 + ((r() * 3) | 0), mud = pick(r, S.mud);
      for (let i = 0; i < n; i++) {
        const dz = (i - (n - 1) / 2) * 0.25 + (r() - 0.5) * 0.08;
        const pz = z + dz, psd = Math.max(0.04, sd + (r() - 0.5) * 0.15);
        const dx = riverX(pz) + side * (bankHalf(pz) + psd) - x;
        const w = 0.2 + r() * 0.18, h = 0.035 + r() * 0.025, d = 0.31 + r() * 0.1;
        lay(dx, dz, w, h, d, mud, 0.022);
        if (i > 0 && i < n - 1 && r() < 0.62) {
          const gh = 0.025 + r() * 0.02;
          p.box(dx + (r() - 0.5) * w * 0.4, gy(dx, dz) + h - 0.025 + gh / 2, dz, w * 0.34, gh, d * 0.3, pick(r, S.gravel));
        }
      }
    }
  }
}
