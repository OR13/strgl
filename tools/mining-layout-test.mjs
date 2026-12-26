import assert from 'node:assert/strict';
import { BUILDINGS } from '../src/data.js';
import { Sim } from '../src/sim.js';
import { W, H, idx, CAMPS, BRIDGES, bridgeOpen, courtCells, OPEN, WATER, ROCK } from '../src/map.js';

let maxDifference = 0, maxRawDifference=0, shortest = Infinity, longest = 0;
const cumulative=[0,0];
for (let seed = 1; seed <= 150; seed++) {
  const g=new Sim({seed,wildlife:false,startingHeroes:false});const {layout,cells,lane}=g.map;
  if(seed===1)assert.deepEqual(new Sim({seed,wildlife:false,startingHeroes:false}).layout,layout);
  const blocked = cells.slice();
  const used=new Set();const reserve = ([x,y], w, h, expected=OPEN) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c=idx(x+i,y+j);assert(!used.has(c));used.add(c);assert.equal(blocked[c],expected);
      blocked[c] = 1;
    }
  };
  const civic = new Set([...layout.court.flatMap(c => [...courtCells(c)]), ...layout.groves, ...layout.streets]);
  for (const side of [0,1]) {
    for (const [type, plots] of Object.entries(layout.plots[side])) {
      for (const p of plots) reserve(p, BUILDINGS[type].w, BUILDINGS[type].h,['dock','shipyard'].includes(type)?WATER:OPEN);
    }
    reserve(layout.mine[side],2,2);
    for (const sites of [layout.gemMine,layout.stoneMine]) {
      const [x,y] = sites[side];
      reserve([x,y],2,2);
      for (const i of [idx(x,y),idx(x+1,y),idx(x,y+1),idx(x+1,y+1)]) {
        assert.ok(!civic.has(i) && lane[i] >= 2.1);
      }
      for (const other of [layout.mine, ...(sites === layout.stoneMine ? [layout.gemMine] : [])]) {
        assert.ok(Math.hypot(x-other[side][0],y-other[side][1]) >= 5);
      }
    }
  }
  // All future port doors are reachable once their ordered access decking has been built.
  for(const h of layout.harbor)for(const path of Object.values(h.piers))for(const c of path){assert(!used.has(c));blocked[c]=OPEN;}
  for(const S of g.sides)for(const [type,plots] of Object.entries(layout.plots[S.s]))for(let i=0;i<plots.length;i++)if(!g.buildings.some(b=>b.s===S.s&&b.type===type&&b.slot===i))g.place(S.s,type,i,true);
  const walks = [],rawWalks=[];
  for (const [side,c] of layout.court.entries()) {
    const distances = new Int16Array(W*H).fill(-1);
    // Workers now carry ores home through the actual rear gate rather than the town square.
    const queue = [idx(...layout.mineGate[side])];
    distances[queue[0]] = 0;
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n];
      for (const j of [i-W,i+W,i-1,i+1]) {
        if (Math.abs(i%W-j%W)>1 || blocked[j] !== OPEN || distances[j] !== -1) continue;
        distances[j] = distances[i]+1;
        queue.push(j);
      }
    }
    for (const [x,y] of [...CAMPS.map(c => [c.x,c.y]), ...BRIDGES.filter((_,k)=>bridgeOpen(k))]) assert.ok(distances[idx(Math.floor(x),Math.floor(y))]>=0);
    for (const [type,plots] of Object.entries(layout.plots[side])) for (const [x,y] of plots) {
      const {w,h,door=[w/2,h+.5]} = BUILDINGS[type];
      assert.ok(distances[idx(Math.floor(x+door[0]),Math.floor(y+door[1]))]>=0, `seed ${seed} side ${side} ${type} door`);
    }
    rawWalks.push([layout.gemMine,layout.stoneMine,layout.mine].map(sites => {
      const [x,y] = sites[side];
      const d = Math.min(...[[0,2],[1,2]]
        .map(([dx,dy]) => distances[idx(x+dx,y+dy)]).filter(v => v >= 0));
      assert.ok(Number.isFinite(d));
      return d;
    }));
    // Fairness is measured with the actual simulation field (diagonal costs, corner clearance and the
    // true rear gate), not the four-neighbour connectivity proof above.
    const field=g.fieldTo(g.rearGate(g.sides[side]));
    walks.push([layout.gemMine,layout.stoneMine,layout.mine].map(sites=>{
      const [x,y]=sites[side], d=Math.min(field[idx(x,y+2)],field[idx(x+1,y+2)])/10;
      assert(d<1e8);return d;
    }));
  }
  for (let k=0;k<3;k++) {
    maxRawDifference=Math.max(maxRawDifference,Math.abs(rawWalks[0][k]-rawWalks[1][k]));
    const a=walks[0][k], b=walks[1][k];
    cumulative[0]+=a;cumulative[1]+=b;
    maxDifference=Math.max(maxDifference,Math.abs(a-b));
    shortest=Math.min(shortest,a,b);
    longest=Math.max(longest,a,b);
  }
  assert.ok(layout.mountains.length>6);
  for (const peak of layout.mountains) {
    const i=idx(Math.floor(peak.x),Math.floor(peak.y));
    assert.equal(blocked[i],ROCK);
    assert.ok(peak.height>0 && peak.scale>0);
  }

}
// Natural asymmetric top/side mountain faces allow locally different haul lengths.
// Ensure no faction is consistently favoured across the seed ensemble.
assert.ok(maxDifference <= 15,`actual weighted haul difference ${maxDifference}`);
assert.ok(shortest >= 20 && longest < 65);
assert.ok(Math.abs(cumulative[0]-cumulative[1])/Math.min(...cumulative)<.05);
console.log({ seeds:150, shortest, longest, maxDifference, maxRawDifference, meanHaul:cumulative.map(v=>v/450) });
