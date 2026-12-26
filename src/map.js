import { BUILDINGS } from './data.js';
// The battlefield. River, bridges, roads and wild forest have 180-degree rotational symmetry; each town is its own.
// Each town keeps its own bank's frame (keep, clearing and forecourt measured from its own map edge); between the two
// lies a wide belt of wild forest, so a march through the middle is a long one. Nothing here assumes a width: the
// river, bridges, roads and camps are all placed from W, H and MID.
export const W = 84, H = 37, MID = W / 2;
export const OPEN = 0, WATER = 1, TREE = 2;

export const idx = (x, y) => y * W + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const COURT = { depth: 13.5, half: 3.2 }; // the forecourt: open ground from the keep's gate toward the battlefield
export const TOWN = { edge: 25, apron: 2 }; // buildings stand west of x = edge (Good's frame); a door keeps this many cells clear before it

const E = x => W - x; // measured from the east edge, where Evil's town stands
const spin = pts => pts.map(([x, y]) => [W - x, H - y]);
// Good's view of the lanes, west to east. Points by a town are measured from its own edge, points in the wild belt from
// MID. The roads bend through the belt, and each crosses the river nearly level, once, where its bridge stands.
const top = [[8.5, 14.5], [14, 6.5], [27, 5.5], [MID - 7, 7.2], [MID, 5.5], [MID + 7, 4.6], [E(27), 6.5], [E(14), 7.5], [E(8.5), 14.5]];
const middle = [[10.5, H / 2], [21, H / 2], [29, H / 2], [MID - 9, H / 2 - 2.3], [MID - 4.5, H / 2], [MID + 4.5, H / 2], [MID + 9, H / 2 + 2.3], [E(29), H / 2], [E(21), H / 2], [E(10.5), H / 2]];
export const LANES = [top, middle, spin(top).reverse()];
export const riverX = y => MID + 3 * Math.sin((y - H / 2) * 0.27);
export const riverHalf = 1.7;
// Where each road meets the river: the middle of its bridge, found on the road itself rather than assumed.
export const BRIDGES = LANES.map(L => {
  const f = ([x, y]) => x - riverX(y);
  for (let i = 0; i < L.length - 1; i++) {
    const a = L[i], b = L[i + 1], at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (f(a) * f(b) > 0) continue;
    let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (f(at(m)) * f(a) > 0) lo = m; else hi = m; }
    const y = at(lo)[1]; return [riverX(y), y];
  }
  throw new Error('a road that never crosses the river');
});

// How many of each building a town may ever raise. Where they stand is decided per match by makeLayout.
const SLOTS = { keep: 1, barracks: 1, stable: 1, temple: 1, pikehall: 1, range: 1, academy: 1, mill: 1, forge: 1, armory: 1, guild: 1, tavern: 1, lodge: 1, musichall: 1, bakery: 1, orchard: 1, market: 1, fishery: 1, farm: 8, tower: 6 };
export const PLOTS = Object.fromEntries(Object.entries(SLOTS).map(([t, n]) => [t, Array.from({ length: n }, (_, i) => i)]));
// Neutral camps stand just outside each town's edge, on its own bank; Evil's are Good's turned half a circle.
export const CAMPS = [{ x: TOWN.edge + 0.5, y: 11.5, type: 'bandit' }, { x: TOWN.edge + 0.5, y: 24.5, type: 'troll' }];
CAMPS.push(...CAMPS.map(c => ({ x: W - c.x, y: H - c.y, type: c.type })));

