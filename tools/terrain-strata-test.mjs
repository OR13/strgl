import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {mountainRGB,terrainGrade,terrainAspect,mineFaces,mineApronWeights,mineApronEdge,mineRelief} from '../src/view.js';
import {groundY} from '../src/ground.js';
import {W,H,idx,ROCK} from '../src/map.js';
const difference=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
for(const seed of [1,7,23,47,73,99]){
 const g=new Sim({seed,wildlife:false}),T=g.map.terrain,faces=mineFaces(g.map),apron=new Set(g.layout.mineAprons.flat()),shaft=new Set();for(const f of faces)for(let dz=-1;dz<=0;dz++)for(let dx=-1;dx<=0;dx++)shaft.add(idx(f.x+dx,f.z+dz));let count=0,contrast=0,biome=0,strata=0,aspectContrast=0;
 for(let z=1;z<H;z+=3)for(let x=1;x<W;x+=3){
  const h=T.mountain(x,z);if(h<1.6||h>11.5)continue;
  const slope=terrainGrade(T,x,z),a=mountainRGB(h,x,z,seed,.1,.18,false),b=mountainRGB(h,x,z,seed,.1,1.8,false),e=mountainRGB(h,x,z,seed,.1,slope,true);
  for(const c of [a,b,e])assert.ok(c.every(v=>v>=0&&v<=255&&Number.isFinite(v)));
  contrast+=difference(a,b);biome+=difference(b,e);
  strata+=difference(b,mountainRGB(h+.7,x,z,seed,.1,1.8,false));
  const facing=terrainAspect(T,x,z);assert.ok(facing>=-1.00001&&facing<=1.00001);
  aspectContrast+=difference(mountainRGB(h,x,z,seed,.1,slope,false,1),mountainRGB(h,x,z,seed,.1,slope,false,-1));
  count++;
 }
 assert.ok(contrast/count>3&&biome/count>10&&strata/count>2&&aspectContrast/count>2,'visible seeded physical slope and strata distinction');
 // Every outer cell edge has continuous zero coverage on the bordering native terrain.
 for(const i of apron){const x=i%W,z=i/W|0;for(const [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]]){const j=idx(x+dx,z+dz);if(apron.has(j)||shaft.has(j))continue;
   const bx=x+.5+dx*.5,bz=z+.5+dz*.5;
   assert.ok(mineApronEdge(bx-dx*.002,bz-dz*.002,apron,shaft)<.001,'no clipped tan edge');
   assert.equal(mineApronEdge(bx+dx*.002,bz+dz*.002,apron,shaft),0,'no painted access outside the reserved apron');
 }}
 for(const f of faces){
  const sample=(dx,dz,broad=0,detail=0)=>mineApronWeights(f.x+dx,f.z+dz,faces,seed,broad,detail);
  const center=sample(0,1.45),tip=sample(0,3.65),side=sample(1.9,1.45);
  assert.ok(center[0]>.8&&center[1]>.8,'exposed material beside actual entrance');
  assert.ok(tip[0]<.25&&side[0]<.1&&sample(0,-1)[0]===0,'tapered fan, not round pad or behind shaft');
  for(let z=f.z+.8;z<f.z+4.15;z+=.17)for(let x=f.x-2.2;x<f.x+2.2;x+=.17){const [a,b]=mineApronWeights(x,z,faces,seed,.3,-.4);assert.ok(a>=0&&b>=a-1e-6&&b<=1,'smooth bounded shoulder');const i=idx(x|0,z|0);if(g.map.cells[i]!==ROCK&&z>f.z+1.01)assert.equal(mineRelief(g.map,x,z,faces),0,'rendered mineral does not raise the real access track');}
 }
 console.log({seed,slopeContrast:+(contrast/count).toFixed(1),biomeContrast:+(biome/count).toFixed(1),strataContrast:+(strata/count).toFixed(1),aspectContrast:+(aspectContrast/count).toFixed(1)});
}
