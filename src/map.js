import { BUILDINGS } from './data.js';
// The battlefield. 180-degree rotational symmetry keeps it fair.
export const W = 64, H = 37;
export const OPEN = 0, WATER = 1, TREE = 2;

export const idx = (x, y) => y * W + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const spin = pts => pts.map(([x, y]) => [W - x, H - y]);
const top = [[8.5, 14.5], [14, 6.5], [32, 5.5], [50, 7.5], [55.5, 14.5]];
// Good's view of the lanes, west to east.
export const LANES = [top, [[10.5, 18.5], [21, 18.5], [32, 18.5], [43, 18.5], [53.5, 18.5]], spin(top).reverse()];
export const riverX = y => 32 + 3 * Math.sin((y - H / 2) * 0.27);
export const riverHalf = 1.7;

// Building plots for Good (top-left cells); Evil gets the rotated copy.
export const PLOTS = {
  keep: [[6, 17]],
  barracks: [[12, 14], [12, 21]],
  temple: [[17, 14]],
  pikehall: [[8, 10]], range: [[10, 25]], academy: [[18, 25]],
  mill: [[5, 5]], forge: [[12, 28]], armory: [[6, 28]], guild: [[18, 10]],
  stable: [[16, 22]], tavern: [[13, 24]],
  musichall: [[12, 11]],
  bakery: [[2, 5]], // west of the mill, whose store the baker draws on
  market: [[9, 28]], // south of the keep beside the armory, off the south road
  orchard: [[1, 10]], // by the west woods below the mine, a short walk from the mill
  lodge: [[8, 7]], // by the north woods; the cell south of its west half is the doorstep and must stay off every plot
  farm: [[2, 14], [2, 20], [2, 17], [2, 23], [5, 24], [5, 12], [15, 10], [15, 25]],
  tower: [[20, 16], [20, 20], [17, 8], [17, 28], [9, 14], [9, 22]],
};
export const CAMPS = [{x:25.5,y:11.5,type:"bandit"},{x:25.5,y:24.5,type:"troll"},{x:38.5,y:25.5,type:"bandit"},{x:38.5,y:12.5,type:"troll"}];
export const MINE = [3, 8]; // 2x2

export function distToLane(x, y) {
  let best = 1e9;
  for (const l of LANES) for (let i = 0; i < l.length - 1; i++) {
    const [ax, ay] = l[i], [bx, by] = l[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

export function makeMap(seed) {
  const r = rng(seed * 7919 + 13);
  const cells = new Uint8Array(W * H), bridge = new Uint8Array(W * H), lane = new Float32Array(W * H);
  const town = (x, y) => ((x - 9) / 12) ** 2 + ((y - 18.5) / 13) ** 2 < 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), j = idx(W - 1 - x, H - 1 - y);
    if (j < i) { cells[i] = cells[j]; bridge[i] = bridge[j]; lane[i] = lane[j]; continue; }
    const cx = x + 0.5, cy = y + 0.5, d = distToLane(cx, cy);
    lane[i] = d;
    if (Math.abs(cx - riverX(cy)) < riverHalf) {
      if (d < 1.5) bridge[i] = 1; else cells[i] = WATER;
      continue;
    }
    if (d < 2.1 || town(cx, cy) || town(W - cx, H - cy)) continue;
    if (Math.abs(cx - riverX(cy)) < riverHalf + 0.9) continue;
    const glade = Math.sin(cx * 0.55 + seed) + Math.cos(cy * 0.6 - seed * 2) > 1.35;
    if (r() < (glade ? 0.12 : 0.9)) cells[i] = TREE;
  }
  // Guarantee room around every plot and the mine.
  const clear = (x0, y0, w, h) => {
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (inside(x, y)) {
      for (const k of [idx(x, y), idx(W - 1 - x, H - 1 - y)]) if (cells[k] === TREE) cells[k] = OPEN;
    }
  };
  for (const [type, list] of Object.entries(PLOTS)) for (const [x, y] of list) clear(x, y, BUILDINGS[type].w, BUILDINGS[type].h);
  clear(MINE[0], MINE[1], 2, 2);
  for(const c of CAMPS) clear(Math.floor(c.x)-1,Math.floor(c.y)-1,3,3);
  // A trail from each west-bank camp to the middle road (mirrored east), so no camp is sealed in by forest.
  for(const c of CAMPS) if(c.x<W/2) for(let y=Math.min(c.y|0,H>>1);y<=Math.max(c.y|0,H>>1);y++) clear(c.x|0,y,1,1);
  return { cells, bridge, lane, seed };
}
