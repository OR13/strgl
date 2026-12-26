import assert from 'node:assert/strict';
import {makeMap,idx,distToLane,shoreDist,alpineWaterLevel,ROCK,WATER} from '../src/map.js';
import {gorgeDressing,groundY} from '../src/view.js';
let rocks=0,trees=0,large=0;
for(let seed=1;seed<=60;seed++){
 const m=makeMap(seed),d=gorgeDressing(m),T=m.terrain;assert.deepEqual(d,gorgeDressing(m));
 assert.ok(d.rocks.length>=12,'varied gorge boulders');
 assert.ok(d.rocks.filter(b=>b.w>1.7).length>=6,'large boulders both shoulders');
 for(const b of d.rocks){
   assert.ok(distToLane(b.x,b.z)>2.25+b.w*.42);
   if(b.w>1.7)assert.ok([ROCK,WATER].includes(m.cells[idx(b.x|0,b.z|0)]),'large rock off walkable terrain');
   assert.ok(Math.abs(b.y-groundY(T,b.x,b.z))<2.8,'rock rooted in actual shoulder');
   if(b.w>1.7)large++;
 }
 for(const t of d.trees){
   assert.ok(t.z>=8.6&&t.z<16&&shoreDist(t.x,t.z)>1.2&&t.y>=alpineWaterLevel(t.z)+.12&&m.cells[idx(t.x|0,t.z|0)]===ROCK);
   assert.equal(t.y,groundY(T,t.x,t.z),'trunk planted on physical ground');
   assert.ok(Math.max(Math.abs(groundY(T,t.x+.4,t.z)-groundY(T,t.x-.4,t.z)),Math.abs(groundY(T,t.x,t.z+.4)-groundY(T,t.x,t.z-.4)))<=1.55,'not on vertical cliff');
 }
 rocks+=d.rocks.length;trees+=d.trees.length;
}
console.log('60 gorges: '+rocks+' seed-specific rock features ('+large+' large boulders), '+trees+' rooted ledge trees, no steep/clipped trunks or boulders on roads.');
