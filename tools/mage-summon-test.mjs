import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {UNITS,RESOURCES} from '../src/data.js';
import {W,H,MID} from '../src/map.js';
const dt=.05,isMage=u=>u.summon==='mage',live=(g,s)=>g.units.filter(u=>u.hp>0&&u.s===s&&isMage(u)),wallet=S=>RESOURCES.map(k=>S[k]);
function route(g,s){
 // Real contiguous dry route, outside the sanctioned arena, on caster bank.
 for(let y=18;y<H-18;y++)for(let x=s?MID+15:15;x<(s?W-15:MID-20);x++)if([0,1,2,3,4,5].every(i=>g.open(x+i,y)&&g.regionAt(x+i+.5,y+.5)===g.mainRegion)&&!g.nearIsle(x+3,y+.5))return [[x+.5,y+.5],[x+4.5,y+.5]];
 throw Error('no combat corridor');
}
function fixture(seed){
 const g=new Sim({seed,startingHeroes:false,watchDevelopment:false,wildlife:false});g.waveAt=1e9;g.social.quiet=true;
 for(const S of g.sides){
   S.think=1e9;Object.assign(S,{gold:1000,wood:1000,grain:1000,gems:1000,stone:1000});
   for(const t of ['academy','barracks','farm'])if(!g.standing(S.s,t))assert(g.place(S.s,t,0,true));
   S.tech.add('m2');
 }
 return g;
}
function paidWizard(g,s){
 const S=g.sides[s],hall=g.finished(s,'academy'),before=wallet(S),cost=g.unitCost(s,'wizard');
 assert(g.recruit(s,hall,'wizard'),g.recruitBlock(s,hall,'wizard'));assert.deepEqual(before.map((n,i)=>n-S[RESOURCES[i]]),RESOURCES.map(k=>cost[k]||0));
 const ids=new Set(g.units.map(u=>u.id));for(let i=0;i<UNITS.wizard.time/dt+2&&hall.train;i++){g.time+=dt;g.stepBuilding(hall,dt);}
 const u=g.units.find(u=>!ids.has(u.id)&&u.s===s&&u.type==='wizard');assert(u&&!u.summon);return u;
}
function givePositions(g,u,t){
 const [a,b]=route(g,u.s);Object.assign(u,{x:a[0],y:a[1],px:a[0],py:a[1],state:'guard',target:t,cd:0});Object.assign(t,{x:b[0],y:b[1],px:b[0],py:b[1]});return [a,b];
}
const tick=(g,a)=>{g.time+=dt;const x=a.x,y=a.y;g.stepUnit(a,dt);assert(Math.hypot(a.x-x,a.y-y)<=UNITS[a.type].speed*dt+1e-8,'mage summon physically walks');assert(g.open(a.x|0,a.y|0)&&g.regionAt(a.x,a.y)===g.mainRegion,'actual open support');};
for(const seed of [2,5,7])for(const s of [0,1]){
 const g=fixture(seed),u=paidWizard(g,s),S=g.sides[s],foe=g.sides[1-s],t=g.spawn(1-s,'melee',g.finished(1-s,'barracks'));
 givePositions(g,u,t);g.events.length=0;const before=wallet(S),census=g.census(s),cap=g.armyRoom(s),shots=g.shots.length;
 g.attack(u,t);const [a]=live(g,s);assert(a&&a.type===(s?'slime':'firebird'));assert.equal(a.mageOwner,u.id);assert.equal(a.hitsLeft,3);assert.equal(a.until,g.time+14);assert.equal(u.mageAt,g.time+18);assert.equal(g.shots.length,shots,'summon substitutes one normal fireball');
 assert.deepEqual(g.census(s),census);assert.equal(g.armyRoom(s),cap);assert.deepEqual(wallet(S),before,'spell does not recruit or spend resources');assert.equal(g.unitCost(s,a.type),null);assert.equal(g.recruitBlock(s,g.finished(s,'academy'),a.type),'Not trained here');
 assert.equal(g.events.filter(e=>e.type==='mageSummon'&&e.id===a.id).length,1);
 const hp=t.hp,initial=[a.x,a.y],life=a.until;let moves=0;g.events.length=0;
 while(a.hp>0&&g.time<life+.1){tick(g,a);moves=Math.max(moves,Math.hypot(a.x-initial[0],a.y-initial[1]));}
 const hits=g.events.filter(e=>e.type==='mageHit'&&e.id===a.id);
 assert.equal(hits.length,3);assert.deepEqual(hits.map(e=>e.hitsLeft),[2,1,0]);assert.equal(hp-t.hp,3*UNITS[a.type].dmg);assert(moves>.7&&g.time<life&&a.hp<=0,'three positive strikes then immediate expiry');
 const counters=[S.kills,S.lost,foe.kills,foe.lost,S.recruited];g.reap();assert(!g.units.includes(a));assert.deepEqual([S.kills,S.lost,foe.kills,foe.lost,S.recruited],counters);
 assert.equal(g.events.filter(e=>e.type==='mageExpire'&&e.id===a.id&&e.reason==='spent').length,1);assert(!g.events.some(e=>e.type==='death'&&e.kind==='mage'));
 assert.deepEqual(g.census(s),census);assert.deepEqual(wallet(S),before);
 // Cooldown won't be reset by expiry; the intervening attack remains a fireball.
 const m=u.mageAt;u.cd=0;g.attack(u,t);assert.equal(live(g,s).length,0);assert.equal(u.mageAt,m);assert.equal(g.shots.at(-1).kind,'fireball');
 g.time=m;u.cd=0;g.attack(u,t);const b=live(g,s)[0];assert(b&&b.id!==a.id);
 // An already-active caster doesn't add another even when forced beyond cooldown.
 const oldAt=u.mageAt;u.mageAt=g.time;assert.equal(g.mageCast(u,t),false);assert.equal(live(g,s).length,1);u.mageAt=oldAt;
 // Second mage can still be PAID with first transient alive; spell has no class slot.
 const u2=paidWizard(g,s);givePositions(g,u2,t);assert(g.mageCast(u2,t));assert.equal(live(g,s).length,2);
 assert.equal(g.census(s).roles.wizard,2);assert.equal(g.recruitBlock(s,g.finished(s,'academy'),'wizard'),'This class is at its limit');
 const u3=g.spawn(s,'wizard',g.finished(s,'academy'));givePositions(g,u3,t);assert(!g.mageCast(u3,t),'independent faction transient cap');
 // Existing actual god summons still own real army places, permanent lifetime.
 const permanent=g.conjure(s,s?'goblinArcher':'elfArcher',u.x,u.y,s?'goblin':'elf'),raised=g.conjure(s,'skeleton',u.x,u.y,'skeleton');assert.equal(permanent.until,null);assert.equal(raised.until,null);
 assert.equal(g.census(s).army,census.army+4,'two additional paid/fixture wizards and two permanent god bodies; transient excluded');
 assert(!g.doomable(1-s,b),'cannot raise a temporary spell body');assert(!g.doomable(1-s,permanent));
 // Ward/healing and curse may affect an attackable body, but never reset hits or lifetime.
 const left=b.hitsLeft,end=b.until;g.hurt(b,4,1-s,1,false);g.heal(b,2,u);g.ward(b);g.curse(b);
 assert.equal(b.hitsLeft,left);assert.equal(b.until,end);
 // Real truce freezes all transient strikes even against an ordinary adjacent soldier.
 g.duel.truce=true;const h=t.hp,n=g.events.filter(e=>e.type==='mageHit').length;for(let j=0;j<10;j++)tick(g,b);assert.equal(t.hp,h);assert.equal(g.events.filter(e=>e.type==='mageHit').length,n);g.duel.truce=false;
 // Target filter excludes real worker, neutral, building and sanctioned seats/spectators.
 const worker=g.units.find(x=>x.s===1-s&&x.type==='worker'),creep=g.units.find(x=>x.s===2),building=foe.keep;
 assert(!g.mageFoe(b,worker)&&!g.mageFoe(b,creep)&&!g.mageFoe(b,building));g.duel.challenge={};t.watch={};assert(!g.mageFoe(b,t));t.watch=null;g.duel.seat[1-s]=t;assert(!g.mageFoe(b,t));g.duel.seat[1-s]=null;g.duel.challenge=null;
 // A caster dying expires its existing spell even before its 14s deadline.
 u.hp=0;g.reap();tick(g,b);assert(b.hp<=0);g.reap();assert(g.events.some(e=>e.type==='mageExpire'&&e.id===b.id&&e.reason==='caster'));
 const other=live(g,s).find(x=>x.mageOwner===u2.id);assert(other);g.time=other.until;tick(g,other);g.reap();assert(g.events.some(e=>e.type==='mageExpire'&&e.id===other.id&&e.reason==='timeout'));assert(g.units.includes(permanent)&&g.units.includes(raised)&&permanent.hp>0&&raised.hp>0);
 console.log('mage test',seed,s,hits.length,'positive hits; movement',moves.toFixed(2));
}

