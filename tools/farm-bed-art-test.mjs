import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,idx,OPEN} from '../src/map.js';
import {Pen,drawFarmBed} from '../src/models.js';
import {groundY} from '../src/view.js';
for(const seed of [1,7,19,73]){
 const g=new Sim({seed});const count={box:0,flat:0,blob:0,glow:0,cone:0,drum:0,crystal:0,pyr:0},parts=[];
 const p=new Pen(Object.fromEntries(Object.keys(count).map(k=>[k,{add(m,c){count[k]++;parts.push([...m.elements,...c.toArray()])}}])));
 for(const side of [0,1])for(const [slot,bed]of g.layout.farmCrops[side].entries()){
  const cells=bed.map(i=>({x:i%W+.5,z:(i/W|0)+.5}));assert.ok(bed.every(i=>g.map.cells[i]===OPEN&&g.open(i%W,i/W|0)&&g.layout.farmPastures[side][slot].includes(i)));
  const before=parts.length;drawFarmBed(p,cells,side,seed+(slot+1)*29,(x,z)=>groundY(g.map.terrain,x,z),()=>0);
  assert.ok(parts.length-before<=135&&parts.length-before>=20,'bounded detailed bed');
  const wear=[];const q=new Pen(Object.fromEntries(Object.keys(count).map(k=>[k,{add(m,c){wear.push([...m.elements,...c.toArray()])}}])));
  drawFarmBed(q,cells,side,seed+(slot+1)*29,(x,z)=>groundY(g.map.terrain,x,z),()=>1);
  assert.ok(wear.length<parts.length-before,'grazing visibly removes crops rather than painting fake lush rows');
 }
 assert.ok(parts.every(a=>a.every(Number.isFinite)));assert.ok(count.box<1100&&count.blob<1100&&count.cone<700&&count.drum<700,'all 16 farms lightweight');
 console.log(seed,count);
}
