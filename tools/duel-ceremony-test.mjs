import assert from 'node:assert/strict';
import {Sim, DUEL_RITUAL} from '../src/sim.js';
import {RULES, WORKFORCE} from '../src/data.js';
import {ISLE} from '../src/map.js';

for(const noFeast of [false,true]){
 const g=new Sim({seed:3,wildlife:!noFeast}),heroes=g.units.filter(u=>u.type==='champion');
 g.waveAt=1e9;g.social.quiet=true;
 for(const S of g.sides){
   S.think=1e9;S.wood=noFeast?0:200;
   for(let i=0;i<4;i++)g.spawn(S.s,'worker',S.keep);
   for(const u of g.units.filter(u=>u.s===S.s&&u.type==='worker'))Object.assign(u,{state:'gather',kind:'gold',carry:0,timer:0});
   const b=g.place(S.s,'barracks',0,true);
   for(let i=0;i<5;i++){const u=g.spawn(S.s,'melee',b);const z=g.standSlots(S.s)[i];Object.assign(u,{x:z.x,y:z.y,px:z.x,py:z.y,state:'guard'});}
 }
 // Starting on the correct arena seats is a deterministic fixture; all actual ceremony movement is simulated.
 heroes.forEach(u=>Object.assign(u,{x:ISLE.x+(u.s?.45:-.45),y:ISLE.y,state:'guard',rest:false,flee:false,hunt:null}));
 assert.ok(g.callDuel(0));const start=g.time,hp=heroes.map(h=>h.hp),spoken=[],walk=[0,0],visitors=new Map(),ate=[0,0],heroMeals=new Set(),counts=[];let finishedAt=null;
 let fought=false;
 for(let k=0;k<(DUEL_RITUAL.max+95)*20&&!fought;k++){
  const before=heroes.map(u=>[u.x,u.y]);g.step();
  for(const e of g.events){
   if(e.type==='duelMeal'&&heroes.some(h=>h.id===e.unit)){const h=heroes.find(h=>h.id===e.unit);assert.ok(h.watch&&Math.hypot(h.x-h.watch.x,h.y-h.watch.y)<.38,'hero ate at their own real stand');heroMeals.add(e.unit);}
   if(e.type==='duelFeastComplete'){finishedAt=g.time;assert.equal(heroMeals.size,2);}
   if(e.type==='duelCountdown'){assert.ok(finishedAt!=null&&g.time>finishedAt,'countdown follows complete feast');counts.push(e.value);}
   if(e.type==='duelTaunt')spoken.push({pattern:e.pattern,s:e.s,t:g.time});
   if(e.type==='duelWorkerInvite'){const u=g.units.find(u=>u.id===e.unit);assert.ok(u&&u.feastWorker&&u.watch&&!u.carry&&!u.cargo&&!u.meat);visitors.set(u.id,{u,kind:u.kind,x:u.x,y:u.y,walk:0});}
   if(e.type==='duelWorkerFeast')ate[e.s]++;
  }
  g.events.length=0;
  if(g.duel.phase==='fight'){fought=true;break;}
  for(const u of heroes){const [x,y]=before[u.s];walk[u.s]+=Math.hypot(u.x-x,u.y-y);assert.equal(u.hp,hp[u.s],JSON.stringify({t:g.time,phase:g.duel.phase,stage:g.duel.challenge?.ritual?.stage,seat:g.duel.seat.map(v=>v?.id),hero:u.id,at:[u.x,u.y],fed:g.duel.challenge?.consumers?.map(x=>[...x])}));if(['taunt','align','countdown'].includes(g.duel.challenge?.ritual?.stage))assert.ok(g.onIsle(u)&&g.sealed(u));assert.ok(Math.hypot(u.x-x,u.y-y)<.45,'hero walked, did not teleport');}
  for(const p of visitors.values()){const u=p.u;assert.equal(u.kind,p.kind);assert.ok(!u.carry&&!u.cargo&&!u.meat);p.walk+=Math.hypot(u.x-p.x,u.y-p.y);p.x=u.x;p.y=u.y;}
  for(const S of g.sides)assert.ok(g.census(S.s).town>=WORKFORCE.min,'the town keeps its working reserve');
 }
 assert.ok(fought,'real hunted or packed food completes a ritual');
 const ceremony=g.time-start;assert.ok(ceremony>=DUEL_RITUAL.min&&ceremony<=DUEL_RITUAL.max+95);
 assert.equal(heroMeals.size,2);assert.deepEqual(counts,[4,3,2,1]);assert.ok(finishedAt!=null&&g.time-finishedAt>DUEL_RITUAL.countdown);
 assert.equal(spoken.length,4);assert.equal(new Set(spoken.map(x=>x.pattern)).size,4);
 for(let i=1;i<spoken.length;i++){assert.ok(spoken[i].t-spoken[i-1].t>1.8);assert.notEqual(spoken[i].s,spoken[i-1].s);}
 assert.ok(walk.every(n=>n>5),'heroes walked to their feast and paced their halves');
 assert.equal(visitors.size,4,'two spare workers per side, no more');assert.ok([...visitors.values()].every(p=>p.walk>15),'workers walked to the actual stand');
 assert.ok(ate.every(n=>n>0),'real workers ate hunted or paid food: '+ate);
 assert.ok(g.duel.challenge.consumers.every((x,s)=>x.size>=2&&x.has(heroes[s].id)),'hero and at least one other distinct diner per faction before combat');
 assert.ok(!g.wild||g.wild.feasts.every(f=>!f)&&g.wild.spits.filter(p=>p.island).every(p=>p.raw<=.01),'hunting and cooking finished before combat');
 const L=g.wild?.islandLedger; if(L)for(const [s,p] of L.entries()){
   assert.ok(p.killed>0&&p.butchered>0&&p.delivered>0&&p.cooked>0&&p.eaten>0,'both sides actually hunted, delivered, cooked and ate before fighting: '+s+' '+JSON.stringify(p));
   assert.ok(p.eaten<=p.cooked+1e-9&&p.cooked<=p.delivered+1e-9&&p.delivered<=p.butchered+1e-9&&p.butchered<=p.killed+1e-9);
 }

 if(noFeast)g.closeChallenge(false);else{g.hurt(heroes[1],1e6,0,1,heroes[0]);g.reap();assert.equal(g.sides[0].duelWins,1);assert.equal(g.duel.phase,'idle');}
 g.duel.nextChallenge=1e9;
 for(const p of visitors.values())assert.ok(p.u.state==='return'&&!p.u.watch&&!p.u.feastWorker,'workers released regardless of retreat');
 for(let k=0;k<90*20&&[...visitors.values()].some(p=>p.u.state==='return');k++){g.step();g.events.length=0;}
 assert.ok([...visitors.values()].every(p=>p.u.state!=='return'&&p.u.kind===p.kind),'workers walked home and resumed the same gathering job');
 console.log({noFeast,ceremony,taunts:spoken.length,heroSteps:walk.map(Math.round),visitors:visitors.size,workerMeals:ate});
}

