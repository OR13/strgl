import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,MID,idx,TREE,OPEN,distToLane} from '../src/map.js';
import {forest,groundY} from '../src/view.js';
let palms=0;
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),M=g.map,T=M.terrain,L=g.layout,tracks=new Set([...L.mineTracks.flat(),...L.forestryTracks.flat(),...L.harbor.flatMap(h=>h.track)]);
 assert.ok(L.palms.length>=5&&L.palms.length<=12,'natural Good beach groves');
 for(const p of L.palms){
   assert.ok(p.x<MID&&T.beach(p.x,p.z)&&!T.sea(p.x,p.z)&&T.rockCapeStrength(p.x,p.z)<.05,'Good sandy land only');
   assert.ok(M.cells[p.cell]===TREE&&!tracks.has(p.cell)&&distToLane(p.x,p.z)>3.1,'palm trunk is actual tree, off routes');
   assert.ok(T.shoreY(p.x)-p.z>1.55&&Number.isFinite(groundY(T,p.x,p.z)));
 }
 if(seed===1){
   const p={at(){return p},box(){return p},put(){return p}},tops=forest(p,M,new Set(),null,null,null);
   for(const t of L.palms){const perch=tops.get(t.cell);assert.ok(perch&&perch[1]>groundY(T,t.x,t.z)+2,'real palm crown perch');}
 }
 palms+=L.palms.length;
}
console.log('60 Good coastlines: '+palms+' seeded palms, grounded real trunks and crown perches, no cape/harbor/road overlap.');
