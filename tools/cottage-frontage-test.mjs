import assert from 'node:assert/strict';
import {Sim,PAVE,TOWN_LOTS} from '../src/sim.js';
import {HOMES} from '../src/data.js';
import {W,H,MID,idx} from '../src/map.js';
let branches=0,paid=0,homes=0;
for(const seed of [1,2,3,4,5,6,7,8]){
 const g=new Sim({seed,startingHeroes:false,startingTowers:false});g.waveAt=1e9;g.social.quiet=true;
 for(const S of g.sides){S.think=1e9;S.gold=S.wood=S.stone=1e4;}
 for(const s of [0,1]){
   const S=g.sides[s];for(const t of TOWN_LOTS)g.place(s,t,0,true);
   // Establish an occupied neighborhood; select a later gap that actually requires a branch where possible.
   let at=g.homeSite(s);
   for(let i=0;i<7&&at&&at.access.length===1;i++){
     const existing=g.buildHome(s);assert.ok(existing);Object.assign(existing,{done:true,progress:1,hp:existing.max});g.planStreet(existing);at=g.homeSite(s);
   }
   const charges=[S.gold,S.wood],before=g.street.slice(),b=g.buildHome(s);assert.ok(b&&at,'home on connected street');homes++;
   assert.deepEqual([S.gold,S.wood],[charges[0]-HOMES.gold,charges[1]-HOMES.wood]);assert.deepEqual(g.street,before,'a home creates no instant paving');
   const door=g.door(b),c=idx(door.x|0,door.y|0),chain=[];let k=c;
   while(!g.square[k]){assert.ok(k>=0&&chain.length<W*H&&!chain.includes(k));chain.push(k);const p=g.streetParent[k];assert.ok(p>=0&&Math.abs(k%W-p%W)+Math.abs((k/W|0)-(p/W|0))===1);assert.ok(g.open(k%W,k/W|0));k=p;}
   assert.equal(k%W<MID,s===0,'street ends in own civic square');assert.ok(at.access.length<=HOMES.approach+1);branches+=at.access.length>1?1:0;
   // The site queues its exact connected street before work; it cannot finish ahead of that access.
   const builder=g.units.find(u=>u.s===s&&u.type==='worker');Object.assign(builder,{state:'build',site:b,carry:0});
   for(let i=0;i<1600&&!b.done&&b.progress<.9;i++){g.step();g.events.length=0;}
   if(!g.street[c])assert.ok(!b.done&&b.progress<=.900001);
   // A real paver spends its labour at each tile; queued street is never a cosmetic shortcut.
   const crew=g.units.find(u=>u.s===s&&u.type==='worker'&&u!==builder);let count=0;
   while(S.paveQ.length){
     const next=S.paveQ[0],p=g.streetParent[next],stone=S.stone;assert.ok(g.street[p]);
     Object.assign(crew,{state:'pave',x:p%W+.5,y:(p/W|0)+.5,timer:0,paveCell:null});
     for(let i=0;i<100&&!g.street[next];i++)g.stepPave(crew,.1);
     assert.equal(g.street[next],1);assert.equal(S.stone,stone-PAVE.stone);count++;
   }
   assert.ok(g.street[c]);paid+=count;
   if(!b.done){Object.assign(builder,{state:'build',site:b});for(let i=0;i<1600&&!b.done;i++){g.step();g.events.length=0;}}
   assert.ok(b.done&&g.streetReady(b),'home completed only after its own access');
 }
}
assert.ok(branches>0&&paid>0);console.log(`${homes} paid, actual worker-built homes on eight seeds, ${branches} local branch reservations, ${paid} real stone tiles laid by workers.`);
