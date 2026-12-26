import assert from 'node:assert/strict';
import {Sim, PAVE, TOWN_LOTS} from '../src/sim.js';
import {W, idx, OPEN, GARDEN, COURT} from '../src/map.js';
for(let seed=1;seed<=60;seed++){
  const g=new Sim({seed});
  for(const S of g.sides){
    const K=S.keep,C=S.court, rear=idx(C.dir>0?K.x-1:K.x+K.w,K.y+(K.h>>1));
    const front=idx(C.dir>0?K.x+K.w:K.x-1,K.y+(K.h>>1));
    const sideGates=[idx(K.x+(K.w>>1),K.y-1),idx(K.x+(K.w>>1),K.y+K.h)];
    assert.deepEqual(g.gateStreets[S.s],[front],`only forward gate is paved, seed ${seed} side ${S.s}`);
    for(const c of [front,...sideGates,rear])assert.ok(g.open(c%W,c/W|0)&&g.region()[c]===g.mainRegion,'all four gates remain walkable');
    for(const c of sideGates)assert.equal(g.streetPlan[c],0,'lateral gates start dirt');
    assert.equal(g.street[rear],0);assert.equal(g.streetPlan[rear],0);
    const queued=new Set(),q=S.paveQ;
    for(const c of q){
      assert.ok(!queued.has(c));queued.add(c);
      assert.equal(g.map.cells[c],OPEN);assert.ok(!g.block[c]);assert.notEqual(c,rear);
      assert.equal(g.street[c],0);assert.ok(g.street[g.streetParent[c]]||queued.has(g.streetParent[c]));
      const u=(c%W+.5-C.face)*C.dir,v=Math.abs((c/W|0)+.5-C.axis);
      assert.ok(u>=0&&u<GARDEN.depth&&(v<GARDEN.walk||u>=GARDEN.depth-1.1&&v<=1),'one throat widening only at its final row');
    }
    assert.ok(g.gateStreets[S.s].every(c=>queued.has(c)||g.street[c]));
    // As every hall finishes, its frontage can connect outside the garden, but
    // never form a second parallel paved route into the forecourt.
    for(const t of TOWN_LOTS){const b=g.place(S.s,t,0,true);if(b)g.planStreet(b);}
    const crossing=S.paveQ.filter(c=>{const u=(c%W+.5-C.face)*C.dir,v=Math.abs((c/W|0)+.5-C.axis);return u>=0&&u<GARDEN.depth&&v>=GARDEN.walk&&v<COURT.half+.6;});
    for(const c of crossing){
      const u=(c%W+.5-C.face)*C.dir;
      assert.ok(u>=GARDEN.depth-1.6||g.buildings.some(b=>b.s===S.s&&idx(g.door(b).x|0,g.door(b).y|0)===c),'only the outer plaza shoulder or an actual hall frontage can cross the gap');
      assert.ok(!crossing.includes(c-1)||!crossing.includes(c+1),'no parallel full-width strip even after halls open');
    }
    for(const c of sideGates)assert.equal(g.streetPlan[c],0,'lateral gates remain dirt after town streets grow');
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
console.log('60 seeds, 120 single paid civic gates and all 480 walkable gates, rear dirt, ordered real paid labour passed');
