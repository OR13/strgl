import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {makeMap,idx,OPEN,W,MID,GARDEN} from '../src/map.js';
import {BUILDINGS} from '../src/data.js';
let pitCount=0,roadCount=0;
for(let seed=1;seed<=60;seed++){
  const g=new Sim({seed}), M=g.map,G=g.layout.evilGraph;
  assert.ok(G&&G.pits.length>=2&&G.pits.length<=3,'graph generated for '+seed);
  const second=makeMap(seed).layout.evilGraph;assert.deepEqual(second,G,'seeded graph '+seed);
  assert.equal(G.gatePaths.length,3,'three civic gates');
  pitCount+=G.pits.length;roadCount+=G.planned.length;
  for(const path of [...G.edges,...G.gatePaths])for(let j=1;j<path.cells.length;j++){
    const a=path.cells[j-1],b=path.cells[j];assert.ok(Math.abs(a-b)===W||Math.abs(a-b)===1,'adjacent edge');
  }
  const footprint=new Set();
  for(let s=0;s<=1;s++)for(const [t,pts]of Object.entries(g.layout.plots[s]))for(let slot=0;slot<pts.length;slot++){
    const [x,y]=pts[slot];for(let dy=0;dy<BUILDINGS[t].h;dy++)for(let dx=0;dx<BUILDINGS[t].w;dx++){
      const i=idx(x+dx,y+dy);assert.ok(!footprint.has(i),'nonoverlapping '+t+' '+seed);footprint.add(i);
    }
    if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===slot))g.place(s,t,slot,true);
  }
  const R=g.region(),reach=i=>assert.ok(g.open(i%W,i/W|0)&&R[i]===g.mainRegion,'reachable '+seed+' :'+i);
  for(const b of g.buildings){const d=g.door(b);reach(idx(d.x|0,d.y|0));}
  for(const i of G.floorCells){assert.ok(!footprint.has(i)&&M.cells[i]===OPEN,'pit floor is open');reach(i);}
  for(const i of G.planned){assert.ok(i%W>MID&&!footprint.has(i),'planned street no other faction or footprint');reach(i);}
  for(const p of G.pits)for(const other of G.pits)if(other!==p)assert.ok(Math.hypot(p.x-other.x,p.y-other.y)>p.r+other.r+2.7,'separated pits');
}
console.log('60 seeded settlements: '+pitCount+' real gathering pits, '+roadCount+' planned roadway cells; all floors, roads and building doors reachable.');