export function distToLane(x, y) {
  let best = 1e9;
  for (const l of LANES) for (let i = 0; i < l.length - 1; i++) {
    const [ax, ay] = l[i], [bx, by] = l[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

// The town clearing: an uneven oval of open ground, different every match and for each town. Drawn in Good's frame;
// Evil's clearing is drawn there too, from its own dice, and turned half a circle.
const sideSeed = (seed, s) => s ? seed * 7 + 30011 : seed;
function townShape(seed) {
  const r = rng(seed * 2671 + 5), p1 = r() * 6.283, p2 = r() * 6.283, p3 = r() * 6.283, cy = H / 2 + (r() - 0.5) * 2, ry = 18.8 + r() * 1.0;
  return (x, y) => {
    const dx = Math.abs(x - 10) / 17.5, dy = Math.abs(y - cy) / ry, a = Math.atan2(y - cy, x - 10), k = 1 + 0.07 * Math.sin(a * 3 + p1) + 0.05 * Math.sin(a * 5 + p2) + 0.035 * Math.sin(a * 9 + p3);
    return x < TOWN.edge + 0.5 && dx * dx * dx + dy * dy * dy < k * k * k; // squarer than an oval: the corners are farmland
  };
}

// Where one match's towns stand. Each town is laid out on its own: its own clearing, keep, halls, farms and copses
// from its own dice, so the two are never copies. Fairness comes from the rules every site must meet, the same for
// both, and from the gold run: Evil's town is redrawn until its mine is as far a walk from its keep as Good's.
// Every site lies inside its clearing with a street around it and room before its door, off the roads and the
// forecourt, and every door can be walked to with the whole town built.
export function makeLayout(seed) {
  const out = [];
  for (const s of [0, 1]) {
    const town = townShape(sideSeed(seed, s)), G = new Uint8Array(W * H), LD = new Float32Array(W * H); // open ground and distance to a road, in Good's frame
    for (let y = 0; y < H; y++) for (let x = 0; x < TOWN.edge + 3; x++) { const d = LD[idx(x, y)] = distToLane(x + 0.5, y + 0.5); G[idx(x, y)] = d < 2.1 || town(x + 0.5, y + 0.5) ? 1 : 0; }
    const ground = (x, y) => inside(x, y) && G[idx(x, y)] === 1;
    let best = null;
    for (let attempt = 0; attempt < 80 && !(best && (!s || Math.abs(best.walk - out[0].walk) <= 1)); attempt++) {
      const L = tryLayout(rng(sideSeed(seed, s) * 4513 + 71 + attempt * 977), ground, LD, !s, rng(sideSeed(seed, s) * 6271 + 89 + attempt * 389));
      if (L && (!best || (s && Math.abs(L.walk - out[0].walk) < Math.abs(best.walk - out[0].walk)))) { L.attempt = attempt; best = L; }
    }
    if (!best) throw new Error('no town layout for seed ' + seed + ' side ' + s);
    out.push(best);
  }
  const [A, B] = out, turn = ([x, y], w, h) => [W - x - w, H - y - h], dim = t => BUILDINGS[t];
  const evil = {}; for (const t in B.plots) evil[t] = B.plots[t].map(p => turn(p, dim(t).w, dim(t).h));
  return { plots: [A.plots, evil], mine: [A.mine, turn(B.mine, 2, 2)], walk: [A.walk, B.walk],
    court: [{ face: A.face, axis: A.axis, dir: 1 }, { face: W - B.face, axis: H - B.axis, dir: -1 }],
    groves: [...A.groves, ...B.groves.map(i => idx(W - 1 - i % W, H - 1 - ((i / W) | 0)))],
    streets: [...A.streets, ...B.streets.map(i => idx(W - 1 - i % W, H - 1 - ((i / W) | 0)))] };
}
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
// One town in Good's frame. south: its doors open toward +y here (Good); Evil's town is drawn with doors toward -y,
// which is south again once it is turned onto its own bank.
function tryLayout(r, ground, LD, south, fr) { // fr: the fisherman's house's own dice, so the rest of the town is drawn as before
  const occ = new Uint8Array(W * H), sites = [], plots = {}; // occ: 1 building, 2 forecourt, 3 copse, 4 doorstep
  const dim = type => BUILDINGS[type] || { w: 2, h: 2 };
  // The doorstep: the cells straight out from the middle of the door wall, kept clear for TOWN.apron cells.
  const apron = (x, y, w, h) => { const out = [], cols = w & 1 ? [x + (w >> 1)] : [x + (w >> 1) - 1, x + (w >> 1)]; for (let k = 0; k < TOWN.apron; k++) for (const c of cols) out.push([c, south ? y + h + k : y - 1 - k]); return out; };
  const put = (type, x, y) => {
    const d = dim(type); for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) occ[idx(x + i, y + j)] = 1;
    if (d.w > 1) for (const [ax, ay] of apron(x, y, d.w, d.h)) if (!occ[idx(ax, ay)]) occ[idx(ax, ay)] = 4;
    const s = { type, x, y, w: d.w, h: d.h }; sites.push(s); return s;
  };
  // A footprint is usable when it and the ring around it are open ground, it is clear of the roads, the forecourt and
  // every doorstep, its own doorstep is clear, and no other building stands within `gap` cells.
  const fits = (x, y, w, h, gap, lane) => {
    if (occ[idx(x, y)] || !ground(x, y)) return false;
    for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) if (!ground(x + i, y + j) || occ[idx(x + i, y + j)] === 3) return false;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (occ[idx(x + i, y + j)] || LD[idx(x + i, y + j)] < lane) return false;
    if (w > 1) for (const [ax, ay] of apron(x, y, w, h)) if (!ground(ax, ay) || occ[idx(ax, ay)] === 1 || occ[idx(ax, ay)] === 3) return false;
    for (let j = -gap; j < h + gap; j++) for (let i = -gap; i < w + gap; i++) if (inside(x + i, y + j) && occ[idx(x + i, y + j)] === 1) return false;
    for (const c of CAMPS) if (Math.hypot(c.x - x - w / 2, c.y - y - h / 2) < 5) return false;
    return true;
  };
  // Best-scoring usable footprint; the dice in the score are what make each town different. The score is given the
  // footprint's middle, then its corner, for the scores that look at its doorstep.
  const choose = (type, score, gap = 2, lane = 2, dice = r) => {
    const d = dim(type);
    for (let g = gap; g >= 1; g--) {
      let best = null, bs = -1e9;
      for (let y = 1; y < H - d.h; y++) for (let x = 1; x + d.w <= TOWN.edge; x++) if (fits(x, y, d.w, d.h, g, lane)) {
        const v = score(x + d.w / 2, y + d.h / 2, x, y, d) + dice() * 3; if (v > bs) { bs = v; best = [x, y]; }
      }
      if (best) return put(type, best[0], best[1]);
    }
    return null;
  };
  const near = (x, y, px, py, lo, hi) => { const d = Math.hypot(x - px, y - py); return d < lo ? d - lo : d > hi ? hi - d : 0; }; // 0 inside the band, falling off outside
  // Steps (4-way) from the cells `from` picks, over the cells `pass` allows, within the town's own width.
  const X = TOWN.edge + 3, steps = (from, pass) => {
    const D = new Float32Array(W * H).fill(1e9), q = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < X; x++) if (from(x, y)) { D[idx(x, y)] = 0; q.push(idx(x, y)); }
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % W, y = (i / W) | 0; for (let k = 0; k < 4; k++) { const nx = x + DIRS8[k][0], ny = y + DIRS8[k][1], j = idx(nx, ny); if (nx >= 0 && ny >= 0 && nx < X && ny < H && D[j] > D[i] + 1 && pass(nx, ny)) { D[j] = D[i] + 1; q.push(j); } } }
    return D;
  };
  // The forest edge: steps from the wild wood, or from the town's outer margin, which grows back to forest wherever
  // nothing stands (see the end of this function). Farms and the hunting lodge look for it.
  const margin = (x, y) => (x <= 2 || y <= 4 || y >= H - 5) && LD[idx(x, y)] >= 2.8;
  const FE = steps((x, y) => !ground(x, y) || margin(x, y), () => true), edge = (x, y) => FE[idx(Math.floor(x), Math.floor(y))];
  const below = y => (south ? y : H - y) / H; // 0 at the town's top edge as seen on screen, 1 at its bottom edge

  // The keep heads the three roads; its gate faces the battlefield, and the forecourt runs from the gate along the middle road.
  const kx = 4 + ((r() * 3) | 0), ky = 16 + ((r() * 3) | 0);
  if (!fits(kx, ky, 3, 3, 1, 0)) return null;
  const keep = put('keep', kx, ky), face = kx + 3, axis = ky + 1.5, kcx = kx + 1.5;
  for (let y = Math.floor(axis - COURT.half); y <= Math.floor(axis + COURT.half); y++) for (let x = face; x < face + COURT.depth; x++) if (!occ[idx(x, y)] || occ[idx(x, y)] === 4) occ[idx(x, y)] = 2;
  const ax = face + 5.5; // middle of the forecourt
  // Frontage: steps from a doorstep's outer end to the forecourt or a road. Halls and trades want their doors on the
  // square or on a street close off it, so the town gathers round its forecourt and roads; farms and the lodge do not.
  const FD = steps((x, y) => ground(x, y) && (occ[idx(x, y)] === 2 || LD[idx(x, y)] < 2.1), ground);
  const front = (X0, Y0, d) => { const fx = X0 + (d.w >> 1), fy = south ? Y0 + d.h + TOWN.apron - 1 : Y0 - TOWN.apron; return inside(fx, fy) ? Math.min(FD[idx(fx, fy)], 12) : 12; };
  const offCourt = (x, y) => Math.hypot(Math.max(0, Math.abs(x - face - COURT.depth / 2) - COURT.depth / 2), Math.max(0, Math.abs(y - axis) - COURT.half)); // 0 on the forecourt
  // The town's own character: which flank its halls favour, how far its trades spread, where it leans.
  const flank = r() < 0.5 ? -1 : 1, lean = (r() - 0.5) * 6, spread = 12 + r() * 5;

  // The mine sits back from the front, a fixed walk from the keep so every match earns gold at the same pace.
  const mine = choose('mine', (x, y) => near(x, y, kcx, axis, 9.4, 10.6) * 6 - x * 0.5, 1, 2.6);
  if (!mine || Math.abs(Math.hypot(mine.x + 1 - kcx, mine.y + 1 - axis) - 10) > 1.6) return null;
  sites.pop();

  // Soldiers' halls ring the forecourt, on both sides of it, the town's favoured flank taking the first, doors on the square.
  const side = [0, 0], hall = (x, y, X0, Y0, d) => near(x, y, ax, axis, 4.5, 9.5) * 2 - side[y < axis ? 0 : 1] * 2.5 - (x < face ? 3 : 0) + (y - axis) * flank * 0.25 - front(X0, Y0, d) * 0.7;
  for (const type of ['barracks', 'stable', 'pikehall']) { const s = choose(type, hall); if (!s) return null; side[s.y + s.h / 2 < axis ? 0 : 1]++; (plots[type] ||= []).push(s); }
  // The archery range wants a long open yard: on the forecourt's flank, toward the front.
  { const s = choose('range', (x, y, X0, Y0, d) => near(x, y, ax + 2, axis, 5, 10) * 2 - side[y < axis ? 0 : 1] * 2 - front(X0, Y0, d) * 0.5); if (!s) return null; plots.range = [s]; }
  // The tavern stays within a short walk of the gate; the mill works beside the mine; the rest gather round the
  // forecourt and line the streets off it, the town's lean deciding which way it grows.
  const byMill = (x, y, X0, Y0, d) => -Math.hypot(x - plots.mill[0].x - 1, y - plots.mill[0].y - 1) - front(X0, Y0, d) * 0.4;
  const civic = { orchard: byMill, bakery: byMill, tavern: (x, y, X0, Y0, d) => near(x, y, kcx, axis, 4, 9) * 2 - front(X0, Y0, d) * 0.7, mill: (x, y, X0, Y0, d) => near(x, y, mine.x + 1, mine.y + 1, 3, 7) * 2 - front(X0, Y0, d) * 0.4 };
  const trade = (x, y, X0, Y0, d) => near(x, y, face + 2, axis + lean * 0.6, 4.5, spread) - front(X0, Y0, d) * 1.1;
  for (const type of ['tavern', 'mill', 'bakery', 'orchard', 'temple', 'academy', 'forge', 'armory', 'guild', 'market']) { const s = choose(type, civic[type] || trade); if (!s) return null; plots[type] = [s]; }
  // Buildable sites: the hunting lodge out at the forest edge, low in the town and away from the square; the
  // musicians' hall within earshot of the tavern.
  const tv = plots.tavern[0];
  { const s = choose('lodge', (x, y) => -edge(x, y) * 2 + near(x, y, kcx, axis, 7, 20) * 0.6 + below(y) * 2 - x * 0.1 + Math.min(0, offCourt(x, y) - 4), 1); if (!s) return null; plots.lodge = [s]; }
  { const s = choose('musichall', (x, y, X0, Y0, d) => near(x, y, tv.x + 1.5, tv.y + 1, 3, 7) * 2 - front(X0, Y0, d) * 0.6, 1); if (!s) return null; plots.musichall = [s]; }
  // Towers: two guard the mouth of the forecourt, two the outer roads, two the road heads by the keep.
  const posts = [[face + 12.5, axis - 4.6], [face + 12.5, axis + 4.6], [15.5, 9.5], [15.5, H - 9.5], [10.5, 13], [10.5, H - 13]];
  plots.tower = []; for (const [px, py] of posts) { const s = choose('tower', (x, y) => -Math.hypot(x - px, y - py) * 3, 1, 1.8); if (!s) return null; plots.tower.push(s); }
  // Farmland lies out where the clearing meets the forest, at the back and low side of the town, in fields that keep
  // together and off the forecourt; the first farm, standing from the start, is the forest-edge field nearest the keep.
  const farms = []; plots.farm = farms;
  for (let i = 0; i < SLOTS.farm; i++) {
    const s = choose('farm', (x, y) => i
      ? -edge(x, y) * 1.4 - x * 0.25 + below(y) * 2 + (farms.some(f => Math.hypot(f.x + 1 - x, f.y + 1 - y) < 5.5) ? 1.5 : 0) + Math.min(0, offCourt(x, y) - 4)
      : near(x, y, kcx, axis, 4.5, 9) * 2 - edge(x, y) - x * 0.2 + below(y) + Math.min(0, offCourt(x, y) - 3), i ? 1 : 2);
    if (!s) return null; farms.push(s);
  }
  // Copses left standing in the ground no site needs: timber close to hand, felled as the town works.
  const groves = [], wild = (x, y) => { if (!ground(x, y) || LD[idx(x, y)] < 2.8) return false; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (!inside(x + i, y + j) || (occ[idx(x + i, y + j)] && occ[idx(x + i, y + j)] !== 3)) return false; return true; };
  for (let n = 0, tries = 0; n < 9 && tries < 400; tries++) {
    let x = 1 + ((r() * 22) | 0), y = 4 + ((r() * (H - 8)) | 0);
    if (!wild(x, y) || Math.hypot(x - kcx, y - axis) < 6 || (x > face + 4 && Math.abs(y - axis) < 9)) continue; // behind and beside the town, never before the gate
    for (let k = 4 + ((r() * 6) | 0); k > 0 && wild(x, y); k--) { if (!occ[idx(x, y)]) { occ[idx(x, y)] = 3; groves.push(idx(x, y)); } const d = DIRS8[(r() * 4) | 0]; x += d[0]; y += d[1]; }
    n++;
  }
  // The fisherman's house: out on the river side of the clearing (east in this frame), its door on a street or road
  // that leads out of town, well off the forecourt. Drawn last, on its own dice, around the copses already standing.
  { const s = choose('fishery', (x, y, X0, Y0, d) => x * 0.7 - front(X0, Y0, d) * 0.9 + Math.min(0, offCourt(x, y) - 3) * 3 - Math.max(0, LD[idx(x | 0, y | 0)] - 6) * 0.5, 2, 2, fr); if (!s) return null; plots.fishery = [s]; }

  // Leave forest on unused town margins. Keep the street around each footprint
  // and its full doorstep open, including where a margin reaches a copse.
  for (let y = 0; y < H; y++) for (let x = 0; x < TOWN.edge; x++) {
    if (x > 2 && y > 4 && y < H - 5) continue;
    const i = idx(x,y);
    if (!ground(x,y) || LD[i] < 2.8 || occ[i]) continue;
    if ([...sites, mine].some(b => x >= b.x-1 && x <= b.x+b.w && y >= b.y-1 && y <= b.y+b.h)) continue;
    occ[i] = 3; groves.push(i);
  }
  plots.keep = [keep];
  // With every building standing: no walled-in ground, every door and doorstep reachable, and the mine an even walk from the keep.
  const open = (x, y) => ground(x, y) && occ[idx(x, y)] !== 1 && occ[idx(x, y)] !== 3 && !(x >= mine.x && x < mine.x + 2 && y >= mine.y && y < mine.y + 2);
  const dist = new Int32Array(W * H).fill(-1), q = [idx(face + 1, Math.floor(axis))]; dist[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, y = (i / W) | 0;
    for (let k = 0; k < 8; k++) { const [dx, dy] = DIRS8[k], nx = x + dx, ny = y + dy; if (!open(nx, ny) || (k > 3 && !(open(x + dx, y) && open(x, y + dy)))) continue; const j = idx(nx, ny); if (dist[j] < 0) { dist[j] = dist[i] + 1; q.push(j); } }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < TOWN.edge; x++) if (open(x, y) && dist[idx(x, y)] < 0) return null;
  for (const s of [...sites, mine]) for (const y of [s.y - 1, s.y + s.h]) if (dist[idx(s.x + (s.w >> 1), y)] < 0) return null;
  let walk = 1e9; for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) { const d = dist[idx(mine.x + i, mine.y + j)]; if (d >= 0 && d < walk) walk = d; }
  if (walk < 5 || walk > 12) return null;
  const xy = {}; for (const t in plots) xy[t] = plots[t].map(s => [s.x, s.y]);
  return { plots: xy, mine: [mine.x, mine.y], face, axis, walk, groves, streets: streets(r, sites, mine, open, occ, LD, south) };
}
// Streets and alleys, laid once a town stands: every door is joined to the forecourt or a road by the cheapest way over
// open ground, doors nearest the network first, and each alley laid joins the network the next one looks for, so the
// lanes branch off the square and the roads like a real town's and none of them leads nowhere. The dice in the cost
// bend them. Purely ground: nothing is reserved or blocked by a street. Returns the cells, in Good's frame.
function streets(r, sites, mine, open, occ, LD, south) {
  const X = TOWN.edge + 3, street = new Uint8Array(W * H), bend = Float32Array.from({ length: W * H }, () => r() * 0.9), cost = new Float64Array(W * H), from = new Int32Array(W * H);
  // The ground outside each door (BUILDINGS door offsets, south wall by default), turned for Evil's town; the mine's mouth.
  const doorCell = s => { const o = BUILDINGS[s.type]?.door || [s.w / 2, s.h + 0.5], dx = Math.floor(o[0]), dy = Math.floor(o[1]); return south ? [s.x + dx, s.y + dy] : [s.x + s.w - 1 - dx, s.y + s.h - 1 - dy]; };
  const gates = [...sites.map(doorCell), south ? [mine.x, mine.y + 2] : [mine.x + 1, mine.y - 1]].filter(([x, y]) => inside(x, y) && open(x, y)).map(([x, y]) => idx(x, y));
  const lay = () => {
    cost.fill(1e9); from.fill(-1); const hp = [];
    const push = (c, i) => { hp.push([c, i]); for (let k = hp.length - 1; k;) { const p = (k - 1) >> 1; if (hp[p][0] <= hp[k][0]) break; [hp[p], hp[k]] = [hp[k], hp[p]]; k = p; } };
    const pop = () => { const top = hp[0], last = hp.pop(); if (hp.length) { hp[0] = last; for (let k = 0; ;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < hp.length && hp[a][0] < hp[m][0]) m = a; if (b < hp.length && hp[b][0] < hp[m][0]) m = b; if (m === k) break; [hp[m], hp[k]] = [hp[k], hp[m]]; k = m; } } return top; };
    for (let y = 0; y < H; y++) for (let x = 0; x < X; x++) { const i = idx(x, y); if (open(x, y) && (occ[i] === 2 || LD[i] < 1.2 || street[i])) { cost[i] = 0; push(0, i); } }
    while (hp.length) {
      const [c, i] = pop(); if (c > cost[i]) continue; const x = i % W, y = (i / W) | 0;
      for (let k = 0; k < 4; k++) { const nx = x + DIRS8[k][0], ny = y + DIRS8[k][1]; if (nx < 0 || ny < 0 || nx >= X || ny >= H || !open(nx, ny)) continue; const j = idx(nx, ny), v = c + 1 + bend[j]; if (v < cost[j]) { cost[j] = v; from[j] = i; push(v, j); } }
    }
  };
  lay(); gates.sort((a, b) => cost[a] - cost[b] || a - b);
  for (const g of gates) { lay(); if (cost[g] < 1e9) for (let i = g; i >= 0 && cost[i] > 0; i = from[i]) street[i] = 1; }
  const out = []; for (let i = 0; i < W * H; i++) if (street[i]) out.push(i);
  return out;
}

