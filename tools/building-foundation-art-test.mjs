import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Sim} from '../src/sim.js';
import{TRADES}from '../src/data.js';
import{buildingArt,drawBuilding,drawBuildingFooting,EARTHEN_BUILDINGS,Pen}from '../src/models.js';
import{groundY,roofOf}from '../src/view.js';
import{buildingSupportY}from '../src/ground.js';
const kinds=['box','blob','drum','cone','pyr','glow','flat','crystal'];
function capture(fn){const parts=[];const p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){parts.push({k,m:m.clone(),c:c.getHexString()});}}])));fn(p);return parts;}
const seen=new Map();
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false});
 for(const s of [0,1])for(const type of EARTHEN_BUILDINGS){
  const b=g.finished(s,type)||g.place(s,type,0,true),snapshot=JSON.stringify(b);
  assert(b&&b.done);
  const sample=(x,z)=>groundY(g.map.terrain,x,z),art=buildingArt(b,seed,sample);
  assert.deepEqual(art,buildingArt(b,seed,sample));assert.equal(JSON.stringify(b),snapshot);
  const tag=s+':'+type,variants=seen.get(tag)||new Set();variants.add(art.variant);seen.set(tag,variants);
  assert(art.parts.length>=6&&art.parts.length<=24);
  for(const o of art.parts){
   assert.equal(o.bed,sample(o.x,o.z));assert(o.y+o.h/2>o.bed&&o.y-o.h/2<=o.bed+.025,'not hovering');
  }
  const f=capture(p=>drawBuildingFooting(p,art));
  for(const o of f){
    for(const i of [-.5,.5])for(const j of [-.5,.5]){
      const q=new THREE.Vector3(i,0,j).applyMatrix4(o.m);
      assert(q.x>=b.x-.025&&q.x<=b.x+b.w+.025&&q.z>=b.y-.025&&q.z<=b.y+b.h+.025,tag+' foundation stays in plot '+q.toArray());
    }
  }
  const first=capture(p=>drawBuilding(p,b,1,0,art)),again=capture(p=>drawBuilding(p,b,1,0,art));
  assert.deepEqual(first.map(r=>[r.c,r.m.toArray()]),again.map(r=>[r.c,r.m.toArray()]));
  assert(first.length<=170&&first.every(o=>o.m.toArray().every(Number.isFinite)));
  if(!s&&['barracks','stable','forge'].includes(type)){
   const r=new THREE.Vector3(),pos=new THREE.Vector3(),q=new THREE.Quaternion(),e=new THREE.Euler();
   const sloped=first.filter(o=>{
    if(o.k!=='box')return false;
    o.m.decompose(pos,q,r);e.setFromQuaternion(q);
    return pos.y>1&&Math.abs(e.x)>.35&&Math.abs(e.z)<.1&&r.y<.12;
   });
   const tiles=sloped.filter(o=>{o.m.decompose(pos,q,r);return r.y<.035&&r.x<=.60;});
   assert(tiles.length>=(type==='forge'?18:30),'small staggered roof repairs on actual pitched faces');
   assert(sloped.length<=38,'bounded roof detail');
   assert(tiles.some((o,i)=>i&&o.c!==tiles[0].c),'subtle deterministic slate shade variation');
  }
  if(['temple','stable','forge','armory','range','pikehall','lodge','guild','academy','bakery','market','orchard','fishery','musichall'].includes(type)){
   const partScale=new THREE.Vector3(),center=new THREE.Vector3(),rot=new THREE.Quaternion();
   // Entire new silhouette and footing share the existing footprint; not
   // even decorative parts protrude into neighboring routes or future lots.
   for(const o of first)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
    const q=new THREE.Vector3(i,j,k).applyMatrix4(o.m);
    assert(q.x>=b.x-.025&&q.x<=b.x+b.w+.025&&q.z>=b.y-.025&&q.z<=b.y+b.h+.025,tag+' model outside plot '+q.toArray()+' '+o.k+' '+o.c+' '+o.m.toArray()+' '+JSON.stringify([b.x,b.y,b.w,b.h]));
   }
   if(type==='range'||type==='pikehall'){
    // An adult-height clear central approach is not blocked by a target or rail.
    for(const o of first){
     if(o.k==='glow'||o.k==='flat')continue;
     const a=new THREE.Vector3(Infinity,Infinity,Infinity),z=new THREE.Vector3(-Infinity,-Infinity,-Infinity);
     for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
      const q=new THREE.Vector3(i,j,k).applyMatrix4(o.m);a.min(q);z.max(q);
     }
     const cx=b.x+b.w*.5,cz=b.y+b.h*.5;
     assert(!(a.x<cx+.20&&z.x>cx-.20&&a.z<b.y+b.h-.08&&z.z>cz+.31&&a.y<1.01&&z.y>.17),tag+' blocked entrance '+o.k+' '+o.c);
    }
   }
   if(type==='range'){
    const ground=(_T,x,z)=>.16+.06*(x-(b.x+b.w*.5))+.03*(z-(b.y+b.h*.5)),base=buildingSupportY(g,b,ground),
      anchored=buildingArt(b,seed,(x,z)=>ground(null,x,z),base);
    const idle=capture(p=>drawBuilding(p,{...b,bench:false},1,0,anchored,base));
    const stocked=capture(p=>drawBuilding(p,{...b,bench:true,stave:true,rack:2},1,0,anchored,base));
    assert(stocked.length>idle.length&&stocked.length<=125,'existing fletcher workshop stock remains visible within budget');
    const targetColors=s?['614537','b94d39','d0b38b','713329']:['957345','537da8','e5d3ad','b04f3c'];
    for(const c of targetColors)assert.equal(idle.filter(o=>o.c===c).length,2,'two visibly layered target butts');
    for(const o of idle.filter(o=>targetColors.includes(o.c))){
      const mat=o.m.elements;assert(Math.abs(mat[5])>.006&&Math.abs(mat[6])>.02,'target face tilts up from actual grounded stand');
    }
    // The support model is now a side workshop, not a full-width
    // merchant canopy. Both independently supported target faces sit at
    // the rear of an uncovered shooting court, facing real south access.
    const cx=b.x+b.w*.5,cz=b.y+b.h*.5;
    for(const stream of [idle,stocked]){
      const target=stream.filter(o=>o.c===(s?'614537':'957345'));
      assert.equal(target.length,2);
      for(const o of target){
        const pos=new THREE.Vector3().setFromMatrixPosition(o.m);
        assert(pos.z<cz-.1&&pos.y>base+.5,'targets sit behind shooting lane');
      }
      for(const o of stream){
        const bounds=new THREE.Box3();
        for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5])bounds.expandByPoint(new THREE.Vector3(i,j,k).applyMatrix4(o.m));
        assert(!(bounds.max.x>cx-.24&&bounds.min.x<cx+1.05&&bounds.max.z>cz-.06&&bounds.min.z<cz+.78&&bounds.max.y>base+1.05),'no canopy covering open firing court');
      }
    }
    for(const stream of [idle,stocked])for(const o of stream)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
      const q=new THREE.Vector3(i,j,k).applyMatrix4(o.m);
      assert(q.x>=b.x-.025&&q.x<=b.x+b.w+.025&&q.z>=b.y-.025&&q.z<=b.y+b.h+.025,tag+' raised or stocked art outside plot');
      assert(q.y<=base+roofOf(b)+.025,tag+' highest part remains pickable');
    }
   }
   if(['guild','academy','bakery'].includes(type)){
    // The shared terrain base is applied identically to the body and
    // sampled foundation; the actual roof bounds agree with picking.
    const hillside=(_T,x,z)=>.16+.08*(x-(b.x+b.w*.5))+.04*(z-(b.y+b.h*.5)),
      base=buildingSupportY(g,b,hillside),slopedArt=buildingArt(b,seed,(x,z)=>hillside(null,x,z),base);
    assert(Math.abs(base-.16)<1e-9);
    const grown={...b,...(type==='bakery'?{stock:3,dough:1}:{})};
    const raised=capture(p=>drawBuilding(p,grown,1,0,slopedArt,base));
    assert(raised.length<=170);
    for(const o of raised)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
      const q=new THREE.Vector3(i,j,k).applyMatrix4(o.m);
      assert(q.x>=b.x-.025&&q.x<=b.x+b.w+.025&&q.z>=b.y-.025&&q.z<=b.y+b.h+.025,tag+' stock or raised art outside plot');
      assert(q.y<=base+roofOf(b)+.025,tag+' roof higher than pick bounds: '+q.y);
    }
    for(const o of slopedArt.parts){assert(o.y+o.h*.5>o.bed&&o.y-o.h*.5<o.bed+.025,'footing terrain contact');}
   }
   if(['market','orchard','fishery'].includes(type)){
    const slope=(_T,x,z)=>.13+.08*(x-(b.x+b.w*.5))+.04*(z-(b.y+b.h*.5)),
      base=buildingSupportY(g,b,slope),groundArt=buildingArt(b,seed,(x,z)=>slope(null,x,z),base);
    const states=type==='market'?[{stall:null},...Object.keys(TRADES).map(stall=>({stall}))]:type==='orchard'?[{grow:0},{grow:1}]:[{landed:0},{landed:4}];
    const streams=states.map(st=>capture(p=>drawBuilding(p,{...b,...st},1,0,groundArt,base)));
    for(const stream of streams)for(const o of stream)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
      const q=new THREE.Vector3(i,j,k).applyMatrix4(o.m);
      assert(q.x>=b.x-.025&&q.x<=b.x+b.w+.025&&q.z>=b.y-.025&&q.z<=b.y+b.h+.025,tag+' stock/crop outside plot');
      assert(q.y<=base+roofOf(b)+.025,tag+' roof higher than picking');
    }
    for(const active of streams.slice(1))assert(active.length>streams[0].length,tag+' actual stocked/ripe/landed state distinguishable');
    if(type==='fishery')assert.equal(streams[1].length-streams[0].length,4,'each of four actually landed fish gets one rack piece');
    if(type==='orchard'&&!s)assert.equal(streams[1].length-streams[0].length,12,'actual ripeness adds three fruits per real tree');
    if(type==='market'||type==='orchard'&&!s){
      // The exterior service/cultivation approach has a clear south gap.
      for(const o of streams[0]){
       const a=new THREE.Vector3(),q=new THREE.Quaternion(),pos=new THREE.Vector3();o.m.decompose(pos,q,a);
       if(pos.y-base>.70||a.y<.055)continue;
       const box=new THREE.Box3();for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5])box.expandByPoint(new THREE.Vector3(i,j,k).applyMatrix4(o.m));
       assert(!(box.min.x<b.x+b.w*.5+.20&&box.max.x>b.x+b.w*.5-.20&&box.max.z>b.y+b.h*.5+.40&&box.min.z<b.y+b.h-.08&&box.max.y>base+.20),tag+' front entry obstructed');
      }
    }
   }
   if(type==='musichall'){
    const ground=(_T,x,z)=>.14+.08*(x-(b.x+b.w*.5))+.04*(z-(b.y+b.h*.5)),base=buildingSupportY(g,b,ground),
      anchored=buildingArt(b,seed,(x,z)=>ground(null,x,z),base);
    const idle=capture(p=>drawBuilding(p,{...b,train:null},1,0,anchored,base));
    const active=capture(p=>drawBuilding(p,{...b,train:'bard'},Math.PI/14,0,anchored,base));
    assert.notDeepEqual(active.map(o=>o.m.toArray()),idle.map(o=>o.m.toArray()),'the actual training state animates the instrument');
    for(const parts of [idle,active]){
      assert(parts.length<120,'bounded single hall model');
      for(const o of parts)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
        const q=new THREE.Vector3(i,j,k).applyMatrix4(o.m);
        assert(q.x>=b.x-.025&&q.x<=b.x+b.w+.025&&q.z>=b.y-.025&&q.z<=b.y+b.h+.025,tag+' training instrument outside plot');
        assert(q.y<=base+roofOf(b)+.025,tag+' highest part pickable');
      }
    }
   }
   if(type==='lodge'&&!s){
    const trophy=first.filter(o=>o.c==='eadbb7'||o.c==='e9dfc2');
    assert.equal(trophy.length,7,'readable paired antlers/ivory skull');
    for(const o of trophy){
     o.m.decompose(center,rot,partScale);
     assert(center.z-partScale.z/2>b.y+b.h*.5+.60,'trophy sits beyond the roof verge');
     assert(center.y-partScale.y/2>1.15,'trophy above adult doorway');
    }
   }
   if(['stable','armory','lodge','guild','academy','bakery','fishery','musichall'].includes(type)||type==='temple'&&!s){
    const doors=first.filter(o=>o.c==='1a141a');
    assert(doors.length>=1);
    for(const d of doors){d.m.decompose(center,rot,partScale);assert(partScale.y>=.90,'adult doorway');}
   }
   const d=g.door(b);assert(g.open(d.x|0,d.y|0),'real entrance still walkable');
  }

  const future=capture(p=>drawBuilding(p,{...b,done:false,progress:0},1,0,art));
  assert(future.length<first.length&&future.length<=10,'no prebuilt decorative foundation on unfunded site');
 }
}
for(const [key,variant]of seen){console.log(key,[...variant]);assert(variant.size>=2,'seeded roof/foundation variation');}
