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
 assert(g.duel.challenge.consumers.every((c,s)=>c.size>=3&&c.has(heroes[s].id)),'hero and two other distinct characters actually ate before combat');
 assert(g.wild.feasts.every(f=>!f)&&g.wild.spits.filter(p=>p.island).every(p=>p.raw<=.01));
 assert(g.sides.every((S,s)=>S.grain>=grain[s]));
 g.hurt(heroes[0],1e6,1,1,heroes[1]);g.reap();assert.equal(g.sides[1].duelWins,1);assert(!g.duel.truce);g.wild.checkFeasts();assert.deepEqual(g.wild.feasts,[null,null]);
}
{
 const {g,heroes}=make(5);g.wild.prey=[];g.units=g.units.filter(u=>u.type!=='worker');assert(g.callDuel(0));for(const h of heroes){h.x=h.watch.x;h.y=h.watch.y;}g.stepDuel();let t=0;
 while(g.duel.challenge&&t<DUEL_RITUAL.max+100){g.step();t+=.05;}
 assert.equal(g.duel.phase,'idle');assert(t>=DUEL_RITUAL.max&&t<DUEL_RITUAL.max+1);assert(g.wild.islandLedger.every(L=>!L.cooked));
}
// No wildlife cannot generate a ration-only duel, even with a fully funded crowd.
{
 const g=new Sim({seed:5,wildlife:false});g.waveAt=1e9;g.social.quiet=true;
 const heroes=g.units.filter(u=>u.type==='champion');
 for(const S of g.sides){S.think=1e9;S.grain=100;const b=g.place(S.s,'barracks',0,true);for(let i=0;i<3;i++){const u=g.spawn(S.s,'melee',b),p=g.standSlots(S.s)[i];Object.assign(u,{x:p.x,y:p.y,state:'guard'});}}
 assert(g.callDuel(0));let meal=0;
 for(let i=0;i<(DUEL_RITUAL.max+95)*20&&g.duel.challenge;i++){g.step();meal+=g.events.filter(e=>e.type==='duelMeal').length;assert.equal(g.duelCountdown(),0);assert.notEqual(g.duel.phase,'fight');g.events.length=0;}
 assert.equal(meal,0);assert.equal(g.duel.challenge,null);assert(!g.duel.truce);assert(g.sides.every(S=>S.duelWins===0));
}
console.log('Both parties trade taunts only after actual cooked feasts; no food or no crowd cancels without a win.');
