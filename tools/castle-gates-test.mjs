import assert from 'node:assert/strict';
import {Sim, PAVE} from '../src/sim.js';
import {W, idx, OPEN} from '../src/map.js';
for(let seed=1;seed<=60;seed++){
  const g=new Sim({seed});
  for(const S of g.sides){
    const K=S.keep,C=S.court, rear=idx(C.dir>0?K.x-1:K.x+K.w,K.y+(K.h>>1));
    assert.equal(g.gateStreets[S.s].length,3,`seed ${seed} side ${S.s}`);
    assert.equal(g.street[rear],0);assert.equal(g.streetPlan[rear],0);
    const queued=new Set(),q=S.paveQ;
    for(const c of q){
      assert.ok(!queued.has(c));queued.add(c);
      assert.equal(g.map.cells[c],OPEN);assert.ok(!g.block[c]);assert.notEqual(c,rear);
      assert.equal(g.street[c],0);assert.ok(g.street[g.streetParent[c]]||queued.has(g.streetParent[c]));
    }
    assert.ok(g.gateStreets[S.s].every(c=>queued.has(c)||g.street[c]));
  }
}
const g=new Sim({seed:11,human:0});
const S=g.sides[0], start=S.stone, initial=S.paveQ.length;
const w=g.units.find(u=>u.s===0&&u.type==='worker');
let paid=0;
for(let i=0;i<3;i++){
  const c=S.paveQ[0],p=g.streetParent[c];
  w.state='pave';w.x=p%W+.5;w.y=(p/W|0)+.5;w.timer=0;w.paveCell=null;
  for(let t=0;t<100&&!g.street[c];t++)g.stepPave(w,.1);
  assert.equal(g.street[c],1);
  paid++;
}
assert.equal(S.stone,start-paid*PAVE.stone);assert.equal(S.paveQ.length,initial-paid);
console.log('60 seeds, 360 connected civic gates, rear dirt, ordered real paid labour passed');
