// Trace actual static scene primitive emission: these palettes belong exclusively
// to Good deciduous/conifer tree geometry and the light-weight Good slope canopy.
import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {View,gorgeDressing} from '../src/view.js';
import {riverX,W,H,TREE,shoreDist} from '../src/map.js';
const bright=new Set(['#24552c','#478c3e','#315f28','#5a963f','#1d4c32','#327a45','#254c2d','#3f7438','#315e30','#568941','#1f4932','#427a44']);
const willow=new Set(['#3e4937','#505a43','#696d51']);
const mushroom=new Set(['#a52c2f','#8e6b48','#806744','#707044','#96633d','#95713e','#af8650','#bc925e','#856745','#c8b285','#99733e','#8c754a','#b7a079','#876335','#7b673e']);
for(const seed of [1,7,12,19,23,47]){
 const g=new Sim({seed,wildlife:false}),before=Buffer.from(g.map.cells),counts={good:0,evil:0,evilMountain:0,willow:0,mushroom:0,evilGorge:0},bad=[];let x=0,z=0;
 const count=c=>{
  const evil=x>riverX(z);if(bright.has(c)){counts[evil?'evil':'good']++;if(evil){bad.push([x,z,c]);if(z<17&&shoreDist(x,z)<15)counts.evilGorge++;if(g.map.terrain.mountain(x,z)>.2)counts.evilMountain++;}}
  if(evil&&willow.has(c))counts.willow++;
  if(evil&&mushroom.has(c))counts.mushroom++;
 };
 const p={at(ax,y,az){x=ax;z=az;return p;},span(){return p;},bend(){return p;},flat(){return p;},box(...a){count(a[6]);return p;},glow(){return p;},put(...a){count(a[7]);return p;}};
 const v={sim:g,fpen:p,fixed:{}};View.prototype.plant.call(v);
 assert.deepEqual(Buffer.from(g.map.cells),before,'render never mutates timber or navigation');
 assert.ok(counts.good>300&&counts.mushroom>200&&counts.willow>20,'both forests and intentional dark willows present');
 const gorge=gorgeDressing(g.map);assert.ok(gorge.trees.some(t=>t.x>riverX(t.z)),'actual east ledge trees remain');
 console.log(seed,counts,'first wrong trees',bad.slice(0,3));
 assert.equal(counts.evil,0,'no Good leaf primitives on actual Evil river bank');
}
