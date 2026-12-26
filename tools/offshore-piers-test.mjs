import assert from 'node:assert/strict';
import {Sim,PIER} from '../src/sim.js';
import {W,H,idx,WATER,OPEN} from '../src/map.js';
for(const seed of [1,7,23])for(const s of [0,1]){
 const g=new Sim({seed,human:s,wildlife:false,startingHeroes:false}),h=g.layout.harbor[s],S=g.sides[s],w=g.units.find(u=>u.s===s&&u.type==='worker');
 for(const k of ['gold','wood','grain','gems','stone'])S[k]=1500;
 const builds=[];
 for(const type of ['dock','shipyard']){
  const path=h.piers[type],channel=h.channels[type],water=path.filter(c=>g.map.cells[c]===WATER);
  assert(water.length>=1,'offshore approach includes real water');assert(channel.length>=2);
  for(const c of water){assert(!g.open(c%W,c/W|0));assert(!g.naval.nav[c]);}
  for(const c of channel)assert(!g.naval.pass(c%W+.5,(c/W|0)+.5,s),'dredging genuinely opens route');
  const b=g.build(s,type);assert(b&&!b.done);builds.push(b);
  for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++){assert.equal(g.map.cells[idx(x,y)],WATER);assert(g.map.terrain.sea(x+.5,y+.5));assert(!g.naval.nav[idx(x,y)]);}
  Object.assign(w,{state:'build',site:b,timer:0,cd:0,pierWork:null});
  const wood=S.wood;
  for(let i=0;i<3600&&!b.done;i++){
    g.time+=.05;const x=w.x,y=w.y;g.stepWorker(w,.05);
    assert(Math.hypot(w.x-x,w.y-y)<.22,'worker never teleports');
    const c=idx(w.x|0,w.y|0);assert(g.map.cells[c]!==WATER||g.pierBuilt[c],'worker never stands on unbuilt sea');
    if(b.progress>0)assert(water.every(c=>g.pierBuilt[c])&&channel.every(c=>g.dredged[c]),'construction only follows access');
  }
  assert(b.done,'paid building completed after pier and dredging');
  assert.equal(S.wood,wood-water.length*PIER.wood-channel.length*PIER.dredgeWood,'paid every pier and channel cell once');
  for(const c of water){assert(g.open(c%W,c/W|0));assert.equal(g.map.cells[c],WATER);assert(!g.naval.nav[c]);}
  for(const c of channel)assert(g.naval.pass(c%W+.5,(c/W|0)+.5,s));
  const d=g.door(b);assert(g.open(d.x|0,d.y|0));assert.equal(g.region()[idx(d.x|0,d.y|0)],g.mainRegion);
 }
 S.tech.add('n2');assert(g.naval.order(s,'fishing'));const before=g.naval.ledger[s].food;
 for(let i=0;i<4200;i++){g.time+=.05;g.naval.step(.05);for(const a of g.naval.ships)assert(g.naval.pass(a.x,a.y,a.s),'hulls stay in navigable water');}
 assert(g.naval.ledger[s].food>before,'real catch delivered from offshore port');
}
console.log('Offshore ports: three seeds, both factions: paid piecemeal pier/dredging construction, no sea walking or deck sailing, actual connected doors and real fishing delivery.');
