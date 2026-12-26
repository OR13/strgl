import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Sim} from '../src/sim.js';
import {WALL} from '../src/data.js';
import {Pen,drawBuilding} from '../src/models.js';
import {roofOf} from '../src/view.js';
const kinds=['box','blob','drum','cone','pyr','glow','flat','crystal'];
function capture(b,base=0,t=0){const parts=[],p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){parts.push({k,m:m.clone(),c:c.getHexString()});}}])));drawBuilding(p,b,t,0,null,base);return parts;}
const bounds=parts=>{const box=new THREE.Box3();for(const o of parts)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5])box.expandByPoint(new THREE.Vector3(i,j,k).applyMatrix4(o.m));return box;};
for(const s of [0,1])for(const mask of Array.from({length:16},(_,i)=>i))for(const axis of [0,1]){
 const b={id:12,s,type:'wall',x:20,y:10,w:1,h:1,wallLinks:mask,wallAxis:axis,done:true,progress:1,hp:WALL.hp,max:WALL.hp};
 const base=.20,parts=capture(b,base,1),again=capture(b,base,100);
 assert.deepEqual(parts.map(o=>[o.k,o.c,o.m.toArray()]),again.map(o=>[o.k,o.c,o.m.toArray()]),'stable seeded art, no time shimmer');
 const box=bounds(parts),m=mask||(axis===0?3:12);
 assert(parts.length<=34&&parts.every(o=>o.m.toArray().every(Number.isFinite)));
 assert(box.min.x>=b.x-.025&&box.max.x<=b.x+1.025&&box.min.z>=b.y-.025&&box.max.z<=b.y+1.025);
 assert(Math.abs(box.min.y-base)<.025&&box.max.y<=base+roofOf(b)+.01,'ground and real pick height');
 const ext=[box.max.x-b.x,b.x+1-box.min.x,box.max.z-b.y,b.y+1-box.min.z];
 for(let i=0;i<4;i++){if(m&(1<<i))assert(ext[i]>=.99,'connected arm touches actual neighboring edge');else assert(ext[i]<.95,'no phantom arm to an empty neighbor');}
 if(s){
  // Actual upright timber is the silhouette, rather than a low rail fence.
  const posts=parts.filter(o=>{if(o.k!=='box')return false;const sc=new THREE.Vector3().setFromMatrixScale(o.m);return sc.y>=1.22&&sc.x<=.29&&sc.z<=.29;});
  assert.equal(posts.length,1+2*[1,2,4,8].filter(bit=>m&bit).length,'two tall upright stakes to every actual link');
  assert(box.max.y-base>=1.64&&roofOf(b)===1.75,'higher palisade pick contract');
  assert(parts.filter(o=>{const sc=new THREE.Vector3().setFromMatrixScale(o.m);return o.k==='cone'&&sc.y>=.23;}).length===posts.length,'each upright has a sharpened tip');
 }else assert.equal(roofOf(b),1.30,'limestone remains unchanged');
 const damaged=capture({...b,hp:b.max*.34},base);
 assert.notDeepEqual(parts.map(o=>o.m.toArray()),damaged.map(o=>o.m.toArray()),'visible damage on actual HP');
 const mid=bounds(capture({...b,done:false,progress:.36,hp:b.max*.36},base));
 assert(mid.max.y<box.max.y&&mid.min.y>=base-.025,'building scaffold fits paid cell and grows');
}
let built=0,connected=0;
for(const seed of [3,7,23,73]){
 const g=new Sim({seed,wildlife:false,startingHeroes:false,startingTowers:false,watchDevelopment:false});g.time=200;
 for(const s of [0,1]){
  g.place(s,'barracks',0,true);g.place(s,'tavern',0,true);const S=g.sides[s];S.gold=S.wood=S.stone=1e4;
  for(let i=0;i<3;i++){
   const b=g.orderWall(s,g.wallSite(s));assert(b&&!b.done);
   const early=capture(b);assert(early.length>0);
   const ws=g.units.filter(u=>u.s===s&&u.type==='worker'&&u.hp>0);
   for(const u of ws){g.resumeGather(u);u.state='gather';u.kind='wood';u.carry=0;u.cover=0;u.errand=null;u.social=null;u.care=null;}
   g.assignWall(S,ws,g.buildings.filter(b=>b.s===s),null);
   const worker=ws.find(w=>w.site===b&&w.state==='build');assert(worker);
   for(let j=0;j<900&&!b.done;j++)g.stepWorker(worker,.05);assert(b.done);
   const full=capture(b);assert(bounds(full).max.y>bounds(early).max.y);
   g.resumeGather(worker);g.time+=WALL.gap+1;built++;if(b.wallLinks)connected++;
  }
 }
}
assert.equal(built,24);assert(connected>8);console.log({topologyFixtures:64,paidWorkerBuilt:built,connected});
