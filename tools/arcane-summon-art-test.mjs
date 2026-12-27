import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Pen,drawUnit} from '../src/models.js';
const kinds=['box','blob','drum','cone','pyr','glow','flat','crystal'];
function draw(u,t,y=0,dir=.6){
  const a=[],p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){a.push({k,m:m.clone(),c:c.getHexString()})}}])));
  drawUnit(p,u,40,y,30,dir,t);
  return a;
}
const signature=a=>a.map(o=>[o.k,o.c,...o.m.toArray()]);
function extent(a){
  const lo=new THREE.Vector3(Infinity,Infinity,Infinity),hi=new THREE.Vector3(-Infinity,-Infinity,-Infinity);
  for(const o of a)for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
    const q=new THREE.Vector3(x,y,z).applyMatrix4(o.m);assert(q.toArray().every(Number.isFinite));lo.min(q);hi.max(q);
  }
  return {lo,hi};
}
let max=0;
for(const [s,type] of [[0,'firebird'],[1,'slime']])for(const id of [1,2,7,17,33,67])for(const hitsLeft of [1,2,3]){
  const u={s,type,id,summon:'mage',hitsLeft,moving:1,swing:0,flash:0};
  const prior=JSON.stringify(u),a=draw(u,.36),b=draw(u,.36,1.44),c=draw(u,.83);
  assert.deepEqual(signature(a),signature(draw(u,.36)),type+' deterministic render');
  assert.notDeepEqual(signature(a),signature(c),type+' genuine moving wing/hop articulation');
  assert.equal(JSON.stringify(u),prior,type+' no mutation in renderer');
  assert(a.length<=28,type+' bounded parts');max=Math.max(max,a.length);
  const A=extent(a),B=extent(b);
  assert(A.lo.y>=-.012&&A.hi.y<(type==='slime'?1.65:2.10)&&A.hi.x-A.lo.x<1.65&&A.hi.z-A.lo.z<1.65,type+' bounded physical silhouette');
  assert(Math.abs(B.lo.y-A.lo.y-1.44)<1e-7&&Math.abs(B.hi.y-A.hi.y-1.44)<1e-7,type+' absolute shared terrain height applied exactly once');
  for(let i=0;i<a.length;i++)assert(Math.abs(b[i].m.elements[13]-a[i].m.elements[13]-1.44)<1e-7);
  const strike=draw({...u,swing:.175},.36);assert.notDeepEqual(signature(a),signature(strike),type+' strike motion follows actual swing value');
  if(type==='slime'){
    assert(a.some(o=>o.k==='blob'&&['769e36','8dbd40','a0c64c'].includes(o.c)), 'rounded colored body');
    assert.equal(a.filter(o=>o.k==='glow'&&o.c==='f1eb8b').length,2,'two eyes');
    assert(A.hi.y<.9,'small ground creature, not humanoid');
  }else{
    assert(a.some(o=>o.k==='cone'&&o.c==='f7db91'),'beak');
    assert.equal(a.filter(o=>o.k==='blob'&&o.c==='f3ac55').length,2,'paired articulated wing shoulders');
    assert.equal(a.filter(o=>o.k==='cone'&&o.c==='c9572c').length,3,'three identifiable tail feathers');
    assert(A.hi.y>1.45,'airborne body visibly above infantry');
  }
}
console.log('36 actual unit model streams; flight/squash, strike, seed and absolute support; maximum parts',max);

// Replay the exact simulation event contract into the production View,
// including the raised terrain sampler and reduced-motion/flashes.
// The combined browser fixture also consumes actual generated events.
const {Sim}=await import('../src/sim.js'),{View}=await import('../src/view.js'),{landActorSupportY}=await import('../src/ground.js');
const g=new Sim({seed:7,wildlife:false,startingHeroes:false}),sample=(_T,x,z)=>.10+x*.002+z*.001;
const mk=(sampler,calm=false)=>Object.assign(Object.create(View.prototype),{sim:g,bits:[],fx:[],heat:[],flashes:[],weatherOpts:{reducedMotion:calm,reducedFlashes:calm},unitGroundSampler:sampler});
for(const [s,kind]of [[0,'firebird'],[1,'slime']])for(const type of ['mageSummon','mageHit','mageExpire']){
  const x=g.cx(g.sides[s].keep)+1,y=g.cy(g.sides[s].keep)+2;
  const e={type,s,kind,id:321,x,y,...(type==='mageHit'?{tx:x+.72,ty:y+.24,hitsLeft:2}:type==='mageExpire'?{reason:'spent'}:{})};
  const a=mk(),b=mk(sample),calm=mk(sample,true),again=mk();
  const state=JSON.stringify(g.units);a.onEvent(e);b.onEvent(e);calm.onEvent(e);again.onEvent(e);
  assert.deepEqual(a.bits,again.bits,'deterministic actual event-derived particles');
  assert.deepEqual(a.flashes,again.flashes);
  assert.equal(a.bits.length,b.bits.length);
  assert(a.bits.length>=6&&a.bits.length<=9,'bounded per-event effects, no target tiles');
  assert.equal(a.fx.length,0);assert.equal(b.fx.length,0);
  assert.equal(a.flashes.length,kind==='firebird'?1:0);
  assert(calm.flashes.every(f=>f.power<=1.2));
  assert(calm.bits.length<=a.bits.length);
  const expected=type==='mageHit'?[e.tx,e.ty]:[x,y];
  for(let i=0;i<a.bits.length;i++){
    const p=a.bits[i],q=b.bits[i];assert.equal(q.x,p.x);assert.equal(q.z,p.z);
    assert(Math.abs(q.y-p.y-landActorSupportY(g,p.x,p.z,sample))<1e-8,'event uses land support once');
    const isStreak=kind==='firebird'&&type==='mageHit'&&i>=6;
    assert(isStreak||Math.hypot(p.x-expected[0],p.z-expected[1])<.2,'hit particles originate at the actual victim; otherwise real summon');
    assert.equal(q.landFx,true);assert.equal(q.life,p.life);
  }
  for(let n=0;n<200;n++)b.onEvent(e);
  assert(b.bits.length<=900&&b.flashes.length<=48,'existing global FX caps honored');
  assert.equal(JSON.stringify(g.units),state,'no simulation mutation by visuals');
}
console.log('6 exact mage events tested: target support, deterministic particles, caps, reduced-flash/motion and state parity.');
