import assert from 'node:assert/strict';
import { Sim } from '../src/sim.js';
import { bankOf, ISLAND_POP, WILD } from '../src/wildlife.js';

// Real seeded deer and beetles (not a fabricated collision map). No units
// are near the island in this fixture, so a long unmoving walk is a fault,
// not an animal deliberately hiding from a threat.
let recoveries=0,maxFreeze=0;
for(const seed of [1,3,4,5,6,7,9,23,73,99]){
  const g=new Sim({seed,startingHeroes:false}),w=g.wild,control=new Sim({seed,startingHeroes:false}),other=control.wild;
  const herd=w.prey.filter(a=>a.bank===2),stats=new Map(herd.map(a=>[a.id,{freeze:0,dist:0,stuck:0}]));
  const pop=(s,k)=>herd.filter(a=>a.homeSide===s&&a.kind===k).length;
  assert.equal(pop(0,'deer'),ISLAND_POP);
  assert.equal(pop(1,'beetle'),ISLAND_POP);
  const orig=w.islandWalkPath;
  w.islandWalkPath=function(a){recoveries++;return orig.call(this,a);};
  const ledger=JSON.stringify(w.islandLedger),grain=g.sides.map(s=>s.grain);
  for(let tick=0;tick<6000;tick++){
    g.time+=.05;w.tick++;
    for(const a of herd){
      const x=a.x,y=a.y,p=stats.get(a.id),was=a.state;
      w.stepPrey(a,.05);
      const d=Math.hypot(a.x-x,a.y-y);
      assert.ok(d<=WILD[a.kind].run*.05+1e-9,'ordinary bounded movement');
      assert.ok(w.pass(a.x,a.y,2,false,a.homeSide),'no water/ash/rock/bridge or opposing habitat');
      assert.equal(bankOf(a.x,a.y),a.homeSide);
      if(a.state==='walk'&&was==='walk'&&d<1e-4)p.freeze+=.05;else p.freeze=0;
      maxFreeze=Math.max(maxFreeze,p.freeze);
      assert.ok(p.freeze<2,'persistent walking animation without actual movement');
      p.dist+=d;
      if(tick%600===599){if(p.dist<.8)p.stuck++;p.dist=0;}
    }
  }
  assert.equal(w.prey.filter(a=>a.bank===2).length,herd.length);
  assert.ok([...stats.values()].every(p=>p.stuck<4),'no animal parked through repeated 30s windows');
  assert.equal(JSON.stringify(w.islandLedger),ledger,'no produced meat');
  assert.deepEqual(g.sides.map(s=>s.grain),grain);
  for(const draw of ['rand','extraRand'])assert.deepEqual(Array.from({length:8},()=>w[draw]()),Array.from({length:8},()=>other[draw]()),'island cannot consume mainland wildlife dice');
  assert.deepEqual(Array.from({length:8},()=>g.rand()),Array.from({length:8},()=>control.rand()),'island cannot consume combat dice');
}
assert.ok(recoveries>10,'exercise actual stalled targets');
console.log('Natural island herds: 10 seeds, 300 seconds each, legal bounded steps, no free meat, isolated RNG; max zero-motion walk',maxFreeze.toFixed(2),'s; recovery attempts',recoveries);
