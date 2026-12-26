// Render-only fixture: genuine paid/match events, existing default raw commands,
// and synthetic non-flat support injected into the existing opt-in contract.
// Optional --out/--against compare exact default records between two checkouts.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {Sim} from '../src/sim.js';
import {View} from '../src/view.js';
import {GOD_POWER_IDS,GOD_POWERS,RULES,RESOURCES} from '../src/data.js';
import {landActorSupportY,buildingSupportY} from '../src/ground.js';
import {W,H,WATER} from '../src/map.js';
const opt=process.argv.slice(2),arg=k=>opt[opt.indexOf(k)+1],old=!View.prototype.drawLandShots;
// The pre-extraction checkout can be sampled by taking its actual original
// render-loop blocks, unmodified, with the same definitions from its module.
if(old){
 const src=readFileSync(new URL('../src/view.js',import.meta.url),'utf8');
 const fx=src.slice(src.indexOf('const FX ='),src.indexOf('const MAX_FX'));
 const shot=src.slice(src.indexOf('    // Projectiles\n'),src.indexOf('    for(const [i,[x,z,y,size,rate]]'));
 const bits=src.slice(src.indexOf('    // Particles\n'),src.indexOf('    for (const f of this.flashes)'));
 View.prototype.drawLandShots=new Function('p','alpha','dt','lamps',fx+'const GOOD=0, RULES={tick:1/20},lerp=(a,b,t)=>a+(b-a)*t,sim=this.sim;'+shot);
 View.prototype.drawBits=new Function('p','dt','fx','const PITCH=.92;'+bits);
}
const g=new Sim({seed:3,human:0,startingHeroes:false,startingTowers:false,wildlife:false});
g.waveAt=1e9;for(const S of g.sides){S.duelWins=1;S.think=1e9;for(const k of RESOURCES)S[k]=1000;}
const actors=[0,1].map(s=>{
 const b=g.place(s,'barracks',0,true),u=g.spawn(s,'melee',b);const a=g.openNear(g.cx(g.sides[s].keep)+(s?-4:4),g.cy(g.sides[s].keep));
 Object.assign(u,{x:a[0],y:a[1]});u.hp*=.4;return u;
});
const sample=(_T,x,z)=>.13+.002*x+.001*z; // a real varying plane, not a constant rise
function view(sampler,calm=false){return Object.assign(Object.create(View.prototype),{sim:g,fx:[],bits:[],flashes:[],heat:[],t:0,shake:0,look:{x:W/2,y:H/2},zoom:200,lw:1000,lh:600,weatherOpts:{reducedFlashes:calm,reducedMotion:calm},unitGroundSampler:sampler});}
function pen(){const commands=[];return {commands,at(...a){commands.push(['at',...a]);return this;},put(...a){commands.push(['put',...a]);return this;},glow(...a){commands.push(['glow',...a]);return this;}};}
function fixedRandom(fn){const prev=Math.random;let seed=12345;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;try{return fn();}finally{Math.random=prev;}}
const snapshot=()=>JSON.stringify([g.time,g.units.map(u=>[u.id,u.x,u.y,u.hp,u.doom]),g.sides.map(s=>[s.casts,s.powerAt]),g.shots.map(s=>[s.id,s.age,s.tx,s.ty])]);
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-9,msg||a+' != '+b);
const lift=(x,z)=>landActorSupportY(g,x,z,sample);
const records=[];
function eventViews(events,label){
 const before=snapshot(),v=view(),w=view(sample,true);
 fixedRandom(()=>events.forEach(e=>v.onEvent(e)));
 const p=pen();v.drawShapes(p,.2); const bits=structuredClone(v.bits),flashes=structuredClone(v.flashes);
 const q=pen();v.drawBits(q,.1,{windX:.1,windZ:-.1});
 records.push({label,shapes:p.commands,bits,flashes,particles:q.commands});
 if(!old){
   // Replay with identical RNG and preferences. Inferred geometry/support must
   // not alter count, lifetime, event side effects, or gameplay.
   const z=view(sample);fixedRandom(()=>events.forEach(e=>z.onEvent(e)));
   assert.equal(z.bits.length,bits.length);assert.equal(z.flashes.length,flashes.length);
   for(let i=0;i<bits.length;i++){const a=bits[i],b=z.bits[i];near(b.y,a.y+lift(a.x,a.z));assert.equal(b.landFx,true);assert.equal(a.life,b.life);}
   for(let i=0;i<flashes.length;i++){const a=flashes[i],b=z.flashes[i];near(b.y,a.y+lift(a.x,a.z));}
   fixedRandom(()=>events.forEach(e=>w.onEvent(e)));assert.ok(w.fx.every(f=>f.spin===0));assert.ok(w.flashes.every(f=>f.power<=14.4));
   const raised=pen();z.drawShapes(raised,.2);assert.equal(raised.commands.length,p.commands.length,'same primitive draw budget');
   // Existing rune, sigil and crystal already use analytic groundY, not the
   // injected land support. Roof crest too is already absolute. No double-add.
   if(label==='blizzardShards')assert.deepEqual(raised.commands,p.commands,'existing grounded ice rune does not double-add');
   const world=pen();z.drawBits(world,.1,{windX:.1,windZ:-.1});assert.equal(world.commands.length,q.commands.length);
   for(const b of z.bits)assert.ok(b.y>=lift(b.x,b.z)+.05-1e-9,'moving particles never buried');
   assert.ok(z.fx.length<=40&&z.bits.length<=900&&z.flashes.length<=48);
   assert.equal(snapshot(),before,'visual-only dispatch and drawing');
 }
 return events;
}
for(const id of GOD_POWER_IDS){
 const side=GOD_POWERS[id].side,u=['elvenArchers','goblinArchers','healingLight'].includes(id)?actors[side]:actors[1-side];
 g.events.length=0;assert.ok(g.castPower(side,id,u.x,u.y));eventViews(g.events.slice(),id);
}
// Two real spell landings (no fake telegraphs).
g.events.length=0;for(let n=0;n<80&&g.shots.length;n++)g.stepShots(.05);
const impacts=g.events.filter(e=>e.type==='shard'||(e.type==='boom'&&e.god));assert.ok(impacts.some(e=>e.type==='shard')&&impacts.some(e=>e.type==='boom'));
eventViews(impacts,'actual-impacts');
// Genuine normal attack shot and falling god shot at multiple ages.
const target=actors[1];target.hp=target.max;target.x=actors[0].x+2;target.y=actors[0].y;
g.shots.length=0;g.events.length=0;
const arrow=g.shoot({s:0,x:actors[0].x,y:actors[0].y,h:.9},target,1,'arrow',.28);
g.sides[1].powerAt.meteorStrike=0;assert.ok(g.castPower(1,'meteorStrike',actors[0].x,actors[0].y));
const meteor=g.shots.find(s=>s.kind==='meteor');assert.ok(meteor);
const keep=g.sides[0].keep,towerShot=g.shoot({s:0,x:g.cx(keep),y:g.cy(keep),h:3},target,1,'arrow',.3);
for(const f of [0,.43,1]){
 for(const s of g.shots)s.age=s.life*f;
 const before=snapshot(),v=view(),p=pen(),lamps=[];fixedRandom(()=>v.drawLandShots(p,0,0,lamps));
 records.push({label:'shots-'+f,commands:p.commands,lamps});
 if(!old){
   const w=view(sample),q=pen(),lights=[];fixedRandom(()=>w.drawLandShots(q,0,0,lights));
   assert.equal(q.commands.length,p.commands.length);const at=p.commands.filter(c=>c[0]==='at'),rt=q.commands.filter(c=>c[0]==='at');
   for(let j=0;j<g.shots.length;j++){
     const s=g.shots[j],start=s===meteor?0:s===towerShot?buildingSupportY(g,keep,sample):lift(s.x0,s.y0),end=lift(s.tx,s.ty);
     near(rt[j][2],at[j][2]+start+(end-start)*f,'one support interpolation on projectile');
     near(rt[j][1],at[j][1]);near(rt[j][3],at[j][3]);
   }
   assert.equal(snapshot(),before);
 }
}
if(!old){
 // The same real shot contract on an actual road bridge (not seabed) and a
 // real blizzard scattered from a legal bank/bridge target onto open water.
 const bridge=g.map.bridge.findIndex((b,i)=>b&&!g.nearIsle(i%W+.5,(i/W|0)+.5));
 assert.ok(bridge>=0);const bx=bridge%W+.5,bz=(bridge/W|0)+.5;
 g.shots.length=0;g.events.length=0;target.x=bx;target.y=bz;target.hp=target.max;
 g.sides[0].powerAt.blizzardShards=0;assert.ok(g.castPower(0,'blizzardShards',bx,bz));
 const waterShot=g.shots.find(a=>{const c=(a.tx|0)+W*(a.ty|0);return g.map.cells[c]===WATER&&!g.map.bridge[c]&&!g.pierBuilt[c];});
 assert.ok(waterShot,'real blizzard can hit water alongside bridge');
 const across=g.shoot({s:1,x:bx,y:bz,h:.9},actors[0],1,'arrow',.28);
 g.shots=[waterShot,across];waterShot.age=waterShot.life;across.age=0;
 const vD=view(sample),pD=pen();vD.drawLandShots(pD,0,0,[]);
 const D=pD.commands.filter(c=>c[0]==='at');near(D[0][2],0,'falling splash keeps water plane');near(D[1][2],.9+lift(bx,bz),'bridge muzzle on correct support once');
 // Explicit unraised world-space effect and naval events remain unchanged.
 const v=view(),w=view(sample);const events=[{type:'shipHit',x:12,y:H+3},{type:'broadside',x:12,y:H+3}];
 fixedRandom(()=>events.forEach(e=>v.onEvent(e)));fixedRandom(()=>events.forEach(e=>w.onEvent(e)));
 assert.deepEqual(w.bits,v.bits);assert.deepEqual(w.flashes,v.flashes);
 // Actual paid research already has its absolute lifted roof anchor (A4).
 g.events.length=0;assert.ok(g.buyTech(0,'a1'));const roof=view(sample);fixedRandom(()=>g.events.forEach(e=>roof.onEvent(e)));
 assert.ok(roof.fx.every(f=>f.lift>0)&&roof.bits.every(b=>!b.landFx));assert.ok(roof.flashes.length>0);
 w.bit({x:actors[0].x,y:6,z:actors[0].y});assert.equal(w.bits.at(-1).y,6);assert.ok(!w.bits.at(-1).landFx);
 // A land spark dropped below a slope clamps to that world floor once, not
 // cumulatively adding its height every frame. Water is still physical zero.
 const x=actors[0].x,z=actors[0].y;w.bits=[];w.bit({x,y:.1,z,vy:-5,life:5},true);
 w.drawBits(pen(),.2,{windX:0,windZ:0});near(w.bits[0].y,lift(x,z)+.05);w.drawBits(pen(),.2,{windX:0,windZ:0});near(w.bits[0].y,lift(x,z)+.05);
 const cell=g.map.cells.findIndex((c,i)=>c===WATER&&!g.map.bridge[i]&&!g.pierBuilt[i]);assert.ok(cell>=0);near(w.fxLift(cell%W+.5,(cell/W|0)+.5),0);
 // Beam endpoints must be pitched and lengthened together; ring segments
 // use each actual point's support, not center height or buried flat marks.
 w.fx=[];w.beam(x,z,x+2,z+1,'#fff','#aaa',1);w.ring(x,z,.4,1,'#fff',1);const p=pen();w.drawShapes(p,.2);
 const a=p.commands[0],y0=lift(x,z),y1=lift(x+2,z+1);near(a[2],1+(y0+y1)/2);near(a[6],-Math.atan2(y1-y0,Math.hypot(2,1)));
 const center=p.commands.find((c,i)=>i>0&&c[0]==='at');for(const c of p.commands.slice(p.commands.indexOf(center)+1))if(c[0]==='put')near(c[3],lift(center[1]+c[2],center[3]+c[4]));
}
if(opt.includes('--out'))writeFileSync(arg('--out'),JSON.stringify(records)+'\n');
if(opt.includes('--against'))assert.deepEqual(records,JSON.parse(readFileSync(arg('--against'),'utf8')),'default legacy raw draw stream and particle/light data unchanged');
console.log('FX terrain anchors: genuine six powers/impacts, real arrow/tower/meteor endpoints, tilted beam and terrain ring, one-time particle lift/clamp, water/absolute exclusion; default raw parity optional.');