// These are genuine attackable battlefield bodies, not cosmetic invulnerable
// particles. An opposing paid-class hero or keep can target them, but reaping
// them does not manufacture kills, experience, army deaths or Raise Dead bodies.
for(const s of [0,1]){
 const g=fixture(7),u=paidWizard(g,s),enemy=1-s,barracks=g.finished(enemy,'barracks'),S=g.sides[enemy],t=g.spawn(enemy,'melee',barracks);
 givePositions(g,u,t);assert(g.mageCast(u,t));const a=live(g,s)[0];
 const c=g.census(s),counts=[S.kills,S.lost,g.sides[s].kills,g.sides[s].lost],oldLoss=S.losses.melee||0;
 // Real hero spawn through the existing recruitment gate's casualty fixture.
 S.losses.melee=99;barracks.train='champion';const hero=g.spawn(enemy,'champion',barracks);barracks.train=null;S.losses.melee=oldLoss;assert(hero);
 const [x,y]=route(g,s)[1];Object.assign(u,{x,y});Object.assign(hero,{x:a.x+.35,y:a.y,state:'guard',cd:0});
 assert.equal(g.findTarget(hero),a,'ordinary enemy hero acquires transient spell as a combat target');
 g.attack(hero,a);while(a.hp>0){hero.cd=0;g.attack(hero,a);}
 assert(a.hp<=0);g.reap();assert(!g.units.includes(a));assert.equal(hero.xp,0);assert.equal(hero.kills,0);assert.deepEqual([S.kills,S.lost,g.sides[s].kills,g.sides[s].lost],counts);assert.deepEqual(g.census(s),c);
 assert(g.events.some(e=>e.type==='mageExpire'&&e.id===a.id&&e.reason==='killed'));
 // The keep itself aims its existing arrow at a transient near its doors.
 g.time+=19;givePositions(g,u,t);assert(g.mageCast(u,t));const m=live(g,s)[0],K=S.keep,door=g.door(K);const p=g.openNear(door.x,door.y);assert(p);Object.assign(m,{x:p[0],y:p[1],px:p[0],py:p[1]});K.cd=0;g.stepBuilding(K,.05);
 assert(g.shots.some(q=>q.kind==='arrow'&&q.t===m),'real existing keep defense targets the attackable summon');
 const hp=m.hp;g.stepShots(5);assert(m.hp<hp,'actual keep arrow hits it');
 // A finished match freezes its own tick; no postgame spell damage can occur.
 const stable=t.hp;g.winner=s;g.step();assert.equal(t.hp,stable);
}

