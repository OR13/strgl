import assert from 'node:assert/strict';
import {makeMap,W,H,idx,TREE,ROCK,shoreDist,distToLane,alpineWaterLevel} from '../src/map.js';
import {foothillDressing,gorgeDressing,upperAlpineBoulders,northernCornerCrags,groundY} from '../src/view.js';
import {BUILDINGS} from '../src/data.js';
const regions=['gorge','north','flank','cape'],score=Object.fromEntries(regions.map(k=>[k,{total:0,before:0,after:0}]));
let trees=0,rocks=0;
for(const seed of [1,2,3,5,7,9,12,17,23,47,81,99]){
 const m=makeMap(seed),T=m.terrain,L=m.layout,old=gorgeDressing(m),original=Buffer.from(m.cells);
 const alpine=upperAlpineBoulders(m,old),upper=[...alpine,...northernCornerCrags(m,alpine,old)];
 const d=foothillDressing(m,old,upper);assert.deepEqual(d,foothillDressing(m,old,upper),'exact seeded art');assert.deepEqual(Buffer.from(m.cells),original,'no nav changes');
 const paths=new Set([...L.streets,...L.mineTracks.flat(),...L.forestryTracks.flat(),...(L.millTracks||[]).flat(),...L.harbor.flatMap(h=>[...h.track,...h.boardwalk]),...L.campTrails.flatMap(t=>t.cells),...L.farmPastures.flat(2)]);
 for(const plots of L.plots)for(const [type,coords] of Object.entries(plots))for(const [x,z] of coords)for(let j=-1;j<=BUILDINGS[type].h;j++)for(let i=-1;i<=BUILDINGS[type].w;i++)paths.add(idx(x+i,z+j));
 for(const [x,z] of [...L.mine,...L.gemMine,...L.stoneMine])for(let j=-3;j<5;j++)for(let i=-3;i<5;i++)paths.add(idx(x+i,z+j));
 const clear=(x,z)=>x>=1&&x<W-1&&z>=1&&z<H-1&&m.cells[idx(x|0,z|0)]===ROCK&&!paths.has(idx(x|0,z|0))&&!m.bridge[idx(x|0,z|0)]&&!m.island[idx(x|0,z|0)]&&distToLane(x,z)>3.2&&shoreDist(x,z)>1.35&&!T.sea(x,z)&&T.shoreY(x)-z>.6;
 for(const t of d.trees){
   assert.ok(clear(t.x,t.z)&&!T.beach(t.x,t.z)&&T.rockCapeStrength(t.x,t.z)<=.35&&T.mountain(t.x,t.z)<=5.45&&t.z>=7.8);
   assert.ok(Math.max(Math.abs(groundY(T,t.x+.45,t.z)-groundY(T,t.x-.45,t.z)),Math.abs(groundY(T,t.x,t.z+.45)-groundY(T,t.x,t.z-.45)))<=1.5,'rooted gentle ledge');
   assert.ok(t.z>=16.5||shoreDist(t.x,t.z)>=2.7||groundY(T,t.x,t.z)>=alpineWaterLevel(t.z)+.32);
 }
 for(const b of d.rocks){
   const rad=Math.max(b.w,b.l)*.55;for(const [dx,dz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[.72,.72],[-.72,-.72],[.72,-.72],[-.72,.72]])assert.ok(clear(b.x+dx*rad,b.z+dz*rad),'rock footprint stays blocked and off access');
   assert.equal(b.y,groundY(T,b.x,b.z)-b.h*.23);
 }
 assert.ok(d.trees.length<=2*(14+9+9+5)*3&&d.rocks.length<=2*(14+9+9+5)*4,'hard cluster budgets');
 const oldTree=[...L.slopeGroves,...old.trees],oldRock=[...L.boulders,...L.ecotoneScree,...old.rocks,...upper];
 // Independent actual mountain/forest interface samples; exact height gradient
 // with plausible tree/rock space, intentionally excludes impassable cliffs,
 // high snow line, actual access routes and bare alpine water.
 const near=(a,x,z,r)=>a.some(t=>Math.hypot(x-t.x,z-t.z)<r+(t.w||0)*.35);
 for(let z=8;z<H-1;z++)for(let x=1;x<W-1;x++){
   const cx=x+.5,cz=z+.5,h=T.mountain(cx,cz);if(!clear(cx,cz)||h<.06||h>3.4)continue;
   let low=Infinity,high=0,forest=false;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){if(i*i+j*j>5)continue;const a=T.mountain(cx+i,cz+j);low=Math.min(low,a);high=Math.max(high,a);if(i*i+j*j<=1&&m.cells[idx(x+i,z+j)]===TREE)forest=true;}
   if(high-low<.8||low>2.0||high<1.2)continue;
   const g=Math.max(Math.abs(groundY(T,cx+.45,cz)-groundY(T,cx-.45,cz)),Math.abs(groundY(T,cx,cz+.45)-groundY(T,cx,cz-.45)));
   if(g>2.15||cz<16.5&&shoreDist(cx,cz)<2.7&&groundY(T,cx,cz)<alpineWaterLevel(cz)+.32)continue;
   const zone=cz<17&&shoreDist(cx,cz)<15?'gorge':T.rockCapeStrength(cx,cz)>.13||cz>H-25&&Math.min(cx,W-cx)<18?'cape':cz<26?'north':'flank',s=score[zone];
   s.total++;const before=forest||near(oldTree,cx,cz,1.15)||near(oldRock,cx,cz,1.0);
   if(before)s.before++;if(before||near(d.trees,cx,cz,1.15)||near(d.rocks,cx,cz,1.0))s.after++;
 }
 trees+=d.trees.length;rocks+=d.rocks.length;
}
for(const k of regions){const s=score[k];assert.ok(s.total>0&&s.after>=s.before&&s.after>s.before&&(k!=='gorge'||s.after-s.before>=(s.total-s.before)*.5),k+' coverage actually expands '+JSON.stringify(s));console.log(k,s,'covered', (s.before/s.total*100).toFixed(1)+'% → '+(s.after/s.total*100).toFixed(1)+'%');}
console.log('12 fixed worlds:',trees,'rooted trees,',rocks,'grounded boulders; no nav/access changes.');
