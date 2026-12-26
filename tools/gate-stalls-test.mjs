import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,idx,ROCK,OPEN,COURT} from '../src/map.js';
import {BUILDINGS} from '../src/data.js';
let count=0,paired=0;
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),L=g.layout,pm=g.plotMask(),rural=new Set([...L.mineTracks.flat(),...L.forestryTracks.flat(),...L.millTracks.flat(),...L.harbor.flatMap(h=>h.track),...L.farmPastures.flat(2)]);
 for(const S of g.sides){
  const s=S.s,C=S.court,stalls=L.gateStalls[s];assert.ok(stalls.length>=1&&stalls.length<=2,'at least one real shoulder stall per faction');if(stalls.length===2)paired++;
  const signs=new Set();for(const t of stalls){
   count++;assert.equal(g.map.cells[t.cell],ROCK,'booth has real occupied ground');assert.ok(!pm[t.cell]&&!rural.has(t.cell)&&!g.street[t.cell]&&!g.streetPlan[t.cell]&&g.streetParent[t.cell]<0&&!g.square[t.cell]);
   assert.ok(g.open(t.front%W,t.front/W|0),'passable browsing position');
   const u=(t.x-C.face)*C.dir,v=t.z-C.axis;assert.ok(u>=0&&u<=8&&Math.abs(v)>COURT.half,'shoulder only, not parade ground');assert.ok(!signs.has(Math.sign(v)));signs.add(Math.sign(v));
   for(const [type,plots]of Object.entries(L.plots[s]))for(const [x,y]of plots){const d=BUILDINGS[type],door=g.door({type,x,y,w:d.w,h:d.h});assert.notEqual(idx(door.x|0,door.y|0),t.cell,'never a future door');}
  }
  assert.equal(g.gateStreets[s].length,1);assert.ok(S.paveQ.every(i=>g.map.cells[i]===OPEN));
  for(const [type,plots]of Object.entries(L.plots[s]))for(let n=0;n<plots.length;n++)if(!g.buildings.some(b=>b.type===type&&b.s===s&&b.slot===n))g.place(s,type,n,true);
 }
 const R=g.region();for(const b of g.buildings){const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&R[idx(d.x|0,d.y|0)]===g.mainRegion,`reachable future doors ${seed}`);}
 for(const s of [0,1])for(const t of L.gateStalls[s])assert.equal(R[t.front],g.mainRegion,'real visitors may reach the stall from town');
}
console.log(`60 valleys: ${count} genuine market booth cells, ${paired}/120 towns have both shoulders populated; every future door and browsing position reachable. No civic pavement consumed.`);
