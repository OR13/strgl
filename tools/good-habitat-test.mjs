import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {goodHabitat,pollutionAt,islandScorch} from '../src/habitat.js';
import {bankOf} from '../src/wildlife.js';
import {idx,WATER,TREE} from '../src/map.js';
for(const seed of [0,1,3,7,19,23,73,777]){
 const g=new Sim({seed}),w=g.wild,c=w.coastal;const initial=w.prey.filter(a=>a.bank===2).length;
 assert.ok(initial>=8);assert.ok(w.prey.some(a=>a.bank===2&&a.homeSide===0&&a.kind==='deer'));assert.ok(w.prey.some(a=>a.bank===2&&a.homeSide===1&&a.kind==='beetle'));
 const start=w.prey.filter(a=>a.bank===0||a.homeSide===0).map(a=>a.id);
 const travelled=new Map(start.map(id=>[id,0]));w.hunting=false;
 // Same seeded Good fauna have a healthy home and remain there even while grazing, fleeing or waiting.
 for(let n=0;n<1800;n++){
   g.time+=.05;w.step(.05);
   for(const a of w.prey.filter(a=>a.bank===0||(a.bank===2&&a.homeSide===0))){
     assert.ok(goodHabitat(a.x,a.y,seed),'Good mammal in ash '+JSON.stringify([seed,a.id,a.x,a.y,islandScorch(a.x,a.y,seed)]));assert.ok(goodHabitat(a.hx,a.hy,seed));
     if(travelled.has(a.id))travelled.set(a.id,travelled.get(a.id)+Math.hypot(a.x-a.px,a.y-a.py));
   }
   for(const b of w.birds.filter(b=>b.bank===0)){assert.ok(goodHabitat(b.x,b.y,seed),'bird over ash');}
   for(const a of [...c.list.filter(a=>a.kind==='turtle'),...c.shorebirds,...c.prey.filter(a=>a.kind==='jelly')]){
     assert.ok(goodHabitat(a.x,a.y,seed),'Good coast animal crossed');if(c.wet(a.x,a.y))assert.ok(pollutionAt(g.map.terrain,a.x,a.y)<.23);
   }
 }
 assert.ok([...travelled.values()].some(d=>d>5),'not stranded');
}
console.log('8 seeds, healthy Good mammal homes/paths, bird flights, clean coastal habitat and retained Evil island populations');
