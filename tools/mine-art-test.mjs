import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Sim} from '../src/sim.js';
import {W,idx,ROCK} from '../src/map.js';
import {mineButtresses,groundY,mineRelief,mineFaces,mineMineralTint,mineCragBlocksMouth} from '../src/view.js';
import {Pen,drawMine} from '../src/models.js';
const kinds=['box','crystal','pyr','cone','drum','blob','glow','flat'];
// Use the actual primitive dimensions rather than only part centres. All
// three portals live wholly in their blocked 2×2 shaft; no rail, cheek, ore
// or support overhangs the worker’s clear approach in front.
const cube=new THREE.BoxGeometry(1,1,1),pyr=new THREE.ConeGeometry(.7071,1,4);pyr.rotateY(Math.PI/4);
const shapes={box:cube,crystal:cube,flat:cube,glow:cube,pyr,blob:new THREE.IcosahedronGeometry(.5,0),cone:new THREE.ConeGeometry(.5,1,7),drum:new THREE.CylinderGeometry(.5,.5,1,8)};
const actualBounds=(kind,M)=>{const q=new THREE.Box3(),P=shapes[kind].attributes.position;for(let i=0;i<P.count;i++)q.expandByPoint(new THREE.Vector3().fromBufferAttribute(P,i).applyMatrix4(M));return q;};
for(const seed of [1,3,7,23,73,99]){
 const g=new Sim({seed,wildlife:false}),rocks=mineButtresses(g.map);
 assert.deepEqual(rocks,mineButtresses(g.map));
 assert(rocks.length<150);
 if(seed===7)assert.ok(mineCragBlocksMouth(10.47,43.44,5.11,1.46,1.30,1.0,mineFaces(g.map)),'actual previous neighboring crag obscured lower gold aperture');
 for(const side of [0,1]){
  const protectedCells=new Set([...g.layout.mineTracks[side],...g.layout.mineAprons[side]]);
  for(const k of ['mine','gemMine','stoneMine']){
   const [x,z]=g.layout[k][side],items=rocks.filter(r=>r.mine===k&&r.s===side);
   assert(items.length>=2,'actual adjacent mountain buttress');
   assert(items.filter(r=>r.w>=1.18).length>=2,'each portal has multiple large natural crags, not uniform small pebbles');
   assert(items.some(r=>r.z<z&&r.x>x&&r.x<x+2));
   const cx=x+1,cz=z+1,faces=mineFaces(g.map);
   assert(mineRelief(g.map,cx,cz,faces)>0.85,'actual terrain crown cut into shaft');
   assert(mineRelief(g.map,cx,cz+1.5,faces)===0,'front apron unchanged');
   assert(mineMineralTint(cx,cz,faces)>.90);
   assert(mineMineralTint(cx,cz+3,faces.filter(m=>m.x===cx&&m.z===cz))===0,'haul approach not overpainted');
   for(const c of protectedCells){const xx=c%W+.5,zz=(c/W|0)+.5;assert(mineRelief(g.map,xx,zz,faces)===0,'all actual haul corridor ground unchanged');}

   for(const r of items){const c=idx(r.x|0,r.z|0);
    assert.equal(g.map.cells[c],ROCK);assert(!protectedCells.has(c));assert(Math.abs(r.y-groundY(g.map.terrain,r.x,r.z)-mineRelief(g.map,r.x,r.z))<=r.h*.41);
    const rad=Math.max(r.w,r.l)*.65;for(let j=0;j<8;j++){const a=j*Math.PI/4,xx=r.x+Math.cos(a)*rad,zz=r.z+Math.sin(a)*rad,i=idx(xx|0,zz|0);assert.equal(g.map.cells[i],ROCK);assert.ok(!protectedCells.has(i),'buttress footprint cannot spill into haul/apron');}
    assert.ok(!mineCragBlocksMouth(r.x,r.z,r.y,r.w,r.l,r.h,faces),'decorative crag must not obscure a neighboring mine mouth in the actual camera');
   }
  }
  for(const m of [g.sides[side].mine,g.sides[side].gemMine,g.sides[side].stoneMine]){
   const a=[],batches=Object.fromEntries(kinds.map(k=>[k,{add(m,c){a.push({m:m.toArray(),k,c:c.getHexString(),bounds:actualBounds(k,m)})}}]));
   drawMine(new Pen(batches),m,side,0);
   assert(a.length>=20&&a.length<=43);
   assert(a.every(({m:x})=>x.every(Number.isFinite)&&x[12]>=m.x&&x[12]<=m.x+2&&x[14]>=m.y&&x[14]<=m.y+2.001&&x[13]<1.45));
   for(const {bounds:b} of a)assert.ok(b.min.x>=m.x-.005&&b.max.x<=m.x+2.005&&b.min.z>=m.y-.005&&b.max.z<=m.y+2.005&&b.max.y<1.58,'actual mineral/rail/shaft geometry within existing footprint');
   const throat=a.find(o=>o.k==='blob'&&o.c==='151318');assert.ok(throat&&throat.bounds.max.y>1.10&&throat.bounds.max.x-throat.bounds.min.x>.88,'substantial adult-readable dark aperture');
   const posts=a.filter(o=>o.k==='box'&&Math.abs(o.m[13]-.51)<.002&&o.c===(side?'51383a':'886443'));assert.equal(posts.length,2);assert.ok(posts.every(o=>o.bounds.max.y>1.0&&Math.abs(o.m[12]-(m.x+1))>.4));
   const rails=a.filter(o=>o.k==='box'&&Math.abs(o.m[13]-.045)<.002);assert.equal(rails.length,2);assert.ok(rails.every(o=>o.bounds.min.z>=m.y+1.8&&o.bounds.max.z<=m.y+2.005));
   if(m.kind==='gem')assert.equal(a.filter(o=>o.k==='crystal').length,4);
   else assert.equal(a.filter(o=>o.k==='crystal').length,0);
   assert.equal(a.filter(o=>o.c==='e3b44b').length,m.kind==='gold'?4:0,'ore-specific gold only');
  }
 }
 console.log(seed,rocks.length,'buttresses');
}
