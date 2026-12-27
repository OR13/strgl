import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,idx,ISLE,ISLAND,DUEL_STANDS,POOLS,WATER,OPEN,riverDist,onIsland,poolDist,riverX,isleHalf,shoreDist} from '../src/map.js';
import {islandSiltArc} from '../src/view.js';
assert.equal(POOLS.length,2,'only overlapping capsules of one natural inlet');
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),M=g.map,R=g.region(),waterSeen=new Set(),q=[];
 // Native bank deposition must have true gaps as well as visible arcs,
 // across the actual west island bends, not a continuous painted ring.
 let bare=0,deposited=0,feather=0;
 for(let z=ISLE.y-15;z<=ISLE.y+15;z+=.1){
   if(Math.abs(z-ISLE.y)<4.5)continue;
   const x=riverX(z)-isleHalf(z)+.8;
   if(!onIsland(x,z)||shoreDist(x,z)<=0)continue;
   const a=islandSiltArc(z,M.seed);assert.ok(a>=0&&a<=1&&Number.isFinite(a));
   if(a===0)bare++;else if(a>.6)deposited++;else feather++;
 }
 assert.ok(bare>15&&deposited>15&&feather>10,'interrupted, tapered actual island arcs');

 for(let i=0;i<M.cells.length;i++)if(M.cells[i]===WATER&&!M.island[i]){q.push(i);waterSeen.add(i);}
 for(let h=0;h<q.length;h++){const i=q[h],x=i%W,y=i/W|0;for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){
   const nx=x+dx,ny=y+dy,j=idx(nx,ny);if(nx>=0&&nx<W&&ny>=0&&ny<H&&M.cells[j]===WATER&&!waterSeen.has(j)){q.push(j);waterSeen.add(j);}
 }}
 let inlet=0;for(let i=0;i<M.cells.length;i++)if(M.island[i]){
   const x=i%W+.5,y=(i/W|0)+.5,d=Math.hypot(x-ISLE.x,y-ISLE.y);
   if(M.cells[i]===WATER){assert.ok(waterSeen.has(i),'no isolated island puddles');inlet++;}
   if(d<ISLE.len+3)assert.notEqual(M.cells[i],WATER,'clear dry arena approaches');
   if(M.cells[i]===OPEN)assert.equal(R[i],g.mainRegion,'all dry island cells reachable');
 }
 assert.ok(inlet>=8,'real connected inlet remains');
 const area=M.island.reduce((n,b)=>n+b,0);assert.ok(area>=750&&ISLAND.len===16,'reduced, rounded island still ample central land');
 for(const stand of DUEL_STANDS){
   let n=0;for(let i=0;i<M.cells.length;i++)if(Math.hypot(i%W+.5-stand.x,(i/W|0)+.5-stand.y)<=stand.radius){
     assert.ok(M.island[i]&&!M.isle[i]&&M.cells[i]===OPEN&&R[i]===g.mainRegion,'stand fully reachable');n++;
   }assert.ok(n>=25);
 }
 const prey=g.wild.prey.filter(a=>a.bank===2);
 assert.ok(prey.length>=8&&prey.every(a=>{
   if(!g.wild.pass(a.x,a.y,2))return false;
   for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++)if(Math.hypot(dx,dy)<=4.4&&R[idx((a.x|0)+dx,(a.y|0)+dy)]===g.mainRegion)return true;
   return false;
 }),'island wildlife hides in woodland near reachable glades');
}
console.log('60 islands: all remaining water forms connected inlet, no central puddles, dry arena and accessible approaches.');
