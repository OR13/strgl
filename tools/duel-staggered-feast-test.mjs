import assert from 'node:assert/strict';
import {Sim,DUEL_RITUAL} from '../src/sim.js';
import {Pen,drawUnit} from '../src/models.js';
import {ISLE,LANES} from '../src/map.js';

for(const first of [0,1]){
  const g=new Sim({seed:3,wildlife:true}),heroes=[0,1].map(s=>g.units.find(u=>u.s===s&&u.type==='champion'));
  g.waveAt=1e9;g.social.quiet=true;g.units=g.units.filter(u=>u.type!=='worker'); // only actual warriors; no incidental farm income
  const guests=heroes.map(h=>{
    const s=h.s,S=g.sides[s];S.think=1e9;S.grain=100;S.wood=160;
    const b=g.place(s,'barracks',0,true),u=g.spawn(s,'melee',b);const extra=g.spawn(s,'melee',b),q=g.standSlots(s)[2];Object.assign(extra,{x:q.x,y:q.y,state:'guard'});
    const p=s===first?g.standSlots(s)[1]:g.openNear(...LANES[1][s?LANES[1].length-1:0]);
    const [x,y]=Array.isArray(p)?p:[p.x,p.y];
    Object.assign(u,{x,y,px:x,py:y,state:'guard'});if(s!==first)Object.assign(extra,{x,y,px:x,py:y,state:'guard'});
    if(s===first)Object.assign(h,{x:ISLE.x+(s?.45:-.45),y:ISLE.y,px:ISLE.x+(s?.45:-.45),py:ISLE.y,state:'guard'});
    else Object.assign(h,{x,y,px:x,py:y,state:'guard'});
    return u;
  });
  assert.ok(g.callDuel(first));
  const stepUnit=g.stepUnit;g.stepUnit=function(u,dt){if(u.s!==first&&this.time<20)return;return stepUnit.call(this,u,dt);}; // late party sets out twenty seconds later
  let firstComplete=null,firstRound=null,secondHeroArrival=null,done=null,counts=0,taunts=0,meals=[0,0],pack=[0,0],starts=[null,null];
  const hp=heroes.map(h=>h.hp);
  for(let i=0;i<(94+DUEL_RITUAL.max+95)*20;i++){
    g.step();const C=g.duel.challenge;assert.ok(C,'valid staggered ceremony was cancelled');
    for(const e of g.events){
      if(e.type==='duelFeastStart')starts[e.s]=g.time;
      if(e.type==='duelFeastRound'&&e.s===first&&e.round===1)firstRound=g.time;
      if(e.type==='duelRationPack')pack[e.s]++;
      if(e.type==='duelMeal'){assert.equal(e.source,'hunt');meals[e.s]++;}
      if(e.type==='duelFeastComplete')done=g.time;
      if(e.type==='duelTaunt'){assert.ok(done);taunts++;}
      if(e.type==='duelCountdown'){assert.ok(done);counts++;}
    }
    g.events.length=0;
    if(firstComplete==null&&g.duelFeastEnough(first))firstComplete=g.time;
    const late=heroes[1-first];
    if(secondHeroArrival==null&&late.watch&&Math.hypot(late.x-late.watch.x,late.y-late.watch.y)<.38)secondHeroArrival=g.time;
    if(!done){
      assert.notEqual(g.duel.phase,'fight');assert.equal(g.duelCountdown(),0);
      assert.deepEqual(heroes.map(h=>h.hp),hp);assert.ok(g.hurt(guests[0],10,1,1,heroes[1])===0);
    }
    if(g.duel.phase==='fight')break;
  }
  assert.equal(g.duel.phase,'fight');assert.ok(g.duel.challenge.rounds.every(rs=>rs.length===DUEL_RITUAL.rounds&&rs.every(r=>r.complete&&r.served.size>0)&&new Set(rs.map(r=>r.hunter)).size===DUEL_RITUAL.rounds),'new arrival contributes another genuine carcass');assert.ok(firstRound>0&&firstRound<secondHeroArrival-5,'first party finished a real cooked round before late hero reached stand');assert.ok(firstComplete>firstRound,'first party also completed the second hunt/cook/eat round');
  assert.ok(starts[first]<starts[1-first]);assert.ok(done>=secondHeroArrival);
  assert.ok(meals.every(n=>n>=3)); assert.deepEqual(pack,[0,0]);
  assert.equal(counts,4);assert.equal(taunts,4);
  console.log({first,starts,firstRound,firstComplete,secondHeroArrival,done,fight:g.time,meals,pack});
}

