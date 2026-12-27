import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Sim} from '../src/sim.js';
import {W} from '../src/map.js';
import {coastSwashGeometry,coastWaterline,coastWavePhase,coastSwashFront,COAST_WAVE_RATE} from '../src/view.js';
const phaseTime=(x,target)=>{
 let best=0,error=1;for(let t=0;t<=1/COAST_WAVE_RATE+.2;t+=.002){const phase=coastWavePhase(x,0,t),e=Math.abs(phase-target);if(e<error){error=e;best=t;}}assert.ok(error<.001);return best;
};
const xs=[9,17,23,35,49,68,81,95,119,133,155,W-15],land=[],open=[];
for(const x of xs){
  const t=phaseTime(x,.03),d=(1-coastWavePhase(x,0,t))/.29,dt=.38;
  // Crest advances shoreward, not away from it; the SAME phase on the land
  // edge begins its runup at the moment the incoming crest reaches d=0.
  assert.ok(Math.abs(coastWavePhase(x,d-1e-5,t)-1)<1e-4);
  const d2=(1-coastWavePhase(x,0,t+dt))/.29;assert.ok(d-d2>.34&&d-d2<.42);assert.ok(Math.abs(coastWavePhase(x,d2-1e-5,t+dt)-1)<1e-4);
  const arrival=phaseTime(x,0),advance=phaseTime(x,.30),retreat=phaseTime(x,.73),clear=phaseTime(x,.97);
  const a=coastSwashFront(x,arrival,.85),b=coastSwashFront(x,advance,.85),r=coastSwashFront(x,retreat,.85),c=coastSwashFront(x,clear,.85);
  assert.ok(a>-.05&&b<-1.8&&r>b+.9&&c>-.06,'crest crosses actual line, surges inland, then drains back');
  assert.ok(coastSwashFront(x,advance,.36)>b+.9,'sheltered mud/cape weaker than exposed beach');
  assert.ok(coastSwashFront(x,advance,.85,.8,.7)<b,'rain/wind strengthen actual run-up');
  land.push(b);open.push(coastWavePhase(x,1.8,1));
}
assert.ok(Math.max(...open)-Math.min(...open)>.55,'alongshore crest is not one aligned straight stripe');
assert.ok(Math.max(...land)-Math.min(...land)>.08,'irregular surf reach');
const source=readFileSync(new URL('../src/view.js',import.meta.url),'utf8');
assert.equal(source.match(/\$\{COAST_WAVE_FIELD\}/g).length,2,'same shader field in live ocean and overlay');
assert.ok(source.includes('seaPhase=coastPhase(p.x,oceanD,flow)')&&source.includes('phase=coastPhase(q.x,0.,flow)'),'both materials use the same actual coastline phase');
for(const seed of [1,7,23,73]){
 const sim=new Sim({seed,wildlife:false}),T=sim.map.terrain,cells=sim.map.cells.slice(),geo=coastSwashGeometry(sim.map),pos=geo.attributes.position,raw=geo.attributes.aWash,normal=geo.attributes.aWashNormal;
 assert.equal(normal.count,pos.count);assert.ok(pos.count<8000&&geo.index.count<48000);
 let normalized=0,land=0,sea=0;
 for(let i=0;i<pos.count;i++){
  const d=raw.getX(i),n=normal.getX(i);assert.ok(Number.isFinite(n)&&Math.abs(n)<=Math.abs(d)+1e-6&&Math.sign(n)===Math.sign(d));
  if(Math.abs(d)>1e-5&&Math.abs(n-d)>.08)normalized++;
  if(raw.getW(i)>.12){if(n<-.1)land++;if(n>.1)sea++;}
  if(i%12===0){const x=pos.getX(i),z=pos.getZ(i),line=coastWaterline(T,x);assert.ok(Math.abs((z-d)-line.z)<.09,'normal is referenced to actual measured waterline');}
 }
 assert.ok(normalized>150&&land>500&&sea>500,'signed normal reaches dry and wet shore with actual sloping coastline');
 assert.deepEqual(sim.map.cells,cells);geo.dispose();console.log(seed,{normalSamples:normalized,land,sea});
}
console.log('Shared coast wave phase, shoreward crest, landward run-up/recede, weather exposure and verified actual normal geometry passed.');
