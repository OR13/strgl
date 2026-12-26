import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {View} from '../src/view.js';
import {groundY} from '../src/ground.js';
import {GOD_POWER_IDS,GOD_POWERS,GOD,TECH,RESOURCES,UPGRADES,HEROES,UNITS} from '../src/data.js';
import {researchStyle} from '../src/hud.js';

const make=(sim,calm=false)=>Object.assign(Object.create(View.prototype),{
 sim,fx:[],bits:[],flashes:[],heat:[],t:0,shake:0,look:{x:50,y:45},zoom:60,lw:1000,lh:600,
 weatherOpts:{reducedFlashes:calm,reducedMotion:calm}
});
const snapshot=g=>JSON.stringify([g.sides.map(S=>[...RESOURCES.map(k=>S[k]),[...S.tech],S.casts,S.powerAt,S.ups]),g.units.map(u=>[u.id,u.s,u.type,u.x,u.y,u.hp,u.doom]),g.buildings.map(b=>[b.id,b.hp,b.done])]);
function collect(g,fn,calm=false){
 g.events.length=0;assert.ok(fn(),'the real simulation must accept the action');
 const before=snapshot(g),v=make(g,calm);
 for(const e of g.events)v.onEvent(e);
 assert.equal(snapshot(g),before,'visual event dispatch must not mutate the battle');
 return v;
}
function geometry(v){
 const f=v.fx[0];if(f)v.look={x:f.x??f.x0,y:f.z??f.z0};
 let n=0;const p={at(...xs){assert.ok(xs.every(Number.isFinite),'finite transform');return this;},put(kind,...xs){assert.ok(['flat','cone','glow','blob'].includes(kind));for(const x of xs)if(typeof x==='number')assert.ok(Number.isFinite(x),'finite geometry');n++;return this;}};
 v.drawShapes(p,.2);assert.ok(n<=40*28,'bounded geometry workload');return n;
}
const g=new Sim({seed:3,human:0,startingHeroes:false,startingTowers:false,wildlife:false});
g.waveAt=1e9;for(const S of g.sides){S.duelWins=1;S.think=1e9;for(const k of RESOURCES)S[k]=1000;}
const barracks=[0,1].map(s=>g.place(s,'barracks',0,true)),units=[0,1].map(s=>g.spawn(s,'melee',barracks[s]));
for(const u of units){const a=g.openNear(g.cx(g.sides[u.s].keep)+(u.s?-4:4),g.cy(g.sides[u.s].keep));Object.assign(u,{x:a[0],y:a[1]});u.hp*=.4;}
const kinds={};
for(const id of GOD_POWER_IDS){
 const s=GOD_POWERS[id].side,own=units[s],foe=units[1-s],t=id==='elvenArchers'||id==='goblinArchers'||id==='healingLight'?own:foe;
 const v=collect(g,()=>g.castPower(s,id,t.x,t.y));
 assert.ok(v.fx.length>0,'actual cast has a shape '+id);assert.ok(geometry(v)>0,'real geometry '+id);
 kinds[id]=v.fx.map(f=>f.k);
 if(id==='healingLight'){assert.ok(v.fx.filter(f=>f.k==='ring'&&f.grounded).length>=2);assert.ok(v.fx.every(f=>f.k==='ring'||f.k==='pillar'),'the central healing area and actual healed recipients are circular');}
 else if(id==='raiseDead'){assert.ok(v.fx.filter(f=>f.k==='ring'&&f.grounded).length>=2&&v.fx.some(f=>f.k==='beam'));assert.ok(v.fx.every(f=>f.k==='ring'||f.k==='beam'),'raise curse targets are circular');}
 else if(id==='elvenArchers'||id==='goblinArchers'){assert.ok(v.fx.some(f=>f.k==='ring'&&f.grounded));assert.ok(!v.fx.some(f=>f.k==='rune'||f.k==='sigil'),'summon arrival markers are circular');}
 else {const warning=v.fx.find(f=>f.k==='rune'&&f.pattern===({blizzardShards:'frost',meteorStrike:'ember'})[id]);assert.ok(warning,'unchanged weather strike telegraph '+id);const duration=id==='blizzardShards'?GOD.shards.delay+(GOD.shards.n-1)*GOD.shards.every:GOD.meteor.delay;assert.equal(warning.life,duration,'warning lasts through actual strike timing');}
}
assert.ok(kinds.elvenArchers.includes('ring')&&kinds.elvenArchers.includes('pillar')&&!kinds.elvenArchers.includes('crystals'));
assert.ok(kinds.goblinArchers.every(k=>k==='ring'));
assert.ok(kinds.blizzardShards.includes('crystals')&&!kinds.blizzardShards.includes('pillar'));
assert.ok(kinds.healingLight.includes('pillar')&&!kinds.healingLight.includes('crystals'));
assert.ok(kinds.meteorStrike.includes('ring')&&!kinds.meteorStrike.includes('beam'));
assert.ok(kinds.raiseDead.includes('beam')&&!kinds.raiseDead.includes('pillar'));
// Actual cursed death raises a skeleton and dispatches the matching seal. No periodic fake resurrection.
const vRise=collect(g,()=>{g.hurt(units[0],1e6,1);g.reap();return g.units.some(u=>u.summon==='skeleton');});
assert.ok(vRise.fx.some(f=>f.k==='ring'&&f.grounded&&f.r1===.65));assert.ok(!vRise.fx.some(f=>f.k==='sigil'||f.k==='rune'));
for(const s of [0,1]){
 const S=g.sides[s],v=collect(g,()=>g.buyTech(s,'a1'));
 assert.ok(v.fx.some(f=>f.k==='ring'&&f.lift>1.9)&&!v.fx.some(f=>f.k==='sigil'||f.k==='rune'),'visible circular research halo above roof');
 const host=g.standing(s,TECH.a1.at)||S.keep;assert.ok(v.fx.every(f=>Math.hypot(f.x-g.cx(host),f.z-g.cy(host))<1e-8),'actual research host');
 const b=g.place(s,'forge',0,true); const v2=collect(g,()=>g.buyUpgrade(s,b,'forge'),true);
 assert.ok(v2.fx.every(f=>f.spin===0));assert.ok(v2.flashes.every(f=>f.power<=2));assert.ok(geometry(v2)>0);
 for(const [q,building] of [[v,host],[v2,b]]){
   assert.ok(q.fx.every(f=>f.k==='ring'||f.k==='crystals'),'no purchase draws a square or triangle');
   const halo=q.fx.find(f=>f.k==='ring');assert.ok(halo&&halo.lift===q.roofY(building)+.42);
   assert.equal(halo.c,s?'#dd372d':'#7cc4ff');
   assert.ok(halo.r0<halo.r1&&halo.r1<=.75,'compact expanding circle');
   const ringOnly=make(g);ringOnly.fx=[{...halo,age:0}];ringOnly.unitGroundSampler=()=>.35;ringOnly.look={x:halo.x,y:halo.z};
   let count=0,origin;
   ringOnly.drawShapes({at(x,y,z){origin=[x,y,z];return this;},put(k,dx,dy,dz){
     assert.equal(k,'glow');assert.equal(origin[1],halo.lift);assert.equal(dy,0,'absolute roof is not lifted twice');
     assert.ok(Math.hypot(dx,dz)>halo.r0&&Math.hypot(dx,dz)<halo.r1);count++;return this;
   }},.23);assert.ok(count>=10&&count<=28);
 }

}
// Receive actual spell impact events from the previously accepted and paid casts, rather than
// presenting a false contact at the warning. Blizzard fragments and the meteor rock have distinct geometry.
const impact=collect(g,()=>{for(let i=0;i<80&&g.shots.length;i++)g.stepShots(.05);return g.events.some(e=>e.type==='shard')&&g.events.some(e=>e.type==='boom'&&e.god);});
assert.ok(impact.fx.some(f=>f.k==='crystals')&&impact.fx.some(f=>f.k==='ring'&&f.c==='#ff903e'));
assert.ok(geometry(impact)>0);
const sigKinds={};
for(const type of Object.keys(HEROES))for(const s of [0,1]){
 const m=new Sim({seed:6,human:0,startingHeroes:false,startingTowers:false,wildlife:false});
 const B=m.place(s,UNITS[type].building,0,true);m.sides[s].losses[HEROES[type].class]=99;B.train=type;
 const h=m.spawn(s,type,B);B.train=null;
 const target=m.spawn(1-s,'melee',m.place(1-s,'barracks',0,true));
 Object.assign(h,{x:40,y:4,specialAt:0});Object.assign(target,{x:41.2,y:4.1});h.target=target;
 const v=collect(m,()=>{const ok=m.heroSignature(h);for(let i=0;i<30&&m.shots.length;i++)m.stepShots(.05);return ok&&target.hp<target.max;});
 assert.ok(v.fx.length>0&&geometry(v)>0,'actual signature geometry '+type);
 sigKinds[type+':'+s]=v.fx.map(f=>[f.k,f.sides,f.c]);
 if(type==='ranger')assert.ok(v.fx.some(f=>f.k==='beam'));
 else if(type==='archmage'){assert.ok(v.fx.filter(f=>f.k==='ring'&&f.grounded&&f.r1>1).length>=2);assert.ok(!v.fx.some(f=>f.k==='sigil'||f.k==='rune'),'both archmage cast and impact are circular');}
 else assert.ok(v.fx.filter(f=>f.k==='ring'&&f.grounded&&f.r1>=2).length===2&&!v.fx.some(f=>f.k==='sigil'),'hero shockwaves and recipient marks are circular');
}
for(const type of Object.keys(HEROES))assert.notDeepEqual(sigKinds[type+':0'],sigKinds[type+':1']);
// Ordinary fireballs ward/curse actual recipients; level celebrations also used angular
// markers around heroes. Check both factions' real events and circular geometry.
for(const s of [0,1]){
 const m=new Sim({seed:6,human:s,startingHeroes:false,startingTowers:false,wildlife:false});
 const A=m.place(s,'academy',0,true),bs=[0,1].map(k=>m.place(k,'barracks',0,true)),wizard=m.spawn(s,'wizard',A),ally=m.spawn(s,'melee',bs[s]),foe=m.spawn(1-s,'melee',bs[1-s]);
 Object.assign(wizard,{x:40,y:4});Object.assign(ally,{x:41.8,y:4.2});Object.assign(foe,{x:42.2,y:4});const marked=s?foe:ally;
 const v=collect(m,()=>{m.attack(wizard,foe);for(let i=0;i<30&&m.shots.length;i++)m.stepShots(.05);return (s?foe.curse:ally.ward)>m.time&&m.events.some(e=>e.type==='boom'&&e.marks?.length);});
 assert.ok(v.fx.some(f=>f.k==='ring'&&f.grounded&&f.c===(s?'#dd372d':'#7cc4ff')&&f.x===marked.x&&f.z===marked.y));assert.ok(!v.fx.some(f=>f.k==='sigil'||f.k==='rune'),'actual mark uses no angular glyph');assert.ok(geometry(v)>0);
 const C=bs[s];m.sides[s].losses.melee=99;C.train='champion';const h=m.spawn(s,'champion',C);C.train=null;
 const level=collect(m,()=>{m.gainXp(h,45);return h.level>1;});assert.ok(level.fx.some(f=>f.k==='ring'&&f.grounded&&f.r1===.69&&f.fine));assert.ok(level.fx.every(f=>f.k==='ring'));assert.equal(level.bits.length,3);assert.equal(level.flashes.length,0,'no level-up floodlight');assert.ok(geometry(level)>0);
}
// The natural founding champion duel was the reported square-on-stone animation.
const duel=new Sim({seed:7});
let duelSigs=[];
for(let i=0;i<180*20&&!duelSigs.length;i++){
 duel.step();if(duel.duel.phase==='fight'){
   const es=duel.events.filter(e=>e.type==='sig'&&e.unit==='champion');
   if(es.some(e=>e.s===0)&&es.some(e=>e.s===1))duelSigs=es;
 }duel.events.length=0;
}
assert.equal(duelSigs.length,2,'both founding champions really used their signatures in an actual duel');
for(const calm of [false,true]){
 const v=make(duel,calm),prior=snapshot(duel);
 for(const e of duelSigs)v.onEvent(e);
 assert.equal(v.fx.filter(f=>f.grounded&&f.r1>=2).length,4);
 assert.ok(v.fx.every(f=>f.k==='ring'),'no square or triangular combat glyphs');
 assert.equal(v.fx.filter(f=>f.grounded&&f.r1===.5).length,2,'real hit and ward recipient rings');
 assert.equal(snapshot(duel),prior,'no change to actual duel damage or state');
 // Draw only the new grounded shockwaves, then check each segment's world height and radial locus.
 const rings=v.fx.filter(f=>f.grounded);v.fx=rings;v.look={x:duelSigs[0].x,y:duelSigs[0].y};
 let origin,commands=0;
 v.drawShapes({at(x,y,z){origin=[x,y,z];return this;},put(k,dx,dy,dz){
   assert.equal(k,'glow');const [x,y,z]=origin;
   assert.ok(Math.abs(dy-Math.max(0,groundY(duel.map.terrain,x+dx,z+dz)))<1e-9,'ring follows actual stone surface once');
   assert.ok(Math.hypot(dx,dz)>.1);commands++;return this;
 }},.23);
 assert.ok(commands>40&&commands<=rings.length*28,'bounded visible circular segments');
}
// Direct overlap stress: same event geometry still bounded, expires even when offscreen,
// and reduced flashes/motion lower output without changing cast semantics.
const v=make(g,true),events=GOD_POWER_IDS.map(id=>({type:'power',id,s:GOD_POWERS[id].side,x:40,y:40,r:2.5,spots:[[41,40],[40,41],[39,40]]}));
for(let i=0;i<40;i++)for(const e of events)v.onEvent(e);
assert.ok(v.fx.length<=40&&v.bits.length<=900&&v.flashes.length<=48);
assert.ok(v.fx.every(f=>f.spin===0));assert.ok(v.flashes.every(f=>f.power<=8.5));
geometry(v);v.look={x:-1000,y:-1000};v.drawShapes({at(){throw Error('offscreen geometry submitted');}},.1);v.drawShapes({at(){throw Error('expired geometry submitted');}},10); // age/cull without geometry
assert.equal(v.fx.length,0);
// A long soul tether crossing the camera cannot be culled merely because its midpoint is distant.
const tether=make(g);tether.look={x:0,y:0};tether.zoom=8;tether.lw=412;tether.lh=915;
tether.beam(-4,0,100,0,'#913349','#8fe887',1);let visible=0;
tether.drawShapes({at(){return this;},put(){visible++;return this;}},.15);assert.equal(visible,2);
tether.look={x:-100,y:-100};tether.drawShapes({at(){throw Error('offscreen tether submitted');}},.1);
assert.notEqual(researchStyle(0).background,researchStyle(1).background);
assert.notEqual(researchStyle(0).accent,researchStyle(1).accent);
assert.deepEqual(researchStyle(0,false),researchStyle(1,false),'dormant is neutral and readable');
console.log('Faction FX: six genuine casts, six hero signatures, actual impacts, raised skeleton and research purchases; distinct geometry, no simulation mutation, bounded queues and reduced-motion/flash preference.');