// Actual game loop: once both paid wizards reach a battlefield with infantry,
// their ordinary own stepUnit combat casts; no test calls attack/mageCast or
// changes the spell clocks. This verifies dispatch under real sim update order.
{
 const g=fixture(5),wizards=[paidWizard(g,0),paidWizard(g,1)],[a,b]=route(g,0);
 for(const s of [0,1]){
   const p=s?b:a,u=wizards[s];Object.assign(u,{x:p[0],y:p[1],px:p[0],py:p[1],state:'march',lane:1,step:0,target:null,look:0});
   for(let j=0;j<2;j++){
     const ally=g.spawn(s,'melee',g.finished(s,'barracks'));const x=p[0]+(s?-.5:.5),y=p[1]+(j?-.18:.18);
     Object.assign(ally,{x,y,px:x,py:y,state:'march',lane:1,step:0,target:null,look:0});
   }
 }
 const cast=[0,0],hit=[0,0],reaped=[0,0];g.events.length=0;
 for(let i=0;i<400;i++){
   g.step();for(const e of g.events){if(e.type==='mageSummon')cast[e.s]++;if(e.type==='mageHit')hit[e.s]++;if(e.type==='mageExpire')reaped[e.s]++;}g.events.length=0;
 }
 assert(cast.every(n=>n>0),'both ordinary trained casters actually summon in the full game loop');assert(hit.some(n=>n>0),'real temp attacks arise naturally in this legal battle');assert(reaped.some(n=>n>0),'actual game loop reaps temporary spells');
 console.log('real battle loop',cast,hit,reaped);
}
