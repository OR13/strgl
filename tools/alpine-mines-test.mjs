import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {groundY, waterfallGeometry} from '../src/view.js';
import {idx, W, H, MID, REAR, TY, ALPINE_SOURCE, ALPINE_LEVELS, alpineWaterLevel, bankHalf, riverDist, riverX, WATER} from '../src/map.js';
const fall=waterfallGeometry(),v=fall.attributes.position,foam=fall.attributes.rapids;
assert.ok(v.count>2000&&foam.count===v.count&&fall.index.count>12000,'actual cascade sheet geometry');
let min=Infinity,max=0;
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}), R=g.region();
 for(const S of g.sides){
   const locations=[S.mine,S.gemMine,S.stoneMine];
   const f=g.fieldTo(S.keep),rear=m=>S.s?W-m.x-m.w:m.x;
   for(const m of locations){
     const front=idx(m.x,m.y+2);
     assert.ok(m.y+.5>=g.map.terrain.ridge(m.x+1)+.7 && g.open(m.x,m.y+2) && R[front]===g.mainRegion && f[front]<1e9, 'mine mouth seed '+seed);
     assert.ok(g.map.terrain.mountain(m.x+1,m.y+1)<.01, 'flat mine footprint');
     for(const n of locations)if(n!==m)assert.ok(Math.hypot(m.x-n.x,m.y-n.y)>=6.5 && Math.hypot(m.x-n.x,m.y-n.y)<=24);
   }
   assert.ok(locations.every(m=>rear(m)>=1&&rear(m)<=14));
   for(const m of locations)assert.ok(S.s?m.x+m.w/2>=S.keep.x+S.keep.w+20:m.x+m.w/2<=S.keep.x-20,'every mine at least twenty world units behind the castle wall');
   assert.ok(locations.every(m=>g.map.terrain.flank(m.x+1,m.y+1)>.55),'all three workings cut the side range');
   const dist=f[idx(S.mine.x,S.mine.y+2)]; assert.ok(dist>=150&&dist<=500,'rear gold haul');min=Math.min(min,dist);max=Math.max(max,dist);
 }
 assert.ok(bankHalf(0)>4*bankHalf(17)&&bankHalf(-30)>bankHalf(0),'a broad northwest loch');
 assert.ok(alpineWaterLevel(0)>11 && alpineWaterLevel(17)===0 && ALPINE_LEVELS.length===3,'the high source falls down three distinct cascades');
 assert.ok(riverDist(riverX(-30),-30)<0 &&riverDist(riverX(0),0)<0&& riverDist(riverX(8),8)<0 && riverDist(riverX(16),16)<0,'open northern extent and connected outlet');
 for(const z of [-30,0,8,9.4,11,12.35,15,16]){
   const x=riverX(z);assert.ok(groundY(g.map.terrain,x,z)<alpineWaterLevel(z)-.32,'water stays above gorge floor');
 }
 for(let y=2;y<16;y++)assert.equal(g.map.cells[idx(Math.floor(riverX(y+.5)),y)],WATER,'continuous lake/river channel');
}
fall.dispose();
console.log('60 seeded valleys: all six rear mine mouths reachable; gold haul '+min+'–'+max+' decicells; continuous elevated alpine source.');
