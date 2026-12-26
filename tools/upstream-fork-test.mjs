import assert from 'node:assert/strict';
import {makeMap,idx,W,H,YT,MID,ISLAND,BRIDGES,bridgeOpen,riverX,riverDist,bankHalf,isleHalf,WATER} from '../src/map.js';
const tip=H/2-ISLAND.len,tail=H/2+ISLAND.len;
let min=Infinity,logical=Infinity;
for(let t=0;t<=8;t+=.05)for(const y of [tip+t,tail-t])min=Math.min(min,bankHalf(y)-isleHalf(y));
assert.ok(min>11,'wide continuous fork on both sides');
assert.equal(bridgeOpen(3),false);
assert.equal(BRIDGES[0][1],YT);assert.equal(BRIDGES[1][1],H/2);assert.equal(BRIDGES[2][1],H/2);
assert.ok(Math.abs(BRIDGES[1][2]-7.648063420222417)<1e-9&&BRIDGES[1][2]===BRIDGES[2][2],'middle bridges unchanged');
for(let seed=1;seed<=60;seed++){
 const m=makeMap(seed);
 for(const y of [...Array.from({length:Math.floor(tip+8)-Math.ceil(tip)+1},(_,n)=>Math.ceil(tip)+n),...Array.from({length:Math.floor(tail)-Math.ceil(tail-8)+1},(_,n)=>Math.ceil(tail-8)+n)]){
   for(const s of [-1,1]){
     let n=0;
     for(let x=0;x<W;x++){const d=(x+.5-riverX(y+.5))*s;if(d>isleHalf(y+.5)&&d<bankHalf(y+.5)){
       assert.equal(m.cells[idx(x,y)],WATER,'physical fork/confluence connected water');n++;
     }}
     logical=Math.min(logical,n);assert.ok(n>=10,'no pinched branch');
   }
 }
 assert.ok(!m.bridge.some((b,i)=>b&&m.ruin[i]),'southern bridge not reopened');
}
console.log('60 maps: physical fork/confluence '+min.toFixed(2)+' world units minimum on each bank, at least '+logical+' full water cells, original crossings preserved.');
