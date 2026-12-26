import { BUILDINGS } from './data.js';
// The battlefield: a broad, roughly square river valley. A wide river comes down out of the northern mountains,
// divides round a large central island and runs out over a sandy estuary into the sea in the south. Three roads cross
// it: the high road and the low road each by their own bridge, the middle road by a bridge from each bank onto the
// island and off it again. River, island, bridges, roads and wild forest have 180-degree rotational symmetry; the two
// towns are each their own, and the mountains (north) and the sea (south) are the valley's, mirrored east to west so
// both towns' gem mines and stone quarries lie in the same rock at the same walk.
//
// Each town keeps its own bank's frame: its clearing, keep, forecourt and lots are drawn in a 37-row band (TY .. TY +
// TH) centred on the valley, exactly the frame the town rules were tuned on, and moved onto the map afterwards.
export const REAR = 30; // expanded rear countryside and foothills; central 144-cell valley unchanged
const valleyWidth = 144;
export const W = valleyWidth + 2 * REAR, H = 87, MID = W / 2;
export const OPEN = 0, WATER = 1, TREE = 2, ROCK = 3;
export const TH = 37, TY = (H - TH) / 2; // the town band: rows TY .. TY + TH - 1 (TY = 25)

export const idx = (x, y) => y * W + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const COURT = { depth: 13.5, half: 3.2 }; // the forecourt: open ground from the keep's gate toward the battlefield
const townWidth = 28;
export const FARM_PASTURE = { radius:4.2, separation:7.5, shared:8 }; // adjacent pasture fringes may share open grass; each animal stays near its own farm
export const TOWN = { edge: REAR + townWidth, apron: 2 }; // buildings stand west of x = edge (Good's frame); a door keeps this many cells clear before it

// Reserve whole tiles at the fractional boundary of the drill square.
function* reserveCells({ face, axis, dir }) {
  for (let u = 0; u < COURT.depth; u++) {
    const x = Math.floor(face + dir * (u + 0.5));
    for (let y = Math.floor(axis - COURT.half); y <= Math.floor(axis + COURT.half); y++) yield idx(x, y);
  }
}

// Evil's fighting pit lies out toward the mouth of its forecourt, well clear of the fortress gate.
export const PIT = { offset: 9.2, radius: 3.5 };
// Good's gate garden: the first cells of its forecourt beside the central walk are lawn and flower beds, so the
// stone plaza itself begins out toward the road. Purely drawn: the cells stay forecourt for the sim.
export const GARDEN = { depth: 4.55, walk: .9, radius: 4.25 };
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
    if (d >= PIT.radius - 1.1 && d <= PIT.radius + .45) stone.add(i);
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

