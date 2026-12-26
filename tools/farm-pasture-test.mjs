import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {FARM_YIELD, BUILDINGS, RULES, RESOURCES} from '../src/data.js';
import {FARM_PASTURE, W, idx, PLOTS} from '../src/map.js';

if(!process.argv.includes('--economy-only')){
let minimum=Infinity, room=Infinity;
for(let seed=1;seed<=40;seed++){
 const g=new Sim({seed}),M=g.map,L=g.layout,yes=new Map();
 assert.ok(L.evilGraph,'the winding Evil town survives');
 for(const S of g.sides){
  const s=S.s;
  for(const [t,plots]of Object.entries(L.plots[s]))for(let i=0;i<plots.length;i++)if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===i))g.place(s,t,i,true);
  const farms=L.plots[s].farm;assert.equal(farms.length,PLOTS.farm.length);
  for(let i=0;i<farms.length;i++)for(let j=0;j<i;j++){
   const d=Math.hypot(farms[i][0]-farms[j][0],farms[i][1]-farms[j][1]);
   assert.ok(d>=FARM_PASTURE.separation);minimum=Math.min(minimum,d);
  }
 }
 const R=g.region();
 for(const S of g.sides)for(const [n,p]of L.farmPastures[S.s].entries()){
  const [x,y]=L.plots[S.s].farm[n],door=idx(x+1,y+2);
  assert.ok(g.open(x+1,y+2)&&R[door]===g.mainRegion,'farm door');
  let free=0;for(const i of p){yes.set(i,(yes.get(i)||0)+1);assert.ok(g.homeBan()[i],'no future house or planted tree in the grazing area');if(g.open(i%W,i/W|0)&&R[i]===g.mainRegion)free++;}
  assert.ok(free>=39,'each farm has a broad genuine connected grazing ring');room=Math.min(room,free);
 }
 for(const S of g.sides)for(const [n,p]of L.farmPastures[S.s].entries()){
  const exclusive=p.filter(i=>yes.get(i)===1&&g.open(i%W,i/W|0));
  assert.ok(exclusive.length>=29,'each pasture keeps substantial individual grazing ground');
  for(let j=0;j<n;j++)assert.ok(p.filter(i=>L.farmPastures[S.s][j].includes(i)).length<=FARM_PASTURE.shared,'only small open fringes may overlap');
 }
 for(const b of g.buildings){const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&R[idx(d.x|0,d.y|0)]===g.mainRegion,`all doors: ${seed} ${b.type}`);}
}
console.log('40 fully built valleys; all nearby pasture centers >=',minimum.toFixed(2),'and at least',room,'reachable grazing tiles.');
const g=new Sim({seed:7});
for(const S of g.sides){const s=S.s;for(let n=1;n<PLOTS.farm.length;n++)g.place(s,'farm',n,true);}
g.stepAnimals(.05);const old=new Map(g.animals.map(a=>[a.id,[a.x,a.y]])),moved=new Set();
for(let n=0;n<1800;n++){g.time+=RULES.tick;g.stepAnimals(RULES.tick);for(const a of g.animals){
 assert.ok(Math.hypot(a.x-a.hx,a.y-a.hy)<=FARM_PASTURE.radius+.01,'stays inside its home pasture');
 assert.ok(g.open(a.x|0,a.y|0),'never through a building or tree');
 const [x,y]=old.get(a.id);if(Math.hypot(x-a.x,y-a.y)>.9)moved.add(a.id);
}}
assert.ok(moved.size>=g.animals.length*.90,'animals actually use the space');
console.log(g.animals.length,'stocked animals,',moved.size,'walked around their home pastures.');
}

// Naturally funded building and training: reduced farm output and capacity must encourage expansion,
// not leave either faction with a hungry, unstaffed town.
assert.equal(BUILDINGS.farm.food,4);
assert.ok(FARM_YIELD.base<1.2&&FARM_YIELD.mill===FARM_YIELD.base*1.25);
for(const seed of [3,7,9]){
 const g=new Sim({seed}),farms=[0,0],waves=[0,0],peak=[0,0],starts=[0,0];
 for(const S of g.sides){const c=g.census(S.s);assert.equal(c.cap,16);assert.ok(c.food<=c.cap);}
 const build=g.build.bind(g),recruit=g.recruit.bind(g);
 g.build=(s,t)=>{const S=g.sides[s],before=[S.gold,S.wood],ok=build(s,t);if(t==='farm'&&ok){assert.equal(before[0]-S.gold,BUILDINGS.farm.gold);assert.equal(before[1]-S.wood,BUILDINGS.farm.wood);farms[s]++;}return ok;};
 g.recruit=(s,b,type,queue)=>{const S=g.sides[s],price=g.unitCost(s,type),before=RESOURCES.map(k=>S[k]),ok=recruit(s,b,type,queue);
   if(ok&&type!=='worker')starts[s]++;for(const [i,k]of RESOURCES.entries())assert.ok(Math.abs(before[i]-S[k]-(ok?price[k]:0))<1e-7);return ok;};
 // The longer hero challenge can deliberately postpone a wave; allow eight minutes while checking
 // paid expansion, workers, and at least two actual waves rather than crediting a queued assault.
 for(let n=0;n<480*20&&g.winner<0;n++){
  g.step();for(const e of g.events)if(e.type==='wave')waves[e.s]++;g.events.length=0;
  for(const S of g.sides){const s=S.s,c=g.census(s);peak[s]=Math.max(peak[s],c.army);assert.ok(c.army<=RULES.armyCap&&c.workers<=g.workerCap(s));assert.ok(S.grain>=-1e-6);}
 }
 for(const S of g.sides){const s=S.s,c=g.census(s);
  assert.ok(farms[s]>=1&&g.buildings.filter(b=>b.s===s&&b.type==='farm'&&b.done).length>=2,'a farmer paid for and raised a second pasture');
  assert.ok(c.workers>=8&&starts[s]>=6&&waves[s]>=2&&peak[s]>=3,'the growing town still has a working economy and sends patrols');
 }
 console.log({seed,paidFarms:farms,standingFarms:g.sides.map(S=>g.buildings.filter(b=>b.s===S.s&&b.type==='farm'&&b.done).length),paidTroops:starts,peak,waves});
}
