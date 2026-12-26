import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,MID,idx,CAMPS,OPEN,bridgeOpen,distToLane,ruinZone} from '../src/map.js';
import {BUILDINGS} from '../src/data.js';
assert.equal(CAMPS.length,8);
let trails=0;
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),M=g.map,occupied=new Set();
 for(const [s,plots]of g.layout.plots.entries())for(const[t,pts]of Object.entries(plots))for(let n=0;n<pts.length;n++){
   const [x,y]=pts[n],d=BUILDINGS[t];for(let dy=0;dy<d.h;dy++)for(let dx=0;dx<d.w;dx++)occupied.add(idx(x+dx,y+dy));
   if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===n))g.place(s,t,n,true);
 }
 const R=g.region();
 const camps=g.camps.filter(c=>c.southern);
 assert.equal(camps.length,4);for(const s of [0,1]){
   const own=camps.filter(c=>(c.x<MID)===(s===0));
   assert.deepEqual(own.map(c=>c.type).sort(),['bandit','troll']);
   const troll=own.find(c=>c.type==='troll'),bandit=own.find(c=>c.type==='bandit');
   assert.ok(troll.y<bandit.y&&Math.abs(troll.x-MID)>Math.abs(bandit.x-MID),'troll between town and burned bridge lookout');
   assert.ok(distToLane(troll.x,troll.y)>4,'troll camp off wave path');
   for(const c of own){
     assert.ok(!ruinZone(c.x,c.y)&&R[idx(c.x|0,c.y|0)]===g.mainRegion);
     for(const b of g.buildings)assert.ok(Math.hypot(b.x+b.w/2-c.x,b.y+b.h/2-c.y)>4,'camp stays clear of all buildings');
     for(const [x,y]of [g.layout.mine[s],g.layout.gemMine[s],g.layout.stoneMine[s]])assert.ok(Math.hypot(x+1-c.x,y+1-c.y)>7,'mine clear');
   }
 }
 for(const t of g.layout.campTrails){
   assert.ok(t.cells.length>=1&&t.cells.every(i=>M.cells[i]===OPEN&&!M.bridge[i]&&!M.ruin[i]&&!occupied.has(i)&&R[i]===g.mainRegion),'actual trail dry and clear');
   const tail=t.cells[0];assert.ok(M.lane[tail]<1.5,'trail opens onto real road');trails++;
 }
 assert.equal(bridgeOpen(3),false);assert.ok(!M.bridge.some((b,i)=>b&&M.ruin[i]));
}
console.log('60 worlds: '+trails+' connected southern camp trails across two balanced banks; eight total camps, no footprints or wave-lane troll occupancy, ruined bridge intact.');
