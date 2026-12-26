import assert from 'node:assert/strict';
import { Sim } from '../src/sim.js';
import { SOCIAL, PIG_RITUAL } from '../src/social.js';

function scene(){
 const g=new Sim({seed:5}),s=g.social,S=g.sides[1];s.quiet=true;g.waveAt=1e9;g.civ.adults=false;
 for(const side of g.sides){side.think=1e9;side.gold=0;side.wood=0;}
 g.place(1,'farm',0,true);g.stepAnimals(.05);
 const pig=g.animals.find(a=>a.kind==='pig'),worker=g.units.find(u=>u.type==='worker'&&u.s===1);
 assert.ok(pig&&worker);
 // Genuine farm animal/collision position, not an artificial unit.
 Object.assign(worker,{x:pig.x,y:pig.y,state:'gather',target:null,carry:0,socialAt:0});
 pig.socialAt=0;g.time=30;g.events.length=0;
 return {g,s,S,pig,worker};
}
{
 const {g,s,S,pig,worker}=scene(),before=[S.gold,S.wood,S.grain,S.lost,S.duelWins,JSON.stringify(S.losses),JSON.stringify(g.sides.map(z=>z.kills))];
 const others=g.units.filter(u=>u!==worker).map(u=>[u.id,u.hp]);
 const p=s.start('duel',worker,pig),id=pig.id;
 assert.ok(p&&s.holds(p));
 for(let i=0;i<500&&!p.over;i++){
   g.time+=.05;worker.cd=Math.max(0,(worker.cd||0)-.05);s.act(worker,.05);s.actPig(pig,.05);s.step(.05);
   assert.ok(pig.hp>=pig.max*SOCIAL.floor-1e-8&&worker.hp>=worker.max*SOCIAL.floor-1e-8);
 }
 assert.equal(p.why,'yield');assert.equal(worker.blood,SOCIAL.yieldGain);assert.equal(pig.blood,SOCIAL.yieldGain);
 assert.equal(pig.id,id);assert.ok(g.animals.includes(pig)&&!g.units.includes(pig));
 assert.deepEqual(before,[S.gold,S.wood,S.grain,S.lost,S.duelWins,JSON.stringify(S.losses),JSON.stringify(g.sides.map(z=>z.kills))]);
 assert.deepEqual(others,g.units.filter(u=>u!==worker).map(u=>[u.id,u.hp]));
 assert.equal(g.shots.length,0);assert.equal(g.fires.length,0);assert.ok(pig.brawled.has(worker.id)&&worker.brawled.has('pig:'+pig.id));
 for(let i=0;i<1200;i++){g.time+=.05;g.stepAnimals(.05);assert.ok(Math.hypot(pig.x-pig.hx,pig.y-pig.hy)<=pig.bound+.1);}
 assert.equal(pig.hp,PIG_RITUAL.hp);assert.equal(pig.id,id);
 // A rematch pays nothing. An id collision between livestock and soldiers cannot suppress unrelated adult matches.
 worker.hp=worker.max;pig.hp=pig.max*SOCIAL.yieldAt+.01;
 const q=s.start('duel',worker,pig);q.phase='fight';s.strike(q,worker,pig);assert.equal(q.why,'yield');assert.equal(worker.blood,.5);assert.equal(pig.blood,.5);
}
{
 const {g,s,S,pig,worker}=scene();
 const p=s.start('duel',worker,pig);p.phase='fight';S.keep.alarm=g.time;s.step(0);assert.equal(p.why,'broken');assert.ok(!pig.social&&!worker.social&&!pig.blood&&!worker.blood);
}
{
 const {g,s,pig,worker}=scene();
 const chicken=g.animals.find(a=>a.kind==='chicken');
 if(chicken)assert.equal(s.start('duel',worker,chicken),null);
 const good=g.units.find(u=>u.s===0);
 assert.equal(s.start('duel',good,pig),null);
}
{
 const {g,s,S,pig,worker}=scene();
 // Natural planner may pick a pig even with a single eligible adult; the town still has sufficient workers.
 for(let i=0;i<3;i++)g.spawn(1,'worker',S.keep);
 for(const u of g.units)if(u!==worker)u.socialAt=1e9;
 s.quiet=false;worker.socialAt=0;pig.socialAt=0;
 for(const a of g.animals)if(a!==pig)a.socialAt=1e9;
 s.plan(1);
 assert.equal(s.pairs[0]?.b,pig);assert.equal(s.pairs[0]?.a,worker);
}
console.log('Pig rituals: nonlethal mutual reward, no combat credit or resources, persistent animal/recovery/roaming, no rematch reward, alarm cancellation');
