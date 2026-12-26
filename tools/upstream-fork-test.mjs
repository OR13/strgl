import assert from 'node:assert/strict';
import {makeMap,idx,W,H,YT,MID,ISLAND,BRIDGES,bridgeOpen,riverX,riverDist,bankHalf,isleHalf,WATER} from '../src/map.js';
const tip=H/2-ISLAND.len;
let min=Infinity,logical=Infinity;
for(let y=tip;y<=tip+8;y+=.05)min=Math.min(min,bankHalf(y)-isleHalf(y));
assert.ok(min>11,'wide continuous fork on both sides');
assert.equal(bridgeOpen(3),false);
assert.equal(BRIDGES[0][1],YT);assert.equal(BRIDGES[1][1],H/2);assert.equal(BRIDGES[2][1],H/2);
assert.ok(Math.abs(BRIDGES[1][2]-7.648063420222417)<1e-9&&BRIDGES[1][2]===BRIDGES[2][2],'middle bridges unchanged');
for(let seed=1;seed<=60;seed++){
 const m=makeMap(seed);
 for(let y=Math.ceil(tip);y<=Math.floor(tip+8);y++){
   for(const s of [-1,1]){
     let n=0;
     for(let x=0;x<W;x++){const d=(x+.5-riverX(y+.5))*s;if(d>isleHalf(y+.5)&&d<bankHalf(y+.5)){
       assert.equal(m.cells[idx(x,y)],WATER,'physical fork connected water');n++;
     }}
     logical=Math.min(logical,n);assert.ok(n>=10,'no pinched branch');
   }
 }
 assert.ok(!m.bridge.some((b,i)=>b&&m.ruin[i]),'southern bridge not reopened');
}
console.log('60 maps: physical fork '+min.toFixed(2)+' world units minimum on each bank, at least '+logical+' full water cells, original crossings preserved.');
