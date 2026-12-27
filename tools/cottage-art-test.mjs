import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Pen,drawBuilding,homeDimensions,homeVent,homeRoofHeight} from '../src/models.js';
import {Sim,TOWN_LOTS} from '../src/sim.js';
import {idx} from '../src/map.js';
function inspect(b){
 const parts=[],batches=Object.fromEntries(['box','cone','pyr','blob','drum','glow'].map(k=>[k,{add(m,c){parts.push({k,m:m.clone(),c:c.getHexString()});}}]));
 drawBuilding(new Pen(batches),b,0,0);
 const D=homeDimensions(b),cx=b.x+b.w/2,cz=b.y+b.h/2,front=parts.find(({k,m})=>{
   if(k!=='box')return false;const p=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3();m.decompose(p,q,scale);
   return Math.abs(scale.x-D.doorWidth)<1e-5&&Math.abs(scale.y-D.doorHeight)<1e-5&&Math.abs(p.x-cx)<1e-5&&p.z>cz&&p.z<cz+b.h/2;
 });assert(front,'adult opening centred on its actual south entrance');
 // At normal gameplay camera the rear wall may dominate the silhouette.
 // A real glowing window faces that side, framed below the eave, on either lot.
 assert(parts.some(o=>o.k==='glow'&&o.m.elements[14]<cz-b.h*.25&&o.m.elements[13]>.55&&o.m.elements[13]<D.eave),'rear wall is inhabited');
 assert(D.eave>.10+D.doorHeight+.06,'entry below the actual eave and roof');
 const roof=parts.filter(({m})=>m.elements[13]>D.eave+.12).map(({k,m})=>[k,...m.elements.map(n=>Math.round(n*1000))]);
 const goodLeaves=new Set(['3b602f','568039','82a44b']),evilLeaves=new Set(['5e573b','77734c','8e8154']);
 const leaves=parts.filter(o=>o.k==='blob'&&(b.s?evilLeaves:goodLeaves).has(o.c));
 assert(parts.length<=80,'bounded model even at maximum seeded detail');
 if(!b.s){
   assert(leaves.length>=13&&leaves.length<=17,'ivy climbs every Good cottage and rests on eaves');
   assert(leaves.some(o=>o.m.elements[13]>D.eave),'roof ivy visible from elevated camera');
   assert(leaves.some(o=>o.m.elements[13]<.3),'ivy grows from low wall');
   const slopes=parts.filter(o=>{
     if(o.k!=='box'||o.m.elements[13]<=D.eave+.12)return false;
     const q=new THREE.Quaternion(),sc=new THREE.Vector3(),p=new THREE.Vector3(),e=new THREE.Euler();
     o.m.decompose(p,q,sc);e.setFromQuaternion(q);return Math.abs(sc.y-.052)<1e-5&&(D.longX?Math.abs(e.x):Math.abs(e.z))>.35;
   });
   assert.equal(slopes.length,2,'real opposing shingle roof planes rather than horizontal steps');
   assert(parts.some(o=>o.c==='7d818f'&&o.m.elements[13]<.08),'low fitted stone collar');
 }else{
   assert(leaves.length<=10,'occasional blighted ivy, not a green blanket');
   const dome=parts.filter(o=>{
     if(o.k!=='blob'||o.m.elements[13]<=D.eave)return false;
     const sc=new THREE.Vector3(),p=new THREE.Vector3(),q=new THREE.Quaternion();
     o.m.decompose(p,q,sc);return sc.x>=D.width*.46&&sc.z>=D.depth*.46&&sc.y>D.rise*.95;
   });
   assert.equal(dome.length,2,'rounded leather canopy and a second overlapping hip, not a tall narrow cone');
   const windows=parts.filter(o=>o.k==='glow'&&o.c==='ed9244');
   assert.equal(windows.length,D.longX?1:2,'inhabited wall windows remain visible without obscuring the entry');
   assert(windows.every(o=>o.m.elements[13]<D.eave&&o.m.elements[13]>.45));
 }
 for(const o of leaves){const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();o.m.decompose(p,q,s);
   assert(p.y>D.eave||Math.abs(p.x-cx)-s.x*.5>=D.doorWidth*.5-.025||p.z<cz+b.h*.25,'ivy stays off adult entry');
 }
 const [vx,vy,vz]=homeVent(b);assert.ok(Math.abs(vx)<b.w/2&&Math.abs(vz)<b.h/2&&vy<=homeRoofHeight(b)+.05);
 return JSON.stringify(roof);
}
for(const s of [0,1])for(const [w,h] of [[2,1],[1,2]]){
 const shapes=new Set(),heights=new Set(),ridgeOffsets=new Set();
 for(let i=0;i<64;i++){const look=i*73;
   const b={id:1,s,w,h,type:'home',x:10,y:10,done:true,hp:100,max:100,look,flash:0};
   shapes.add(inspect(b));heights.add(homeDimensions(b).ridge);ridgeOffsets.add(homeDimensions(b).shift);
 }
 assert.ok(shapes.size>=16,'geometry variation, not just palette');assert.equal(heights.size,4);assert.ok(ridgeOffsets.size>=4);
}
for(const seed of [1,2,3,4,5,6,7,8]){
 const g=new Sim({seed,startingHeroes:false});for(const s of [0,1]){
   for(const t of TOWN_LOTS)g.place(s,t,0,true);g.sides[s].gold=g.sides[s].wood=1e4;
   const b=g.buildHome(s);assert.ok(b);Object.assign(b,{done:true,hp:b.max});
   const d=g.door(b);assert.equal(d.x,b.x+b.w/2);assert.equal(d.y,b.y+b.h+.5);assert.ok(Number.isFinite(g.streetSteps(idx(d.x|0,d.y|0))));inspect(b);
 }
}
console.log('256 geometry signatures, four distinct roof heights per faction/orientation, centred adult openings, 16 real streetfront lots.');
