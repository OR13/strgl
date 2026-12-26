import assert from 'node:assert/strict';
import {Sim,DUEL_RITUAL} from '../src/sim.js';
import {HEROES,UNITS} from '../src/data.js';
import {ISLE} from '../src/map.js';
const hire=(g,s,b)=>{const S=g.sides[s],cls=HEROES.champion.class;S.losses[cls]=99;b.train='champion';const u=g.spawn(s,'champion',b);delete S.losses[cls];b.train=null;return u};
function make(seed){const g=new Sim({seed,startingHeroes:false});g.waveAt=1e9;g.social.quiet=true;for(const S of g.sides){S.think=1e9;S.grain=80;S.wood=160;for(let i=0;i<2;i++)g.spawn(S.s,'worker',S.keep);}const bar=[0,1].map(s=>g.place(s,'barracks',0,true)),hero=bar.map((b,s)=>hire(g,s,b));for(const s of [0,1])for(let i=0;i<3;i++){const u=g.spawn(s,'melee',bar[s]),p=g.standSlots(s)[i+1];Object.assign(u,{x:p.x,y:p.y,state:'guard'});}return {g,bar,hero};}
for(const side of [0,1]){
 const {g,hero}=make(3);
 assert.ok(g.camps.some(c=>!c.cleared));
 assert.ok(g.callDuel(side));assert.equal(g.duel.challenge.by,side);assert.deepEqual(g.duel.seat,hero);
 assert.equal(g.callDuel(1-side),false);
 let moves=0;
 for(let n=0;n<(94+DUEL_RITUAL.max+95)*20&&g.duel.phase!=='fight';n++){
   const before=hero.map(u=>[u.x,u.y]);g.step();g.events.length=0;
   for(let s=0;s<2;s++){const d=Math.hypot(hero[s].x-before[s][0],hero[s].y-before[s][1]);assert.ok(d<.5,'teleported');moves+=d;}
 }
 assert.equal(g.duel.phase,'fight','accepted heroes never reached the isle');assert.ok(moves>10);assert.ok(g.camps.some(c=>!c.cleared));assert.ok(g.duel.truce);
 assert.equal(g.hurt(g.sides[0].keep,50,1),0);
 const w=g.spawn(0,'melee',g.standing(0,'barracks'));w.watch=g.standSlots(0)[0];assert.equal(g.hurt(w,50,1),0);assert.equal(g.findTarget(w),null);
}
const outcomes=new Set(),initiators=new Set();
for(const seed of [3,5,7,19,23,42]){
 const {g,bar,hero}=make(seed);
 for(const s of [0,1])Object.assign(hero[s],{x:ISLE.x+(s?.45:-.45),y:ISLE.y,px:ISLE.x+(s?.45:-.45),py:ISLE.y});
 g.time=13;g.stepChallenge();assert.ok(g.duel.challenge);initiators.add(g.duel.challenge.by);assert.equal(g.duel.phase,'prepare');
 for(let j=0;j<(DUEL_RITUAL.max+160)*20&&g.duel.phase!=='fight';j++){g.step();g.events.length=0;}
 assert.equal(g.duel.phase,'fight');
 const wave=bar.map((b,s)=>{ const u=g.spawn(s,'melee',b),p=g.standSlots(s)[0];Object.assign(u,{state:'march',watch:p,x:p.x,y:p.y,wave:1,lane:1,step:0});return u;});
 g.planWatch();
 g.hurt(hero[0],1e6,1,1,hero[1]);g.reap();
 assert.equal(g.sides[1].duelWins,1);assert.equal(g.duel.phase,'idle');assert.ok(!g.duel.truce);
 const e=g.events.find(e=>e.type==='duelOutcome');assert.ok(e);outcomes.add(e.retreat);
 if(e.retreat){
   assert.ok(wave.every(u=>u.state==='return'));
   const before=wave.map(u=>[u.x,u.y]);
   for(let i=0;i<2000&&wave.some(u=>u.state==='return');i++){for(const u of wave)if(u.state==='return'){const x=u.x,y=u.y;g.stepUnit(u,.05);assert.ok(Math.hypot(u.x-x,u.y-y)<=UNITS.melee.speed*.05+1e-6);}}
   assert.ok(wave.every(u=>u.state==='guard'));assert.ok(wave.every((u,s)=>Math.hypot(u.x-before[s][0],u.y-before[s][1])>15));
 }else{g.planWatch();assert.ok(wave.every(u=>u.state==='march'&&!u.watch));}
}
assert.equal(initiators.size,2,'both factions initiate automatically');
assert.equal(outcomes.size,2,'both outcomes must be generated');
{
 const {g,hero}=make(3);assert.ok(g.callDuel(0));g.time=g.duel.challenge.until+1;g.stepChallenge();
 assert.equal(g.duel.challenge,null);assert.deepEqual(g.duel.seat,[null,null]);assert.ok(!g.duel.truce);
 assert.equal(g.callDuel(1),false);assert.equal(g.sides[0].duelWins,0);
}
console.log('Bilateral challenge: both callers, natural travel despite camps, spectator protection, seeded retreat/resume, real return march, timeout and preserved duel win');
