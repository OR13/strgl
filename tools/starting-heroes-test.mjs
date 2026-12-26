import assert from 'node:assert/strict';import {Sim,DUEL_RITUAL} from '../src/sim.js';import {HEROES,RULES} from '../src/data.js';
for(const seed of [1,7,19,23]){
 const g=new Sim({seed}),heroes=g.units.filter(u=>u.type==='champion');
 assert.deepEqual(heroes.map(h=>h.s),[0,1]);assert(heroes.every(h=>h.level===1&&h.hp===h.max&&h.x>=0&&h.y>=0));
 for(const S of g.sides){assert.equal(S.gold,RULES.startGold);assert.equal(S.heroRecruitments.champion??0,0);assert.equal(g.heroAvailable(S.s,'champion'),false);assert.equal(g.census(S.s).workers,5);}
 let called=false,fought=false;
 for(let i=0;i<20*(94+DUEL_RITUAL.max+95)&&!fought;i++){g.step();called ||= g.events.some(e=>e.type==='heroChallenge');g.events.length=0;fought=g.duel.phase==='fight';}
 assert(called,'founding champions can initiate');assert(fought,'starting heroes both walked into duel in seed '+seed);
 assert.ok(g.duel.challenge.consumers.every((c,s)=>c.size>=2&&c.has(heroes[s].id)),'real distinct diners before founding duel');
 assert.ok(g.wild.feasts.every(f=>!f)&&g.wild.spits.filter(p=>p.island).every(p=>p.raw<=.01));
 console.log('seed',seed,'first duel at',g.time.toFixed(1),'seconds, diner counts',g.duel.challenge.consumers.map(c=>c.size));
}
const g=new Sim({seed:1}),S=g.sides[0],hero=g.units.find(u=>u.s===0&&u.type==='champion');hero.hp=0;g.reap();
assert(!g.heroAvailable(0,'champion'));g.place(0,'tavern',0,true);S.losses.melee=HEROES.champion.losses;
assert(g.heroAvailable(0,'champion'),'replacement still requires casualty threshold and real tavern');
assert.equal(new Sim({startingHeroes:false}).units.filter(u=>u.type==='champion').length,0,'isolated legacy fixtures may opt out');
console.log('Opening champions: four seeds start one per side; early actual duel travel; no free replacement.');
