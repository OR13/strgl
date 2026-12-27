import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Sim} from '../src/sim.js';
import {idx} from '../src/map.js';
import {Pen,buildingArt,drawBuilding,forgeVent,goodBuildingVent} from '../src/models.js';
import {buildingSupportY} from '../src/ground.js';
import {roofOf,groundY} from '../src/view.js';
const kinds=['box','blob','drum','cone','pyr','glow','flat','crystal'];
const draw=(b,art,base,t=1,night=.8)=>{const records=[],p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){records.push({k,c:c.getHexString(),m:m.clone()});}}])));drawBuilding(p,b,t,night,art,base);return records;};
const bounds=o=>{const lo=new THREE.Vector3(Infinity,Infinity,Infinity),hi=new THREE.Vector3(-Infinity,-Infinity,-Infinity);for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){const p=new THREE.Vector3(i,j,k).applyMatrix4(o.m);lo.min(p);hi.max(p);}return {lo,hi};};
const seen=[new Set(),new Set()],max=[0,0];
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false});
 for(const s of [0,1]){
   const b=g.place(s,'forge',0,true),cx=b.x+b.w*.5,cz=b.y+b.h*.5,d=g.door(b),i=idx(d.x|0,d.y|0),snapshot=JSON.stringify(b);
   assert(b.done&&b.w===2&&b.h===2);assert.equal(d.x,cx);assert(g.open(d.x|0,d.y|0));assert.equal(g.regionAt(d.x,d.y),g.mainRegion);
   const branch=g.streetBranch(i);assert(branch!==null,'actual forecourt street can be extended to real forge door');g.planStreet(b);assert(g.street[i]||g.streetPlan[i]);
   for(const slope of [null,(_T,x,z)=>.17+.05*(x-cx)+.04*(z-cz)]){
     const sample=slope||groundY,base=slope?buildingSupportY(g,b,slope):0,art=buildingArt(b,seed,(x,z)=>sample(g.map.terrain,x,z),base);
     seen[s].add(art.variant);const parts=draw(b,art,base);max[s]=Math.max(max[s],parts.length);
     assert(parts.length<=128&&parts.every(p=>p.m.toArray().every(Number.isFinite)),'bounded forge within existing detailed-model budget');
     assert.deepEqual(parts.map(p=>[p.k,p.c,p.m.toArray()]),draw(b,art,base).map(p=>[p.k,p.c,p.m.toArray()]));assert.equal(JSON.stringify(b),snapshot);
     for(const o of parts){
       const {lo,hi}=bounds(o);assert(lo.x>=b.x-.025&&hi.x<=b.x+b.w+.025&&lo.z>=b.y-.025&&hi.z<=b.y+b.h+.025,'model remains inside actual lot');
       assert(hi.y<=base+roofOf(b)+.025,'chimney and roof remain pickable without increasing height bound');
       if(o.k!=='glow'&&o.k!=='flat')assert(!(lo.x<cx+.26&&hi.x>cx-.26&&lo.z<cz+.98&&hi.z>cz+.19&&lo.y<base+1.20&&hi.y>base+.17),'actual adult-height south aisle obstructed '+o.k+' '+o.c);
     }
     for(const o of art.parts)assert(o.y+o.h/2>o.bed&&o.y-o.h/2<=o.bed+.025,'real footing contacts terrain');
     const [vx,vy,vz,size]=forgeVent(b);assert(size<.2);if(!s)assert.deepEqual(goodBuildingVent(b,art),[vx,vy,vz,size]);
     assert(parts.some(o=>{const p=new THREE.Vector3().setFromMatrixPosition(o.m),{hi}=bounds(o);return Math.abs(p.x-cx-vx)<.075&&Math.abs(p.z-cz-vz)<.075&&Math.abs(hi.y-base-vy)<.055;}),'real smoke exits actual chimney cap');
     assert(parts.some(o=>o.k==='glow'&&o.c==='ff842c'&&new THREE.Vector3().setFromMatrixPosition(o.m).x<cx-.3),'visible warm recessed hearth');
     assert(parts.some(o=>o.k==='drum'&&o.c===(s?'56675b':'6b8d96')),'distinct real water quench tub');
     assert(parts.some(o=>o.k==='pyr'&&new THREE.Vector3().setFromMatrixPosition(o.m).x>cx+.65),'real anvil horn on east-side stump');
     assert(parts.some(o=>o.c===(s?'994136':'2a63b8')||o.c===(s?'85333a':'2a63b8')||o.c===(s?'a24a37':'2a63b8'))||!s,'Evil red roof body, not tiny trim');
     const later=draw(b,art,base,1.33);assert.equal(later.length,parts.length);assert(later.some((o,j)=>o.k==='cone'&&o.m.elements.some((v,k)=>v!==parts[j].m.elements[k])),'shaped animated flame, no new meshes');
   }
 }
}
assert(seen.every(v=>v.size===3));console.log('forge art', {models:24,variants:seen.map(v=>[...v]),maxParts:max,doorClear:true,roofPickBound:true,workingVent:true,flame:true});
