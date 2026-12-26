import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,idx,ROCK} from '../src/map.js';
import {mineButtresses,groundY,mineRelief,mineFaces,mineMineralTint} from '../src/view.js';
import {Pen,drawMine} from '../src/models.js';
const kinds=['box','crystal','pyr','cone','drum','blob','glow','flat'];
for(const seed of [1,3,7,23,73,99]){
 const g=new Sim({seed,wildlife:false}),rocks=mineButtresses(g.map);
 assert.deepEqual(rocks,mineButtresses(g.map));
 assert(rocks.length<150);
 for(const side of [0,1]){
  const protectedCells=new Set(g.layout.mineTracks[side]);
  for(const k of ['mine','gemMine','stoneMine']){
   const [x,z]=g.layout[k][side],items=rocks.filter(r=>r.mine===k&&r.s===side);
   assert(items.length>=2,'actual adjacent mountain buttress');
   assert(items.some(r=>r.z<z&&r.x>x&&r.x<x+2));
   const cx=x+1,cz=z+1,faces=mineFaces(g.map);
   assert(mineRelief(g.map,cx,cz,faces)>0.85,'actual terrain crown cut into shaft');
   assert(mineRelief(g.map,cx,cz+1.5,faces)===0,'front apron unchanged');
   assert(mineMineralTint(cx,cz,faces)>.90);
   assert(mineMineralTint(cx,cz+3,faces.filter(m=>m.x===cx&&m.z===cz))===0,'haul approach not overpainted');
   for(const c of protectedCells){const xx=c%W+.5,zz=(c/W|0)+.5;assert(mineRelief(g.map,xx,zz,faces)===0,'all actual haul corridor ground unchanged');}

   for(const r of items){const c=idx(r.x|0,r.z|0);
    assert.equal(g.map.cells[c],ROCK);assert(!protectedCells.has(c));assert(Math.abs(r.y-groundY(g.map.terrain,r.x,r.z)-mineRelief(g.map,r.x,r.z))<=r.h*.41);
   }
  }
  for(const m of [g.sides[side].mine,g.sides[side].gemMine,g.sides[side].stoneMine]){
   const a=[],batches=Object.fromEntries(kinds.map(k=>[k,{add(m,c){a.push({m:m.toArray(),k})}}]));
   drawMine(new Pen(batches),m,side,0);
   assert(a.length>=20&&a.length<=43);
   assert(a.every(({m:x})=>x.every(Number.isFinite)&&x[12]>=m.x&&x[12]<=m.x+2&&x[14]>=m.y&&x[14]<=m.y+2.001&&x[13]<1.15));
   if(m.kind==='gem')assert.equal(a.filter(o=>o.k==='crystal').length,4);
  }
 }
 console.log(seed,rocks.length,'buttresses');
}