export function makeMap(seed) {
  const r = rng(seed * 7919 + 13);
  const cells = new Uint8Array(W * H), bridge = new Uint8Array(W * H), lane = new Float32Array(W * H), dice = new Float32Array(W * H);
  const towns = [townShape(sideSeed(seed, 0)), townShape(sideSeed(seed, 1))], layout = makeLayout(seed), groves = new Set(layout.groves);
  // River, roads and wild forest are turned half a circle onto Evil's bank, as they always were; only the two town
  // clearings and their copses differ.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), j = idx(W - 1 - x, H - 1 - y), cx = x + 0.5, cy = y + 0.5, d = distToLane(cx, cy);
    const [kx, ky] = j < i ? [W - cx, H - cy] : [cx, cy]; dice[i] = j < i ? dice[j] : r(); // the forest's dice, shared by both banks
    lane[i] = d;
    if (Math.abs(cx - riverX(cy)) < riverHalf) {
      if (d < 1.5) bridge[i] = 1; else cells[i] = WATER;
      continue;
    }
    if (groves.has(i)) { cells[i] = TREE; continue; }
    if (d < 2.1 || towns[0](cx, cy) || towns[1](W - cx, H - cy)) continue;
    if (Math.abs(cx - riverX(cy)) < riverHalf + 0.9) continue;
    const glade = Math.sin(kx * 0.55 + seed) + Math.cos(ky * 0.6 - seed * 2) > 1.35;
    if (dice[i] < (glade ? 0.12 : 0.9)) cells[i] = TREE;
  }
  const clear = (x0, y0, w, h) => { for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (inside(x, y) && cells[idx(x, y)] === TREE) cells[idx(x, y)] = OPEN; };
  // Buildings stand inside the town clearing, so no plot cuts its own hole in the forest. Only the mine, always there, clears its edge.
  for (const [mx, my] of layout.mine) clear(mx, my, 2, 2);
  for (const C of layout.court) { const lo = Math.floor(C.axis - COURT.half) + 1, hi = Math.floor(C.axis + COURT.half) - 1, d = Math.ceil(COURT.depth); clear(C.dir > 0 ? C.face : C.face - d, lo, d, hi - lo + 1); } // the forecourt, where it runs past the clearing
  for (const c of CAMPS) clear(Math.floor(c.x) - 1, Math.floor(c.y) - 1, 3, 3);
  // A trail from each camp to the middle road, so no camp is sealed in by forest.
  for (const c of CAMPS) for (let y = Math.min(c.y | 0, H >> 1); y <= Math.max(c.y | 0, H >> 1); y++) clear(c.x | 0, y, 1, 1);
  return { cells, bridge, lane, seed, layout };
}
