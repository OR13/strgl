import assert from 'node:assert/strict';
import { BUILDINGS } from '../src/data.js';
import { makeMap, W, H, idx, CAMPS, BRIDGES, courtCells, TREE, OPEN, ROCK } from '../src/map.js';

let maxDifference = 0, shortest = Infinity, longest = 0;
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
    const queue = [idx(c.face + (side ? -2 : 1),Math.floor(c.axis))];
    distances[queue[0]] = 0;
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n];
      for (const j of [i-W,i+W,i-1,i+1]) {
        if (Math.abs(i%W-j%W)>1 || blocked[j] !== OPEN || distances[j] !== -1) continue;
        distances[j] = distances[i]+1;
        queue.push(j);
      }
    }
    for (const [x,y] of [...CAMPS.map(c => [c.x,c.y]), ...BRIDGES]) assert.ok(distances[idx(Math.floor(x),Math.floor(y))]>=0);
    for (const [type,plots] of Object.entries(layout.plots[side])) for (const [x,y] of plots) {
      const {w,h} = BUILDINGS[type];
      assert.ok(distances[idx(x+(w>>1),y+h)]>=0);
    }
    walks.push([layout.gemMine,layout.stoneMine,layout.mine].map(sites => {
      const [x,y] = sites[side];
      const d = Math.min(...[[0,-1],[1,-1],[2,0],[2,1],[0,2],[1,2],[-1,0],[-1,1]]
        .map(([dx,dy]) => distances[idx(x+dx,y+dy)]).filter(v => v >= 0));
      assert.ok(Number.isFinite(d));
      return d;
    }));
  }
  for (let k=0;k<2;k++) {
    const a=walks[0][k], b=walks[1][k];
    maxDifference=Math.max(maxDifference,Math.abs(a-b));
    shortest=Math.min(shortest,a,b);
    longest=Math.max(longest,a,b);
  }
  assert.equal(layout.mountains.length,6);
  for (const peak of layout.mountains) {
    const i=idx(Math.floor(peak.x),Math.floor(peak.y));
    assert.equal(blocked[i],ROCK);
    for (const d of [-W,W,1,-1]) if (i+d>=0 && i+d<W*H && !layout.mountains.some(p => idx(Math.floor(p.x),Math.floor(p.y)) === i+d)) assert.equal(cells[i+d],TREE);
  }
  if (seed===1) assert.deepEqual(makeMap(seed).layout,layout);
}
assert.ok(maxDifference <= 4);
console.log({ seeds:150, shortest, longest, maxDifference });
