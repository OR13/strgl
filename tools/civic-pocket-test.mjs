import assert from 'node:assert/strict';
import {Sim,TOWN_LOTS} from '../src/sim.js';import {civicPockets,gardenCells} from '../src/view.js';import{GARDEN,W}from '../src/map.js';
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false}),C=g.layout.court[0],p=civicPockets(g),m=g.plotMask();
 assert.deepEqual(p,civicPockets(g));assert(p.length>=1&&p.length<=4);
 const garden=gardenCells(C);
 for(const t of p){const u=(t.x-C.face)*C.dir,v=Math.abs(t.z-C.axis);assert(garden.has(t.cell)&&!m[t.cell]&&!g.street[t.cell]&&!g.streetPlan[t.cell]&&!g.square[t.cell]&&g.map.cells[t.cell]===0);assert(u<GARDEN.depth-1.6&&v>1.4);assert(g.open(t.cell%W,t.cell/W|0));}
 for(const t of TOWN_LOTS){const b=g.place(0,t,0,true);if(b)g.planStreet(b);}
 assert(p.every(t=>!g.street[t.cell]&&!g.streetPlan[t.cell]),'future street growth cannot pave garden pocket');
 console.log(seed,p.length);
}
