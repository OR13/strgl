import assert from 'node:assert/strict';
import {Sim,WATCH_DEVELOPMENT} from '../src/sim.js';
import {MID} from '../src/map.js';
import {GOD,RULES} from '../src/data.js';

// The actual opening duel, including both paid feasts, decides which faction unlocks its powers.
// No hit points, duel win counters, unlocks, recruitment prices or clocks are manufactured.
function earned(seed,side){
  const g=new Sim({seed});
  for(let i=0;i<180*20&&!g.sides.some(S=>S.duelWins>0);i++){g.step();g.events.length=0;}
  assert.equal(g.sides[side].duelWins,1,'real sanctioned victory');
  g.human=side; // take control of the existing battle, as the menu does
  return g;
}
function observe(g){
  const arrows=new Set(),swings=new Map(),hits=new Map(),movement=new Map();
  const count=(m,id)=>m.set(id,(m.get(id)||0)+1);
  const attack=g.attack.bind(g);g.attack=(u,t)=>{
    if(!u.summon)return attack(u,t);
    assert.equal(t.s,1-u.s,'summons never target their own faction or neutral creatures');
    assert.notEqual(t.type,'worker','summons never target workers');
    assert.ok(!g.apart(u,t),'summon cannot attack duel participants/spectators');
    assert.ok(!g.duel.truce||!t.w,'summon cannot attack a building during the truce');
    assert.ok(!(g.duel.challenge&&g.onIsle(t)),'summon cannot attack within the active duel arena');
    const hp=t.hp,n=g.shots.length;attack(u,t);count(swings,u.id);
    if(u.type==='skeleton'&&t.hp<hp)count(hits,u.id);
    for(const p of g.shots.slice(n))if(p.kind==='arrow')arrows.add({p,u});
  };
  const shotStep=g.stepShots.bind(g);g.stepShots=dt=>{
    const landing=[...arrows].filter(({p})=>g.shots.includes(p)&&p.age+dt>=p.life&&p.t?.hp>0),hurt=g.hurt;
    g.hurt=function(t,dmg,s,...args){const result=hurt.call(g,t,dmg,s,...args);if(result>0)for(const {p,u} of landing)if(p.t===t&&p.s===s)count(hits,u.id);return result;};
    try{shotStep(dt);}finally{g.hurt=hurt;}
    for(const r of arrows)if(!g.shots.includes(r.p))arrows.delete(r);
  };
  const step=g.stepUnit.bind(g);g.stepUnit=(u,dt)=>{
    if(!u.summon)return step(u,dt);
    let m=movement.get(u.id);if(!m)movement.set(u.id,m={x:u.x,y:u.y,far:0,maxStride:0});
    const x=u.x,y=u.y;step(u,dt);m.far=Math.max(m.far,Math.hypot(u.x-m.x,u.y-m.y));m.maxStride=Math.max(m.maxStride,Math.hypot(u.x-x,u.y-y));
    assert.ok(m.maxStride<.35,'summon moves physically without teleportation');
    assert.ok(g.open(u.x|0,u.y|0)&&g.regionAt(u.x,u.y)===g.mainRegion,'summon uses connected walkable ground');
  };
  return {swings,hits,movement};
}
for(const [seed,side,id,kind] of [[2,0,'elvenArchers','elf'],[7,1,'goblinArchers','goblin']]){
  const g=earned(seed,side),S=g.sides[side],other=1-side,K=S.keep,o=observe(g);
  const at=g.openNear(g.cx(K)+(side?-1:1)*4,g.cy(K));assert.ok(at);
  const nearest=Math.min(...g.units.filter(u=>u.s===other&&u.hp>0&&u.type!=='worker').map(u=>Math.hypot(u.x-at[0],u.y-at[1])));
  assert.ok(nearest>GOD.near+3,'cast where no archer could already attack');
  const before=g.census(side).army;assert.ok(g.castPower(side,id,...at));
  const us=g.units.filter(u=>u.summon===kind);assert.ok(us.length>=GOD.need&&us.length<=GOD.most);assert.equal(g.census(side).army,before+us.length);
  const t0=g.time,w0=g.waveNo;
  for(let i=0;i<150*20&&g.winner<0;i++){
    g.step();g.events.length=0;
    assert.ok(g.census(side).army<=RULES.armyCap);
    if(us.every(u=>o.movement.get(u.id)?.far>GOD.near&&o.swings.get(u.id))&&us.some(u=>o.hits.get(u.id))&&us.some(u=>!g.units.includes(u)))break;
  }
  const distances=us.map(u=>o.movement.get(u.id)?.far||0),strikes=us.map(u=>o.hits.get(u.id)||0),attacks=us.map(u=>o.swings.get(u.id)||0);
  assert.ok(distances.every(d=>d>GOD.near),`${kind} cannot march beyond the birth leash: ${distances}`);
  assert.ok(strikes.some(n=>n>0),`${kind} never lands a real arrow during the battle: ${strikes}`);
  assert.ok(attacks.every(n=>n>0),`${kind}: every member attacks in the actual battle: ${attacks}`);
  assert.ok(us.some(u=>!g.units.includes(u)&&u.hp<=0),'a real enemy combat death removes a conjured body');
  assert.ok(us.every(u=>g.units.includes(u)||u.hp<=0),'a persistent conjured body vanished without dying');
  assert.ok(us.every(u=>u.wave==null),'conjured bodies do not invent scheduled wave membership');
  console.log(JSON.stringify({side,seed,duelUnlocked:t0,elapsed:g.time-t0,waves:g.waveNo-w0,distances,strikes,attacks,deaths:us.filter(u=>!g.units.includes(u)).length}));
}

