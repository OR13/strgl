import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {JOBS,BUILDINGS,TECH,HOTKEYS,TECH_IDS} from '../src/data.js';
import {W,TREE,OPEN,idx} from '../src/map.js';
const J=JOBS.forestry;
assert.equal(new Set(Object.values(HOTKEYS)).size,TECH_IDS.length);
function scene(seed,s){
 const g=new Sim({seed}),S=g.sides[s];g.waveAt=1e9;g.social.quiet=true;
 for(const Z of g.sides){Z.think=1e9;Z.gold=Z.wood=Z.grain=1000;Z.gems=30;}
 assert.equal(g.canBuild(s,'forestry'),false);
 S.tech.add('t1');const mill=g.place(s,'mill',0,true);
 if(s===0)assert.ok(g.buyAt(s,mill,'t5'));assert.ok(g.buyAt(s,mill,'t8'));const b=g.build(s,'forestry');
 assert.ok(b&&!b.done);assert.equal(g.build(s,'forestry'),null);
 const worker=g.units.find(u=>u.type==='worker'&&u.s===s);Object.assign(worker,{state:'build',site:b,kind:'wood'});
 for(let i=0;i<2000&&!b.done;i++){g.time+=.05;g.stepWorker(worker,.05);}
 assert.ok(b.done,'paid site never built');
 // Pick an actual tree from the nearby forest for harvesting.
 let cell=null;
 const trees=[...g.wood.keys()].sort((a,k)=>Math.hypot(a%W-b.x,(a/W|0)-b.y)-Math.hypot(k%W-b.x,(k/W|0)-b.y));
 for(const c of trees.slice(0,150)){
   if((c%W<W/2)!==(s===0))continue;
   g.map.cells[c]=OPEN; g.wood.delete(c);g.stumps.set(c,{s,at:g.time});g.changed();
   const ok=g.forestPick(s,b)===c;g.stumps.delete(c);g.wood.set(c,70);g.map.cells[c]=TREE;g.changed();
   if(ok){cell=c;break;}
 }
 assert.ok(cell!=null,'no safe stump site '+seed+' side '+s);
 // Final actual cut leaves a real persistent stump and a paid gatherer carries the last finite unit of wood.
 let spot=null;
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const x=cell%W+dx,y=(cell/W|0)+dy;if(g.open(x,y)){spot=[x+.5,y+.5];break;}}
 assert.ok(spot);g.wood.set(cell,1);Object.assign(worker,{x:spot[0],y:spot[1],state:'gather',site:null,tree:cell,kind:'wood',timer:0,carry:0});
 for(let k=0;k<150&&g.wood.has(cell);k++)g.stepWorker(worker,.05);
 assert.equal(g.wood.has(cell),false);assert.equal(g.stumps.get(cell).s,s);assert.equal(g.map.cells[cell],OPEN);assert.equal(worker.carry,1);
 // A separate worker can staff the forestry; no tree appears until one worker walks there and completes paid planting.
 const planter=g.units.find(u=>u.type==='worker'&&u.s===s&&u!==worker);
 Object.assign(planter,{state:'job',job:b,cargo:null,kind:'wood'});return {g,S,b,cell,planter,s};
}
for(const [seed,s] of [[3,0],[7,1],[19,0],[23,1]]){
 const {g,S,b,cell,planter}=scene(seed,s),before=[S.gold,S.wood],oldRev=g.forestRev;
 for(let i=0;i<2000&&!g.saplings.has(cell);i++){
   g.time+=.05;g.stepJob(planter,.05);g.stepForest(.05);
 }
 assert.ok(g.saplings.has(cell),seed+' seed was not planted');assert.deepEqual([S.gold,S.wood],[before[0]-J.gold,before[1]-J.wood]);assert.equal(g.map.cells[cell],OPEN);assert.equal(g.wood.has(cell),false);
 // Don't grow a tree on a worker: maturity waits until the cell is free.
 planter.x=cell%W+.5;planter.y=(cell/W|0)+.5;
 g.stepForest(J.grow+1);assert.ok(g.saplings.has(cell));assert.ok(!g.wood.has(cell));
 const spot=g.door(b);planter.x=spot.x;planter.y=spot.y;for(const u of g.units.filter(u=>u!==planter&&idx(u.x|0,u.y|0)===cell)){u.x=spot.x;u.y=spot.y;}
 g.stepForest(.05);
 assert.equal(g.map.cells[cell],TREE);assert.equal(g.wood.get(cell),J.timber);assert.ok(!g.stumps.has(cell)&&!g.saplings.has(cell));assert.equal(g.forestRev,oldRev+1);
 assert.equal(g.events.filter(e=>e.type==='regrow'&&e.cell===cell).length,1);
}
{
 const {g,S,b,cell,planter}=scene(3,0),before=[S.gold,S.wood];
 for(let i=0;i<2000&&!planter.cargo;i++){g.time+=.05;g.stepJob(planter,.05);}
 assert.equal(planter.cargo?.kind,'seed');g.release(planter);assert.deepEqual([S.gold,S.wood],before);g.release(planter);assert.deepEqual([S.gold,S.wood],before);
}
{
 const {g,S,b,cell,planter}=scene(3,0);
 g.streetPlan[cell]=1;assert.equal(g.forestPick(0,b),null);
 g.saplings.set(cell,{s:0,age:J.grow,duration:J.grow});g.stepForest(.05);
 assert.ok(!g.saplings.has(cell)&&g.stumps.has(cell)&&!g.wood.has(cell));assert.equal(g.map.cells[cell],OPEN);
}
console.log('Forestry: paid mill research/site/worker harvest and planting; real stump/seed/finite maturation; no trapped worker/path blocking; refund once; four seeds and both factions');
