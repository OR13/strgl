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
for(const [seed,side,id,kind] of [[2,0,'elvenArchers','elf'],[1,1,'goblinArchers','goblin']]){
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

// Exact unmodified Watch seed1 naturally wins Evil's first sanctioned duel,
// casts Raise Dead, kills actual cursed Good soldiers off the isle, and raises
// three persistent bodies. No combat positions, HP, wins or resources are set.
{
  const g=new Sim({seed:1}),S=g.sides[1],o=observe(g),raised=[],longLived=new Set(),farWhileNoTarget=new Map(),rise=g.rise.bind(g),casts=[];
  g.rise=u=>{
    const side=u.doomBy??1,room=g.armyRoom(side),safe=!g.nearIsle(u.x,u.y),alive=g.units.filter(a=>a.s===side&&a.summon==='skeleton'&&a.hp>0).length;
    assert.ok(u.hp<=0&&u.doom>g.time,'real cursed enemy death');
    const body=rise(u);if(body){assert.equal(side,1);assert.ok(room>0&&safe&&alive<GOD.raise.alive);assert.equal(body.until,null);raised.push({body,victim:u,birth:g.time,x:body.x,y:body.y});}
    return body;
  };
  for(let i=0;i<360*20&&g.winner<0;i++){
    g.step();for(const e of g.events)if(e.type==='power'&&e.id==='raiseDead')casts.push({t:g.time,spots:e.spots});g.events.length=0;
    assert.ok(g.census(1).army<=RULES.armyCap);
    for(const {body,birth,x,y} of raised)if(g.units.includes(body)&&body.hp>0){
      if(!body.target&&Math.min(...g.units.filter(u=>u.s===0&&u.hp>0&&u.type!=='worker').map(u=>g.dist(body,u)))>GOD.raise.seek)farWhileNoTarget.set(body.id,Math.max(farWhileNoTarget.get(body.id)||0,Math.hypot(body.x-x,body.y-y)));
      if(g.time-birth>40&&(o.hits.get(body.id)||0)>0)longLived.add(body.id);
    }
    if(raised.length>=3&&raised.slice(0,3).every(({body})=>!g.units.includes(body)))break;
  }
  assert.ok(S.duelWins>0&&casts.length&&raised.length>=3,'natural AI earns the power and really raises cursed dead');
  const first=raised.slice(0,3),distance=first.map(({body})=>o.movement.get(body.id)?.far||0),strikes=first.map(({body})=>o.hits.get(body.id)||0);
  assert.ok(first.every(({body,victim})=>!g.units.includes(victim)&&victim.hp<=0&&body.until===null));
  assert.ok(distance.every(d=>d>GOD.near)&&first.some(({body})=>(farWhileNoTarget.get(body.id)||0)>GOD.near),'raised bodies leave genuine distant corpses while no foe is in sight');
  assert.ok(strikes.every(n=>n>0),'all three natural raised soldiers deal real damage');
  assert.ok(first.every(({body})=>longLived.has(body.id)),'same natural raised soldiers live past forty seconds while attacking');
  assert.ok(first.every(({body})=>!g.units.includes(body)&&body.hp<=0),'persistent bodies fall through real battle damage, never timeout');
  console.log(JSON.stringify({side:1,seed:1,raised:true,castAt:casts[0].t,distance,strikes,deathAt:g.time}));
}

// Watching keeps the deliberate development pacing: summon troops still advance to
// the front, but cannot jump the spectator's pre-siege patrol limit to rush a keep.
{
  const g=earned(1,1),S=g.sides[1],K=S.keep;g.human=-1;assert.ok(g.watchingDevelopment());
  const o=observe(g),p=g.openNear(g.cx(K)-4,g.cy(K));assert.ok(p&&g.castPower(1,'goblinArchers',...p));
  const us=g.units.filter(u=>u.summon==='goblin');let front=0;
  for(let i=0;i<100*20&&g.winner<0;i++) {
    g.step();g.events.length=0;assert.ok(g.watchingDevelopment());
    for(const u of us){front=Math.max(front,MID-u.x);assert.ok(MID-u.x<=WATCH_DEVELOPMENT.patrolPush+4.5,'summon rushed beyond the watched front');}
  }
  assert.ok(us.every(u=>(o.movement.get(u.id)?.far||0)>GOD.near),'summons advance in Watch as well');
  console.log(JSON.stringify({watch:true,side:1,front,travel:us.map(u=>o.movement.get(u.id)?.far||0)}));
}
