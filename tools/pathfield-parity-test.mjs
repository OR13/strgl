// Independent legacy Dijkstra oracle. New adjacency acceleration may reuse a
// mask, but cannot change a distance, a diagonal, a blocked source, a paid
// crossing, a worn route or a topology invalidation.
import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,OPEN,ROCK,WATER,idx,rng} from '../src/map.js';
const N=W*H,dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
function reference(g,seeds,worn){
 const f=new Int32Array(N).fill(1e9),buckets=[[]],T=g.tread;
 for(const i of seeds){f[i]=0;buckets[0].push(i);}
 for(let d=0;d<buckets.length;d++){const b=buckets[d];if(!b)continue;
  for(const i of b){if(f[i]!==d)continue;const x=i%W,y=i/W|0;
   for(let k=0;k<8;k++){const [dx,dy]=dirs[k],nx=x+dx,ny=y+dy;
    if(!g.open(nx,ny)||(k>3&&!(g.open(x+dx,y)&&g.open(x,y+dy))))continue;
    const j=idx(nx,ny),nd=d+(k>3?14:10)-(worn?T[j]*(k>3?1.5:1)|0:0);
    if(nd<f[j]){f[j]=nd;(buckets[nd]||=[]).push(j);}
   }
  }
 }
 return f;
}
let checked=0;
for(const seed of [1,7,19,47,73,99]){
 const g=new Sim({seed,wildlife:false,startingHeroes:false,startingTowers:false}),r=rng(seed+42);g.time=200;
 for(const S of g.sides){S.gold=S.wood=S.stone=10000;g.place(S.s,'barracks',0,true);g.place(S.s,'tavern',0,true);}
 for(let i=0;i<N;i++)g.tread[i]=Math.floor(r()*3);g.wfields.clear();
 const seeds=[[0],[W-1],[N-W],[N-1]];
 for(const b of g.buildings)seeds.push([idx(b.x,b.y),idx(b.x+b.w-1,b.y+b.h-1)]);
 for(let n=0;n<40;n++)seeds.push([Math.floor(r()*N)]);
 function check(tag,l=seeds){for(let i=0;i<l.length;i++)for(const worn of [false,true]){
  const key=tag+i,f=g.field(key,l[i],worn);assert.deepEqual(f,reference(g,l[i],worn));assert.equal(g.field(key,l[i],worn),f,'field cache stays valid for unchanged inputs');checked++;
 }}
 check('initial');assert.equal(g._edges.mask.length,N);assert.equal(g._edges.version,g.version);
 for(const s of [0,1]){
  const site=g.wallSite(s);assert.ok(site);const c=site.c,a=g.field('sameWallSeed',[c]),oldEdges=g._edges;const wall=g.orderWall(s,site);assert.ok(wall);
  assert.notEqual(g.field('sameWallSeed',[c]),a,'actual wall order invalidates the existing field cache');assert.notEqual(g._edges,oldEdges);assert.equal(g._edges.version,g.version);
  assert.ok(!g.open(wall.x,wall.y));check('wall'+s,[[c],...seeds.slice(0,14)]);
  // Real demolition: paid block removed, traversable source and all distances
  // must reflect the changed topology immediately, without stale neighbors.
  g.hurt(wall,1e7,1-s);g.reap();assert.ok(g.open(wall.x,wall.y));check('breach'+s,[[c],...seeds.slice(15,22)]);
  const dock=g.place(s,'dock',0,true);assert.ok(dock);
  const water=g.layout.harbor[s].piers.dock.find(i=>g.map.cells[i]===WATER);assert.ok(water!=null&&g.pierBuilt[water]);
  assert.ok(g.open(water%W,water/W|0));check('pier'+s,[[water],...seeds.slice(22,26)]);
 }
 // Existing worn-only cache invalidation is independent of topology.
 const seedCell=seeds.find(a=>g.open(a[0]%W,a[0]/W|0));assert.ok(seedCell);
 const plain=g.field('wearProbe',seedCell),worn=g.field('wearProbe',seedCell,true),sameTopology=g._edges;
 g.tread.fill(2);g.wfields.clear();
 assert.equal(g.field('wearProbe',seedCell),plain);assert.notEqual(g.field('wearProbe',seedCell,true),worn);
 assert.deepEqual(g.field('wearProbe',seedCell,true),reference(g,seedCell,true));assert.equal(g._edges,sameTopology,'wear weights do not alter adjacency');checked++;
 // A diagonal is forbidden if either adjacent cardinal cell is closed. A
 // blocked building-source cell is still allowed to seed fields outward.
 let c=-1;for(let i=W+1;i<N-W-1;i++)if(i%W>0&&i%W<W-1&&g.map.cells[i+1]===OPEN&&!g.pierBuilt[i+1]&&g.open(i%W,i/W|0)&&g.open(i%W+1,i/W|0)&&g.open(i%W,(i/W|0)+1)&&g.open(i%W+1,(i/W|0)+1)){c=i;break;}
 // The exact reference tests all edges already; this extra local mutation
 // checks dynamic corner closure and restoration on genuine map cells.
 if(c>=0){const old=g.map.cells[c+1];g.map.cells[c+1]=ROCK;g.changed();check('corner',[[c],[c+W+1]]);g.map.cells[c+1]=old;g.changed();check('cornerRestored',[[c],[c+W+1]]);}
}
console.log(checked+' exact legacy fields across six seeds, blocked seeds, walls/breaches, completed-pier fixture topology, worn-only cache and corner closures.');
