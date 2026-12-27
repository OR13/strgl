// Every finished Evil model has its own dark civic material and bounded
// ornamental iron/bone details, not a gameplay actor or a blocked doorway.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Sim} from '../src/sim.js';
import {BUILDINGS} from '../src/data.js';
import {Pen,buildingArt,drawBuilding} from '../src/models.js';
const kinds=['box','blob','drum','cone','pyr','glow','flat','crystal'];
const roofColors=new Set(['393238','443a36','34343a','524235','47392f','59483a','2e2c32','383138','3c352f']);
const capped=new Set(['keep','farm','barracks','pikehall','range','temple','academy','stable','forge','armory','guild','tavern','musichall','bakery','market','fishery','dock','shipyard','navy']);
const redCover=new Set(['994136','85333a','a24a37','752e30','873932','763b3a','ac493d','a0393d','b14c38','794033','583335','8d4237']);
const motifs=new Set(['6a6465','332b30','c7b79a']);
function draw(b,seed){
 const a=[],pen=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){a.push({k,m:m.clone(),c:c.getHexString()})}}])));
 drawBuilding(pen,b,1,0,buildingArt(b,seed));return a;
}
let models=0,maxParts=0,ornaments=0;
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false});
 for(const type of [...Object.keys(BUILDINGS),'home','wall']){
   const s=1,b=type==='home'?{id:5,s,w:2,h:1,type,x:10,y:10,done:true,hp:100,max:100,look:seed*73,flash:0}:type==='wall'?{id:5,s,w:1,h:1,type,x:10,y:10,done:true,hp:100,max:100,wallLinks:7,flash:0}:g.finished(s,type)||g.place(s,type,0,true);
   assert.ok(b&&b.done,type);const prior=JSON.stringify(b),a=draw(b,seed),again=draw(b,seed);
   assert.deepEqual(a.map(o=>[o.k,o.c,o.m.toArray()]),again.map(o=>[o.k,o.c,o.m.toArray()]),'seeded static artwork');
   assert.equal(JSON.stringify(b),prior,'artist does not mutate simulated state');
   assert.ok(a.length<=150&&a.every(o=>o.m.toArray().every(Number.isFinite)),type+' bounded geometry');
   if(capped.has(type))assert.ok(a.some(o=>roofColors.has(o.c)&&['cone','blob','drum'].includes(o.k)),type+' dark coherent rounded roof material');
   // Every complete public structure except the palisade carries the
   // new faction colors on a genuine visible surface. The three priority
   // models must have a red roof/work canopy with substantial dimensions,
   // not merely a tiny painted flag or trim hidden below the eave.
   if(type!=='wall')assert.ok(a.some(o=>redCover.has(o.c)),type+' visible faction-red material');
   if(['home','forge','range'].includes(type)){
     const surfaces=a.filter(o=>redCover.has(o.c)&&['cone','blob','drum','box'].includes(o.k));
     assert.ok(surfaces.some(o=>{
       const scale=new THREE.Vector3(),pos=new THREE.Vector3(),q=new THREE.Quaternion();o.m.decompose(pos,q,scale);
       return pos.y>.8&&scale.x>.6&&scale.z>.5;
     }),type+' actual large red roof or canopy');
   }
   const details=a.filter(o=>motifs.has(o.c));if(type!=='wall')assert.ok(details.length>=1,type+' real bone or ironwork detail');
   for(const o of details)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
      const q=new THREE.Vector3(i,j,k).applyMatrix4(o.m);assert.ok(q.x>=b.x-.025&&q.x<=b.x+b.w+.025&&q.z>=b.y-.025&&q.z<=b.y+b.h+.025,type+' decorative fitting leaves footprint');
   }
   if(!['home','wall'].includes(type)){const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0),type+' actual access remains open');}
   models++;maxParts=Math.max(maxParts,a.length);ornaments+=details.length;
 }
}
assert.equal(models,156);assert.ok(ornaments>500);
console.log({models,maxParts,ornaments});
