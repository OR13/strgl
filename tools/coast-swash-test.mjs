import assert from 'node:assert/strict';import{Sim}from '../src/sim.js';import{coastWaterline,coastSwashGeometry,groundY}from '../src/view.js';import{W}from '../src/map.js';
for(const seed of [1,3,7,23,73,127]){
 const g=new Sim({seed,wildlife:false}),T=g.map.terrain,geo=coastSwashGeometry(g.map),v=geo.attributes.position,a=geo.attributes.aWash;
 assert(v.count===a.count&&v.count<8000&&geo.index.count<48000);
 let wet=[0,0],dry=[0,0],marsh=[[],[]],valid=0;
 for(let i=0;i<v.count;i++){
  const x=v.getX(i),y=v.getY(i),z=v.getZ(i),dist=a.getX(i),ex=a.getY(i),mud=a.getZ(i),alpha=a.getW(i);
  assert([x,y,z,dist,ex,mud,alpha].every(Number.isFinite));assert(ex>=0&&ex<=1&&mud>=0&&mud<=1&&alpha>=0&&alpha<=1);
  assert(y>=-.276&&y>=groundY(T,x,z)+.035-1e-4,'conformal swash on terrain or water');
  if(alpha>.1){valid++;const side=x<W/2?0:1;if(dist<-.1)dry[side]++;if(dist>.1)wet[side]++;marsh[side].push(mud);}
 }
 for(const x of [2,8,20,35,W-35,W-20,W-8,W-2]){const line=coastWaterline(T,x);assert(line.valid&&Math.abs(groundY(T,x,line.z)+.3)<.09,'actual waterline intersection');}
 assert(wet.every(n=>n>100)&&dry.every(n=>n>100)&&valid>v.count*.6);
 assert(marsh[1].reduce((s,v)=>s+v,0)/marsh[1].length>marsh[0].reduce((s,v)=>s+v,0)/marsh[0].length+.15,'distinct Evil swamp treatment');
 geo.dispose();console.log(seed,{wet,dry,valid});
}
