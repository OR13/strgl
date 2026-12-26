import assert from 'node:assert/strict';
import {makeTerrain,W,H,shoreDist,riverDist} from '../src/map.js';
import {groundY} from '../src/ground.js';
import {BACK,backdropGeometry,cornerBackdropRelief} from '../src/view.js';
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const PAD=9,vertexCount=(Math.round((W+2*BACK.x)/BACK.step)+1)*(Math.round((H+2*BACK.z)/BACK.step)+1);
for(const seed of [1,7,12,23,41,73,99,127]){
 const T=makeTerrain(seed),a=backdropGeometry(T),b=backdropGeometry(T);
 const p=a.attributes.position.array,c=a.attributes.color.array;
 assert.equal(a.attributes.position.count,vertexCount);
 assert.deepEqual(a.index.array,b.index.array);
 assert.deepEqual(p,b.attributes.position.array);
 assert.deepEqual(c,b.attributes.color.array);
 let changed=0,west=0,east=0,min=Infinity,max=-Infinity,highestSlope=0;
 for(let i=0;i<p.length;i+=3){
   const x=p[i],z=p[i+2],m=T.mountain(x,z),r=cornerBackdropRelief(T,x,z,m);
   const n=Math.sin(x*.71+z*.37)+Math.sin(x*.23-z*.61+1.3);
   const cape=T.rockCapeStrength(x,z),delta=z-T.shoreY(x);
   const land=1-smooth(-T.beachW(x)-1.8,-T.beachW(x)+1.2,delta+n*.42);
   const rock=Math.max(smooth(.04,2.2,m+n*.13),smooth(.04,.65,cape));
   const inner=x>-PAD&&x<W+PAD&&z>-PAD&&z<H+PAD;
   const old=groundY(T,x,z)+(T.sea(x,z)?0:(.55+.25*n)*land*(1-rock)*smooth(.7,2.6,riverDist(x,z)))-(inner?1.2:0);
   assert.ok(Math.abs(p[i+1]-old-r)<1.5e-5,'only eligible outer terrain receives an elevation change');
   assert.ok(c.slice(i,i+3).every(v=>Number.isFinite(v)&&v>=0&&v<=1));
   if(inner||T.sea(x,z)||shoreDist(x,z)<5.1||z>40)assert.equal(r,0,'protect land map, lake, coast and shore');
   if(r!==0){changed++;if(x<W/2)west++;else east++;min=Math.min(min,r);max=Math.max(max,r);
    const dx=cornerBackdropRelief(T,x+.5,z)-cornerBackdropRelief(T,x-.5,z),dz=cornerBackdropRelief(T,x,z+.5)-cornerBackdropRelief(T,x,z-.5);
    highestSlope=Math.max(highestSlope,Math.hypot(dx,dz));}
 }
 assert.ok(west>500&&east>500&&changed<vertexCount*.55&&max>3&&min<-1,'varied broad terrain shoulders without changing the mesh budget');
 assert.ok(max<7&&min>-5&&highestSlope<4.0,JSON.stringify({seed,min,max,highestSlope}));
 for(let x=-PAD;x<=W+PAD;x+=3){
   assert.equal(cornerBackdropRelief(T,x,-PAD),0);
   assert.ok(Math.abs(cornerBackdropRelief(T,x,-PAD-.02))<.0001,'no ledge at detail-mesh seam');
 }
 console.log({seed,vertices:vertexCount,changed,west,east,min,max,highestSlope});a.dispose();b.dispose();
}
const {makeMap,ROCK,idx,distToLane}=await import('../src/map.js');
const {northernCornerCrags,upperAlpineBoulders}=await import('../src/view.js');
for(const seed of [1,7,12,23,41,73,99,127]){
 const map=makeMap(seed),T=map.terrain,before=map.cells.slice(),alpine=upperAlpineBoulders(map),crags=northernCornerCrags(map,alpine);
 assert.deepEqual(crags,northernCornerCrags(map,alpine));
 assert.deepEqual(map.cells,before);
 assert.ok(crags.length>=16&&crags.length<=40);
 for(const side of [0,1])assert.ok(crags.filter(b=>(b.x>W/2)===Boolean(side)&&b.w>=2).length>=2,'actual crags on each corner');
 for(const b of crags){
   assert.equal(b.ground,groundY(T,b.x,b.z));
   assert.ok(b.y<b.ground&&b.y+b.h>b.ground);
   const rad=Math.max(b.w,b.l)*.51;
   for(let k=0;k<8;k++){const a=k*Math.PI/4,x=b.x+Math.cos(a)*rad,z=b.z+Math.sin(a)*rad;
    assert.equal(map.cells[idx(x|0,z|0)],ROCK);assert.ok(T.mountain(x,z)>=4.85&&distToLane(x,z)>3.5&&shoreDist(x,z)>7);}
 }
 console.log({seed,crags:crags.length,large:crags.filter(b=>b.w>=2).length});
}
