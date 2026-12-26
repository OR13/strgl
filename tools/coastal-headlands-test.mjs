import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {groundY} from '../src/view.js';
import {W,H,idx,ROCK,WATER} from '../src/map.js';
let stacks=0,rockCells=0;
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),T=g.map.terrain,N=g.naval;
 assert.equal(T.seaStacks.length,8);
 for(const S of T.seaStacks){
   assert.ok(groundY(T,S.x,S.z)>.45,'rock genuinely above water');
   assert.ok(!T.sea(S.x,S.z)&&!N.pass(S.x,S.z),'no ship sails through emerged rock');
   const x=S.x|0,y=S.z|0;if(y<H&&T.rockSea(x+.5,y+.5))assert.equal(g.map.cells[idx(x,y)],ROCK,'rock mapped to solid terrain');
   stacks++;
 }
 for(let y=H-14;y<H;y++)for(let x=0;x<W;x++)if(T.rockSea(x+.5,y+.5)){
   assert.equal(g.map.cells[idx(x,y)],ROCK);assert.ok(!N.pass(x+.5,y+.5));rockCells++;
 }
 for(const b of N.berths)assert.ok(b.length>0,'harbor still opens to ocean');
 for(let x=20;x<W-20;x++)assert.ok(N.pass(x+.5,N.height-1.5),'main ocean remains open');
 assert.ok(T.shoreY(.5)-T.shoreY(14)>1.6&&T.shoreY(W-.5)-T.shoreY(W-14)>1.6,'rounded headlands beyond central beach');
 assert.ok(g.map.terrain.flank(.65,T.shoreY(.65)-.8)>.6,'mountain slopes meet ocean');
 for(const edge of [1.5,3.5,5.5])for(const x of [edge,W-edge]){
   const z=T.shoreY(x);
   assert.ok(T.rockCapeStrength(x,z-.75)>.85&&T.rockCapeStrength(x,z+.75)>.85,'bare rock continues through wet waterline');
   const y=Math.floor(z-.75);if(y<H&& !T.sea(x,y+.5))assert.equal(g.map.cells[idx(x|0,y)],ROCK,'no grass/sand or trees in exposed cape');
 }
 assert.equal(T.rockCapeStrength(25,T.shoreY(25)-.75),0,'good central beach unaffected');
 assert.equal(T.rockCapeStrength(W-25,T.shoreY(W-25)-.75),0,'evil central swamp unaffected');
}
console.log('60 coasts: '+stacks+' terrain sea stacks; '+rockCells+' actual blocked rocky cells. Both harbors and the shipping channel remain navigable.');
