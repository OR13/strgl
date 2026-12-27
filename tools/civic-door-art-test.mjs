import assert from'node:assert/strict';
import * as THREE from'../vendor/three.module.js';
import{Sim}from'../src/sim.js';
import{Pen,buildingArt,drawBuilding,drawCivicDoor}from'../src/models.js';
import{groundY}from'../src/view.js';
const kinds=['box','blob','drum','cone','pyr','glow','flat','crystal'];
function capture(fn){const a=[],p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){a.push({k,m:m.clone(),c:c.getHexString()})}}])));fn(p);return a;}
const size=o=>new THREE.Vector3().setFromMatrixScale(o.m),pos=o=>new THREE.Vector3().setFromMatrixPosition(o.m);
for(const s of[0,1])for(const [dz,w,h,bottom] of [[.25,.46,1,0],[.85,.60,1.1,0],[.17,.46,.91,.31]]){
 const parts=capture(p=>{p.at(0,0,0);drawCivicDoor(p,s,0,dz,w,h,1,bottom,false);});
 const black=parts.filter(o=>o.c==='1a141a');assert.equal(black.length,1);assert.equal(size(black[0]).x,w);assert(Math.abs(size(black[0]).y-h)<1e-9);
 const frame=parts.filter(o=>Math.abs(size(o).y-(h+.025))<1e-7);assert.equal(frame.length,2);assert(frame.every(o=>Math.abs(pos(o).x)>w*.5));
 const leaf=parts.find(o=>o.c===(s?'56352f':'5e422e'));assert(leaf&&size(leaf).x<=w*.34&&Math.abs(pos(leaf).x)>=w*.25,'one leaf leaves most of dark aperture visible');
 assert(parts.every(o=>pos(o).z+size(o).z/2<=1.025));assert(parts.length<=13);
 assert(parts.some(o=>Math.abs(size(o).y-.075)<1e-7&&Math.abs(pos(o).y-bottom-.035)<1e-7),'low threshold rooted at entry base');
}
let tested=0,max=0;
for(const seed of[1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false}),types=['keep','barracks','temple','stable','mill','armory','guild','academy','tavern','musichall','forestry','lodge','bakery','fishery'];
 for(const s of[0,1])for(const type of types){
  const b=g.finished(s,type)||g.place(s,type,0,true),before=JSON.stringify(b),art=buildingArt(b,seed,(x,z)=>groundY(g.map.terrain,x,z));
  const a=capture(p=>drawBuilding(p,b,1,0,art)),again=capture(p=>drawBuilding(p,b,1,0,art));
  assert.deepEqual(a.map(o=>[o.c,o.m.toArray()]),again.map(o=>[o.c,o.m.toArray()]));assert.equal(JSON.stringify(b),before);
  const actual=g.door(b);assert(g.open(actual.x|0,actual.y|0),'actual access unchanged '+type);
  assert(a.length<=170);max=Math.max(max,a.length);
  const d=a.filter(o=>o.c==='1a141a');if(type!=='keep'&&!(type==='temple'&&s)){
   assert(d.length>0,type+' visible actual dark opening');
   assert(d.some(o=>Math.abs(pos(o).x-actual.x)<=.85&&pos(o).z>b.y+b.h*.5&&size(o).y>=(type==='forestry'?.76:.90)),type+' south entrance near actual accessible approach');
  }
  tested++;
 }
}
console.log({tested,max,helperFixtures:6});
