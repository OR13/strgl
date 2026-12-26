import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {streamBoulders,waterfallGeometry,groundY} from '../src/view.js';
import {idx,WATER,bankHalf,riverX,distToLane,shoreDist,alpineWaterLevel} from '../src/map.js';
for(const seed of [1,3,7,13,23,73,99,127]){
 const g=new Sim({seed,wildlife:false}),r=streamBoulders(g.map);
 assert.deepEqual(r,streamBoulders(g.map));
 assert(r.length>=9&&r.length<=14);
 for(const b of r){
   assert.equal(g.map.cells[idx(b.x|0,b.z|0)],WATER);
   assert(shoreDist(b.x,b.z)<-.65&&distToLane(b.x,b.z)>2.5+b.w*.45);
   assert(Math.abs(b.y-groundY(g.map.terrain,b.x,b.z)+.11)<1e-6);
   assert(b.y<alpineWaterLevel(b.z)-.4&&b.y+b.h>alpineWaterLevel(b.z)-.16);
   assert(b.w<1.4&&b.l<1&&b.z>=7&&b.z<17);
   assert(Math.abs(b.x-riverX(b.z))+b.w*.55<bankHalf(b.z));
 }
 const f=waterfallGeometry(r),p=f.attributes.position,e=f.attributes.eddies,foam=f.attributes.rapids;
 assert(p.count===e.count&&p.count===foam.count&&p.count<6000);
 let contact=0,wake=0,clear=0;
 for(let i=0;i<p.count;i++){
   assert(Number.isFinite(e.getX(i))&&Number.isFinite(e.getY(i)));
   assert(Math.abs(p.getY(i)-alpineWaterLevel(p.getZ(i))+.235)<1e-5);
   if(e.getX(i)>.25)contact++;
   if(e.getY(i)>.25)wake++;
   if(e.getX(i)===0&&e.getY(i)===0)clear++;
 }
 assert(contact>30&&wake>30&&clear>p.count*.5);
 f.dispose();console.log(seed,r.length,contact,wake,clear);
}
