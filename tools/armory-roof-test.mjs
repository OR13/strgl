import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {BUILDING_DESCRIPTIONS} from '../src/data.js';
import {Pen,buildingArt,drawBuilding,GOOD_BLUE} from '../src/models.js';
const blue='2f6fe0',roofStones=['a7a6a0','a3a5a6','b1ad9e'],eps=1e-5;
function record(s,variant){
  const b={id:16,s,type:'armory',w:2,h:2,x:20,y:30,done:true,hp:100,max:100,flash:0,slot:0};
  const parts=[],batches=Object.fromEntries(['box','cone','pyr','blob','drum','glow','flat'].map(k=>[k,{add(m,c){const center=new THREE.Vector3(),q=new THREE.Quaternion(),size=new THREE.Vector3();m.decompose(center,q,size);parts.push({kind:k,center,rotation:new THREE.Euler().setFromQuaternion(q),size,c:c.getHexString()});}}]));
  const art=buildingArt(b,7,()=>0);art.variant=variant;drawBuilding(new Pen(batches),b,1,0,art);
  return parts;
}
for(let v=0;v<3;v++){
  const parts=record(0,v),roof=parts.find(p=>p.c===roofStones[v]&&Math.abs(p.center.y-1.385)<eps);
  assert.ok(roof&&roof.size.x>1.70&&roof.size.z>1.70,'continuous stone roof, not a blue lid');
  const band=parts.find(p=>p.c===GOOD_BLUE.slice(1)&&Math.abs(p.center.y-1.325)<eps);
  assert.ok(band&&band.center.y+band.size.y/2<roof.center.y+roof.size.y/2,'blue parapet band below the limestone roof');
  const cross=parts.filter(p=>p.c===blue&&Math.abs(p.center.y-1.4525)<eps);
  assert.equal(cross.length,3,'one continuous diagonal and two joined branches');
  assert.ok(cross.every(p=>p.kind==='box'&&Math.abs(p.size.z-.25)<eps&&Math.abs(Math.abs(p.rotation.y)-Math.PI/4)<eps));
  const full=cross.find(p=>Math.abs(p.size.x-1.68)<eps),half=cross.filter(p=>Math.abs(p.size.x-.72)<eps);
  assert.ok(full&&half.length===2&&Math.abs(full.center.x-21)<eps&&Math.abs(full.center.z-31)<eps);
  assert.ok(half.every(p=>Math.abs(p.rotation.y+full.rotation.y)<eps&&Math.abs(Math.hypot(p.center.x-21,p.center.z-31)-.48)<.001));
  assert.ok(Math.abs(half[0].center.x+half[1].center.x-42)<eps&&Math.abs(half[0].center.z+half[1].center.z-62)<eps);
  assert.ok(Math.abs(.48-.72/2-.25/2)<.0051,'diagonal branches meet the opposite bar');
  for(const p of cross){
    const extent=(p.size.x+p.size.z)*Math.SQRT1_2/2;
    assert.ok(Math.abs(p.center.x-21)+extent<.72&&Math.abs(p.center.z-31)+extent<.72,'symbol stays inside inner battlements and original plot');
    assert.ok(Math.abs(p.center.y-p.size.y/2-(roof.center.y+roof.size.y/2))<eps,'symbol actually rests on the roof');
  }
  assert.ok(parts.some(p=>p.center.y>1.55&&p.c==='90908a'),'existing stone crenellations remain');
  assert.equal(record(1,v).filter(p=>p.c===blue).length,0,'Evil armory has no Good cross');
}
assert.match(BUILDING_DESCRIPTIONS.armory[0],/blue X on its limestone roof/);
console.log('All three Good armory variants retain the stone roof and continuous blue X; Evil remains distinct.');
