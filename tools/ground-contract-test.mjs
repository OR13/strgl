import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {groundY,riverbedY} from '../src/ground.js';
import {groundY as formerExport} from '../src/view.js';
import {W,H,ISLE,shoreDist,alpineWaterLevel,riverX,bankHalf,idx,ROCK} from '../src/map.js';
// An independent copy of the old analytic equation pins the existing ground/water profile.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const old=(T,x,z)=>{const d=shoreDist(x,z),carve=-.9*(1-smooth(-.7,.35,d)),sea=-T.seaDepth(x,z);
 const arena=.14*smooth(0,.5,ISLE.len+.25-Math.hypot(x-ISLE.x,z-ISLE.y)),tarnLift=alpineWaterLevel(z)*(1-smooth(2.5,12,d)),mountain=T.mountain(x,z);
 return Math.min(carve,sea)+mountain+(T.erosionRelief?.(x,z,mountain)||0)+arena+tarnLift;
};
assert.equal(groundY,formerExport,'old view import remains the exact same pure contract');
for(let i=-20;i<30;i++){const d=i*.1;assert.equal(riverbedY(d),-.9*(1-smooth(-.7,.35,d)));}
for(const seed of [1,7,19,47,73,99]){
 const g=new Sim({seed,wildlife:false}),T=g.map.terrain;let samples=0;
 for(let z=-24;z<H+20;z+=.51)for(let x=-8;x<W+8;x+=.67){
   const actual=groundY(T,x,z);assert.equal(actual,groundY(T,x,z,T.mountain(x,z)),'cached mountain is the same analytic support');assert.equal(actual,old(T,x,z),'ground extraction must not change even fractional world coordinates');assert.ok(Number.isFinite(actual));samples++;
 }
 // Actual map support and surrounding terrain remain coherent, including offshore/alpine.
 for(let z=0;z<17;z+=.2)assert.ok(groundY(T,riverX(z),z)<alpineWaterLevel(z)-.3,'lake/river geometry stays below water');
 for(const S of g.sides)for(const M of [S.mine,S.gemMine,S.stoneMine]){
   const x=M.x+1,z=M.y+1;assert.equal(T.mountain(x,z),0);assert.equal(groundY(T,x,z),old(T,x,z));
 }
 for(const z of [17,25,50,70])for(const side of [-1,1]){
   const x=riverX(z)+side*bankHalf(z);assert.equal(groundY(T,x,z),old(T,x,z),'bank seam unchanged');
 }
 const a=groundY(T,19.123,40.987);for(let i=0;i<50;i++)groundY(T,i*3.7,i*.72);assert.equal(groundY(T,19.123,40.987),a,'no evaluation-order or time-dependent height');
 console.log({seed,samples});
}
