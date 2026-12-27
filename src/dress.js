// Ground dress: sparse grass tufts, moss, dead scrub and low rock clusters along the
// forest margins, river banks and open outskirts, so bare ground reads as terrain.
// Purely visual: no cells, sim state or pathfinding are touched. Deterministic per seed.
import { W, H, TREE, WATER, ROCK as ROCK_CELL, idx, rng, distToLane, riverX, shoreDist, CAMPS, COURT, courtCells, PLOTS } from './map.js';
import { BUILDINGS } from './data.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const blightAt = (x, y) => smooth(-2.5, 3.5, x - riverX(y));
const GRASS = ['#5f9c43', '#6fae4e', '#548c3a', '#7fbc58', '#8ab554'];
const ASH = ['#6e5b50', '#7d685c', '#5a4a44', '#8a7364'];
const MOSS = ['#3e6f30', '#477d36', '#37652c'];
const ROCK = ['#8f897b', '#77716a', '#9c968a', '#6d6759'];
const ROCK_E = ['#6e655b', '#5c544c', '#7d7266', '#665e52'];
const STUB = '#3b2f2c', SCRUB = '#4a3c38';
// Cached exact cell-center lane distance; analytic fallback when missing, nonfinite or within 1e-5 of a gate threshold.
const dressLane = (map, i, x, z) => {
  const v = map.lane?.[i];
  return Number.isFinite(v) && Math.abs(v - 1.95) > 1e-5 && Math.abs(v - 3) > 1e-5 && Math.abs(v - 3.2) > 1e-5 ? v : distToLane(x, z);
};