// ---------- the river ----------
// riverX: the stream's middle; riverHalf: its half width where it runs as one stream.
export const RIVER = { amp: 3.5, k: 0.1 };
export const riverX = y => MID + RIVER.amp * Math.sin((y - H / 2) * RIVER.k) - 16*(1-smooth(-3,9,y)) - 22*(1-smooth(-85,-3,y));
export const riverHalf = 4.5;
// A high alpine loch continues north-west beyond the visible mountains. A series of three short rocky drops
// carries its outlet into the gorge and then into the normal river before the high bridge.
export const ALPINE_SOURCE = -240;
export const ALPINE_LEVELS = [[7.3,9.4,6.3],[10.6,12.35,3.45],[13.5,16.4,1.95]];
export const alpineWaterLevel = y => ALPINE_LEVELS.reduce((h,[start,end,drop])=>h+drop*(1-smooth(start,end,y)),0);
const alpineWidth = y => {
  const wide=24 + 15*(1-smooth(-70,-3,y));
  const ripple=1+.065*Math.sin(y*.46)+.035*Math.sin(y*1.19);
  const lake=4.5+(wide-4.5)*(1-smooth(-2,7.7,y));
  const gorge=(1-smooth(7.5,16.5,y))*(.65+.72*Math.sin(y*1.27));
  return Math.max(riverHalf,lake*ripple+gorge);
};
// The central island: ISLAND.half wide either side of the stream's middle at its broadest, ISLAND.len rows north and
// south of the valley's middle, with an open channel of at least ISLAND.channel cells on each side.
export const ISLAND = { half: 15.6, len: 16.0, channel: 5.5, wob: 0.055 };
export const isleHalf = y => {
  const u = (y - H / 2) / ISLAND.len;
  const nose=smooth(ISLAND.len-9,ISLAND.len-3,Math.abs(y-H/2));
  // Rounded northern and southern ends give the river back room while the mid-island arena keeps its width.
  const power=.60-.10*nose,wob=(1-.55*nose);
  return Math.abs(u) >= 1 ? 0 : ISLAND.half * Math.pow(1 - Math.abs(u) ** 3.0, power) * (1 + wob*(ISLAND.wob * Math.cos(0.73 * (y - H / 2)) + .025 * Math.sin((y - H / 2)*1.15)));
};
// The estuary: below the low road the stream widens out over the sand into the sea.
const ESTUARY = H - 13;
export const bankHalf = y => {
  if(y<16.5)return alpineWidth(y);
  const distance=Math.abs(y-H/2),v=distance/(ISLAND.len+7),wide=1-smooth(.51,1,v), flare=2.5*(1-smooth(17,27,distance));
  // Widen the upstream fork before the island nose and feather it back into the original channels well
  // north of the middle bridges. Both branches get the same extra navigable water; neither has a pinch point.
  const upperFork=4.60*smooth(YT+2.1,H/2-ISLAND.len+.2,y)*(1-smooth(H/2-ISLAND.len+5.6,H/2-4.8,y));
  const lowerFork=4.60*smooth(H/2+4.8,H/2+ISLAND.len-5.6,y)*(1-smooth(H/2+ISLAND.len-.2,H-YT-2.1,y));
  return riverHalf + isleHalf(y) + (ISLAND.channel-riverHalf)*wide + flare + .37*wide*Math.sin(y*.39) + upperFork + lowerFork + (y > ESTUARY ? 0.42 * (y - ESTUARY) ** 1.25 : 0);
};
// One open, natural backwater feeds in from the northwestern river branch. The arena and spectator
// greens remain dry; no isolated puddles interrupt the central fighting ground or its approaches.
const capsule = (ax, ay, bx, by, r) => [ax, ay, bx, by, r];
export const POOLS = [
  capsule(riverX(30.65) - 16.0, 30.65, riverX(32.35) - 8.6, 32.35, 2.05),
  capsule(riverX(31.8) - 11.0, 31.8, riverX(32.7) - 7.8, 32.7, 1.70),
];
const segDist = (x, y, [ax, ay, bx, by]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
export const poolDist = (x, y) => { let d = Infinity; for (const P of POOLS) d = Math.min(d, segDist(x, y, P) - P[4]); return d; };
// Signed distance to the river's edge: positive on dry ground (the island included), negative in the stream.
export const riverDist = (x, y) => { const o = Math.abs(x - riverX(y)), ih = isleHalf(y); return Math.max(o - bankHalf(y), ih > 0 ? ih - o : -Infinity); };
// The same, with the island's backwaters as water too: what the banks, reeds and wet ground follow.
export const shoreDist = (x, y) => Math.min(riverDist(x, y), poolDist(x, y));
export const onIsland = (x, y) => Math.abs(x - riverX(y)) < isleHalf(y);

// ---------- the duel arena ----------
// A round, raised stone floor at the middle crossing. During a duel, only heroes fight there, one
// another alone (see Sim.duel). ISLE.len is its radius; its cells are map.isle === 1.
export const ISLE = { y: H / 2, len: 4.45, half: 4.45 };
ISLE.x = riverX(ISLE.y); ISLE.row = Math.floor(ISLE.y);
export const inArena = (x, y) => Math.hypot(x - ISLE.x, y - ISLE.y) < ISLE.len;
// The spectator banks: a grassy terrace for each army either side of the arena, on the island, far enough apart that
// the two crowds never come to blows across the floor.
const standOffset = 8.5;
export const DUEL_STANDS = [-1, 1].map(side => ({ x: ISLE.x + side * standOffset, y: ISLE.y + side * 4.2, radius: 3 }));
export const standEdge = (x,y) => Math.min(Math.hypot(x-DUEL_STANDS[0].x,y-DUEL_STANDS[0].y),Math.hypot(x-DUEL_STANDS[1].x,y-DUEL_STANDS[1].y))-DUEL_STANDS[0].radius;

// ---------- the roads ----------
const west = x => REAR + x, east = x => W - west(x);
const spin = pts => pts.map(([x, y]) => [W - x, H - y]);
// Good's view of the lanes, west to east. Near each town the roads keep the courses the town rules were tuned on; out
// in the valley the high road climbs toward the mountains and the low road toward the shore, and each crosses the river
// level, on its own bridge.
export const YT = 17.5; // the high road's crossing; the low road crosses at H - YT
const mouth = [west(20.5), H / 2], eastMouth = [W - mouth[0], mouth[1]];
const crossW = riverX(YT) - bankHalf(YT) - 3, crossE = riverX(YT) + bankHalf(YT) + 3;
const top = [mouth, [west(27), TY + 5.5], [west(33), TY + 5.9], [west(40), TY + 0.4], [west(48), 21], [crossW, YT], [crossE, YT], [east(48), 21.4], [east(40), TY + 0.9], [east(33), TY + 6.08], [east(27), TY + 6.5], eastMouth];
const midY=H/2, islandLip=isleHalf(midY)-1.25;
const middle = [mouth,[west(29),midY],[west(41),midY-1.2],[west(49),midY],
 [MID-islandLip,midY],[MID,midY],[MID+islandLip,midY],
 [east(49),midY],[east(41),midY+1.2],[east(29),midY],eastMouth];
export const LANES = [top, middle, spin(top).reverse()];
// The bridges, west to east, north to south: [x, y, span, lane]. span: the open water the deck must cross.
const midIn = isleHalf(H / 2), midOut = bankHalf(H / 2);
export const BRIDGES = [
  [riverX(YT), YT, 2 * bankHalf(YT), 0],
  [riverX(H / 2) - (midIn + midOut) / 2, H / 2, midOut - midIn, 1],
  [riverX(H / 2) + (midIn + midOut) / 2, H / 2, midOut - midIn, 1],
  [riverX(H - YT), H - YT, 2 * bankHalf(H - YT), 2],
];
// The low road's bridge fell long ago and is never rebuilt. BRIDGES keeps its entry and its index, so code that draws
// or measures by it still works. Its deck is rubble in the stream (map.ruin 1), its bank ends are dead-end overlooks
// (map.ruin 2), and no wave marches a lane through it. The high and middle crossings stand as before.
export const RUINED = new Set([3]);
export const bridgeOpen = k => !RUINED.has(k);
export const LANE_OPEN = LANES.map((_, l) => BRIDGES.every((b, k) => b[3] !== l || bridgeOpen(k)));
export const OPEN_LANES = LANE_OPEN.flatMap((open, l) => open ? [l] : []);
export const routeLane = l => LANE_OPEN[l] ? l : 1;
const RUIN_ZONE = { x: 3, y: 4 }; // past each end of the fallen span, and either side of its row
export const ruinZone = (x, y) => { for (const k of RUINED) { const [bx, by, span] = BRIDGES[k]; if (Math.abs(y - by) < RUIN_ZONE.y && Math.abs(x - bx) < span / 2 + RUIN_ZONE.x) return true; } return false; };

// How many of each building a town may ever raise. Where they stand is decided per match by makeLayout.
// Keep the former compact mill's civic planning reservation while building the initial town graph.
// It becomes a free street-front infill parcel once the actual mill is sited in the countryside.
// This preserves established seeded hall lots instead of shifting the whole town for one rural workshop.
const civicSpec=type=>type==='mill'?{...BUILDINGS.mill,w:2,h:2}:BUILDINGS[type];
const SLOTS = { keep: 1, barracks: 1, stable: 1, temple: 1, pikehall: 1, range: 1, academy: 1, mill: 1, forge: 1, armory: 1, guild: 1, tavern: 1, lodge: 1, musichall: 1, bakery: 1, orchard: 1, market: 1, fishery: 1, farm: 8, forestry:1, tower: 6, dock:1, shipyard:1, navy:1 };
export const PLOTS = Object.fromEntries(Object.entries(SLOTS).map(([t, n]) => [t, Array.from({ length: n }, (_, i) => i)]));
// Neutral camps stand in the wild forest between each town and the river; Evil's are Good's turned half a circle.
export const CAMPS = [{ x: west(42), y: TY + 11.5, type: 'bandit' }, { x: west(42), y: TY + 24.5, type: 'troll' }];
CAMPS.push(...CAMPS.map(c => ({ x: W - c.x, y: H - c.y, type: c.type })));
const southernCampY=H-YT-3;
for(const side of [-1,1])CAMPS.push({x:riverX(southernCampY)+side*14,y:southernCampY,type:'bandit',southern:true});
// A second, stronger pair of camps lies in the woodland above each low road, between its town and the
// bandits watching the fallen crossing. Their centers sit off the marching lane and away from the sea.
const lowTrollY=H-YT-10;
for(const side of [-1,1])CAMPS.push({x:side<0?west(46.5):east(46.5),y:lowTrollY,type:'troll',southern:true});

export function distToLane(x, y) {
  let best = 1e9;
  for (const l of LANES) for (let i = 0; i < l.length - 1; i++) {
    const [ax, ay] = l[i], [bx, by] = l[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

// ---------- mountains and shore ----------
// The valley's own lie of the land, per match: where the northern range begins (ridge), how high it stands, and where
// the sandy shore and the sea lie in the south. Mirrored east to west. Works for any x and z, on the map or past it,
// so the view can carry the mountains and the sea on out of sight. flats: [x, z, r] notches levelled for the mines.
const highRoad = top.slice(0, 6); // Good's half of the high road, west to east, rising
function highRoadY(x) {
  for (let i = 0; i < highRoad.length - 1; i++) {
    const [ax, ay] = highRoad[i], [bx, by] = highRoad[i + 1];
    if (x >= Math.min(ax, bx) && x <= Math.max(ax, bx) && bx !== ax) return ay + (by - ay) * (x - ax) / (bx - ax);
  }
  return x < highRoad[0][0] ? Infinity : YT;
}
export function makeTerrain(seed) {
  const r = rng(seed * 6007 + 19), p = Array.from({ length: 10 }, () => r() * 6.283), sh = 0.6 + r() * 0.8;
  const ridge = x => {
    const X = x < MID ? x : W - x;
    // The upper range sweeps down toward each outer flank, then retreats from the broad meadow behind
    // the town. Low-frequency spurs and valleys replace the former horizontal cliff edge.
    let foot = TY - 3.9 + 2.2*Math.sin(X*.115+p[0]) + 1.25*Math.sin(X*.31+p[1]);
    const corner=12.8*Math.exp(-(((X+2.1)/11.5)**2)); // curved outer shoulder
    foot+=corner;
    if (X > west(30)) foot = Math.min(foot, highRoadY(X) - 5); // following the high road at a safe distance
    foot = Math.min(foot, YT - 5.5 + Math.max(0, MID - 10 - X) * 0.35); // drawn back where the river leaves its gorge
    return foot + 1.15 * Math.sin((X - REAR) * 0.43 + p[0]) + 0.48 * Math.sin((X - REAR) * 1.13 + p[1]) - 0.55;
  };
  // The shoreline: an irregular sweep of beach, drawn in round the river's mouth into a small bay.
  const shoreY = x => {
    const X = Math.abs(x - MID),edge=Math.min(x,W-x);
    // The outer mountain toes continue into rounded rocky capes. The central sandy and swampy beaches,
    // ports and river delta keep their original coastline.
    const cape=7.2*(1-smooth(0,12.5,edge))*(.85+.15*Math.cos(edge*.45+p[4]))+
      1.7*Math.exp(-(((edge-5.8)/3.4)**2));
    return H - 8.2 + cape + 1.5 * Math.sin(X * 0.083 + p[2]) + 0.9 * Math.sin(X * 0.21 + p[3]) + 0.35 * Math.sin(X * 0.67 + p[4])
      - 4.2 * Math.exp(-(((x - riverX(H - 6)) / (9 + sh * 3)) ** 2));
  };
  const beachW = x => 3.4 + 1.6 * (0.5 + 0.5 * Math.sin(Math.abs(x - MID) * 0.17 + p[5]));
  const T = { seed, ridge, shoreY, beachW, flats: [], p, seaStacks:[] };
  // Clusters of exposed bedrock just offshore the outer capes; these are height-field islands, not floating props.
  // Small seeded offsets produce a natural family of irregular sea stacks, with navigable ocean between them.
  for(const s of [0,1])for(let k=0;k<4;k++){
    const edge=[1.8,5.1,8.4,11.0][k]+(r()-.5)*1.1,x=s?W-edge:edge;
    const z=shoreY(x)+[6.1,4.4,7.3,3.15][k]+(r()-.5)*1.0;
    T.seaStacks.push({x,z,rx:[2.25,1.7,1.65,1.15][k]*(.86+r()*.3),rz:[2.8,2,1.6,1.35][k]*(.83+r()*.33),h:Math.max([5.2,4.2,3.7,2.7][k]*(.91+r()*.25),Math.min(2.4,.35+(z-shoreY(x))*.45)+1.45),phase:r()*6.28});
  }
  const stackRadius=(S,x,z)=>{
    const u=(x-S.x)/S.rx,v=(z-S.z)/S.rz,a=Math.atan2(v,u);
    return Math.hypot(u,v)*(1+.13*Math.sin(a*3+S.phase)+.085*Math.cos(a*5-S.phase)+.055*Math.sin(z*2.2-x*1.3+S.phase));
  };
  T.coastalRelief=(x,z)=>{
    const edge=Math.min(x,W-x),shore=shoreY(x);
    if(edge>18||z<H-29)return 0;
    // Broad shoulders meet the sea gradually, and the drowned outer headland breaks into detached rocky stacks.
    const shape=(1-smooth(1.0,10.6,edge+.72*Math.sin(z*.44+p[6])))*smooth(H-28,H-13,z)*(1-smooth(shore-.8,shore+2.4,z));
    let h=3.7*shape*(.82+.18*Math.sin(x*.71+z*.41+p[7]));
    for(const S of T.seaStacks){
      if(Math.abs(x-S.x)>S.rx*1.25||Math.abs(z-S.z)>S.rz*1.25)continue;
      const d=stackRadius(S,x,z);
      if(d<1.22){
        const stratum=.94+.08*Math.sin(x*2.4+z*.82+S.phase)+.06*Math.sin(x*.9-z*2.7+S.phase);
        h=Math.max(h,S.h*(1-smooth(.16,1.13,d))*stratum);
      }
    }
    return Math.max(0,h);
  };
  T.seaStackEdge=(x,z)=>{
    if(Math.min(x,W-x)>18||z<H-12)return Infinity;
    let d=Infinity;for(const S of T.seaStacks){
      if(Math.abs(x-S.x)>S.rx*2.5||Math.abs(z-S.z)>S.rz*2.5)continue;
      d=Math.min(d,Math.abs(stackRadius(S,x,z)-.71)*Math.min(S.rx,S.rz));
    }return d;
  };
  T.flank = (x,z) => {
    const edge=Math.min(x,W-x),foot=shoreY(x)-1.8,north=1-smooth(TY-8,H-9,z);
    // Broad curling buttresses near the back corners gradually become lower knolls and then dunes near
    // the southern coast. Deep, scalloped coves open the rear meadow rather than a straight side wall.
    const arc=9.6*(1-smooth(1,TY+22,z))+2.3*(1-smooth(TY+12,H-10,z))
      +6.5*Math.exp(-(((z-(TY+22))/12.8)**2))
      +9.4*Math.exp(-(((z-(TY+20))/19.0)**2)); // rounded inward foothills beneath the northern crest; fade before coast
    const lobes=(1.65*Math.sin(z*.16+p[2])+1.1*Math.sin(z*.38+p[3])+.48*Math.sin(z*.91+p[4]))*(1-smooth(38,H-9,z));
    const outer=Math.max(.1,arc+lobes+.9)*smooth(0,13,foot-z);
    const depth=outer-edge;
    const coast=T.coastalRelief(x,z);
    if(depth<=0||z>=foot)return coast;
    // The convex toe extends over the landscape edge and rolls into the rear clearing at a gentle foot.
    const shoulder=smooth(0,1.65,depth),h=Math.min(17,Math.pow(depth,.86)*1.62);
    const grain=1+.095*Math.sin(x*.89+z*.41+p[6])+.075*Math.sin(z*.86-x*.31+p[7]);
    return Math.max(coast,h*shoulder*grain*(.17+.83*north)*smooth(0,5,foot-z));
  };
  T.mountain = (x, z) => { // height of the range above the valley floor (0 off the mountains)
    const depth = ridge(x) - z;
    if (depth <= 0) { let h=T.flank(x,z); for(const [fx,fz,fr] of T.flats) h*=smooth(fr,fr+1.6,Math.hypot(x-fx,z-fz)); return h; }
    let h = Math.min(14, 1.3 * depth ** 0.9) + (Math.sin(x * 0.37 + z * 0.21 + p[6]) + 0.6 * Math.sin(x * 0.91 - z * 0.67 + p[7])) * Math.min(1, depth / 3) * 1.15
      + 6 * smooth(8, 30, depth) * (0.5 + 0.5 * Math.sin(x * 0.083 + p[8]) * Math.sin(z * 0.097 + p[9])); // far peaks and saddles

    h *= smooth(0.3, 5, riverDist(x, z)); // the river's gorge
    h=Math.max(0,h,T.flank(x,z));
    for (const [fx, fz, fr] of T.flats) h *= smooth(fr, fr + 1.6, Math.hypot(x - fx, z - fz));
    return h;
  };
  // Render-only bedrock erosion. The underlying logical mountain remains unchanged: mine openings,
  // roads, harbours and settlement footprints are untouched. Ribs descend the northern face and
  // turn toward the coast along the outer flank; their unequal spacing avoids a uniform corrugation.
  T.erosionRelief = (x,z,h=T.mountain(x,z)) => {
    if(h<=1.45)return 0;
    const edge=Math.min(x,W-x),northDepth=ridge(x)-z,flank=T.flank(x,z);
    const side=smooth(.25,2.5,flank-Math.max(0,northDepth)*1.15);
    const across=x*(1-side)+z*side,down=z*(1-side)+edge*side;
    const warped=across+.72*Math.sin(down*.28+p[3])+.28*Math.sin(down*.65+p[7]);
    const fold=Math.sin(warped*1.25+.42*Math.sin(warped*.37+p[4])+p[8]);
    const gullies=Math.pow(.5+.5*Math.sin(warped*2.1+Math.sin(down*.35+p[6])*.66),3);
    const strata=Math.sin(down*1.65+warped*.28+.55*Math.sin(warped*.74+p[2]));
    const lithology=.67+.33*Math.sin(across*.20+down*.12+p[9])**2;
    const inland=smooth(2.0,5.0,shoreY(x)-z)*smooth(2.1,5.1,riverDist(x,z));
    const envelope=smooth(1.45,3.1,h)*(1-.36*smooth(10,17,h))*inland*lithology;
    return envelope*(.40*fold-.38*gullies+.12*strata);
  };
  T.rockSea=(x,z)=>z>shoreY(x)&&(T.coastalRelief(x,z)>T.seaDepth(x,z)-.05||
    // A navigation cell is also blocked if it contains the emerged stack's summit, even if its centre
    // lies just below the water. Ships must not clip the edge of a narrow rock.
    T.seaStacks.some(S=>Math.abs(S.x-x)<.51&&Math.abs(S.z-z)<.51));
  T.sea = (x, z) => z > shoreY(x)&&!T.rockSea(x,z);
  // The exposed cape is a continuous rock face right to the water, not a mountain with an artificial
  // grassy collar. Its curved landward limit merges into the unaffected central beach or swamp.
  T.rockCapeStrength=(x,z)=>{
    const edge=Math.min(x,W-x),shore=shoreY(x);
    if(edge>15||z<H-31)return 0;
    if(z>shore&&T.rockSea(x,z))return 1;
    const limit=9.25+.85*Math.sin(z*.23+p[3])+.42*Math.sin(z*.58+p[6]);
    const exposed=(1-smooth(limit-.85,limit+1.45,edge))*smooth(H-31,H-19,z)*(1-smooth(shore+1.9,shore+3.7,z));
    return Math.max(exposed,smooth(.25,1.25,T.coastalRelief(x,z)));
  };
  T.beach = (x, z) => z > shoreY(x) - beachW(x);
  T.seaDepth = (x, z) => { const s = z - shoreY(x); return s < -1.2 ? 0 : s < 0 ? 0.35 * smooth(-1.2, 0, s) : Math.min(2.4, 0.35 + s * 0.45); };
  return T;
}

// The town clearing: an uneven oval of open ground, different every match and for each town. Drawn in the town's own
// band frame (rows 0 .. TH - 1, Good's orientation); Evil's clearing is drawn there too, from its own dice, and turned.
const sideSeed = (seed, s) => s ? seed * 7 + 30011 : seed;
function townShape(seed) {
  const r = rng(seed * 2671 + 5), p1 = r() * 6.283, p2 = r() * 6.283, p3 = r() * 6.283, cy = TH / 2 + (r() - 0.5) * 2, ry = 18.8 + r() * 1.0;
  return (x, y) => {
    // Let the outermost meadow taper gently into the surrounding woods.
    if (x < 0) x *= 0.6;
    const dx = Math.abs(x - 11) / 20, dy = Math.abs(y - cy) / ry, a = Math.atan2(y - cy, x - 10), k = 1 + 0.07 * Math.sin(a * 3 + p1) + 0.05 * Math.sin(a * 5 + p2) + 0.035 * Math.sin(a * 9 + p3);
    return x < townWidth + 0.5 && dx * dx * dx + dy * dy * dy < k * k * k; // squarer than an oval: the corners are farmland
  };
}

// Where one match's towns stand. Each town is laid out on its own: its own clearing, keep, halls and farms and copses
// from its own dice, so the two are never copies. Fairness comes from the rules every site must meet, the same for
// both, including the same two acceptable gold-run distances.
// Every site lies inside its clearing with a street around it and room before its door, off the roads and the
// forecourt, and every door can be walked to with the whole town built.
function makeTownLayout(seed) {
  const out = [], inBand = (x, y) => x >= 0 && y >= 0 && x < W && y < TH;
  for (const s of [0, 1]) {
    const town = townShape(sideSeed(seed, s)), G = new Uint8Array(W * TH), LD = new Float32Array(W * TH); // open ground and distance to a road, in the band frame
    for (let y = 0; y < TH; y++) for (let x = 0; x < townWidth + 3; x++) { const d = LD[idx(x, y)] = distToLane(west(x) + 0.5, y + 0.5 + TY); G[idx(x, y)] = d < 2.1 || town(x + 0.5, y + 0.5) ? 1 : 0; }
    const ground = (x, y) => inBand(x, y) && G[idx(x, y)] === 1;
    let layout;
    for (let attempt = 0; attempt < 256 && !layout; attempt++) {
      const dice = rng(sideSeed(seed, s) * 4513 + 71 + attempt * 977);
      layout = tryLayout(dice, ground, LD, !s, s ? out[0].column : null);
    }
    if (!layout) throw new Error('no town layout for seed ' + seed + ' side ' + s);
    // From the band onto the map, still in Good's orientation.
    // Open the old forest margin behind the keep onto the rear meadow.
    // The former rear margin is no longer a town boundary. Remove its straight tree wall on both sides;
    // new countryside is planted from the same organic rear forest field, with scattered copses farther out.
    layout.groves = layout.groves.filter(i => i % W > 3);
    const toMapCell = i => i + TY * W + REAR;
    for (const t in layout.plots) layout.plots[t] = layout.plots[t].map(([x, y]) => [west(x), y + TY]);
    layout.mine = [west(layout.mine[0]), layout.mine[1] + TY]; layout.axis += TY; layout.face += REAR;
    layout.groves = layout.groves.map(toMapCell); layout.streets = layout.streets.map(toMapCell);
    out.push(layout);
  }
  const [A, B] = out, turn = ([x, y], w, h) => [W - x - w, H - y - h], dim = t => civicSpec(t);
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
// One town in its band frame (TH rows, Good's orientation). south: its doors open toward +y here (Good); Evil's town
// is drawn with doors toward -y, which is south again once it is turned onto its own bank.
function tryLayout(r, ground, LD, south, otherColumn) {
  const H = TH, inside = (x, y) => x >= 0 && y >= 0 && x < W && y < TH; // the band, not the map
  const occ = new Uint8Array(W * H), sites = [], plots = {}; // occ: 1 building, 2 forecourt, 3 copse, 4 doorstep, 5 paved street
  const dim = type => civicSpec(type) || { w: 2, h: 2 };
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
    for (const c of CAMPS) if (Math.hypot(c.x - west(x) - w / 2, c.y - TY - y - h / 2) < 5) return false;
    return true;
  };
  // Best-scoring usable footprint; the dice in the score are what make each town different. The score is given the
  // footprint's middle, then its corner, for the scores that look at its doorstep.
  const rural = (type, score, gap = 2) => {
    const d = dim(type);
    for (let g = gap; g >= 1; g--) {
      let best = null, bs = -1e9;
      for (let y = 1; y < H - d.h; y++) for (let x = 1; x + d.w <= townWidth; x++) if (fits(x, y, d.w, d.h, g, 2)) {
        if (offCourt(x + d.w/2, y + d.h/2) < 2.8 || edge(x + d.w/2, y + d.h/2) > 6) continue;
        const v = score(x + d.w / 2, y + d.h / 2) + r() * 3; if (v > bs) { bs = v; best = [x, y]; }
      }
      if (best) return put(type, best[0], best[1]);
    }
    return null;
  };
  const near = (x, y, px, py, lo, hi) => { const d = Math.hypot(x - px, y - py); return d < lo ? d - lo : d > hi ? hi - d : 0; }; // 0 inside the band, falling off outside
  // Steps (4-way) from the cells `from` picks, over the cells `pass` allows, within the town's own width.
  const X = townWidth + 3, steps = (from, pass) => {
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
  // A symmetric formal garden ring is reserved around all four keep gates, leaving the radial paths open for movement.
  for(let y=ky-3;y<ky+6;y++)for(let x=kx-3;x<kx+6;x++){
    if(inside(x,y)&&Math.hypot(x+.5-kcx,y+.5-axis)<GARDEN.radius+.4&&!occ[idx(x,y)])occ[idx(x,y)]=2;
  }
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
      for (let x = avenue+dx; x >= column && x < townWidth; x += dx) {
        if (!pave(x,frontage)) break;
      }
    }
    for (let x = column; x < townWidth; x += 4) lots.push({x,row: !south && x < avenue ? row+1 : row});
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
        if (sx >= 1 && sx+w <= townWidth && frontageClear(sx) && fits(sx,y,w,h,1,lane)) return put(type,sx,y);
      }
      if ((!south && !frontageClear(x)) || x+w > townWidth || !paving.has(idx(x+(w>>1),row))) continue;
      if (fits(x,y,w,h,1,lane)) return put(type,x,y);
    }
    return null;
  }
  const forward = [...lots].sort((a,b) => b.x-a.x || Math.abs(a.row-axis)-Math.abs(b.row-axis));
  plots.tower = [];
  for (let i=0; i<SLOTS.tower; i++) {
    const candidates = forward.filter(p => (i ? p.x <= plots.tower[i-1].x : p.x >= townWidth - 5) &&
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
  // The hunting lodge keeps to the countryside: at the forest edge, well out from the keep and its forecourt.
  const lodge = rural('lodge',(x,y) => -edge(x,y)*3 + Math.min(0,offCourt(x,y)-4) + 0.5*Math.min(0, Math.hypot(x-kcx,y-axis)-10),1);
  if (!lodge) return null;
  plots.lodge = [lodge];
  // Farmland lies out where the clearing meets the forest, at the back and low side of the town, in fields that keep
  // together and off the forecourt; the first farm, standing from the start, is the forest-edge field nearest the keep.
  const farms = []; plots.farm = farms;
  for (let i = 0; i < SLOTS.farm; i++) {
    const s = rural('farm', (x, y) => i
      ? -edge(x, y) * 5 - x * 0.25 + below(y) * 2 + (farms.some(f => Math.hypot(f.x + 1 - x, f.y + 1 - y) < 5.5) ? 1.5 : 0) + 6*Math.min(0, offCourt(x, y) - 4) + 2*Math.min(0, Math.hypot(x - kcx, y - axis) - 6)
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
  for (let y = 0; y < H; y++) for (let x = 0; x < townWidth; x++) {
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
  for (let y = 0; y < H; y++) for (let x = 0; x < townWidth; x++) if (open(x, y) && dist[idx(x, y)] < 0) return null;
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
  const r = rng(seed * 7919 + 13), terrain = makeTerrain(seed);
  const cells = new Uint8Array(W * H), bridge = new Uint8Array(W * H), ruin = new Uint8Array(W * H), isle = new Uint8Array(W * H), island = new Uint8Array(W * H), lane = new Float32Array(W * H), dice = new Float32Array(W * H);
  const towns = [townShape(sideSeed(seed, 0)), townShape(sideSeed(seed, 1))], layout = makeTownLayout(seed), groves = new Set(layout.groves);
  const rearDice = rng(seed * 7919 + 14); // keep the established valley forest on its own stream
  const band = y => y >= TY && y < TY + TH;
  // River, island, roads and wild forest are turned half a circle onto Evil's bank; the town clearings and copses are
  // each their own; the mountains and the shore are the valley's.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), j = idx(W - 1 - x, H - 1 - y), cx = x + 0.5, cy = y + 0.5, d = distToLane(cx, cy);
    const [kx, ky] = j < i ? [W - cx, H - cy] : [cx, cy];
    const forestDice = x < REAR || x >= W - REAR ? rearDice : r;
    dice[i] = j < i ? dice[j] : forestDice(); // the forest's dice, shared by both banks
    lane[i] = d;
    if(terrain.rockSea(cx,cy)){cells[i]=ROCK;continue;} // emerged non-navigable sea stacks
    if (terrain.sea(cx, cy)) { cells[i] = WATER; continue; } // the open sea
    if(terrain.rockCapeStrength(cx,cy)>.55){cells[i]=ROCK;continue;} // bare headland all the way to the waves
    if (riverDist(cx, cy) < 0) { if (d < 1.5 && !ruinZone(cx, cy)) bridge[i] = 1; else { cells[i] = WATER; if (d < 1.5) ruin[i] = 1; } continue; } // the stream; the decks over it, except the fallen low bridge's rubble
    if (onIsland(cx, cy) && Math.abs(cx - riverX(cy)) < bankHalf(cy)) {
      island[i] = 1;
      if (poolDist(cx, cy) < 0) cells[i] = WATER; // the island's backwaters
      else if (inArena(cx, cy)) isle[i] = 1; // the duel floor
      else if (d>4.5 && standEdge(cx,cy)>1.8 && Math.hypot(cx-ISLE.x,cy-ISLE.y)>ISLE.len+1.7 &&
               shoreDist(cx,cy)>1.35 && (shoreDist(cx,cy)<3.6||Math.abs(cy-H/2)>10) &&
               dice[i]<(.33+.18*(Math.abs(cy-H/2)>10))*(.58+.42*Math.sin(cx*.59+cy*.42)**2)) cells[i]=TREE; // seeded riparian copses, outside all assembly areas
      continue;
    }
    if (cy < terrain.ridge(cx)||terrain.flank(cx,cy)>.7) { cells[i] = ROCK; continue; } // north and outer mountain flanks
    if (terrain.beach(cx, cy)) continue; // open sand down to the sea
    // Wide, naturally bowed rear meadows follow each castle's rear gate toward the distant mountain toes.
    // The original central valley and towns retain their frame, while rear farms and workshops gain actual ground.
    const rearSide=x<MID?0:1,rearCell=rearSide?W-1-x:x;
    if(rearCell>=5&&rearCell<REAR){
      const dy=Math.abs(cy-layout.court[rearSide].axis),bulge=4.25+7.4*smooth(6,REAR-2,rearCell);
      const edge=bulge+.72*Math.sin(rearCell*.44+seed*.071+rearSide*.8);
      if(dy<Math.max(4.25,edge))continue;
    }
    if (groves.has(i)) { cells[i] = TREE; continue; }
    if (d < 2.1 || (band(y) && (towns[0](cx - REAR, cy - TY) || towns[1](W - cx - REAR, H - cy - TY)))) continue;
    if (riverDist(cx, cy) < 1.8) continue; // a towpath along each outer bank
    const glade = Math.sin((kx - REAR) * 0.55 + seed) + Math.cos(ky * 0.6 - seed * 2) > 1.35;
    if (dice[i] < (glade ? 0.12 : 0.9)) cells[i] = TREE;
  }
  const clear = (x0, y0, w, h) => { for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (inside(x, y) && cells[idx(x, y)] === TREE) cells[idx(x, y)] = OPEN; };
  // Buildings stand inside the town clearing, so no plot cuts its own hole in the forest. Only the mine, always there, clears its edge.
  for (const [mx, my] of layout.mine) clear(mx, my, 2, 2);
  for(const plots of layout.plots){const [kx,ky]=plots.keep[0];clear(kx-3,ky-3,9,9);}
  for (const C of layout.court) { const lo = Math.floor(C.axis - COURT.half) + 1, hi = Math.floor(C.axis + COURT.half) - 1, d = Math.ceil(COURT.depth); clear(C.dir > 0 ? C.face : C.face - d, lo, d, hi - lo + 1); } // the forecourt, where it runs past the clearing
  for (const c of CAMPS) clear(Math.floor(c.x) - 1, Math.floor(c.y) - 1, 3, 3);
  // A trail from each camp to the middle road, so no camp is sealed in by forest.
  for (const c of CAMPS) {
    if(c.southern)continue; // their actual trails are carved toward the low road after the ruined crossing is marked
    const destination=H>>1;
    for(let y=Math.min(c.y|0,destination);y<=Math.max(c.y|0,destination);y++)clear(c.x|0,y,1,1);
  }
  // A small ruined watchpost at the north/south forest seam. A stable seeded search keeps its smoke out of the
  // arena, spectator stands and road; render-only debris, compact footprint, reachable approaches.
  let sanctuaryRuin=null,best=Infinity;
  for(let y=Math.floor(midY-14);y<Math.floor(midY-8);y++)for(let x=Math.floor(MID-7);x<Math.ceil(MID+7);x++){
    const cx=x+.5,cy=y+.5,i=idx(x,y);
    if(!island[i]||cells[i]===WATER||distToLane(cx,cy)<2.6||shoreDist(cx,cy)<2.1||standEdge(cx,cy)<2||Math.hypot(cx-ISLE.x,cy-ISLE.y)<ISLE.len+3)continue;
    if([[-1,0],[1,0],[0,1],[0,-1]].some(([dx,dy])=>cells[idx(x+dx,y+dy)]===WATER))continue;
    const score=Math.abs(x+.5-riverX(cy))+.35*Math.abs(cy-(midY-11))+dice[i];
    if(score<best){best=score;sanctuaryRuin=[x,y];}
  }
  if(sanctuaryRuin){const [x,y]=sanctuaryRuin;layout.islandRuin={x:x+.5,y:y+.5};cells[idx(x,y)]=ROCK;
   for(const [dx,dy]of DIRS8)if(island[idx(x+dx,y+dy)]&&cells[idx(x+dx,y+dy)]===TREE)cells[idx(x+dx,y+dy)]=OPEN;
  }
  // A planted river island remains one walkable glade. Thin only the few trees that enclose an isolated
  // dry pocket beside a pond, using a deterministic minimum-cost path back to the middle road.
  const islandEdge=new Set();
  for(let i=0;i<island.length;i++)if(!island[i]||cells[i]===ROCK)islandEdge.add(i);
  for(let pass=0;pass<32;pass++){
    const seen=new Uint8Array(W*H),q=[];
    for(let i=0;i<island.length;i++)if(island[i]&&cells[i]===OPEN&&lane[i]<1.2){seen[i]=1;q.push(i);}
    for(let h=0;h<q.length;h++){
      const i=q[h],x=i%W,y=i/W|0;
      for(const [dx,dy] of DIRS8.slice(0,4)){const nx=x+dx,ny=y+dy,j=idx(nx,ny);
        if(inside(nx,ny)&&island[j]&&cells[j]===OPEN&&!seen[j]){seen[j]=1;q.push(j);}
      }
    }
    let closed=-1;for(let i=0;i<island.length;i++)if(island[i]&&cells[i]===OPEN&&!seen[i]){closed=i;break;}
    if(closed<0)break;
    if(!carve(cells,[closed],i=>seen[i]===1,islandEdge))throw new Error('Isolated island clearing, seed '+seed);
  }
  markRuin(layout, cells, bridge, lane, ruin);
  // All four southern camps connect to their own low road; use the actual dry trail instead of a vertical
  // rectangle, and never cross the ruined bridge or the central sanctuary.
  layout.campTrails=[];
  for(const c of CAMPS.filter(c=>c.southern)){
    const start=idx(Math.floor(c.x),Math.floor(c.y)),blocked=new Set(),track=new Set();
    for(let i=0;i<cells.length;i++)if(cells[i]===ROCK||ruin[i]||island[i]||(i%W<MID)!==(c.x<MID))blocked.add(i);
    if(cells[start]===WATER||cells[start]===ROCK||!carve(cells,[start],i=>!bridge[i]&&distToLane(i%W+.5,(i/W|0)+.5)<1.5&&laneDist(LANES[2],i%W+.5,(i/W|0)+.5)<1.5,blocked,track))throw new Error('Southern camp unreachable '+seed);
    layout.campTrails.push({x:c.x,y:c.y,type:c.type,cells:[...track]});
  }
  allocateResources(seed, layout, cells, lane, terrain);
  allocateHarbors(seed, layout, cells, lane, terrain);
  placeShoreRocks(seed, layout, cells, lane, terrain);
  placeTowers(seed, layout, cells, lane, terrain);
  planEvilGraph(seed,layout,cells,lane,terrain);
  placeForestry(seed,layout,cells,lane,terrain);
  placeFarmPastures(seed,layout,cells,lane,terrain);
  // The compact civic reservation is now free for street-front cottages; no civic mill remains.
  for(const plots of layout.plots)delete plots.mill;
  placeRuralMills(seed,layout,cells,lane,terrain);
  placeLandscapeBoulders(seed,layout,cells,lane,terrain,bridge,ruin,island);
  return { cells, bridge, ruin, isle, island, lane, seed, layout, terrain, openLanes: OPEN_LANES };
}

// Evil's settlement grows around fighting/market pits rather than a rectangular street grid.
// Build on a copy, reserve all real geography and fixed plots, then commit only a connected layout.
function planEvilGraph(seed,layout,cells,lane,terrain) {
  const s=1, plots=layout.plots[s], keep=plots.keep[0], C=layout.court[s], kc=[keep[0]+1.5,keep[1]+1.5];
  const moving=new Set(['barracks','range','stable','tavern','pikehall','mill','bakery','orchard','temple','academy','forge','armory','guild','market','musichall']);
  const minX=W-TOWN.edge-1,maxX=W-REAR+9,minY=TY,maxY=TY+TH-1;
  const world=(x,y)=>x>=minX&&x<=maxX&&y>=minY&&y<=maxY&&inside(x,y);
  const copy=new Uint8Array(cells), occupied=new Set(), reserve=new Set(), roads=new Set(), floorCells=new Set(), pits=[], edges=[], next={...plots}, rng0=rng(seed*8563+19);
  const mark=(x,y,w,h,set,gap=0)=>{for(let dy=-gap;dy<h+gap;dy++)for(let dx=-gap;dx<w+gap;dx++)if(inside(x+dx,y+dy))set.add(idx(x+dx,y+dy));};
  for(const [t,a] of Object.entries(plots))if(!moving.has(t))for(const [x,y]of a){const b=civicSpec(t);mark(x,y,b.w,b.h,occupied);mark(x,y,b.w,b.h,reserve,1);}
  for(const m of [layout.mine[s],layout.gemMine[s],layout.stoneMine[s]])mark(m[0],m[1],2,2,reserve,2);
  for(const i of layout.mineTracks[s])reserve.add(i);
  const portTrack=new Set([...layout.harbor[s].track,...layout.harbor[s].boardwalk]);for(const i of portTrack)reserve.add(i);
  for(const i of reserveCells(C))reserve.add(i);
  const radial=(x,y)=>{const dx=Math.abs(x+.5-kc[0]),dy=Math.abs(y+.5-kc[1]);return Math.min(dx,dy)<.72&&!(x+.5>kc[0]&&dy<.72);};
  for(let y=keep[1]-4;y<=keep[1]+6;y++)for(let x=keep[0]-4;x<=keep[0]+6;x++)if(Math.hypot(x+.5-kc[0],y+.5-kc[1])<GARDEN.radius+.55)reserve.add(idx(x,y));
  const canWalk=(x,y)=>world(x,y)&&copy[idx(x,y)]!==WATER&&copy[idx(x,y)]!==ROCK&&!occupied.has(idx(x,y))&&
    (Math.hypot(x+.5-kc[0],y+.5-kc[1])>=GARDEN.radius+.4||radial(x,y));
  const addRoad=i=>{roads.add(i);if(copy[i]===TREE)copy[i]=OPEN;};
  const ring=(node,w=.55)=>{const q=[];for(let y=Math.floor(node.y-node.r-w);y<=node.y+node.r+w;y++)for(let x=Math.floor(node.x-node.r-w);x<=node.x+node.r+w;x++){
    const d=Math.hypot(x+.5-node.x,y+.5-node.y),i=idx(x,y);if(d>=node.r-1.05&&d<=node.r+w&&canWalk(x,y))q.push(i);
  }return q;};
  const main={x:C.face-PIT.offset,y:C.axis,r:PIT.radius,main:true};pits.push(main);
  // Independent compact nodes beside the side gates, with seeded asymmetric locations.
  for(const sign of [-1,1]){
    let best=null,score=Infinity;
    for(let y=minY+3;y<=maxY-3;y++)for(let x=minX+4;x<=maxX-4;x++){
      const node={x:x+.5,y:y+.5,r:2.45},dy=node.y-kc[1];if(dy*sign<7.7||dy*sign>15.8||Math.abs(node.x-kc[0])>10)continue;
      if(pits.some(p=>Math.hypot(p.x-node.x,p.y-node.y)<p.r+node.r+3))continue;
      let ok=true;for(let yy=y-3;yy<=y+3;yy++)for(let xx=x-3;xx<=x+3;xx++)
        if(Math.hypot(xx-x,yy-y)<3.15&&(!canWalk(xx,yy)||reserve.has(idx(xx,yy))||lane[idx(xx,yy)]<1.6))ok=false;
      if(!ok)continue;
      const v=Math.abs(node.x-kc[0]+(sign>0?2.8:5))*.52+Math.abs(dy*sign-11)*.42+rng0()*3;
      if(v<score){best=node;score=v;}
    }
    if(best)pits.push(best);
  }
  if(pits.length<2)return false;
  for(const p of pits)for(let y=Math.floor(p.y-p.r-1);y<=p.y+p.r+1;y++)for(let x=Math.floor(p.x-p.r-1);x<=p.x+p.r+1;x++){
    const d=Math.hypot(x+.5-p.x,y+.5-p.y);if(d<=p.r+.35){reserve.add(idx(x,y));floorCells.add(idx(x,y));if(copy[idx(x,y)]===TREE)copy[idx(x,y)]=OPEN;}
  }
  // Each path meanders between its source and the established graph, staying off footprints and water.
  const search=(start,target,seedPhase=0)=>{
    const q=[start],prev=new Map([[start,-1]]);let end=-1;
    for(let h=0;h<q.length;h++){
      const i=q[h];if(target(i)){end=i;break;}
      const x=i%W,y=i/W|0,rot=(Math.floor((Math.sin(x*.37+y*.68+seedPhase)+1)*2))%4;
      for(let n=0;n<4;n++){const [dx,dy]=DIRS8[(rot+n)%4],nx=x+dx,ny=y+dy,j=idx(nx,ny);
        if(!canWalk(nx,ny)||prev.has(j)||portTrack.has(j)||pits.some(p=>Math.hypot(nx+.5-p.x,ny+.5-p.y)<p.r-1.05)&&!roads.has(j))continue;prev.set(j,i);q.push(j);
      }
    }if(end<0)return null;
    const path=[];for(let i=end;i>=0;i=prev.get(i))path.push(i);
    return path.reverse();
  };
  for(const i of ring(main))addRoad(i);
  for(const i of C.approach)addRoad(i);
  const attach=(start,phase)=>{const path=search(start,i=>roads.has(i),phase);if(!path)return null;
    for(const i of path)addRoad(i);if(path.length>1)edges.push({cells:path});return path;
  };
  for(let n=1;n<pits.length;n++){
    const p=pits[n],r=ring(p),start=r.reduce((a,i)=>Math.hypot(i%W+.5-main.x,(i/W|0)+.5-main.y)<Math.hypot(a%W+.5-main.x,(a/W|0)+.5-main.y)?i:a,r[0]);
    if(!attach(start,n*5))return false;for(const i of r)addRoad(i);
  }
  // Three cardinal civic gates; the rear gate keeps its natural dirt track.
  const gatePaths=[];
  for(const [dx,dy]of [[-1,0],[0,-1],[0,1]]){
    const path=[];for(let d=2;d<=5;d++){const x=Math.floor(kc[0]+dx*d),y=Math.floor(kc[1]+dy*d);if(!canWalk(x,y))return false;path.push(idx(x,y));}
    const end=path[path.length-1],link=attach(end,dx+dy+9);
    if(!link)return false;
    for(const i of path)addRoad(i);gatePaths.push({dir:[dx,dy],cells:[...path,...link.slice(1)]});
  }
  const room=(x,y,b)=>{if(!world(x-1,y-1)||!world(x+b.w,y+b.h+1))return false;
    for(let dy=-1;dy<=b.h;dy++)for(let dx=-1;dx<=b.w;dx++){
      const i=idx(x+dx,y+dy);if(occupied.has(i)||copy[i]===WATER||copy[i]===ROCK)return false;
      if(dx>=0&&dx<b.w&&dy>=0&&dy<b.h&&(reserve.has(i)||roads.has(i)||lane[i]<1.9))return false;
    }
    for(let dy=0;dy<2;dy++){const i=idx(x+Math.floor(b.w/2),y+b.h+dy);if(!canWalk(x+Math.floor(b.w/2),y+b.h+dy)||reserve.has(i)&&!roads.has(i))return false;}
    return true;
  };
  // Streets branch to real doors. Cluster the big halls first, then the smaller huts/trades; the pig farms come
  // last on outer pit-side ground, not in the paved circles.
  for(const t of moving){
    const b=civicSpec(t),a=[];
    for(let n=0;n<plots[t].length;n++){
      let best=null,score=Infinity,siteR=rng(seed*1771+t.length*3751+n*17);
      for(let y=minY+1;y<maxY-b.h;y++)for(let x=minX+1;x<maxX-b.w;x++){
        if(!room(x,y,b))continue;
        const cx=x+b.w/2,cy=y+b.h/2,door=idx(x+Math.floor(b.w/2),y+b.h);
        let pd=Infinity;for(const p of pits)pd=Math.min(pd,Math.abs(Math.hypot(cx-p.x,cy-p.y)-(p.r+(t==='farm'?5:3.2))));
        let road=Infinity;for(const i of roads){const d=Math.abs(i%W-door%W)+Math.abs((i/W|0)-(door/W|0));if(d<road)road=d;}
        if(road>6)continue;
        const desired=t==='tavern'?Math.max(0,Math.hypot(cx-main.x,cy-main.y)-5)*1.6:0;
        const farms=t==='farm'?Math.max(0,7-Math.hypot(cx-kc[0],cy-kc[1]))*2:0;
        const v=pd*1.6+road*.9+siteR()*3.7+desired+farms;
        if(v<score){best=[x,y];score=v;}
      }
      if(!best)return false;
      const [x,y]=best;mark(x,y,b.w,b.h,occupied);mark(x,y,b.w,b.h,reserve);
      for(let dy=-1;dy<=b.h+1;dy++)for(let dx=-1;dx<=b.w;dx++){const i=idx(x+dx,y+dy);if(copy[i]===TREE)copy[i]=OPEN;}
      const door=idx(x+Math.floor(b.w/2),y+b.h),path=attach(door,n+t.length);if(!path)return false;a.push(best);
    }next[t]=a;
  }
  // All ring/footpath cells remain clear, including every pit centre. Old groves are removed only where the actual
  // settlement needed space; unused forest and the opposite faction are untouched.
  // Broaden the major inter-pit routes, retaining their ragged edges and keeping the small door alleys narrow.
  for(const e of edges.slice(0,pits.length-1))for(let k=1;k<e.cells.length-1;k++){
    const i=e.cells[k],a=e.cells[k-1],x=i%W,y=i/W|0,dx=(i%W)-(a%W),dy=(i/W|0)-(a/W|0);
    for(const sgn of [1,-1]){const nx=x+dy*sgn,ny=y-dx*sgn,j=idx(nx,ny);
      if(canWalk(nx,ny)&&!reserve.has(j)&&!occupied.has(j)&&Math.hypot(nx+.5-kc[0],ny+.5-kc[1])>GARDEN.radius+.6&&lane[j]>1.2){addRoad(j);break;}
    }
  }
  for(const i of roads)if(occupied.has(i)||copy[i]!==OPEN)return false;
  C.approach=pitApproach(C,[...roads]);
  for(const i of C.approach)addRoad(i);
  layout.plots[s]=next;cells.set(copy);
  const court=new Set(C.approach);layout.streets=[...layout.streets.filter(i=>i%W<MID),...roads].filter(i=>!court.has(i));
  layout.groves=layout.groves.filter(i=>copy[i]===TREE);
  layout.evilGraph={pits,edges,gatePaths,planned:[...roads],floorCells:[...floorCells],reserved:[...reserve]};
  return true;
}

// One forestry workshop per bank: a real 2x2 plot beside a live forest margin, connected by a dirt footpath
// before the settlement starts. Pick after naval, mining and graph lots are finalized, so none can overlap.
function placeForestry(seed,layout,cells,lane,terrain){
  layout.forestryTracks=[[],[]];
  for(const side of [0,1]){
    const r=rng(seed*8191+side*991+23),K=layout.plots[side].keep[0],kx=K[0]+1.5,ky=K[1]+1.5;
    const blocked=new Set(),reserved=new Set(layout.mineTracks[side]),street=new Set(layout.streets.filter(i=>(i%W<MID)===(side===0)));
    const mark=(x,y,w,h,rad,set)=>{for(let dy=-rad;dy<h+rad;dy++)for(let dx=-rad;dx<w+rad;dx++)if(inside(x+dx,y+dy))set.add(idx(x+dx,y+dy));};
    for(const [t,pts]of Object.entries(layout.plots[side]))for(const [x,y] of pts){
      const b=civicSpec(t);if(!b)continue;
      mark(x,y,b.w,b.h,0,blocked);mark(x,y,b.w,b.h,1,reserved);
      const d=b.door||[b.w/2,b.h+.5],north=d[1]<0;
      // Keep both centre columns of a wide building's complete apron free, not just its exact door cell.
      // Expanded rear meadows otherwise permit a late forestry plot to clip the neighbouring pike hall access.
      const cols=b.w%2?[Math.floor(d[0])]:[Math.floor(d[0])-1,Math.floor(d[0])];
      for(const col of cols)for(let k=0;k<TOWN.apron;k++)mark(x+Math.max(0,col),y+Math.floor(d[1])+(north?-k:k),1,1,0,reserved);
    }
    for(const m of [layout.mine[side],layout.gemMine[side],layout.stoneMine[side]]){mark(m[0],m[1],2,2,1,blocked);mark(m[0],m[1],2,2,2,reserved);}
    for(const i of reserveCells(layout.court[side]))reserved.add(i);
    for(const i of [...layout.harbor[side].track,...layout.harbor[side].boardwalk])reserved.add(i);
    for(const i of layout.evilGraph?.floorCells||[])reserved.add(i);
    for(const i of street)reserved.add(i);
    for(let i=0;i<cells.length;i++)if(cells[i]===ROCK||cells[i]===WATER||(i%W<MID)!==(side===0))blocked.add(i);
    const cand=[];
    for(let y=TY-1;y<TY+TH+5;y++)for(let x=2;x<W-3;x++){
      const cx=x+1,cy=y+1,d=Math.hypot(cx-kx,cy-ky),rear=side?W-cx:cx;
      if(rear>REAR+23||rear<5||d<6.5||d>25)continue;
      let ok=true;for(let dy=-1;dy<=3;dy++)for(let dx=-1;dx<=2;dx++){const i=idx(x+dx,y+dy);
        if(blocked.has(i)||(dx>=0&&dx<2&&dy>=0&&dy<3&&(reserved.has(i)||lane[i]<2.5)))ok=false;
      }
      if(!ok||terrain.mountain(cx,cy)>.18||terrain.beach(cx,cy)||riverDist(cx,cy)<4.5)continue;
      let forest=0;for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++)if(inside(x+dx,y+dy)&&Math.hypot(dx-.5,dy-.5)<5&&cells[idx(x+dx,y+dy)]===TREE)forest++;
      if(forest<7)continue;
      cand.push({x,y,v:Math.abs(d-12)*.9+Math.abs(forest-28)*.11+r()*3});
    }
    cand.sort((a,b)=>a.v-b.v);
    let chosen=null;
    for(const {x,y} of cand){
      const B=new Set(blocked);mark(x,y,2,2,0,B);
      const track=new Set(),trial=new Uint8Array(cells),door=idx(x+1,y+2);
      if(!carve(trial,[door],i=>street.has(i)||layout.mineTracks[side].includes(i)||lane[i]<1.6,B,track))continue;
      for(let dy=-1;dy<=3;dy++)for(let dx=-1;dx<=2;dx++){const i=idx(x+dx,y+dy);if(trial[i]===TREE)trial[i]=OPEN;}
      layout.plots[side].forestry=[[x,y]];layout.forestryTracks[side]=[...track];cells.set(trial);chosen=[x,y];break;
    }
    if(!chosen)throw new Error('No forestry plot seed '+seed+' side '+side);
  }
  layout.groves=layout.groves.filter(i=>cells[i]===TREE);
}

// Rural farms are assigned after the actual halls, mine entrances, ports and civic graph are known.
// Their grazing circles may meet at their fringes, but retain generous individual clearings of walkable grass and a genuinely
// connected doorstep. Existing woodland survives around irregular margins instead of being cut to squares.
function placeFarmPastures(seed,layout,cells,lane,terrain){
  layout.farmPastures=[[],[]];
  const footprint=new Set(),reserve=new Set(),pasture=new Set();
  const mark=(x,y,w,h,pad,set)=>{for(let dy=-pad;dy<h+pad;dy++)for(let dx=-pad;dx<w+pad;dx++)if(inside(x+dx,y+dy))set.add(idx(x+dx,y+dy));};
  const dirs=DIRS8.slice(0,4);
  for(const [s,p]of layout.plots.entries())for(const [t,points]of Object.entries(p))if(t!=='farm')for(const [x,y]of points){
    const b=civicSpec(t),d=b.door||[b.w/2,b.h+.5];
    mark(x,y,b.w,b.h,0,footprint);mark(x,y,b.w,b.h,1,reserve);
    const cols=b.w%2?[Math.floor(d[0])]:[Math.floor(d[0])-1,Math.floor(d[0])];
    for(const col of cols)for(let n=0;n<TOWN.apron;n++)mark(x+Math.max(0,col),Math.floor(y+d[1])+(d[1]<0?-n:n),1,1,0,reserve);
  }
  for(const p of [layout.mine,layout.gemMine,layout.stoneMine].flat()){
    mark(p[0],p[1],2,2,0,footprint);mark(p[0],p[1],2,2,2,reserve);
  }
  for(const i of [...layout.streets,...layout.court.flatMap(c=>[...reserveCells(c)]),...layout.mineTracks.flat(),...layout.forestryTracks.flat(),...layout.harbor.flatMap(h=>[...h.track,...h.boardwalk]),...layout.campTrails.flatMap(t=>t.cells),...(layout.evilGraph?.floorCells||[])])reserve.add(i);
  for(const c of CAMPS)mark(c.x|0,c.y|0,1,1,5,reserve);
  const eligible=new Uint8Array(W*H);
  for(let i=0;i<eligible.length;i++)if(!reserve.has(i)&&cells[i]!==WATER&&cells[i]!==ROCK&&lane[i]>=1.6&&terrain.mountain(i%W+.5,(i/W|0)+.5)<=.18)eligible[i]=1;
  const circle=[];for(let dy=-4;dy<=5;dy++)for(let dx=-4;dx<=5;dx++){const d=Math.hypot(dx-.5,dy-.5);if(d<=FARM_PASTURE.radius+.2)circle.push([dx,dy,d]);}
  const blocked=i=>footprint.has(i)||cells[i]!==OPEN;
  function region(start){
    const seen=new Uint8Array(W*H),q=[start];seen[start]=1;
    for(let n=0;n<q.length;n++){const i=q[n],x=i%W,y=i/W|0;for(const [dx,dy]of dirs){const nx=x+dx,ny=y+dy,j=idx(nx,ny);if(!inside(nx,ny)||seen[j]||blocked(j))continue;seen[j]=1;q.push(j);}}
    return seen;
  }
  for(const side of [0,1]){
    const r=rng(seed*23497+side*5101),K=layout.plots[side].keep[0],kx=K[0]+1.5,ky=K[1]+1.5,C=layout.court[side],
      root=idx(Math.floor(C.face+C.dir*.5),Math.floor(C.axis)),sites=[],pastures=[];
    let reaches=region(root);
    const candidates=[];
    for(let z=9;z<H-11;z++)for(let rear=5;rear<TOWN.edge-3;rear++){
      const x=side?W-rear-2:rear,cx=x+1,cy=z+1;
      if(Math.hypot(cx-kx,cy-ky)<GARDEN.radius+FARM_PASTURE.radius+.3||shoreDist(cx,cy)<3||terrain.beach(cx,cy)||terrain.mountain(cx,cy)>.15||lane[idx(x,z)]<2.6)continue;
      const foot=[idx(x,z),idx(x+1,z),idx(x,z+1),idx(x+1,z+1)];
      const cells0=[];let trees=0,usable=0,border=0,reaches0=0;
      let fail=false;
      for(const [dx,dy,d]of circle){
        const xx=x+dx,y=z+dy,i=idx(xx,y);
        if(!inside(xx,y)||!eligible[i]){
          if(d<2.4)fail=true;continue;
        }
        cells0.push(i);usable++;if(cells[i]===TREE)trees++;if(reaches[i])reaches0++;
        if(d>3)border++;
      }
      if(fail||usable<43||reaches0<3||border<15||foot.some(i=>reserve.has(i)||cells[i]===WATER||cells[i]===ROCK))continue;
      const dist=Math.hypot(cx-kx,cy-ky),edge=Math.abs(cy-ky),rearPref=(side?cx-kx:kx-cx),v=dist*.18-Math.min(19,edge)*.1-Math.max(0,rearPref)*.06+trees*.09+r()*3;
      candidates.push({x,y:z,cx,cy,foot,cells:cells0,v,dist});
    }
    // The opening farm remains a convenient walk from the keep; later pastures expand through the countryside.
    for(let n=0;n<SLOTS.farm;n++){
      let made=false;
      const sorted=candidates.filter(q=>sites.every(([x,y])=>Math.hypot(q.cx-x-1,q.cy-y-1)>=FARM_PASTURE.separation)&&q.cells.filter(i=>pasture.has(i)).length<=FARM_PASTURE.shared)
        .map(q=>({q,v:q.v+(n===0?Math.max(0,q.dist-10)*1.6:0)})).sort((a,b)=>a.v-b.v);
      for(const {q}of sorted){
        const old=q.cells.map(i=>cells[i]);for(const i of q.cells)if(cells[i]===TREE)cells[i]=OPEN;
        for(const i of q.foot)footprint.add(i);
        const now=region(root),door=idx(q.x+1,q.y+2);
        // Building on a candidate may not cut any previously connected street, mine/port entrance or clearing.
        let ok=!!now[door]&&q.cells.filter(i=>!footprint.has(i)&&now[i]).length>=39;
        if(ok)for(let i=0;i<now.length;i++)if(reaches[i]&&!now[i]&&!q.foot.includes(i)){ok=false;break;}
        if(!ok){q.cells.forEach((i,j)=>{cells[i]=old[j];});for(const i of q.foot)footprint.delete(i);continue;}
        sites.push([q.x,q.y]);pastures.push(q.cells);for(const i of q.cells)pasture.add(i);
        reaches=now;made=true;break;
      }
      if(!made)throw new Error('No rural farm pasture '+side+' '+n+' seed '+seed);
    }
    layout.plots[side].farm=sites;layout.farmPastures[side]=pastures;
  }
  layout.groves=layout.groves.filter(i=>cells[i]===TREE);
}

// After real independent pastures and all civic/harbour/mining sites are allocated, find a roomy
// rural mill with a true 3x2 footprint and a dirt approach. Its location is never in the civic lot pool.
function placeRuralMills(seed,layout,cells,lane,terrain){
  layout.millTracks=[[],[]];layout.farmCrops=[[],[]];
  const cropCells=new Set(),d=BUILDINGS.mill,blocked=new Set(),reserved=new Set(),streets=new Set(layout.streets);
  const mark=(x,y,w,h,pad,set)=>{for(let j=-pad;j<h+pad;j++)for(let i=-pad;i<w+pad;i++)if(inside(x+i,y+j))set.add(idx(x+i,y+j));};
  for(const p of layout.plots)for(const [t,a]of Object.entries(p))for(const [x,y]of a){const b=BUILDINGS[t],door=b.door||[b.w/2,b.h+.5];mark(x,y,b.w,b.h,0,blocked);mark(x,y,b.w,b.h,1,reserved);mark(x+Math.floor(door[0]),y+Math.floor(door[1]),1,2,1,reserved);}
  for(const m of [layout.mine,layout.gemMine,layout.stoneMine].flat()){mark(m[0],m[1],2,2,0,blocked);mark(m[0],m[1],2,2,2,reserved);}
  const pasture=new Set(layout.farmPastures.flat(2));
  for(const i of [...streets,...layout.court.flatMap(c=>[...reserveCells(c)]),...layout.mineTracks.flat(),...layout.forestryTracks.flat(),...layout.harbor.flatMap(h=>[...h.track,...h.boardwalk]),...layout.campTrails.flatMap(t=>t.cells),...(layout.evilGraph?.floorCells||[]),...pasture])reserved.add(i);
  for(const c of CAMPS)mark(c.x|0,c.y|0,1,1,5,reserved);
  const region=(map,start,B)=>{const seen=new Uint8Array(W*H),q=[start];seen[start]=1;for(let n=0;n<q.length;n++){const i=q[n],x=i%W,y=i/W|0;for(const [dx,dy]of DIRS8.slice(0,4)){const nx=x+dx,ny=y+dy,j=idx(nx,ny);if(!inside(nx,ny)||seen[j]||B.has(j)||map[j]!==OPEN)continue;seen[j]=1;q.push(j);}}return seen;};
  for(const side of [0,1]){
    const r=rng(seed*19391+side*881+44),K=layout.plots[side].keep[0],kx=K[0]+1.5,ky=K[1]+1.5,C=layout.court[side],root=idx(Math.floor(C.face+C.dir*.5),Math.floor(C.axis));
    const before=region(cells,root,blocked),rural=[];
    for(let y=9;y<H-11;y++)for(let rear=5;rear<TOWN.edge-4;rear++){
      const x=side?W-rear-d.w:rear,cx=x+d.w/2,cy=y+d.h/2,dist=Math.hypot(cx-kx,cy-ky);
      if(dist<8||terrain.mountain(cx,cy)>.14||terrain.beach(cx,cy)||shoreDist(cx,cy)<4||lane[idx(x,y)]<3)continue;
      let ok=true,trees=0;const foot=[];
      for(let j=-1;j<=d.h+1;j++)for(let i=-1;i<=d.w;i++){
        const a=x+i,b=y+j,k=idx(a,b);if(!inside(a,b)||reserved.has(k)||blocked.has(k)||cells[k]===ROCK||cells[k]===WATER||lane[k]<2.1||terrain.mountain(a+.5,b+.5)>.20)ok=false;
        if(cells[k]===TREE)trees++;if(i>=0&&i<d.w&&j>=0&&j<d.h)foot.push(k);
      }
      if(!ok)continue;
      let streetDist=Infinity;for(let j=-4;j<=d.h+4;j++)for(let i=-4;i<=d.w+4;i++)if(streets.has(idx(x+i,y+j)))streetDist=Math.min(streetDist,Math.hypot(i-d.w/2,j-d.h/2));
      if(streetDist<4)continue;
      const farms=layout.plots[side].farm,near=Math.min(...farms.map(([fx,fy])=>Math.hypot(cx-fx-1,cy-fy-1))),f0=Math.hypot(cx-farms[0][0]-1,cy-farms[0][1]-1);
      rural.push({x,y,foot,q:Math.abs(near-6)*1.7+Math.abs(f0-10)*.35+dist*.25+trees*.09+r()*2});
    }
    rural.sort((a,b)=>a.q-b.q);
    let found=false;
    for(const {x,y,foot}of rural){
      const trial=new Uint8Array(cells),B=new Set([...blocked,...foot]),avoid=new Set([...B,...pasture]),track=new Set(),door=idx(x+Math.floor(d.w/2),y+d.h);
      for(let j=-1;j<=d.h+1;j++)for(let i=-1;i<=d.w;i++)if(trial[idx(x+i,y+j)]===TREE)trial[idx(x+i,y+j)]=OPEN;
      for(let i=0;i<cells.length;i++)if(cells[i]===WATER||cells[i]===ROCK||(i%W<MID)!==(side===0))avoid.add(i);
      if(!carve(trial,[door],i=>before[i]&&!pasture.has(i),avoid,track))continue;
      const after=region(trial,root,B);if(!after[door])continue;
      const newFoot=new Set(foot);let valid=true;for(let i=0;i<before.length;i++)if(before[i]&&!after[i]&&!newFoot.has(i)){valid=false;break;}
      if(!valid)continue;
      layout.plots[side].mill=[[x,y]];layout.millTracks[side]=[...track];cells.set(trial);for(const i of foot)blocked.add(i);mark(x,y,d.w,d.h,1,reserved);found=true;break;
    }
    if(!found)throw new Error('No rural resource mill seed '+seed+' side '+side);
    for(const [slot,p]of layout.farmPastures[side].entries()){
      const [fx,fy]=layout.plots[side].farm[slot],set=new Set(p),beds=[];
      // A modest patch of low crops beside or behind each animal shelter, never blocking the front door.
      for(const i of p){const x=i%W,y=i/W|0;for(const [w,h]of [[2,2],[3,1],[1,3]]){
        const cells0=[];let ok=true;for(let j=0;j<h;j++)for(let k=0;k<w;k++){const xx=x+k,yy=y+j,c=idx(xx,yy);if(!set.has(c)||cropCells.has(c)||blocked.has(c)||cells[c]!==OPEN||(yy>=fy+2&&Math.abs(xx-fx-1)<=1))ok=false;cells0.push(c);}
        if(ok&&Math.hypot(x+w/2-fx-1,y+h/2-fy-1)<4.4)beds.push({cells:cells0,q:Math.abs(Math.hypot(x+w/2-fx-1,y+h/2-fy-1)-2.5)+r()*.8+(w*h===4?0:.75),w,h});
      }}
      beds.sort((a,b)=>a.q-b.q);if(!beds.length)throw new Error('No crop bed '+seed+' '+side+' '+slot);
      layout.farmCrops[side][slot]=beds[0].cells;for(const i of beds[0].cells)cropCells.add(i);
    }
  }
  layout.groves=layout.groves.filter(i=>cells[i]===TREE);
}

// Varied grounded erratics and moraine clusters. Main rocks fit entirely inside existing rock terrain or
// a locally verified new solid patch in a distant woodland glade. Every route and all future footprints
// are reserved before placement; a new obstruction may never disconnect adjacent walkable ground.
function placeLandscapeBoulders(seed,layout,cells,lane,terrain,bridge,ruin,island){
  const rand=rng(seed*104729+231),reserved=new Uint8Array(W*H),footprint=new Uint8Array(W*H),features=[],clusters=[];
  const mark=(x,y,w,h,pad,mask)=>{for(let dy=-pad;dy<h+pad;dy++)for(let dx=-pad;dx<w+pad;dx++)if(inside(x+dx,y+dy))mask[idx(x+dx,y+dy)]=1;};
  for(const plots of layout.plots)for(const [t,a]of Object.entries(plots))for(const [x,y]of a){
    const b=BUILDINGS[t];mark(x,y,b.w,b.h,0,footprint);mark(x,y,b.w,b.h,2,reserved);
    const d=b.door||[b.w/2,b.h+.5];mark(x+Math.floor(d[0]),y+Math.floor(d[1]),1,2,1,reserved);
  }
  for(const p of [layout.mine,layout.gemMine,layout.stoneMine].flat())mark(p[0],p[1],2,2,3,reserved);
  const paths=[...layout.streets,...layout.court.flatMap(c=>[...reserveCells(c)]),...layout.mineTracks.flat(),...layout.forestryTracks.flat(),...(layout.millTracks||[]).flat(),...layout.harbor.flatMap(h=>[...h.track,...h.boardwalk]),...layout.campTrails.flatMap(t=>t.cells),...(layout.evilGraph?.floorCells||[])];
  for(const i of paths)mark(i%W,i/W|0,1,1,1,reserved);
  for(const i of layout.farmPastures.flat(2))reserved[i]=1;
  for(const c of CAMPS)mark(c.x|0,c.y|0,1,1,4,reserved);
  for(let i=0;i<cells.length;i++)if(bridge[i]||ruin[i]||(island[i]&&(Math.hypot(i%W+.5-ISLE.x,(i/W|0)+.5-ISLE.y)<ISLE.len+2.9||standEdge(i%W+.5,(i/W|0)+.5)<2||lane[i]<3.2)))reserved[i]=1;
  if(layout.islandRuin)mark(layout.islandRuin.x|0,layout.islandRuin.y|0,1,1,3,reserved);
  const safe=(x,y)=>inside(x,y)&&!reserved[idx(x,y)]&&lane[idx(x,y)]>3.1;
  const add=(x,z,w,h,l,cluster,zone)=>{
    const ry=rand()*6.283,kind=(rand()*3)|0,moss=rand();
    features.push({x,z,w,h,l,ry,kind,moss,cluster,zone});
  };
  const separation=(x,z)=>!clusters.some(c=>Math.hypot(c.x-x,c.z-z)<4.0);
  const fitTerrainRock=(x,z,w,l)=>{
    const radius=Math.max(w,l)*.68;
    for(let y=Math.floor(z-radius);y<=Math.floor(z+radius);y++)for(let xx=Math.floor(x-radius);xx<=Math.floor(x+radius);xx++){
      if(!safe(xx,y)||cells[idx(xx,y)]!==ROCK)return false;
    }
    return true;
  };
  // Natural bedrock: dense under some ridgelines, absent in others. Wide crags with actual ground-level
  // anchors and slope talus, rather than repeating identical pebbles on every mountain tile.
  const natural=[];
  for(let y=2;y<H-2;y+=2)for(let x=2;x<W-2;x+=2){
    const cx=x+.5+(rand()-.5)*.45,cz=y+.5+(rand()-.5)*.45,i=idx(cx|0,cz|0);
    if(cells[i]!==ROCK||island[i]||!safe(cx|0,cz|0)||(cz<17&&shoreDist(cx,cz)<12)||harborNear(layout,cx,cz,x,y))continue;
    const h=terrain.mountain(cx,cz);
    if(h<.4||h>8.8)continue;
    const slope=Math.max(Math.abs(terrain.mountain(cx+.65,cz)-terrain.mountain(cx-.65,cz)),Math.abs(terrain.mountain(cx,cz+.65)-terrain.mountain(cx,cz-.65)));
    if(slope>3.1)continue;
    const patch=.5+.5*Math.sin(cx*.36+Math.sin(cz*.48)*1.5+seed)*Math.cos(cz*.31-seed);
    const type=terrain.rockCapeStrength(cx,cz)>.3?'cape':'mountain';
    natural.push({cx,cz,h,type,score:rand()*.8+patch*.45});
  }
  natural.sort((a,b)=>b.score-a.score);
  for(const q of natural){
    if(clusters.length>=66)break;
    const {cx,cz,type}=q;if(!separation(cx,cz))continue;
    let w=1.55+rand()*1.25,l=w*(.70+rand()*.3);while(w>1.0&&!fitTerrainRock(cx,cz,w,l)){w*=.87;l*=.87;}
    if(w<1.05||!fitTerrainRock(cx,cz,w,l))continue;
    const id=clusters.length;clusters.push({x:cx,z:cz,zone:type,cells:[]});
    add(cx,cz,w,.85+rand()*1.75,l,id,type);
    const count=2+(rand()*3|0);
    for(let n=0;n<count;n++){
      const a=rand()*6.28,d=w*(.4+rand()*.68),x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d;
      const sw=.42+rand()*.84,sl=sw*(.8+rand()*.25);
      if(fitTerrainRock(x,z,sw,sl))add(x,z,sw,.28+rand()*.78,sl,id,type);
    }
  }
  // A rare large erratic in a broad clearing is a real 2x2 blocker. To avoid any new dead end, all previously
  // open cells touching the candidate patch must still meet in a small surrounding ring after it is removed.
  const canBlock=(x,y,n)=>{
    const patch=new Set(),border=new Set();
    for(let dy=0;dy<n;dy++)for(let dx=0;dx<n;dx++){
      const cx=x+dx,cy=y+dy,i=idx(cx,cy);
      if(!safe(cx,cy)||cells[i]!==OPEN||footprint[i]||terrain.mountain(cx+.5,cy+.5)>.24)return null;
      patch.add(i);
    }
    const walk=i=>cells[i]===OPEN&&!footprint[i]&&!patch.has(i);
    for(const i of patch)for(const [dx,dy]of DIRS8.slice(0,4)){const j=idx(i%W+dx,(i/W|0)+dy);if(walk(j))border.add(j);}
    if(border.size<(n===1?3:4))return null; // not a cramped forest corridor
    const first=[...border][0],seen=new Set([first]),q=[first];
    for(let k=0;k<q.length;k++){
      const i=q[k],px=i%W,py=i/W|0;
      for(const [dx,dy]of DIRS8.slice(0,4)){
        const xx=px+dx,yy=py+dy,j=idx(xx,yy);
        if(!inside(xx,yy)||xx<x-4||xx>x+n+3||yy<y-4||yy>y+n+3||seen.has(j)||!walk(j))continue;
        seen.add(j);q.push(j);
      }
    }
    return [...border].every(i=>seen.has(i))?[...patch]:null;
  };
  for(const side of [0,1]){
    let made=0;
    for(let n=0;n<1100&&made<10;n++){
      const rear=TOWN.edge+5+rand()*(MID-TOWN.edge-13),x=Math.floor(side?W-rear-2:rear),y=8+Math.floor(rand()*(H-21)),cx=x+1,cz=y+1;
      if(island[idx(cx|0,cz|0)]||!separation(cx,cz)||distToLane(cx,cz)<4.3||shoreDist(cx,cz)<2.1||terrain.beach(cx,cz)||harborNear(layout,cx,cz,x,y))continue;
      // Some near the outer riverbank, the rest in forest openings. Never obstruct a civic forecourt.
      const nhood=[];for(let dy=-3;dy<=4;dy++)for(let dx=-3;dx<=4;dx++)if(inside(x+dx,y+dy)&&cells[idx(x+dx,y+dy)]===TREE)nhood.push(1);
      if(nhood.length<5)continue;
      const full=canBlock(x,y,2),block=full||canBlock(x,y,1);if(!block)continue;
      for(const i of block)cells[i]=ROCK;
      const px=full?cx:x+.5,pz=full?cz:y+.5;
      const id=clusters.length,zone=shoreDist(px,pz)<7?'river':'woodland';
      clusters.push({x:px,z:pz,zone,cells:block});
      if(full){
        add(px+.06*(rand()-.5),pz+.06*(rand()-.5),1.24+rand()*.19,1.13+rand()*.76,1.08+rand()*.25,id,zone);
        for(let k=0;k<2;k++){const a=rand()*6.28,d=.32+rand()*.18;add(px+Math.cos(a)*d,pz+Math.sin(a)*d,.35+rand()*.19,.35+rand()*.38,.36+rand()*.22,id,zone);}
      }else add(px,pz,.58+rand()*.08,.72+rand()*.52,.60,id,zone);
      made++;
    }
  }
  // A handful of glacier-carried erratics frame each end of the central sanctuary, away from the
  // fighting ring, stands, ruined settlement and wooded animal refuges. Every stone has a true blocked patch.
  for(const sign of [-1,1]){
    const cand=[];
    for(let y=Math.floor(ISLE.y-ISLAND.len+1);y<=ISLE.y+ISLAND.len-2;y++)for(let x=Math.floor(ISLE.x-ISLAND.half+1);x<ISLE.x+ISLAND.half-1;x++){
      const cx=x+1,cz=y+1,dz=(cz-ISLE.y)*sign;
      if(dz<7.5||dz>ISLAND.len-2.2||shoreDist(cx,cz)<1.55||standEdge(cx,cz)<2.4||lane[idx(x,y)]<3.4||Math.hypot(cx-ISLE.x,cz-ISLE.y)<ISLE.len+3)continue;
      if(![idx(x,y),idx(x+1,y),idx(x,y+1),idx(x+1,y+1)].every(i=>island[i]))continue;
      cand.push({x,y,v:rand()+.12*Math.abs(cx-ISLE.x)});
    }
    cand.sort((a,b)=>b.v-a.v);
    let made=0;
    for(const {x,y}of cand){
      const cx=x+1,cz=y+1;if(made>=3||!separation(cx,cz))continue;
      const patch=canBlock(x,y,2);if(!patch)continue;
      for(const i of patch)cells[i]=ROCK;
      const id=clusters.length;clusters.push({x:cx,z:cz,zone:'island',cells:patch});
      add(cx,cz,1.28+rand()*.13,1.4+rand()*.63,1.06+rand()*.25,id,'island');
      const a=rand()*6.28;add(cx+Math.cos(a)*.44,cz+Math.sin(a)*.44,.48,.56+rand()*.4,.44,id,'island');
      made++;
    }
  }
  // Evil's wet mountain toe becomes a broken boulder field where its tidal bog meets the cape.
  // Use safe solid patches in the marsh clearings, not the exposed coastal rock or naval berths.
  layout.marshToeScrub=[];
  const marsh=[];
  for(let y=H-27;y<H-3;y++)for(let x=W-23;x<W-10;x++){
    const cx=x+1,cz=y+1;if(terrain.rockCapeStrength(cx,cz)>.20||terrain.sea(cx,cz)||harborNear(layout,cx,cz,x,y)||!separation(cx,cz))continue;
    const edge=Math.min(cx,W-cx),d=terrain.shoreY(cx)-cz;
    if(edge>19||d>16||d<.65)continue;
    marsh.push({x,y,v:rand()+.12*(19-edge)+.05*Math.max(0,12-d)});
  }
  marsh.sort((a,b)=>b.v-a.v);
  let wetCount=0;
  for(const {x,y}of marsh){
    if(wetCount>=6||!separation(x+1,y+1))continue;
    const full=canBlock(x,y,2),patch=full||canBlock(x,y,1);if(!patch)continue;
    for(const i of patch)cells[i]=ROCK;
    const cx=full?x+1:x+.5,cz=full?y+1:y+.5,id=clusters.length;
    clusters.push({x:cx,z:cz,zone:'marsh-toe',cells:patch});
    add(cx,cz,full?1.4:.63,1.2+rand()*.6,full?1.25:.59,id,'marsh-toe');
    if(full){
      for(let j=0;j<3;j++){const a=rand()*6.28;add(cx+.43*Math.cos(a),cz+.43*Math.sin(a),.42+rand()*.19,.34+rand()*.45,.47,id,'marsh-toe');}
      layout.marshToeScrub.push({x:cx-.48,z:cz+.46,ry:rand()*6.28});
    }
    wetCount++;
  }
  // Existing beach rock blockers are given a genuinely visible, grounded rocky crown without expanding
  // their collision footprint. The central sandy/swamp shores remain open near every harbor.
  for(const b of layout.shoreRocks){
    if(reserved[idx(b.x|0,b.y|0)]||!separation(b.x,b.y))continue;
    const id=clusters.length;clusters.push({x:b.x,z:b.y,zone:'shore',cells:[]});add(b.x,b.y,.65,.63+rand()*.48,.60,id,'shore');
  }
  // Seeded treeline copses on low, safe mountain shelves. The canopy softens the slope texture boundary;
  // roots sit on the actual rock surface and the logical ROCK cell is already inaccessible to units.
  const groves=[],perSide=[0,0];
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
    const cx=x+.5+(rand()-.5)*.42,cz=y+.5+(rand()-.5)*.42,i=idx(x,y),side=x<MID?0:1;
    if(perSide[side]>=205||cells[i]!==ROCK||!safe(x,y)||terrain.rockCapeStrength(cx,cz)>.16||(cz<17&&shoreDist(cx,cz)<13)||terrain.beach(cx,cz))continue;
    const h=terrain.mountain(cx,cz);
    if(h<.25||h>5.8)continue;
    const slope=Math.max(Math.abs(terrain.mountain(cx+.45,cz)-terrain.mountain(cx-.45,cz)),Math.abs(terrain.mountain(cx,cz+.45)-terrain.mountain(cx,cz-.45)));
    if(slope>1.48||features.some(b=>Math.hypot(b.x-cx,b.z-cz)<Math.max(b.w,b.l)*.65+.55))continue;
    let forest=0;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if(inside(x+dx,y+dy)&&cells[idx(x+dx,y+dy)]===TREE)forest++;
    const patch=.45+.55*Math.sin(cx*.55+cz*.33+seed)**2;
    if(rand()>(forest>0?.93:.38)*patch)continue;
    groves.push({x:cx,z:cz,k:.37+rand()*.62,ry:rand()*6.28,side});perSide[side]++;
  }
  // A few real palm groves on Good's sandy upper beach. Their trunks replace actual open cells only
  // after the same local connectivity proof, so the fisherman and shore routes remain walkable.
  layout.palms=[];
  const palmSites=[];
  for(let x=Math.max(13,REAR-4);x<MID-12;x++)for(let y=H-20;y<H-1;y++){
    const cx=x+.5,cz=y+.5,d=terrain.shoreY(cx)-cz;
    if(d<1.7||d>terrain.beachW(cx)-.25||!terrain.beach(cx,cz)||terrain.sea(cx,cz)||terrain.rockCapeStrength(cx,cz)>.04||harborNear(layout,cx,cz,x,y)||!safe(x,y)||cells[idx(x,y)]!==OPEN)continue;
    palmSites.push({x,y,v:rand()});
  }
  palmSites.sort((a,b)=>b.v-a.v);
  const centers=[];
  for(const site of palmSites){
    if(layout.palms.length>=12||centers.length>=5)break;
    if(centers.some(c=>Math.hypot(c.x-site.x,c.y-site.y)<9))continue;
    const group=[site,...palmSites.filter(p=>p!==site&&Math.hypot(p.x-site.x,p.y-site.y)<4.7&&Math.hypot(p.x-site.x,p.y-site.y)>1.5)];
    let made=0;
    for(const p of group){
      if(made>=3||layout.palms.length>=12)break;
      if(layout.palms.some(t=>Math.hypot(t.x-p.x-.5,t.z-p.y-.5)<1.75)||!canBlock(p.x,p.y,1))continue;
      cells[idx(p.x,p.y)]=TREE;
      const x=p.x+.5+(rand()-.5)*.14,z=p.y+.5+(rand()-.5)*.14;
      layout.palms.push({cell:idx(p.x,p.y),x,z,h:2.25+rand()*1.0,lean:(rand()<.5?-1:1)*(.23+rand()*.42),ry:rand()*6.28,seed:Math.floor(rand()*4294967296)});
      made++;
    }
    if(made)centers.push(site);
  }
  // Use a separate visual stream so the old palm positions and actual nav/collision map stay identical.
  // The previous top-to-bottom cap filled the northern shelves before reaching the rear slopes.
  // Rank actual tree/rock adjacency over the entire valley, then distribute the same tree budget
  // in tongues of vegetation that climb irregularly from the existing timber line.
  const edgeDice=rng(seed*131071+1063),edgeSites=[[],[]],edgeTwigs=[],edgeStone=[];
  const patchAt=(x,z)=>.55*Math.sin(x*.32+Math.sin(z*.36+seed*.07)*2.4)+.29*Math.sin(z*.46+x*.16+seed*.13)+.16*Math.cos(x*.71-z*.54+seed*.09);
  const nearRocks=(x,z,clear=.48)=>features.some(b=>Math.hypot(x-b.x,z-b.z)<Math.max(b.w,b.l)*.65+clear);
  const nearForest=(x,z)=>{let d=8;for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++)if(inside(x+i,z+j)&&cells[idx(x+i,z+j)]===TREE)d=Math.min(d,Math.hypot(i,j));return d;};
  for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++){
    if(cells[idx(x,z)]!==ROCK||!safe(x,z)||island[idx(x,z)]||harborNear(layout,x+.5,z+.5,x,z))continue;
    const cx=x+.5+(edgeDice()-.5)*.36,cz=z+.5+(edgeDice()-.5)*.36,h=terrain.mountain(cx,cz);
    if(h<.20||h>7.25||terrain.rockCapeStrength(cx,cz)>.16||terrain.beach(cx,cz)||(cz<17&&shoreDist(cx,cz)<13))continue;
    const d=nearForest(x,z);if(d>6.1)continue;
    const slope=Math.max(Math.abs(terrain.mountain(cx+.45,cz)-terrain.mountain(cx-.45,cz)),Math.abs(terrain.mountain(cx,cz+.45)-terrain.mountain(cx,cz-.45)));
    const patch=patchAt(cx,cz),jitter=edgeDice();
    if(slope<=1.68&&patch+.24*jitter>-.68&&!nearRocks(cx,cz,.31)){
      const side=x<MID?0:1;
      edgeSites[side].push({x:cx,z:cz,k:.47+edgeDice()*.52,ry:edgeDice()*6.28,side,d,q:patch*1.6-d*.21-h*.045+jitter*.35});
    }
    // At exposed tongues, the low angular crags become increasingly small downhill fragments.
    // All pieces are on existing obstruction cells; no new obstacles in clearings or access roads.
    if(d<=4.2&&h<5.8&&slope<1.95&&patch<.63&&!nearRocks(cx,cz,.06)){
      let w=.48+edgeDice()*.51,l=w*(.70+edgeDice()*.22);
      while(w>.42&&!fitTerrainRock(cx,cz,w,l)){w*=.84;l*=.84;}
      if(!fitTerrainRock(cx,cz,w,l))continue;
      edgeStone.push({x:cx,z:cz,w,l,h:.31+edgeDice()*.62,ry:edgeDice()*6.28,kind:edgeDice()*3|0,moss:.5+edgeDice()*.5,side:x<MID?0:1,q:-patch+.5*jitter-d*.20});
    }
  }
  // Keep open tongues between copses and avoid cumulative row order bias. A sliding local density
  // constraint leaves actual rocky gaps rather than a uniformly spaced line of trees.
  // Guarantee a few rooted tongues in different mountain stretches before
  // filling the remaining budget by local density. A globally sorted list
  // could put most of the trees in only three especially favourable corners.
  const spread=(items,size,count)=>{
    const bins=new Map();
    for(const o of [...items].sort((a,b)=>b.q-a.q)){
      const k=(o.x/size|0)+','+(o.z/size|0),q=bins.get(k)||[];
      if(q.length<count){q.push(o);bins.set(k,q);}
    }
    const first=new Set([...bins.values()].flat());
    return [...first,...items.filter(o=>!first.has(o)).sort((a,b)=>b.q-a.q)];
  };
  groves.length=0;
  for(const side of [0,1]){
    let n=0;
    const picked=[];
    for(const t of spread(edgeSites[side],10,4)){
      if(n>=238)break;
      // The mixed edge-candidate pass accepts talus steeper than a tree's stable rooted ledge.
      // Retain only real safe shelves in both the physical range and its rendered erosion profile.
      const base=(x,z)=>terrain.mountain(x,z),rockHeight=(x,z)=>base(x,z)+terrain.erosionRelief(x,z);
      const slope=height=>Math.max(Math.abs(height(t.x+.45,t.z)-height(t.x-.45,t.z)),Math.abs(height(t.x,t.z+.45)-height(t.x,t.z-.45)));
      const h=base(t.x,t.z),vis=rockHeight(t.x,t.z);
      if(h<=.25||h>=5.8||vis<=.25||vis>=5.8||slope(base)>1.48||slope(rockHeight)>1.48)continue;
      const near=picked.filter(o=>Math.hypot(o.x-t.x,o.z-t.z)<3.4).length;
      if(near>=11||picked.some(o=>Math.hypot(o.x-t.x,o.z-t.z)<.72))continue;
      picked.push(t);groves.push({...t,light:n>=112});n++;
    }
  }
  for(const side of [0,1]){
    const selected=[];
    for(const b of spread(edgeStone.filter(b=>b.side===side),12,2)){
      if(selected.length>=74)break;
      if(groves.some(t=>Math.hypot(t.x-b.x,t.z-b.z)<.48)||selected.some(t=>Math.hypot(t.x-b.x,t.z-b.z)<.85))continue;
      selected.push(b);edgeTwigs.push(b);
      // The smallest pieces spill onto an already impassable timber cell beside the actual crag,
      // tucked near its uphill edge rather than replacing its trunk or a passable forestry path.
      const xx=b.x|0,zz=b.z|0;
      for(const [dx,dz]of DIRS8.slice(0,4)){
        const tx=xx+dx,tz=zz+dz;if(!safe(tx,tz)||cells[idx(tx,tz)]!==TREE||terrain.beach(tx+.5,tz+.5))continue;
        const x=tx+.5-dx*.33,z=tz+.5-dz*.33,w=.18+edgeDice()*.11;
        if(edgeTwigs.some(t=>Math.hypot(t.x-x,t.z-z)<.24))continue;
        edgeTwigs.push({x,z,w,l:w*.82,h:.13+edgeDice()*.14,ry:b.ry,kind:1,moss:b.moss,side});break;
      }
    }
  }
  // Irregular low rockfall patches at the roots of existing timber, selected from the actual
  // slope-facing edge of a tree cell. A tree is still a real harvestable tree; the stones are low
  // and entirely tucked into its already-blocked ground, never a new obstacle in a meadow.
  const spill=[[],[]];
  for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++){
    if(cells[idx(x,z)]!==TREE||!safe(x,z)||terrain.beach(x+.5,z+.5))continue;
    const uphill=DIRS8.slice(0,4).filter(([dx,dz])=>cells[idx(x+dx,z+dz)]===ROCK&&terrain.mountain(x+dx+.5,z+dz+.5)>.27&&terrain.rockCapeStrength(x+dx+.5,z+dz+.5)<.20);
    if(!uphill.length)continue;
    const [dx,dz]=uphill[edgeDice()*uphill.length|0],patch=patchAt(x,z),side=x<MID?0:1;
    if(patch>.4)continue;
    const x0=x+.5+dx*.30+(edgeDice()-.5)*.16*dz,z0=z+.5+dz*.30+(edgeDice()-.5)*.16*dx;
    spill[side].push({x:x0,z:z0,w:.28+edgeDice()*.19,l:.23+edgeDice()*.18,h:.19+edgeDice()*.21,ry:edgeDice()*6.28,kind:1,moss:.7,side,q:-patch+edgeDice()*.4});
  }
  for(const side of [0,1]){
    let n=0;
    for(const b of spill[side].sort((a,b)=>b.q-a.q)){
      if(n>=34)break;if(edgeTwigs.some(t=>Math.hypot(t.x-b.x,t.z-b.z)<.48))continue;
      edgeTwigs.push(b);n++;
    }
  }
  // Deep fissures in the Evil foothill and eastern range, not mine buildings.
  // They occupy only existing blocked rock and face the actual downhill vector.
  const caves=[],caveSites=[];
  for(let z=2;z<H-17;z++)for(let x=MID+10;x<W-2;x++){
    if(cells[idx(x,z)]!==ROCK||!safe(x,z))continue;
    const cx=x+.5,cz=z+.5,h=terrain.mountain(cx,cz);
    if(h<1.8||h>8.8||terrain.rockCapeStrength(cx,cz)>.12||!fitTerrainRock(cx,cz,1.35,1.0))continue;
    if(features.some(b=>Math.hypot(b.x-cx,b.z-cz)<Math.max(b.w,b.l)*.58+.7))continue;
    if([layout.mine[1],layout.gemMine[1],layout.stoneMine[1]].some(([mx,mz])=>Math.hypot(mx+1-cx,mz+1-cz)<5.0))continue;
    const dx=terrain.mountain(cx+.7,cz)-terrain.mountain(cx-.7,cz),dz=terrain.mountain(cx,cz+.7)-terrain.mountain(cx,cz-.7);
    const slope=Math.hypot(dx,dz);if(slope<.72||slope>2.8||dz>.28)continue;
    const facing=Math.atan2(-dx,-dz);
    caveSites.push({x:cx,z:cz,ry:facing,w:1.18+edgeDice()*.4,h:1.1+edgeDice()*.48,q:Math.min(slope,1.7)*.5+edgeDice()+Math.max(0,-dz)*.27});
  }
  caveSites.sort((a,b)=>b.q-a.q);
  for(const c of caveSites){
    if(caves.length>=6)break;if(caves.some(t=>Math.hypot(t.x-c.x,t.z-c.z)<8))continue;
    caves.push(c);
  }
  layout.evilCaves=caves;
  // Keep cave portals clear of visual roots or boulders without changing the terrain.
  for(let i=groves.length-1;i>=0;i--)if(caves.some(c=>Math.hypot(c.x-groves[i].x,c.z-groves[i].z)<1.2))groves.splice(i,1);
  for(let i=edgeTwigs.length-1;i>=0;i--)if(caves.some(c=>Math.hypot(c.x-edgeTwigs[i].x,c.z-edgeTwigs[i].z)<.95))edgeTwigs.splice(i,1);
  layout.ecotoneScree=edgeTwigs;
  layout.boulderClusters=clusters;layout.boulders=features;layout.slopeGroves=groves;
  // Do not leave the old buried mountain model poking through any of these new surface features.
  layout.mountains=layout.mountains.filter(m=>!features.some(b=>Math.hypot(m.x-b.x,m.y-b.z)<Math.max(b.w,b.l)*.65+.8)&&!groves.some(t=>Math.hypot(m.x-t.x,m.y-t.z)<.85));
  layout.groves=layout.groves.filter(i=>cells[i]===TREE);
}

