import assert from 'node:assert/strict';
import {Sim,PAVE,MINING} from '../src/sim.js';
import {BUILDINGS,RESOURCES} from '../src/data.js';
import {W,idx} from '../src/map.js';
const tick=(g,secs,until)=>{for(let i=0;i<secs*20;i++){g.step();if(until?.())return true;g.events.length=0;}return !!until?.();};
const room=(seed,s)=>{const g=new Sim({seed,human:s,watchDevelopment:false,startingHeroes:false,startingTowers:false,wildlife:false}),S=g.sides[s];
 g.social.quiet=true;g.waveAt=1e9;g.sides.forEach(z=>z.think=1e9);Object.assign(S,{gold:1500,wood:1000,grain:200,stone:0,gems:30});
 for(let i=0;i<4;i++)g.spawn(s,'worker',S.keep);
 for(const u of g.units.filter(u=>u.s===s&&u.type==='worker'))Object.assign(u,{state:'gather',kind:'gold',carry:0,timer:0});
 return {g,S};};
let tested=0;
for(const [seed,s]of [[3,0],[7,1],[9,0]]){
 const {g,S}=room(seed,s),money=RESOURCES.map(k=>S[k]),b=g.build(s,'barracks');
 assert.ok(b&&!b.done&&b.accessDoor!=null);
 for(const [i,k]of RESOURCES.entries())assert.equal(money[i]-S[k],BUILDINGS.barracks[k]||0,'full hall cost paid once');
 const branch=g.streetBranch(b.accessDoor);assert.ok(branch.length,'an actual unlaid branch initially requires labor');
 assert.equal(S.accessPending,true);assert.ok(branch.every(c=>g.streetPlan[c]&&!g.street[c]));
 // Run a real builder to the shell cap, with no paver, no stone and town decisions paused.
 const worker=g.units.find(u=>u.s===s&&u.type==='worker');Object.assign(worker,{state:'build',site:b});
 for(let i=0;i<80*20&&b.progress<.9;i++){g.time+=.05;g.stepWorker(worker,.05);}
 assert.ok(b.progress>=.899&&b.progress<=.9+1e-8&&!b.done&&b.accessWaiting,'unlaid path stops final construction at the shell');
 g.stepWorker(worker,.05);assert.ok(worker.state!=='build','builder can return to workforce instead of deadlocking');
 assert.equal(S.stone,0,'building shell did not invent stone');
 const paid=[];let mineral=0;
 const pave=g.stepPave.bind(g);g.stepPave=(u,dt)=>{const t=g.streetRev,before=g.sides[u.s].stone,cell=g.sides[u.s].paveQ[0],parent=g.streetParent[cell],real=pave(u,dt);
   if(g.streetRev>t){assert.equal(before-g.sides[u.s].stone,PAVE.stone,'each laid tile paid real stone');assert.ok(g.street[parent]&&g.street[cell]);assert.ok(Math.hypot(u.x-(parent%W+.5),u.y-(Math.floor(parent/W)+.5))<.8,'worker physically at previous paving tile');paid.push(cell);}return real;};
 // Resume ordinary town decisions, real quarry work and the construction-access crew.
 S.think=0;
 for(let i=0;i<240*20&&!b.done;i++){g.step();for(const e of g.events)if(e.type==='mineDelivery'&&e.s===s&&e.kind==='stone')mineral+=e.amount;g.events.length=0;
   if(!g.streetReady(b))assert.ok(!b.done&&b.progress<=.900001);}
 assert.ok(b.done,'no stone shortage deadlock '+seed);assert.ok(mineral>=MINING.stone.least,'stone actually arrived from quarry');assert.ok(branch.every(c=>g.street[c]&&paid.includes(c)),'every required tile physically paid before completion');
 tested+=branch.length;
 if(seed===3){const range=g.build(s,'range');assert.ok(range&&range.accessDoor!=null);const next=g.streetBranch(range.accessDoor);assert.ok(next.length,'a second type needs further street extension');
  for(let i=0;i<180*20&&!range.done;i++){g.step();if(!g.streetReady(range))assert.ok(!range.done&&range.progress<=.900001);g.events.length=0;}
  assert.ok(range.done&&next.every(c=>g.street[c]&&paid.includes(c)),'second paid hall completes only after its own newly paved connected branch');tested+=next.length;
 }
 console.log({seed,s,branch:branch.length,complete:g.time.toFixed(1),realQuarry:Math.round(mineral)});
 // Mills and forest farms are explicitly earthen, not fake stone dependencies.
 const mill=g.build(s,'mill');assert.ok(mill&&mill.accessDoor==null);
}
console.log('Physically delivered stone and completed required branch tiles',tested);
// Cottages reserve a rooted branch before the first hammer; cancel only unpaid exclusive tiles if razed.
{
 const {g,S}=room(7,0);S.stone=100;
 for(const t of ['barracks','tavern','forge','range'])g.place(0,t,0,true);
 let home=null,branch=[];
 for(let k=0;k<5;k++){const b=g.buildHome(0);if(!b)break;const q=g.streetBranch(b.accessDoor);if(q.length){home=b;branch=q;break;}b.done=true;b.progress=1;}
 assert.ok(home&&branch.length,'a paid cottage requires newly laid street frontage');
 const remains=new Set();for(const root of S.streetOrders)for(const c of g.streetBranch(root)||[])remains.add(c);
 home.hp=0;g.reap();
 for(const c of branch)if(!remains.has(c))assert.ok(!g.streetPlan[c]&&!S.paveQ.includes(c)&&!g.street[c],'cancelled exclusive branch was not built');
 assert.ok(!S.accessPending);
 const again=g.buildHome(0);assert.ok(again&&again.accessDoor!=null);
 S.think=0;assert.ok(tick(g,180,()=>again.done),'reordered cottage is built');assert.ok(g.streetReady(again));
}
console.log('Cottage cancellation, connected rebuild, rural road exceptions passed.');
