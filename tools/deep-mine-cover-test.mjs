import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
for(const seed of [3,9,23])for(const s of [0,1]){
 const g=new Sim({seed,wildlife:false,startingHeroes:false}),S=g.sides[s],K=S.keep;
 g.social.quiet=true;g.waveAt=1e9;for(const X of g.sides)X.think=1e9;
 const workers=g.units.filter(u=>u.s===s&&u.type==='worker'),w=workers[0],other=workers[1];
 const b=g.place(1-s,'barracks',0,true),raider=g.spawn(1-s,'melee',b);
 const mine=S.mine,door=g.openNear(g.cx(mine)+(s?-1.8:1.8),g.cy(mine)),put=(u,p)=>Object.assign(u,{x:p[0],y:p[1],px:p[0],py:p[1]});
 put(w,door);Object.assign(w,{state:'gather',kind:'gold',carry:0,timer:0});
 const gate=g.rearGate(S);put(other,[gate.x,gate.y]);Object.assign(other,{state:'gather',kind:'wood',carry:0,timer:0,tree:null});
 const raiderAt=g.openNear(w.x+(s?2:-2),w.y);put(raider,raiderAt);
 assert(Math.hypot(raider.x-g.cx(K),raider.y-g.cy(K))>16,'threat is beyond obsolete town radius');
 assert(Math.hypot(raider.x-w.x,raider.y-w.y)<4.5,'near miner');
 const initial=[w.x,w.y],gold=S.gold,tick=()=>{g.time+=.05;const p=[w.x,w.y];g.stepWorker(w,.05);assert(Math.hypot(w.x-p[0],w.y-p[1])<=g.speed(w)*.05+.001,'worker walks, not teleports');};
 tick();assert(w.refuge?.s===s&&w.cover>g.time,'deep miner seeks own shelter');
 assert.equal(g.takeCover(other,S,.05),false,'unrelated worker near keep not called into cover');
 for(let i=0;i<1200&&g.dist(w,w.refuge)>.35;i++)tick();
 assert(w.refuge&&g.dist(w,w.refuge)<=.35,'worker physically reached shelter');
 assert(Math.hypot(w.x-raider.x,w.y-raider.y)>Math.hypot(initial[0]-raider.x,initial[1]-raider.y),'worker moved away from raider');
 for(let i=0;i<80;i++){tick();assert(w.cover>g.time&&g.dist(w,w.refuge)<=.4,'shelters while threat persists at worksite');}
 assert.equal(S.gold,gold,'no phantom mining in cover');
 raider.hp=0;
 for(let i=0;i<1200&&g.dist(w,mine)>.35;i++)tick();
 assert(!w.refuge&&!(w.cover>g.time)&&g.dist(w,mine)<=.35&&w.state==='gather','resumed original mine after threat cleared');
}
{
 const g=new Sim({seed:19,wildlife:false,startingHeroes:false}),S=g.sides[0],w=g.units.find(u=>u.s===0&&u.type==='worker'),gate=g.rearGate(S);
 const raider=g.spawn(1,'melee',g.place(1,'barracks',0,true)),spot=g.openNear(gate.x-1,gate.y);
 Object.assign(raider,{x:spot[0],y:spot[1]});
 Object.assign(w,{x:gate.x,y:gate.y,state:'gather',kind:'gold',carry:10,carryKind:'gold',cover:0});
 const gold=S.gold;
 g.time+=.05;g.stepWorker(w,.05);
 assert.equal(w.carry,10,'threatened rear entrance cannot accept a load');assert.equal(S.gold,gold);
 raider.hp=0;
 for(let i=0;i<1200&&w.carry;i++){g.time+=.05;g.stepWorker(w,.05);}
 assert.equal(w.carry,0);assert.equal(S.gold,gold+10*S.rate);assert(Math.hypot(w.x-gate.x,w.y-gate.y)<=.35,'delivery physically reached rear entrance');
}
console.log('Deep mine cover: three seeds, both factions; local retreat, no unrelated fleeing, no phantom gold, returns after raider gone; threatened ore delivery waits for safe rear gate.');
