// Exercise actual animal paths and grazing without changing resources or navigation.
import assert from 'node:assert/strict';
import {Sim,PASTURE_WEAR} from '../src/sim.js';
import {W,H,idx} from '../src/map.js';
const C=PASTURE_WEAR,K=C.res,WW=W*K;
for(const seed of [1,7,19]){
  const prep=()=>{
    const g=new Sim({seed,startingHeroes:false,startingTowers:false,wildlife:false});
    g.waveAt=1e9;for(const S of g.sides)S.think=1e9;
    return g;
  };
  const a=prep(),b=prep();b.pasture.tick=()=>{};
  const visited=[new Set(),new Set()];let drops=[0,0],last=new Set();
  for(let t=0;t<160*20;t++){
    a.step();b.step();a.events.length=b.events.length=0;
    for(const animal of a.animals)if(animal.moving||animal.peck){
      const cx=animal.x,cz=animal.y;
      for(let j=Math.floor((cz-.82)*K);j<=Math.floor((cz+.82)*K);j++)for(let i=Math.floor((cx-.82)*K);i<=Math.floor((cx+.82)*K);i++)
        if(Math.hypot((i+.5)/K-cx,(j+.5)/K-cz)<.84)visited[animal.s].add(j*WW+i);
    }
    for(const c of a.pasture.patches.keys())assert.ok(visited.some(s=>s.has(c)),'wear only near real animal activity');
    const live=new Set(a.pasture.drops);
    for(const d of live)if(!last.has(d)){
      assert.ok(a.animals.some(u=>u.id===d.id&&u.x===d.x&&u.y===d.z&&u.peck&&!u.moving),'manure deposited by actual feeding animal');
      drops[d.s]++;
    }
    last=live;
  }
  for(const k of [0,1]){
    assert.ok([...a.pasture.patches].some(([i,v])=>visited[k].has(i)&&v>.20),'both bank pasture visibly worn');
    assert.ok(drops[k]>0,'both bank farm animals produce deposits');
  }
  assert.ok(a.pasture.drops.length<=C.manure&&a.pasture.patches.size<=C.cells);
  assert.deepEqual(a.map.cells,b.map.cells);assert.deepEqual(a.block,b.block);assert.deepEqual(a.wear,b.wear);
  assert.deepEqual(a.units,b.units);assert.deepEqual(a.sides,b.sides);assert.equal(a.rand(),b.rand());assert.equal(a.arand(),b.arand());
  const behavior=x=>x.animals.map(({grazed,...rest})=>rest);
  assert.deepEqual(behavior(a),behavior(b));
  for(const key of a.pasture.patches.keys()){
    const x=(key%WW+.5)/K,z=((key/WW|0)+.5)/K;
    assert.ok(a.open(x|0,z|0)&&!a.plotMask()[idx(x|0,z|0)]&&!a.street[idx(x|0,z|0)]);
  }
  const before=[...a.pasture.patches.values()].reduce((s,v)=>s+v,0);
  a.animals=[];for(let t=0;t<120*20;t++){a.step();a.events.length=0;}
  const after=[...a.pasture.patches.values()].reduce((s,v)=>s+v,0);
  assert.ok(after<before*.8,'unused pasture recovers');assert.equal(a.pasture.drops.length,0,'deposits decay');
  console.log(seed,'pasture',before.toFixed(1),'recovered',after.toFixed(1),'deposits',drops);
}
