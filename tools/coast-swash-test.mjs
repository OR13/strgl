import assert from 'node:assert/strict';import{Sim}from '../src/sim.js';import{coastWaterline,coastSwashGeometry,coastSwashReach,groundY}from '../src/view.js';import{W}from '../src/map.js';
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false}),T=g.map.terrain,before=g.map.cells.slice(),blocks=g.block.slice(),geo=coastSwashGeometry(g.map),v=geo.attributes.position,a=geo.attributes.aWash;
 const repeat=coastSwashGeometry(g.map);assert.deepEqual(repeat.attributes.position.array,v.array);assert.deepEqual(repeat.attributes.aWash.array,a.array);assert.deepEqual(repeat.index.array,geo.index.array);repeat.dispose();assert.deepEqual(g.map.cells,before);assert.deepEqual(g.block,blocks);
 assert(v.count===a.count&&v.count<8000&&geo.index.count<48000);
 let wet=[0,0],dry=[0,0],deepRun=[0,0],marsh=[[],[]],valid=0,rockFade=0;
 for(let i=0;i<v.count;i++){
  const x=v.getX(i),y=v.getY(i),z=v.getZ(i),dist=a.getX(i),ex=a.getY(i),mud=a.getZ(i),alpha=a.getW(i);
  assert([x,y,z,dist,ex,mud,alpha].every(Number.isFinite));assert(ex>=0&&ex<=1&&mud>=0&&mud<=1&&alpha>=0&&alpha<=1);
  assert(y>=-.276&&y>=groundY(T,x,z)+.035-1e-4,'conformal swash on terrain or water');
  if(alpha>.1){valid++;const side=x<W/2?0:1;if(dist<-.1)dry[side]++;if(dist>.1)wet[side]++;if(dist<-1.75)deepRun[side]++;marsh[side].push(mud);}
  if(dist<-1.75&&T.rockCapeStrength(x,z-dist-.15)>.72){assert.equal(alpha,0,'no broad beach wash high on bare rock');rockFade++;}
 }
 for(const x of [2,8,20,35,W-35,W-20,W-8,W-2]){const line=coastWaterline(T,x);assert(line.valid&&Math.abs(groundY(T,x,line.z)+.3)<.09,'actual waterline intersection');}
 assert(wet.every(n=>n>100)&&dry.every(n=>n>100)&&valid>v.count*.6);
 assert(deepRun[0]>200&&deepRun[1]>20&&rockFade>10,'real farther-landward swash and compact cape contact');
 assert(coastSwashReach(T,35,coastWaterline(T,35).z-.15)>2.3&&coastSwashReach(T,2,coastWaterline(T,2).z-.15)<1.35,'exposed beach vs rocky cape reach');
 assert(marsh[1].reduce((s,v)=>s+v,0)/marsh[1].length>marsh[0].reduce((s,v)=>s+v,0)/marsh[0].length+.15,'distinct Evil swamp treatment');
 geo.dispose();console.log(seed,{wet,dry,deepRun,rockFade,valid,vertices:v.count,triangles:geo.index.count/3});
}