export function dress(p, map, sim, ground = () => 0, placementGround=ground) {
  const { cells, seed } = map, r = rng(seed + 913), T = map.terrain;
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
  for (const MINE of [...map.layout.mine,...map.layout.gemMine,...map.layout.stoneMine]) for (let y = MINE[1] - 2; y <= MINE[1] + 3; y++) for (let x = MINE[0] - 2; x <= MINE[0] + 3; x++) clearRock(x, y);
  for (const MINE of [...map.layout.mine,...map.layout.gemMine,...map.layout.stoneMine]) for (let y = MINE[1] - 1; y <= MINE[1] + 2; y++) for (let x = MINE[0] - 1; x <= MINE[0] + 2; x++) mark(x, y);
  // Larger dress follows the natural meadow margins, not the actual ore and rural hauling lanes.
  const rural=new Set([...(map.layout.mineTracks||[]).flat(),...(map.layout.forestryTracks||[]).flat(),...(map.layout.millTracks||[]).flat(),...(map.layout.harbor||[]).flatMap(h=>[...h.track,...(h.boardwalk||[])])]);
  for(const i of rural)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)clearRock(i%W+dx,(i/W|0)+dy);
  // Open fields retain fine grass/scrub detail but no decorative rock piles or remains where animals walk.
  const grazing=new Set((map.layout.farmPastures||[]).flat(2));
  for(const i of grazing)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)clearRock(i%W+dx,(i/W|0)+dy);
  const pavement = [...map.layout.streets, ...map.layout.court.flatMap(court => [...courtCells(court)])];
  for (const i of pavement) {
    block[i] = 1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) clearRock(i % W + dx, Math.floor(i / W) + dy);
  }
  for (const c of CAMPS) {
    for (let y = (c.y | 0) - 3; y <= (c.y | 0) + 3; y++) for (let x = (c.x | 0) - 3; x <= (c.x | 0) + 3; x++) clearRock(x, y);
    for (let y = (c.y | 0) - 2; y <= (c.y | 0) + 2; y++) for (let x = (c.x | 0) - 2; x <= (c.x | 0) + 2; x++) mark(x, y);
    if (c.x < W / 2) for (let y = Math.min(c.y | 0, H >> 1) - 1; y <= Math.max(c.y | 0, H >> 1) + 1; y++) // trail, mirrored
      for (const x of [(c.x | 0) - 1, c.x | 0, (c.x | 0) + 1]) { mark(x, y); mark(W - 1 - x, y); clearRock(x, y); clearRock(W - 1 - x, y); }
  }
  // ---- placement ----
  // Weathered stones are faceted, unevenly scaled bedrock fragments. Fine gravel rolls downslope
  // from a larger half-buried clast; it never resembles a stack of tilted rectangular bricks.
  const rocks = (cx, cy, talus=false) => {
    const evil=blightAt(cx,cy)>.5,cs=evil?ROCK_E:ROCK;
    const ox=cx+(r()-.5)*.36,oz=cy+(r()-.5)*.36,n=3+(r()*3|0);
    const gx=ground(ox+.28,oz)-ground(ox-.28,oz),gz=ground(ox,oz+.28)-ground(ox,oz-.28);
    const down=Math.atan2(-gz,-gx);
    // Preserve the old seeded draw order even where a newly raised gentle
    // meadow now gives a rock family an actual downhill direction.
    const oldX=placementGround===ground?gx:placementGround(ox+.28,oz)-placementGround(ox-.28,oz),oldZ=placementGround===ground?gz:placementGround(ox,oz+.28)-placementGround(ox,oz-.28);
    const oldAngle=Math.hypot(oldX,oldZ)>.035?Math.atan2(-oldZ,-oldX):r()*6.28;
    const angle=Math.hypot(gx,gz)>.035?down:oldAngle;
    for(let i=0;i<n;i++){
      const reach=i===0?0:.12+r()*.34,a=angle+(r()-.5)*2.1;
      const x=ox+Math.cos(a)*reach,z=oz+Math.sin(a)*reach;
      const scale=i===0?1.15:.55+r()*.42,w=(.23+r()*.25)*scale,h=(.12+r()*.19)*scale,d=w*(.55+r()*.76);
      p.at(x,ground(x,z),z,angle+(r()-.5)*1.4);
      p.put('blob',0,h*.17-.025,0,w,h,d,cs[(r()*cs.length)|0],(r()-.5)*.28,0,(r()-.5)*.32);
      if(i===0&&talus&&!evil&&r()<.65)p.put('blob',w*.10,h*.41,-d*.04,w*.55,h*.19,d*.52,MOSS[r()*MOSS.length|0],0,.7,.09);
    }
  };
  // ---- Evil remains ----
  // A deliberately sparse, seeded, bounded set of fallen-figure and bone props on the
  // blighted side only. Pure ground decor: no cells, sim state, pathing or roofline is
  // touched. Placement reuses the tuft masks (plots, roads, water, court) plus a wide
  // prop reach, so nothing lands on a plot, door, path, muster yard or the river.
  const BONE = ['#e3d9b8', '#d8cfae', '#c9bd98', '#b3a684'];
  const bcol = q => BONE[(q() * BONE.length) | 0];
  const skull = (p, x, y, z, s, c) => {
    p.put('blob', x, y, z, 0.19 * s, 0.17 * s, 0.21 * s, c);
    p.box(x, y - 0.05 * s, z + 0.1 * s, 0.11 * s, 0.06 * s, 0.09 * s, c);
  };
  const fallen = (p, cx, cy, ry, s, q) => {
    p.at(cx, ground(cx,cy)+.015, cy, ry, s);
    const c1 = bcol(q), c2 = bcol(q);
    skull(p, 0, 0.11, 0.46, 1, c1); // head at the far end
    p.box(0, 0.05, 0.32, 0.16, 0.05, 0.05, c2); // collar
    for (let i = 0; i < 5; i++) p.box(0, 0.055, 0.18 - i * 0.13, 0.07, 0.06, 0.13, i % 2 ? c1 : c2); // spine
    for (let i = 0; i < 4; i++) { // ribs arcing over the spine
      const z = 0.12 - i * 0.13, w = 0.22 - i * 0.02;
      p.box(-w * 0.45, 0.13, z, w, 0.035, 0.04, c1, 0, 0, 0.55);
      p.box(w * 0.45, 0.13, z, w, 0.035, 0.04, c1, 0, 0, -0.55);
    }
    p.box(0, 0.07, -0.36, 0.21, 0.09, 0.11, c2); // pelvis
    p.box(-0.22, 0.05, 0.1, 0.26, 0.04, 0.05, c1, 0, 0.5, 0); // arms flung out
    p.box(0.19, 0.05, 0.18, 0.24, 0.04, 0.05, c2, 0, -0.4, 0);
    p.box(-0.09, 0.05, -0.55, 0.05, 0.04, 0.3, c1, 0, 0.18, 0); // legs
    p.box(0.1, 0.05, -0.56, 0.05, 0.04, 0.28, c2, 0, -0.22, 0);
  };
  const bonepile = (p, cx, cy, ry, s, q) => {
    p.at(cx, ground(cx,cy)+.01, cy, ry, s);
    for (let i = 0; i < 4; i++) { // scattered long bones
      const a = q() * 6.28;
      p.box((q() - 0.5) * 0.3, 0.03 + q() * 0.03, (q() - 0.5) * 0.3, 0.16 + q() * 0.24, 0.035, 0.04, bcol(q), 0, a, (q() - 0.5) * 0.3);
    }
    skull(p, (q() - 0.5) * 0.2, 0.1, (q() - 0.5) * 0.2, 0.85, bcol(q));
    if (q() < 0.55) for (let i = 0; i < 3; i++) // half-buried rib arc
      p.box(-0.08 + i * 0.08, 0.09, -0.05, 0.04, 0.13, 0.04, bcol(q), 0, 0, 0.35 - i * 0.35);
  };
  const skullsite = (p, cx, cy, ry, s, q) => {
    p.at(cx, ground(cx,cy)+.01, cy, ry, s);
    skull(p, 0, 0.1, 0, 0.9, bcol(q));
    for (let i = 0; i < 2; i++) {
      const a = q() * 6.28;
      p.box((q() - 0.5) * 0.5, 0.03, (q() - 0.5) * 0.5, 0.15 + q() * 0.18, 0.03, 0.035, bcol(q), 0, a, (q() - 0.5) * 0.3);
    }
  };
  const rr = rng(seed + 2711), spots = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const v = cells[idx(x, y)];
    if (grazing.has(idx(x,y)) || rural.has(idx(x,y)) || block[idx(x, y)] || v === TREE || v === WATER || v === ROCK_CELL) continue;
    const cx = x + 0.5, cy = y + 0.5;
    if (blightAt(cx, cy) <= 0.55) continue; // Evil ground only
    if (map.island?.[idx(x, y)] || (T && T.beach(cx, cy))) continue; // never on the island or the beach
    if (shoreDist(cx, cy) < 1.5) continue; // off the sand band
    if (dressLane(map, idx(x, y), cx, cy) < 3.2) continue; // off roads
    if (map.layout.court.some(c => (cx - c.face) * c.dir >= 0 && (cx - c.face) * c.dir <= COURT.depth && Math.abs(cy - c.axis) <= COURT.half)) continue;
    if (Math.min(...map.layout.court.map(c => Math.hypot(cx - c.face, cy - c.axis))) < 4.4) continue; // muster yards
    spots.push([cx, cy]);
  }
  // Shuffle the eligible cells, then take a fixed, bounded slice, so the count stays
  // stable per match while the arrangement still varies with the seed. 14 remains is a
  // deliberately sparse scatter, never a carpet.
  for (let i = spots.length - 1; i > 0; i--) { const j = (rr() * (i + 1)) | 0; [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const pick = [];
  for (const sp of spots) { // keep the scatter spread out rather than clumping
    if (pick.length >= 14) break;
    if (pick.some(q => Math.abs(q[0] - sp[0]) < 2.2 && Math.abs(q[1] - sp[1]) < 2.2)) continue;
    pick.push(sp);
  }
  for (const [cx, cy] of pick) {
    const ry = rr() * 6.28, s = 0.85 + rr() * 0.35, k = rr();
    if (k < 0.5) fallen(p, cx, cy, ry, s, rr);
    else if (k < 0.75) bonepile(p, cx, cy, ry, s, rr);
    else skullsite(p, cx, cy, ry, s, rr);
  }
  // Scattered stranded wood and pebble colonies, on real dry Good sand.
  // A separate seed stream and bounded four-part clusters leave the existing
  // scenery and live timber unchanged; all ends stay off routes and plots.
  const wrackRng=rng(seed+424243),wrackSpots=[];
  const wrackFree=(x,z)=>{
    if(x<12||x>=W/2-9||z<0||z>=H||x>=riverX(z)-8)return false;
    const i=idx(x|0,z|0),d=T.shoreY(x)-z;
    return cells[i]===0&&!block[i]&&rockBlock[i]&&!rural.has(i)&&!grazing.has(i)&&
      T.beach(x,z)&&!T.sea(x,z)&&d>.48&&d<Math.min(4.8,T.beachW(x)-.12)&&T.rockCapeStrength(x,z)<.13&&distToLane(x,z)>3&&ground(x,z)>=-.1;
  };
  if(T)for(let n=0;n<240&&wrackSpots.length<12;n++){
    const x=14+wrackRng()*(W/2-25),z=T.shoreY(x)-(.72+wrackRng()*Math.min(3.9,Math.max(.5,T.beachW(x)-1.07)));
    const gap=3.2+wrackRng()*3.0;
    if(!wrackFree(x,z)||wrackSpots.some(a=>Math.hypot(a.x-x,a.z-z)<gap)||wrackSpots.filter(a=>Math.abs(a.x-x)<9.0).length>=2)continue;
    const slope=T.shoreY(x+.4)-T.shoreY(x-.4),ry=-Math.atan2(slope,.8)+(wrackRng()-.5)*.48;
    const len=1.50+wrackRng()*.68,dx=Math.cos(ry),dz=-Math.sin(ry);
    const safe=(u,v)=>wrackFree(x+u*dx-v*dz,z+u*dz+v*dx);
    if(!safe(-len*.58,0)||!safe(len*.58,0)||!safe(0,.32)||!safe(0,-.32))continue;
    wrackSpots.push({x,z});
    p.at(x,ground(x,z),z,ry);
    if(wrackRng()<.68){
      p.box(0,.096,0,len,.19,.26,'#78654e',0,0,.025);
      p.box(len*.10,.083,.20,len*.46,.14,.16,'#a58d69',0,-.6);
      p.box(-len*.48,.097,0,.065,.16,.225,'#c2ab86');
    }else{
      p.put('blob',-.25,.07,0,.64,.19,.48,'#8b8171',.04,.45);
      p.put('blob', .32,.055,-.06,.40,.15,.29,'#a59b88',0,.2);
    }
    p.put('blob',.12,.040,-.24,.24,.11,.20,'#817866');
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = cells[idx(x, y)];
    if (block[idx(x, y)] || v === TREE || v === WATER || v === ROCK_CELL) continue;
    const cx = x + 0.5, cy = y + 0.5;
    if (T && T.beach(cx, cy)) { // the beach: a rare shell, pebble or bleached drift branch, nothing green
      const q = r();
      if (q < 0.05 && !T.sea(cx, cy + 0.6)) {
        const bx=cx+(r()-.5)*.5,bz=cy+(r()-.5)*.4;p.at(bx,ground(bx,bz),bz,r()*6.28);
        if (q < 0.02) p.box(0, 0.03, 0, 0.62 + r() * 0.5, 0.06, 0.07, '#b9ab90', 0, 0, 0.05).box(0.2, 0.04, 0.05, 0.22, 0.05, 0.05, '#a3957b', 0, 0.6, 0);
        else p.box(0, 0.03, 0, 0.12, 0.05, 0.1, q < 0.035 ? '#e8dccb' : '#8f897b');
      }
      continue;
    }
    // Gates carry the max jitter offset (tuft ±0.15, rock ±0.46) so the placed
    // position itself stays clear of water, roads, yards and reservations.
    const sd = shoreDist(cx, cy) - (map.island?.[idx(x, y)] ? 0.4 : 0);
    if (sd < 0.85) continue; // water, bridge deck and sand band
    const lane = dressLane(map, idx(x, y), cx, cy);
    if (lane < 1.95) continue; // roads
    if (map.layout.court.some(c => (cx - c.face) * c.dir >= 0 && (cx - c.face) * c.dir <= COURT.depth && Math.abs(cy - c.axis) <= COURT.half)) continue;
    const yard = Math.min(...map.layout.court.map(c => Math.hypot(cx - c.face, cy - c.axis)));
    if (yard < 4.4) continue; // muster yards
    let adj = 0, rockAdj=0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if(nx>=0&&ny>=0&&nx<W&&ny<H){if(cells[idx(nx,ny)]===TREE)adj++;if(cells[idx(nx,ny)]===ROCK_CELL)rockAdj++;}
    }
    const evil = blightAt(cx, cy) > 0.5, q = r();
    const talus=rockAdj>0&&(!T||T.rockCapeStrength(cx,cy)<.15);
    const scatter=.075+(adj?.045:0)+(evil?.03:0)+(talus?.13:0);
    if(q<scatter){if(rockBlock[idx(x,y)]&&sd>=2&&lane>=3&&yard>=5.5)rocks(cx,cy,talus);continue;}
    const want = adj ? 1 : sd < 2.4 ? 0.9 : 0.35;
    if (q >= want) continue;
    const tx = cx + (r() - 0.5) * 0.3, tz = cy + (r() - 0.5) * 0.3;
    p.at(tx, ground(tx,tz), tz, r() * 6.28);
    if (!evil && adj && r() < 0.22) { // moss or a low bush at the forest margin
      if (r() < 0.5) p.put('blob',0,.025,0,.4+r()*.28,.08,.34+r()*.24,MOSS[r()*3|0],0,r()*6.28);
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
      p.at(sx, ground(sx,sz), sz, r() * 6.28);
      const m = 2 + ((r() * 2) | 0);
      for (let i = 0; i < m; i++) {
        const h = 0.1 + r() * 0.14, w = 0.04 + r() * 0.03;
        p.box((r() - 0.5) * 0.16, h / 2 - 0.03, (r() - 0.5) * 0.16, w, h, w, cs[(r() * cs.length) | 0], (r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
      }
    }
  }
}