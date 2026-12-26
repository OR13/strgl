import assert from 'node:assert/strict';
import {Sim,DUEL_RITUAL} from '../src/sim.js';
import {ISLE} from '../src/map.js';
const make=seed=>{const g=new Sim({seed});g.waveAt=1e9;g.social.quiet=true;for(const S of g.sides){S.think=1e9;S.wood=160;}const heroes=g.units.filter(u=>u.type==='champion');for(const u of heroes){u.x=ISLE.x+(u.s?.45:-.45);u.y=ISLE.y;u.px=u.x;u.py=u.y;}return {g,heroes};};
for(const seed of [3,7,19]){
 const {g,heroes}=make(seed),crowds=[0,1].map(s=>{const b=g.place(s,'barracks',0,true);return Array.from({length:4},(_,i)=>{const u=g.spawn(s,'melee',b),p=g.standSlots(s)[i];Object.assign(u,{x:p.x,y:p.y,px:p.x,py:p.y,state:'guard'});return u;});});
 const caller=seed%2;assert(g.callDuel(caller));assert.equal(g.duel.phase,'prepare');g.planWatch();assert(crowds.flat().every(u=>u.watch));
 const hp=heroes.map(u=>u.hp),taunts=[],grain=g.sides.map(S=>S.grain);let time=0;
 while(g.duel.phase==='prepare'&&time<DUEL_RITUAL.max+100){g.step();time+=.05;taunts.push(...g.events.filter(e=>e.type==='duelTaunt'));g.events.length=0;
   if(g.duel.phase==='prepare'){assert.deepEqual(heroes.map(u=>u.hp),hp);assert.equal(g.hurt(heroes[0],20,1,1,heroes[1]),0);assert.equal(g.hurt(g.sides[0].keep,20,1),0);}
   for(const u of crowds.flat())assert(g.hurt(u,10,1-u.s)===0,'spectators protected');
 }
 assert.equal(g.duel.phase,'fight');assert(time>=DUEL_RITUAL.min&&time<=DUEL_RITUAL.max+100);assert.deepEqual(taunts.map(e=>e.s),[caller,1-caller,caller,1-caller]);
 const ledger=g.wild.islandLedger;console.log(seed,time.toFixed(1),ledger.map(L=>({killed:L.killed,cooked:L.cooked,eaten:L.eaten})));
 assert(ledger.every(L=>L.killed>=L.cooked&&L.cooked>=L.eaten));
 assert(g.duel.challenge.consumers.every((c,s)=>c.size>=2&&c.has(heroes[s].id)),'hero and another distinct character actually ate before combat');
 assert(g.wild.feasts.every(f=>!f)&&g.wild.spits.filter(p=>p.island).every(p=>p.raw<=.01));
 assert(g.sides.every((S,s)=>S.grain>=grain[s]));
 g.hurt(heroes[0],1e6,1,1,heroes[1]);g.reap();assert.equal(g.sides[1].duelWins,1);assert(!g.duel.truce);g.wild.checkFeasts();assert.deepEqual(g.wild.feasts,[null,null]);
}
{
 const {g,heroes}=make(5);g.wild.prey=[];g.units=g.units.filter(u=>u.type!=='worker');assert(g.callDuel(0));for(const h of heroes){h.x=h.watch.x;h.y=h.watch.y;}g.stepDuel();let t=0;
 while(g.duel.challenge&&t<DUEL_RITUAL.max+100){g.step();t+=.05;}
 assert.equal(g.duel.phase,'idle');assert(t>=DUEL_RITUAL.max&&t<DUEL_RITUAL.max+1);assert(g.wild.islandLedger.every(L=>!L.cooked));
}
// A single diner on one side must never unlock the other side's countdown, even after
// two people on the opposite side have eaten. Feed the missing guest from real paid provisions.
{
 const {g,heroes}=make(5);g.wild.hunting=false;g.units=g.units.filter(u=>u.type!=='worker');
 for(const S of g.sides)S.grain=100;
 assert(g.callDuel(0));for(const h of heroes){h.x=h.watch.x;h.y=h.watch.y;}g.stepDuel();
 const guests=heroes.map(h=>{const b=g.place(h.s,'barracks',0,true),u=g.spawn(h.s,'melee',b),p=g.standSlots(h.s).find(q=>q.key!==h.watch.key);Object.assign(u,{x:p.x,y:p.y,state:'march',watch:p});return u;});
 g.packDuelMeal(guests[0]);
 for(let i=0;i<30*20;i++){g.time+=.05;g.stepChallenge();for(const u of [...heroes,...guests])g.watchStep(u,.05);g.stepDuel();}
 assert.equal(g.duel.challenge.ritual.stage,'feast');assert.deepEqual(g.duel.challenge.consumers.map(c=>c.size),[2,1]);assert.equal(g.duelCountdown(),0);assert.equal(g.hurt(heroes[0],20,1,1,heroes[1]),0);
 g.packDuelMeal(guests[1]);for(let i=0;i<100&&g.duel.challenge.ritual.stage==='feast';i++){g.time+=.05;for(const u of [...heroes,...guests])g.watchStep(u,.05);g.stepDuel();}
 assert.equal(g.duel.challenge.ritual.stage,'parade');assert.deepEqual(g.duel.challenge.consumers.map(c=>c.size),[2,2]);assert.equal(g.duelCountdown(),0,'the heroes must also walk to the arena');
}
console.log('Challengers trade four alternating abstract taunts; heroes hold for real spectators and paid hunted feasts; no resource shortcuts; bounded no-crowd cancellation.');
