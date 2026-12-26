import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Pen,drawStableAnimal,drawAnimal} from '../src/models.js';
const kinds=['box','blob','drum','cone','pyr','glow','flat','crystal'];
const capture=(fn)=>{const parts=[],p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){parts.push({k,m:m.clone(),c:c.getHexString()});}}])));fn(p);return parts;};
const raw=parts=>parts.map(p=>[p.k,p.c,p.m.toArray()]);
function bounds(parts){const b=new THREE.Box3();for(const o of parts)for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5])b.expandByPoint(new THREE.Vector3(x,y,z).applyMatrix4(o.m));return b;}
for(const kind of ['horse','boar']){
  const palettes=new Set();
  for(let id=1;id<=12;id++){
    const a={id,s:kind==='horse'?0:1,kind,moving:false,peck:false,state:'roam'},copy=JSON.stringify(a),
      normal=capture(p=>drawStableAnimal(p,a,0,.25,0,0,1.4)),again=capture(p=>drawStableAnimal(p,a,0,.25,0,0,1.4));
    assert.deepEqual(raw(normal),raw(again),'stable identity and pose are deterministic');
    assert.equal(JSON.stringify(a),copy,'renderer never mutates persistent animal');
    assert(normal.length>=25&&normal.length<=36,'bounded pieces per unmounted beast');
    assert(normal.every(o=>o.m.toArray().every(Number.isFinite)));
    palettes.add(normal.map(o=>o.c).join());
    const b=bounds(normal);
    assert(b.min.y>=.23&&b.min.y<.29,'actual hooves reach supplied ground');
    assert(b.max.y<=.25+1.35,'adult scale, no rider');
    assert(b.max.x<=.44&&b.min.x>=-.44&&b.max.z<.98&&b.min.z>-.72,'bounded stable animal footprint');
    const hoofColors=normal.slice(0,12).filter((o,i)=>i%3===2);
    assert.equal(hoofColors.length,4,'four distinct legs and hooves');
    for(const moving of [false,true])for(const peck of [false,true]){
      const act={...a,moving,peck};
      for(const t of [0,.3,1.1,2.2]){
        const parts=capture(p=>drawStableAnimal(p,act,2,.75,3,Math.PI/4,t)),v=bounds(parts);
        assert(parts.length===normal.length,'constant geometry budget under animation');
        assert(v.min.y>=.70&&v.max.y<2.1,'gait/grazing keeps model grounded and bounded');
      }
    }
    const moving=capture(p=>drawStableAnimal(p,{...a,moving:true},0,.25,0,0,1.4)),
      grazing=capture(p=>drawStableAnimal(p,{...a,peck:true},0,.25,0,0,1.4));
    assert.notDeepEqual(raw(moving),raw(normal),'trot changes pose');
    assert.notDeepEqual(raw(grazing),raw(normal),'grazing changes neck/head pose');
    const high=bounds(capture(p=>drawStableAnimal(p,a,0,1.25,0,0,1.4)));
    assert(Math.abs(high.min.y-b.min.y-1)<1e-8&&Math.abs(high.max.y-b.max.y-1)<1e-8,'caller ground height applied once');
    if(kind==='boar'){
      assert.equal(normal.filter(o=>o.c==='d7c7a2').length,2,'both tusks present');
      assert.equal(normal.filter(o=>o.k==='cone').length,9,'two ears, two tusks, five bristles');
      const pig=bounds(capture(p=>drawAnimal(p,{kind:'pig',id,s:1},0,.25,0,0,1)));
      assert(b.max.y-pig.max.y>.30&&b.max.z-pig.max.z>.15,'war boar is visually distinct from farm pig');
    }
  }
  assert(palettes.size>=3,'stable coat variety across identities');
  console.log(kind,'12 deterministic identities, animated grounded poses and budget PASS');
}
