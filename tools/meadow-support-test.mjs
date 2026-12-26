import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,OPEN,TREE} from '../src/map.js';
import {forest} from '../src/view.js';
import {meadowRelief} from '../src/meadow-relief.js';
import {setMeadowField,meadowSupportY,unitSupportY,landActorSupportY,buildingSupportY,buildingDoorSupportY} from '../src/ground.js';
for(const seed of [7,23]){
  const g=new Sim({seed,wildlife:false}),m=g.map,T=m.terrain,f=meadowRelief(m);
  const record=()=>{
    const roots=[],p={at(x,y,z){roots.push([x,y,z]);return p},box(){return p},put(){return p}};
    const pos=new Float32Array(W*H*4),tops=forest(p,m,new Set(),pos,null,null);
    return {roots,pos,tops};
  };
  const old=record();
  setMeadowField(T,f);
  const fresh=record();
  assert.deepEqual(fresh.pos,old.pos,'tree selection/positions unchanged');
  assert.equal(fresh.roots.length,old.roots.length);
  let moved=0;
  for(let k=0;k<old.roots.length;k++){
    const a=old.roots[k],b=fresh.roots[k];assert.equal(a[0],b[0]);assert.equal(a[2],b[2]);
    const lift=meadowSupportY(T,a[0],a[2]);assert.ok(Math.abs(b[1]-a[1]-lift)<1e-10,'one physical root increment');
    if(lift>0)moved++;
  }
  assert.ok(moved>0,'actual trees on raised woodland');
  assert.equal(fresh.tops.size,old.tops.size);
  for(const [i,a] of old.tops){
    const b=fresh.tops.get(i),q=i*4;
    // treePos float32 is enough to reconstruct the original deterministic
    // root within 1e-4m (perch itself includes horizontal crown displacement).
    const lift=meadowSupportY(T,old.pos[q],old.pos[q+1]);
    assert.ok(Math.abs(b[1]-a[1]-lift)<1e-4,'one perch increment');
  }
  for(const b of g.buildings){assert.equal(buildingSupportY(g,b,meadowSupportY),0);assert.equal(buildingDoorSupportY(g,b,meadowSupportY),0);}
  let walkers=0;
  for(let i=0;i<W*H;i++){
    const x=i%W+.5,z=(i/W|0)+.5,y=meadowSupportY(T,x,z);
    if(m.cells[i]===OPEN&&y>0){assert.equal(unitSupportY(g,x,z,meadowSupportY),y);assert.equal(landActorSupportY(g,x,z,meadowSupportY),y);walkers++;}
    if(m.bridge[i]||m.isle[i]){
      assert.equal(unitSupportY(g,x,z,meadowSupportY),unitSupportY(g,x,z));
      assert.equal(landActorSupportY(g,x,z,meadowSupportY),0);
    }
  }
  assert.ok(walkers>0);
  setMeadowField(T,null);
  console.log(seed,'root translations',moved,'walker supports',walkers,'perches',old.tops.size);
}
// Actual static dress stream retains the seeded geometry budget. A new
// surface slope may rotate scree downhill but must not steal a random draw
// from the subsequent forest/grass placement stream.
const {View}=await import('../src/view.js');
for(const seed of [7,14]){
 const sim=new Sim({seed,wildlife:false}),counts={};
 const p={at(){return p},span(){return p},bend(){return p},flat(){counts.flat=(counts.flat||0)+1;return p},box(){counts.box=(counts.box||0)+1;return p},glow(){counts.glow=(counts.glow||0)+1;return p},put(k){counts[k]=(counts[k]||0)+1;return p}};
 const v={sim,fpen:p,fixed:{}};View.prototype.plant.call(v);const before={...counts};
 for(const k in counts)delete counts[k];v.meadowField=meadowRelief(sim.map);setMeadowField(sim.map.terrain,v.meadowField);
 View.prototype.plant.call(v);assert.deepEqual(counts,before);
 const again=meadowRelief(sim.map);assert.deepEqual(again.offsets,v.meadowField.offsets,'field recomputation independent from view registration');
 setMeadowField(sim.map.terrain,null);console.log(seed,'fixed art counts exact',counts);
}
// The real load path enables this exact field by default. Only the internal
// fixture override disables it, and restarting clears the older terrain.
const state=new Sim({seed:14,wildlife:false}),next=new Sim({seed:7,wildlife:false});
const v={weatherOpts:{enabled:true},riverTex:{image:{data:{set(){}}}},splashU:{uRiverX:{value:{set(){}}},uSeedPhase:{}},makeGround(){},plant(){}};
View.prototype.load.call(v,state);
assert.ok(v.meadowField&&v.unitGroundSampler===meadowSupportY,'default view loads actual contour field');
let cell=null;for(let z=1;z<H&&!cell;z++)for(let x=1;x<W;x++)if(v.meadowField.at(x+.5,z+.5)>.15){cell=[x+.5,z+.5];break;}
assert.ok(cell&&meadowSupportY(state.map.terrain,...cell)>0);
View.prototype.load.call(v,next);
assert.ok(v.meadowField&&v.unitGroundSampler===meadowSupportY);
assert.equal(meadowSupportY(state.map.terrain,...cell),0,'old field unregistered on restart');
v.terrainContours=false;View.prototype.load.call(v,next);
assert.equal(v.meadowField,null);assert.equal(v.unitGroundSampler,undefined);
console.log('default load, restart and internal A/B override passed');
