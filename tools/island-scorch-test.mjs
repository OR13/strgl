import assert from 'node:assert/strict';
import { islandScorch, View, FIXED_CAP } from '../src/view.js';
import { W,H,ISLE,onIsland,riverDist,standEdge,distToLane } from '../src/map.js';
import { Sim } from '../src/sim.js';
for(const seed of [1,7,12]){
  let burn=0,clear=0;
  for(let z=0;z<H;z+=.5)for(let x=0;x<W;x+=.5){
    const a=islandScorch(x,z,seed);
    assert(a>=0&&a<=1);
    if(a>.5)burn++;
    if(a===0&&onIsland(x,z))clear++;
    if(a>0)assert(onIsland(x,z)&&riverDist(x,z)>=.22);
  }
  assert(burn>100&&clear>burn,'distinct, irregular frontier leaves both natural biomes intact');
  const sim=new Sim({seed}),n={box:0,cone:0,pyr:0,drum:0,blob:0,glow:0,flat:0};
  const p={at(){return p},span(){return p},bend(){return p},flat(){return p},box(){n.box++;return p},glow(){n.glow++;return p},put(k){n[k]++;return p}};
  const v={sim,fpen:p,fixed:{}};
  View.prototype.plant.call(v);
  assert(v.islandEmbers.length>=3&&v.islandEmbers.length<=9);
  for(const [x,z] of v.islandEmbers){
    assert(Math.hypot(x-ISLE.x,z-ISLE.y)>=ISLE.len,'no fire on duel floor');
    assert(standEdge(x,z)>=0&&distToLane(x,z)>=1,'no fire in stands or on road');
  }
  assert(n.box<FIXED_CAP*.9);
  for(const k of ['cone','pyr','drum','blob'])assert(n[k]<(FIXED_CAP>>1)*.9);
  console.log('seed',seed,'burn/clear samples',burn,clear,'permanent ember pockets',v.islandEmbers.length,'box instances',n.box);
}
