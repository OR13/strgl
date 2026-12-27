import assert from 'node:assert/strict';
import {Sim,FARM_STOCK} from '../src/sim.js';
import {WILD,KINDS,bankOf} from '../src/wildlife.js';
import {W,idx,TREE,PLOTS} from '../src/map.js';
import {Pen,drawAnimal} from '../src/models.js';
const seeds=[1,2,3,5,7,9,19,23];let worst=0,closest=[Infinity,Infinity],moved=0,count=0;
for(const seed of seeds){
  const g=new Sim({seed,wildlife:true});g.social.quiet=true;const w=g.wild;
  // All original habitat and food mechanics remain in force, with larger cap
  // supported by actual forests. Each added animal is adult and born in cover.
  for(const s of [0,1])for(const k of KINDS[s])assert.equal(w.count(s,k),w.capacity(s,k));
  assert.equal(w.count(0,'deer'),8);assert.equal(w.count(1,'beetle'),8);assert.equal(w.count(0,'rabbit'),11);assert.equal(w.count(1,'rabbit'),11);
  const added=w.prey.filter(a=>a.extraStock);assert.equal(added.length,14);assert.equal(new Set(w.prey.map(a=>a.id)).size,w.prey.length);
  for(const a of added){assert.equal(g.map.cells[idx(a.hx|0,a.hy|0)],TREE);assert.equal(bankOf(a.x,a.y),a.bank);assert(w.pass(a.x,a.y,a.bank));assert.equal(a.age,WILD[a.kind].grow);assert(w.cover[idx(a.x|0,a.y|0)]<=1);}
  const grain=g.sides.map(S=>S.grain),census=g.sides.map(S=>g.census(S.s).army);
  for(const S of g.sides)for(let n=1;n<PLOTS.farm.length;n++)g.place(S.s,'farm',n,true);
  g.stepAnimals(.05);
  const old=new Map(g.animals.map(a=>[a.id,{x:a.x,y:a.y,travel:0}]));
  for(const S of g.sides)for(const b of g.buildings.filter(b=>b.s===S.s&&b.type==='farm'&&b.done)){
    const herd=g.animals.filter(a=>a.s===S.s&&a.hx===g.cx(b)&&a.hy===g.cy(b)),range=FARM_STOCK[S.s?'pig':'chicken'];
    assert(herd.length>=range[0]&&herd.length<=range[1]);
    assert.equal(new Set(herd.map(a=>idx(a.x|0,a.y|0))).size,herd.length,'distinct real livestock starting locations');
  }
  const groups=new Map();for(const a of g.animals){let h=groups.get(a.pasture);if(!h)groups.set(a.pasture,h=[]);h.push(a);}
  for(let j=0;j<900;j++){
    g.time+=.05;g.stepAnimals(.05);
    for(const a of g.animals){
      const c=idx(a.x|0,a.y|0),d=Math.hypot(a.x-a.px,a.y-a.py);old.get(a.id).travel+=d;
      assert(d<=.8*.05+1e-9&&g.open(a.x|0,a.y|0)&&a.pasture.has(c)&&!g.plotMask()[c]);assert(Math.hypot(a.x-a.hx,a.y-a.hy)<=a.bound+1e-9);
      for(const b of groups.get(a.pasture))if(b.id>a.id){const sep=Math.hypot(a.x-b.x,a.y-b.y);closest[a.s]=Math.min(closest[a.s],sep);assert(sep>=(a.s?.68:.42)-.002,'livestock body overlap');}
    }
  }
  // Actual geometry cost at every maximum farm simultaneously is bounded.
  let n=0;const pen=new Pen(Object.fromEntries(['box','blob','drum','cone','pyr','glow','flat','crystal'].map(k=>[k,{add(m){assert(m.elements.every(Number.isFinite));n++;}}])));
  for(const a of g.animals)drawAnimal(pen,a,a.x,0,a.y,a.dir,g.time);
  assert(n<=896);worst=Math.max(worst,n);moved+=[...old.values()].filter(a=>a.travel>1).length;count+=old.size;
  assert.deepEqual(g.sides.map(S=>S.grain),grain,'livestock bodies add no free food');assert.deepEqual(g.sides.map(S=>g.census(S.s).army),census,'livestock are not soldiers');
}
assert(moved>=count*.95);
console.log({seeds,separated:closest,roaming:moved,total:count,maxFarmModelParts:worst});
