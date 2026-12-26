import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { TRACKS, BAR, BARS, bar, shuffledIds } from '../src/music-library.js';
import * as legacy from '../src/music.js';
assert.equal(TRACKS.length,7);
assert.equal(TRACKS[0].name,'Hearthlight');
assert.equal(TRACKS[1].name,'Graveyard Groove');
for(let i=0;i<TRACKS.length;i++){
 const events=Array.from({length:BARS[i]},(_,n)=>bar(i,n));
 assert.ok(events.every(b=>b.length>0&&b.every(e=>e[0]>=0&&e[0]<BAR[i]&&Number.isFinite(e[2]))));
 assert.deepEqual(bar(i,BARS[i]),bar(i,0),'exact loop '+TRACKS[i].name);
 assert.ok(new Set(events.map(x=>JSON.stringify(x))).size>40,'meaningful arrangement');
}
for(const [id,theme] of [[0,0],[2,1]]) for(let n=0;n<64;n++)assert.deepEqual(bar(id,n),legacy.bar(theme,n));
let prev=-1;
for(let i=0;i<100;i++){const bag=shuffledIds(TRACKS.length,prev);assert.equal(new Set(bag).size,TRACKS.length);assert.notEqual(bag[0],prev);prev=bag.at(-1);}
const digest=createHash('sha256').update(Array.from({length:64},(_,i)=>bar(0,i).map(e=>[i,...e.slice(0,5)].join('|')).join('\n')).join('\n')).digest('hex');
assert.equal(digest,'3c372db35b09dc18f29b1202ca9f8334220b6494cefa8b1faf57aba76115d354');
console.log('Seven scores, 100 shuffle bags, exact Good and prior Ashen Procession preserved; all tracks loop.');
