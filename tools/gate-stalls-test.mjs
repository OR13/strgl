import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,idx,ROCK,OPEN,COURT,GARDEN} from '../src/map.js';
import {BUILDINGS,UNITS} from '../src/data.js';
import {civicPockets,keepGardenPockets} from '../src/view.js';
import {Pen,drawGateStall} from '../src/models.js';
import * as THREE from '../vendor/three.module.js';
const vertices={box:new THREE.BoxGeometry(1,1,1),drum:new THREE.CylinderGeometry(.5,.5,1,8),blob:new THREE.IcosahedronGeometry(.5,0),cone:new THREE.ConeGeometry(.5,1,7)};
function boothBounds(t,s,grown){let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;const B={};for(const [name,g]of Object.entries(vertices)){const p=g.attributes.position;B[name]={add(m){const v=new THREE.Vector3();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(m);minX=Math.min(minX,v.x);maxX=Math.max(maxX,v.x);minZ=Math.min(minZ,v.z);maxZ=Math.max(maxZ,v.z);}}};}drawGateStall(new Pen(B),t,s,0,grown,1);return{minX,maxX,minZ,maxZ};}
const maxRank=Math.max(2.5*.85+UNITS.melee.r,1.5*1.1+UNITS.heavy.r);
let nearest=Infinity;
let count=0,paired=0;
for(let seed=1;seed<=120;seed++){
 const g=new Sim({seed}),L=g.layout,pm=g.plotMask(),rural=new Set([...L.mineTracks.flat(),...L.forestryTracks.flat(),...L.millTracks.flat(),...L.harbor.flatMap(h=>h.track),...L.farmPastures.flat(2)]);
 for(const S of g.sides){
  const s=S.s,C=S.court,stalls=L.gateStalls[s];
  if(s===0){const after=civicPockets(g);L.gateStalls[0]=[];const before=civicPockets(g);L.gateStalls[0]=stalls;assert.deepEqual(after,before.filter(p=>!stalls.some(t=>t.front===p.cell)),'only exact browsing pocket removed; all other seeded garden art preserved');}
  const original=keepGardenPockets(g,s);for(const t of stalls)g.map.cells[t.cell]=OPEN;assert.deepEqual(keepGardenPockets(g,s),original,'no native castle garden bed lost');for(const t of stalls)g.map.cells[t.cell]=ROCK;
  assert.ok(stalls.length>=1&&stalls.length<=2,'each town has a real transition stall; never force a hard doorway');if(stalls.length===2)paired++;
  const signs=new Set();for(const t of stalls){
   count++;assert.equal(g.map.cells[t.cell],ROCK,'booth has real occupied ground');assert.ok(!pm[t.cell]&&!rural.has(t.cell)&&!g.street[t.cell]&&!g.streetPlan[t.cell]&&g.streetParent[t.cell]<0&&!g.square[t.cell]);
   assert.ok(g.open(t.front%W,t.front/W|0),'passable browsing position');
   const u=(t.x-C.face)*C.dir,v=t.z-C.axis;assert.ok(u>=2.05&&u<=GARDEN.depth+1&&Math.abs(v)>=3&&Math.abs(v)<=4.5&&(u<GARDEN.depth||Math.abs(v)>COURT.half),'stall only at the garden-to-square mouth, outside all parade ranks');
   assert.ok(Math.hypot(t.x-g.cx(S.keep),t.z-g.cy(S.keep))>=GARDEN.radius+.55,'garden ring clear');
   assert.ok(Math.abs(GARDEN.depth-u)<=2.1,'booth touches the plaza mouth, not isolated');
   for(const grown of [false,true]){const a=boothBounds(t,s,grown),inside=v>0?a.minZ-C.axis:C.axis-a.maxZ;nearest=Math.min(nearest,inside);assert.ok(inside>maxRank+.02,'actual booth mesh does not intersect widest parade rank');assert.ok(a.minX>=t.x-.5&&a.maxX<=t.x+.5&&a.minZ>=t.z-.5&&a.maxZ<=t.z+.5,'actual booth inside its occupied tile');
    for(const f of s===0?civicPockets(g):[]){assert.notEqual(f.cell,t.front,'actual planter not on browsing cell');const dx=Math.max(0,a.minX-f.x,f.x-a.maxX),dz=Math.max(0,a.minZ-f.z,f.z-a.maxZ);assert.ok(Math.hypot(dx,dz)>.38,'actual planter footprint away from booth');}
   }
   for(const f of keepGardenPockets(g,s))assert.ok(f.i!==t.cell&&f.i!==t.front,'native castle garden stays separate from booth/access');
   assert.equal(Math.abs((t.front/W|0)+.5-C.axis),Math.abs(v)-1,'browsing faces inward');assert.ok(!signs.has(Math.sign(v)));signs.add(Math.sign(v));
   for(const [type,plots]of Object.entries(L.plots[s]))for(const [x,y]of plots){const d=BUILDINGS[type],door=g.door({type,x,y,w:d.w,h:d.h});for(let dy=-1;dy<=2;dy++)for(let dx=Number.isInteger(door.x)?-1:0;dx<=0;dx++)assert.notEqual(idx((door.x|0)+dx,(door.y|0)+dy),t.cell,'never a future centered doorway, including both columns of an integer center');for(let dy=-2;dy<=0;dy++)for(let dx=d.w%2===0?-1:0;dx<=0;dx++)assert.notEqual(idx(x+Math.floor(d.w/2)+dx,y+dy),t.cell,'never centered rear access');}
  }
  if(stalls.length===2)assert.ok(Math.abs(stalls[0].z-stalls[1].z)-1>=5,'five open cells across the parade throat');
  for(const t of stalls){const direction=Math.sign(t.z-C.axis);for(let z=t.z-direction;Math.abs(z-C.axis)<=Math.abs(t.z-C.axis)&&Math.abs(z-C.axis)>0;z-=direction)assert.ok(g.open(t.x|0,z|0),'whole inward aisle walkable');assert.ok(g.open(t.x|0,C.axis|0),'center paid gate throat open');const lip=(Math.floor(C.face+C.dir*(GARDEN.depth-.5))+.5-C.face)*C.dir;assert.ok(Math.abs(lip-(t.x-C.face)*C.dir)<=2);}
  assert.equal(g.gateStreets[s].length,1);assert.ok(S.paveQ.every(i=>g.map.cells[i]===OPEN));
  for(const [type,plots]of Object.entries(L.plots[s]))for(let n=0;n<plots.length;n++)if(!g.buildings.some(b=>b.type===type&&b.s===s&&b.slot===n))g.place(s,type,n,true);
 }
 const R=g.region();for(const b of g.buildings){const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&R[idx(d.x|0,d.y|0)]===g.mainRegion,`reachable future doors ${seed}`);}
 for(const s of [0,1])for(const t of L.gateStalls[s])assert.equal(R[t.front],g.mainRegion,'real visitors may reach the stall from town');
}
assert.ok(paired>=236,'almost every town has both shoulders; hard corridors take priority');console.log(`120 valleys: ${count} genuine market booth cells, ${paired}/240 towns paired, actual closest mesh edge ${nearest.toFixed(3)} from axis vs rank ${maxRank}. Every future door and browsing position reachable. No civic pavement consumed.`);
