import { BUILDINGS } from './data.js';
// The battlefield. River, bridges, roads and wild forest have 180-degree rotational symmetry; each town is its own.
// Each town keeps its own bank's frame (keep, clearing and forecourt measured from its own map edge); between the two
// lies a wide belt of wild forest, so a march through the middle is a long one. Nothing here assumes a width: the
// river, bridges, roads and camps are all placed from W, H and MID.
export const W = 122, H = 37, MID = W / 2;
export const OPEN = 0, WATER = 1, TREE = 2, ROCK = 3;

export const idx = (x, y) => y * W + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const COURT = { depth: 13.5, half: 3.2 }; // the forecourt: open ground from the keep's gate toward the battlefield
export const TOWN = { edge: 28, apron: 2 }; // buildings stand west of x = edge (Good's frame); a door keeps this many cells clear before it

// Reserve whole tiles at the fractional boundary of the drill square.
function* reserveCells({ face, axis, dir }) {
  for (let u = 0; u < COURT.depth; u++) {
    const x = Math.floor(face + dir * (u + 0.5));
    for (let y = Math.floor(axis - COURT.half); y <= Math.floor(axis + COURT.half); y++) yield idx(x, y);
  }
}

export const PIT = { offset: 7.5, radius: 3.5 };
export function* courtCells(court) {
  if (court.approach) yield* court.approach;
  else yield* reserveCells(court);
}

// The stone lip and short entrance sills form one four-way loop. Join every
// frontage touching the military reserve to it without paving the sand.
function pitApproach(court, streets) {
  const reserve = new Set(reserveCells(court)), stone = new Set();
  const cx = court.face - PIT.offset;
  for (const i of reserve) {
    const x = i % W + .5, y = Math.floor(i / W) + .5;
    const d = Math.hypot(x - cx, y - court.axis);
    if (d >= PIT.radius - .8 && d <= PIT.radius + .2) stone.add(i);
  }
  const parent = new Map(), queue = [...stone];
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    for (const j of [i-1,i+1,i-W,i+W]) {
      if (!reserve.has(j) || stone.has(j) || parent.has(j)) continue;
      parent.set(j,i);
      queue.push(j);
    }
  }
  function connect(i) {
    while (parent.has(i) && !stone.has(i)) { stone.add(i); i = parent.get(i); }
  }
  connect(idx(court.face-1, Math.floor(court.axis)));
  connect(idx(Math.floor(eastMouth[0]), Math.floor(eastMouth[1])));
  for (const i of streets) for (const j of [i-1,i+1,i-W,i+W]) connect(j);
  return [...stone];
}

const E = x => W - x; // measured from the east edge, where Evil's town stands
const spin = pts => pts.map(([x, y]) => [W - x, H - y]);
// Good's view of the lanes, west to east. Points by a town are measured from its own edge, points in the wild belt from
// MID. The roads bend through the belt, and each crosses the river nearly level, once, where its bridge stands.
// This tile lies in the forward three columns of every seeded square.
const mouth = [20.5, H / 2], eastMouth = [E(mouth[0]), mouth[1]];
const top = [mouth, [27, 5.5], [MID - 7, 7.2], [MID, 5.5], [MID + 7, 4.6], [E(27), 6.5], eastMouth];
const middle = [mouth, [29, H / 2], [MID - 9, H / 2 - 2.3], [MID - 4.5, H / 2], [MID + 4.5, H / 2], [MID + 9, H / 2 + 2.3], [E(29), H / 2], eastMouth];
export const LANES = [top, middle, spin(top).reverse()];
export const riverX = y => MID + 3 * Math.sin((y - H / 2) * 0.27);
export const riverHalf = 3;
// The duel isle: a rocky islet mid-stream, south of the middle bridge and well off every road, reached from each bank by
// stepping stones on the same row. Only heroes go there, to fight one another alone (see Sim.duel).
export const ISLE = { y: H / 2 + 6, len: 3.35, half: 2.65 };
ISLE.x = riverX(ISLE.y); ISLE.row = Math.floor(ISLE.y);
export const isleHalf = y => ISLE.half * Math.sqrt(Math.max(0, 1 - ((y - ISLE.y) / ISLE.len) ** 2)) * (1 + 0.09 * Math.sin(2.3 * y));
// Matching broad reaches north and south preserve the river's rotational symmetry.
export const bankHalf = y => riverHalf + 2.35 * Math.max(0, 1 - ((Math.abs(y - H / 2) - 6) / 3.9) ** 2) ** 2;
const standOffset = 9;
export const DUEL_STANDS = [-1, 1].map(side => ({ x: ISLE.x + side * standOffset, y: ISLE.y, radius: 3 }));
export const standEdge = (x, y) => Math.hypot(Math.abs(x - ISLE.x) - standOffset, y - ISLE.y) - DUEL_STANDS[0].radius;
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
// Neutral camps stand inland of the river on each bank; Evil's are Good's turned half a circle.
export const CAMPS = [{ x: MID - 19.5, y: 11.5, type: 'bandit' }, { x: MID - 19.5, y: 24.5, type: 'troll' }];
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
    const dx = Math.abs(x - 11) / 20, dy = Math.abs(y - cy) / ry, a = Math.atan2(y - cy, x - 10), k = 1 + 0.07 * Math.sin(a * 3 + p1) + 0.05 * Math.sin(a * 5 + p2) + 0.035 * Math.sin(a * 9 + p3);
    return x < TOWN.edge + 0.5 && dx * dx * dx + dy * dy * dy < k * k * k; // squarer than an oval: the corners are farmland
  };
}

