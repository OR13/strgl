import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {UNITS,RESOURCES} from '../src/data.js';
import {drawUnit} from '../src/models.js';
const snapshot=g=>g.sides.map(S=>RESOURCES.map(k=>S[k]));
for(const seed of [1,3,7,23]){
 const g=new Sim({seed,startingHeroes:false,startingTowers:false});g.waveAt=1e9;g.social.quiet=true;g.civ.adults=false;
 for(const S of g.sides){S.think=1e9;S.gold=S.wood=S.grain=250;for(let k=0;k<3;k++)g.spawn(S.s,'worker',S.keep);}
 for(const u of g.units.filter(u=>u.type==='worker')){u.state='gather';u.kind=u.id%2?'gold':'wood';u.timer=0;}
 for(const s of [0,1]){const W=g.units.filter(u=>u.s===s&&u.type==='worker');assert.equal(W.filter(u=>u.sex==='female').length,4);assert.ok(W.every(u=>u.hp===W[0].hp&&u.r===UNITS.worker.r));}
 const same=new Sim({seed,startingHeroes:false,startingTowers:false});assert.deepEqual(g.units.filter(u=>u.type==='worker').slice(0,10).map(u=>u.sex),same.units.filter(u=>u.type==='worker').map(u=>u.sex));
 g.time=24;g.stepAnimals(.05);g.civ.step(.05);const seen=[new Set(),new Set()],walked=[0,0],workers=new Set(),ledger=snapshot(g);
 for(let i=0;i<2200&&seen.some(s=>s.size<2);i++){
   g.time+=.05;
   for(const u of g.units.filter(u=>u.type==='worker')){
     if(u.care){const kind=u.kind,x=u.x,y=u.y;g.stepWorker(u,.05);const d=Math.hypot(u.x-x,u.y-y);walked[u.s]+=d;assert.ok(d<=UNITS.worker.speed*.05+1e-6);assert.equal(u.kind,kind);assert.equal(u.state,'gather');assert.deepEqual(snapshot(g),ledger);if(!u.care)assert.ok(!u.anchor);}
     else if(g.careStep(u,g.sides[u.s],.05))workers.add(u.id);
     if(u.care)assert.equal(u.sex,'female');
   }
   g.stepAnimals(.05);g.civ.step(.05);
   for(const e of g.events.filter(e=>e.type==='workerCare'))seen[e.s].add(e.kind);
   g.events.length=0;
 }
 assert.ok(seen[0].has('chicken')&&seen[0].has('child'),`seed ${seed} Good ${[...seen[0]]}`);
 assert.ok(seen[1].has('pig')&&seen[1].has('skeleton'),`seed ${seed} Evil ${[...seen[1]]}`);
 assert.ok(walked.every(d=>d>2)&&workers.size>=2);assert.deepEqual(snapshot(g),ledger,'care never mints or consumes town resources');
 // Loaded workers cannot volunteer or be diverted from their delivery.
 const u=g.units.find(u=>u.sex==='female');u.care=null;u.carry=10;assert.equal(g.careStep(u,g.sides[u.s],.05),false);assert.equal(u.carry,10);
 console.log(seed,[...seen[0]],[...seen[1]],walked.map(n=>n.toFixed(1)));
}
// A real raid takes precedence over a care visit, and the child hides rather than holding still.
{
 const g=new Sim({seed:3,startingHeroes:false,startingTowers:false});g.social.quiet=true;g.time=30;g.civ.step(.05);
 const S=g.sides[0],kid=g.civ.kids.find(k=>k.s===0),u=g.units.find(u=>u.s===0&&u.sex==='female');
 Object.assign(u,{x:kid.x+.35,y:kid.y,state:'gather',kind:'wood',care:{target:kid,until:45,phase:'tend',clock:.5},anchor:true});kid.careUntil=32;kid.careBy=u.id;
 const b=g.place(1,'barracks',0,true),enemy=g.spawn(1,'melee',b);Object.assign(enemy,{x:kid.x+.6,y:kid.y,state:'march'});
 g.stepWorker(u,.05);assert.equal(u.care,null);assert.ok(u.cover>g.time,'caregiver takes actual shelter');g.civ.step(.05);assert.ok(['flee','hide'].includes(kid.state));
 // Build/muster preemption is immediate and does not alter a worker's regular role.
 u.cover=0;u.state='gather';u.care={target:kid,until:45,phase:'walk',clock:0};S.muster={gold:40};
 assert.equal(g.careStep(u,S,.05),false);assert.equal(u.care,null);assert.equal(u.kind,'wood');
}
// Art is genuinely different in mesh shapes/colours, without scaling the adult stats.
const calls=(s,sex)=>{const out=[],p={flash:0};for(const k of ['at','bend','flat','span'])p[k]=()=>p;p.put=(...a)=>{out.push(a);return p};p.box=(...a)=>p.put('box',...a);p.glow=(...a)=>p.put('glow',...a);drawUnit(p,{id:1,s,type:'worker',sex,workerLook:9,face:0,dir:0,x:0,y:0,px:0,py:0,state:'gather',hp:100,max:100,moving:0,swing:0},0,0,0,0,0);return JSON.stringify(out);};
for(const s of [0,1])assert.notEqual(calls(s,'male'),calls(s,'female'));
console.log('Balanced adult variants, real paid workers tending each faction’s children and animals, bounded movement, no resource changes.');
