import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {View} from '../src/view.js';
import {meadowRelief} from '../src/meadow-relief.js';
import {setMeadowField} from '../src/ground.js';
import {reliefCueFactor,reliefCueGrain} from '../src/relief-cue.js';
for(const [nx,ny,nz] of [[0,1,0],[.1,.99,.1],[-.15,.98,.06]])assert.deepEqual(reliefCueFactor(nx,ny,nz,0,-.8,.6),[1,1,1]);
assert.deepEqual(reliefCueFactor(0,1,0,.6,-.8,.6),[1,1,1]);
const bright=reliefCueFactor(.14,1,0,.5,1,0),dark=reliefCueFactor(.14,1,0,.5,-1,0);
assert.ok(bright.every(v=>v===bright[1]&&v>1)&&dark.every(v=>v===dark[1]&&v<1));
assert.ok(bright.every(v=>v<=1.13)&&dark.every(v=>v>=.87));
assert.ok(reliefCueFactor(.14,1,0,.5,1,0,0)[1]<bright[1]);
for(const seed of [14,45]){
  const sim=new Sim({seed,wildlife:false}),field=meadowRelief(sim.map),T=sim.map.terrain;setMeadowField(T,field);
  const run=cue=>{
    let raster;const view={sim,meadowField:field,terrainContourLighting:cue,scene:{add(){}},burst(){},wU:Object.fromEntries(['uWet','uRain','uLightning','uTime'].map(k=>[k,{value:0}]))};
    const context={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(im){raster=im;}};
    const before=globalThis.document;try{globalThis.document={createElement:()=>({getContext:()=>context})};View.prototype.makeGround.call(view);}finally{globalThis.document=before;}
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <map_fragment>'};view.ground.material.onBeforeCompile(shader);
    return {view,raster,shader};
  };
  const a=run(false),b=run(true),g=a.view.ground.geometry,h=b.view.ground.geometry;
  for(const k of ['position','normal','aShore'])assert.deepEqual(g.attributes[k].array,h.attributes[k].array);
  assert.deepEqual(g.index.array,h.index.array);assert.deepEqual(a.raster.data,b.raster.data);
  assert.deepEqual(a.view.pavement.mask,b.view.pavement.mask);assert.deepEqual(a.view.water.geometry.attributes.position.array,b.view.water.geometry.attributes.position.array);
  assert.equal(g.attributes.aReliefLift,undefined);assert.equal(h.attributes.aReliefLift.count,h.attributes.position.count);
  assert.ok(!a.shader.fragmentShader.includes('float bias=clamp(facing*1.55'));
  assert.ok(b.shader.fragmentShader.includes('float bias=clamp(facing*1.55'));
  assert.ok(b.shader.vertexShader.includes('vReliefNormal=normal'));
  assert.ok(b.shader.uniforms.uReliefSun&&b.shader.uniforms.uReliefDay);
  const P=h.attributes.position,N=h.attributes.normal,L=h.attributes.aReliefLift;
  let significant=0,lit=0,shadow=0,min=1,max=1,flat=0;
  for(let i=0;i<P.count;i++){
    const lift=L.getX(i);assert.ok(Math.abs(lift-field.at(P.getX(i),P.getZ(i)))<1e-6);
    const f=reliefCueFactor(N.getX(i),N.getY(i),N.getZ(i),lift,-.66,.75,1,reliefCueGrain(P.getX(i),P.getZ(i))),k=f[1];
    if(lift<.025){assert.deepEqual(f,[1,1,1]);flat++;}
    else{min=Math.min(min,k);max=Math.max(max,k);if(Math.abs(k-1)>.05)significant++;if(k>1.05)lit++;if(k<.95)shadow++;}
  }
  assert.ok(significant>50&&lit>20&&shadow>20&&significant<500,'sparse bidirectional actual slope cues '+seed);
  assert.ok(min>=.87&&max<=1.13,'bounded neutral cue');
  console.log({seed,vertices:P.count,flat,significant,lit,shadow,min,max,additionalBytes:L.array.byteLength});
  setMeadowField(T,null);
}
