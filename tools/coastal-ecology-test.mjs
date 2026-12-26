import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {drawCoastalWildlife} from '../src/coastal-view.js';
import {Pen} from '../src/models.js';
import {groundY} from '../src/view.js';
import {W,H,MID,idx} from '../src/map.js';
const cap={frog:15,jelly:12};
const kinds=['box','crystal','pyr','cone','drum','blob','glow','flat'];
function render(g,c){
 const parts=[],p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){parts.push({k,m:m.toArray(),c:c.toArray()})}}])));
 drawCoastalWildlife(p,c,.5,.016,7,(x,z)=>groundY(g.map.terrain,x,z));
 assert.ok(parts.length<900&&parts.length>250,'bounded art '+parts.length);
 assert.ok(parts.every(p=>p.m.every(Number.isFinite)&&p.c.every(Number.isFinite)));
 return parts;
}
for(const seed of [0,1,3,7,19,23,73,777]){
 const g=new Sim({seed}),b=new Sim({seed}),a=g.wild.coastal,c=b.wild.coastal;
 assert.equal(a.prey.length,27);assert.equal(a.shorebirds.length,5);
 const birds=a.shorebirds.map(p=>p.id),ever=new Set(a.prey.map(p=>p.id)),mode=new Map(birds.map(id=>[id,new Set()]));
 const cells=g.map.cells.slice(),resources=g.sides.map(s=>[s.gold,s.wood,s.grain,s.gems,s.kills]);
 let meals=0,old=null;
 for(let n=0;n<6000;n++){
   const before=new Map(a.prey.map(p=>[p.id,{x:p.x,y:p.y,kind:p.kind}]));
   a.step(.05);c.step(.05);
   const live=new Set(a.prey.map(p=>p.id));for(const [id,p]of before)if(!live.has(id)){
     // Actual consumption: the matching predator was in mouth's reach of the prey in this tick.
     assert.ok(a.list.some(u=>u.kind===(p.kind==='frog'?'snake':'turtle')&&u.feed>0&&Math.hypot(u.x-p.x,u.y-p.y)<.60));meals++;
   }
   if(a.lastMeal&&a.lastMeal!==old){assert.ok(Math.hypot(a.lastMeal.x-a.lastMeal.tx,a.lastMeal.y-a.lastMeal.ty)<.49);old=a.lastMeal;}
   for(const p of a.prey){
     assert.ok(a.pass(p,p.x|0,p.y|0));assert.ok(Math.hypot(p.x-p.px,p.y-p.py)<.032,'prey did not teleport');
     if(p.kind==='jelly'){assert.ok(a.wet(p.x,p.y)&&p.x<MID);}else assert.ok(p.x>MID);
     if(!before.has(p.id)){
       assert.ok(!ever.has(p.id));ever.add(p.id);assert.equal(p.age,0,'replacement grows at habitat edge');
     }
   }
   for(const p of a.shorebirds){
     assert.ok(p.x<MID&&p.y>H-23&&Math.hypot(p.x-p.px,p.y-p.py)<.11);
     if(!p.flight)assert.ok(a.pass(p,p.x|0,p.y|0));
     mode.get(p.id).add(p.state);assert.ok(p.alt>=0&&p.alt<=.86);
   }
   for(const kind of ['frog','jelly']){
     const l=a.ledger[kind],live=a.prey.filter(p=>p.kind===kind).length,queued=a.replacements.filter(r=>r.kind===kind).length;
     assert.equal(l.found+l.born-l.eaten,live);assert.equal(live+queued,cap[kind]);
   }
 }
 assert.ok(meals>=10&&a.ledger.frog.eaten>0&&a.ledger.jelly.eaten>0);
 assert.ok(a.ledger.frog.born>0&&a.ledger.jelly.born>0);
 assert.deepEqual(a.shorebirds.map(p=>p.id),birds);for(const m of mode.values())assert.ok(m.has('fly')&&m.has('wade')&&m.has('forage'));
 assert.deepEqual(a.list,c.list);assert.deepEqual(a.prey,c.prey);assert.deepEqual(a.shorebirds,c.shorebirds);assert.deepEqual(a.ledger,c.ledger);
 assert.deepEqual(g.map.cells,cells);assert.deepEqual(g.sides.map(s=>[s.gold,s.wood,s.grain,s.gems,s.kills]),resources);assert.equal(g.rand(),b.rand());
 assert.deepEqual(render(g,a),render(b,c));
 console.log(seed,'frogs eaten/born',a.ledger.frog.eaten,a.ledger.frog.born,'jellies eaten/born',a.ledger.jelly.eaten,a.ledger.jelly.born, 'shorebirds',birds.length);
}
console.log('8 seeds: persistent coastal food chains, contact-only predation, finite conservation and replacement, shorebird flights, deterministic real Pen rendering.');
