import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {RULES} from '../src/data.js';
const seeds=process.argv.slice(2).length?process.argv.slice(2).map(Number):[2,7],totalCast=[0,0],totalHit=[0,0],totalSpent=[0,0];
for(const seed of seeds){
 const g=new Sim({seed}),casts=[0,0],hits=[0,0],spent=[0,0],ends=[{},{}],peak=[0,0],worst=[0,0],seen=new Map(),last=new Map();
 const step=g.stepMageSummon.bind(g),hurt=g.hurt.bind(g),spawn=g.spawn.bind(g),attack=g.attack.bind(g);
 const wizardBirth=[0,0],wizardAttack=[0,0],rejections=[{},{}],firstAcademy=[null,null];
 g.spawn=(s,type,...args)=>{const u=spawn(s,type,...args);if(u&&type==='wizard')wizardBirth[s]++;return u;};
 g.attack=(u,t)=>{if(u.type==='wizard'&&!u.summon){wizardAttack[u.s]++;const reason=g.duel.truce?'truce':t.w?'building':t.s===2?'creep':t.type==='worker'?'worker':!g.mageFoe(u,t)?'protected':u.mageAt>g.time?'cooldown':'eligible';rejections[u.s][reason]=(rejections[u.s][reason]||0)+1;}return attack(u,t);};
 let active=null,damage=0;
 g.stepMageSummon=(u,dt)=>{const before=u.hitsLeft,old=[u.x,u.y];active=u;damage=0;step(u,dt);active=null;assert.equal(before-u.hitsLeft,damage,'only actual positive hits consume the budget');assert(Math.hypot(u.x-old[0],u.y-old[1])<=g.speed(u)*dt+1e-6);assert(g.open(u.x|0,u.y|0));};
 g.hurt=(t,d,s,siege,hero)=>{if(active){assert(!g.duel.truce&&t.s===1-active.s&&!t.w&&t.type!=='worker'&&!g.apart(active,t)&&!(g.duel.challenge&&(t.watch||g.onIsle(t)||g.duel.seat[t.s]===t)));assert(!hero&&siege===0);}const v=hurt(t,d,s,siege,hero);if(active&&v>0)damage++;return v;};
 while(g.winner<0&&g.time<3000){
   g.step();
   for(const s of [0,1])if(firstAcademy[s]===null&&g.finished(s,'academy'))firstAcademy[s]=g.time;
   for(const e of g.events){
     if(e.type==='mageSummon'){const u=g.units.find(u=>u.id===e.id);assert(u&&u.summon==='mage');assert.equal(u.type,e.s?'slime':'firebird');const o=g.units.find(a=>a.id===u.mageOwner);assert(o&&o.type==='wizard');assert(!last.has(o.id)||g.time-last.get(o.id)>=18-1e-6);last.set(o.id,g.time);seen.set(e.id,{s:e.s,h:0,at:g.time});casts[e.s]++;}
     if(e.type==='mageHit'){const a=seen.get(e.id);assert(a&&a.s===e.s&&!a.end);a.h++;assert.equal(e.hitsLeft,3-a.h);assert(a.h<=3);hits[e.s]++;}
     if(e.type==='mageExpire'){const a=seen.get(e.id);assert(a&&!a.end);a.end=e.reason;assert(g.time-a.at<=14.1);ends[e.s][e.reason]=(ends[e.s][e.reason]||0)+1;if(e.reason==='spent'){assert.equal(a.h,3);spent[e.s]++;}}
   }
   g.events.length=0;
   for(const s of [0,1]){const units=g.units.filter(a=>a.s===s&&a.hp>0&&a.summon==='mage');peak[s]=Math.max(peak[s],units.length);assert(units.length<=2&&new Set(units.map(a=>a.mageOwner)).size===units.length);worst[s]=Math.max(worst[s],g.census(s).army);assert(worst[s]<=RULES.armyCap);}
 }
 const outcome={seed,t:g.time,winner:g.winner,casts,hits,spent,ends,peak,worst,tech:g.sides.map(S=>S.tech.size),food:g.sides.map(S=>Math.round(S.grain)),workers:g.sides.map(S=>g.census(S.s).workers),wizardBirth,wizardAttack,rejections,firstAcademy};
 console.log(JSON.stringify(outcome));
 assert(g.winner>=0,'normal match still ends');
 // Availability follows actual paid recruitment and eligible combat, not an
 // artificial guarantee that both factions field wizards in every match.
 for(const s of [0,1]){if(!casts[s])assert(!rejections[s].eligible,'an eligible natural wizard never summoned');totalCast[s]+=casts[s];totalHit[s]+=hits[s];totalSpent[s]+=spent[s];}
}

if(seeds.length>1){assert(totalCast.every(n=>n>0),'both factions naturally summon across the actual matches');assert(totalHit.every(n=>n>0),'both naturally land real blows');assert(totalSpent.some(n=>n>0),'actual three-hit expiration occurs naturally');}
