import assert from 'node:assert/strict';
import {Sim,TOWN_LOTS} from '../src/sim.js';
import {BUILDINGS,FARM_YIELD} from '../src/data.js';
import {W,idx,OPEN} from '../src/map.js';
assert.equal(BUILDINGS.mill.w*BUILDINGS.mill.h,6);assert.ok(!TOWN_LOTS.includes('mill'));
let minFarm=Infinity,maxFarm=0;
for(let seed=1;seed<=24;seed++){
 const g=new Sim({seed}),L=g.layout,streets=new Set(L.streets),crop=new Set(),pasture=new Set(L.farmPastures.flat(2));
 for(const S of g.sides){const s=S.s;
  for(const [type,plots]of Object.entries(L.plots[s]))for(let n=0;n<plots.length;n++)if(!g.buildings.some(b=>b.s===s&&b.type===type&&b.slot===n))g.place(s,type,n,true);
  const b=g.finished(s,'mill'),door=g.door(b),i=idx(door.x|0,door.y|0),K=S.keep;assert.ok(Math.hypot(b.x+b.w/2-K.x-K.w/2,b.y+b.h/2-K.y-K.h/2)>=8);
  assert.ok(!streets.has(i)&&!g.street[i]&&g.streetParent[i]<0&&g.planStreet(b)===0,'rural entrance, not civic pavement');
  const d=Math.min(...L.plots[s].farm.map(([x,y])=>Math.hypot(b.x+b.w/2-x-1,b.y+b.h/2-y-1)));assert.ok(d>=4&&d<=12,'rural mill near pasture');minFarm=Math.min(minFarm,d);maxFarm=Math.max(maxFarm,d);
  for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++){const k=idx(x,y);assert.equal(g.block[k],b.id);assert.ok(!pasture.has(k)&&!streets.has(k));}
  for(const i of L.millTracks[s])assert.ok(g.open(i%W,i/W|0)&&!pasture.has(i)&&g.homeBan()[i]);
  for(const [n,cells]of L.farmCrops[s].entries()){
    assert.ok(cells.length>=3&&cells.length<=4);for(const i of cells){assert.ok(!crop.has(i)&&L.farmPastures[s][n].includes(i)&&g.homeBan()[i]&&g.open(i%W,i/W|0));crop.add(i);}
  }
 }
 const R=g.region();for(const b of g.buildings){const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&R[idx(d.x|0,d.y|0)]===g.mainRegion,`reachable ${b.type}, seed ${seed}`);}
}
assert.equal(FARM_YIELD.mill,FARM_YIELD.base*1.25,'no free increase from decorative crops');
console.log(`24 fully built valleys; mill-to-nearest-farm ${minFarm.toFixed(2)}–${maxFarm.toFixed(2)} cells, all cotton/vegetable/fungus beds and mill dirt routes genuinely open, no civic mill paving.`);
