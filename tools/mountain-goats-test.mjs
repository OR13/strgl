// Deterministic ambient wildlife: real rock slopes, persistent IDs, movement and grounded hooves.
import assert from 'node:assert/strict';
import { makeMap, riverX } from '../src/map.js';
import { MountainGoats, GOAT_COUNT_PER_BANK, goatHabitat, goatPose, goatFootMotion, drawMountainGoats } from '../src/mountain-goats.js';

// A complete cycle has four sequential releases and never all four feet airborne.
for(let i=0;i<400;i++){
  const motion=[0,.75,.5,.25].map(o=>goatFootMotion(i*Math.PI/200,true,o));
  assert(motion.filter(m=>m.lift===0).length>=2);
  assert(motion.every(m=>m.lift>=0&&m.lift<=.075001));
}
function checkPose(g,map){
  const ground=map.terrain.mountain,p=goatPose(g,.5,ground),c=Math.cos(p.dir),s=Math.sin(p.dir);
  for(const l of p.legs){
    assert(l.hip[1]-l.top[1]>=.159999,'knee is not inverted uphill');
    assert(l.hip[1]-l.top[1]<.72,'no exaggerated downhill legs');
    assert(l.hip[1]>l.upper[1]&&l.upper[1]>l.joint[1]&&l.joint[1]>l.top[1]);
    for(const dx of [-.039,.039])for(const dz of [-.055,.055]){
      const X=dx*Math.cos(l.roll),Y=dx*Math.sin(l.roll)*Math.cos(l.pitch)-dz*Math.sin(l.pitch),
        Z=dx*Math.sin(l.roll)*Math.sin(l.pitch)+dz*Math.cos(l.pitch);
      const fx=l.hoof[0]+X,fz=l.hoof[2]+Z;
      const h=ground(p.x+c*fx+s*fz,p.z-s*fx+c*fz);
      assert(p.base+l.hoof[1]+Y>=h-1e-8,'sloped toe bottom clears ground');
    }
  }
}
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
      if(tick%10===0)checkPose(g,map);
    }
  }
  assert.deepEqual(a.list,b.list,'seeded trajectory remains deterministic');
  assert(travelled.every(v=>v>5),'all animals actually wander');
  // Capture actual renderer calls, checking each animal has two toes per hoof.
  let toes=0;
  const p={at(){return this;},put(){return this;},bend(){return this;},flat(){return this;},
    box(x,y,z,w,h,d){if(w===.035&&h===.054&&d===.105)toes++;return this;}};
  drawMountainGoats(p,a,.5,map.terrain.mountain);
  assert.equal(toes,a.list.length*8);
}
console.log('7 seeds: 8 persistent goats each; 67,200 bounded steps, 26,880 articulated legs and 107,520 hoof-corner clearance checks passed');
