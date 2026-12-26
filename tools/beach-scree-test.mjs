// Real dry headland-to-beach geometry, never a navigable-water or work-route rock.
import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {beachScree,groundY} from '../src/view.js';
import {W,H,MID,OPEN,ROCK,idx} from '../src/map.js';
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
 console.log(seed,a.length,'rocks',a.filter(p=>p.rock).length,'pebbles',a.filter(p=>!p.rock).length);
}
