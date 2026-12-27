import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Sim} from '../src/sim.js';
import {W,riverX,bankHalf} from '../src/map.js';
import {coastSwashGeometry,coastWaterline,coastWavePhase,coastSwashFront,COAST_WAVE_RATE,waterSurface} from '../src/view.js';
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
// Genuine river ribbons and sea grid overlap. Their different attribute tags
// cannot select different colors in the full world-space estuary core.
const common=source.slice(source.indexOf('// Both overlapping river and sea triangles'),source.indexOf('c+=vec3(.45,.62,.90)*flash*(.16+.35*crest);',source.indexOf('// Both overlapping river and sea triangles')));
assert.ok(common.includes('c=mix(c,cm,mg)')&&!/\b(vCoast|seaFoam|oceanGate|edge)\b/.test(common));
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const estuaryWeight=(x,z,m,phase)=>{
 const qx=Math.floor(x*6)/6,qz=Math.floor(z*6)/6;
 if(qz<=m.y-11||qz>=m.y+14)return 0;
 const mg=smooth(m.y-11,m.y-6,qz)*(1-smooth(m.y+3,m.y+14,qz)),ml=smooth(1.3*m.w,2.4*m.w,Math.abs(qx-m.x));
 return mg*Math.min(1,Math.max(0,(1-ml)*(1+.12*ml*Math.sin(qz*.71+qx*.39-phase*.16))));
};
for(const seed of [1,7,19,23,73]){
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
 const water=waterSurface(T),wp=water.attributes.position,wc=water.attributes.aCoast,we=water.attributes.aEdge;
 let mouthY=-Infinity,seaTop=Infinity,overlap=0;
 for(let i=0;i<wp.count;i++){const z=wp.getZ(i);if(wc.getX(i)<-999&&we.getY(i)<190)mouthY=Math.max(mouthY,z);else if(wc.getX(i)>-999)seaTop=Math.min(seaTop,z);}
 const m={x:riverX(mouthY),y:mouthY,w:bankHalf(mouthY)};
 for(let i=0;i<wp.count;i++)if(wc.getX(i)<-999&&we.getY(i)<190&&wp.getZ(i)>=seaTop)for(const phase of [10,12,14]){
   assert.equal(estuaryWeight(wp.getX(i),wp.getZ(i),m,phase),1,'shared material covers entire real ribbon overlap');overlap++;
 }
 assert.ok(overlap>100);for(const x of [m.x-3*m.w,m.x+3*m.w])for(const z of [m.y-8,m.y,m.y+8])assert.equal(estuaryWeight(x,z,m,12),0);
 assert.equal(estuaryWeight(m.x,m.y-12,m,12),0);assert.equal(estuaryWeight(m.x,m.y+15,m,12),0);
 water.dispose();assert.deepEqual(sim.map.cells,cells);geo.dispose();console.log(seed,{normalSamples:normalized,land,sea,overlap});
}
console.log('Shared coast wave phase, shoreward crest, landward run-up/recede, weather exposure and verified actual normal geometry passed.');
