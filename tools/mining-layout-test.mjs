import assert from 'node:assert/strict';
import { BUILDINGS } from '../src/data.js';
import { makeMap, W, H, idx, CAMPS, BRIDGES, bridgeOpen, courtCells, OPEN, ROCK } from '../src/map.js';

let maxDifference = 0, shortest = Infinity, longest = 0;
const cumulative=[0,0];
for (let seed = 1; seed <= 150; seed++) {
  const { layout, cells, lane } = makeMap(seed);
  const blocked = cells.slice();
  const reserve = ([x,y], w, h) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      assert.equal(blocked[idx(x+i,y+j)], OPEN);
      blocked[idx(x+i,y+j)] = 1;
    }
  };
  const civic = new Set([...layout.court.flatMap(c => [...courtCells(c)]), ...layout.groves, ...layout.streets]);
  for (const side of [0,1]) {
    for (const [type, plots] of Object.entries(layout.plots[side])) {
      for (const p of plots) reserve(p, BUILDINGS[type].w, BUILDINGS[type].h);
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
  const walks = [];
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
    walks.push([layout.gemMine,layout.stoneMine,layout.mine].map(sites => {
      const [x,y] = sites[side];
      const d = Math.min(...[[0,2],[1,2]]
        .map(([dx,dy]) => distances[idx(x+dx,y+dy)]).filter(v => v >= 0));
      assert.ok(Number.isFinite(d));
      return d;
    }));
  }
  for (let k=0;k<3;k++) {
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
  if (seed===1) assert.deepEqual(makeMap(seed).layout,layout);
}
// Natural asymmetric top/side mountain faces allow locally different haul lengths.
// Ensure no faction is consistently favoured across the seed ensemble.
assert.ok(maxDifference <= 15);
assert.ok(shortest >= 20 && longest < 65);
assert.ok(Math.abs(cumulative[0]-cumulative[1])/Math.min(...cumulative)<.05);
console.log({ seeds:150, shortest, longest, maxDifference, meanHaul:cumulative.map(v=>v/450) });
