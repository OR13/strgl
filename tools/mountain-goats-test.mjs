// Deterministic ambient wildlife: real rock slopes, persistent IDs, movement and grounded hooves.
import assert from 'node:assert/strict';
import { makeMap, riverX } from '../src/map.js';
import { MountainGoats, GOAT_COUNT_PER_BANK, goatHabitat, drawMountainGoats } from '../src/mountain-goats.js';

for(const seed of [1,19,73,777,2027,0,99]){
  const map=makeMap(seed), a=new MountainGoats(map,seed), b=new MountainGoats(map,seed);
  assert.equal(a.list.length,2*GOAT_COUNT_PER_BANK);
  assert.deepEqual(a.list,b.list);
  const ids=a.list.map(g=>g.id), travelled=a.list.map(()=>0);
  for(let tick=0;tick<1200;tick++){
    a.step(.05); b.step(.05);
    for(const [i,g] of a.list.entries()){
      assert.equal(g.id,ids[i]);
      assert(goatHabitat(map,g.x,g.z));
      const step=Math.hypot(g.x-g.px,g.z-g.pz);
      assert(step<=.65*.05+1e-8,'bounded movement');
      assert(Math.abs(map.terrain.mountain(g.x,g.z)-map.terrain.mountain(g.px,g.pz))<=step*1.9+1e-6,'bounded slope');
      assert(Math.hypot(g.x-g.hx,g.z-g.hz)<7.001,'persistent home range');
      assert.equal(g.x<riverX(g.z),g.hx<riverX(g.hz),'stays on bank');
      travelled[i]+=step;
    }
  }
  assert.deepEqual(a.list,b.list,'seeded trajectory remains deterministic');
  assert(travelled.every(v=>v>5),'all animals actually wander');
  // Capture the actual render calls. Every dark hoof is planted on its own local ground
  // sample, except the lifted foot of a walking gait.
  let basis, hooves=0;
  const ground=(x,z)=>map.terrain.mountain(x,z);
  const p={at(x,y,z,dir){basis={x,y,z,dir};return this;},put(){return this;},
    box(x,y,z,w,h,d){
      if(w===.086&&h===.075&&d===.115){
        const {x:bx,y:by,z:bz,dir}=basis, c=Math.cos(dir),s=Math.sin(dir);
        const terrain=ground(bx+c*x+s*z,bz-s*x+c*z),bottom=by+y-h/2;
        assert(bottom>=terrain-1e-8,'hoof never buried in the terrain');
        assert(bottom<=terrain+.06,'hoof within a gait lift of the terrain');
        hooves++;
      }return this;
    }};
  drawMountainGoats(p,a,.5,ground);
  assert.equal(hooves,a.list.length*4);
}
console.log('7 seeds: 8 persistent goats each, 67,200 grounded movement/grade checks and interpolated hoof render checks passed');
