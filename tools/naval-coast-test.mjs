import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,idx,WATER,OPEN,ROCK,BRIDGES,bridgeOpen,ruinZone,HARBOR_PLOTS} from '../src/map.js';
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),M=g.map,r=g.region();assert.deepEqual(M.openLanes,[0,1]);assert.equal(bridgeOpen(3),false);
 assert.ok(M.ruin.some(v=>v===1));
 for(let i=0;i<W*H;i++)if(M.ruin[i]===1){assert.equal(M.cells[i],WATER);assert.equal(M.bridge[i],0);}
 for(let side=0;side<2;side++){
  const h=g.layout.harbor[side],ts=g.layout.plots[side].tower,seen=new Set();
  assert.equal(M.cells[idx(...h.berth)],WATER);assert.ok(M.terrain.sea(h.berth[0]+.5,h.berth[1]+.5));
  for(const [t,[w,d]] of Object.entries(HARBOR_PLOTS)){const [x,y]=h[t];for(let dx=0;dx<w;dx++)for(let dy=0;dy<d;dy++){const i=idx(x+dx,y+dy);assert.equal(M.cells[i],OPEN);assert.equal(r[i],g.mainRegion);assert.ok(!seen.has(i));seen.add(i);}}
  assert.ok(h.track.length>3);for(let j=0;j<h.track.length;j++){const i=h.track[j];assert.equal(M.cells[i],OPEN);assert.equal(r[i],g.mainRegion);if(j){const d=Math.abs(i-h.track[j-1]);assert.ok(d===1||d===W);}}
  for(const k of [2,5]){const [x,y]=ts[k],d=M.terrain.shoreY(x+.5)-y-.5;assert.ok(d>=.9&&d<=3.6);assert.equal(r[idx(x,y)],g.mainRegion);assert.ok(!seen.has(idx(x,y)));}
 }
}
for(let seed=1;seed<=3;seed++){const g=new Sim({seed});for(let i=0;i<20*120;i++){g.step();for(const u of g.units)if(u.state==='march')assert.notEqual(u.lane,2);g.events.length=0;}}
console.log('60 seeds: permanently broken low crossing, 2 reachable coastal ports, 4 sea-facing tower plots and connected winding paths. Three natural matches launch on open lanes only.');
