import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,idx,OPEN} from '../src/map.js';
let min=Infinity,max=0,span=0,fair=0,total=[0,0];
for(let seed=1;seed<=100;seed++){
 const g=new Sim({seed,wildlife:false,startingHeroes:false}),T=g.map.terrain,L=g.layout,distances=[];
 for(const s of [0,1]){
  const S=g.sides[s],K=S.keep,gate=g.rearGate(S),f=g.fieldTo(gate),mines=[S.mine,S.gemMine,S.stoneMine],d=[];
  for(const M of mines){
   const x=g.cx(M),y=g.cy(M),rear=s?W-x:x;
   assert(y-.5>=T.ridge(x)+.7&&T.flank(x,y)>.55,'no top range shaft');
   assert(rear<=15&&Math.abs(s?x-(K.x+K.w):K.x-x)>=20,'rear flank and twenty-cell clearance');
   assert.equal(T.mountain(x,y),0,'usable flat mouth');
   for(const N of mines)if(N!==M){
     const v=Math.hypot(x-g.cx(N),y-g.cy(N));assert(v>=6.5&&v<=24,'clustered distinct entrances');span=Math.max(span,v);
   }
   const mouth=idx(M.x,M.y+2);assert(g.open(M.x,M.y+2));assert.equal(g.map.cells[mouth],OPEN);
   const cost=f[mouth];assert(cost<1e9,'connected rear gate');d.push(cost);
   min=Math.min(min,cost/10);max=Math.max(max,cost/10);total[s]+=cost;
   // No prepainted paving on the access corridor; new ore tracks are worn by actual traversals.
   assert(L.mineTracks[s].includes(mouth));assert.equal(g.street[mouth],0);
   for(const p of [...g.layout.harbor[s].track,...Object.values(g.layout.harbor[s].piers).flat()])assert(!L.mineTracks[s].includes(p),'harbor access never overlaps mineral corridor');
  }
  distances.push(d);
 }
 for(let k=0;k<3;k++){const d=Math.abs(distances[0][k]-distances[1][k])/10;assert(d<15,`balanced ore access at seed ${seed}, mine ${k}: ${d}`);fair=Math.max(fair,d);}
}
assert(fair<15);
// The scalloped shoulder now projects inward, retaining twenty-cell clearance from each castle's rear wall.
assert(total.every(n=>n/3000>=23&&n/3000<=30.5),'shortened actual worker routes, not a relocated visual prop');
assert(Math.abs(total[0]-total[1])/Math.min(...total)<.05,'symmetric average haul lengths');
for(const seed of [1,7,19])for(const s of [0,1]){
 const g=new Sim({seed,wildlife:false,startingHeroes:false}),S=g.sides[s],gate=g.rearGate(S),w=g.units.find(u=>u.s===s&&u.type==='worker');g.social.quiet=true;
 for(const kind of ['gold','gems','stone']){
  const before=S[kind],mine=g.mineOf(S,kind);Object.assign(w,{state:'gather',kind,carry:0,timer:0,x:gate.x,y:gate.y,px:gate.x,py:gate.y});
  let loaded=false;
  for(let i=0;i<3600&&S[kind]===before;i++){
   g.time+=.05;const x=w.x,y=w.y;w.px=x;w.py=y;g.stepWorker(w,.05);g.stepWear(.05);
   assert(Math.hypot(w.x-x,w.y-y)<.22,'physical haul without teleport');
   if(w.carry){loaded=true;assert.equal(S[kind],before,'no ore credits before delivery');}
  }
  assert(loaded&&S[kind]>before,'actual mined load delivered');assert(Math.hypot(w.x-gate.x,w.y-gate.y)<=.35,'delivery at rear gate');
  assert(g.layout.mineTracks[s].some(i=>[.25,.5,.75].some(dx=>[.25,.5,.75].some(dy=>g.wearAt(i%W+dx,(i/W|0)+dy)>0))),'real footsteps create worn paths');
  assert.equal(g.street[idx(mine.x,mine.y+2)],0,'mine still unpaved');
 }
}
console.log({seeds:100,minHaul:min,maxHaul:max,maxClusterSpan:span,maxSideDifference:fair,meanHaul:total.map(x=>x/3000),actualHauls:18});
