// Ground dress: sparse grass tufts, moss, dead scrub and low rock clusters along the
// forest margins, river banks and open outskirts, so bare ground reads as terrain.
// Purely visual: no cells, sim state or pathfinding are touched. Deterministic per seed.
import { W, H, TREE, WATER, idx, rng, distToLane, riverX, riverHalf, CAMPS, COURT, PLOTS } from './map.js';
import { BUILDINGS } from './data.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const blightAt = (x, y) => smooth(-2.5, 3.5, x - riverX(y));
const GRASS = ['#5f9c43', '#6fae4e', '#548c3a', '#7fbc58', '#8ab554'];
const ASH = ['#6e5b50', '#7d685c', '#5a4a44', '#8a7364'];
const MOSS = ['#3e6f30', '#477d36', '#37652c'];
const ROCK = ['#8f897b', '#77716a', '#9c968a', '#6d6759'];
const ROCK_E = ['#6e655b', '#5c544c', '#7d7266', '#665e52'];
const STUB = '#3b2f2c', SCRUB = '#4a3c38';

export function dress(p, map, sim) {
  const { cells, seed } = map, r = rng(seed + 913);
  // ---- exclusion masks ----
  // block: all dress (plots +1, mine, camps and their trails). Tuft/moss reach is ~0.34
  // so they stay inside their host cell; rocks reach ~0.8, so rockBlock adds a ±2 plot
  // ring (and a wider mine/camp box) to keep clusters off reservations.
  const block = new Uint8Array(W * H), rockBlock = new Uint8Array(W * H).fill(1);
  const plots = [];
  const pm = sim && typeof sim.plotMask === 'function' ? sim.plotMask() : null;
  if (pm) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pm[idx(x, y)]) plots.push([x, y]);
  } else { // use the same match layout when rendering without a sim
    for (const s of [0, 1]) for (const type in PLOTS) PLOTS[type].forEach((_, i) => {
      const [x, y] = map.layout.plots[s][type][i], d = BUILDINGS[type];
      for (let j = 0; j < d.h; j++) for (let k = 0; k < d.w; k++) plots.push([x + k, y + j]);
    });
  }
  const mark = (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) block[idx(x, y)] = 1; };
  const clearRock = (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) rockBlock[idx(x, y)] = 0; };
  for (const [px, py] of plots)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = px + dx, ny = py + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) mark(nx, ny);
      clearRock(nx, ny);
    }
  for (const MINE of map.layout.mine) for (let y = MINE[1] - 2; y <= MINE[1] + 3; y++) for (let x = MINE[0] - 2; x <= MINE[0] + 3; x++) clearRock(x, y);
  for (const MINE of map.layout.mine) for (let y = MINE[1] - 1; y <= MINE[1] + 2; y++) for (let x = MINE[0] - 1; x <= MINE[0] + 2; x++) mark(x, y);
  for (const c of CAMPS) {
    for (let y = (c.y | 0) - 3; y <= (c.y | 0) + 3; y++) for (let x = (c.x | 0) - 3; x <= (c.x | 0) + 3; x++) clearRock(x, y);
    for (let y = (c.y | 0) - 2; y <= (c.y | 0) + 2; y++) for (let x = (c.x | 0) - 2; x <= (c.x | 0) + 2; x++) mark(x, y);
    if (c.x < W / 2) for (let y = Math.min(c.y | 0, H >> 1) - 1; y <= Math.max(c.y | 0, H >> 1) + 1; y++) // trail, mirrored
      for (const x of [(c.x | 0) - 1, c.x | 0, (c.x | 0) + 1]) { mark(x, y); mark(W - 1 - x, y); clearRock(x, y); clearRock(W - 1 - x, y); }
  }
  // ---- placement ----
  // Rocks: 3-5 angular boxes half-sunk in a ~1.2 spread, kept >=2 cells from any plot
  // and >=1.5 beyond the water edge so nothing overhangs a reservation or the river.
  const rocks = (cx, cy) => {
    const evil = blightAt(cx, cy) > 0.5, cs = evil ? ROCK_E : ROCK;
    const ox = cx + (r() - 0.5) * 0.36, oz = cy + (r() - 0.5) * 0.36, n = 3 + ((r() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const w = 0.2 + r() * 0.26, h = 0.1 + r() * 0.16, d = 0.18 + r() * 0.24;
      p.at(ox + (r() - 0.5) * 0.56, 0, oz + (r() - 0.5) * 0.56, r() * 6.28);
      p.box(0, h / 2 - 0.05, 0, w, h, d, cs[(r() * cs.length) | 0], (r() - 0.5) * 0.22, 0, (r() - 0.5) * 0.22);
      if (r() < 0.22) p.box(0, h * 0.8, 0, w * 0.55, h * 0.6, d * 0.55, cs[(r() * cs.length) | 0], 0, r() * 6.28, 0);
    }
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = cells[idx(x, y)];
    if (block[idx(x, y)] || v === TREE || v === WATER) continue;
    const cx = x + 0.5, cy = y + 0.5;
    // Gates carry the max jitter offset (tuft ±0.15, rock ±0.46) so the placed
    // position itself stays clear of water, roads, yards and reservations.
    const sd = Math.abs(cx - riverX(cy)) - riverHalf;
    if (sd < 0.85) continue; // water, bridge deck and sand band
    const lane = distToLane(cx, cy);
    if (lane < 1.95) continue; // roads
    if (map.layout.court.some(c => (cx - c.face) * c.dir >= 0 && (cx - c.face) * c.dir <= COURT.depth && Math.abs(cy - c.axis) <= COURT.half)) continue;
    const yard = Math.min(...map.layout.court.map(c => Math.hypot(cx - c.face, cy - c.axis)));
    if (yard < 4.4) continue; // muster yards
    let adj = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && cells[idx(nx, ny)] === TREE) adj++;
    }
    const evil = blightAt(cx, cy) > 0.5, q = r();
    if (q < 0.075 + (adj ? 0.045 : 0) + (evil ? 0.03 : 0)) { if (rockBlock[idx(x, y)] && sd >= 2 && lane >= 3 && yard >= 5.5) rocks(cx, cy); continue; }
    const want = adj ? 1 : sd < 2.4 ? 0.9 : 0.35;
    if (q >= want) continue;
    const tx = cx + (r() - 0.5) * 0.3, tz = cy + (r() - 0.5) * 0.3;
    p.at(tx, 0, tz, r() * 6.28);
    if (!evil && adj && r() < 0.22) { // moss or a low bush at the forest margin
      if (r() < 0.5) p.box(0, 0.03, 0, 0.4 + r() * 0.28, 0.08, 0.34 + r() * 0.24, MOSS[(r() * 3) | 0]);
      else { p.put('blob', 0, 0.09, 0, 0.34, 0.24, 0.34, MOSS[(r() * 3) | 0]); if (r() < 0.4) p.put('blob', 0.14, 0.05, 0.06, 0.2, 0.14, 0.2, MOSS[(r() * 3) | 0]); }
      continue;
    }
    if (evil && adj && r() < 0.25) { p.put('blob', 0, 0.07, 0, 0.26, 0.16, 0.26, SCRUB); p.box(0.1, 0.08, 0.04, 0.04, 0.2, 0.04, STUB, 0.2, 0, 0.15); continue; }
    const cs = evil ? ASH : GRASS, n = 2 + ((r() * 3) | 0); // 2-4 blades, fanned and tilted
    for (let i = 0; i < n; i++) {
      const h = 0.14 + r() * (evil ? 0.14 : 0.22), w = 0.045 + r() * 0.035;
      p.box((r() - 0.5) * 0.2, h / 2 - 0.04, (r() - 0.5) * 0.2, w, h, w, cs[(r() * cs.length) | 0], (r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
    }
    if (evil && r() < 0.35) p.box(0, 0.09, 0, 0.05, 0.26, 0.05, STUB, 0.12, 0.8, -0.1); // burnt stubble
    if (adj && r() < 0.45) { // a smaller second tuft so forest margins read lush, not dotted
      const sx = cx + (r() - 0.5) * 0.34, sz = cy + (r() - 0.5) * 0.34;
      p.at(sx, 0, sz, r() * 6.28);
      const m = 2 + ((r() * 2) | 0);
      for (let i = 0; i < m; i++) {
        const h = 0.1 + r() * 0.14, w = 0.04 + r() * 0.03;
        p.box((r() - 0.5) * 0.16, h / 2 - 0.03, (r() - 0.5) * 0.16, w, h, w, cs[(r() * cs.length) | 0], (r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
      }
    }
  }
}