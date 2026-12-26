import assert from 'node:assert/strict';
import { Sim } from '../src/sim.js';
import { CoastalWildlife } from '../src/coastal-wildlife.js';
import { drawCoastalWildlife } from '../src/coastal-view.js';
import { Pen } from '../src/models.js';
import { groundY } from '../src/view.js';
import { W,H,MID,WATER,OPEN,idx } from '../src/map.js';
const kinds=['box','crystal','pyr','cone','drum','blob','glow','flat'];
function draw(g,c,t){
 const parts=[],p=new Pen(Object.fromEntries(kinds.map(k=>[k,{add(m,c){parts.push({k,m:m.toArray(),c:c.toArray()});}}])));
 drawCoastalWildlife(p,c,.5,.016,t,(x,z)=>groundY(g.map.terrain,x,z));
 assert.ok(parts.length>=150&&parts.length<430,'mobile art budget '+parts.length);
 assert.ok(parts.every(o=>o.m.every(Number.isFinite)&&o.c.every(Number.isFinite)));
 assert.ok(parts.every(o=>o.m[12]>0&&o.m[12]<W&&o.m[14]>H-25&&o.m[14]<H));
 return parts;
}
for(const seed of [0,1,3,7,19,23,73,777]){
 const g=new Sim({seed}), twin=new Sim({seed}),c=g.wild.coastal,d=twin.wild.coastal;
 assert.equal(c.list.filter(a=>a.kind==='snake').length,5);
 assert.equal(c.list.filter(a=>a.kind==='turtle').length,4);
 assert.deepEqual(c.list,d.list);
 const ids=c.list.map(a=>a.id),modes=new Map(ids.map(id=>[id,new Set()])),landings=new Map(ids.map(id=>[id,0]));
 const before=g.sides.map(s=>[s.gold,s.wood,s.grain,s.gems,s.kills]),cells=g.map.cells.slice();
 for(let n=0;n<4000;n++){
   c.step(.05);d.step(.05);
   for(const a of c.list){
    assert.ok(c.pass(a,a.x|0,a.y|0));assert.equal(a.kind==='snake',a.x>MID);
    assert.ok([OPEN,WATER].includes(g.map.cells[idx(a.x|0,a.y|0)]));
    assert.ok(!g.map.bridge[idx(a.x|0,a.y|0)]&&!g.block[idx(a.x|0,a.y|0)]);
    assert.ok(Math.hypot(a.x-a.px,a.y-a.py)<=1.05*.05+1e-8,'no teleport');
    modes.get(a.id).add(a.state);
    if(a.state==='bask'||a.state==='hide')assert.ok(!a.wet,'resting animal must be ashore');
    if(!a.wet&&c.wet(a.px,a.py))landings.set(a.id,landings.get(a.id)+1);
   }
 }
 assert.deepEqual(c.list.map(a=>a.id),ids);assert.deepEqual(c.list,d.list);assert.deepEqual(g.map.cells,cells);
 assert.deepEqual(g.sides.map(s=>[s.gold,s.wood,s.grain,s.gems,s.kills]),before);
 assert.equal(g.rand(),twin.rand(),'coastal animals must not consume battle RNG');
 for(const a of c.list){
  const s=modes.get(a.id);assert.ok(s.has('swim')&&s.has('crawl')&&s.has(a.kind==='snake'?'hide':'bask'),seed+' '+a.kind+' '+[...s]);
  assert.ok(landings.get(a.id)>0);
 }
 assert.deepEqual(draw(g,c,6),draw(twin,d,6));
}
console.log('8 seeds, 72 persistent reptiles: actual cell-safe coastal paths, repeated swims/landings, hide/bask, deterministic finite Pen matrices, no resource/combat RNG side effects');
