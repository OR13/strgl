import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {coastWaterline,coastFoamSupport,waterSurface,groundY} from '../src/view.js';
import {W} from '../src/map.js';
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false}),T=g.map.terrain;
 for(const x of [2,8,20,35,80,W-80,W-35,W-20,W-8,W-2]){
  const line=coastWaterline(T,x);assert(line.valid&&Math.abs(groundY(T,x,line.z)+.3)<.09);
  const [d,stack,valid]=coastFoamSupport(T,x,line.z,line,0,Infinity);assert.equal(d,0);assert.equal(stack,0);assert.equal(valid,1);
  assert.ok(Math.abs(coastFoamSupport(T,x,line.z+2,line,.75,Infinity)[0]-1.6)<1e-6,'normal distance accounts for shoreline slope');
 }
 let contact=0,maxRadius=0;
 for(const S of T.seaStacks){for(let dz=-S.rz*2;dz<=S.rz*2;dz+=.18)for(let dx=-S.rx*2;dx<=S.rx*2;dx+=.18){
  const x=S.x+dx,z=S.z+dz,e=T.seaStackEdge(x,z),v=coastFoamSupport(T,x,z,coastWaterline(T,x),0,e);
  assert.ok(v.every(Number.isFinite)&&v[1]>=0&&v[1]<=1&&v[2]>=0&&v[2]<=1);
  if(v[1]>.08){const h=groundY(T,x,z),gx=groundY(T,x+.28,z)-groundY(T,x-.28,z),gz=groundY(T,x,z+.28)-groundY(T,x,z-.28);
    assert.ok(Math.abs(h+.3)/Math.max(.16,Math.hypot(gx,gz)/.56)<.59,'stack foam is local to measured level set, not imaginary concentric rings');
    assert.ok(e<1.6);contact++;maxRadius=Math.max(maxRadius,e);
  }
 }}
 assert.ok(contact>100,'real foam contact around emergent stacks');
 const geo=waterSurface(T),p=geo.attributes.position,a=geo.attributes.aSeaFoam,c=geo.attributes.aCoast,e=geo.attributes.aEdge;
 assert.equal(p.count,a.count);assert.equal(p.count,e.count);assert.equal(p.count,c.count);let inland=0,sea=0,stack=0;
 for(let i=0;i<p.count;i++){
  const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
  assert([x,y,z].every(Number.isFinite)&&y>=0&&y<=1&&z>=0&&z<=1);
  if(c.getX(i)<-999){inland++;assert.equal(x,0);assert.equal(y,0);assert.equal(z,0);}
  else{sea++;if(y>.08)stack++;}
 }
 assert.ok(inland>1000&&sea>10000&&stack>20);geo.dispose();
 console.log({seed,contactSamples:contact,maxApproxStackEdge:+maxRadius.toFixed(2),unchangedInlandVertices:inland,seaVertices:sea,stackVertices:stack});
}
