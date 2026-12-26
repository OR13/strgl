import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {idx,TREE} from '../src/map.js';
import {WILD} from '../src/wildlife.js';
import {goodHabitat} from '../src/habitat.js';
// Seed 5 has a coastal opening with no straight safe retreat; seed 23 has reachable woodland off the threat axis.
for(const [seed,x,y,fx,fy,forest] of [[5,3.5,24.5,3.5,26.5,false],[23,8.5,24.5,10.5,24.5,true]]){
 const g=new Sim({seed,startingHeroes:false}),w=g.wild,a=w.prey.find(a=>a.bank===0&&a.kind==='rabbit');
 Object.assign(a,{x,y,px:x,py:y,dir:Math.atan2(x-fx,y-fy),hidden:false,state:'graze',wait:99});
 w.nearest=()=>({x:fx,y:fy,d:Math.hypot(a.x-fx,a.y-fy)});
 assert.equal(w.cover[idx(x|0,y|0)],5);w.bolt(a,fx,fy);
 assert.ok(a.escapePath?.length,'found a real walkable route instead of blindly fleeing');
 for(const [xx,yy] of a.escapePath){assert.ok(w.pass(xx,yy,0)&&goodHabitat(xx,yy,seed));assert.ok(w.cover[idx(xx|0,yy|0)]<=5);}
 if(forest)assert.equal(g.map.cells[idx(a.tx|0,a.ty|0)],TREE,'prefers actual shelter');
 let travelled=0,reached=false;
 for(let i=0;i<400;i++){
   w.tick++;w.stepPrey(a,.05);const d=Math.hypot(a.x-a.px,a.y-a.py);travelled+=d;
   assert.ok(d<=WILD.rabbit.run*.05+1e-9);assert.ok(w.cover[idx(a.x|0,a.y|0)]<=5);
   assert.ok(goodHabitat(a.x,a.y,seed)&&w.pass(a.x,a.y,0));reached ||= a.hidden;
 }
 assert.ok(travelled>2,'escape was not stuck');if(forest)assert.ok(reached,'rabbit reached real cover');
}
console.log('Seeded exposed rabbits find real woodland or safe nearby retreat, travel under their speed limit and never cross the five-cell cover boundary.');
