import assert from 'node:assert/strict';
import {makeMap,W,H} from '../src/map.js';
import {coastalRockRGB,terrainGrade,terrainAspect} from '../src/view.js';
import {groundY} from '../src/ground.js';
const luminance=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
let samples=0;
for(const seed of [1,7,19,23,47,73]){
 const m=makeMap(seed),T=m.terrain;
 for(const evil of [false,true]){
  let wet=0,dry=0,count=0,variants=new Set(),wetColors=new Set(),actualWet=0,actualDry=0,nWet=0,nDry=0;
  for(const S of T.seaStacks.filter(s=>(s.x>=W/2)===evil)){
   for(let j=-12;j<=12;j++)for(let i=-12;i<=12;i++){
     const x=S.x+i*.18,z=S.z+j*.18,h=groundY(T,x,z);
     if(!T.rockSea(x,z)||h<-.31)continue;
     const slope=terrainGrade(T,x,z,.5),aspect=terrainAspect(T,x,z,.5),c=coastalRockRGB(h,x,z,seed,0,slope,evil,aspect);
     assert.deepEqual(c,coastalRockRGB(h,x,z,seed,0,slope,evil,aspect));
     assert.ok(c.every(v=>Number.isInteger(v)&&v>=0&&v<=255));assert.ok(c[1]<c[0]+8,'bare mineral, not green vegetation');
     variants.add(c.join(','));samples++;
     if(h<.13){nWet++;actualWet+=luminance(c);wetColors.add(c.join(','));}
     if(h>1.25){nDry++;actualDry+=luminance(c);}
     // Same x/z and slope with exact sea-relative surface height: wet
     // pigmentation follows the rock's elevation, independent of distance
     // to the continental beach line or stack radius.
     wet+=luminance(coastalRockRGB(-.28,x,z,seed,0,slope,evil,aspect));
     dry+=luminance(coastalRockRGB(1.8,x,z,seed,0,slope,evil,aspect));count++;
   }
  }
  assert.ok(count>300&&variants.size>30&&wetColors.size>6);
  assert.ok(wet/count<dry/count*.82,'wet contact visibly darker than dry bedrock');
  if(nWet&&nDry)assert.ok(actualWet/nWet<actualDry/nDry*.85,'actual detached rock surface shows wet feet');
  console.log({seed,side:evil?'Evil':'Good',samples:count,variants:variants.size,wetVariants:wetColors.size,wetMean:(wet/count).toFixed(1),dryMean:(dry/count).toFixed(1),actualWet:nWet,actualDry:nDry});
 }
}
console.log('Coastal mineral materials PASS',samples);
