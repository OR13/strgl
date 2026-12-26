import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {KINDS,WILD,bankOf} from '../src/wildlife.js';
import {W,H,TREE,idx,riverX} from '../src/map.js';
import {goodHabitat} from '../src/habitat.js';
let entered=0,arrived=0,totalGates=0;
for(const seed of [1,2,5,7,19,42]){
 const g=new Sim({seed,startingHeroes:false}),w=g.wild;
 for(const u of g.units){u.x=riverX(H/2);u.y=H/2;}
 // Each bank has a genuine wood-frontier gate despite the rocky outer map boundary.
 for(const bank of [0,1]){
  const viable=w.gates[bank].filter(a=>w.entryRoute(bank,a));assert.ok(viable.length>=3,`seed ${seed} bank ${bank}: ${viable.length} gates`);totalGates+=viable.length;
 }
 w.prey=w.prey.filter(a=>a.bank===2);const noticed=new Map(),finished=new Set(),seen=new Set();
 // Physical mainland prey ticks and reproduction only; unrelated fish/shore/bird simulation is not
 // needed to prove an animal's migration pathway. No worker/food grants or teleportation.
 for(let n=0;n<Math.ceil((WILD.deer.breed+WILD.migrate+35)*20);n++){
  g.time+=.05;w.tick++;
  const animals=w.prey.filter(a=>a.bank!==2),before=new Map(animals.map(a=>[a.id,[a.x,a.y]]));
  for(const a of animals)w.stepPrey(a,.05);w.breed();
  for(const a of w.prey.filter(a=>a.bank!==2)){
   assert.ok(KINDS[a.bank].includes(a.kind)&&bankOf(a.x,a.y)===a.bank&&w.pass(a.x,a.y,a.bank));
   if(a.bank===0)assert.ok(goodHabitat(a.x,a.y,g.map.seed),'never enter ash');
   if(before.has(a.id)){const [x,y]=before.get(a.id);assert.ok(Math.hypot(a.x-x,a.y-y)<=WILD[a.kind].run*.05+1e-9);}
   if(!seen.has(a.id)){
    seen.add(a.id);assert.ok(g.time>=WILD.migrate&&a.hidden&&!a.mother&&a.age>=WILD[a.kind].grow,'slow, concealed frontier arrival');
    const gate=w.gates[a.bank].find(t=>t.cell===a.entryGate);assert.ok(gate&&g.map.cells[gate.cell]===TREE);
    assert.equal(a.x,gate.cell%W+.5);assert.equal(a.y,(gate.cell/W|0)+.5);
    assert.ok(a.migrantRoute.length>=3&&a.migrantRoute.length<=8);noticed.set(a.id,{target:[...a.migrantRoute.at(-1)],kind:a.kind,bank:a.bank});entered++;
   }
   if(noticed.has(a.id)&&!finished.has(a.id)&&a.state!=='migrate'){
    const {target:[x,y]}=noticed.get(a.id);assert.ok(Math.hypot(a.x-x,a.y-y)<.16,`seed ${seed} ${a.kind}: physically reaches its interior home`);
    finished.add(a.id);arrived++;
   }
  }
  for(const b of [0,1])for(const kind of KINDS[b])assert.ok(w.count(b,kind)<=w.capacity(b,kind),'never beyond carrying cap');
 }
 assert.equal(finished.size,4,'each species and bank completes one physical entry');assert.equal(noticed.size,4,'only a single adult arrival per species per interval');
}
console.log(`6 seeded valleys: ${totalGates} viable natural forest entries, ${entered} hidden frontier migrants, ${arrived} actually reached their woodland; limits/speed/biomes intact.`);
