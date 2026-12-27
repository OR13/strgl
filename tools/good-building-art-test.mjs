import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Sim} from '../src/sim.js';
import {BUILDINGS,BUILDING_DESCRIPTIONS,FACTIONS} from '../src/data.js';
import {Pen,buildingArt,drawBuilding,GOOD_BLUE,goodSmokeRate,goodBuildingVent} from '../src/models.js';
const catalog=[...Object.keys(BUILDINGS),'home','wall'];
assert.deepEqual(Object.keys(BUILDING_DESCRIPTIONS).sort(),catalog.sort());
const descriptions=Object.values(BUILDING_DESCRIPTIONS).flat();
assert.equal(new Set(descriptions).size,52);assert(descriptions.every(d=>d.length>35&&d.length<180));
for(const k of catalog)for(const f of FACTIONS)assert(f.buildings[k],k+' name');
const kinds=['box','blob','cone','pyr','drum','glow','flat','crystal'];
const trim=GOOD_BLUE.slice(1),blue=new Set();
for(const seed of [1,7,23]){
  const g=new Sim({seed,wildlife:false});
  for(const kind of catalog){
    const b=kind==='home'?{id:37,type:kind,s:0,w:2,h:1,x:10,y:10,done:true,progress:1,hp:180,max:180,look:seed*737}
      :kind==='wall'?{id:37+seed,type:kind,s:0,w:1,h:1,x:10,y:10,done:true,progress:1,hp:220,max:220,wallLinks:15}
      :g.finished(0,kind)||g.place(0,kind,0,true);
    assert(b,kind);const art=buildingArt(b,seed),parts=[];
    const p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){parts.push({k,m:m.clone(),c:c.getHexString()});}}])));
    drawBuilding(p,b,1,0,art);
    assert(parts.length<=({home:80,wall:34}[kind]||170),kind+' model cap: '+parts.length);
    assert(parts.every(o=>o.m.toArray().every(Number.isFinite)),kind+' finite geometry');
    if(parts.some(o=>o.c===trim))blue.add(kind);
    const vent=goodBuildingVent(b,art);
    if(vent){
      const [x,y,z,size]=vent,cx=b.x+b.w/2,cz=b.y+b.h/2;
      assert(Math.abs(x)<b.w/2&&Math.abs(z)<b.h/2&&y>1&&size<.2);
      // A vent particle originates at an actual chimney cap or shaft top.
      assert(parts.some(o=>{const pos=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3();o.m.decompose(pos,q,scale);
        return Math.abs(pos.x-(cx+x))<.075&&Math.abs(pos.z-(cz+z))<.075&&Math.abs(pos.y+scale.y*.5-y)<.08;
      }),kind+' smoke must start at actual vent');
    }
    if(goodSmokeRate(b))assert(vent,kind+' rate without real vent');
  }
}
assert(catalog.filter(k=>!['wall'].includes(k)).every(k=>blue.has(k)), 'all building families carry shared blue trim; missing '+catalog.filter(k=>!blue.has(k)));
assert.equal(goodSmokeRate({s:1,type:'forge'}),0,'Evil smoke handled by its own rendering');
console.log('26 design families × two descriptions; 78 actual Good model streams, coherent blue trim, smoke vents and bounds PASS');
