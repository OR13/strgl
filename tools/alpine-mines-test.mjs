import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {idx, W, H, MID, REAR, TY, ALPINE_SOURCE, alpineWaterLevel, bankHalf, riverDist, riverX, WATER} from '../src/map.js';
let min=Infinity,max=0;
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}), R=g.region();
 for(const S of g.sides){
   const locations=[S.mine,S.gemMine,S.stoneMine];
   const f=g.fieldTo(S.keep),rear=m=>S.s?W-m.x-m.w:m.x;
   for(const m of locations){
     const front=idx(m.x,m.y+2);
     assert.ok(m.y<TY && g.open(m.x,m.y+2) && R[front]===g.mainRegion && f[front]<1e9, 'mine mouth seed '+seed);
     assert.ok(g.map.terrain.mountain(m.x+1,m.y+1)<.01, 'flat mine footprint');
     for(const n of locations)if(n!==m)assert.ok(Math.hypot(m.x-n.x,m.y-n.y)>=7.5);
   }
   assert.ok(rear(S.mine)>=REAR+6 && rear(S.gemMine)<=10 && rear(S.stoneMine)>=11 && rear(S.stoneMine)<=REAR+4);
   assert.ok(g.map.terrain.flank(S.gemMine.x+1,S.gemMine.y+1)>.5,'gem mine cuts side range');
   const dist=f[idx(S.mine.x,S.mine.y+2)]; assert.ok(dist>=150&&dist<=450,'rear gold haul');min=Math.min(min,dist);max=Math.max(max,dist);
 }
 assert.ok(bankHalf(8)>2*bankHalf(17),'a wide alpine tarn');
 assert.ok(alpineWaterLevel(8)>2 && alpineWaterLevel(17)===0,'the source slopes down into the river');
 assert.ok(riverDist(riverX(0),0)>0 && riverDist(riverX(8),8)<0 && riverDist(riverX(16),16)<0,'closed northern edge; open outlet');
 for(let y=2;y<16;y++)assert.equal(g.map.cells[idx(Math.floor(riverX(y+.5)),y)],WATER,'continuous lake/river channel');
}
console.log('60 seeded valleys: all six rear mine mouths reachable; gold haul '+min+'–'+max+' decicells; continuous elevated alpine source.');
