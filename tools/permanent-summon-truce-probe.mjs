import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {GOD} from '../src/data.js';
import {idx} from '../src/map.js';
for(const [seed,s,id] of [[2,0,'elvenArchers'],[1,1,'goblinArchers']]){
 const g=new Sim({seed});let t0=null,cast,units;
 for(let i=0;i<1200*20&&g.winner<0;i++){
   g.step();g.events.length=0;
   if(g.sides[s].duelWins>0&&g.human!==s)g.human=s;
   const stage=g.duel.challenge?.ritual?.stage,K=g.sides[s].keep,p=g.openNear(g.cx(K)+(s?-1:1)*4,g.cy(K));
   if(!g.duel.truce||g.human!==s||!g.powerState(s,id).ready||g.armyRoom(s)<GOD.need||!p||g.units.some(u=>u.s===1-s&&u.hp>0&&u.type!=='worker'&&Math.hypot(u.x-p[0],u.y-p[1])<GOD.near+5))continue;
   if(stage&&stage!=='feast')continue;
   assert(g.castPower(s,id,...p));t0=g.time;units=g.units.filter(u=>u.s===s&&u.summon===(s?'goblin':'elf')&&u.born===t0);assert(units.length>=GOD.need);
   cast={seed,s,time:g.time,stage,phase:g.duel.phase,origin:p,duelWins:g.sides[s].duelWins,armyRoom:g.armyRoom(s)};break;
 }
 assert(t0!==null,'legitimate homeland cast during actual truce');
 const starts=units.map(u=>[u.x,u.y]),max=units.map(()=>0),attack=units.map(()=>0),before=g.attack.bind(g),safe=units.map(()=>true);
 g.attack=(u,t)=>{const j=units.indexOf(u);if(j>=0){attack[j]++;assert.equal(t.s,1-s);assert(!t.w&&t.type!=='worker'&&!g.apart(u,t)&&!(g.duel.challenge&&g.onIsle(t)));}return before(u,t);};
 for(let j=0;j<20*20&&g.duel.truce&&g.winner<0;j++){
   const old=units.map(u=>[u.x,u.y]);g.step();g.events.length=0;
   for(let i=0;i<units.length;i++){const u=units[i];assert(Math.hypot(u.x-old[i][0],u.y-old[i][1])<.35,'ordinary movement, not teleportation');max[i]=Math.max(max[i],Math.hypot(u.x-starts[i][0],u.y-starts[i][1]));const k=idx(u.x|0,u.y|0);safe[i]&&=!g.map.island[k]&&!g.map.bridge[k]&&!g.onIsle(u)&&g.open(u.x|0,u.y|0)&&!g.covered(1-s,u.x,u.y);}
 }
 const out={...cast,held:g.time-t0,travel:max,attack,safe,ends:units.map(u=>[u.x,u.y,u.hp])};console.log(JSON.stringify(out));
 assert(g.time-t0>=5,'real truce lasted long enough to exercise movement');assert(safe.every(Boolean));assert(max.every(d=>d>15),'actual permanent summons approach own safe front during truce, rather than freezing at home');assert(units.every((u,i)=>g.units.includes(u)&&u.hp>0&&u.until===null&&(u.x-starts[i][0])*(s?-1:1)>15));assert(attack.every(n=>n===0),'no nearby targets at safe stage; no fabricated attacks');
}

// Exact no-target detour contract: a real pre-existing stalled march retains
// its still timer when walking, so the existing shared field can route around
// anchored comrades in either truce or normal motion.
for(const truce of [false,true]){
 const g=new Sim({seed:1,startingHeroes:false,wildlife:false}),K=g.sides[0].keep,p=g.openNear(g.cx(K)+4,g.cy(K));
 const u=g.conjure(0,'elfArcher',p[0],p[1],'elf');g.duel.truce=truce;u.still=1;u.look=1;
 const original=g.walk.bind(g);let observed=false;g.walk=(a,f,dt,wide)=>{if(a===u){assert(a.still>.6,'permanent movement no longer erases built-up stall time');observed=true;}return original(a,f,dt,wide);};
 g.stepUnit(u,.05);assert(observed&&u.round>g.time,'actual shared pathfinder activates its crowd detour');
}
