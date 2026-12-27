import assert from'node:assert/strict';
import{Sim}from'../src/sim.js';
import{W,OPEN,idx,riverX,shoreDist,distToLane,standEdge}from'../src/map.js';
import{evilRiverWoodPlan,drawEvilRiverWrack}from'../src/shore.js';
import{View,FIXED_CAP,groundY}from'../src/view.js';
let totalTrees=0,totalWrack=0,minBlob=Infinity,minBox=Infinity;
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed}),T=g.map.terrain,pre=g.map.cells.slice(),block=g.block.slice(),n={box:0,cone:0,pyr:0,drum:0,blob:0,glow:0,flat:0,crystal:0},p={at(){return p},span(){return p},bend(){return p},flat(){return p},box(){n.box++;return p},glow(){n.glow++;return p},put(k){n[k]++;return p}};
 // The actual view computes all live art reservations before creating the cached plan.
 View.prototype.plant.call({sim:g,fpen:p,fixed:{}});
 const plan=evilRiverWoodPlan(g.map,null,[],[]);
 assert.equal(evilRiverWoodPlan(g.map,null,[],[]),plan);
 assert(plan.trees.length>=3&&plan.trees.length<=10&&plan.wrack.length>=8&&plan.wrack.length<=16);
 const h=g.layout.harbor[1];for(const a of [...plan.trees,...plan.wrack]){
  const {x,z}=a;assert(g.map.cells[idx(x|0,z|0)]===OPEN&&g.open(x|0,z|0)&&x>riverX(z)+1&&!T.sea(x,z));
  assert(distToLane(x,z)>=3.85&&standEdge(x,z)>=1.5);
  assert(['dock','shipyard','navy'].every(k=>Math.hypot(x-h[k][0]-1.4,z-h[k][1]-1)>=2.5));
  const d=a.coast?T.shoreY(x)-z:shoreDist(x,z);assert(d>=.12&&d<=4.8);
 }
 assert(plan.trees.every(a=>plan.trees.every(b=>a===b||Math.hypot(a.x-b.x,a.z-b.z)>=3.0-1e-7)));
 const roots=[],parts=[],q={at(x,y,z){roots.push([x,y,z]);return q},box(...a){parts.push(a);return q}};drawEvilRiverWrack(q,plan,(x,z)=>groundY(T,x,z));
 assert.equal(parts.length,plan.wrack.length*4);roots.forEach(([x,y,z])=>assert.equal(y,groundY(T,x,z)));
 assert.deepEqual(g.map.cells,pre);assert.deepEqual(g.block,block);
 assert(n.box<FIXED_CAP*.9);for(const k of ['cone','pyr','drum','blob'])assert(n[k]<(FIXED_CAP>>1)*.9,k+' '+n[k]);
 minBox=Math.min(minBox,FIXED_CAP*.9-n.box);minBlob=Math.min(minBlob,(FIXED_CAP>>1)*.9-n.blob);totalTrees+=plan.trees.length;totalWrack+=plan.wrack.length;console.log(seed,plan.trees.length,plan.wrack.length,n.box,n.blob);
}
console.log({totalTrees,totalWrack,minBox,minBlob});
