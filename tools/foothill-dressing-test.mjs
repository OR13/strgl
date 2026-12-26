import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {idx,W,H,ROCK,shoreDist} from '../src/map.js';
import {groundY} from '../src/view.js';
import {dress} from '../src/dress.js';
const rockColours=new Set(['#8f897b','#77716a','#9c968a','#6d6759','#6e655b','#5c544c','#7d7266','#665e52']);
for(const seed of [1,7,12,19,47,73]){
 const g=new Sim({seed,wildlife:false}),T=g.map.terrain,base={...T,erosionRelief:()=>0};
 let changed=0,max=0,rocks=0,anchors=0,nonflat=0,nearRidge=0;
 for(let z=.5;z<H;z++)for(let x=.5;x<W;x++){
   const original=groundY(base,x,z),current=groundY(T,x,z),delta=current-original;
   assert.ok(Number.isFinite(delta)&&Math.abs(delta)<.95,'bounded physical relief');
   if(Math.abs(delta)>1e-7){assert.equal(g.map.cells[idx(x|0,z|0)],ROCK,'relief must not raise actively navigable ground');changed++;max=Math.max(max,Math.abs(delta));}
   if(shoreDist(x,z)<1.9)assert.equal(delta,0,'waterline unchanged');
   if(T.mountain(x,z)<1.45)assert.equal(delta,0,'no altered road or mine surface');
 }
 assert.ok(changed>3800&&max>.5,'visible nontrivial mountain relief');
 for(const S of g.sides)for(const M of [S.mine,S.gemMine,S.stoneMine])assert.equal(groundY(T,M.x+1,M.y+1),groundY(base,M.x+1,M.y+1),'unchanged shaft substrate');
 const rural=new Set([...g.layout.mineTracks.flat(),...g.layout.forestryTracks.flat(),...g.layout.millTracks.flat(),...g.layout.harbor.flatMap(h=>[...h.track,...h.boardwalk])]);
 let at;
 const p={at(x,y,z){at={x,y,z};anchors++;const heat=groundY(T,x,z);assert.ok(Math.abs(y-heat)<=.016,'dress origin must match actual ground or slight inset');if(Math.abs(heat)>.025)nonflat++;return p;},put(k,x,y,z,w,h,d,c){
  if(k==='blob'&&rockColours.has(c)&&h>.09){rocks++;const i=idx(at.x|0,at.z|0);assert.ok(!rural.has(i),'gravel out of ore, forestry, mill and port corridors');
    if([[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz])=>g.map.cells[idx((at.x|0)+dx,(at.z|0)+dz)]===ROCK))nearRidge++;
  }return p;
 },box(){return p;}};
 dress(p,g.map,g,(x,z)=>groundY(T,x,z));assert.ok(rocks>200&&nearRidge>12&&anchors>1400&&nonflat>0);
 console.log({seed,changedRockCells:changed,maxRelief:+max.toFixed(2),anchoredDress:anchors,terracedDress:nonflat,irregularPebbles:rocks,nearRidge});
}
