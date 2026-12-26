import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Pen,drawBuilding} from '../src/models.js';
import {BUILDINGS} from '../src/data.js';
import {roofOf} from '../src/view.js';
function capture(type,s,t){
 const rows=[],b={id:17,type,s,x:0,y:0,w:BUILDINGS[type].w,h:BUILDINGS[type].h,done:true,hp:100,max:100,flash:0};
 const kinds=['box','blob','drum','cone','pyr','glow','flat'];
 const p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){rows.push({k,m:m.clone(),hex:c.getHexString()});}}])));drawBuilding(p,b,t,0);return{b,rows};
}
const A=capture('mill',1,0),B=capture('mill',1,1),center=new THREE.Vector3(),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();
const panels=rows=>rows.filter(r=>{r.m.decompose(center,rotation,scale);return r.k==='box'&&Math.abs(scale.y-1.7)<1e-6;});
const a=panels(A.rows),b=panels(B.rows);assert.equal(a.length,9,'three curved vertical blades, three panels each');assert.equal(b.length,a.length);
for(let i=0;i<a.length;i++){
 const p0=new THREE.Vector3().setFromMatrixPosition(a[i].m),p1=new THREE.Vector3().setFromMatrixPosition(b[i].m);
 assert.ok(Math.abs(p0.y-2.3)<1e-6&&Math.abs(p1.y-p0.y)<1e-6,'upright constant-height sails');
 assert.ok(Math.hypot(p1.x-p0.x,p1.z-p0.z)>.12,'rotor moves around vertical axis');
 const pivot=new THREE.Vector3(A.b.w/2-.48,2.3,A.b.h/2-.06);assert.ok(Math.abs(p0.distanceTo(pivot)-p1.distanceTo(pivot))<1e-6,'vertical axle rigid rotation');
}
for(const t of [0,.4,1,2.6]){
 const {rows,b}=capture('mill',1,t);let yMax=0;
 for(const r of rows)for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
  const q=new THREE.Vector3(x,y,z).applyMatrix4(r.m);assert.ok(q.x>=-.015&&q.x<=b.w+.015&&q.z>=-.015&&q.z<=b.h+.015,`${r.k} footprint ${q.toArray()}`);yMax=Math.max(yMax,q.y);
 }
 assert.ok(yMax>3.55&&yMax<=roofOf(b)+.06,'tall exposed spindle fits picking height');assert.ok(rows.length<=120,'bounded model instances '+rows.length);
}
// Regression: the old grouped case labels accidentally rendered pike halls and archery ranges as mills.
for(const type of ['range','pikehall'])for(const side of [0,1]){
 const r0=capture(type,side,0),r1=capture(type,side,1);assert.ok(r0.rows.length>20&&r0.rows.length===r1.rows.length);
 assert.deepEqual(r0.rows.filter(r=>r.k!=='glow').map(r=>r.m.toArray()),r1.rows.filter(r=>r.k!=='glow').map(r=>r.m.toArray()),`${type} is a real training pavilion, no rotating mill parts`);
}
console.log('3×2 Evil vertical-axis mill: 9 moving upright sail panels, all geometry fits world and actual pick height; archery range and pike-hall regression fixed.');
