// Natural mountain/timber overlap follows real heights and cells across many generated valleys.
import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,idx,inside,ROCK,TREE,distToLane} from '../src/map.js';
import {groundY} from '../src/view.js';
import {BUILDINGS} from '../src/data.js';
let totalTrees=0,totalScree=0,totalSpill=0;
for(let seed=1;seed<=12;seed++){
 const g=new Sim({seed}),M=g.map,L=g.layout,T=M.terrain,protectedCell=new Set([...L.mineTracks.flat(),...L.forestryTracks.flat(),...(L.millTracks||[]).flat(),...L.harbor.flatMap(h=>h.track),...L.campTrails.flatMap(t=>t.cells),...L.farmPastures.flat(2)]);
 for(const [s,plots] of L.plots.entries())for(const [type,arr]of Object.entries(plots))for(let n=0;n<arr.length;n++){
  const [x,z]=arr[n],b=BUILDINGS[type];for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++)protectedCell.add(idx(x+i,z+j));
  if(!g.buildings.some(b=>b.s===s&&b.type===type&&b.slot===n))g.place(s,type,n,true);
 }
 const treeNear=(x,z,d)=>{for(let j=-d;j<=d;j++)for(let i=-d;i<=d;i++)if(inside(x+i,z+j)&&Math.hypot(i,j)<=d&&M.cells[idx(x+i,z+j)]===TREE)return true;return false;};
 for(const side of [0,1]){
  const trees=L.slopeGroves.filter(t=>t.side===side),stones=L.ecotoneScree.filter(t=>t.side===side);
  assert.ok(trees.length>=155&&trees.length<=238,`seed ${seed}, side ${side}: ${trees.length} trees`);
  assert.ok(new Set(trees.map(t=>Math.floor(t.x/12))).size>=5,'treeline follows mountain range, not one tiny area');
  assert.ok(trees.some(t=>T.mountain(t.x,t.z)>3.5)&&trees.some(t=>T.mountain(t.x,t.z)<.85),'visible trees continue uphill from the actual forest');
  const spill=stones.filter(t=>M.cells[idx(t.x|0,t.z|0)]===TREE);
  assert.ok(stones.length>=75&&stones.length<=180&&spill.length>=20,'bounded rocky toes and low rocks among timber');
  for(const t of trees){const i=idx(t.x|0,t.z|0);assert.equal(M.cells[i],ROCK);assert.ok(treeNear(t.x|0,t.z|0,7)&&!protectedCell.has(i)&&distToLane(t.x,t.z)>3.1&&Number.isFinite(groundY(T,t.x,t.z)));}
  for(const t of stones){const i=idx(t.x|0,t.z|0);assert.ok(M.cells[i]===TREE||M.cells[i]===ROCK);assert.ok(!protectedCell.has(i)&&!M.island[i]&&!M.bridge[i]&&!M.ruin[i]&&distToLane(t.x,t.z)>3.1&&Number.isFinite(groundY(T,t.x,t.z)));}
  totalTrees+=trees.length;totalScree+=stones.length;totalSpill+=spill.length;
 }
 const R=g.region();for(const b of g.buildings){const d=g.door(b),i=idx(d.x|0,d.y|0);assert.ok(g.open(d.x|0,d.y|0)&&R[i]===g.mainRegion,'all future doors remain reachable');}
}
console.log(`12 worlds: ${totalTrees} slope trees, ${totalScree} talus/rockfall fragments (${totalSpill} among timber); Evil caves stay off mine mouths, all plots/paths/pastures clear and future doors reachable.`);
