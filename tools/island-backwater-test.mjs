import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,idx,ISLE,POOLS,WATER,OPEN,riverDist,onIsland,poolDist} from '../src/map.js';
assert.equal(POOLS.length,2,'only overlapping capsules of one natural inlet');
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),M=g.map,R=g.region(),waterSeen=new Set(),q=[];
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
}
console.log('60 islands: all remaining water forms connected inlet, no central puddles, dry arena and accessible approaches.');
