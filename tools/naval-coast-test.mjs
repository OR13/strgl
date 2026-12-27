import assert from 'node:assert/strict';
import {Sim,PIER} from '../src/sim.js';
import {trackRibbonWeight} from '../src/view.js';
import {W,H,idx,WATER,OPEN,ROCK,BRIDGES,bridgeOpen,ruinZone,HARBOR_PLOTS} from '../src/map.js';
for(let seed=1;seed<=60;seed++){
 const g=new Sim({seed}),M=g.map,r=g.region();assert.deepEqual(M.openLanes,[0,1]);assert.equal(bridgeOpen(3),false);
 assert.ok(M.ruin.some(v=>v===1));
 for(let i=0;i<W*H;i++)if(M.ruin[i]===1){assert.equal(M.cells[i],WATER);assert.equal(M.bridge[i],0);}
 for(let side=0;side<2;side++){
  const h=g.layout.harbor[side],ts=g.layout.plots[side].tower,seen=new Set();
  assert.equal(M.cells[idx(...h.berth)],WATER);assert.ok(M.terrain.sea(h.berth[0]+.5,h.berth[1]+.5));
  for(const [t,[w,d]] of Object.entries(HARBOR_PLOTS)){const [x,y]=h[t];for(let dx=0;dx<w;dx++)for(let dy=0;dy<d;dy++){const i=idx(x+dx,y+dy);if(t==='navy'){assert.equal(M.cells[i],OPEN);assert.equal(r[i],g.mainRegion);}else{assert.equal(M.cells[i],WATER);assert(M.terrain.sea((i%W)+.5,(i/W|0)+.5));assert(!g.naval.nav[i]);}assert.ok(!seen.has(i));seen.add(i);}}
  for(const type of ['dock','shipyard']){const path=h.piers[type],channel=h.channels[type];assert(path.length>1&&channel.length>=2);assert.equal(M.cells[path[0]],OPEN);for(let j=1;j<path.length;j++)assert.equal(path[j]-path[j-1],W);for(const c of path.filter(i=>M.cells[i]===WATER))assert(!g.open(c%W,c/W|0));for(const c of channel)assert(!g.naval.pass(c%W+.5,(c/W|0)+.5,side));}
  const door=g.door({type:'navy',x:h.navy[0],y:h.navy[1],w:2,h:2}),deck=new Set(h.boardwalk);
  assert.ok(deck.has(idx(door.x|0,door.y|0))&&deck.has(h.piers.dock[0])&&deck.has(h.piers.shipyard[0])&&deck.has(h.track[0]));
  assert.equal(deck.size,h.boardwalk.length);let connected=new Set();
  for(const c of h.boardwalk){assert.equal(M.cells[c],OPEN);assert.equal(r[c],g.mainRegion);assert.ok(!seen.has(c));assert.ok(!connected.size||[c-1,c+1,c-W,c+W].some(n=>connected.has(n)));connected.add(c);assert.equal(g.boardwalkBuilt[c],0);}
  assert.ok(h.track.length>3);for(let j=0;j<h.track.length;j++){const i=h.track[j];assert.equal(M.cells[i],OPEN);assert.equal(r[i],g.mainRegion);if(j){const d=Math.abs(i-h.track[j-1]);assert.ok(d===1||d===W);}}
  // The dirt ribbon follows real track cells: connected seams retain full
  // coverage at the crossing, soft shoulders agree just across the boundary,
  // and an unconnected edge paints neither the next cell nor a square pad.
  const track=new Set(h.track);
  for(const i of track){const x=i%W,z=i/W|0;
   for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const nx=x+dx,nz=z+dz,connect=nx>=0&&nx<W&&nz>=0&&nz<H&&track.has(idx(nx,nz));
    const bx=x+.5+dx*.5,bz=z+.5+dz*.5;
    for(const grain of [-.025,0,.025])for(const t of [-.42,-.24,0,.24,.42]){
     const px=bx-dz*t,pz=bz+dx*t,epsilon=.0001;
     const inside=trackRibbonWeight(track,px-dx*epsilon,pz-dz*epsilon,grain);
     const outside=trackRibbonWeight(track,px+dx*epsilon,pz+dz*epsilon,grain);
     if(connect){assert.ok(Math.abs(inside-outside)<.0025,'seam continuity');if(t===0)assert.equal(inside,1,'continuous dirt centerline');}
     else {assert.equal(inside,0,'no cut-off shoulder at unrelated edge');assert.equal(outside,0,'no dirt outside track');}
    }
   }
  }
  const coast=ts.map(([x,y],k)=>({x,y,k,d:M.terrain.shoreY(x+.5)-y-.5})).filter(v=>v.d<=3.6);assert.equal(coast.length,1,`one coast post seed ${seed} side ${side}`);const {x,y,k,d}=coast[0];assert.equal(k,2);assert.ok(d>=.9);assert.equal(r[idx(x,y)],g.mainRegion);assert.ok(!seen.has(idx(x,y)));const [sx,sy]=h.shipyard;assert.ok(Math.hypot(x+.5-sx-1.5,y+.5-sy-1)<=12,`coastal tower near shipyard seed ${seed} side ${side}`);
 }
}
for(let seed=1;seed<=3;seed++){const g=new Sim({seed});for(let i=0;i<20*120;i++){g.step();for(const u of g.units)if(u.state==='march')assert.notEqual(u.lane,2);g.events.length=0;}}
console.log('60 seeds: permanently broken low crossing, 2 offshore port reservations with dry landfalls, 2 sea-facing tower plots (one per shipyard) and connected winding paths. Three natural matches launch on open lanes only.');

// Natural deck work before academy completion, not pre-painted timber. Initial explicit setup can supply
// its dry deck for pure fixture use; ordinary paid construction must walk the land, pay every segment and wait.
for(const seed of [1,4,7]){
 const g=new Sim({seed,human:0,wildlife:false});g.waveAt=1e9;for(const S of g.sides){S.think=1e9;S.gold=S.wood=S.stone=S.gems=1000;}
 for(const s of [0,1]){
  const S=g.sides[s],h=g.layout.harbor[s],b=g.build(s,'navy');assert.ok(b&&!b.done);
  const u=g.units.find(a=>a.s===s&&a.type==='worker'),old=S.wood;
  u.state='build';u.site=b;u.carry=0;u.timer=0;
  let n=0;for(let i=0;i<20*160&&!b.done;i++){g.time+=.05;g.stepWorker(u,.05);for(const e of g.events)if(e.type==='boardwalk'&&e.s===s)n++;g.events.length=0;if(!b.done)assert.ok(g.open(u.x|0,u.y|0));}
  assert.ok(b.done,'academy must finish after timber access');assert.ok(h.boardwalk.every(c=>g.boardwalkBuilt[c]));
  assert.equal(n,h.boardwalk.length);assert.equal(old-S.wood,n*PIER.boardWood,'paid every dry boardwalk segment');
 }
}
console.log('Six real academy builds: actual builders walked dry access, laid all paid timber, completed only after connection.');
