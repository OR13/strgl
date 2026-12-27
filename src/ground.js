// Single pure analytic ground profile. No mesh, DOM, time, simulation mutations, or rendering dependencies.
// The exposed height contract deliberately retains existing world support exactly. Decks/actors add their
// existing explicit offsets; changing those requires a separate validated anchoring pass.
import { W, H, WATER, ISLE, alpineWaterLevel, shoreDist } from './map.js';
// Visual contour fields keyed by the view’s terrain object, never serialized.
const meadowFields=new WeakMap();
export function setMeadowField(T,field){if(field)meadowFields.set(T,field);else meadowFields.delete(T);}
export function getMeadowField(T){return meadowFields.get(T);}
export function meadowLift(T,x,z){return meadowFields.get(T)?.at(x,z)||0;}
export function meadowSupportY(T,x,z){const f=meadowFields.get(T);return f?.supportAt?f.supportAt(x,z):f?.at(x,z)||0;}
// Existing prop branches already anchored analytically keep that fallback; a
// genuinely raised contour uses the same physical triangle as moving actors.
export function meadowGroundY(T,x,z){return meadowLift(T,x,z)>0?meadowSupportY(T,x,z):groundY(T,x,z);}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function riverbedY(distance) { return -0.9 * (1 - smooth(-0.7, 0.35, distance)); }

// The height of the ground anywhere, on the map or past it: the river and its backwaters carved down, the raised duel
// floor, the mountains, and the sea floor falling away past the shore. T: the map's terrain (map.terrain).
export function baseGroundY(T, x, z, mountain=T.mountain(x,z)) {
  const d = shoreDist(x, z), carve = riverbedY(d), sea = -T.seaDepth(x, z);
  const arena = 0.14 * smooth(0, 0.5, ISLE.len + 0.25 - Math.hypot(x - ISLE.x, z - ISLE.y));
  const tarnLift = alpineWaterLevel(z)*(1-smooth(2.5,12,d));
  return Math.min(carve, sea) + mountain + (T.erosionRelief?.(x,z,mountain)||0) + arena + tarnLift;
}
export function groundY(T,x,z,mountain=T.mountain(x,z)){return baseGroundY(T,x,z,mountain)+meadowLift(T,x,z);}

// Render-support coordinates, not simulation elevation. Keep the exact old
// truncation/clamp rule, even for an actor interpolating just outside the map.
const supportCell=(x,z)=>Math.max(0,Math.min(W-1,x|0))+W*Math.max(0,Math.min(H-1,z|0));
export const BRIDGE_WALK_Y=.14; // absolute top of the existing road bridge/stepping floor
export function legacyUnitSupportY(map,x,z){
  const i=supportCell(x,z);
  return map.bridge[i]||map.isle[i]?BRIDGE_WALK_Y:0;
}
// Actual current deck geometry bases. The dry boardwalk's boards have a
// uniform top +.0975 above their model origin. The wet pier has tiny seeded
// plank wear (top +.087 .. +.099), so use its nominal central walking plane.
export function boardwalkBaseY(T,x,z){return Math.max(0,groundY(T,x,z)+.038);}
export function pierBaseY(bed){return Math.max(0,bed+.07);}
export const BOARDWALK_WALK_OFFSET=.0975, PIER_WALK_OFFSET=.093;

// Phase A2 uses legacy support by default, preserving the exact published
// actor matrices. A later elevation phase can pass an absolute land sampler
// (T,x,z -> world Y). Never add a terrain height to a bridge/arena deck;
// the paid structures keep their own already-rendered support planes.
export function unitSupportY(sim,x,z,landSampler){
  const map=sim.map,i=supportCell(x,z);
  if(map.bridge[i]||map.isle[i])return BRIDGE_WALK_Y;
  if(!landSampler)return 0;
  if(landSampler===meadowSupportY)return meadowSupportY(map.terrain,x,z); // meadow-only lift; old decks untouched
  if(sim.pierBuilt?.[i])return pierBaseY(groundY(map.terrain,i%W+.5,(i/W|0)+.5))+PIER_WALK_OFFSET;
  if(sim.boardwalkBuilt?.[i]&&map.cells[i]!==WATER)return boardwalkBaseY(map.terrain,i%W+.5,(i/W|0)+.5)+BOARDWALK_WALK_OFFSET;
  return landSampler(map.terrain,x,z);
}


// Noncombat terrestrial families historically render at zero even on the old
// island. Keep that exact legacy origin; opt-in land elevation reuses the
// same absolute physical support as units. Do not turn a water cell into
// a riverbed anchor for a terrestrial model passing outside its legal ground.
export function landActorSupportY(sim,x,z,landSampler){
  if(!landSampler)return 0;
  if(landSampler===meadowSupportY)return meadowSupportY(sim.map.terrain,x,z);
  const i=supportCell(x,z),map=sim.map;
  if(map.cells[i]===WATER&&!map.bridge[i]&&!sim.pierBuilt?.[i])return 0;
  return unitSupportY(sim,x,z,landSampler);
}


// Building body datum, deliberately distinct from point actors: one flat
// local model plane selected from the median of its center and four inset
// corners, rather than letting uneven terrain rotate walls or float a whole
// structure on one noisy center sample. The renderer caches this per building.
// Offshore structures are built on the existing fixed port deck, not seabed.
export function buildingSupportY(sim,b,landSampler){
  if(!landSampler||b.type==='dock'||b.type==='shipyard')return 0;
  const T=sim.map.terrain,dx=Math.min(.25,b.w*.2),dz=Math.min(.25,b.h*.2);
  const x0=b.x+dx,x1=b.x+b.w-dx,z0=b.y+dz,z1=b.y+b.h-dz;
  const heights=[landSampler(T,x0,z0),landSampler(T,x1,z0),landSampler(T,x0,z1),landSampler(T,x1,z1),landSampler(T,b.x+b.w*.5,b.y+b.h*.5)];
  heights.sort((a,b)=>a-b);
  return heights[2];
}
// The entrance is a real walkable point outside the footprint, not an
// inferred roof position. Kept separately for later terrain approach/skirt
// shaping; it must never be added to the body median.
export function buildingDoorSupportY(sim,b,landSampler){
  if(!landSampler)return 0;
  const p=sim.door(b);
  return landActorSupportY(sim,p.x,p.y,landSampler);
}

// Orthographic ground picking stays on the original Y=0 plane unless the
// ray crosses the raised playable countryside. The gentle slope guarantees
// rapid convergence; decks/water and untouched towns retain legacy picks.
export function meadowRayPoint(ray,field){
  const {origin,direction}=ray,flat=-origin.y/direction.y;
  let t=flat,x=origin.x+t*direction.x,z=origin.z+t*direction.z;
  if(!field)return{x,z};
  for(let i=0;i<7;i++){
    const y=field.supportAt(x,z);
    t=(y-origin.y)/direction.y;x=origin.x+t*direction.x;z=origin.z+t*direction.z;
  }
  return{x,z};
}
