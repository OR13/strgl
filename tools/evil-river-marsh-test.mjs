import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {shore,evilRiverMarsh,evilRiverMarshPlan,evilRiverMarshProfile} from '../src/shore.js';
import {W,H,OPEN,idx,riverX,shoreDist,distToLane,standEdge,isleHalf} from '../src/map.js';
import {View,FIXED_CAP,groundY} from '../src/view.js';
let total=0,low=Infinity,high=0,minBox=Infinity,minBlob=Infinity;
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed}),T=g.map.terrain,before=g.map.cells.slice(),block=g.block.slice(),nothing={at(){},box(){},put(){}};
 const prior=shore(nothing,g.map,(x,z)=>groundY(T,x,z)),plan=evilRiverMarshPlan(g.map,prior);
 assert.equal(evilRiverMarshPlan(g.map,prior),plan,'static placement plan cache');
 assert.ok(plan.length>=25&&plan.length<=47&&plan.filter(a=>a.inner).length>=8&&plan.filter(a=>!a.inner&&a.z>58).length>=2);
 const copy=new Sim({seed}),other=evilRiverMarshPlan(copy.map,shore(nothing,copy.map,(x,z)=>groundY(copy.map.terrain,x,z)));assert.deepEqual(plan,other,'deterministic independent seed replay');
 const kinds=new Set();
 for(const a of plan){
   const {x,z}=a,d=shoreDist(x,z);assert(x>riverX(z)+.6&&d>=.10&&d<=2.35&&g.map.cells[idx(x|0,z|0)]===OPEN);
   assert(distToLane(x,z)>=3.85&&standEdge(x,z)>=1.35&&T.mountain(x,z)<=.19&&z<=T.shoreY(x)-1.7);
   assert(!prior.some(b=>Math.hypot(x-b[0],z-b[1])<.52)&&plan.every(b=>b===a||Math.hypot(x-b.x,z-b.z)>=.70-1e-7));
   kinds.add(a.kind);
 }
 assert.equal(kinds.size,3);
 for(const inner of [false,true]){const wet=Array.from({length:H},(_,z)=>evilRiverMarshProfile(z,inner,seed));assert(wet.some(x=>x<.08)&&wet.some(x=>x>.8),'patches have open/dense variation');}
 const calls=[],p={at(x,y,z){calls.push(['at',x,y,z]);},box(...a){calls.push(['box',...a]);},put(...a){calls.push(['put',...a]);}};
 evilRiverMarsh(p,g.map,(x,z)=>groundY(T,x,z),prior);
 const roots=calls.filter(a=>a[0]==='at');assert.equal(roots.length,plan.length);
 roots.forEach((r,i)=>assert.equal(r[2],groundY(T,plan[i].x,plan[i].z),'root sample identical to terrain'));
 assert.ok(calls.every(a=>a[0]!=='put'||a[1]==='drum'),'no new blob or other constrained batch');
 assert(calls.length-roots.length<=plan.length*12);
 const n={box:0,cone:0,pyr:0,drum:0,blob:0,glow:0,flat:0,crystal:0},pen={at(){return pen;},span(){return pen;},bend(){return pen;},flat(){return pen;},box(){n.box++;return pen;},glow(){n.glow++;return pen;},put(k){n[k]++;return pen;}};
 View.prototype.plant.call({sim:g,fpen:pen,fixed:{}});
 assert.ok(n.box<FIXED_CAP*.9);for(const k of ['cone','pyr','drum','blob'])assert.ok(n[k]<(FIXED_CAP>>1)*.9,k+' '+n[k]);
 assert.deepEqual(g.map.cells,before);assert.deepEqual(g.block,block);
 minBox=Math.min(minBox,FIXED_CAP*.9-n.box);minBlob=Math.min(minBlob,(FIXED_CAP>>1)*.9-n.blob);total+=plan.length;low=Math.min(low,plan.length);high=Math.max(high,plan.length);
 console.log({seed,clusters:plan.length,inner:plan.filter(a=>a.inner).length,parts:calls.length-roots.length,box:n.box,blob:n.blob});
}
console.log({total,min:low,max:high,minBoxHeadroom:minBox,minBlobHeadroom:minBlob});
