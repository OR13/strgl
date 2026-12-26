import assert from 'node:assert/strict';
import {makeMap,H,ALPINE_SOURCE,riverX,bankHalf,alpineWaterLevel,shoreDist} from '../src/map.js';
import {alpineIcebergs,icebergPalette,icebergPoison,waterPoison,alpineShelfGeometry,iceShelfCovered,iceShelfFront} from '../src/view.js';
const blue=['#639eb9','#91c2d6','#bdd9e6','#e4edf1','#7aa9c4'];
const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
let cleanBergs=0,tintedBergs=0,nearCalving=0;
const geo=alpineShelfGeometry(),p=geo.attributes.position,ice=geo.attributes.aIce,front=[];
assert.ok(p.count<10000&&geo.index.count<60000,'one bounded decorative mesh');
let cap=0,face=0,submerged=0;
for(let i=0;i<p.count;i++){
 const x=p.getX(i),z=p.getZ(i),y=p.getY(i),h=alpineWaterLevel(z)-.30;
 const u=(x-riverX(z))/bankHalf(z);assert.ok(Math.abs(u)<=1+1e-5,'shelf follows actual lake banks');
 if(ice.getY(i)===0){
  assert.ok(y>h+.13&&y<h+.24,'solid ice top above water');assert.ok(z<=iceShelfFront(u)+1e-4);
  if(Math.abs(ice.getX(i))<1e-5)front.push(z);
  cap++;
 }else if(ice.getY(i)===1){assert.ok(y>h+.15&&y<h+.21);face++;}
 else{assert.ok(y<h-.23);submerged++;}
}
assert.equal(front.length,85);assert.ok(Math.max(...front)-Math.min(...front)>5,'irregular calving front, not straight line');
assert.ok(cap>8000&&face===85&&submerged===85);assert.ok(Math.max(...front)<-4,'shelf never reaches outlet');
for(let u=-.99;u<1;u+=.03)for(const z of [ALPINE_SOURCE,-150,-80,-30,-17]){
 assert.ok(iceShelfCovered(riverX(z)+bankHalf(z)*u,z),'full-width rear lake is frozen');
}
geo.dispose();
for(const seed of [1,3,7,12,19,23,31,41,47,73,99,127]){
 const map=makeMap(seed),T=map.terrain,cells=map.cells.slice();let z=H-12;
 for(let k=0;k<40&&z<H+20;k++){if(z>T.shoreY(riverX(z))-.5)break;z+=.5;}
 const mouth=[riverX(z),z,bankHalf(z)];
 // The user explicitly kept the broad old Good/Evil split (rather than
 // narrowing the green part): verify both halves in the high lake.
 for(const y of [-230,-80,-35,-16,-5]){
   assert.ok(waterPoison(riverX(y)-bankHalf(y)*.7,y,0,mouth)<.01);
   assert.ok(waterPoison(riverX(y)+bankHalf(y)*.7,y,0,mouth)>.99);
 }
 const bergs=alpineIcebergs(map);assert.deepEqual(bergs,alpineIcebergs(map));assert.deepEqual(map.cells,cells);
 assert.ok(bergs.length>=12&&bergs.length<=17);
 let blueCount=0,tintCount=0,calved=0;
 for(const b of bergs){
  assert.equal(b.poison,icebergPoison(b.x,b.z,b.rad,mouth));
  assert.deepEqual(b.palette,icebergPalette(b.poison));
  assert.ok(rgb(b.palette[3]).every(v=>v>=200),'ice crest remains pale, not neon');
  if(b.poison===0){assert.deepEqual(b.palette,blue);blueCount++;cleanBergs++;}
  if(b.poison>.15){const deep=rgb(b.palette[0]),old=rgb(blue[0]);assert.ok(deep[1]-deep[2]>old[1]-old[2]&&deep[1]<180,'submerged ice reflects local olive water');tintCount++;tintedBergs++;}
  const distance=b.z-iceShelfFront((b.x-riverX(b.z))/bankHalf(b.z));if(distance<6){calved++;nearCalving++;}
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,x=b.x+Math.cos(a)*b.rad,z=b.z+Math.sin(a)*b.rad;
    assert.ok(!iceShelfCovered(x,z,.32)&&shoreDist(x,z)<-1.09,'detached floating piece remains in open water');
  }
 }
 assert.ok(blueCount>=2&&tintCount>=4,'both genuine water halves tint their own ice');
 assert.ok(calved>=2,'detached bergs near the fractured shelf');
}
assert.ok(cleanBergs>30&&tintedBergs>60&&nearCalving>=24);
console.log({seeds:12,shelfVertices:p.count,cap,face,submerged,cleanBergs,tintedBergs,nearCalving});
