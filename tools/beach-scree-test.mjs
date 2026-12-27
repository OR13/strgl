// Real dry headland-to-beach geometry, never a navigable-water or work-route rock.
import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {beachScree,groundY} from '../src/view.js';
import {W,H,MID,OPEN,ROCK,idx,riverX,distToLane} from '../src/map.js';
import {dress} from '../src/dress.js';
for(const seed of [0,1,3,7,12,19,23,73,777]){
 const g=new Sim({seed}),map=g.map,T=map.terrain,mask=g.plotMask(),a=beachScree(map,mask),b=beachScree(map,mask);
 assert.deepEqual(a,b);assert.ok(a.length>=12&&a.length<=108,'bounded patch count '+a.length);
 const excluded=new Set([...(map.layout.mineTracks||[]).flat(),...(map.layout.forestryTracks||[]).flat(),...(map.layout.harbor||[]).flatMap(h=>h.track),...(map.layout.farmPastures||[]).flat(2)]);
 for(const p of a){
   const i=idx(p.x|0,p.z|0),ground=groundY(T,p.x,p.z);
   assert.ok(p.x>=0&&p.x<W&&p.z>=0&&p.z<H&&!T.sea(p.x,p.z));
   assert.ok(!mask[i]&&!excluded.has(i)&&map.lane[i]>2);
   assert.ok(T.shoreY(p.x)-p.z>.28&&T.shoreY(p.x)-p.z<T.beachW(p.x)+1.3);
   assert.ok(p.y<=ground&&p.y+p.h>ground,'embedded, not floating');
   assert.equal(map.cells[i],p.rock?ROCK:OPEN);
   if(!p.rock)assert.ok(p.w<=.48&&p.h<=.175,'sand fragments remain ankle-high');
 }
 for(const side of [-1,1]){
   const s=a.filter(p=>p.side===side);
   assert.ok(s.length>=5&&s.some(p=>!p.rock),'each transition gets discontinuous pebble fans');
 }
 assert.ok(a.some(p=>p.rock)&&a.some(p=>!p.rock),'large embedded rock and sand rubble');
 // The dry-strand debris is drawn by the mutable dress pass, not the
 // immutable rock cache. Record actual rooted transforms and each part.
 const wrackColors=new Set(['#78654e','#a58d69','#c2ab86','#8b8171','#a59b88','#817866']);
 function wrack(){
   let at;const records=[];
   const pen={at(x,y,z,ry){at={x,y,z,ry};return pen;},box(...args){return pen.put('box',...args);},put(k,x,y,z,w,h,d,c,rx=0,ry=0,rz=0){
     if(wrackColors.has(c))records.push({at:{...at},k,x,y,z,w,h,d,c,rx,ry,rz});return pen;
   }};
   dress(pen,map,g,(x,z)=>groundY(T,x,z));return records;
 }
 const wr=wrack();assert.deepEqual(wr,wrack(),'stranded geometry deterministic');
 const roots=new Set(wr.map(p=>p.at.x+':'+p.at.z));
 assert.ok(roots.size>=4&&roots.size<=12&&wr.length<=roots.size*4,'bounded visible sparse wrack colonies');
 function free(x,z){
   const i=idx(x|0,z|0),d=T.shoreY(x)-z;
   assert.ok(x>=12&&x<MID-9&&x<riverX(z)-8&&z>=0&&z<H&&T.beach(x,z)&&!T.sea(x,z));
   assert.ok(map.cells[i]===OPEN&&!mask[i]&&!excluded.has(i)&&distToLane(x,z)>2.5&&d>.35&&d<T.beachW(x)+.1&&groundY(T,x,z)>=-.16,'actual dry shore, clear of paths and reservations');
 }
 for(const p of wr){
   const {at}=p;assert.equal(at.y,groundY(T,at.x,at.z));assert.ok(p.y+p.h*.5<=.23,'ankle-high visual detail');
   const dx=Math.cos(at.ry),dz=-Math.sin(at.ry);
   const pt=(u,v)=>free(at.x+dx*u-dz*v,at.z+dz*u+dx*v);
   free(at.x,at.z);pt(p.x,p.z);
   if(p.c==='#78654e'){pt(-p.w*.5,0);pt(p.w*.5,0);}
 }
 console.log(seed,a.length,'rocks',a.filter(p=>p.rock).length,'pebbles',a.filter(p=>!p.rock).length);
}
