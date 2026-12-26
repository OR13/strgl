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

// How many of each building a town may ever raise. Where they stand is decided per match by makeLayout.
const SLOTS = { keep: 1, barracks: 2, stable: 1, temple: 1, pikehall: 1, range: 1, academy: 1, mill: 1, forge: 1, armory: 1, guild: 1, tavern: 1, farm: 6, tower: 6 };
export const PLOTS = Object.fromEntries(Object.entries(SLOTS).map(([t, n]) => [t, Array.from({ length: n }, (_, i) => i)]));
export const CAMPS = [{x:25.5,y:11.5,type:"bandit"},{x:25.5,y:24.5,type:"troll"},{x:38.5,y:25.5,type:"bandit"},{x:38.5,y:12.5,type:"troll"}];
export const COURT = { depth: 13.5, half: 3.2 }; // the forecourt: open ground from the keep's gate toward the battlefield

export function distToLane(x, y) {
  let best = 1e9;
  for (const l of LANES) for (let i = 0; i < l.length - 1; i++) {
    const [ax, ay] = l[i], [bx, by] = l[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

// The town clearing: an uneven oval of open ground, different every match. Good's frame; Evil's is the rotated copy.
function townShape(seed) {
  const r = rng(seed * 2671 + 5), p1 = r() * 6.283, p2 = r() * 6.283, p3 = r() * 6.283;
  return (x, y) => {
    const dx = Math.abs(x - 9.5) / 13.2, dy = Math.abs(y - 18.5) / 15, a = Math.atan2(y - 18.5, x - 9.5), k = 1 + 0.07 * Math.sin(a * 3 + p1) + 0.05 * Math.sin(a * 5 + p2) + 0.035 * Math.sin(a * 9 + p3);
    return x < 24 && dx * dx * dx + dy * dy * dy < k * k * k; // squarer than an oval: the corners are farmland
  };
}

// Where one match's towns stand. Sites are chosen for Good and rotated for Evil, so both towns have the same ground,
// the same keep, mine, tower and farm sites and the same walking distances; Evil then deals its buildings onto those
// sites in a different order, so the two towns are fair but not copies. Every site lies inside the clearing with a
// street around it, off the roads and the forecourt, and every door can be walked to with the whole town built.
export function makeLayout(seed) {
  const town = townShape(seed), G = new Uint8Array(W * H), LD = new Float32Array(W * H); // open ground and distance to a road, Good's bank only
  for (let y = 0; y < H; y++) for (let x = 0; x < W / 2 - 4; x++) { const d = LD[idx(x, y)] = distToLane(x + 0.5, y + 0.5); G[idx(x, y)] = d < 2.1 || town(x + 0.5, y + 0.5) ? 1 : 0; }
  const ground = (x, y) => inside(x, y) && G[idx(x, y)] === 1;
  for (let attempt = 0; attempt < 60; attempt++) {
    const L = tryLayout(rng(seed * 4513 + 71 + attempt * 977), ground, LD);
    if (L) { L.attempt = attempt; return L; }
  }
  throw new Error('no town layout for seed ' + seed);
}
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function tryLayout(r, ground, LD) {
  const occ = new Uint8Array(W * H), sites = [], plots = {}; // occ: 1 building, 2 forecourt
  const put = (type, x, y) => { const d = BUILDINGS[type] || { w: 2, h: 2 }; for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) occ[idx(x + i, y + j)] = 1; const s = { type, x, y, w: d.w, h: d.h }; sites.push(s); return s; };
  // A footprint is usable when it and the ring around it are open ground, it is clear of the roads and the forecourt,
  // and no other building stands within `gap` cells.
  const fits = (x, y, w, h, gap, lane) => {
    if (occ[idx(x, y)] || !ground(x, y)) return false;
    for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) if (!ground(x + i, y + j) || occ[idx(x + i, y + j)] === 3) return false;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (occ[idx(x + i, y + j)] || LD[idx(x + i, y + j)] < lane) return false;
    for (let j = -gap; j < h + gap; j++) for (let i = -gap; i < w + gap; i++) if (inside(x + i, y + j) && occ[idx(x + i, y + j)] === 1) return false;
    for (const c of CAMPS) if (Math.hypot(c.x - x - w / 2, c.y - y - h / 2) < 5) return false;
    return true;
  };
  // Best-scoring usable footprint; the dice in the score are what make each town different.
  const choose = (type, score, gap = 2, lane = 2) => {
    const d = BUILDINGS[type] || { w: 2, h: 2 };
    for (let g = gap; g >= 1; g--) {
      let best = null, bs = -1e9;
      for (let y = 1; y < H - d.h; y++) for (let x = 1; x + d.w <= 24; x++) if (fits(x, y, d.w, d.h, g, lane)) {
        const v = score(x + d.w / 2, y + d.h / 2) + r() * 3; if (v > bs) { bs = v; best = [x, y]; }
      }
      if (best) return put(type, best[0], best[1]);
    }
    return null;
  };
  const near = (x, y, px, py, lo, hi) => { const d = Math.hypot(x - px, y - py); return d < lo ? d - lo : d > hi ? hi - d : 0; }; // 0 inside the band, falling off outside

  // The keep heads the three roads; its gate faces the battlefield, and the forecourt runs from the gate along the middle road.
  const kx = 4 + ((r() * 3) | 0), ky = 16 + ((r() * 3) | 0);
  if (!fits(kx, ky, 3, 3, 1, 0)) return null;
  const keep = put('keep', kx, ky), face = kx + 3, axis = ky + 1.5, kcx = kx + 1.5;
  for (let y = Math.floor(axis - COURT.half); y <= Math.floor(axis + COURT.half); y++) for (let x = face; x < face + COURT.depth; x++) if (!occ[idx(x, y)]) occ[idx(x, y)] = 2;
  const ax = face + 5.5; // middle of the forecourt

  // The mine sits back from the front, a fixed walk from the keep so every match earns gold at the same pace.
  const mine = choose('mine', (x, y) => near(x, y, kcx, axis, 9.4, 10.6) * 6 - x * 0.5, 1, 2.6);
  if (!mine || Math.abs(Math.hypot(mine.x + 1 - kcx, mine.y + 1 - axis) - 10) > 1.6) return null;
  sites.pop();

  // Soldiers' halls ring the forecourt, on both sides of it.
  const side = [0, 0], hall = (x, y) => near(x, y, ax, axis, 4.5, 9.5) * 2 - side[y < axis ? 0 : 1] * 2.5 - (x < face ? 3 : 0);
  for (const type of ['barracks', 'barracks', 'stable', 'pikehall', 'range']) { const s = choose(type, hall); if (!s) return null; side[s.y + s.h / 2 < axis ? 0 : 1]++; (plots[type] ||= []).push(s); }
  // The tavern stays within a short walk of the gate; the mill works beside the mine; the rest fill the town.
  const civic = { tavern: (x, y) => near(x, y, kcx, axis, 4, 9) * 2, mill: (x, y) => near(x, y, mine.x + 1, mine.y + 1, 3, 7) * 2 };
  for (const type of ['tavern', 'mill', 'temple', 'academy', 'forge', 'armory', 'guild']) { const s = choose(type, civic[type] || ((x, y) => near(x, y, kcx + 3, axis, 5, 14))); if (!s) return null; plots[type] = [s]; }
  // Copses left standing inside the clearing: timber close to hand, and ground the town can grow into once it is felled.
  const groves = [], wild = (x, y) => { if (!ground(x, y) || LD[idx(x, y)] < 2.8) return false; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (!inside(x + i, y + j) || (occ[idx(x + i, y + j)] && occ[idx(x + i, y + j)] !== 3)) return false; return true; };
  for (let n = 0, tries = 0; n < 9 && tries < 400; tries++) {
    let x = 1 + ((r() * 21) | 0), y = 4 + ((r() * (H - 8)) | 0);
    if (!wild(x, y) || Math.hypot(x - kcx, y - axis) < 6 || (x > face + 4 && Math.abs(y - axis) < 9)) continue; // behind and beside the town, never before the gate
    for (let k = 4 + ((r() * 6) | 0); k > 0 && wild(x, y); k--) { if (!occ[idx(x, y)]) { occ[idx(x, y)] = 3; groves.push(idx(x, y)); } const d = DIRS8[(r() * 4) | 0]; x += d[0]; y += d[1]; }
    n++;
  }

  // Towers: two guard the mouth of the forecourt, two the outer roads, two the road heads by the keep.
  const posts = [[face + 12.5, axis - 4.6], [face + 12.5, axis + 4.6], [15.5, 9.5], [15.5, H - 9.5], [10.5, 13], [10.5, H - 13]];
  plots.tower = []; for (const [px, py] of posts) { const s = choose('tower', (x, y) => -Math.hypot(x - px, y - py) * 3, 1, 1.8); if (!s) return null; plots.tower.push(s); }
  // Farmland gathers at the back of the town; the first farm, standing from the start, is the one nearest the keep.
  const farms = []; plots.farm = farms;
  for (let i = 0; i < SLOTS.farm; i++) {
    const s = choose('farm', (x, y) => i ? -x * 0.45 + near(x, y, kcx, axis, 5, 30) * 2 + (farms.some(f => Math.hypot(f.x + 1 - x, f.y + 1 - y) < 5.5) ? 2 : 0) : near(x, y, kcx, axis, 4.5, 7.5) * 2 - x * 0.3, i ? 1 : 2);
    if (!s) return null; farms.push(s);
  }
  plots.keep = [keep];
  // With every building standing: no walled-in ground, every door (south for Good, north once rotated for Evil)
  // reachable, and the mine an even walk from the keep.
  const open = (x, y) => ground(x, y) && occ[idx(x, y)] !== 1 && occ[idx(x, y)] !== 3 && !(x >= mine.x && x < mine.x + 2 && y >= mine.y && y < mine.y + 2);
  const dist = new Int32Array(W * H).fill(-1), q = [idx(face + 1, Math.floor(axis))]; dist[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, y = (i / W) | 0;
    for (let k = 0; k < 8; k++) { const [dx, dy] = DIRS8[k], nx = x + dx, ny = y + dy; if (!open(nx, ny) || (k > 3 && !(open(x + dx, y) && open(x, y + dy)))) continue; const j = idx(nx, ny); if (dist[j] < 0) { dist[j] = dist[i] + 1; q.push(j); } }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < 24; x++) if (open(x, y) && dist[idx(x, y)] < 0) return null;
  for (const s of [...sites, mine]) for (const y of [s.y - 1, s.y + s.h]) if (dist[idx(s.x + (s.w >> 1), y)] < 0) return null;
  let walk = 1e9; for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) { const d = dist[idx(mine.x + i, mine.y + j)]; if (d >= 0 && d < walk) walk = d; }
  if (walk < 5 || walk > 12) return null;

  // Evil's town: the same sites turned half a circle, with its halls dealt onto them in another order.
  const turn = s => [W - s.x - s.w, H - s.y - s.h], good = {}, evil = {};
  for (const t in plots) good[t] = plots[t].map(s => [s.x, s.y]);
  const deal = (slots, fixed = 0) => { // slots: [type, index] pairs sharing one footprint size; a seeded rotation, never the same deal
    const n = slots.length - fixed, k = n > 1 ? 1 + ((r() * (n - 1)) | 0) : 0;
    slots.forEach(([t, i], j) => { const [t2, i2] = j < fixed ? slots[j] : slots[fixed + (j - fixed + k) % n]; (evil[t] ||= [])[i] = turn(plots[t2][i2]); });
  };
  deal([['keep', 0]]); deal([['barracks', 0], ['barracks', 1], ['stable', 0]]); deal([['pikehall', 0], ['range', 0], ['temple', 0], ['academy', 0]]);
  deal([['tavern', 0], ['forge', 0], ['armory', 0], ['guild', 0]]); deal([['mill', 0]]);
  deal(farms.map((_, i) => ['farm', i]), 1); deal([['tower', 0], ['tower', 1]]); deal([2, 3, 4, 5].map(i => ['tower', i]));
  return { plots: [good, evil], mine: [[mine.x, mine.y], turn(mine)], court: [{ face, axis, dir: 1 }, { face: W - face, axis: H - axis, dir: -1 }], groves };
}