// Raise Dead receives the same real victory. A living, ordinarily recruited Good raider
// begins a focused raid at the Evil keep, facing real ordinarily recruited defenders.
// They must genuinely kill it while the power's curse is active. Only pre-combat positions are set.
{
  const g=earned(7,1),S=g.sides[1],o=observe(g),K=S.keep;
  const victim=g.units.find(u=>g.doomable(1,u)),defenders=g.units.filter(u=>u.s===1&&u.hp>0&&['melee','ranged','pike','heavy'].includes(u.type)).slice(0,3);
  assert.ok(defenders.length>=2&&victim&&g.armyRoom(1)>0,'actual ordinary defenders, eligible living enemy and free army slot');
  const p=g.openNear(g.cx(K)-4,g.cy(K));assert.ok(p);
  assert.ok(Math.min(...g.units.filter(u=>u.s===0&&u!==victim&&u.hp>0&&u.type!=='worker').map(u=>Math.hypot(u.x-p[0],u.y-p[1])))>GOD.raise.seek+5,'the corpse is far from all other enemies');
  Object.assign(victim,{x:p[0],y:p[1],px:p[0],py:p[1],target:null,slot:null,look:0});
  for(const [i,u] of defenders.entries()){
    const pos=g.openNear(p[0]+(i%2?1:-1),p[1]+(i===2?1:0));assert.ok(pos);
    Object.assign(u,{x:pos[0],y:pos[1],px:pos[0],py:pos[1],target:null,slot:null,look:0});
  }
  const oldHp=victim.hp;assert.ok(oldHp>0);assert.ok(g.castPower(1,'raiseDead',...p));assert.ok(victim.doom>g.time);
  const bornAt=g.time;let risen;
  for(let i=0;i<40*20&&!risen;i++){g.step();g.events.length=0;risen=g.units.find(u=>u.summon==='skeleton');}
  assert.ok(risen&&victim.hp<=0&&!g.units.includes(victim),'a genuine battle death creates exactly one raised soldier');
  assert.ok(risen.born>=bornAt&&risen.s===1&&risen.until===null);
  const start=[risen.x,risen.y];
  // Verify active marching while other enemies are still beyond even a risen unit's wider sight.
  let farWhileNoTarget=0;
  for(let i=0;i<15*20&&g.units.includes(risen);i++){
    g.step();g.events.length=0;
    if(Math.min(...g.units.filter(u=>u.s===0&&u.hp>0&&u.type!=='worker').map(u=>g.dist(risen,u)))>GOD.raise.seek)farWhileNoTarget=Math.max(farWhileNoTarget,Math.hypot(risen.x-start[0],risen.y-start[1]));
  }
  assert.ok(farWhileNoTarget>GOD.near,`raised soldier remains inert when no enemy is in sight: ${farWhileNoTarget}`);
  for(let i=0;i<160*20&&g.winner<0&&g.units.includes(risen);i++){
    g.step();g.events.length=0;assert.ok(g.census(1).army<=RULES.armyCap);
    if((o.movement.get(risen.id)?.far||0)>GOD.near&&o.hits.get(risen.id))break;
  }
  const dist=o.movement.get(risen.id)?.far||0,damage=o.hits.get(risen.id)||0;
  assert.ok(dist>GOD.near,`raised soldier failed to march away from corpse ${start}: ${dist}`);
  assert.ok(damage>0,'raised soldier joins actual attacks');
  assert.ok(g.units.includes(risen)&&risen.hp>0&&g.time-risen.born>40,'same raised soldier survives beyond its former lifetime while attacking');
  for(let i=0;i<100*20&&g.units.includes(risen)&&g.winner<0;i++){g.step();g.events.length=0;}
  assert.ok(!g.units.includes(risen)&&risen.hp<=0,'raised body dies from real battle damage, not a timer');
  console.log(JSON.stringify({side:1,raised:true,castAt:bornAt,risenAt:risen.born,dist,damage,deathAt:g.time}));
}

// Watching keeps the deliberate development pacing: summon troops still advance to
// the front, but cannot jump the spectator's pre-siege patrol limit to rush a keep.
{
  const g=earned(7,1),S=g.sides[1],K=S.keep;g.human=-1;assert.ok(g.watchingDevelopment());
  const o=observe(g),p=g.openNear(g.cx(K)-4,g.cy(K));assert.ok(p&&g.castPower(1,'goblinArchers',...p));
  const us=g.units.filter(u=>u.summon==='goblin');let front=0;
  for(let i=0;i<100*20&&g.winner<0;i++) {
    g.step();g.events.length=0;assert.ok(g.watchingDevelopment());
    for(const u of us){front=Math.max(front,MID-u.x);assert.ok(MID-u.x<=WATCH_DEVELOPMENT.patrolPush+4.5,'summon rushed beyond the watched front');}
  }
  assert.ok(us.every(u=>(o.movement.get(u.id)?.far||0)>GOD.near),'summons advance in Watch as well');
  console.log(JSON.stringify({watch:true,side:1,front,travel:us.map(u=>o.movement.get(u.id)?.far||0)}));
}
