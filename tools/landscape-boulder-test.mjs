import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,idx,ROCK,OPEN,WATER,distToLane,CAMPS,ISLE,standEdge} from '../src/map.js';
import {groundY} from '../src/view.js';
import {BUILDINGS} from '../src/data.js';
let rocks=0,groves=0,newBlockers=0,woods=0,islandBoulders=0;
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),M=g.map,T=M.terrain,L=g.layout;
 const footprint=new Set(),tracks=new Set([...L.mineTracks.flat(),...L.forestryTracks.flat(),...L.harbor.flatMap(h=>h.track),...L.campTrails.flatMap(t=>t.cells)]);
 for(const [s,p]of L.plots.entries())for(const [t,arr]of Object.entries(p))for(let n=0;n<arr.length;n++){
   const [x,y]=arr[n],b=BUILDINGS[t];for(let dy=0;dy<b.h;dy++)for(let dx=0;dx<b.w;dx++)footprint.add(idx(x+dx,y+dy));
   if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===n))g.place(s,t,n,true);
 }
 const R=g.region(),reach=i=>g.open(i%W,i/W|0)&&R[i]===g.mainRegion;
 assert.ok(L.boulders.length>=120&&L.slopeGroves.length>=50,'varied large landscape features');
 for(const b of L.boulders){
   const i=idx(b.x|0,b.z|0);
   assert.equal(M.cells[i],ROCK,'every boulder lies on a real blocker');
   assert.ok(!footprint.has(i)&&!tracks.has(i)&&(!M.island[i]||b.zone==='island')&&!M.bridge[i]&&!M.ruin[i]&&distToLane(b.x,b.z)>3.1,'boulder clear of roads, sanctuary, ports and plots');
   assert.ok(Number.isFinite(groundY(T,b.x,b.z))&&b.h>0,'physical surface anchor');
   if(b.zone==='river'||b.zone==='woodland')woods++;
   if(b.zone==='island'){assert.ok(M.island[i]&&Math.hypot(b.x-ISLE.x,b.z-ISLE.y)>ISLE.len+3&&standEdge(b.x,b.z)>2,'island erratic away from duel and stands');islandBoulders++;}
 }
 for(const c of L.boulderClusters)for(const i of c.cells){assert.equal(M.cells[i],ROCK);assert.ok(!footprint.has(i)&&!tracks.has(i));newBlockers++;}
 for(const t of L.slopeGroves){
   const i=idx(t.x|0,t.z|0),h=T.mountain(t.x,t.z);
   assert.equal(M.cells[i],ROCK,'decorative slope trees rooted on existing rock, not passable ground');
   assert.ok(T.rockCapeStrength(t.x,t.z)<.16&&h>.25&&h<5.8&&!tracks.has(i)&&!footprint.has(i),'slope canopy only on sheltered ground');
   assert.ok(Math.max(Math.abs(T.mountain(t.x+.45,t.z)-T.mountain(t.x-.45,t.z)),Math.abs(T.mountain(t.x,t.z+.45)-T.mountain(t.x,t.z-.45)))<=1.48,'not steep cliff');
   const visual=(x,z)=>T.mountain(x,z)+T.erosionRelief(x,z),v=visual(t.x,t.z);
   assert.ok(v>.25&&v<5.8&&Math.max(Math.abs(visual(t.x+.45,t.z)-visual(t.x-.45,t.z)),Math.abs(visual(t.x,t.z+.45)-visual(t.x,t.z-.45)))<=1.48,'tree still rooted on sheltered rendered ledge');
 }
 assert.ok(L.boulderClusters.filter(c=>c.zone==='island').length>=2,'boulders frame island wilderness');
 for(const a of g.wild.prey.filter(a=>a.bank===2))assert.ok(g.wild.pass(a.x,a.y,2),'island wildlife retains habitat');
 for(let i=0;i<M.island.length;i++)if(M.island[i]&&M.cells[i]===OPEN)assert.ok(reach(i),'every island clearing reachable');
 for(const b of g.buildings){const d=g.door(b);assert.ok(reach(idx(d.x|0,d.y|0)),'every door after all rocks');}
 for(const c of g.camps)assert.ok(reach(idx(c.x|0,c.y|0)),'camp access');
 for(const S of g.sides)for(const m of [S.mine,S.gemMine,S.stoneMine])assert.ok(reach(idx(m.x,m.y+2)),'mine access');
 for(const i of tracks)assert.ok(reach(i),'all critical routes open');
 rocks+=L.boulders.length;groves+=L.slopeGroves.length;
}
console.log('60 worlds: '+rocks+' varied grounded boulders, '+groves+' rooted mountain-edge trees, '+woods+' woodland/river and '+islandBoulders+' island features on '+newBlockers+' verified real new rock cells; every future building and critical route reachable.');