// Where one match's towns stand. Each town is laid out on its own: its own clearing, keep, halls, farms and copses
// from its own dice, so the two are never copies. Fairness comes from the rules every site must meet, the same for
// both, including the same two acceptable gold-run distances.
// Every site lies inside its clearing with a street around it and room before its door, off the roads and the
// forecourt, and every door can be walked to with the whole town built.
function makeTownLayout(seed) {
  const out = [];
  for (const s of [0, 1]) {
    const town = townShape(sideSeed(seed, s)), G = new Uint8Array(W * H), LD = new Float32Array(W * H); // open ground and distance to a road, in Good's frame
    for (let y = 0; y < H; y++) for (let x = 0; x < TOWN.edge + 3; x++) { const d = LD[idx(x, y)] = distToLane(x + 0.5, y + 0.5); G[idx(x, y)] = d < 2.1 || town(x + 0.5, y + 0.5) ? 1 : 0; }
    const ground = (x, y) => inside(x, y) && G[idx(x, y)] === 1;
    let layout;
    for (let attempt = 0; attempt < 256 && !layout; attempt++) {
      const dice = rng(sideSeed(seed, s) * 4513 + 71 + attempt * 977);
      layout = tryLayout(dice, ground, LD, !s, s ? out[0].column : null);
    }
    if (!layout) throw new Error('no town layout for seed ' + seed + ' side ' + s);
    out.push(layout);
  }
  const [A, B] = out, turn = ([x, y], w, h) => [W - x - w, H - y - h], dim = t => BUILDINGS[t];
  const evil = {}; for (const t in B.plots) evil[t] = B.plots[t].map(p => turn(p, dim(t).w, dim(t).h));
  const evilCourt = { face: W - B.face, axis: H - B.axis, dir: -1 };
  const evilStreets = B.streets.map(i => idx(W - 1 - i % W, H - 1 - Math.floor(i / W)));
  evilCourt.approach = pitApproach(evilCourt, evilStreets);
  return { plots: [A.plots, evil], mine: [A.mine, turn(B.mine, 2, 2)], walk: [A.walk, B.walk],
    court: [{ face: A.face, axis: A.axis, dir: 1 }, evilCourt],
    groves: [...A.groves, ...B.groves.map(i => idx(W - 1 - i % W, H - 1 - ((i / W) | 0)))],
    streets: [...A.streets, ...evilStreets] };
}
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
// One town in Good's frame. south: its doors open toward +y here (Good); Evil's town is drawn with doors toward -y,
// which is south again once it is turned onto its own bank.
function tryLayout(r, ground, LD, south, otherColumn) {
  const occ = new Uint8Array(W * H), sites = [], plots = {}; // occ: 1 building, 2 forecourt, 3 copse, 4 doorstep, 5 paved street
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
  const rural = (type, score, gap = 2) => {
    const d = dim(type);
    for (let g = gap; g >= 1; g--) {
      let best = null, bs = -1e9;
      for (let y = 1; y < H - d.h; y++) for (let x = 1; x + d.w <= TOWN.edge; x++) if (fits(x, y, d.w, d.h, g, 2)) {
        if (offCourt(x + d.w/2, y + d.h/2) < 2.8 || edge(x + d.w/2, y + d.h/2) > 6) continue;
        const v = score(x + d.w / 2, y + d.h / 2) + r() * 3; if (v > bs) { bs = v; best = [x, y]; }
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
  for (const cell of reserveCells({ face, axis, dir: 1 })) occ[cell] = 2;
  // One avenue crosses the square. Each cross street grows from that avenue
  // only as far as contiguous clear ground allows.
  const avenue = face + 9, paving = new Set();
  const pave = (x,y) => {
    const i = idx(x,y);
    if (!ground(x,y) || occ[i] === 1) return false;
    paving.add(i);
    if (!occ[i]) occ[i] = 5;
    return true;
  };
  for (const dy of [-1, 1]) {
    for (let y = Math.floor(axis); y >= 2 && y < H-2; y += dy) if (!pave(avenue,y)) break;
  }
  const lots = [];
  const column = otherColumn === null ? 1 + Math.floor(r()*4) : 1 + (otherColumn + Math.floor(r()*3)) % 4;
  for (let row = 2 + Math.floor(r()*4); row < H-2; row += 4) {
    if (!paving.has(idx(avenue,row))) continue;
    for (const dx of [-1,1]) {
      const frontage = south ? row : row + (dx < 0 ? 1 : 0);
      if (!paving.has(idx(avenue,frontage))) continue;
      for (let x = avenue+dx; x >= column && x < TOWN.edge; x += dx) {
        if (!pave(x,frontage)) break;
      }
    }
    for (let x = column; x < TOWN.edge; x += 4) lots.push({x,row: !south && x < avenue ? row+1 : row});
  }
  for (let i = lots.length-1; i > 0; i--) {
    const j = Math.floor(r()*(i+1));
    [lots[i],lots[j]] = [lots[j],lots[i]];
  }
  function lot(type, candidates, lane = 2) {
    const {w,h} = dim(type);
    for (const {x,row} of candidates) {
      const y = south ? row-h : row+1;
      const frontageClear = left => paving.has(idx(left,row)) && paving.has(idx(left+w-1,row));
      if (!south && !['mine','tower'].includes(type)) {
        const offset = (row + x + type.length) % 2 ? 1 : -1;
        const sx = x + offset;
        if (sx >= 1 && sx+w <= TOWN.edge && frontageClear(sx) && fits(sx,y,w,h,1,lane)) return put(type,sx,y);
      }
      if ((!south && !frontageClear(x)) || x+w > TOWN.edge || !paving.has(idx(x+(w>>1),row))) continue;
      if (fits(x,y,w,h,1,lane)) return put(type,x,y);
    }
    return null;
  }
  const forward = [...lots].sort((a,b) => b.x-a.x || Math.abs(a.row-axis)-Math.abs(b.row-axis));
  plots.tower = [];
  for (let i=0; i<SLOTS.tower; i++) {
    const candidates = forward.filter(p => (i ? p.x <= plots.tower[i-1].x : p.x >= TOWN.edge - 5) &&
      (i >= 2 || Math.hypot(p.x + .5 - face - COURT.depth, p.row + (south ? -.5 : 1.5) - axis) < 11.5));
    const tower = lot('tower',candidates,1.8);
    if (!tower) return null;
    plots.tower.push(tower);
  }
  const mineLots = lots.filter(({x,row}) => Math.abs(Math.hypot(x+1-kcx,row+(south?-1:2)-axis)-10) <= 1.6);
  const mine = lot('mine',mineLots,2.6);
  if (!mine) return null;
  sites.pop();
  const rallyX = 6 + r()*12, rallyY = axis - 5 + r()*8;
  const muster = [...lots].sort((a,b) => Math.hypot(a.x-rallyX,a.row-rallyY)-Math.hypot(b.x-rallyX,b.row-rallyY));
  for (const type of ['barracks','range','stable','tavern','fishery','pikehall','mill','bakery','orchard','temple','academy','forge','armory','guild','market','musichall']) {
    const site = lot(type,type === 'fishery' ? forward : type === 'barracks' ? muster : lots);
    if (!site) return null;
    plots[type] = [site];
  }
  // End each cross street at its last occupied frontage, leaving the margins for fields.
  const used = new Set([...paving].filter(i => i%W === avenue));
  for (const site of sites) {
    if (site === keep) continue;
    const row = south ? site.y+site.h : site.y-1;
    for (let x = Math.min(avenue,site.x); x <= Math.max(avenue,site.x+site.w-1); x++) used.add(idx(x,row));
  }
  for (const i of paving) if (!used.has(i)) {
    paving.delete(i);
    // Reserve the old mine approach for foot traffic during rural site allocation.
    const mineRow = south ? mine.y + mine.h : mine.y - 1;
    const onApproach = (i / W | 0) === mineRow && i % W >= Math.min(avenue, mine.x) && i % W <= Math.max(avenue, mine.x + mine.w - 1);
    if (!onApproach && occ[i] === 5) occ[i] = 0;
  }
  const offCourt = (x,y) => Math.hypot(Math.max(0,face-x,x-face-COURT.depth),Math.max(0,Math.abs(y-axis)-COURT.half));
  const lodge = rural('lodge',(x,y) => -edge(x,y)*3 + Math.min(0,offCourt(x,y)-4),1);
  if (!lodge) return null;
  plots.lodge = [lodge];
  // Farmland lies out where the clearing meets the forest, at the back and low side of the town, in fields that keep
  // together and off the forecourt; the first farm, standing from the start, is the forest-edge field nearest the keep.
  const farms = []; plots.farm = farms;
  for (let i = 0; i < SLOTS.farm; i++) {
    const s = rural('farm', (x, y) => i
      ? -edge(x, y) * 5 - x * 0.25 + below(y) * 2 + (farms.some(f => Math.hypot(f.x + 1 - x, f.y + 1 - y) < 5.5) ? 1.5 : 0) + 6*Math.min(0, offCourt(x, y) - 4)
      : near(x, y, kcx, axis, 4.5, 9) * 1 - edge(x, y)*5 - x * 0.2 + below(y) + 6*Math.min(0, offCourt(x, y) - 4), i ? 1 : 2);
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
  if (walk < 8 || walk > 9) return null;
  // Short orthogonal approaches for the keep and woodland buildings.
  const toStreet = steps((x,y) => paving.has(idx(x,y)) || occ[idx(x,y)] === 2, open);
  for (const site of [keep,lodge,...farms]) {
    const dx = Math.floor(BUILDINGS[site.type].door?.[0] ?? site.w/2);
    let x = site.x + (south ? dx : site.w-1-dx), y = south ? site.y+site.h : site.y-1;
    if (toStreet[idx(x,y)] >= 1e9) return null;
    while (toStreet[idx(x,y)] > 0 && !paving.has(idx(x,y))) {
      paving.add(idx(x,y));
      const [dx,dy] = DIRS8.slice(0,4).find(([dx,dy]) => inside(x+dx,y+dy) && toStreet[idx(x+dx,y+dy)] < toStreet[idx(x,y)]);
      x += dx; y += dy;
    }
  }
  const xy = {}; for (const t in plots) xy[t] = plots[t].map(s => [s.x, s.y]);
  return { column, plots: xy, mine: [mine.x, mine.y], face, axis, walk, groves, streets: [...paving].filter(i => occ[i] !== 2) };
}

export function makeMap(seed) {
  const r = rng(seed * 7919 + 13);
  const cells = new Uint8Array(W * H), bridge = new Uint8Array(W * H), isle = new Uint8Array(W * H), lane = new Float32Array(W * H), dice = new Float32Array(W * H);
  const towns = [townShape(sideSeed(seed, 0)), townShape(sideSeed(seed, 1))], layout = makeTownLayout(seed), groves = new Set(layout.groves);
  // River, roads and wild forest are turned half a circle onto Evil's bank, as they always were; only the two town
  // clearings and their copses differ.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), j = idx(W - 1 - x, H - 1 - y), cx = x + 0.5, cy = y + 0.5, d = distToLane(cx, cy);
    const [kx, ky] = j < i ? [W - cx, H - cy] : [cx, cy]; dice[i] = j < i ? dice[j] : r(); // the forest's dice, shared by both banks
    lane[i] = d;
    if (Math.abs(cx - riverX(cy)) < bankHalf(cy)) {
      if (Math.abs(cy - ISLE.y) < ISLE.len && Math.abs(cx - riverX(cy)) < isleHalf(cy)) { isle[i] = 1; continue; } // the islet's ground
      if (y === ISLE.row && d > 2.5) { isle[i] = 2; continue; } // a stepping stone
      if (d < 1.5) bridge[i] = 1; else cells[i] = WATER;
      continue;
    }
    if (standEdge(cx, cy) < 0.65 || (y === ISLE.row && Math.abs(cx - ISLE.x) < standOffset)) continue;
    if (groves.has(i)) { cells[i] = TREE; continue; }
    if (d < 2.1 || towns[0](cx, cy) || towns[1](W - cx, H - cy)) continue;
    if (Math.abs(cx - riverX(cy)) < bankHalf(cy) + 1.8) continue;
    if (cy > H / 2 && cy < ISLE.y + 1.5 && Math.abs(cx - riverX(cy)) < bankHalf(cy) + 2) continue; // a wider riverside path from the middle road down to the isle's stones, on both banks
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
  // The riverside strip beside each run of stones stays open ground, so the stones are always reached from the bank.
  for (let x = 1; x < W - 1; x++) if (isle[idx(x, ISLE.row)] === 2) for (const dx of [-1, 1]) { const j = idx(x + dx, ISLE.row); if (!isle[j] && cells[j] === TREE) cells[j] = OPEN; }
  allocateResources(seed, layout, cells, lane);
  placeTowers(seed, layout, cells, lane);
  return { cells, bridge, isle, lane, seed, layout };
}

// Public layout callers get the same sites as makeMap, including terrain-dependent hills.
export function makeLayout(seed) {
  return makeMap(seed).layout;
}

// Forward watchtower plots, out past each town's clearing beside the three roads toward their bridges: a near post on
// each road first, then one by each bridge approach. Each stands on cleared ground with an open path to its road, clear
// of the camps and their trails, the duel stands, the riverside, every mine and the rock pockets. Every tower is paid for
// and raised by workers like any building; none stands at the start.
const TOWER_LANES = [1, 0, 2];
function laneDist(L, x, y) {
  let best = 1e9;
  for (let i = 0; i < L.length - 1; i++) {
    const [ax, ay] = L[i], [bx, by] = L[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
function placeTowers(seed, layout, cells, lane) {
  const placed = [], mines = [layout.mine, layout.gemMine, layout.stoneMine].flat().map(([x, y]) => [x + 1, y + 1]);
  const near = (x, y, r, kind) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (inside(x + i, y + j) && cells[idx(x + i, y + j)] === kind) return true; return false; };
  for (const side of [0, 1]) {
    const r = rng(sideSeed(seed, side) * 389 + 53), plots = [];
    for (let k = 0; k < SLOTS.tower; k++) {
      const road = LANES[side ? 2 - TOWER_LANES[k % 3] : TOWER_LANES[k % 3]], target = k < 3 ? TOWN.edge + 6 : MID - 14;
      let best = null, bs = 1e9;
      for (let gy = 2; gy < H - 3; gy++) for (let gx = TOWN.edge + 3; gx < MID - 6; gx++) {
        const x = side ? W - 1 - gx : gx, y = side ? H - 1 - gy : gy, i = idx(x, y), cx = x + 0.5, cy = y + 0.5, own = laneDist(road, cx, cy);
        if (own < 2.3 || own > 3.4 || lane[i] < 2.3 || cells[i] === WATER || cells[i] === ROCK) continue;
        if (Math.abs(cx - riverX(cy)) < bankHalf(cy) + 4 || standEdge(cx, cy) < 3) continue;
        if (CAMPS.some(c => Math.hypot(c.x - cx, c.y - cy) < 5.5 || (Math.abs(c.x - cx) < 2.5 && cy > Math.min(c.y, H / 2) - 1 && cy < Math.max(c.y, H / 2) + 1))) continue;
        if (mines.some(([mx, my]) => Math.hypot(mx - cx, my - cy) < 4.5) || placed.some(([px, py]) => Math.hypot(px - x, py - y) < 4)) continue;
        if (near(x, y, 3, ROCK) || near(x, y, 2, WATER)) continue;
        const v = Math.abs(gx - target) + r() * 2;
        if (v < bs) { bs = v; best = [x, y]; }
      }
      if (!best) throw new Error('no tower plot for seed ' + seed + ' side ' + side);
      const [x, y] = best;
      // Clear the ground round the post, then an open path from that ring to the road.
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (cells[idx(x + i, y + j)] === TREE) cells[idx(x + i, y + j)] = OPEN;
      const from = new Map(), q = [];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) { const c = idx(x + i, y + j); from.set(c, -1); q.push(c); }
      let end = -1;
      for (let h = 0; h < q.length; h++) {
        const c = q[h], cx = c % W, cy = (c / W) | 0;
        if (lane[c] < 2) { end = c; break; }
        for (const [dx, dy] of DIRS8.slice(0, 4)) {
          const nx = cx + dx, ny = cy + dy, n = idx(nx, ny);
          if (!inside(nx, ny) || from.has(n) || n === idx(x, y) || cells[n] === WATER || cells[n] === ROCK || near(nx, ny, 1, ROCK)) continue;
          from.set(n, c); q.push(n);
        }
      }
      if (end < 0) throw new Error('no path to tower plot for seed ' + seed + ' side ' + side);
      for (let c = end; c >= 0; c = from.get(c)) if (cells[c] === TREE) cells[c] = OPEN;
      placed.push(best); plots.push(best);
    }
    layout.plots[side].tower = plots;
  }
}

function allocateResources(seed, layout, cells, lane) {
  layout.gemMine = [];
  layout.stoneMine = [];
  layout.mountains = [];
  for (const side of [0, 1]) {
    const random = rng(seed * 107 + 237); // Use matching rural frontages on the two banks.
    const tile = (x, y) => side ? idx(W - 1 - x, H - 1 - y) : idx(x, y);
    // Opposite shoulders of the middle road, beyond all town plots and before
    // the camp trails. Keep a walkable ring even after the economy blocks the site.
    for (const [kind, sign] of [['gemMine', -1], ['stoneMine', 1]]) {
      let best, bestScore = Infinity;
      for (let x = TOWN.edge + 2; x <= TOWN.edge + 6; x++) {
        for (let offset = 1; offset <= 7; offset++) {
          const y = Math.floor(H / 2) + sign * offset;
          const footprint = [tile(x,y), tile(x+1,y), tile(x,y+1), tile(x+1,y+1)];
          if (footprint.some(i => lane[i] < 2.1)) continue;
          // Require direct cardinal access to a guaranteed open road tile.
          const approachY = sign < 0 ? y + 2 : y - 1;
          if (Math.min(lane[tile(x,approachY)], lane[tile(x+1,approachY)]) >= 2.1) continue;
          const score = footprint.filter(i => cells[i] !== OPEN).length + random() * 2 + (x - TOWN.edge) * 0.5;
          if (score < bestScore) { best = [x,y]; bestScore = score; }
        }
      }
      if (!best) throw new Error('No rural road frontage for ' + kind);
      const [x,y] = best;
      layout[kind].push(side ? [W-x-2,H-y-2] : best);
      for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) cells[tile(x+dx,y+dy)] = OPEN;
    }

    // Each peak has world-space center x,y, unsigned variation seed, and
    // height in tile units. Three peaks share one isolated forest pocket.
    let pocket = [], bestScore = Infinity;
    const isolated = (x,y) => {
      const i = tile(x,y), cx = i % W + 0.5, cy = Math.floor(i / W) + 0.5;
      if ([layout.gemMine[side], layout.stoneMine[side]].some(([mx,my]) => Math.hypot(cx-mx-1,cy-my-1) < 5)) return false;
      return lane[i] >= 3.5 && DIRS8.every(([dx,dy]) =>
        !inside(x+dx,y+dy) || cells[tile(x+dx,y+dy)] === TREE);
    };
    for (let y = 0; y < H; y++) for (let x = TOWN.edge + 2; x < MID - 8; x++) {
      if (!isolated(x,y)) continue;
      const group = [tile(x,y)];
      for (let dx = 1; dx < 3 && isolated(x+dx,y); dx++) group.push(tile(x+dx,y));
      const score = -group.length * 2 + random() + (cells[group[0]] === OPEN ? 0 : 0.5);
      if (score < bestScore) { pocket = group; bestScore = score; }
    }
    for (const i of pocket) cells[i] = ROCK;
    for (let n = 0; n < 3 && pocket.length; n++) {
      const i = pocket[Math.floor(n * pocket.length / 3)];
      layout.mountains.push({ x: i % W + 0.28 + n * 0.19, y: Math.floor(i / W) + (n === 1 ? 0.32 : 0.65),
        seed: Math.floor(random() * 4294967296), height: 1.55 + random() * 1.4 });
    }
  }
}
