// Turns simulation state into a lit 3D scene, then hands it to the pixelizer.
import * as THREE from '../vendor/three.module.js';
import { Pixelizer } from './post.js';
import { makeBatches, makeDynamicBatches, Pen, drawUnit, drawShip, drawBuilding, buildingArt, drawPierCell, drawBoardwalkCell, drawPortPlatform, drawFarmBed, drawGateStall, drawMine, drawMountain, drawTree, canBeForestWillow, drawStump, drawSapling, drawAnimal, drawStableAnimal, treePerch, drawPet, drawKid, TEAM, homeRoofHeight, homeVent, goodSmokeRate, goodBuildingVent, forgeVent } from './models.js';
import { islandScorch } from './habitat.js';
export { islandScorch } from './habitat.js';
import { drawCoastalWildlife } from './coastal-view.js';
import { drawWildlife, wildEvent } from './wildview.js';
import { drawMountainGoats } from './mountain-goats.js';
import { W, H, MID, TREE, WATER, idx, rng, distToLane, riverX, riverHalf, bankHalf, isleHalf, ISLE, DUEL_STANDS, standEdge, BRIDGES, bridgeOpen, COURT, PIT, GARDEN, courtCells, RIVER, ALPINE_SOURCE, ALPINE_LEVELS, alpineWaterLevel, POOLS, poolDist, riverDist, shoreDist, onIsland } from './map.js';
import { GOOD, EVIL, RULES, TECH, GOD, BUILDINGS } from './data.js';
import { dress } from './dress.js';
import { groundY, baseGroundY, meadowSupportY, meadowGroundY, setMeadowField, getMeadowField, meadowRayPoint, boardwalkBaseY, pierBaseY, legacyUnitSupportY, unitSupportY, landActorSupportY, buildingSupportY, buildingDoorSupportY } from './ground.js';
import { meadowRelief } from './meadow-relief.js';
import { RELIEF_VERT_DECL, RELIEF_VERT_MAIN, RELIEF_FRAG_DECL, RELIEF_FRAG_MAIN } from './relief-cue.js';
export { groundY } from './ground.js'; // backwards-compatible view/test export
import { shore, shoreProfile, evilRiverMarshProfile, evilRiverMarsh, evilRiverWoodPlan, drawEvilRiverWrack, marshProfile, marshBank, swampCoast } from './shore.js';
import * as WX from './weather.js';
import { WEAR, PASTURE_WEAR } from './sim.js';
import { NAVAL } from './naval.js';

// The stone street mask is the simulation's: the civic squares from the start, then only tiles a worker has
// finished laying (sim.street, sim.streetLog). sync() copies just the tiles laid since the last look into the small
// mask texture's bytes and reports whether anything changed; the ground mesh is never rebuilt for a street.
// Good's gate garden: forecourt cells beside the central walk, nearest the gate. Drawn as lawn and beds, never stone.
export function gardenCells(court) {
  const out = new Set();
  for (const i of courtCells(court)) {
    const u = (i % W + 0.5 - court.face) * court.dir, v = Math.abs(Math.floor(i / W) + 0.5 - court.axis);
    if (u >= 0 && u < GARDEN.depth) out.add(i);
  }
  return out;
}
// Decorative land immediately outside each keep, respecting actual reserved future lots and street/door access.
export function keepYardCells(sim,s) {
  const out=new Set(),k=sim.sides[s].keep,pm=sim.plotMask(),M=sim.map,cx=k.x+k.w/2,cz=k.y+k.h/2;
  for(let y=Math.max(0,k.y-4);y<Math.min(H,k.y+k.h+4);y++)for(let x=Math.max(0,k.x-4);x<Math.min(W,k.x+k.w+4);x++){
    const i=idx(x,y),dx=Math.abs(x+.5-cx),dz=Math.abs(y+.5-cz),rad=Math.hypot(dx,dz);
    if(M.cells[i]===0&&!pm[i]&&rad>1.85&&rad<GARDEN.radius+.35&&Math.min(dx,dz)>.68)out.add(i);
  }
  return out;
}
// Small beds follow the castle walls rather than tracing a circle. Their
// physical placements are independent of the terrain paint and must never
// occupy a paid/planned street, actual gate throat or future lot.
export function keepGardenPockets(sim,s){
  const K=sim.sides[s].keep,cx=K.x+K.w*.5,cz=K.y+K.h*.5,
    R=rng(sim.map.seed*991+731+s*3449),out=[];
  const tracks=new Set([...(sim.layout.mineTracks||[]).flat(),...(sim.layout.forestryTracks||[]).flat(),
    ...(sim.layout.millTracks||[]).flat(),...(sim.layout.harbor||[]).flatMap(h=>[...(h.track||[]),...(h.boardwalk||[])])]);
  const groups=[[],[],[],[]];
  for(const i of keepYardCells(sim,s)){
    const x=i%W+.5,z=(i/W|0)+.5,dx=x-cx,dz=z-cz;
    if(Math.min(Math.abs(dx),Math.abs(dz))<1.15||Math.hypot(dx,dz)>GARDEN.radius-.54||sim.block[i]||sim.street[i]||sim.streetPlan[i]||sim.square[i]||sim.streetParent[i]>=0||tracks.has(i))continue;
    // Favor wall-aligned corner beds. Irregular choice/spacing leaves open
    // grass or mud between them; no line of objects follows the old radius.
    const q=(dx>0?1:0)+(dz>0?2:0),score=Math.abs(Math.min(Math.abs(dx),Math.abs(dz))-2)+R()*.85;
    groups[q].push({i,x,z,dx,dz,score,seed:R()});
  }
  for(const group of groups){
    group.sort((a,b)=>a.score-b.score);
    for(const t of group){
      if(out.filter(p=>(p.dx>0)===(t.dx>0)&&(p.dz>0)===(t.dz>0)).length>=2)break;
      if(out.some(p=>Math.hypot(p.x-t.x,p.z-t.z)<1.28))continue;
      out.push({...t,ry:Math.abs(t.dx)>Math.abs(t.dz)?Math.PI/2:0});
    }
  }
  return out;
}
// Fine planted pockets occupy only existing protected garden land, never a
// gate, future plot, drill square or a worker's paid/planned street.
export function civicPockets(sim){
  const C=sim.layout.court[0],mask=sim.plotMask(),r=rng(sim.map.seed*4591+81),out=[];
  const K=sim.sides[0].keep,cx=K.x+K.w*.5,cz=K.y+K.h*.5;
  const browse=new Set((sim.layout.gateStalls?.[0]||[]).map(t=>t.front));
  for(const i of gardenCells(C)){
    const x=i%W+.5,z=(i/W|0)+.5,u=(x-C.face)*C.dir,v=Math.abs(z-C.axis),rad=Math.hypot(x-cx,z-cz);
    if(u<2.3||u>=GARDEN.depth-1.6||v<1.55||v>COURT.half-.35||rad<GARDEN.radius-.2||
      mask[i]||sim.map.cells[i]!==0||sim.block[i]||sim.street[i]||sim.streetPlan[i]||sim.streetParent[i]>=0||sim.square[i])continue;
    const pocket={cell:i,x:x+(r()-.5)*.14,z:z+(r()-.5)*.14,seed:r(),v};
    if(!browse.has(i))out.push(pocket); // preserve every other planted pocket and its seeded appearance
  }
  return out;
}
function townPavement(sim) {
  const mask = new Uint8Array(W * H), garden = new Set(sim.layout.court.flatMap(c=>[...gardenCells(c)]));
  for (let i = 0; i < mask.length; i++) mask[i] = sim.street[i] ? 255 : 0;
  let seen = sim.streetLog.length, rev = sim.streetRev;
  function sync() {
    if (sim.streetRev === rev) return false;
    const log = sim.streetLog;
    for (; seen < log.length; seen++) mask[log[seen]] = 255;
    rev = sim.streetRev; return true;
  }
  // Keep long-lived traffic on the gold run earthen. The mask changes only
  // the material; the simulation still determines the shape of every footpath.
  const goldRun = new Uint8Array(W * H);
  for (const { keep, mine } of sim.sides) {
    const ax = keep.x + keep.w / 2, ay = keep.y + keep.h / 2;
    const dx = mine.x + 1 - ax, dy = mine.y + 1 - ay;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const rx = x + .5 - ax, ry = y + .5 - ay;
      const t = Math.max(0, Math.min(1, (rx * dx + ry * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(rx - t * dx, ry - t * dy) <= 4) goldRun[idx(x,y)] = 1;
    }
  }
  return { mask, sync, goldRun, garden };
}
// Wear to texels. Walking only ever wears earth, however long a road is used (the sim's paved cells included): every
// texel stops short of the shader's cobble level, so only worker-laid street stone is ever drawn as stone.
export const WEAR_TOP = 246;
export function wearTexels(w, px) { for (let i = 0; i < px.length; i++) px[i] = Math.min(WEAR_TOP, w[i] * 255); return px; }

// A real cardinal track is a connected centreline, not a row of painted
// square cells. Feather only across its width, never at an internal seam.
export function trackRibbonWeight(track,x,z,grain=0){
  if(x<0||z<0||x>=W||z>=H)return 0;
  const cx=x|0,cz=z|0,i=idx(cx,cz);
  if(!track.has(i))return 0;
  const dx=x-cx-.5,dz=z-cz-.5;
  const west=cx>0&&track.has(i-1),east=cx<W-1&&track.has(i+1);
  const north=cz>0&&track.has(i-W),south=cz<H-1&&track.has(i+W);
  let d=Math.hypot(dx,dz);
  if(west!==east&&north!==south){
    // A quarter arc meets both real edge midpoints tangentially and rounds
    // an elbow without painting outside the reserved route cells.
    d=Math.abs(Math.hypot(dx-(east?.5:-.5),dz-(south?.5:-.5))-.5);
  }else{
    if(dx<0?west:east)d=Math.min(d,Math.abs(dz));
    if(dz<0?north:south)d=Math.min(d,Math.abs(dx));
  }
  return 1-smooth(.16,.41,d+Math.max(-.025,Math.min(.025,grain)));
}

const PITCH = 0.92, PAD = 9, DAY = 210, KEEP_TOP = 4.4; // keep roofline in world units, for picking
const FIT = 6, NEAR = 9, NORTH_VIEW=20; // widest view: the whole valley with FIT/2 of border either way, clear of the HUD; closest: NEAR tiles tall
const CAM = 400; // the camera stands this far back along its line of sight, so the far scenery never meets its near or far plane
const BEYOND = '#0c1a16'; // the clear colour; the backdrop (mountains, wood and sea) covers it at every zoom and pan
export const FIXED_CAP = 28000; // instances per fixed batch (trees, bridges, crags, ground dress): room for the whole valley, checked in tools/test.mjs
// The backdrop: lattice step and reach past the map on every side, enough for a portrait phone's far view.
export const BACK = { step: 3, x: 150, z: 240 };
export const roofOf = b => b.type === 'keep' ? KEEP_TOP : b.type === 'tower' ? 3.4 : b.type === 'home' ? homeRoofHeight(b) : b.type==='dock'?1.78:b.type==='shipyard'?2.38:b.type==='navy'?2.35:b.type==='forestry'?1.91:b.type==='academy'?3.34:b.type==='wall'?(b.s?1.36:1.26):b.type==='mill'?(b.s?4.23:5.39):2.4; // drawn height of each building, for picking and markers
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const islandSiltPhase=seed=>(seed%997)*.037;
// The shore raster and inner-river shader share the same along-bank arcs.
export function islandSiltArc(z,seed){const ph=islandSiltPhase(seed);return smooth(.05,.64,.64*Math.sin(z*.51+ph+.55*Math.sin(z*.19+ph))+.36*Math.sin(z*.87-ph*1.5));}
// Screen-relative impact locality, independent of pan and zoom. No shake beyond the central 55% of view radius.
export function impactWeight(look, zoom, aspect, x, z) {
  if(!look || !Number.isFinite(x) || !Number.isFinite(z) || !(zoom>0&&aspect>0))return 0;
  const distance=Math.hypot((x-look.x)/(zoom*aspect*.5),(z-look.y)*Math.sin(PITCH)/(zoom*.5));
  return 1-smooth(.16,.55,distance);
}

// Where the river reaches the open sea, down its middle.
function mouthZ(T) { let z = H - 12; for (let k = 0; k < 40 && z < H + 20; k++) { if (z > T.shoreY(riverX(z)) - 0.5) break; z += 0.5; } return z; }
// Every water surface in one mesh: two ribbons that follow the banks and divide at the island, the island's backwaters,
// and the sea. Distances travel with the vertices (aEdge) so the animated foam follows every bank and shore; on the sea
// aEdge.y tags the sea (+100) or still backwater (+200), separating their surface character.
export function waterSurface(T) {
  const positions = [], edges = [], coast = [], seaFoam = [], indices = [], z0 = ALPINE_SOURCE, z1 = mouthZ(T);
  for (const side of [-1, 1]) {
    for (let row = 0; row <= (z1 - z0) * 8; row++) {
      const y = row / 8 + z0, x = riverX(y), inner = isleHalf(y), outer = bankHalf(y);
      const i = positions.length / 3;
      for (const offset of [inner, outer]) positions.push(x + side * offset, -0.3 + alpineWaterLevel(y), y);
      edges.push(inner > 0 ? 0 : outer, outer - inner, outer - inner, 0);coast.push(-1000,0,-1000,0);seaFoam.push(0,0,0,0,0,0);
      if (row) indices.push(i - 2, i, i - 1, i - 1, i, i + 1);
    }
  }
  // Draw the exact rounded capsule shore of the connected cove. An old unrotated ellipse left
  // a false dry gap across the diagonal inlet; this fan follows both endpoint semicircles and the straight banks.
  for(const [ax,ay,bx,by,r] of POOLS){
    const c=positions.length/3,mx=(ax+bx)/2,my=(ay+by)/2,theta=Math.atan2(by-ay,bx-ax),radius=r+.18;
    positions.push(mx,-.31,my);edges.push(r,200+r);coast.push(-1000,0);seaFoam.push(0,0,0);
    const boundary=[],n=18;
    for(const [x,z,base] of [[bx,by,theta-Math.PI/2],[ax,ay,theta+Math.PI/2]])
      for(let k=0;k<=n;k++){const a=base+k*Math.PI/n;boundary.push([x+Math.cos(a)*radius,z+Math.sin(a)*radius]);}
    boundary.push(boundary[0]);
    for(let k=0;k<boundary.length;k++){const [x,z]=boundary[k],e=Math.max(0,-poolDist(x,z));positions.push(x,-.31,z);edges.push(e,200+e);coast.push(-1000,0);seaFoam.push(0,0,0);if(k)indices.push(c,c+k,c+k+1);}
  }
  // The sea: fine near the map, coarse out to the horizon of a portrait view.
  const xs = [], zs = [], zTop = Math.min(...Array.from({ length: 49 }, (_, k) => T.shoreY(-PAD + k * (W + PAD * 2) / 48))) - 2.5;
  for (let x = -BACK.x; x < -PAD - 6; x += 6) xs.push(x);
  for (let x = -PAD - 6; x <= W + PAD + 6; x += 0.5) xs.push(x);
  for (let x = W + PAD + 12; x <= W + BACK.x; x += 6) xs.push(x);
  for (let z = zTop; z < H + PAD + 6; z += 0.5) zs.push(z);
  for (let z = H + PAD + 6; z <= H + BACK.z; z += 4) zs.push(z);
  const s0 = positions.length / 3;
  const coastRows=xs.map(x=>({x,z:T.shoreY(x),mud:marshBank(x,T)*(.76+.24*marshProfile(x,T.seed)),line:coastWaterline(T,x)}));
  for(let j=0;j<coastRows.length;j++){
    const c=coastRows[j],a=coastRows[Math.max(0,j-1)],b=coastRows[Math.min(coastRows.length-1,j+1)];
    c.slope=a.line.valid&&b.line.valid?(b.line.z-a.line.z)/Math.max(.01,b.x-a.x):0;
  }
  const foamSample=new Float32Array(3);
  for (const z of zs) for (const {x,z:shoreZ,mud,line,slope} of coastRows) {
    positions.push(x, -0.31, z); // a hair under the river's ribbons where the two meet in the estuary
    const stackEdge=T.seaStackEdge?.(x,z)??Infinity;
    const e = Math.min(stackEdge,Math.max(0, Math.max(-riverDist(x, z), z - shoreZ)));
    edges.push(e,100+e);coast.push(z-shoreZ,mud);
    // A mainland breaker and an isolated stack's contact foam are not the same distance.
    // Keep the legacy river edge attributes intact; the sea uses this separate static field.
    coastFoamSupport(T,x,z,line,slope,stackEdge,foamSample);
    seaFoam.push(foamSample[0],foamSample[1],foamSample[2]);
  }
  const nx = xs.length;
  for (let j = 1; j < zs.length; j++) for (let i = 1; i < nx; i++) {
    const a = s0 + (j - 1) * nx + i - 1, b = a + 1, c = a + nx, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 2));
  geo.setAttribute('aCoast',new THREE.Float32BufferAttribute(coast,2));
  geo.setAttribute('aSeaFoam',new THREE.Float32BufferAttribute(seaFoam,3));
  geo.setIndex(indices);
  return geo;
}
// The visual sea line is the measured terrain/water intersection, not the
// nominal coastline or cell boundary. Rocky capes can project farther seaward.
export function coastWaterline(T,x){
  const origin=T.shoreY(x),water=-.3,step=.25;
  let z=origin-1.75,prev=groundY(T,x,z);
  if(prev<water)return {z,valid:false};
  for(let k=1;k<=48;k++){
    const q=z+step,h=groundY(T,x,q);
    if(h<=water&&prev>water){
      let lo=z,hi=q;
      for(let j=0;j<5;j++){const mid=(lo+hi)*.5;if(groundY(T,x,mid)>water)lo=mid;else hi=mid;}
      return {z:(lo+hi)*.5,valid:true};
    }
    prev=h;z=q;
  }
  return {z:origin,valid:false};
}
// Measured mainland shore-normal distance and independent, localized stack foam.
 // The latter is a narrow contact response to the real terrain/water level set;
 // it cannot create a second, third or fourth contour circling a distant stack.
export function coastFoamSupport(T,x,z,line=coastWaterline(T,x),slope=0,stackEdge=T.seaStackEdge?.(x,z)??Infinity,out=new Float32Array(3)){
  out[0]=(z-line.z)/Math.sqrt(1+slope*slope);
  out[1]=0;out[2]=Number(line.valid);
  if(stackEdge<1.65){
    const h=groundY(T,x,z),dx=groundY(T,x+.28,z)-groundY(T,x-.28,z),dz=groundY(T,x,z+.28)-groundY(T,x,z-.28);
    const grade=Math.hypot(dx,dz)/.56;
    const contact=Math.abs(h+.3)/Math.max(.16,grade);
    out[1]=(1-smooth(.07,.58,contact))*(1-smooth(.65,1.60,stackEdge))*smooth(.16,.65,T.coastalRelief(x,z));
  }
  return out;
}
// A broad irregular swash on soft sediments, narrow around exposed bedrock.
// Visual reach only; no navigation/support elevations change.
export function coastSwashReach(T,x,z){
  const cape=T.rockCapeStrength(x,z),mud=marshBank(x,T);
  const edge=1-smooth(.10,.72,cape);
  return .78+edge*(2.35-.86*mud)*(.84+.16*Math.sin(x*.29+T.seed*.037));
}
const SWASH_OFFSETS=[-3.4,-2.95,-2.45,-1.95,-1.45,-.97,-.50,-.08,.32,.78,1.43,2.35];
// One narrow conformal ribbon, only drawn within a few feet of the coast.
// Fade across the actual waterline and close around exposed cape toes;
// no plane or square shoreline, no new physics or terrain modifications.
export function coastSwashGeometry(map){
  const T=map.terrain,positions=[],params=[],normals=[],indices=[],N=Math.ceil((W+12)*3),rows=11;
  const ports=(map.layout.harbor||[]).flatMap(h=>[h.dock[0]+1.5,h.shipyard[0]+1.5]),step=(W+12)/N;
  const lines=Array.from({length:N+1},(_,i)=>coastWaterline(T,-6+i*(W+12)/N));
  for(let i=0;i<=N;i++){
    const x=-6+i*(W+12)/N,line=lines[i],z0=line.z;
    const lo=Math.max(0,i-1),hi=Math.min(N,i+1),slope=lines[lo].valid&&lines[hi].valid?(lines[hi].z-lines[lo].z)/((hi-lo)*step):0;
    const normalScale=1/Math.hypot(1,slope);
    const cape=T.rockCapeStrength(x,z0-.15),mud=marshBank(x,T)*(.76+.24*marshProfile(x,T.seed));
    const inlet=(1-smooth(3.0,8.5,Math.abs(x-riverX(z0))))*(1-smooth(.08,.75,cape));
    const nearPort=ports.reduce((m,p)=>Math.max(m,1-smooth(2.2,9,Math.abs(x-p))),0);
    const exposure=(.74+.24*cape)*(1-.38*mud)*(1-.32*nearPort),reach=coastSwashReach(T,x,z0-.15);
    const fade=Number(line.valid)*(1-inlet)*smooth(-5,0,x)*(1-smooth(W,W+5,x));
    for(let j=0;j<=rows;j++){
      const d=SWASH_OFFSETS[j],z=z0+d,h=groundY(T,x,z);
      positions.push(x,Math.max(-.275,h+.048),z);
      params.push(d,exposure,mud,fade*(1-smooth(.34,.98,h+.3))*smooth(-reach-.15,-reach+.40,d));normals.push(d*normalScale);
      if(i&&j){const k=i*(rows+1)+j;indices.push(k-rows-2,k-rows-1,k-1,k-rows-1,k,k-1);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('aWash',new THREE.Float32BufferAttribute(params,4));geo.setAttribute('aWashNormal',new THREE.Float32BufferAttribute(normals,1));geo.setIndex(indices);return geo;
}
// The very same shore-normal packet travels in both materials. The seaward
// crest reaches d=0 when phase wraps; the sheet then runs inland, lingers,
// and drains back rather than displaying an independent moving land stripe.
export const COAST_WAVE_RATE=.29;
export function coastWavePhase(x,d,flow){
  const bend=.15*Math.sin(x*.33+Math.sin(x*.11+flow*.035)*1.45)+.075*Math.sin(x*.97+flow*.03)+x*.019;
  const p=flow*COAST_WAVE_RATE+d*.29+bend;return p-Math.floor(p);
}
export function coastSwashFront(x,flow,exposure,rain=0,wind=0){
  const phase=coastWavePhase(x,0,flow),surge=smooth(0,.30,phase)*(1-smooth(.34,.86,phase));
  const power=Math.max(.16,Math.min(1,exposure*(.85+.45*rain+.12*wind)));
  return .13-2.95*power*surge+.11*Math.sin(x*2.1+flow*.19);
}
const COAST_WAVE_FIELD=`
 float coastPhase(float x,float d,float flow){
   float bend=.15*sin(x*.33+sin(x*.11+flow*.035)*1.45)+.075*sin(x*.97+flow*.03)+x*.019;
   return fract(flow*${COAST_WAVE_RATE.toFixed(2)}+d*.29+bend);
 }
 float coastSet(float x,float flow){
   return smoothstep(-.51,.71,.64*sin(x*.52+flow*.13+sin(x*.18)*1.7)+.36*sin(x*1.31-flow*.11));
 }
 float coastLace(vec2 p,float flow){
   float grain=.50*sin(p.x*9.1+p.y*6.8+sin(p.x*2.7)*1.4)+.30*sin(p.x*15.7-p.y*11.2-flow*.44)+.20*sin(p.y*18.7+p.x*4.3);
   return smoothstep(-.23,.64,grain);
 }
 float coastCrest(float phase){
   float d=min(phase,1.-phase);
   return 1.-smoothstep(.022,.105,d);
 }
 float coastFront(float x,float phase,float power,float flow){
   float surge=smoothstep(0.,.30,phase)*(1.-smoothstep(.34,.86,phase));
   return .13-2.95*power*surge+.11*sin(x*2.1+flow*.19);
 }
`;
function coastSwashMaterial(uniforms){
 return new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms,
   vertexShader:`attribute vec4 aWash; attribute float aWashNormal; varying vec4 vWash; varying float normalD; varying vec2 q; void main(){vWash=aWash;normalD=aWashNormal;q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec4 vWash; varying float normalD; varying vec2 q; uniform float flow,rain,flash; uniform vec2 wind; uniform vec3 sun;
   ${COAST_WAVE_FIELD}
   void main(){
     float d=vWash.x,ex=vWash.y,mud=vWash.z,valid=vWash.w;
     if(valid<.01)discard;
     float phase=coastPhase(q.x,0.,flow),packet=coastSet(q.x,flow),lace=coastLace(q,flow);
     float retreat=smoothstep(.34,.82,phase);
     float power=clamp(ex*(.85+.45*rain+.12*length(wind)),.16,1.);
     float front=coastFront(q.x,phase,power,flow);
     float scallop=.11*sin(q.x*5.3+q.y*2.1)+.07*sin(q.x*9.7-q.y*4.6);
     float offset=normalD-front+scallop,crest=1.-smoothstep(.034,.26,abs(offset));
     float fingers=(.28+.72*packet)*(.45+.55*lace);
     float sheet=smoothstep(-.16,.26,offset)*(1.-smoothstep(.12,1.65,d));
     // A translucent-looking sheet lets the dark soaked substrate show through.
     // Its leading broken froth disappears first, then residual lace drains out.
     float ebb=sheet*(.48+.52*fingers)*(1.-.55*retreat);
     float remnant=(1.-smoothstep(.08,.55,abs(offset-.42)))*retreat*lace*(.30+.70*packet);
     float foam=clamp(crest*fingers*(1.-retreat*.64)+remnant*.38,0.,1.);
     float fade=valid*(1.-smoothstep(1.45,2.35,d))*smoothstep(-3.40,-2.95,d);
     vec3 wet=mix(mix(vec3(.15,.20,.145),vec3(.074,.24,.235),smoothstep(-1.55,.55,normalD)),vec3(.105,.165,.085),mud);
     vec3 froth=mix(vec3(.70,.84,.82),vec3(.40,.50,.34),mud);
     float opacity=fade*(ebb*.36+foam*(.72+.14*power))*(1.-mud*.42);
     if(opacity<.015)discard;
     gl_FragColor=vec4(mix(wet,froth,foam)*sun+flash*.08,opacity);
   }`});
}
// Match the complete riverX() centreline, including the northwest bend of the high loch.
const RIVER_CENTER = `float waterCenter(float z){return $MID+$AMP*sin((z-$HM)*$K)-16.*(1.-smoothstep(-3.,9.,z))-22.*(1.-smoothstep(-85.,-3.,z));}`
  .replace('$MID',MID.toFixed(3)).replace('$AMP',RIVER.amp.toFixed(3)).replace('$HM',(H/2).toFixed(3)).replace('$K',RIVER.k.toFixed(3));
const POISON_FIELD = RIVER_CENTER+`
float poisonField(vec2 q,float clock,vec3 mouth){
  float center=q.x-waterCenter(q.y);
  float swirl=sin(q.y*.25-clock*.14+sin(center*.4)*.72)+.25*sin(q.y*.63-clock*.22);
  float spread=max(mouth.z,1.)*(.7+smoothstep(mouth.y-14.,mouth.y+13.,q.y)*1.7);
  float width=1.9+6.5*(1.-smoothstep(-2.,7.7,q.y))+4.*(1.-smoothstep(12.,24.,abs(q.y-$HM)));
  float inland=smoothstep(-width,width,center+swirl*.42);
  float bankLimit=1.-smoothstep(spread*1.7,spread*3.10,abs(q.x-mouth.x));
  inland*=mix(1.,bankLimit,smoothstep(mouth.y-9.,mouth.y+1.,q.y));
  float down=max(0.,q.y-mouth.y), dx=q.x-mouth.x-down*.44+swirl*.55;
  float fan=smoothstep(-spread*.26,spread*.56,dx)*(1.-smoothstep(spread*1.15,spread*3.10,dx));
  float estuary=smoothstep(mouth.y-12.,mouth.y+9.,q.y);
  float sink=1.-smoothstep(mouth.y+7.,mouth.y+36.,q.y);
  float legacy=mix(inland,fan,estuary)*sink;
  // A coastal plume joins the entire eastern sea. Limit the down-current drift
  // rather than ending the green field with a rectangular offshore cutoff.
  float sweep=down*.44/(1.+down*.045);
  float tide=2.8*sin(q.y*.11+clock*.055)+1.3*sin(q.y*.31-clock*.075);
  float east=smoothstep(0.,3.,center)*smoothstep(-spread*.2,spread*.85+4.,q.x-mouth.x-sweep+tide)*estuary;
  return mix(legacy,1.,east);
}`.replace('$HM',(H/2).toFixed(3));
export function waterPoison(x,z,clock,mouth){
  const center=x-riverX(z),swirl=Math.sin(z*.25-clock*.14+Math.sin(center*.4)*.72)+.25*Math.sin(z*.63-clock*.22);
  const spread=Math.max(mouth[2],1)*(.7+smooth(mouth[1]-14,mouth[1]+13,z)*1.7);
  const width=1.9+6.5*(1-smooth(-2,7.7,z))+4*(1-smooth(12,24,Math.abs(z-H/2)));
  const bankLimit=1-smooth(spread*1.7,spread*3.10,Math.abs(x-mouth[0]));
  const inland=smooth(-width,width,center+swirl*.42)*lerp(1,bankLimit,smooth(mouth[1]-9,mouth[1]+1,z)),dx=x-mouth[0]-Math.max(0,z-mouth[1])*.44+swirl*.55;
  const fan=smooth(-spread*.26,spread*.56,dx)*(1-smooth(spread*1.15,spread*3.10,dx));
  const estuary=smooth(mouth[1]-12,mouth[1]+9,z),legacy=lerp(inland,fan,estuary)*(1-smooth(mouth[1]+7,mouth[1]+36,z));
  const down=Math.max(0,z-mouth[1]),sweep=down*.44/(1+down*.045),tide=2.8*Math.sin(z*.11+clock*.055)+1.3*Math.sin(z*.31-clock*.075);
  const east=smooth(0,3,center)*smooth(-spread*.2,spread*.85+4,x-mouth[0]-sweep+tide)*estuary;
  return lerp(legacy,1,east);
}
// The high alpine lake is frozen across its rear, with a broken calving front.
// Parameter u follows the actual bank; the static decoration never changes cells.
export function iceShelfFront(u){
  return -9.6+2.15*Math.sin(u*4.7+.6)+1.14*Math.sin(u*13.8-1.1)+.55*Math.sin(u*31.1+.4);
}
export function iceShelfCovered(x,z,margin=0){
  const u=(x-riverX(z))/bankHalf(z);return Math.abs(u)<=1&&z<=iceShelfFront(u)+margin;
}
export function alpineShelfGeometry(){
  const cols=84,rows=100,positions=[],ice=[],indices=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols*2-1,front=iceShelfFront(u),f=j/rows,z=front-(front-ALPINE_SOURCE)*(1-f)**1.65;
    const x=riverX(z)+u*bankHalf(z),water=alpineWaterLevel(z)-.30;
    const near=1-smooth(.0,2.8,front-z),rough=.027*Math.sin(x*1.9+z*.82)+.019*Math.sin(x*3.2-z*1.47);
    positions.push(x,water+.18+rough*(1-near*.65),z);ice.push(front-z,0,u);
    if(i&&j){const n=j*(cols+1)+i;indices.push(n-cols-2,n-1,n-cols-1,n-1,n,n-cols-1);}
  }
  // A vertical broken ice face dips below the original water level. Duplicate
  // these vertices so cracks/lighting on the cap do not stretch down the lip.
  const base=positions.length/3;
  for(let i=0;i<=cols;i++){
    const u=i/cols*2-1,z=iceShelfFront(u),x=riverX(z)+u*bankHalf(z),y=alpineWaterLevel(z)-.30;
    const rough=.027*Math.sin(x*1.9+z*.82)+.019*Math.sin(x*3.2-z*1.47);
    positions.push(x,y+.18+rough*.35,z,x,y-.24,z);ice.push(0,1,u,0,2,u);
    if(i){const n=base+i*2;indices.push(n-2,n-1,n,n-1,n+1,n);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('aIce',new THREE.Float32BufferAttribute(ice,3));geo.setIndex(indices);return geo;
}
function alpineShelfMaterial(uniforms){
  return new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms,
    vertexShader:`attribute vec3 aIce; varying vec3 vIce,vShelf; void main(){vIce=aIce;vShelf=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 vIce,vShelf;uniform vec3 sun,mouth;uniform float flash;${POISON_FIELD}
    void main(){
      vec2 q=floor(vShelf.xz*8.)/8.;float toxin=poisonField(q,0.,mouth);
      float ridge=.57*sin(q.x*.73+q.y*.42+sin(q.y*.21)*1.6)+.43*sin(q.x*.31-q.y*.71+sin(q.x*.18)*1.7);
      float veins=1.-smoothstep(.025,.13,abs(sin(q.x*.35+q.y*.23+1.2*sin(q.y*.29)+.25*sin(q.x*1.15))));
      veins*=smoothstep(-.4,.7,sin(q.y*.49+q.x*.21)+.24*sin(q.x*.73));
      float splits=1.-smoothstep(.035,.15,abs(sin(q.x*.22-q.y*.51+.8*sin(q.x*.31)+.29*sin(q.y*.93))));
      splits*=smoothstep(.0,.75,sin(q.x*.64-q.y*.38)+.25*sin(q.y*1.37));
      float edge=1.-smoothstep(.12,2.6,vIce.x),crack=max(veins*.62,splits*(.28+.52*edge));
      vec3 clear=mix(vec3(.54,.79,.98),vec3(.92,.98,1.),smoothstep(-.8,.9,ridge));
      vec3 sick=mix(vec3(.59,.81,.73),vec3(.93,.98,.94),smoothstep(-.8,.9,ridge));
      vec3 c=mix(clear,sick,toxin*.70);
      vec3 fissure=mix(vec3(.13,.34,.48),vec3(.27,.45,.35),toxin*.75);
      c=mix(c,fissure,clamp(crack*.29+edge*.14,0.,.43));
      float snow=smoothstep(.47,.96,ridge)*smoothstep(.02,.4,vIce.x);
      c=mix(c,vec3(.92,.95,.96),snow*.4);
      if(vIce.y>.5){
        float lip=clamp(2.-vIce.y,0.,1.);
        vec3 blue=mix(vec3(.25,.43,.59),vec3(.55,.73,.84),lip),green=mix(vec3(.24,.43,.33),vec3(.61,.78,.69),lip);
        c=mix(blue,green,toxin*.75)*(1.-.19*crack);
      }
      gl_FragColor=vec4(c*sun+flash*.10,1.);
    }`});
}
// A translucent animated whitewater sheet lies over the real raised water mesh. Its per-vertex slope is
// derived from the physical drops, so the froth travels over the cliffs and gathers at each plunge pool.
// Bedrock in the actual mountain stream. These boulders are embedded into
// measured riverbed, emerge a little over the water surface, and stay clear
// of the banks and normal lower river/boat routes. Separate seed stream.
export function streamBoulders(map){
  const T=map.terrain,r=rng(map.seed*6991+1933),rocks=[];
  const sites=[[7.15,-.52],[7.85,.38],[8.45,-.16],[9.35,.57],[9.80,-.64],[10.55,.07],
    [11.28,-.48],[11.92,.50],[12.49,-.12],[13.25,.63],[14.05,-.56],[14.72,.18],[15.51,-.35],[16.39,.48]];
  for(const [zz,uu]of sites){
    const z=zz+(r()-.5)*.28,u=uu+(r()-.5)*.16,x=riverX(z)+u*bankHalf(z),cell=idx(x|0,z|0);
    const water=alpineWaterLevel(z)-.3,bed=groundY(T,x,z);
    const slope=Math.abs(alpineWaterLevel(z+.10)-alpineWaterLevel(z-.10))/.20;
    const w=.78+r()*.57,l=(.54+r()*.42)/(1+.32*slope);
    if(map.cells[cell]!==WATER||shoreDist(x,z)>-.65||bed>=water-.12||distToLane(x,z)<2.5+w*.45||
      rocks.some(b=>Math.hypot(x-b.x,z-b.z)<(b.w+w)*.45))continue;
    const y=bed-.11,h=water-y+.18+r()*.56+Math.min(.28,slope*.07);
    rocks.push({x,z,y,w,l,h,ry:r()*6.28,kind:r()*3|0,side:u<0?-1:1,moss:r()*.55,water,bed});
  }
  return rocks;
}
export function waterfallGeometry(rocks=[]) {
  const vertices=[],crest=[],eddies=[],indices=[],cols=32,rows=152,z0=6.6,z1=17.25;
  for(let j=0;j<=rows;j++){
    const z=z0+(z1-z0)*j/rows,slope=Math.abs(alpineWaterLevel(z+.06)-alpineWaterLevel(z-.06))/.12;
    const pool=ALPINE_LEVELS.reduce((p,[,end])=>Math.max(p,Math.exp(-(((z-end-.35)/.65)**2))),0);
    for(let i=0;i<=cols;i++){
      const u=i/cols*2-1,x=riverX(z)+u*bankHalf(z)*.94;
      vertices.push(x,alpineWaterLevel(z)-.235,z);crest.push(u,Math.min(1,slope*.39),pool);
      let bow=0,wake=0;
      for(const b of rocks){
        const dx=x-b.x,dz=z-b.z,rx=b.w*.58,rz=b.l*.63,dd=Math.hypot(dx/rx,dz/Math.max(.22,rz));
        // A narrow foamy collar upstream and to either side, and a widening
        // V-shaped wake downstream; wash flows around the true rock center.
        bow=Math.max(bow,(1-smooth(.90,1.55,dd))*smooth(.40,.85,dd)*(1-smooth(.12,.62,dz)));
        const spread=rx*.62+Math.max(0,dz)*.24,arm=Math.abs(Math.abs(dx)-spread);
        wake=Math.max(wake,(1-smooth(.10,.40,arm))*smooth(-.20,.24,dz)*(1-smooth(.8,1.85,dz)));
      }
      eddies.push(bow,wake);
      if(j&&i){const k=j*(cols+1)+i;indices.push(k-cols-2,k-1,k-cols-1,k-1,k,k-cols-1);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('rapids',new THREE.Float32BufferAttribute(crest,3));geo.setAttribute('eddies',new THREE.Float32BufferAttribute(eddies,2));geo.setIndex(indices);return geo;
}
function waterfallMaterial(uniforms){
  return new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,uniforms,
    vertexShader:`attribute vec3 rapids; attribute vec2 eddies; varying vec2 vEddy; varying vec3 vRapid; varying vec3 vFall; void main(){vRapid=rapids;vEddy=eddies;vFall=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float flow,flash; uniform vec3 sun,mouth; varying vec2 vEddy; varying vec3 vRapid; varying vec3 vFall;${POISON_FIELD}
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){
        vec2 q=floor(vFall.xz*12.)/12.;float u=floor(vRapid.x*20.)/20.;
        float strength=vRapid.y,pool=vRapid.z;
        // Broad advecting ribbons leave blue/green channels between falling
        // whitewater, with finer strands carried through the same downflow.
        float braid=u+.035*sin(q.y*2.5+u*6.)+.022*sin(q.y*6.2-u*21.)+.020*sin(q.x*2.7+q.y*1.3);
        float ribbon=sin(braid*17.+sin(q.y*2.1-flow*3.1)*1.1)+.46*sin(braid*37.+q.y*2.5-flow*3.8);
        float pocket=.55+.45*sin(q.x*.91+q.y*.63-flow*.35)*sin(q.y*1.3-flow*.6+q.x*.45);
        float froth=pocket*(.54+.46*sin(q.y*7.8-flow*5.3+sin(u*8.)*1.2));
        float white=smoothstep(.12,1.03,ribbon*.54+froth*.61+strength*.43);
        float streak=smoothstep(.68,.97,sin(braid*29.+sin(q.y*6.8-flow*5.0)*.78));
        float foamCells=smoothstep(.35,.82,hash(floor(vec2(q.x*11.,q.y*10.-flow*9.))));
        float eddy=max(vEddy.x*.92,vEddy.y*(.46+.54*foamCells));
        float broken=hash(floor(vec2(u*36.,q.y*25.-flow*16.)));
        float banks=1.-smoothstep(.72,.99,abs(vRapid.x));
        float fade=smoothstep(6.6,7.7,q.y)*(1.-smoothstep(16.3,17.25,q.y));
        float brokenEdge=1.-smoothstep(.72,.99,abs(vRapid.x)+.10*sin(q.y*9.+u*21.));
        float plume=pool*(.39+.32*sin(q.x*5.1+sin(q.y*4.1-flow*3.))+.29*foamCells);
        float opacity=fade*banks*brokenEdge*clamp(strength*(.40+.49*white+.13*streak)+plume*.74+.085*white+eddy*.80,0.,.95);
        float poison=poisonField(q,flow,mouth);
        vec3 blue=mix(vec3(.13,.50,.65),vec3(.16,.29,.095),poison),foam=mix(vec3(.73,.91,.92),vec3(.69,.78,.41),poison);
        vec3 col=mix(blue,foam,clamp(white*.74+plume*.38+strength*.29+eddy*.61,0.,1.));
        gl_FragColor=vec4(col*sun+vec3(.3,.42,.6)*flash*.22,opacity);
      }`});
}
// The backdrop past the detailed ground: the mountains climbing on to the north, the wild wood east and west, the shore
// and the sea floor south. One lattice of BACK.step, vertex coloured, with a hole for the detailed ground; its innermost
// ring reaches a step under that ground, dropped out of sight, so no seam can open between the two.
// Ridge material shared by the detailed map and its continuing backdrop. Three weathered strata, dark fissures,
// gravel at foot and sparse snow only on the highest windswept facets. World-space coordinates avoid tiling seams.
export function mountainRGB(h,x,z,seed,grain=0,slope=.85,evil=false,aspect=0) {
  const p=(seed%997)*.027;
  const folds=Math.sin(x*.37+z*.22+Math.sin(z*.31+p)*1.2)+.42*Math.sin(x*1.12-z*.73+p);
  // The strata follow elevation, not the pixel grid: shale/limestone beds, weathered
  // ridge caps and occasional narrow clefts interrupt the broad exposed face.
  const bed=h*1.40+x*.12+z*.22+folds*.72;
  const strata=Math.sin(bed),layer=smooth(-.72,.72,strata),cleft=1-smooth(.075,.27,Math.abs(Math.sin(bed*.52+.9)));
  const exposed=smooth(.28,1.65,slope),soil=1-smooth(.30,3.2,h);
  const weather=smooth(-.68,.72,folds+.20*aspect),vein=smooth(.55,.90,Math.sin(x*.28-z*.19+p+strata*.45));
  const grit=Math.max(-1,Math.min(1,grain));
  let relief=(layer-.48)*(10+exposed*9)+(weather-.5)*8-cleft*(3+exposed*9)+grit*4-aspect*2.3*(1-exposed*.30);
  // Preserve the high alpine snowline and low vegetated talus.
  const gate=smooth(9,14,z)*(1-smooth(10.3,11.5,h))*smooth(1.8,3.2,h);
  if(gate>0){
    // Warped world coords so new bedding never reads as straight parallel ruler stripes.
    const wx=x+1.8*Math.sin(z*.09+p)+.5*Math.sin(z*.47-x*.29+p*2.1);
    const wz=z+1.5*Math.sin(x*.11-p)+.45*Math.sin(x*.39+z*.33-p*1.3);
    // Coherent larger mineral bedding terraces with slightly sharpened shelf edges.
    const tbed=wz*.30+h*.78+wx*.14+folds*.6;
    const terr=smooth(-.45,.60,Math.sin(tbed)+.30*Math.sin(tbed*2.3+p));
    // Narrow broken dark clefts (interrupted by a coarse patch field) and lighter rims.
    const cav=Math.abs(Math.sin(tbed*1.15+.8+1.2*Math.sin(wx*.19-wz*.17+p)));
    const brk=smooth(-.55,.45,Math.sin(wx*.23+wz*.31-p*.7));
    const cleftN=(1-smooth(.10,.34,cav))*(.35+.65*brk);
    const rim=smooth(.30,.46,cav)*(1-smooth(.46,.68,cav));
    // Secondary short oblique fractured traces, patchy so they stay broken.
    const tr=(1-smooth(.07,.20,Math.abs(Math.sin(wx*.41-wz*.66+p+terr*1.7))))*(1-smooth(.15,.55,Math.sin(wx*.071+wz*.113-p*1.9)));
    relief+=gate*(42*Math.pow(Math.abs(Math.sin((terr*1.15+cleftN*.24+brk*.49)*Math.PI)),1.4)-22+5*aspect-cleftN*7+rim*4+tr*3);
  }
  const a=evil?[93+relief+vein*5,91+relief*.96,87+relief*.88]:[110+relief+vein*6,105+relief*.96+vein*2,94+relief*.9];
  const talus=evil?[101+grit*5,96+grit*4,89+grit*4]:[112+grit*6,116+grit*5,92+grit*4];
  const snow=smooth(12.6,16.8,h+folds*1.38)*smooth(-.58,.66,folds+.41*strata),ice=[198+relief*.25,207+relief*.22,210+relief*.20];
  return a.map((v,i)=>Math.round(lerp(lerp(v,talus[i],soil*.65*(1-exposed*.55)),ice[i],snow*.85)));
}
// High mountain mineral and seasonal snow follow actual elevation,
// slope and wind shelter. Exposed ribs retain fractured rock; snow gathers
// selectively on broad shelves/gullies rather than a uniform white band.
export function alpineRockRGB(h,x,z,seed,grain=0,slope=.85,evil=false,aspect=0,absolute=h){
  const base=mountainRGB(h,x,z,seed,grain,slope,evil,aspect);
  const cold=1-smooth(8.5,16.0,z);
  if(cold<.001)return base;
  const nearLake=z<6.6?(1-smooth(4.6,6.6,z))*(1-smooth(.42,2.55,Math.abs(shoreDist(x,z)))):0;
  const above=absolute-(alpineWaterLevel(z)-.30);
  const iceSupport=nearLake*smooth(.18,.65,h)*smooth(-.04,.33,above)*(1-smooth(1.15,2.25,above));
  if(h<4.4&&iceSupport<.001)return base;
  const p=(seed%997)*.031;
  const shelter=1-smooth(.64,2.15,slope-.16*aspect);
  const fold=.58*Math.sin(x*.57+z*.31+p+.9*Math.sin(z*.38+p))+.30*Math.sin(x*.26-z*.82+p*1.7)+.12*Math.sin(x*1.34+z*.92+p);
  const drift=smooth(.25,.85,shelter)*(1-smooth(.6,2.1,slope));
  const snowline=8.25+2.30*fold+1.1*smooth(.65,2.2,slope)-.65*shelter;
  // Wind-scoured ribs and smaller drifts interrupt the melt fringe, but the
  // original continuous high snow remains above it on both mountain ranges.
  const patch=.62*Math.sin(x*.73+z*.48+p+Math.sin(z*.68-p)*1.4)+.38*Math.sin(z*1.32-x*.55+p*1.7);
  const meltline=snowline+patch*1.65-.55*drift-.28*aspect;
  const fringe=smooth(snowline-2.3,snowline-.6,h)*(1-smooth(11.0,13.8,h));
  const snow=lerp(smooth(snowline-.32,snowline+2.25,h),smooth(meltline-.92,meltline+2.65,h),fringe)*cold*(.29+.71*shelter);
  const mineral=.46+.38*Math.sin(h*1.7+x*.25-z*.37+fold*1.3)+.16*grain;
  const fractured=(1-smooth(.045,.24,Math.abs(Math.sin(h*1.9+x*.54+z*.29+fold*1.55))))*smooth(-.26,.65,fold+.22*grain);
  const exposed=smooth(4.4,6.2,h)*cold;
  // A thin broken ice/mineral glaze clings only to actual high-loch
  // shoreline rock above its water level. The gorge and river stay liquid.
  const ice=iceSupport*
    smooth(-.55,.72,fold+.18*grain)*(.44+.56*shelter);
  // Weathered beds are strongest on the real steep exposed flanks.
  // Warped strata break along mineral ribs rather than painting circles.
  const ang=smooth(.55,1.75,slope+.25*aspect);
  const bedding=.55*Math.sin(h*2.45+fold*2.1+1.2*Math.sin(x*.41-z*.63+p))+.45*Math.sin(x*.71+z*.52+p*1.3-.9*fold);
  const detail=exposed*ang*(1-.62*smooth(.12,.75,snow)-.35*ice)*bedding;
  const rock=base.map((v,i)=>v+exposed*((mineral-.5)*[15,17,20][i]-fractured*[11,13,15][i])+detail*[23,25,27][i]);
  const frost=[200+grain*7,214+grain*6,226+grain*4],glaze=[126+grain*7,166+grain*6,184+grain*5];
  return rock.map((v,i)=>Math.round(Math.max(0,Math.min(255,lerp(lerp(v,glaze[i],ice*.74),frost[i],snow*.91)))));
}
// Exposed littoral bedrock has its own mineral palette. Use the actual
// rock surface above water, not a mainland-shore coordinate or a minimum
// mountain height: the detached stacks receive the same weathering as the
// cape. Folded bedding cuts obliquely through world space; short fractures
// and patchy wet mineral interrupt it, avoiding rings painted by distance.
export function coastalRockRGB(height,x,z,seed,grain=0,slope=.85,evil=false,aspect=0){
  const p=(seed%997)*.031,h=height+.30; // actual mean sea surface
  const fold=Math.sin(x*.71+z*.31+p+.8*Math.sin(z*.59-p))+.43*Math.sin(x*1.48-z*.91+p*1.7);
  const bedding=h*2.7+x*.39-z*.22+fold*.75;
  const layer=smooth(-.74,.66,Math.sin(bedding));
  const weather=smooth(-.64,.67,Math.sin(x*.48-z*.67+p)+.34*fold);
  const steep=smooth(.32,1.7,slope),grit=Math.max(-1,Math.min(1,grain));
  const split=(1-smooth(.054,.25,Math.abs(Math.sin(bedding*.70+fold*.38))))*
    smooth(-.36,.66,Math.sin(x*.87+z*.63+p)+.32*fold);
  // Wet basalt/shale darkens only near its own water contact. Organic
  // mottling breaks the tide stain; no vegetation on the exposed rock.
  const patch=.18*fold+.10*Math.sin(x*1.9+z*.78+p)+.05*grit;
  const wet=1-smooth(.04,1.04,h+patch);
  const salt=smooth(.40,.77,weather)*(1-smooth(.15,1.8,Math.abs(h-.80)+patch))*(1-wet*.66);
  const relief=(layer-.49)*(14+steep*12)+(weather-.5)*11-split*(13+steep*8)+grit*5-aspect*2.2;
  const base=evil?[100+relief,94+relief*.94,91+relief*.90]:[119+relief,111+relief*.94,100+relief*.85];
  const dry=evil?[7,9,10]:[10,9,7],wetRock=evil?[54,51,56]:[62,64,65];
  return base.map((v,i)=>Math.round(lerp(v+salt*dry[i],wetRock[i]+relief*.28,wet*.69)));
}
export function terrainGrade(T,x,z,step=.5){
  return Math.hypot(groundY(T,x+step,z)-groundY(T,x-step,z),groundY(T,x,z+step)-groundY(T,x,z-step))/(2*step);
}
export function terrainAspect(T,x,z,step=.5){
  const dx=groundY(T,x+step,z)-groundY(T,x-step,z),dz=groundY(T,x,z+step)-groundY(T,x,z-step);
  return dz/(Math.hypot(dx,dz)||1); // north-facing downhill falls toward -z (cool, sheltered mineral)
}
// The northern range continues past the rectangular high-detail patch.
// The two outer shoulders become broad irregular spurs instead of a flat
// capped plateau. This is strictly distant scenery: the playable terrain,
// lake bed, waterfall, and every detailed ground vertex remain untouched.
export function cornerBackdropRelief(T,x,z,m=T.mountain(x,z)){
  const edge=Math.min(x,W-x),outside=Math.max(-PAD-z,-PAD-edge);
  if(outside<=0||z>40||m<3.1||shoreDist(x,z)<5.1)return 0;
  const side=x<W/2?-1:1,p=(T.seed%997)*.071+(side>0?2.19:0);
  const corner=(1-smooth(47,81,edge))*(1-smooth(23,40,z));
  const anchor=smooth(0,12,outside)*smooth(3.1,8.0,m)*smooth(5.1,11.4,shoreDist(x,z));
  if(corner*anchor<.0001)return 0;
  // Oblique overlapping ridges and uneven saddles, in actual world space.
  // Broad hills are deliberately not aligned with the detail rectangle.
  const u=edge*.18+z*.064+.9*Math.sin(z*.084+p);
  const v=z*.12-edge*.057+.75*Math.sin(edge*.095-p);
  const folds=.52*Math.sin(u+p)+.34*Math.sin(v*1.12-p)+.14*Math.sin((u-v)*2.05+p*.7);
  const ridge=Math.pow(.5+.5*Math.sin(u*1.7+v*.57),2);
  return corner*anchor*(folds*4.1+ridge*3.2-.7);
}
export function backdropGeometry(T) {
  const s = BACK.step, x0 = -BACK.x, z0 = -BACK.z, nx = Math.round((W + 2 * BACK.x) / s) + 1, nz = Math.round((H + 2 * BACK.z) / s) + 1;
  const inner = (x, z) => x > -PAD && x < W + PAD && z > -PAD && z < H + PAD;
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), c = new THREE.Color(),bed=new THREE.Color();
  const pine = new THREE.Color('#25502c'), pine2 = new THREE.Color('#1c4227'), rot = new THREE.Color('#4a3d3d'), rot2 = new THREE.Color('#3a3034');
  const scree = new THREE.Color('#77716a'), crag = new THREE.Color('#5d5a57'), snow = new THREE.Color('#e9edf2'), sand = new THREE.Color('#d5bc86'), deep = new THREE.Color('#2f5a62');
  const poisonSea=new THREE.Color('#334e29'),mz=mouthZ(T),mouth=[riverX(mz),mz,bankHalf(mz)];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * s, z = z0 + j * s, k = (j * nx + i) * 3, n = Math.sin(x * 0.71 + z * 0.37) + Math.sin(x * 0.23 - z * 0.61 + 1.3);
    const ground=groundY(T,x,z);let y=ground;
    const m=T.mountain(x,z), evil=x>riverX(z),cape=T.rockCapeStrength?.(x,z)||0;
    const cornerRelief=cornerBackdropRelief(T,x,z,m); y+=cornerRelief;
    const coast=T.shoreY(x),delta=z-coast,land=1-smooth(-T.beachW(x)-1.8,-T.beachW(x)+1.2,delta+n*.42);
    const rock=Math.max(smooth(.04,2.2,m+n*.13),smooth(.04,.65,cape));
    c.copy(evil?(n>0?rot:rot2):(n>0?pine:pine2));
    if(T.sea(x,z)){
      c.copy(deep);
      // At maximum portrait zoom the very last sliver of sea floor may be
      // visible beyond the animated mesh; continue the same eastern colour.
      if(evil)c.lerp(poisonSea,waterPoison(x,z,0,mouth));
    }
    else{
      const coastal=evil?rot2:sand;
      c.lerp(coastal,(1-land)*(1-smooth(.08,.65,cape)));
      const hinter=land*(1-rock)*smooth(.7,2.6,riverDist(x,z));
      y+=(.55+.25*n)*hinter; // fade the distant canopy into scree and sand
    }
    if(rock>.001){
      let slope,aspect;
      if(cornerRelief!==0){
        const height=(px,pz)=>groundY(T,px,pz)+cornerBackdropRelief(T,px,pz);
        const dx=height(x+1,z)-height(x-1,z),dz=height(x,z+1)-height(x,z-1);
        slope=Math.hypot(dx,dz)*.5;aspect=dz/(Math.hypot(dx,dz)||1);
      }else {slope=terrainGrade(T,x,z,1);aspect=terrainAspect(T,x,z,1);}
      const rgb=alpineRockRGB(Math.max(m+cornerRelief,cape*3.5),x,z,T.seed,n*.4,slope,evil,aspect,ground+cornerRelief);
      if(cape>.015){
        const coastRGB=coastalRockRGB(ground,x,z,T.seed,n*.4,slope,evil,aspect),f=smooth(.02,.68,cape);
        for(let k=0;k<3;k++)rgb[k]=Math.round(lerp(rgb[k],coastRGB[k],f));
      }
      bed.setRGB(rgb[0]/255,rgb[1]/255,rgb[2]/255,THREE.SRGBColorSpace);c.lerp(bed,rock);
    }
    if (inner(x, z)) y -= 1.2;
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
  }
  const index = [];
  for (let j = 1; j < nz; j++) for (let i = 1; i < nx; i++) {
    const a = (j - 1) * nx + i - 1, b = a + 1, cc = a + nx, d = cc + 1;
    if ([a, b, cc, d].every(v => inner(x0 + (v % nx) * s, z0 + Math.floor(v / nx) * s))) continue; // wholly under the detailed ground
    index.push(a, cc, b, b, cc, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(index); geo.computeVertexNormals();
  return geo;
}
const blightAt = (x, y) => smooth(-2.5, 3.5, x - riverX(y));
// A colder altitude and random palette variation must not turn an eastern
// root into a bright Good conifer. The river curves well west/east of MID;
// test the actual rendered root. Keep every existing Good-bank tree and
// already-fungal eastern tree exactly as it was.
export const treeBlight=(x,z,b)=>x>riverX(z)&&b<.5?.68:b;
// Terrain ecotones are weathered belts, not a second geometry grid. Low-frequency
// drift modulates their width and the amount of dust/moss, while keeping strong
// regional colours on each side well outside the belt.
export function terrainTransition(distance,inner,outer,drift=0){
  return 1-smooth(inner,outer,distance+drift);
}

// A crooked charcoal belt follows the ruined frontier through the island, governing soil and trees.


const DUSK = new THREE.Color(1, 0.5, 0.25), COOL_SUN = new THREE.Color('#9db4d8'), COOL_HEMI = new THREE.Color('#8da6d1'), FLASH_TINT = new THREE.Color(0.76, 0.86, 1), STORM_WATER = new THREE.Color(0.62, 0.7, 0.8);
// One static quad for every rain streak or splash, x across and y along; each instance places itself in the shader.
function quadPool(y0, n, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, y0, 0, 0.5, y0, 0, -0.5, y0 + 1, 0, 0.5, y0 + 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  const r = rng(WX.WEATHER_SEED + 1); // the pool's fixed layout; each match shifts it by the weather's seedPhase
  for (const [name, k] of attrs) g.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * k }, r), k));
  g.instanceCount = 0; return g;
}
function weatherMesh(geo, uniforms, vertexShader, fragmentShader) {
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false }));
  m.frustumCulled = false; m.visible = false; m.raycast = () => {}; return m;
}
// Faction magic palettes: Good's radiance is gold and sky blue, Evil's shadow is violet and crimson over smoke.
// One palette per faction; Good is polished gold and ice-blue, Evil is hot iron, marrow and sickly green.
const FX = [{ core: '#fff8dc', main: '#ffd75a', alt: '#7cc4ff', deep: '#3f8cff', smoke: '#cfd8e8' },
  { core: '#ffb06f', main: '#dd372d', alt: '#a7c45b', deep: '#641d29', smoke: '#32262c' }];
const MAX_FX = 40; // rings, beams and pillars alive at once
// Only effects whose event coordinates denote land actors/contact, not boats,
// roofs, airborne wildlife, or render-generated particles with absolute Y.
const LAND_FX_EVENTS = new Set(['hit','slam','boom','heal','drain','sig','power','shard','raise','unrisen','rise','grace','death','level','wallDown','wallRetired','stableCare','mageSummon','mageHit','mageExpire']);

// Every tree on the battlefield and in its forest border, from the match's own dice. Returns, for each tree on the map,
// where its top really is.
// Seeded gorge habitats. Large crags occupy the actual rocky banks; the steep waterfall margin is free of trees,
// apart from gently sloping shelves above the water. The last sparse conifers end below the high loch.
export function gorgeDressing(map){
  const T=map.terrain,r=rng(map.seed*7297+61),rocks=[],trees=[];
  const slope=(x,z)=>Math.max(Math.abs(groundY(T,x+.4,z)-groundY(T,x-.4,z)),Math.abs(groundY(T,x,z+.4)-groundY(T,x,z-.4)));
  const rockAt=(z,side,d,large)=>{
    const x=riverX(z)+side*(bankHalf(z)+d),cell=idx(Math.floor(x),Math.floor(z));
    const w=large?1.7+r()*1.25:.45+r()*.95,h=large?1.15+r()*1.65:.32+r()*.65,l=w*(.68+r()*.6);
    const ground=groundY(T,x,z),water=alpineWaterLevel(z);
    if(distToLane(x,z)<2.25+w*.42||map.cells[cell]===TREE||map.layout.mineTracks?.some(a=>a.includes(cell)))return null;
    // Wet shelf stones may sit in the shallows; the large boulders stay on bedrock, away from walkable dirt.
    if(large&&map.cells[cell]!==3&&!(d<.25&&map.cells[cell]===WATER))return null;
    if(d>.2&&ground<water-.24)return null;
    if(rocks.some(b=>Math.hypot(b.x-x,b.z-z)<(b.w+w)*.34))return null;
    const b={x,z,y:d<.15?Math.max(ground,water-.58):ground-.24*h,w,h,l,ry:r()*6.28,kind:(r()*3)|0,side,moss:r()};rocks.push(b);return b;
  };
  // Three groups on each side, with different orientations, widths, slabs and smaller broken fragments.
  for(const side of [-1,1]){
    for(const [z0,d0] of [[7.2,1.25],[9.8,1.85],[12.1,.10],[14.3,.06]]){
      for(let k=0;k<9;k++)rockAt(z0+(r()-.5)*2.2,side,Math.max(-.21,d0+(r()-.5)*2.6),true);
    }
    for(let z=7.35;z<15.75;z+=.37+r()*.7)rockAt(z,side,-.11+r()*.8,false);
    for(const b of [...rocks].filter(b=>b.side===side&&b.w>1.7))for(let n=0;n<2;n++){
      const z=b.z+(r()-.5)*b.l*1.6,x0=b.x+side*(r()-.35)*b.w;
      const d=Math.abs(x0-riverX(z))-bankHalf(z);rockAt(z,side,d,false);
    }
  }
  // Cluster groves on sheltered ledges below the highest drop. Use actual cell occupancy and measured gradient;
  // no ornamental tree can float in the water, encroach on a large rock, or stand on a vertical cliff.
  for(const side of [-1,1])for(let z=8.9;z<15.7;z+=.49){
    for(let d=1.45;d<11.5;d+=.65){
      const zz=z+(r()-.5)*.48,x=riverX(zz)+side*(bankHalf(zz)+d+(r()-.5)*.45),y=groundY(T,x,zz),cell=idx(Math.floor(x),Math.floor(zz));
      if(map.cells[cell]!==3||shoreDist(x,zz)<1.2||y<alpineWaterLevel(zz)+.12||slope(x,zz)>1.55||distToLane(x,zz)<2.8)continue;
      const mature=smooth(8.8,11.5,zz),copse=.63+.37*Math.sin(zz*1.17+d*.66+side*2+map.seed)**2;
      if(r()>(.35+.52*mature)*copse||rocks.some(b=>Math.hypot(x-b.x,zz-b.z)<b.w*.57+.45)||trees.some(t=>Math.hypot(x-t.x,zz-t.z)<.88))continue;
      // The frozen shoulders retain hardy fungal trees on the poisoned eastern bank.
      const blight=treeBlight(x,zz,side===1?.14+.56*smooth(11.9,15.7,zz):.08);
      trees.push({x,z:zz,y,ry:r()*6.28,k:.53+r()*.46,blight});
    }
  }
  return {rocks,trees};
}
// The gorge and the wider forest originally stopped at separate hard exclusion
// distances. Stitch those habitats with uneven mixed rooted copses and rockfall
// on the actual low mineral shoulder. Static art only: no new collision cells,
// no placement in open grass, no trees at the icy lake or in the water.
export function foothillDressing(map,gorge=gorgeDressing(map),upperRocks=[]){
  const T=map.terrain,L=map.layout,r=rng(map.seed*87317+9241),trees=[],rocks=[],sites=[];
  const protectedCells=new Uint8Array(W*H);
  const mark=(x,z,w,h,pad)=>{for(let dz=-pad;dz<h+pad;dz++)for(let dx=-pad;dx<w+pad;dx++)if(x+dx>=0&&x+dx<W&&z+dz>=0&&z+dz<H)protectedCells[idx(x+dx,z+dz)]=1;};
  for(const plots of L.plots)for(const [type,spots] of Object.entries(plots))for(const [x,z] of spots){
    const d=BUILDINGS[type];if(d)mark(x,z,d.w,d.h,2);
  }
  for(const [x,z] of [...L.mine,...L.gemMine,...L.stoneMine])mark(x,z,2,2,3);
  for(const i of [...L.streets,...(L.mineTracks||[]).flat(),...(L.forestryTracks||[]).flat(),...(L.millTracks||[]).flat(),...(L.harbor||[]).flatMap(h=>[...h.track,...h.boardwalk]),...(L.campTrails||[]).flatMap(t=>t.cells),...(L.farmPastures||[]).flat(2)])mark(i%W,i/W|0,1,1,1);
  const legal=(x,z)=>x>=1&&x<W-1&&z>=1&&z<H-1&&map.cells[idx(x|0,z|0)]===3&&!protectedCells[idx(x|0,z|0)]&&!map.island[idx(x|0,z|0)]&&!map.bridge[idx(x|0,z|0)]&&!map.ruin[idx(x|0,z|0)]&&distToLane(x,z)>3.2&&shoreDist(x,z)>1.35&&!T.sea(x,z)&&T.shoreY(x)-z>.6;
  const oldTrees=[...(L.slopeGroves||[]),...gorge.trees],oldRocks=[...(L.boulders||[]),...(L.ecotoneScree||[]),...gorge.rocks,...upperRocks],caves=L.evilCaves||[];
  const grad=(x,z)=>Math.max(Math.abs(groundY(T,x+.45,z)-groundY(T,x-.45,z)),Math.abs(groundY(T,x,z+.45)-groundY(T,x,z-.45)));
  const region=(x,z)=>z<17&&shoreDist(x,z)<15?'gorge':T.rockCapeStrength(x,z)>.13||z>H-25&&Math.min(x,W-x)<18?'cape':z<26?'north':'flank';
  for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++){
    const cx=x+.5+(r()-.5)*.38,cz=z+.5+(r()-.5)*.38,h=T.mountain(cx,cz);
    if(h<.05||h>6.1||!legal(cx,cz))continue;
    const g=grad(cx,cz),zone=region(cx,cz),coast=zone==='cape';
    if(g>2.15||cz<7.8||cz<16.5&&shoreDist(cx,cz)<2.7&&groundY(T,cx,cz)<alpineWaterLevel(cz)+.32||caves.some(t=>Math.hypot(t.x-cx,t.z-cz)<1.55))continue;
    // Follow the actual weathered colour shoulder, not the rectangular ROCK
    // mask. On each spur, some lower rocky and some higher vegetated ledges coexist.
    let low=Infinity,high=0,timber=0;
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
      if(i*i+j*j>5)continue;
      const m=T.mountain(cx+i,cz+j);low=Math.min(low,m);high=Math.max(high,m);
      if(map.cells[idx(x+i,z+j)]===TREE)timber++;
    }
    if(high-low<.75||low>2.5||high<1.15)continue;
    let oldDist=4;
    for(const t of oldTrees)oldDist=Math.min(oldDist,Math.hypot(t.x-cx,t.z-cz));
    for(const b of oldRocks)oldDist=Math.min(oldDist,Math.hypot(b.x-cx,b.z-cz)-Math.max(b.w,b.l)*.35);
    const patch=.6*Math.sin(cx*.58+Math.sin(cz*.52)*1.7+map.seed*.1)+.4*Math.sin(cz*.79-cx*.25);
    const shoulder=zone==='gorge'?1.3*(1-smooth(1.1,5.7,Math.abs(h-1.5))):0;
    const q=.6*Math.min(4,oldDist)+.30*Math.min(2,high-low)+.45*patch+.35*r()+shoulder-(coast?.12:0);
    sites.push({x:cx,z:cz,h,g,zone,coast,side:cx>MID?1:0,timber,patch,q});
  }
  // Region budgets reserve a little art for every range and both banks.
  // Greedy uncovered anchors with clustered satellites keep the interface
  // from becoming a line of identical equally-spaced trees.
  for(const side of [0,1])for(const zone of ['gorge','north','flank','cape']){
    const choices=sites.filter(t=>t.side===side&&t.zone===zone).sort((a,b)=>b.q-a.q),anchors=[];
    const max=zone==='gorge'?14:zone==='cape'?5:9;
    const clearTree=t=>!oldTrees.some(a=>Math.hypot(a.x-t.x,a.z-t.z)<.92)&&!trees.some(a=>Math.hypot(a.x-t.x,a.z-t.z)<.83)&&!oldRocks.some(a=>Math.hypot(a.x-t.x,a.z-t.z)<Math.max(a.w,a.l)*.54+.37)&&!rocks.some(a=>Math.hypot(a.x-t.x,a.z-t.z)<Math.max(a.w,a.l)*.55+.31);
    const putTree=t=>{
      if(t.h>5.45||t.g>1.5||T.beach(t.x,t.z)||T.rockCapeStrength(t.x,t.z)>.35||!clearTree(t))return false;
      trees.push({...t,k:.45+r()*.50,ry:r()*6.28});return true;
    };
    const putRock=t=>{
      let w=.64+r()*.64,l=w*(.70+r()*.30),h=.39+r()*.66;
      const fit=()=>{const d=Math.max(w,l)*.55;return legal(t.x-d,t.z)&&legal(t.x+d,t.z)&&legal(t.x,t.z-d)&&legal(t.x,t.z+d)&&legal(t.x-d*.72,t.z-d*.72)&&legal(t.x+d*.72,t.z+d*.72)&&legal(t.x+d*.72,t.z-d*.72)&&legal(t.x-d*.72,t.z+d*.72);};
      while(w>.40&&!fit()){w*=.80;l*=.80;}
      if(!fit()||oldRocks.some(a=>Math.hypot(a.x-t.x,a.z-t.z)<(Math.max(a.w,a.l)+w)*.41)||rocks.some(a=>Math.hypot(a.x-t.x,a.z-t.z)<(a.w+w)*.47)||[...oldTrees,...trees].some(a=>Math.hypot(a.x-t.x,a.z-t.z)<w*.51+.34))return false;
      rocks.push({x:t.x,z:t.z,y:groundY(T,t.x,t.z)-h*.23,w,l,h,ry:r()*6.28,kind:r()*3|0,side:side?1:-1,moss:zone==='cape'?.10:.4+r()*.60,zone});return true;
    };
    for(const c of choices){
      if(anchors.length>=max)break;
      if(anchors.some(a=>Math.hypot(a.x-c.x,a.z-c.z)<3.0))continue;
      if(!putTree(c)&&!putRock(c))continue;
      anchors.push(c);
      const near=choices.filter(t=>t!==c&&Math.hypot(t.x-c.x,t.z-c.z)<2.9&&Math.hypot(t.x-c.x,t.z-c.z)>.70).sort((a,b)=>(b.h-a.h)*.4+b.patch-a.patch);
      let nt=0,nr=0;
      for(const t of near){if(nt<2&&putTree(t))nt++;if(nt>=2)break;}
      // Lower loose rubble and a few larger uphill faces overlap the rooted
      // canopies; not a uniform layer of rocks on top of all the trees.
      near.sort((a,b)=>a.h-b.h+b.patch*.24-a.patch*.24);
      for(const t of near){if(nr<3&&putRock(t))nr++;if(nr>=3)break;}
    }
  }
  return {trees,rocks};
}
// Excavate the mine mouth directly into the native range. Terrain flats
// reserve the shaft and its apron for the sim; this visual relief restores the
// shoulder of rock behind the aperture, without raising any traversable cell.
export function mineFaces(map){
  return [0,1].flatMap(s=>['mine','gemMine','stoneMine'].map(key=>{
    const [x,z]=map.layout[key][s];return{x:x+1,z:z+1,s,key,sign:s?1:-1};
  }));
}
export function mineRelief(map,x,z,faces=mineFaces(map)){
  const site=faces.find(m=>Math.abs(x-m.x)<4.6&&z>m.z-4.8&&z<m.z+1.04);
  if(!site)return 0;
  const dx=x-site.x,dz=z-site.z,up=dx*site.sign,T=map.terrain;
  const bed=groundY(T,x,z);
  // Only the blocked 2x2 footprint, and the actual contiguous rock shoulder
  // to the north/outward, can gain relief. Forecourt and haul paths stay level.
  const inFoot=Math.abs(dx)<=1.001&&Math.abs(dz)<=1.001;
  if(!inFoot&&(x<0||x>=W||z<0||z>=H||map.cells[idx(x|0,z|0)]!==3))return 0;
  const front=1-smooth(.48,.99,dz);
  const shoulder=(1-smooth(.66,3.20,Math.abs(dx-.69*site.sign)))*(1-smooth(2.3,4.35,-dz));
  const height=1.16+Math.max(0,-dz)*.81+Math.max(0,up)*.92;
  // Broad fan follows the outward/uphill flank and blends into existing
  // terrain rather than a roof on top of another polygon pile.
  const crown=front*shoulder*height;
  return Math.max(0,crown-bed);
}
export function mineMineralTint(x,z,faces,grain=0){
  let weight=0;
  for(const m of faces){
    if(Math.abs(x-m.x)>5.4||z<m.z-5.4||z>m.z+3.0)continue;
    const dx=x-m.x,dz=z-m.z,up=dx*m.sign;
    const edge=Math.hypot((dx-m.sign*.55)*.81,Math.max(0,dz)*1.14+Math.max(0,-dz)*.58);
    const main=(1-smooth(1.22,3.25,edge+grain*.19))*(1-smooth(.75,2.1,dz));
    const flank=smooth(.25,1.45,up)*(1-smooth(2.,4.4,Math.abs(dx)))*(1-smooth(1.6,4.7,Math.abs(dz+.60)));
    weight=Math.max(weight,main,flank*.72);
  }
  return weight;
}

// A fan of ore-earth is aligned to the south-facing working mouth and becomes
// narrow broken gravel toward the surrounding meadow. A caller still gates it
// by the true reserved apron: it never paints an approach path in advance.
export function mineApronWeights(x,z,faces,seed,broad=0,detail=0,out=new Float32Array(2)){
  let a=0,shoulder=0;
  for(const f of faces){
    const dz=z-f.z,dx=x-f.x;if(dz<.7||dz>4.1||Math.abs(dx)>2.25)continue;
    const width=.64+.14*Math.max(0,dz-1),flank=dx-(.13*Math.sin(dz*1.12+seed*.07)+f.sign*.11);
    const rag=detail*.10+broad*.21+.10*Math.sin(x*4.8+z*1.6+seed*.13);
    const taper=smooth(.65,1.0,dz)*(1-smooth(1.85,3.18,dz+.25*broad));
    const fan=(1-smooth(width*.38,width*1.30,Math.abs(flank)+rag))*taper;
    a=Math.max(a,fan);shoulder=Math.max(shoulder,(1-smooth(width*.74,width*1.62,Math.abs(flank)+rag))*taper);
  }
  out[0]=a;out[1]=shoulder;return out;
}

// A continuous distance to the *actual* apron boundary. Rectangular logical
// reservations remain intact, but the last texel inside any outer edge tends to
// zero and cannot abruptly stamp a dirt rectangle into the adjoining meadow.
export function mineApronEdge(x,z,apron,shaft){
  const ix=x|0,iz=z|0;
  if(!apron.has(idx(ix,iz)))return 0;
  let d=1.5;
  for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
    const px=ix+dx,pz=iz+dz,j=idx(px,pz);if(apron.has(j)||shaft.has(j))continue;
    const a=Math.max(px-x,0,x-px-1),b=Math.max(pz-z,0,z-pz-1);
    d=Math.min(d,Math.hypot(a,b));
  }
  return smooth(0,.9,d);
}

// Only genuine existing mountain rock may carry the surrounding mine buttress.
 // Adjacent dry haul aprons and cave mouths remain physically and visually clear.
// The fixed camera looks down the valley from +z. A high crag beside the
// next shaft can hide a lower portal in projection despite a legal world
// footprint. Test the full conservative crag silhouette against every
// mouth before adding decorative rocks, without touching the actual ground.
export function mineCragBlocksMouth(x,z,y,w,l,h,faces){
  const sp=Math.sin(PITCH),cp=Math.cos(PITCH),rad=Math.max(w,l)*.65;
  const lo=(z-rad)*sp-(y+h*1.08)*cp,hi=(z+rad)*sp-(y-h*.12)*cp;
  for(const f of faces){
    if(Math.abs(x-f.x)>rad+.55)continue;
    const front=f.z+.99,mlo=front*sp-1.16*cp,mhi=front*sp-.06*cp;
    if(lo>=mhi||hi<=mlo)continue;
    if((z+rad-front)*cp+(y+h*1.08-.50)*sp>0)return true;
  }
  return false;
}
export function mineButtresses(map){
  const T=map.terrain,r=rng(map.seed*83117+62),out=[],shafts=mineFaces(map);
  const existing=[...(map.layout.boulders||[]),...(map.layout.ecotoneScree||[]),...(map.layout.slopeGroves||[])];
  for(const s of [0,1])for(const key of ['mine','gemMine','stoneMine']){
    const [mx,mz]=map.layout[key][s],cx=mx+1,cz=mz+1;
    const protectedCells=new Set([...(map.layout.mineTracks[s]||[]),...(map.layout.mineAprons[s]||[])]);
    const rock=(x,z)=>{
      if(x<0||x>=W||z<0||z>=H)return false;
      const i=idx(x|0,z|0);
      return map.cells[i]===3&&!protectedCells.has(i)&&!shafts.some(f=>Math.abs(x-f.x)<=1&&Math.abs(z-f.z)<=1);
    };
    const fits=(x,z,w,l,h)=>{
      const rad=Math.max(w,l)*.65;
      if(!rock(x,z))return false;
      for(let k=0;k<8;k++){const a=k*Math.PI/4;if(!rock(x+Math.cos(a)*rad,z+Math.sin(a)*rad))return false;}
      if(mineCragBlocksMouth(x,z,groundY(T,x,z)+mineRelief(map,x,z,shafts)-h*.40,w,l,h,shafts))return false;
      if(existing.some(b=>Math.hypot(b.x-x,b.z-z)<(b.w||.6)*.58+rad*.70))return false;
      return !out.some(b=>Math.hypot(b.x-x,b.z-z)<Math.max(b.w,b.l)*.46+rad*.60);
    };
    const choices=[];
    // Reserve the actual two uphill shaft cheeks first; the neighboring
    // exposed rock shoulders may carry larger broken cradle slabs. A
    // ragged distribution of smaller scree follows the surrounding slope.
    for(let dz=-4;dz<=1;dz++)for(let dx=-3;dx<=4;dx++){
      const x=mx+dx+.5,z=mz+dz+.5,dist=Math.hypot(x-cx,z-cz),inner=dz===-1&&dx>=0&&dx<=1;
      if(!rock(x,z)||dist>3.9)continue;
      choices.push({x,z,inner,dist,score:(inner?-4:dist)+r()*.8});
    }
    choices.sort((a,b)=>a.score-b.score);
    let majors=0;
    for(const c of choices){
      const x=c.x+(r()-.5)*.14,z=c.z+(r()-.5)*.14;
      if(!c.inner&&c.dist>2.65&&r()<.24)continue;
      // Larger irregular bedrock knuckles only where the whole radius is
      // actual contiguous mountain. Narrow ledges receive deeply embedded
      // small fragments instead; never place full squares of stone rubble.
      let w=.45+r()*.37,l=w*(.76+r()*.28),h=.25+r()*.29;
      if(!c.inner&&majors<3){
        const ww=1.18+r()*.38,ll=ww*(.77+r()*.23),hh=.62+r()*.44;
        if(fits(x,z,ww,ll,hh)){w=ww;l=ll;h=hh;majors++;}
      }
      if(c.inner){w=.66+r()*.20;l=w*(.81+r()*.16);h=.32+r()*.31;}
      if(!fits(x,z,w,l,h)){w=Math.min(.54,w);l=Math.min(.49,l);h=Math.min(.37,h);}
      if(!fits(x,z,w,l,h)){w=.42;l=.40;h=.25;}
      if(!fits(x,z,w,l,h))continue;
      const y=groundY(T,x,z)+mineRelief(map,x,z)-h*.40;
      out.push({x,z,y,w,l,h,side:s?1:-1,ry:r()*6.28,kind:r()*3|0,moss:.32+r()*.58,mine:key,s});
    }
  }
  return out;
}

function drawGorgeBoulder(p,b,smallScree=false) {
  const {x,y,z,w,h,l,ry,kind,moss,side}=b;
  const wet=side>0?'#4c5152':'#555d58',stone=side>0?'#77706b':'#85857b',edge='#a1a097',dark='#44494a';
  p.at(x,y,z,ry);
  // The smallest existing timber-margin fragments read as a single stone
  // with one broken facet. Skip sub-pixel internal slabs on these alone;
  // every visible footprint, seeded form and newly filled foothill stays.
  if(smallScree&&Math.max(w,l)<.75){
    const lean=kind===0?.16:kind===1?-.14:.09;
    p.put('blob',0,h*.37,0,w,h*.91,l,stone,.08,.11,lean)
      .put('pyr',w*(kind===1?.16:-.09),h*.70,-l*.05,w*.59,h*.48,l*.64,kind===2?edge:wet,.10,.20,-lean);
    return;
  }
  if(kind===0){
    // Massive split slab, with an exposed lighter bedding face and a dark undercut.
    p.put('blob',0,h*.23,0,w,h*.78,l,wet,0,.11,.18)
      .put('blob',-w*.08,h*.57,l*.02,w*.88,h*.58,l*.84,stone,.07,.08,-.17)
      .put('pyr',w*.12,h*.79,-l*.07,w*.51,h*.43,l*.76,stone,0,.2,-.13)
      .put('blob',w*.02,h*.42,l*.35,w*.73,h*.11,l*.21,edge,.05,.14,.20);
  }else if(kind===1){
    // Rounded erratic with offset broken summit and sharp little flake.
    p.put('blob',0,h*.38,0,w,h*.83,l,wet,.15,.19,-.12)
      .put('blob',-w*.11,h*.64,-l*.08,w*.68,h*.68,l*.76,stone,.22,.29,.18)
      .put('pyr',w*.24,h*.45,l*.04,w*.43,h*.75,l*.57,dark,0,-.2,.28);
  }else{
    // Angular stack of thin strata, low knuckle on the downhill face.
    p.put('blob',0,h*.2,0,w,h*.52,l,wet,.10,0,-.18)
      .put('blob',w*.04,h*.45,l*.03,w*.92,h*.37,l*.93,edge,.16,-.2,.16)
      .put('blob',-w*.12,h*.65,-l*.04,w*.78,h*.41,l*.81,stone,.20,.33,-.18)
      .put('pyr',-w*.17,h*.81,l*.09,w*.48,h*.43,l*.60,stone,.02,.14,.08);
  }
  if(moss>.44&&w>1.1)p.put('blob',-w*.16,h*.53,l*.30,w*.38,h*.095,l*.29,side>0?'#65684e':'#687b4e',0,.14,-.12);
}
// Extra upper scree is anchored to actual mineral cells and the detailed
// heightfield, not the coarse distant backdrop. Seeded clusters break into
// smaller fragments; roads, mine approaches, lower trees and water are kept.
export function upperAlpineBoulders(map,gorge=gorgeDressing(map)){
  const T=map.terrain,r=rng(map.seed*11939+731),out=[],clusters=[];
  const existing=[...(map.layout.boulders||[]),...(map.layout.ecotoneScree||[]),...(map.layout.slopeGroves||[]),...gorge.rocks,...gorge.trees];
  const legal=(x,z)=>{
    if(x<-7.2||x>W+7.2||z<-7.2||z>12.0||shoreDist(x,z)<1.55||T.mountain(x,z)<5.4)return false;
    if(x>=0&&x<W&&z>=0&&z<H&&map.cells[idx(x|0,z|0)]!==3)return false;
    return terrainGrade(T,x,z,.45)<2.55&&distToLane(x,z)>3;
  };
  const put=(x,z,w,l,h,small)=>{
    const rad=Math.max(w,l)*.49;
    if(!legal(x,z)||![[-rad,0],[rad,0],[0,-rad],[0,rad],[-rad*.71,-rad*.71],[rad*.71,rad*.71],[-rad*.71,rad*.71],[rad*.71,-rad*.71]].every(([dx,dz])=>legal(x+dx,z+dz)))return false;
    if(existing.some(b=>Math.hypot(b.x-x,b.z-z)<(b.w||.52)*.52+rad*.78)||out.some(b=>Math.hypot(b.x-x,b.z-z)<Math.max(b.w,b.l)*.42+rad*.55))return false;
    const ground=groundY(T,x,z),m=T.mountain(x,z),snow=smooth(7.6,13.0,m+.65*Math.sin(x*.62+z*.71+map.seed))*(.46+.54*r());
    out.push({x,z,y:ground-h*(small?.36:.30),w,l,h,ry:r()*6.28,kind:r()*3|0,side:x<MID?-1:1,moss:0,snow,ground});return true;
  };
  for(let k=0;k<280&&clusters.length<36;k++){
    const z=-5.9+r()*17.0,side=r()<.5?-1:1,bank=bankHalf(z),d=3+r()*41,x=riverX(z)+side*(bank+d);
    if(!legal(x,z)||clusters.some(c=>Math.hypot(c.x-x,c.z-z)<3.1))continue;
    const w=1.1+r()*1.35,l=w*(.63+r()*.58),h=.72+r()*1.3;
    if(!put(x,z,w,l,h,false))continue;
    clusters.push({x,z});
    for(let j=0;j<4;j++){
      const a=r()*6.28,reach=.65+r()*2.1,xx=x+Math.cos(a)*reach,zz=z+Math.sin(a)*reach;
      const w=.35+r()*.76;put(xx,zz,w,w*(.58+r()*.45),.25+r()*.59,true);
    }
  }
  return out;
}
// The outer northern ridge meets each side range at rocky shoulders.
// Give those actual mineral slopes a few large naturally embedded crag
// families, not a treeless squared corner or a wall of repeated models.
export function northernCornerCrags(map,alpine=[],gorge=gorgeDressing(map)){
  const T=map.terrain,r=rng(map.seed*25171+431),out=[],centres=[];
  const old=[...(map.layout.boulders||[]),...(map.layout.ecotoneScree||[]),...(map.layout.slopeGroves||[]),...gorge.rocks,...gorge.trees,...alpine];
  const legal=(x,z)=>{
    const edge=Math.min(x,W-x),m=T.mountain(x,z);
    return x>=0&&x<W&&z>=0&&z<=23&&edge<35&&m>=4.85&&m<=13.9&&map.cells[idx(x|0,z|0)]===3&&shoreDist(x,z)>7&&distToLane(x,z)>3.5&&terrainGrade(T,x,z,.45)<2.30&&!T.flats.some(([fx,fz,fr])=>Math.hypot(x-fx,z-fz)<fr+2.1);
  };
  const place=(x,z,w,l,h)=>{
    const rad=Math.max(w,l)*.51;
    if(!legal(x,z))return false;
    for(let k=0;k<8;k++){const a=k*Math.PI/4;if(!legal(x+Math.cos(a)*rad,z+Math.sin(a)*rad))return false;}
    if(old.some(b=>Math.hypot(b.x-x,b.z-z)<(b.w||.65)*.60+rad*.85)||out.some(b=>Math.hypot(b.x-x,b.z-z)<Math.max(b.w,b.l)*.5+rad*.63))return false;
    const ground=groundY(T,x,z),snow=smooth(7.8,13.2,T.mountain(x,z)+.5*Math.sin(x*.87-z*.36+map.seed))*(.60+.40*r());
    out.push({x,z,y:ground-h*.38,w,l,h,ry:r()*6.28,kind:r()*3|0,side:x<MID?-1:1,moss:.16,snow,ground});return true;
  };
  for(const side of [0,1])for(let trial=0,group=0;trial<170&&group<4;trial++){
    const edge=3+r()*24,x=side?W-edge:edge,z=1+r()*20;
    if(centres.some(b=>Math.hypot(b.x-x,b.z-z)<4.2))continue;
    const w=2.0+r()*1.3,l=w*(.65+.35*r()),h=1.18+r()*.96;
    if(!place(x,z,w,l,h))continue;
    centres.push({x,z});group++;
    for(let k=0;k<4;k++){const a=r()*6.28,d=1.45+r()*2.25,w=.45+r()*.77;place(x+Math.cos(a)*d,z+Math.sin(a)*d,w,w*(.65+r()*.35),.25+r()*.60);}
  }
  return out;
}
// Static floating scenery at the measured high-lake plane, well upstream
// of the waterfall lip. Vary tabular floes and jagged calved bergs, with
// asymmetric shapes and a submerged blue base. No simulation cells change.
const ICE_BLUE=['#639eb9','#91c2d6','#bdd9e6','#e4edf1','#7aa9c4'];
const ICE_POISON=['#557968','#8aa896','#bacdc5','#e4ebe3','#759789'];
export function icebergPalette(poison){
  return ICE_BLUE.map((c,i)=>poison===0?c:'#'+new THREE.Color(c).lerp(new THREE.Color(ICE_POISON[i]),poison).getHexString());
}
// The immutable ice tint samples the same continuous lake field as the
// renderer at its legal floating footprint. No animated flicker or new dice.
export function icebergPoison(x,z,rad,mouth){
  let sum=2*waterPoison(x,z,0,mouth);
  for(let i=0;i<8;i++){const a=i*Math.PI/4;sum+=waterPoison(x+Math.cos(a)*rad*.7,z+Math.sin(a)*rad*.7,0,mouth);}
  return sum/10;
}
export function alpineIcebergs(map){
  const T=map.terrain,r=rng(map.seed*16127+219),out=[],mz=mouthZ(T),mouth=[riverX(mz),mz,bankHalf(mz)];
  const legal=(x,z,rad)=>{
    if(z+rad>5.9||z-rad<-28)return false;
    const water=alpineWaterLevel(z)-.30;
    for(const [dx,dz] of [[0,0],[-rad,0],[rad,0],[0,-rad],[0,rad],[-rad*.71,-rad*.71],[rad*.71,rad*.71],[-rad*.71,rad*.71],[rad*.71,-rad*.71]]){
      const xx=x+dx,zz=z+dz;
      if(iceShelfCovered(xx,zz,.38)||shoreDist(xx,zz)>-1.1||groundY(T,xx,zz)>water-.38||Math.abs(alpineWaterLevel(zz)-alpineWaterLevel(z))>.001)return false;
    }
    return true;
  };
  const put=(x,z,w,l,h,kind)=>{
    const rad=Math.max(w,l)*.57;if(!legal(x,z,rad)||out.some(b=>Math.hypot(b.x-x,b.z-z)<Math.max(b.w,b.l)*.64+rad+.36))return false;
    const poison=icebergPoison(x,z,rad,mouth);out.push({x,z,y:alpineWaterLevel(z)-.30,w,l,h,kind,ry:r()*6.28,seed:r(),rad,poison,palette:icebergPalette(poison)});return true;
  };
  // A few larger calved bergs float on the wider loch, accompanied by
  // scattered chips. Avoid even rows/spacing or a barrier across the outlet.
  for(let i=0;i<220&&out.length<17;i++){
    const z=-21+r()*25,side=out.length%2?1:-1,x=riverX(z)+side*(.12+r()*.69)*bankHalf(z),large=out.length<9;
    const w=large?1.65+r()*2.15:.4+r()*1.1,l=w*(.64+r()*.70),kind=r()*3|0,h=large?(kind===0?.34+r()*.35:.64+r()*1.05):.17+r()*.42;
    put(x,z,w,l,h,kind);
  }
  return out;
}
function drawIceberg(p,b){
  const {x,z,y,w,l,h,kind,ry,seed}=b,[deep,side,pale,top,shade]=b.palette;
  p.at(x,y-.09,z,ry);
  // Blue, partly submerged waterline mass. The opaque lake hides the
  // lower portion naturally; no painted circular ice platform.
  p.put('blob',0,h*.06,0,w,h*.57+.16,l,deep,.02,.21,.05);
  if(kind===0){
    p.put('blob',-w*.06,h*.34,-l*.03,w*.94,h*.60,l*.88,pale,0,.09,-.06)
      .put('blob',w*.05,h*.61,l*.04,w*.74,h*.18,l*.69,top,.02,-.12,.04)
      .put('pyr',w*.29,h*.34,-l*.18,w*.37,h*.46,l*.44,side,0,.5,.19);
  }else if(kind===1){
    p.put('blob',-w*.11,h*.27,l*.05,w*.85,h*.75,l*.88,side,.11,.15,-.12)
      .put('blob',-w*.11,h*.51,-l*.07,w*.68,h*.32,l*.67,top,.04,.3,-.10)
      .put('blob',w*.25,h*.35,l*.16,w*.44,h*.43,l*.52,pale,.10,.38,.09)
      .put('pyr',w*.28,h*.27,-l*.17,w*.38,h*.58,l*.44,shade,0,.12,.23);
  }else{
    p.put('blob',-w*.14,h*.30,-l*.12,w*.68,h*.73,l*.75,pale,.21,.24,-.13)
      .put('blob',w*.15,h*.50,l*.1,w*.60,h*.31,l*.71,top,.03,.28,.10)
      .put('blob',w*.31,h*.17,-l*.15,w*.39,h*.36,l*.52,shade,.12,0,-.08)
      .put('blob',-w*.13,h*.49,-l*.09,w*.46,h*.23,l*.48,top,.04,.11,.04);
  }
  if(w>1.8&&seed>.42)p.put('blob',w*.04,h*.37,l*.34,w*.28,h*.12,l*.13,deep,0,.11,.14);
}
// Rockfall at the *landward* cliff-to-beach seam, separate from the offshore
// rubble and mountain forest scree. The largest pieces sit on existing mineral
// blockers; progressively smaller, deeply buried debris fades into open sand.
// None of the sandy pieces are large enough to become a visual obstacle.
export function beachScree(map,reserved){
  const T=map.terrain,r=rng(map.seed*21119+813),out=[];
  const excluded=new Set([...(map.layout.mineTracks||[]).flat(),...(map.layout.forestryTracks||[]).flat(),...(map.layout.harbor||[]).flatMap(h=>h.track),...(map.layout.farmPastures||[]).flat(2)]);
  const old=[...(map.layout.boulders||[]),...(map.layout.ecotoneScree||[])];
  const legal=(x,z,rock)=>{
    if(x<0||x>=W||z<0||z>=H)return false;
    const i=idx(x|0,z|0);
    return map.cells[i]===(rock?3:0)&&!reserved?.[i]&&!excluded.has(i)&&map.lane[i]>2.0&&
      !T.sea(x,z)&&T.shoreY(x)-z>.28&&T.shoreY(x)-z<T.beachW(x)+1.3&&groundY(T,x,z)>-.16;
  };
  const put=(x,z,w,l,h,rock,side)=>{
    if(!legal(x,z,rock))return;
    const radius=Math.max(w,l)*.5;
    if(rock&&(!legal(x-radius,z,true)||!legal(x+radius,z,true)||!legal(x,z-radius,true)||!legal(x,z+radius,true)))return;
    if(old.some(b=>Math.hypot(b.x-x,b.z-z)<Math.max(b.w,b.l)*.50+radius*.38)||out.some(b=>Math.hypot(b.x-x,b.z-z)<Math.max(.12,(b.w+w)*.23)))return;
    out.push({x,z,y:groundY(T,x,z)-h*(rock?.24:.49),w,l,h,ry:r()*6.28,kind:(r()*3)|0,side:side?1:-1,moss:0,rock});
  };
  for(const side of [0,1]){
    const sign=side?-1:1,candidates=[];
    for(let z=H-20;z<H;z++)for(let e=5;e<17;e++){
      const x=side?W-1-e:e,cx=x+.5,cz=z+.5;
      if(T.rockCapeStrength(cx,cz)<.24||!legal(cx,cz,true)||!legal(cx+sign,cz,false))continue;
      candidates.push({x:cx,z:cz,score:r()});
    }
    candidates.sort((a,b)=>b.score-a.score);const centres=[];
    for(const c of candidates){
      if(centres.length>=3||centres.some(p=>Math.abs(p.z-c.z)<1.52))continue;
      centres.push(c);
      // Embedded slab at the cliff shoulder and a close family of fallen rock chips.
      for(let k=0;k<4;k++){
        const d=k?(.21+r()*.34):.12,x=c.x-sign*d,z=c.z+(k?(r()-.5)*.83:0),w=(k?.38:.77)+r()*(k?.24:.34);
        put(x,z,w,w*(.70+r()*.25),w*(.5+r()*.45),true,side);
      }
      // A tapered, skewed fan of tiny rubble, leaving ample clean beach between colonies.
      const skew=(r()-.5)*.8;
      for(let k=0;k<14;k++){
        const d=.64+Math.pow(r(),1.7)*2.30,z=c.z+skew*d+(r()-.5)*(1.05+d*.46);
        const x=c.x+sign*d,fall=1-d/3.1,w=.10+fall*(.16+r()*.22);
        put(x,z,w,w*(.58+r()*.48),.055+fall*.12,false,side);
      }
    }
  }
  return out;
}
// A rooted, bent coastal palm with distinct bark segments, tapered drooping fronds and a real crown perch.
function drawPalm(p,t,y){
  const r=rng(t.seed),h=t.h,lean=t.lean,step=t.grove?4:6;
  p.at(t.x,y,t.z,t.ry);
  for(let k=0;k<step;k++){
    const a=k/step,b=(k+1)/step,x0=lean*a*a,x1=lean*b*b,dy=h*(b-a),dx=x1-x0;
    const tilt=-Math.atan2(dx,dy),w=.17-.045*a;
    p.put('drum',(x0+x1)*.5,h*(a+b)*.5,0,w,Math.hypot(dx,dy)+.035,w,k%2?'#82674a':'#987b55',0,0,tilt)
      .put('drum',x0,h*a+.035,0,w*1.16,.062,w*1.12,'#5b4c3b',0,0,tilt);
  }
  p.put('blob',lean,h-.03,0,.28,.24,.28,'#63763a');
  const greens=['#31573a','#3f7942','#4f913e','#6b9e45'],n=(t.grove?5:7)+(r()>.5?1:0);
  for(let k=0;k<n;k++){
    const a=(k+r()*.17)*Math.PI*2/n,len=.96+r()*.65,up=.16+r()*.16,drop=.35+r()*.44,angles=[0,.31,.67,1],heights=[0,up,up*.31,-drop];
    for(let j=0;j<3;j++){
      const u=angles[j]*len,v=angles[j+1]*len,yy=heights[j],yz=heights[j+1],mid=(u+v)*.5;
      const x=lean+Math.sin(a)*mid,z=Math.cos(a)*mid,dy=yz-yy,ds=v-u,tilt=-Math.atan2(dy,ds);
      p.box(x,h+(yy+yz)*.5,z,[.12,.29,.15][j],.055,Math.hypot(ds,dy)+.025,greens[(k+j)%greens.length],tilt,a,(k%2?.14:-.1));
      if(j===1&&!t.grove)for(const side of [-1,1]){
        const leaf=a+side*.62,off=.18;
        p.box(x+Math.sin(leaf)*off,h+(yy+yz)*.5-.055,z+Math.cos(leaf)*off,.13,.038,.42,greens[(k+side+4)%greens.length],.34,leaf,side*.18);
      }
    }
  }
  return [t.x+Math.cos(t.ry)*lean,y+h+.16,t.z-Math.sin(t.ry)*lean];
}
// Burned settlement fragments use existing blocked forest cells. They never add pathfinding
// obstructions: tall remains fit inside their TREE cell; adjacent open cells get flat rubble only.
export function islandRuinClusters(map) {
  const seed=map.seed, R=map.layout.islandRuin, selected=new Set(),clusters=[];
  const candidates=[];
  for(let i=0;i<map.cells.length;i++) {
    const x=i%W+.5,z=Math.floor(i/W)+.5;
    if(!map.island[i]||map.cells[i]!==TREE||shoreDist(x,z)<1.55||distToLane(x,z)<3.0||
       standEdge(x,z)<1.5||Math.hypot(x-ISLE.x,z-ISLE.y)<ISLE.len+1.65||islandScorch(x,z,seed)<.45)continue;
    candidates.push({i,x,z});
  }
  const rr=rng(seed+24671);
  // One broken homestead on each side of the arena's avenue; a northern watchpost already exists.
  for(const sign of [-1,1]){
    const zTarget=ISLE.y+sign*12.0;
    const close=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    let best=null,value=-Infinity;
    for(const c of candidates){
      if(Math.sign(c.z-ISLE.y)!==sign || selected.has(c.i)|| (R&&Math.hypot(c.x-R.x,c.z-R.y)<3.4))continue;
      const near=candidates.filter(d=>close(c,d)<2.33&&!selected.has(d.i)&&(!R||Math.hypot(d.x-R.x,d.z-R.y)>2.25));
      const score=Math.min(5,near.length)*2.0-Math.abs(c.z-zTarget)*.74+rr()*.85;
      if(near.length>=2&&score>value){best={c,near};value=score;}
    }
    if(!best)continue;
    const members=best.near.sort((a,b)=>close(a,best.c)-close(b,best.c)).slice(0,5);
    for(const m of members)selected.add(m.i);
    clusters.push({x:best.c.x,z:best.c.z,side:sign,cells:members.map(m=>m.i)});
  }
  return clusters;
}
// Additional slope canopy uses a tiny silhouette budget, retaining the same
// faction-specific foliage and the taller trees on the actual mineral slopes.
export function drawSlopeCanopy(p,t,y){
  const k=t.k,side=k%0.24<.12?-1:1,h=1.32+k*.80,lean=.09*side;
  p.at(t.x,y,t.z,t.ry,1.06+k*.25);
  if(t.x>riverX(t.z)&&(k*79.137)%1<.13){drawTree(p,t.x,t.z,t.ry,k,1,y,false,true);return;}
  if(!t.side&&t.x<=riverX(t.z)){
    const c=[['#254c2d','#3f7438'],['#315e30','#568941'],['#1f4932','#427a44']][Math.floor(k*97)%3];
    p.put('drum',0,.28,0,.16,.56,.17,'#5b4331',0,0,lean);
    if(k>.55)p.put('cone',-.04,.73,0,1.0,.91,1.0,c[0],0,0,lean)
      .put('cone',.08,h*.66,0,.74,.91,.74,c[1],0,.13,-lean)
      .put('cone',-.03,h*.96,.03,.42,.66,.45,c[1],0,.2,lean);
    else p.put('blob',-.1,.94,0,1.09,1.11,1.04,c[0],0,.1,lean)
      .put('blob',.18,h*.77,.08,.88,.84,.86,c[1],.04,0,-lean);
  }else{
    const morel=k>.72,r=h*.62,w=.74+k*.43,cap=morel?'#af8650':k>.51?'#bc925e':'#856745';
    p.put('drum',lean,r*.43,0,.23,r*.85,.21,'#846b55',0,0,side*.11);
    p.put('cone',lean,r-.02,0,w,.15,w*.87,'#b69a74',Math.PI,0);
    p.put(morel?'blob':'cone',lean,r+(morel?.36:.22),0,w,morel?.86:.49,w*.88,cap,0,.25,lean);
    if(morel)for(let i=0;i<3;i++)p.put('blob',lean+Math.sin(i*2.1)*w*.33,r+.27+(.15*(i%2)),Math.cos(i*2.1)*w*.31,.14,.19,.13,'#6a5135');
  }
}
function drawEvilCave(p,c,T){
  // A recessed dark fissure faces downhill: an irregular arch, broken ledges,
  // and deep shaded opening, without rails, supports or any mining iconography.
  const dx=Math.sin(c.ry),dz=Math.cos(c.ry),x=c.x+dx*.36,z=c.z+dz*.36;
  const y=groundY(T,x,z)-.12,w=c.w,h=c.h;
  p.at(x,y,z,c.ry);
  p.put('blob',0,h*.46,-.10,w*1.18,h*1.15,.75,'#544b49',.05,.08,.10);
  p.put('blob',.02,h*.43,.275,w*.73,h*.82,.08,'#292428',0,0,.08)
    .put('blob',.005,h*.37,.325,w*.57,h*.65,.046,'#141318',0,0,-.05);
  for(const side of [-1,1]){
    p.put('blob',side*w*.39,h*.20,.19,w*.34,h*.47,.43,side<0?'#71645e':'#625853',.05,side*.16,side*.18)
      .put('blob',side*w*.37,h*.62,.12,w*.32,h*.51,.43,'#605651',.09,side*.12,side*-.17);
  }
  p.put('blob',.03,h*.83,.09,w*.90,h*.30,.53,'#776961',.12,.1,.10)
    .put('blob',-.22,h*.98,-.05,w*.59,h*.24,.43,'#665d56',-.06,.18,-.14);
  p.put('blob',w*.34,.035,.35,.22,.08,.20,'#5c524d').put('blob',-w*.27,.04,.39,.25,.09,.18,'#71625a');
}
// Pure cell/seed habitat assignment, independent of current timber occupancy:
// chopping, rebuilding the static batch, and eventual regrowth cannot reroll
// a species. Damp poisoned banks get clustered willows; inland pockets are rare.
export function forestWillowAt(map,x,z,k,ry,px=x+.5,pz=z+.5){
  const i=idx(x,z),T=map.terrain,blight=blightAt(x,z)+(Math.fround(ry)/6.28-.5)*.4;
  if(x<=MID||z<17||z>=H-2||map.island[i]||!canBeForestWillow(Math.fround(k),blight))return false;
  const cx=x+.5,cz=z+.5,shore=shoreDist(cx,cz),coast=T.shoreY(cx)-cz;
  if(shore<1.9||coast<2.0||shoreDist(px,pz)<1.7||T.shoreY(px)-pz<1.7||T.mountain(cx,cz)>.25||T.mountain(px,pz)>.28||T.rockCapeStrength(cx,cz)>.13)return false;
  const wet=Math.max(1-smooth(3.2,11.8,shore),1-smooth(T.beachW(cx)+.7,T.beachW(cx)+8,coast));
  const phase=map.seed*.081,patch=smooth(-.45,.72,.62*Math.sin(cx*.44+Math.sin(cz*.61+phase)*1.7+phase)+.38*Math.cos(cz*.52-cx*.31+phase));
  let hash=Math.imul(i+1,0x45d9f3b)^Math.imul(map.seed+1,0x27d4eb2d);hash=Math.imul(hash^(hash>>>16),0x45d9f3b);hash^=hash>>>16;
  const chance=(.13+wet*.65)*(.23+.77*patch);
  return (hash>>>0)/4294967296<chance;
}
export function forest(p,map,stumps,treePos,block,ruinCells,foothills) {
  const { cells, seed } = map, r = rng(seed + 77), tops = new Map(), palmByCell=new Map((map.layout.palms||[]).map(p=>[p.cell,p]));
  const T = map.terrain;
  // Existing timber cells along the sandy coastal forest progressively become
  // real palms; retain collision, lumber, regrowth and valid bird canopy positions.
  // Deterministic sparse inland transition and bounded instance count.
  const coastalPalms=[],pickPalm=rng(seed+41761);
  for(let z=H-24;z<H-3;z++)for(let x=12;x<MID-9;x++){
    const i=idx(x,z),roll=pickPalm();
    if(cells[i]!==TREE||palmByCell.has(i))continue;
    const cx=x+.5,cz=z+.5,depth=T.shoreY(cx)-cz-T.beachW(cx);
    const patch=.75+1.7*Math.sin(cx*.23+seed*.071)+.65*Math.sin(cx*.48+seed*.031);
    if(depth<-1||depth>8.2||T.rockCapeStrength(cx,cz)>.11||T.mountain(cx,cz)>.25||shoreDist(cx,cz)<2.0)continue;
    const likely=1-smooth(2.5+patch,7.0+patch,depth);
    if(roll<likely*.94)coastalPalms.push({i,score:depth+.7*roll});
  }
  coastalPalms.sort((a,b)=>a.score-b.score);
  const coastalSet=new Set(coastalPalms.slice(0,112).map(t=>t.i));
  const bare = (x, y) => shoreDist(x, y) < 1.2 || (T && (T.beach(x, y) || y < T.ridge(x) + 0.8)); // no tree in the water, on the sand or on the rock
  for (let y = -PAD; y < H + PAD; y++) for (let x = -PAD; x < W + PAD; x++) {
    const a = r(), b = r(), c = r(), d = r(), out = x < 0 || y < 0 || x >= W || y >= H;
    const cx=x+.5+(b-.5)*.45, cz=y+.5+(c-.5)*.45;
    // Preserve all four seeded draws and every treePos write, but terrain is only
    // needed by the branches that actually test a slope or place geometry on it.
    const cell=out?-1:idx(x,y),willow=!out&&(cells[cell]===TREE||stumps?.has(cell))&&forestWillowAt(map,x,y,a*.999,d*6.28,Math.fround(cx),Math.fround(cz));
    if(!out) {
      const i=cell;
      if(treePos) {const j=i*4;treePos[j]=cx;treePos[j+1]=cz;treePos[j+2]=a*.999;treePos[j+3]=d*6.28;}
      const palm=palmByCell.get(i);
      if(!palm&&coastalSet.has(i)&&cells[i]===TREE){
        const t={x:cx,z:cz,h:1.95+a*.72,lean:(b<.5?-1:1)*(.20+c*.35),ry:d*6.28,seed:(seed+Math.imul(i+1,31337))>>>0,grove:true};
        tops.set(i,drawPalm(p,t,Math.max(0,meadowGroundY(T,cx,cz))));continue;
      }
      if(palm&&cells[i]===TREE){if(treePos){const j=i*4;treePos[j]=palm.x;treePos[j+1]=palm.z;treePos[j+2]=.6;treePos[j+3]=palm.ry;}tops.set(i,drawPalm(p,palm,meadowGroundY(T,palm.x,palm.z)));continue;}
      // Drawing depends only on a genuine chopped cell. A regrown tree supersedes the stump.
      if(stumps?.has(i)&&cells[i]===0&&!block?.[i]) {
        const island=!!map.island?.[i],mix=island?smooth(-3.5,3.5,x+.5-riverX(y+.5)+1.5*Math.sin(y*.42+seed*.03)):blightAt(x,y);
        drawStump(p,cx,cz,d*6.28,a*.999,treeBlight(cx,cz,mix+(d-.5)*.4),Math.max(0,meadowGroundY(T,cx,cz)),willow);
      }
    }
    const slopeCell=out||cells[cell]===3;
    const hillside=slopeCell ? T.mountain(cx,cz) : undefined;
    const cornerGrove=slopeCell ? .20*(1-smooth(22,38,Math.min(cx,W-cx)))*(1-smooth(23,35,cz))*smooth(.02,.72,Math.sin(cx*.62+cz*.37+seed*.13)):0;
    const alpine= slopeCell && (T.rockCapeStrength?.(cx,cz)||0)<.25 && hillside>.65 && hillside<5.2 &&
      shoreDist(cx,cz)>1.2 && !T.beach(cx,cz) &&
      !T.flats.some(([fx,fz,fr])=>Math.hypot(cx-fx,cz-fz)<fr+1.3) &&
      a < (.30+cornerGrove)*(.36+.64*Math.sin(cx*.49+cz*.44+seed)**2) &&
      Math.max(Math.abs(groundY(T,cx+.45,cz)-groundY(T,cx-.45,cz)),Math.abs(groundY(T,cx,cz+.45)-groundY(T,cx,cz-.45)))<1.7;
    if(!alpine && (out ? bare(x+.5,y+.5)||a<.62||hillside>.65 : cells[cell]!==TREE)) continue;
    if(alpine){
      const rocks=map.layout.boulders||[],groves=map.layout.slopeGroves||[];
      if((cz>=15.8||shoreDist(cx,cz)>11.5)&&!rocks.some(b=>Math.hypot(b.x-cx,b.z-cz)<Math.max(b.w,b.l)*.65+.5)&&!groves.some(t=>Math.hypot(t.x-cx,t.z-cz)<.9)&&!(map.layout.evilCaves||[]).some(t=>Math.hypot(t.x-cx,t.z-cz)<1.4)&&!foothills?.trees.some(t=>Math.hypot(t.x-cx,t.z-cz)<.85)&&!foothills?.rocks.some(b=>Math.hypot(b.x-cx,b.z-cz)<Math.max(b.w,b.l)*.55+.35))
        drawTree(p,cx,cz,d*6.28,a*.999,treeBlight(cx,cz,blightAt(x,y)+(d-.5)*.4),groundY(T,cx,cz,hillside),false,cx>riverX(cz));
      continue;
    }
    const island=!out&&!!map.island?.[idx(x,y)],mixed=island?smooth(-3.5,3.5,x+.5-riverX(y+.5)+1.5*Math.sin(y*.42+seed*.03)):blightAt(x,y);
    const burn=island ? islandScorch(cx,cz,seed) : 0;
    if(!out && ruinCells?.has(idx(x,y))){
      // A stump of the original burned roof beam/tree stands inside each blocked cell,
      // and preserves a legitimate landing height for the birds until the timber is reclaimed.
      const h=.74+a*.52,lean=(b-.5)*.25;
      p.at(cx,.025,cz,d*6.28).box(0,h*.48,0,.17,h,.17,'#32282a',0,0,lean)
        .box(-.02,h*.55,.08,.06,h*.71,.09,'#5f4636',0,0,lean);
      tops.set(idx(x,y),[cx-lean*h*.46*Math.cos(d*6.28),h+.025,cz+lean*h*.46*Math.sin(d*6.28)]);
      continue;
    }
    if (burn > .20 || (burn > .10 && d<.32)) {
      // Preserve the original TREE cell and perch; no changes to wildlife or movement.
      const h=.75+a*.85, lean=(b-.5)*.32;
      p.at(cx,.025,cz,d*6.28);
      p.box(0,h*.48,0,.18,h,.19,'#302828',0,0,lean).box(-lean*h*.38,h*.77,.05,.12,h*.62,.12,'#201e23',0,0,lean*.7);
      for (const sign of [-1,1]) p.box(sign*.17,h*(sign>0?.70:.53),.015,.075,.50,.07,'#38302c',.12,0,sign*-.94);
      p.box(.04,.07,0,.53,.09,.33,'#272629',0,.23,0);
      if (a>.5) p.box(-.06,h*.38,.10,.065,h*.5,.035,'#664530',0,0,lean);
      tops.set(idx(x,y),[cx-lean*h*.65*Math.cos(d*6.28),h*1.1,cz+lean*h*.65*Math.sin(d*6.28)]);
      continue;
    }
    const treeY=willow?Math.max(0,meadowGroundY(T,cx,cz)):cz<17&&shoreDist(cx,cz)<9?Math.max(0,groundY(T,cx,cz,hillside)):meadowSupportY(T,cx,cz);
    const treeMix=treeBlight(cx,cz,mixed+(d-.5)*.4);
    drawTree(p, cx, cz, d * 6.28, a * 0.999, treeMix, treeY, willow,cx>riverX(cz));
    if (!out) {
      const [dx, by, dz] = treePerch(a * .999, treeMix, d * 6.28,willow,cx>riverX(cz));
      tops.set(idx(x, y), [x + .5 + (b - .5) * .45 + dx, by+treeY, y + .5 + (c - .5) * .45 + dz]);
    }
  }
  // Mountain-edge copses root at physical terrain height and are separate from walkable timber cells.
  for(const t of map.layout.slopeGroves||[]){
    const blend=t.side? .60+.29*Math.max(0,Math.sin(t.x*.23+t.z*.19)): .12;
    if(t.light)drawSlopeCanopy(p,t,groundY(T,t.x,t.z));else drawTree(p,t.x,t.z,t.ry,t.k,treeBlight(t.x,t.z,blend),groundY(T,t.x,t.z),false,t.x>riverX(t.z));
  }
  return tops;
}

// Fictional brawls leave small, dull red marks in Evil's actual fighting pits.
// No marks are painted from unrelated combat or generated on a schedule.
export const PIT_STAIN_LIFE=160, PIT_STAIN_CAP=36;
export function recordPitStain(view,e){
  const sim=view.sim;if(!sim||!Number.isFinite(e.x)||!Number.isFinite(e.y))return false;
  if(!(e.type==='hit'&&e.duel||e.type==='blooded'&&e.s===1))return false;
  const C=sim.layout.court[1],pits=[{x:C.face-PIT.offset,y:C.axis,r:PIT.radius},...(sim.layout.evilGraph?.pits||[]).filter(p=>!p.main)];
  if(!pits.some(p=>Math.hypot(e.x-p.x,e.y-p.y)<p.r-.10)||!sim.open(e.x|0,e.y|0))return false;
  const stains=view.pitStains??=[];const at=sim.time;
  const old=stains.find(m=>Math.hypot(m.x-e.x,m.z-e.y)<.36);
  if(old){old.at=at;old.w=Math.min(.32,old.w+.025);return true;}
  if(stains.length>=PIT_STAIN_CAP)stains.shift();
  const q=Math.abs(Math.sin(e.x*31.19+e.y*19.7+at*.13));
  stains.push({x:e.x,z:e.y,at,w:(e.type==='blooded'?.19:.10)+q*.08,ry:q*6.28});return true;
}
export function drawPitStains(p,view){
  const sim=view.sim;if(!view.pitStains?.length)return;
  view.pitStains=view.pitStains.filter(m=>sim.time-m.at<PIT_STAIN_LIFE&&sim.open(m.x|0,m.z|0));
  for(const m of view.pitStains){
    const age=sim.time-m.at,q=1-age/PIT_STAIN_LIFE,w=m.w*Math.min(1,q*2.7);
    const c=age<28?'#934640':age<80?'#743f39':'#59403b';
    p.at(m.x,groundY(sim.map.terrain,m.x,m.z)+.045,m.z,m.ry)
      .put('flat',0,0,0,w,.009,w*.81,c)
      .put('flat',w*.25,.004,-w*.12,w*.56,.009,w*.56,c)
      .put('flat',-w*.44,.005,w*.26,w*.21,.007,w*.24,c);
  }
}

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace; // the pixelizer encodes sRGB itself
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.pix = new Pixelizer(this.r);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(BEYOND);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1100);
    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.hemi = new THREE.HemisphereLight('#bcd4ff', '#5a4a38', 1.3);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.lamps = Array.from({ length: 6 }, () => { const l = new THREE.PointLight('#fff', 0, 9, 1.4); this.scene.add(l); return l; });
    this.dyn = makeDynamicBatches(this.scene); this.pen = new Pen(this.dyn);
    this.fixed = makeBatches(this.scene, FIXED_CAP); this.fpen = new Pen(this.fixed);
    this.look = { x: W / 2, y: H / 2 }; this.goal = { x: W / 2, y: H / 2 }; this.zoom = 21; this.auto = true;
    this.ray = new THREE.Raycaster(); this.box = new THREE.Box3(); this.v3 = new THREE.Vector3(); this.cue = false; this.cues = new Set(); // cues: ids of the player's buildings with an upgrade to buy now
    this.pixel = 3; this.bits = []; this.flashes = []; this.heat = []; this.fx = []; this.shake = 0; this.t = 0; this.nextCut = 0; this.sway = [];
    this.initWeather();
  }
  // ---------- weather (cosmetic only: its own dice, never the sim's; see weather.js) ----------
  initWeather() {
    let calm = false; try { const q = matchMedia('(prefers-reduced-motion: reduce)'); calm = q.matches; q.addEventListener?.('change', e => { this.weatherOpts.reducedMotion = e.matches; }); } catch { /* no matchMedia: full motion */ }
    this.weatherOpts = { enabled: true, reducedFlashes: false, reducedMotion: calm };
    this.wL = {}; this.swayT = 0; this.caps = { rain: WX.CAPS.rain[0], splash: WX.CAPS.splash[0] };
    this.wU = { uWet: { value: 0 }, uRain: { value: 0 }, uLightning: { value: 0 }, uTime: { value: 0 }, uSway: { value: new THREE.Vector2() }, uSwayT: { value: 0 } };
    const v2 = () => ({ value: new THREE.Vector2() }), f = v => ({ value: v });
    this.rainU = { uLook: v2(), uBox: v2(), uDrift: v2(), uWind: v2(), uRes: v2(), uClock: f(0), uLen: f(0.6), uCot: f(1 / Math.tan(PITCH)),
      uColDay: f(new THREE.Color('#b8cceb')), uColNight: f(new THREE.Color('#7ea8d8')), uNight: f(0), uAlpha: f(0) };
    this.rain = weatherMesh(quadPool(0, WX.CAPS.rain[0], [['aSeed', 4], ['aMisc', 1]]), this.rainU, WX.RAIN_VERT, WX.RAIN_FRAG);
    this.riverTex = new THREE.DataTexture(new Uint8Array(64 * 4), 64, 1); this.riverTex.magFilter = this.riverTex.minFilter = THREE.NearestFilter;
    this.splashU = { uLook: v2(), uBox: v2(), uRiverX: v2(), uRiverZ: f(new THREE.Vector2(-PAD, H + PAD * 2)), uClock: f(0), uSeedPhase: f(0), uRain: f(0), uSwell: f(0),
      uHalf: f(riverHalf), uPitch: f(Math.sin(PITCH)), uTexel: f(0.07), uRiver: f(this.riverTex), uColGround: f(new THREE.Color('#9fb4d4')), uColWater: f(new THREE.Color('#aadcf8')), uAlpha: f(0) };
    this.splash = weatherMesh(quadPool(-0.5, WX.CAPS.splash[0], [['aSeed', 4]]), this.splashU, WX.SPLASH_VERT.replace('step(d, uHalf - 0.2)', 'step(d, rv.b * 24. - .2) * step(rv.a * 24., d)').replace('step(uHalf + 0.55, d)', 'max(step(rv.b * 24. + .55, d), step(d + .2, rv.a * 24.))'), WX.SPLASH_FRAG);
    this.scene.add(this.rain, this.splash);
    const lit = this.fixed.box.m.material; // shared by every fixed batch that is lit: trees and bridges only
    lit.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uSway: this.wU.uSway, uSwayT: this.wU.uSwayT });
      s.vertexShader = WX.SWAY_DECL + s.vertexShader.replace('#include <project_vertex>', THREE.ShaderChunk.project_vertex.replace('mvPosition = modelViewMatrix', WX.SWAY_MAIN + 'mvPosition = modelViewMatrix'));
    };
    lit.customProgramCacheKey = () => 'strgl-sway';
  }

  load(sim) {
    if(this.meadowField&&this.sim)setMeadowField(this.sim.map.terrain,null);
    this.meadowField=this.terrainContours!==false?meadowRelief(sim.map):null;
    if(this.meadowField)setMeadowField(sim.map.terrain,this.meadowField);
    if(this.meadowField)this.unitGroundSampler=meadowSupportY;
    else if(this.unitGroundSampler===meadowSupportY)this.unitGroundSampler=undefined;
    this.sim = sim; this.buildingArtCache=new WeakMap(); this.pitStains=[]; this.bits = []; this.flashes = []; this.heat = []; this.sway = []; this.fx = [];
    if (this.ground) { this.scene.remove(this.ground, this.water, this.backdrop, this.iceShelf, this.waterfall, this.swash); this.iceShelf?.geometry.dispose(); this.iceShelf?.material.dispose(); this.swash?.geometry.dispose(); this.swash?.material.dispose(); this.waterfall?.geometry.dispose(); this.waterfall?.material.dispose(); this.ground.geometry.dispose(); this.ground.material.map.dispose(); this.ground.material.dispose(); this.water?.geometry.dispose(); this.water?.material.dispose(); this.backdrop?.geometry.dispose(); this.backdrop?.material.dispose(); }
    this.weather = new WX.Weather(rng(sim.map.seed + WX.WEATHER_SEED)); this.weather.mix = this.weatherOpts.enabled ? 1 : 0;
    const T = WX.riverTable(riverX, -PAD, H + PAD * 2);
    for (let i = 0; i < T.n; i++) {
      const y = -PAD + (i + 0.5) / T.n * (H + PAD * 2);
      T.data[i * 4 + 2] = Math.min(255, Math.round(bankHalf(y) / 24 * 255)); // half widths in 24ths: the island's channels run wide
      T.data[i * 4 + 3] = Math.min(255, Math.round(isleHalf(y) / 24 * 255));
    }
    this.riverTex.image.data.set(T.data); this.riverTex.needsUpdate = true; this.splashU.uRiverX.value.set(T.min, T.range);
    this.splashU.uSeedPhase.value = this.weather.seedPhase;
    this.makeGround(); this.plant();
  }

  // ---------- terrain ----------
  makeGround() {
    const map = this.sim.map, T=map.terrain, extraPits=(map.layout.evilGraph?.pits||[]).filter(p=>!p.main), K = 9, gw = (W + PAD * 2) * K, gh = (H + PAD * 2) * K, r = rng(map.seed + 5);
    const cv = document.createElement('canvas'); cv.width = gw; cv.height = gh;
    const g = cv.getContext('2d'), im = g.createImageData(gw, gh), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const grass = ['#4b8038', '#558b3c', '#437534', '#639a44'].map(hex), ash = ['#54423f', '#5e4a44', '#4a3a3a', '#6b5349'].map(hex);
    const moss = ['#3d7133', '#497e38', '#355f2d', '#568640'].map(hex), meadow = ['#668b3e', '#759848', '#597c37', '#829e4d'].map(hex);
    const swamp=['#49433a','#514d3c','#373a33','#5a5641'].map(hex),slime=['#45532f','#655d3d','#37452e','#535d36'].map(hex);
    const pitEarth=['#77604b','#695246','#846a52','#5f4b41'].map(hex),pitMud=['#574943','#62504a','#725a4b','#51443f'].map(hex);
    const peat = ['#443b3b', '#514343', '#393538', '#5c4945'].map(hex), dust = ['#66564e', '#725e53', '#594a47', '#7b6658'].map(hex);
    const dirt = ['#a37c4e', '#96703f', '#b08a5a'].map(hex), clay = ['#7a5146', '#6d473f', '#875c4e'].map(hex), sand = ['#c4a872', '#b4965f'].map(hex), gravel = ['#a89468', '#93805a', '#b5a170'].map(hex);
    const wet = ['#756d55', '#84775b', '#696650'].map(hex), mire = ['#61584d', '#6d6152', '#514c46'].map(hex);
    // Dried grass, dusty leaf-mould and worn soil provide a natural shoulder between
    // bright turf and masonry; there is no hard bright-green strip hugging the flagstones.
    const vergeSoil=['#857a57','#796f4f','#908368','#706b55'].map(hex);
    const vergeAsh=['#645c50','#736659','#554e4a','#857463'].map(hex);
    const talusMoss=['#747b59','#85876a','#666b52','#98987b'].map(hex);
    const talusAsh=['#70665b','#868072','#5d5854','#918375'].map(hex);
    const beachDry=['#d9bf86','#cdb17a','#e2c991','#d0b681'].map(hex),beachDune=['#bfaa76','#c4ad78','#cbb982'].map(hex),dampSand=['#b29970','#a88c63','#bc9f75'].map(hex),saturatedSand=['#93774e','#9d8159','#8e734e'].map(hex),tidalSilt=['#544e3d','#494c35','#646247','#3b4035'].map(hex);
    const bankRGB=[0,0,0],slickRGB=[0,0,0];
    const harborMud=['#68523a','#5c4935','#735b40','#594936'].map(hex),harborOoze=['#45502e','#4f5937','#414a31','#657045'].map(hex);
    const evilPort=map.layout.harbor?.[1],portX=evilPort?(evilPort.dock[0]+evilPort.shipyard[0])*.5+1.5:Infinity;
    const litter = [['#82974d', '#3b6a31'], ['#79695a', '#49413f']].map(l => l.map(hex));
    const cinder = ['#343135', '#3d3739', '#2c2b2e', '#4a4140'].map(hex);
    // Packed basalt chips and old ash in the contested dueling floor. This palette
    // is distinct from town-earth and the brighter sandy spectator banks.
    const duelGravel=['#77716d','#91847a','#5d5755','#aaa094'].map(hex),duelCoal=['#4b4342','#665952','#393436','#796254'].map(hex);
    const hotChip=['#9f5c37','#b37a47','#885139'].map(hex);
    const n = (x, y) => Math.sin(x * 1.3 + Math.sin(y * 0.9) * 2) + Math.sin(y * 1.7 + Math.cos(x * 0.7) * 2);
    // Each texture field is separable under sin(a+b). Cache the trigonometry
    // per row/column so grass, peat and road detail do not cost extra match setup.
    function field(xs, xo, ys, yo) {
      const cols = Array.from({ length: gw }, (_, i) => {
        const x = (i / K - PAD + 0.5 / K) * xs + xo, a = x * 1.3, b = Math.cos(x * 0.7) * 2;
        return [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)];
      });
      const rows = Array.from({ length: gh }, (_, j) => {
        const y = (j / K - PAD + 0.5 / K) * ys + yo, a = Math.sin(y * 0.9) * 2, b = y * 1.7;
        return [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
      });
      return (i, j) => {
        const a = cols[i], b = rows[j];
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
      };
    }
    const baseNoise = field(1, 0, 1, 0), broad = field(.42, 7.1, .42, -3.7),
      fine = field(1.55, -2.3, 1.55, 8.2), tufts = field(2.1, 0, 2.3, 0), shoulders = field(2.8, 4, 2.8, -3);
    const blended = [0, 0, 0], secondary=[0,0,0], blendInto=(out,a,b,t)=>{
      for(let k=0;k<3;k++)out[k]=Math.round(lerp(a[k],b[k],t));
      return out;
    },mix=(a,b,t)=>blendInto(blended,a,b,t),mixSecondary=(a,b,t)=>blendInto(secondary,a,b,t);
    // Seeded nonperiodic soil pockets: smooth 2D lattice noise, not diagonal waves.
    const litterMud=hex('#39372f'),litterLichen=hex('#81764f'),litterDry=hex('#9b7853');
    const cinderLoam=hex('#5f5048'),cinderHollow=hex('#3e3940'),cinderRim=hex('#67564a'),cinderDrift=hex('#6d6760'),cinderSlope=hex('#56535a'),cinderRGB=[0,0,0];
    const cinderHash=(X,Y)=>{let n=(Math.imul(X,374761393)+Math.imul(Y,668265263)+Math.imul(map.seed,144665))|0;n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296;};
    const soilField=(wx,wy)=>{let v=0,amp=.62,fr=.33;
      for(let o=0;o<2;o++){const gx=Math.floor(wx*fr),gy=Math.floor(wy*fr),fx=wx*fr-gx,fy=wy*fr-gy,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
        v+=amp*lerp(lerp(cinderHash(gx,gy),cinderHash(gx+1,gy),sx),lerp(cinderHash(gx,gy+1),cinderHash(gx+1,gy+1),sx),sy);amp*=.5;fr*=2.1;}
      return v;};
    // An intermediate target colour must never alias the live pixel's blend buffer;
    // otherwise even a zero-alpha paint pass silently replaces the original pixel.

    const pick = (set, k) => set[Math.min(k, set.length - 1)];
    const flag = [['#aaa193', '#948a7c', '#71695f'], ['#77716c', '#655e59', '#4b4542']].map(l => l.map(hex)), courts = this.sim.layout.court;
    const yards=[keepYardCells(this.sim,0),keepYardCells(this.sim,1)]; const portTrack=new Set((map.layout.harbor||[]).flatMap(h=>h.track));
    const mineApron=new Set((map.layout.mineAprons||[]).flat()),forestryTrack=new Set((map.layout.forestryTracks||[]).flat());
    const faces=mineFaces(map),apronSample=new Float32Array(2),shaft=new Set();
    for(const f of faces)for(let dz=-1;dz<=0;dz++)for(let dx=-1;dx<=0;dx++)shaft.add(idx(f.x+dx,f.z+dz));
    const mineWest=Math.max(...faces.filter(m=>m.s===0).map(m=>m.x+5.4)),mineEast=Math.min(...faces.filter(m=>m.s===1).map(m=>m.x-5.4));
    const pixels = im.data, GW = W + PAD * 2, GH = H + PAD * 2;
    const coastByColumn=Float32Array.from({length:gw},(_,i)=>T.shoreY(i/K-PAD+.5/K));
    const coastStep=.5, coastLines=Array.from({length:Math.ceil((W+PAD*2)/coastStep)+1},(_,i)=>{
      const x=i*coastStep-PAD,line=coastWaterline(T,x);return line.valid?line.z:T.shoreY(x);
    });
    const actualCoastByColumn=Float32Array.from({length:gw},(_,i)=>{const q=(i+.5)/(K*coastStep),j=Math.floor(q);return lerp(coastLines[j],coastLines[j+1],q-j);});

    const beachByColumn=Float32Array.from({length:gw},(_,i)=>T.beachW(i/K-PAD+.5/K));
    const marshByColumn=Float32Array.from({length:gw},(_,i)=>marshProfile(i/K-PAD+.5/K,map.seed));
    // Road distance is exact only near a road: one sample per tile first, and a tile more than 3.5 cells off every road
    // keeps that sample (it moves at most 0.71 within the tile and the wobble at most 0.47, while the widest road blending radius is 2.72).
    const coarse = new Float32Array(GW * GH); for (let b = 0; b < GH; b++) for (let a = 0; a < GW; a++) coarse[b * GW + a] = distToLane(a - PAD + 0.5, b - PAD + 0.5);
    // Distance to the actual raised terrain at tile-centres, interpolated at texel
    // scale. This produces a scree apron in the valley beside slopes without added
    // per-pixel map-height evaluations or artificial circular pads.
    const talusDist=new Float32Array(GW*GH),slopeField=new Float32Array(GW*GH),aspectField=new Float32Array(GW*GH),elevation=new Float32Array(GW*GH);
    for(let by=0;by<GH;by++)for(let ax=0;ax<GW;ax++){const x=ax-PAD+.5,z=by-PAD+.5,i=by*GW+ax;const mountain=T.mountain(x,z);talusDist[i]=mountain>.75?0:16;elevation[i]=groundY(T,x,z,mountain);}
    for(let by=0;by<GH;by++)for(let ax=0;ax<GW;ax++){const i=by*GW+ax,l=ax?i-1:i,r=ax<GW-1?i+1:i,n=by?i-GW:i,s=by<GH-1?i+GW:i;const dx=(elevation[r]-elevation[l])/(r===i||l===i?1:2),dz=(elevation[s]-elevation[n])/(s===i||n===i?1:2);slopeField[i]=Math.hypot(dx,dz);aspectField[i]=dz/(slopeField[i]||1);}
    for(let by=0;by<GH;by++)for(let ax=0;ax<GW;ax++){
      const j=by*GW+ax;let d=talusDist[j];
      if(ax>0)d=Math.min(d,talusDist[j-1]+1);
      if(by>0){d=Math.min(d,talusDist[j-GW]+1);if(ax>0)d=Math.min(d,talusDist[j-GW-1]+1.414);if(ax<GW-1)d=Math.min(d,talusDist[j-GW+1]+1.414);}
      talusDist[j]=d;
    }
    for(let by=GH-1;by>=0;by--)for(let ax=GW-1;ax>=0;ax--){
      const j=by*GW+ax;let d=talusDist[j];
      if(ax<GW-1)d=Math.min(d,talusDist[j+1]+1);
      if(by<GH-1){d=Math.min(d,talusDist[j+GW]+1);if(ax>0)d=Math.min(d,talusDist[j+GW-1]+1.414);if(ax<GW-1)d=Math.min(d,talusDist[j+GW+1]+1.414);}
      talusDist[j]=d;
    }
    // Bilinear texel sampling of the coarse foot-distance and actual slope/aspect.
    // Reuse the same interpolation address/weights for all fields; no new per-texel
    // height lookups, trigonometry or indexing clamps are needed for those samples.
    const fieldCols=new Uint32Array(gw),fieldRows=new Uint32Array(gh),fieldU=new Float64Array(gw),fieldV=new Float64Array(gh);
    for(let i=0;i<gw;i++){const f=Math.max(0,Math.min(GW-1.001,i/K+.5/K-.5));fieldCols[i]=f|0;fieldU[i]=f-(f|0);}
    for(let j=0;j<gh;j++){const f=Math.max(0,Math.min(GH-1.001,j/K+.5/K-.5));fieldRows[j]=(f|0)*GW;fieldV[j]=f-(f|0);}
    const sampleGroundField=(field,i,j)=>{
      const a=fieldRows[j]+fieldCols[i],u=fieldU[i],v=fieldV[j];
      return lerp(lerp(field[a],field[a+1],u),lerp(field[a+GW],field[a+GW+1],u),v);
    };
    const foot=(i,j)=>sampleGroundField(talusDist,i,j),grade=(i,j)=>sampleGroundField(slopeField,i,j),aspect=(i,j)=>sampleGroundField(aspectField,i,j);
    this.pavement = townPavement(this.sim);
    this.streetTex?.dispose();
    this.streetTex = new THREE.DataTexture(this.pavement.mask, W, H, THREE.RedFormat);
    this.streetTex.needsUpdate = true;
    this.streetSoft?.dispose();
    this.streetSoft=new THREE.DataTexture(this.pavement.mask,W,H,THREE.RedFormat);
    this.streetSoft.magFilter=this.streetSoft.minFilter=THREE.LinearFilter;
    this.streetSoft.needsUpdate=true;
    for (let j = 0; j < gh; j++) {
      const y = j / K - PAD + 0.5 / K, rowRiverX = riverX(y), outerBank = bankHalf(y), innerBank = isleHalf(y), cb = Math.min(GH - 1, (j / K) | 0) * GW;
      const shoreBands=[shoreProfile(y,-1,map.seed),shoreProfile(y,1,map.seed),shoreProfile(y,-3,map.seed),shoreProfile(y,3,map.seed)],evilWet=[evilRiverMarshProfile(y,false,map.seed),evilRiverMarshProfile(y,true,map.seed)];
      for (let i = 0; i < gw; i++) {
        const x = i / K - PAD + 0.5 / K, q = r(), wob = baseNoise(i, j) * 0.18 + (q - 0.5) * 0.16;
        const evil = smooth(-2.5, 3.5, x - rowRiverX) + (q - 0.5) * 0.3 > 0.5, lane = (coarse[cb + Math.min(GW - 1, (i / K) | 0)] > 3.5 ? 4 : distToLane(x, y)) + wob, shore = (y<=ALPINE_SOURCE?riverDist(x,y):Math.max(Math.abs(x - rowRiverX) - outerBank, innerBank > 0 ? innerBank - Math.abs(x - rowRiverX) : -Infinity)) + wob * 0.6;
        // Broad, interlocking habitats sit under the fine pixel grain: lush moss and dry meadow on
        // Good's side, peat and powdery dead soil on Evil's. One seeded sample per texel keeps this stable.
        const broadNoise = broad(i, j), detail = fine(i, j), habitat = broadNoise + detail * 0.32;
        const tuft=tufts(i,j);let k=q<.025?2:q>.975?3:tuft>.72?1:tuft<-.85?2:0;
        // Smooth habitat succession across broad fields keeps the regional palette
        // but avoids synthetic solid-green/sand/ash patches with exact boundaries.
        let c=mix(pick(evil?ash:grass,k),pick(evil?dust:meadow,k),1-smooth(-1.23,-.60,habitat));
        c=mix(c,pick(evil?peat:moss,k),smooth(.23,.92,habitat));
        let turf=255; // alpha marks ground that can still be worn bare
        if (q > 0.991 && tuft > -0.25 && detail > -0.65) c = litter[evil ? 1 : 0][q > 0.996 ? 1 : 0]; // clustered leaves / chips, not uniform confetti
        // The sediment width breathes with the same low-frequency habitat field used to place
        // reeds, gravel outcrops and muddy banks. No constant tan fringe or continuous wall.
        const isInner=Math.abs(x-rowRiverX)<innerBank;
        if(isInner){
          const biome=smooth(-3.6,3.2,x-rowRiverX+broadNoise*.30+detail*.10);
          if(biome>.02&&biome<.98){
            const middle=1-Math.abs(biome*2-1),soil=pick(biome>.5?vergeAsh:vergeSoil,k);
            c=mix(c,soil,smooth(.06,.65,middle)*.90);
          }
        }
        if(shore<2.8||isInner){
          const eco=shoreBands[(isInner?2:0)+(x>rowRiverX?1:0)];
          // Inland pools have their own irregular bank offset, not a rectangular halo.
          const d0=isInner?Math.min(shore,poolDist(x,y)+wob*.6):shore;
          const d=d0+.14*detail+.14*broadNoise;
          const width=.38+1.56*eco.silt+.30*eco.rock;
          if(d<width+.36){
            const depthMix=smooth(.06,.67,d),fineSilt=smooth(.23,.78,eco.silt),coarseRock=smooth(.20,.70,eco.rock);
            const wet0=pick(wet,k),mud0=pick(mire,k),peat0=pick(peat,k),sand0=pick(sand,k),gravel0=pick(gravel,k);
            for(let cc=0;cc<3;cc++){
              const bank0=evil?lerp(peat0[cc],mud0[cc],fineSilt):lerp(lerp(wet0[cc],gravel0[cc],Math.max(coarseRock,.38)),sand0[cc],fineSilt*smooth(.2,.85,d));
              bankRGB[cc]=Math.round(lerp(wet0[cc],bank0,depthMix));
            }
            c=mix(c,bankRGB,(1-smooth(.10,width+.48,d))*(.82+.14*q));
            if(d<width*.65)turf=200;
          }
          // Choked eastern bank: olive seepage alternates with wet dark peat,
          // tapering in irregular pockets to the ordinary ash farther inland.
          if(evil&&x>rowRiverX+.6&&y>8&&y<H-1&&lane>3.6&&d>-1.0){
            const habitat=evilWet[isInner?1:0],lo=.41+.40*broadNoise+.17*detail,ledge=smooth(.12,.72,habitat+lo*.28);
            const wetLip=(1-smooth(.04,.96,d+.23*lo))*smooth(8,16,y);
            if(wetLip>.005)c=mix(c,pick(peat,k),wetLip*.89);
            const pocket=(1-smooth(.32,1.8+1.1*habitat,d+.45*lo))*(.34+.66*ledge)*smooth(8,16,y);
            if(pocket>.005){
              c=mix(c,pick(peat,k),pocket*.74);
              const algal=smooth(-.35,.65,habitat+.59*broadNoise+.24*detail)*(1-smooth(.15,1.42,d+.35*lo));
              c=mix(c,pick(slime,k),pocket*algal*.94);
              const silt=smooth(.3,.82,-lo)*smooth(.15,.95,d)*(1-smooth(.95,2.2,d));
              c=mix(c,pick(mire,k),pocket*silt*.55);
              if(pocket>.42)turf=200;
            }
          }
        }
        // Packed earth, broken shoulders and interrupted wheel ruts share the same granular treatment.
        if(isInner) {
          const ad=Math.hypot(x-ISLE.x,y-ISLE.y);
          if(ad<ISLE.len+.8){const wear=(1-smooth(ISLE.len-.8,ISLE.len+.8,ad))*.91;c=mix(c,pick(dirt,k),wear);turf=200;}
          const burn=islandScorch(x,y,map.seed);
          const seam=rowRiverX+Math.sin(y*.52+map.seed*.025)*1.55+.7*Math.sin(y*1.27);
          const charMargin=terrainTransition(Math.abs(x-seam),3.0,5.9,.26*broadNoise+.15*detail)*smooth(.25,.9,shore);
          if(charMargin>.01)c=mix(c,pick(vergeAsh,k),charMargin*.76);
          if(burn>.01) {
            const char=smooth(.01,.35,burn);
            c=mix(c,pick(cinder,k),char);
            if(ad<ISLE.len-.05 && ad>ISLE.len-1.3) {
              const theta=Math.atan2(y-ISLE.y,x-ISLE.x), radBreak=(ad+detail*.025)*2.6%1, stoneBreak=(theta*ad*.96+broadNoise*.04)%1;
              const joint=radBreak<.13||Math.abs(stoneBreak)<.07;
              c=mix(c,joint?cinder[2]:flag[1][k%2],.66*burn);
            }
            if(q>.973&&burn>.53)c=mix(c,pick(dust,k),.68);
            if(burn>.4)turf=200;
          }
        }
        const yard = standEdge(x, y) + broadNoise * 0.33;
        if(yard<1.03)c=mix(c,pick(evil?clay:dirt,k),.84*(1-smooth(-.40,1.03,yard)));
        let road = 0;
        if (lane < 1.98) {
          const sh = shoulders(i, j), ragged = lane + sh*.055 + detail*.025 + broadNoise*.11;
          const verge = smooth(.53,1.06,ragged)*(1-smooth(1.02,1.89,ragged));
          const trample = verge * (evil ? 0.76 : 0.5) * (0.72 + 0.28 * smooth(-0.8, 0.8, tuft));
          c = mix(c, evil ? cinder[k] : dirt[1], trample);
          road=1-smooth(.55,1.29,ragged);
          c = mix(c, pick(evil ? clay : dirt, k), road);
          const rutLine = 0.54 + broadNoise * 0.027 + sh * 0.016;
          const rut = (1 - smooth(0.05, 0.18, Math.abs(lane - rutLine + detail * 0.008))) * smooth(-0.5, 0.75, broadNoise * 0.55 + detail * 0.45);
          c = mix(c, evil ? cinder[2] : dirt[1], road * rut * 0.42);
          if (q > 0.993 && verge > 0.3 && sh > 0.45 && detail > -0.25) c = mix(c, evil ? flag[1][0] : gravel[1], 0.75);
          if (road > 0.42 || trample > 0.42) turf = 200;
        }
        if(innerBank>0 && road>.05) {
          const burn=islandScorch(x,y,map.seed);
          if(burn>.02) c=mix(c,pick(ash,k),burn*road*.42);
        }
        const travelled = road;
        if (travelled > 0) {
          if (evil) c = mix(c, ash[0], travelled * 0.26);
          const grain = detail * 0.36 + tuft * 0.18 + (q - 0.5) * 0.5;
          c = mix(c, evil ? dust[1] : dirt[2], travelled * Math.max(0, grain) * 0.07);
          c = mix(c, evil ? peat[1] : wet[0], travelled * Math.max(0, -grain) * 0.09);
          const worn = travelled * smooth(0.45, 1.35, broadNoise * 0.35 + detail) * 0.13;
          c = mix(c, evil ? dust[0] : sand[1], worn);
        }
        // Compact soil under the Good civic square. The true paid stone mask supplies
        // the flags in the shader; baking square tile edges here created a triangular
        // wedge of grass where the old painted squares met worn dirt.
        if(!evil){
          const C=courts[0],u=(x-C.face)*C.dir,v=Math.abs(y-C.axis);
          const d=Math.max(GARDEN.depth-u,u-COURT.depth,v-COURT.half)+.12*broadNoise+.07*detail;
          const amount=1-smooth(-.48,1.0,d);
          if(amount>.01&&u>GARDEN.depth-.8){c=mix(c,pick(vergeSoil,k),amount*.90);if(amount>.65)turf=200;}
        }
        const px = x - (courts[1].face - PIT.offset), py = y - courts[1].axis;
        // Churned earth, gravel and worn soil overlap at the irregular pit edge.
        // Its measured round gameplay footprint stays exactly where it was.
        const pitD = Math.abs(px)<PIT.radius+1&&Math.abs(py)<PIT.radius+1?Math.hypot(px,py):Infinity;
        if(pitD<PIT.radius+.95){
          const rip=pitD+.19*broadNoise+.085*detail;
          const floor=1-smooth(PIT.radius-.47,PIT.radius+.69,rip),rim=smooth(PIT.radius-1.23,PIT.radius-.18,rip)*(1-smooth(PIT.radius+.13,PIT.radius+.92,rip));
          c=mix(c,pick(pitEarth,k),floor*.94);
          const churn=smooth(-.09,.69,habitat+tuft*.24+detail*.30);
          c=mix(c,pick(pitMud,k),floor*churn*.81);
          c=mix(c,pick(mire,k),rim*.72);
          if(q>.91&&rim>.40)c=mix(c,pick(vergeAsh,k),.29);
          if(floor>.36||rim>.48)turf=128;
        }
        // Smaller tribal gathering pits are real open nodes in the layout. Burnished earth in the middle,
        // rough pebbly banks, and narrow entrances into the worker-built gravel graph, never rectangular pads.
        if(evil&&extraPits.length)for(const pit of extraPits){
          const dx=x-pit.x,dy=y-pit.y;if(Math.abs(dx)>pit.r+1||Math.abs(dy)>pit.r+1)continue;
          const rad=Math.hypot(dx,dy),w=rad+detail*.075+broadNoise*.12;
          if(w>pit.r+.75)continue;
          const rim=smooth(pit.r-.95,pit.r-.2,w)*(1-smooth(pit.r+.15,pit.r+.75,w));
          const floor=1-smooth(pit.r-.15,pit.r+.48,w);
          const stones=pick(mire,k);c=mix(c,pick(pitEarth,k),floor*.87);c=mix(c,pick(pitMud,k),floor*smooth(.12,.79,habitat)*.65);
          c=mix(c,stones,rim*(.62+.3*q));if(q>.8&&rim>.48)c=mix(c,gravel[k%gravel.length],.24);
          if(floor>.3||rim>.5)turf=128;
        }
        // Land, scree and tidal sediments occupy adjoining ecotones rather than
        // hard "high > threshold" colour classes. The mountain foot actually extends
        // a short way into the meadow as mossy stone chips; the cape stays bedrock.
        const high=T.mountain(x,y),cape=T.rockCapeStrength(x,y);
        const coastY=coastByColumn[i],delta=y-coastY,beachWidth=beachByColumn[i];
        const westBeach=1-smooth(-11,-2,x-rowRiverX);
        // Broad bright exposed sand occupying the actual west coastal flats.
        // Only a small irregular dune collar bleeds into meadow; capes and harbors
        // preserve the very same geometry, and wet ground follows the true shore.
        const duneRoll=.65+.45*Math.sin(x*.22+map.seed*.017)+.21*Math.sin(x*.58+map.seed*.021);
        const sandWidth=beachWidth+westBeach*duneRoll;
        // Replace the repeating inland ash substrate with coherent cool hollows,
        // warm rims and soft drift; taper at actual roads, water and mountains.
        if(evil&&x>rowRiverX+3.5&&shore>2.2&&lane>2.2&&cape<.34&&high<.8&&delta<-beachWidth-.8){
          const gate=smooth(2.2,4.4,shore)*smooth(2.2,4,lane)*(1-smooth(.3,.8,high))*(1-smooth(.12,.34,cape))*(1-smooth(-beachWidth-3,-beachWidth-.8,delta));
          if(gate>.02){const v=soilField(x,y),hollow=1-smooth(.22,.52,v),rim=smooth(.25,.52,v)*(1-smooth(.52,.80,v)),drift=smooth(.45,.85,v),slope=smooth(.28,.80,high*.6+cape*.9);
            for(let ch=0;ch<3;ch++){let soil=lerp(cinderLoam[ch],cinderHollow[ch],hollow*.80);
              soil=lerp(soil,cinderRim[ch],rim*.45);soil=lerp(soil,cinderDrift[ch],drift*.72);soil=lerp(soil,cinderSlope[ch],slope*.45);
              cinderRGB[ch]=Math.round(soil+(q-.5)*8+detail*.4);}
            c=mix(c,cinderRGB,gate*.92);
          }
        }
        const coastFade=smooth(-sandWidth-1.30,-sandWidth+.36,delta+.46*broadNoise+.13*detail);
        if(coastFade>.01&&cape<.93){
          const bog=smooth(-2,11,x-rowRiverX),mats=marshByColumn[i],wrack=.63*Math.sin(x*.75+delta*1.75)+.37*Math.sin(x*.36-delta*2.1);
          const wetPatch=habitat+tuft*.12+.34*mats+.19*wrack;
          const coastD=y-actualCoastByColumn[i],rough=.42*wrack+.24*broadNoise+.13*detail;
          const wetEdge=smooth(-3.45,-.30,coastD+rough);
          const mudGate=coastFade*(1-smooth(.26,.95,cape)),slimeGate=smooth(.24,.93,wetPatch);
          const dryCore=smooth(-sandWidth-.38,-sandWidth+1.15,delta+.35*broadNoise);
          c=mix(c,pick(beachDune,k),mudGate*(1-bog)*(.86+.14*westBeach));
          c=mix(c,pick(beachDry,k),mudGate*(1-bog)*dryCore*.91);
          // Wet sand remains warm ochre, with a narrow darker line where waves
          // wash the actual tidal edge. No beach-coloured material is in the sea.
          const dampBand=smooth(-4.15,-.55,coastD+rough);
          const soaked=smooth(-1.95,-.06,coastD+.85*rough);
          c=mix(c,pick(dampSand,k),mudGate*(1-bog)*dampBand*.88);
          c=mix(c,pick(saturatedSand,k),mudGate*(1-bog)*soaked*.70);
          if(westBeach>.5&&delta<-.25&&delta>-3.3&&q>.94){
            const wrackRate=smooth(.30,.91,wrack)*smooth(-3.3,-.7,delta);
            c=mix(c,pick(wet,k),wrackRate*westBeach*.30);
          }
          c=mix(c,pick(swamp,k),mudGate*bog);
          c=mix(c,pick(slime,k),mudGate*bog*slimeGate*.76);
          c=mix(c,pick(tidalSilt,k),mudGate*bog*wetEdge*.67);
          // Stranded seaweed and saturated black mud form discontinuous tongues
          // across the bank, with brown hollows instead of brilliant lawn patches.
          const seep=.53*Math.sin(x*.47+Math.sin(delta*.87)*1.2)+.30*Math.sin(x*.19-delta*.69)+.17*detail;
          const slick=terrainTransition(Math.abs(delta+.23+.55*seep),.12,2.45+.58*mats,.32*wrack)*mudGate*bog;
          if(slick>.001){
            const t=smooth(-.46,.46,seep);for(let ch=0;ch<3;ch++)slickRGB[ch]=lerp(tidalSilt[3][ch],slime[0][ch],t);
            c=mix(c,slickRGB,slick*.78);
          }
          // The working eastern landing is damp silt, not a bare grey apron.
          // Organic pockets follow actual shore-normal wetting. The dedicated
          // worker path below still overrides the surrounding material.
          if(evil&&x>rowRiverX+2&&cape<.18&&bog>.25&&coastD<.45){
            const landing=1-smooth(5.4,13.5,Math.abs(x-portX)+.40*rough);
            const estuary=(1-smooth(2.2,8.5,Math.abs(x-rowRiverX-outerBank)))*.53;
            const fringe=Math.max(landing,estuary)*smooth(-7.4,-2.3,coastD+.75*rough)*(1-smooth(-.12,.45,coastD));
            if(fringe>.003){
              const wetClay=fringe*(.62+.28*smooth(-.5,.85,habitat));
              c=mix(c,pick(harborMud,k),wetClay);
              const tidePocket=smooth(-.25,.86,.50*habitat+.52*seep+.43*wrack)*smooth(-4.5,-.45,coastD+rough);
              c=mix(c,pick(harborOoze,k),fringe*tidePocket*.76);
            }
          }
          if(mudGate>.38)turf=180;
        }
        if(coastFade<.85 && shore>.28 && cape<.22){
          const j0=(Math.min(GH-1,(j/K)|0))*GW+Math.min(GW-1,(i/K)|0);
          if(talusDist[j0]<7){
            const d=foot(i,j),pocket=.45*broadNoise+.14*detail+.66*Math.sin(x*.31+y*.43+map.seed*.11);
            const halo=terrainTransition(d,evil?.48:.20,evil?5.7:2.25,(evil?1.05:.42)*pocket)*(1-smooth(.38,2.1,high));
            if(halo>.01){const bed=pick(evil?talusAsh:talusMoss,k),verdure=pick(evil?peat:meadow,k),shelter=smooth(-.25,.65,pocket)*(1-smooth(.35,1.3,grade(i,j)));
              const shoulder=mixSecondary(bed,verdure,evil?.22+shelter*.42:.63+shelter*.26);
              c=mix(c,shoulder,halo*(evil?.82:.47));
              if(q>(evil?.89:.96)&&halo>.30&&pocket<.38&&(evil||d<1.45))c=mix(c,bed,(evil?(q-.89)*3:(q-.96)*3.5)*halo);
            }
          }
        }
        if(high>.045){
          const slope=grade(i,j),facing=aspect(i,j),shelter=1-smooth(.42,1.58,slope-.13*facing);
          const lower=1-smooth(.62,4.1,high),patch=.53*Math.sin(x*.33+Math.sin(y*.36+map.seed*.07)*2.4)+.26*Math.sin(y*.46+x*.16+map.seed*.13)+.21*broadNoise;
          const tongues=lower*smooth(-.42,.58,patch)*(.38+.62*shelter)*(1-smooth(.55,3.55,high));
          const rock=smooth(.06,2.7,high+.32*broadNoise+.10*detail)*(1-.70*tongues);
          const rocky=alpineRockRGB(high,x,y,map.seed,detail*.72+(q-.5)*.38,slope,evil,facing,y<6.6&&Math.abs(shoreDist(x,y))<2.6?groundY(T,x,y,high):high);
          c=mix(c,rocky,rock);
          // Vegetated pockets extend up the sheltered hollow and mossy scree bleeds downhill.
          // Keep the high bare face and exposed capes mineral, not uniformly green.
          if(tongues>.01&&cape<.18&&shore>1.1)c=mix(c,pick(evil?peat:moss,k),tongues*.79);
          if(rock>.40)turf=128;
        }
        if(cape>.015){
          // Sample actual surface height: a detached stack's submerged foot
          // is wet rock even far from the nominal mainland shoreline.
          const bedrock=coastalRockRGB(groundY(T,x,y,high),x,y,map.seed,detail*.72+(q-.5)*.38,grade(i,j),evil,aspect(i,j));
          const toe=smooth(.025,.70,cape+.13*detail+.11*broadNoise);
          c=mix(c,bedrock,toe);if(cape>.35)turf=128;
        }
        // The castle sits on the same living terrain as the surrounding
        // town. No artificial circular apron or prepainted radial road:
        // the street and worker wear textures provide actual approaches.
        // Leave the cleared mining corridors as living meadow and scree. Actual worker tread produces
        // their visible dirt over time. Only the excavated mouths show exposed earth at match start.
        if(x>=0&&x<W&&y>=0&&y<H){
          const cell=idx(x|0,y|0);
          if(mineApron.has(cell)){
            // The excavated face sheds a tapered fan of mixed gravel and soil.
            // It is strongest against the real south-facing mouth, never a circular dirt decal.
            const [raw,rawShoulder]=mineApronWeights(x,y,faces,map.seed,broadNoise,detail,apronSample);
            const fade=mineApronEdge(x,y,mineApron,shaft),a=raw*fade,shoulder=rawShoulder*fade;
            if(a>.001||shoulder>.001){const loose=pick(evil?talusAsh:talusMoss,k),earth=mixSecondary(pick(evil?clay:dirt,k),loose,.46+.22*smooth(-.35,.7,habitat));
            c=mix(c,loose,shoulder*.25);c=mix(c,earth,a*.58);
            if(q>.91&&shoulder>.25)c=mix(c,loose,.16*shoulder);}
            // Keep the underlying wear classification: actual traffic will wear a dirt walk, not a painted pad.
          }else if(forestryTrack.has(cell)&&!yards[evil?1:0].has(cell)){
            const cx=x|0,cy=y|0;let dist=4;
            for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
              if(!forestryTrack.has(idx(cx+dx,cy+dy)))continue;
              dist=Math.min(dist,Math.hypot(x-cx-dx-.5,y-cy-dy-.5));
            }
            const edge=1-smooth(.27,.71,dist+detail*.1+broadNoise*.09);
            c=mix(c,pick(evil?clay:dirt,k),edge*.82);if(edge>.42)turf=200;
          }
        }
        if(x>=0&&x<W&&y>=0&&y<H&&portTrack.has(idx(x|0,y|0))){
          const amount=trackRibbonWeight(portTrack,x,y,detail*.016+broadNoise*.015);
          const trail=mixSecondary(pick(evil?clay:dirt,k),pick(evil?vergeAsh:wet,k),evil?.54:.13);
          c=mix(c,trail,amount*.90);turf=200;
        }
        // The burn seam takes precedence over generic habitat, moss patches and tufts.
        // Keep the dirt avenue visible through the ash and its stone ring fully open.
        if(innerBank>0 && Math.abs(x-rowRiverX)<innerBank) {
          const char=smooth(.03,.46,islandScorch(x,y,map.seed));
          if(char>.01){
            const ad=Math.hypot(x-ISLE.x,y-ISLE.y), pavedRing=ad<ISLE.len && ad>ISLE.len-1.3;
            const soot=pick(q>.96?dust:habitat>.45?peat:cinder,k);
            const tint=road>.25?pick(clay,k):pavedRing?flag[1][k%2]:soot;
            c=mix(c,tint,char*(road>.25?.56:pavedRing?.77:1));
            if(char>.40)turf=128;
          }
        }
        // A continuous gravel fighting pit coats the entire ring, INCLUDING the through-road.
        // The road remains mechanically open: loose worn aggregate replaces orange earth only
        // in the texture, with dark outlying cinder and tiny embedded orange ember pixels.
        if(innerBank>0 && Math.abs(x-rowRiverX)<innerBank){
          const ad=Math.hypot(x-ISLE.x,y-ISLE.y),rip=ad+detail*.055+broadNoise*.065;
          if(rip<ISLE.len+.75 || (road>.04&&rip<ISLE.len+5.5)){
            const core=1-smooth(ISLE.len-.13,ISLE.len+.68,rip);
            // The approach is a mottled fan of loose aggregate, thinning into the worn dirt lane.
            const approach=road*(1-smooth(ISLE.len+.2,ISLE.len+5.4,rip+.55*broadNoise))*(.72+.28*q);
            const fill=Math.max(core,approach);
            const rim=smooth(ISLE.len-1.65,ISLE.len-.14,rip)*(1-smooth(ISLE.len+.8,ISLE.len+3.5,rip));
            const scorch=.20+.72*rim+.16*islandScorch(x,y,map.seed);
            const chip=q>.87?3:q>.70?1:q<.20?2:0;
            // A slightly smoother strip of the same stone hints at the traffic across it,
            // without a sandy band dividing the arena. The edge is deliberately irregular.
            const grit=pick(duelGravel,chip);
            const coal=pick(duelCoal,chip);
            c=mix(c,grit,fill);
            c=mix(c,coal,fill*Math.min(.94,scorch*.72+(habitat>.8?.10:0)));
            if(road>.15)c=mix(c,duelGravel[0],fill*road*.24);
            if(q>.983&&rim>.48&&fill>.65&&detail>.13)c=mix(c,pick(hotChip,Math.floor(q*301)%3),.59);
            if(fill>.45)turf=128;
          }
        }
        // Feather the grass at mixed-material junctions, particularly the wedge between
        // a spectator bank, arena apron and road. Work in continuous world distances,
        // not logical cell corners. Dry grass and dusty earth occupy the intermediate
        // band, while the forest and intentionally cultivated gardens stay saturated.
        if(c[1]>c[0]+4&&c[1]>c[2]+8&&high<.25&&shore>.30&&!T.beach(x,y)){
          const dRoad=lane+.11*detail+.08*broadNoise;
          let treadMargin=1-smooth(1.14,2.72,dRoad);
          const ad=Math.hypot(x-ISLE.x,y-ISLE.y),irreg=.17*broadNoise+.12*detail;
          if(isInner){
            const ringHalo=1-smooth(ISLE.len+.2,ISLE.len+2.05,ad+irreg);
            const standHalo=1-smooth(.06,1.70,yard+irreg);
            const charHalo=smooth(.01,.16,islandScorch(x,y,map.seed));
            treadMargin=Math.max(treadMargin,ringHalo,standHalo,charHalo*.87);
          }
          for(const C of courts){
            const u=(x-C.face)*C.dir,v=Math.abs(y-C.axis);
            const courtD=Math.max(GARDEN.depth-u,u-COURT.depth,v-COURT.half)+irreg;
            if(u>GARDEN.depth-.1)treadMargin=Math.max(treadMargin,1-smooth(.10,1.27,courtD));
          }
          // Rich green only returns beyond the soft trodden verge. Noise modulates
          // intensity but never punches a bright one-pixel hole inside the joining band.
          if(treadMargin>.01){
            const dry=pick(evil?vergeAsh:vergeSoil,k);
            c=mix(c,dry,Math.min(1,treadMargin*(.88+.12*q)));
            if(treadMargin>.61)turf=200;
          }
        }
        // The rock face extends through the artificial flattened grass seam
        // into the actual mountain flank. Dust fades around the working apron;
        // the real dirt approach remains visibly distinct and traversable.
        if(x<mineWest||x>mineEast){
          const mineral=mineMineralTint(x,y,faces,.55*broadNoise+.32*detail);
          if(mineral>.01){
            const h=Math.max(2.0,high+mineRelief(map,x,y,faces));
            c=mix(c,mountainRGB(h,x,y,map.seed,detail*.73+(q-.5)*.38,grade(i,j),evil,aspect(i,j)),mineral*.94);
            if(mineral>.56)turf=128;
          }
        }
        // Living Good meadow: seeded moss hollows, dry green grass and rare
        // botanical flecks only on the original final wearable green substrate.
        if(!evil&&turf===255&&c[1]>c[0]+4&&c[1]>c[2]+8&&x>=0&&x<W&&y>=0&&y<H&&x<rowRiverX-3.5&&shore>2.2&&lane>2.2&&high<.8&&cape<.34&&delta<-beachWidth-.8){
          const cell=idx(x|0,y|0);
          const gd=(mineApron.has(cell)||forestryTrack.has(cell)||portTrack.has(cell)?0:1)*smooth(2.2,5.2,shore)*smooth(2.2,3.4,lane)*(1-smooth(.3,.8,high))*(1-smooth(.12,.34,cape))*(1-smooth(-beachWidth-3,-beachWidth-.8,delta));
          if(gd>.02){const np=soilField(x+11.3,y-7.7),mossy=1-smooth(.24,.50,np),dry=smooth(.47,.79,np);
            for(let ch=0;ch<3;ch++){
              const green=lerp(grass[1][ch],moss[2][ch],mossy*.80);
              secondary[ch]=Math.round(lerp(green,meadow[1][ch],dry*.70)+(q-.5)*8+detail*.35);
            }
            // Flowers and clover follow small meadow habitats, rather than
            // uniform confetti. The original moss hollows and paths remain.
            const bloom=smooth(.51,.76,soilField(x*.81+27.5,y*.81-20.2)),margin=smooth(3.1,4.5,lane),prob=bloom*margin*.10;
            for(let ch=0;ch<3;ch++)secondary[ch]=Math.round(lerp(secondary[ch],moss[1][ch],bloom*margin*.21));
            if(q>.991&&dry>.35){secondary[0]=q>.997?190:156;secondary[1]=q>.997?184:166;secondary[2]=q>.997?138:94;}
            else if(gd>.25&&prob>.005&&q>1-prob){
              const flower=q>.966,cream=q>.985,amount=.60+.40*smooth(1-prob,Math.min(1,1-prob+.022),q);
              secondary[0]=lerp(secondary[0],flower?(cream?205:186):155,amount);
              secondary[1]=lerp(secondary[1],flower?(cream?192:173):148,amount);
              secondary[2]=lerp(secondary[2],flower?(cream?134:103):169,amount);
            }
            c=mix(c,secondary,gd*.88);
          }
        }
        // Patchy lichen and wet ash on the original final Evil wearable
        // substrate. Mineral shoulders, roads and coast retain their material.
        if(evil&&turf===255&&x>=0&&x<W&&y>=0&&y<H&&x>rowRiverX+3.5&&shore>2.2&&lane>2.2&&high<.8&&cape<.34&&delta<-beachWidth-.8){
          const cell=idx(x|0,y|0),gd=(mineApron.has(cell)||forestryTrack.has(cell)||portTrack.has(cell)?0:1)*smooth(2.2,4.7,shore)*smooth(2.2,3.8,lane)*(1-smooth(.3,.8,high))*(1-smooth(.12,.34,cape))*(1-smooth(-beachWidth-3,-beachWidth-.8,delta));
          if(gd>.02){const sf=soilField(x*.74+19.1,y*.74-7.4),mud=1-smooth(.22,.40,sf),lichen=smooth(.49,.72,sf),litter=lichen*smooth(.05,.68,detail);
            const weight=Math.max(mud,lichen)*gd;
            if(weight>.015){
              for(let ch=0;ch<3;ch++)secondary[ch]=Math.round(lerp(litterMud[ch],litterLichen[ch],lichen/(lichen+mud||1))+(q-.5)*9);
              c=mix(c,secondary,weight*.79);
              if(q>.973&&litter>.24)c=mix(c,litterDry,litter*gd*.68);
            }
          }
        }
        // Algae in the eastern tidal fringe decay into muted olive
        // sediment. Preserve the existing grey clay and irregular brown
        // pockets; only green mud on the real wet shore is recoloured.
        if(evil&&turf===180&&c[1]>c[0]&&x>=0&&x<W&&y>=0&&y<H&&x>rowRiverX+3.5&&shore>1&&lane>2.3&&cape<.22&&high<.30){
          const cd=y-actualCoastByColumn[i];
          if(cd>-3&&cd<.12&&!T.sea(x,y)){
            const cell=idx(x|0,y|0);
            if(!mineApron.has(cell)&&!portTrack.has(cell)&&!forestryTrack.has(cell)){
              const wet=soilField(x*.86+18.1,y*.86-9.3),band=smooth(-3,-1.2,cd+.48*(wet-.5))*(1-smooth(-.20,.12,cd));
              const gate=band*smooth(1,2.2,shore)*smooth(2.3,3.6,lane)*(1-smooth(.14,.22,cape))*(1-smooth(.12,.30,high));
              const excess=smooth(0,12,c[1]-c[0]),grain=(q-.5)*7+detail*.35;
              secondary[0]=74+grain;
              secondary[1]=74+grain;
              secondary[2]=58+grain;
              c=mix(c,secondary,gate*excess*(.72+.23*wet));
            }
          }
        }
        // Intermittent point-bar sediment on western island bends. The
        // gaps retain the original bank; the same field tints the adjacent shoal.
        if(isInner&&x<rowRiverX-.5&&lane>2.6&&yard>2&&Math.abs(y-ISLE.y)>3&&Math.hypot(x-ISLE.x,y-ISLE.y)>ISLE.len+3&&shore<3.5){
          const arc=islandSiltArc(y,map.seed);
          if(arc>.001){
            const sd=shoreDist(x,y),width=.72+2.1*arc+.12*broadNoise;
            if(sd>0&&sd<3.3){
              const clear=smooth(2.6,4.1,lane)*smooth(2,3.5,yard)*smooth(.5,2.5,rowRiverX-x)*smooth(3,4.5,Math.abs(y-ISLE.y));
              const pocket=arc*(1-smooth(.48,Math.max(.65,width),sd+.13*detail))*clear;
              secondary[0]=161+(q-.5)*10;secondary[1]=154+(q-.5)*10;secondary[2]=135+(q-.5)*10;
              c=mix(c,secondary,pocket*.91);
              secondary[0]=96;secondary[1]=91;secondary[2]=77;
              c=mix(c,secondary,arc*(1-smooth(.20,1.02,sd+.09*detail))*clear*.72);
            }
          }
        }
        const offset = (j * gw + i) * 4;
        pixels[offset] = c[0]; pixels[offset + 1] = c[1]; pixels[offset + 2] = c[2]; pixels[offset + 3] = turf;
      }
    }
    g.putImageData(im, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(W + PAD * 2, H + PAD * 2, (W + PAD * 2) * 2, (H + PAD * 2) * 2); geo.rotateX(-Math.PI / 2); geo.translate(W / 2, 0, H / 2);
    const P = geo.attributes.position, shore = new Float32Array(P.count);
    const reliefCue=!!(this.terrainContourLighting!==false&&this.meadowField);
    const reliefLift=reliefCue?new Float32Array(P.count):null;
    for (let i = 0; i < P.count; i++) {
      const x=P.getX(i), z=P.getZ(i), d=shoreDist(x,z); shore[i]=d;
      if(reliefLift)reliefLift[i]=this.meadowField.at(x,z);
      P.setY(i,groundY(T,x,z)+((x<mineWest||x>mineEast)?mineRelief(map,x,z,faces):0)+(d>1.5&&!T.beach(x,z)&&distToLane(x,z)>3 ? n(x,z)*.035*(this.meadowField?.detailAt(x,z)??1):0));
    }
    geo.computeVertexNormals(); geo.setAttribute('aShore', new THREE.BufferAttribute(shore, 1));
    if(reliefLift){
      geo.setAttribute('aReliefLift',new THREE.BufferAttribute(reliefLift,1));
      this.reliefU={uReliefSun:{value:new THREE.Vector2(0,1)},uReliefDay:{value:1}};
    }else this.reliefU=null;
    // Worn ground: the sim's wear grid as a small texture, blended into the terrain in the shader. Grass is trodden
    // pale, then scuffed to bare earth pixel by pixel, then packed dark. Only the small texture is ever re-uploaded.
    const R = WEAR.res, lin = h => new THREE.Color(h);
    this.wearPx = new Uint8Array(W * R * H * R); this.wearRev = -1;
    this.wearTex?.dispose(); this.wearTex = new THREE.DataTexture(this.wearPx, W * R, H * R, THREE.RedFormat); this.wearTex.magFilter = this.wearTex.minFilter = THREE.LinearFilter; this.wearTex.needsUpdate = true;
    this.pastureTex?.dispose();
    this.pastureTex=new THREE.DataTexture(this.sim.pasture.bytes,W*PASTURE_WEAR.res,H*PASTURE_WEAR.res,THREE.RedFormat);
    this.pastureTex.magFilter=this.pastureTex.minFilter=THREE.LinearFilter;this.pastureTex.needsUpdate=true;this.pastureRev=this.sim.pasture.rev;
    const mat = new THREE.MeshLambertMaterial({ map: tex }), wearTex = this.wearTex;
    const reliefU=this.reliefU;
    if(reliefCue)mat.customProgramCacheKey=()=>'strgl-ground-relief-cue-v4';
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { streetMap: { value: this.streetTex }, streetSoft:{value:this.streetSoft}, wearMap: { value: wearTex }, pastureMap:{value:this.pastureTex}, wearA: { value: [lin('#7f9a4c'), lin('#6b5349')] }, wearB: { value: [lin('#a37c4e'), lin('#7a5146')] }, wearC: { value: [lin('#8a6538'), lin('#62403a')] }, cobA: { value: [lin('#9a958a'), lin('#5b5357')] }, cobB: { value: [lin('#b3ab98'), lin('#6e6266')] }, cobM: { value: [lin('#6d6658'), lin('#3a3236')] } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWear;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = (modelMatrix * vec4(transformed, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWear; uniform sampler2D wearMap, streetMap, streetSoft, pastureMap; uniform vec3 wearA[2], wearB[2], wearC[2], cobA[2], cobB[2], cobM[2];').replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 wuv = vWear.xz / vec2(${W}., ${H}.);
          if (wuv.x > 0. && wuv.x < 1. && wuv.y > 0. && wuv.y < 1. && vWear.y > -.2) {
            float n = fract(sin(dot(floor(vWear.xz * 8.), vec2(12.9898, 78.233))) * 43758.5453);
            float e = step(.5, smoothstep(-2.5, 3.5, vWear.x - (${MID.toFixed(1)} + 3. * sin((vWear.z - ${(H / 2).toFixed(1)}) * .27))) + (n - .5) * .5);
            float pitD = distance(vWear.xz, vec2(${(courts[1].face-PIT.offset).toFixed(3)}, ${courts[1].axis.toFixed(3)}));
            float pitEdge = ${(PIT.radius-.18).toFixed(3)} + .23*sin(vWear.x*1.9+sin(vWear.z*2.1)) + .11*sin(vWear.z*5.1-vWear.x*2.3);
            // Street materials fray into a lived-in dirt path away from their civic gathering node.
            // This is only a visual falloff; actual paid paving and worker tread remain in their own masks.
            float civicD = e>.5?pitD:distance(vWear.xz,vec2(${(courts[0].face+9.2).toFixed(3)},${courts[0].axis.toFixed(3)}));
            ${(map.layout.evilGraph?.pits||[]).filter(p=>!p.main).map(p=>`if(e>.5)civicD=min(civicD,distance(vWear.xz,vec2(${p.x.toFixed(3)},${p.y.toFixed(3)}))+.8);`).join('\n')}
            float civic = 1.-smoothstep(4.8,16.,civicD+.8*sin(vWear.x*.8+vWear.z*.37));
            // The actual paid soft street mask owns the pavers. No radial
            // clipping or ring weather around the castle's garden pockets.
            vec2 plazaP=abs(vWear.xz-vec2(${(courts[0].face+(GARDEN.depth+COURT.depth)/2).toFixed(3)},${courts[0].axis.toFixed(3)}));
            vec2 plazaQ=plazaP-vec2(${((COURT.depth-GARDEN.depth)/2-1.45).toFixed(3)},${(COURT.half-1.45).toFixed(3)});
            float plazaD=length(max(plazaQ,0.))+min(max(plazaQ.x,plazaQ.y),0.)-1.45;
            float plazaCorner=1.-smoothstep(-.17,.32,plazaD+(n-.5)*.17);
            float plazaRegion=(1.-smoothstep(.85,1.7,abs(plazaP.x-${((COURT.depth-GARDEN.depth)/2).toFixed(3)})))*smoothstep(1.2,2.6,plazaP.y)*(1.-smoothstep(3.25,4.,plazaP.y));
            float civicClip=mix(1.,plazaCorner,plazaRegion);
            float paid=texture2D(streetMap,wuv).r;
            float softPaid=texture2D(streetSoft,wuv).r;
            float paidEdge=smoothstep(.16,.78,softPaid+(n-.5)*.09);
            if (pitD < pitEdge) { // round earthen floor, not the square corner pixels of the logical paving mask
              float chip = fract(sin(dot(floor(vWear.xz*14.),vec2(19.71,32.13)))*25753.5);
              float churn=smoothstep(-.35,.8,sin(vWear.x*2.7+vWear.z*.73)+.45*sin(vWear.z*3.6-vWear.x*.8));
              float alongRim=smoothstep(pitEdge-.85,pitEdge,pitD);
              vec3 pitStone = mix(cobM[1]*.87,cobB[1],.30+.43*chip);
              vec3 earth=mix(diffuseColor.rgb*(.84+.17*n),wearB[1]*(.80+.23*chip),churn*.39);
              diffuseColor.rgb = mix(earth,pitStone,.06+alongRim*.36+step(.88,chip)*.19);
            } else if (e > .5 && (paid > .5 || pitD < ${(PIT.radius+.85).toFixed(3)})) {
              // Evil lays packed gravel, not mason-cut flags. Fine mineral fragments and worn ruts sit on earthen fill.
              float loose = fract(sin(dot(floor(vWear.xz * 13.), vec2(48.27, 71.19))) * 31415.9265);
              float coarse = fract(sin(dot(floor(vWear.xz * 4.5), vec2(19.13, 84.31))) * 16753.72);
              vec3 gravel = mix(cobM[1] * .84, cobA[1] * 1.1, .32 + .52*coarse);
              if (loose > .66) gravel = mix(gravel, cobB[1]*1.17, .45 + .4*n);
              else if (loose < .18) gravel *= .64;
              // A loose apron's outer edge weathers into the dirt rather than meeting it in a square paving grid.
              float apron = 1. - smoothstep(${(PIT.radius+.04).toFixed(3)}, ${(PIT.radius+1.03).toFixed(3)}, pitD + .20*sin(vWear.x*1.6+vWear.z*2.1)+(n-.5)*.25);
              vec2 local = fract(vWear.xz);
              vec2 edgeDir = vec2(local.x<.5?-1.:1., local.y<.5?-1.:1.);
              float edgex = min(local.x,1.-local.x), edgey=min(local.y,1.-local.y);
              float connected = 0.;
              if (paid > .5) {
                float sx = texture2D(streetMap,wuv+vec2(edgeDir.x/${W}.,0.)).r;
                float sy = texture2D(streetMap,wuv+vec2(0.,edgeDir.y/${H}. )).r;
                connected = (sx > .5 ? 1. : smoothstep(.02,.48,edgex+(n-.5)*.21)) *
                            (sy > .5 ? 1. : smoothstep(.02,.48,edgey+(n-.5)*.21));
              }
              // Suppress the square corner imprint around the circular pit; radial path throats remain, with a broad
              // broken ash-and-gravel halo blending into the terrain rather than a hard geometric apron.
              vec2 pd=abs(vWear.xz-vec2(${(courts[1].face-PIT.offset).toFixed(3)},${courts[1].axis.toFixed(3)}));
              float throat=1.-smoothstep(.58,1.2,min(pd.x,pd.y)+(n-.5)*.16);
              float nearPit=1.-smoothstep(${(PIT.radius+1.5).toFixed(3)},${(PIT.radius+3.3).toFixed(3)},pitD);
              connected=max(connected*.75,paidEdge)*mix(1.,throat,nearPit);
              // Outer gravel is mixed with packed earth and a scattering of remaining mineral chips.
              float fragments = smoothstep(.02,.26,(.16+.84*civic)-loose+.12);
              vec3 earth = wearB[1]*(.82+.25*coarse);
              vec3 agedGravel = mix(earth,gravel,max(civic*.65,fragments));
              float grit=apron*(.54+.36*coarse);
              diffuseColor.rgb = mix(diffuseColor.rgb,mix(agedGravel,gravel,grit),max(connected*.90,grit));
            } else if (paid > .5) {
              // Good lays hand-set slabs: stagger, irregular width, chipped corners and darker mortar.
              vec2 q = vWear.xz * vec2(3.20, 4.05);
              float row = floor(q.y);
              q.x += mod(row, 2.) * .5 + .21 * fract(sin(row * 47.27) * 43758.54);
              q += vec2(sin(vWear.z * 12.3 + vWear.x * 3.1), sin(vWear.x * 14.7 + vWear.z * 2.8)) * .045;
              vec2 cell = floor(q), j = fract(q);
              float slab = fract(sin(dot(cell, vec2(37.421, 57.723))) * 43758.54);
              float edge = min(min(j.x, 1. - j.x), min(j.y, 1. - j.y));
              float corner = min(j.x, 1. - j.x) + min(j.y, 1. - j.y);
              vec3 stone = mix(mix(cobA[0], cobA[1], e), mix(cobB[0], cobB[1], e), .17 + .66 * slab);
              vec3 mortar = mix(cobM[0], cobM[1], e) * .86;
              vec3 laid = edge < .054 + n * .042 || corner < .13 + slab * .075
                ? mortar : stone * (.81 + .19 * n + .11 * smoothstep(.08, .2, j.y));
              // Worn shoulders feather where the next tile is still meadow or dirt; internal joints stay crisp.
              vec2 t = fract(vWear.xz), dir = vec2(t.x<.5?-1.:1.,t.y<.5?-1.:1.);
              float dx = min(t.x,1.-t.x), dy = min(t.y,1.-t.y);
              float nx = texture2D(streetMap,wuv+vec2(dir.x/${W}.,0.)).r;
              float ny = texture2D(streetMap,wuv+vec2(0.,dir.y/${H}.)).r;
              float width = .24 + .15 * slab;
              float fx = nx>.5 ? 1. : smoothstep(.005,width,dx+(n-.5)*.10);
              float fy = ny>.5 ? 1. : smoothstep(.005,width,dy+(n-.5)*.10);
              vec3 shoulder=mix(wearB[0],cobM[0],.45+.24*slab);
              if (n < .17) shoulder *= .77;
              // Whole pavers survive near the square and increasingly broken individual flags farther out.
              float survivors = smoothstep(.02,.22,(.18+.82*civic)-slab+.13);
              vec3 wornDirt = mix(wearB[0],wearC[0],.34+.31*n);
              vec3 aged = mix(wornDirt,laid,max(civic*.62,survivors));
              // Interlock chipped flags, dusty mortar and dry grassy verge.
              // The signed distance is continuous in the soft mask and noise
              // jitters whole little stones, never a crisp square tile edge.
              float warp=.11*sin(vWear.x*2.2+sin(vWear.z*1.8)*1.5)+.07*sin(vWear.z*4.2-vWear.x*1.8);
              float border=smoothstep(.20,.83,softPaid+warp+(slab-.5)*.18);
              float full=smoothstep(.44,.89,softPaid+warp);
              vec3 paved=mix(shoulder,aged,max(fx*fy*.48,border));
              float coverage=civicClip*(.32+.68*border);
              // Sparse gravel/grass between worn pavers, not seed-colored squares.
              paved=mix(paved,mix(shoulder,wearA[0],.34),(.12+.11*n)*(1.-full)*(1.-step(.95,n)));
              diffuseColor.rgb=mix(diffuseColor.rgb,paved,coverage);
            } else {
              float w = texture2D(wearMap, wuv).r;
              float eaten=texture2D(pastureMap,wuv).r;
              // Dry roots and fine chicken scratches vs dark pig-churned mud.
              // The rounded kernel and bilinear sample keep edges organic.
              if(eaten>.001){
                float dry=smoothstep(.025,.27,eaten+(n-.5)*.04);
                float bare=smoothstep(.14,.72,eaten+(n-.5)*.06);
                vec3 scratch=mix(wearA[0],wearB[0],.46+.35*n);
                vec3 root=mix(wearB[1]*.77,wearC[1]*.68,.36+.52*n);
                vec3 picked=mix(scratch,root,e);
                diffuseColor.rgb=mix(diffuseColor.rgb,picked,dry*.64);
                diffuseColor.rgb=mix(diffuseColor.rgb,mix(wearB[0],root,e),bare*.89);
              }
              // Actual footsteps grade into compacted soil: blend the three
              // existing wear stages instead of replacing a whole texel.
              // Keep original alpha eligibility and the zero-wear substrate.
              float a1=(diffuseColor.a>.9?smoothstep(.025+n*.09,.17+n*.12,w):0.);
              float a2=(diffuseColor.a>.9?smoothstep(.13+n*.21,.41+n*.22,w):0.);
              float a3=(diffuseColor.a>.6?smoothstep(.62+n*.20,.78+n*.17,w):0.);
              vec3 trodden=mix(wearA[0],wearA[1],e);
              vec3 compacted=mix(wearB[0],mix(wearB[1],mix(cobM[1],cobB[1],n),.43),e);
              vec3 core=mix(wearC[0],mix(wearC[1],cobM[1],.48),e);
              diffuseColor.rgb=mix(diffuseColor.rgb,trodden,a1);
              diffuseColor.rgb=mix(diffuseColor.rgb,compacted,a2);
              diffuseColor.rgb=mix(diffuseColor.rgb,core,a3);
              if (diffuseColor.a > .6 && w > .985) { // cobbles: staggered rows of stones, each its own shade, in mortar; pale grey for Good, slate for Evil
                vec2 q = vWear.xz * vec2(4., 5.); q.x += step(1., mod(floor(q.y), 2.)) * .5; vec2 f = fract(q); float h = fract(sin(dot(floor(q), vec2(7.13, 31.7))) * 917.3);
                diffuseColor.rgb = f.x < .13 || f.y < .16 ? mix(cobM[0], cobM[1], e) : mix(mix(cobA[0], cobA[1], e), mix(cobB[0], cobB[1], e), h); }
              // Bilinear street coverage feathers diagonal corners as well as cardinal
              // neighbours. Unpaid terrain stays earth; a few sparse mineral chips
              // soften the flag/grass boundary without painting another street tile.
              float warp=.07*sin(vWear.x*2.2+sin(vWear.z*1.8)*1.5)+.04*sin(vWear.z*4.2-vWear.x*1.8);
              float fringe=smoothstep(.035,.57,softPaid+(n-.5)*.035+warp*step(.02,softPaid)*(1.-e));
              vec3 dusty=mix(mix(wearB[0],wearB[1],e),mix(cobM[0],cobM[1],e),.39+.22*n);
              diffuseColor.rgb=mix(diffuseColor.rgb,dusty,fringe*.71);
              if(fringe>.18&&n>.92)diffuseColor.rgb=mix(diffuseColor.rgb,mix(cobA[0],cobA[1],e),fringe*.41);
            }
          } diffuseColor.a = 1.; }`);
      if(reliefCue){
        Object.assign(sh.uniforms,reliefU);
        sh.vertexShader=RELIEF_VERT_DECL+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+RELIEF_VERT_MAIN);
        sh.fragmentShader=RELIEF_FRAG_DECL+sh.fragmentShader.replace('} diffuseColor.a = 1.; }','} diffuseColor.a = 1.; }\n'+RELIEF_FRAG_MAIN);
      }
      Object.assign(sh.uniforms, { uWet: this.wU.uWet, uRain: this.wU.uRain, uLightning: this.wU.uLightning, uTime: this.wU.uTime });
      sh.vertexShader = WX.GROUND_VERT_DECL + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WX.GROUND_VERT_MAIN);
      sh.fragmentShader = WX.GROUND_FRAG_DECL + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + WX.GROUND_FRAG_MAIN);
    };
    this.ground = new THREE.Mesh(geo, mat); this.ground.receiveShadow = true;
    this.waterU ||= { sun: { value: new THREE.Color() }, flow: { value: 0 }, rain: { value: 0 }, flash: { value: 0 }, wind: { value: new THREE.Vector2() }, mouth: { value: new THREE.Vector3() } };
    const mz=mouthZ(T); this.waterU.mouth.value.set(riverX(mz),mz,bankHalf(mz));
    // Shared world-space water field: river ribbons and sea evaluate matching colour at their overlap. The estuary is
    // a broad continuous brackish transition with a broken sediment fan, not a binary sea-colour switch at a mesh edge.
    const waterFrag = `varying vec2 edge,vCoast; varying vec3 p,seaFoam; uniform float flow,rain,flash; uniform vec2 wind; uniform vec3 sun,mouth;${POISON_FIELD}
      ${COAST_WAVE_FIELD}
      float wHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float wNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wHash(i),wHash(i+vec2(1.,0.)),f.x),mix(wHash(i+vec2(0.,1.)),wHash(i+vec2(1.,1.)),f.x),f.y)*2.-1.;}
      void main(){
        vec2 q=floor(p.xz*6.)/6.;
        float dz=q.y-${(H/2).toFixed(2)}, cx=waterCenter(q.y);
        float split=(1.-smoothstep(12.,24.,abs(dz)));
        float brackish=smoothstep(mouth.y-14.,mouth.y+13.,q.y);
        float spread=max(mouth.z,1.)*(.7+brackish*1.7);
        float plume=(1.-smoothstep(.22,1.0,abs(q.x-mouth.x)/spread))*(1.-smoothstep(.45,1.,brackish))*smoothstep(mouth.y-12.,mouth.y+1.,q.y);
        // Continuous river-following coordinates. Never project absolute world positions onto
        // a changing tangent: its sign flip at the fork used to make a striped colour seam.
        float center=q.x-cx;
        float diverge=1.+2.1*split;
        vec2 rv=vec2(center/diverge,q.y);
        vec2 seaOrigin=q-mouth.xy;
        vec2 sv=vec2(.9*seaOrigin.x-.44*seaOrigin.y,.44*seaOrigin.x+.9*seaOrigin.y+mouth.y);
        vec2 local=mix(rv,sv,smoothstep(.25,1.,brackish));
        vec2 wd=length(wind)>1e-4?normalize(wind):vec2(.7,.7); float wm=length(wind);
        // North-to-south current lines travel down the valley; the sea develops oblique wind swell.
        float riffle=sin(local.x*3.7+sin(local.y*.66-flow*.41)*.83+sin(local.y*.23+local.x*1.7)*.6);
        float swell=sin(local.y*mix(2.4,3.0,brackish)-flow*1.55+sin(local.x*1.55)*1.38+sin(local.x*3.6+local.y*.44)*.55);
        float a=riffle*.46+swell*.67+.24*sin(local.x*7.2+local.y*1.7-flow*.96)+.18*wm*sin(dot(q,wd)*5.5-flow*2.4);
        // Fresh running channels carry long, irregular streak packets instead
        // of rounded intersecting wave cells. Leave every offshore/pond/inner
        // shoal and cascade coordinate on its original material.
        if(vCoast.x<-999.&&edge.y<190.&&q.y>18.5&&q.y<mouth.y-11.&&edge.x>1.8){
          float gate=smoothstep(18.5,21.5,q.y)*(1.-smoothstep(mouth.y-13.,mouth.y-11.,q.y))*smoothstep(1.8,2.5,edge.x);
          vec2 sp=vec2(local.x*1.34,local.y*.20-flow*.40);
          float drift=wNoise(vec2(local.x*.29,local.y*.12-flow*.09));
          float driftSpacing=1.0-.30*drift;
          float stream=wNoise(vec2((sp.x+.52*drift)*driftSpacing,sp.y))*.96+.37*wNoise(sp*vec2(2.15*driftSpacing,1.7)+vec2(3.1,8.4))+.18*wm*sin(dot(q,wd)*5.5-flow*2.4)+.19*riffle;
          a=mix(a,stream,gate*.76);
        }
        float thread=smoothstep(.69,.99,riffle)*smoothstep(.62,.95,sin(local.y*.95-flow*1.34+sin(local.x*2.4)*2.1))*(1.-brackish);

        vec2 cg=q*1.25,id=floor(cg),fc=fract(cg)-.5;float h=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5453),ph=fract(flow*.9+h);
        float rd=length(fc-(vec2(fract(h*13.7),fract(h*29.3))-.5)*.45);
        float rp=step(.08,rain)*step(h,rain*.85)*step(abs(rd-ph*.42),.055)*(1.-ph);
        float crest=smoothstep(mix(1.06,.98,clamp(wm+rain*.4,0.,1.)),1.45,a);
        vec3 river=mix(vec3(.027,.095,.20),vec3(.042,.165,.29),smoothstep(-1.2,1.,a));
        // Open water has long, uneven oblique swell. As depth decreases the
        // wave train turns into the same shore-following breaker used on land.
        float oceanD=max(0.,seaFoam.x),seaPhase=coastPhase(p.x,oceanD,flow);
        float localSet=coastSet(p.x,flow),oceanRoll=sin(6.283*seaPhase+.70);
        float deepWave=smoothstep(4.8,14.,oceanD),openRoll=0.;
        if(deepWave>0.){
          float wAlong=dot(seaOrigin,vec2(1.65,-.72))*.20;
          float wAcross=dot(seaOrigin,vec2(.72,1.65))*.28-flow*.37;
          float wN1=wNoise(vec2(wAlong,wAcross)),wN2=wNoise(vec2(wAlong*.71+31.7,wAcross*.79+11.3));
          float wAmp=.2+.8*(.5+.5*wN2);
          openRoll=sin(dot(seaOrigin,vec2(.72,1.65))-flow*1.32+sin(seaOrigin.x*.36)*1.15+wN1*3.1)*wAmp;
        }
        float oceanValue=mix(oceanRoll*(.55+.45*localSet),openRoll,deepWave)*.76+.24*a;
        vec3 oldSea=mix(vec3(.012,.055,.089),vec3(.023,.125,.158),smoothstep(-1.2,1.,a));
        // Keep the old shared brackish color where the river ribbons overlap
        // the sea; the new offshore swell only takes over beyond that mouth.
        float oceanGate=step(-999.,vCoast.x)*(1.-(1.-smoothstep(mouth.z*.92,mouth.z*1.55,abs(q.x-mouth.x)))*(1.-smoothstep(mouth.y+.8,mouth.y+4.8,q.y)));
        vec3 sea=mix(oldSea,mix(vec3(.012,.059,.088),vec3(.031,.149,.174),smoothstep(-1.1,1.,oceanValue)),oceanGate);
        // Poison drifts from the eastern banks into the estuary; identical field across both water meshes.
        float swirl=sin(q.y*.25-flow*.14+sin(center*.4)*.72)+.25*sin(q.y*.63-flow*.22);
        float toxin=poisonField(q,flow,mouth);
        float sheen=smoothstep(.55,1.5,swirl)*smoothstep(-.2,1.2,a);
        vec3 toxic=mix(vec3(.010,.040,.024),vec3(.020,.084,.057),smoothstep(-1.2,1.,a)) + vec3(.002,.006,.004)*sheen;
        // Deeper poisoned saltwater keeps a darker olive-green swell, distinct
        // from the lighter fresh river and the ochre muddy shore shallows.
        // A coherent dark teal-olive liquid body keeps moving swells
        // inside one aquatic hue family rather than alternating with lawn.
        vec3 toxicSea=mix(vec3(.008,.034,.030),vec3(.014,.068,.058),smoothstep(-1.2,1.,mix(a,oceanValue,oceanGate)))+vec3(.002,.006,.005)*sheen;
        float salt=brackish*smoothstep(mouth.y-12.,mouth.y+9.,q.y)*smoothstep(0.,3.,center);
        toxic=mix(toxic,toxicSea,salt);
        vec3 c=mix(mix(river,sea,brackish)+vec3(.075,.058,.023)*plume,toxic,toxin*.91);
        float clearCoast=(1.-smoothstep(-12.,-5.,center))*smoothstep(-.04,.35,vCoast.x)*(1.-smoothstep(.8,4.5,vCoast.x))*brackish*(1.-vCoast.y);
        vec3 shallows=mix(vec3(.030,.115,.14),vec3(.063,.20,.185),smoothstep(-1.,1.,a));
        c=mix(c,shallows,clearCoast*.78);
        // A separate shallow brackish seep hugs the actual east coast. Irregular lobes,
        // algae mats and ochre sediment dissipate progressively into open blue water.
        float reach=11.+2.4*sin(q.x*.19)+1.5*sin(q.x*.43+flow*.11);
        float marsh=vCoast.y*smoothstep(-.85,.1,vCoast.x)*(1.-smoothstep(1.,reach,vCoast.x));
        float ooze=.58*sin(q.x*.55-vCoast.x*.71+flow*.08)+.30*sin(q.x*.21+vCoast.x*1.47-flow*.23)+.12*sin(local.x*4.);
        vec3 mud=mix(vec3(.014,.027,.013),vec3(.032,.059,.028),smoothstep(-1.,1.,mix(a,oceanValue,oceanGate)*.57+ooze*.79));
        mud=mix(mud,vec3(.046,.037,.021),smoothstep(.08,.81,-ooze)*.35);
        c=mix(c,mud,marsh*.98);
        float algae=smoothstep(.56,.94,ooze)*(.55+.45*smoothstep(-.6,1.,a))*marsh*(1.-smoothstep(3.1,7.3,vCoast.x));
        c=mix(c,vec3(.036,.063,.023),algae*.35);
        // Water over shallow sediment is less saturated than offshore teal.
        // The true intersection drives both coasts, not a tan strip at capes.
        float shoreD=max(0.,seaFoam.x),shoreRag=.35*sin(q.x*.73+q.y*.41)+.22*sin(q.x*1.63-q.y*.69);
        float softCoast=smoothstep(12.,22.,min(q.x,${W.toFixed(1)}-q.x));
        float sediment=seaFoam.z*step(-999.,vCoast.x)*brackish*softCoast*(1.-smoothstep(.22,5.1+shoreRag*.8,shoreD));
        float shallowness=1.-smoothstep(.25,2.7+shoreRag*.3,shoreD);
        // The shoal simulates visible warm sand beneath the moving film;
        // farther out it fades into turquoise and the deep blue-green swell.
        vec3 clearShoal=mix(vec3(.042,.20,.22),vec3(.119,.289,.225),shallowness);
        clearShoal+=vec3(.014,.042,.042)*smoothstep(-.8,.95,oceanValue);
        vec3 shoal=mix(clearShoal,vec3(.029,.051,.024),clamp(vCoast.y*1.25+toxin*.33,0.,1.));
        c=mix(c,shoal,sediment*(.78+.17*smoothstep(-.5,.55,shoreRag)));

        // The true east tidal channel must read as water even on the fixed
        // palette: teal-green currents between olive mud fringes. Keep the
        // wider poisoned ocean green and leave the western sea untouched.
        float eastTide=step(-999.,vCoast.x)*smoothstep(.18,.65,vCoast.y)*smoothstep(.48,.85,toxin)
          *(1.-smoothstep(12.,24.,shoreD));
        float estuaryTide=(1.-step(-999.,vCoast.x))*smoothstep(mouth.y-11.,mouth.y+1.,q.y)
          *smoothstep(.56,.9,toxin)*smoothstep(3.,9.,center)*brackish;
        float tidalWater=max(eastTide,estuaryTide*.66);
        // Eastern tide uses the same broad ocean packet, not the old
        // independent pale-green/teal stripes. The river retains its original
        // current and the contaminated sediment still hugs the shoreline.
        float current=smoothstep(-1.05,1.0,mix(a*.72+swell*.28,oceanValue,oceanGate));
        vec3 aquatic=mix(mix(vec3(.010,.040,.024),vec3(.008,.034,.030),oceanGate),
                          mix(vec3(.020,.084,.057),vec3(.014,.068,.058),oceanGate),current);
        float siltLip=(1.-smoothstep(.35,3.45+shoreRag,shoreD))*eastTide;
        aquatic=mix(aquatic,vec3(.014,.027,.013),siltLip*.35);
        // Thin moving reflective strands rather than random meadow patches.
        float gleam=smoothstep(.73,.96,mix(swell+.14*riffle,oceanRoll,oceanGate))*smoothstep(.26,.72,ooze);
        aquatic=mix(aquatic,vec3(.035,.142,.100),gleam*.25);
        c=mix(c,aquatic,tidalWater*.88);

        // Still, enclosed backwaters near burned earth are oily slate pools with a
        // reflective surface, not the green meadow-looking colour of the flowing channel.
        float pond=step(190.,edge.y)*(1.-step(-999.,vCoast.x)), oily=pond*smoothstep(.20,.72,toxin);
        vec3 still=mix(vec3(.018,.038,.045),vec3(.036,.065,.058),smoothstep(-.9,1.,a));
        c=mix(c,still,oily*.98);
        vec3 crestTint=mix(mix(vec3(.34,.59,.69),vec3(.40,.67,.66),brackish),vec3(.09,.16,.095),toxin);
        crestTint=mix(crestTint,vec3(.29,.43,.45),oily);
        crestTint=mix(crestTint,vec3(.08,.13,.065),marsh*.9);
        crestTint=mix(crestTint,vec3(.064,.14,.105),tidalWater*.64);
        c=mix(c,crestTint,clamp(crest*.67+rp*.55+thread*.32,0.,1.)*(1.-marsh*.61));
        // Local foamy eddies peel downstream from the two heaps of collapsed bridge timbers.
        float bx=${BRIDGES[3][0].toFixed(3)}, bz=${BRIDGES[3][1].toFixed(3)}, bw=${(BRIDGES[3][2]/2).toFixed(3)};
        float downstream=q.y-bz, heapX=abs(q.x-bx)-bw*.68;
        float wake=(1.-smoothstep(.12,.48,abs(heapX-sin(downstream*.73-flow*.52)*.28)))
          *smoothstep(-.9,.6,downstream)*(1.-smoothstep(3.,6.9,downstream));
        wake*=smoothstep(.03,.84,sin(downstream*2.3-flow*2.2+heapX));
        c=mix(c,mix(vec3(.53,.68,.68),vec3(.48,.56,.32),toxin),wake*.59);
        // A sparse, broken current filament follows the actual outer bank
        // using river-following coordinates. It travels downstream rather
        // than flickering as a tile pattern, and never enters pond or sea.
        if(vCoast.x<-999.&&pond<.5&&edge.x>1.8&&edge.y<3.8&&q.y>17.25&&q.y<mouth.y-11.){
          float bankFlow=smoothstep(17.25,18.8,q.y)*(1.-smoothstep(mouth.y-13.,mouth.y-11.,q.y));
          bankFlow*=smoothstep(1.8,2.5,edge.x)*smoothstep(.30,.90,edge.y)*(1.-smoothstep(2.1,3.8,edge.y));
          vec2 st=vec2(edge.y*1.22+sign(center)*8.3,q.y*.22-flow*.49);
          float fil=wNoise(st)+.36*wNoise(st*2.15+vec2(9.2,3.1));
          float current=smoothstep(.32,.78,fil)*bankFlow;
          c=mix(c,c*1.32+vec3(.010,.016,.006)+toxin*vec3(.022,.040,.007),current*.58);
        }
        // Water from the last physical drop keeps churning after the
        // bridge hides its plunge. Turbid eddies widen before dissolving
        // into the existing downstream current, on the same river mesh.
        if(vCoast.x<-999.&&pond<.5&&q.y>16.4&&q.y<24.){
          float down=q.y-16.4,bank=smoothstep(.12,.62,edge.y);
          float bend=.27*sin(down*.70-flow*.21)-.14;
          float rag=.24*sin(down*1.2+flow*.34);
          float fan=(1.-smoothstep(2.0+down*.08+rag,3.6+down*.09+rag,abs(center-bend)))*bank;
          float pool=smoothstep(0.,1.8,down)*(1.-smoothstep(4.4,7.6,down))*fan;
          float n=wNoise(vec2(center*mix(3.,1.25,clamp(down/8.,0.,1.)),down*.55-flow*1.5));
          float bubbles=wNoise(vec2(center*9.,down*3.-flow*3.2));
          float lace=smoothstep(.06,.55,n*.42+bubbles*.58);
          float flecks=smoothstep(.47,.83,bubbles)*smoothstep(-.40,.45,n);
          float foamFan=pool*(.28*lace+.31*flecks);
          vec3 milk=mix(vec3(.080,.230,.270),vec3(.100,.190,.100),toxin);
          c=mix(c,milk,pool*.21);
          vec3 whitewater=mix(vec3(.44,.84,.90),vec3(.48,.76,.42),toxin);
          c=mix(c,whitewater,foamFan*.72);
        }
        // The river separates around the island. Long broken current
        // packets follow the actual inner-bank distance, rather than the
        // original large intersecting cells which looked like floating
        // pink/teal scraps. Keep the local poison field and both banks.
        if(vCoast.x<-999.&&pond<.5&&abs(dz)<20.5&&q.y>24.){
          float forkGate=(1.-smoothstep(15.3,20.5,abs(dz)))*smoothstep(24.,25.8,q.y)*smoothstep(.10,.70,min(edge.x,edge.y));
          vec2 fork=vec2(edge.x*1.24+sign(center)*9.7,q.y*.25-flow*.45);
          float bend=wNoise(vec2(q.y*.12-flow*.065,sign(center)*13.1));
          fork.x+=bend*.73;
          float current=wNoise(fork)*.80+.37*wNoise(fork*vec2(1.85,1.7)+vec2(7.2,13.1));
          float lift=smoothstep(-.72,.80,current);
          vec3 clear=mix(vec3(.025,.102,.155),vec3(.040,.168,.213),lift);
          vec3 sick=mix(vec3(.010,.040,.024),vec3(.020,.084,.057),lift);
          float ripple=smoothstep(.44,.89,current)*smoothstep(-.38,.64,wNoise(fork*.67+vec2(2.1,6.4)));
          vec3 sheen=mix(vec3(.073,.236,.275),vec3(.035,.142,.100),toxin);
          vec3 running=mix(mix(clear,sick,toxin),sheen,ripple*mix(.34,.23,toxin));
          c=mix(c,running,forkGate*.88);
        }
        // Inner-island sediment shoals share the seeded deposition gaps.
        if(vCoast.x<-999.&&pond<.5&&abs(dz)<15.9&&center<-.5){
          float ph=${islandSiltPhase(T.seed).toFixed(6)};
          float arc=smoothstep(.05,.64,.64*sin(q.y*.51+ph+.55*sin(q.y*.19+ph))+.36*sin(q.y*.87-ph*1.5));
          float shoal=arc*smoothstep(3.,4.5,abs(dz))*(1.-smoothstep(13.6,15.9,abs(dz)))*(1.-smoothstep(-2.,-.5,center));
          shoal*=1.-smoothstep(.22,.75+1.10*arc,edge.x);
          vec3 silt=mix(vec3(.055,.155,.18),vec3(.099,.252,.222),smoothstep(-1.1,1.,a));
          c=mix(c,silt,shoal*.84);
        }
        float surf=1.-smoothstep(.12,.68,min(edge.x,edge.y));
        surf*=smoothstep(-.2,1.2,a)*(.70+.30*sin(local.y*2.7-flow*1.1));
        // Sea swell bends along the true coast/rock waterline. Shoreward
        // crest movement, broken alongshore fronts, thin foam and soft runup.
        // The distance field is continuous on the mesh; detail still pixelates.
        float isSea=step(-999.,vCoast.x)*smoothstep(.30,.90,brackish);
        float d=oceanD,lace=coastLace(p.xz,flow);
        // The leading breaker arrives at the precise same phase and location
        // as the conformal swash ribbon. Unequal curved packets dissolve
        // into short trailing lace rather than several parallel white lines.
        float thin=coastCrest(seaPhase),trail=smoothstep(.035,.10,seaPhase)*(1.-smoothstep(.13,.28,seaPhase));
        float fringe=(thin*(.47+.53*lace)+trail*lace*.28)*(.24+.76*localSet);
        float shallow=(1.-smoothstep(2.0,6.7,d))*(1.-smoothstep(.50,1.,marsh))*seaFoam.z;
        float contact=(1.-smoothstep(.02,.46,d))*(.22+.78*localSet)*thin*seaFoam.z;
        float around=.62*sin(q.x*2.9+q.y*1.7-flow*.49)+.38*sin(q.x*4.7-q.y*3.5+flow*.32);
        float rockContact=seaFoam.y*smoothstep(-.19,.70,around)*(.45+.55*lace);
        float coastal=clamp(fringe*shallow*(.66+.12*wm)+contact*.27+rockContact*.47,0.,.82)*(1.-marsh*.42);
        vec3 foam=mix(mix(mix(mix(vec3(.60,.76,.70),vec3(.15,.23,.12),toxin),vec3(.47,.56,.52),oily),vec3(.12,.18,.08),marsh),vec3(.74,.88,.86),isSea*(1.-toxin)*(1.-marsh)*.68);
        c=mix(c,foam,mix(surf*.76,coastal,isSea));
        // High glacial water is a broad, much calmer basin. The local
        // wind ripple field drifts in broken packets; unlike the running
        // river it does not repeat a crosshatch of strong intersecting swells.
        if(vCoast.x<-999.&&pond<.5&&q.y<5.){
          float lkFade=1.-smoothstep(1.5,5.,q.y);
          vec2 lkDir=vec2(.87,.49);
          vec2 lkBase=vec2(dot(q,lkDir),dot(q,vec2(-lkDir.y,lkDir.x)));
          vec2 lkUv=lkBase*vec2(.42,2.2)+vec2(0.,-flow*.48)+vec2(wNoise(q*.45)*.65,wNoise(q*.45+9.7)*1.2);
          float lkN=wNoise(lkUv)*.58+.30*wNoise(lkUv*vec2(1.4,3.1)+vec2(5.2,8.7))+.34*wNoise(lkUv*.37+vec2(1.7,4.9));
          float lkBrk=smoothstep(-.5,.65,wNoise(q*1.05+vec2(2.6,flow*.11)));
          float lkR=clamp(.5+.5*lkN*(.5+.5*lkBrk)*(.75+.25*wm)*1.35,0.,1.);
          vec3 lkBlue=mix(vec3(.015,.061,.113),vec3(.040,.179,.204),lkR);
          vec3 lkGreen=mix(vec3(.021,.064,.046),vec3(.062,.166,.108),lkR);
          float lkIce=(1.-smoothstep(.04,.72,min(edge.x,edge.y)))*(.5+.5*smoothstep(-.3,.8,wNoise(q*3.3-flow*.25)));
          vec3 lkC=mix(lkBlue,lkGreen,toxin)+mix(vec3(.024,.058,.073),vec3(.026,.062,.045),toxin)*smoothstep(.58,.98,lkR);
          lkC+=mix(vec3(.048,.078,.093),vec3(.032,.061,.037),toxin)*lkIce*.48;
          c=mix(c,lkC,lkFade*.96);
        }
        // Both overlapping river and sea triangles use one world-space material at the mouth.
        // Full core covers the actual ribbon; only the outside feathers into coastal surf.
        if(q.y>mouth.y-11.&&q.y<mouth.y+14.){
          float mg=smoothstep(mouth.y-11.,mouth.y-6.,q.y)*(1.-smoothstep(mouth.y+3.,mouth.y+14.,q.y));
          float ml=smoothstep(1.3*mouth.z,2.4*mouth.z,abs(q.x-mouth.x));
          mg*=clamp((1.-ml)*(1.+.12*ml*sin(q.y*.71+q.x*.39-flow*.16)),0.,1.);
          if(mg>.0){
            vec3 cm=mix(river,oldSea,smoothstep(mouth.y-6.,mouth.y+2.,q.y));
            vec3 cp=mix(vec3(.010,.040,.024),vec3(.020,.084,.057),smoothstep(-1.2,1.,a));
            cm=mix(cm,cp,toxin*.91);
            float plumeMix=(1.-smoothstep(.18*mouth.z,1.8*mouth.z,abs(q.x-mouth.x+.6*sin(q.y*.72-flow*.15))))*(.55+.45*smoothstep(-.65,.85,swirl));
            cm=mix(cm,mix(vec3(.046,.150,.164),vec3(.023,.062,.045),toxin),plumeMix*.26);
            cm=mix(cm,mix(vec3(.40,.67,.66),vec3(.09,.16,.095),toxin),clamp(crest*.36+rp*.42+thread*.22,0.,.6));
            c=mix(c,cm,mg);
          }
        }
        // Thin broken silt and reflective scum follow the real poisoned waterline,
        // not a screen-space outline. The high lake and clean western water stay untouched.
        if(toxin>.58&&q.y>18.5&&pond<.5){
          float bankDistance=mix(min(edge.x,edge.y),shoreD,isSea);
          float rag=.28*sin(q.x*1.21+q.y*.77)+.18*sin(q.x*.43-q.y*1.36);
          float lip=(1.-smoothstep(.18,1.45+rag,bankDistance))*smoothstep(.58,.88,toxin);
          float deposits=smoothstep(-.48,.73,ooze+.28*riffle);
          // Dilute ochre sediment gathers unevenly at the waterline; a few
          // drifting algae patches and broken surface glints catch the light.
          c=mix(c,mix(vec3(.073,.065,.032),vec3(.030,.088,.060),deposits),lip*.56);
          float quiet=wNoise(vec2(q.x*.91+q.y*.34,q.y*.68-flow*.10));
          float scum=smoothstep(.42,.80,quiet)*smoothstep(-.16,.67,ooze+.28*riffle);
          c=mix(c,vec3(.122,.164,.039),lip*scum*.68);
          float glint=lip*smoothstep(.15,.65,riffle)*smoothstep(.35,.80,a);
          c=mix(c,vec3(.084,.229,.145),glint*.67);
        }
        c+=vec3(.45,.62,.90)*flash*(.16+.35*crest);
        gl_FragColor=vec4(c*sun,1.);
      }`;
    this.water = new THREE.Mesh(waterSurface(T), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.waterU, vertexShader: 'attribute vec2 aEdge,aCoast; attribute vec3 aSeaFoam; varying vec2 edge,vCoast; varying vec3 p,seaFoam; void main(){ edge = aEdge; vCoast=aCoast; seaFoam=aSeaFoam; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader:waterFrag }));
    this.iceShelf=new THREE.Mesh(alpineShelfGeometry(),alpineShelfMaterial(this.waterU));
    this.waterfall=new THREE.Mesh(waterfallGeometry(streamBoulders(this.sim.map)),waterfallMaterial(this.waterU));this.waterfall.renderOrder=2;
    this.swash=new THREE.Mesh(coastSwashGeometry(this.sim.map),coastSwashMaterial(this.waterU));this.swash.renderOrder=3;
    this.backdrop=new THREE.Mesh(backdropGeometry(T),new THREE.MeshLambertMaterial({vertexColors:true})); this.backdrop.receiveShadow=true;
    this.scene.add(this.ground, this.water,this.backdrop,this.iceShelf,this.waterfall,this.swash);
  }
  // Trees and bridges only change when lumber is felled.
  // Reuse only the rock/alpine segment between dynamic gorge vegetation and
  // reservation-dependent beach scree. Its map layout and terrain are static;
  // the only cell query in this segment is ROCK membership, checked exactly.
  // Appending raw Float32 streams retains the original shared batch order and
  // shadow draws. A full/truncated segment is never captured or replayed.
  plantRockArt(p,map,T) {
    const plan=this.alpineArtPlan,meadow=getMeadowField(T),cached=this.rockArtCache;
    const flash=p.flash,entries=Object.entries(p.b);
    if(cached?.map===map&&cached.terrain===T&&cached.meadow===meadow&&cached.plan===plan&&
       cached.flash===flash&&cached.rock.length===map.cells.length&&
       map.cells.every((c,i)=>(c===3)===!!cached.rock[i])&&
       entries.every(([k,b])=>cached.parts[k]&&b.n+cached.parts[k].n<b.max)){
      for(const [k,b] of entries){
        const a=cached.parts[k];
        b.m.instanceMatrix.array.set(a.matrix,b.n*16);
        b.m.instanceColor.array.set(a.color,b.n*3);
        b.n+=a.n;
      }
      p.base.copy(cached.base);p.joint.copy(cached.joint);p.flash=cached.endFlash;
      return;
    }
    // A different map/terrain/support or altered ROCK membership invalidates
    // the sole cached recipe; never reuse a truncated prefix or stale geometry.
    this.rockArtCache=null;
    const starts=entries.map(([,b])=>b.n);
    this.drawRockArt(p,map,T);
    const n=entries.reduce((sum,[,b],i)=>sum+b.n-starts[i],0);
    // At most 1 MiB of matrix/color bytes plus one byte/cell, one recipe per view.
    if(n*19*4>1024*1024||entries.some(([,b])=>b.n>=b.max))return;
    const parts=Object.fromEntries(entries.map(([k,b],i)=>[k,{
      n:b.n-starts[i],
      matrix:b.m.instanceMatrix.array.slice(starts[i]*16,b.n*16),
      color:b.m.instanceColor.array.slice(starts[i]*3,b.n*3),
    }]));
    this.rockArtCache={map,terrain:T,meadow,plan,flash,parts,
      rock:Uint8Array.from(map.cells,c=>c===3?1:0),
      base:p.base.clone(),joint:p.joint.clone(),endFlash:p.flash};
  }

  drawRockArt(p,map,T) {
    for(const b of this.alpineArtPlan.allRocks){
      drawGorgeBoulder(p,b);
      // A small irregular snow cap on sheltered erratics, not a second
      // snow-coated geometric boulder. Embedded mineral remains exposed.
      if(b.snow>.36&&b.w>.72){
        p.at(b.x,b.y,b.z,b.ry);
        p.put('blob',-b.w*.09,b.h*.88,-b.l*.03,b.w*(.42+.30*b.snow),b.h*.14,b.l*.56,'#cddde5',.05,.12,-.10);
      }
    }
    for(const b of this.alpineArtPlan.bergs)drawIceberg(p,b);
    for(const b of this.alpineArtPlan.foothills.rocks)drawGorgeBoulder(p,b);
    for(const t of this.alpineArtPlan.foothills.trees)drawSlopeCanopy(p,t,groundY(T,t.x,t.z));
    // The same split-slab, erratic and layered-crag forms recur across real rock blockers throughout
    // the valley. Each piece is bedded into its own world-space ground instead of floating at y=0.
    for(const b of map.layout.boulders||[]){
      const y=groundY(map.terrain,b.x,b.z)-b.h*.16;
      drawGorgeBoulder(p,{...b,y,side:b.x<MID?-1:1});
    }
    // Small talus fragments spill down into the canopy margin. Their existing blocked cells and
    // exact ground anchors keep both the rocky toe and every timber track physically consistent.
    for(const b of map.layout.ecotoneScree||[]){
      const y=groundY(map.terrain,b.x,b.z)-b.h*.22;
      drawGorgeBoulder(p,{...b,y,side:b.side?1:-1},true);
    }
    for(const c of map.layout.evilCaves||[])drawEvilCave(p,c,map.terrain);
    for(const b of mineButtresses(map))drawGorgeBoulder(p,b);
    // Angular strata crown the actual sea-stack terrain; the base remains part of the height field and
    // its mapped rock cells prevent vessels sailing through. Irregular, tilted ledges keep them from reading
    // as perfectly round cones.
    const coastDice=rng(map.seed*8711+17);
    for(const S of map.terrain.seaStacks||[]){
      for(let j=0;j<(S.h>4.3?2:1);j++){
        const x=S.x+(coastDice()-.5)*S.rx*.68,z=S.z+(coastDice()-.5)*S.rz*.65,y=groundY(map.terrain,x,z);
        if(y<.30)continue;
        drawGorgeBoulder(p,{x,z,y:y-.38,w:S.rx*(.58+coastDice()*.40),h:.72+S.h*.19+coastDice()*.34,l:S.rz*(.52+coastDice()*.35),ry:coastDice()*6.28,kind:(coastDice()*3)|0,side:x<MID?-1:1,moss:.15});
      }
    }
    // Wave-worn rubble at the mountain/sea seam forms overlapping clusters.
    // These rocks are grounded on existing rock cells and their whole footprint
    // stays on rock (or outside the playable map), never in a navigable sea lane.
    const toeDice=rng(map.seed*10427+651),toeGroups=[];
    const solid=(x,z)=>{
      if(T.sea(x,z))return false;
      if(x<0||x>=W||z<0||z>=H)return T.rockCapeStrength(x,z)>.48||T.rockSea(x,z);
      return map.cells[idx(x|0,z|0)]===3;
    };
    for(const side of [0,1]){
      const sites=[];
      for(let i=0;i<50;i++){
        const edge=1+toeDice()*12,x=side?W-edge:edge,z=T.shoreY(x)-2.2+toeDice()*4.2;
        if(!solid(x,z)||T.rockCapeStrength(x,z)<.58||groundY(T,x,z)<-.18)continue;
        if(sites.some(t=>Math.hypot(t.x-x,t.z-z)<1.65))continue;
        sites.push({x,z});
      }
      for(const S of (T.seaStacks||[]).filter(t=>(t.x>=MID)===!!side)){
        const a=toeDice()*6.28,x=S.x+Math.cos(a)*S.rx*.27,z=S.z+Math.sin(a)*S.rz*.27;
        if(solid(x,z))sites.push({x,z});
      }
      for(const c of sites.slice(0,9)){
        const n=3+((toeDice()*3)|0),yaw=toeDice()*6.28;
        for(let k=0;k<n;k++){
          const angle=yaw+k*2.4,dist=k?(.16+toeDice()*.72):0;
          const x=c.x+Math.cos(angle)*dist,z=c.z+Math.sin(angle)*dist,w=.43+toeDice()*.55,l=.40+toeDice()*.58,h=.28+toeDice()*.54;
          if(!solid(x,z)||!solid(x-w*.5,z)||!solid(x+w*.5,z)||!solid(x,z-l*.5)||!solid(x,z+l*.5))continue;
          const y=groundY(T,x,z);
          if(y<-.29||toeGroups.some(t=>Math.hypot(t.x-x,t.z-z)<.15))continue;
          if((map.layout.boulders||[]).some(t=>Math.hypot(t.x-x,t.z-z)<Math.max(t.w,t.l)*.5+.19))continue;
          toeGroups.push({x,z});drawGorgeBoulder(p,{x,z,y:y-h*.24,w,h,l,ry:toeDice()*6.28,kind:(toeDice()*3)|0,side:side?1:-1,moss:0});
        }
      }
    }
  }

  plant() {
    const p = this.fpen;
    this.treePos ||= new Float32Array(W*H*4); // immutable seeded cell offsets, shared by stumps and saplings
    if(this.ruinPlanMap!==this.sim.map){
      this.ruinPlanMap=this.sim.map;this.islandRuins=islandRuinClusters(this.sim.map);
      this.ruinCells=new Set(this.islandRuins.flatMap(r=>r.cells));
    }
    const gorge=gorgeDressing(this.sim.map);
    // All added slope props occupy immutable ROCK; retain the exact same
    // plan across forest rebuilds. Generic decorative alpine trees yield to
    // the intentional foothill plantings, never the harvestable TREE cells.
    if(this.alpineArtMap!==this.sim.map){
      const map=this.sim.map;this.alpineArtMap=map;
      const rocks=upperAlpineBoulders(map,gorge),corners=northernCornerCrags(map,rocks,gorge),allRocks=[...rocks,...corners];
      this.alpineArtPlan={rocks,bergs:alpineIcebergs(map),corners,allRocks,foothills:foothillDressing(map,gorge,allRocks)};
    }
    this.tops=forest(p,this.sim.map,this.sim.stumps,this.treePos,this.sim.block,this.ruinCells,this.alpineArtPlan.foothills); // real tree perches
    this.forestRev = this.sim.forestRev;

    const r = rng(this.sim.map.seed + 1741), oak = ['#805334', '#8a5d38', '#91643e', '#795037', '#865b39'], wear = ['#67452f', '#9a6b42', '#765035'];
    for (const [k,[x,y,span=8]] of BRIDGES.entries()) {
      if(!bridgeOpen(k)){
        // Permanently collapsed low bridge: shattered deck ends stand on each bank, no usable center.
        for(const side of [-1,1]){
          p.at(x+side*(span/2+.45),0,y);
          for(let j=0;j<8;j++)p.box(side*(j*.24-.90),.08,0,.225,.13,2.8,j%2?'#735440':'#604634');
          p.box(-side*.6,.11,-1.14,.55,.17,.20,'#4b3c35').box(-side*.75,.19,.8,.72,.12,.22,'#53463a',0,0,.39);
          for(let j=0;j<5;j++){const dx=-side*(.26+j*.20);p.put('blob',dx,-.07,(j%3-1)*.65,.29,.36,.37,'#71695d');}
        }
        // Separate fixed dice. The ruins read as broken masonry abutments and heaps of
        // battered timber where water pushes against them, never a restored crossing.
        const wreckDice=rng(this.sim.map.seed+18673),stone=['#666158','#837a6b','#524d48','#8b8273'];
        for(const side of [-1,1]){
          const base=x+side*(span*.5-.27);
          p.at(base,-.31,y);
          for(let j=0;j<10;j++){
            const zz=(j-4.5)*.26,xx=side*(.12+(wreckDice()-.5)*.28);
            p.put('blob',xx,.17+(.045*wreckDice()),zz,.45+wreckDice()*.26,.37+wreckDice()*.29,.46,stone[j%4],.13*j,.4*j);
          }
          for(let j=0;j<17;j++){
            const z=y+(wreckDice()-.36)*3.65,dx=(.3+wreckDice()*Math.min(1.8,span*.27)),xx=base-side*dx;
            if(riverDist(xx,z)>-.12)continue;
            p.at(xx,-.30,z,wreckDice()*6.28);
            const large=j<8,w=.26+wreckDice()*.37;
            p.put('blob',0,large?.09:-.12,0,w,large?.34+wreckDice()*.36:.26,w*.83,stone[j%4]);
            if(j%3!==1)p.box(.06,.12,-.05,.32+wreckDice()*.38,.075,.12,'#5a4132',.16,0,(wreckDice()-.5)*.53);
            if(j%5===0)p.box(.08,.23,.12,.12,.49,.13,'#49362c',0,0,side*.37);
          }
        }
        for(const i of this.sim.map.ruin.keys())if(this.sim.map.ruin[i]===1&&r()<.64){
          const xx=i%W+.5,zz=(i/W|0)+.5;
          // Keep a broad clear central channel. Smaller wreckage between the piles is underwater only.
          const yaw=r()*6.28,w=.35+r()*.4;
          p.at(xx,-.46,zz,yaw);
          p.box(0,Math.abs(xx-x)>span*.25?.20:.06,0,w,.15,.22,'#58483a',0,.3,.4).put('blob',.08,.03,.1,.35,.32,.31,'#666254');
        }
        continue;
      }
      p.at(x, 0, y).span((span+3.6)/8.76,1); // deck and rails extend 1.8 cells onto each bank
      // Separate boards and flush grain strips keep the walking surface exactly at its old 0.14 height.
      for (let i = -18; i <= 18; i++) {
        const w = 0.241, edge = 0.018 + r() * 0.008, d = 2.9, dz = 0; // contiguous deck, weathered seams without see-through gaps
        p.box(i * 0.24 - edge / 2, 0.08, dz, w - edge, 0.12, d, oak[(r() * oak.length) | 0]);
        p.box(i * 0.24 + (w - edge) / 2, 0.08, dz, edge, 0.12, d, wear[(r() * wear.length) | 0]);
      }
      for (const s of [-1, 1]) {
        p.box(0, -0.035, s * 1.08, 8.76, 0.17, 0.2, '#483128'); // longitudinal bearer
        p.box(0, 0.57, s * 1.42, 8.76, 0.16, 0.16, '#70492f');
        p.box(0, 0.31, s * 1.42, 8.6, 0.12, 0.13, '#7b5334');
        p.box(-1.25, -0.15, s * 1.2, 0.18, 0.48, 0.18, '#352a25').box(1.25, -0.15, s * 1.2, 0.18, 0.48, 0.18, '#352a25');
        for (let i = -2; i <= 2; i++) {
          p.box(i * 2.08, 0.21, s * 1.42, 0.22, 1.08, 0.22, '#53382a');
          p.box(i * 2.08, 0.77, s * 1.42, 0.27, 0.08, 0.26, '#8a5d38');
          p.box(i * 2.08, 0.57, s * 1.539, 0.065, 0.065, 0.022, '#3a3030');
        }
        for (const e of [-1, 1]) {
          p.box(e * 4.16, -0.02, s * 1.42, 0.42, 0.18, 0.26, '#625450');
          p.box(e * 4.16, 0.075, s * 1.42, 0.3, 0.07, 0.22, '#85756c');
        }
      }
    }
    // The natural island banks are dressed by shore() on the real slope; only actual
    // traversable historic stepping stones get a deliberate level top.
    const isle=this.sim.map.island,rock=['#6f6a62','#7b766c','#625e58','#86807a'];
    for(let i=0;i<isle.length;i++)if(isle[i]&&this.sim.map.isle[i]===2){
      const x=i%W,y=Math.floor(i/W);p.at(x+.5,0,y+.5);
      for(const side of [-1,1]){const dz=(r()-.5)*.18,w=.36+r()*.08;
        p.box(side*.24,-.4,dz,w+.06,.92,w+.1,'#4c4843').box(side*.24,.1,dz,w,.08,w+.04,rock[(r()*4)|0]);
      }
    }
    // The raised dueling ring is on dry island land, with low worn grey stones and open approaches.
    for(let k=0;k<44;k++){
      const a=k*Math.PI*2/44;if(Math.abs(Math.sin(a))<.24)continue;
      const x=ISLE.x+Math.cos(a)*(ISLE.len-.08),z=ISLE.y+Math.sin(a)*(ISLE.len-.08),burn=islandScorch(x,z,this.sim.map.seed);
      if(distToLane(x,z)<.95)continue;
      p.at(x,.14,z,-a+Math.sin(k*17)*.09);
      p.box(0,.035,0,.46,.07,.25,burn>.34?k%2?'#60534c':'#41393a':k%2?'#9a9991':'#696765');
      if(k%4===0)p.box(.12,.075,.04,.20,.024,.09,burn>.34?'#897266':'#aca396',0,.4);
    }
    // A low arc of capped stakes marks the back rank, leaving its entries open.
    for (const [side, yard] of DUEL_STANDS.entries()) {
      for (const angle of [-0.86, -0.42, 0, 0.42, 0.86]) {
        const radius = yard.radius + 0.24;
        p.at(yard.x + (side ? 1 : -1) * radius * Math.cos(angle), 0, yard.y + radius * Math.sin(angle));
        p.box(0, 0.23, 0, 0.17, 0.46, 0.17, side ? '#514044' : '#796048');
        p.box(0, 0.46, 0, 0.20, 0.07, 0.20, side ? '#96665c' : '#a6aa80');
      }
    }
    const R=this.sim.layout.islandRuin;
    this.islandEmbers=[];this.ruinSmoke=[];
    // Broken ceremonial gates at the two ends of the ring carry the ruined frontier
    // into the arena architecture. Their ankle-high stones lie outside the combat floor.
    for(const side of [-1,1]){
      const x=ISLE.x + side*.8, z=ISLE.y + side*(ISLE.len+.22);
      if(distToLane(x,z)<1.3 || standEdge(x,z)<.7 || !onIsland(x,z)||shoreDist(x,z)<.7)continue;
      p.at(x,.025,z,side*.45);
      p.box(0,.07,0,.61,.14,.49,'#57504c').box(-.17,.16,.06,.24,.19,.21,'#3f3636',0,.28,.18)
        .box(.21,.10,-.10,.29,.14,.22,'#6e5a50',0,-.43).box(.06,.05,.21,.29,.095,.14,'#393133',0,.31);
      this.islandEmbers.push([x,z,.40]);
    }
    if(R){
      const rr=rng(this.sim.map.seed+9507),stone=['#77736b','#5a5953','#8e8678','#6a635f'];
      p.at(R.x,0,R.y,.12);
      p.box(0,.065,0,1.45,.13,1.24,'#635e54');
      for(const [side,high]of [[-1,1.08],[1,.62]])for(let j=0;j<5;j++){
        const H0=high*(.5+.5*rr()),z=(j-2)*.24;
        p.box(side*.52,H0/2,z,.23,H0,.25,stone[j%4]);
        if(j%2===0)p.box(side*.52,H0,z,.29,.09,.29,'#8c8271');
      }
      for(let j=0;j<4;j++)p.box((j-1.5)*.26,.28,-.51,.29,.56+.12*rr(),.23,stone[j%4]);
      p.box(.27,.75,-.25,.32,1.5,.30,'#57524c').box(.27,1.53,-.25,.42,.15,.40,'#383631');
      p.box(-.18,.35,.14,.85,.12,.54,'#594439',.23,-.3,.62);
      for(let j=0;j<7;j++)p.put('blob',(rr()-.5)*1.15,.13,(rr()-.5)*1.05,.20+.16*rr(),.16+.17*rr(),.23,stone[j%4]);
      p.put('blob',.08,.11,.40,.28,.16,.23,'#483424');
      p.box(-.52,.31,-.05,.24,.44,.28,'#393335').box(.27,1.30,-.25,.34,.17,.31,'#312e2f');
      p.box(.04,.15,-.34,1.1,.11,.10,'#322726',0,.4,.08).box(-.35,.27,.08,.62,.13,.12,'#41312a',0,-.58,-.19);
      // The watchpost's fractured lintel, doorway sill and ash-stained stone courses.
      p.box(-.44,.44,.26,.27,.10,.34,'#91806e').box(.49,.31,.22,.24,.085,.29,'#685a54');
      for(const [x,z,w,angle] of [[-.25,.35,.32,.40],[.17,.36,.27,.12],[.38,-.42,.26,-.16]])
        p.box(x,.075,z,w,.15,.17,'#554a43',.13,angle,-.12);
      p.box(-.15,.18,.37,.61,.075,.19,'#392d29',0,-.43,-.18);
      this.islandEmbers.push([R.x+.05,R.y+.4,.92],[R.x-.47,R.y-.28,.48],[R.x+.48,R.y+.34,.54]);
      this.ruinSmoke.push([R.x+.27,R.y-.25,1.62,.40,5.0]);
    }
    // Broken burned houses around the frontier, built up only over the existing blocked
    // cell footprints. Loose stones and roof fragments in adjacent clear sites remain ankle-high.
    const ruinDice=rng(this.sim.map.seed+24672),cells=this.sim.map.cells,grays=['#74645b','#99816d','#544b48','#685952','#817269'];
    for(const [n,C] of this.islandRuins.entries()){
      const sx=C.side,center=C.cells[0],walls=new Set(C.cells);
      for(const [j,cell] of C.cells.entries()){
        const x=cell%W+.5,z=Math.floor(cell/W)+.5,dx=x-C.x,dz=z-C.z,tree=cells[cell]===TREE;
        // Wall courses are erected only in blocked cells; when a worker clears the
        // timber, leave a stable low masonry pile instead of a wall clipping a new path.
        p.at(x,.025,z);
        p.box(0,.025,0,.81,.055,.78,'#51443c');
        for(let k=0;k<4;k++) {
          const a=ruinDice()*6.28,rr=.19+ruinDice()*.19;
          p.put('blob',Math.cos(a)*rr,.071,Math.sin(a)*rr,.18+ruinDice()*.18,.11+ruinDice()*.09,.19,grays[k%grays.length],.08,a);
        }
        p.box(.06,.10,.12,.36,.085,.10,'#342826',0,.4+.7*ruinDice(),.08);
        if(!tree)continue;
        const rotate=(j%2?Math.PI/2:0), height=.44+ruinDice()*.55;
        p.at(x,.025,z,rotate);
        // Partial corner walls, individual stones rather than smooth monoliths.
        const horseshoe=j%2===0||j===0;
        for(let row=0;row<4;row++)for(let k=0;k<3;k++){
          if(row===3&&k!==j%3)continue;
          if(row===2&&k===2&&j%2)continue;
          const by=.10+row*height*.23,dx0=(k-1)*.23+(row%2?.037:0),d=.25+(ruinDice()-.5)*.04;
          p.box(dx0,by,-.31,.222,height*.205,d,grays[(j+k+row)%grays.length],0,0,(ruinDice()-.5)*.08);
          if(horseshoe&&row<3&&k<2)p.box(.32,by,(k-.25)*.27,.21,height*.205,.25,grays[(j+k+row+2)%grays.length]);
        }
        // Charred interior roof beam and collapsed burnt window frame, inside its tile.
        p.box(-.12,.14,.09,.57,.10,.095,'#302626',.12,.65,.20)
          .box(-.27,.40,.28,.095,.63,.10,'#42312e',-.20,0,.13);
        if(j===0){
          // A broken gable retains half a window and its high stone jamb. All fragments
          // remain inside the blocked tile, adding a recognisable ruined house silhouette.
          p.box(-.26,.81,-.29,.22,.56,.24,'#958576')
            .box(-.26,1.13,-.29,.23,.16,.25,'#736358')
            .box(-.08,1.19,-.29,.19,.15,.23,'#827062')
            .box(.24,.65,-.29,.20,.39,.20,'#8b7460');
          p.box(-.18,.98,-.29,.32,.065,.23,'#4a3a34',0,0,.15);
          p.box(.03,.43,.27,.75,.11,.08,'#352724',-.14,.38,.37);
        } else if(j===1&&sx>0){
          // The southern family house retains a narrow, soot-black chimney with a broken cap.
          p.box(.23,.68,-.22,.25,.95,.25,'#685b56')
            .box(.23,1.16,-.22,.31,.10,.32,'#4b3d3a')
            .box(.23,1.20,-.22,.18,.035,.19,'#372b2c');
        }
      }
      // Small piles of demolished stone spread immediately beside the blocked ruins,
      // no tall parts or gameplay blockers placed on these open cells.
      const rubble=[];
      for(const cell of C.cells)for(const delta of [-1,1,-W,W]){
        const i=cell+delta,x=i%W+.5,z=Math.floor(i/W)+.5;
        if(walls.has(i)||rubble.includes(i)||cells[i]!==0||!this.sim.map.island[i]||distToLane(x,z)<3||
          shoreDist(x,z)<1.4||standEdge(x,z)<1.5||Math.hypot(x-ISLE.x,z-ISLE.y)<ISLE.len+1.45)continue;
        rubble.push(i);
      }
      for(const cell of rubble.slice(0,6)){
        const x=cell%W+.5,z=Math.floor(cell/W)+.5;
        p.at(x,.015,z,ruinDice()*6.28);
        for(let j=0;j<4;j++)p.put('blob',(ruinDice()-.5)*.56,.048,(ruinDice()-.5)*.56,.15+ruinDice()*.18,.09+ruinDice()*.08,.19,grays[j%5],.1,ruinDice()*6.28);
        p.box(.06,.05,.02,.43,.075,.09,'#42322b',0,ruinDice()*6.28);
      }
      const cx=center%W+.5,cz=Math.floor(center/W)+.5;
      this.islandEmbers.push([cx+.18,cz+.16,.92]);
      const next=C.cells[1],nx=next%W+.5,nz=Math.floor(next/W)+.5;
      this.islandEmbers.push([nx-.12,nz+.15,.58]);
      this.ruinSmoke.push([cx+.18,cz+.16,.48,.38,4.7],[nx-.12,nz+.15,.30,.26,2.4]);
    }
    // Persistent visual coals tucked into existing TREE cells, off paths, stands and arena.
    const ar=rng(this.sim.map.seed+81039);
    for(let n=0;n<100 && this.islandEmbers.length<9;n++){
      const z=ISLE.y-18+ar()*34,x=riverX(z)+(ar()-.5)*5.5;
      if(islandScorch(x,z,this.sim.map.seed)<.6 || shoreDist(x,z)<1.4 || distToLane(x,z)<2.6 ||
          standEdge(x,z)<1.4 || Math.hypot(x-ISLE.x,z-ISLE.y)<ISLE.len+1.2 || this.sim.map.cells[idx(Math.floor(x),Math.floor(z))]!==TREE ||
          this.islandEmbers.some(e=>Math.hypot(e[0]-x,e[1]-z)<2.1))continue;
      const q=.22+ar()*.13;
      p.at(x,.035,z,ar()*6.28).box(0,.035,0,q*2.5,.07,q*1.6,'#292527').box(.06,.09,.01,q,.04,.06,'#62352a');
      this.islandEmbers.push([x,z,q]);
    }
    // Forward watchtower plots out on the roads: a packed-earth pad pegged at its corners, the pegs capped in the
    // owner's colour, so the post can be seen waiting long before it is bought and raised.
    for (const [side, plots] of this.sim.layout.plots.entries()) for (const [x, y] of plots.tower ?? []) {
      p.at(x + 0.5, 0, y + 0.5);
      p.box(0, 0.012, 0, 1.08, 0.024, 1.08, side ? '#5d5249' : '#7a6a4f');
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        p.box(dx * 0.6, 0.2, dz * 0.6, 0.09, 0.4, 0.09, side ? '#4a3a36' : '#6e5a40');
        p.box(dx * 0.6, 0.42, dz * 0.6, 0.12, 0.06, 0.12, side ? '#c0392b' : '#3f7fe0');
      }
    }
    // Reserve the packed yards and their entrances from grass, deadfall and rock scatter.
    const map = this.sim.map;
    const reserved = new Uint8Array(this.sim.plotMask());
    for(const i of [...(map.layout.mineTracks||[]).flat(),...(map.layout.forestryTracks||[]).flat()])reserved[i]=1;
    for(const i of map.layout.evilGraph?.floorCells||[])reserved[i]=1;
    for (let i = 0; i < reserved.length; i++) {
      const x=i%W+.5,z=Math.floor(i/W)+.5;
      if (standEdge(x,z)<.8 || map.isle[i] || islandScorch(x,z,map.seed)>.09) reserved[i]=1;
    }
    for(const s of [0,1]){
      const yard=keepYardCells(this.sim,s),dice=rng(map.seed+1117+s*347);
      // Keep all four established walkways clear of incidental stone props.
      for(const i of yard)reserved[i]=1;
      for(const t of keepGardenPockets(this.sim,s)){
        const {x,z,ry,seed}=t;
        p.at(x,0,z,ry+(dice()-.5)*.13);
        if(!s){
          // Short wall-aligned hedge/flower plots, set into native grass,
          // not a continuous retaining wall or ring of tinted ground.
          const w=.54+.20*seed;
          p.put('blob',0,.021,0,w,.038,.64,'#6b6447',0,.07);
          if(seed>.42){
            p.put('blob',0,.13,0,w*.85,.24,.50,'#365e35');
            p.put('blob',-.12,.22,.07,.29,.24,.31,'#4b773e');
            p.put('blob',.12,.24,-.08,.28,.27,.34,'#426e36');
          }else{
            for(let j=0;j<3;j++){
              const a=j*2.09+seed*3,dx=Math.cos(a)*.16,dz=Math.sin(a)*.17;
              p.put('blob',dx,.085,dz,.20,.14,.20,'#47763a');
              p.put('blob',dx,.17,dz,.085,.058,.085,['#d4abac','#f1d581','#f0e6c6'][j]);
            }
          }
          for(const sign of [-1,1])p.put('blob',sign*w*.39,.04,.17,.13,.075,.15,'#938874',0,sign*.15);
        }else{
          // A sparse tribal refuse/honor pocket; bones and splintered stakes
          // rest on the existing blighted ground with no circular mud decal.
          p.put('blob',.02,.025,0,.52,.05,.55,'#59463d');
          p.put('blob',.02,.15,.03,.22,.19,.24,'#baad8b').box(.02,.08,.14,.14,.06,.08,'#aa9d82');
          for(let j=0;j<2;j++)p.box((dice()-.5)*.26,.085,(dice()-.5)*.27,.23,.052,.065,'#c6b99b',0,dice()*6.28);
          if(seed>.55)p.box(-.22,.21,-.08,.09,.38,.10,'#4a3833',0,.4,.18).put('blob',-.22,.41,-.08,.12,.14,.13,'#9a6348');
        }
      }
    }
    for(const t of civicPockets(this.sim)){
      reserved[t.cell]=1;
      p.at(t.x,0,t.z,t.seed*6.28);
      p.put('blob',0,.018,0,.60,.035,.43,'#786c4d');
      for(let k=0;k<4;k++){
        const a=t.seed*10+k*1.9,r=.14+.05*(k%2),x=Math.sin(a)*r,z=Math.cos(a)*r;
        p.put('blob',x,.095,z,.23,.18,.17,k%2?'#416932':'#62803c');
        p.put('blob',x,.196,z,.09,.063,.09,['#e1d0a0','#c57a91','#d4b95b','#f0e6b8'][(k+Math.floor(t.seed*4))%4]);
      }
      p.put('blob',-.23,.035,.04,.19,.065,.16,'#938a72').put('blob',.18,.032,-.14,.23,.061,.16,'#a49b82');
    }
    // Rooted marsh ecology follows the true tidal line, clustered by the same habitat
    // profile as the water's offshore sediment and algae plume. Clear of active port berths.
    const T=map.terrain,coastalRoots=swampCoast(p,map,reserved,(x,z)=>groundY(T,x,z));
    for(const pit of (map.layout.evilGraph?.pits||[]).filter(p=>!p.main)){
      const dice=rng(map.seed+Math.floor(pit.x*541+pit.y*73)),paths=map.layout.evilGraph.planned;
      for(let k=0;k<24;k++){
        const a=(k+.18*dice())*Math.PI*2/24,rx=Math.cos(a),rz=Math.sin(a);
        // Gaps at actual gravel entrances, not four artificial compass gaps.
        if(paths.some(i=>{const dx=i%W+.5-pit.x,dz=(i/W|0)+.5-pit.y,rad=Math.hypot(dx,dz);return rad>pit.r+.32&&rad<pit.r+1.8&&(dx*rx+dz*rz)/rad>.96;}))continue;
        const d=pit.r+.07+dice()*.16;p.at(pit.x+rx*d,0,pit.y+rz*d,-a);
        p.put('blob',0,.07,0,.28+dice()*.2,.18,.41,'#625653');
        if(k%4===0){const h=.42+dice()*.3;p.box(0,h*.5,0,.09,h,.10,'#514039',.16);if(k%8===0)p.glow(0,h+.08,0,.09,.15,.09,'#e98743');}
      }
    }
    const dressGround=(x,z)=>meadowGroundY(map.terrain,x,z);
    dress(p, map, { plotMask: () => reserved }, dressGround,this.meadowField?(x,z)=>baseGroundY(map.terrain,x,z):dressGround);
    // Large, seed-specific moraine boulders and rooted alpine groves frame the moving water.
    for(const b of gorge.rocks)drawGorgeBoulder(p,b);
    for(const b of streamBoulders(map))drawGorgeBoulder(p,b);
    for(const t of gorge.trees)drawTree(p,t.x,t.z,t.ry,t.k,t.blight,t.y,false,t.x>riverX(t.z));
    // Geometry-counting pens in headless art checks deliberately lack raw batches.
    // They still execute the same drawing recipe without caching.
    if(p.b===this.fixed&&typeof this.plantRockArt==='function')this.plantRockArt(p,map,T);
    else View.prototype.drawRockArt.call(this,p,map,T);
    // Dry cliff-to-sand rockfall, distinct from the wave-worn rubble offshore.
    for(const b of beachScree(map,reserved))drawGorgeBoulder(p,b);
    // Scrubby drowned roots on actual solid ground at the Evil mountain-bog transition;
    // bare sea cliffs themselves remain vegetation-free.
    for(const t of map.layout.marshToeScrub||[]){
      const y=groundY(map.terrain,t.x,t.z);p.at(t.x,y,t.z,t.ry);
      p.box(0,.28,0,.12,.63,.12,'#53453c',0,.2,.20);
      p.box(-.17,.50,.02,.33,.075,.08,'#51473c',0,-.14,.72);
      p.put('blob',-.21,.25,.10,.48,.28,.36,'#555d3b');
      p.put('blob',.19,.18,-.1,.38,.23,.32,'#435033');
    }
    for (const m of this.sim.layout.mountains ?? []) drawMountain(p, m.x - 1, m.y - 1, m.height, m.seed, m.x >= MID ? 1 : 0);
    const scorchPen={x:0,z:0,at(x,y,z,...args){this.x=x;this.z=z;p.at(x,y,z,...args);return this;},
      color(x,z,c){
        const b=islandScorch(this.x+x,this.z+z,map.seed);
        if(b>.06&&typeof c==='string'&&c[0]==='#'){
          const rgb=parseInt(c.slice(1),16),r=(rgb>>16)&255,g=(rgb>>8)&255,blue=rgb&255;
          if(g>r+8&&g>blue+10)c=b>.35?'#50433c':'#79644b';
        }
        return c;
      },
      box(x,y,z,w,h,d,c,...args){p.box(x,y,z,w,h,d,this.color(x,z,c),...args);return this;},
      put(kind,x,y,z,w,h,d,c,...args){p.put(kind,x,y,z,w,h,d,this.color(x,z,c),...args);return this;}
    };
    const shoreRoots=shore(scorchPen,this.sim.map,(x,z)=>groundY(map.terrain,x,z));
    const marshRoots=evilRiverMarsh(scorchPen,map,(x,z)=>groundY(map.terrain,x,z),shoreRoots);
    const woody=evilRiverWoodPlan(map,reserved,shoreRoots,marshRoots,coastalRoots);
    for(const a of woody.trees){
      const y=groundY(T,a.x,a.z);
      // The same inexpensive weeping-willow model roots actual ornamental banks.
      if(!a.snag&&((a.k*79.137)%1)>=.16)drawTree(scorchPen,a.x,a.z,a.ry,a.k,1,y,true);
      else{
        scorchPen.at(a.x,y,a.z,a.ry);
        scorchPen.box(0,.50,0,.20,1.03,.22,'#514b48',.06,0,.28)
          .box(-.17,1.04,.04,.15,.48,.13,'#81796f',.12,0,.42)
          .box(.14,.72,-.06,.10,.48,.10,'#625b57',.08,0,-.87);
      }
      p.at(a.x,y,a.z,a.ry);
      for(let k=0;k<3;k++){
        const ang=a.ry+k*2.094,dx=Math.cos(ang)*.31,dz=Math.sin(ang)*.31;
        const gy=groundY(T,a.x+dx,a.z+dz)-y;
        p.box(dx*.65,gy+.075,dz*.65,.48,.105,.11,'#48382d',.10,-ang,.12);
      }
    }
    drawEvilRiverWrack(p,woody,(x,z)=>groundY(T,x,z));
    // Scattered blackened splinters and ash pebbles, never on the duel floor, stands, or road.
    const charDice=rng(map.seed+21077);
    for(let i=0;i<map.cells.length;i++){
      const x=i%W+.5,z=Math.floor(i/W)+.5;
      if(!map.island[i]||map.cells[i]!==0||map.isle[i]||standEdge(x,z)<1||distToLane(x,z)<2.1||shoreDist(x,z)<1.0||islandScorch(x,z,map.seed)<.30||charDice()>.31)continue;
      const w=.12+charDice()*.16,pz=z+(charDice()-.5)*.35,px=x+(charDice()-.5)*.35;
      p.at(px,Math.max(0,groundY(map.terrain,px,pz)),pz,charDice()*6.28)
        .box(0,.035,0,w,.074,w*.74,charDice()>.5?'#534647':'#66574c')
        .box(.04,.07,.06,.11,.15,.04,'#3b3230',.2,0,.55);
    }
    // Each forecourt is marked out: banner poles at its mouth and by the gate, low stones along its edges.
    for (const [s, C] of this.sim.layout.court.entries()) {
      if (s === 1) {
        const dice = rng(this.sim.map.seed + 701);
        for (let k = 0; k < 34; k++) {
          const a = (k + .25*dice()) * Math.PI * 2 / 34;
          if (Math.abs(Math.sin(a)) < .37) continue;
          const radius=PIT.radius-.09+(.27*dice()-.10)+.11*Math.sin(a*3+this.sim.map.seed);
          p.at(C.face - PIT.offset + radius*Math.cos(a), 0, C.axis + radius*Math.sin(a), -a);
          if(dice()<.80){
            p.put('blob',0,.055,0,.30+.12*dice(),.13+.08*dice(),.33+.19*dice(),dice()<.5?'#685959':'#4f4546',.04,0,.12);
            if(dice()<.54)p.put('blob',.1,.024,.12,.13,.065,.17,'#796754');
          }
          if (k % 3 === 0) {
            const height = .65 + .55*dice();
            p.box(0,height/2,0,.13,height,.14,'#563a2e',.13);
            p.put('cone',0,height,.06,.16,.31,.16,k%2?'#cab798':'#81563b');
            if (k%2 === 0) p.glow(0,height+.16,.07,.1,.22,.1,'#ff982c');
          }
        }
        continue;
      }
      const at = (u, v) => p.at(C.face + C.dir * u, 0, C.axis + v), stone = '#8f93a0';
      // Boxwood hedges, flowering beds, a few knee-high stepping stones on either side of the gate walk.
      for (const v of [-1, 1]) {
        for (const u of [5.4, 7.6, 10.2]) at(u, v * (COURT.half - 0.1)).box(0, 0.16, 0, 0.3, 0.32, 0.3, stone).box(0, 0.36, 0, 0.2, 0.1, 0.2, s ? '#5a4f55' : '#7d818f');
        for (const u of [5.7, COURT.depth - 1.7]) { at(u, v * (u < 2 ? 1.9 : COURT.half - 0.1)).box(0, 0.12, 0, 0.36, 0.24, 0.36, stone).box(0, 1.15, 0, 0.09, 2.1, 0.09, '#3a2c28').box(C.dir * 0.03, 1.72, 0.07, 0.07, 0.8, 0.46, TEAM[s].main).box(C.dir * 0.03, 1.28, 0.07, 0.07, 0.14, 0.3, TEAM[s].trim); }
        for (let u = 4.8; u < COURT.depth - 2.2; u += 1) if (Math.abs(u - 3.6) > 0.5 && Math.abs(u - 6.6) > 0.5 && Math.abs(u - 9.6) > 0.5) at(u, v * (COURT.half - 0.18)).box(0, 0.05, 0, 0.7, 0.1, 0.16, stone); // a low kerb between the stones
      }
    }
    for (const b of Object.values(this.fixed)) { if (b.n >= b.max) console.warn('strgl: fixed batch full, scenery dropped'); b.flush(); }
    this.fixedDirty = false;
  }

  // ---------- camera ----------
  resize(w, h) {
    this.cssW = w; this.cssH = h;
    const dpr = window.devicePixelRatio || 1, px = this.pixel ? Math.max(1, Math.round(this.pixel * dpr)) : 1;
    const lw = Math.max(2, Math.ceil(w * dpr / px)), lh = Math.max(2, Math.ceil(h * dpr / px));
    this.r.setPixelRatio(1); this.r.setSize(lw, lh, false); this.pix.setSize(lw, lh); this.lw = lw; this.lh = lh;
    const small = +(Math.min(w, h) <= 520 || this.pixel >= 4); this.caps.rain = WX.CAPS.rain[small]; this.caps.splash = WX.CAPS.splash[small]; this.rainU.uRes.value.set(lw, lh);
    this.canvas.style.width = lw * px / dpr + 'px'; this.canvas.style.height = lh * px / dpr + 'px';
    const u = this.pix.post.uniforms; u.usePal.value = u.outline.value = this.pixel ? 1 : 0;
    this.setZoom(this.zoom);
  }
  setPixel(p) { this.pixel = p; this.resize(this.cssW, this.cssH); }
  // zoom is the view's height in world units. The widest fits the whole battlefield, both towns and the wild belt
  // between them, on any screen: by its width on a portrait or ordinary landscape screen, by its depth on a very wide
  // one. What then shows past the forest border is the plain dark wood of the background, never more geometry.
  farZoom() { return Math.max((H + NAVAL.offshore + FIT) * Math.sin(PITCH) + 2 * KEEP_TOP * Math.cos(PITCH), (W + FIT) * this.lh / this.lw); }
  setZoom(z) { this.zoom = Math.max(NEAR, Math.min(z, this.farZoom())); this.pan(0, 0); }
  // Move by world units; clamps so the view never leaves the forest border, and centres an axis the view outgrows.
  pan(dx, dy) {
    const hw = this.zoom * this.lw / this.lh / 2, hh = this.zoom / 2 / Math.sin(PITCH), c = (v, a, b) => a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v));
    this.goal.x = c(this.goal.x + dx, hw - 2, W + 2 - hw); this.goal.y = c(this.goal.y + dy, hh - NORTH_VIEW, H + NAVAL.offshore + 2 - hh);
  }
  // Points the camera at (x, y) on the ground, snapped to whole texels so pixels do not crawl; the view's half extents.
  frame(x, y) {
    const tx = this.zoom / this.lh, sp = Math.sin(PITCH), snap = v => Math.round(v / tx) * tx, lx = snap(x), lz = snap(y * sp) / sp;
    const C = this.cam, hh = this.zoom / 2, hw = hh * this.lw / this.lh; C.left = -hw; C.right = hw; C.top = hh; C.bottom = -hh; C.updateProjectionMatrix();
    C.position.set(lx, sp * CAM, lz + Math.cos(PITCH) * CAM); C.lookAt(lx, 0, lz);
    return { lx, lz, hw, hh };
  }
  aim(x, y, snap) { this.goal.x = x; this.goal.y = y; this.pan(0, 0); if (snap) Object.assign(this.look, this.goal); }
  dragBy(px, py) { const k = this.zoom / this.cssH; this.pan(-px * k, -py * k / Math.sin(PITCH)); Object.assign(this.look, this.goal); }
  // ---------- picking ----------
  // Which side's keep is under a client-space point, or -1. A ray through the real camera is tested against each
  // keep's full-height volume, so the towers and roof count wherever they are drawn, at any pan, zoom or pixel scale.
  pick(cx, cy, pad = 0.15) {
    const r = this.canvas.getBoundingClientRect(); if (!this.sim || !r.width || !r.height) return -1;
    pad = Math.max(pad, 5 * this.zoom / r.height);
    this.cam.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2), this.cam);
    let best = -1, bd = Infinity;
    for (const b of this.sim.buildings) if (b.type === 'keep' && b.hp > 0) {
      const base=this.buildingBaseY(b);this.box.min.set(b.x-pad,base,b.y-pad);this.box.max.set(b.x+b.w+pad,base+KEEP_TOP,b.y+b.h+pad);
      const hit = this.ray.ray.intersectBox(this.box, this.v3), d = hit && hit.distanceTo(this.ray.ray.origin);
      if (hit && d < bd) { bd = d; best = b.s; }
    }
    return best;
  }
  // Cache the one body plane and independent real doorway/footing samples. A
  // future terrain sampler is opted in with the same shared flag as land actors.
  buildingAnchor(b){
    const cache=this.buildingArtCache||(this.buildingArtCache=new WeakMap()),sampler=this.unitGroundSampler;
    let a=cache.get(b);
    if(!a||a.sampler!==sampler){
      const sim=this.sim,T=sim.map.terrain,base=buildingSupportY(sim,b,sampler);
      const art=buildingArt(b,sim.map.seed,sampler&&!this.meadowField?(x,z)=>sampler(T,x,z):(x,z)=>meadowGroundY(T,x,z),base);
      a={sampler,base,door:buildingDoorSupportY(sim,b,sampler),art};cache.set(b,a);
    }
    return a;
  }
  buildingBaseY(b){return this.unitGroundSampler?this.buildingAnchor(b).base:0;}
  roofY(b){return this.buildingBaseY(b)+roofOf(b);}
  // Which building is under a client-space point, or null: the same ray, against each standing building's footprint
  // raised to its drawn height. Building sites count too, so they can be inspected.
  // Far out a building is a few pixels across, so the pad grows to about five screen pixels, never below the one asked for.
  pickBuilding(cx, cy, pad = 0.15) {
    const r = this.canvas.getBoundingClientRect(); if (!this.sim || !r.width || !r.height) return null;
    pad = Math.max(pad, 5 * this.zoom / r.height);
    this.cam.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2), this.cam);
    let best = null, bd = Infinity;
    for (const b of this.sim.buildings) if (b.hp > 0) {
      const base=this.buildingBaseY(b);this.box.min.set(b.x - pad,base,b.y-pad);this.box.max.set(b.x+b.w+pad,base+roofOf(b),b.y+b.h+pad);
      const hit = this.ray.ray.intersectBox(this.box, this.v3), d = hit && hit.distanceTo(this.ray.ray.origin);
      if (hit && d < bd) { bd = d; best = b; }
    }
    return best;
  }
  landPointFromRay(){return meadowRayPoint(this.ray.ray,this.meadowField);}
  // World point to client-space pixels (the inverse of pick).
  screen(x, y, z) { const r = this.canvas.getBoundingClientRect(), v = this.v3.set(x, y, z); this.cam.updateMatrixWorld(); v.project(this.cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  director() { // drift toward the busiest fight
    if (!this.auto || this.t < this.nextCut) return;
    this.nextCut = this.t + 2; const home = x => this.me < 0 || (x < W / 2) === (this.me === 0) ? 1 : 0.5; this.heat = this.heat.filter(h => this.t - h.t < 4);
    const near = (x, y) => this.heat.reduce((n, h) => n + (Math.hypot(h.x - x, h.y - y) < 6 ? h.k : 0), 0) * home(x);
    let best = null, bs = Math.max(5, near(this.goal.x, this.goal.y) * 1.5);
    for (let i = 0; i < this.heat.length; i += Math.max(1, this.heat.length >> 5)) { const h = this.heat[i], s = near(h.x, h.y); if (s > bs) { bs = s; best = h; } }
    if (best) this.aim(best.x, best.y);
  }

  // ---------- effects ----------
  fxLift(x,z) { return this.unitGroundSampler ? landActorSupportY(this.sim,x,z,this.unitGroundSampler) : 0; }
  bit(o,landRelative=false) {
    if(this.bits.length>=900)return;
    const b={ vx: 0, vy: 0, vz: 0, g: 0, age: 0, life: 0.6, size: 0.12, c: '#fff', k: 'flat', ...o };
    if(this.unitGroundSampler&&(this.landFxEvent||landRelative)){b.y+=this.fxLift(b.x,b.z);b.landFx=true;} // lift once, then world-space motion
    this.bits.push(b);
  }
  burst(n, x, y, z, sp, o) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = sp * (0.4 + Math.random() * 0.6); this.bit({ x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (0.4 + Math.random()) * sp, g: 9, ...o, life: (o.life || 0.6) * (0.6 + Math.random() * 0.7) }); } }
  light(x, y, z, c, power, life) { if(this.flashes.length<48)this.flashes.push({ x, y:this.unitGroundSampler&&this.landFxEvent?y+this.fxLift(x,z):y, z, c, power:power*(this.weatherOpts?.reducedFlashes ? .24 : 1), life, age: 0 }); }
  // Shaped spell effects, drawn from the shared glow batch and capped: a ground ring growing from r0 to r1, a beam between
  // two points, a column of light. `at` delays the start. Nothing flickers: each shape only grows, thins and fades.
  shape(o) { if (this.fx.length < MAX_FX) this.fx.push({ age: -(o.at || 0), life: 0.5, y: 0.08, ...o, spin:this.weatherOpts?.reducedMotion?0:o.spin }); }
  ring(x, z, r0, r1, c, life, o) { this.shape({ k: 'ring', x, z, r0, r1, c, life, ...o }); }
  beam(x0, z0, x1, z1, c, core, life, o) { this.shape({ k: 'beam', x0, z0, x1, z1, c, core, life, y: 1, w: 0.22, ...o }); }
  pillar(x, z, c, core, life, o) { this.shape({ k: 'pillar', x, z, c, core, life, h: 5, w: 0.7, ...o }); }
  sigil(x,z,r,c,core,life,o={}) {this.shape({k:'sigil',x,z,r,c,core,life,sides:4,...o});}
  rune(x,z,r,c,core,life,pattern,o={}) {this.shape({k:'rune',x,z,r,c,core,life,pattern,...o});}
  crystals(x,z,r,c,core,life,o={}) {this.shape({k:'crystals',x,z,r,c,core,life,n:5,...o});}
  // Short, legible halo on the actual researched building; no passive particles or invented unlocks.
  researchFlare(e) {
    const S=this.sim?.sides?.[e.s],P=FX[e.s];if(!P||!S)return;
    const b=e.type==='tech'?(this.sim.standing?.(e.s,TECH[e.id]?.at)||S.keep):
      this.sim.buildings?.find(b=>b.s===e.s&&b.done&&Math.abs(b.x+b.w/2-e.x)<1e-6&&Math.abs(b.y+b.h/2-e.y)<1e-6);
    const x=e.x??(b?.x+b?.w/2),z=e.y??(b?.y+b?.h/2);if(!Number.isFinite(x)||!Number.isFinite(z))return;
    const good=e.s===GOOD,r=e.type==='tech'?.75:.57,lift=b?this.roofY(b)+.42:.6;
    // A curved expanding halo at the absolute roof height, not a square or triangular
    // outline over the building. Do not add terrain support again to this roof anchor.
    this.ring(x,z,r*.42,r,good?P.alt:P.main,.86,{spin:good?.25:-.25,lift});
    this.crystals(x,z,r*.78,good?P.alt:P.deep,good?P.core:P.alt,.72,{n:good?4:3,lift});
    this.burst(5,x,lift+.12,z,.65,{c:good?P.main:P.alt,k:'glow',g:-1.2,life:.65,size:.07});
    if(!good)this.burst(4,x,lift-.05,z,.6,{c:P.smoke,g:-.6,life:.8,size:.13});
    this.light(x,lift+.3,z,good?P.alt:P.main,8,.65);
  }
  marks(s, spots=[]) { // a ward (Good) or a curse (Evil) settling on each soldier
    const P = FX[s]; if (!P) return;
    for (const [x, y] of spots.slice(0, 8)) { this.ring(x,y,.15,.5,s===GOOD?P.alt:P.main,.55,{y:.1,grounded:true}); this.burst(3, x, s === GOOD ? 0.4 : 1.2, y, 0.6, { c: s === GOOD ? P.main : P.alt, k: 'glow', g: s === GOOD ? -2.5 : 2, life: 0.6, size: 0.07 }); }
  }
  drawShapes(p, dt) {
    for (const f of this.fx) {
      f.age += dt; if (f.age < 0 || f.age >= f.life) continue;
      const k = Math.min(1, f.age / f.life), fade = 1 - k;
      const cx=f.x??(f.x0+f.x1)/2,cz=f.z??(f.z0+f.z1)/2;
      if(this.look&&this.zoom){
        let dx=cx-this.look.x,dz=cz-this.look.y;
        if(f.k==='beam'){
          const bx=f.x1-f.x0,bz=f.z1-f.z0,q=Math.max(0,Math.min(1,((this.look.x-f.x0)*bx+(this.look.y-f.z0)*bz)/(bx*bx+bz*bz||1)));
          dx=f.x0+bx*q-this.look.x;dz=f.z0+bz*q-this.look.y;
        }
        if(Math.hypot(dx,dz)>this.zoom*Math.max(1,this.lw/this.lh)+8+(f.r||0))continue;
      }
      const calm=this.weatherOpts?.reducedMotion;
      if (f.k === 'ring') {
        const r = calm?f.r1:lerp(f.r0, f.r1, 1 - (1 - k) * (1 - k)), n = f.fine?20:Math.max(10, Math.min(28, Math.round(r * 9)));
        p.at(f.x, f.lift??f.y, f.z);
        for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + (f.spin || 0) * f.age, dx=Math.cos(a)*r,dz=Math.sin(a)*r; p.put('glow',dx,f.lift!=null?0:f.grounded&&this.sim?.map?.terrain?Math.max(0,meadowGroundY(this.sim.map.terrain,f.x+dx,f.z+dz)):this.unitGroundSampler?this.fxLift(f.x+dx,f.z+dz):0,dz, 6.2832 * r / n * (f.fine?.98:.62), f.fine?.025:.05 + .06 * fade, f.fine?.012+.03*fade:.09 * fade + .02, f.c, 0, -a - 1.5708, 0); }
      } else if(f.k==='sigil'){
        // Already sampled on the actual analytic ground (or an absolute roof lift).
        // Future meadow relief belongs in groundY itself; do not add fxLift again.
        const r=f.r*(calm?1:.75+.25*Math.min(1,k*4)),n=Math.min(6,Math.max(3,f.sides||4)),angle=(f.spin||0)*f.age+Math.PI/n;
        // Draw a few beveled straight edges rather than another circle; faction symbols still read at pixel scale.
        for(let i=0;i<n;i++){
          const a=angle+i*6.2832/n,b=angle+(i+1)*6.2832/n,x0=f.x+Math.cos(a)*r,z0=f.z+Math.sin(a)*r,x1=f.x+Math.cos(b)*r,z1=f.z+Math.sin(b)*r;
          const x=(x0+x1)/2,z=(z0+z1)/2,h=f.lift??(this.sim?.map?.terrain?Math.max(0,meadowGroundY(this.sim.map.terrain,x,z))+.09:.09);
          const len=Math.hypot(x1-x0,z1-z0)*(f.broken?.59:.94),ry=Math.atan2(z0-z1,x1-x0);
          p.at(x,h,z).put('glow',0,0,0,len,.035+.035*fade,.05+.045*fade,f.c,0,ry,0);
          p.at(x0,h+.018,z0).put('glow',0,0,0,.08+.1*fade,.04,.08+.1*fade,f.core,0,angle,0);
        }
      } else if(f.k==='rune'){
        // Fragmented engraved marks: two-tone char/ice recess and emissive strokes following the terrain.
        // All patterns use <=24 primitives. Geometric silhouettes survive palette changes and low zoom.
        const r=f.r*(calm?1:.84+.16*Math.min(1,k*5)),turn=(f.spin||0)*f.age;
        const ice=f.pattern==='frost',gate=f.pattern==='gate',claw=f.pattern==='claw',fire=f.pattern==='ember',soul=f.pattern==='soul',crown=f.pattern==='crown';
        const n=ice?6:gate?4:claw?3:fire?8:soul?3:crown?4:4;
        const stroke=(x0,z0,x1,z1,w,c,base=true)=>{
          const x=(x0+x1)/2,z=(z0+z1)/2,h=f.lift??(this.sim?.map?.terrain?Math.max(0,meadowGroundY(this.sim.map.terrain,x,z))+.075:.075);
          const len=Math.hypot(x1-x0,z1-z0),ry=Math.atan2(z0-z1,x1-x0);
          if(base)p.at(x,h,z).put('flat',0,0,0,len+.035,.034,w*1.7,f.under||'#292f32',0,ry,0);
          p.at(x,h+.028,z).put('glow',0,0,0,len,.035,w*(.46+.54*fade),c,0,ry,0);
        };
        for(let i=0;i<n;i++){
          const a=turn+i*6.2832/n+(ice?Math.PI/6:Math.PI/4);
          const ca=Math.cos(a),sa=Math.sin(a),tang=(v,u)=>[f.x+(ca*v-sa*u)*r,f.z+(sa*v+ca*u)*r];
          const segment=(v,u,v1,u1,w,c,base=true)=>stroke(...tang(v,u),...tang(v1,u1),w,c,base);
          if(ice){segment(.85,-.34,.85,.34,.065,f.c);segment(.70,0,1.02,0,.065,f.core,false);segment(.72,-.11,.62,0,.04,f.core,false);}
          else if(gate){segment(.78,-.37,.93,-.14,.075,f.c);segment(.93,-.14,.93,.14,.075,f.core,false);segment(.93,.14,.78,.37,.075,f.c);}
          else if(claw){segment(.40,-.32,.95,.14,.10,f.c);segment(.42,-.08,.74,.31,.055,f.core,false);}
          else if(fire){segment(.94,-.20,.94,.20,.09,f.c);segment(.75,0,.89,0,.052,f.core,false);}
          else if(soul){segment(.79,-.45,.96,0,.095,f.c);segment(.96,0,.79,.45,.075,f.c);segment(.79,0,.46,.13,.06,f.core,false);}
          else if(crown){segment(.83,-.29,1.02,0,.07,f.c);segment(1.02,0,.83,.29,.07,f.c);segment(.68,-.11,.68,.11,.06,f.core,false);}
          else {segment(.84,-.22,.84,.22,.075,f.c);segment(.64,0,.98,0,.055,f.core,false);}
        }
      } else if(f.k==='crystals'){
        const n=Math.min(6,f.n||5);
        for(let i=0;i<n;i++){
          const a=i*6.2832/n+.25,r=f.r*(calm?1:.7+.3*k),x=f.x+Math.cos(a)*r,z=f.z+Math.sin(a)*r;
          const h=f.lift??(this.sim?.map?.terrain?Math.max(0,meadowGroundY(this.sim.map.terrain,x,z))+.08:.08);
          const tall=(.24+(i%3)*.10)*fade,s=.08+.10*fade,rise=calm?0:Math.sin(Math.PI*k)*.22;
          p.at(x,h+rise,z,a).put('cone',0,tall*.42,0,s,tall,s,f.c,0,0,(i%2?1:-1)*.22).put('glow',0,tall*.32,0,s*.42,tall*.55,s*.42,f.core);
        }
      } else if (f.k === 'beam') {
        const dx = f.x1 - f.x0, dz = f.z1 - f.z0, len = Math.hypot(dx, dz) || 0.01, ry = Math.atan2(dx, dz), w = f.w * (0.3 + 0.7 * fade);
        if(this.unitGroundSampler){
          const y0=this.fxLift(f.x0,f.z0),y1=this.fxLift(f.x1,f.z1),dy=y1-y0,L=Math.hypot(len,dy);
          p.at((f.x0+f.x1)/2,f.y+(y0+y1)/2,(f.z0+f.z1)/2,ry,1,-Math.atan2(dy,len)).put('glow',0,0,0,w,w,L,f.c).put('glow',0,0,0,w*.4,w*.4,L,f.core);
        }else p.at((f.x0 + f.x1) / 2, f.y, (f.z0 + f.z1) / 2, ry).put('glow', 0, 0, 0, w, w, len, f.c).put('glow', 0, 0, 0, w * 0.4, w * 0.4, len, f.core);
      } else { // pillar
        const w = f.w * fade, h = f.h * (0.4 + 0.6 * fade);
        p.at(f.x, this.unitGroundSampler?this.fxLift(f.x,f.z):0, f.z).put('glow', 0, h / 2, 0, w, h, w, f.c).put('glow', 0, h / 2, 0, w * 0.4, h, w * 0.4, f.core);
      }
    }
    this.fx = this.fx.filter(f => f.age < f.life);
  }
  // A god power's cast (sim.castPower): each of the six its own look. Shards and the meteor land later as shots.
  godPower(e) {
    const P=FX[e.s]||FX[1],r=e.r||1.5,spots=(e.spots||[]).slice(0,8);
    switch(e.id){
      case 'elvenArchers': // blue crystal gateways surrounded by circular arrival marks
        for(const [x,y] of spots){this.pillar(x,y,P.alt,P.core,.72,{w:.29,h:3.6});this.ring(x,y,.3,.73,P.alt,.86,{grounded:true});}
        this.light(e.x,2,e.y,P.alt,25,.7);break;
      case 'goblinArchers': // circular infernal arrivals, black dust and toxic green motes
        for(const [x,y] of spots){this.ring(x,y,.3,.76,P.main,.85,{grounded:true});this.burst(8,x,.1,y,1.4,{c:'#4a3a26',g:5,life:.7,size:.15});this.burst(5,x,.35,y,.9,{c:P.smoke,g:-.8,life:1.3,size:.24});this.burst(4,x,.3,y,.9,{c:P.alt,k:'glow',g:-1,life:.65,size:.07});}
        this.light(e.x,.7,e.y,P.alt,14,.6);break;
      case 'blizzardShards': // a stationary six-sided ice boundary; the actual shards rain down later
        this.rune(e.x,e.y,r,'#88caff','#f2fbff',GOD.shards.delay+(GOD.shards.n-1)*GOD.shards.every,'frost',{under:'#537d9a'});
        this.crystals(e.x,e.y,r*.8,'#619ed9','#dff6ff',1.2,{n:6});
        for(let i=0;i<8;i++){const a=i*2.39996,q=r*.74*Math.sqrt((i+.5)/8);this.bit({x:e.x+Math.cos(a)*q,y:.17,z:e.y+Math.sin(a)*q,vx:.24,vy:.16,life:1.4,c:'#a8c9dc',size:.18,wind:true});}
        for(let i=0;i<18;i++){const a=i*2.39996,q=r*.85*Math.sqrt((i+.5)/18);this.bit({x:e.x+Math.cos(a)*q,y:3+(i%4)*.4,z:e.y+Math.sin(a)*q,vy:-1.5,vx:-.35,life:1.8,c:'#f2fbff',size:.06,wind:true});}
        this.light(e.x,3,e.y,'#bfe9ff',18,2);break;
      case 'healingLight': // narrow sun column, sacred gold cross motes and blue wards at healed people
        this.pillar(e.x,e.y,P.main,P.core,1.05,{w:Math.max(.45,r*.35),h:5.5});this.ring(e.x,e.y,r*.82,r,P.main,1,{grounded:true});
        for(const [x,y] of spots){this.ring(x,y,.16,.48,P.alt,.65,{grounded:true});for(let i=0;i<3;i++)this.bit({x:x+(i-1)*.12,y:.5+i*.14,z:y,vy:.85,g:-1,life:.8,c:i%2?P.alt:P.main,k:'glow',plus:i===1,size:.09});}
        this.light(e.x,2,e.y,P.main,35,.9);break;
      case 'meteorStrike': // a contracting broken warning ring, red-hot impact target, no false damage animation
        this.rune(e.x,e.y,r,'#e05232','#ffb06f',GOD.meteor.delay,'ember',{under:'#4c2722'});
        this.ring(e.x,e.y,.15,r*.38,'#ff903e',GOD.meteor.delay*2/3);break;
      case 'raiseDead': // a circular necromantic seal, green soul tethers to the genuinely cursed targets and black smoke
        this.ring(e.x,e.y,r*.92,r,P.main,1.3,{grounded:true});
        for(let i=0;i<9;i++){const a=i*2.39996,q=r*.76*Math.sqrt((i+.5)/9);this.bit({x:e.x+Math.cos(a)*q,y:.25,z:e.y+Math.sin(a)*q,vx:Math.cos(a)*.13,vz:Math.sin(a)*.13,vy:.55,g:-.1,life:1.1,c:i%3?P.alt:P.main,k:'glow',size:.065});}
        this.burst(11,e.x,.1,e.y,1.6,{c:P.smoke,g:-.6,life:1.4,size:.26});
        for(const [x,y] of spots){this.beam(e.x,e.y,x,y,P.deep,P.alt,.6,{w:.11,y:.55});this.ring(x,y,.16,.48,P.main,.7,{grounded:true});}
        this.light(e.x,1,e.y,P.alt,19,.7);break;
    }
  }
  // A hero's signature (sim.heroSignature): distinct for each class and each side, never a screen-wide strobe.
  signature(e) {
    const P = FX[e.s]; if (!P) return;
    const good = e.s === GOOD;
    if (e.unit === 'archmage') {
      if (e.cast) { // a sigil marks where the strike will fall; the caster gathers light or shadow
        this.ring(e.tx,e.ty,e.r+.2,e.r+.2,good?P.alt:P.main,1,{grounded:true});
        this.burst(8, e.x, 1.4, e.y, 0.8, { c: good ? P.core : P.main, k: 'glow', g: good ? -3 : -1, life: 0.9, size: 0.08 });
      } else {
        if (good) this.pillar(e.x, e.y, P.main, P.core, 0.7, { w: 0.9, h: 6 }); else this.pillar(e.x, e.y, P.deep, P.alt, 0.6, { w: 0.6, h: 3.5 });
        this.ring(e.x,e.y,e.r*.72,e.r+.35,good?P.alt:P.main,.72,{grounded:true});
      }
    } else if (e.unit === 'champion') { // Aegis (Good): a golden shockwave and a blue dome; Soul rend (Evil): a crimson tear and flying shards
      // Return to the expanding circular shockwaves. Sample the actual arena surface
      // once per segment, so the low rings remain visible on its raised stone.
      this.ring(e.x,e.y,.3,e.r+.4,good?P.main:P.alt,.45,{grounded:true});
      this.ring(e.x,e.y,.2,e.r,good?P.alt:P.main,.6,{at:.06,spin:good?.8:-1.5,grounded:true});
      if (good) { this.burst(16, e.x, 0.3, e.y, 2.2, { c: P.main, k: 'glow', g: -2, life: 0.8, size: 0.1 }); this.ring(e.x, e.y, 0.6, 0.6, P.alt, 0.5, { y: 1.3, at: 0.1 }); }
      else { this.burst(14, e.x, 0.3, e.y, 3.2, { c: P.smoke, g: 6, life: 0.6, size: 0.14 }); this.burst(10, e.x, 0.5, e.y, 2.4, { c: P.alt, k: 'glow', g: 3, life: 0.5, size: 0.09 }); }
      this.light(e.x, 1.4, e.y, good ? '#ffe08a' : P.main, 32, 0.5); this.impact(e,0.07);
    } else { // Sunlance (Good): a straight beam of light; Shadow lance (Evil): a crimson bolt trailing smoke
      this.beam(e.x, e.y, e.tx, e.ty, P.main, good ? P.core : P.alt, good ? 0.35 : 0.45, { w: good ? 0.26 : 0.22 });
      for (let i = 1; i <= 6; i++) { const f = i / 7; this.bit({ x: lerp(e.x, e.tx, f), y: 1, z: lerp(e.y, e.ty, f), vy: good ? 0.6 : 0.3, life: 0.5, c: good ? P.alt : P.smoke, k: good ? 'glow' : 'flat', size: good ? 0.07 : 0.13 }); }
      this.light(e.x, 1.2, e.y, good ? '#fff0b0' : FX[1].alt, 20, 0.35);
    }
    for (const [x, y] of (e.hits||[]).slice(0, 8)) this.burst(4, x, 0.8, y, 1.4, { c: good ? P.core : P.alt, k: 'glow', life: 0.4, size: 0.09 });
    this.marks(e.s, good ? e.wards : e.hits);
  }
  impact(e, strength) { if(this.weatherOpts?.reducedMotion)return;const weight=impactWeight(this.look,this.zoom,this.lw/this.lh,e.x,e.y); if(weight>0) this.shake=Math.max(this.shake,strength*weight); }
  onEvent(e) {
    if(!this.unitGroundSampler)return this.dispatchEvent(e);
    const previous=this.landFxEvent;this.landFxEvent=LAND_FX_EVENTS.has(e.type);
    try{return this.dispatchEvent(e);}finally{this.landFxEvent=previous;}
  }
  arcaneSummonFX(e) {
    // Only actual mage creature events call this. The hit lives at the
    // real victim, not the original caster or a guessed target position.
    const bird=e.kind==='firebird';if(!bird&&e.kind!=='slime')return;
    const hit=e.type==='mageHit',spawn=e.type==='mageSummon',x=hit?e.tx:e.x,z=hit?e.ty:e.y;
    if(!Number.isFinite(x)||!Number.isFinite(z))return;
    const n=hit?6:spawn?7:9,seed=(e.id||0)*.723,calm=this.weatherOpts?.reducedMotion;
    for(let i=0;i<n;i++){
      const a=i*2.39996+seed,r=calm?.10:spawn?.15:hit?.06:.12,v=calm?.18:hit?.85:spawn?.52:.69,
        h=bird?(hit?.70:spawn?1.42:1.46):(hit?.18:spawn?.12:.20);
      this.bit({x:x+Math.cos(a)*r,y:h+(i%3)*.055,z:z+Math.sin(a)*r,
        vx:Math.cos(a)*v,vz:Math.sin(a)*v,vy:bird?(calm?.18:.55+i%3*.20):hit?.54:.25,
        g:bird?-.15:3,life:(spawn?.48:hit?.36:.62)+i%3*.045,
        c:bird?(i%3===0?'#ffdb87':i%3===1?'#f49a43':'#d96131'):(i%3===0?'#a8d261':i%3===1?'#648d39':'#365c2b'),
        k:bird?'glow':'blob',size:bird?.07+i%3*.016:.11+i%3*.023});
    }
    if(bird){
      if(hit&&!calm){ // a tiny flash along the genuine last point of contact
        for(let i=1;i<=2;i++)this.bit({x:lerp(e.x,x,i/3),y:.78,z:lerp(e.y,z,i/3),vy:.30,g:0,
          life:.22,size:.065,c:'#f5b85a',k:'glow'});
      }
      this.light(x,hit?.85:1.48,z,'#ffc272',hit?5:4,.26);
    }
  }
  dispatchEvent(e) {
    recordPitStain(this,e);
    const hot = k => e.x != null && this.heat.push({ x: e.x, y: e.y, k, t: this.t });
    switch (e.type) {
      case 'mageSummon': case 'mageHit': case 'mageExpire': this.arcaneSummonFX(e); break;
      case 'hit': hot(1); this.burst(3, e.x, 0.8, e.y, 2, { c: e.wood ? '#cba56b' : '#fff0a0', life: 0.3, size: 0.09 }); if (e.duel) this.burst(4, e.x, 0.9, e.y, 1.4, { c: '#e2553a', k: 'glow', life: 0.28, size: 0.07 }); break; // a duel blow: a brief puff of red sparks, nothing more
      case 'shoot': hot(0.4); break;
      case 'broadside': hot(4);this.impact(e,.07);this.burst(7,e.x,.16,e.y,1.7,{c:'#f4ad62',life:.45,size:.14});this.light(e.x,.5,e.y,'#f4ad62',16,.25);break;
      case 'shipHit': hot(3);this.impact(e,.06);this.burst(9,e.x,.05,e.y,1.6,{c:'#b4d6df',life:.5,size:.11});break;
      case 'shipSink': hot(6);this.impact(e,.13);this.burst(22,e.x,.10,e.y,2.6,{c:'#a3b7b6',life:1,size:.2});break;
      case 'launch': if(e.ship)this.burst(9,e.x,-.12,e.y,.9,{c:'#95c5cf',life:.7,size:.10});break;
      case 'slam': this.impact(e,0.12); this.burst(12, e.x, 0.2, e.y, 3, { c: e.s ? '#f58a4c' : '#fff0a0', k: 'glow', life: 0.4 }); this.light(e.x, 1, e.y, e.s ? '#ff7a30' : '#ffe9a0', 9, 0.3); break;
      case 'boom': { hot(2); this.impact(e,e.big ? 0.22 : 0.05); const P = FX[e.s];
        if (!P) { this.burst(e.big ? 26 : 12, e.x, 0.4, e.y, e.big ? 5 : 3, { c: '#ff8a2a', k: 'glow', life: 0.45, size: e.big ? 0.26 : 0.18 }); this.burst(6, e.x, 0.5, e.y, 1.2, { c: '#443a38', g: -1, life: 1, size: 0.28 }); this.light(e.x, 1.2, e.y, '#ff7a30', e.big ? 60 : 24, 0.4); break; }
        if(e.god&&e.s===EVIL){ // the actual meteor contact: molten rock, orange fracture and ash, not a necromantic spell
          this.burst(18,e.x,.25,e.y,4.1,{c:'#ec6635',k:'glow',g:5,life:.48,size:.19});
          this.burst(10,e.x,.55,e.y,1.3,{c:P.smoke,g:-1.1,life:1.25,size:.28});
          this.burst(6,e.x,.14,e.y,2.4,{c:'#5a3a31',g:8,life:.63,size:.16});
          this.ring(e.x,e.y,.15,e.r||2.4,'#ff903e',.5);this.light(e.x,1,e.y,'#f98238',34,.45);break;
        }
        if (e.s === GOOD) { // a radiant bolt bursts into gold light with a blue fringe and no smoke
          this.burst(e.big ? 22 : 10, e.x, 0.5, e.y, e.big ? 4.2 : 2.6, { c: P.main, k: 'glow', g: 2, life: 0.45, size: e.big ? 0.2 : 0.14 }); this.burst(e.big ? 10 : 5, e.x, 0.5, e.y, 1.6, { c: P.alt, k: 'glow', g: -2, life: 0.7, size: 0.08 });
          this.ring(e.x, e.y, 0.2, (e.r || 1.2) * 1.05, P.main, 0.35); this.light(e.x, 1.2, e.y, '#ffe8a0', e.big ? 50 : 20, 0.4);
        } else { // a hex cracks open red and sickly green and leaves a curl of dark smoke
          this.burst(e.big ? 22 : 10, e.x, 0.4, e.y, e.big ? 4.6 : 2.8, { c: P.main, k: 'glow', life: 0.45, size: e.big ? 0.22 : 0.15 }); this.burst(e.big ? 8 : 4, e.x, 0.4, e.y, 2, { c: P.alt, k: 'glow', life: 0.4, size: 0.1 });
          this.burst(e.big ? 9 : 5, e.x, 0.5, e.y, 1.1, { c: P.smoke, g: -1, life: 1.1, size: 0.3 }); this.ring(e.x, e.y, 0.2, (e.r || 1.2) * 1.05, P.alt, 0.4, { spin: -2 }); this.light(e.x, 1.2, e.y, FX[1].alt, e.big ? 50 : 20, 0.4);
        }
        if (e.marks) this.marks(e.s, e.marks); break; }
      case 'heal': hot(0.4);
        if (e.s === EVIL) { // a necromancer's mending: crimson threads sink into the wound, green motes, no light
          for (let i = 1; i < 6; i++) this.bit({ x: lerp(e.fx, e.x, i / 6), y: 1.2 - Math.sin(i / 6 * Math.PI) * 0.35, z: lerp(e.fy, e.y, i / 6), life: 0.25 + i * 0.03, c: FX[1].alt, k: 'glow', size: 0.07 });
          for (let i = 0; i < 4; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 0.6, y: 1.3 + Math.random() * 0.3, z: e.y + 0.2, vy: -1, life: 0.7, c: FX[1].main, k: 'glow', size: 0.08 });
          this.light(e.x, 1.2, e.y, '#c03050', 5, 0.35); break;
        }
        for (let i = 0; i < 5; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 0.7, y: 0.5 + Math.random() * 0.4, z: e.y + 0.3, vy: 1.3, life: 0.8, c: i % 2 ? '#9fd4ff' : '#fff0a0', k: 'glow', plus: i < 2, size: i < 2 ? 0.1 : 0.08 });
        for (let i = 1; i < 6; i++) this.bit({ x: lerp(e.fx, e.x, i / 6), y: 1.3, z: lerp(e.fy, e.y, i / 6), life: 0.2 + i * 0.03, c: '#fff0a0', k: 'glow', size: 0.07 });
        if (e.s === GOOD) this.ring(e.x, e.y, 0.15, 0.5, FX[0].alt, 0.5, { y: 0.1 }); // the ward settling
        this.light(e.x, 1.4, e.y, '#fff2b0', 7, 0.4); break;
      case 'drain': // stolen life: crimson motes stream from the victim to whoever it mends
        this.burst(3, e.x, 0.9, e.y, 0.8, { c: FX[1].smoke, life: 0.5, size: 0.1 });
        for (let i = 0; i < 5; i++) { const lf = 0.35 + i * 0.05; this.bit({ x: e.x, y: 1, z: e.y, vx: (e.tx - e.x) / lf, vz: (e.ty - e.y) / lf, vy: 0.3, life: lf, c: i % 2 ? FX[1].alt : FX[1].main, k: 'glow', size: 0.08 }); }
        break;
      case 'tech': case 'upgrade': this.researchFlare(e); break;
      case 'sig': hot(3); this.signature(e); break;
      case 'power': hot(4); this.godPower(e); break;
      case 'shard': hot(1); this.crystals(e.x,e.y,e.r*.72,FX[0].deep,FX[0].core,.52,{n:4}); this.burst(10, e.x, 0.3, e.y, 2.4, { c: '#dff6ff', k: 'glow', g: 6, life: 0.45, size: 0.09 }); this.burst(5, e.x, 0.2, e.y, 1.2, { c: '#8fd0ff', life: 0.7, size: 0.12 }); this.ring(e.x, e.y, 0.1, e.r, '#bfe9ff', 0.4); this.light(e.x, 1, e.y, '#bfe9ff', 14, 0.3);
        for (const [x, y] of e.hits.slice(0, 6)) this.burst(4, x, 0.6, y, 0.8, { c: '#9fdcff', k: 'glow', g: -1, life: 0.6, size: 0.07 }); break; // an ice shard bursts; the chilled steam a little
      case 'raise': hot(2); this.ring(e.x,e.y,.24,.65,FX[1].deep,.85,{grounded:true}); this.pillar(e.x, e.y, FX[1].deep, FX[1].alt, 0.7, { w: 0.5, h: 2.6 }); this.burst(14, e.x, 0.1, e.y, 1.6, { c: '#5a4a3a', g: 3, life: 0.8, size: 0.13 }); this.burst(8, e.x, 0.4, e.y, 1, { c: FX[1].alt, k: 'glow', g: -2, life: 0.8, size: 0.08 }); this.light(e.x, 1, e.y, FX[1].alt, 18, 0.6); break; // the cursed dead claw out of the ground
      case 'unrisen': this.burst(6, e.x, 0.4, e.y, 0.8, { c: '#6a5a7a', g: -1, life: 0.7, size: 0.1 }); break;
      case 'rise': this.burst(14, e.x, 0.3, e.y, 1.5, { c: '#ffe67a', k: 'glow', g: -3, life: 0.9 }); this.light(e.x, 1.4, e.y, '#ffe67a', 24, 0.7); break;
      case 'grace': for (const [x, y] of e.spots) for (let i = 0; i < 8; i++) this.bit({ x: x + (Math.random() - 0.5) * 0.3, y: 5 - i * 0.6, z: y, vy: -1, life: 0.9, c: i % 3 ? '#fff0a0' : FX[0].alt, k: 'glow', size: 0.16 });
        for (const [x, y] of e.spots.slice(0, 8)) this.pillar(x, y, FX[0].main, FX[0].core, 0.8, { w: 0.35, h: 4.5 });
        if (e.spots[0]) this.light(e.spots[0][0], 3, e.spots[0][1], '#fff0b0', 60, 1); break;
      case 'death': hot(1); this.burst(9, e.x, 0.6, e.y, 2.2, { c: e.s ? '#7a9a3a' : '#bd3427', life: 0.7 }); this.burst(4, e.x, 0.6, e.y, 1.6, { c: e.s ? '#8f2320' : '#2a5bb4', life: 0.9, size: 0.18 }); break;
      case 'razed': hot(8); this.impact(e,0.35); this.burst(40, e.x, 0.8, e.y, 4.5, { c: '#7c7a8a', life: 1.2, size: 0.3 }); this.burst(20, e.x, 0.8, e.y, 3, { c: '#ff8a2a', k: 'glow', life: 0.8, size: 0.24 }); this.burst(16, e.x, 0.6, e.y, 1.5, { c: '#3a3646', g: -1.2, life: 2.2, size: 0.45 }); this.light(e.x, 2, e.y, '#ff8a40', 90, 0.8); break;
      case 'wallRetired': this.burst(6,e.x,.28,e.y,1.1,{c:e.s?'#71543d':'#a29d8d',life:.5,size:.13});break;
      case 'wallDown': this.impact(e,.12);this.burst(8,e.x,.40,e.y,1.6,{c:e.s?'#71543d':'#a29d8d',life:.6,size:.15});this.burst(4,e.x,.2,e.y,1.0,{c:e.s?'#544539':'#9b917c',life:.9,size:.08});break;
      case 'repair': this.burst(5,e.x,.6,e.y,1.5,{c:'#ffd184',life:.35,size:.075}); this.burst(3,e.x,.4,e.y,.9,{c:'#b89b71',life:.45,size:.09}); break;
      case 'paved': this.burst(6, e.x, 0.15, e.y, 1.2, { c: '#b8ae9c', life: 0.5, size: 0.08 }); break; // a street tile set
      case 'built':
        this.burst(16, e.x, 0.3, e.y, 2.5, { c: '#e6cb95', life: 0.7, size: 0.16 }); break;
      case 'meal': this.burst(e.first ? 9 : 3, e.x, 1.25, e.y, 1.1, { c: e.first ? '#fcc84a' : '#f6e7b0', life: 0.5, size: 0.07 }); break;
      case 'level': { // quiet achievement, not the targeting reticle of an attack
        const P=FX[e.s]||FX[0],good=e.s===GOOD;
        this.ring(e.x,e.y,.42,.69,good?P.alt:P.main,1,{grounded:true,fine:true});
        for(let i=0;i<3;i++){const a=i*2.0944;this.bit({x:e.x+.19*Math.cos(a),y:1.05+i*.08,z:e.y+.19*Math.sin(a),vy:.75,g:-.15,life:.75,c:good?P.main:P.alt,k:'glow',size:.055});}
        break; }
      case 'errand': { const c = { forge: '#ffb14a', armory: '#d2d3d8', tavern: '#fcc84a', farm: '#e3c877', temple: '#fff0a0', guild: '#c58cff', academy: '#ff9a3a' }[e.building]; if (c) this.burst(4, e.x, 1.1, e.y, 0.9, { c, life: 0.5, size: 0.07 }); break; }
      case 'thud': this.burst(3, e.x, 0.7, e.y, 1.2, { c: '#e3c877', life: 0.35, size: 0.08 }); break;
      case 'tune': this.burst(4, e.x, 1.1, e.y, 0.5, { c: e.kind === 'beat' ? '#ff7a4a' : '#ffe67a', k: 'glow', g: -1, life: 0.8, size: 0.08 }); break; // a musician strikes up
      case 'perform': // refrain: a gold arc to each healed soldier; beat: a low dust ring and a red footfall on each quickened marcher
        if (e.kind === 'beat') { this.burst(14, e.x, 0.1, e.y, 2.4, { c: '#8a6a50', g: 2, life: 0.5, size: 0.14 }); for (const [x, y] of e.to) this.burst(4, x, 0.15, y, 0.7, { c: '#ff5a2a', k: 'glow', g: 4, life: 0.45, size: 0.08 }); }
        else for (const [x, y] of e.to) { for (let i = 1; i <= 5; i++) { const f = i / 6; this.bit({ x: e.x + (x - e.x) * f, y: 1 + Math.sin(f * Math.PI) * 0.9, z: e.y + (y - e.y) * f, life: 0.5, c: '#ffe67a', k: 'glow', size: 0.09 }); } this.burst(5, x, 0.9, y, 0.6, { c: '#ffe67a', k: 'glow', g: -2, life: 0.6, size: 0.08 }); }
        break;
      case 'drill': for (let i = 0; i < 4; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 0.4, y: 1.3 + i * 0.12, z: e.y + 0.2, vy: 1.1, life: 0.6, c: e.unit === 'wizard' ? '#ff9a3a' : '#fff0a0', k: 'glow', size: 0.08 }); break;
      // Social life (social.js): talk, friendship, grief, duels.
      case 'chat': this.heart(e.x + (Math.random() - 0.5) * 0.3, 2.25, e.y, e.fond ? 0.07 : 0.05); for (let i = 0; i < 3; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 0.2, y: 1.75 + i * 0.1, z: e.y + 0.1, vy: 0.9, vx: (Math.random() - 0.5) * 0.6, life: 0.7, c: '#f6f4ea', size: 0.08 }); break;
      case 'friends': for (const [x, y] of [[e.x, e.y], [e.tx, e.ty], [(e.x + e.tx) / 2, (e.y + e.ty) / 2]]) for (let i = 0; i < 2; i++) this.heart(x + (Math.random() - 0.5) * 0.5, 1.6 + Math.random() * 0.6, y, 0.075); this.light((e.x + e.tx) / 2, 1.4, (e.y + e.ty) / 2, '#ffb0c8', 10, 0.8); break;
      case 'grief': this.burst(12, e.x, 1.5, e.y, 1.3, { c: '#6fa8ff', life: 0.9, size: 0.09 }); this.burst(5, e.x, 1.6, e.y, 0.6, { c: '#3a3646', g: -0.6, life: 1.6, size: 0.26 }); break;
      case 'solace': this.burst(6, e.x, 1.3, e.y, 0.9, { c: '#fff0a0', k: 'glow', g: -2, life: 0.7, size: 0.08 }); break;
      case 'challenge': for (const [x, y] of [[e.x, e.y], [e.tx, e.ty]]) { this.burst(8, x, 1.5, y, 1.6, { c: '#ff3a20', k: 'glow', life: 0.5, size: 0.1 }); this.bit({ x, y: 2.1, z: y, vy: 0.5, life: 1.1, c: '#ff3a20', k: 'glow', size: 0.14, bang: true }); } break;
      case 'blooded': hot(2); this.burst(18, e.x, 0.5, e.y, 2.4, { c: '#ff3a20', k: 'glow', g: -2, life: 1 }); this.burst(8, e.x, 0.8, e.y, 1.8, { c: '#8f1a14', life: 0.9, size: 0.16 }); this.light(e.x, 1.5, e.y, '#ff3a20', 12, 0.9); break;
      case 'yield': this.burst(7, e.x, 1.2, e.y, 1.1, { c: '#d8cfae', life: 0.6, size: 0.1 }); break;
      // Pets (pets.js): a nuzzle, a bond for good, a pet pining for its lost person, a pet that wandered off.
      case 'stableCare': if(!e.s)this.heart(e.tx,1.05,e.ty,.07);this.burst(4,e.tx,.72,e.ty,.6,{c:e.s?'#aa836c':'#f5d1a0',life:.65,size:.05});break;
      case 'workerCare': this.heart(e.tx, e.kind==='child'||e.kind==='skeleton'?1.15:.65,e.ty,.065);this.burst(4,e.tx,.75,e.ty,.6,{c:e.s?'#b49ca8':'#f5d1a0',life:.7,size:.055});break;
      case 'petted': this.heart(e.x, 2.15, e.y, 0.06); this.heart(e.px, e.kind === 'bat' ? 1.7 : 0.9, e.py, 0.05); break;
      case 'bonded': for (let i = 0; i < 5; i++) this.heart(e.x + (Math.random() - 0.5) * 0.6, 1.8 + Math.random() * 0.6, e.y, 0.075); this.light(e.x, 1.4, e.y, '#ffb0c8', 10, 0.8); break;
      case 'pine': this.burst(6, e.x, 0.6, e.y, 0.7, { c: '#6fa8ff', life: 0.8, size: 0.07 }); break;
      case 'strayed': this.burst(5, e.x, 0.2, e.y, 0.8, { c: '#8a6b4c', life: 0.5, size: 0.1 }); break;
      // Children (civilians.js): a tag, ducking indoors from a raid, peeking out again, a skeleton's play bout. Never anything worse.
      case 'tag': this.burst(5, e.x, 0.6, e.y, 1, { c: e.s ? '#d8cfae' : '#fff0a0', k: 'glow', g: -1, life: 0.45, size: 0.06 }); break;
      case 'hide': case 'emerge': this.burst(4, e.x, 0.2, e.y, 0.7, { c: '#b89b71', life: 0.4, size: 0.08 }); break;
      case 'dare': for (const [x, y] of [[e.x, e.y], [e.tx, e.ty]]) this.bit({ x, y: e.adult && x === e.tx ? 2.1 : 1.05, z: y, vy: 0.4, life: 0.9, c: '#ff6a32', k: 'glow', size: 0.09, bang: true }); break; // a little "!" over both
      case 'spar': this.burst(3, e.x, 0.45, e.y, 0.9, { c: '#e3d9b8', life: 0.3, size: 0.06 }); break; // bone dust, no sparks
      case 'rally': this.burst(4, e.x, 0.3, e.y, 0.6, { c: '#b89b71', life: 0.4, size: 0.06 }); break; // dusts itself off
      case 'bake': if (Math.random() < 0.6) this.bit({ x: e.x + (e.s?.6:.58), y: e.s?2.0:1.31, z: e.y - 0.2, vy: 0.8, vx: 0.15, life: 1.6, c: e.s ? '#3a3646' : '#b3aeb8', size: 0.15 }); break; // oven smoke while bread bakes
      case 'ration': this.burst(3, e.x, 0.6, e.y, 0.6, { c: e.s ? '#7a5030' : '#e0b070', life: 0.35, size: 0.06 }); break; // a loaf handed to a soldier
      case 'loaf': this.burst(5, e.x, 0.8, e.y, 0.8, { c: e.s ? '#7a5030' : '#e0b070', life: 0.4, size: 0.07 }); for (let i = 0; i < 3; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 0.4, y: 0.7, z: e.y + 0.3, vy: 1.2, life: 0.7, c: '#c6ffb0', k: 'glow', plus: true, size: 0.09 }); break; // a soldier eats
      case 'tend': this.burst(2, e.x, 0.7, e.y, 1, { c: e.s ? '#c070ff' : '#8fd06a', life: 0.4, size: 0.07 }); break; // pruning, watering
      case 'basket': this.burst(6, e.x, 0.7, e.y, 1.2, { c: e.s ? '#7c3f8a' : '#d23a2a', life: 0.45, size: 0.08 }); break; // the basket is emptied into the store
      case 'trade': this.burst(10, e.x, 0.9, e.y, 1.6, { c: e.id === 'gems' ? '#8fd0ff' : e.id === 'wood' ? '#cba56b' : '#fcc84a', k: 'glow', life: 0.55, size: 0.08 }); break; // the cart is unloaded at the keep
      case 'order': this.burst(4, e.x, 1.2, e.y, 0.8, { c: '#fcc84a', life: 0.4, size: 0.07 }); break;
      case 'arm': this.burst(4, e.x, 0.9, e.y, 0.6, { c: '#ff5a2a', k: 'glow', life: 0.4, size: 0.07 }); break; // a heavy bolt handed over
      case 'racked': this.burst(5, e.x - 0.4, 0.6, e.y - 0.6, 0.9, { c: e.s ? '#8a8a96' : '#cba56b', life: 0.4, size: 0.07 }); break;
      case 'chop': this.burst(2, e.x, 0.8, e.y, 1.5, { c: e.gold ? '#fcc84a' : e.mine === 'gem' ? '#7fd8f0' : e.mine === 'stone' ? '#a9a49a' : '#cba56b', life: 0.4, size: 0.08 }); break;
      case 'timber': this.burst(12, e.x, 1, e.y, 1.8, { c: '#6fa548', life: 0.8 }); this.fixedDirty = true; break;
      case 'regrow': this.fixedDirty=true; break;
      case 'plant': if(Number.isFinite(e.x)&&Number.isFinite(e.y))this.burst(4,e.x,.12,e.y,.38,{c:e.s?'#a48963':'#81a954',life:.5,size:.075}); break;
      default: wildEvent(this, e);
    }
  }

  // Source height is a local muzzle offset; use the actual tower/keep body
  // datum if the source is a building. The normal soldier case samples land.
  shotStartLift(s){
    if(s.h0>=2.6)for(const b of this.sim.buildings||[]){
      if(b.s===s.s&&(b.type==='keep'||b.type==='tower')&&b.x+b.w/2===s.x0&&b.y+b.h/2===s.y0)return this.buildingBaseY(b);
    }
    return this.fxLift(s.x0,s.y0);
  }
  drawLandShots(p,alpha,dt,lamps){
    for (const s of this.sim.shots) {
      const age = s.age + alpha * RULES.tick; if (age < 0) continue;
      const k = Math.min(1, age / s.life), x = lerp(s.x0, s.tx, k), z = lerp(s.y0, s.ty, k), fall = s.kind === 'meteor' || s.kind === 'shard', arc = fall ? 0 : s.kind === 'fireball' ? (s.s === GOOD ? 0.45 : 1.5) : 0.7;
      let y = lerp(s.h0, fall ? 0 : 0.7, k) + Math.sin(k * Math.PI) * arc;
      const ry = Math.atan2(s.tx - s.x0, s.ty - s.y0), len = Math.hypot(s.tx - s.x0, s.ty - s.y0) || 1;
      let rx = -Math.atan2(0.7 - s.h0 + Math.cos(k * Math.PI) * Math.PI * arc, len);
      if(this.unitGroundSampler){
        // A land shot interpolates its endpoint supports; falling meteors/shards
        // start at their original world-space sky height, not at a ground offset.
        const start=fall?0:this.shotStartLift(s),end=s.t?.w?this.buildingBaseY(s.t):this.fxLift(s.tx,s.ty);
        y+=lerp(start,end,k);
        rx=-Math.atan2(0.7-s.h0+end-start+Math.cos(k*Math.PI)*Math.PI*arc,len);
      }
      p.at(x, y, z, ry, 1, rx);
      if (s.kind === 'arrow') p.put('flat', 0, 0, 0, 0.06, 0.06, 0.55, '#e6cb95').put('flat', 0, 0, 0.28, 0.1, 0.1, 0.12, '#f6f4ea');
      else if (s.kind === 'bolt') p.put('flat', 0, 0, 0, 0.1, 0.1, 0.5, '#3a2c28').glow(0, 0, 0.26, 0.12, 0.12, 0.14, '#ff5a2a').glow(0, 0, -0.35, 0.06, 0.06, 0.5, '#a0321e'); // a wright's heavy bolt, with its short dark-red trail
      else if (s.kind === 'spear') p.put('flat', 0, 0, 0, 0.08, 0.08, 0.85, '#ab7e4c').put('flat', 0, 0, 0.45, 0.12, 0.12, 0.18, '#d2d3d8');
      else if (s.kind === 'shard') { p.put('cone', 0, 0, 0, 0.16, 0.7, 0.16, '#dff6ff', Math.PI / 2).glow(0, 0, -0.2, 0.1, 0.1, 0.5, '#8fd0ff'); lamps.push({ x, y, z, c: '#bfe9ff', power: 6 }); } // a falling ice shard
      else if (s.kind === 'smite') { if (s.s === GOOD) p.glow(0, 0, 0, 0.12, 0.12, 0.42, '#fff8dc').glow(0, 0, -0.1, 0.2, 0.2, 0.14, '#ffd75a'); else p.glow(0, 0, 0, 0.18, 0.18, 0.18, FX[1].main).glow(0, 0, 0, 0.09, 0.09, 0.09, FX[1].core); }
      else {
        const P = FX[s.s] || FX[1], good = s.s === GOOD, b = s.kind === 'meteor' ? 0.7 : 0.3;
        if (good && s.kind === 'meteor') p.glow(0, 0, 0, b * 0.5, b * 0.5, b * 2.6, P.main).glow(0, 0, 0, b * 0.28, b * 0.28, b * 2.8, P.core); // a falling star
        else if (good) p.glow(0, 0, 0, b * 0.55, b * 0.55, b * 1.6, P.alt).glow(0, 0, 0, b * 0.3, b * 0.3, b * 1.8, P.core); // a radiant bolt: a straight lance of light
        else if(s.kind==='meteor')p.put('blob',0,0,.05,b*1.35,b*.92,b*1.1,'#332526',.2,.6).glow(0,0,-.12,b*.9,b*.5,b*1.65,'#f36b37').glow(-.12,.03,.22,b*.25,b*.25,b*.55,'#ffaf56');
        else p.glow(0,0,0,b*.78,b*.78,b*1.12,P.main).glow(0,0,-.1,b*.32,b*.32,b*.7,P.alt).put('blob',0,0,-.24,b*.64,b*.64,b*.8,P.smoke);
        if (Math.random() < dt * 40) this.bit({ x, y, z, vy: good ? 0.2 : 0.5, life: 0.4, c: good ? P.main : (Math.random() < 0.5 ? P.alt : P.smoke), k: good || Math.random() < 0.5 ? 'glow' : 'flat', size: b * 0.45 }); lamps.push({ x, y, z, c: good ? '#ffe08a' : FX[1].main, power: b * 30 * (this.weatherOpts.reducedFlashes ? .25 : 1) });
      }
    }
  }
  drawBits(p,dt,fx){
    for (const b of this.bits) {
      b.age += dt; b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.wind) { b.x += fx.windX * 0.9 * dt; b.z += fx.windZ * 0.9 * dt; } const floor=b.landFx&&this.unitGroundSampler?this.fxLift(b.x,b.z)+.05:.05; if (b.y < floor) { b.y = floor; b.vy = 0; b.vx *= 0.8; b.vz *= 0.8; } // only smoke drifts
      const s = b.size * (1 - 0.7 * b.age / b.life); p.at(b.x, b.y, b.z);
      if (b.heart) p.at(b.x, b.y, b.z, 0, 1, -PITCH).put(b.k, -s * 0.55, s * 0.5, 0, s * 1.1, s * 1.1, s, b.c).put(b.k, s * 0.55, s * 0.5, 0, s * 1.1, s * 1.1, s, b.c).put(b.k, 0, 0, 0, s * 2.2, s, s, b.c).put(b.k, 0, -s * 0.8, 0, s * 1.1, s * 0.8, s, b.c);
      else if (b.bang) p.at(b.x, b.y, b.z, 0, 1, -PITCH).put(b.k, 0, s * 1.3, 0, s, s * 2.6, s, b.c).put(b.k, 0, -s * 0.9, 0, s, s, s, b.c);
      else if (b.plus) p.put(b.k, 0, 0, 0, s * 3, s, s, b.c).put(b.k, 0, 0, 0, s, s * 3, s, b.c); else p.put(b.k, 0, 0, 0, s, s, s, b.c);
    }
    this.bits = this.bits.filter(b => b.age < b.life);
  }

  // ---------- frame ----------
  render(alpha, dt) {
    if (this.fixedDirty || this.forestRev !== this.sim.forestRev) this.plant();
    const sim = this.sim, p = this.pen, t = this.t += dt, D = this.dyn;
    // Sunrise to moonlight and back.
    const ph = ((sim.time + 30) % DAY) / DAY, day = smooth(0, 0.08, ph) * (1 - smooth(0.62, 0.74, ph)), dusk = Math.max(smooth(0.5, 0.64, ph) * (1 - smooth(0.68, 0.76, ph)), smooth(0.96, 1, ph) + 1 - smooth(0, 0.1, ph)), night = 1 - day;
    this.night = night;
    const w = this.weather.step(dt, this.weatherOpts), fx = w.fx, L = WX.lightFactors(fx, day, this.wL);
    const sc = this.sun.color.setRGB(lerp(0.36, 1, day), lerp(0.5, 0.93, day), lerp(1, 0.78, day)); sc.lerp(DUSK, dusk * 0.5).lerp(COOL_SUN, L.cool).lerp(FLASH_TINT, L.flashTint);
    this.sun.intensity = lerp(2.5, 3.5, day) * L.sun + L.flashSun;
    this.hemi.intensity = lerp(1.5, 1.5, day) * L.hemi + L.flashHemi; this.hemi.color.setRGB(lerp(0.3, 0.72, day), lerp(0.4, 0.82, day), 1).lerp(COOL_HEMI, L.cool);
    const WU = this.waterU; WU.sun.value.setRGB(lerp(0.4, 1, day), lerp(0.45, 1, day), lerp(0.7, 1, day)).lerp(STORM_WATER, L.cool).multiplyScalar(lerp(1, L.sun, 0.7));
    WU.flow.value = w.wavePhase; WU.rain.value = fx.rain; WU.flash.value = fx.flash; WU.wind.value.set(fx.windX, fx.windZ); this.water.position.y = fx.swell * 0.03; // at most 0.03, far below the bridge decks
    const U = this.wU; U.uWet.value = fx.wet; U.uRain.value = fx.rain; U.uLightning.value = fx.flash; U.uTime.value = w.splashClock;
    this.swayT += dt * fx.flow * 2; U.uSwayT.value = this.swayT; U.uSway.value.set(fx.windX, fx.windZ).multiplyScalar(0.07);

    // Camera, snapped to whole texels so pixels do not crawl.
    this.director();
    const e = 1 - Math.exp(-dt * (this.auto ? 1.6 : 9)); this.look.x += (this.goal.x - this.look.x) * e; this.look.y += (this.goal.y - this.look.y) * e;
    this.shake = Math.max(0, this.shake - dt * 0.8);
    const tx = this.zoom / this.lh, sp = Math.sin(PITCH);
    const { lx, lz, hw, hh } = this.frame(this.look.x + (Math.random() - 0.5) * this.shake, this.look.y + (Math.random() - 0.5) * this.shake), C = this.cam;
    // The sun's shadow box follows the view but never grows past the whole battlefield and its border, however far out.
    const az = lerp(-0.9, 0.9, ph), reach = Math.min(Math.max(hw, hh * 1.4) + 5, Math.hypot(W / 2 + PAD, H / 2 + PAD) + 2), S = this.sun.shadow.camera, st = reach * 2 / 2048;
    if (S.right !== reach) { S.left = S.bottom = -reach; S.right = S.top = reach; S.near = 1; S.far = 110; S.updateProjectionMatrix(); }
    this.sun.target.position.set(Math.round(lx / st) * st, 0, Math.round(lz / st) * st);
    this.sun.position.set(this.sun.target.position.x + Math.sin(az) * 30, 38, this.sun.target.position.z + 16);
    if(this.reliefU){this.reliefU.uReliefSun.value.set(Math.sin(az)*30,16).normalize();this.reliefU.uReliefDay.value=day;}
    // Rain and splashes: at most two extra draws, and none at all while it is dry.
    const box = [Math.min(2 * hw + 6, W + PAD * 2), Math.min(this.zoom / sp + 8, H + PAD * 2)], rn = WX.rainCount(this.caps.rain, fx.rain); // rain falls on the land, not on the dark past it
    this.rain.visible = rn > 0; this.splash.visible = fx.rain > 0.12;
    if (this.rain.visible) {
      const R = this.rainU; this.rain.geometry.instanceCount = rn; R.uLook.value.set(lx, lz); R.uBox.value.set(...box); R.uWind.value.set(fx.windX, fx.windZ);
      R.uDrift.value.set(w.driftX + w.seedPhase * 7, w.driftZ + w.seedPhase * 3); R.uClock.value = w.rainClock + w.seedPhase; R.uNight.value = night; R.uAlpha.value = lerp(0.38, 0.32, night) * (0.6 + 0.4 * fx.rain);
    }
    if (this.splash.visible) {
      const Q = this.splashU; this.splash.geometry.instanceCount = this.caps.splash; Q.uLook.value.set(lx, lz); Q.uBox.value.set(box[0] - 6, box[1] - 8);
      Q.uClock.value = w.splashClock; Q.uRain.value = fx.rain; Q.uSwell.value = fx.swell; Q.uTexel.value = tx; Q.uAlpha.value = lerp(0.5, 0.4, night) * fx.rain;
    }

    if (this.pavement.sync()) {this.streetTex.needsUpdate=true;this.streetSoft.needsUpdate=true;} // stone only where a worker finished laying it
    if (sim.wearRev !== this.wearRev) { // walking only ever wears earth: worn texels stop short of the cobble level
      this.wearRev = sim.wearRev; wearTexels(sim.wear, this.wearPx);
      this.wearTex.needsUpdate = true;
    }
    if(sim.pasture.rev!==this.pastureRev){this.pastureRev=sim.pasture.rev;this.pastureTex.needsUpdate=true;}
    const lamps = this.flashes.map(f => ({ ...f, power: f.power * (1 - f.age / f.life) }));
    // Living saplings are the only dynamic nursery plants out in the woods. Exact cell
    // position matches the mature tree's original seeded offset; height grows continuously.
    for(const [cell,g] of sim.saplings || []) {
      if(!this.treePos || sim.map.cells[cell]!==0 || sim.block[cell])continue;
      const j=cell*4,x=this.treePos[j],z=this.treePos[j+1],k=this.treePos[j+2],ry=this.treePos[j+3];
      drawSapling(p,x,z,ry,k,x>riverX(z)?EVIL:g.s,g.duration>0?g.age/g.duration:0,Math.max(0,meadowGroundY(sim.map.terrain,x,z)),forestWillowAt(sim.map,cell%W,cell/W|0,k,ry,x,z));
    }
    // Actual paid timber access. Pier cells remain sea in the map; only completed planks carry workers.
    // The dry boardwalk is bought piecemeal by the academy's actual builders;
    // the offshore pier retains its separate paid-water mask.
    for(const h of sim.layout.harbor||[])if(sim.boardwalkBuilt&&h.boardwalk){
      const cells=new Set(h.boardwalk);
      for(const c of h.boardwalk){
        if(!sim.boardwalkBuilt[c]||sim.map.cells[c]===WATER||sim.pierBuilt[c])continue;
        const cx=c%W+.5,cz=(c/W|0)+.5;
        const horizontal=(cells.has(c-1)?1:0)+(cells.has(c+1)?1:0),vertical=(cells.has(c-W)?1:0)+(cells.has(c+W)?1:0);
        drawBoardwalkCell(p,cx,cz,boardwalkBaseY(sim.map.terrain,cx,cz),h.side,horizontal>vertical?Math.PI*.5:0,c);
      }
    }
    for(const h of sim.layout.harbor||[])for(const type of ['dock','shipyard']){
      const path=h.piers?.[type]||[],channel=h.channels?.[type]||[],dark=h.side?'#413137':'#61472f';
      for(let k=0;k<path.length;k++){
        const c=path[k];if(!sim.pierBuilt[c])continue;
        const x=c%W+.5,z=(c/W|0)+.5,bed=groundY(sim.map.terrain,x,z);
        const next=path[k+1]??path[k-1]??c,dx=next%W-c%W,dz=(next/W|0)-(c/W|0);
        const angle=Math.abs(dx)>Math.abs(dz)?Math.PI*.5:0;
        drawPierCell(p,x,z,Math.max(.48,-bed+.05),h.side,angle,c,!path[k+1]||!sim.pierBuilt[path[k+1]],pierBaseY(bed));
      }
      // The winched, dredged shipping lane is marked only as it becomes navigable, with alternating port and
      // starboard floats outside the clear centerline; it never becomes a wood/stone road over the sea.
      for(let k=0;k<channel.length;k++){const c=channel[k];if(!sim.dredged[c])continue;const x=c%W+.5,z=(c/W|0)+.5;
        for(const sign of [-1,1]){const y=-.25+.025*Math.sin(t*1.7+k+sign);p.at(x+sign*.39,y,z).put('drum',0,.02,0,.13,.12,.13,sign<0?'#9c6348':'#62866d').box(0,.1,0,.045,.16,.045,dark);}
      }
    }
    // The small gate vendors inhabit the outer shoulders, never the main paid approach.
    // Initial tables are visible immediately; market/civic growth raises awnings without a fake transaction.
    for(const S of sim.sides){const grown=!!sim.finished(S.s,'market')||sim.buildings.filter(b=>b.s===S.s&&b.done&&b.hp>0&&!['keep','farm','tower','home'].includes(b.type)).length>=3;
      for(const d of sim.layout.gateStalls?.[S.s]||[])drawGateStall(p,d,S.s,groundY(sim.map.terrain,d.x,d.z),grown,t);}
    // Buildings
    for (const S of sim.sides) for (const m of [S.mine, S.gemMine, S.stoneMine]) if (m) drawMine(p, m, S.s, t);
    for (const b of sim.buildings) this.renderBuilding(b,p,t,dt,night,fx,lamps);
    this.renderCampProps(p);
    // Tiny actual animal deposits settle into the soil, shrinking as they weather.
    // No static manure scatter or broad circular pads.
    for(const d of sim.pasture.drops){
      const remain=1-(sim.time-d.at)/d.life;if(remain<=0)continue;
      const q=Math.min(1,remain*2.8),z=groundY(sim.map.terrain,d.x,d.z);
      p.at(d.x,z+.012,d.z,d.id*1.618,q);
      if(d.kind==='pig')p.put('blob',-.022,.035,0,.13,.07,.11,'#514035').put('blob',.037,.030,.03,.085,.06,.08,'#675039');
      else p.put('flat',0,.01,0,.078,.012,.061,'#695b42').put('flat',-.018,.017,.012,.037,.009,.031,'#c0b59a');
    }
    drawPitStains(p,this);
    this.renderTownAnimals(p,alpha,dt,t);
    if (sim.wild) {
      drawWildlife(this, sim.wild, p, alpha, dt, t, lamps);
      drawMountainGoats(p, sim.wild.mountainGoats, alpha, (x,z) => groundY(sim.map.terrain,x,z));
      drawCoastalWildlife(p,sim.wild.coastal,alpha,dt,t,(x,z)=>groundY(sim.map.terrain,x,z),-.3+(this.water?.position.y||0));
    }
    // Naval hulls sail independently of land units and can be inspected in the extended coastal view.
    if(sim.naval){
      for(const a of sim.naval.ships){
        const x=lerp(a.px,a.x,alpha),z=lerp(a.py,a.y,alpha),goal=Math.PI/2-a.dir;
        let turn=goal-(a.face??=goal);turn=Math.atan2(Math.sin(turn),Math.cos(turn));a.face+=turn*Math.min(1,dt*8);
        drawShip(p,{...a,x,y:z},t,night);
        if(a.hp>0&&a.hp<a.max*.995)this.bar(x,a.type==='shipping'?1.94:a.type==='galley'?1.64:1.34,z,1.30,a.hp/a.max,a.s);
      }
      for(const q of sim.naval.shots){const total=Math.max(.01,Math.hypot(q.tx-q.x,q.ty-q.y)/9),f=1-Math.max(0,Math.min(1,q.left/total));p.at(lerp(q.x,q.tx,f),.12+Math.sin(f*Math.PI)*.6,lerp(q.y,q.ty,f)).put('blob',0,0,0,.10,.10,.10,'#322e34');}
    }
    // Units: poses, model shadow matrices and attached markers share one support sample.
    for (const u of sim.units) this.renderUnit(u,p,alpha,dt,t,night,lamps);
    this.drawLandShots(p,alpha,dt,lamps);
    for(const [i,[x,z,y,size,rate]] of (this.ruinSmoke||[]).entries()) {
      if(Math.random()<dt*rate)this.bit({x:x+(Math.random()-.5)*.08,y,z:z+(Math.random()-.5)*.09,vy:.39+Math.random()*.20,vx:.06,life:4.5+i*.14,c:i%2?'#554d50':'#6a605c',size,wind:1});
    }
    for(const [i,[x,z,scale]] of (this.islandEmbers||[]).entries()) {
      const f=.75+.25*Math.sin(t*8+i*2.4),h=scale*.48*f;
      p.at(x,.045,z,t*.15+i).put('cone',0,h*.50,0,scale*.42,h,scale*.35,'#a54f2d')
        .glow(.02,h*.36,.015,scale*.19,h*.54,scale*.14,'#ff9637');
      if(scale>.48)p.glow(-.065,h*.7,.03,scale*.085,h*.45,scale*.08,'#e4bc64');
      if(Math.random()<dt*(2+scale))this.bit({x,y:.15+h,z,vy:.27,life:2.4,c:'#595252',size:.07+scale*.1,wind:1});
      if(Math.random()<dt*1.1)this.bit({x,y:.14+h,z,vy:.39,life:.65,c:'#f98433',k:'glow',size:.035});
    }
    for (const f of sim.fires) { const P = FX[f.s] || FX[1], good = f.s === GOOD; if (Math.random() < dt * 26) { const a = Math.random() * 6.28, q = Math.random() * f.r; this.bit({ x: f.x + Math.cos(a) * q, y: 0.1, z: f.y + Math.sin(a) * q, vy: good ? 1.6 : 1.1, life: 0.5, c: Math.random() < 0.4 ? P.alt : P.main, k: 'glow', size: good ? 0.12 : 0.17 },true); } lamps.push({ x: f.x, y: this.unitGroundSampler?0.6+this.fxLift(f.x,f.y):0.6, z: f.y, c: good ? '#ffd870' : FX[1].main, power: 5 }); } // consecrated ground (Good) or hellfire (Evil)
    this.drawShapes(p, dt);
    this.drawBits(p,dt,fx);
    for (const f of this.flashes) f.age += dt; this.flashes = this.flashes.filter(f => f.age < f.life);
    for (const b of Object.values(D)) {
      // Report a new saturation episode rather than silently rendering a
      // partial character/building or flooding the console every frame.
      if (b.dropped && !b.overflowWarned) console.warn('strgl: dynamic batch full, visual parts dropped: '+b.dropped+' (cap '+b.max+')');
      b.overflowWarned = b.dropped > 0;
      b.flush();
    }
    lamps.sort((a, b) => b.power - a.power);
    this.lamps.forEach((l, i) => { const s = lamps[i]; l.intensity = s ? s.power : 0; if (s) { l.position.set(s.x, s.y, s.z); l.color.set(s.c); } });
    this.pix.render(this.scene, C);
  }
  heart(x, y, z, size) { this.bit({ x, y, z, vy: 0.7, vx: (Math.random() - 0.5) * 0.3, life: 1.3, c: '#ff5c93', size, heart: true }); }
  // What a relationship looks like on the field: a speech bubble over whoever is talking, hearts between friends who
  // stand together, tears and a cloud over a mourner, a red sash and embers on a blooded duellist, dust around a duel.
  social(u, x, y, z, dt) {
    const p = this.pen, P = u.social, sim = this.sim, tall = u.type === 'heavy' ? 2.5 : 2;
    if (u.taunt?.until>sim.time) {
      // Animated nonsense marks rather than any legible language. Irregular strokes and dots
      // flicker through two rows like the village speech bubbles, with opposing faction inks.
      const ink=u.s?'#ffc6a2':'#382d2a',wave=Math.floor(this.t*5),pattern=u.taunt.pattern||0;
      p.at(x,y+tall+.46,z,0,1,-PITCH).put('flat',0,0,0,1.65,.72,.02,'#151118').put('flat',0,0,.027,1.53,.60,.02,u.s?'#5a2421':'#ddd4ba').put('flat',-.15,-.39,0,.15,.14,.02,'#151118').put('flat',-.15,-.34,.03,.09,.1,.02,u.s?'#5a2421':'#ddd4ba');
      for(let row=0;row<2;row++)for(let j=0;j<8;j++){
        const bits=((pattern*31+u.id*13+j*27+row*23+wave*7)>>>0)%11,px=-.64+j*.17,py=.15-row*.30;
        p.put('flat',px,py+.033*(bits%3-1),.055,.08+(bits%3)*.021,.043,.02,ink,0,0,(bits%5-2)*.48);
        if(bits%3===0)p.put('flat',px+.044,py-.06,.055,.041,.065,.02,ink);
      }
    }
    if (P && P.phase === 'talk' && P.speaker === u) {
      const k = 1 + Math.sin(this.t * 9) * 0.06; p.at(x, y + tall + 0.1, z, 0, k, -PITCH);
      p.put('flat', 0, 0, 0, 0.74, 0.5, 0.02, '#0b0a12').put('flat', 0, 0, 0.03, 0.62, 0.38, 0.02, '#f6f4ea').put('flat', -0.12, -0.28, 0, 0.16, 0.14, 0.02, '#0b0a12').put('flat', -0.12, -0.24, 0.03, 0.08, 0.1, 0.02, '#f6f4ea');
      for (let i = -1; i <= 1; i++) p.put('flat', i * 0.17, Math.sin(this.t * 8 + i) * 0.03, 0.06, 0.09, 0.09, 0.02, '#3a3646');
    }
    if (P && P.phase === 'fight' && Math.random() < dt * 7) this.bit({ x: x + (Math.random() - 0.5) * 0.6, y: 0.1, z: z + (Math.random() - 0.5) * 0.6, vy: 0.8, life: 0.5, c: Math.random() < 0.5 ? '#8a6b4c' : '#ff3a20', size: 0.13 },!!this.meadowField);
    if (u.friend) {
      const f = sim.social.bonds.get(u.id < u.friend ? u.id + ':' + u.friend : u.friend + ':' + u.id), o = f && (f[0] === u ? f[1] : f[0]);
      if (o && Math.hypot(o.x - u.x, o.y - u.y) < 2.5 && Math.random() < dt * (P ? 1.6 : 0.35)) this.heart(x, tall - 0.2 + (this.meadowField?meadowSupportY(sim.map.terrain,x,z):0), z, 0.06);
    }
    if (u.grief > sim.time) {
      p.at(x, y + tall + 0.25 + Math.sin(this.t * 2 + u.id) * 0.04, z, 0, 1, -PITCH).put('flat', 0, 0, 0, 0.78, 0.36, 0.02, '#0b0a12').put('flat', 0, 0, 0.03, 0.66, 0.24, 0.02, '#5a566c').put('flat', -0.12, 0.14, 0.03, 0.3, 0.16, 0.02, '#5a566c').put('flat', 0.16, 0.12, 0.03, 0.22, 0.12, 0.02, '#6f6a84');
      for (let i = -1; i <= 1; i++) { const f = (this.t * 1.6 + i * 0.37 + u.id * 0.21) % 1; p.put('flat', i * 0.2, -0.24 - f * 0.4, 0.03, 0.07, 0.13, 0.02, '#6fa8ff'); } // rain from their own small cloud
      if (Math.random() < dt * 5) this.bit({ x: x + (Math.random() - 0.5) * 0.4, y: y + 1, z: z + 0.05, vy: -0.3, g: 6, life: 0.5, c: '#6fa8ff', size: 0.07 });
    }
    if (u.blood) {
      const big = u.type === 'heavy' ? 1.25 : u.type === 'worker' ? 0.95 : 1.15, h = u.type === 'heavy' ? 0.66 : 0.4;
      p.at(x, y, z, u.face, big).glow(0, h, 0, 0.52, 0.07, 0.4, '#ff3a20'); if (u.blood > 1) p.glow(0, h + 0.2, 0, 0.5, 0.06, 0.38, '#ffb02a');
      if (Math.random() < dt * 2.5 * u.blood) this.bit({ x: x + (Math.random() - 0.5) * 0.4, y: 0.5, z, vy: 1.2, life: 0.7, c: '#ff3a20', k: 'glow', size: 0.07 },!!this.meadowField);
      const n = Math.ceil(u.blood - 1e-9); // the win tally over the head: a red mark per whole level, a smaller amber one for a half (a yield)
      for (let i = 0; i < n; i++) { const full = u.blood >= i + 1 - 1e-9, r = full ? 0.1 : 0.065; p.at(x + (i - (n - 1) / 2) * 0.26, y + tall - 0.12, z, this.t * 2 + i).glow(0, 0, 0, r, r, r, full ? '#ff3a20' : '#ffb02a'); }
    }
  }
  renderBuilding(b,p,t,dt,night,fx,lamps){
    const sim=this.sim;
    if(b.type==='dock'||b.type==='shipyard'){
      const h=sim.layout.harbor[b.s],path=h.piers?.[b.type]||[];
      // Never show a floating unfinished structure ahead of the workers' construction access.
      if(path.some(c=>sim.map.cells[c]===WATER&&!sim.pierBuilt[c]))return;
      drawPortPlatform(p,b,(x,z)=>groundY(sim.map.terrain,x,z));
    }
    // Geometry/material choices are seeded once per actual structure. Ground
    // anchors remain stable as weather animates; no gameplay RNG or state.
    const {base,art}=this.buildingAnchor(b);
    drawBuilding(p,b,t,night,art,base);
    if(b.done&&b.type==='farm'){
      const K=PASTURE_WEAR.res,seed=(sim.map.seed+Math.imul(b.slot+1,29))>>>0,ground=(x,z)=>groundY(sim.map.terrain,x,z);
      const wear=(x,z)=>sim.pasture.bytes[(z*K|0)*W*K+(x*K|0)]/255;
      const crops=(sim.layout.farmCrops?.[b.s]?.[b.slot]||[]).map(i=>({x:i%W+.5,z:(i/W|0)+.5}));
      drawFarmBed(p,crops,b.s,seed,ground,wear);
      // Small, tapered entrance soil and straw footprints follow actual open pasture,
      // not a prebuilt rectangular road or a new occupied cell.
      const legal=new Set(sim.layout.farmPastures?.[b.s]?.[b.slot]||[]),cx=b.x+b.w*.5;
      for(let k=0;k<5;k++){
        const z=b.y+b.h+.17+k*.27,x=cx+.17*Math.sin(k*.84+seed*.03),i=idx(x|0,z|0);
        if(!legal.has(i)||!sim.open(x|0,z|0)||crops.some(c=>Math.hypot(x-c.x,z-c.z)<.55))continue;
        const width=.69-.085*k,y=ground(x,z)+.025;
        p.at(x,y,z,k*.43).put('blob',0,0,0,width,.024,.44,b.s?'#554438':'#aa8959');
        if(!b.s&&k<3)p.box(-.10,.021,.08,.17,.015,.019,'#c3aa71',0,k*1.3);
      }
    }

    const bx = b.x + b.w / 2, bz = b.y + b.h / 2, f = b.hp / b.max;
    if (b.done && b.type!=='wall' && f < 0.55 && Math.random() < dt * 14 * (1 - f)) { const o = { x: bx + (Math.random() - 0.5) * b.w * 0.7, y: base+1+Math.random(), z: bz + 0.3 }; this.bit({ ...o, vy: 1.4, life: 0.6, c: '#ff8a2a', k: 'glow', size: 0.2 }); this.bit({ ...o, vy: 1.1, life: 1.6, c: '#3a3646', size: 0.3, wind: 1 }); }
    if(b.done && b.type==='forestry' && b.s===EVIL && Math.random()<dt*2.6) {
      this.bit({x:bx+.69+(Math.random()-.5)*.12,y:base+.83,z:bz-.49,vy:.27,vx:.035,life:1.35,c:'#b39465',size:.045,wind:1});
    }
    if (b.done && b.s && b.type === 'farm' && Math.random() < dt * 1.2) this.bit({ x: bx + 0.5, y: base+1.9, z: bz - 0.5, vy: 0.7, vx: 0.25 * (1 - fx.wind), life: 1.8, c: '#a5a5b1', size: 0.16, wind: 1 });
    if (b.done && b.s && b.type === 'tavern' && Math.random() < dt * 2.2) this.bit({ x: bx + 0.45, y: base+2.2, z: bz - 0.5, vy: 0.75, vx: 0.2 * (1 - fx.wind), life: 1.9, c: '#b3aeb8', size: 0.17, wind: 1 });
    if(b.done&&!b.s){
      const rate=goodSmokeRate(b);
      if(rate&&Math.random()<dt*rate){
        const [x,y,z,size]=goodBuildingVent(b,art);
        this.bit({x:bx+x,y:base+y,z:bz+z,vy:.65,vx:.20*(1-fx.wind),life:1.7,c:'#b3aeb8',size,wind:1});
      }
    }
    if(b.done&&b.s&&b.type==='forge'&&Math.random()<dt*.95){
      const [x,y,z,size]=forgeVent(b);
      this.bit({x:bx+x,y:base+y,z:bz+z,vy:.60,vx:.16*(1-fx.wind),life:1.6,c:'#766d73',size,wind:1});
    }
    if(b.done&&b.type==='forge'&&night>.25)lamps.push({x:bx-.56,y:base+.52,z:bz+.25,c:b.s?'#ff742e':'#ffbd6c',power:2+night*5});
    if (b.done && b.type === 'home' && Math.random() < dt * 0.55) { const [x,y,z]=homeVent(b); this.bit({ x: bx+x, y:base+y, z: bz+z, vy: 0.6, vx: 0.2 * (1 - fx.wind), life: 1.5, c: b.s ? '#6e6672' : '#b3aeb8', size: 0.095, wind: 1 }); } // chimney or smoke hole
    if (b.done && b.type === 'tavern' && night > 0.3) lamps.push({ x: bx - 0.3, y: base+1, z: bz + 1.2, c: '#ffb860', power: 2 + night * 7 });
    if(!b.done&&b.accessWaiting&&b.progress>=.9){p.at(bx,base+roofOf(b)+.32,bz,0,1,-PITCH).put('flat',0,0,0,.50,.36,.02,'#27242a').put('flat',-.12,.045,.03,.18,.13,.02,'#a6a099').put('flat',.08,-.055,.035,.22,.13,.02,'#c7b88a');}
    if (b.done && f < 0.999) this.bar(bx, base+(b.type === 'keep' ? 4.6 : b.type === 'tower' ? 3.5 : ['home','mill','academy','wall'].includes(b.type) ? roofOf(b)+.18 : 2.6), bz, b.w * 0.8, f, b.s);
    if (this.cues.has(b.id) && b.s === this.me) { // an upgrade here can be bought now: a small outlined exclamation mark above the roof
      const y=base+roofOf(b)+1.1+(this.weatherOpts.reducedMotion?0:Math.sin(t*2)*.05),good=b.s===GOOD,P=FX[b.s];
      // Keep the familiar exclamation silhouette, but put it in a faction-shaped enamel seal.
      p.at(bx,y,bz).box(0,.10,0,.45,.84,.12,'#17141f');
      if(good){p.box(0,.1,.025,.55,.55,.08,P.deep,0,0,Math.PI/4).box(0,.10,.05,.47,.47,.065,'#203c59',0,0,Math.PI/4);}
      else {p.box(0,.1,.025,.39,.76,.10,P.deep).put('cone',-.21,.42,.02,.15,.24,.14,P.main,0,0,-.29).put('cone',.21,.42,.02,.15,.24,.14,P.main,0,0,.29);}
      p.box(0,.27,.09,.13,.38,.055,good?P.main:P.core).box(0,-.075,.09,.13,.13,.055,good?P.main:P.alt);
    }
    if (b.type === 'keep') lamps.push({ x: bx, y: base+2.2, z: bz + 2.4, c: b.s ? '#ff5a24' : '#ffc060', power: 5 + night * 22 });
  }
  renderCampProps(p){
    const sim=this.sim;
    // Straw archery butts at the end of each parade ground, facing the town.
    for (const S of sim.sides) for (const b of sim.butts(S.s)) p.at(b.x, landActorSupportY(sim,b.x,b.y,this.unitGroundSampler), b.y, S.s ? 0.9 : -0.9).box(0, 0.4, -0.12, 0.09, 0.8, 0.09, '#6b432a', 0.25).put('drum', 0, 0.72, 0, 0.72, 0.14, 0.72, '#d8c08a', Math.PI / 2).put('drum', 0, 0.72, 0.05, 0.46, 0.08, 0.46, S.s ? '#a33326' : '#2f5fa8', Math.PI / 2).put('drum', 0, 0.72, 0.08, 0.18, 0.06, 0.18, '#f6f1e2', Math.PI / 2);
    // Neutral camp remnants persist after the defenders are defeated.
    for(const c of sim.camps){p.at(c.x,landActorSupportY(sim,c.x,c.y,this.unitGroundSampler),c.y).box(0,.10,0,.72,.18,.72,'#514138').box(.65,.33,-.5,.76,.64,.65,'#69503a').put('pyr',.65,.86,-.5,.94,.48,.82,'#815740');if(!c.cleared)p.glow(0,.28,0,.23,.36,.23,'#ffad46');}
  }
  renderTownAnimals(p,alpha,dt,t){
    const sim=this.sim;
    // Farm animals
    for (const a of sim.animals) {
      const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha); let turn = a.dir - (a.face ??= a.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.face += turn * Math.min(1, dt * 8);
      const y=landActorSupportY(sim,x,z,this.unitGroundSampler);
      drawAnimal(p, a, x, y, z, a.face, t);
      if(a.peck&&!a.moving&&a.wait>0){
        const pig=a.kind==='pig',pulse=Math.max(0,Math.sin(t*(pig?3:9)+a.id));
        // Two small flecks lift only while the snout/beak is actually at work.
        if(pulse>.42){const h=(1-pulse)*.11;
          p.at(x,(this.unitGroundSampler?y:groundY(sim.map.terrain,x,z))+.025,z,a.face);
          p.box(-.06,h,pig?.22:.10,pig?.055:.026,.022,pig?.046:.027,pig?'#6d5446':'#ad9869',.12)
            .box(.055,h*.75,pig?.25:.12,.031,.019,.034,pig?'#43392f':'#c2a572',.24);
        }
      }
    }
    for (const a of sim.stableStock?.list||[]) {
      const x=lerp(a.px,a.x,alpha),z=lerp(a.py,a.y,alpha);
      let turn=a.dir-(a.face??=a.dir);turn=Math.atan2(Math.sin(turn),Math.cos(turn));a.face+=turn*Math.min(1,dt*8);
      drawStableAnimal(p,a,x,landActorSupportY(sim,x,z,this.unitGroundSampler),z,a.face,t);
    }
    // Town pets
    for (const a of sim.pets.list) {
      const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha); let turn = a.dir - (a.face ??= a.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.face += turn * Math.min(1, dt * 10);
      const y=a.kind==='bat'?0:landActorSupportY(sim,x,z,this.unitGroundSampler);
      drawPet(p, a, x, y, z, a.face, t);
      if (a.owner && a.state === 'nuzzle' && Math.random() < dt * 1.2) this.heart(x, y+(a.kind === 'bat' ? 1.7 : 0.8), z, 0.045);
    }
    // Children at play (hidden ones are indoors and not drawn)
    for (const k of sim.civ.kids) if (k.state !== 'hide') {
      const x = lerp(k.px, k.x, alpha), z = lerp(k.py, k.y, alpha); let turn = k.dir - (k.face ??= k.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); k.face += turn * Math.min(1, dt * 12);
      const y=landActorSupportY(sim,x,z,this.unitGroundSampler);
      drawKid(p, k, x, y, z, k.face, t);
      if (k.it && k.state === 'play') p.at(x, y + 0.95 + Math.sin(t * 6 + k.id) * 0.05, z, t * 3).glow(0, 0, 0, 0.09, 0.09, 0.09, k.s ? '#ff6a32' : '#fcc84a'); // "it"
    }
  }
  renderUnit(u,p,alpha,dt,t,night,lamps){
    const sim=this.sim;
    const x = lerp(u.px, u.x, alpha), z = lerp(u.py, u.y, alpha);
    let turn = u.dir - (u.face ??= u.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); u.face += turn * Math.min(1, dt * 12);
    const y=unitSupportY(sim,x,z,this.unitGroundSampler), delta=this.unitGroundSampler?y-legacyUnitSupportY(sim.map,x,z):0; drawUnit(p, u, x, y, z, u.face, t, alpha, Math.max(0,(u.duelMealUntil||0)-sim.time));
    if (u.hp < u.max * 0.995 || ['champion','ranger','archmage'].includes(u.type)) this.bar(x, y + (['champion','ranger','archmage'].includes(u.type) ? u.type === 'archmage' ? 1.98 : 1.7 : u.type === 'heavy' ? 2.2 : u.type==='slime'?.88:u.type==='firebird'?2.15:1.65), z, u.type === 'champion' ? 1.4 : 0.8, u.hp / u.max, u.s);
    if (u.ward > sim.time) { const k = Math.min(1, (u.ward - sim.time) / 0.5); p.at(x, y + 0.07, z); for (let i = 0; i < 6; i++) { const a = (this.weatherOpts.reducedMotion?0:t*1.4)+i*1.0472; p.put('glow', Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42, 0.16 * k, 0.04, 0.05, i & 1 ? FX[0].main : FX[0].alt, 0, -a - 1.5708, 0); } } // a Good ward: a slow gold and blue circle at the feet
    if (u.curse > sim.time) { const h = y + (u.type === 'heavy' ? 1.85 : u.type === 'archmage' ? 1.5 : 1.3), k = Math.min(1, (u.curse - sim.time) / 0.5); p.at(x, h, z); for (let i = 0; i < 3; i++) { const a = (this.weatherOpts.reducedMotion?0:-t*2.2)+i*2.0944; p.put('glow', Math.cos(a) * 0.24, Math.sin(t * 3 + i) * 0.04, Math.sin(a) * 0.24, 0.07 * k, 0.07 * k, 0.07 * k, i ? FX[1].main : FX[1].core); } } // an Evil curse: motes circling the head
    if (u.doom > sim.time) { p.at(x, y + (u.type === 'heavy' ? 2.05 : 1.5), z, (this.weatherOpts.reducedMotion?0:t*.8)); p.box(0, (this.weatherOpts.reducedMotion?0:Math.sin(t*2+u.id)*.04), 0, 0.16, 0.14, 0.14, '#e3dcc4').glow(-0.04, (this.weatherOpts.reducedMotion?0:Math.sin(t*2+u.id)*.04), 0.07, 0.035, 0.035, 0.02, FX[1].alt).glow(0.04, (this.weatherOpts.reducedMotion?0:Math.sin(t*2+u.id)*.04), 0.07, 0.035, 0.035, 0.02, FX[1].alt); } // Raise Dead: a little bone skull hangs over the cursed
    if (u.chill > sim.time && Math.random() < dt * 6) this.bit({ x: x + (Math.random() - 0.5) * 0.5, y: delta + 0.3 + Math.random() * 0.8, z, vy: 0.3, life: 0.6, c: '#dff6ff', k: 'glow', size: 0.05 }); // chilled by blizzard shards
    if (u.level) for (let k = 0; k < u.level; k++) p.at(x, y + (u.type === 'archmage' ? 2.25 : 1.97), z, 0, 1, -PITCH).put('flat', (k - (u.level - 1) / 2) * 0.2, 0, 0, 0.14, 0.14, 0.02, '#0b0a12').put('flat', (k - (u.level - 1) / 2) * 0.2, 0, 0.03, 0.09, 0.09, 0.02, u.s?FX[1].main:FX[0].main); // faction-tinted hero level pips
    if (u.taunt || u.social || u.friend || u.grief || u.blood) this.social(u, x, y, z, dt);

    if (['champion','ranger','archmage'].includes(u.type)) lamps.push({ x, y: delta + 2.6, z: z + 1, c: u.s ? '#ff5a24' : '#fff0b0', power: 3 + night * 6 });
  }
  bar(x, y, z, w, f, s) {
    f = Math.max(0.02, Math.min(1, f));
    this.pen.at(x, y, z, 0, 1, -PITCH).put('flat', 0, 0, 0, w + 0.1, 0.24, 0.02, '#0b0a12').put('flat', -w * (1 - f) / 2, 0, 0.04, w * f, 0.13, 0.02, s === GOOD ? '#3f82dd' : '#bd3427');
  }
}
export { blightAt };
