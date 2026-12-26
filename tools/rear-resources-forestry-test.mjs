import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {idx,W,TY,OPEN,PLOTS,bridgeOpen,ruinZone} from '../src/map.js';
import {BUILDINGS} from '../src/data.js';
let tracks=0,forestry=0;
for(let seed=1;seed<=60;seed++){
  const g=new Sim({seed}),M=g.map,footprint=new Set();
  assert.ok(g.layout.evilGraph,'graph settlement kept');
  for(const [s,plots] of g.layout.plots.entries())for(const [t,arr] of Object.entries(plots))for(let slot=0;slot<arr.length;slot++){
    const [x,y]=arr[slot],b=BUILDINGS[t];
    for(let dy=0;dy<b.h;dy++)for(let dx=0;dx<b.w;dx++){const i=idx(x+dx,y+dy);assert.ok(!footprint.has(i),'overlap '+seed+' '+t);footprint.add(i);}
    if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===slot))g.place(s,t,slot,true);
  }
  const R=g.region(),reachable=i=>g.open(i%W,i/W|0)&&R[i]===g.mainRegion;
  for(const S of g.sides){
    const mines=[S.mine,S.gemMine,S.stoneMine],s=S.s;
    for(const m of mines){const x=m.x+1,y=m.y+1;assert.ok(y>M.terrain.ridge(x)&&M.terrain.flank(x,y)>.55,'all mouths on side range below north ridge');for(const n of mines)if(n!==m)assert.ok(Math.hypot(m.x-n.x,m.y-n.y)>=6.5&&Math.hypot(m.x-n.x,m.y-n.y)<=24,'distinct clustered mouths');}
    for(const m of mines)assert.ok(s?m.x+m.w/2>=S.keep.x+S.keep.w+20:m.x+m.w/2<=S.keep.x-20,'every shaft lies at least twenty world units behind the castle wall');
    const [gx,gy]=g.layout.mineGate[s];assert.equal(gy,Math.floor(S.court.axis));assert.equal(gx,s?S.keep.x+5:S.keep.x-3);
    assert.ok(g.layout.mineTracks[s].includes(idx(gx,gy)),'all dirt access feeds rear gate');
    for(const m of mines){
      assert.ok(reachable(idx(m.x,m.y+2)),'mine mouth');
      for(let dy=2;dy<=4;dy++)for(let dx=-1;dx<=2;dx++)assert.ok(M.cells[idx(m.x+dx,m.y+dy)]===OPEN&&reachable(idx(m.x+dx,m.y+dy)),'clear mine apron');
    }
    for(const i of g.layout.mineTracks[s]){assert.ok(reachable(i)&&!footprint.has(i),'clear unobstructed mining corridor');assert.ok(s?i%W>=S.keep.x+S.keep.w+1:i%W<=S.keep.x-2,'mining corridors preserve both town frontages');tracks++;}
    assert.equal(PLOTS.forestry.length,1);
    const [x,y]=g.layout.plots[s].forestry[0];assert.ok(reachable(idx(x+1,y+2)),'forest workshop door');
    forestry++;
  }
  for(const c of g.camps)assert.ok(reachable(idx(c.x|0,c.y|0)),'camp reachable '+seed);
  assert.equal(g.camps.filter(c=>c.southern).length,4);
  assert.ok(g.camps.filter(c=>c.southern).every(c=>!ruinZone(c.x,c.y)),'camps outside ruin water');
  assert.equal(bridgeOpen(3),false);
  assert.ok(!M.bridge.some((v,i)=>v&&M.ruin[i]),'ruin never reopened');
}
console.log('60 maps: '+tracks+' mining track cells, 120 forestry sites and 240 southern camps reachable. All 2x2 apertures, future building footprints and remaining crossings valid.');