// Real challenge cancellation during travel also sends the invited workers safely home.
{
 const g=new Sim({seed:7,wildlife:false}),h=g.units.find(u=>u.s===1&&u.type==='champion');
 g.waveAt=1e9;g.social.quiet=true;
 for(const S of g.sides){S.think=1e9;for(let k=0;k<4;k++)g.spawn(S.s,'worker',S.keep);
  for(const u of g.units.filter(u=>u.s===S.s&&u.type==='worker'))Object.assign(u,{state:'gather',kind:'wood',carry:0,timer:0});}
 assert.ok(g.callDuel(1));for(let k=0;k<12*20;k++){g.step();g.events.length=0;}
 const visitors=g.units.filter(u=>u.feastWorker);assert.equal(visitors.length,4);
 h.hp=h.max*.3;g.step();assert.equal(g.duel.challenge,null);assert.ok(visitors.every(u=>u.state==='return'&&!u.watch));
 assert.ok(g.sides.every(S=>S.duelWins===0),'aborted challenge earns no god power');g.duel.nextChallenge=1e9;
 for(let k=0;k<80*20&&visitors.some(u=>u.state==='return');k++){const prior=visitors.map(u=>[u.x,u.y]);g.step();g.events.length=0;
  for(const [i,u]of visitors.entries())assert.ok(Math.hypot(u.x-prior[i][0],u.y-prior[i][1])<.45,'aborted workers walk back');}
 assert.ok(visitors.every(u=>u.state==='gather'&&u.kind==='wood'),'aborted visitors resume prior trade');
}
 // A crowd that has not arrived cannot freeze a ceremony forever.
{
 const g=new Sim({seed:9,wildlife:false}),h=g.units.filter(u=>u.type==='champion');
 h.forEach(u=>Object.assign(u,{x:ISLE.x+(u.s?.45:-.45),y:ISLE.y,state:'guard'}));assert.ok(g.callDuel(0));for(const u of h){u.x=u.watch.x;u.y=u.watch.y;}g.stepDuel();
 const a=g.spawn(0,'melee',g.place(0,'barracks',0,true));a.watch=g.standSlots(0)[0];a.state='march'; // still in town
 const epoch=g.time;while(g.duel.challenge&&g.time-epoch<DUEL_RITUAL.max+6){g.time+=RULES.tick;g.stepChallenge();g.stepDuel();}
 assert.equal(g.duel.phase,'idle');assert.equal(g.duel.challenge,null);assert.ok(g.time-epoch>=DUEL_RITUAL.max&&g.time-epoch<=DUEL_RITUAL.max+.2);
}
console.log('Aborted travel, real duel death, and maximum-wait fallback all release spectators without cargo loss.');