// Public layout callers get the same sites as makeMap, including terrain-dependent mines and towers.
export function makeLayout(seed) {
  return makeMap(seed).layout;
}

// Watchtower plots: near and far posts on the two traversable land lanes, one harbor post, and an intermediate
// middle-road post. All stand beside roads or harbor tracks, clear of camps, stands and mines. Near land posts
// start finished; subsequent towers are paid for and raised by workers.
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
// Where each road, seen from Good's bank, first meets the river's outer bank: its bridge approach.
const APPROACH = [YT, H / 2, H - YT].map(y => riverX(y) - bankHalf(y));
function placeTowers(seed, layout, cells, lane, terrain) {
  const mineTrack=new Set(layout.mineTracks.flat()),campTrack=new Set(layout.campTrails.flatMap(t=>t.cells)), placed = [], mines = [layout.mine, layout.gemMine, layout.stoneMine].flat().map(([x, y]) => [x + 1, y + 1]);
  const near = (x, y, r, kind) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (inside(x + i, y + j) && cells[idx(x + i, y + j)] === kind) return true; return false; };
  for (const side of [0, 1]) {
    const r = rng(sideSeed(seed, side) * 389 + 53), plots = [];
    for (let k = 0; k < SLOTS.tower; k++) {
      if(k===2 && layout.harbor?.[side]){
        const h=layout.harbor[side],blocked=new Set(),track=new Set([...h.track,...h.boardwalk]);
        for(const [t,[w,l]] of Object.entries(HARBOR_PLOTS)){const [x,y]=h[t];for(let dy=-1;dy<=l;dy++)for(let dx=-1;dx<=w;dx++)if(inside(x+dx,y+dy))blocked.add(idx(x+dx,y+dy));}
        for(const path of Object.values(h.piers||{}))for(const c of path)blocked.add(c);
        let best=null,score=Infinity;
        for(let y=H-20;y<H-2;y++)for(let x=1;x<W-1;x++){
          const cx=x+.5,cy=y+.5,i=idx(x,y),coast=terrain.shoreY(cx)-cy;
          if((cx<MID)!==(side===0)||coast<1.0||coast>3.5||cells[i]===WATER||cells[i]===ROCK||blocked.has(i)||track.has(i)||mineTrack.has(i)||campTrack.has(i)||lane[i]<1.3||riverDist(cx,cy)<4||placed.some(([px,py])=>Math.hypot(px-x,py-y)<4.8))continue;
          const d=Math.hypot(cx-(h.shipyard[0]+1.5),cy-(h.shipyard[1]+1));
          if(d>22||d<3.5)continue;
          const sc=d+Math.abs(coast-1.8)*1.3+r()*.8;
          if(sc<score){score=sc;best=[x,y];}
        }
        if(best){const [x,y]=best,i=idx(x,y);cells[i]=OPEN;const tried=new Set(blocked);tried.add(i);
          // The tower can be built and supplied from the port track, without using the reserved workshops as shortcuts.
          const open=DIRS8.slice(0,4).map(([dx,dy])=>idx(x+dx,y+dy)).filter(j=>cells[j]!==WATER&&cells[j]!==ROCK&&!tried.has(j));
          if(open.length&&carve(cells,open,j=>track.has(j)||lane[j]<1.7,tried)){placed.push(best);plots.push(best);continue;}
        }
      }
      const li = k===5 ? 1 : side && k % 3 === 1 ? 2 : TOWER_LANES[k % 3], road = LANES[side ? 2 - li : li], far = Math.min(MID - 8, APPROACH[li] - 6), target = k < 3 ? TOWN.edge + 6 : k===5 ? (TOWN.edge + 6 + far)/2 : far;
      let best = null, bs = 1e9;
      for (let gy = 2; gy < H - 3; gy++) for (let gx = TOWN.edge + 3; gx < MID - 6; gx++) {
        const x = side ? W - 1 - gx : gx, y = side ? H - 1 - gy : gy, i = idx(x, y), cx = x + 0.5, cy = y + 0.5, own = laneDist(road, cx, cy);
        if (own < 2.3 || own > 3.4 || lane[i] < 2.3 || cells[i] === WATER || cells[i] === ROCK || mineTrack.has(i)||campTrack.has(i)) continue;
        if (riverDist(cx, cy) < 4 || standEdge(cx, cy) < 3) continue;
        if (CAMPS.some(c => Math.hypot(c.x - cx, c.y - cy) < 5.5 || (!c.southern&&Math.abs(c.x - cx) < 2.5 && cy > Math.min(c.y, H / 2) - 1 && cy < Math.max(c.y, H / 2) + 1))) continue;
        if (mines.some(([mx, my]) => Math.hypot(mx - cx, my - cy) < 4.5) || placed.some(([px, py]) => Math.hypot(px - x, py - y) < 4)) continue;
        if (near(x, y, 3, ROCK) || near(x, y, 2, WATER) || harborNear(layout,cx,cy,x,y)) continue;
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

// A cheapest path (open ground 1, wood 3, rock 14 to cut) from the cells in `from` to any cell `goal` accepts; every
// cell on it is left open ground. Water is never crossed. Returns false if there is none.
function carve(cells, from, goal, blocked = new Set(), track = new Set()) {
  const cost = new Int32Array(W * H).fill(1e9), back = new Int32Array(W * H).fill(-1), buckets = [[]];
  for (const i of from) { cost[i] = 0; buckets[0].push(i); }
  let end = -1;
  for (let d = 0; d < buckets.length && end < 0; d++) {
    const b = buckets[d]; if (!b) continue;
    for (const i of b) {
      if (cost[i] !== d) continue;
      if (goal(i)) { end = i; break; }
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of DIRS8.slice(0, 4)) {
        const nx = x + dx, ny = y + dy; if (!inside(nx, ny)) continue;
        const j = idx(nx, ny), c = cells[j]; if (c === WATER || blocked.has(j)) continue;
        const nd = d + (c === OPEN ? 1 : c === TREE ? 3 : 14);
        if (nd < cost[j]) { cost[j] = nd; back[j] = i; (buckets[nd] ||= []).push(j); }
      }
    }
  }
  if (end < 0) return false;
  for (let c = end; c >= 0; c = back[c]) if (cells[c] !== WATER) {cells[c] = OPEN;track.add(c);}
  return true;
}

// All three mineral mouths cluster along each town's own rear side-range shoulder, below the northern ridge.
// The mirrored frame keeps both routes fair, while local terrain and seeded variation distinguish each entrance.
// Clear access feeds the rear gate; only workers' actual footprints create dirt tracks.
function allocateResources(seed, layout, cells, lane, terrain) {
  layout.gemMine = []; layout.stoneMine = []; layout.mountains = []; layout.mineTracks=[[],[]]; layout.minePathCore=[[],[]]; layout.mineAprons=[[],[]]; layout.mineGate=[];
  for (const side of [0, 1]) {
    const random = rng(seed * 107 + 237);
    const T = (x, y) => idx(side ? W - 1 - x : x, y); // mirrored east to west: both towns' mines are on side flanks
    const chosen = [], blocked=new Set(), tracks=new Set(), aprons=new Set();
    // Reserve the town's building lots; the rear mining tracks cannot tunnel
    // through a future building, or cross the other mine mouths.
    for(const [type,plots] of Object.entries(layout.plots[side])) for(const [x,y] of plots) {
      const b=civicSpec(type); if(!b)continue;
      for(let dy=0;dy<b.h;dy++)for(let dx=0;dx<b.w;dx++)blocked.add(idx(x+dx,y+dy));
    }
    const K=layout.plots[side].keep[0],gate=idx(side?K[0]+5:K[0]-3,Math.floor(layout.court[side].axis));
    const rearKeepX=side?W-K[0]-BUILDINGS.keep.w:K[0],rearGap=20,maxRear=rearKeepX-rearGap-1;
    layout.mineGate[side]=[gate%W,Math.floor(gate/W)];
    // All shafts and their approach corridors stay behind the rear wall of the castle. The entire north/south
    // frontage of the settlement remains free for its buildings, gardens, forests and civic paths.
    for(let y=0;y<H;y++)for(let x=rearKeepX-1;x<W;x++)blocked.add(T(x,y));
    const upper=Math.max(TY+10,Math.ceil(Math.max(...[2,3,4,5,6].map(x=>terrain.ridge(x)))+1.8));
    const sites={mine:[11.5,upper+1.5],gemMine:[11.2,upper+10.0],stoneMine:[10.3,upper+18.5]};
    const rr = rng(seed * 929 + 27);
    for(const k of Object.keys(sites)){sites[k][0]+=(rr()-.5)*2;sites[k][1]+=(rr()-.5)*2;}
    for (const kind of ['mine','gemMine', 'stoneMine']) {
      let best = null;
      for (let pass = 0; pass < 3 && !best; pass++) {
        let bs = Infinity;
        for (let y = Math.max(upper-1,Math.floor(sites[kind][1]-1)-(pass?5:3)); y <= Math.min(TY+35,Math.floor(sites[kind][1]-1)+(pass?5:3)); y++) for (let x = 1; x <= Math.min(maxRear,14); x++) {
          const wx=side?W-x-1:x+1;
          // Even in fallback, never mine the top range or coastal headland: a positive flank and position
          // south of the local northern ridge are mandatory.
          if(y+.5<terrain.ridge(wx)+.7||terrain.flank(wx,y+1)<.55)continue;
          const foot = [T(x, y), T(x + 1, y), T(x, y + 1), T(x + 1, y + 1)], front = [T(x, y + 2), T(x + 1, y + 2)], back = [T(x, y - 1), T(x + 1, y - 1)];
          if (foot.some(i => cells[i] === WATER || lane[i] < 2.2 || blocked.has(i)||tracks.has(i)) || front.some(i => cells[i] === WATER||blocked.has(i)) || back.some(i=>blocked.has(i)||tracks.has(i)||cells[i]===WATER||lane[i]<2.4)) continue;
          if (pass < 2 && back.some(i => cells[i] !== ROCK)) continue; // set into the rock face
          if (pass < 1 && Math.min(lane[front[0]], lane[front[1]]) > 65) continue;
          // Flat entrance, rocky back wall, separated neighboring workings.
          if (chosen.some(([cx, cy]) => Math.hypot(x - cx, y - cy) < 6.5)) continue;
          if (CAMPS.some(c => Math.hypot(c.x - (side ? W - 1 - x : x) - 1, c.y - y - 1) < 7)) continue;
          const apron=[];for(let dy=1;dy<=4;dy++)for(let dx=-1;dx<=2;dx++)if(!(dy===1&&(dx===0||dx===1)))apron.push(T(x+dx,y+dy));
          if(apron.some(i=>blocked.has(i)||tracks.has(i)||cells[i]===WATER))continue;
          const rock = foot.filter(i => cells[i] === ROCK).length;
          const h=terrain.mountain(side?W-x-1:x+1,y+1);
          const v = Math.abs(x + 1 - sites[kind][0]) + Math.abs(y + 1 - sites[kind][1]) + rock * .7 + h*(kind==='stoneMine'?.35:.12) + random() * 3;
          if (v < bs) { bs = v; best = [x, y]; }
        }
      }
      if (!best) throw new Error('No mountain frontage for ' + kind + ', seed ' + seed);
      const [x, y] = best; chosen.push(best);
      const at = side ? [W - 2 - x, y] : [x, y];
      if(kind==='mine')layout.mine[side]=at;else layout[kind].push(at);
      for (let dy = 0; dy <= 2; dy++) for (let dx = 0; dx <= 1; dx++) { const i = T(x + dx, y + dy); if (cells[i] !== WATER) cells[i] = OPEN; }
      for (let dx = 0; dx <= 1; dx++) { const i = T(x + dx, y - 1); cells[i] = ROCK; blocked.add(i); for(let dy=0;dy<2;dy++)blocked.add(T(x+dx,y+dy)); } // the rock face over the mouth
      // An obvious flat forecourt is kept clear from the first frame, not left hidden by decorative woods.
      for(let dy=1;dy<=4;dy++)for(let dx=-1;dx<=2;dx++){
        if(dy===1&&(dx===0||dx===1))continue;
        const i=T(x+dx,y+dy); if(blocked.has(i)||cells[i]===WATER)continue;
        cells[i]=OPEN;aprons.add(i);
      }
      // Clear a genuine shortest-cost approach all the way to the rear gate. Merely meeting the
      // earlier shaft's trail could force later workers around an unnecessary mountain spur.
      if (!carve(cells, [T(x, y + 2), T(x + 1, y + 2)], i => i===gate,blocked,tracks)) throw new Error('No rear track to ' + kind + ', seed ' + seed);
      terrain.flats.push([at[0] + 1, at[1] + 1, 1.45],[at[0]+1,at[1]+3.12,2.05]);
      for(const i of tracks)if(terrain.mountain(i%W+.5,Math.floor(i/W)+.5)>.25)terrain.flats.push([i%W+.5,Math.floor(i/W)+.5,.8]);
      for(const i of aprons)tracks.add(i);
    }
    // Clear shoulders for a generous dirt track. Keep hills and cliffs at the edges instead of turning
    // the whole range into an artificial trench; never clear the rear face or a reserved footprint.
    const corridor=new Set(tracks);
    // Two connected shoulder rings free the original single-file routes into broad usable clearings.
    // Cardinal expansion guarantees every additional tile connects to the actual mining corridor.
    let frontier=[...tracks];
    for(let ring=0;ring<2;ring++){
      const next=[];
      for(const i of frontier){
        const x=i%W,y=i/W|0;
        for(const [dx,dy]of DIRS8.slice(0,4)){
          if(!inside(x+dx,y+dy))continue;
          const j=idx(x+dx,y+dy);if(corridor.has(j)||blocked.has(j)||cells[j]===WATER||cells[j]===ROCK)continue;
          cells[j]=OPEN;corridor.add(j);next.push(j);
        }
      }
      frontier=next;
    }
    layout.mineTracks[side]=[...corridor];layout.minePathCore[side]=[...tracks].filter(i=>!aprons.has(i));layout.mineAprons[side]=[...aprons];
  }
  layout.groves=layout.groves.filter(i=>cells[i]===TREE);
  // Crags to draw on the range inside the map: one on a jittered three-cell lattice wherever the rock runs deep
  // enough, never over a mine's mouth. Each: world centre x, y; variation seed; height; scale.
  const pr = rng(seed * 313 + 7), mouths = [...layout.mine,...layout.gemMine, ...layout.stoneMine].map(([x, y]) => [x + 1, y + 1]);
  for (let gy = 0; gy < TY; gy += 3) for (let gx = 0; gx < W; gx += 3) {
    const x = gx + 0.5 + pr() * 2, y = gy + 0.5 + pr() * 2, s = pr(), h = pr();
    const cell = idx(Math.min(W - 1, x | 0), Math.min(H - 1, y | 0)), depth = terrain.ridge(x) - y;
    if (cells[cell] !== ROCK || depth < 1.2) continue;
    if (mouths.some(([mx, my]) => Math.hypot(mx - x, my - y) < (y < my ? 2.2 : 3.2))) continue;
    layout.mountains.push({ x, y, seed: Math.floor(s * 4294967296), height: 1.4 + h * 1.6, scale: 1 + Math.min(1.6, depth * 0.12) });
  }
}

// The fallen bridge's metadata, for the renderer and the sim: its rubble (map.ruin 1, water) and the dry road ends on
// each bank that now stop at the stream (map.ruin 2, still open ground). Changes no cell.
function markRuin(layout, cells, bridge, lane, ruin) {
  layout.ruins = [];
  for (const k of RUINED) {
    const [bx, by, span, l] = BRIDGES[k], rubble = [], abutments = [];
    for (let y = Math.floor(by - RUIN_ZONE.y); y <= Math.ceil(by + RUIN_ZONE.y); y++) for (let x = Math.floor(bx - span / 2 - RUIN_ZONE.x); x <= Math.ceil(bx + span / 2 + RUIN_ZONE.x); x++) {
      const cx = x + 0.5, cy = y + 0.5;
      if (!inside(x, y) || !ruinZone(cx, cy)) continue;
      const i = idx(x, y), rd = riverDist(cx, cy);
      if (ruin[i] === 1) rubble.push(i);
      else if (cells[i] === OPEN && !bridge[i] && lane[i] < 2.1 && rd >= 0 && rd < 1.5) { ruin[i] = 2; abutments.push(i); }
    }
    layout.ruins.push({ bridge: k, lane: l, x: bx, y: by, span, rubble, abutments });
  }
}

// ---------- the harbors ----------
// Each town gets a port: plots for a fishing dock, a shipyard and a naval academy on the shore nearest its keep, a
// berth and launch berth off two offshore structures, ordered pier and dredging cells, and a winding forest track from the yard to the nearest road, and
// so to the keep. These are plots only: nothing stands here until it is built. Both sides are searched in the same
// east-west mirrored frame and by the same rules. The two keeps differ, so the sites are fair but not copies.
// layout.harbor[side] = { side, kind: 'sand' | 'mud', dock, shipyard, navy: [x, y] top-left corners on the map,
//   berth, shipBerth: [x,y] sea cells; piers/channels: ordered cell arrays per building; yard, track: inland access }.
export const HARBOR_PLOTS = { dock: [3, 2], shipyard: [3, 2], navy: [2, 2] }; // [w, h]
export const HARBOR = { search: 20, reach: 14, river: 6, camp: 7, road: 4, rock: 4, tries: 12, wiggle: [4, 7], via: [0.35, 0.68] };
// Offsets from the dock's corner in the town's own frame (Good's orientation). box: [x0, y0, x1, y1], inclusive: the
// original shore apron and street around it. All of it must be dry ground off the roads, cleared of trees.
// The two maritime plots move seaward of this apron; navy stays on dry ground.
const HARBOR_FRAME = { dock: [0, 0], shipyard: [4, -1], navy: [0, -3], yard: [3, -2], berth: [1, 2], box: [-1, -4, 7, 1] };
function allocateHarbors(seed, layout, cells, lane, terrain) {
  layout.harbor = [];
  const [bx0, by0, bx1, by1] = HARBOR_FRAME.box, [ox, oy] = HARBOR_FRAME.berth, [yx, yy] = HARBOR_FRAME.yard;
  for (const side of [0, 1]) {
    const random = rng(seed * 211 + 41);
    const mx = (fx, w = 1) => side ? W - fx - w : fx, T = (fx, fy) => idx(mx(fx), fy); // frame <-> map, either way
    const own = x => (side ? W - 1 - x : x) < MID - 6;
    const [kx, ky] = layout.plots[side].keep[0], door = [mx(kx, 3) + 1.5, ky + 1.5]; // the keep, in the frame
    const road = i => lane[i] < 1.6 && cells[i] !== WATER && own(i % W) && riverDist(i % W + 0.5, ((i / W) | 0) + 0.5) > 4;
    const tryHarbor = (x, y) => {
      const trial = cells.slice(), blocked = new Set(), plots = {}, piers={}, channels={}, berths={};
      // Each maritime building gets a genuinely offshore footprint, dry landfall, and a straight navigable
      // dredging corridor. Reserve the pier independently of land roads; it is still water until workers build it.
      for(const type of ['dock','shipyard']){
        const fx=x+HARBOR_FRAME[type][0],w=HARBOR_PLOTS[type][0],cx=fx+1;
        let py=-1;
        for(let z=y+2;z<H-4;z++){
          let ok=true;
          for(let dz=0;dz<2;dz++)for(let dx=0;dx<w;dx++){
            const wx=mx(fx+dx)+.5,wz=z+dz+.5;
            if(trial[T(fx+dx,z+dz)]!==WATER||terrain.seaDepth(wx,wz)<.8||terrain.rockSea(wx,wz))ok=false;
          }
          if(ok){py=z;break;}
        }
        if(py<0)return null;
        let land=y+1;
        while(land>=y-2&&trial[T(cx,land)]===WATER)land--;
        if(land<y-2||trial[T(cx,land)]===ROCK)return null;
        const path=[];
        for(let z=land;z<py;z++){
          const i=T(cx,z),wx=mx(cx)+.5,wz=z+.5;
          if(trial[i]===ROCK||terrain.rockSea(wx,wz))return null;
          if(trial[i]===TREE)trial[i]=OPEN;
          path.push(i);
        }
        const channel=[];
        for(let z=py+2;z<Math.min(H,py+6);z++){
          const i=T(cx,z),wx=mx(cx)+.5,wz=z+.5;
          if(trial[i]!==WATER||!terrain.sea(wx,wz)||terrain.rockSea(wx,wz))return null;
          channel.push(i);
        }
        if(channel.length<2)return null;
        piers[type]=path;channels[type]=channel;berths[type]=[mx(cx),py+2];plots[type]=[mx(fx,w),py];
      }
      // The harbor access route may run beside town plots, never through a present or future building.
      for(const ps of layout.plots)for(const [type,spots] of Object.entries(ps)){
        const d=civicSpec(type);if(!d)continue;for(const [px,py]of spots)for(let dy=0;dy<d.h;dy++)for(let dx=0;dx<d.w;dx++)blocked.add(idx(px+dx,py+dy));
      }
      for(const [px,py]of [...layout.mine,...layout.gemMine,...layout.stoneMine])for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)blocked.add(idx(px+dx,py+dy));
      for (let dy = by0; dy <= by1; dy++) for (let dx = bx0; dx <= bx1; dx++) { const i = T(x + dx, y + dy); if (trial[i] === TREE) trial[i] = OPEN; }
      for (const t in HARBOR_PLOTS) {
        const [w, h] = HARBOR_PLOTS[t], [px,py] = plots[t] || [mx(x + HARBOR_FRAME[t][0], w), y + HARBOR_FRAME[t][1]];
        plots[t] = [px, py];
        for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) blocked.add(idx(px + k, py + j));
      }
      for(const path of Object.values(piers))if(path.some(c=>blocked.has(c)))return null;
      const start = T(x + yx, y + yy), sx = mx(x + yx) + 0.5, sy = y + yy + 0.5;
      let goal = -1, gd = Infinity;
      for (let i = 0; i < W * H; i++) if (road(i)) { const d = Math.hypot(i % W + 0.5 - sx, ((i / W) | 0) + 0.5 - sy); if (d < gd) { gd = d; goal = i; } }
      if (goal < 0) return null;
      const gx = goal % W + 0.5 - sx, gy = ((goal / W) | 0) + 0.5 - sy, len = Math.hypot(gx, gy) || 1, flip = random() < 0.5 ? 1 : -1;
      const snap = (wx, wy) => {
        for (let r = 0; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const px = Math.floor(wx) + dx, py = Math.floor(wy) + dy;
          if (!inside(px, py) || !own(px)) continue;
          const i = idx(px, py);
          if (trial[i] === WATER || trial[i] === ROCK || blocked.has(i) || lane[i] < 2.1 || riverDist(px + 0.5, py + 0.5) < 3 || ruinZone(px + 0.5, py + 0.5)) continue;
          return i;
        }
        return -1;
      };
      const path = [start];
      const leg = to => { const seg = new Set(); if (!carve(trial, [path[path.length - 1]], to, blocked, seg)) return false; for (const c of [...seg].reverse()) if (c !== path[path.length - 1]) path.push(c); return true; };
      // Two via-points, on opposite sides of the straight line, bend the track through the wood.
      HARBOR.via.forEach((t, k) => {
        const off = (k ? -flip : flip) * (HARBOR.wiggle[0] + random() * (HARBOR.wiggle[1] - HARBOR.wiggle[0]));
        const wp = snap(sx + gx * t - gy / len * off, sy + gy * t + gx / len * off);
        if (wp >= 0) leg(i => i === wp);
      });
      if (!leg(road)) return null;
      // A small dry apron, not another road over sea. A contiguous timber network joins both
      // landfalls, the actual north academy door and the start of the winding inland track.
      const apron=new Set();
      for(let dz=by0;dz<=by1;dz++)for(let dx=bx0;dx<=bx1;dx++){
        const c=T(x+dx,y+dz);if(trial[c]===OPEN&&!blocked.has(c))apron.add(c);
      }
      const doorCell=idx(plots.navy[0]+1,plots.navy[1]-1),goals=[doorCell,start,piers.shipyard[0]];
      const deck=[piers.dock[0]],deckSet=new Set(deck);
      for(const goal of goals){
        if(!apron.has(goal)||!apron.has(deck[0]))return null;
        const q=[goal],parent=new Map([[goal,-1]]);let end=-1;
        for(let j=0;j<q.length&&end<0;j++){
          const c=q[j];if(deckSet.has(c)){end=c;break;}
          for(const n of [c-1,c+1,c-W,c+W])if(apron.has(n)&&!parent.has(n)){parent.set(n,c);q.push(n);}
        }
        if(end<0)return null;
        for(let c=parent.get(end);c>=0;c=parent.get(c)){deck.push(c);deckSet.add(c);}
      }
      cells.set(trial);
      return { side, kind: side ? 'mud' : 'sand', ...plots, piers, channels, berth: berths.dock, shipBerth: berths.shipyard, yard: [mx(x + yx), y + yy], track: path, boardwalk:deck };
    };
    let site = null;
    for (let pass = 0; pass < 2 && !site; pass++) {
      const river = pass ? HARBOR.river / 2 : HARBOR.river, cands = [];
      const wet = (fx, fy) => inside(mx(fx), fy) && cells[T(fx, fy)] === WATER && terrain.sea(mx(fx) + 0.5, fy + 0.5);
      for (let y = H - HARBOR.search; y < H; y++) for (let x = 1 - bx0; x + bx1 < MID - HARBOR.reach; x++) {
        let ok = !CAMPS.some(c => Math.hypot(c.x - mx(x, 3) - 1.5, c.y - y - 1) < HARBOR.camp);
        for (let dy = by0; dy <= by1 && ok; dy++) for (let dx = bx0; dx <= bx1 && ok; dx++) {
          const fx = x + dx, fy = y + dy, cx = mx(fx) + 0.5, cy = fy + 0.5, i = T(fx, fy);
          ok = inside(mx(fx), fy) && cells[i] !== WATER && cells[i] !== ROCK && lane[i] > HARBOR.road && riverDist(cx, cy) > river && !ruinZone(cx, cy);
        }
        if (!ok || !wet(x + ox, y + oy) || (!pass && !wet(x + ox, y + oy + 1))) continue;
        cands.push([Math.hypot(x + 1.5 - door[0], y + 1 - door[1]) + random() * 1.5, x, y]);
      }
      cands.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
      for (const [, x, y] of cands.slice(0, HARBOR.tries)) if ((site = tryHarbor(x, y))) break;
    }
    if (!site) throw new Error('No harbor site, side ' + side + ', seed ' + seed);
    layout.harbor.push(site);for(const t of Object.keys(HARBOR_PLOTS))layout.plots[side][t]=[site[t]];
  }
}
// Shore ground a harbor keeps clear of boulders: its plots and berth with HARBOR.rock cells round them, and its track.
function harborNear(layout, x, y, cx, cy) {
  const r = HARBOR.rock, cell = idx(cx, cy);
  for (const h of layout.harbor || []) {
    if (h.track.includes(cell) || h.boardwalk.includes(cell) || Object.values(h.piers||{}).some(p=>p.includes(cell)) || Object.values(h.channels||{}).some(p=>p.includes(cell)) || Math.hypot(h.berth[0] + 0.5 - x, h.berth[1] + 0.5 - y) < r) return true;
    for (const t in HARBOR_PLOTS) { const [w, d] = HARBOR_PLOTS[t], [px, py] = h[t]; if (x > px - r && x < px + w + r && y > py - r && y < py + d + r) return true; }
  }
  return false;
}

// Boulders on the beach, half in the sand, half in the surf: rock cells, so nothing walks through them.
function placeShoreRocks(seed, layout, cells, lane, terrain) {
  const r = rng(seed * 577 + 3); layout.shoreRocks = [];
  for (let tries = 0; tries < 400 && layout.shoreRocks.length < 9; tries++) {
    const x = west(2 + r() * (valleyWidth - 4)), y = terrain.shoreY(x) - 0.3 - r() * 1.6, cx = Math.floor(x), cy = Math.floor(y);
    if (!inside(cx, cy) || cells[idx(cx, cy)] !== OPEN || lane[idx(cx, cy)] < 4 || riverDist(x, y) < 5) continue;
    if (layout.shoreRocks.some(o => Math.hypot(o.x - x, o.y - y) < 7) || harborNear(layout, x, y, cx, cy)) continue;
    cells[idx(cx, cy)] = ROCK;
    layout.shoreRocks.push({ x: cx + 0.5, y: cy + 0.5, size: 0.75 + r() * 0.5, seed: Math.floor(r() * 4294967296) });
  }
}
