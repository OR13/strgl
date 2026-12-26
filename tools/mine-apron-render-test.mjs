import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {View,mineFaces,mineApronWeights,mineApronEdge} from '../src/view.js';
import {idx,distToLane} from '../src/map.js';
for(const seed of [7,23]){
 const sim=new Sim({seed,wildlife:false}),faces=mineFaces(sim.map),f=faces.find(m=>m.s===0&&m.key==='stoneMine'),apron=new Set(sim.layout.mineAprons.flat()),shaft=new Set();
 for(const m of faces)for(let dz=-1;dz<=0;dz++)for(let dx=-1;dx<=0;dx++)shaft.add(idx(m.x+dx,m.z+dz));
 let raster;
 const view={sim,scene:{add(){}},burst(){},wU:Object.fromEntries(['uWet','uRain','uLightning','uTime'].map(k=>[k,{value:0}]))};
 const context={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(im){raster=im;}};
 const previous=globalThis.document;
 try{globalThis.document={createElement:()=>({getContext:()=>context})};View.prototype.makeGround.call(view);}finally{globalThis.document=previous;}
 // A genuine reserved apron contains unpainted margin; zero-coverage nested color preparation must not
 // overwrite the native meadow pixel (a shared RGB buffer once stamped it tan regardless of the fade).
 let grass=0,n=0;
 for(let dz=3.35;dz<3.90;dz+=.12)for(let dx=-.8;dx<.81;dx+=.12){
   const x=f.x+dx,z=f.z+dz,ix=Math.floor((x+9)*9),iz=Math.floor((z+9)*9);
   const tx=ix/9-9+.5/9,tz=iz/9-9+.5/9;
   if(!apron.has(idx(tx|0,tz|0))||sim.map.terrain.mountain(tx,tz)>.04||distToLane(tx,tz)<3)continue;
   const weight=mineApronWeights(tx,tz,faces,seed)[0]*mineApronEdge(tx,tz,apron,shaft);if(weight>.01)continue;
   const i=(iz*raster.width+ix)*4,[r,g,b]=raster.data.slice(i,i+3);
   n++;if(g>r+6&&g>b+9)grass++;
 }
 assert.ok(n>20&&grass/n>.90,`seed ${seed}: zero-weight apron margin retains living meadow; ${grass}/${n}`);
 console.log({seed,zeroWeightApronMeadow:grass,samples:n});
}
