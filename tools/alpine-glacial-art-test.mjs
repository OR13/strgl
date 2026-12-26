import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeMap,W,H,ROCK,idx,shoreDist,distToLane,alpineWaterLevel,riverX,bankHalf} from '../src/map.js';
import {groundY} from '../src/ground.js';
import {mountainRGB,alpineRockRGB,upperAlpineBoulders,alpineIcebergs,terrainGrade,terrainAspect} from '../src/view.js';
const digest=m=>createHash('sha256').update(m.cells).update(m.bridge).update(m.ruin).update(JSON.stringify(m.layout)).digest('hex');
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
let rockTotal=0,iceTotal=0,snowTotal=0,glazeTotal=0;
for(const seed of [1,3,7,12,19,23,31,41,47,73,99,127]){
 const m=makeMap(seed),T=m.terrain,before=digest(m),rocks=upperAlpineBoulders(m),bergs=alpineIcebergs(m);
 assert.deepEqual(rocks,upperAlpineBoulders(m));assert.deepEqual(bergs,alpineIcebergs(m));assert.equal(digest(m),before);
 assert.ok(rocks.length>=70&&rocks.length<=180&&bergs.length>=12&&bergs.length<=17);
 assert.ok(bergs.filter(b=>b.z>-14).length>=7,'berg visible near high lake');
 const kinds=new Set(bergs.map(b=>b.kind));assert.equal(kinds.size,3);
 for(const b of rocks){
   assert.ok(b.z>=-7.2&&b.z<=12&&shoreDist(b.x,b.z)>1.55&&distToLane(b.x,b.z)>3&&T.mountain(b.x,b.z)>=5.4);
   if(b.x>=0&&b.x<W&&b.z>=0&&b.z<H)assert.equal(m.cells[idx(b.x|0,b.z|0)],ROCK);
   assert.equal(b.ground,groundY(T,b.x,b.z));assert.ok(b.y<b.ground&&b.y+b.h>b.ground);
   const rad=Math.max(b.w,b.l)*.49;
   for(let j=0;j<8;j++){let a=j*Math.PI/4,x=b.x+Math.cos(a)*rad,z=b.z+Math.sin(a)*rad;
     assert.ok(shoreDist(x,z)>1.55&&T.mountain(x,z)>=5.35,'rock footprint on mineral bank');
     if(x>=0&&x<W&&z>=0&&z<H)assert.equal(m.cells[idx(x|0,z|0)],ROCK);
   }
 }
 for(const b of bergs){
   assert.ok(b.z+b.rad<=5.9&&b.z-b.rad>=-28);
   assert.equal(b.y,alpineWaterLevel(b.z)-.30);
   for(let i=0;i<8;i++){const a=i*Math.PI/4,x=b.x+Math.cos(a)*b.rad,z=b.z+Math.sin(a)*b.rad;
     assert.ok(shoreDist(x,z)<-1.09&&groundY(T,x,z)<b.y-.37,'floating footprint has actual water');
     assert.equal(alpineWaterLevel(z),alpineWaterLevel(b.z),'flat high lake, not waterfall');
   }
 }
 let snow=0,glaze=0;
 for(let z=-7;z<=16;z+=.7)for(let x=1;x<W-1;x+=1.6){
   const h=T.mountain(x,z);if(h<.1)continue;
   const grade=terrainGrade(T,x,z),aspect=terrainAspect(T,x,z),abs=groundY(T,x,z),evil=x>W/2;
   const old=mountainRGB(h,x,z,seed,0,grade,evil,aspect),now=alpineRockRGB(h,x,z,seed,0,grade,evil,aspect,abs);
   assert.ok(now.every(v=>Number.isInteger(v)&&v>=0&&v<=255));
   if(z>=16)assert.deepEqual(now,old);
   if(h>7.5&&lum(now)>lum(old)+10&&now[2]>now[0]+4)snow++;
   if(z<6.6&&Math.abs(shoreDist(x,z))<2.55&&abs-(alpineWaterLevel(z)-.30)<2.25&&now[2]>old[2]+7)glaze++;
 }
 assert.ok(snow>50&&glaze>0,'actual elevated snow and lake-edge glaze '+seed+':'+snow+'/'+glaze);
 // Lower terrain is exactly the existing mountain material.
 for(const z of [16,22,40,70])assert.deepEqual(alpineRockRGB(13,4,z,seed,.2,1.2,false,.6,13),mountainRGB(13,4,z,seed,.2,1.2,false,.6));
 rockTotal+=rocks.length;iceTotal+=bergs.length;snowTotal+=snow;glazeTotal+=glaze;
 console.log(seed,{rocks:rocks.length,bergs:bergs.length,snow,glaze});
}
console.log({rockTotal,iceTotal,snowTotal,glazeTotal});
// Forestry rebuilds reuse only the immutable algebraic placement plan; a
// new match/map always receives its own newly seeded upper alpine plan.
const {View}=await import('../src/view.js'),{Sim}=await import('../src/sim.js');
const p={at(){return p},span(){return p},bend(){return p},flat(){return p},box(){return p},glow(){return p},put(){return p}};
const v={sim:new Sim({seed:7,wildlife:false}),fpen:p,fixed:{}};
View.prototype.plant.call(v);const plan=v.alpineArtPlan;assert.ok(plan.rocks.length&&plan.bergs.length);
View.prototype.plant.call(v);assert.equal(v.alpineArtPlan,plan);
v.sim=new Sim({seed:23,wildlife:false});View.prototype.plant.call(v);assert.notEqual(v.alpineArtPlan,plan);
console.log('Alpine plan cache reused on same map and replaced on next match');
