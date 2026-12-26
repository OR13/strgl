// Riverbank dressing: reed clumps, half-wet mossy rocks and gravel tongues that
// hug the seeded river edge, with patchy density and clean gaps at lanes and bridges.
// Purely visual: no cells, sim state or pathfinding are touched. Deterministic per
// seed on its own stream (rng(seed + 4177)), independent of the tree and dress streams.
import { W, H, idx, rng, distToLane, riverX, riverHalf, CAMPS } from './map.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const groundY = d => -0.9 * (1 - smooth(-0.7, 0.35, d)); // same dip makeGround() carves
const REED = ['#6d7a3a', '#7d8443', '#5f6e38', '#8a7d45'];
const TAWNY = ['#b39a62', '#c2a86e', '#a68d55'];
const WET = ['#5d6a5e', '#4f5c55', '#6a7263', '#566152'];
const WETMOSS = ['#38622e', '#3e6f30'];
const GRAVEL = ['#a89468', '#93805a', '#b5a170', '#8f897b'];
// Slow beat along the bank so density comes in clumps with sparse gaps, not stripes.
const patch = t => 0.5 + 0.5 * Math.sin(t * 0.83 + 1.7) * Math.sin(t * 0.29 + 4.2);

export function shore(p, map) {
  const r = rng(map.seed + 4177);
  // Lanes, bridge decks, camps and their trails stay clear of shore props.
  const clear = (x, y) => {
    if (distToLane(x, y) < 3.6) return false;
    for (const c of CAMPS) {
      if (Math.abs(x - c.x) <= 2 && Math.abs(y - c.y) <= 2) return false;
      const cy = c.y | 0, y0 = Math.min(cy, H >> 1) - 1, y1 = Math.max(cy, H >> 1) + 1;
      if (y >= y0 && y <= y1) for (const tx of [(c.x | 0) - 1, c.x | 0, (c.x | 0) + 1, W - 2 - (c.x | 0), W - 1 - (c.x | 0), W - (c.x | 0)])
        if (x === tx) return false;
    }
    return true;
  };
  for (let y = 0; y < H; y++) for (const side of [-1, 1]) {
    const cy = y + 0.5;
    if (r() >= 0.34 + 0.5 * patch(cy + side * 3.1)) continue; // patchy, with gaps
    const kind = r();
    if (kind < 0.52) { // reed clump rooted in the wet margin just above the waterline
      const sd = 0.02 + r() * 0.5;
      const x = riverX(cy) + side * (riverHalf + sd) + (r() - 0.5) * 0.2, z = cy + (r() - 0.5) * 0.6;
      if (!clear(x, z)) continue;
      p.at(x, groundY(Math.abs(x - riverX(z)) - riverHalf), z, r() * 6.28);
      const n = 3 + ((r() * 5) | 0); // 3-7 blades of varied height
      for (let i = 0; i < n; i++) {
        const h = 0.4 + r() * 0.7, w = 0.035 + r() * 0.02;
        const bx = (r() - 0.5) * 0.24, bz = (r() - 0.5) * 0.24, rx = (r() - 0.5) * 0.5, rz = (r() - 0.5) * 0.5;
        p.box(bx, h / 2 - 0.04, bz, w, h, w, REED[(r() * REED.length) | 0], rx, 0, rz);
        if (r() < 0.42) p.box(bx, h - 0.02, bz, w * 1.7, 0.08 + r() * 0.05, w * 1.7, TAWNY[(r() * TAWNY.length) | 0], rx, 0, rz); // tawny head
      }
    } else if (kind < 0.8) { // angular rock cluster, lower boxes sunk so they read wet
      const sd = 0.08 + r() * 0.5;
      const x = riverX(cy) + side * (riverHalf + sd) + (r() - 0.5) * 0.2, z = cy + (r() - 0.5) * 0.6;
      if (!clear(x, z)) continue;
      p.at(x, groundY(Math.abs(x - riverX(z)) - riverHalf), z, r() * 6.28);
      const n = 2 + ((r() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const w = 0.16 + r() * 0.22, h = 0.09 + r() * 0.13, d = 0.15 + r() * 0.2;
        p.box((r() - 0.5) * 0.4, h / 2 - 0.05 - r() * 0.04, (r() - 0.5) * 0.4, w, h, d, WET[(r() * WET.length) | 0], (r() - 0.5) * 0.25, 0, (r() - 0.5) * 0.25);
        if (r() < 0.5) p.box(0, h * 0.72, 0, w * 0.66, h * 0.4, d * 0.66, WETMOSS[(r() * WETMOSS.length) | 0], 0, r() * 6.28, 0); // damp moss cap
      }
    } else { // gravel tongue trailing along the bank, hugging the water edge
      const n = 4 + ((r() * 4) | 0);
      for (let i = 0; i < n; i++) {
        const pz = Math.min(H - 0.05, Math.max(0.05, cy + (r() - 0.5) * 1.1)), sdp = r() * 0.42;
        const px = riverX(pz) + side * (riverHalf + sdp);
        if (!clear(px, pz)) continue;
        const w = 0.05 + r() * 0.07, h = 0.028 + r() * 0.03;
        p.at(px, groundY(sdp) - 0.012, pz, r() * 6.28);
        p.box(0, h / 2, 0, w, h, w * (0.7 + r() * 0.5), GRAVEL[(r() * GRAVEL.length) | 0], 0, 0, (r() - 0.5) * 0.4);
      }
    }
  }
}