// One party can have eaten already but a rival that never reaches its stand must not
// turn the truce into a permanent freeze. The original travel deadline still wins.
{
  const g=new Sim({seed:5,wildlife:true}),heroes=[0,1].map(s=>g.units.find(u=>u.s===s&&u.type==='champion'));
  g.waveAt=1e9;g.social.quiet=true;g.units=g.units.filter(u=>u.type!=='worker');
  for(const S of g.sides){S.think=1e9;S.grain=100;S.wood=160;}
  const a=g.spawn(0,'melee',g.place(0,'barracks',0,true)),p=g.standSlots(0)[1];
  Object.assign(a,{x:p.x,y:p.y,px:p.x,py:p.y,state:'guard'});const a2=g.spawn(0,'melee',g.standing(0,'barracks')),p2=g.standSlots(0)[2];Object.assign(a2,{x:p2.x,y:p2.y,state:'guard'});
  Object.assign(heroes[0],{x:ISLE.x-.45,y:ISLE.y,state:'guard'});
  assert.ok(g.callDuel(0));
  const deadline=g.duel.challenge.until;
  const stepUnit=g.stepUnit;
  g.stepUnit=function(u,dt){if(u!==heroes[1])return stepUnit.call(this,u,dt);}; // fixture: rival is delayed indefinitely
  let ate=false;
  while(g.duel.challenge&&g.time<deadline+1){
    g.step();ate||=!!g.duel.challenge?.rounds?.[0]?.[0]?.complete&&g.duel.challenge.consumers[0].size>=3;
    if(g.duel.challenge){assert.equal(g.duel.challenge.until,deadline);assert.equal(g.duelCountdown(),0);assert.equal(g.duel.phase,'prepare');}
    g.events.length=0;
  }
  assert.ok(ate,'first party ate even with a blocked rival');
  assert.equal(g.duel.challenge,null);assert.equal(g.duel.phase,'idle');assert.ok(!g.duel.truce);
  assert.ok(g.time>=deadline&&g.time<deadline+.2);assert.ok(g.sides.every(S=>S.duelWins===0));
}


// Each champion can be the first lone arrival: a visible bow hunt starts before
// anyone else reaches the stand, then a new arrival takes a later round.
{
  const g=new Sim({seed:7,wildlife:true}),heroes=[0,1].map(s=>g.units.find(u=>u.s===s&&u.type==='champion'));
  g.waveAt=1e9;g.social.quiet=true;g.units=g.units.filter(u=>u.type!=='worker');
  for(const S of g.sides){S.think=1e9;S.wood=150;const h=heroes[S.s],p=g.standSlots(S.s)[0];Object.assign(h,{x:p.x,y:p.y,px:p.x,py:p.y,state:'guard'});
    const b=g.place(S.s,'barracks',0,true);for(let i=0;i<2;i++){const u=g.spawn(S.s,'melee',b),p=g.standSlots(S.s)[i+1],q=g.openNear(p.x+(S.s?3:-3),p.y+2);Object.assign(u,{x:q[0],y:q[1],px:q[0],py:q[1],state:'guard'});}}
  assert(g.callDuel(0));const step=g.stepUnit.bind(g);g.stepUnit=(u,dt)=>{if(!heroes.includes(u)&&g.time<6)return;return step(u,dt);};
  const first=[null,null],art=new Set();let fight=false;
  const colors=(u,phase)=>{
    const rows=[],pen=new Pen(Object.fromEntries(['box','blob','drum','cone','pyr','glow','flat','crystal'].map(k=>[k,{add(m,c){assert(m.elements.every(Number.isFinite));rows.push(c.getHexString());}}])));
    drawUnit(pen,{...u,islandHunt:phase,flash:0},u.x,0,u.y,u.dir,g.time);
    return rows;
  };
  for(let k=0;k<(DUEL_RITUAL.max+95)*20&&g.duel.challenge;k++){g.step();for(const e of g.events)if(e.type==='duelHuntStart'&&!first[e.s])first[e.s]=e;
    for(const f of g.wild.feasts)if(f&&f.u.islandHunt==='haul'&&f.meat>0&&!art.has(f.u.s)){
      assert(colors(f.u,'haul').includes('9d3825'),'real butchered payload has visible meat geometry');assert(!colors(f.u,null).includes('9d3825'),'ordinary actor does not display an imaginary carcass');art.add(f.u.s);
    }
    if(g.duel.phase==='fight'){fight=true;break;}g.events.length=0;}
  assert.deepEqual(first.map(e=>e?.unit),heroes.map(h=>h.id),'lone first arrival is the actual hunter, including a hero');
  assert.equal(art.size,2);assert(fight);assert(g.duel.challenge.rounds.every(rs=>rs.length===2&&rs.every(r=>r.complete)&&rs[0].hunter!==rs[1].hunter),'arriving guests take subsequent hunts');
}
