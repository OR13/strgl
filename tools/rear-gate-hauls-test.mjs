import assert from 'node:assert/strict';import {Sim} from '../src/sim.js';import{W,idx}from '../src/map.js';
for(const seed of [1,7,19,23])for(const s of [0,1]){
 const g=new Sim({seed});g.waveAt=1e9;g.social.quiet=true;for(const X of g.sides)X.think=1e9;
 const S=g.sides[s],K=S.keep,rear=g.rearGate(S),front={x:s?K.x-.5:K.x+K.w+.5,y:rear.y},w=g.units.find(u=>u.s===s&&u.type==='worker');
 assert(g.open(rear.x|0,rear.y|0));for(const kind of ['gold','gems','stone']){
  const amount=S[kind],carry=kind==='gems'?1:10;
  Object.assign(w,{x:front.x,y:front.y,px:front.x,py:front.y,state:'gather',kind:'wood',carry,carryKind:kind,cover:0,refuge:null});
  g.stepWorker(w,.05);assert.equal(S[kind],amount,'front cannot accept mining load');
  for(let i=0;i<600&&w.carry;i++){g.time+=.05;w.px=w.x;w.py=w.y;g.stepWorker(w,.05);g.stepWear(.05);}
  assert.equal(w.carry,0,'worker delivered');assert(Math.hypot(w.x-rear.x,w.y-rear.y)<=.35,'rear gate arrival');
  assert.equal(S[kind],amount+carry*S.rate);assert.equal(g.street[idx(rear.x|0,rear.y|0)],0,'rear gate is not paved');
 }
 assert([-0.75,-.25,.25,.75].some(dx=>[-.75,-.25,.25,.75].some(dy=>g.wearAt(rear.x+dx,rear.y+dy)>0)),'worker itself creates dirt wear');
}
console.log('Four seeds, both factions, three minerals: credit only at rear gate, no paved path, actual walking wear.');
