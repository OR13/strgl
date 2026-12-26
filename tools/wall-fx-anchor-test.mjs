// Real paid wall construction and enemy destruction, then an isolated visual
// replay. --legacy-only --out can be run before the support change, and
// --against checks the byte-equivalent default commands afterwards.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {Sim} from '../src/sim.js';
import {View} from '../src/view.js';
import {WALL} from '../src/data.js';
import {landActorSupportY} from '../src/ground.js';
const args=process.argv.slice(2),arg=k=>args[args.indexOf(k)+1],records=[],found=new Set();
const sample=(_T,x,z)=>.15+x*.001+z*.001;
function make(g,e,sampler,calm=false){return Object.assign(Object.create(View.prototype),{sim:g,fx:[],bits:[],flashes:[],heat:[],t:0,shake:0,look:{x:e.x,y:e.y},zoom:21,lw:1000,lh:600,weatherOpts:{reducedMotion:calm,reducedFlashes:calm},unitGroundSampler:sampler});}
function rng(fn){const old=Math.random;let seed=12223;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;try{return fn();}finally{Math.random=old;}}
function pen(){const commands=[];return {commands,at(...a){commands.push(['at',...a]);return this;},put(...a){commands.push(['put',...a]);return this;}};}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
for(let seed=1;seed<=6&&found.size<2;seed++)for(const s of [0,1]){
 if(found.has(s))continue;
 const g=new Sim({seed,wildlife:false,startingHeroes:false,startingTowers:false,watchDevelopment:false}),S=g.sides[s];g.time=200;g.waveAt=1e9;S.gold=S.wood=S.stone=10000;
 for(const side of [0,1]){g.place(side,'barracks',0,true);g.place(side,'tavern',0,true);}
 const site=g.wallSite(s);assert.ok(site);const b=g.orderWall(s,site);assert.ok(b&&!b.done);
 const workers=g.units.filter(u=>u.s===s&&u.type==='worker'&&u.hp>0);for(const u of workers){u.state='gather';u.kind='wood';u.carry=0;}
 g.assignWall(S,workers,g.buildings.filter(b=>b.s===s),null);const builder=workers.find(u=>u.site===b&&u.state==='build');assert.ok(builder);
 for(let n=0;n<900&&!b.done;n++)g.stepWorker(builder,.05);assert.ok(b.done);g.resumeGather(builder);
 const foe=g.spawn(1-s,'melee',g.finished(1-s,'barracks'));
 const pts=[[b.x+(s?-1:1)+.5,b.y+.5],[b.x+.5,b.y-1+.5],[b.x+.5,b.y+1+.5],[b.x+(s?1:-1)+.5,b.y+.5]].filter(([x,y])=>g.open(x|0,y|0));
 if(!pts.some(([x,y])=>{foe.x=x;foe.y=y;foe.state='march';return g.findTarget(foe)===b;}))continue;
 g.events.length=0;for(let i=0;i<2200&&b.hp>0;i++){g.time+=.05;g.stepUnit(foe,.05);g.stepShots(.05);}assert.ok(b.hp<=0);g.reap();assert.ok(!g.buildings.includes(b)&&g.open(b.x,b.y));
 const e=g.events.find(e=>e.type==='wallDown'&&e.s===s&&e.x===g.cx(b)&&e.y===g.cy(b));assert.ok(e);found.add(s);
 const snapshot=()=>JSON.stringify([g.time,g.version,g.forestRev,g.sides.map(S=>[S.gold,S.wood,S.stone,S.razed]),g.buildings.map(b=>[b.id,b.hp,b.done]),g.units.map(u=>[u.id,u.hp,u.x,u.y])]);
 const before=snapshot(),v=make(g,e),p=pen();rng(()=>v.onEvent(e));assert.equal(v.bits.length,12);assert.equal(v.flashes.length,0);const initial=structuredClone(v.bits);
 v.drawBits(p,.15,{windX:0,windZ:0});records.push({seed,s,e,initial,commands:p.commands,shake:v.shake});
 if(!args.includes('--legacy-only')){
  const w=make(g,e,sample,true);rng(()=>w.onEvent(e));assert.equal(w.bits.length,12);assert.equal(w.shake,0,'reduced motion suppresses impact shake');
  for(let i=0;i<12;i++){const a=initial[i],z=w.bits[i];near(z.y,a.y+landActorSupportY(g,a.x,a.z,sample));assert.ok(z.landFx);assert.equal(z.life,a.life);}
  const q=pen();w.drawBits(q,.15,{windX:0,windZ:0});assert.equal(q.commands.length,p.commands.length);for(const z of w.bits)assert.ok(z.y>=landActorSupportY(g,z.x,z.z,sample)+.05-1e-9);
  for(let i=0;i<100;i++)rng(()=>w.onEvent(e));assert.ok(w.bits.length<=900&&w.fx.length<=40&&w.flashes.length<=48);
  // An already absolute world-space particle does not inherit the wall event's context.
  w.bits.length=0;w.bit({x:e.x,y:3,z:e.y});assert.equal(w.bits[0].y,3);assert.ok(!w.bits[0].landFx);
 }
 assert.equal(snapshot(),before,'wall visual replay does not mutate gameplay');
}
assert.deepEqual([...found].sort(),[0,1]);
if(args.includes('--out'))writeFileSync(arg('--out'),JSON.stringify(records)+'\n');
if(args.includes('--against'))assert.deepEqual(records,JSON.parse(readFileSync(arg('--against'),'utf8')),'legacy wall rubble stream unchanged');
console.log('Both factions: paid wall built, real enemy breach, 12 rubble particles anchored once, reduced shake/caps, exact legacy stream.');