export function makeMap(seed) {
  const r = rng(seed * 7919 + 13);
  const cells = new Uint8Array(W * H), bridge = new Uint8Array(W * H), lane = new Float32Array(W * H);
  const town = townShape(seed), layout = makeLayout(seed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), j = idx(W - 1 - x, H - 1 - y);
    if (j < i) { cells[i] = cells[j]; bridge[i] = bridge[j]; lane[i] = lane[j]; continue; }
    const cx = x + 0.5, cy = y + 0.5, d = distToLane(cx, cy);
    lane[i] = d;
    if (Math.abs(cx - riverX(cy)) < riverHalf) {
      if (d < 1.5) bridge[i] = 1; else cells[i] = WATER;
      continue;
    }
    if (layout.groves.includes(i) || layout.groves.includes(j)) { cells[i] = TREE; continue; }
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
  // Buildings stand inside the town clearing, so no plot cuts its own hole in the forest. Only the mine, always there, clears its edge.
  clear(layout.mine[0][0], layout.mine[0][1], 2, 2);
  { const C = layout.court[0]; clear(C.face, Math.floor(C.axis - COURT.half) + 1, Math.ceil(COURT.depth), Math.floor(C.axis + COURT.half) - Math.floor(C.axis - COURT.half) - 1); } // the forecourt, where it runs past the clearing
  for(const c of CAMPS) clear(Math.floor(c.x)-1,Math.floor(c.y)-1,3,3);
  // A trail from each west-bank camp to the middle road (mirrored east), so no camp is sealed in by forest.
  for(const c of CAMPS) if(c.x<W/2) for(let y=Math.min(c.y|0,H>>1);y<=Math.max(c.y|0,H>>1);y++) clear(c.x|0,y,1,1);
  return { cells, bridge, lane, seed, layout };
}
