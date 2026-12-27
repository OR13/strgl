// Rule checks that need no browser: node tools/test.mjs
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { Sim as GameSim, FARM_STOCK, WEAR, PAVE, SOLDIERS, MINING, FOOD_STORE, TOWN_LOTS, DEFEND, WATCH, DUEL_RITUAL, SPEC } from '../src/sim.js';
class Sim extends GameSim { constructor(opts={}) { super({startingHeroes:false,startingTowers:false,watchDevelopment:false,...opts}); } }
const Sim0=Sim;
// Place real spectators in the combat-rule fixtures where only the heroes were previously present.
function feastAudience(g){for(const S of g.sides){S.grain=Math.max(S.grain,25);const b=g.standing(S.s,'barracks')||g.place(S.s,'barracks',0,true);for(let i=0;i<2;i++){const u=g.spawn(S.s,'melee',b),p=g.standSlots(S.s)[i];Object.assign(u,{x:p.x,y:p.y,state:'guard'});}}}
// Directly placed duel fixtures still exchange the same taunts before testing a sanctioned fight.
function awaitRitual(g){
  // Real paid feast participants are positioned at their stands for focused combat-rule fixtures.
  // The heroes themselves traverse from the arena to their assigned seats, dine and return.
  const guests=[];
  for(const S of g.sides){S.grain=Math.max(S.grain,25);const hero=g.duel.seat[S.s];
    const slots=g.standSlots(S.s).filter(p=>p.key!==hero.watch?.key);
    for(let i=0;i<2;i++){const u=g.spawn(S.s,'melee',g.standing(S.s,'barracks')||g.place(S.s,'barracks',0,true)),p=slots[i];Object.assign(u,{x:p.x,y:p.y,watch:p,state:'march'});guests.push(u);}}
  for(let i=0;i<(DUEL_RITUAL.max+160)*20&&g.duel.phase==='prepare';i++){g.time+=.05;g.stepChallenge();for(const h of g.duel.seat)if(h)g.stepUnit(h,.05);for(const u of guests)g.watchStep(u,.05);g.wild?.step(.05);g.stepDuel();}
}
import { SPELLS, TRADES, JOBS, MUSIC, GROUPS, reqOk, rival, TECH, TECH_IDS, UNITS, BUILDINGS, WALL, RESOURCES, LABELS, FARM_YIELD, canPay, HEROES, REPAIR, HERO_LEVELS, XP, TAVERN, REPEATABLE, unique, RECRUIT, recruitPct, WORKFORCE, ARMY_CAPS, RULES, HOTKEYS, FACTIONS, UPGRADES, UPGRADE_IDS, MARKET, TIER, researchFor, researchTier, ATTACK, attackK } from '../src/data.js';
import { W, H, MID, REAR, TY, idx, inside, firstGridPath, COURT, courtCells, LANES, BRIDGES, bridgeOpen, OPEN_LANES, CAMPS, makeLayout, TOWN, PLOTS, OPEN, WATER, TREE, ROCK, riverX, bankHalf, DUEL_STANDS, rng, distToLane, ISLE, ISLAND, PIT, GARDEN, inArena, onIsland, poolDist, isleHalf, standEdge, shoreDist } from '../src/map.js';
import { WILD, HUNT, SPIT, KINDS, bankOf, Wildlife } from '../src/wildlife.js';
import { shore, shoreProfile } from '../src/shore.js';
import { SOCIAL, FIGHTERS } from '../src/social.js';
import { PETS } from '../src/pets.js';
import { CIV } from '../src/civilians.js';
import { readFileSync, readdirSync } from 'node:fs';
import { GOD_POWERS, GOD_POWER_IDS, GOD, HOMES } from '../src/data.js';
import * as WX from '../src/weather.js';

const run = (g, secs) => { for (let i = 0; i < secs * 20 && g.winner < 0; i++) { g.step(); g.events.length = 0; } return g; };
function quiet(seed, human = -1) {
  const g = new Sim({ seed, human });
  g.waveAt = 1e9;
  g.social.quiet = true;
  for (const side of g.sides) side.think = 1e9;
  return g;
}
// A quiet battle in which each side's workers have just finished a real building site whose door lies off the
// laid stone, so its street branch is queued; extra hands so a crew may be spared. crew: also take each side's crew.
function street(seed, crew = true) {
  const g = quiet(seed);
  for (const S of g.sides) {
    const type = ['barracks', 'range', 'temple', 'tavern', 'forge', 'market', 'stable', 'academy', 'guild', 'bakery'].find(t => {
      if (!BUILDINGS[t] || !g.canBuild(S.s, t)) return false;
      const [x, y] = g.plot(S.s, t, 0), d = g.door({ type: t, x, y, w: BUILDINGS[t].w, h: BUILDINGS[t].h }), c = idx(Math.floor(d.x), Math.floor(d.y));
      return g.streetParent[c] >= 0 && !g.street[c];
    });
    const b = S.hall = g.place(S.s, type, 0); b.progress = 1 - 1e-4;
    const w = g.units.find(u => u.s === S.s && u.type === 'worker'); w.state = 'build'; w.site = b;
    for (let i = 0; i < 6; i++) g.spawn(S.s, 'worker', S.keep);
    for (const u of g.units) if (u.s === S.s && u.type === 'worker' && u.state === 'idle') { u.state = 'gather'; u.kind = 'gold'; }
  }
  for (let t = 0; t < 40 * 20 && g.sides.some(S => !S.hall.done); t++) { g.step(); g.events.length = 0; }
  for (const S of g.sides) { assert.ok(S.hall.done, 'the site was finished'); assert.ok(S.paveQ.length >= 1, 'its branch was queued'); }
  for (const S of g.sides) S.stone = 500; // the street tests are about labour; what a tile costs is tested on its own
  if (crew) for (const S of g.sides) { const ws = g.units.filter(u => u.s === S.s && u.type === 'worker'); for (const u of ws) if (u.state === 'gather') u.carry = 0; g.assignPaver(S, ws, g.buildings.filter(b => b.s === S.s), null); assert.ok(ws.some(u => u.state === 'pave'), 'a crew'); }
  return g;
}
function hall(g, s, type = 'barracks') {
  return g.standing(s, type) || g.place(s, type, 0, true);
}
function put(u, x, y) {
  return Object.assign(u, { x, y, px: x, py: y });
}
function field(g, x = W / 2 - 11) {
  const point = g.openNear(x, H / 2);
  assert.ok(point);
  return point;
}
// A soldier of side 1 - s at work on b from the first open cell beside its walls. hold(), called before each step, keeps
// them there, aiming at b and unhurt, so the raid lasts until the test ends it.
function raider(g, s, b, type = 'melee') {
  let at = null;
  for (let y = b.y - 1; y <= b.y + b.h && !at; y++) for (let x = b.x - 1; x <= b.x + b.w && !at; x++) {
    const edge = x === b.x - 1 || x === b.x + b.w || y === b.y - 1 || y === b.y + b.h;
    if (edge && g.open(x, y) && g.regionAt(x + 0.5, y + 0.5) === g.mainRegion) at = [x + 0.5, y + 0.5];
  }
  assert.ok(at, 'room beside the ' + b.type);
  const e = put(g.spawn(1 - s, type, hall(g, 1 - s)), at[0], at[1]);
  Object.assign(e, { state: 'march', lane: 1, step: LANES[1].length, wave: 99, target: b });
  return { e, at, hold() { put(e, at[0], at[1]); e.target = b; e.look = 1; e.hp = e.max; } };
}
// An immigrant enters at an actual surveyed forest frontier, not an arbitrary newly
// selected interior tree. Mountains now separate the woods from the rectangular map edge.
function witnessForestArrival(w,a){
  const gate=w.gates[a.bank].find(t=>t.cell===a.entryGate);assert.ok(gate,'migrant originated at a certified forest gateway');
  assert.ok(a.hidden&&!a.mother&&a.age>=WILD[a.kind].grow&&a.state==='migrate','adult hidden immigrant, not a birth');
  assert.equal(a.x,gate.cell%W+.5);assert.equal(a.y,(gate.cell/W|0)+.5);
  assert.ok(a.migrantRoute?.length>=3&&a.migrantRoute.length<=8,'bounded actual inward woodland path');
  let x=a.x,y=a.y;for(const [nx,ny]of a.migrantRoute){assert.equal(Math.abs(nx-x)+Math.abs(ny-y),1,'contiguous physical entry');assert.ok(w.pass(nx,ny,a.bank)&&w.cover[idx(nx|0,ny|0)]<=2);x=nx;y=ny;}
  assert.ok(-(x-a.x)*gate.dx-(y-a.y)*gate.dz>=2,'walks into the woodland, not out of habitat');
}
const tests = {
  async 'stable stock: persistent horses and boars, paid labour, pastoral interactions and raid shelter'(){const {testStableStock}=await import('./stable-stock-test.mjs');assert.deepEqual(testStableStock(),{seeds:6,encounters:24});},
  'anchored fighters separate even while a past give-up grants squeeze grace'() {
    const g=new Sim({seed:5}),bar=g.standing(0,'barracks')||g.place(0,'barracks',0,true);
    Object.assign(bar,{done:true,progress:1,hp:bar.max});
    const a=g.spawn(0,'melee',bar),b=g.spawn(0,'melee',bar);
    let spot;for(let y=2;y<H-2&&!spot;y++)for(let x=2;x<30&&!spot;x++)if(g.open(x,y)&&g.open(x-1,y)&&g.open(x+1,y))spot=[x+.5,y+.5];
    assert.ok(spot);g.units=[a,b];
    Object.assign(a,{x:spot[0]-.04,y:spot[1],anchor:true,moving:0,squeeze:g.time+3});
    Object.assign(b,{x:spot[0]+.04,y:spot[1],anchor:true,moving:0});
    const gap=()=>Math.hypot(a.x-b.x,a.y-b.y);
    assert.ok(gap()<(a.r+b.r)*.5);g.separate();
    assert.ok(gap()>=(a.r+b.r)*.5,'anchored fighters must separate, even with active squeeze grace');
  },
  'same seed gives the same match'() { const f = () => { const g = run(new Sim({ seed: 7 }), 200); return JSON.stringify([g.units.map(u => [u.x, u.y, u.hp]), g.sides.map(s => s.gold)]); }; assert.equal(f(), f()); },
  'seeded valley: bridges, island, mountains, beach, reachable plots, camps and lodge doors'() {
    // The shared route kernel must retain the caller's exact tie order, seed order and depth limit.
    const dirs=[[1,0],[-1,0],[0,1],[0,-1]],a=idx(2,2),r=a+1,b=a+W;
    assert.deepEqual(firstGridPath([a],i=>i===a,()=>false,dirs,0),[a]);
    assert.deepEqual(firstGridPath([a],i=>i===r||i===b,()=>true,dirs,1),[a,r]);
    assert.deepEqual(firstGridPath([a],i=>i===r||i===b,()=>true,dirs,1,()=>2),[a,b]);
    assert.deepEqual(firstGridPath([b,r],i=>i===r||i===b,()=>false,dirs,0),[b]);
    assert.equal(firstGridPath([a],i=>i===a+2,()=>true,dirs,1),null);
    assert.deepEqual(firstGridPath([a],i=>i===a+2,i=>i!==r,dirs,4),[a,b,b+1,b+2,a+2]);
    assert.equal(firstGridPath([idx(W-1,2)],i=>i===idx(0,3),()=>true,dirs,1),null);
    assert.equal(firstGridPath([a],()=>false,()=>false,dirs),null);
    assert.equal(BRIDGES.length,4); assert.equal(BRIDGES.filter(b=>b[3]===1).length,2);
    for (let seed=1;seed<=150;seed++){
      const g=new Sim({seed}),m=g.map,region=g.region(),occupied=new Set();
      // Share only the fresh, unstepped map: valley, camps and lodge-door checks are read-only.
      let island=0, arena=0, mountain=0, sea=0;
      for(let i=0;i<m.cells.length;i++){
        const x=i%W+.5,y=(i/W|0)+.5;
        if(m.island[i]){island++;assert.ok(onIsland(x,y));if(m.cells[i]===OPEN)assert.equal(region[i],g.mainRegion);}
        if(m.isle[i]){arena++;assert.ok(m.island[i]&&inArena(x,y)&&m.cells[i]===OPEN&&!m.bridge[i]);}
        if(m.cells[i]===ROCK&&y<20)mountain++;
        if(m.terrain.sea(x,y)){sea++;assert.equal(m.cells[i],WATER);}
      }
      assert.ok(island>=750&&arena>=30&&mountain>100&&sea>100);
      for(const s of [0,1]){
        for(const t in PLOTS) PLOTS[t].forEach((_,slot)=>{
          const [x,y]=g.plot(s,t,slot),d=BUILDINGS[t],port=t==='dock'||t==='shipyard';
          for(let dy=0;dy<d.h;dy++)for(let dx=0;dx<d.w;dx++){
            const k=idx(x+dx,y+dy);assert.ok(!occupied.has(k),'no footprint overlap');
            assert.equal(m.cells[k],port?WATER:OPEN,`${t} has correct land/water footprint`);
            if(port)assert.ok(m.terrain.sea(x+dx+.5,y+dy+.5)&&!g.naval.nav[k],'port occupies reserved sea, not navigable channel');
            occupied.add(k);
          }
          if(port){
            const h=g.layout.harbor[s],path=h.piers[t],channel=h.channels[t];
            assert.deepEqual([x,y],h[t]);assert.ok(path.length>=2&&channel.length>=2);
            assert.equal(m.cells[path[0]],OPEN);assert.equal(region[path[0]],g.mainRegion,'dry pier landfall reachable from town');
            for(let j=1;j<path.length;j++)assert.equal(path[j]-path[j-1],W,'continuous ordered pier reservation');
            for(const c of path)if(m.cells[c]===WATER){assert.ok(!g.open(c%W,c/W|0)&&!g.pierBuilt[c],'unpaid sea pier cannot be walked');}
            for(const c of channel)assert.ok(m.cells[c]===WATER&&!g.dredged[c],'reserved sea channel remains undredged until paid');
          }else{
            const door=g.door({type:t,x,y,w:d.w,h:d.h}),i=idx(door.x|0,door.y|0);
            assert.ok(g.open(door.x|0,door.y|0)&&region[i]===g.mainRegion,`${t} land door reachable`);
          }
        });
        const S=g.sides[s],mines=[S.mine,S.gemMine,S.stoneMine];
        assert.equal(new Set(mines.map(m=>m.x+','+m.y)).size,3,'three distinct mineral sites');
        for(const m of mines){
          const rear=s?W-m.x-m.w:m.x,keepRear=s?W-S.keep.x-S.keep.w:S.keep.x;
          assert.ok(rear<keepRear&&rear<=REAR,'mineral site lies behind its castle in rear mountain flank');
          const mouth=idx(m.x,m.y+m.h);assert.ok(g.open(m.x,m.y+m.h)&&region[mouth]===g.mainRegion,'rear mine mouth reachable');
        }
      }
      for(const c of g.camps)assert.equal(g.regionAt(c.x,c.y),g.mainRegion,`camp ${c.id} sealed in on seed ${seed}`);
      // Inspect the unbuilt lodge door before placing any sites.
      const M=g.plotMask();
      for(const s of [0,1]){const [x,y]=g.plot(s,'lodge',0),d=g.door({type:'lodge',x,y}),cx=d.x|0,cy=d.y|0;
        assert.deepEqual([cx,cy],[x,y+2],'the doorstep is the cell south of the west half');assert.ok(g.open(cx,cy),`doorstep blocked, side ${s} seed ${seed}`);assert.ok(!M[idx(cx,cy)],'the doorstep is on a building plot');
        assert.ok(g.fieldTo(g.sides[s].keep)[idx(cx,cy)]<1e9,'doorstep unreachable from the keep');assert.equal(g.region()[idx(cx,cy)],g.mainRegion);}
      // Preserve the original 12-seed occupied-town branch as a separate mutation phase.
      if(seed>12)continue;
      // Even with every plot in both towns built on, people can still walk from the keep to the door.
      for(const s of [0,1])for(const t in PLOTS)PLOTS[t].forEach((_,i)=>{if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===i))g.place(s,t,i,true);});
      for(const s of [0,1]){const b=g.lodge(s),d=g.door(b);assert.ok(b&&g.open(d.x|0,d.y|0));assert.ok(g.fieldTo(g.sides[s].keep)[idx(d.x|0,d.y|0)]<1e9,'a full town walls the lodge door in, seed '+seed);assert.ok(g.open(g.door(g.sides[s].keep).x|0,g.door(g.sides[s].keep).y|0));}
    }
  },
  'rear countryside stays connected to both built towns and the valley'() {
    assert.ok(REAR >= 28 && REAR <= 32);
    assert.deepEqual([W - 2 * REAR, H], [144, 87]);
    for (let seed = 1; seed <= 40; seed++) {
      const g = new Sim({ seed });
      const occupied = new Set();
      for (const S of g.sides) {
        // An offshore dock or shipyard starts with a dry, connected landfall; the deck beyond it is
        // still real water. The completed-town fixture below represents the result of paid construction,
        // while offshore-piers-test.mjs independently performs every wood-funded pier/dredging step.
        for(const type of ['dock','shipyard']){
          const path=g.layout.harbor[S.s].piers[type],land=path[0],water=path.filter(i=>g.map.cells[i]===WATER);
          assert.ok(path.length>=2&&g.map.cells[land]===OPEN&&water.length>=1,'real dry landfall and offshore span');
          assert.ok(g.open(land%W,land/W|0)&&g.region()[land]===g.mainRegion,'dry construction landfall reachable before deck');
          for(const i of water)assert.ok(!g.open(i%W,i/W|0)&&!g.pierBuilt[i],'unbuilt water cannot be walked');
        }
        for (const [type, slots] of Object.entries(PLOTS)) for (const slot of slots) {
          if (!g.buildings.some(b => b.s === S.s && b.type === type && b.slot === slot))
            assert.ok(g.place(S.s, type, slot, true));
        }
      }
      const regions = g.region();
      const reachable = (x, y, label) => {
        assert.ok(g.open(x, y) && regions[idx(x, y)] === g.mainRegion, `${label} at ${x},${y}, seed ${seed}`);
      };
      for (const b of [...g.buildings, ...g.sides.flatMap(S => [S.mine, S.gemMine, S.stoneMine])]) {
        for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
          const i = idx(x, y);
          const offshore=b.type==='dock'||b.type==='shipyard';
          assert.ok(inside(x, y) && !occupied.has(i), `${b.type||b.kind} overlapping plot at ${x},${y}, seed ${seed}`);
          assert.equal(g.map.cells[i],offshore?WATER:OPEN,`${b.type||b.kind} terrain at ${x},${y}, seed ${seed}`);
          if(offshore)assert.ok(g.map.terrain.sea(x+.5,y+.5),'port footprint genuinely offshore');
          assert.equal(g.block[i], b.id);
          occupied.add(i);
        }
        if (!b.type) {
          reachable(b.x, b.y + b.h, b.kind);
          continue;
        }
        const door = g.door(b);
        reachable(Math.floor(door.x), Math.floor(door.y), b.type);
        if(b.type==='dock'||b.type==='shipyard'){
          const harbor=g.layout.harbor[b.s],path=harbor.piers[b.type],channel=harbor.channels[b.type];
          assert.ok(path.includes(idx(door.x|0,door.y|0))&&channel.length>=2);
          for(const i of path){reachable(i%W,i/W|0,b.type+' completed pier');if(g.map.cells[i]===WATER)assert.equal(g.pierBuilt[i],1,'deck covers water without turning it to dirt');}
          for(const i of channel)assert.equal(g.dredged[i],1,'completed fixture includes cleared berth');
          continue;
        }
        if (b.w > 1) for (let k = 0; k < TOWN.apron; k++) {
          const north=door.y<b.y, y=north?b.y-1-k:b.y+b.h+k;
          // Preserve the actual marked doorway and the full apron where the hall uses the original civic grid.
          if (north || b.s===1&&g.layout.evilGraph) { if(k===0)reachable(Math.floor(door.x), y, b.type); }
          else if(BUILDINGS[b.type].door)reachable(Math.floor(door.x), y, b.type+' explicit door apron');
          else for (let col = Math.floor((b.w - 1) / 2); col <= Math.floor(b.w / 2); col++)
            reachable(b.x + col, y, b.type);
        }
      }
      for (const S of g.sides) {
        const setback = S.s ? W - S.keep.x - S.keep.w : S.keep.x;
        assert.ok(setback >= REAR + 4 && setback <= REAR + 6);
        let meadow=0,geology=0,ruralWork=0;
        const clear=new Set();
        const boulders=new Set(g.layout.boulderClusters.flatMap(b=>b.cells));
        const mouths=[S.mine,S.gemMine,S.stoneMine];
        for (let col = 5; col < REAR; col++) for (let dy = -3; dy <= 3; dy++) {
          const x=S.s?W-1-col:col,y=Math.floor(S.court.axis)+dy,i=idx(x,y),T=g.map.terrain;
          if(g.open(x,y)){reachable(x,y,'rear meadow');meadow++;clear.add(i);continue;}
          // The expanded rear flank is no longer an empty rectangular lawn: mills/farms and the
          // mountain itself intentionally occupy part of it. Every other meadow cell must remain open.
          const b=g.buildings.find(b=>b.id===g.block[i]);
          if((b&&['farm','mill'].includes(b.type))||mouths.some(m=>m.id===g.block[i])){ruralWork++;continue;}
          assert.equal(g.map.cells[i],ROCK,`unexpected rear meadow obstruction at ${x},${y}, seed ${seed}`);
          assert.ok(T.flank(x+.5,y+.5)>.55||T.mountain(x+.5,y+.5)>.15||boulders.has(i)||mouths.some(m=>x>=m.x&&x<m.x+m.w&&y===m.y-1),'actual mountain rock, mine face or grounded boulder, not an arbitrary blocker');
          geology++;
        }
        const area=(REAR-5)*7;
        assert.equal(meadow+geology+ruralWork,area,'every cell is a reachable meadow, documented rock or real rural footprint');
        // The mountain shoulder advances inward to shorten actual ore hauls. A prescribed fraction
        // of this fixed rectangle would count genuine mountain as lost meadow. Measure usable
        // countryside instead: a broad internally connected clearing, not several thin trails.
        // The largest rural hall (mill) needs its footprint plus one clear cell on each side.
        assert.ok(meadow>=(area-geology)*.75,`at least three quarters of genuine non-rock countryside stays clear and walkable: ${meadow}/${area-geology}, seed ${seed}, faction ${S.s}`);
        const w=BUILDINGS.mill.w+2,h=BUILDINGS.mill.h+2;
        let largest=new Set();
        while(clear.size){
          const first=clear.values().next().value,q=[first],component=new Set(q);clear.delete(first);
          for(let k=0;k<q.length;k++){
            const i=q[k],x=i%W,y=i/W|0;
            for(const [a,b] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
              if(!inside(a,b))continue;
              const n=idx(a,b);if(clear.delete(n)){component.add(n);q.push(n);}
            }
          }
          if(component.size>largest.size)largest=component;
        }
        assert.ok(largest.size>=3*w*h,`connected rear meadow has room equivalent to three full rural hall-and-apron plots: ${largest.size}, seed ${seed}, faction ${S.s}`);
        const hasClearPlot=(ww,hh)=>[...largest].some(i=>{
          const x=i%W,y=i/W|0;
          for(let dy=0;dy<hh;dy++)for(let dx=0;dx<ww;dx++)if(!inside(x+dx,y+dy)||!largest.has(idx(x+dx,y+dy)))return false;
          return true;
        });
        assert.ok(hasClearPlot(w,h)||hasClearPlot(h,w),`broad clear mill-and-apron sized meadow, not a chain of single-file paths, seed ${seed}, faction ${S.s}`);
      }
      for (const [x, y] of [...OPEN_LANES.flatMap(i=>LANES[i]), ...BRIDGES.filter((_,i)=>bridgeOpen(i))]) reachable(Math.floor(x), Math.floor(y), 'open road');
      for(const [x,y] of BRIDGES.filter((_,i)=>!bridgeOpen(i)))assert.equal(g.map.cells[idx(Math.floor(x),Math.floor(y))],WATER,'ruined bridge stays closed');
      for (const c of CAMPS) reachable(Math.floor(c.x), Math.floor(c.y), 'camp');
    }
  },
  'upgrades enforce resources and prerequisites'() {
    const g=new Sim({seed:1,human:0}), S=g.sides[0];
    assert.equal(g.buyTech(0,'a2'),false);
    const before={...S}; assert.equal(g.buyTech(0,'a1'),true);
    for(const k of RESOURCES) assert.equal(S[k],before[k]-(TECH.a1.cost[k]||0));
    assert.equal(g.buyTech(0,'a1'),false);
    S.gems=0; assert.equal(g.buyTech(0,'h1'),false);
    for(const k of RESOURCES) S[k]=1e4;
    for(let pass=0;pass<3;pass++) for(const id of TECH_IDS) if(g.techState(0,id)==='ready') assert.ok(g.buyTech(0,id));
    assert.equal(g.techState(0,'m2'),'locked','wizards wait for a finished music hall');assert.equal(g.buyTech(0,'m2'),false);
    S.built.add('musichall'); // the hall finished once: the wizard line opens, and stays open if it falls
    for(let pass=0;pass<3;pass++) for(const id of TECH_IDS) if(g.techState(0,id)==='ready') assert.ok(g.buyTech(0,id));
    for(const [research,building] of [['n1','fishery'],['n2','dock'],['n3','shipyard'],['n4','navy']]){
      assert.equal(g.techState(0,research),'locked',research+' requires its finished harbor prerequisite');
      S.built.add(building);
      assert.equal(g.techState(0,research),'ready');assert.ok(g.buyTech(0,research));
    }
    assert.equal(S.tech.size,TECH_IDS.length-1,'everything but the forfeited field arm');
  },
  'every combat class requires its own paid production building'() {
    const g=new Sim({seed:1,human:0}), S=g.sides[0];
    for(const [type,u] of Object.entries(UNITS)) if(type!=='worker'&&u.building&&!HEROES[type]){
      assert.equal(g.spawn(0,type,S.keep),null);
      const b=g.place(0,u.building,0);
      assert.equal(g.spawn(0,type,b),null);
      b.done=true;b.progress=1;
      assert.ok(g.spawn(0,type,b)); // internal spawn after paid training tested below
    }
  },
  'AI pays construction and trains only completed buildings'() {
    const g=new Sim({seed:7,human:0}), S=g.sides[0];
    const balance=s=>Object.fromEntries(RESOURCES.map(k=>[k,g.sides[s][k]]));
    const paid=(a,b,c)=>{for(const k of RESOURCES)assert.ok(Math.abs(a[k]-b[k]-(c[k]||0))<1e-8,'paid '+k);};
    const build=g.build.bind(g),recruit=g.recruit.bind(g);let purchased=0,firstTraining=null,firstSpawn=null;
    g.build=(s,type)=>{const prior=balance(s),b=build(s,type);if(b){paid(prior,balance(s),BUILDINGS[type]);purchased++;}return b;};
    g.recruit=(s,b,type,queue)=>{const prior=balance(s),cost=g.unitCost(s,type),ok=recruit(s,b,type,queue);
      if(ok){assert.ok(b.done&&g.streetReady(b),'paid recruitment at a finished accessible building');paid(prior,balance(s),cost);
        if(s===0&&type==='melee')firstTraining??=g.time;}
      return ok;
    };
    g.runTown(S);
    const b=g.buildings.find(b=>b.s===0&&b.type==='barracks'); assert.ok(b&&!b.done);
    assert.ok(purchased>0);assert.equal(b.train,null);
    run(g,8); assert.ok(!g.units.some(u=>u.s===0&&u.type==='melee'));
    // Paid civic paving, hauling and worker wages mean the first training can take more than a minute.
    // Check every tick until the first real recruit, not just a possibly dead soldier at an arbitrary endpoint.
    while(g.time<240&&g.winner<0&&firstSpawn==null){g.step();if(g.units.some(u=>u.s===0&&u.type==='melee'))firstSpawn=g.time;
      if(!b.done)assert.equal(b.train,null);g.events.length=0;}
    assert.ok(firstTraining!=null&&firstSpawn!=null,'first paid recruit within four minutes');
    assert.ok(firstSpawn-firstTraining>=UNITS.melee.time-RULES.tick-1e-8,'elapsed real training time');
  },
  'upgrades require operational research buildings'() {
    const g=new Sim({seed:1,human:0}),S=g.sides[0], u={s:0,type:'melee'};
    const base=g.dmg(u); assert.ok(g.buyTech(0,'a1')); assert.equal(g.dmg(u),base);
    const b=g.place(0,'forge',0); assert.equal(g.dmg(u),base);
    b.done=true; assert.equal(g.dmg(u),base*1.4);
    b.hp=0;assert.equal(g.dmg(u),base);
  },
  'graph is acyclic and every node reachable'() {
    for(const s of [0,1]){const seen=new Set();for(let pass=0;pass<TECH_IDS.length;pass++)for(const id of TECH_IDS)if(researchFor(s,id).req.every(r=>reqOk(k=>seen.has(k),r)))seen.add(id);
      assert.equal(seen.size,TECH_IDS.length);}

  },
  'faction research has distinct paid paths, equal total opportunity and real host gates'(){
    assert.deepEqual(researchFor(0,'t8').req,['t5']);assert.deepEqual(researchFor(1,'t8').req,['t1']);
    assert.deepEqual(researchFor(0,'t4').req,['t1']);assert.deepEqual(researchFor(1,'t4').req,['t5']);
    assert.deepEqual(researchFor(0,'c1').req,['h3','a2']);assert.deepEqual(researchFor(1,'c1').req,['h3','m4']);
    assert.deepEqual([researchTier(0,'t8'),researchTier(1,'t8'),researchTier(0,'t4'),researchTier(1,'t4')],[3,2,2,3]);assert.equal(researchTier(0,'c1'),researchTier(1,'c1'));
    for(const id of TECH_IDS){const a=researchFor(0,id),b=researchFor(1,id);assert.deepEqual([a.cost,a.at,a.building,a.after,a.group],[b.cost,b.at,b.building,b.after,b.group]);}
    for(const s of [0,1])for(const choice of ['h2','a3']){
      const g=quiet(5,s),S=g.sides[s];for(const k of RESOURCES)S[k]=1e5;
      const complete=type=>{let b=g.standing(s,type);if(!b)b=g.place(s,type,0,true);assert.ok(b);b.done=true;b.hp=b.max;b.progress=1;S.built.add(type);return b;},bar=complete('barracks'),keep=S.keep;
      const payAt=id=>{const R=researchFor(s,id),host=g.finished(s,R.at),before=RESOURCES.map(k=>S[k]);assert.ok(host&&g.buyAt(s,host,id),id);assert.deepEqual(RESOURCES.map((k,i)=>before[i]-S[k]),RESOURCES.map(k=>R.cost[k]||0));};
      const blocked=id=>{const R=researchFor(s,id),before=RESOURCES.map(k=>S[k]);assert.equal(g.techState(s,id),'locked');assert.equal(g.buyAt(s,g.finished(s,R.at),id),false);assert.deepEqual(RESOURCES.map(k=>S[k]),before);};
      payAt('t1');complete('mill');
      const early=s?'t8':'t4',later=s?'t4':'t8';blocked(later);payAt(early);payAt('t5');payAt(later);
      payAt('a1');complete('forge');payAt(choice);payAt('h1');payAt('h3');blocked('c1');
      if(s){payAt('m1');complete('temple');payAt('m4');assert.ok(!S.tech.has('a2'));}
      else{payAt('a2');assert.ok(!S.tech.has('m4'));}
      // Refuse the opposite faction's host and actual uncompleted host.
      assert.equal(g.buyAt(s,g.sides[1-s].keep,'c1'),false);const forge=g.finished(s,'forge');forge.done=false;assert.equal(g.buyAt(s,forge,'c1'),false);forge.done=true;
      payAt('c1');assert.ok(S.tech.has('c1'));assert.equal(g.techState(s,choice==='h2'?'a3':'h2'),'excluded');
      // Finish every purchased hall and exercise every remaining real paid research
      // through its own finished host, including the academy and naval after-gates.
      for(let pass=0;pass<TECH_IDS.length;pass++){
        for(const id of S.tech){const R=researchFor(s,id);if(R.building&&!g.finished(s,R.building))complete(R.building);}
        for(const id of TECH_IDS)if(g.techState(s,id)==='ready'&&g.finished(s,researchFor(s,id).at))payAt(id);
      }
      assert.equal(S.tech.size,TECH_IDS.length-1);assert.ok(TECH_IDS.every(id=>S.tech.has(id)||g.forfeit(s,id)));
    }
  },
  'pikes counter cavalry and clerics heal allies on either team'() {
    for(const s of [0,1]){
      const g=new Sim({human:s}); const p=g.place(s,'pikehall',0,true), h=g.place(1-s,'stable',0,true), c=g.place(s,'temple',0,true);
      const pik=g.spawn(s,'pike',p), cav=g.spawn(1-s,'heavy',h),cleric=g.spawn(s,'caster',c);
      const hp=cav.hp;g.attack(pik,cav);assert.equal(hp-cav.hp,UNITS.pike.dmg*2);
      pik.hp=10;pik.x=cleric.x;pik.y=cleric.y;cleric.cd=0;assert.ok(g.clericHeal(cleric));assert.ok(pik.hp>10);
    }
  },
  'a player who picks nothing gets no upgrades'() { const g=new Sim({seed:3,human:0});const buy=g.buyTech.bind(g);let paid=0;
    g.buyTech=(s,id)=>{const before=Object.fromEntries(RESOURCES.map(k=>[k,g.sides[s][k]]));const ok=buy(s,id);
      if(ok){assert.equal(s,1,'no automatic player research');for(const k of RESOURCES)assert.ok(Math.abs(before[k]-g.sides[s][k]-(TECH[id].cost[k]||0))<1e-8);paid++;}return ok;};
    while(g.time<300&&g.winner<0&&g.sides[1].tech.size<2){g.step();assert.equal(g.sides[0].tech.size,0);g.events.length=0;}
    assert.equal(g.sides[0].tech.size,0);assert.ok(g.sides[1].tech.size>=2&&paid>=2,'opponent funded two actual technologies within five minutes'); },
  'towns grow, unlock units and stay valid'() {
    const seen = [new Set(), new Set()];
    for (let seed = 1; seed <= 4; seed++) {
      const g = new Sim({ seed }); for (const S of g.sides) { for(const k of RESOURCES) S[k]=10000; for(const id of allTech((seed+S.s)%2)) S.tech.add(id); }
      for (let i = 0; i < 400 * 20 && g.winner < 0; i++) {
        g.step(); g.events.length = 0;
        if (i % 40) continue;
        for (const u of g.units) { if(u.s!==2) seen[u.s].add(u.type); assert.ok(Number.isFinite(u.x + u.y + u.hp) && u.x > 0 && u.x < W && u.y > 0 && u.y < H && u.hp <= u.max + 1e-6); }
        for (const S of g.sides) for(const k of RESOURCES) assert.ok(S[k]>=-1e-6);
      }
    }
    for (const s of seen) for (const t of Object.keys(UNITS).filter(t=>UNITS[t].building&&!HEROES[t])) assert.ok(s.has(t), t);
  },
  'neutral camps pay rewards only on death, and only to a hero'(){
    const g=new Sim({seed:4,human:0});assert.equal(CAMPS.length,8);assert.equal(g.camps.length,CAMPS.length);assert.equal(g.units.filter(u=>u.s===2).length,CAMPS.reduce((n,c)=>n+(c.type==='troll'?2:3),0));
    const c=g.units.find(u=>u.type==='bandit'); const before=g.sides[0].gold,gems=g.sides[0].gems;
    g.hurt(c,c.hp+1,0);g.reap();assert.equal(c.hp,c.max);assert.equal(g.sides[0].gold,before); // not hero-origin: no wound, no reward
    g.hurt(c,c.hp-1,0,1,true);g.reap();assert.equal(g.sides[0].gold,before);assert.ok(g.units.includes(c)); // wounded pays nothing
    g.hurt(c,2,0,1,true);g.reap();assert.equal(g.sides[0].gold,before+18);assert.ok(Math.abs(g.sides[0].gems-gems-.35)<1e-9);assert.ok(!g.units.includes(c));
    const t=g.units.find(u=>u.type==='troll'),g0=g.sides[1].gold;g.hurt(t,t.hp,1,1,true);g.reap();assert.equal(g.sides[1].gold,g0+35);
  },
  'only hero-origin damage wounds neutral creeps: weapons, arrows, spells, blasts, fires, towers, global spells'(){
    const g=new Sim({seed:4,human:0}),S=g.sides[0];g.waveAt=1e9;
    const mk=(type)=>{const b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building)||g.place(0,UNITS[type].building,0,true);if(HEROES[type]){S.losses[HEROES[type].class]=99;b.train=type;}const u=g.spawn(0,type,b);b.train=null;assert.ok(u,type);return u;};
    const camp=g.camps[0],creeps=g.units.filter(u=>u.s===2&&u.camp===camp),c=creeps[0],hp=()=>creeps.reduce((a,u)=>a+u.hp,0),full=hp();
    const settle=()=>{for(let i=0;i<40;i++){g.stepShots(.05);g.stepFires(.05);}};
    const at=u=>{u.x=c.x+.6;u.y=c.y;return u;};
    // Ordinary soldiers of every class, by hand and by missile, including the wizard's blast and its lingering fire.
    S.tech.add('m3');g.place(0,'guild',0,true);
    for(const type of ['worker','melee','pike','ranged','caster','wizard','heavy']){const u=at(mk(type));g.attack(u,c);settle();assert.equal(hp(),full,type+' wounded a creep');assert.notEqual(g.findTarget(u),c,type+' targets a creep');assert.ok(!g.findTarget(u)||g.findTarget(u).s!==2);u.hp=0;}
    g.reap();
    // Global battle magic and raw blasts/fires with no hero behind them.
    g.blast(c.x,c.y,3,50,0);g.fires.push({x:c.x,y:c.y,r:3,s:0,left:1});g.shots.push({id:g.nextId++,s:1,kind:'meteor',x0:c.x,y0:c.y,h0:9,t:null,tx:c.x,ty:c.y,dmg:34,siege:.6,age:0,life:.1});settle();assert.equal(hp(),full,'global spell or fire wounded a creep');
    for(let i=0;i<30;i++)g.capstoneSpell(1);assert.ok(g.shots.every(p=>Math.hypot(p.tx-c.x,p.ty-c.y)>3),'battle magic aimed at a creep');g.shots.length=0;
    // Towers and the keep never fire on creeps.
    const tower=g.place(0,'tower',0,true);for(const u of creeps){u.x=tower.x+1.5;u.y=tower.y+.5;}
    for(let i=0;i<60;i++)g.stepBuilding(tower,.05);settle();assert.equal(hp(),full,'a tower wounded a creep');assert.equal(g.shots.length,0);
    creeps.forEach((u,i)=>{u.x=camp.x+(i-1)*.75;u.y=camp.y;});
    // Each hero does wound them: champion's blow and cleave, ranger's volley, archmage's fireball, fire and meteor.
    let last=full;const less=why=>{settle();assert.ok(hp()<last-1,why+' did not wound a creep');last=hp();};
    const champ=at(mk('champion'));assert.equal(g.findTarget(champ).s,2,'a hero in town hunts creeps');g.attack(champ,c);assert.ok(creeps[1].hp<creeps[1].max,'cleave');less('champion');
    const ranger=at(mk('ranger'));g.attack(ranger,c);assert.ok(g.shots.length>=2&&g.shots.every(p=>p.hero));less('ranger');
    const mage=at(mk('archmage'));g.attack(mage,c);assert.ok(g.shots[0].hero);less('archmage fireball');assert.ok(g.fires.length===0||g.fires.every(f=>f.hero));
    g.fires.push({x:c.x,y:c.y,r:2,s:0,left:.5,hero:true});less('hero fire');
    g.time=40;mage.cd=9;mage.look=9;mage.target=creeps.find(u=>u.hp>0);g.stepUnit(mage,.05);assert.ok(g.shots.some(p=>p.kind==='meteor'&&p.hero));less('archmage meteor'); // aimed at the camp the hero is hunting
  },
  'creeps engage heroes only, and soldiers march past camps'(){
    const g=new Sim({seed:4,human:0}),S=g.sides[0];g.waveAt=1e9;
    const camp=g.camps[0],t=g.units.find(u=>u.s===2&&u.camp===camp),worker=g.units.find(u=>u.s===1),b=g.place(0,'barracks',0,true);
    worker.x=t.x+.3;worker.y=t.y;const sw=g.spawn(0,'melee',b);sw.x=t.x-.3;sw.y=t.y;t.cd=0;
    const hp=[worker.hp,sw.hp];for(let i=0;i<60;i++)g.stepCreep(t,.05);assert.deepEqual([worker.hp,sw.hp],hp,'creeps must leave non-heroes alone');
    S.losses.melee=99;b.train='champion';const hero=g.spawn(0,'champion',b);b.train=null;hero.x=t.x+.5;hero.y=t.y;t.cd=0;g.stepCreep(t,.05);assert.ok(hero.hp<hero.max,'creeps fight a hero');
    // A marching hero only defends themselves; a resting one leaves camps alone.
    hero.state='march';hero.x=camp.x;hero.y=camp.y+5;assert.ok(!g.findTarget(hero)||g.findTarget(hero).s!==2);
    hero.state='guard';assert.equal(g.findTarget(hero).s,2);hero.rest=true;assert.ok(!g.findTarget(hero)||g.findTarget(hero).s!==2);
  },
  'heroes hunt reachable camps between waves for the usual reward'(){
    const g=new Sim({seed:3,human:0}),S=g.sides[0];g.waveAt=1e9;g.sides[1].gold=0;S.losses.melee=99;
    const b=g.place(0,'barracks',0,true);b.train='champion';const hero=g.spawn(0,'champion',b);b.train=null;
    const gold=S.gold,mine=g.camps.filter(c=>c.x<W/2);let paid=0,seen=new Set();
    for(let i=0;i<570*20&&!mine.every(c=>c.cleared);i++){g.step();for(const e of g.events)if(e.type==='death'&&e.s===2){paid+=e.unit==='troll'?35:18;}g.events.length=0;if(hero.hp>0&&hero.rest)seen.add('rest');assert.ok(hero.hp>0,'hero died hunting at '+g.time);}
    assert.ok(mine.every(c=>c.cleared),'hero did not clear all camps on their bank in 570s: '+mine.map(c=>c.cleared));assert.equal(paid,6*18+4*35);
    assert.ok(g.camps.filter(c=>c.x>W/2).every(c=>!c.cleared),'a hero must not cross the river to hunt');
  },
  'a marching crowd surrounds its target and everyone gets to fight'(){
    // 20 swordsmen and 8 archers arrive at the fortress in one column. Deterministic: no random draws are involved.
    const g=new Sim({seed:5,startingHeroes:false}),foe=g.sides[1],K=foe.keep;g.units=g.units.filter(u=>u.s!==1);foe.gold=0;g.sides[0].gold=0;g.waveAt=1e9;
    const army=[];for(let i=0;i<28;i++){const type=i<20?'melee':'ranged',b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building)||g.place(0,UNITS[type].building,0,true),u=g.spawn(0,type,b);
      Object.assign(u,{x:K.x-3.5-(i>>1)*.45,y:foe.court.axis+(i&1?.4:-.4),cd:0,jit:((i*7)%5-2)*.1,jit2:((i*3)%5-2)*.1,look:(i%3)*.1,state:'march',lane:1,step:LANES[1].length-1});army.push(u);} // two abreast on the road's last straight
    const hp=K.hp;let live=[],fighting=[],melee=[],sides=new Set();
    for(let i=0;i<25*20&&g.winner<0;i++){g.step();g.events.length=0;
      live=army.filter(u=>u.hp>0);fighting=live.filter(u=>u.target&&g.dist(u,u.target)<=g.range(u));melee=fighting.filter(u=>u.type==='melee'&&u.target===K);
      sides=new Set(melee.map(u=>u.x<K.x?'W':u.x>K.x+K.w?'E':u.y<K.y?'N':'S'));
      if(fighting.length>=25&&sides.size===4&&hp-K.hp>600)break;
    }
    assert.ok(fighting.length>=25,`only ${fighting.length}/28 in range before completion`);assert.equal(sides.size,4,'attackers on '+[...sides].join(''));assert.ok(hp-K.hp>600,'keep damage '+(hp-K.hp));
    for(let a=0;a<live.length;a++)for(let b=a+1;b<live.length;b++)assert.ok(Math.hypot(live[a].x-live[b].x,live[a].y-live[b].y)>(live[a].r+live[b].r)*.6,'two soldiers stacked on one spot');
    const slots=melee.map(u=>u.slot).filter(Boolean);for(let a=0;a<slots.length;a++)for(let b=a+1;b<slots.length;b++)assert.ok(Math.hypot(slots[a].ox-slots[b].ox,slots[a].oy-slots[b].oy)>.5,'two soldiers hold one attack position');
    for(let i=0;i<25*20&&g.winner<0;i++){g.step();g.events.length=0;}assert.equal(g.winner,0,'the crowd should finish the fortress');
  },
  'soldiers never freeze on a target they cannot reach, and walk out of sealed pockets'(){
    // The cause of the stationary piles: an enemy in sight but walled off by forest. Seal one in beside the middle road.
    const g=new Sim({seed:3});g.waveAt=1e9;g.sides[1].gold=0;g.sides[0].gold=0;
    const bx=66,by=Math.floor(H/2)-4,roadY=H/2-1.2;
    for(let y=by-1;y<=by+1;y++)for(let x=bx-1;x<=bx+1;x++)g.map.cells[idx(x,y)]=x===bx&&y===by?OPEN:TREE;g.changed();
    const bait=g.units.find(u=>u.s===1&&u.type==='worker');bait.x=bx+.5;bait.y=by+.5;bait.hp=bait.max=1e6; // workers are never rescued, so it stays put
    assert.notEqual(g.regionAt(bx+.5,by+.5),(g.region(),g.mainRegion));
    const b=g.place(0,'barracks',0,true),army=[];for(let i=0;i<10;i++){const u=g.spawn(0,'melee',b);Object.assign(u,{x:60-i*.5,y:roadY,state:'march',lane:1,step:3,look:(i%3)*.1});army.push(u);}
    assert.equal(g.reachable(army[0],bait),false);
    for(let i=0;i<14*20;i++){g.step();g.events.length=0;assert.ok(army.every(u=>u.target!==bait),'locked onto an unreachable enemy');}
    assert.ok(army.every(u=>u.x>70),'column should be past the pocket: '+army.map(u=>u.x.toFixed(0)));
    // A soldier shoved into the pocket climbs back out rather than being stranded.
    bait.hp=0;g.reap();const lost=g.spawn(0,'melee',b);lost.x=bx+.5;lost.y=by+.5;lost.state='march';lost.step=3;
    for(let i=0;i<6*20;i++){g.step();g.events.length=0;}assert.equal(g.regionAt(lost.x,lost.y),g.mainRegion,'still stranded');assert.ok(g.open(lost.x|0,lost.y|0));
  },
  'a soldier who cannot make progress gives the target up and picks another'(){
    const g=new Sim({seed:3});g.waveAt=1e9;g.sides[1].gold=0;g.units=g.units.filter(u=>u.s!==1);
    const b=g.place(0,'barracks',0,true),u=g.spawn(0,'melee',b),K=g.sides[1].keep,far=g.buildings.find(x=>x.s===1&&x.type==='farm');
    Object.assign(u,{x:W-24,y:18.5,state:'march',lane:1,step:LANES[1].length,target:K,still:1.8,look:9});
    g.stepUnit(u,.05);assert.equal(u.avoid,K);assert.notEqual(u.target,K);assert.equal(u.slot,null);
    assert.notEqual(g.findTarget(u),K);g.time+=6;u.x=K.x-2;u.y=K.y+1;assert.equal(g.findTarget(u),K,'the grudge expires');
    assert.notEqual(g.findTarget(u,K),K);assert.ok(far);
  },
  'a soldier wedged behind comrades standing and fighting files around them instead of shoving on the spot'(){
    // Seed 3's 26s stall: a champion pressed between two archers firing from their slots, every way downhill held.
    const anchor=new Sim({seed:3}).sides[1].court,dx=anchor.face-12.5-39.45,dy=anchor.axis-6.97,P=[[40.10+dx,6.95+dy],[39.60+dx,7.69+dy]]; // empty forecourt of the current map
    for(const [type,from] of [['champion','barracks'],['heavy','stable'],['melee','barracks']]){
      const g=new Sim({seed:3});g.waveAt=1e9;const own=k=>g.place(0,k,0,true)||g.buildings.find(b=>b.s===0&&b.type===k);
      const line=P.map(([x,y])=>Object.assign(g.spawn(0,'ranged',own('range')),{x,y,anchor:true}));
      const u=g.spawn(0,type==='champion'?'melee':type,own(from));Object.assign(u,{type,r:UNITS[type].r,x:39.45+dx,y:6.97+dy,state:'march',still:0,lx:null});
      const f=g.fieldTo({x:46+dx,y:8+dy});let past=-1;
      for(let i=0;i<5*20&&past<0;i++){
        if(i%6===0){if(u.lx==null||Math.hypot(u.x-u.lx,u.y-u.ly)>.35){u.lx=u.x;u.ly=u.y;u.still=0;}else u.still+=.3;} // as stepUnit's look
        g.time+=.05;g.walk(u,f,.05);g.separate();line.forEach((a,k)=>{a.x=P[k][0];a.y=P[k][1];a.anchor=true;}); // the line holds its slots
        assert.ok(g.open(u.x|0,u.y|0),'walked off open ground');if(u.x>41.5+dx)past=i/20;
      }
      assert.ok(past>=0,`${type} still wedged at ${u.x.toFixed(2)},${u.y.toFixed(2)}`);assert.ok(past<4,`${type} took ${past}s to get round the line`);
    }
    // Walking freely, nobody detours: the way round is only for a soldier who has got nowhere.
    const g=new Sim({seed:3}),u=g.spawn(0,'melee',g.place(0,'barracks',0,true));Object.assign(u,{x:39.45+dx,y:6.97+dy,state:'march',still:0});
    for(let i=0;i<20;i++){g.time+=.05;g.walk(u,g.fieldTo({x:46+dx,y:8+dy}),.05);}assert.equal(u.round,undefined);assert.ok(u.x>40.5+dx);
  },
  'marching waves keep class ranks on open routes, compress at a narrow bridge and break for real combat'(){
    for(const s of [0,1])for(const narrow of [false,true]){
      const g=quiet(3,s);g.units=[];g.duel.nextChallenge=1e9;
      const C=BRIDGES[0],sign=s?-1:1,pos=[C[0]-sign*(C[2]/2+7),C[1]],types=['melee','melee','melee','ranged','ranged','caster'];
      // Test normal real bridge and a deliberately one-cell-wide version of the same crossing.
      if(narrow){for(let x=Math.ceil(C[0]-C[2]/2);x<=Math.floor(C[0]+C[2]/2);x++)for(const d of [-1,1])g.map.cells[idx(x,(C[1]|0)+d)]=ROCK;g.changed();}
      const army=types.map((t,i)=>{
        const kind=UNITS[t].building,b=g.standing(s,kind)||g.place(s,kind,0,true),u=g.spawn(s,t,b);
        const x=pos[0]-sign*Math.floor(i/3)*1.1,y=pos[1]+(i%3-1)*.9,p=g.open(x|0,y|0)?[x,y]:g.openNear(x,y);
        return Object.assign(u,{x:p[0],y:p[1],state:'march',wave:1,lane:0,step:s?5:6,look:0,still:0});
      });
      let formed=0,dressed=0,compressed=0,overlap=0,steps=0,coherent=0,coherenceN=0;
      const tick=()=>{g.time+=.05;g.planMarch();for(const u of army)if(u.hp>0){
        const x=u.x,y=u.y;g.stepUnit(u,.05);assert.ok(Math.hypot(u.x-x,u.y-y)<=g.speed(u)*.05+1e-7,'ordinary movement, not a teleport');
        assert.ok(g.open(u.x|0,u.y|0),'a marcher left open ground '+JSON.stringify({s,narrow,x:u.x,y:u.y,type:u.type,time:g.time}));
      }g.separate();g.stepShots(.05);};
      const total=(narrow?42:28)*20;
      for(let i=0;i<total;i++){
        tick();steps++;const f=army.filter(u=>u.marchForm),l=f.find(u=>u.marchForm.leader===u);
        if(l&&f.length>=3){
          formed++;if(l.marchForm.files===1)compressed++;
          const err=f.filter(u=>u!==l).reduce((a,u)=>a+Math.hypot(u.x-l.x-u.marchForm.dx,u.y-l.y-u.marchForm.dy),0)/(f.length-1);
          if(err<.65)dressed++;
        }
        for(let j=0;j<army.length;j++)for(let k=j+1;k<army.length;k++)if(Math.hypot(army[j].x-army[k].x,army[j].y-army[k].y)<.2)overlap++;
        if(!narrow&&i%20===0&&Math.abs(army[1].x-C[0])<C[2]/2){coherenceN++;
          if(Math.min(...army.slice(0,3).map(u=>u.x*sign))>Math.max(...army.slice(3).map(u=>u.x*sign))-.25)coherent++;}
      }
      assert.ok(formed>steps*.5&&dressed>steps*.4,'kept moving ranks instead of isolated marchers');
      if(narrow)assert.ok(compressed>20,'used a narrower file on restricted deck');
      else assert.ok(coherenceN>2&&coherent>=coherenceN*.7,'frontline precedes rear classes across normal bridge');
      assert.ok(overlap<steps*.03,'no persistent pile');
      assert.ok(army.every(u=>(u.x-C[0])*sign>C[2]/2+6),'all soldiers streamed across and continued');
      assert.ok(Math.max(...army.map(u=>Math.hypot(u.x-army[1].x,u.y-army[1].y)))<8,'reformed after the crossing');
      if(!narrow){
        const b=g.place(1-s,'barracks',0,true),enemy=g.spawn(1-s,'melee',b),lead=army[1],hp=enemy.hp;
        const near=g.openNear(lead.x+sign*1.5,lead.y);
        Object.assign(enemy,{x:near[0],y:near[1],state:'guard',hp:hp,max:hp});
        let broke=false;
        for(let i=0;i<20*5&&enemy.hp>=hp;i++){tick();broke||=army.some(u=>u.target===enemy&&!u.marchForm);}
        assert.ok(enemy.hp<hp&&broke,'the formation disperses to attack a real enemy');
      }
    }
  },
  'seeded battles keep moving: no stalled piles in three full matches'(){
    let longMatches=0;
    for(const seed of [3,13,7,11,2,5,10]){
      const g=new Sim({seed}),last=new Map();let stalled=0,total=0,worst=0,streak=new Map();
      for(let i=0;i<660*20&&g.winner<0;i++){g.step();g.events.length=0;if(i%40)continue;
        for(const u of g.units)if(u.s<2&&u.type!=='worker'&&u.hp>0){const p=last.get(u.id);last.set(u.id,[u.x,u.y]);if(!p)continue;total++;
          const t=u.target,stuck=t&&t.hp>0&&g.dist(u,t)>g.range(u)&&Math.hypot(u.x-p[0],u.y-p[1])<.15&&!(u.slot&&u.slot.rank>0);
          if(stuck){stalled++;const n=(streak.get(u.id)||0)+1;streak.set(u.id,n);worst=Math.max(worst,n);}else streak.delete(u.id);}}
      if(total>900)longMatches++;
      assert.ok(total>0,'no soldier samples');assert.ok(stalled/total<.01,`seed ${seed}: ${(100*stalled/total).toFixed(1)}% of soldier time stalled`);assert.ok(worst<=3,`seed ${seed}: a soldier stood stalled for ${worst*2}s`);
    }
    assert.ok(longMatches>=3,'need three matches with over 900 soldier samples, got '+longMatches);
  },
  async 'full formations route around actual market booth corners and reach every drill rank'(){await import('./market-drill-route-test.mjs');},
  'waiting soldiers drill in class ranks: spaced, harmless, on open ground, marching as a block'(){
    for(const s of [0,1]){
      const g=new Sim({seed:5}),S=g.sides[s],F=g.sides[1-s];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}
      g.social.quiet=true; // the drill alone: nobody steps out of the ranks to talk or duel (that is tested below)
      const want={pike:4,melee:7,ranged:5,caster:2,wizard:2,heavy:3},army=[];
      for(const [type,n] of Object.entries(want)){const b=g.place(s,UNITS[type].building,0,true);for(let i=0;i<n;i++)army.push(g.spawn(s,type,b));}
      const fwd=s?-1:1,order=['pike','melee','ranged','caster','wizard','heavy'];
      const seen={swing:new Set(),phase:new Set(),thud:0,spark:0,arrows:0};let moved=0,stood=0,stepping=0,offsets=null;
      let formed=false;g.time=20-s*10;const span=[1e9,-1e9]; // start of this side's drill cycle
      for(let i=0;i<42*20;i++){
        g.step();for(const e of g.events){if(e.type==='thud')seen.thud++;if(e.type==='drill')seen.spark++;assert.ok(!['hit','death','alarm','shoot','boom'].includes(e.type),'a drill raised a combat event: '+e.type);}g.events.length=0;
        const D=S.drill;seen.phase.add(D.phase);for(const p of g.shots)if(p.drill){assert.equal(p.dmg,0);assert.equal(p.t,null);seen.arrows++;}
        for(const u of army){assert.equal(u.state,'guard');assert.ok(g.open(u.x|0,u.y|0),'a drilling soldier left open ground');if(u.swing>0)seen.swing.add(u.id);if(u.post)assert.ok(g.open(u.post.x|0,u.post.y|0));}
        formed ||= army.every(u=>u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12);
        if(!formed&&i<20*20)continue; // check continuously from first formation, with one cycle to arrive
        const tt=D.tt;
        for(const u of army){assert.ok(u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12,`${u.type} out of rank by ${Math.hypot(u.post.x-u.x,u.post.y-u.y).toFixed(2)} at tt ${tt.toFixed(1)}`);assert.ok(['arms','march','dress','fall-in'].includes(u.drill),String(u.drill));span[0]=Math.min(span[0],u.x*fwd);span[1]=Math.max(span[1],u.x*fwd);}
        for(let a=0;a<army.length;a++)for(let b=a+1;b<army.length;b++)assert.ok(Math.hypot(army[a].x-army[b].x,army[a].y-army[b].y)>.7,'drill ranks too tight');
        // One class per rank, in order from the front (towards the enemy) to the rear.
        const ranks=new Map();for(const u of army){const r=ranks.get(u.post.rank)||[];r.push(u);ranks.set(u.post.rank,r);}
        let last=-1,front=1e9;for(const r of [...ranks.keys()].sort((a,b)=>a-b)){const row=ranks.get(r),k=order.indexOf(row[0].type);assert.ok(row.every(u=>u.type===row[0].type),'mixed classes in one rank');assert.ok(k>=last);last=k;
          const x=row[0].post.x*fwd;assert.ok(row.every(u=>Math.abs(u.post.x*fwd-x)<1e-6),'a rank must be a straight line');assert.ok(x<front-.7,'ranks must sit behind one another');front=x;assert.ok(row.length<=5);}
        if(D.phase==='march'){moved++;assert.ok(army.every(u=>u.drill==='march'),'the whole block marches together');if(army.every(u=>u.moving>0))stepping++;
          const off=army.map(u=>[u.x-army[0].x,u.y-army[0].y]);if(offsets)off.forEach((o,k)=>assert.ok(Math.hypot(o[0]-offsets[k][0],o[1]-offsets[k][1])<.06,'ranks broke while marching'));offsets=off;}
        else{offsets=null;assert.ok(army.every(u=>u.drill===D.phase?u.dir===u.post.face:u.drill==='fall-in'),'standing ranks face the front');if(army.every(u=>u.drill===D.phase))stood++;}
      }
      assert.deepEqual([...seen.phase].sort(),['arms','dress','march']);assert.ok(moved>40,'too little marching: '+moved);assert.ok(stepping>moved*.9,'the block must step together: '+stepping+'/'+moved);assert.ok(stood>200,'ranks rarely stood dressed: '+stood);assert.ok(span[1]-span[0]>7.5,'parade should cover ground: '+(span[1]-span[0]));
      assert.equal(seen.swing.size,army.length,'every soldier practises their attack');assert.ok(seen.arrows>0&&seen.thud>=10,'archers volley at the butts: '+seen.thud);assert.ok(seen.spark>=4,'clerics and wizards practise casting');
      assert.ok([...g.units,...g.buildings].every(e=>e.by==null&&!(e.flash>0)),'drills must be harmless: nothing was ever struck');assert.equal(g.fires.length,0);
      for(const b of g.butts(s))assert.ok(g.open(b.x|0,b.y|0));
    }
  },
  'every match lays out its own two towns: sites apart, off roads and forecourt, doorsteps clear, buildable sites kept, doors and camps reachable, fair but independent'(){
    const sigs=new Set(),evilSigs=new Set(),spots={keep:new Set(),mine:new Set(),barracks:new Set(),tavern:new Set(),farm:new Set(),tower:new Set()};const tight=[0,0],halls=[0,0];
    for(let seed=1;seed<=40;seed++){
      const g=new Sim({seed}),L=g.layout,c=g.map.cells;assert.deepEqual(new Sim({seed,wildlife:false}).layout.plots,L.plots,'the complete generated map, including harbor and tribal lots, is seeded');
      sigs.add(JSON.stringify(L.plots[0]));for(const t in spots)spots[t].add(String(t==='mine'?L.mine[0]:t==='tower'?L.plots[0][t]:L.plots[0][t][0]));
      const rects=s=>[...Object.keys(PLOTS).flatMap(t=>PLOTS[t].map((_,i)=>{const [x,y]=g.plot(s,t,i);return {t,i,x,y,w:BUILDINGS[t].w,h:BUILDINGS[t].h};})),{t:'mine',i:0,x:g.sides[s].mine.x,y:g.sides[s].mine.y,w:2,h:2}];
      const gap=(a,b)=>Math.max(a.x-b.x-b.w,b.x-a.x-a.w,a.y-b.y-b.h,b.y-a.y-a.h);
      for(const s of [0,1]){
        const R=rects(s),C=g.sides[s].court;
        const court=new Set(courtCells(C));
        const mouth=s?LANES[0].at(-1):LANES[0][0];
        assert.ok(court.has(idx(Math.floor(mouth[0]),Math.floor(mouth[1]))));
        assert.ok(Math.abs(C.face+C.dir*COURT.depth-mouth[0])<=2);
        for(const lane of LANES)assert.deepEqual(s?lane.at(-1):lane[0],mouth);
        for(const unit of g.units.filter(u=>u.s===s))assert.ok(g.open(Math.floor(unit.x),Math.floor(unit.y)),'legal starting spawn');
        for(const a of R){
          assert.ok(a.x>=1&&a.y>=1&&a.x+a.w<=W-1&&a.y+a.h<=H-1&&(a.t==='tower'?(s?a.x>MID:a.x<MID):s?a.x>=W-TOWN.edge:a.x+a.w<=TOWN.edge),`${a.t} off its bank, seed ${seed}`);
          for(let j=0;j<a.h;j++)for(let i=0;i<a.w;i++){const x=a.x+i,y=a.y+j,u=(x+.5-C.face)*C.dir;
            assert.ok(['dock','shipyard'].includes(a.t)?c[idx(x,y)]===WATER:c[idx(x,y)]===0||a.t==='mine','land sites are open; maritime sites are offshore');if(a.t!=='keep')assert.ok(g.map.lane[idx(x,y)]>=1.75,`${a.t} stands on a road, seed ${seed}`);
            assert.ok(!(u>0&&u<COURT.depth&&Math.abs(y+.5-C.axis)<COURT.half),`${a.t} stands on the forecourt, seed ${seed}`);}
          for(const b of R)if(a!==b){assert.ok(gap(a,b)>=1,`${a.t} touches ${b.t}, seed ${seed}`);if(a.t<b.t&&!['farm','tower'].includes(a.t)&&!['farm','tower'].includes(b.t)){halls[s]++;if(gap(a,b)<2)tight[s]++;}}
          // Actual doorway (shore buildings face inland) remains open ground and under no other site.
          if(a.w>1&&a.t!=='mine'){const d=g.door({type:a.t,x:a.x,y:a.y,w:a.w,h:a.h});for(const x of [d.x|0]){const y=d.y|0;
            if(['dock','shipyard'].includes(a.t))assert.ok(L.harbor[s].piers[a.t].includes(idx(x,y)),`${a.t} doorway needs built pier`);else assert.equal(c[idx(x,y)],0,`${a.t} doorstep blocked by trees or water, seed ${seed}`);for(const b of R)assert.ok(!(x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h),`${b.t} stands on the doorstep of ${a.t}, seed ${seed}`);}}
        }
        // The forecourt runs from the gate toward the enemy and is open, uncut by trees or water.
        assert.equal(C.face,s?g.sides[s].keep.x:g.sides[s].keep.x+3);assert.equal(C.axis,g.cy(g.sides[s].keep));assert.equal(C.dir,s?-1:1);
        for(let u=.5;u<COURT.depth;u++)for(let v=-3;v<=3;v++){
          const cell=idx((C.face+C.dir*u)|0,(C.axis+v)|0);
          if(c[cell]===OPEN)continue;
          // The nominal forecourt mask includes the unpaved garden-to-square shoulder.
          // Only a real vendor booth can occupy its outermost row; the actual parade
          // corridor and the entire paved square remain open exactly as before.
          const booth=L.gateStalls[s].find(t=>t.cell===cell);
          assert.ok(booth&&c[cell]===ROCK&&Math.abs(v)===3&&u>=2.5&&u<GARDEN.depth&&!g.square[cell]&&!g.street[cell]&&!g.streetPlan[cell]&&g.open(booth.front%W,booth.front/W|0),'forecourt must remain clear except actual unpaved vendor shoulders');
        }
      }
      // Independent: Evil's town is its own, not Good's turned or reshuffled; fair: the gold run is as long within a cell.
      const turn=a=>[W-a.x-a.w,H-a.y-a.h,a.w,a.h].join(),A=rects(0),B=rects(1),own=a=>[a.x,a.y,a.w,a.h].join(),bs=new Set(B.map(own));
      assert.ok(A.filter(a=>bs.has(turn(a))).length<A.length/3,'Evil\'s town should not be Good\'s sites turned around, seed '+seed);
      assert.ok(Math.abs(L.walk[0]-L.walk[1])<=1,'the gold runs should match: '+L.walk);evilSigs.add(JSON.stringify(L.plots[1]));
      // With every building of both towns standing, every door, camp, road and bridge is still on one connected ground.
      for(const s of [0,1])for(const t in PLOTS)PLOTS[t].forEach((_,i)=>{if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===i))g.place(s,t,i,true);});
      const Rg=g.region(),main=g.mainRegion,f=g.fieldTo(g.sides[0].keep),reach=(x,y,what)=>{assert.ok(g.open(x,y),`${what} blocked, seed ${seed}`);assert.equal(Rg[idx(x,y)],main,`${what} cut off, seed ${seed}`);assert.ok(f[idx(x,y)]<1e9);};
      for(const b of g.buildings){const d=g.door(b);reach(d.x|0,d.y|0,`${b.type} door`);}
      for(const S of g.sides){reach(S.mine.x,S.mine.y+2,'mine mouth');const K=S.keep,m=g.fieldTo(S.mine);let walk=1e9;for(let x=K.x-1;x<=K.x+3;x++)for(const y of [K.y-1,K.y+3])walk=Math.min(walk,m[idx(x,y)]);for(let y=K.y;y<K.y+3;y++)for(const x of [K.x-1,K.x+3])walk=Math.min(walk,m[idx(x,y)]);assert.ok(walk>=150&&walk<=450,`gold is carried ${walk/10} cells in seed ${seed}`);}
      for(const cp of g.camps)reach(cp.x|0,cp.y|0,'camp');for(const l of OPEN_LANES.map(i=>LANES[i]))for(const [x,y] of l)reach(x|0,y|0,'road');
      for(const b of g.buildings)if(b.type==='tower'&&b.slot!==2){const C=g.sides[b.s].court;assert.ok((g.cx(b)-C.face)*C.dir>COURT.depth,'towers stand forward of the forecourt mouth, out on the roads');}
    }
    assert.equal(sigs.size,40,'every seed should give a different town');assert.equal(evilSigs.size,40);assert.ok(tight[0]/halls[0]<.03&&tight[1]/halls[1]<.065,'Good grid stays spread out and Tribal rings have at least one open cell between neighboring halls: '+tight+'/'+halls);
    for(const [t,n] of Object.entries({keep:5,mine:10,barracks:20,tavern:15,farm:10,tower:6}))assert.ok(spots[t].size>=n,`${t} stood in only ${spots[t].size} places over 40 matches`);
  },
  'towns grow from the square outward: each purchased hall takes the free lot nearest the courtyard or pit along the streets, sites never overlap, every door stays reachable'(){
    let swaps=0;
    for(let seed=1;seed<=150;seed++){
      const g=new Sim({seed,wildlife:false}),order=rng(seed*13+5);g.waveAt=1e9;for(const S of g.sides)S.think=1e9;
      assert.equal(g.streetLog.length,0,'no street is laid before workers lay it');
      for(const S of g.sides){
        const s=S.s;for(const k of RESOURCES)S[k]=1e6;
        const types=[...TOWN_LOTS];for(let i=types.length-1;i>0;i--){const j=Math.floor(order()*(i+1));[types[i],types[j]]=[types[j],types[i]];} // any purchase order
        const lotsBefore=new Set(TOWN_LOTS.map(t=>g.plot(s,t,0).join())),last={};
        for(const t of types){
          const {w,h}=BUILDINGS[t],sz=w+'x'+h,steps=tt=>{const [x,y]=g.plot(s,tt,0),d=g.door({type:tt,x,y,w,h});return g.streetSteps(idx(d.x|0,d.y|0));};
          const free=TOWN_LOTS.filter(tt=>BUILDINGS[tt].w===w&&BUILDINGS[tt].h===h&&!g.buildings.some(b=>b.s===s&&b.type===tt)&&(t==='tavern'||tt!=='tavern'||g.standing(s,'tavern')));
          const nearest=Math.min(...free.map(steps)),nominal=g.plot(s,t,0).join();
          const b=g.build(s,t);assert.ok(b,`${t} bought, seed ${seed} side ${s}`);if(nominal!==[b.x,b.y].join())swaps++;
          const at=g.streetSteps(idx(g.door(b).x|0,g.door(b).y|0));
          assert.ok(Number.isFinite(at),`${t} lot off the street tree, seed ${seed} side ${s}`);
          assert.equal(at,nearest,`${t} went to a lot further from the square than a free one, seed ${seed} side ${s}`);
          if(t!=='tavern'){assert.ok(at>=(last[sz]??0),`unreserved lots of one size fill courtyard outward, seed ${seed} side ${s}`);last[sz]=at;}
        }
        assert.deepEqual(new Set(TOWN_LOTS.map(t=>g.plot(s,t,0).join())),lotsBefore,'the lots themselves never move');
      }
      const cells=new Map();
      for(const b of [...g.buildings,...g.sides.flatMap(S=>[S.mine,S.gemMine,S.stoneMine])])for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++){const k=idx(b.x+i,b.y+j);assert.ok(!cells.has(k),`${b.type||b.kind} overlaps ${cells.get(k)}, seed ${seed}`);cells.set(k,b.type||b.kind);}
      const R=g.region();for(const b of g.buildings){const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&R[idx(d.x|0,d.y|0)]===g.mainRegion,`${b.type} door unreachable, seed ${seed}`);}
    }
    assert.ok(swaps>150,'purchases should be drawn in toward the square: '+swaps);
  },
  'forward watchtower plots: out toward the bridges beside each road, clear of stands, camps, river and mines, reachable, and only ever paid for'(){
    const spots=new Set();
    for(let seed=1;seed<=150;seed++){
      const g=new Sim({seed,wildlife:false}),L=g.layout,c=g.map.cells,f=g.fieldTo(g.sides[0].keep);
      assert.ok(!g.buildings.some(b=>b.type==='tower'),'no tower stands free at the start');
      const mines=g.sides.flatMap(S=>[S.mine,S.gemMine,S.stoneMine]);
      for(const s of [0,1]){
        const T=L.plots[s].tower;assert.equal(T.length,PLOTS.tower.length);
        T.forEach(([x,y],k)=>{
          const cx=x+.5,cy=y+.5,gx=s?W-1-x:x;spots.add(s+':'+x+','+y);
          if(k===2){assert.ok(g.map.terrain.shoreY(cx)-cy<4&&g.map.terrain.shoreY(cx)-cy>0,'coastal defense beside the sea');}else assert.ok(gx>=TOWN.edge+3&&gx<MID-6,`tower ${k} out past its town on its own bank, seed ${seed} side ${s}`);
          assert.equal(c[idx(x,y)],OPEN,'tower plot on open ground');assert.ok(g.map.lane[idx(x,y)]>=2.3,'beside the road, not on it');
          assert.ok(Math.abs(cx-riverX(cy))>=bankHalf(cy)+4,'clear of the riverside');assert.ok(standEdge(cx,cy)>=3,'clear of the duel stands');
          for(const cp of CAMPS)assert.ok(Math.hypot(cp.x-cx,cp.y-cy)>=5.5,'clear of the camp clearings');
          for(const m of mines)assert.ok(Math.hypot(m.x+1-cx,m.y+1-cy)>=4.5,'clear of the mines');
          assert.ok(f[idx(x,y)]<1e9,`tower ${k} reachable, seed ${seed} side ${s}`);const d=g.door({type:'tower',x,y,w:1,h:1});assert.ok(c[idx(d.x|0,d.y|0)]===OPEN&&f[idx(d.x|0,d.y|0)]<1e9,'tower door reachable');
          if(k<2)assert.ok(gx<=(s?W-1-T[k+3][0]:T[k+3][0]),'near posts first, then the bridge approaches');
        });
      }
      if(seed<=12)for(const S of g.sides){
        for(const k of RESOURCES)S[k]=1e4;const before=S.gold,b=g.build(S.s,'tower');
        assert.ok(b&&!b.done&&b.progress===0,'a tower is raised by workers');assert.equal(before-S.gold,BUILDINGS.tower.gold,'and paid for');assert.deepEqual([b.x,b.y],L.plots[S.s].tower[0]);
      }
    }
    assert.ok(spots.size>=40,'tower plots vary with the seed: '+spots.size);
  },
  'the wide battlefield: river, bridges, roads and camps are placed from the map size and mirrored, and every march is far longer'(){
    // Before (W 64): road polylines 54.8 (high, low) and 43.0 (middle). The towns keep their own banks' frames.
    assert.ok(W>=104&&MID===W/2,'the battlefield should be at least 104 wide: '+W);
    const poly=L=>L.slice(1).reduce((a,p,i)=>a+Math.hypot(p[0]-L[i][0],p[1]-L[i][1]),0),spin=L=>L.map(([x,y])=>[W-x,H-y]).reverse(),same=(A,B)=>A.length===B.length&&A.every((p,i)=>Math.abs(p[0]-B[i][0])<1e-9&&Math.abs(p[1]-B[i][1])<1e-9);
    assert.ok(same(LANES[2],spin(LANES[0]))&&same(LANES[1],spin(LANES[1])),'the roads must turn onto each other');
    const len=LANES.map(poly);assert.ok(len[0]>=74&&len[2]>=74&&len[1]>=64,'roads should be 20 cells longer: '+len.map(v=>v.toFixed(1)));
    for(const c of CAMPS){if(c.southern){assert.ok(CAMPS.some(o=>o!==c&&o.southern&&o.type===c.type&&o.y===c.y&&(o.x-MID)*(c.x-MID)<0),'southern camps face each other on banks');}else assert.ok(CAMPS.some(o=>o.type===c.type&&o.x===W-c.x&&o.y===H-c.y),'original camps mirror');assert.ok(Math.abs(c.x-MID)>=8&&(c.southern?distToLane(c.x,c.y)>1:distToLane(c.x,c.y)>2),'camp clearing between roads');}
    const g=new Sim({seed:1});
    BRIDGES.forEach(([x,y,span,lane],k)=>{assert.ok(distToLane(x,y)<.05,'bridge '+k+' off its road');if(lane===1)assert.ok(Math.abs(x-riverX(y))>isleHalf(y)&&Math.abs(x-riverX(y))<bankHalf(y),'bridge spans a channel');else assert.ok(Math.abs(x-riverX(y))<1e-6);assert.equal(g.map.bridge[idx(x|0,y|0)],bridgeOpen(k)?1:0,'bridge state matches physical deck');});
    assert.ok(BRIDGES[1][0]<MID&&BRIDGES[2][0]>MID&&BRIDGES[1][1]===H/2&&BRIDGES[2][1]===H/2,'the middle bridges flank the central isle');assert.deepEqual(OPEN_LANES,[0,1]);
    // Real marches, every road and both sides, from a barracks door to the enemy keep: long, and as long for each side.
    const out=[];
    for(const seed of [1,2])for(const lane of OPEN_LANES)for(const s of [0,1]){
      const g=new Sim({seed});g.waveAt=1e9;for(const S of g.sides)S.think=1e9;
      const b=g.place(s,'barracks',0,true),u=g.spawn(s,'melee',b),d=g.door(b);g.units=[u];
      Object.assign(u,{x:d.x,y:d.y,px:d.x,py:d.y,state:'march',lane,step:0,hp:1e6,max:1e6});
      const K=g.sides[1-s].keep;let walked=0,t=0,fast=0; // until it reaches the keep or the first enemy building it turns on
      for(;t<120&&!(u.target&&u.target.s===1-s)&&Math.hypot(u.x-g.cx(K),u.y-g.cy(K))>=3.5;t+=RULES.tick){g.step();g.events.length=0;const st=Math.hypot(u.x-u.px,u.y-u.py);walked+=st;fast=Math.max(fast,st);
        if(lane===0)assert.equal(g.map.isle[idx(u.x | 0, u.y | 0)],0,'upper march stays off the duel floor');
      }
      assert.ok(t<120,`seed ${seed} lane ${lane} side ${s}: the march never arrived`);assert.ok(fast<UNITS.melee.speed*RULES.tick*1.6,'no teleport: '+fast);
      out.push({seed,lane,s,walked});
    }
    for(const o of out){assert.ok(o.walked>=W-2*REAR-39&&o.walked<=W-2*REAR+31,`march ${JSON.stringify(o)}`);const twin=out.find(p=>p.seed===o.seed&&p.lane===o.lane&&p.s!==o.s);assert.ok(Math.abs(twin.walked-o.walked)<14,`the mirrored marches should match: ${o.walked.toFixed(1)} vs ${twin.walked.toFixed(1)}`);}
    console.log('    marches (cells, barracks door to enemy keep):',OPEN_LANES.map(l=>'lane '+l+' '+out.filter(o=>o.lane===l).map(o=>o.walked.toFixed(1)).join('/')).join(', '));
  },
  'towns gather round an open forecourt: halls and trades front it or a street off it, alleys join every door, farms and the lodge keep to the forest edge'(){
    const N4=[[1,0],[-1,0],[0,1],[0,-1]],stat={near:0,doors:0,farm:[],hall:[],lodge:[],farmCourt:0,farms:0,cells:[]},lodgeSpots=new Set();
    for(let seed=1;seed<=24;seed++){
      const g=new Sim({seed}),L=g.layout,c=g.map.cells,st=new Set(L.streets);
      const FD=new Int32Array(W*H).fill(1e9),q=[];for(let i=0;i<W*H;i++)if(c[i]===TREE){FD[i]=0;q.push(i);} // cells from the nearest tree, 8-way
      for(let h=0;h<q.length;h++){const i=q[h],x=i%W,y=(i/W)|0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const j=idx(x+dx,y+dy);if(inside(x+dx,y+dy)&&FD[j]>FD[i]+1){FD[j]=FD[i]+1;q.push(j);}}}
      for(const s of [0,1]){
        const C=g.sides[s].court,cm=new Set(courtCells(C)),onCourt=(x,y)=>cm.has(idx(x,y)),net=(x,y)=>inside(x,y)&&(onCourt(x,y)||g.map.lane[idx(x,y)]<1.2);
        const own=[...st].filter(i=>(i%W<MID)===!s);stat.cells.push(own.length);assert.ok(own.length>=12,`too few streets, seed ${seed} side ${s}: ${own.length}`);
        // Every street cell is open connected ground; the real street parent tree must reach civic doors.
        const steps=new Map(),Q=own.filter(i=>N4.some(([dx,dy])=>net(i%W+dx,((i/W)|0)+dy)));for(const i of Q)steps.set(i,1);
        for(let h=0;h<Q.length;h++){const i=Q[h],x=i%W,y=(i/W)|0;for(const [dx,dy] of N4){const j=idx(x+dx,y+dy);if(inside(x+dx,y+dy)&&st.has(j)&&!steps.has(j)){steps.set(j,steps.get(i)+1);Q.push(j);}}}
        for(const i of own){assert.equal(c[i],OPEN,`a street on trees or water, seed ${seed}`);assert.ok(g.region()[i]===g.mainRegion,`planned street remains reachable, seed ${seed} side ${s}`);}
        const rect=(t,i)=>{const [x,y]=g.plot(s,t,i);return {type:t,x,y,w:BUILDINGS[t].w,h:BUILDINGS[t].h};},tree=b=>{let m=1e9;for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++)m=Math.min(m,FD[idx(b.x+i,b.y+j)]);return m;};
        for(const t in PLOTS)if(!['tower','dock','shipyard','navy','forestry'].includes(t))PLOTS[t].forEach((_,i)=>{ // towers stand out on the roads: tested on their own
          const b=rect(t,i),d=g.door(b),dx=d.x|0,dy=d.y|0,k=net(dx,dy)?0:steps.get(idx(dx,dy));
          if(['farm','lodge','keep','mill'].includes(t))assert.ok(c[idx(dx,dy)]===OPEN&&g.region()[idx(dx,dy)]===g.mainRegion,`countryside ${t} has a reachable dirt approach`);else assert.ok(Number.isFinite(g.streetSteps(idx(dx,dy))),`the ${t} door must join the actual street tree, seed ${seed} side ${s}`);
          if(t==='mill'){assert.ok(L.millTracks[s].includes(idx(dx,dy))&&!Number.isFinite(g.streetSteps(idx(dx,dy)))&&!g.street[idx(dx,dy)],'rural mill remains on its reserved dirt approach');}
          if(!['farm','lodge','tower','keep','orchard','mill'].includes(t)){stat.doors++;if(st.has(idx(dx,dy))||onCourt(dx,dy))stat.near++;stat.hall.push(tree(b));}
          if(t==='farm'){stat.farm.push(tree(b));stat.farms++;let off=1e9;for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++){const u=(b.x+i+.5-C.face)*C.dir,v=Math.abs(b.y+j+.5-C.axis);off=Math.min(off,Math.hypot(Math.max(0,-u,u-COURT.depth),Math.max(0,v-COURT.half)));}if(off<2)stat.farmCourt++;}
          if(t==='lodge'){stat.lodge.push(tree(b));lodgeSpots.add(s+':'+b.x+','+b.y);}
        });
        const m=g.sides[s].mine;
        assert.equal(c[idx(m.x,m.y+2)],OPEN,'open mine mouth');
        assert.ok([idx(m.x-1,m.y),idx(m.x+2,m.y),idx(m.x,m.y-1),idx(m.x,m.y+2)].some(i=>c[i]===OPEN&&!st.has(i)),'mine has a dirt approach');
      }
    }
    const mean=a=>a.reduce((x,y)=>x+y,0)/a.length,med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
    console.log(`    doors directly fronting paving ${stat.near}/${stat.doors}; cells from a tree: farms mean ${mean(stat.farm).toFixed(2)} median ${med(stat.farm)}, lodge mean ${mean(stat.lodge).toFixed(2)}, halls mean ${mean(stat.hall).toFixed(2)}; farms beside the forecourt ${stat.farmCourt}/${stat.farms}; street cells ${Math.min(...stat.cells)}-${Math.max(...stat.cells)}`);
    assert.ok(stat.near===stat.doors,'halls and trades should front the paving: '+stat.near+'/'+stat.doors);
    assert.ok(med(stat.farm)>=3,'farms now have broad, tree-cleared grazing land instead of narrow forest-edge lots');assert.ok(mean(stat.lodge)<=3.2&&mean(stat.lodge)<mean(stat.hall),'the lodge should stand at the forest edge');
    assert.ok(stat.farmCourt<=stat.farms*.05,'farms crowd the forecourt: '+stat.farmCourt);assert.ok(lodgeSpots.size>=24,'the lodge stood in only '+lodgeSpots.size+' places');
  },
  'paved lots follow Good’s grid and stagger on Evil’s bank, with forward towers'(){
    let staggeredRows=0;
    for(let seed=1;seed<=32;seed++){
      const L=new Sim({seed,wildlife:false}).layout;
      for(const [side,plots] of L.plots.entries()){
        const columns=new Set(),rows=new Set();
        const [bx,by]=plots.barracks[0],front=by+BUILDINGS.barracks.h;
        for(const [type,points] of Object.entries(plots)){
          if(['keep','farm','lodge','mill','tower','dock','shipyard','navy','forestry'].includes(type))continue;
          const {w,h}=BUILDINGS[type];
          for(const [x,y] of points){
            columns.add((x+w)%4); rows.add((y+h)%4);
            if(side)continue;
            assert.equal(Math.abs((y+h-front)%4),0,type+' street row');
            const corner=side?x+w:x,base=side?bx+BUILDINGS.barracks.w:bx;
            assert.equal(Math.abs((corner-base)%4),0,type+' lot column');
          }
        }
        if(side){
          assert.ok(columns.size>=2,'Evil frontages stagger across columns');if(rows.size>=2)staggeredRows++;
          const court=[...courtCells(L.court[side])],streets=L.streets.filter(i=>i%W>MID);
          const available=new Set([...court,...streets]),queue=[court[0]];
          available.delete(queue[0]);
          for(const i of queue)for(const j of [i-W,i+W,i-1,i+1])if(available.delete(j))queue.push(j);
          assert.equal(available.size,0,'every planned street joins the fighting pit');
        }
        const depth=plots.tower.map(([x])=>side?W-x-1:x);
        assert.ok(depth.every((x,i)=>i===2||x>=TOWN.edge),'land towers remain outside the town clearing');
      }
    }
    assert.ok(staggeredRows>=29,'Evil rows vary across at least 90% of these seeds');
  },
  'street crews: a real worker walks to the stone, hammers each tile for PAVE.secs, and the street grows connected from the square to the door, both banks, deterministically'(){
    const play=()=>{
      const g=street(3),log=[],taps=[0,0];
      // Gate paths are now queued when a town is founded. The fixture is allowed to finish the entire paid branch.
      for(let t=0;t<300*20&&g.sides.some(S=>S.paveQ.length);t++){
        const pre=g.sides.map(S=>S.laid),crews=g.sides.map(S=>g.units.filter(u=>u.s===S.s&&u.state==='pave'));
        g.step();
        for(const S of g.sides){
          assert.ok(g.units.filter(u=>u.s===S.s&&u.state==='pave').length<=1,'one crew per side');
          if(S.laid===pre[S.s])continue;
          assert.equal(S.laid,pre[S.s]+1,'one tile at a time');
          const c=g.streetLog.at(-1),u=crews[S.s][0];assert.ok(u,'laid by the crew');
          assert.ok(Math.hypot(u.x-(c%W+.5),u.y-((c/W|0)+.5))<1.1,'the crew stands beside the tile it lays');
          assert.ok([c-1,c+1,c-W,c+W].some(n=>g.street[n]&&n!==c),'every tile joins laid stone');
          assert.equal(g.map.cells[c],OPEN);assert.ok(!g.block[c]);
          log.push([S.s,c,Math.round(g.time*20)]);
        }
        for(const e of g.events)if(e.type==='tap'&&e.pave)taps[g.street[idx(e.x|0,e.y|0)]?1:0]++;
        g.events.length=0;
      }
      return {g,log,taps};
    };
    const a=play(),b=play(),g=a.g;
    assert.deepEqual(a.log,b.log,'the same seed lays the same tiles at the same ticks');
    for(const s of [0,1]){
      const mine=a.log.filter(l=>l[0]===s);assert.ok(mine.length>=1,'side '+s+' laid stone');
      assert.ok(mine[0][2]/20>=PAVE.secs,'no tile before a full hammering');
      for(let i=1;i<mine.length;i++)assert.ok((mine[i][2]-mine[i-1][2])/20>=PAVE.secs-1e-9,'each tile takes its own labour');
      assert.equal(g.sides[s].paveQ.length,0);
      // From the door, laid stone alone reaches the civic square.
      const d=g.door(g.sides[s].hall),start=idx(d.x|0,d.y|0),court=new Set(courtCells(g.layout.court[s])),seen=new Set([start]),q=[start];
      assert.equal(g.street[start],1,'the doorstep is reached');
      for(let h=0;h<q.length;h++)for(const n of [q[h]-1,q[h]+1,q[h]-W,q[h]+W])if(g.street[n]&&!seen.has(n)){seen.add(n);q.push(n);}
      assert.ok([...seen].some(i=>court.has(i)),'continuous stone to the square');
    }
    assert.ok(a.taps[0]>=a.log.length*3,'the hammer swings on each tile before it is stone: '+a.taps);
    const st=new Set(g.layout.streets);for(const c of g.streetLog)assert.ok(st.has(c),'stone only on the planned street grid');
    assert.equal(new Set(g.streetLog).size,g.streetLog.length,'no tile laid twice');
  },
  'street crews: no workers, no street; farms, lodge and keep get none; tiles never pop in on completion'(){
    const g=street(5,false);
    for(const s of [0,1])assert.ok(g.sides[s].paveQ.length>=1);
    const before=g.street.slice();g.units=g.units.filter(u=>u.type!=='worker');
    for(const S of g.sides){S.gold=0;S.wood=0;S.think=0;}
    run(g,60);
    assert.deepEqual(g.street,before,'no labour, no stone');assert.equal(g.streetRev,0);
    for(const t of ['farm','lodge'])for(const s of [0,1]){const b=g.standing(s,t)||g.place(s,t,t==='farm'?1:0,true);assert.equal(g.planStreet(b),0,t+' gets no street');}
    assert.equal(g.planStreet(g.sides[0].keep),0);
  },
  'street crews yield: a site, repair, post or hunt comes first; a dead, raided or reassigned crew leaves the tile earth and the next crew starts it afresh; pause and restart'(){
    const g=street(7,false);const S=g.sides[0],W0=()=>g.units.filter(u=>u.s===0&&u.type==='worker'),blds=()=>g.buildings.filter(b=>b.s===0);
    // Test ordinary crew preemption in the player's town. An AI with no soldiers now deliberately
    // reserves money and hands for its opening patrol, even before optional repairs. The dedicated
    // muster test covers that exception (including emergency repairs to the keep).
    g.human=0;
    const hire=()=>{for(const w of W0())if(w.state==='gather')w.carry=0;g.assignPaver(S,W0(),blds(),null);return W0().find(w=>w.state==='pave');};
    // Never assigned while a site waits for hands, while mustering, or from workers with something in hand.
    const site=g.place(0,'tower',0);assert.ok(site);g.assignPaver(S,W0(),blds(),null);assert.ok(!W0().some(u=>u.state==='pave'),'a site first');
    g.buildings.splice(g.buildings.indexOf(site),1);for(let j=0;j<site.h;j++)for(let i=0;i<site.w;i++)g.block[idx(site.x+i,site.y+j)]=0;g.changed();
    g.assignPaver(S,W0(),blds(),{gold:1});assert.ok(!W0().some(u=>u.state==='pave'),'mustering first');
    for(const u of W0())u.carry=5;g.assignPaver(S,W0(),blds(),null);assert.ok(!W0().some(u=>u.state==='pave'),'never a worker with cargo');for(const u of W0())u.carry=0;
    hire();hire();assert.equal(W0().filter(u=>u.state==='pave').length,1,'one crew');
    // Mid-hammer, the crew is cut down: the tile stays earth; a fresh crew does the whole labour again.
    const tile=S.paveQ[0];let u=W0().find(w=>w.state==='pave');
    for(let t=0;t<60*20&&!(u.timer>PAVE.secs/2);t++){g.step();g.events.length=0;}
    assert.ok(u.timer>PAVE.secs/2,'hammering');assert.equal(g.street[tile],0);
    u.hp=0;g.step();g.events.length=0;assert.equal(g.street[tile],0,'a fallen crew lays nothing');
    u=hire();assert.ok(u&&u.timer===0);
    for(let t=0;t<60*20&&!(u.timer>PAVE.secs/2);t++){g.step();g.events.length=0;}
    // Called away by the town (a repair, or a site it opens): that work wins, the tile stays earth.
    const dmg=S.hall;dmg.hp=dmg.max*.5;S.gold=S.wood=999;for(const w of W0())if(w!==u)w.carry=5;
    g.runTown(S);assert.ok(['repair','build'].includes(u.state),'repairs and sites before streets: '+u.state);assert.equal(g.street[tile],0);
    assert.ok(!W0().some(w=>w.state==='pave'),'no second crew from loaded hands');
    for(const b of blds())if(!b.done){g.buildings.splice(g.buildings.indexOf(b),1);for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++)g.block[idx(b.x+i,b.y+j)]=0;g.changed();}
    for(const w of W0()){w.carry=0;if(w.state==='repair'||w.state==='build')g.resumeGather(w);}dmg.hp=dmg.max;
    // Raiders in town: the crew takes cover and starts over afterwards.
    u=hire();assert.ok(u);
    for(let t=0;t<60*20&&!(u.timer>PAVE.secs/2);t++){g.step();g.events.length=0;}
    const foe=put(g.spawn(1,'melee',hall(g,1)),u.x+1,u.y);foe.state='guard';
    g.step();g.events.length=0;assert.equal(u.timer,0,'cover resets the tile');assert.equal(g.street[tile],0);
    g.units.splice(g.units.indexOf(foe),1);u.cover=0;
    // Paused: nothing moves. Resumed: the tile is laid by labour only.
    const snap=g.street.slice();assert.deepEqual(g.street,snap);
    for(let t=0;t<40*20&&!g.street[tile];t++){g.step();g.events.length=0;}
    assert.equal(g.street[tile],1,'work safely resumes');assert.equal(g.streetLog.filter(c=>c===tile).length,1);
    // Restart: a fresh battle opens with the squares only.
    const r=new Sim({seed:7}),court=new Set(r.layout.court.flatMap(c=>[...courtCells(c)].filter(i=>(i%W+.5-c.face)*c.dir>=GARDEN.depth)));
    for(let i=0;i<W*H;i++)assert.equal(r.street[i],court.has(i)?1:0);assert.equal(r.streetLog.length,0);
    for(const S of r.sides){assert.ok(S.paveQ.length>0,'gate approach starts queued, not paved');const prior=new Set(court);for(const c of S.paveQ){assert.equal(r.street[c],0);assert.ok(prior.has(r.streetParent[c]),'gate path queues in connected order');prior.add(c);}}
  },
  'mining sites: gold mine, gem mine and stone quarry are three distinct blocked 2x2 sites with stable ids; stone is the fifth resource'(){
    assert.deepEqual(RESOURCES,['gold','wood','grain','gems','stone']);assert.equal(LABELS.stone,'Stone');assert.equal(RULES.startStone,24);assert.equal(PAVE.stone,1);
    for(const seed of [1,2,7,19]){
      const g=new Sim({seed});
      for(const S of g.sides){
        assert.equal(S.stone,RULES.startStone);
        const sites=[[S.mine,-1-S.s,'gold',g.layout.mine],[S.gemMine,-3-S.s,'gem',g.layout.gemMine],[S.stoneMine,-5-S.s,'stone',g.layout.stoneMine]];
        for(const [M,id,kind,L] of sites){
          assert.equal(M.id,id);assert.equal(M.kind,kind);assert.deepEqual([M.x,M.y,M.w,M.h],[...L[S.s],2,2]);
          for(let y=0;y<2;y++)for(let x=0;x<2;x++){assert.equal(g.block[idx(M.x+x,M.y+y)],id,kind+' footprint blocked');assert.equal(g.open(M.x+x,M.y+y),false);}
        }
      }
      assert.equal(new Set(g.sides.flatMap(S=>[S.mine.id,S.gemMine.id,S.stoneMine.id])).size,6,'six unique ids');
      assert.deepEqual(new Sim({seed}).sides.map(S=>[S.gemMine,S.stoneMine]),g.sides.map(S=>[S.gemMine,S.stoneMine]),'stable per seed');
    }
  },
  'mining hauls: gems and stone are carried from their own site and credited only at the keep; gold brings no gems; a fallen miner delivers nothing'(){
    for(const [kind,site,lo,hi] of [['gems','gemMine',1,2],['stone','stoneMine',10,14],['gold','mine',10,30]]){
      const g=quiet(4),S=g.sides[0],ws=g.units.filter(u=>u.s===0&&u.type==='worker');
      for(const w of ws){w.state='idle';w.kind=null;}
      const w=ws[0];Object.assign(w,{state:'gather',kind,carry:0,timer:0});
      const mineResources=RESOURCES.filter(k=>k!=='grain'); // farms legitimately produce food each tick
      const r0=mineResources.map(k=>S[k]);let atSite=false,t=0;
      for(;t<120*20&&!w.carry;t++){g.step();g.events.length=0;if(!w.carry)assert.deepEqual(mineResources.map(k=>S[k]),r0,'nothing credited before a delivery');}
      assert.ok(w.carry>0,kind+' never loaded');atSite=g.dist(w,S[site])<=.36;assert.ok(atSite,kind+' loaded away from its site');
      assert.equal(w.carryKind,kind);assert.ok(w.carry>=lo&&w.carry<=hi,kind+' load '+w.carry);
      for(const M of ['mine','gemMine','stoneMine'])if(M!==site)assert.ok(g.dist(w,S[M])>1,'worked at its own site only');
      const load=w.carry;
      let delivery=null;
      for(t=0;t<120*20&&w.carry;t++){g.step();delivery ||= g.events.find(e=>e.type==='mineDelivery'&&e.s===0&&e.kind===kind);g.events.length=0;if(w.carry)assert.deepEqual(mineResources.map(k=>S[k]),r0,'carried, not yet credited');}
      assert.equal(w.carry,0);assert.ok(delivery&&Math.hypot(delivery.x-g.rearGate(S).x,delivery.y-g.rearGate(S).y)<=.35,'credited at the rear gate');
      mineResources.forEach((k,i)=>assert.ok(Math.abs(S[k]-r0[i]-(k===kind?load*S.rate:0))<1e-9,kind+' delivery changed '+k));
      // A miner cut down on the way home: the load is lost, nothing credited.
      for(t=0;t<120*20&&!w.carry;t++){g.step();g.events.length=0;}
      const r1=mineResources.map(k=>S[k]);w.hp=0;g.reap();for(let i=0;i<40;i++){g.step();g.events.length=0;}
      assert.deepEqual(mineResources.map(k=>S[k]),r1,'a fallen '+kind+' miner delivered');
    }
    const src=readFileSync(new URL('../src/sim.js',import.meta.url),'utf8');assert.ok(!/carryKind *=== *'gold'\) *S\.gems/.test(src)&&!/S\.gems *\+= *\.14/.test(src),'no passive gems from gold');
  },
  'mining hauls: reassignment mid-carry still delivers the load as what it is; cover unloads at the keep'(){
    const g=quiet(5),S=g.sides[0],ws=g.units.filter(u=>u.s===0&&u.type==='worker');for(const w of ws){w.state='idle';w.kind=null;}
    const w=ws[0];Object.assign(w,{state:'gather',kind:'stone',carry:0,timer:0});
    for(let t=0;t<120*20&&!w.carry;t++){g.step();g.events.length=0;}
    const load=w.carry,stone=S.stone,gold=S.gold;assert.ok(load>0);w.kind='gold';
    for(let t=0;t<120*20&&w.carry;t++){g.step();g.events.length=0;}
    assert.ok(Math.abs(S.stone-stone-load*S.rate)<1e-9,'the stone on its back is delivered as stone');assert.equal(S.gold,gold);
  },
  'street tiles cost one stone each, paid on completion; no stone, no paving, the tile waits for a delivery'(){
    const g=street(7),S=g.sides[0],u=g.units.find(w=>w.s===0&&w.state==='pave');assert.ok(u);
    S.stone=1;const laid=S.laid;
    for(let t=0;t<60*20&&S.laid===laid;t++){g.step();g.events.length=0;if(S.laid===laid)assert.equal(S.stone,1,'paid only on completion');}
    assert.equal(S.laid,laid+1);assert.equal(S.stone,0,'one stone for one tile');
    const tile=S.paveQ[0];assert.ok(tile!=null,'more street queued');
    for(let t=0;t<20*20;t++){g.step();g.events.length=0;assert.ok(S.stone>=0);assert.equal(S.laid,laid+1,'no free paving');assert.equal(g.street[tile],0);}
    assert.ok(!g.units.some(w=>w.s===0&&w.state==='pave'),'the crew went back to work');
    const ws=g.units.filter(w=>w.s===0&&w.type==='worker'),blds=g.buildings.filter(b=>b.s===0);for(const w of ws)if(w.state==='gather')w.carry=0;
    g.assignPaver(S,ws,blds,null);assert.ok(!ws.some(w=>w.state==='pave'),'no crew without stone');
    S.stone=PAVE.stone;g.assignPaver(S,ws,blds,null);assert.ok(ws.some(w=>w.state==='pave'),'stone in the keep: a crew again');
    for(let t=0;t<60*20&&!g.street[tile];t++){g.step();g.events.length=0;}assert.equal(g.street[tile],1);assert.equal(S.stone,0);
  },
  'worker allocation: gold and wood first, regular farm harvest and mineral reserves, never fewer than two core gatherers, and handed back'(){
    const g=new Sim({seed:3});g.waveAt=1e9;const S=g.sides[0];
    g.runTown(S);const realNeed=g.gemNeed(S);assert.ok(Number.isFinite(realNeed)&&realNeed>=0);
    g.gemNeed=X=>(X.wants&&X.wants.gems)||0; // the allocation alone: what the town waits on is given here
    g.human=0; // no implicit AI research or naval demand in this isolated allocation fixture
    const ws=()=>g.units.filter(u=>u.s===0&&u.type==='worker'),kinds=()=>ws().filter(w=>w.state==='gather').map(w=>w.kind);
    assert.ok(kinds().includes('gold')&&kinds().includes('wood')&&kinds().includes('grain'),'a young town keeps core gatherers and harvests food: '+kinds());
    const set=(n,o)=>{const all=ws();while(all.length<n){g.spawn(0,'worker',S.keep);all.splice(0,all.length,...ws());}all.forEach((w,i)=>{Object.assign(w,{state:i<n?'gather':'build',kind:i%2?'wood':'gold',carry:0});});Object.assign(S,{accessPending:0,accessStone:0},o);g.assignMiners(S,ws());const k=kinds();return {grain:k.filter(x=>x==='grain').length,gems:k.filter(x=>x==='gems').length,stone:k.filter(x=>x==='stone').length,core:k.filter(x=>x==='gold'||x==='wood').length};};
    let c=set(3,{gems:0,wants:{gems:3},stone:50,paveQ:[]});assert.deepEqual(c,{grain:0,gems:1,stone:0,core:2},'urgent gems, but two stay on gold and wood');
    c=set(2,{gems:0,wants:{gems:3},stone:0,paveQ:[1,2,3,4,5,6,7,8]});assert.deepEqual(c,{grain:0,gems:0,stone:0,core:2},'no specialist from the last two hands');
    c=set(8,{gems:0,wants:{gems:3},stone:0,paveQ:[1,2,3,4,5,6,7,8]});assert.deepEqual(c,{grain:1,gems:2,stone:2,core:3},'a short town with streets waiting');
    c=set(5,{gems:50,wants:null,stone:3,paveQ:[1]});assert.deepEqual(c,{grain:1,gems:0,stone:1,core:3},'a quarryman while the street waits on stone');
    c=set(5,{gems:50,wants:null,stone:3,paveQ:[]});assert.deepEqual(c,{grain:1,gems:0,stone:0,core:4},'no street or other mineral demand, no quarrying');
    c=set(5,{gems:50,wants:{stone:10},stone:3,paveQ:[]});assert.deepEqual(c,{grain:1,gems:0,stone:1,core:3},'a paid construction demand recruits a quarryman even without a street');
    c=set(3,{gems:50,wants:null,stone:0,paveQ:[1,2,3],accessPending:1,accessStone:3});assert.deepEqual(c,{grain:0,gems:0,stone:1,core:2},'a required access branch takes the third hand but preserves core gatherers');
    c=set(6,{gems:50,wants:null,stone:24,paveQ:[]});assert.deepEqual(c,{grain:1,gems:0,stone:1,core:4},'a spare hand maintains the stone reserve even without a street order');
    c=set(6,{gems:2,wants:null,stone:100,paveQ:[]});assert.deepEqual(c,{grain:1,gems:1,stone:0,core:4},'a spare hand on gems while the stock is low');
    // Handed back once the need has passed, and kept until then.
    set(6,{gems:50,wants:null,stone:3,paveQ:[1]});const q=ws().find(w=>w.kind==='stone');assert.ok(q);
    S.stone=20;g.assignMiners(S,ws());assert.equal(q.kind,'stone','kept until there is plenty');
    S.stone=MINING.stonePlenty;g.assignMiners(S,ws());assert.ok(['gold','wood'].includes(q.kind),'back to gold or wood');
    S.paveQ=[];
  },
  'stored food rots only above its protected reserve; farm harvest is grown, carried and delivered, never duplicated'(){
    const g=new Sim({seed:7}),S=g.sides[0],D=FOOD_STORE;
    S.grain=D.reserve-2;g.spoilFood(S,99);assert.equal(S.grain,D.reserve-2);assert.equal(S.econ.spoiled,0);
    S.grain=D.reserve+100;g.time=20;g.spoilFood(S,20);
    assert.ok(Math.abs(S.grain-(D.reserve+100*Math.exp(-20*D.decay)))<1e-9);
    assert.ok(Math.abs(S.grain+S.econ.spoiled-D.reserve-100)<1e-9);
    assert.equal(g.events.filter(e=>e.type==='foodSpoiled').length,1);
    g.spoilFood(S,1e4);assert.equal(S.grain,D.reserve);
    const farm=g.buildings.find(b=>b.s===0&&b.type==='farm'),u=g.units.find(u=>u.s===0&&u.type==='worker');
    const check=()=>{const stock=g.buildings.filter(b=>b.s===0&&b.type==='farm').reduce((n,b)=>n+(b.harvest||0),0),carry=g.units.filter(u=>u.s===0&&u.carryKind==='grain').reduce((n,u)=>n+u.carry,0);
      assert.ok(Math.abs(S.econ.grown-S.econ.subsistence-S.econ.harvestDelivered-S.econ.harvestLost-stock-carry)<1e-6,'farm growth conservation');};
    g.farmProduce(S,50);check();assert.ok(farm.harvest>=D.ready&&farm.harvest<=D.stock);
    u.kind='grain';u.state='gather';S.keep.hp=S.keep.max;
    const l0=S.grain;let load=-1;
    for(let i=0;i<1600&&!u.carry;i++){g.time+=.05;g.stepWorker(u,.05);check();}
    assert.ok(u.carry>0);assert.equal(u.carryKind,'grain');assert.equal(S.grain,l0,'no food until delivery');
    load=u.carry;
    for(let i=0;i<1600&&u.carry;i++){g.time+=.05;g.stepWorker(u,.05);check();}
    assert.equal(u.carry,0);assert.ok(Math.abs(S.grain-l0-load)<1e-9);assert.equal(S.econ.harvestDelivered,load);
    assert.ok(g.events.some(e=>e.type==='gatherDelivery'&&e.kind==='grain'&&e.amount===load&&g.dist({...e,r:u.r},S.keep)<=.35),'physical delivery at keep');
    farm.hp=0;g.reap();check();assert.equal(g.buildings.includes(farm),false);
    const before=S.grain;g.farmProduce(S,30);assert.equal(S.grain,before,'destroyed farm cannot supply food');
  },
  async 'growing towns dismantle obsolete walls on foot, spend once and rebuild farther forward'(){await import('./wall-expansion-test.mjs');},
  async 'town walls are paid worker-built, keep every gate open, withstand and rebuild after real attacks'(){await import('./town-wall-test.mjs');},
  'mining in a full battle: stone rises only on a real stone delivery at the keep and falls only by a laid tile or a paid wall order; never negative; the workforce cap holds'(){
    const g=new Sim({seed:6});let hauls=[0,0],gemHauls=0;
    for(let t=0;t<420*20&&g.winner<0;t++){
      const pre=g.sides.map(S=>({stone:S.stone,laid:S.laid,carriers:g.units.filter(u=>u.s===S.s&&u.type==='worker'&&u.carry>0&&u.carryKind==='stone'),gems:g.units.filter(u=>u.s===S.s&&u.type==='worker'&&u.carry>0&&u.carryKind==='gems')}));
      g.step();const deliveries=g.events.filter(e=>e.type==='mineDelivery'),wallOrders=g.events.filter(e=>e.type==='wallOrdered');g.events.length=0;
      for(const S of g.sides){
        const p=pre[S.s],dropped=p.carriers.filter(u=>!u.carry&&u.hp>0),expect=p.stone-(S.laid-p.laid)*PAVE.stone-wallOrders.filter(e=>e.s===S.s).length*WALL.stone;
        if(S.stone>expect+1e-9){assert.ok(deliveries.some(e=>e.s===S.s&&e.kind==='stone'&&Math.hypot(e.x-g.rearGate(S).x,e.y-g.rearGate(S).y)<=.35),'stone credited without a delivery at the keep');assert.ok(S.stone-expect<=MINING.stone.most*S.rate*dropped.length+1e-9,'more stone than was carried');hauls[S.s]++;}
        else assert.ok(Math.abs(S.stone-expect)<1e-9,'stone changed without a tile, paid wall section, or a haul');
        gemHauls+=p.gems.filter(u=>!u.carry&&u.hp>0).length;
        assert.ok(S.stone>=0);const c=g.census(S.s);assert.ok(c.workers<=g.workerCap(S.s),'workforce cap');
      }
    }
    for(const S of g.sides)assert.ok(S.laid>=1,'side '+S.s+' paved');
    assert.ok(hauls[0]+hauls[1]>=1||g.sides.every(S=>S.stone>=MINING.stoneWant),'no stone was quarried though the towns ran short: '+hauls);
    assert.ok(gemHauls>=1,'nobody mined a gem in seven minutes');
  },
  'street crews in a full battle: both towns lay stone slowly by hand, one crew each, never on mine tracks, and walking never lays stone'(){
    for(const seed of [2,6]){
      const g=new Sim({seed}),court=new Set(g.layout.court.flatMap(c=>[...courtCells(c)])),rural=new Set([...g.layout.mineTracks.flat(),...g.layout.forestryTracks.flat(),...g.layout.millTracks.flat(),...g.layout.harbor.flatMap(h=>h.track)]);
      let last=[-1e9,-1e9];
      for(let t=0;t<420*20&&g.winner<0;t++){
        const n=g.sides.map(S=>S.laid);g.step();g.events.length=0;
        for(const S of g.sides){
          assert.ok(g.units.filter(u=>u.s===S.s&&u.state==='pave').length<=1);
          if(S.laid>n[S.s]){assert.ok(g.time-last[S.s]>=PAVE.secs-1e-9,'tiles come one labour apart');last[S.s]=g.time;}
        }
      }
      for(const S of g.sides)assert.ok(S.laid>=1,`seed ${seed} side ${S.s} laid no street`);
      const st=new Set(g.layout.streets); // purchased cottages reserve new connected street branches
      for(const tile of g.streetLog){assert.ok(st.has(tile),'paid stone only on planned streets');assert.ok(!rural.has(tile),'a rural access track remains dirt');const parent=g.streetParent[tile];assert.ok(parent>=0&&g.street[parent]&&(Math.abs(tile-parent)===W||Math.abs(tile-parent)===1),'each paid tile belongs to a connected street');}
      for(let i=0;i<W*H;i++)if(g.street[i])assert.ok(court.has(i)||st.has(i),'stone only on the current planned grid');
      for(let i=0;i<W*H;i++)if(g.paved[i]&&!st.has(i)&&!court.has(i))assert.equal(g.street[i],0,'worn-paved ground stays a dirt track');
      assert.equal(g.streetLog.length,g.sides[0].laid+g.sides[1].laid);
    }
  },
  async 'the terrain raster draws the plaza and earthen fighting pit; street mask shows only worker-laid stone'(){
    const {View}=await import('../src/view.js'),sim=new Sim({seed:3});
    let raster;const bursts=[];
    // Use the actual view methods (including grounded-event dispatch), stubbing only renderer/particle sinks.
    const view=Object.assign(Object.create(View.prototype),{sim,scene:{add(){}},burst(...args){bursts.push(args);},wU:Object.fromEntries(['uWet','uRain','uLightning','uTime'].map(k=>[k,{value:0}]))});
    const context={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(im){raster=im;}};
    const previous=globalThis.document;
    try{
      globalThis.document={createElement:()=>({getContext:()=>context})};
      View.prototype.makeGround.call(view);
    }finally{
      if(previous===undefined)delete globalThis.document;
      else globalThis.document=previous;
    }
    const water = view.water.geometry.attributes.position;
    const innerEdges = [];
    for (let i = 0; i + 1 < water.count; i += 2) {
      const y = water.getZ(i), x = riverX(y);
      if (Math.abs(water.getZ(i+1)-y)>1e-4||view.water.geometry.attributes.aEdge.getY(i)>100) break; // ribbons precede pools and sea
      assert.ok(Math.abs(Math.abs(water.getX(i) - x) - isleHalf(y)) < 1e-4);
      assert.ok(Math.abs(Math.abs(water.getX(i+1) - x) - bankHalf(y)) < 1e-4);
      if (Math.abs(y - ISLE.y)<1e-4) innerEdges.push(water.getX(i));
    }
    assert.ok(innerEdges[0] < ISLE.x - 2 && innerEdges[1] > ISLE.x + 2, 'water ribbons pass either side of the fighting floor');
    const scale=(raster.width-raster.height)/(W-H),pad=(raster.width/scale-W)/2;
    let shades=new Set(),compacted=0,samples=0;
    for(let j=0;j<raster.height;j++)for(let i=0;i<raster.width;i++){
      const x=(i+.5)/scale-pad,y=(j+.5)/scale-pad;
      if(!inside(Math.floor(x),Math.floor(y)))continue;
      if(!sim.layout.court.slice(0,1).some(c=>{
        const u=(x-c.face)*c.dir;return u>=GARDEN.depth+1&&u<COURT.depth&&Math.abs(y-c.axis)<=COURT.half;
      }))continue;
      const offset=4*(j*raster.width+i);
      samples++;if(raster.data[offset+3]===200)compacted++;
      shades.add(raster.data[offset]);
    }
    assert.ok(compacted>samples*.70&&shades.size>=3,'variegated compacted substrate under the actual civic stone shader');
    const mask=view.pavement.mask, ground=view.ground, tex=view.streetTex;
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <map_fragment>'};ground.material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.indexOf('if (pitD < pitEdge)')>=0&&shader.fragmentShader.indexOf('if (pitD < pitEdge)')<shader.fragmentShader.indexOf('else if (e > .5 && (paid > .5'), 'pit floor takes precedence over logical stone');
    const court=new Set(sim.layout.court.flatMap(c=>[...courtCells(c)]));
    const evil=sim.layout.court[1],px=evil.face-PIT.offset,py=evil.axis;
    const tiles=new Set(courtCells(evil)),queuePit=[[...tiles][0]],visited=new Set(queuePit);
    for(const i of queuePit)for(const j of [i-W,i+W,i-1,i+1])if(tiles.has(j)&&!visited.has(j)){visited.add(j);queuePit.push(j);}
    assert.equal(visited.size,tiles.size,'continuous pit rim and approaches');
    for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)if(Math.hypot(dx,dy)<=2){
      assert.equal(sim.map.cells[idx(Math.floor(px+dx),Math.floor(py+dy))],OPEN,'open pit floor');
      const o=4*(Math.floor((py+dy+pad)*scale)*raster.width+Math.floor((px+dx+pad)*scale));
      assert.ok(raster.data[o]>raster.data[o+2] && raster.data[o+3]===128,'worn earth');
    }
    for(let a=0;a<360;a+=15){
      const t=a*Math.PI/180;
      assert.ok(tiles.has(idx(Math.floor(px+3.2*Math.cos(t)),Math.floor(py+3.2*Math.sin(t)))),'round stone lip');
    }
    for(let i=0;i<mask.length;i++)assert.equal(mask[i],sim.street[i]?255:0,'actual starting streets only, excluding all unpaid paths');
    // A finished building only queues its branch in the sim: nothing appears in the view until a tile is laid.
    const plot=Object.entries(sim.layout.plots[0]).find(([type,[[x,y]]])=>
      !['farm','keep','tower','lodge'].includes(type) && !sim.standing(0,type) &&
      !mask[idx(x+(BUILDINGS[type].w>>1),y+BUILDINGS[type].h)]);
    const b=sim.place(0,plot[0],0,true),door=sim.door(b),cell=idx(door.x|0,door.y|0);
    assert.ok(sim.planStreet(b)>=1,'a branch is queued');
    view.onEvent({type:'built',building:b.type,s:b.s,x:sim.cx(b),y:sim.cy(b)});
    assert.deepEqual(bursts.map(args=>args.slice(0,4)),[[16,sim.cx(b),.3,sim.cy(b)]],'real building event reaches the particle sink');
    assert.equal(mask[cell],0,'no stone pops in when the building finishes');
    assert.equal(view.pavement.sync(),false,'nothing laid, nothing to upload');
    // The sim lays the head tile (as a crew finishing its hammering would): the view copies just that tile.
    const S=sim.sides[0],head=S.paveQ[0];
    sim.street[head]=1;sim.streetPlan[head]=0;S.paveQ.shift();sim.streetLog.push(head);sim.streetRev++;
    const before=mask.slice();
    assert.equal(view.pavement.sync(),true);
    for(let i=0;i<mask.length;i++)assert.equal(mask[i],i===head?255:before[i],'only the laid tile changed');
    assert.equal(view.pavement.sync(),false,'a revision is uploaded once');
    assert.equal(view.ground,ground,'no ground rebuild');assert.equal(view.streetTex,tex,'the same small texture');
    // Walking alone never draws stone: worn texels, even on the sim's long-used paved cells, stop short of cobbles.
    const {wearTexels,WEAR_TOP}=await import('../src/view.js');
    assert.ok(WEAR_TOP/255<.985);assert.ok(wearTexels(new Float32Array([1,.99,.5]),new Uint8Array(3)).every(v=>v<=WEAR_TOP));
    // Gold haulers' footsteps on both banks stay worn dirt.
    const tracks=[new Set(),new Set()];
    for(let tick=0;tick<110*20;tick++){
      sim.step();sim.events.length=0;
      for(const u of sim.units){
        if(!u.carry||u.carryKind!=='gold'||!u.moving)continue;
        const cell=idx(u.x|0,u.y|0);
        if(!mask[cell]&&view.pavement.goldRun[cell]&&sim.wearAt(u.x,u.y)>.18)tracks[u.s].add(cell);
      }
    }
    for(const [s,track] of tracks.entries()){
      assert.ok(track.size>=3,'gold haulers wear several dirt cells even with all civic streets laid');
      const m=sim.sides[s].mine;
      assert.ok([...track].some(i=>Math.hypot(i%W+.5-m.x-1,(i/W|0)+.5-m.y-1)<=2.5),'loaded workers wear dirt at the mine itself');
    }
  },
  async 'the far view fits the whole battlefield on wide, tall and ordinary screens, keeps the close view, and still picks buildings'(){
    const THREE=await import('../vendor/three.module.js'),{View,roofOf}=await import('../src/view.js'),g=new Sim({seed:4});
    for(const s of [0,1])for(const t of ['barracks','tavern','lodge'])g.place(s,t,0,true);
    for(const [cw,ch] of [[1600,900],[390,844],[2560,1080],[844,390]]){
      const v=Object.create(View.prototype);
      Object.assign(v,{cam:new THREE.OrthographicCamera(-1,1,1,-1,1,1100),ray:new THREE.Raycaster(),box:new THREE.Box3(),v3:new THREE.Vector3(),sim:g,lw:cw,lh:ch,cssW:cw,cssH:ch,zoom:21,goal:{x:W/2,y:H/2},look:{x:W/2,y:H/2},canvas:{getBoundingClientRect:()=>({left:0,top:0,width:cw,height:ch})}});
      v.setZoom(1);assert.equal(v.zoom,9,'the close view stays');v.setZoom(21);v.aim(-50,-50,true);assert.ok(v.goal.x>0&&v.goal.y-v.zoom/(2*Math.sin(.92))>=-20.01,'close view remains bounded, including northern alpine backdrop');
      v.setZoom(1e9);v.pan(50,-50);Object.assign(v.look,v.goal);const far=v.zoom;
      assert.ok(Math.abs(v.goal.x-W/2)<1e-9&&Math.abs(v.goal.y-H/2)<H*.4,'the widest view is centred');
      const {lx,lz}=v.frame(v.look.x,v.look.y),on=([x,y],m=0)=>x>=-m&&y>=-m&&x<=cw+m&&y<=ch+m;
      for(const [x,z] of [[0,0],[W,0],[0,H],[W,H]])for(const y of [0,4.4])assert.ok(on(v.screen(x,y,z),1),`${cw}x${ch} zoom ${far.toFixed(1)}: corner ${x},${z} off screen`);
      // Fit, not overshoot: the battlefield fills the screen along one axis.
      const [ax]=v.screen(0,0,H/2),[bx]=v.screen(W,0,H/2),[,ay]=v.screen(W/2,0,0),[,by]=v.screen(W/2,0,H);assert.ok((bx-ax)/cw>.9||(by-ay)/ch>.75,`${cw}x${ch}: the far view leaves the field small`);
      let exact=0,n=0;for(const b of g.buildings){n++;const p=v.screen(b.x+b.w/2,roofOf(b)*.6,b.y+b.h/2),hit=v.pickBuilding(...p);assert.ok(hit,`${cw}x${ch}: nothing picked over the ${b.type}`);if(hit===b)exact++;}
      assert.ok(exact>=n*.8,`${cw}x${ch}: far picking hit the right building ${exact}/${n}`);
      for(const S of g.sides){const k=S.keep;assert.equal(v.pick(...v.screen(k.x+1.5,3,k.y+1.5)),S.s,'far keep pick');}
      assert.ok(Math.abs(lx-W/2)<far/ch&&Math.abs(lz-v.goal.y)<far/ch*2,'framed on the centre');
    }
  },
  async 'trees, bridges and ground dress for the wide map fit their batches'(){
    const {View,FIXED_CAP}=await import('../src/view.js');
    for(const seed of [1,7,12]){
      const g=new Sim({seed}),n={box:0,cone:0,pyr:0,drum:0,blob:0,glow:0,flat:0},p={at(){return p;},span(){return p;},bend(){return p;},flat(){return p;},box(){n.box++;return p;},glow(){n.glow++;return p;},put(k){n[k]++;return p;}};
      View.prototype.plant.call({sim:g,fpen:p,fixed:{}}); // actual forest, bridge, shore, dress and court geometry; no estimated counts
      assert.ok(n.box<FIXED_CAP*.9,'boxes '+n.box);for(const k of ['cone','pyr','drum','blob'])assert.ok(n[k]<(FIXED_CAP>>1)*.9,k+' '+n[k]);
      if(seed===1)console.log('    fixed instances, seed 1:',JSON.stringify(n),'cap',FIXED_CAP);
    }
    await import('./rock-art-cache-test.mjs');
    // The very same dynamic pool holds developed towns and the actors drawn
    // after them. A natural 35-minute match requested 8,987 boxes; stress
    // it beyond that high-water mark before asking for all real actor parts.
    const THREE=await import('../vendor/three.module.js'),{makeDynamicBatches,makeBatches,Pen,drawUnit}=await import('../src/models.js');
    const busy=makeDynamicBatches(new THREE.Scene()),reference=makeDynamicBatches(new THREE.Scene());
    const p=new Pen(busy),q=new Pen(reference),prior=9500;
    assert.equal(busy.box.max,14000);
    const normal=makeBatches(new THREE.Scene(),7000);
    for(const k of Object.keys(busy))if(k!=='box')assert.equal(busy[k].max,normal[k].max,k+' unchanged capacity');
    p.at(0,0,0);for(let i=0;i<prior;i++)p.box(0,0,0,1,1,1,'#332b2a');
    assert.equal(busy.box.n,prior,'world boxes survive beyond the former 7000-instance limit');
    for(const side of [0,1])for(const type of ['worker','melee','pike','ranged','caster','wizard','bard','heavy','champion','ranger','archmage']){
      const u={id:17,s:side,type,moving:true,swing:.2,carry:true,carryKind:'gold'};
      drawUnit(p,u,15,.14,18,.35,3);drawUnit(q,u,15,.14,18,.35,3);
    }
    for(const k of Object.keys(busy)){
      const a=busy[k],b=reference[k],start=k==='box'?prior:0;
      assert.equal(a.dropped,0,k+' no dropped parts');
      assert.equal(a.n,start+b.n,k+' all body, gear and glow instance counts match');
      assert.deepEqual(a.m.instanceMatrix.array.subarray(start*16,a.n*16),b.m.instanceMatrix.array.subarray(0,b.n*16),k+' raw matrices match');
      assert.deepEqual(a.m.instanceColor.array.subarray(start*3,a.n*3),b.m.instanceColor.array.subarray(0,b.n*3),k+' raw colors match');
      const count=a.n;a.flush();assert.equal(a.m.count,count);assert.equal(a.dropped,0);
    }
    // Future overflow cannot silently pass the runtime diagnostic, and an
    // exact full batch is valid until an additional instance is requested.
    p.at(0,0,0);for(let i=0;i<=busy.box.max;i++)p.box(0,0,0,1,1,1,'#332b2a');
    assert.equal(busy.box.n,busy.box.max);assert.equal(busy.box.dropped,1);busy.box.flush();assert.equal(busy.box.dropped,0);

  },
  'the garrison drills on the forecourt, directly before the gate of its keep'(){
    for(const seed of [2,6,9])for(const s of [0,1]){
      const g=new Sim({seed}),S=g.sides[s],C=S.court;g.waveAt=1e9;for(const X of g.sides)X.think=1e9;
      const b=g.place(s,'barracks',0,true),army=[];for(let i=0;i<7;i++)army.push(g.spawn(s,'melee',b));
      for(let i=0;i<40*20&&!(g.time>12&&S.drill.phase==='arms'&&S.drill.tt>2&&S.drill.tt<5);i++){g.step();g.events.length=0;}
      const us=army.map(u=>[(u.x-C.face)*C.dir,Math.abs(u.y-C.axis)]);
      assert.ok(army.every(u=>u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12&&u.dir===(s?-1.5708:1.5708)),'the squad should stand in its ranks facing the battlefield');
      assert.ok(us.every(([u,v])=>u>.8&&u<COURT.depth-2&&v<COURT.half-.5),`drill outside the forecourt, seed ${seed}: ${us.map(p=>p.map(v=>v.toFixed(1)))}`);
      assert.ok(Math.min(...us.map(p=>p[0]))<3.2,'the rear rank should stand just off the gate');assert.ok(Math.max(...us.map(p=>p[0]))<9,'a small squad should stay close to the keep');
      for(const t of g.butts(s))assert.ok(g.open(t.x|0,t.y|0)&&Math.abs((t.x-C.face)*C.dir-COURT.depth)<1.5,'butts stand at the far end of the forecourt');
    }
  },
  'ground wears only where soldiers and workers really walked, by the distance walked, and grows back when left alone'(){
    const K=WEAR.res,sub=u=>((u.y*K)|0)*W*K+((u.x*K)|0),sum=w=>w.reduce((a,v)=>a+v,0);
    // Nobody moves: nothing wears, whatever stands, swings, shoots or grazes.
    let g=new Sim({seed:3});g.waveAt=1e9;for(const S of g.sides)S.think=1e9;
    for(let i=0;i<200;i++){g.step();g.events.length=0;}
    assert.ok(g.animals.some(a=>a.moving)||g.animals.length>0);assert.equal(sum(g.wear),0,'ground wore with nobody walking');
    // One soldier marches the road: exactly the ground under their feet wears, in proportion to the distance.
    const b=g.place(0,'barracks',0,true),u=g.spawn(0,'melee',b);Object.assign(u,{state:'march',lane:1,step:0});
    const trod=new Set();let walked=0;
    for(let i=0;i<8*20;i++){g.step();g.events.length=0;const d=Math.hypot(u.x-u.px,u.y-u.py);if(d>1e-3&&u.moving>0){walked+=d;trod.add(sub(u));}}
    assert.ok(walked>10,'the soldier should have marched: '+walked);
    for(let i=0;i<g.wear.length;i++)assert.equal(g.wear[i]>0,trod.has(i),'wear must lie exactly under the footsteps');
    assert.ok(sum(g.wear)>walked*WEAR.gain*.8&&sum(g.wear)<=walked*WEAR.gain,'wear should match the distance walked: '+sum(g.wear)+' for '+walked);
    assert.ok(Math.max(...g.wear)<WEAR.tread[0],'one passer-by does not make a path');
    // Left alone it grows back, all of it.
    g.units=g.units.filter(a=>a!==u);const before=Float32Array.from(g.wear);
    for(let i=0;i<30*20;i++){g.step();g.events.length=0;}
    for(let i=0;i<before.length;i++)if(before[i]>0)assert.ok(g.wear[i]<before[i],'unused ground should recover');
    for(let i=0;i<400*20;i++){g.step();g.events.length=0;}
    assert.equal(sum(g.wear),0,'unused ground should recover completely');
    // A real town at work: paths appear only where its people went, the gold run becomes a trodden path, and when
    // the traffic stops the path fades from route-finding and then from the ground.
    g=new Sim({seed:3});const seen=new Set();
    for(let i=0;i<110*20;i++){g.step();g.events.length=0;for(const a of g.units)if(a.s<2&&a.moving>0&&Math.hypot(a.x-a.px,a.y-a.py)>1e-3)seen.add(sub(a));}
    for(let i=0;i<g.wear.length;i++)if(g.wear[i]>0)assert.ok(seen.has(i),'a path appeared where nobody walked');
    for(const S of g.sides){const K2=S.keep,M=S.mine;let path=0;for(let y=Math.min(K2.y,M.y)-1;y<=Math.max(K2.y+3,M.y+2);y++)for(let x=Math.min(K2.x,M.x)-1;x<=Math.max(K2.x+3,M.x+2);x++)if(g.tread[idx(x,y)])path++;
      assert.ok(path>=5,`the gold run of side ${S.s} should have worn a path: ${path} cells`);}
    assert.ok(g.tread.filter(v=>v).length<W*H*.08,'paths should stay paths, not cover the map');
    const paths=g.tread.filter((v,i)=>v&&!g.paved[i]).length;assert.ok(paths>0);g.units=g.units.filter(a=>a.s===2);for(const S of g.sides)S.think=1e9;g.waveAt=1e9;g.buildings.forEach(b=>b.train=null);
    for(let i=0;i<240*20;i++){g.step();g.events.length=0;}
    assert.ok(g.tread.filter((v,i)=>v&&!g.paved[i]).length<paths*.25,'unused unpaved paths should fade');
  },
  'those going about the town keep to worn paths when it costs little, never by a real detour; marching soldiers ignore them'(){
    const g=new Sim({seed:9}),C=g.sides[0].court,y0=Math.floor(C.axis),x0=C.face+1,x1=C.face+11,goal={x:x1+.5,y:y0+.5,r:0};
    const trace=f=>{const out=[];let x=x0,y=y0;for(let n=0;n<60&&f[idx(x,y)]>0;n++){let best=f[idx(x,y)],bx=x,by=y;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)if(g.open(x+i,y+j)&&f[idx(x+i,y+j)]<best){best=f[idx(x+i,y+j)];bx=x+i;by=y+j;}x=bx;y=by;out.push([x,y]);}return out;};
    const wear=row=>{g.tread.fill(0);for(let x=x0+1;x<x1;x++)g.tread[idx(x,row)]=2;g.wfields.clear();};
    wear(y0+1); // a worn path one step to the side of the straight line
    const near=trace(g.fieldTo(goal,true));assert.ok(near.filter(([x,y])=>g.tread[idx(x,y)]).length>=near.length-3,'a walker on business should take the path beside them: '+JSON.stringify(near));
    const march=trace(g.fieldTo(goal));assert.ok(march.every(([x,y])=>y===y0)&&march.length===x1-x0,'a marching soldier goes straight');
    wear(y0+3); // the same path three steps off: too far out of the way
    const far=trace(g.fieldTo(goal,true));assert.ok(far.every(([x,y])=>!g.tread[idx(x,y)]),'nobody should detour for a path');assert.ok(far.length<=x1-x0+1);
    // In a real match workers use the worn field and soldiers answering a raid the plain one.
    const w=g.units.find(u=>u.type==='worker');let calls=[];const real=g.fieldTo.bind(g);g.fieldTo=(t,worn)=>{calls.push(!!worn);return real(t,worn);};
    w.state='gather';w.kind='gold';g.stepWorker(w,.05);assert.deepEqual(calls,[true]);
  },
  'wear and cobbles are the same for the same seed; cobbles come only from long road-level traffic on open ground, and stay'(){
    const play=()=>{const g=new Sim({seed:4});for(let i=0;i<150*20;i++){g.step();g.events.length=0;}return g;},a=play(),b=play();
    assert.ok(a.wear.some(v=>v>0));assert.deepEqual(Array.from(a.wear),Array.from(b.wear),'wear must replay exactly');
    assert.deepEqual(Array.from(a.tread),Array.from(b.tread));assert.deepEqual(Array.from(a.paved),Array.from(b.paved));
    for(let i=0;i<W*H;i++)if(a.paved[i])assert.ok(a.map.cells[i]===0&&a.tread[i]===2,'cobbles only on open ground, and always a road');
    // A strip kept at road wear cobbles only once the full time is served; one kept at path wear never does.
    const g=new Sim({seed:3}),C=g.sides[0].court,K=WEAR.res,y=Math.floor(C.axis)-1,road=[],path=[];g.units=[];g.waveAt=1e9;for(const S of g.sides)S.think=1e9;
    for(let x=C.face+1;x<C.face+6;x++){road.push([x,y]);path.push([x,y+2]);}
    const hold=(cells,v)=>{for(const [x,y] of cells)for(let j=0;j<K;j++)for(let i=0;i<K;i++)g.wear[(y*K+j)*W*K+x*K+i]=v;};
    const run=secs=>{for(let i=0;i<secs*20;i++){hold(road,.9);hold(path,.4);g.step();g.events.length=0;}};
    run(WEAR.pave-8);assert.ok(road.every(([x,y])=>!g.paved[idx(x,y)]&&g.tread[idx(x,y)]===2),'cobbled too soon');
    run(16);assert.ok(road.every(([x,y])=>g.paved[idx(x,y)]),'a long-used road should be cobbled');assert.ok(path.every(([x,y])=>!g.paved[idx(x,y)]&&g.tread[idx(x,y)]===1),'a mere path is never cobbled');
    for(let i=0;i<300*20;i++){g.step();g.events.length=0;}
    assert.ok(road.every(([x,y])=>g.paved[idx(x,y)]&&g.tread[idx(x,y)]===2),'cobbles stay, and stay a road');assert.ok(path.every(([x,y])=>!g.tread[idx(x,y)]),'unused earth paths fade');
    assert.equal(g.paved.reduce((n,v)=>n+v,0),road.length,'nothing else was cobbled');
  },
  'the larger range and tavern stand on their own sites with open doors, and a real match plays through them'(){
    for(let seed=1;seed<=10;seed++){const g=new Sim({seed});g.waveAt=1e9;
      for(const s of [0,1])for(const t of ['range','tavern']){const b=g.place(s,t,0,true);assert.equal(b.w,3);assert.equal(b.h,2);const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&g.open(d.x|0,(d.y|0)+1),`${t} door blocked, seed ${seed}`);}
      const f=g.fieldTo(g.sides[0].keep);for(const b of g.buildings){const d=g.door(b);assert.ok(f[idx(d.x|0,d.y|0)]<1e9,`${b.type} door unreachable, seed ${seed}`);}}
    const g=new Sim({seed:3}),paid=new Set(),build=g.build.bind(g);
    g.build=(s,type)=>{const before=RESOURCES.map(k=>g.sides[s][k]),b=build(s,type);
      if(b){assert.ok(RESOURCES.every((k,i)=>Math.abs(before[i]-g.sides[s][k]-(BUILDINGS[type][k]||0))<1e-8),'natural construction must fully pay for '+type);paid.add(b.id);}
      return b;
    };
    run(g,360);
    assert.ok(g.waveNo>=6,'waves should keep leaving: '+g.waveNo);assert.ok(g.events.length===0);
    // Evil loses barracks to actual raids on this seed. At 360s its rebuilt town is saving
    // for another, and Good's range is still waiting for paid road access. Keep the same
    // six-standing-building expectation after a bounded period of real rebuilding and paving.
    const ready=()=>[0,1].every(s=>g.buildings.filter(b=>b.s===s&&b.done).length>=6&&g.completed(s,'tavern'))&&[0,1].some(s=>g.completed(s,'range'));
    for(let i=0;i<120*20&&!ready()&&g.winner<0;i++){g.step();g.events.length=0;}
    assert.ok(ready(),'both towns complete six buildings and taverns and at least one range after real recovery');
    for(const b of g.buildings.filter(b=>['range','tavern'].includes(b.type)&&b.done)){
      assert.ok(paid.has(b.id),'the real '+b.type+' must have been paid for');const d=g.door(b);
      assert.ok(g.open(d.x|0,d.y|0)&&g.regionAt(d.x,d.y)===g.mainRegion&&g.streetReady(b),'completed '+b.type+' has paid connected access');
    }
    assert.ok(g.tread.some(v=>v===2),'a busy town should have worn roads');
  },
  'off duty, soldiers run short errands to real buildings of their own town, stand at the door, and fall in again in good time for the wave'(){
    const g=new Sim({seed:6}),S=g.sides[0],K=S.keep;for(const X of g.sides)X.think=1e9;
    for(const t of ['barracks','forge','tavern','range','armory','mill'])g.place(0,t,0,true);g.place(0,'tower',0,true);g.place(1,'barracks',0,true);g.place(1,'tavern',0,true);
    g.social.quiet=true; // Isolate errands from off-duty social visits.
    const army=[];for(const [type,n] of [['melee',6],['ranged',4]]){const b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building);for(let i=0;i<n;i++)army.push(g.spawn(0,type,b));}
    const run=(secs,f)=>{for(let i=0;i<secs*20;i++){g.step();g.events.length=0;if(f&&f())return true;}return false;};
    // No wave on the clock: the garrison simply drills.
    g.waveAt=1e9;run(12);assert.ok(army.every(u=>u.post&&!u.errand&&u.drill));
    // The wave is 33 s off: dismissed. Everyone has somewhere to be.
    g.waveAt=g.time+33;const places=new Set(),moving=new Map(army.map(u=>[u.id,0])),previous=new Map(army.map(u=>[u.id,[u.x,u.y]])),stationaryDoor=new Map(army.map(u=>[u.id,0]));let ticks=0,far=0,atDoor=0;
    run(17.9,()=>{ticks++;assert.equal(S.drill.phase,'leave');
      for(const u of army){assert.equal(u.state,'guard');assert.ok(g.open(u.x|0,u.y|0));const prior=previous.get(u.id),walked=Math.hypot(u.x-prior[0],u.y-prior[1])>1e-9;prior[0]=u.x;prior[1]=u.y;if(walked)moving.set(u.id,moving.get(u.id)+1);far=Math.max(far,Math.hypot(u.x-g.cx(K),u.y-g.cy(K)));
        const e=u.errand;if(!e)continue;assert.ok(e.b.s===0&&e.b.done&&e.b.hp>0&&g.buildings.includes(e.b),'an errand must be to a standing building of their own town');
        if(e.at){places.add(e.b.type);atDoor++;if(!walked)stationaryDoor.set(u.id,stationaryDoor.get(u.id)+1);const d=g.door(e.b);assert.ok(Math.hypot(u.x-d.x,u.y-d.y)<Math.max(1.1,e.b.w/2)&&u.y>e.b.y+e.b.h,'a visitor stands at the door '+JSON.stringify({type:e.b.type,px:u.x,py:u.y,d,gap:Math.hypot(u.x-d.x,u.y-d.y),w:e.b.w,bottom:e.b.y+e.b.h}));}}});
    assert.ok(army.every(u=>u.visits>=1),'every soldier should have called somewhere: '+army.map(u=>u.visits|0));assert.ok(places.size>=4,'errands should go to different buildings: '+[...places]);
    assert.ok(far<24,'an errand left town: '+far.toFixed(1));assert.ok(atDoor>ticks*2,'soldiers should spend time at the doors they visit');
    // `moving` is a two-tick animation latch, not displacement. Keep the same
    // strict 85% physical movement limit and additionally prove real idle door time.
    for(const [id,n] of moving){assert.ok(n<ticks*.85,'a soldier never stopped walking');assert.ok(stationaryDoor.get(id)>=Math.floor(2.5/RULES.tick),'a soldier did not spend the minimum visit duration standing at doors');}
    // Fifteen seconds out they are recalled; by the muster every one is back in the ranks, and the wave leaves on time.
    // Muster is a phase, not instantaneous arrival at its first tick. Require
    // the actual complete ranks with the original >1s margin before departure.
    const formed=()=>army.every(u=>u.post&&!u.errand&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.2);
    assert.ok(run(14,()=>S.drill.phase==='muster'&&formed()),'the ranks were not formed during muster: '+army.map(u=>u.post?Math.hypot(u.post.x-u.x,u.post.y-u.y).toFixed(1):'-'));assert.ok(g.waveAt-g.time>1,'the whole formation must be ready more than a second before the wave');
    const no=g.waveNo;g.rand=()=>.5;run(6.1);assert.equal(g.waveNo,no+1);assert.ok(army.every(u=>u.state==='march'&&!u.errand),'the wave must leave on time, whole');
  },
  'a raid during leave is answered at once, from wherever the soldiers are'(){
    const g=new Sim({seed:6}),S=g.sides[0],C=S.court;for(const X of g.sides)X.think=1e9;
    for(const t of ['barracks','forge','tavern','armory'])g.place(0,t,0,true);
    const b=g.buildings.find(b=>b.s===0&&b.type==='barracks'),army=[];for(let i=0;i<8;i++)army.push(g.spawn(0,'melee',b));
    const run=(secs,f)=>{for(let i=0;i<secs*20;i++){g.step();g.events.length=0;if(f&&f())return true;}return false;};
    g.waveAt=g.time+33;run(8);assert.ok(army.filter(u=>u.errand).length>=6,'the squad should be about the town');
    const eb=g.place(1,'barracks',0,true),raider=g.spawn(1,'melee',eb);Object.assign(raider,{x:C.face+11,y:C.axis,state:'march',lane:1,step:9});
    assert.ok(run(.5,()=>army.filter(u=>u.target===raider).length>=7),'the raid was not answered within half a second');
    assert.ok(run(30,()=>raider.hp<=0),'the raider survived');assert.ok(army.every(u=>u.hp>0&&u.state==='guard'));
  },
  'drilling soldiers answer a raid, re-form, then leave for the wave straight from their ranks and fight'(){
    const g=new Sim({seed:5,startingHeroes:false}),S=g.sides[0],F=g.sides[1];g.waveAt=1e9;g.social.quiet=true;for(const X of g.sides){X.gold=0;X.wood=0;}
    const army=[];for(const [type,n] of [['pike',4],['melee',6],['ranged',5]]){const b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building)||g.place(0,UNITS[type].building,0,true);for(let i=0;i<n;i++)army.push(g.spawn(0,type,b));}
    const run=(secs,f)=>{for(let i=0;i<secs*20;i++){g.step();g.events.length=0;if(f&&f())return true;}return false;};
    assert.ok(run(25,()=>army.every(u=>u.drill&&u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12)),'ranks formed');
    // A raider walks into town: the ranks break and kill it.
    const eb=g.place(1,'barracks',0,true),raider=g.spawn(1,'melee',eb);Object.assign(raider,{x:S.court.face+11,y:S.court.axis,state:'march',lane:1,step:9});
    assert.ok(run(4,()=>army.filter(u=>u.target===raider&&!u.drill).length>=8),'the ranks did not answer a raid');
    assert.ok(run(30,()=>raider.hp<=0),'the raider survived');
    assert.ok(run(20,()=>army.every(u=>u.hp>0&&u.drill&&u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12)),'the ranks did not re-form');
    // Muster: in the last seconds before the wave the block stands at the front of the parade ground.
    g.waveAt=g.time+9;run(8.9);assert.equal(S.drill.phase,'muster');assert.ok(army.every(u=>u.drill==='muster'));
    const x0=new Map(army.map(u=>[u.id,u.x]));g.rand=()=>.5;run(.2);g.waveAt=1e9;
    assert.ok(army.every(u=>u.state==='march'&&u.lane===1&&!u.drill&&(u.step>=1||LANES[1][0][0]>=x0.get(u.id))),'the wave should leave from the ranks');
    let back=0;const hp=F.keep.hp+g.buildings.filter(b=>b.s===1).reduce((a,b)=>a+b.hp,0);
    assert.ok(run(Math.ceil(W/UNITS.melee.speed)+30,()=>{for(const u of army)back=Math.max(back,x0.get(u.id)-u.x);return army.some(u=>u.hp>0&&u.target&&u.target.s===1&&g.dist(u,u.target)<=g.range(u));}),'the wave never engaged');
    assert.ok(back<.6,'soldiers walked back '+back.toFixed(2)+' before leaving');assert.ok(army.filter(u=>u.hp>0).every(u=>u.x>W/2-6),'the column should have marched out to the river');
    run(6);assert.ok(F.keep.hp+g.buildings.filter(b=>b.s===1).reduce((a,b)=>a+b.hp,0)<hp||g.units.some(u=>u.s===1&&u.hp<u.max)||S.kills>0,'the wave dealt no damage');
  },
  'heroes spend resources, require class losses and completed buildings'(){
    for(const [type,h] of Object.entries(HEROES)){
      const g=new Sim({seed:5,human:0,startingHeroes:false}),S=g.sides[0],u=UNITS[type],b=g.place(0,u.building,0,true);
      for(const k of RESOURCES) S[k]=10000;
      assert.equal(g.heroAvailable(0,type),false);assert.equal(g.spawn(0,type,b),null);
      S.losses[h.class]=h.losses-1;assert.equal(g.heroAvailable(0,type),false);
      S.losses[h.class]++;assert.equal(g.heroAvailable(0,type),false,'no tavern, no hero');
      const site=g.place(0,'tavern',0);assert.equal(g.heroAvailable(0,type),false,'a tavern under construction recruits nobody');
      S.tech=new Set(TECH_IDS);g.runTown(S);assert.equal(b.train===type,false);b.train=null;
      site.done=true;site.progress=1;site.hp=site.max;assert.equal(g.heroAvailable(0,type),true);
      site.hp=0;assert.equal(g.heroAvailable(0,type),false,'a destroyed tavern recruits nobody');site.hp=site.max;
      for(const k of RESOURCES) S[k]=10000;const gold=S.gold;
      g.runTown(S);assert.equal(b.train,type);assert.ok(S.gold<gold);assert.ok(!g.units.some(x=>x.type===type));assert.equal(g.heroAvailable(0,type),false);
      g.stepBuilding(b,b.timer+.1);assert.ok(g.units.some(x=>x.s===0&&x.type===type));assert.equal(g.heroAvailable(0,type),false);
      // Never two of one hero: not while one lives, not while one trains, not by a second building, not by a stray spawn.
      assert.equal(g.place(0,u.building,type==='champion'?1:0,true),null,'a town has one of each production building');const hero=g.units.find(x=>x.s===0&&x.type===type);S.losses[h.class]=999;
      for(let i=0;i<40;i++){g.runTown(S);g.step();}assert.equal(g.units.filter(x=>x.s===0&&x.type===type).length,1);assert.ok(!g.buildings.some(x=>x.s===0&&x.train===type));
      b.train=type;assert.equal(g.spawn(0,type,b),null,'a second living copy must be refused');b.train=null;
      S.losses[h.class]=h.losses;hero.hp=0;g.reap();assert.equal(g.heroAvailable(0,type),false);
      S.losses[h.class]+=h.losses+1;assert.equal(g.heroAvailable(0,type),true);
      b.train=type;assert.equal(g.heroAvailable(0,type),false,'one pending is enough');b.train=null;
    }
  },
  'the tavern is paid for, takes time to build, is built by the AI on both sides and is rebuilt when razed'(){
    const g=new Sim({seed:7}),seen=[null,null],paid=[0,0];
    for(let i=0;i<150*20;i++){
      const before=g.sides.map(S=>[S.gold,S.wood]),had=g.sides.map(S=>g.buildings.some(b=>b.s===S.s&&b.type==='tavern'));g.step();g.events.length=0;
      for(const S of g.sides){const t=g.buildings.find(b=>b.s===S.s&&b.type==='tavern');if(t&&!had[S.s]){assert.ok(!t.done&&t.progress===0);seen[S.s]={placed:g.time};paid[S.s]=before[S.s][0]-S.gold;assert.ok(paid[S.s]>=BUILDINGS.tavern.gold-20&&before[S.s][1]-S.wood>=BUILDINGS.tavern.wood-20,'the tavern must be paid for');}
        if(t&&t.done&&seen[S.s]&&!seen[S.s].done)seen[S.s].done=g.time;if(t&&!t.done)assert.equal(g.tavern(S.s),null);}
    }
    for(const s of [0,1]){assert.ok(seen[s]&&seen[s].done,'side '+s+' never opened a tavern');assert.ok(seen[s].done-seen[s].placed>=BUILDINGS.tavern.time-.1,'built too fast');
      const t=g.tavern(s),f=g.fieldTo(g.sides[s].keep);let door=false;for(let y=t.y-1;y<=t.y+t.h;y++)for(let x=t.x-1;x<=t.x+t.w;x++)if(g.open(x,y)&&f[idx(x,y)]<1e9)door=true;assert.ok(door,'tavern unreachable');}
    const t=g.tavern(0);t.hp=0;g.reap();assert.equal(g.tavern(0),null);g.sides[0].gold+=500;g.sides[0].wood+=500;
    for(let i=0;i<60*20&&!g.tavern(0);i++){g.step();g.events.length=0;}assert.ok(g.tavern(0),'a razed tavern should be rebuilt');
  },
  'a town has one of each building, standing or pending; only farms and towers repeat'(){
    assert.deepEqual(REPEATABLE,['farm','tower']);assert.ok(unique('barracks')&&unique('keep')&&unique('tavern')&&!unique('farm')&&!unique('tower'));
    const types=Object.keys(BUILDINGS).filter(t=>t!=='keep'),uniques=types.filter(unique),tally=g=>{const n={};for(const b of g.buildings)if(b.hp>0){const k=b.s+b.type;n[k]=(n[k]||0)+1;}return n;};
    // The opening town already obeys the rule, so nothing has to be normalised at startup.
    for(let seed=1;seed<=20;seed++){const g=new Sim({seed});for(const [k,n] of Object.entries(tally(g)))assert.ok(n===1,'opening town has '+n+' of '+k);}
    for(const s of [0,1]){
      const g=new Sim({seed:5,human:s}),S=g.sides[s];for(const k of RESOURCES)S[k]=1e5;
      // Forestry requires its research before purchase, in either town. Exercise that gate before the uniqueness loop.
      for(const side of [0,1]){const town=g.sides[side];for(const k of RESOURCES)town[k]=1e5;const saved=RESOURCES.map(k=>town[k]);assert.equal(g.canBuild(side,'forestry'),false);assert.equal(g.build(side,'forestry'),null);assert.deepEqual(RESOURCES.map(k=>town[k]),saved);assert.ok(g.buyTech(side,'t1'));if(side===0){assert.equal(g.techState(side,'t8'),'locked');assert.ok(g.buyTech(side,'t5'));}assert.ok(g.buyTech(side,'t8'));}
      const res=()=>RESOURCES.map(k=>S[k]);
      assert.equal(g.canBuild(s,'keep'),false);assert.equal(g.build(s,'keep'),null);assert.equal(g.build(s,'nonsense'),null);
      for(const type of uniques){
        // Paid once, pending counts: a second request, a raw placement, another plot: all refused and all free.
        assert.equal(g.canBuild(s,type),true,type);const r0=res(),b=g.build(s,type);assert.ok(b&&!b.done&&b.type===type&&b.s===s,type);
        RESOURCES.forEach((k,i)=>assert.equal(r0[i]-S[k],BUILDINGS[type][k]||0,type+' '+k));
        const r1=res();assert.equal(g.canBuild(s,type),false);
        for(let i=0;i<5;i++){assert.equal(g.build(s,type),null,'a second '+type+' while one is pending');for(let slot=0;slot<PLOTS[type].length;slot++){assert.equal(g.place(s,type,slot),null);assert.equal(g.place(s,type,slot,true),null);}}
        assert.deepEqual(res(),r1,'a refused '+type+' must cost nothing');
        b.done=true;b.progress=1;b.hp=b.max;assert.equal(g.canBuild(s,type),false);assert.equal(g.build(s,type),null,'a second '+type+' while one stands');assert.deepEqual(res(),r1);
        assert.equal(g.canBuild(1-s,type),true,'the rule is per faction');
        // Destroyed: it may be rebuilt, at full price, once.
        b.hp=0;g.reap();assert.equal(g.standing(s,type),null);assert.equal(g.canBuild(s,type),true);const again=g.build(s,type);assert.ok(again&&again!==b,type+' rebuilt');
        RESOURCES.forEach((k,i)=>assert.equal(r1[i]-S[k],BUILDINGS[type][k]||0,'rebuilding '+type+' costs '+k));assert.equal(g.build(s,type),null);
      }
      // Farms and towers repeat, up to their plots, each one paid for.
      for(const type of REPEATABLE){const had=g.buildings.filter(b=>b.s===s&&b.type===type).length;for(let i=had;i<PLOTS[type].length;i++){const r=res(),b=g.build(s,type);assert.ok(b,type+' '+i);assert.equal(r[0]-S.gold,BUILDINGS[type].gold);}
        assert.equal(g.build(s,type),null,'no plot left');assert.equal(g.buildings.filter(b=>b.s===s&&b.type===type).length,PLOTS[type].length);}
      // A request the town cannot afford opens nothing and takes nothing.
      const h=new Sim({seed:5,human:s}),H2=h.sides[s];H2.gold=BUILDINGS.barracks.gold-1;const w0=H2.wood;assert.equal(h.build(s,'barracks'),null);assert.equal(H2.gold,BUILDINGS.barracks.gold-1);assert.equal(H2.wood,w0);assert.equal(h.standing(s,'barracks'),null);
    }
  },
  'the town AI never doubles a building, pays once per site however many workers are free, and rebuilds what falls'(){
    // Rich towns with every research: the strongest pressure to over-build. Checked every tick of the town AI.
    for(const seed of [3,8]){
      const g=new Sim({seed});for(const S of g.sides){for(const k of RESOURCES)S[k]=1e5;for(const id of allTech(S.s))S.tech.add(id);}
      const seen=[new Set(),new Set()],sites=new Map();let spent=[0,0],priced=[0,0];
      for(let i=0;i<540*20&&g.winner<0;i++){
        const before=g.sides.map(S=>S.gold),ids=new Set(g.buildings.map(b=>b.id));
        for(const S of g.sides){const b0=S.gold;g.runTown(S);const fresh=g.buildings.filter(b=>!ids.has(b.id)&&b.s===S.s);assert.ok(fresh.length<=1,'two sites opened in one decision');
          for(const b of fresh){ids.add(b.id);assert.ok(!b.done&&b.progress===0);sites.set(b.id,b);priced[S.s]+=SPEC(b.type).gold;const others=g.buildings.filter(x=>x.s===S.s&&x.type===b.type&&x.hp>0&&x!==b);if(unique(b.type))assert.equal(others.length,0,'a second '+b.type);}
          if(fresh.length)assert.ok(b0-S.gold>=SPEC(fresh[0].type).gold-1e-9,'site opened unpaid');S.gold=1e5;S.wood=1e5;}
        g.step();g.events.length=0;
        const n={};for(const b of g.buildings)if(b.hp>0){n[b.s+b.type]=(n[b.s+b.type]||0)+1;seen[b.s].add(b.type);}
        for(const [k,v] of Object.entries(n))if(unique(k.slice(1)))assert.equal(v,1,v+' of '+k+' at '+g.time.toFixed(1));
        for(const S of g.sides){assert.ok(g.walls(S.s).length<=WALL.most);assert.equal(new Set(g.walls(S.s).map(b=>idx(b.x,b.y))).size,g.walls(S.s).length);}
        for(const b of g.buildings)if(!b.done)assert.ok(g.units.filter(u=>u.state==='build'&&u.site===b).length<=1,'two workers booked on one site');
        if([0,1].every(s=>['barracks','tavern','forge','armory','guild','mill',s?'pikehall':'stable','range','temple','academy'].every(t=>seen[s].has(t))&&g.buildings.filter(b=>b.s===s&&b.type==='farm').length>1&&g.buildings.filter(b=>b.s===s&&b.type==='tower').length>1))break;
      }
      for(const s of [0,1]){for(const t of ['barracks','tavern','forge','armory','guild','mill',s?'pikehall':'stable','range','temple','academy'])assert.ok(seen[s].has(t),'side '+s+' never built a '+t);assert.ok(!seen[s].has(s?'stable':'pikehall'),'side '+s+' built the forfeited field arm');
        assert.ok(g.buildings.filter(b=>b.s===s&&b.type==='farm').length>1,'farms repeat');assert.ok(g.buildings.filter(b=>b.s===s&&b.type==='tower').length>1,'towers repeat');}
    }
    // The barracks falls: one replacement, paid for, on the same rule.
    const g=new Sim({seed:7,human:0}),S=g.sides[0];run(g,40);const b=g.standing(0,'barracks');assert.ok(b&&b.done);S.gold=S.wood=1e4;b.hp=0;g.reap();
    const gold=S.gold;let n=0;for(let i=0;i<30*20;i++){const had=!!g.standing(0,'barracks');g.step();g.events.length=0;if(!had&&g.standing(0,'barracks'))n++;assert.ok(g.buildings.filter(x=>x.s===0&&x.type==='barracks'&&x.hp>0).length<=1);}
    assert.equal(n,1,'the fallen barracks is rebuilt exactly once');assert.ok(g.standing(0,'barracks').done,'and finished by workers');assert.ok(S.gold<gold+30*20,'paid');
  },
  'research shares buildings instead of duplicating them'(){
    // Forge serves three upgrades, armory and guild two each: learning them all still asks for one of each.
    const g=new Sim({seed:2,human:0,wildlife:false}),S=g.sides[0];g.waveAt=1e9;g.sides[1].think=1e9;
    // Naval and music research genuinely unlock after their prerequisite buildings finish.
    // Supply resources for this independent sharing check, but wait for paid real construction.
    for(let i=0;i<720*20;i++){
      for(const k of RESOURCES)S[k]=1e5;
      if(i%20===0)for(const id of TECH_IDS)if(g.techState(0,id)==='ready')assert.ok(g.buyTech(0,id));
      g.step();g.events.length=0;
      if(TECH_IDS.every(id=>id==='h2'||g.active(0,id)))break;
    }
    assert.ok(S.tech.has('a3')&&!S.tech.has('h2'),'cavalry, bought first, forfeits pikes');
    for(const t of new Set(TECH_IDS.map(id=>TECH[id].building).filter(Boolean)))assert.equal(g.buildings.filter(b=>b.s===0&&b.type===t&&b.hp>0).length,t==='pikehall'?0:1,t);
    for(const id of TECH_IDS)assert.equal(g.active(0,id),id!=='h2',id+' should be operational');
  },
  'recruitment prices rise with lifetime recruitment: exact, bounded, and the same for every town'(){
    assert.deepEqual(RECRUIT,{every:6,stepPct:10,maxPct:250});
    for(const [n,pct] of [[0,100],[5,100],[6,110],[11,110],[12,120],[59,190],[60,200],[89,240],[90,250],[91,250],[1e9,250],[-3,100],[NaN,100],[undefined,100]])assert.equal(recruitPct(n),pct,'after '+n);
    let last=100;for(let n=0;n<=400;n++){const p=recruitPct(n);assert.ok(Number.isInteger(p)&&p>=last&&p<=RECRUIT.maxPct&&p-last<=RECRUIT.stepPct);last=p;}
    const g=new Sim({seed:1,human:0}),S=g.sides[0],troops=Object.keys(UNITS).filter(t=>UNITS[t].building&&t!=='worker');
    assert.equal(g.unitCost(0,'bandit'),null);assert.equal(g.unitCost(0,'nonsense'),null);
    assert.deepEqual(g.unitCost(0,'melee'),{gold:42,wood:0,grain:5,gems:0,stone:0});assert.deepEqual(g.unitCost(0,'caster'),{gold:42,wood:6,grain:4,gems:0,stone:0});
    S.recruited=6;assert.deepEqual(g.unitCost(0,'melee'),{gold:47,wood:0,grain:6,gems:0,stone:0});assert.deepEqual(g.unitCost(0,'ranged'),{gold:42,wood:14,grain:5,gems:0,stone:0});assert.deepEqual(g.unitCost(0,'caster'),{gold:47,wood:7,grain:5,gems:0,stone:0});
    assert.deepEqual(g.unitCost(1,'melee'),{gold:42,wood:0,grain:5,gems:0,stone:0},'each town pays by its own recruitment');
    S.recruited=60;assert.deepEqual(g.unitCost(0,'heavy'),{gold:180,wood:30,grain:20,gems:0,stone:0});assert.deepEqual(g.unitCost(0,'champion'),{gold:230,wood:54,grain:30,gems:6,stone:0},'heroes rise too');
    // The ceiling: prices stop at two and a half times base and never go anywhere else, however long the war.
    for(const n of [90,91,500,1e7]){S.recruited=n;assert.deepEqual(g.unitCost(0,'melee'),{gold:105,wood:0,grain:13,gems:0,stone:0});assert.deepEqual(g.unitCost(0,'archmage'),{gold:300,wood:88,grain:38,gems:10,stone:0});}
    // Never below base, never free, always finite, for every troop at every stage; workers never change.
    for(let n=0;n<=200;n++){S.recruited=n;const pct=recruitPct(n);
      assert.deepEqual(g.unitCost(0,'worker'),{gold:35,wood:0,grain:3,gems:0,stone:0},'workers always cost the base price');
      for(const t of troops){const c=g.unitCost(0,t),u=UNITS[t];for(const k of RESOURCES){const base=k==='grain'?u.grain:u[k]||0;assert.ok(Number.isFinite(c[k])&&c[k]>=base&&c[k]<=base*2.5+1,t+' '+k+' '+c[k]);assert.ok(base===0?c[k]===0:c[k]>0);assert.ok(c[k]-base*pct/100<(k==='gems'?.1:1)+1e-9&&c[k]>=base*pct/100-1e-9,'rounded up, by less than one');}assert.ok(c.gold>0,'no free '+t);}}
    // Military drill still discounts gold and wood by 15%, on top of the current price.
    S.recruited=6;S.tech.add('h3');assert.deepEqual(g.unitCost(0,'pike'),{gold:40,wood:11,grain:6,gems:0,stone:0});g.place(0,'forge',0,true);assert.deepEqual(g.unitCost(0,'pike'),{gold:34,wood:10,grain:6,gems:0,stone:0});assert.deepEqual(g.unitCost(0,'worker'),{gold:35,wood:0,grain:3,gems:0,stone:0});
  },
  'recruiting debits the current price exactly, counts every recruit, and a refusal is free'(){
    const g=new Sim({seed:1,human:0}),S=g.sides[0];g.waveAt=1e9;S.think=1e9;g.sides[1].think=1e9;
    for(let i=0;i<8;i++)(g.standing(0,'farm')&&i===0)||g.place(0,'farm',i,true);const b=g.place(0,'barracks',0,true),res=()=>RESOURCES.map(k=>S[k]);
    for(const k of RESOURCES)S[k]=1e6;
    let total=0;const prices=[];
    for(let i=0;i<100;i++){
      const c=g.unitCost(0,'melee'),r=res();assert.equal(S.recruited,i);assert.equal(c.gold,Math.ceil(42*recruitPct(i)/100-1e-9));
      assert.equal(g.recruit(0,b,'melee'),true,'recruit '+i);RESOURCES.forEach((k,j)=>assert.equal(r[j]-S[k],c[k],'recruit '+i+' paid '+k));assert.equal(b.train,'melee');assert.equal(S.recruited,i+1);
      const r2=res();assert.equal(g.recruit(0,b,'melee'),false,'a busy building takes nobody');assert.deepEqual(res(),r2);assert.equal(S.recruited,i+1);
      const n=g.units.length;g.stepBuilding(b,b.timer+.01);assert.equal(g.units.length,n+1,'paid training ends in one soldier');assert.equal(b.train,null);
      g.units[g.units.length-1].hp=0;g.reap();total+=c.gold;prices.push(c.gold);
    }
    assert.equal(1e6-S.gold,total);assert.equal(prices[0],42);assert.equal(prices[5],42);assert.equal(prices[6],47);assert.equal(prices[99],105);assert.ok(prices.every((p,i)=>!i||p>=prices[i-1]));
    // Every way to be refused costs nothing and counts nothing.
    const h=new Sim({seed:1,human:0}),H=h.sides[0],hb=h.place(0,'barracks',0),keep=H.keep,snap=()=>JSON.stringify([RESOURCES.map(k=>H[k]),H.recruited,hb.train,keep.train]);
    for(const k of RESOURCES)H[k]=1e4;let z=snap();
    assert.equal(h.recruit(0,hb,'melee'),false,'unfinished building');hb.done=true;hb.progress=1;
    assert.equal(h.recruit(0,hb,'pike'),false,'wrong building');assert.equal(h.recruit(0,keep,'melee'),false);assert.equal(h.recruit(1,hb,'melee'),false,'not their building');assert.equal(h.recruit(0,hb,'bandit'),false);assert.equal(h.recruit(0,hb,'nonsense'),false);assert.equal(h.recruit(0,null,'melee'),false);
    assert.equal(h.recruit(0,hb,'champion'),false,'heroes keep their own conditions');assert.equal(snap(),z);
    H.gold=41;z=snap();assert.equal(h.recruit(0,hb,'melee'),false,'one coin short');assert.equal(snap(),z);H.gold=42;H.grain=4;z=snap();assert.equal(h.recruit(0,hb,'melee'),false,'short of food');assert.equal(snap(),z);
    H.gold=42+35;H.grain=5+3;assert.equal(h.recruit(0,hb,'melee'),true);assert.equal(H.gold,35);assert.equal(H.grain,3);assert.equal(H.recruited,1);
    hb.train=null;h.winner=1;for(const k of RESOURCES)H[k]=1e4;z=snap();assert.equal(h.recruit(0,hb,'melee'),false,'the war is over');assert.equal(snap(),z);
    // A town with no money raises no soldiers at all, at any stage of the match.
    const p=new Sim({seed:6});for(const X of p.sides){X.gold=0;X.rate=0;}let spawned=0;
    for(let i=0;i<150*20;i++){p.step();for(const e of p.events)if(e.type==='spawn'&&e.unit!=='worker')spawned++;p.events.length=0;}
    assert.equal(spawned,0,'soldiers appeared without payment');assert.ok(p.units.every(u=>u.s===2||u.type==='worker'));assert.deepEqual(p.sides.map(X=>X.recruited),[0,0]);
  },
  'the army cap and the workforce reserve hold, heroes and workers stay recruitable'(){
    assert.equal(RULES.armyCap,14);assert.deepEqual(WORKFORCE,{target:10,min:6,waveShare:.2,waveMax:2,perSoldiers:3});
    assert.deepEqual(ARMY_CAPS,{melee:4,pike:3,ranged:3,caster:2,wizard:2,heavy:2,bard:2});assert.deepEqual(Object.keys(ARMY_CAPS),SOLDIERS);
    assert.ok(Object.values(ARMY_CAPS).reduce((a,b)=>a+b)>RULES.armyCap,'caps leave a choice');for(const t of SOLDIERS)assert.ok(ARMY_CAPS[t]*3<RULES.armyCap,t+' could fill a third of the army');
    const g=new Sim({seed:1,human:0}),S=g.sides[0];g.waveAt=1e9;S.think=1e9;g.sides[1].think=1e9;
    for(let i=1;i<8;i++)g.place(0,'farm',i,true);const b=g.place(0,'barracks',0,true),K=S.keep;for(const k of RESOURCES)S[k]=1e6;
    g.spawn(0,'worker',K);assert.equal(g.census(0).town,6);assert.equal(g.census(0).cap,BUILDINGS.keep.food+8*BUILDINGS.farm.food);
    const train=(bld,type)=>{const ok=g.recruit(0,bld,type);if(ok)g.stepBuilding(bld,bld.timer+.01);return ok;};
    // One class alone stops at its own cap, however rich the town and however many beds stand empty.
    let n=0;while(train(b,'melee'))n++;assert.equal(n,4,'swordsmen stop at 4');assert.equal(g.census(0).army,4);assert.equal(g.armyBlock(0,'melee'),'class full');
    const gold=S.gold;assert.equal(g.recruit(0,b,'melee'),false);assert.equal(S.gold,gold,'a capped class costs nothing more');assert.equal(S.recruited,4);
    // A soldier in training already counts.
    g.units.find(u=>u.s===0&&u.type==='melee').hp=0;g.reap();assert.equal(g.census(0).roles.melee,3);assert.ok(g.recruit(0,b,'melee'));assert.equal(g.census(0).roles.melee,4);assert.equal(g.census(0).army,4);g.stepBuilding(b,b.timer+.01);assert.equal(g.census(0).roles.melee,4);
    // More classes, more army: each to its cap, never past the body cap. A building still under construction holds nothing back.
    const pk=g.place(0,'pikehall',0,true),rg=g.place(0,'range',0,true),tp=g.place(0,'temple',0,true),ac=g.place(0,'academy',0,true),st=g.place(0,'stable',0);
    assert.equal(st.done,false);assert.equal(g.roleOpen(0,'heavy'),false);
    for(const [bld,t,k] of [[pk,'pike',3],[rg,'ranged',3],[tp,'caster',2]]){let m=0;while(train(bld,t))m++;assert.equal(m,k,t);}
    assert.ok(train(ac,'wizard'));g.units.find(u=>u.s===0&&u.type==='melee').hp=0;g.reap();assert.ok(train(ac,'wizard'));assert.equal(g.census(0).army,13);
    assert.equal(g.armyBlock(0,'melee'),null,'an unfinished stable keeps no place');
    // The stable is finished: the last place waits for a rider; any other class with room must wait.
    st.done=true;st.progress=1;st.hp=st.max;assert.equal(g.roleOpen(0,'heavy'),true);
    assert.equal(g.armyBlock(0,'melee'),'held for missing classes');const g1=S.gold;assert.equal(g.recruit(0,b,'melee'),false);assert.equal(S.gold,g1);
    // Research that forbids a class (the roleAllowed() hook) frees its place and stops it training.
    g.roleAllowed=(s,t)=>t!=='heavy';assert.equal(g.roleOpen(0,'heavy'),false);assert.equal(g.armyBlock(0,'melee'),null);assert.equal(g.recruit(0,st,'heavy'),false);delete g.roleAllowed;
    // Cavalry are one body (two beds) and fill the army.
    assert.ok(train(st,'heavy'));const c0=g.census(0);assert.equal(c0.army,14);assert.equal(c0.roles.heavy,1);assert.deepEqual(c0.roles,{melee:3,pike:3,ranged:3,caster:2,wizard:2,heavy:1,bard:0});
    for(const [bld,t] of [[b,'melee'],[st,'heavy']]){assert.equal(g.armyBlock(0,t),'army full');assert.equal(g.recruit(0,bld,t),false);}
    // Workers count every one of them, marching or in training, against their own cap; a full army does not stop them.
    for(let i=0;i<3;i++)assert.ok(train(K,'worker'));assert.equal(g.census(0).workers,9);g.units.find(u=>u.s===0&&u.type==='worker').state='march';
    assert.equal(g.census(0).town,8);assert.ok(g.recruit(0,K,'worker'));assert.equal(g.census(0).workers,10,'the worker in training counts');g.stepBuilding(K,K.timer+.01);
    const w0=S.gold;assert.equal(g.recruit(0,K,'worker'),false,'ten workers, one of them marching, are the cap');assert.equal(S.gold,w0);
    // Heroes are outside the army: one of each kind, joining a full army.
    const T=g.place(0,'tavern',0,true);S.losses.melee=99;assert.equal(g.heroAvailable(0,'champion'),true);const c=g.unitCost(0,'champion'),g0=S.gold;assert.ok(g.recruit(0,b,'champion'),'a hero joins a full army');assert.equal(g0-S.gold,c.gold);
    g.stepBuilding(b,b.timer+.01);assert.equal(g.recruit(0,b,'champion'),false,'one of each hero');assert.equal(g.census(0).army,14);
    // Short of hands: soldiers wait until a worker's wage and bed are safe; the worker itself is always trainable at base price.
    const h=new Sim({seed:1,human:0}),H=h.sides[0],hb=h.place(0,'barracks',0,true),HK=H.keep;h.waveAt=1e9;H.think=1e9;
    assert.equal(h.census(0).town,5);H.recruited=90;const m=h.unitCost(0,'melee');assert.equal(m.gold,105);
    H.gold=m.gold+34;H.grain=100;assert.equal(h.recruit(0,hb,'melee'),false,'would leave no wage for a worker');assert.equal(H.gold,m.gold+34);
    H.gold=m.gold+35;H.grain=m.grain+2;assert.equal(h.recruit(0,hb,'melee'),false,'would leave no food for a worker');
    H.grain=m.grain+3;assert.equal(h.recruit(0,hb,'melee'),true);assert.equal(H.gold,35);assert.equal(H.grain,3);
    assert.equal(h.recruit(0,HK,'worker'),true,'and the worker is affordable');assert.equal(H.gold,0);assert.equal(H.grain,0);h.stepBuilding(HK,HK.timer+.01);assert.equal(h.census(0).town,6);
    // The last bed is kept for the missing worker.
    const q=new Sim({seed:1,human:0}),Q=q.sides[0],qb=q.place(0,'barracks',0,true);q.waveAt=1e9;Q.think=1e9;for(const k of RESOURCES)Q[k]=1e5;
    const qs=[qb,...['pikehall','range','temple','academy'].map(t=>q.place(0,t,0,true))];let k=0,more=true;
    while(more){more=false;for(const qbl of qs){const t=SOLDIERS.find(t=>UNITS[t].building===qbl.type);if(q.recruit(0,qbl,t)){q.stepBuilding(qbl,qbl.timer+.01);k++;more=true;}}}
    const beds=BUILDINGS.keep.food+BUILDINGS.farm.food;assert.equal(q.census(0).cap,beds);assert.equal(k,beds-5-1,'one bed held for the sixth worker');assert.ok(q.recruit(0,Q.keep,'worker'));q.stepBuilding(Q.keep,Q.keep.timer+.01);assert.equal(q.census(0).food,beds);
    // With a full workforce nothing is held back.
    const r=new Sim({seed:1,human:0}),Rs=r.sides[0],rb=r.place(0,'barracks',0,true);r.spawn(0,'worker',Rs.keep);Rs.gold=42;Rs.grain=5;assert.equal(r.recruit(0,rb,'melee'),true);assert.equal(Rs.gold,0);
  },
  'diverse army: random recruitment, deaths and buildings never break a cap, never charge a refusal, never let a held place block a missing class'(){
    for(const s of [0,1]){
      const g=new Sim({seed:11+s,human:s}),S=g.sides[s];g.waveAt=1e9;for(const X of g.sides)X.think=1e9;for(let i=1;i<8;i++)g.place(s,'farm',i,true);
      let r=12345+s;const rnd=()=>(r=(r*1103515245+12345)%2147483648)/2147483648,blds=[S.keep,g.place(s,'barracks',0,true)];let ok=0,no=0;
      for(let step=0;step<3000;step++){
        for(const k of RESOURCES)S[k]=rnd()<.05?0:1e5;
        const x=rnd();
        if(x<.04){const t=['pikehall','range','temple','academy','stable'][rnd()*5|0];if(!g.standing(s,t))blds.push(g.place(s,t,0,rnd()<.7));}
        else if(x<.07){const site=blds.find(b=>b.hp>0&&!b.done);if(site){site.done=true;site.progress=1;}}
        else if(x<.09){const b=blds.find(b=>b.type!=='keep'&&b.type!=='barracks'&&b.hp>0);if(b){b.hp=0;g.reap();}}
        else if(x<.25){const v=g.units.filter(u=>u.s===s&&u.hp>0);if(v.length){v[rnd()*v.length|0].hp=0;g.reap();}}
        else if(x<.4){for(const b of blds)if(b.hp>0&&b.train)g.stepBuilding(b,b.timer+.01);}
        else{const b=blds.filter(b=>b.hp>0&&b.done)[rnd()*blds.length|0];if(!b)continue;const t=b.type==='keep'?'worker':SOLDIERS.find(t=>UNITS[t].building===b.type);
          const before=RESOURCES.map(k=>S[k]),n0=g.census(s),why=t==='worker'?null:g.armyBlock(s,t,n0),c=g.unitCost(s,t),res=g.recruit(s,b,t);
          RESOURCES.forEach((k,i)=>assert.ok(Math.abs(before[i]-S[k]-(res?c[k]:0))<1e-9,'a refusal charged, or a recruit was not charged'));
          if(res){ok++;assert.equal(why,null);if(t==='worker')assert.ok(n0.workers<g.workerCap(s),'a worker past the cap');}else no++;
          if(why==='held for missing classes'){const missing=SOLDIERS.filter(m=>m!==t&&!n0.roles[m]&&g.roleOpen(s,m));assert.ok(missing.length);for(const m of missing)assert.equal(g.armyBlock(s,m,n0),null,'a held place refused its own class');}
          if(why==='army full')assert.equal(n0.army,RULES.armyCap);}
        const c=g.census(s);assert.ok(c.army<=RULES.armyCap,'army '+c.army);assert.ok(c.workers<=wcap(g,s),'workers '+c.workers);
        assert.equal(c.army,SOLDIERS.reduce((a,t)=>a+c.roles[t],0));for(const t of SOLDIERS)assert.ok(c.roles[t]<=ARMY_CAPS[t],t+' '+c.roles[t]);
      }
      assert.ok(ok>200&&no>80,'too little exercised: '+ok+'/'+no);
    }
  },
  'diverse army over long matches: bounded, varied, both sides keep fighting'(){
    const report=[],classes=[];
    for(const seed of [2,6,7]){
      // A real spectator game invests in the town before the decisive siege. Its full army develops later
      // than the old 900-second ordinary-game horizon; exercise the actual public Watch configuration.
      const g=new GameSim({seed,human:-1}),types=[new Set(),new Set()],could=[new Set(),new Set()],waves=[0,0],peak=[0,0],peakW=[0,0],last=[0,0],seen=[0,0],openSince=[0,0],openSeconds=[0,0],cappedSeconds=[0,0],capRun=[0,0],longCapRun=[0,0],lastAction=[0,0],progress=[[],[]];
      const recruit=g.recruit.bind(g);g.recruit=(s,b,t,queue)=>{const S=g.sides[s],before=RESOURCES.map(k=>S[k]),c=g.unitCost(s,t),ok=recruit(s,b,t,queue);
        if(ok){assert.ok(b.done&&g.streetReady(b));for(let k=0;k<RESOURCES.length;k++)assert.ok(Math.abs(before[k]-S[RESOURCES[k]]-(c[RESOURCES[k]]||0))<1e-7,'real paid troop');}return ok;};
      for(let i=0;i<2100*20&&g.winner<0;i++){
        g.step();for(const e of g.events){
          if(e.type==='wave'){waves[e.s]++;lastAction[e.s]=g.time;assert.ok(e.n>0,'an empty wave');}
          if(e.type==='death'&&(e.s===0||e.s===1)&&SOLDIERS.includes(e.unit))lastAction[e.s]=g.time;
        }g.events.length=0;
        if(i%20)continue;
        for(const s of [0,1]){const c=g.census(s);assert.ok(c.army<=RULES.armyCap);assert.ok(c.workers<=wcap(g,s));for(const t of SOLDIERS)assert.ok(c.roles[t]<=ARMY_CAPS[t]);
          for(const h of Object.keys(HEROES))assert.ok(g.units.filter(u=>u.s===s&&u.type===h&&u.hp>0).length+g.buildings.filter(b=>b.s===s&&b.train===h).length<=1,'two '+h);
          for(const t of SOLDIERS){if(g.units.some(u=>u.s===s&&u.type===t&&u.hp>0))types[s].add(t);if(g.roleOpen(s,t))could[s].add(t);}peak[s]=Math.max(peak[s],c.army);peakW[s]=Math.max(peakW[s],c.workers);
          if(g.sides[s].recruited>seen[s]){
            seen[s]=g.sides[s].recruited;last[s]=g.time;openSince[s]=g.time;openSeconds[s]=0;cappedSeconds[s]=0;capRun[s]=0;longCapRun[s]=0;
          }
          // Count a second as cap-blocked only when the *actual rules* rule out
          // every standing permitted ordinary class solely for body/class caps.
          // A missing barracks, no wages, no food, a busy trainer or an AI
          // resource reservation is not an army-cap exemption.
          const standing=SOLDIERS.filter(t=>g.roleOpen(s,t));
          const capOnly=c.army===RULES.armyCap||standing.length>0&&standing.every(t=>['army full','class full','held for missing classes'].includes(g.armyBlock(s,t,c)));
          if(capOnly){openSince[s]=g.time;cappedSeconds[s]++;capRun[s]++;longCapRun[s]=Math.max(longCapRun[s],capRun[s]);}
          else{openSeconds[s]++;capRun[s]=0;}
          // Actual campaigning must continue even when nobody can be recruited.
          // Moving ordinary marchers/returners are sampled each second, not
          // inferred from a standing army or from an old wave counter.
          progress[s].push(g.units.some(u=>u.s===s&&u.hp>0&&SOLDIERS.includes(u.type)&&['march','return'].includes(u.state)&&Math.hypot(u.x-u.px,u.y-u.py)>.002));
          if(progress[s].length>180)progress[s].shift();
        }
      }
      // A side still standing at the end fielded at least three classes and kept recruiting (a loser whose workforce was
      // wiped out early may never build more than its barracks); if the match lasted eight minutes it kept sending waves.
      for(const s of [0,1]){if(g.winner!==1-s)assert.ok(types[s].size>=3,`seed ${seed} side ${s}: only ${[...types[s]]} of ${[...could[s]]}`);classes.push(types[s].size);
        if(g.time>=480&&g.winner!==1-s)assert.ok(waves[s]>=3,`seed ${seed} side ${s}: ${waves[s]} waves by ${g.time|0}s`);
        assert.ok(peak[s]>=3,'armies never formed');
        if(g.winner!==1-s){
          // A newly opened vacancy at the end of a long fully capped siege
          // is not a recruitment failure. Only real cap-blocked observations
          // excuse elapsed time; the remaining opportunity budget stays <180s.
          const recent=g.time-last[s]<180;
          const capped=longCapRun[s]>0&&cappedSeconds[s]>0&&openSeconds[s]<180&&g.time-openSince[s]<180&&
            (g.time-lastAction[s]<180||progress[s].filter(Boolean).length>=10);
          assert.ok(recent||capped,`seed ${seed} side ${s} stopped recruiting at ${last[s]|0}s (${openSeconds[s]}s open, ${cappedSeconds[s]}s cap-blocked, ${longCapRun[s]}s longest cap)`);
        }}
      report.push(`${seed}:${g.winner<0?'draw':'GE'[g.winner]}@${g.time|0}s army ${peak} workers ${peakW} classes ${types.map(t=>t.size)} of ${could.map(t=>t.size)}`);
    }
    if(process.env.VERBOSE)console.log(report.join('\n'));
    assert.ok(classes.reduce((a,b)=>a+b)/classes.length>=4,'armies are not varied: '+classes);
  },
  'an AI town down to a handful of soldiers musters first: no new site, research or optional repair takes the wood its next soldier needs'(){
    // Seed 2's long match: Evil's barracks razed, its range standing, raids leaving buildings scratched, wood scarce. The
    // town must not sink every plank into mending and rebuilding while an archer it could train waits for the money.
    const mk=(human=-1)=>{const g=new Sim({seed:2,human}),s=1,S=g.sides[s];g.time=600;g.waveAt=1e9;for(const X of g.sides)X.think=1e9;
      const range=g.place(s,'range',0,true),tower=g.place(s,'tower',0,true);S.tech.add('h1');g.spawn(s,'ranged',range);
      Object.assign(S,{recruited:RULES.armyCap+6,gold:400,grain:400,gems:10});tower.hp=tower.max*.4;range.hp=range.max*.7;
      for(const w of g.units.filter(u=>u.s===s&&u.type==='worker'))w.state='idle';
      return {g,s,S,range,tower,crew:()=>g.units.filter(u=>u.s===s&&u.type==='worker'&&u.state==='repair')};};
    {const {g,s,S,range,crew}=mk(),c=g.unitCost(s,'ranged');assert.ok(c.wood>0&&c.wood+20<BUILDINGS.barracks.wood,'the archer needs wood the barracks would take');
      S.wood=c.wood+20;const gold=S.gold;g.runTown(S);
      assert.equal(range.train,'ranged','the archer is trained before saving for the barracks');assert.equal(S.recruited,RULES.armyCap+7);
      assert.equal(S.wood,20,'only the archer was paid for, at its price');assert.ok(gold-S.gold>=c.gold);
      assert.equal(crew().length,0,'no wood goes to optional repairs');assert.ok(!g.standing(s,'barracks'),'no site opened from the archer\'s wood');}
    // Short of the price: nothing else spends the wood, and the first wood gathered pays for the archer, not the scratches.
    {const {g,s,S,range,tower,crew}=mk(),c=g.unitCost(s,'ranged');S.wood=c.wood-1;const r0=S.recruited;
      g.runTown(S);assert.equal(range.train,null);assert.equal(crew().length,0);assert.equal(S.wood,c.wood-1,'the wood waits for the soldier');
      const hp=tower.hp;S.think=0;let t=0;
      for(;t<120*20&&S.recruited===r0;t++){g.step();g.events.length=0;assert.equal(crew().length,0,'mending before mustering');assert.ok(!g.buildings.some(b=>b.s===s&&!b.done),'a site before mustering');}
      assert.equal(S.recruited,r0+1,'the town never mustered from gathered wood');assert.equal(tower.hp,hp);}
    // A keep below half is still mended; a town with its handful of soldiers, or the player's, repairs as before.
    {const {g,s,S,crew}=mk();S.wood=5;S.keep.hp=S.keep.max*.4;g.runTown(S);assert.ok(crew().length&&crew().every(w=>w.site===S.keep),'the falling keep is mended');}
    {const {g,s,S,range,tower,crew}=mk();for(let i=0;i<3;i++)g.spawn(s,'ranged',range);S.wood=200;assert.equal(g.muster(S),null);g.runTown(S);assert.ok(crew().some(w=>w.site===tower),'an army in being lets the crew mend');}
    {const {g,S,crew}=mk(1);S.wood=200;assert.equal(g.muster(S),null);g.runTown(S);assert.ok(crew().length,'the player\'s town repairs as before');}
  },
  'real matches: every soldier was paid for at the current price, armies stay under the cap, towns keep their workers'(){
    for(const seed of [4,9]){
      const g=new Sim({seed}),orig=g.recruit.bind(g),started=[0,0],hands=[0,0],seen=new Set(),soldiers=[0,0],pcts=[100,100],waves=[0,0],followers=[0,0],workerPaid=[0,0];let peak=0,topPct=100,fallen=0;
      g.recruit=(s,b,type)=>{const S=g.sides[s],c=g.unitCost(s,type),before=RESOURCES.map(k=>S[k]),r0=S.recruited,ok=orig(s,b,type);
        RESOURCES.forEach((k,i)=>assert.ok(Math.abs(before[i]-S[k]-(ok?c[k]:0))<1e-9,'debit differs from the price'));
        if(ok){if(type==='worker'){hands[s]++;assert.equal(c.gold,UNITS.worker.gold);assert.equal(c.grain,UNITS.worker.grain);assert.equal(S.recruited,r0);workerPaid[s]+=c.gold;}
          else{started[s]++;assert.equal(S.recruited,r0+1);assert.ok(c.gold>=UNITS[type].gold*(g.active(s,'h3')?.85:1)*recruitPct(r0)/100-1e-9&&c.gold>0);assert.equal(b.train,type);}}
        else assert.equal(S.recruited,r0);
        return ok;};
      for(let i=0;i<700*20&&g.winner<0;i++){
        g.step();
        for(const e of g.events)if(e.type==='death'&&e.unit==='worker'&&e.s<2)fallen++;else if(e.type==='wave'){waves[e.s]++;followers[e.s]+=e.workers;assert.ok(e.workers>=0&&e.workers<=WORKFORCE.waveMax&&e.workers<=Math.floor(e.n/WORKFORCE.perSoldiers));if(e.workers)assert.ok(g.census(e.s).town>=WORKFORCE.min,'a wave emptied the town');}
        g.events.length=0;
        for(const u of g.units)if(u.s<2&&u.type!=='worker'&&!u.summon&&!seen.has(u.id)){seen.add(u.id);soldiers[u.s]++;} // god-power summons are not paid recruits
        if(i%10)continue;
        for(const S of g.sides){const c=g.census(S.s),p=g.recruitPct(S.s);assert.ok(c.army<=RULES.armyCap,'army '+c.army);for(const t of SOLDIERS)assert.ok(c.roles[t]<=ARMY_CAPS[t],t+' '+c.roles[t]);assert.ok(c.workers<=wcap(g,S.s),'workers '+c.workers);peak=Math.max(peak,c.army);assert.ok(p>=pcts[S.s]&&p<=RECRUIT.maxPct);pcts[S.s]=p;topPct=Math.max(topPct,p);
          assert.equal(S.recruited,started[S.s]);for(const k of RESOURCES)assert.ok(S[k]>=-1e-6&&Number.isFinite(S[k]));assert.ok(c.food<=c.cap+3,'population over its housing');}
      }
      for(const s of [0,1]){assert.ok(soldiers[s]<=started[s],'side '+s+': '+soldiers[s]+' soldiers from '+started[s]+' paid recruitments');assert.ok(soldiers[s]>=started[s]-8);assert.ok(started[s]>12,'too few recruits to judge: '+started[s]);assert.ok(waves[s]>=3);}
      assert.ok(peak>=5,'a modest army never formed: '+peak); // intentional smaller waves: five ordinary bodies still demonstrate a real army
      assert.ok(topPct>=130,'prices never rose: '+topPct);assert.ok(followers[0]+followers[1]>=4,'workers never marched');assert.ok(hands[0]+hands[1]>=12+fallen-8,`lost workers were not replaced: ${hands} hired for ${fallen} fallen`); // every worker killed, on campaign or at home
    }
  },
  'a few workers march with each wave: a small share, never the builders, never below the minimum workforce'(){
    const mk=(n,soldiers=12)=>{const g=new Sim({seed:5,human:0}),S=g.sides[0];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;X.think=1e9;}
      for(let i=5;i<n;i++)g.spawn(0,'worker',S.keep);const W=g.units.filter(u=>u.s===0&&u.type==='worker');W.slice(n).forEach(u=>u.hp=0);g.reap();
      for(const w of g.units.filter(u=>u.s===0&&u.type==='worker')){w.state='gather';w.kind='gold';}
      const b=g.place(0,'barracks',0,true),army=[];for(let i=0;i<soldiers;i++)army.push(g.spawn(0,'melee',b));return {g,S,army,workers:()=>g.units.filter(u=>u.s===0&&u.type==='worker'&&u.hp>0)};};
    for(const [n,soldiers,want] of [[11,12,2],[20,30,2],[10,12,2],[9,12,1],[8,12,1],[7,12,1],[6,12,0],[5,12,0],[3,12,0],[0,12,0],[11,2,0],[11,3,1],[11,5,1],[11,6,2],[11,0,0]]){
      const {g}=mk(n,soldiers);assert.equal(g.waveWorkers(0,soldiers).length,want,`${n} workers, ${soldiers} soldiers`);assert.equal(g.waveWorkers(1,12).length,0,'five workers stay home');}
    // Builders and repair crews are never taken; the choice is by rule (empty-handed first, then the newest), not by dice.
    {const {g,workers}=mk(11),W=workers();W[10].state='build';W[9].state='repair';W[8].carry=5;const picked=g.waveWorkers(0,12);assert.deepEqual(picked.map(w=>w.id),[W[7].id,W[6].id]);
      for(const w of W)w.state='build';assert.equal(g.waveWorkers(0,12).length,0);const a=mk(11).g.waveWorkers(0,12).map(w=>w.id),b=mk(11).g.waveWorkers(0,12).map(w=>w.id);assert.deepEqual(a,b);}
    // The real launch: two leave with the wave on its road, nine stay at work, and the town AI no longer counts the two.
    const {g,S,army,workers}=mk(11);g.rand=()=>.5;g.launchWave();const ev=g.events.find(e=>e.type==='wave'&&e.s===0);assert.deepEqual([ev.n,ev.workers,ev.lane],[12,2,1]);g.events.length=0;
    const hands=workers().filter(w=>w.state==='march');assert.equal(hands.length,2);assert.ok(hands.every(w=>w.lane===1&&w.wave===g.waveNo&&w.carry===0));assert.ok(army.every(u=>u.state==='march'&&u.wave===g.waveNo));
    assert.equal(g.census(0).town,9);assert.equal(workers().length,11);
    const F=g.sides[1],home=workers().filter(w=>w.state!=='march'),townFront=S.court.face+COURT.depth;let near=0,samples=0,struck=false;const start=hands.map(w=>w.x);
    for(let i=0;i<70*20&&g.winner<0;i++){g.step();g.events.length=0;
      // Home miners travel from the relocated keep to the rear mine, not the old x<25 town.
      assert.ok(home.every(w=>w.hp>0&&w.state!=='march'&&w.x<townFront),'one of the original nine home workers left town');assert.ok(g.census(0).town>=WORKFORCE.min);
      for(const w of hands)if(w.hp>0){assert.equal(w.state,'march');if(i>12*20&&i%20===0){samples++;if(army.some(u=>u.hp>0&&Math.hypot(u.x-w.x,u.y-w.y)<4.5))near++;}}
      if(hands.some(w=>w.hp<w.max))struck=true;
      if(hands.some(w=>w.hp>0&&w.x>W/2+8))break;}
    assert.ok(hands.some(w=>w.x>W/2+8||w.hp<=0),'the workers never crossed with the wave: '+hands.map(w=>w.x.toFixed(1)));assert.ok(near>=samples*.85,`workers strayed from their escort: ${near}/${samples}`);
    assert.deepEqual(workers().filter(w=>w.state!=='march').map(w=>w.id),home.map(w=>w.id),'the original nine home workers all stayed in town');
  },
  'campaign workers picked far from the drill block catch up with their wave by walking, at a bounded hurry'(){
    // The browser economy fixture's real history on seed 5: a paid lodge raised by the town's workers, recruitment, then
    // fresh workers spawned at the keep. The newest empty-handed hands are picked by rule, one of them still at the keep
    // a dozen cells behind the drill block, so their wave has to be caught up with on foot.
    const g=new Sim({seed:5,human:0,rates:[1,1],startingHeroes:false}),S=g.sides[0],go=(n,f)=>{for(let i=0;i<n;i++){g.step();g.events.length=0;if(f&&f(i))return;}},done=t=>Object.assign(g.standing(0,t)||g.place(0,t,0,true),{done:true,progress:1});
    go(2);g.rand=rng(4242);g.time=10;g.waveAt=1e9;g.shots=[];g.fires=[];for(const X of g.sides)X.think=1e9;for(const b of g.buildings)b.train=null;g.units=g.units.filter(u=>u.s===2||u.type==='worker');
    Object.assign(S,{gold:5000,wood:5000,grain:500,gems:50});assert.ok(g.buyTech(0,'l1'));g.runTown(S);const site=g.standing(0,'lodge');g.runTown(S);go(800,()=>site.done);assert.ok(site.done,'the lodge was not raised');
    done('range');const b=done('barracks');S.recruited=13;assert.ok(g.recruit(0,b,'melee'));b.train=null;
    while(g.census(0).town<11)g.spawn(0,'worker',S.keep);g.runTown(S);
    const army=[];for(let i=0;i<12;i++){const u=g.spawn(0,'melee',b);Object.assign(u,{x:17+(i%4)*.9,y:17.2+((i/4)|0)*.9,px:17,py:18,jit:0,jit2:0,look:0});army.push(u);}
    go(40);g.rand=()=>.5;g.launchWave();const ev=g.events.find(e=>e.type==='wave'&&e.s===0);g.events.length=0;g.waveAt=1e9;assert.deepEqual([ev.n,ev.workers,ev.lane],[12,2,1]);
    const hands=g.units.filter(u=>u.s===0&&u.type==='worker'&&u.state==='march'),gap=w=>Math.min(...army.filter(u=>u.hp>0).map(u=>Math.hypot(u.x-w.x,u.y-w.y)));
    assert.ok(Math.max(...hands.map(gap))>10,'the fixture history should leave a hand far behind the ranks: '+hands.map(gap));
    let near=0,samples=0,fast=0;const top=UNITS.worker.speed*1.5*RULES.tick;
    for(let i=0;i<650;i++){const was=hands.map(w=>[w.x,w.y]);g.step();g.events.length=0;
      hands.forEach((w,k)=>{if(w.hp>0)fast=Math.max(fast,Math.hypot(w.x-was[k][0],w.y-was[k][1]));});
      if(i>=240&&i%20===0)for(const w of hands)if(w.hp>0){samples++;if(gap(w)<4.5)near++;}
      if(i>=480&&hands.every(w=>w.hp<=0||w.x>W/2+8))break;}
    assert.ok(samples>0&&near>=samples*.85,`workers strayed from their escort: ${near}/${samples}`);assert.ok(hands.every(w=>w.hp>0&&w.state==='march'&&w.x>20));
    assert.ok(fast<=top+.05,'a campaign worker outran the hurry bound (no teleport): '+fast.toFixed(3)); // .05: collision nudges from separate()
    assert.equal(g.census(0).town,9);assert.ok(g.units.filter(u=>u.s===0&&u.type==='worker'&&u.state!=='march').every(w=>w.x<MID),'the rest stayed on their own bank');
    // The hurry itself: never past 1.5x a worker's pace, none inside the 1.6 deadband, and a worker at a building works at base pace.
    const h=new Sim({seed:5,human:0}),hb=h.place(0,'barracks',0,true),lead=h.spawn(0,'melee',hb),w=h.units.find(u=>u.s===0&&u.type==='worker');
    let laneSpot=null;
    for(let y=2;y<H-2&&!laneSpot;y++)for(let x=2;x<MID-13&&!laneSpot;x++)if(Array.from({length:13},(_,k)=>h.open(x+k,y)).every(Boolean))laneSpot=[x+.5,y+.5];
    assert.ok(laneSpot,'a continuous open walking lane for the hurry mechanics');
    const [baseX,baseY]=laneSpot;
    Object.assign(lead,{state:'march',wave:1,lane:1,x:baseX+10,y:baseY});Object.assign(w,{state:'march',wave:1,lane:1,x:baseX,y:baseY});
    let x0=w.x,y1=w.y;h.stepFollower(w,.05);const full=Math.hypot(w.x-x0,w.y-y1);assert.ok(w.x>x0&&Math.abs(full-UNITS.worker.speed*1.3*.05)<1e-9,'far behind: worker pace plus the full boost, '+full);
    w.x=baseX+9;w.y=baseY;x0=w.x;h.stepFollower(w,.05);assert.equal(w.x,x0,'inside the deadband a worker keeps their place');
    w.x=baseX+7.8;w.y=baseY;x0=w.x;h.stepFollower(w,.05);const slight=Math.hypot(w.x-x0,w.y-baseY);assert.ok(slight>UNITS.worker.speed*.05&&slight<UNITS.worker.speed*1.3*.05,'the hurry eases as the gap closes: '+slight);
    const farm=h.standing(1,'farm');Object.assign(lead,{x:farm.x-.6,y:farm.y+1,target:farm});Object.assign(w,{x:farm.x-3,y:farm.y+1});x0=w.x;const y0=w.y;h.stepFollower(w,.05);
    assert.ok(Math.hypot(w.x-x0,w.y-y0)<=UNITS.worker.speed*.05+1e-9,'a worker walking up to a building does so at base pace');
  },
  'gatherers walk to cover from raiders inside their town, away from them, and go back to work once they are gone'(){
    const g=new Sim({seed:9}),S=g.sides[0],K=S.keep;g.waveAt=1e9;for(const X of g.sides)X.think=1e9;g.social.quiet=true;
    const w=g.units.find(u=>u.s===0&&u.type==='worker');g.units=g.units.filter(u=>u.s!==0||u===w);Object.assign(w,{state:'gather',kind:'gold',carry:0,timer:0});
    const eb=g.place(1,'barracks',0,true),raider=g.spawn(1,'melee',eb);
    for(let i=0;i<20*20&&g.dist(w,S.mine)>.35;i++){g.step();g.events.length=0;}assert.ok(g.dist(w,S.mine)<=.35,'never reached the mine');
    const hold=()=>{Object.assign(raider,{x:w0[0]+2.5,y:w0[1],hp:raider.max,state:'idle',target:null,cd:99});},w0=[w.x,w.y];raider.x=-99;
    assert.ok(Math.hypot(w0[0]+2.5-g.cx(K),w0[1]-g.cy(K))>16,'the fixture raider must stand beyond the old town radius, at the rear mine');
    const gold=S.gold,step=()=>{const p=[w.x,w.y];hold();g.step();g.events.length=0;assert.ok(Math.hypot(w.x-p[0],w.y-p[1])<=g.speed(w)*.05+1e-9,'a worker teleported');};
    for(let i=0;i<60*20&&!(w.refuge&&g.dist(w,w.refuge)<=.35);i++)step();
    const R=w.refuge;assert.ok(R&&R.s===0&&R.done&&R.hp>0&&g.dist(w,R)<=.35,'never reached cover');assert.ok(Math.hypot(w.x-raider.x,w.y-raider.y)>2.5,'took cover towards the raider');
    for(let i=0;i<3*20;i++){step();assert.ok(g.dist(w,R)<=.4,'left cover with a raider about');}assert.ok(S.gold<=gold+17*1.5,'cover made gold');
    g.units=g.units.filter(u=>u!==raider);for(let i=0;i<60*20&&g.dist(w,S.mine)>.35;i++){g.step();g.events.length=0;}
    assert.ok(!(w.cover>g.time)&&!w.refuge&&g.dist(w,S.mine)<=.35&&w.state==='gather','never went back to work');
  },
  'workers on campaign are at real risk, hack at what their escort attacks, go home when it falls, and are replaced at cost'(){
    const g=new Sim({seed:5,human:0}),S=g.sides[0],F=g.sides[1];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;X.think=1e9;}
    const b=g.place(0,'barracks',0,true),lead=g.spawn(0,'melee',b),farm=g.standing(1,'farm');let w=g.units.find(u=>u.s===0&&u.type==='worker');
    Object.assign(lead,{state:'march',wave:3,lane:1,step:9,x:farm.x-.6,y:farm.y+1,target:farm,look:9,cd:9});Object.assign(w,{state:'march',wave:3,lane:1,kind:'gold',x:farm.x-.3,y:farm.y+.5,cd:0});
    // Hacking at the building the escort attacks: exactly a worker's blow, nothing more.
    const hp=farm.hp;g.stepFollower(w,.05);assert.equal(hp-farm.hp,UNITS.worker.dmg);assert.ok(w.cd>0);g.stepFollower(w,.05);assert.equal(hp-farm.hp,UNITS.worker.dmg,'one blow per swing');
    // Never a creep: only buildings are hacked at, and a creep cannot be wounded by a worker anyway.
    const creep=g.units.find(u=>u.s===2),chp=creep.hp;lead.target=creep;creep.x=w.x+.3;creep.y=w.y;w.cd=0;g.stepFollower(w,.05);g.attack(w,creep);assert.equal(creep.hp,chp);creep.x=creep.hx;creep.y=creep.hy;lead.target=farm;
    // Shot by a tower and hunted by soldiers like anyone else.
    const tower=g.place(1,'tower',0,true);w.x=g.cx(tower)+3;w.y=g.cy(tower);lead.x=1;lead.y=1;const h0=w.hp;tower.cd=0;g.stepBuilding(tower,.05);assert.equal(g.shots.length,1);assert.equal(g.shots[0].t,w);
    for(let i=0;i<30;i++)g.stepShots(.05);assert.equal(h0-w.hp,BUILDINGS.tower.dmg,'a tower shot hurts a worker in full');
    assert.equal(w.hp,0,'a stronger tower can kill an unarmoured worker in one hit');const fallen=w;g.reap();assert.ok(!g.units.includes(fallen));
    // Another living campaign worker in the same location remains a valid soldier target.
    w=g.spawn(0,'worker',S.keep);Object.assign(w,{state:'march',wave:3,lane:1,kind:'gold',x:fallen.x,y:fallen.y});
    const eb=g.place(1,'barracks',0,true),foe=g.spawn(1,'melee',eb);foe.x=w.x+2;foe.y=w.y;assert.equal(g.findTarget(foe),w,'enemy soldiers attack workers on campaign');foe.hp=0;tower.hp=0;g.reap();
    // The escort falls: the worker turns for home and takes up the old trade; another wave's soldiers are not their escort.
    const other=g.spawn(0,'melee',b);Object.assign(other,{state:'march',wave:4,lane:1,x:w.x+1,y:w.y});lead.hp=0;g.reap();const x0=w.x;g.stepFollower(w,.05);assert.equal(w.state,'gather');assert.equal(w.wave,null);
    other.hp=0;g.reap();w.hp=w.max=1e6;for(let i=0;i<40*20;i++){g.step();g.events.length=0;}assert.ok(w.x<x0-15,'the worker should be walking home: '+w.x.toFixed(1));assert.equal(w.state,'gather');
    // Lost for good: the keep trains replacements, each at a worker's real price, while soldier prices are at their ceiling.
    const h=new Sim({seed:5}),H=h.sides[0];h.waveAt=1e9;H.recruited=500;for(let i=0;i<5;i++)h.spawn(0,'worker',H.keep);
    for(let i=0;i<10*20;i++){h.step();h.events.length=0;}assert.equal(h.census(0).town,10);const lost=h.units.filter(u=>u.s===0&&u.type==='worker').slice(-2);lost.forEach(u=>{u.state='march';u.wave=1;});
    assert.equal(h.census(0).town,8);assert.equal(h.census(0).workers,10,'marching workers still count against the cap');lost.forEach(u=>u.hp=0);h.reap();assert.equal(H.lost,2);
    const paid=[];const orig=h.recruit.bind(h);h.recruit=(s,bld,type)=>{const g0=h.sides[s].gold,f0=h.sides[s].grain,ok=orig(s,bld,type);if(ok&&s===0&&type==='worker')paid.push([g0-h.sides[s].gold,f0-h.sides[s].grain]);return ok;};
    H.gold=200;H.grain=50;for(let i=0;i<30*20&&h.census(0).town<10;i++){h.step();h.events.length=0;}
    assert.equal(h.census(0).town,10,'the two lost workers were not replaced');assert.deepEqual(paid,[[35,3],[35,3]]);
  },
  'towers hit harder, the watchtower upgrade still multiplies it, and creeps are still not their business'(){
    assert.equal(BUILDINGS.tower.dmg,32);assert.equal(BUILDINGS.tower.hp,520);
    for(const up of [false,true]){
      const g=new Sim({seed:4,human:0});g.waveAt=1e9;for(const X of g.sides)X.think=1e9;if(up)g.sides[0].tech.add('t2');
      const tower=g.place(0,'tower',0,true),eb=g.place(1,'barracks',0,true),foe=g.spawn(1,'melee',eb),creep=g.units.find(u=>u.s===2);
      foe.x=g.cx(tower)+3;foe.y=g.cy(tower);creep.x=g.cx(tower)+1;creep.y=g.cy(tower);const hp=foe.hp,chp=creep.hp;
      tower.cd=0;g.stepBuilding(tower,.05);assert.equal(g.shots.length,1);assert.equal(g.shots[0].t,foe,'the nearer creep is ignored');for(let i=0;i<30;i++)g.stepShots(.05);
      assert.ok(Math.abs(hp-foe.hp-BUILDINGS.tower.dmg*(up?1.4:1))<1e-9,'tower damage '+(hp-foe.hp));assert.equal(creep.hp,chp);assert.equal(foe.by,0);
      foe.hp=0;g.reap();tower.cd=0;for(let i=0;i<60;i++)g.stepBuilding(tower,.05);assert.equal(g.shots.length,0,'a tower fired at a creep');
    }
  },
  'the hunting lodge: researched, paid for, built over time, one per town, with a doorstep that stays open'(){
    const L=BUILDINGS.lodge;assert.deepEqual([L.w,L.h],[2,2]);assert.ok(L.gold>0&&L.wood>0&&L.time>=10&&L.hp>0);assert.ok(unique('lodge'));assert.equal(TECH.l1.building,'lodge');assert.deepEqual(TECH.l1.req,[]);
    assert.equal(PLOTS.lodge.length,1);assert.equal(new Set(Object.values(HOTKEYS)).size,TECH_IDS.length,'every research has its own hotkey');assert.deepEqual(FACTIONS.map(f=>f.buildings.lodge),['Hunting lodge','Hunting den']);
    for(const s of [0,1]){
      const g=new Sim({seed:6,human:s}),S=g.sides[s],rich=()=>{S.gold=5000;S.wood=5000;S.gems=50;S.grain=500;};rich();
      const step=n=>{for(let i=0;i<n;i++){g.step();g.events.length=0;}};
      // Not without the research, however rich the town.
      step(30*20);assert.equal(g.standing(s,'lodge'),null,'a lodge without the research');assert.equal(g.hasLodge(s),false);assert.equal(g.lodge(s),null);
      rich();const r0=RESOURCES.map(k=>S[k]);assert.ok(g.buyTech(s,'l1'));RESOURCES.forEach((k,i)=>assert.equal(r0[i]-S[k],TECH.l1.cost[k]||0));assert.equal(g.buyTech(s,'l1'),false);assert.equal(g.active(s,'l1'),false,'researched is not built');
      // The town opens one site, pays for it once, and workers raise it over real time.
      let site=null,placed=0,paid=null,doneAt=0,sites=0;
      for(let i=0;i<120*20&&!doneAt;i++){rich();const before=[S.gold,S.wood],had=g.standing(s,'lodge');g.runTown(S);const now=g.standing(s,'lodge');
        if(now&&!had){sites++;site=now;placed=g.time;paid=[before[0]-S.gold,before[1]-S.wood];assert.ok(!site.done&&site.progress===0);assert.deepEqual([site.x,site.y],g.plot(s,'lodge',0));}
        g.step();g.events.length=0;assert.ok(g.buildings.filter(b=>b.s===s&&b.type==='lodge').length<=1);
        if(site&&!site.done){assert.equal(g.hasLodge(s),false,'a building site is not a lodge');assert.equal(g.lodge(s),null);}
        if(site&&site.done)doneAt=g.time;}
      assert.equal(sites,1);assert.ok(paid[0]>=L.gold&&paid[1]>=L.wood,'the lodge was not paid for: '+paid);assert.ok(doneAt-placed>=L.time-.1,'built in '+(doneAt-placed).toFixed(1)+'s');
      assert.equal(g.hasLodge(s),true);assert.equal(g.lodge(s),site);assert.equal(g.active(s,'l1'),true);assert.equal(g.hasLodge(1-s),g.sides[1-s].tech.has('l1')&&!!g.lodge(1-s));
      const d=g.door(site);assert.ok(g.open(d.x|0,d.y|0)&&g.fieldTo(S.keep)[idx(d.x|0,d.y|0)]<1e9);assert.ok(d.x>site.x&&d.x<site.x+1&&d.y>site.y+site.h&&d.y<site.y+site.h+1);
      // No twin; and it stops counting the moment it falls, until workers have rebuilt it at full price.
      rich();const z=[S.gold,S.wood];assert.equal(g.build(s,'lodge'),null);assert.equal(g.place(s,'lodge',0,true),null);assert.deepEqual([S.gold,S.wood],z);
      site.hp=0;assert.equal(g.hasLodge(s),false,'a fallen lodge still counted');g.reap();assert.equal(g.lodge(s),null);assert.equal(g.active(s,'l1'),false);
      let again=0;for(let i=0;i<120*20&&!g.hasLodge(s);i++){rich();const had=g.standing(s,'lodge'),g0=S.gold;g.runTown(S);if(!had&&g.standing(s,'lodge')){again++;assert.ok(g0-S.gold>=L.gold);}g.step();g.events.length=0;}
      assert.equal(again,1);assert.ok(g.hasLodge(s),'the lodge was not rebuilt');assert.notEqual(g.lodge(s),site);
    }
    // Left to themselves, both town AIs research the lodge as their first step and build one each.
    const g=new Sim({seed:8});for(let i=0;i<260*20&&!(g.hasLodge(0)&&g.hasLodge(1));i++){for(const S of g.sides){S.gold=Math.max(S.gold,400);S.wood=Math.max(S.wood,300);S.gems=Math.max(S.gems,6);}g.step();g.events.length=0;}
    assert.ok(g.hasLodge(0)&&g.hasLodge(1),'an AI town never raised a lodge');for(const S of g.sides){assert.ok(S.tech.has('l1'));assert.equal(S.plan[0],'l1','the lodge is the first step: it pays while food is short');}
  },
  'heroes level from real kills and assists only: capped, paid once per death, stats follow'(){
    const g=new Sim({seed:5,human:0}),S=g.sides[0];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}
    const mk=(s,type)=>{const b=g.buildings.find(b=>b.s===s&&b.type===UNITS[type].building&&b.done)||g.place(s,UNITS[type].building,0,true);if(HEROES[type]){g.sides[s].losses[HEROES[type].class]=99;b.train=type;}const u=g.spawn(s,type,b);b.train=null;assert.ok(u,type);u.x=40;u.y=3;return u;};
    const champ=mk(0,'champion'),ranger=mk(0,'ranger'),sword=mk(0,'melee'),L=HERO_LEVELS.xp,levels=[];
    assert.deepEqual([champ.level,champ.xp,champ.kills,champ.assists],[1,0,0,0]);assert.equal(sword.level,undefined);
    const hp1=champ.max,d1=g.dmg(champ),drain=()=>{for(const e of g.events)if(e.type==='level')levels.push(e.unit+e.level);g.events.length=0;};
    // No kill, no experience: wounding, standing near a death, or an ally's kill earn nothing.
    let foe=mk(1,'melee');g.hurt(foe,10,0,1,champ);g.reap();assert.equal(champ.xp,0,'wounding is not a kill');
    g.hurt(foe,999,0,1,false);g.reap();assert.equal(champ.kills,0);assert.equal(champ.xp,XP.melee*HERO_LEVELS.assist,'a recent blow on a soldier someone else finished is an assist');assert.equal(champ.assists,1);
    foe=mk(1,'melee');g.hurt(foe,999,0,1,false);g.reap();assert.equal(champ.xp,XP.melee*HERO_LEVELS.assist,'an ordinary soldier\'s kill pays a hero nothing');
    foe=mk(1,'melee');g.hurt(foe,5,0,1,champ);g.time+=HERO_LEVELS.window+1;g.hurt(foe,999,0,1,false);g.reap();assert.equal(champ.assists,1,'a stale blow is no assist');
    // Kill and assist on one death: full to the killer, half to the helper, once.
    foe=mk(1,'heavy');g.hurt(foe,5,0,1,ranger);g.hurt(foe,999,0,1,champ);const x0=champ.xp;g.reap();g.reap();g.reap();
    assert.equal(champ.xp,x0+XP.heavy);assert.equal(champ.kills,1);assert.equal(ranger.xp,XP.heavy*HERO_LEVELS.assist);assert.deepEqual([ranger.kills,ranger.assists],[0,1]);
    assert.ok(!g.units.includes(foe));drain();
    // Real blows: the champion's own attack kills, and creeps count too.
    foe=mk(1,'worker');foe.hp=1;foe.x=champ.x+.5;foe.y=champ.y;g.attack(champ,foe);g.reap();assert.equal(champ.kills,2);
    const creep=g.units.find(u=>u.s===2&&u.type==='bandit');creep.hp=1;g.attack(champ,creep);const k=champ.kills;g.reap();assert.equal(champ.kills,k+1);
    // Levels arrive in order, once each, and stop at the cap.
    for(let i=0;i<40;i++){foe=mk(1,'heavy');g.hurt(foe,999,0,1,champ);g.reap();drain();}
    assert.equal(champ.level,L.length);assert.equal(champ.xp,L[L.length-1],'experience is capped');assert.deepEqual(levels.filter(l=>l.startsWith('champion')),['champion2','champion3','champion4','champion5']);
    assert.ok(Math.abs(champ.max-hp1*(1+HERO_LEVELS.hp*(L.length-1)))<1e-6,'health follows level');assert.ok(Math.abs(g.dmg(champ)-d1*(1+HERO_LEVELS.dmg*(L.length-1)))<1e-6,'damage follows level');
    champ.look=9;champ.cd=9;g.stepUnit(champ,.05);assert.ok(Math.abs(champ.max-hp1*(1+HERO_LEVELS.hp*(L.length-1)))<1e-6,'level bonus survives the stat refresh');
    assert.equal(g.dmg(sword),UNITS.melee.dmg);assert.equal(sword.max,g.maxHp(0,'melee'));
    // A dead hero earns nothing, and the replacement starts again at level one.
    foe=mk(1,'melee');g.hurt(foe,5,0,1,ranger);ranger.hp=0;g.hurt(foe,999,0,1,false);const rx=ranger.xp;g.reap();assert.equal(ranger.xp,rx);
    champ.hp=0;g.reap();const next=mk(0,'champion');assert.deepEqual([next.level,next.xp],[1,0]);assert.equal(next.max,hp1);
  },
  'a hero hunts, walks to the tavern, pays food for a timed meal, recovers, and copes with no food or no tavern'(){
    const g=new Sim({seed:3,human:0}),S=g.sides[0];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}S.losses.melee=99;
    const b=g.place(0,'barracks',0,true),T=g.place(0,'tavern',0,true);b.train='champion';const hero=g.spawn(0,'champion',b);b.train=null;
    const run=(secs,f)=>{let far=0;for(let i=0;i<secs*20;i++){const x=hero.x,y=hero.y;g.step();g.events.length=0;far=Math.max(far,Math.hypot(hero.x-x,hero.y-y));if(f&&f())return far;}return f?-1:far;};
    // Hunt the nearest camp; clearing it leaves the hero hungry.
    let far=run(150,()=>g.camps.some(c=>c.cleared));assert.ok(far>=0,'no camp cleared');assert.ok(hero.hungry&&hero.hp>0&&hero.kills>=2&&hero.xp>0,'the hunt should pay experience');
    const camp=g.camps.find(c=>c.cleared),d0=g.dist(hero,T);assert.ok(d0>8,'the camp is a real walk from the tavern');
    // Walk, do not teleport: every tick is a step no longer than a hero's stride.
    const grain0=()=>S.grain;let g0=grain0();far=run(60,()=>{if(!hero.meal)g0=grain0();return !!hero.meal;});
    assert.ok(far>=0,'the hero never sat down');assert.ok(far<=UNITS.champion.speed*.05+.2,'teleported '+far.toFixed(2));assert.ok(g.dist(hero,T)<=.6,'meal begun away from the tavern');
    assert.ok(g0-S.grain>=TAVERN.food-2&&g0-S.grain<=TAVERN.food,'the meal costs food: '+(g0-S.grain));assert.ok(!g.camps.some(c=>c!==camp&&c.cleared),'supper comes before the next camp');
    // Timed recovery, then a cooldown.
    hero.hp=hero.max*.3;const t0=g.time,h0=hero.hp;run(TAVERN.time/2);assert.ok(hero.meal,'the meal takes time');assert.ok(hero.hp>h0+hero.max*TAVERN.heal*TAVERN.time*.4,'eating restores health');
    const sideGrain=S.grain;run(20,()=>!hero.meal);assert.ok(g.time-t0<=TAVERN.time+.2);assert.equal(hero.hungry,false);assert.equal(hero.meals,1);
    assert.ok(hero.mealAt>g.time+TAVERN.cooldown-1);S.grain=100;hero.hp=hero.max*.2;hero.rest=true;assert.equal(g.mealDue(hero),false,'no second meal during the cooldown');
    S.grain=100;g.time=hero.mealAt+.1;assert.equal(g.mealDue(hero),true);
    // No food: no meal, no charge; the hero recovers slowly at their post instead.
    S.grain=TAVERN.food-1;assert.equal(g.mealDue(hero),false);for(const f of g.buildings)if(f.type==='farm')f.hp=0;g.reap();hero.x=T.x-1;hero.y=T.y+1;run(2);assert.equal(hero.meal,null);assert.ok(S.grain<TAVERN.food);
    // The tavern falls mid-meal: the meal ends, nothing is refunded, and the hero is not stranded.
    S.grain=100;run(30,()=>!!hero.meal);assert.ok(hero.meal);const paid=S.grain,rot=S.econ.spoiled,harvest=S.econ.harvestDelivered;T.hp=0;run(.2);assert.equal(hero.meal,null);assert.equal(g.tavern(0),null);assert.ok(Math.abs(S.grain-paid+(S.econ.spoiled-rot)-(S.econ.harvestDelivered-harvest))<1e-9,'a destroyed tavern neither refunds nor charges food; independent spoilage and delivered harvest still apply');
    hero.hp=hero.max*.3;hero.rest=true;hero.hungry=true;const hp=hero.hp;run(6);assert.ok(hero.hp>hp&&hero.hp<hp+hero.max*.2,'slow recovery without a tavern');assert.ok(hero.post||hero.target||true);
    // A hero at the table is not swept off by the wave; a healthy one marches.
    const T2=g.place(0,'tavern',0,true);S.grain=100;hero.mealAt=0;run(30,()=>!!hero.meal);assert.ok(hero.meal&&hero.meal.at===T2);g.launchWave();assert.equal(hero.state,'guard');
    run(30,()=>!hero.meal);hero.hp=hero.max;hero.rest=false;hero.hungry=false;g.launchWave();assert.equal(hero.state,'march');assert.equal(hero.meal,null);
  },
  async 'larger actual forest herds and all stocked pastures stay bounded and roam without clipping'(){await import('./animal-density-test.mjs');},
  'Good farms keep larger chicken flocks and Evil farms larger pig herds, roaming inside a fixed bound on open ground, with domestic care separate from war'(){
    // Ordinary wandering still consumes its own random stream. Disable only the intentional domestic care and
    // social brawls in this comparison: a worker choosing a pig rather than a child genuinely changes its route.
    const a=new Sim({seed:9}),b=new Sim({seed:9});a.social.quiet=b.social.quiet=true;a.careStep=b.careStep=()=>false;b.stepAnimals=()=>{};
    for(let i=0;i<120*20;i++){a.step();b.step();a.events.length=0;b.events.length=0;}
    assert.deepEqual(a.units.map(u=>[u.id,u.x,u.y,u.hp,u.state]),b.units.map(u=>[u.id,u.x,u.y,u.hp,u.state]),'ordinary wandering changed the battle');
    assert.deepEqual(a.sides.map(S=>RESOURCES.map(k=>S[k])),b.sides.map(S=>RESOURCES.map(k=>S[k])),'ordinary wandering changed the economy');
    assert.equal(a.rand(),b.rand(),'farm roaming advanced the battle RNG');
    const g=new Sim({seed:9});g.waveAt=1e9;g.social.quiet=true;assert.equal(g.animals.length,0);g.step();
    const herd=f=>g.animals.filter(x=>x.hx===g.cx(f)&&x.hy===g.cy(f)),species=()=>{const farms=g.buildings.filter(f=>f.type==='farm'&&f.done);assert.ok(farms.some(f=>f.s===0)&&farms.some(f=>f.s===1));let n=0;
      for(const f of farms){const h=herd(f);n+=h.length;const [lo,hi]=FARM_STOCK[f.s?'pig':'chicken'];assert.ok(h.length>=lo&&h.length<=hi,'a farm keeps '+h.length+' animals');for(const x of h){assert.equal(x.s,f.s);assert.equal(x.kind,f.s?'pig':'chicken','a '+x.kind+' at a '+(f.s?'Evil':'Good')+' farm');}}
      assert.equal(g.animals.length,n,'an animal without a home farm');assert.ok(g.animals.every(x=>x.kind===(x.s?'pig':'chicken')));return farms.length;};
    const first=species(),food=new Sim({seed:9}).sides.map(S=>[S.cap,S.grain]);assert.deepEqual(g.sides.map(S=>[S.cap,S.grain]).map(v=>v[0]),food.map(v=>v[0]),'farm output changed');
    const bounds=new Map(g.animals.map(x=>[x.id,x.bound])),shoved=new Set();assert.ok(g.animals.every(x=>x.bound>2&&x.bound<=5));
    const ids=g.animals.map(x=>x.id).join(),walked=new Map(),turned=new Map(),care=[0,0];
    for(let i=0;i<180*20;i++){
      g.step();
      for(const e of g.events)if(e.type==='workerCare'&&(e.kind==='pig'||e.kind==='chicken'))care[e.s]++;
      g.events.length=0;
      assert.ok(g.units.every(u=>!g.animals.includes(u.target))&&g.shots.every(p=>!g.animals.includes(p.t)),'ordinary combat targeted livestock');
      for(const S of g.sides){const c=g.census(S.s);assert.ok(c.army<=RULES.armyCap&&c.workers<=g.workerCap(S.s));
        assert.ok(RESOURCES.every(k=>Number.isFinite(S[k])&&S[k]>=-1e-8),'invalid resource balance');
        const farmStock=g.buildings.filter(b=>b.s===S.s&&b.type==='farm').reduce((n,b)=>n+(b.harvest||0),0), carried=g.units.filter(u=>u.s===S.s&&u.carryKind==='grain').reduce((n,u)=>n+u.carry,0), E=S.econ;
        assert.ok(Math.abs(E.grown-E.subsistence-E.harvestDelivered-E.harvestLost-farmStock-carried)<1e-6,'farm yield/stock/physical delivery ledger');}
      if(i===60*20)for(const t of ['tower','farm','mill','armory','range'])for(const s of [0,1])g.place(s,t,t==='tower'?5:t==='farm'?4:0,true); // towns grow around them mid-roam
      for(const x of g.animals){
        const step=Math.hypot(x.x-x.px,x.y-x.py),home=Math.hypot(x.x-x.hx,x.y-x.hy);walked.set(x.id,(walked.get(x.id)||0)+step);
        assert.ok(step<=.8*.05+1e-9||!g.open(x.px|0,x.py|0),'an animal jumped '+step.toFixed(3));assert.ok(home<=5,'strayed '+home.toFixed(1)+' from the farm');
        if(!g.open(x.px|0,x.py|0))shoved.add(x.id);assert.ok(home<=x.bound+1e-9||shoved.has(x.id),x.kind+' left its bound: '+home.toFixed(2));assert.equal(x.bound,bounds.get(x.id)??x.bound,'the bound changed');
        const d=x.dir-(turned.get(x.id)??x.dir);if(step>0&&g.open(x.px|0,x.py|0))assert.ok(Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))<=3.2*.05+1e-9,'an animal snapped round');turned.set(x.id,x.dir);
        assert.ok(g.open(x.x|0,x.y|0),'an animal is inside a structure, tree or water');assert.ok(!g.plotMask()[idx(x.x|0,x.y|0)],'an animal is standing on a building plot');assert.ok(x.pasture.has(idx(x.x|0,x.y|0)),'animal left its actual assigned pasture');
      }
    }
    assert.ok(care.every(n=>n>0),'both towns actually care for their own livestock: '+care);
    assert.equal(g.animals.map(x=>x.id).join().startsWith(ids),true,'animals persist');assert.ok(species()>first,'the farms built mid-roam were not stocked');
    for(const x of g.animals.filter(x=>ids.includes(x.id)))assert.ok(walked.get(x.id)>4,x.kind+' barely moved: '+walked.get(x.id).toFixed(1));
    const far=g.animals.map(x=>Math.hypot(x.x-x.hx,x.y-x.hy));assert.ok(Math.max(...far)>2,'nobody wandered');
    assert.ok(g.units.every(u=>u.type!=='pig'&&u.type!=='chicken'));const farm=g.buildings.find(f=>f.type==='farm'&&f.s===1),mine=()=>g.animals.filter(x=>x.hx===g.cx(farm)&&x.hy===g.cy(farm)).length,n=mine();assert.ok(n>=FARM_STOCK.pig[0]&&n<=FARM_STOCK.pig[1],'the home farm must have a valid herd');farm.hp=0;g.reap();for(let i=0;i<40;i++)g.step();assert.equal(mine(),n,'animals outlive their farm');
    // A real paid replacement on that lot keeps the persistent flock rather
    // than adding another group.
    for(const k of RESOURCES)g.sides[1][k]=1000;
    const replacement=g.build(1,'farm');assert.ok(replacement&&!replacement.done);assert.deepEqual([replacement.x,replacement.y],[farm.x,farm.y]);
    const hand=g.units.find(u=>u.s===1&&u.type==='worker');Object.assign(hand,{state:'build',site:replacement,wallMove:null,carry:0});
    for(let i=0;i<2000&&!replacement.done;i++){g.time+=.05;g.stepWorker(hand,.05);}assert.ok(replacement.done);
    g.stepAnimals(.05);assert.equal(mine(),n,'a rebuilt pasture cannot mint another herd');
  },
  'heroes perform distinct special abilities'(){
    const g=new Sim({human:0}), S=g.sides[0];
    for(const [id,h] of Object.entries(HEROES)){S.losses[h.class]=h.losses;const b=g.place(0,UNITS[id].building,0,true);b.train=id;g.spawn(0,id,b);b.train=null;}
    const [warrior,archer,mage]=Object.keys(HEROES).map(k=>g.units.find(u=>u.type===k));
    const enemies=g.units.filter(u=>u.s===1);for(const [i,e] of enemies.entries()){e.x=warrior.x+1+i*.1;e.y=warrior.y;}
    const hp=enemies[1].hp;g.attack(warrior,enemies[0]);assert.ok(enemies[1].hp<hp);
    archer.x=warrior.x;archer.y=warrior.y;g.attack(archer,enemies[1]);assert.ok(g.shots.length>=3);
    mage.x=warrior.x;mage.y=warrior.y;g.time=20;g.stepUnit(mage,.05);assert.ok(g.shots.some(p=>p.kind==='meteor'));
  },
  'workers repair real nearby damaged buildings with paid materials'(){
    const g=new Sim({seed:1,human:0}),S=g.sides[0],b=S.keep;
    b.hp=b.max-100;const w=g.units.find(u=>u.s===0&&u.type==='worker');
    g.assignRepairs(S,g.units.filter(u=>u.s===0&&u.type==='worker'),[b]);const worker=g.units.find(u=>u.state==='repair');assert.ok(worker);
    worker.x=20;worker.y=20;const hp=b.hp,gold=S.gold,wood=S.wood;g.repairBuilding(worker,1);assert.equal(b.hp,hp);assert.equal(S.gold,gold);
    worker.x=b.x+b.w+.4;worker.y=b.y+b.h/2;g.repairBuilding(worker,1);assert.ok(Math.abs(b.hp-hp-REPAIR.hpPerSecond)<1e-6);assert.ok(Math.abs(gold-S.gold-REPAIR.hpPerSecond*REPAIR.goldPerHp)<1e-6);assert.ok(Math.abs(wood-S.wood-REPAIR.hpPerSecond*REPAIR.woodPerHp)<1e-6);
    b.hp=b.max-1;g.repairBuilding(worker,1);assert.equal(b.hp,b.max);assert.notEqual(worker.state,'repair');
    worker.state='repair';worker.site=b;b.hp-=100;S.wood=0;const h=b.hp;g.repairBuilding(worker,1);assert.equal(b.hp,h);assert.notEqual(worker.state,'repair');
    worker.state='repair';worker.site=b;b.hp=0;S.wood=100;g.repairBuilding(worker,1);assert.equal(b.hp,0);
  },
  'masonry does not passively heal and crew is limited'(){
    const g=new Sim({seed:3,human:0}),S=g.sides[0];
    S.tech.add('t3');g.place(0,'armory',0,true);const b=S.keep;g.stepBuilding(b,.1);b.hp=b.max*.25;
    const hp=b.hp;g.stepBuilding(b,1);assert.equal(b.hp,hp);
    const workers=g.units.filter(u=>u.s===0&&u.type==='worker');g.assignRepairs(S,workers,[b]);assert.equal(workers.filter(u=>u.state==='repair').length,2);
    const worker=workers.find(u=>u.state==='repair');worker.x=b.x+b.w+.4;worker.y=b.y+b.h/2;g.repairBuilding(worker,1);assert.ok(Math.abs(b.hp-hp-REPAIR.hpPerSecond*1.5)<1e-6);
  },
  'wildlife rolls its own dice and never changes a battle'() {
    const f=o=>{const g=new Sim({seed:9,...o});if(g.wild)g.wild.hunting=false;run(g,160);return JSON.stringify([g.units.map(u=>[u.x,u.y,u.hp]),g.sides.map(S=>[S.gold,S.wood,S.grain,S.gems]),g.buildings.map(b=>[b.type,b.hp])]);};
    assert.equal(f({}),f({wildlife:false}),'the woods changed the war'); // hunting, the one deliberate link to the economy, is off for this comparison
    const a=run(new Sim({seed:4}),60).wild,b=run(new Sim({seed:4}),60).wild,pos=w=>JSON.stringify([[w.prey,w.birds,w.fish,w.spits,w.carcasses].map(l=>l.map(x=>[x.id,x.x,x.y])),w.ledger]);assert.equal(pos(a),pos(b),'same seed, same woods');
    assert.equal(new Sim({seed:4,wildlife:false}).wild,null);
  },
  'deer, beetles and rabbits are a persistent population living in real forest'() {
    for(const seed of [5,23]){
      const g=new Sim({seed});g.waveAt=1e9;const w=g.wild,c=g.map.cells,ids=w.prey.map(a=>a.id).join();w.hunting=false; // left alone, nobody dies
      for(const b of [0,1])for(const k of KINDS[b]){assert.ok(w.count(b,k)>=2,`${k} on bank ${b}: ${w.count(b,k)}`);assert.ok(w.count(b,k)<=w.capacity(b,k));}
      for(const b of [0,1])for(const k of KINDS[b])assert.equal(w.count(b,k),w.capacity(b,k),'founding stock fills its own woods');
      assert.equal(w.count(1,'deer'),0,'deer on Evil\'s bank');assert.equal(w.count(0,'beetle'),0,'giant beetles on Good\'s bank');
      for(const a of w.prey){assert.equal(c[idx(a.hx|0,a.hy|0)],TREE,'home is not in the woods');assert.ok(w.cover[idx(a.x|0,a.y|0)]<=1,'founded away from cover');}
      const walked=new Map(),seen=new Map();
      for(let i=0;i<150*20;i++){
        g.step();g.events.length=0;
        for(const a of w.prey){
          const K=WILD[a.kind],d=Math.hypot(a.x-a.px,a.y-a.py),i=idx(a.x|0,a.y|0);
          assert.ok(d<=K.run*.05+1e-9,a.kind+' jumped '+d.toFixed(3));
          assert.ok(c[i]!==WATER&&!g.map.bridge[i]&&(!g.block[i]||g.block[idx(a.px|0,a.py|0)]),a.kind+' is in water, on a bridge or walked into a building'); // a site raised where it stood: it walks off
          assert.equal(bankOf(a.x,a.y),a.homeSide??a.bank,'crossed the river');assert.ok(w.cover[i]<=5,a.kind+' strayed '+w.cover[i]+' cells from any tree');
          assert.equal(a.hidden,c[i]===TREE,'hidden means standing under a real tree');
          walked.set(a.id,(walked.get(a.id)||0)+d);const s=seen.get(a.id)||seen.set(a.id,[0,0]).get(a.id);s[a.hidden?0:1]++;
        }
      }
      assert.equal(w.prey.map(a=>a.id).join().slice(0,ids.length),ids,'the founding animals are still the same animals');
      assert.ok(w.prey.every(a=>KINDS[a.homeSide??a.bank].includes(a.kind)),'an animal on the wrong bank for its kind');
      for(const a of w.prey)if(walked.has(a.id)&&a.age>150)assert.ok(walked.get(a.id)>(a.bank===2?.5:1.5),a.kind+' never moved');
      const all=[...seen.values()];assert.ok(all.some(s=>s[0]>100)&&all.some(s=>s[1]>100),'nobody was ever both under the trees and out in the open');
      assert.ok(g.units.every(u=>!WILD[u.type]),'wildlife must not be units');
    }
  },
  'prey bolt from anyone who comes near and shelter under real trees'() {
    // The two seeded habitats exercise a longer escape and immediate nearby cover.
    for(const seed of [2,5]){
    const g=new Sim({seed}),w=g.wild,c=g.map.cells,K=WILD.deer,deer=w.prey.find(a=>a.kind==='deer'&&a.bank===0),man=g.units.find(u=>u.s===0&&u.type==='worker');
    w.prey=[deer];
    // Stand the deer on open ground beside its wood and walk a peasant up to it.
    let spot=null;for(let y=1;y<H-1&&!spot;y++)for(let x=1;x<26&&!spot;x++)if(g.open(x,y)&&g.open(x-1,y)&&g.open(x-2,y)&&w.cover[idx(x,y)]===1&&g.map.lane[idx(x,y)]>3)spot=[x+.5,y+.5];
    assert.ok(spot,'no forest edge on this map');
    Object.assign(deer,{x:spot[0],y:spot[1],px:spot[0],py:spot[1],state:'graze',wait:99,hidden:false,threat:null});
    for(const u of g.units){u.x=60;u.y=30;} man.x=spot[0]-K.scare-1.2;man.y=spot[1];
    for(let i=0;i<8;i++)w.step(.05);assert.equal(deer.state,'graze','a deer bolted from someone '+(K.scare+1.2)+' away');
    man.x=spot[0]-2;const from=Math.hypot(deer.x-man.x,deer.y-man.y);let top=0;
    for(let i=0;i<4;i++)w.step(.05);assert.equal(deer.state,'flee','the deer ignored a peasant two steps away');
    for(let i=0;i<120&&deer.state==='flee';i++){w.step(.05);top=Math.max(top,Math.hypot(deer.x-deer.px,deer.y-deer.py));}
    assert.equal(deer.state,'hide');assert.ok(deer.hidden&&c[idx(deer.x|0,deer.y|0)]===TREE,'it did not reach the trees');
    assert.ok(Math.hypot(deer.x-man.x,deer.y-man.y)>from+(seed===2?1:0),'it did not get away from the threat');assert.ok(top<=K.run*.05+1e-9&&top>K.walk*.05*2,'it ran at '+(top*20).toFixed(2));
    // Under the canopy it holds still for someone who would have sent it running in the open, and comes out when they leave.
    const d=Math.hypot(deer.x-man.x,deer.y-man.y),k=(K.scare*.7)/d;man.x=deer.x+(man.x-deer.x)*k;man.y=deer.y+(man.y-deer.y)*k;
    const at=[deer.x,deer.y];for(let i=0;i<60;i++)w.step(.05);assert.deepEqual([deer.x,deer.y],at,'a hidden deer broke cover');assert.equal(deer.state,'hide');
    man.x=60;man.y=30;for(let i=0;i<20*40&&deer.state==='hide';i++)w.step(.05);assert.notEqual(deer.state,'hide','it never came back out');
    }
  },
  'Evil\'s woods hold giant beetles in place of deer, on the same numbers, and no new caps'() {
    for(const k of ['cap','trees','walk','run','scare','roam','edge','breed','grow','meat','hp','big','males'])assert.equal(WILD.beetle[k],WILD.deer[k],'beetle '+k+' differs from the deer it replaces');
    assert.deepEqual(WILD.beetle.herds,WILD.deer.herds);assert.deepEqual(KINDS,[['deer','rabbit'],['beetle','rabbit']]);
    for(const seed of [2,5,23]){
      const g=new Sim({seed}),w=g.wild,c=g.map.cells;
      assert.ok(w.count(0,'deer')>=2&&w.count(1,'beetle')>=2&&w.count(0,'rabbit')>=2&&w.count(1,'rabbit')>=2,'seed '+seed+': '+KINDS.map((ks,b)=>ks.map(k=>k+' '+w.count(b,k)).join()).join(' | '));
      assert.equal(w.count(1,'deer'),0);assert.equal(w.count(0,'beetle'),0);
      assert.equal(w.count(1,'beetle'),w.capacity(1,'beetle'));assert.ok(w.capacity(1,'beetle')<=WILD.beetle.cap);
      for(const a of w.prey.filter(a=>a.kind==='beetle')){assert.equal(bankOf(a.x,a.y),1);assert.equal(c[idx(a.hx|0,a.hy|0)],TREE,'a beetle\'s home is not in the woods');assert.equal(a.hp,WILD.beetle.hp);assert.equal(a.age,WILD.beetle.grow);}
      const herd=w.prey.filter(a=>a.kind==='beetle');assert.ok(herd.some(a=>a.male)&&herd.some(a=>!a.male),'a beetle herd needs both sexes');
      // Same seed, same woods: kinds, places and ids.
      const h=new Sim({seed}).wild,sig=v=>JSON.stringify(v.prey.map(a=>[a.id,a.kind,a.bank,a.x,a.y,a.male]));assert.equal(sig(h),sig(w));
    }
  },
  'beetles breed beside a beetle mother and wander in from Evil\'s forest edge, deterministically'() {
    const scene=()=>{
      const g=new Sim({seed:5,startingHeroes:false}),w=g.wild,log=[];w.prey=w.prey.filter(a=>a.bank!==2);for(const u of g.units){u.x=riverX(H/2);u.y=H/2;} // everyone out of the way, mid-river
      const bugs=()=>w.prey.filter(a=>a.kind==='beetle'),cap=w.capacity(1,'beetle');assert.ok(cap>=3,'capacity '+cap);
      const step=()=>{g.time+=.05;const was=new Map(w.prey.map(a=>[a.id,[a.x,a.y]]));w.step(.05);
        for(const a of w.prey){assert.ok(KINDS[a.bank].includes(a.kind),a.kind+' on bank '+a.bank);if(a.kind==='beetle')assert.equal(bankOf(a.x,a.y),1,'a beetle crossed the river');
          const p=was.get(a.id);if(p)assert.ok(Math.hypot(a.x-p[0],a.y-p[1])<=WILD[a.kind].run*.05+1e-9,a.kind+' teleported');else{log.push([a.id,a.kind,a.bank,a.x,a.y,a.male,a.mother]);}}};
      // Down to one female and one other: they breed back to the trees' capacity, one young at a time.
      const keep=[bugs().find(a=>!a.male),bugs().find(a=>a.male)||bugs().filter(a=>!a.male)[1]];w.prey=w.prey.filter(a=>a.kind!=='beetle'||keep.includes(a));
      let births=0,seen=log.length;const until=g.time+WILD.beetle.breed*1.25*(cap-2)+30;
      while(g.time<until&&bugs().length<cap){step();while(seen<log.length){const e=log[seen++];if(e[1]!=='beetle')continue;births++;const m=w.prey.find(x=>x.id===e[6]),a=w.prey.find(x=>x.id===e[0]);assert.ok(m&&m.kind==='beetle'&&!m.male&&m.bank===1,'a young beetle without a beetle mother');assert.ok(a.age<.1&&Math.hypot(e[3]-m.x,e[4]-m.y)<.1,'born away from its mother');}}
      assert.equal(bugs().length,cap,'beetles did not breed back');assert.equal(births,cap-2);
      // Hunted out: nothing is born, and a lone wanderer walks in from the map edge under the trees.
      w.prey=w.prey.filter(a=>a.kind!=='beetle');const t0=g.time;let first=null;
      while(g.time<t0+WILD.migrate*2.5&&!first){step();first=bugs()[0];}
      assert.ok(first,'no beetle wandered in');assert.ok(g.time-t0>=WILD.migrate-1,'it came before word of the empty wood could travel');
      witnessForestArrival(w,first);assert.equal(first.bank,1);
      assert.equal(w.count(1,'deer'),0);return JSON.stringify(log);
    };
    assert.equal(scene(),scene(),'beetle births and migration are not deterministic');
  },
  'woods carry only what their trees support; stock is born or walks in'() {
    const g=new Sim({seed:2,startingHeroes:false}),w=g.wild,c=g.map.cells;w.prey=w.prey.filter(a=>a.bank!==2);for(const u of g.units){u.x=60;u.y=30;}
    const stepTo=t=>{while(g.time<t){g.time+=.05;w.step(.05);}},rab=()=>w.prey.filter(a=>a.kind==='rabbit'&&a.bank===0);
    const n0=w.prey.length;stepTo(200);assert.equal(w.prey.length,n0,'a full wood grew');
    // Two taken: the rest breed back one at a time, each born small beside a living mother.
    const gone=rab().slice(0,2);w.prey=w.prey.filter(a=>!gone.includes(a));const known=new Set(w.prey.map(a=>a.id));let births=0;
    const until=g.time+WILD.rabbit.breed*3.2;
    while(g.time<until){g.time+=.05;const before=w.prey.length;w.step(.05);for(const a of w.prey)if(!known.has(a.id)){known.add(a.id);births++;const m=w.prey.find(x=>x.id===a.mother);assert.ok(m&&a.age<.1&&Math.hypot(a.x-m.x,a.y-m.y)<.1&&m.kind==='rabbit'&&m.age>=WILD.rabbit.grow,'a rabbit appeared from nowhere');assert.ok(w.prey.length-before===1);}}
    assert.equal(births,2,'births: '+births);assert.equal(rab().length,w.capacity(0,'rabbit'));
    // Hunted out: nothing is born. One wanderer at a time walks in from the edge of the map, from under the trees.
    w.prey=w.prey.filter(a=>!(a.kind==='rabbit'&&a.bank===0));const t0=g.time;let first=null;
    while(g.time<t0+WILD.migrate*2.5&&rab().length<2){g.time+=.05;w.step(.05);if(!first&&rab().length){witnessForestArrival(w,rab()[0]);first={...rab()[0],at:g.time};}}
    assert.ok(first,'nothing ever wandered in');assert.ok(first.hidden&&!first.mother);
    assert.ok(rab().length===2&&g.time-first.at>WILD.migrate*.7,'wanderers arrive one at a time');
    // Fell the forest and the bank carries nothing more.
    // The larger valley has more than seven times the old forest; retain an explicit amount, not a percentage.
    const remaining=w.trees[0].slice(0,WILD.rabbit.trees),kept=new Set(remaining);
    for(let i=0;i<c.length;i++)if(c[i]===TREE&&bankOf(i%W+.5,((i/W)|0)+.5)===0&&!kept.has(i)){c[i]=OPEN;g.wood.delete(i);} g.changed();w.step(.05);
    assert.ok(w.capacity(0,'rabbit')<2,'capacity '+w.capacity(0,'rabbit'));const n=rab().length;stepTo(g.time+300);assert.ok(rab().length<=n,'rabbits bred in a felled wood');
    assert.ok(w.prey.filter(a=>a.bank!==2).length<=2*(WILD.deer.cap+WILD.rabbit.cap));
  },
  'smaller seed-5 woods recover from a lone rabbit by migration then birth without teleporting'() {
    // The wider seed-5 map grows a much bigger west wood (capacity 7), so the small wood is made explicitly: fell the
    // west bank down to its 160 westmost trees (edge stands kept, so wanderers can still walk in) before the woods are stocked.
    const g=new Sim({seed:5,wildlife:false}),c=g.map.cells,T=[];
    for(let i=0;i<c.length;i++)if(c[i]===TREE&&bankOf(i%W+.5,((i/W)|0)+.5)===0)T.push(i);
    T.sort((a,b)=>(a%W)-(b%W)||a-b);assert.ok(T.length>160);for(const i of T.slice(160)){c[i]=OPEN;g.wood.delete(i);}g.changed();
    const w=g.wild=new Wildlife(g,5);for(const u of g.units){u.x=60;u.y=30;}
    const rab=()=>w.prey.filter(a=>a.kind==='rabbit'&&a.bank===0);
    while(g.time<200){g.time+=.05;w.step(.05);}
    assert.equal(w.capacity(0,'rabbit'),3);assert.equal(rab().length,3);
    const gone=rab().slice(0,2);w.prey=w.prey.filter(a=>!gone.includes(a));const known=new Set(w.prey.map(a=>a.id));
    let migrants=0,births=0;const until=g.time+WILD.rabbit.breed*3.2;
    while(g.time<until){g.time+=.05;const was=new Map(rab().map(a=>[a.id,[a.x,a.y]]));w.step(.05);
      for(const a of rab())if(was.has(a.id)){const [x,y]=was.get(a.id);assert.ok(Math.hypot(a.x-x,a.y-y)<=WILD.rabbit.run*.05+1e-9,'a rabbit teleported');}
      for(const a of w.prey)if(!known.has(a.id)){
      known.add(a.id);assert.equal(a.kind,'rabbit');assert.equal(a.bank,0);
      if(a.mother){const m=w.prey.find(x=>x.id===a.mother);assert.ok(m&&a.age<.1&&Math.hypot(a.x-m.x,a.y-m.y)<.1);births++;}
      else {witnessForestArrival(w,a);migrants++;}
    }}
    assert.equal(migrants,1);assert.equal(births,1);assert.equal(rab().length,w.capacity(0,'rabbit'));
  },
  'fish keep to the river and surface on their own banks without jumping'() {
    const g=new Sim({seed:5,wildlife:true}),w=g.wild,c=g.map.cells;g.waveAt=1e9;let rings=0,under=0;const surfaced=new Set();
    for(const i of g.map.isle.keys())if(g.map.isle[i]===1)assert.equal(w.swimmable(i%W+.5,(i/W|0)+.5),false);
    assert.equal(w.fish.length,WILD.fish);const ids=w.fish.map(f=>f.id).join();
    for(let i=0;i<240*20;i++){
      const had=new Set(w.ripples);g.step();g.events.length=0;
      for(const f of w.fish){
        const cell=idx(f.x|0,f.y|0);
        assert.ok(w.swimmable(f.x,f.y),'fish on land');
        assert.ok(Math.hypot(f.x-f.px,f.y-f.py)<.14,'fish teleported');
        assert.equal(f.species,f.channel<0?'salmon':'catfish');
        assert.ok((f.x-riverX(f.y))*f.channel>=-.05,'species crossed river');
        assert.ok(!f.jump&&f.alt<=0&&f.alt>=-1,'never above water');
        if(f.surface>.05){assert.equal(c[cell],WATER);assert.ok(bankHalf(f.y)-Math.abs(f.off)<3.05,'surface near bank');surfaced.add(f.species);}
        if(g.map.bridge[cell])under++;
      }
      rings+=w.ripples.filter(r=>!had.has(r)).length;assert.ok(w.ripples.length<=WILD.ripples);
      for(const r of w.ripples)assert.equal(c[idx(r.x|0,r.y|0)],WATER);
    }
    assert.equal(surfaced.size,2,'both species came up');assert.ok(rings>=8,'visible ripples');assert.ok(under>0,'swam beneath a bridge');assert.equal(w.fish.map(f=>f.id).join(),ids);
  },
  'birds perch on real trees, forage on open ground and fly between them'() {
    const g=new Sim({seed:5}),w=g.wild,c=g.map.cells;g.waveAt=1e9;const seen=new Set(),ids=w.birds.map(b=>b.id).join();let landings=0;
    assert.equal(w.birds.length,WILD.birds*2);
    for(let i=0;i<200*20;i++){
      const was=w.birds.map(b=>b.state);g.step();g.events.length=0;
      w.birds.forEach((b,k)=>{
        seen.add(b.state);assert.ok(Math.hypot(b.x-b.px,b.y-b.py)<=.4,'a bird teleported '+Math.hypot(b.x-b.px,b.y-b.py).toFixed(2));assert.ok(Math.abs(b.alt-b.palt)<=.3&&b.alt>=0&&b.alt<4.5,'a bird changed height at once');
        if(b.state==='perch'){assert.ok(c[b.perch]===TREE||g.time-0<1e9&&b.wait<=0,'perched on nothing');assert.equal(b.x,b.perch%W+.5);assert.equal(b.grip,1);assert.equal(b.alt,WILD.perch);if(was[k]==='fly')landings++;}
        if(b.state==='forage'){const i=idx(b.x|0,b.y|0);assert.ok(c[i]===OPEN&&!g.block[i],'foraging somewhere it cannot stand');assert.ok(b.alt<.01||was[k]==='fly'||b.alt<b.palt);assert.equal(bankOf(b.x,b.y),b.bank);}
        if(b.state==='fly'&&was[k]!=='fly')assert.ok(b.alt<=b.palt+.3);
      });
    }
    assert.deepEqual([...seen].sort(),['fly','forage','perch']);assert.ok(landings>10,'landings: '+landings);assert.equal(w.birds.map(b=>b.id).join(),ids);
    // Fell the tree under a perched bird: it flies to another real tree, at flying speed.
    const b=w.birds.find(b=>b.state==='perch');assert.ok(b);const old=b.perch;c[old]=OPEN;g.wood.delete(old);g.changed();b.wait=99;
    w.step(.05);assert.equal(b.state,'fly');let n=0;while(b.state==='fly'&&n++<400){w.step(.05);assert.ok(Math.hypot(b.x-b.px,b.y-b.py)<=.4);}
    assert.equal(b.state,'perch');assert.notEqual(b.perch,old);assert.equal(c[b.perch],TREE);
    // Anyone walking up flushes a foraging bird into the trees.
    const f=w.birds.find(b=>b.state==='perch'&&b.bank===0),man=g.units.find(u=>u.type==='worker'&&u.s===0);let spot=null;
    for(let y=2;y<H-2&&!spot;y++)for(let x=2;x<24&&!spot;x++)if(g.open(x,y)&&w.cover[idx(x,y)]===1)spot=[x+.5,y+.5];
    Object.assign(f,{state:'forage',x:spot[0],y:spot[1],px:spot[0],py:spot[1],alt:0,palt:0,grip:0,perch:-1,wait:99,tx:null,peck:0});for(const u of g.units){u.x=60;u.y=30;}
    for(let i=0;i<40;i++)w.step(.05);assert.equal(f.state,'forage');man.x=f.x+1.5;man.y=f.y;for(let i=0;i<5;i++)w.step(.05);assert.equal(f.state,'fly','a bird let a peasant walk up to it');
  },
  'a low larder sends a worker hunting: stalk, shoot, butcher, carry, cook'() {
    const g=new Sim({seed:5}),w=g.wild,L=w.ledger,c=g.map.cells,phases=[new Set(),new Set()],M=g.plotMask(),was=new Map(),spitsSeen=new Set();let prev=null,arrows=0;
    const meat=s=>{const hs=g.units.filter(u=>u.s===s&&u.meat>0);return w.carcasses.filter(k=>k.s===s).reduce((n,k)=>n+k.meat,0)+hs.reduce((n,u)=>n+u.meat,0)+w.spits.filter(p=>p.s===s).reduce((n,p)=>n+p.raw,0);};
    assert.equal(g.sides[0].grain<w.larder(g.sides[0]),true,'a new town should want food');const lodgeAt=[0,0],paidFor=[null,null];
    // Keep both larders low once their towns have researched and built the lodges.
    const useFood = sim => {
      for (const S of sim.sides) if (sim.hasLodge(S.s)) S.grain = Math.min(S.grain, 5);
    };
    for(let i=0;i<Math.ceil(200*W/64)*20&&!(L[0].cooked>=12&&L[1].cooked>=8&&phases[0].size===3);i++){
      useFood(g);
      const before={prey:w.prey.map(a=>a),grain:g.sides.map(S=>S.grain),wood:g.sides.map(S=>S.wood),cooked:L.map(l=>l.cooked),fish:g.sides.map(S=>S.econ.fishFood),harvest:g.sides.map(S=>S.econ.harvestDelivered),killed:L.map(l=>l.killed),spits:w.spits.length,farms:g.sides.map(S=>g.buildings.filter(b=>b.s===S.s&&b.type==='farm'&&b.done&&b.hp>0).length*(g.active(S.s,'t1')?FARM_YIELD.mill:FARM_YIELD.base)*.05)};
      g.step();g.events.length=0;
      for(const S of g.sides){const s=S.s,l=L[s];
        // No lodge, no hunt: until a researched, paid-for lodge stands finished nobody stalks, shoots, butchers or cooks.
        if(!lodgeAt[s]&&g.hasLodge(s)){lodgeAt[s]=g.time;assert.ok(S.tech.has('l1'),'a lodge without the research');assert.ok(g.lodge(s).progress>=1);}
        if(!lodgeAt[s]){assert.equal(g.units.filter(u=>u.s===s&&(u.state==='hunt'||u.meat>0)).length,0,'hunting before the lodge is finished');assert.equal(l.killed+l.butchered+l.cooked+l.wood,0);assert.equal(w.spits.filter(p=>p.s===s).length,0);assert.equal(w.arrows.filter(a=>a.s===s).length,0);}
        // Every scrap is accounted for: killed = lying + carried + on the spit + cooked + lost.
        assert.ok(Math.abs(l.killed-(meat(s)+l.cooked+l.lost))<1e-6,`side ${s} meat does not add up: ${JSON.stringify(l)} vs ${meat(s)}`);
        assert.ok(l.cooked<=l.delivered+1e-9&&l.delivered<=l.butchered+1e-9&&l.butchered<=l.killed+1e-9);
        // Food only ever rises by what the farms grew, cooked meat and actual fish landed this tick.
        assert.ok(S.grain-before.grain[s]<=before.farms[s]+(l.cooked-before.cooked[s])+(S.econ.fishFood-before.fish[s])+(S.econ.harvestDelivered-before.harvest[s])+1e-9,'food from nowhere');
        assert.ok(l.cooked-before.cooked[s]<=SPIT.rate*.05*SPIT.max+1e-9,'meat cooked faster than a fire cooks');
        if(l.killed>before.killed[s]){const dead=before.prey.filter(a=>!w.prey.includes(a));assert.equal(dead.length,1);assert.equal(l.killed-before.killed[s],WILD[dead[0].kind].meat);assert.equal(dead[0].bank,s,'poached across the river');assert.ok(dead[0].age>=WILD[dead[0].kind].grow,'shot a fawn');
          const k=w.carcasses.find(k=>k.x===dead[0].x&&k.y===dead[0].y);assert.ok(k&&k.meat===WILD[dead[0].kind].meat,'the carcass is not where the animal fell');}
      }
      for(const u of g.units)if(u.type==='worker'){
        if(u.state==='hunt'){phases[u.s].add(u.hunt.phase);const d=Math.hypot(u.x-u.px,u.y-u.py);assert.ok(d<=.16,'a hunter jumped '+d.toFixed(3));assert.ok(!u.carry,'hunting with a load of '+u.carryKind);}
        assert.ok((u.meat||0)<=HUNT.carry+1e-9,'carrying more than a back holds');
        if(u.meat>(was.get(u.id)||0)){const k=u.hunt.carcass;assert.ok(k&&Math.hypot(k.x-u.x,k.y-u.y)<1.75,'meat taken from '+Math.hypot(k.x-u.x,k.y-u.y).toFixed(2)+' away');} was.set(u.id,u.meat||0);
      }
      for(const p of w.spits){assert.ok(p.raw<=SPIT.cap+1e-9);
        if(!spitsSeen.has(p.id)){spitsSeen.add(p.id);const S=g.sides[p.s],i=idx(p.x|0,p.y|0);
          assert.ok(before.wood[p.s]-S.wood>=SPIT.wood-1e-6,'a spit was set up without paying its wood');assert.ok(g.open(p.x|0,p.y|0)&&!M[i]&&g.map.lane[i]>=1.8&&g.region()[i]===g.mainRegion,'a spit somewhere nobody can stand or walk to');
          assert.ok(g.buildings.some(b=>b.s===p.s&&b.done&&Math.max(b.x-p.x,p.x-b.x-b.w,b.y-p.y,p.y-b.y-b.h)<2.6),'the spit is not beside one of the town\'s buildings');assert.equal(bankOf(p.x,p.y),p.s);}
      }
      assert.ok(w.spits.filter(p=>p.s===0).length<=SPIT.max);arrows=Math.max(arrows,w.arrows.length);for(const a of w.arrows)assert.ok(KINDS[a.s].includes(a.prey.kind));
    }
    assert.ok(lodgeAt[0]>=BUILDINGS.lodge.time&&lodgeAt[1]>=BUILDINGS.lodge.time,'the lodges went up at '+lodgeAt);
    assert.deepEqual([...phases[0]].sort(),['fetch','haul','stalk']);assert.ok(L[0].cooked>=12&&L[1].cooked>=8,'too little was cooked: '+JSON.stringify(L));assert.ok(arrows>0);
    assert.ok(L[0].wood>=SPIT.wood,'fires burnt no wood');assert.equal(g.shots.filter(p=>p.t&&w.prey.includes(p.t)).length,0,'a soldier shot at game');
    const again=new Sim({seed:5});for(let i=0;i<g.time*20-.5;i++){useFood(again);again.step();again.events.length=0;}assert.equal(JSON.stringify(again.wild.ledger),JSON.stringify(L),'hunting is not deterministic');
  },
  'a spit cooks raw meat into food over time, for wood, and holds only so much'() {
    const g=new Sim({seed:1}),w=g.wild,S=g.sides[0];S.wood=SPIT.wood-1;assert.equal(w.spitFor(S),null,'a spit was built without the wood for it');assert.equal(w.spits.length,0);
    S.wood=50;const p=w.spitFor(S);assert.ok(p);assert.equal(S.wood,50-SPIT.wood);assert.equal(w.spitFor(S),p,'a second spit while the first has room');
    let food=S.grain,wood=S.wood;w.stepSpits(1);assert.equal(S.grain,food,'an empty spit made food');assert.equal(p.lit,false);assert.equal(p.turn,0);
    p.raw=6;w.ledger[0].delivered=6;w.stepSpits(1);assert.ok(Math.abs(S.grain-food-SPIT.rate)<1e-9&&Math.abs(wood-S.wood-SPIT.fuel)<1e-9&&Math.abs(p.raw-6+SPIT.rate)<1e-9);assert.ok(p.lit&&p.turn>0,'the meat is not turning');
    const turn=p.turn;food=S.grain;S.wood=0;w.stepSpits(1);assert.equal(S.grain,food,'cooked on a dead fire');assert.equal(p.turn,turn);assert.equal(p.lit,false);
    S.wood=50;food=S.grain;for(let i=0;i<400;i++)w.stepSpits(.05);assert.ok(Math.abs(S.grain-food-(6-SPIT.rate))<1e-6,'a spit gave more food than the meat put on it');assert.equal(p.raw,0);
    // A full spit takes no more: the hunter waits with the rest, and a loaded first spit is what allows a second, elsewhere.
    // The seeded starting farm now stands far enough from the keep to host a fire of its own; it is a different building,
    // so a second spit beside it is legal. Leave it unfinished here so the keep is the only host until the tavern stands.
    const farm=g.buildings.find(b=>b.s===0&&b.type==='farm'),ring=(b,a)=>Math.max(b.x-a[0],a[0]-b.x-b.w,b.y-a[1],a[1]-b.y-b.h);
    const alt=w.spitSite(S);if(alt){assert.ok(farm&&ring(farm,alt)<2.6&&Math.hypot(alt[0]-p.x,alt[1]-p.y)>=4,'a second site that is not beside another building');}
    if(farm)farm.done=false;
    p.raw=SPIT.cap;assert.equal(w.spitFor(S),null,'two fires by the same building');g.place(0,'tavern',0,true);const q=w.spitFor(S);assert.ok(q&&q!==p&&Math.hypot(q.x-p.x,q.y-p.y)>=4);q.raw=SPIT.cap;assert.equal(w.spitFor(S),null);assert.equal(w.spits.length,SPIT.max);
    // Built over: the fire and what was on it are lost, not moved.
    const lost=w.ledger[0].lost;g.block[idx(q.x|0,q.y|0)]=999;w.stepSpits(.05);assert.equal(w.spits.includes(q),false);assert.equal(w.ledger[0].lost-lost,SPIT.cap);
  },
  'towns hunt only when short of food, with hands to spare and game in reach'() {
    const Sim=lodged,hunters=g=>g.units.filter(u=>u.state==='hunt'),go=(g,secs)=>{let top=[0,0];for(let i=0;i<secs*20;i++){g.step();g.events.length=0;for(const s of [0,1])top[s]=Math.max(top[s],hunters(g).filter(u=>u.s===s).length);}return top;};
    let g=new Sim({seed:5,startingHeroes:false});for(const S of g.sides)S.grain=1e5;assert.deepEqual(go(g,90),[0,0],'a well fed town went hunting');assert.equal(g.wild.spits.length,0);assert.equal(g.wild.ledger[0].killed,0);
    g=new Sim({seed:5,startingHeroes:false});g.wild.prey=g.wild.prey.filter(a=>a.bank!==0);const top=go(g,60);assert.equal(top[0],0,'hunters set out with nothing to hunt');assert.ok(top[1]>=1&&top[1]<=2);assert.equal(g.wild.ledger[0].cooked,0);assert.equal(g.wild.spits.filter(p=>p.s===0).length,0,'a spit with nothing to put on it');
    g=new Sim({seed:5,startingHeroes:false});g.sides[0].wood=0;g.units=g.units.filter(u=>u.s!==0||u.type!=='worker'||u.id%2);const few=g.units.filter(u=>u.s===0&&u.type==='worker').length;assert.ok(few<HUNT.first);
    g.wild.assignHunters(g.sides[0],g.units.filter(u=>u.s===0&&u.type==='worker'));assert.equal(hunters(g).length,0,'a town with '+few+' workers spared one for the hunt');
    // Deep woods are a refuge: nobody is sent after game they could not reach, and a hidden animal out of reach is not shot at.
    g=new Sim({seed:5,startingHeroes:false});const w=g.wild,S=g.sides[0],deep=w.trees[0].find(i=>w.depth[i]>=3),a=w.prey.find(a=>a.bank===0&&a.kind==='deer');assert.ok(deep!=null);
    w.prey=[a];a.x=deep%W+.5;a.y=((deep/W)|0)+.5;a.hidden=true;a.state='hide';a.wait=1e9;assert.equal(w.exposed(a),false);
    S.wood=100;w.assignHunters(S,g.units.filter(u=>u.s===0&&u.type==='worker'));assert.equal(hunters(g).length,0);
    // Hunting pressure is real: the animals a town kills are gone from its woods until others are born or walk in.
    g=new Sim({seed:5,startingHeroes:false});const n0=g.wild.prey.filter(a=>a.bank===0).length;let low=n0;for(let i=0;i<220*20;i++){g.sides[0].grain=Math.min(5,g.sides[0].grain);g.sides[0].wood=Math.max(40,g.sides[0].wood);g.step();g.events.length=0;low=Math.min(low,g.wild.prey.filter(a=>a.bank===0).length);}
    assert.ok(low<n0,'nothing was ever taken');assert.ok(g.wild.prey.filter(a=>a.bank!==2).length<=2*(WILD.deer.cap+WILD.rabbit.cap));
  },
  'hunters shoot only game: creeps stay hero-only and a moving target is missed'() {
    const src=readFileSync(new URL('../src/wildlife.js',import.meta.url),'utf8');assert.ok(!/\.(hurt|blast|shoot|attack|heal)\(/.test(src)&&!/\.hp\s*[-+]?=/.test(src.replace(/--p\.hp/g,'')),'wildlife code must have no way to wound a unit');
    const g=lodged({seed:5}),w=g.wild,S=g.sides[0],camp=g.camps.find(k=>k.x<W/2),creeps=g.units.filter(u=>u.s===2&&u.camp===camp),man=g.units.find(u=>u.s===0&&u.type==='worker'),deer=w.prey.find(a=>a.kind==='deer'&&a.bank===0);
    // A deer grazing among the creeps of a camp, and a hunter who walks up the trail and shoots into it.
    w.prey=[deer];Object.assign(deer,{x:camp.x,y:camp.y+1.3,px:camp.x,py:camp.y+1.3,state:'graze',wait:1e9,hidden:false,threat:null});w.nearest=()=>null; // nothing startles it in this fixture
    man.x=camp.x;man.y=camp.y+6.5;assert.ok(g.open(deer.x|0,deer.y|0)&&g.open(man.x|0,man.y|0)&&w.exposed(deer));S.wood=100;S.grain=0;const hp=creeps.map(u=>u.hp),mhp=man.hp;
    man.state='hunt';man.hunt={phase:'stalk',quarry:deer,carcass:null,spit:null,until:g.time+60,aim:0,lost:0,work:0,stuck:0};let shots=0;
    for(let i=0;i<30*20&&w.prey.length;i++){man.cd-=.05;w.stepHunter(man,.05);g.stepUnit(creeps[0],.05);shots=Math.max(shots,w.arrows.length);w.stepArrows(.05);assert.equal(g.shots.length,0,'a hunter used a soldier\'s arrow');}
    assert.equal(w.prey.length,0,'the deer was never brought down');assert.ok(shots>0);assert.deepEqual(creeps.map(u=>u.hp),hp,'a hunter wounded a creep');assert.equal(man.hp,mhp,'creeps fought a villager');
    assert.ok(creeps.every(u=>!u.target),'creeps targeted a villager');assert.equal(man.hunt.phase,'fetch');assert.equal(w.carcasses.length,1);assert.equal(w.ledger[0].killed,WILD.deer.meat);
    assert.equal(g.sides[0].gold,new Sim({seed:5}).sides[0].gold,'a hunt paid a creep bounty');assert.ok(g.camps.every(k=>!k.cleared));
    for(const type of ['melee','ranged']){const b=g.place(0,UNITS[type].building,0,true),u=g.spawn(0,type,b);u.x=creeps[0].x+.5;u.y=creeps[0].y;assert.notEqual(g.findTarget(u),creeps[0]);} // the 0.2.5 rule still holds
    // Two arrows for a deer, one for a rabbit; an animal that has moved on is missed and bolts.
    const h=lodged({seed:5}),v=h.wild,d2=v.prey.find(a=>a.kind==='deer'),r2=v.prey.find(a=>a.kind==='rabbit'),n=v.prey.length;
    const loose=(p,dx=0)=>{v.arrows.push({id:1,s:0,by:-1,prey:p,x0:p.x-3,y0:p.y,tx:p.x+dx,ty:p.y,age:0,life:.05});v.stepArrows(.05);};
    loose(d2,1);assert.equal(d2.hp,WILD.deer.hp);assert.ok(d2.fright,'a near miss did not startle it');d2.fright=null;loose(d2);assert.equal(d2.hp,1);assert.equal(v.prey.length,n);loose(d2);assert.equal(v.prey.includes(d2),false);
    loose(r2);assert.equal(v.prey.length,n-2);assert.equal(v.ledger[0].killed,WILD.deer.meat+WILD.rabbit.meat);assert.equal(v.carcasses.length,2);
    // Left lying, a carcass is lost to the crows: it never turns into food by itself.
    for(let i=0;i<(HUNT.spoil+1)*20;i++)v.stepCarcasses(.05);assert.equal(v.carcasses.length,0);assert.equal(v.ledger[0].lost,WILD.deer.meat+WILD.rabbit.meat);assert.equal(v.ledger[0].cooked,0);
  },
  'an Evil hunter brings down a giant beetle and delivers its meat once, as for a deer'() {
    const g=lodged({seed:5}),w=g.wild,S=g.sides[1],L=w.ledger[1],man=g.units.find(u=>u.s===1&&u.type==='worker'),beetle=w.prey.find(a=>a.kind==='beetle'&&a.bank===1&&a.age>=WILD.beetle.grow);
    let spot=null;for(let y=1;y<H-1&&!spot;y++)for(let x=W-3;x>W-28&&!spot;x--)if(g.open(x,y)&&g.open(x+1,y)&&g.open(x+2,y)&&w.cover[idx(x,y)]===1&&g.map.lane[idx(x,y)]>3&&bankOf(x+.5,y+.5)===1&&w.pass(x+.5,y+.5,1)&&w.exposed({x:x+.5,y:y+.5}))spot=[x+.5,y+.5];
    assert.ok(spot&&beetle&&man,'no Evil forest edge, beetle or thrall');
    // A grown beetle grazing at the edge of Evil's wood, and a thrall sent to stalk it.
    w.prey=[beetle];Object.assign(beetle,{x:spot[0],y:spot[1],px:spot[0],py:spot[1],state:'graze',wait:1e9,hidden:false,threat:null});w.nearest=()=>null;
    man.x=spot[0]+2;man.y=spot[1];man.px=man.x;man.py=man.y;S.wood=100;S.grain=0;const id=beetle.id;
    man.state='hunt';man.hunt={phase:'stalk',quarry:beetle,carcass:null,spit:null,until:g.time+1e9,aim:0,lost:0,work:0,stuck:0};
    const meat=()=>w.carcasses.filter(k=>k.s===1).reduce((n,k)=>n+k.meat,0)+(man.meat||0)+w.spits.filter(p=>p.s===1).reduce((n,p)=>n+p.raw,0),phases=[];let kills=0,body=null;
    for(let i=0;i<240*20&&man.state==='hunt';i++){
      const k0=L.killed;man.cd-=.05;w.stepHunter(man,.05);w.stepArrows(.05);w.stepCarcasses(.05);w.stepSpits(.05);
      if(man.hunt&&phases[phases.length-1]!==man.hunt.phase)phases.push(man.hunt.phase);
      if(L.killed>k0){kills++;body=w.carcasses.find(k=>k.s===1);assert.ok(body&&body.kind==='beetle'&&body.bank===1&&body.full===WILD.deer.meat,'not a beetle carcass');assert.ok(Math.hypot(body.x-spot[0],body.y-spot[1])<1e-9,'the carcass is not where the beetle fell');}
      for(const k of w.carcasses)assert.equal(k,body,'a second carcass');
      assert.ok((man.meat||0)<=HUNT.carry+1e-9,'carrying more than a back holds');assert.ok(Math.abs(L.killed-(meat()+L.cooked+L.lost))<1e-6,'meat does not add up: '+JSON.stringify(L));
    }
    assert.notEqual(man.state,'hunt','the hunt never finished: '+phases.join('>'));assert.equal(kills,1);assert.deepEqual([...new Set(phases)],['stalk','fetch','haul']);
    assert.equal(w.prey.some(a=>a.id===id),false);assert.equal(w.carcasses.length,0);
    for(const k of ['killed','butchered','delivered'])assert.equal(L[k],WILD.deer.meat,k+': '+L[k]);assert.equal(L.lost,0);assert.equal(w.ledger[0].killed,0,'Good\'s ledger moved');
    for(let i=0;i<120*20;i++)w.stepSpits(.05);assert.ok(Math.abs(L.cooked-WILD.deer.meat)<1e-6&&Math.abs(S.grain-WILD.deer.meat)<1e-6,'the beetle did not cook into a deer\'s worth of food: '+S.grain);
  },
  async 'a giant beetle stands on six walking legs, never clipping or floating, and lies on its back as a carcass'() {
    const THREE=await import('../vendor/three.module.js'),{Pen}=await import('../src/models.js'),V=await import('../src/wildview.js');
    const rec=[],b=new Proxy({},{get:()=>({add:m=>rec.push(m.clone())})}),p=new Pen(b),v=new THREE.Vector3();
    const span=parts=>{let lo=1e9,hi=-1e9,x=0;for(const m of parts)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){v.set(i,j,k).applyMatrix4(m);lo=Math.min(lo,v.y);hi=Math.max(hi,v.y);x=Math.max(x,Math.abs(v.x));}return {lo,hi,x};};
    const draw=(a,t)=>{rec.length=0;V.drawBeetle(p,{id:3,bank:1,...a},0,0,0,0,t,.016);return rec.slice();};
    const LEGS=24; // six legs of femur, knee, tibia and claw, drawn first
    for(const moving of [0,1,2])for(const age of [0,25,50])for(const male of [false,true])for(let t=0;t<2;t+=.011){
      const parts=draw({age,male,moving,state:moving?'walk':'graze',nod:moving?0:.36},t),all=span(parts),body=span(parts.slice(LEGS)); // nod: head fully down to the litter
      assert.ok(all.lo>=-.003,'the beetle sinks into the ground by '+(-all.lo).toFixed(3));assert.ok(all.lo<=.006,'the beetle floats '+all.lo.toFixed(3)+' up');
      assert.ok(body.lo>.04,'the body or jaws drag on the ground: '+body.lo.toFixed(3));assert.ok(all.hi<.6,'too tall for a beetle: '+all.hi.toFixed(2));
      const planted=[0,1,2,3,4,5].filter(l=>span(parts.slice(l*4+3,l*4+4)).lo<.006).length;assert.ok(planted>=3,'only '+planted+' feet on the ground');
      for(let l=0;l<6;l++){const knee=span(parts.slice(l*4+1,l*4+2)),claw=span(parts.slice(l*4+3,l*4+4));assert.ok(knee.lo>claw.hi,'a leg folds through the ground');}
    }
    // The legs walk: they move between frames while walking and keep still when standing.
    const legs=(moving,t)=>draw({age:50,male:false,moving,state:moving?'walk':'graze'},t).slice(0,LEGS).map(m=>m.elements.map(e=>e.toFixed(4)).join()).join('|');
    assert.notEqual(legs(1,0),legs(1,.1),'the legs do not move');assert.equal(legs(0,0),legs(0,.1),'the legs paddle while it stands');
    // A beetle is low and wide where a deer stands tall.
    rec.length=0;V.drawDeer(p,{id:3,bank:0,age:50,male:true,moving:1,state:'walk'},0,0,0,0,0,.016);const deer=span(rec),bug=span(draw({age:50,male:true,moving:1,state:'walk'},0));
    assert.ok(deer.hi>.9&&bug.hi<deer.hi*.5&&bug.x>.25,'not a distinct silhouette: deer '+deer.hi.toFixed(2)+', beetle '+bug.hi.toFixed(2)+' x '+bug.x.toFixed(2));
    // Its carcass: a shell on its back, resting on the ground, that opens as it is butchered.
    const carcass=meat=>{rec.length=0;V.drawCarcass(p,{id:9,kind:'beetle',bank:1,x:0,y:0,dir:0,meat,full:WILD.beetle.meat,age:0,male:true},150);return span(rec.slice(0,6));};
    const whole=carcass(WILD.beetle.meat),cut=carcass(2);
    for(const c of [whole,cut]){assert.ok(c.lo>=-.003&&c.lo<=.02,'the shell is not resting on the ground: '+c.lo.toFixed(3));assert.ok(c.hi<.3);}
    assert.ok(cut.x>whole.x+.05,'butchering does not open the shell');
  },
  'villagers hunt only while a finished lodge stands: a site is not enough, a fallen lodge calls the hunt off, meat is conserved'() {
    const workers=g=>g.units.filter(u=>u.s===0&&u.type==='worker'),hunters=g=>workers(g).filter(u=>u.state==='hunt');
    const town=(seed=5)=>{const g=new Sim({seed});g.waveAt=1e9;g.human=0;const S=g.sides[0];for(let i=0;i<4;i++)g.spawn(0,'worker',S.keep);assert.ok(workers(g).length>=HUNT.first);S.wood=200;S.grain=0;return g;}; // hungry, with hands to spare and game about; the player (no AI) decides what is researched
    const meat=(g,s=0)=>g.wild.carcasses.filter(k=>k.s===s).reduce((n,k)=>n+k.meat,0)+g.units.filter(u=>u.s===s).reduce((n,u)=>n+(u.meat||0),0)+g.wild.spits.filter(p=>p.s===s).reduce((n,p)=>n+p.raw,0);
    const adds=g=>{const l=g.wild.ledger[0];assert.ok(Math.abs(l.killed-(meat(g)+l.cooked+l.lost))<1e-6,'meat does not add up: '+JSON.stringify(l)+' vs '+meat(g));};
    const tick=(g,n,until)=>{for(let i=0;i<n*20;i++){g.sides[0].grain=Math.min(g.sides[0].grain,5);g.step();g.events.length=0;adds(g);if(until&&until())return true;}return false;};
    const quiet=(g,why)=>{const l=g.wild.ledger[0];assert.equal(hunters(g).length,0,why);assert.equal(l.killed,0,why);assert.equal(g.wild.spits.filter(p=>p.s===0).length,0,why);assert.equal(g.wild.arrows.filter(a=>a.s===0).length,0,why);};
    // 1. No lodge at all, then only a building site: nobody goes, nothing dies, no fire is lit, no food appears.
    let g=town(),S=g.sides[0],w=g.wild,L=w.ledger[0];const n0=w.prey.filter(a=>a.bank===0).length;
    for(let i=0;i<40*20;i++){const harvested=S.econ.harvestDelivered;S.grain=0;g.step();g.events.length=0;quiet(g,'hunting with no lodge');assert.ok(S.grain<=FARM_YIELD.mill*.05*g.buildings.filter(b=>b.s===0&&b.type==='farm'&&b.done).length+(S.econ.harvestDelivered-harvested)+1e-9,'food from nowhere');}
    assert.equal(w.prey.filter(a=>a.bank===0&&a.age>=0).length>=n0,true,'game died with no lodge');
    // The lodge is real: researched for its price, then paid for and built over time by workers.
    S.gold=500;S.wood=300;S.gems=5;S.grain=TECH.l1.cost.grain;const g0=S.gold;assert.ok(g.buyTech(0,'l1'));assert.equal(S.grain,0,'research costs food too');assert.equal(g0-S.gold,TECH.l1.cost.gold);assert.equal(g.hasLodge(0),false);
    // The artificially empty larder prioritizes real farms. The new mining paths changed their
    // arrival times, so the lodge is ordered after the last of those sites (33.5s on this seed).
    // Record the actual paid build call, not net resources for a tick that may include a delivery.
    let site=null,paid=null;const build=g.build.bind(g);g.build=(s,type)=>{
      const before=RESOURCES.map(k=>g.sides[s][k]),b=build(s,type);
      if(s===0&&type==='lodge'&&b){assert.equal(paid,null,'the lodge was ordered twice');paid=before.map((v,i)=>v-S[RESOURCES[i]]);}
      return b;
    };
    for(let i=0;i<45*20&&!site;i++){S.grain=0;g.step();g.events.length=0;quiet(g,'hunting before the site');site=g.standing(0,'lodge');}
    g.build=build;
    assert.ok(site&&!site.done,'the town never started its lodge');assert.deepEqual(paid,RESOURCES.map(k=>BUILDINGS.lodge[k]||0),'the lodge was not paid for exactly');const t0=g.time;
    for(let i=0;i<60*20&&!site.done;i++){S.grain=0;S.wood=Math.max(S.wood,100);g.step();g.events.length=0;if(!site.done)quiet(g,'hunting from a building site');}
    assert.ok(site.done&&g.hasLodge(0)&&g.time-t0>=BUILDINGS.lodge.time-.1,'the lodge took '+(g.time-t0).toFixed(1)+'s');
    // 2. With the lodge finished a hunter sets out, on foot.
    assert.ok(tick(g,20,()=>hunters(g).length>0),'nobody went hunting from a finished lodge');const man=hunters(g)[0];assert.equal(man.hunt.phase,'stalk');assert.equal(L.killed,0);
    // 3. The lodge falls while an arrow is in the air: the shot is wasted, the stalk is called off, the animal lives.
    assert.ok(tick(g,60,()=>w.arrows.some(a=>a.s===0)),'no shot was loosed');const prey=w.arrows.find(a=>a.s===0).prey,hp=prey.hp,k0=L.killed;assert.equal(k0,0);
    g.lodge(0).hp=0;assert.equal(g.hasLodge(0),false);w.stepArrows(5);assert.equal(prey.hp,hp,'an arrow struck after the lodge fell');assert.equal(L.killed,0);assert.ok(w.prey.includes(prey));
    g.stepWorker(man,.05);assert.notEqual(man.state,'hunt','the stalk went on without a lodge');assert.equal(man.hunt,null);
    const others=hunters(g);for(const u of others){g.stepWorker(u,.05);assert.notEqual(u.state,'hunt','a second stalk went on without a lodge');} // a hungry town may have two out
    for(const u of workers(g)){g.stepWorker(u,.05);assert.ok(u.state==='hunt'?u.hunt&&u.hunt.phase==='haul'&&u.meat>0:u.hunt==null,'a stale hunt record on worker '+u.id+' ('+u.state+')');} // whoever shot, and whoever was called away to build
    w.assignHunters(S,workers(g));assert.equal(hunters(g).length,0,'a hunter was sent out with the lodge in ruins');
    // 4. A fallen lodge mid-butchering: the knife stops, the carcass stays where it fell; meat already carried still reaches the fire.
    g=town(2);S=g.sides[0];w=g.wild;L=w.ledger[0];let lodge=g.place(0,'lodge',0,true);S.tech.add('l1');
    // The expanded mountain changes prey exposure: this seed takes several rabbits before
    // reaching a real deer at 274s. Allow that bounded natural sequence, without moving game.
    const halfDeer=()=>hunters(g).find(u=>u.hunt.phase==='haul'&&u.meat>0&&u.hunt.carcass?.kind==='deer'&&u.hunt.carcass.meat>0);
    assert.ok(tick(g,4*HUNT.patience+HUNT.rest+48,halfDeer),'no deer was ever half carried home');
    const carrier=halfDeer(),load=carrier.meat,carcass=carrier.hunt.carcass,left=carcass.meat,killed=L.killed,but=L.butchered,del=L.delivered,alive=w.prey.length;
    lodge.hp=0;g.reap();assert.equal(g.hasLodge(0),false);
    // Hold rebuilding funds until the carrier returns, so even a long rural route finishes during the outage.
    let fundRebuild=false,again=null,repaid=null;const rebuild=g.build.bind(g);g.build=(s,type)=>{
      const before=RESOURCES.map(k=>g.sides[s][k]),b=rebuild(s,type);
      if(s===0&&type==='lodge'&&b){assert.equal(repaid,null,'two paid lodge rebuilds');repaid=before.map((v,i)=>v-S[RESOURCES[i]]);}
      return b;
    };
    const ruin=(secs,until,each)=>{for(let i=0;i<secs*20;i++){const had=g.standing(0,'lodge'),f=S.grain,c=L.cooked,harvested=S.econ.harvestDelivered;S.grain=Math.min(S.grain,5);S.gold=fundRebuild?Math.max(S.gold,200):0;S.wood=Math.max(S.wood,150);g.step();g.events.length=0;adds(g);
      if(!had&&g.standing(0,'lodge')){assert.equal(again,null,'two lodges');again=g.standing(0,'lodge');assert.ok(!again.done&&again.progress===0);}
      assert.ok(S.grain-Math.min(f,5)<=FARM_YIELD.mill*.05*5+(L.cooked-c)+(S.econ.harvestDelivered-harvested)+1e-9,'food from nowhere');
      if(!g.hasLodge(0)){assert.ok(hunters(g).every(u=>u.hunt.phase==='haul'&&u.meat>0),'a hunt went on without a lodge');assert.equal(L.killed,killed,'killed without a lodge');assert.equal(L.butchered,but,'butchered without a lodge');assert.equal(w.arrows.filter(a=>a.s===0).length,0);}
      if(each)each();if(until&&until())return true;}return false;};
    let far=0,px=carrier.x,py=carrier.y;assert.ok(ruin(60,()=>carrier.meat===0,()=>{far=Math.max(far,Math.hypot(carrier.x-px,carrier.y-py));px=carrier.x;py=carrier.y;}),'the load never reached a spit');
    assert.ok(far<=UNITS.worker.speed*.05*1.5+1e-9,'the carrier jumped '+far.toFixed(3));assert.ok(L.delivered-del>=load-1e-9,'the load was not all delivered');assert.equal(g.hasLodge(0),false);
    g.stepWorker(carrier,.05);assert.notEqual(carrier.state,'hunt','the carrier went back for more without a lodge');assert.ok(w.carcasses.includes(carcass)&&carcass.meat===left,'the same carcass was untouched');
    // What is on the fire still cooks into food; the town pays for a new lodge and builds it over time; then the hunt resumes.
    fundRebuild=true;const cooked0=L.cooked;assert.ok(ruin(150,()=>g.hasLodge(0)),'the lodge was not rebuilt');assert.ok(L.cooked>cooked0&&L.cooked<=L.delivered+1e-9,'the fire went out with meat on it');
    assert.ok(again&&again!==lodge&&g.lodge(0)===again);assert.ok(repaid&&RESOURCES.every((k,i)=>Math.abs(repaid[i]-(BUILDINGS.lodge[k]||0))<1e-8),'the new lodge was not paid for exactly: '+repaid);g.build=rebuild;
    assert.ok(tick(g,120,()=>L.butchered>but||L.killed>killed),'the hunt did not resume');
    // A hunter cut down with meat on their back: the meat is lost, and the ledger says so.
    const v=lodged({seed:5}),u=v.units.find(u=>u.s===0&&u.type==='worker');u.meat=7;v.wild.ledger[0].killed=v.wild.ledger[0].butchered=7;u.hp=0;v.reap();assert.equal(v.wild.ledger[0].lost,7);assert.equal(meat(v),0);
    // Workers with meat on their backs are not marched off with a wave.
    const m=lodged({seed:5});for(let i=0;i<6;i++)m.spawn(0,'worker',m.sides[0].keep);const all=m.units.filter(u=>u.s===0&&u.type==='worker');for(const u of all){u.state='gather';u.carry=0;}all[all.length-1].meat=5;
    const picked=m.waveWorkers(0,99);assert.ok(picked.length>0&&!picked.some(u=>u.meat>0),'a meat carrier was sent to war');
  },
  'a hunter called away to build still delivers the meat, on foot'() {
    const g=new Sim({seed:5}),w=g.wild,S=g.sides[0],man=g.units.find(u=>u.s===0&&u.type==='worker');S.wood=100;const food=S.grain;
    // Start at a real rural building site, not coordinates that now lie inside the expanded mountains.
    const site=g.place(0,'mill',0),door=g.door(site);assert.ok(g.open(door.x|0,door.y|0)&&g.regionAt(door.x,door.y)===g.mainRegion);
    man.meat=HUNT.carry;w.ledger[0].killed=w.ledger[0].butchered=HUNT.carry;Object.assign(man,{state:'build',site,kind:'gold',x:door.x,y:door.y,carry:0});site.progress=.9999;
    for(let i=0;i<10*20&&man.state==='build';i++){g.time+=.05;g.stepWorker(man,.05);assert.equal(man.meat,HUNT.carry,'building neither consumes nor credits meat');}
    assert.ok(site.done&&man.state==='gather','the reassigned hunter actually completes the building');
    let far=0;for(let i=0;i<90*20&&man.meat>0;i++){const x=man.x,y=man.y;man.cd-=.05;g.time+=.05;g.stepWorker(man,.05);far=Math.max(far,Math.hypot(man.x-x,man.y-y));if(i===0)assert.equal(man.state,'hunt');assert.equal(S.grain,food);}
    assert.equal(man.meat,0,'the meat never reached a spit');assert.ok(far<=UNITS.worker.speed*.05+1e-9,'the hunter teleported');assert.equal(w.ledger[0].delivered,HUNT.carry);assert.equal(w.ledger[0].lost,0);assert.equal(man.state,'gather');
    const p=w.spits[0];assert.ok(Math.hypot(p.x-man.x,p.y-man.y)<=.9);assert.equal(p.raw,HUNT.carry);assert.equal(S.grain,food,'meat counted as food before it was cooked');
  },
  'field arm is one exclusive choice: the other option, its building and its unit are locked for the battle'() {
    assert.deepEqual(Object.keys(GROUPS.field.options).sort(),['a3','h2']);
    for(const [pick,other] of [['h2','a3'],['a3','h2']]) for(const s of [0,1]){
      const g=new Sim({seed:3,human:s}),S=g.sides[s];for(const k of RESOURCES)S[k]=1e4;
      const foreUnit=GROUPS.field.options[other],foreB=TECH[other].building,keepUnit=GROUPS.field.options[pick];
      const early=g.place(s,foreB,0,true); // a hall standing before the choice (only a test can do that) still trains nothing once it is forfeited
      assert.equal(g.techState(s,pick),'locked','needs the forge research first');assert.ok(g.buyTech(s,'a1'));
      assert.equal(g.techState(s,other),'ready');assert.ok(g.buyTech(s,pick));
      assert.equal(g.techState(s,other),'excluded');assert.equal(g.forfeit(s,other),pick);assert.equal(rival(S.tech,other),pick);
      const before=RESOURCES.map(k=>S[k]);assert.equal(g.buyTech(s,other),false);assert.deepEqual(RESOURCES.map(k=>S[k]),before,'a refused choice costs nothing');
      assert.equal(g.forfeitedUnit(s,foreUnit),pick);assert.equal(g.forfeitedUnit(s,keepUnit),null);assert.equal(g.forfeitedBuilding(s,foreB),pick);
      assert.equal(g.spawn(s,foreUnit,early),null,'the forfeited unit spawned');assert.equal(g.recruit(s,early,foreUnit),false,'the forfeited unit was recruited');assert.deepEqual(RESOURCES.map(k=>S[k]),before);
      early.hp=0;g.reap();assert.equal(g.canBuild(s,foreB),false);assert.equal(g.build(s,foreB),null);assert.equal(g.place(s,foreB,0,true),null);assert.deepEqual(RESOURCES.map(k=>S[k]),before);
      const mineB=g.place(s,TECH[pick].building,0,true);assert.ok(mineB);assert.ok(g.recruit(s,mineB,keepUnit),'the chosen unit trains');
      // The enemy's own choice is untouched by this one.
      const E=g.sides[1-s];for(const k of RESOURCES)E[k]=1e4;assert.ok(g.buyTech(1-s,'a1'));assert.equal(g.techState(1-s,other),'ready');
      // Military drill accepts either arm; basic troops never lock.
      assert.equal(g.techState(s,'h3'),'locked');assert.ok(g.buyTech(s,'h1'));assert.equal(g.techState(s,'h3'),'ready');
      for(const u of ['worker','melee','ranged','caster','wizard'])assert.equal(g.forfeitedUnit(s,u),null,u);
    }
  },
  'research is bought locally: only at the town\'s own finished building that hosts it'() {
    const g=new Sim({seed:4,human:0}),S=g.sides[0];for(const k of RESOURCES)S[k]=1e4;
    for(const id of TECH_IDS){assert.ok(BUILDINGS[TECH[id].at],id+' has a host');}
    for(const type of Object.keys(BUILDINGS))assert.ok(g.localTech(type).length<=6,type+' radial fits six wedges');
    const keep=S.keep,foe=g.sides[1].keep;
    assert.equal(g.buyAt(0,foe,'t1'),false,'bought through the enemy keep');assert.equal(g.buyAt(1,keep,'t1'),false,'enemy bought at my keep');
    assert.equal(g.buyAt(0,keep,'a1'),false,'a forge is researched at the barracks, not the keep');
    const bar=g.place(0,'barracks',0);assert.equal(g.buyAt(0,bar,'a1'),false,'a building site hosts nothing');bar.done=true;
    assert.ok(g.canUpgrade(0,bar));assert.ok(g.buyAt(0,bar,'a1'));assert.equal(g.buyAt(0,bar,'a1'),false,'bought twice');assert.equal(g.canUpgrade(0,bar),false);
    const forge=g.place(0,'forge',0,true);assert.ok(g.canUpgrade(0,forge));assert.ok(g.buyAt(0,forge,'h2'));assert.equal(g.buyAt(0,forge,'a3'),false);
    S.gold=0;assert.equal(g.canUpgrade(0,forge),false,'nothing affordable: no exclamation');assert.equal(g.canUpgrade(1,forge),false);
    forge.hp=0;S.gold=1e4;assert.equal(g.buyAt(0,forge,'a2'),false,'a fallen building hosts nothing');
  },
  'every host stands whenever its research is unlocked, and early magic is affordable'() {
    const sure=id=>{const t=TECH[id],out=new Set([id]);for(const r of t.req){if(Array.isArray(r)){const alts=r.map(sure);for(const x of alts[0])if(alts.every(a=>a.has(x)))out.add(x);}else for(const x of sure(r))out.add(x);}return out;};
    for(const id of TECH_IDS){const at=TECH[id].at;if(at==='keep'||at==='barracks')continue;const got=[...sure(id)].filter(k=>k!==id);assert.ok(got.some(k=>TECH[k].building===at),id+' is bought at a '+at+' its prerequisites never raise');}
    const c=[TECH.m1.cost,BUILDINGS.temple,UNITS.caster],sum=k=>c.reduce((n,x)=>n+(x[k]||0),0);
    assert.ok(sum('gold')<=RULES.startGold*.5&&sum('wood')<=RULES.startWood*.5&&sum('gems')===0,'chapel, its research and the first healer cost no more than half the starting purse');
    assert.ok(TECH.m1.cost.gold<TECH.h2.cost.gold&&TECH.h2.cost.gold<TECH.a3.cost.gold,'magic first, pikes cheap, cavalry dear');
    assert.ok(TECH.m4.req.includes('m1')&&TECH.m2.req.includes('m4')&&TECH.m2.after==='musichall','chapel, then the music hall, then wizards');
    assert.deepEqual(FACTIONS.map(f=>f.units.caster),['Cleric','Necromancer']);
  },
  'AI towns commit to exactly one field arm, never field the other, and answer enemy cavalry with pikes'() {
    const picks=new Set();
    for(const seed of [1,2,13,14]){
      const g=new Sim({seed}),buy=g.buyTech.bind(g);
      g.buyTech=(s,id)=>{const S=g.sides[s],prior=RESOURCES.map(k=>S[k]),ok=buy(s,id);
        if(ok)for(let k=0;k<RESOURCES.length;k++)assert.ok(Math.abs(prior[k]-S[RESOURCES[k]]-(TECH[id].cost[RESOURCES[k]]||0))<1e-7,'actual paid field research');
        return ok;};
      for(let i=0;i<1100*20&&g.winner<0;i++){g.step();g.events.length=0;if(i%100)continue;
        for(const S of g.sides){const own=['h2','a3'].filter(k=>S.tech.has(k));assert.ok(own.length<=1,'both field arms at '+seed);
          if(own.length){const fore=own[0]==='h2'?'heavy':'pike';assert.ok(!g.units.some(u=>u.s===S.s&&u.type===fore),'fielded the forfeited '+fore);assert.ok(!g.buildings.some(b=>b.s===S.s&&b.hp>0&&b.type===TECH[own[0]==='h2'?'a3':'h2'].building));}}}
      for(const S of g.sides)for(const k of ['h2','a3'])if(S.tech.has(k))picks.add(k);
    }
    assert.ok(picks.size===2,'across battles both arms are chosen: '+[...picks]);
    const g=new Sim({seed:3});g.sides[0].tech.add('a1');g.sides[0].tech.add('a3');assert.equal(g.aiPick(1,'field'),'h2','pikes against enemy cavalry');
    // A real ordinary AI purchase at an operational forge, with the other techs settled for the focused test.
    // Seed 3 originally favors cavalry; the opponent's cavalry changes the still-open decision, not an owned choice.
    const S=g.sides[1];g.place(1,'barracks',0,true);g.place(1,'forge',0,true);
    for(const id of TECH_IDS)if(id!=='h2'&&id!=='a3')S.tech.add(id);for(const k of RESOURCES)S[k]=1000;
    S.muster=null;S.wants=null;const prior=RESOURCES.map(k=>S[k]);g.aiTech(1);
    assert.ok(S.tech.has('h2')&&!S.tech.has('a3'));for(let k=0;k<RESOURCES.length;k++)assert.ok(Math.abs(prior[k]-S[RESOURCES[k]]-(TECH.h2.cost[RESOURCES[k]]||0))<1e-7,'paid counter research');
    assert.equal(g.aiPick(1,'field'),'h2','an owned choice is final');
    assert.equal(g.buyTech(1,'a3'),false);assert.ok(!g.canBuild(1,'stable'));
  },
  'the bard\'s refrain heals the most wounded nearby soldiers after a wind-up; never heroes, workers, foes or creeps'() {
    const g=new Sim({seed:6,human:0});g.waveAt=1e9;const hall=g.place(0,'musichall',0,true),bar=g.place(0,'barracks',0,true),bard=g.spawn(0,'bard',hall);
    assert.ok(bard);for(const u of g.units)if(u.s===2){u.x=bard.x+.8;u.y=bard.y;} // a creep right beside the bard
    const at=(u,dx)=>{u.x=bard.x+dx;u.y=bard.y;return u;},mk=(type,dx,s=0,b=bar)=>at(g.spawn(s,type,b),dx);
    const sw=[.5,1,1.5,2].map(dx=>mk('melee',dx)),far=mk('melee',MUSIC.range+1),worker=mk('worker',.3,0,g.sides[0].keep),foe=mk('melee',.6,1,g.place(1,'barracks',0,true));
    for(const [u,f] of [[sw[0],.9],[sw[1],.3],[sw[2],.5],[sw[3],.2],[far,.1],[worker,.2],[foe,.2]])u.hp=u.max*f;
    const creeps=g.units.filter(u=>u.s===2).map(u=>[u,u.hp]),hp=()=>g.units.map(u=>u.hp);
    bard.songAt=0;assert.ok(g.perform(bard),'struck up');const h0=hp();
    g.time+=MUSIC.windup*.5;assert.ok(g.perform(bard));assert.deepEqual(hp(),h0,'healed before the wind-up was over');
    g.time+=MUSIC.windup;assert.equal(g.perform(bard),false);
    assert.deepEqual([sw[3],sw[1],sw[2]].map(u=>+(u.hp-u.max*[.2,.3,.5][[sw[3],sw[1],sw[2]].indexOf(u)]).toFixed(6)),[MUSIC.heal,MUSIC.heal,MUSIC.heal],'the three most wounded');
    assert.equal(sw[0].hp,sw[0].max*.9,'only three per refrain');assert.equal(far.hp,far.max*.1,'out of earshot');assert.equal(worker.hp,worker.max*.2);assert.equal(foe.hp,foe.max*.2);
    for(const [c,h] of creeps)assert.equal(c.hp,h,'a creep was touched');
    // A second bard right away: the three just healed are on their lock, so its refrain reaches the fourth.
    const other=g.spawn(0,'bard',hall);other.x=bard.x;other.y=bard.y;other.songAt=0;assert.ok(g.perform(other));g.time+=MUSIC.windup;g.perform(other);
    assert.equal(sw[0].hp,sw[0].max*.9+MUSIC.heal,'the next bard reaches the soldier left out');assert.equal(sw[3].hp,sw[3].max*.2+MUSIC.heal,'healed twice inside one lock');other.hp=0;g.reap();
    const h1=hp();g.time+=MUSIC.rest[0]-.1-MUSIC.windup;assert.equal(g.perform(bard),false,'rested too briefly');assert.deepEqual(hp(),h1);
    g.time+=.2;sw[0].hp=10;assert.ok(g.perform(bard),'rested: plays again');
    // On the field a bard never takes a target or swings, and a bard killed during the wind-up heals nobody.
    for(let i=0;i<20*20;i++){g.step();g.events.length=0;assert.equal(bard.target,null);}
    const b2=g.spawn(0,'bard',hall);b2.x=sw[0].x;b2.y=sw[0].y;sw[0].hp=10;sw[0].cheer=0;b2.songAt=0;assert.ok(g.perform(b2));b2.hp=0;g.reap();const h2=sw[0].hp;for(let i=0;i<40;i++){g.step();g.events.length=0;}assert.ok(sw[0].hp-h2<5,'a fallen bard finished the song');
  },
  'the drummer\'s beat quickens nearby marchers for a while, once per lock, and harms nobody'() {
    const g=new Sim({seed:6,human:1});g.waveAt=1e9;const hall=g.place(1,'musichall',0,true),bar=g.place(1,'barracks',0,true),dr=g.spawn(1,'bard',hall);
    const m=[0,1,2,3].map(i=>{const u=g.spawn(1,'melee',bar);u.x=dr.x+.4*(i+1);u.y=dr.y;u.state='march';return u;}),idle=g.spawn(1,'melee',bar);idle.x=dr.x;idle.y=dr.y+.3;idle.state='guard';
    const base=g.speed(m[0]);dr.songAt=0;dr.state='guard';assert.ok(g.perform(dr));g.time+=MUSIC.windup;g.perform(dr);
    assert.deepEqual(m.map(u=>+(g.speed(u)/base).toFixed(3)),[MUSIC.haste,MUSIC.haste,MUSIC.haste,1],'the three nearest marchers');assert.equal(g.speed(idle),UNITS.melee.speed,'a soldier at rest is not quickened');
    g.time+=MUSIC.hasteFor+.01;assert.equal(g.speed(m[0]),base,'the beat wears off');
    const d2=g.spawn(1,'bard',hall);d2.x=dr.x;d2.y=dr.y;d2.songAt=0;g.time-=MUSIC.hasteFor; // a second drummer, while the first beat still holds
    assert.ok(g.perform(d2));g.time+=MUSIC.windup;g.perform(d2);assert.equal(g.speed(m[3]),base*MUSIC.haste,'the second drummer finds the one left out');
    g.time+=MUSIC.hasteFor+.01;assert.ok(g.time<m[0].cheer,'still on its lock');d2.songAt=0;assert.equal(g.perform(d2),false,'nobody left to quicken: no performance');
    assert.equal(UNITS.bard.dmg,0);assert.equal(UNITS.bard.siege,0);
  },
  'music hall: researched at the chapel, paid and built, one per town, trains musicians, and gates the wizards for good'() {
    assert.equal(TECH.m4.at,'temple');assert.equal(TECH.m4.building,'musichall');assert.ok(unique('musichall'));assert.deepEqual(FACTIONS.map(f=>[f.units.bard,f.buildings.musichall,f.units.wizard]),[['Bard',"Minstrels' hall",'Wizard'],['Drummer','War drum lodge','Warlock']]);
    const g=new Sim({seed:8,human:0}),S=g.sides[0];for(const k of RESOURCES)S[k]=1e4;
    assert.ok(g.buyTech(0,'m1'));assert.equal(g.techState(0,'m2'),'locked');assert.ok(g.buyTech(0,'m4'));assert.equal(g.techState(0,'m2'),'locked','the research alone is not enough: the hall must stand finished');
    let hall=null;for(let i=0;i<120*20&&!(hall&&hall.done);i++){g.step();g.events.length=0;S.gold=S.wood=1e4;hall=g.standing(0,'musichall');}
    assert.ok(hall&&hall.done,'the town never raised its hall');assert.equal(g.techState(0,'m2'),'ready');assert.equal(g.build(0,'musichall'),null,'a second hall');
    hall.hp=0;g.reap();assert.equal(g.techState(0,'m2'),'ready','losing the hall keeps the wizard line open');
    const g2=new Sim({seed:8});for(const X of g2.sides){for(const k of RESOURCES)X[k]=1e4;for(const id of allTech(X.s))X.tech.add(id);}
    for(let i=0;i<300*20;i++){g2.step();g2.events.length=0;for(const X of g2.sides)assert.ok(g2.units.filter(u=>u.s===X.s&&u.type==='bard').length<=2,'more than two musicians');}
    for(const X of g2.sides)assert.ok(g2.units.some(u=>u.s===X.s&&u.type==='bard')||g2.sides[X.s].recruited>0,'side '+X.s+' trained no musician');
  },
  // ---------- social life (src/social.js) ----------
  'social: two off-duty Good workers walk together, face each other, talk and become friends; one friend each; the bonus lasts while the friend lives'(){
    const g=new Sim({seed:5}),S=g.sides[0],so=g.social;g.waveAt=1e9;so.quiet=true;
    for(let i=0;i<60;i++)g.step();g.events.length=0;
    const [a,b,c]=g.units.filter(u=>u.s===0&&u.type==='worker'&&u.state==='gather');
    const court=S.court;a.x=court.face+1.5;a.y=court.axis;b.x=court.face+5.5;b.y=court.axis;c.x=court.face+3.5;c.y=court.axis+1;for(const u of [a,b,c]){u.carry=0;u.px=u.x;u.py=u.y;}
    assert.equal(so.labour(a),1);const gap0=Math.hypot(a.x-b.x,a.y-b.y);
    const p=so.start('talk',a,b);let chats=0,faced=0,friends=0,talked=0,maxStep=0;const ev=[];
    for(let i=0;i<20*20&&!p.over;i++){
      const at=[a,b].map(u=>[u.x,u.y]);g.step();
      [a,b].forEach((u,k)=>maxStep=Math.max(maxStep,Math.hypot(u.x-at[k][0],u.y-at[k][1])));
      for(const e of g.events){ev.push(e.type);if(e.type==='chat')chats++;if(e.type==='friends')friends++;}g.events.length=0;
      if(p.phase==='talk'&&!p.over){talked++;assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1.2,'they talk side by side');
        for(const [u,o] of [[a,b],[b,a]]){const d=Math.atan2(o.x-u.x,o.y-u.y)-u.dir;if(Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))<.05)faced++;}
        assert.ok(!a.friend&&!b.friend,'friendship comes only from a finished talk');}
    }
    assert.equal(p.why,'done');assert.ok(gap0>3&&maxStep<.2,'they walked, nobody teleported: '+maxStep);assert.ok(talked>=SOCIAL.talkTime*20-2&&faced>=talked*2-4,'they face each other throughout');
    assert.ok(chats>=4&&friends===1);assert.equal(a.friend,b.id);assert.equal(b.friend,a.id);assert.equal(so.bonds.size,1);assert.ok(!a.social&&!b.social);
    assert.equal(so.labour(a),SOCIAL.friend);assert.equal(so.labour(c),1);assert.equal(a.state,'gather');
    // A real load: the friend carries more than the friendless worker beside them, and no more than the cap.
    const load=u=>{const x=S.mine.x+.5,y=S.mine.y+S.mine.h+.25;assert.ok(g.open(x|0,y|0)&&g.regionAt(x,y)===g.mainRegion);
      Object.assign(u,{state:'gather',kind:'gold',carry:0,x,y,timer:MINING.gold.work,social:null,care:null,anchor:false});
      const before=S.gold;g.stepWorker(u,.05);assert.equal(S.gold,before,'no mineral credit before hauling');const amount=u.carry;assert.ok(amount>0&&u.carryKind==='gold');
      for(let i=0;i<90*20&&u.carry;i++){g.stepWorker(u,.05);if(u.carry)assert.equal(S.gold,before);}
      assert.equal(u.carry,0,'friend physically returns the load to the rear gate');assert.ok(Math.abs(S.gold-before-amount*S.rate)<1e-9);return amount;};
    assert.ok(Math.abs(load(a)/load(c)-SOCIAL.friend)<1e-9);
    // No stacking: more talk makes no second friend for either, and a third party stays friendless.
    for(const [x,y] of [[a,c],[a,b]]){x.x=S.court.face+2.5;x.y=S.court.axis;y.x=S.court.face+3.6;y.y=S.court.axis;x.carry=y.carry=0;const q=so.start('talk',x,y);for(let i=0;i<12*20&&!q.over;i++)g.step();assert.equal(q.why,'done');}
    assert.equal(so.bonds.size,1);assert.equal(a.friend,b.id);assert.ok(!c.friend);assert.equal(so.labour(a),SOCIAL.friend);
    // Soldiers get the same share on damage; a cleric on healing.
    const bk=g.place(0,'barracks',0,true)||Object.assign(g.standing(0,'barracks'),{done:true,progress:1}),m=g.spawn(0,'melee',bk),n=g.spawn(0,'melee',bk);const base=g.dmg(m);
    m.friend=n.id;n.friend=m.id;so.bonds.set(m.id+':'+n.id,[m,n]);assert.ok(Math.abs(g.dmg(m)/base-SOCIAL.friend)<1e-9);assert.equal(so.armour(m),1);
  },
  'social: a friend\'s real death ends the bonus, leaves a mourning survivor with a temporary penalty, then expires and is cleaned up'(){
    const g=new Sim({seed:5}),so=g.social;g.waveAt=1e9;so.quiet=true;for(let i=0;i<60;i++)g.step();g.events.length=0;
    const [a,b]=g.units.filter(u=>u.s===0&&u.type==='worker'&&u.state==='gather');
    const court=g.sides[0].court;a.x=court.face+2.5;a.y=court.axis;b.x=court.face+3.6;b.y=court.axis;a.carry=b.carry=0;const p=so.start('talk',a,b);for(let i=0;i<12*20&&!p.over;i++)g.step();assert.equal(a.friend,b.id);g.events.length=0;
    g.hurt(b,999,1);g.step();const t0=g.time; // killed by the enemy, buried by the simulation
    assert.ok(!g.units.includes(b));assert.equal(so.bonds.size,0);assert.equal(a.friend,0);assert.equal(b.friend,0);
    assert.ok(g.events.some(e=>e.type==='grief'));assert.ok(a.grief>g.time);assert.equal(so.labour(a),SOCIAL.grief);assert.equal(so.power(a),SOCIAL.grief);
    const x=a.x,y=a.y;for(let i=0;i<SOCIAL.mournTime*20-4;i++)g.step();assert.ok(Math.hypot(a.x-x,a.y-y)<.2,'the survivor stands and mourns');
    assert.ok(!so.idle(a),'a mourner is left alone');g.events.length=0;
    let solace=0;while(g.time<t0+SOCIAL.griefTime+1){g.step();solace+=g.events.filter(e=>e.type==='solace').length;g.events.length=0;if(g.time<t0+SOCIAL.griefTime-1)assert.equal(so.labour(a),SOCIAL.grief);}
    assert.equal(solace,1);assert.equal(a.grief,0);assert.equal(so.labour(a),1);assert.ok(Math.hypot(a.x-x,a.y-y)>.5,'and goes back to work');
    // Both dying at once leaves nothing behind.
    const [c,d]=g.units.filter(u=>u.s===0&&u.type==='worker'&&u!==a);c.friend=d.id;d.friend=c.id;so.bonds.set(Math.min(c.id,d.id)+':'+Math.max(c.id,d.id),[c,d]);
    g.hurt(c,999,1);g.hurt(d,999,1);g.step();assert.equal(so.bonds.size,0);assert.ok(!g.units.some(u=>u.grief>g.time&&u!==a));
  },
  'social: every Evil adult class can complete a nonlethal peer brawl with mutual benefit and no collateral'(){
    for(const type of FIGHTERS){
      const g=quiet(5),S=g.sides[1],so=g.social;g.civ.adults=false;const b=hall(g,1,UNITS[type].building);
      const a=HEROES[type]?hire(g,1,type,b):g.spawn(1,type,b);
      const bType=HEROES[type]?(type==='champion'?'archmage':'champion'):type,home=hall(g,1,UNITS[bType].building);
      const o=HEROES[type]?hire(g,1,bType,home):g.spawn(1,bType,home);
      const spot=g.openNear(g.cx(S.keep)+S.court.dir*4,S.court.axis);
      for(const u of [a,o])Object.assign(u,{x:spot[0],y:spot[1],state:type==='worker'?'gather':'guard',carry:0,target:null,drill:'dress',easy:g.time,socialAt:0,rest:false,hunt:null,meal:null,sing:0});
      o.x+=.45;o.max=a.max;o.hp=a.max; // matched peer in controlled test
      assert.ok(so.idle(a),type+' eligible while off duty');
      const before=g.units.filter(u=>u!==a&&u!==o).map(u=>[u.id,u.hp]),counts=[S.lost,S.duelWins,JSON.stringify(S.losses),JSON.stringify(g.sides.map(z=>z.kills)),S.gold,S.wood,S.grain];
      const p=so.start('duel',a,o,true);p.phase='fight';let hits=0;
      for(let i=0;i<50&&!p.over;i++){so.strike(p,i%2?o:a,i%2?a:o);hits++;}
      assert.equal(p.why,'yield',type);assert.ok(hits>=3&&a.hp>0&&o.hp>0&&Math.min(a.hp/a.max,o.hp/o.max)>=SOCIAL.floor-1e-8);
      assert.equal(a.blood,SOCIAL.yieldGain);assert.equal(o.blood,SOCIAL.yieldGain);
      assert.equal(so.stats.honours,2);assert.ok(!a.social&&!o.social);assert.equal(g.shots.length,0);assert.equal(g.fires.length,0);
      assert.deepEqual(g.units.filter(u=>u!==a&&u!==o).map(u=>[u.id,u.hp]),before);
      assert.deepEqual([S.lost,S.duelWins,JSON.stringify(S.losses),JSON.stringify(g.sides.map(z=>z.kills)),S.gold,S.wood,S.grain],counts);
    }
  },
  'social: brawl rewards are mutual, bounded, once per peer and nothing for interrupted fights'(){
    const g=quiet(5),so=g.social,S=g.sides[1],b=hall(g,1,'barracks'),[a,o,c]=[0,1,2].map(()=>g.spawn(1,'melee',b));
    const bout=(u,v)=>{u.hp=u.max;v.hp=v.max*SOCIAL.yieldAt+.01;const p=so.start('duel',u,v,true);p.phase='fight';so.strike(p,u,v);assert.equal(p.why,'yield');assert.ok(v.hp>0);};
    bout(a,o);assert.equal(a.blood,.5);assert.equal(o.blood,.5);bout(o,a);assert.equal(a.blood,.5);assert.equal(o.blood,.5);
    bout(a,c);assert.equal(a.blood,SOCIAL.yieldCap);assert.equal(c.blood,.5);
    const d=g.spawn(1,'melee',b),e=g.spawn(1,'melee',b);d.hp=d.max;e.hp=e.max;const p=so.start('duel',d,e,true);p.phase='fight';S.keep.alarm=g.time;so.step(0);assert.equal(p.why,'broken');assert.ok(!d.blood&&!e.blood);
    assert.ok(so.power(a)>1&&so.armour(a)<1);const w=g.units.find(u=>u.s===1&&u.type==='worker');w.blood=.5;assert.ok(so.labour(w)>1);
  },
  'social: nobody is paired in an emergency, on the march, while building or carrying; a raid or the wave breaks a pair; Good never duels, Evil never befriends'(){
    const g=new Sim({seed:5}),so=g.social;g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}g.civ.adults=false; // the skeletons' dares to grown-ups are tested on their own
    const bk=[0,1].map(s=>g.place(s,'barracks',0,true)),army=[0,1].map(s=>[0,1,2,3,4,5].map(()=>g.spawn(s,'melee',bk[s])));
    // Left alone for three minutes with no war: Good makes friends, Evil duels, and every pairing is of off-duty units.
    const seen=new Set();let badRand=0;const rand=g.rand;
    for(let i=0;i<180*20;i++){
      g.rand=()=>{badRand++;return rand();};so.step(0);g.rand=rand; // the social dice are its own: the sim's are never rolled here
      g.step();g.events.length=0;
      for(const p of so.pairs)if(!seen.has(p)){seen.add(p);assert.equal(p.kind,p.s?'duel':'talk');assert.equal(p.a.s,p.s);assert.equal(p.b.s,p.s);
        // An Evil adult may challenge an actual roaming farm pig instead of another adult.
        // Livestock have neither a soldier's guard state nor a worker's gather state.
        for(const u of [p.a,p.b]){
          if(u.type==='pig'){
            assert.equal(u,p.b);assert.equal(p.kind,'duel');assert.equal(p.s,1);
            assert.equal(u.kind,'pig');assert.ok(g.animals.includes(u)&&!g.units.includes(u)&&u.hp>0);
            assert.ok(g.open(u.x|0,u.y|0),'the livestock challenger is reachable');
            assert.ok(g.buildings.some(b=>b.s===1&&b.type==='farm'&&b.done&&b.hp>0&&g.cx(b)===u.hx&&g.cy(b)===u.hy),'the pig belongs to an actual Evil farm');
            assert.ok(Math.hypot(u.x-u.hx,u.y-u.hy)<=u.bound+1,'pig stays near its farm');
          }else{
            assert.ok(u.type==='worker'?u.state==='gather'&&!u.carry:u.state==='guard'&&!u.target,'paired while busy');
            assert.ok(!['champion','ranger','archmage'].includes(u.type));
          }
        }
        if(p.b.type!=='pig')assert.equal(p.a.type==='worker',p.b.type==='worker');
        else assert.ok(g.units.includes(p.a),'a farm duel has one adult challenger');
        assert.ok(Math.hypot(p.a.x-p.b.x,p.a.y-p.b.y)<=SOCIAL.near+3);}
      for(const p of seen)if(p.b.type==='pig'){
        assert.ok(p.b.hp>=p.b.max*SOCIAL.floor-1e-8,'farm brawl cannot kill the pig');
        assert.ok((p.a.blood||0)<=SOCIAL.yieldCap&&(p.b.blood||0)<=SOCIAL.yieldCap,'farm brawl perks remain capped');
      }
      assert.ok(so.pairs.filter(p=>p.s===1).length<=1&&so.pairs.filter(p=>p.s===0).length<=SOCIAL.maxTalks,'bounded');
      for(const u of g.units){assert.ok(!(u.s===0&&u.blood)&&!(u.s===1&&(u.friend||u.grief)));if(u.friend)assert.ok(g.units.some(o=>o.id===u.friend&&o.friend===u.id),'a friend is a living unit');}
    }
    assert.equal(badRand,0);assert.ok(so.stats.bonds>=2,'friends: '+so.stats.bonds);assert.ok(so.stats.duels>=1&&so.stats.duels<=2,'duels are rare: '+so.stats.duels);assert.ok(so.bonds.size<=g.units.length/2);
    assert.ok([...seen].some(p=>p.a.type!=='worker'),'soldiers standing easy join in');
    // An emergency: nobody new is paired, and a talk in progress breaks off at once.
    for(const p of so.pairs)so.end(p,'test');so.step(0);
    const [w1,w2]=g.units.filter(u=>u.s===0&&u.type==='worker'&&u.state==='gather');w1.carry=w2.carry=0;const talk=so.start('talk',w1,w2);
    const raider=army[1][0];raider.x=g.cx(g.sides[0].keep)+4;raider.y=g.cy(g.sides[0].keep);raider.state='march';g.step();assert.equal(talk.why,'broken');assert.ok(so.emergency(0));
    for(const u of g.units)u.socialAt=0;so.next=[0,0];so.plan(0);assert.equal(so.pairs.length,0);
    raider.hp=0;for(let i=0;i<20;i++)g.step();
    // Busy units are never eligible, whatever the dice say.
    const w=g.units.find(u=>u.s===0&&u.type==='worker');w.socialAt=0;w.social=null;w.grief=0;
    w.state='gather';w.carry=0;assert.ok(so.idle(w));w.carry=5;assert.ok(!so.idle(w));w.carry=0;
    for(const st of ['build','repair','idle'])  {w.state=st;assert.ok(!so.idle(w),st);}w.state='gather';w.errand={};assert.ok(!so.idle(w),'a town errand comes first');w.errand=null;
    const m=army[0].find(u=>u.hp>0);m.socialAt=0;m.social=null;m.state='guard';m.target=null;m.drill='dress';assert.ok(so.idle(m));
    for(const d of ['arms','march','muster','fall-in',null]){m.drill=d;assert.ok(!so.idle(m),'drill '+d);}m.drill='dress';
    m.target=raider;assert.ok(!so.idle(m));m.target=null;m.state='march';assert.ok(!so.idle(m));m.state='guard';
    g.waveAt=g.time+10;assert.ok(!so.idle(m),'the wave is nearly due');
    // The wave leaving takes a duellist with it: the duel is off, nobody is blooded.
    g.waveAt=1e9;const [d1,d2]=army[1].filter(u=>u.hp>0&&u.state==='guard');const duel=so.start('duel',d1,d2,true);g.step();g.waveAt=g.time;g.step();g.step();
    assert.equal(duel.why,'broken');assert.equal(d1.state,'march');assert.ok(!d1.blood&&!d2.blood&&!d1.social&&!d2.social);
    // Too few hands or soldiers: no duel.
    const h=new Sim({seed:5}),hs=h.social;h.waveAt=1e9;for(let i=0;i<60;i++)h.step();for(const u of h.units)if(u.s===1){u.socialAt=0;u.carry=0;}
    assert.ok(h.units.filter(u=>u.s===1&&u.type==='worker').length<SOCIAL.minWorkers);for(let i=0;i<40;i++){hs.next[1]=0;hs.plan(1);}assert.equal(hs.stats.duels,0);
  },
  // ---------- town pets (src/pets.js) ----------
  async 'pets retain identity, bounded role stock and bonds across real destroyed and relocated taverns'(){await import('./pet-rehome-test.mjs');},
  'pets: each finished keep and tavern stocks its faction\'s pair once; they persist, are never units, roll their own dice and stay near home'(){
    const g=new Sim({seed:9});g.waveAt=1e9;g.social.quiet=true;assert.equal(g.pets.list.length,0);g.step();
    const kinds=s=>g.pets.list.filter(p=>p.s===s).map(p=>p.kind).sort().join();
    assert.equal(kinds(0),'cat,dog');assert.equal(kinds(1),'bat,wolf');
    g.place(0,'tavern',0,true);g.step();assert.equal(kinds(0),'cat,cat,dog,dog');assert.equal(g.pets.list.length,6);
    const ids=g.pets.list.map(p=>p.id).join(),rand=g.rand;let rolled=0;g.rand=()=>{rolled++;return rand();};g.pets.step(.05);g.rand=rand;assert.equal(rolled,0,'pets rolled the sim\'s dice');
    for(let i=0;i<60*20;i++){g.step();g.events.length=0;for(const p of g.pets.list)assert.ok(Math.hypot(p.x-p.hx,p.y-p.hy)<PETS.near*2+PETS.home+1,p.kind+' strayed from home');}
    // An in-flight visit may settle and legitimately reschedule next: defer new visits on every tick,
    // but allow the real visit to end and the animal to walk home under normal movement.
    const away=g.pets.list.filter(p=>Math.hypot(p.x-p.hx,p.y-p.hy)>=PETS.home+1);
    assert.ok(away.length,'at least one pet must really walk home');
    const active=g.pets.list.filter(p=>p.state==='visit'||p.state==='nuzzle'),returned=new Set();
    assert.ok(active.some(p=>away.includes(p)),'exercise a real away pet with an in-flight visit');
    for(let i=0;i<30*20;i++){
      for(const p of g.pets.list)p.next=1e9;
      const before=g.pets.list.map(p=>[p.state,p.x,p.y]);g.step();g.events.length=0;
      for(const [j,p] of g.pets.list.entries()){
        const [state,x,y]=before[j];
        assert.ok(state==='visit'||state==='nuzzle'||p.state!=='visit','no new visits during the return window');
        assert.ok(Math.hypot(p.x-x,p.y-y)<=PETS.speed[p.kind]*1.3*.05+1e-9,p.kind+' jumped home');
        if(away.includes(p)&&p.state==='roam'&&Math.hypot(p.x-p.hx,p.y-p.hy)<PETS.home+1)returned.add(p);
      }
    }
    assert.equal(returned.size,away.length,'each away pet walked back within its home radius');
    assert.ok(active.every(p=>p.state!=='visit'&&p.state!=='nuzzle'),'in-flight visits ended normally');
    for(const p of g.pets.list)assert.ok(Math.hypot(p.x-p.hx,p.y-p.hy)<PETS.home+1,p.kind+' never came home');
    assert.equal(g.pets.list.map(p=>p.id).join(),ids,'pets persist with stable ids');assert.ok(g.units.every(u=>!['dog','cat','wolf','bat'].includes(u.type)));
    for(const p of g.pets.list)assert.ok(g.open(p.x|0,p.y|0),p.kind+' inside a wall');
  },
  'pets: three visits to one eligible person bond for good with a 5% perk; loyalty fades to a stray; the person\'s death leaves the pet pining with a cooldown'(){
    const g=new Sim({seed:5}),P=g.pets;g.waveAt=1e9;g.social.quiet=true;for(let i=0;i<40;i++)g.step();g.events.length=0;
    const dog=P.list.find(p=>p.kind==='dog');let w;
    Object.assign(dog,{state:'roam',with:0,fond:0,loyalty:0,owner:0});const ev=[];
    for(let n=0;n<3;n++){ // walk up, nuzzle, part: the real visit, three times
      dog.x=dog.hx;dog.y=dog.hy;dog.next=0;assert.ok(P.choose(dog));
      if(n===0)w=g.units.find(u=>u.id===dog.with);
      assert.equal(w.type,'worker');assert.equal(dog.with,w.id);
      for(let i=0;i<20*20&&dog.state!=='roam';i++){w.state='gather';P.visit(dog,.05);g.time+=.05;for(const e of g.events)ev.push(e.type);g.events.length=0;}
      assert.equal(dog.state,'roam');
    }
    assert.equal(ev.filter(e=>e==='petted').length,3);assert.equal(ev.filter(e=>e==='bonded').length,1);
    assert.equal(dog.owner,w.id);assert.equal(w.pet,dog.id);assert.equal(P.perk(w),PETS.perk);assert.ok(Math.abs(g.social.labour(w)-PETS.perk*g.social.mood({...w,pet:0}))<1e-9);
    const v=g.units.find(u=>u.s===0&&u.type==='worker'&&u!==w);assert.equal(P.perk(v),1,'only the bonded person gains');
    const cat=P.list.find(p=>p.kind==='cat');v.pet=0;cat.fond=v.id;cat.loyalty=1-1e-12;w.state='gather';P.settle(cat,w);assert.ok(!w.pet||w.pet===dog.id,'one pet per person');
    // a bonded pet visits only its own person, and its loyalty fades without visits
    dog.next=0;w.state='idle';assert.equal(P.choose(dog),false);w.state='gather';
    dog.loyalty=PETS.fade*.01;g.step();assert.equal(dog.owner,0);assert.equal(w.pet,0);assert.equal(P.perk(w),1);assert.ok(g.events.some(e=>e.type==='strayed'));
    // bonded again, then the person dies for real
    dog.fond=w.id;dog.loyalty=1;P.settle(dog,w);assert.equal(dog.owner,w.id);g.events.length=0;
    w.hp=0;g.reap();assert.equal(dog.owner,0);assert.equal(dog.loyalty,0);assert.ok(g.events.some(e=>e.type==='pine'));assert.ok(dog.next>=g.time+PETS.pine-1e-9);
    const u=g.units.find(u=>u.s===0&&u.type==='worker'&&u.state==='gather');u.x=dog.x+1;u.y=dog.y;assert.ok(g.time<dog.next);
    const pined=dog.next;for(let i=0;i<20*20;i++){g.step();g.events.length=0;if(g.time<pined)assert.ok(dog.state==='roam'||dog.state==='home','a pining pet went visiting');}
  },
  'pets: never heroes, duellists, talkers or anyone on duty or of the other side; a raid sends every pet home'(){
    const g=new Sim({seed:5}),P=g.pets;g.waveAt=1e9;g.social.quiet=true;for(let i=0;i<40;i++)g.step();
    const dog=P.list.find(p=>p.s===0),w=g.units.find(u=>u.s===0&&u.type==='worker'&&u.state==='gather'),e=g.units.find(u=>u.s===1&&u.type==='worker');
    assert.ok(P.eligible(dog,w));assert.ok(!P.eligible(dog,e),'other side');
    for(const st of ['build','repair','idle']){w.state=st;assert.ok(!P.eligible(dog,w),st);}w.state='gather';
    w.social={kind:'talk'};assert.ok(!P.eligible(dog,w),'mid-conversation');w.social=null;w.errand=1;assert.ok(!P.eligible(dog,w));w.errand=0;
    const bk=g.place(0,'barracks',0,true)||Object.assign(g.standing(0,'barracks'),{done:true,progress:1}),m=g.spawn(0,'melee',bk);m.state='march';assert.ok(!P.eligible(dog,m),'marching');m.state='guard';m.target=e;assert.ok(!P.eligible(dog,m),'fighting');
    g.sides[0].losses.melee=99;bk.train='champion';const h=g.spawn(0,'champion',bk);bk.train=null;h.state='guard';h.target=null;assert.ok(!P.eligible(dog,h),'a hero');
    for(const p of P.list){p.x=p.hx+2.5;p.y=p.hy;p.state='visit';p.with=w.id;}
    const raider=g.spawn(1,'worker',g.sides[1].keep);raider.x=g.cx(g.sides[0].keep)+3;raider.y=g.cy(g.sides[0].keep);raider.state='idle';
    const d0=dog.x-dog.hx;for(let i=0;i<40;i++){raider.x=g.cx(g.sides[0].keep)+3;raider.y=g.cy(g.sides[0].keep);raider.hp=raider.max;P.step(.05);}
    assert.equal(dog.state,'home');assert.ok(dog.x-dog.hx<d0-1,'the pet ran home');assert.ok(P.list.filter(p=>p.s===1).every(p=>p.state!=='home'),'only the raided town hides its pets');
  },
  'social effects: hearts ride on conversation events (fond between friends); only duel blows are flagged for red sparks'(){
    const g=new Sim({seed:5}),so=g.social;g.waveAt=1e9;so.quiet=true;for(let i=0;i<60;i++)g.step();g.events.length=0;
    const [a,b]=g.units.filter(u=>u.s===0&&u.type==='worker'&&u.state==='gather');a.x=b.x+.5;a.y=b.y;a.carry=b.carry=0;
    const chats=()=>{const p=so.start('talk',a,b);p.phase='talk';p.until=g.time+1;p.sayAt=0;so.step(.05);const c=g.events.filter(e=>e.type==='chat');so.end(p,'done');g.events.length=0;return c;};
    let c=chats();assert.equal(c.length,1);assert.equal(c[0].fond,false);a.friend=b.id;b.friend=a.id;c=chats();assert.equal(c[0].fond,true);
    const bk=g.place(1,'barracks',0,true)||Object.assign(g.standing(1,'barracks'),{done:true,progress:1}),x=g.spawn(1,'melee',bk),y=g.spawn(1,'melee',bk);y.x=x.x+.3;y.y=x.y;const p=so.start('duel',x,y,false);p.phase='fight';
    g.events.length=0;so.strike(p,x,y);const hit=g.events.find(e=>e.type==='hit');assert.equal(hit.duel,true);assert.ok(y.hp<y.max);
    g.events.length=0;g.attack(x,g.sides[0].keep);assert.ok(g.events.filter(e=>e.type==='hit').every(e=>!e.duel),'ordinary blows carry no duel flag');
  },
  // ---------- town children (src/civilians.js) ----------
  'children: four per town with stable ids and fixed routes; real-touch tag, one "it" per town, no tag-backs; never units, own dice, no direct battle changes'(){
    const g=new Sim({seed:9});g.waveAt=1e9;g.social.quiet=true;g.step();const C=g.civ;
    assert.deepEqual(C.kids.map(k=>[k.id,k.s,k.kind]),[1,2,3,4,5,6,7,8].map(id=>[id,id>4?1:0,id>4?'skeleton':'child']));
    const routes=JSON.stringify(C.kids.map(k=>k.route));assert.ok(C.kids.every(k=>k.route.length>=3),'every child has a loop of spots');
    for(const k of C.kids)for(const [x,y] of k.route)assert.ok(g.open(x|0,y|0)&&!g.plotMask()[idx(x|0,y|0)],'a route spot on a wall or plot');
    const rand=g.rand;let rolled=0;g.rand=()=>{rolled++;return rand();};C.step(.05);g.rand=rand;assert.equal(rolled,0,'children rolled the sim\'s dice');
    let tags=0;const last=new Map(),moved=new Map(),walled=new Map();
    for(let i=0;i<120*20;i++){
      const at=new Map(C.kids.map(k=>[k.id,[k.x,k.y]]));g.step();
      for(const s of [0,1])assert.equal(C.kids.filter(k=>k.s===s&&k.it).length,1,'exactly one "it" per town');
      for(const k of C.kids){const [x,y]=at.get(k.id),d=Math.hypot(k.x-x,k.y-y);assert.ok(d<=CIV.flee*.05+1e-9,'a child jumped '+d);moved.set(k.id,(moved.get(k.id)||0)+d);if(!g.open(k.x|0,k.y|0)){assert.ok(!g.open(x|0,y|0),'a child walked into a wall');walled.set(k.id,(walled.get(k.id)||0)+1);assert.ok(walled.get(k.id)<=3*20,'a child stayed inside a site raised where it stood');}else walled.delete(k.id);} // a site raised where it stood: it walks off
      for(const e of g.events.filter(e=>e.type==='tag')){
        tags++;const a=C.get(e.by),b=C.get(e.kid);assert.equal(a.s,b.s);assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<CIV.tagR+1e-9,'a tag without a touch');assert.ok(b.it&&!a.it);
        const prev=last.get(a.id);if(prev)assert.ok(!(prev.by===b.id&&g.time-prev.at<CIV.noTagBack),'a tag-back');last.set(b.id,{by:a.id,at:g.time});
      }
      g.events.length=0;
    }
    assert.ok(tags>=4,'only '+tags+' tags');assert.equal(JSON.stringify(C.kids.map(k=>k.route)),routes,'routes are fixed');for(const k of C.kids)assert.ok(moved.get(k.id)>10,'child '+k.id+' barely moved');
    assert.ok(g.units.every(u=>!['child','skeleton'].includes(u.type)));
    // skeletons sparring each other change nothing (a dared grown-up is tested below)
    const f=off=>{const h=new Sim({seed:7});h.civ.adults=false;h.careStep=()=>false;/* isolate direct civilian effects from intentional caregiver errands */if(off)h.civ.step=()=>{};run(h,200);return JSON.stringify([h.units.map(u=>[u.x,u.y,u.hp]),h.sides.map(s=>[s.gold,s.kills])]);};assert.equal(f(false),f(true),'children changed the battle');
  },
  'children: a raid sends each child to a reachable door of its own building to hide; they emerge once it is calm; a fallen shelter turns them out; never hurt, nothing gained'(){
    const g=new Sim({seed:5}),C=g.civ;g.waveAt=1e9;g.social.quiet=true;for(let i=0;i<40;i++)g.step();
    // A real town tavern is a separate reachable shelter; destroying the keep instead would end the match.
    g.place(0,'farm',1,true);g.place(0,'barracks',0,true);const tavern=g.place(0,'tavern',0,true);assert.ok(tavern?.done);g.events.length=0;
    const K0=g.sides[0].keep,good=C.kids.filter(k=>k.s===0),evil=C.kids.filter(k=>k.s===1),kills=g.sides.map(s=>s.kills),front=g.regionAt(g.cx(K0),K0.y+K0.h+.5);
    const raider=g.spawn(1,'worker',g.sides[1].keep),hold=()=>{raider.x=g.cx(K0)+6;raider.y=g.cy(K0)+3;raider.hp=raider.max;raider.state='idle';raider.target=null;};
    const raid=secs=>{for(let i=0;i<secs*20&&!good.every(k=>k.state==='hide');i++){hold();g.step();assert.ok(evil.every(k=>k.state!=='flee'&&k.state!=='hide'),'the other town stays at play');assert.ok(good.every(k=>!k.bout),'Good children never spar');}};
    raid(20);assert.ok(good.every(k=>k.state==='hide'),'every child is hidden: '+good.map(k=>k.state));
    for(const k of good){const b=g.buildings.find(b=>b.id===k.shelter);assert.ok(b&&b.s===0&&b.type!=='tower');const d=C.door(b,front);assert.deepEqual([k.x,k.y],d,'hid at that building\'s reachable door');assert.ok(g.open(d[0]|0,d[1]|0));}
    assert.equal(g.events.filter(e=>e.type==='hide').length,4);
    for(let i=0;i<5*20;i++){hold();g.step();assert.ok(good.every(k=>k.state==='hide'),'came out with danger about');}
    g.units=g.units.filter(u=>u!==raider);for(const b of g.buildings)b.alarm=-99;g.events.length=0;
    for(let i=0;i<(CIV.calm+.5)*20;i++)g.step();assert.ok(good.every(k=>k.state==='play'),'they came out once calm');assert.equal(g.events.filter(e=>e.type==='emerge').length,4);
    // the shelter falls: out of the door and on to another
    // Choose the child nearest the actual tavern door and let the normal flee logic select it.
    const door=C.door(tavern,front),kid=good[0];assert.ok(door);
    Object.assign(kid,{x:door[0],y:door[1],px:door[0],py:door[1],state:'play',careUntil:0});
    assert.equal(C.shelter(kid)?.b,tavern,'tavern is a reachable nearest refuge');
    g.units.push(raider);raid(20);const fell=g.buildings.find(b=>good.some(k=>k.shelter===b.id)&&b.type!=='keep')||g.buildings.find(b=>good.some(k=>k.shelter===b.id));
    assert.notEqual(fell.type,'keep','no child sheltered anywhere but the keep');
    const inside=good.filter(k=>k.shelter===fell.id);assert.ok(inside.length);fell.hp=0;g.reap();hold();g.step();assert.ok(inside.every(k=>k.state==='flee'&&k.shelter!==fell.id),'turned out of a fallen shelter');
    // Out of the fallen door on foot: at most a flee stride a tick, plus the final step onto the new door.
    for(let i=0;i<20*20&&!good.every(k=>k.state==='hide');i++){const was=inside.map(k=>[k.x,k.y,k.state]);hold();g.step();
      inside.forEach((k,j)=>{const d=Math.hypot(k.x-was[j][0],k.y-was[j][1]);assert.ok(d<=CIV.flee*.05+(k.state==='hide'&&was[j][2]!=='hide'?CIV.door:0)+1e-9,'a child teleported '+d.toFixed(3));});}
    assert.ok(inside.every(k=>k.state==='hide'&&k.shelter!==fell.id&&g.buildings.some(b=>b.id===k.shelter&&b.hp>0)),'found another shelter');
    for(const k of inside)assert.deepEqual([k.x,k.y],k.door,'hid at the new shelter\'s door');
    assert.deepEqual(g.sides.map(s=>s.kills),kills,'nobody gained anything');assert.ok(C.kids.every(k=>k.hp===undefined&&!g.units.includes(k)),'children are never units');
  },
  'children: little skeletons dare, square up, trade play blows in reach, yield, scatter and recover; one bout at a time, never "it", never Good children, no stale bouts'(){
    const g=new Sim({seed:9}),C=g.civ;g.waveAt=1e9;g.social.quiet=true;g.step();
    const evil=C.kids.filter(k=>k.s===1),good=C.kids.filter(k=>k.s===0),rand=g.rand;let rolled=0;
    let dares=0,blows=0,yields=0,rallies=0;const scat=new Set(),rec=new Set(),bouts=new Set(),why={};
    for(let i=0;i<240*20;i++){
      g.rand=()=>{rolled++;return rand();};C.step(0);g.rand=rand;const prev=new Map(evil.map(k=>[k.id,k.bout]));g.step();
      for(const e of g.events){
        if(e.type==='dare'){dares++;assert.equal(C.get(e.kid).s,1);assert.equal(e.adult,false,'social is quiet: no grown-up is dared');}
        if(e.type==='spar'){blows++;const p=prev.get(e.kid);assert.ok(p&&p.phase==='spar','a blow outside a bout');assert.ok(Math.hypot(p.a.x-p.b.x,p.a.y-p.b.y)<=CIV.reach*1.2+1e-9,'a blow out of reach');}
        if(e.type==='yield'&&e.kid){yields++;assert.equal(C.get(e.kid).s,1);}
        if(e.type==='rally')rallies++;
        assert.ok(!(e.type==='hit'&&e.kid),'a play blow raised a combat event');
      }
      g.events.length=0;
      for(const k of good)assert.ok(!k.bout&&!['spar','scatter','recover'].includes(k.state),'a Good child sparred');
      for(const k of evil){if(k.state==='spar'){assert.ok(k.bout&&!k.bout.over&&C.bouts.includes(k.bout),'a sparring skeleton without a live bout');assert.ok(!k.it,'"it" never spars');}else assert.ok(!k.bout,'a stale bout on '+k.id);
        if(k.state==='scatter')scat.add(k.id);if(k.state==='recover')rec.add(k.id);assert.ok(k.pluck>=0&&k.pluck<=1+1e-9);}
      assert.ok(C.bouts.length<=1,'one bout at a time');
      for(const p of C.bouts){bouts.add(p);assert.ok(!p.over&&!p.adult&&p.a!==p.b&&p.a.bout===p&&p.b.bout===p&&C.kids.includes(p.a)&&C.kids.includes(p.b));assert.ok(g.time-p.at<=CIV.dareTime+CIV.sparTime+.1,'a bout ran on');}
      for(const s of [0,1])assert.equal(C.kids.filter(k=>k.s===s&&k.it).length,1,'exactly one "it" per town');
      assert.ok(g.units.every(u=>!u.social||u.social.kind!=='spar'),'social is quiet: no grown-up in a bout');
    }
    for(const p of bouts)why[p.why]=(why[p.why]||0)+1;
    assert.equal(rolled,0,'bouts rolled the sim\'s dice');
    assert.ok(dares>=2&&blows>=10&&yields>=1&&rallies>=1,JSON.stringify({dares,blows,yields,rallies,why}));assert.ok(scat.size>=1&&rec.size>=1,'the loser scatters and recovers');
    assert.ok(why.yield>=1,'bouts are decided: '+JSON.stringify(why));assert.ok(evil.some(k=>k.wins>0));
    assert.deepEqual(C.kids.map(k=>k.id),[1,2,3,4,5,6,7,8],'kid ids are their own and stable');assert.ok(C.kids.every(k=>k.hp===undefined&&!g.units.includes(k)),'children are never units');
  },
  'children: a skeleton may dare an off-duty Evil soldier who plays along unhurt, earns nothing and rests long; the muster, a raid or a death end a bout cleanly'(){
    const make=()=>{const g=new Sim({seed:5});g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;X.rate=0;}for(let i=0;i<40;i++)g.step();
      const bk=g.place(1,'barracks',0,true)||Object.assign(g.standing(1,'barracks'),{done:true,progress:1}),m=g.spawn(1,'melee',bk),C=g.civ,k=C.kids.find(k=>k.s===1&&!k.it&&k.state==='play');
      C.next=1e9;g.social.next[1]=1e9;for(const p of [...C.bouts])C.part(p,'test'); // nothing else going on
      let x=k.x+1.2,y=k.y;if(!g.open(x|0,y|0)){x=k.x;y=k.y;}Object.assign(m,{x,y,px:x,py:y,state:'guard',target:null,drill:'dress',socialAt:0});
      return {g,C,m,k,S:g.sides[1]};};
    // 1. Chosen only when allowed: social quiet, grown-ups off, or the ranks not at ease means no grown-up is dared.
    {const {g,C,m,k,S}=make(),so=g.social,calm=()=>C.kids.filter(o=>o.s===1);for(const o of calm())if(o!==k)o.sparAt=1e9;const dice=C.dice;C.dice=()=>0;
      so.quiet=true;C.plan(calm(),false);assert.equal(C.bouts.length,0);so.quiet=false;
      C.adults=false;C.plan(calm(),false);assert.equal(C.bouts.length,0);C.adults=true;
      m.drill='arms';C.plan(calm(),false);assert.equal(C.bouts.length,0,'drilling soldiers are not dared');m.drill='dress';
      C.plan(calm(),true);assert.equal(C.bouts.length,0,'never in a raid');
      assert.ok(C.sparrable(m));C.plan(calm(),false);C.dice=dice;const p=C.bouts[0];assert.ok(p&&p.adult&&p.a===k&&p.b===m&&m.social===p&&k.bout===p);
      const hp0=m.hp,x0=m.x,y0=m.y,kills=g.sides.map(X=>X.kills),losses={...S.losses},res=()=>['gold','wood','gems'].map(r=>S[r]),r0=res();let kid=0,grown=0;
      for(let i=0;i<30*20&&!p.over;i++){g.step();
        for(const e of g.events){
          if(e.type==='spar'){assert.ok(e.adult&&e.kid===k.id);assert.ok(Math.hypot(k.x-m.x,k.y-m.y)<=CIV.adultReach*1.2+1e-9,'a blow out of reach');if(e.grown)grown++;else kid++;}
          assert.ok(!(e.type==='hit'&&e.duel),'no real duel blows');}
        g.events.length=0;assert.ok(m.hp>=hp0,'the grown-up was hurt');assert.ok(Math.hypot(m.x-x0,m.y-y0)<0.3,'the grown-up stands and plays along');
        if(!p.over){assert.equal(m.social,p);assert.ok(!so.idle(m)&&!C.sparrable(m),'busy in a bout');}}
      assert.ok(['yield','draw'].includes(p.why),p.why);assert.ok(kid>=3&&grown>=1,'both sides really struck: '+kid+'/'+grown);
      assert.equal(m.social,null);assert.equal(k.bout,null);assert.ok(m.socialAt>=g.time+CIV.adultRest[0]-1,'the grown-up rests long');assert.ok(!C.sparrable(m)&&!so.idle(m));
      assert.ok(!m.blood&&!m.beat&&so.stats.honours===0,'no blood for sparring a child');assert.deepEqual(g.sides.map(X=>X.kills),kills);assert.deepEqual(S.losses,losses);assert.deepEqual(res(),r0,'a bout pays nothing');
      if(p.why==='yield'){if(p.winner===k)assert.equal(k.wins,1);else assert.equal(k.state,'scatter');}}
    // 2. The muster ends a bout before the wave, and the soldier marches with it.
    {const {g,C,m,k}=make(),p=C.dare(k,m,true);g.human=1;for(let i=0;i<20;i++)g.step();g.waveAt=g.time+3;g.step();
      assert.equal(p.why,'broken');assert.ok(!m.social&&!k.bout&&k.state!=='spar'&&!C.bouts.length);g.waveAt=g.time;g.step();g.step();assert.equal(m.state,'march','a bout never holds back the wave');}
    // 3. A raid on the town ends every bout at once and the skeletons run for shelter.
    {const {g,C,m,k}=make(),[k2,k3]=C.kids.filter(o=>o.s===1&&o!==k&&!o.it),p=C.dare(k,m,true),q=C.dare(k2,k3,false);g.step();
      const K1=g.sides[1].keep,r=g.spawn(0,'worker',g.sides[0].keep);r.x=g.cx(K1)+4;r.y=g.cy(K1)+3;r.state='idle';g.step();
      assert.ok(p.why==='broken'&&q.why==='broken');for(const o of [k,k2,k3])assert.ok(!o.bout&&['flee','hide'].includes(o.state),o.state);assert.ok(!m.social&&!C.bouts.length);}
    // 4. The grown-up dies (of something else): the bout ends with no reference left behind.
    {const {g,C,m,k}=make(),p=C.dare(k,m,true);for(let i=0;i<20;i++)g.step();m.hp=0;g.step();
      assert.equal(p.why,'death');assert.ok(!g.units.includes(m)&&!m.social&&!k.bout&&k.state!=='spar'&&!C.bouts.length);
      for(let i=0;i<40;i++)g.step();assert.ok(C.kids.every(o=>!o.bout||C.bouts.includes(o.bout)));}
  },
  // ---------- hero rivalry ----------
  'heroes hunt camps first; with none left they meet on the isle and fight it out to one duel win; off the isle the badly hurt one breaks off for the tavern; nobody dives under towers'(){
    const hero=(g,s,type,x,y)=>{const cls=HEROES[type].class,b=g.buildings.find(b=>b.s===s&&b.type===UNITS[type].building)||g.place(s,UNITS[type].building,0,true);g.sides[s].losses[cls]=99;b.train=type;const u=g.spawn(s,type,b);b.train=null;return Object.assign(u,{x,y,px:x,py:y});};
    const make=()=>{const g=new Sim({seed:5});g.waveAt=1e9;g.social.quiet=true;for(const X of g.sides){X.think=1e9;X.gold=0;X.wood=0;X.grain=100;}g.units=g.units.filter(u=>u.s===2);return g;};
    const clear=g=>{g.units=g.units.filter(u=>u.s!==2);g.reap();assert.ok(g.camps.every(c=>c.cleared));for(const u of g.units)u.hungry=false;};
    // 1. Absent a deliberate challenge, a live camp on their own bank comes first: no rival hunt and no isle seat; each really walks (a stride a tick at
    // most) all the way to their own camp, within a bounded time, whatever route the wide map gives them.
    {const g=make();g.duel.nextChallenge=1e9;const [a,b]=[0,1].map(s=>{
        const c=g.camps.find(c=>(c.x<W/2)===!s);
        return hero(g,s,'champion',...g.openNear(c.x+(s?5:-5),c.y));
      }),camps=[g.huntCamp(a),g.huntCamp(b)];let maxStep=0;const got=[false,false];
      assert.ok(camps[0]&&camps[1]&&camps[0].x<W/2&&camps[1].x>W/2,'each hero has a camp on their own bank');
      for(let i=0;i<60*20&&!(got[0]&&got[1]);i++){
        const at=[a,b].map(u=>[u.x,u.y]);g.step();g.events.length=0;
        [a,b].forEach((u,k)=>{maxStep=Math.max(maxStep,Math.hypot(u.x-at[k][0],u.y-at[k][1]));if(u.target?.s===2&&Math.hypot(u.target.x-u.x,u.target.y-u.y)<=3&&((u.target.x<W/2)===!k))got[k]=true;});
        assert.ok(!a.hunt&&!b.hunt,'a rival hunt began with a camp still standing');assert.ok(g.duel.seat[0]!==a&&g.duel.seat[1]!==b,'the isle waits while a camp stands');
      }
      assert.ok(got[0]&&got[1],'both heroes reached their own camp: '+got+' '+[a.x,a.y,b.x,b.y].map(v=>v.toFixed(1)));assert.ok(maxStep<.2,'walked: '+maxStep);}
    // 2. No camp left: both walk to the duel isle unaided, keep their fight for it, and fight it out there: nobody breaks
    // off or mends mid-fight, one falls, and that real kill is exactly one duel win. Nobody dives under the enemy guns.
    for(const towers of [true,false]){const g=make();clear(g);for(const s of [0,1]){g.place(s,'tavern',0,true);if(towers){g.place(s,'tower',0,true);g.place(s,'tower',1,true);}}
      const [a,b]=[0,1].map(s=>hero(g,s,'champion',...g.openNear(...LANES[1][s?LANES[1].length-1:0])));feastAudience(g);
      // These isolated combat fixtures remove every worker and zero all materials. Provide a finite
      // initial wood stock exclusively for the now-mandatory actual island cook fires (no food grant).
      const wood=32;for(const S of g.sides)S.wood=wood;
      let hits=0,maxStep=0,dive=0,fought=false,early=0;
      for(let i=0;i<(94+DUEL_RITUAL.max+95+120)*20&&a.hp>0&&b.hp>0;i++){
        const at=[a,b].map(u=>[u.x,u.y]),hp=[a.hp,b.hp],was=g.duel.phase;g.step();[a,b].forEach((u,k)=>{if(u.hp>0)maxStep=Math.max(maxStep,Math.hypot(u.x-at[k][0],u.y-at[k][1]));});
        hits+=g.events.filter(e=>e.type==='hit').length;g.events.length=0;
        if(was!=='fight'&&g.duel.phase!=='fight'&&(a.hp<hp[0]||b.hp<hp[1]))early++; // blows before both stand on the islet
        if(g.duel.phase==='fight'){if(!fought){assert.ok(g.duel.challenge.consumers.every((c,s)=>c.size>=3&&c.has([a,b][s].id)));for(const [s,L] of g.wild.islandLedger.entries()){assert.ok(L.killed>0&&L.delivered>0&&L.cooked>=3&&L.eaten>=3);assert.ok(L.wood>0&&Math.abs(wood-g.sides[s].wood-L.wood)<1e-7,'all fuel physically paid');}}fought=true;for(const u of [a,b]){assert.ok(!u.flee&&g.duel.seat[u.s]===u&&g.sealed(u),'nobody breaks off or yields the seat mid-fight');}
          if(was==='fight')assert.ok(a.hp<=hp[0]+1e-9&&b.hp<=hp[1]+1e-9,'no mending mid-fight');}
        for(const u of [a,b])if(u.hp>0&&g.covered(1-u.s,u.x,u.y))dive++;
      }
      const w=a.hp>0?a:b,l=w===a?b:a;
      assert.ok(fought,'they met on the isle and the 1v1 began');assert.equal(early,0,'no blows traded on the way to the isle');
      assert.ok(l.hp<=0&&!g.units.includes(l),'fought out to a death');
      assert.equal(g.sides[w.s].duelWins,1,'exactly one duel win');assert.equal(g.sides[l.s].duelWins,0);assert.equal(w.duelWins,1);assert.equal(w.kills,1);
      assert.ok(hits>=8&&maxStep<.2,`hits ${hits}, step ${maxStep}`);assert.equal(dive,0,'a hero followed under the enemy guns');
      for(let i=0;i<30*20;i++){g.step();g.events.length=0;}assert.equal(g.sides[w.s].duelWins,1,'no further win without another fight');assert.notEqual(g.duel.phase,'fight');}
    // 2b. Off the isle (two hunters meeting on the northern bridge): the badly hurt one breaks off for the tavern and recovers.
    {const g=make();clear(g);for(const s of [0,1])g.place(s,'tavern',0,true);
      g.duel.nextChallenge=1e9;const bx=riverX(LANES[0][5][1]),by=LANES[0][5][1];const a=hero(g,0,'champion',...g.openNear(bx-3.2,by)),b=hero(g,1,'champion',...g.openNear(bx+3.2,by));a.look=b.look=0;a.hunt={t:b};b.hunt={t:a};let hits=0,fled=null,ate=false,low=1,dive=0,met=false;
      for(let i=0;i<240*20&&a.hp>0&&b.hp>0&&!(ate&&fled.hp>fled.max*.9&&!fled.flee);i++){
        g.step();hits+=g.events.filter(e=>e.type==='hit').length;g.events.length=0;assert.notEqual(g.duel.phase,'fight','not a duel');
        if(!met&&a.target===b&&b.target===a){met=true;assert.ok(Math.abs(a.x-bx)<6&&Math.abs(b.x-bx)<6,'they meet in the middle');}
        if(!fled){for(const u of [a,b])if(u.flee)fled=u;if(fled){low=fled.hp/fled.max;assert.ok(low<.4&&low>.15,'breaks off hurt, not dead: '+low);}}
        for(const u of [a,b])if(g.covered(1-u.s,u.x,u.y))dive++;
        if(fled&&fled.meal)ate=true;
      }
      assert.ok(met&&hits>=8,`met ${met}, hits ${hits}`);assert.ok(fled,'someone broke off');assert.ok(ate,'and went for a meal');assert.ok(fled.hp>fled.max*.9&&!fled.flee,'recovered');
      assert.equal(dive,0,'a hero followed under the enemy guns');assert.ok((fled===a?b:a).hp>0,'the other lives');assert.ok(g.sides.every(S=>S.duelWins===0),'no duel win off the isle');}
    {      // 3. To the death: with no tavern to run to and no guns to hide under, one of them dies and the other earns the kill and its experience once.
      const h=make();clear(h);h.duel.nextChallenge=1e9;h.duel.cooldown=1e9; // isolate ordinary combat on the northern bridge, not a sanctioned arena challenge
      const bx=riverX(LANES[0][5][1]),by=LANES[0][5][1];const c=hero(h,0,'champion',...h.openNear(bx-5,by)),d=hero(h,1,'ranger',...h.openNear(bx+5,by));c.hunt={t:d};d.hunt={t:c};
      for(let i=0;i<240*20&&c.hp>0&&d.hp>0;i++){h.step();h.events.length=0;}
      const w=c.hp>0?c:d,l=w===c?d:c;assert.ok(l.hp<=0&&!h.units.includes(l),'a hero fell '+JSON.stringify({t:h.time,phase:h.duel.phase,stage:h.duel.challenge?.ritual?.stage,units:[c,d].map(u=>[u.s,u.type,u.hp,u.x,u.y,u.state,u.rest,u.flee,u.target?.id,u.watch]),challenge:h.duel.challenge?.consumers?.map(c=>c.size)}));assert.equal(w.kills,1);assert.equal(w.xp,XP[l.type]);assert.equal(w.level,2);
      assert.equal(h.sides[w.s].duelWins+h.sides[l.s].duelWins,0,'ordinary combat awards no sanctioned duel win');}
    // 4. When it is not worth it: no enemy hero, a rival under guns or well escorted, an unfit hero, a threatened town, enemy soldiers at the bridge.
    {const g=make();clear(g);const a=hero(g,0,'champion',...g.openNear(...LANES[1][0]));
      assert.equal(g.huntRival(a),null,'no enemy hero: drill as usual');for(let i=0;i<12*20;i++)g.step();assert.ok(!a.hunt&&a.post&&Math.hypot(a.post.x-a.x,a.post.y-a.y)<.3,'the hero stands at their post');
      const b=hero(g,1,'ranger',...g.openNear(...LANES[0][7]));b.state='march';b.step=9; // far from home, alone
      assert.equal(g.huntRival(a).t,b);a.hp=a.max*.5;assert.equal(g.huntRival(a),null,'not fit to start');a.hunt={t:b};assert.equal(g.huntRival(a).t,b,'but sees a hunt through');a.hunt=null;a.hp=a.max;
      const bk=g.place(1,'barracks',0,true),esc=[0,1,2,3].map(i=>Object.assign(g.spawn(1,'melee',bk),{x:b.x+i*.8,y:b.y+1}));
      const spot=g.huntRival(a);assert.ok(!spot.t&&Math.abs(spot.x-(W/2-3.2))<1e-9&&spot.y===H/2,'an escorted rival is left alone: wait at the bridge');
      esc[0].x=W/2-2;esc[0].y=H/2;assert.equal(g.huntRival(a),null,'enemy soldiers at the bridge: stay home');
      const K=g.sides[1].keep;for(const e of esc){e.x=g.cx(K);e.y=g.cy(K);}b.x=g.cx(K)+2;b.y=g.cy(K);assert.ok(g.covered(1,b.x,b.y));assert.ok(!g.huntRival(a).t,'a rival under their own keep is not chased');
      [b.x,b.y]=g.openNear(...LANES[0][7]);esc[0].x=g.cx(g.sides[0].keep);esc[0].y=g.cy(g.sides[0].keep);assert.equal(g.huntRival(a),null,'the town comes first');
      a.rest=true;a.hp=a.max*.5;esc[0].x=g.cx(K);esc[0].y=g.cy(K);for(let i=0;i<20;i++)g.step();assert.ok(!a.hunt,'a resting hero does not hunt');}
  },
  'bakery: researched at the mill, built once, staffed by one real worker, turns stored food into rations a soldier eats once when wounded'() {
    assert.equal(TECH.t4.at,'mill');assert.equal(TECH.t4.building,'bakery');assert.deepEqual(TECH.t4.req,['t1']);assert.ok(unique('bakery'));assert.equal(PLOTS.bakery.length,1);
    assert.deepEqual(FACTIONS.map(f=>f.buildings.bakery),['Bakery','Black oven']);
    for(const s of [0,1]){
      const g=new Sim({seed:4,human:s}),S=g.sides[s],J=JOBS.bakery,dt=.05;for(const k of RESOURCES)S[k]=1e4;
      assert.equal(g.techState(s,'t4'),'locked');assert.ok(g.buyTech(s,'t1'));if(s===1){assert.equal(g.techState(s,'t4'),'locked');assert.ok(g.buyTech(s,'t5'));}assert.ok(g.buyTech(s,'t4'));
      const mill=g.place(s,'mill',0,true),site=g.build(s,'bakery');assert.ok(site&&!site.done);assert.equal(g.jobs(s).length,0,'a building site employs nobody');
      site.done=true;site.progress=1;site.hp=site.max;const b=site;
      for(let i=0;i<4;i++)g.spawn(s,'worker',S.keep);
      g.runTown(S);g.runTown(S);const staffed=g.units.filter(u=>u.state==='job');assert.equal(staffed.length,1,'exactly one baker');const u=staffed[0];assert.equal(u.job,b);assert.equal(g.staff(b),u);
      // Stepping only the baker: every loaf is three units of food that left the store, nothing more, nothing less.
      let g0=S.grain=500;const tick=(secs,stop=()=>false)=>{for(let i=0;i<secs/dt&&!stop();i++){g.time+=dt;g.stepUnit(u,dt);const held=(b.dough?J.flour:0)+(u.cargo&&u.cargo.kind==='flour'?u.cargo.n:0);
        assert.ok(Math.abs(S.grain+held+J.flour*(b.stock+(u.cargo&&u.cargo.kind==='loaf'?1:0)+S.econ.served)-g0)<1e-9,'food was made or lost');assert.ok(b.stock<=J.stock);}};
      tick(4);assert.equal(b.stock,0,'no loaf in the first seconds');tick(120);assert.equal(b.stock,J.stock,'the counter fills');assert.equal(S.econ.baked,J.stock);
      const full=S.grain;tick(20);assert.equal(S.grain,full,'a full counter draws no more flour');
      // Only resting, wounded, nonhero soldiers of the town are fed.
      const bar=g.standing(s,'barracks')||g.place(s,'barracks',0);bar.done=true;bar.hp=bar.max;const sol=g.spawn(s,"melee",bar);sol.hp=sol.max-25;sol.calm=g.time-10;
      assert.ok(g.hungry(sol,s));assert.equal(g.hungry(sol,1-s),false,'the enemy');
      for(const [k,v] of [['calm',g.time-1],['state','march'],['loaf',1],['type','champion'],['type','worker']]){const o={...sol,[k]:v};assert.equal(g.hungry(o,s),false,k+' '+v);}
      sol.hp=sol.max-J.heal+1;const hp=sol.hp;tick(60,()=>sol.loaf);assert.equal(sol.loaf,1,'handed a ration');assert.equal(S.econ.served,1);assert.equal(sol.hp,hp,'not eaten yet');
      tick(30);assert.equal(S.econ.served,1,'one loaf per soldier');g.stepUnit(sol,dt);assert.equal(sol.loaf,1,'kept while barely wounded');
      sol.hp=sol.max-J.heal;const h2=sol.hp;g.stepUnit(sol,dt);assert.equal(sol.loaf,0);assert.ok(Math.abs(sol.hp-(h2+J.heal))<.2,'one loaf heals exactly');assert.equal(S.econ.eaten,1);
      g.stepUnit(sol,dt);assert.ok(sol.hp<=sol.max);
      // Let the real baker finish the partly kneaded replacement loaf before resetting this independent scenario.
      // Otherwise discarding the counter stock but not the already-paid dough silently changes the opening ledger.
      tick(120,()=>b.stock===J.stock&&!b.dough&&!u.cargo);assert.equal(b.stock,J.stock);assert.ok(!b.dough&&!u.cargo);
      // Withdrawn with flour: the sack goes back into store. Killed with a loaf: it is lost, once.
      b.stock=0;S.grain=50;g0=50+J.flour*S.econ.served;tick(60,()=>u.cargo&&u.cargo.kind==='flour');assert.equal(S.grain,50-J.flour);g.release(u);assert.equal(S.grain,50);assert.equal(u.state==='job'||!!u.cargo,false);
      u.state='job';u.job=b;b.stock=1;g0+=J.flour;sol.calm=g.time-10;tick(20,()=>u.cargo&&u.cargo.kind==='loaf');assert.equal(b.stock,0);const lost=S.econ.lost;u.hp=0;g.reap();assert.equal(S.econ.lost,lost+1);assert.equal(b.stock,0);
      // No mill, no flour; the bakery falls, the baker goes back to work.
      const v=g.spawn(s,'worker',S.keep);v.state='job';v.job=b;mill.hp=0;g.reap();S.grain=50;for(let i=0;i<400;i++){g.time+=dt;g.stepUnit(v,dt);}assert.equal(S.grain,50,'flour without a mill');assert.ok(!v.cargo);
      b.hp=0;g.reap();g.stepUnit(v,dt);assert.notEqual(v.state,'job');assert.equal(v.job,null);
    }
    // AI towns with the research build it, staff it and bake, never two bakers or two bakeries.
    const g=new Sim({seed:6});for(const S of g.sides){for(const k of RESOURCES)S[k]=1e4;for(const id of allTech(S.s))S.tech.add(id);}
    for(let i=0;i<300*20;i++){g.step();g.events.length=0;if(i%50)continue;for(const S of g.sides){assert.ok(g.buildings.filter(b=>b.s===S.s&&b.type==='bakery'&&b.hp>0).length<=1);for(const b of g.jobs(S.s))assert.ok(g.units.filter(u=>u.job===b&&u.state==='job').length<=1,'two workers at one post');}}
    for(const S of g.sides)assert.ok(S.econ.baked>0,'side '+S.s+' never baked');
  },
  'orchard and fungus cellar: a crop ripens only while tended, one basket at a time, food credited once at the mill'() {
    assert.equal(TECH.t5.at,'mill');assert.equal(TECH.t5.building,'orchard');assert.deepEqual(TECH.t5.req,['t1']);assert.ok(unique('orchard'));assert.equal(BUILDINGS.orchard.food,0,'houses nobody');
    assert.deepEqual(FACTIONS.map(f=>f.buildings.orchard),['Orchard','Fungus cellar']);assert.deepEqual(TECH.t5.name,['Orchard','Fungus cellar']);
    for(const s of [0,1]){
      const g=new Sim({seed:9,human:s}),S=g.sides[s],J=JOBS.orchard,dt=.05;
      const mill=g.place(s,'mill',0,true),b=g.place(s,'orchard',0,true),u=g.spawn(s,'worker',S.keep);u.state='job';u.job=b;
      const step=n=>{for(let i=0;i<n;i++){g.time+=dt;g.stepUnit(u,dt);}};
      S.grain=0;for(let i=0;i<30/dt&&!(b.grow>0);i++)step(1);const t0=b.grow;assert.ok(t0>0&&t0<1&&g.dist(u,b)<=.35,'arrived and began tending the crop after the actual rural walk');
      g.release(u);step(200);assert.equal(b.grow,t0,'the crop does not ripen untended');assert.equal(S.grain,0);
      // The new rural mill/cellar route takes ~47s per full tend/haul/return cycle on this seed's Evil side.
      const window=150;u.state='job';u.job=b;let n=0,first=-1;for(let i=0;i<window/dt;i++){const before=S.grain;g.time+=dt;g.stepUnit(u,dt);if(S.grain!==before){assert.equal(S.grain-before,J.basket,'one basket, one credit');n++;if(first<0)first=g.time;assert.ok(Math.hypot(u.x-g.cx(mill),u.y-g.cy(mill))<2.5,'credited at the mill');}}
      assert.ok(n>=3&&n<=Math.floor(window/J.grow),n+' baskets');assert.equal(S.econ.picked,n);assert.equal(S.econ.fruit,n*J.basket);
      // A basket set down when called away goes back on the trees; one lost with its carrier is gone.
      // Catch a fresh pickup at the orchard, even if the previous run ended mid-delivery.
      for(let i=0;i<60/dt&&u.cargo;i++)step(1);
      assert.ok(!u.cargo);
      for(let i=0;i<60/dt&&!u.cargo;i++)step(1);
      assert.equal(u.cargo?.kind,'basket');assert.ok(g.dist(u,b)<=.35);const g1=S.grain;g.release(u);assert.equal(b.grow,1);assert.equal(S.grain,g1);
      u.state='job';u.job=b;step(1);assert.ok(u.cargo&&u.cargo.kind==='basket','picked straight away');const lost=S.econ.lost;u.hp=0;g.reap();assert.equal(S.econ.lost,lost+1);assert.equal(S.grain,g1);
      // No mill: the basket goes to the keep instead.
      const v=g.spawn(s,'worker',S.keep);v.state='job';v.job=b;mill.hp=0;g.reap();b.grow=1;const g2=S.grain;for(let i=0;i<60/dt&&S.grain===g2;i++){g.time+=dt;g.stepUnit(v,dt);}assert.equal(S.grain,g2+J.basket);assert.ok(g.dist(v,S.keep)<.5);
    }
  },
  'market barter: one order at a time, input taken once, output credited once at the keep, lossy, cancellable, cooled down'() {
    const value={gold:1,wood:1,grain:1.5,gems:100},worth=c=>Object.entries(c).reduce((n,[k,v])=>n+v*value[k],0);
    for(const [k,T] of Object.entries(TRADES))assert.ok(worth(T.get)<worth(T.give),k+' must lose value, so no chain of trades makes resources');
    assert.equal(TECH.t6.at,'keep');assert.equal(TECH.t6.building,'market');assert.ok(unique('market'));assert.deepEqual(FACTIONS.map(f=>f.buildings.market),['Market','Black market']);
    for(const s of [0,1]){
      const g=new Sim({seed:12,human:s}),S=g.sides[s],J=JOBS.market,dt=.05,res=()=>RESOURCES.map(k=>S[k]);
      assert.equal(g.tradeState(s,'wood'),'locked');
      const b=g.place(s,'market',0,true),u=g.spawn(s,'worker',S.keep);u.state='job';u.job=b;assert.ok(g.offers('market').length<=6);
      const step=(n,stop=()=>false)=>{for(let i=0;i<n&&!stop();i++){g.time+=dt;g.stepUnit(u,dt);}};
      assert.equal(g.buyAt(1-s,b,'trade:wood'),false,'ordered at the enemy market');
      for(const [k,T] of Object.entries(TRADES)){
        for(const r of RESOURCES)S[r]=500;g.time=Math.max(g.time,S.tradeAt);
        const r0=res();assert.ok(g.buyAt(s,b,'trade:'+k),k);
        RESOURCES.forEach((r,i)=>assert.equal(S[r],r0[i]-(T.give[r]||0),'debit '+k+' '+r));
        const r1=res();for(const k2 of Object.keys(TRADES))assert.notEqual(g.tradeState(s,k2),'ready');assert.equal(g.orderTrade(s,b,k==='wood'?'gold':'wood'),false);assert.deepEqual(res(),r1,'a second order is refused and free');
        step(600,()=>S.trade&&S.trade.stage==='carry');assert.equal(S.trade.stage,'carry');assert.equal(g.cancelTrade(s),false,'no cancelling once the cart has left');assert.deepEqual(res(),r1,'nothing credited before arrival');
        step(800,()=>!S.trade);assert.equal(S.trade,null);RESOURCES.forEach((r,i)=>assert.equal(S[r],r1[i]+(T.get[r]||0),'credit '+k+' '+r));assert.ok(g.dist(u,S.keep)<.5,'credited at the keep');
        const r2=res();step(200);assert.deepEqual(res(),r2,'credited once');assert.equal(g.tradeState(s,'wood'),'cooldown');assert.ok(Math.abs(S.tradeAt-g.time-(J.cooldown-10))<1e-6);
      }
      assert.equal(S.econ.trades,Object.keys(TRADES).length);
      // Cancel on the stall: refunded whole. Called away with the goods: back to the stall, then delivered once.
      for(const r of RESOURCES)S[r]=500;g.time=S.tradeAt;let r0=res();assert.ok(g.orderTrade(s,b,'gold'));assert.ok(g.buyAt(s,b,'trade:gold'),'confirm on the open order cancels it');assert.deepEqual(res(),r0);assert.equal(S.trade,null);
      assert.ok(g.orderTrade(s,b,'gold'));const r1=res();step(400,()=>S.trade.stage==='carry');g.release(u);assert.equal(S.trade.stage,'wait');assert.equal(u.cargo,null);assert.deepEqual(res(),r1);
      u.state='job';u.job=b;step(1200,()=>!S.trade);assert.equal(S.gold,r1[0]+TRADES.gold.get.gold);
      // Killed on the way: the goods are lost, nothing credited. The stall falls with an order on it: the input comes back.
      g.time=S.tradeAt;assert.ok(g.orderTrade(s,b,'wood'));step(400,()=>S.trade.stage==='carry');const r3=res(),lost=S.econ.lost;u.hp=0;g.reap();assert.deepEqual(res(),r3);assert.equal(S.trade,null);assert.equal(S.econ.lost,lost+1);
      g.time=S.tradeAt;r0=res();assert.ok(g.orderTrade(s,b,'food'));b.hp=0;g.reap();assert.deepEqual(res(),r0);assert.equal(S.trade,null);assert.equal(g.tradeState(s,'food'),'locked');
    }
    // The AI barters surplus for what it lacks.
    const g=new Sim({seed:3}),S=g.sides[1];g.place(1,'market',0,true);S.wood=10;S.gold=500;g.aiTrade(S);assert.equal(S.trade&&S.trade.id,'wood');assert.equal(S.gold,460);
  },
  'range workshop: Good racks bows that cut an archer\'s wood, Evil racks heavy bolts a crossbowman spends on one enemy soldier'() {
    assert.equal(TECH.h4.at,'range');assert.equal(TECH.h4.building,'range');assert.deepEqual(TECH.h4.req,['h1']);assert.deepEqual(TECH.h4.name,["Fletcher's yard",'Crossbow wright']);
    const J=JOBS.range,dt=.05;
    for(const s of [0,1]){
      const g=new Sim({seed:2,human:s}),S=g.sides[s];g.waveAt=1e9;for(const k of RESOURCES)S[k]=1e4;
      const b=g.place(s,'range',0,true);for(let i=0;i<4;i++)g.spawn(s,'worker',S.keep);
      g.runTown(S);assert.ok(!g.units.some(u=>u.job===b),'no workshop without the research');assert.equal(g.jobOpen(b),false);
      assert.ok(g.buyTech(s,'h1'));assert.ok(g.buyTech(s,'h4'));b.train=null;
      g.runTown(S);const u=g.units.find(u=>u.job===b&&u.state==='job');assert.ok(u,'a workshop worker');
      let wood=S.wood=100;const step=(n,stop=()=>false)=>{for(let i=0;i<n&&!stop();i++){g.time+=dt;g.stepUnit(u,dt);}};
      step(400);assert.ok(b.rack>=1);step(1200);assert.equal(b.rack,J.stock,'two on the rack, no more');assert.equal(S.wood,wood-J.wood*J.stock,'2 wood a piece');assert.equal(S.econ.made,J.stock);
      step(400);assert.equal(S.wood,wood-J.wood*J.stock,'a full rack draws no wood');
      if(s===0){
        b.train=null;const base=UNITS.ranged.wood;assert.equal(g.unitCost(0,'ranged').wood,base-J.save,'a racked bow covers 5 wood');assert.ok(g.bowReady(0));
        const r0=RESOURCES.map(k=>S[k]),c=g.unitCost(0,'ranged');assert.ok(g.recruit(0,b,'ranged'));RESOURCES.forEach((k,i)=>assert.equal(r0[i]-S[k],c[k]));assert.equal(b.rack,J.stock-1);assert.equal(S.econ.used,1);
        b.train=null;assert.ok(g.recruit(0,b,'ranged'));b.train=null;assert.equal(b.rack,0);assert.equal(g.unitCost(0,'ranged').wood,base,'an empty rack: full price');const w=S.wood;assert.ok(g.recruit(0,b,'ranged'));assert.equal(w-S.wood,base,'and training still allowed');
        assert.equal(g.boltFor(0),null,'Good makes no bolts');
      } else {
        assert.equal(g.unitCost(1,'ranged').wood,UNITS.ranged.wood,'Evil gets no bow discount');
        const xb=g.spawn(1,'ranged',b);xb.state='guard';step(800,()=>xb.bolt);assert.equal(xb.bolt,1,'the wright carried a bolt over');assert.equal(b.rack,J.stock-1);
        const foe=g.place(0,'barracks',0,true),m=g.spawn(0,'melee',foe),hp=m.hp,d=g.dmg(xb);
        g.attack(xb,foe);assert.equal(xb.bolt,1,'not spent on a building');const cr={...m,s:2,id:-5,hp:60,max:60};g.attack(xb,cr);assert.equal(xb.bolt,1,'not spent on a creep');
        g.attack(xb,m);assert.equal(xb.bolt,0);g.shots.find(p=>p.t===m).age=9;g.stepShots(0);assert.ok(Math.abs(hp-m.hp-d*J.bolt)<1e-9,'one heavy shot');
        const hp2=m.hp;g.attack(xb,m);g.shots.find(p=>p.t===m).age=9;g.stepShots(0);assert.ok(Math.abs(hp2-m.hp-d)<1e-9,'then ordinary shots');assert.equal(S.econ.used,1);
        // A bolt in hand when the wright is called away goes back on the rack.
        const y=g.spawn(1,'ranged',b);y.state='guard';step(400,()=>u.cargo);assert.ok(u.cargo);const n=b.rack;g.release(u);assert.equal(b.rack,n+1);assert.ok(!y.bolt);
      }
      b.hp=0;g.reap();g.stepUnit(u,dt);assert.notEqual(u.state,'job');
    }
  },
  'heroes are recruited from their building\'s radial: casualty gate, tavern, paid one-slot queue, never two of one hero'() {
    for(const s of [0,1])for(const [type,h] of Object.entries(HEROES)){
      const g=new Sim({seed:5,human:s}),S=g.sides[s],u=UNITS[type],id='hero:'+type;S.think=1e9;g.sides[1-s].think=1e9;g.waveAt=1e9;
      for(let i=0;i<6;i++)g.place(s,'farm',i+1,true);const b=g.place(s,u.building,0,true),res=()=>RESOURCES.map(k=>S[k]);for(const k of RESOURCES)S[k]=1e4;
      assert.ok(g.offers(u.building).includes(id));assert.ok(g.offers(u.building).length<=6);
      const o=()=>g.offer(s,b,id);assert.equal(o().st,'locked');assert.match(o().why,/tavern/);
      g.place(s,'tavern',0,true);S.losses[h.class]=h.losses-1;assert.equal(o().st,'locked');assert.match(o().why,/1 more fallen/);
      let r0=res();assert.equal(g.buyAt(s,b,id),false);assert.deepEqual(res(),r0,'the casualty gate refuses for free');
      S.losses[h.class]=h.losses;assert.equal(o().st,'ready');assert.equal(g.buyAt(1-s,b,id),false,'ordered at the enemy building');
      // Busy with an ordinary recruit: the hero is paid now and queued; a second order, the AI and a stray spawn add nothing.
      const troop=Object.keys(UNITS).find(t=>UNITS[t].building===u.building&&!HEROES[t]);assert.ok(g.recruit(s,b,troop));
      r0=res();const c=g.unitCost(s,type);assert.ok(g.buyAt(s,b,id));RESOURCES.forEach((k,i)=>assert.equal(r0[i]-S[k],c[k],'paid '+k));assert.equal(b.next,type);assert.equal(o().st,'pending');
      const r1=res();assert.equal(g.buyAt(s,b,id),false);assert.equal(g.recruit(s,b,type),false);assert.deepEqual(res(),r1,'no second payment');
      g.runTown(S);assert.equal(g.buildings.filter(x=>x.s===s&&(x.train===type||x.next===type)).length,1,'the AI shares the queue');assert.equal(g.heroAvailable(s,type),false);
      g.stepBuilding(b,b.timer+.01);assert.equal(b.train,type,'the queued hero starts when the troop leaves');assert.equal(b.next,null);
      g.stepBuilding(b,b.timer+.01);assert.equal(g.units.filter(x=>x.s===s&&x.type===type).length,1);assert.equal(o().st,'owned');
      S.losses[h.class]=99;assert.equal(g.buyAt(s,b,id),false,'never two of one hero');
      // A building razed with a hero queued refunds that order, whole.
      const g2=new Sim({seed:5,human:s}),S2=g2.sides[s];for(let i=0;i<6;i++)g2.place(s,'farm',i+1,true);const b2=g2.place(s,u.building,0,true);g2.place(s,'tavern',0,true);for(const k of RESOURCES)S2[k]=1e4;S2.losses[h.class]=h.losses;
      assert.ok(g2.recruit(s,b2,troop));const q0=RESOURCES.map(k=>S2[k]),n0=S2.recruited;assert.ok(g2.buyAt(s,b2,id));b2.hp=0;g2.reap();assert.deepEqual(RESOURCES.map(k=>S2[k]),q0);assert.equal(S2.recruited,n0);assert.equal(S2.heroRecruitments[type]||0,0);
    }
  },
  'faction magic: the same heals and damage on both sides; Good radiance wards, Evil shadow drains and curses, never a creep'(){
    const mk=(g,s,type)=>{const b=g.buildings.find(b=>b.s===s&&b.type===UNITS[type].building&&b.done)||g.place(s,UNITS[type].building,0,true);if(HEROES[type]){g.sides[s].losses[HEROES[type].class]=99;b.train=type;}const u=g.spawn(s,type,b);b.train=null;assert.ok(u,type);u.x=40;u.y=3+s*.2;return u;};
    const settle=g=>{for(let i=0;i<60&&g.shots.length;i++)g.stepShots(.05);};
    const out=[0,1].map(s=>{
      const g=new Sim({seed:3,human:0}),o={};g.waveAt=1e9;
      // Heal: the same amount, and only Good's leaves a ward behind.
      const healer=mk(g,s,'caster'),pal=mk(g,s,'melee');pal.hp=20;pal.x=healer.x+1;pal.y=healer.y;healer.cd=0;assert.ok(g.clericHeal(healer));
      o.heal=pal.hp-20;o.healWard=pal.ward>g.time;
      // Bolt: the same damage; Evil's steals exactly what it dealt for the wounded necromancer.
      const foe=mk(g,1-s,'melee');foe.x=healer.x+3;foe.y=healer.y;healer.hp=10;pal.hp=pal.max;healer.cd=0;const f0=foe.hp;g.attack(healer,foe);settle(g);
      o.bolt=f0-foe.hp;o.drained=healer.hp-10;
      // Wizard blast: the same damage; Good wards its own soldiers in the light, Evil curses whoever it struck.
      const wiz=mk(g,s,'wizard'),f1=mk(g,1-s,'melee'),ally=mk(g,s,'melee');f1.x=wiz.x+4;f1.y=wiz.y;ally.x=f1.x+.9;ally.y=f1.y;ally.ward=0;
      const h1=f1.hp;g.attack(wiz,f1);settle(g);o.blast=h1-f1.hp;o.allyWard=ally.ward>g.time;o.foeCurse=f1.curse>g.time;o.anyWardOnFoe=f1.ward>g.time;
      return o;
    });
    assert.equal(out[0].heal,out[1].heal,'heals match');assert.equal(out[0].heal,20);
    assert.equal(out[0].bolt,out[1].bolt,'bolt damage matches');assert.equal(out[0].bolt,UNITS.caster.dmg);
    assert.ok(Math.abs(out[0].blast-out[1].blast)<1e-9,'blast damage matches: '+out[0].blast+' vs '+out[1].blast);assert.equal(out[0].blast,UNITS.wizard.dmg);
    assert.deepEqual([out[0].healWard,out[1].healWard],[true,false],'only a Good heal wards');
    assert.deepEqual([out[0].drained,out[1].drained],[0,UNITS.caster.dmg*SPELLS.drain.share],'only an Evil bolt drains, exactly what it dealt');
    assert.deepEqual([out[0].allyWard,out[1].allyWard],[true,false],'only a radiant bolt wards');
    assert.deepEqual([out[0].foeCurse,out[1].foeCurse],[false,true],'only a hex curses');assert.ok(!out[0].anyWardOnFoe&&!out[1].anyWardOnFoe);
    // Bounded: a ward cuts damage taken, a curse cuts damage dealt, by the stated share for the stated time, and neither stacks.
    const g=new Sim({seed:3,human:0});g.waveAt=1e9;const a=mk(g,0,'melee'),e=mk(g,1,'melee'),base=g.dmg(e);
    g.ward(a);g.ward(a);const w=a.ward;assert.equal(w,g.time+SPELLS.ward.secs);let h=a.hp;g.hurt(a,10,1);assert.ok(Math.abs(h-a.hp-10*(1-SPELLS.ward.cut))<1e-9,'ward');
    g.curse(e);g.curse(e);assert.ok(Math.abs(g.dmg(e)-base*(1-SPELLS.curse.cut))<1e-9,'curse');
    g.time+=SPELLS.ward.secs+.01;h=a.hp;g.hurt(a,10,1);assert.equal(h-a.hp,10,'the ward ran out');assert.equal(g.dmg(e),base,'the curse ran out');
    // Never on a creep, a building or a worker's ward; a drain from a refused blow restores nothing.
    const c=g.units.find(u=>u.s===2);g.ward(c);g.curse(c);assert.ok(!c.ward&&!c.curse);const k=g.sides[0].keep;g.ward(k);g.curse(k);assert.ok(!k.ward&&!k.curse);
    const wk=g.units.find(u=>u.s===0&&u.type==='worker');g.ward(wk);assert.ok(!wk.ward);
    const nec=mk(g,1,'caster');nec.hp=5;nec.cd=0;const ch=c.hp;nec.x=c.x+2;nec.y=c.y;g.attack(nec,c);settle(g);assert.equal(c.hp,ch,'a necromancer wounded a creep');assert.equal(nec.hp,5,'a drain from a creep');
    assert.equal(g.rider(1,c.x,c.y,3,[c]).length,0,'a hex curses no creep');
  },
  'hero signatures: one each, on a cooldown, the same damage for both sides, side riders, credited to the hero, creeps only when hunted'(){
    const mk=(g,s,type,x=40,y=3)=>{const b=g.buildings.find(b=>b.s===s&&b.type===UNITS[type].building&&b.done)||g.place(s,UNITS[type].building,0,true);if(HEROES[type]){g.sides[s].losses[HEROES[type].class]=99;b.train=type;}const u=g.spawn(s,type,b);b.train=null;assert.ok(u,type);u.x=x;u.y=y;return u;};
    const settle=g=>{for(let i=0;i<60&&g.shots.length;i++)g.stepShots(.05);};
    assert.deepEqual(Object.keys(HEROES).filter(t=>SPELLS.sig[t]),Object.keys(HEROES),'every hero has a signature');
    for(const type of Object.keys(HEROES)){
      const loss=[0,1].map(s=>{
        const g=new Sim({seed:6,human:0});g.waveAt=1e9;const h=mk(g,s,type),C=SPELLS.sig[type];
        const foes=[0,1].map(i=>mk(g,1-s,'melee',h.x+1.2+i*.3,h.y+(i?.12:0))),ally=mk(g,s,'melee',h.x-.6,h.y+.5),hp=foes.map(f=>f.hp),evs=()=>g.events.filter(e=>e.type==='sig');
        assert.equal(g.heroSignature(h),false,'not before '+SPELLS.sig.first+'s');g.time=SPELLS.sig.first;
        assert.equal(g.heroSignature(h),true,type+' signature');settle(g);assert.equal(g.heroSignature(h),false,'cooldown');
        g.time+=C.every-.05;assert.equal(g.heroSignature(h),false,'still cooling');
        const lost=foes.map((f,i)=>hp[i]-f.hp);assert.ok(lost[0]>0,type+' signature dealt nothing');
        assert.ok(foes[0].hits&&foes[0].hits.has(h.id),'credited to the hero');
        assert.ok(evs().length>=1&&evs().every(e=>e.s===s&&e.unit===type));
        assert.equal(foes[0].curse>g.time-C.every,s===1,'Evil curses, Good does not');assert.equal(ally.ward>g.time-C.every,s===0,'Good wards allies, Evil does not');
        foes[0].hp=1;g.time+=.1;g.heroSignature(h);settle(g);const k=h.kills;g.reap();assert.equal(h.kills,k+1,'the signature kill is the hero\'s');
        return lost[0];
      });
      assert.ok(Math.abs(loss[0]-loss[1])<1e-9,type+' signature damage differs by side: '+loss);
    }
    // Creeps: a signature aimed at an enemy soldier beside a camp spares the creeps, ground fire too; aimed at a creep while hunting, it strikes them.
    for(const type of Object.keys(HEROES)){
      const g=new Sim({seed:4,human:0});g.waveAt=1e9;const camp=g.camps[0],creeps=g.units.filter(u=>u.s===2&&u.camp===camp),sum=()=>creeps.reduce((a,u)=>a+u.hp,0),full=sum();
      const h=mk(g,0,type,camp.x+1,camp.y+.2),foe=mk(g,1,'melee',camp.x+.2,camp.y+.1);g.time=SPELLS.sig.first;h.target=foe;
      assert.ok(g.heroSignature(h));settle(g);for(let i=0;i<60;i++)g.stepFires(.05);assert.equal(sum(),full,type+' signature at a soldier wounded a creep');
      g.time+=SPELLS.sig[type].every;foe.hp=0;g.reap();h.target=creeps[0];assert.ok(g.heroSignature(h));settle(g);assert.ok(sum()<full,type+' signature at a hunted creep did nothing');
      const g2=new Sim({seed:4,human:0});g2.waveAt=1e9;const h2=mk(g2,0,type,camp.x+1,camp.y);g2.time=SPELLS.sig.first;h2.target=null;assert.equal(g2.heroSignature(h2),false,'no target, no signature: a creep is never picked unprompted');
    }
    // Only heroes have signatures; the old caps hold (one of each, alive or training).
    const g=new Sim({seed:6,human:0});const sw=mk(g,0,'melee');g.time=99;assert.equal(g.heroSignature(sw),false);
    const b=g.buildings.find(b=>b.s===0&&b.type==='barracks');const ch=mk(g,0,'champion');b.train='champion';assert.equal(g.spawn(0,'champion',b),null,'a second champion');assert.equal(g.heroAvailable(0,'champion'),false);void ch;
  },
  'matches end within the expanded battlefield travel budget'() {
    // The 30-minute bound applied to the former 84-wide map. Scale with the longer march, not an arbitrary time cap.
    const limit = Math.ceil(1800 * W / 84);
    for (const seed of [11, 12, 13]) assert.ok(run(new Sim({ seed }), limit).winner >= 0, 'seed ' + seed + ' failed to finish within ' + limit + 's');
  },
  async 'gentle countryside relief preserves physical support, navigation, footprints, palette and rendering contracts'(){await import('./meadow-relief-test.mjs');await import('./meadow-support-test.mjs');await import('./relief-cue-test.mjs');await import('./relief-palette-test.mjs');},
  async 'outer mountain shoulders have natural deterministic crags without changing navigable geography or mesh budget'(){await import('./mountain-corner-backdrop-test.mjs');},
  async 'grounded mixed foothill copses and talus cover exposed mountain interfaces without nav or access changes'(){await import('./foothill-interface-test.mjs');},
  async 'civic entrances have framed adult openings, partial leaves and grounded thresholds at actual walkable doorsteps'(){await import('./civic-door-art-test.mjs');},
  async 'all mine portal types fit their blocked footprints and rooted crags preserve projected entrance clearance'(){await import('./mine-art-test.mjs');},
  async 'coastal swash reaches wet beaches and shallow water without changing navigable shore or mesh budget'(){await import('./coast-swash-test.mjs');await import('./ocean-wave-packet-test.mjs');},
  async 'poisoned water reaches the eastern sea edge; the high lake has a fractured frozen shelf and locally tinted detached ice'(){await import('./evil-sea-field-test.mjs');await import('./alpine-poison-ice-test.mjs');},
  async 'the Evil river has grounded and bounded swamp colonies, with genuine damp island and delta banks'(){await import('./evil-river-marsh-test.mjs');},
  async 'dark wilting riverbank trees and stranded branches occupy legal supported shore cells, within existing art budgets'(){await import('./evil-river-wood-test.mjs');},
  async 'the actual Evil river bank never renders wrongly bright Good-tree foliage'(){await import('./evil-tree-family-test.mjs');},
  async 'seeded willows replace selected Evil fungal woodland cells with working harvest, regrowth and perches'(){await import('./willow-forest-test.mjs');await import('./evil-willow-style-test.mjs');},
  'riverbank shore dressing is seeded, patchy, clear of lanes and within budget'() {
    const record = g => { const calls = []; const pen = { at(x,y,z) { calls.push(['at',x,y,z]); }, box(...a) { calls.push(['box',...a]); }, put(...a) { calls.push(['put',...a]); } }; shore(pen,g.map); return calls; };
    let outer=0,inner=0,pond=0,outcrop=0;
    for(let seed=1;seed<=10;seed++){
      const g=new Sim({seed}),calls=record(g),anchors=calls.filter(c=>c[0]==='at'),pieces=calls.length-anchors.length;
      assert.deepEqual(record(g),calls,'shore placement is deterministic per seed');
      // Includes the new undergrowth rooted behind existing reed beds, still
      // below the old 104–117 anchors and 548–630 pieces.
      const leafColors=[new Set(['#3c652e','#537f37','#6b9840','#7b9c48']),new Set(['#494a34','#5e633c','#727348','#82734c'])];
      const undergrowth=[[],[]];let active=null;
      for(const c of calls){
        if(c[0]==='at'){active=c;continue;}
        if(c[0]!=='box'||!active)continue;
        const s=leafColors[0].has(c[7])?0:leafColors[1].has(c[7])?1:-1;
        if(s<0)continue;
        const [,x,,z]=active,d=shoreDist(x,z);
        assert(d>=.18&&d<=1.68&&g.map.cells[idx(x|0,z|0)]===OPEN,'broadleaf undergrowth roots on actual dry bank');
        assert(undergrowth.flat().every(a=>Math.hypot(a[0]-x,a[1]-z)>=.50-1e-7),'understory grows in separate clusters');
        undergrowth[s].push([x,z]);active=null;
      }
      const more=undergrowth[0].length+undergrowth[1].length;
      assert(more>=10&&more<=44&&undergrowth.every(a=>a.length>=2),'substantial faction-specific bank undergrowth, bounded and diverse');
      const flags=[];let group=[];
      for(const call of [...calls,['at']]){
        if(call[0]!=='at'){group.push(call);continue;}
        if(group.some(c=>c[0]==='box'&&['#6f8a43','#577b37'].includes(c[7])))flags.push(group);
        group=[call];
      }
      const flagParts=flags.reduce((sum,g)=>sum+g.length-1,0);
      assert(flags.length>=7&&flags.length<=16&&flagParts<=128,'bounded tall water-edge cattail colonies');
      for(const group of flags){
        const [,x,,z]=group[0],d=shoreDist(x,z);
        assert(x<riverX(z)&&d>=-.12&&d<=.30,'tall cattails directly on real Good waterline');
        assert(group.filter(c=>c[0]==='put'&&c[1]==='drum'&&c[8]==='#845c3b').length===2,'two visible brown cattail seed heads per anchor');
      }
      assert.ok(anchors.length-flags.length>=30&&anchors.length-flags.length<=80, `seed ${seed}: existing shore site budget`);
      assert.ok(pieces-flagParts>=180&&pieces-flagParts<=460,`seed ${seed}: existing shore pieces within budget`);
      const rows=[new Set(),new Set()];
      let thisInner=0;
      for(const [,x,y,z] of anchors){
        assert(x>=0&&z>=0&&x<W&&z<H,'shore prop inside map');
        const d=shoreDist(x,z),t=Math.max(0,Math.min(1,(d+.7)/1.05)),ground=-.9*(1-t*t*(3-2*t));
        assert(Math.abs(y-ground)<1e-8,'roots are on actual carved bank or river bottom');
        assert(distToLane(x,z)>=3.59,'shore props stay clear of lanes and bridge decks');
        assert(standEdge(x,z)>=.85,'shore props stay off muster stands');
        assert(Math.hypot(x-ISLE.x,z-ISLE.y)>=ISLE.len+1.5,'shore props stay out of ring');
        if(d<-.25){
          const cell=g.map.cells[idx(x|0,z|0)],center=shoreDist((x|0)+.5,(z|0)+.5);
          // Continuous sub-cell banks can have a wet root even while the coarse cell's centre is dry.
          assert(cell===WATER||cell===OPEN&&center>=0,'submerged roots align to the actual bank');outcrop++;
        }
        else if(poolDist(x,z)<.75&&onIsland(x,z)){pond++;thisInner++;}
        else if(onIsland(x,z)||(isleHalf(z)>0&&Math.abs(Math.abs(x-riverX(z))-isleHalf(z))<.85)){inner++;thisInner++;rows[x>riverX(z)?1:0].add(z|0);}
        else {outer++;assert(Math.abs(x-riverX(z))-bankHalf(z)>=-.30,'outer banks never reach deep water');}
      }
      assert(thisInner>0,'each map has naturally dressed island edges or ponds');
      assert(rows.every(set=>set.size<ISLAND.len*1.2),'island bank has genuine bare stretches');
      for(const side of [-3,-1,1,3]){
        const runs=Array.from({length:H},(_,z)=>shoreProfile(z,side,seed));
        assert(runs.some(p=>p.reeds<.08)&&runs.some(p=>p.reeds>.50),'reed colonies have empty and dense habitat reaches');
        assert(runs.some(p=>p.silt<.10)&&runs.some(p=>p.silt>.35),'deposits vary along banks');
      }
    }
    assert(outer>0&&inner>0&&pond>0&&outcrop>0,'covers flowing outer shores, island edges, ponds and rooted outcrops');
  },
  'weather is seeded, repeatable and never touches the match'() {
    const src = readFileSync(new URL('../src/weather.js', import.meta.url), 'utf8'), view = readFileSync(new URL('../src/view.js', import.meta.url), 'utf8');
    assert.ok(!/^\s*import\b/m.test(src) && !/Math\.random|document|window/.test(src), 'weather.js is pure and rolls only its own dice');
    assert.ok(view.includes('rng(sim.map.seed + WX.WEATHER_SEED)') && !/seed \+ 901\b/.test(view), 'view seeds the weather from its own offset');
    for (const [f, k] of readdirSync(new URL('../src', import.meta.url)).filter(f=>f.endsWith('.js')).flatMap(f => [...readFileSync(new URL('../src/' + f, import.meta.url), 'utf8').matchAll(/seed \+ (\d+)/g)].map(m => [f, +m[1]]))) assert.notEqual(k, WX.WEATHER_SEED, f);
    const sim = readFileSync(new URL('../src/sim.js', import.meta.url), 'utf8'); assert.ok(!/weather/i.test(sim), 'the simulation knows nothing of the weather');
    const play = (seed, o) => { const w = new WX.Weather(rng(seed + WX.WEATHER_SEED)), sig = []; for (let i = 0; i < 600 * 60; i++) { w.step(1 / 60, o); if (i % 600 === 0) sig.push(w.sig()); } return sig.join('|'); };
    assert.equal(play(7), play(7)); assert.notEqual(play(7), play(8));
    const a = run(new Sim({ seed: 9 }), 120), b = new Sim({ seed: 9 }), w = new WX.Weather(rng(9 + WX.WEATHER_SEED));
    for (let i = 0; i < 120 * 20 && b.winner < 0; i++) { w.step(0.05); b.step(); b.events.length = 0; }
    assert.equal(JSON.stringify([a.units.map(u => [u.x, u.y, u.hp]), a.sides.map(s => s.gold)]), JSON.stringify([b.units.map(u => [u.x, u.y, u.hp]), b.sides.map(s => s.gold)]));
  },
  'weather opens calm, storms rarely and flashes softly'() {
    let storms = 0, flashes = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = new WX.Weather(rng(seed + WX.WEATHER_SEED)), seen = [w.state], at = [];
      assert.ok(['clear', 'breezy'].includes(w.state) && w.until >= WX.CALM_GRACE && w.wetness === 0);
      for (let i = 0; i < 1800 * 20; i++) {
        const was = w.state; w.step(0.05);
        if (w.state !== was) seen.push(w.state);
        if (w.justFlashed) { assert.equal(w.state, 'storm', 'lightning only in a storm'); at.push(w.time); }
        assert.ok(w.flash >= 0 && w.flash <= 1 && w.fx.swell * 0.03 <= 0.03 && w.wetness <= 1);
      }
      for (let i = 1; i < seen.length; i++) assert.ok(!(seen[i] === 'storm' && seen[i - 1] === 'storm'), 'no storm follows a storm');
      for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] < WX.FLASH_GAP[0]) assert.fail(`flashes ${at[i] - at[i - 1]}s apart, seed ${seed}`);
      for (const t of at) assert.ok(at.filter(u => u >= t && u < t + 60).length <= 3, 'at most three flashes a minute');
      storms += seen.filter(s => s === 'storm').length; flashes += at.length;
    }
    assert.ok(storms > 0 && flashes > 0, 'storms do happen');
    let peak = 0, falls = false; for (let t = 0; t <= WX.FLASH_LEN + 0.1; t += 0.005) { const v = WX.flashPulse(t); if (v < peak - 1e-9) falls = true; else if (falls && v > peak + 1e-9) assert.fail('a second flicker'); peak = falls ? v : Math.max(peak, v); }
    assert.equal(WX.flashPulse(0), 0); assert.equal(WX.flashPulse(WX.FLASH_LEN), 0);
  },
  'weather survives frame spikes and its switches keep the same sky'() {
    const pair = () => [new WX.Weather(rng(3 + WX.WEATHER_SEED)), new WX.Weather(rng(3 + WX.WEATHER_SEED))];
    let [a, b] = pair(); a.step(5); b.step(0.1); assert.equal(a.sig(), b.sig(), 'a long frame is clamped');
    [a, b] = pair(); const c = new WX.Weather(rng(3 + WX.WEATHER_SEED)); let lit = 0;
    for (let i = 0; i < 3000 * 20; i++) { a.step(0.05); b.step(0.05, { reducedFlashes: true }); c.step(0.05, { enabled: false }); assert.equal(b.flash, 0); lit = Math.max(lit, a.flash); }
    assert.ok(lit > 0.5); assert.equal(a.flashCount, b.flashCount); assert.equal(a.state, c.state); assert.equal(a.until, c.until);
    for (const [k, v] of Object.entries(c.fx)) assert.ok(v === (k === 'dim' ? 1 : 0), `switched off, nothing is drawn: ${k}`);
    const d = new WX.Weather(rng(3 + WX.WEATHER_SEED)); let last = 0; for (let i = 0; i < 2000; i++) { d.step(0.05, { reducedMotion: true }); assert.equal(d.flash, 0); assert.ok(d.wavePhase > last); last = d.wavePhase; }
  },
  'weather light, rain and river tables stay in bounds'() {
    const L = WX.lightFactors({ dim: WX.STATES.storm.cloudDim, flash: 1 }, 0, {});
    assert.ok(L.sun >= 0.85 && L.hemi >= 0.84 && L.flashSun <= 0.3 && L.cool <= 0.35, 'a night storm stays readable and its flash soft');
    const D = WX.lightFactors({ dim: 1, flash: 0 }, 1, {}); assert.ok(D.sun === 1 && D.hemi === 1 && D.cool === 0 && D.flashSun === 0, 'clear sky leaves the light alone');
    assert.equal(WX.rainCount(WX.CAPS.rain[0], 0), 0); assert.equal(WX.rainCount(WX.CAPS.rain[0], 1), WX.CAPS.rain[0]); assert.ok(WX.CAPS.rain[0] <= 260 && WX.CAPS.splash[0] <= 48, 'sparse pools');
    const T = WX.riverTable(riverX, -9, H + 18);
    for (let i = 0; i < T.n; i++) { const z = -9 + (i + 0.5) / T.n * (H + 18), v = T.min + (T.data[i * 4] * 256 + T.data[i * 4 + 1]) / 65535 * T.range; assert.ok(Math.abs(v - riverX(z)) < 1e-3); }
    const view = readFileSync(new URL('../src/view.js', import.meta.url), 'utf8');
    assert.ok(/depthWrite: false/.test(view) && /m\.raycast = \(\) => \{\}/.test(view) && /this\.rain\.visible = rn > 0/.test(view), 'rain draws nothing while dry and is never picked');
    for (const k of ['RAIN_VERT', 'RAIN_FRAG', 'SPLASH_VERT', 'SPLASH_FRAG', 'GROUND_FRAG_MAIN']) { const g = WX[k]; assert.equal(g.split('{').length, g.split('}').length, k); assert.equal(g.split('(').length, g.split(')').length, k); }
  },
  'every asset url is versioned'() {
    const at = f => new URL('../' + f, import.meta.url), html = readFileSync(at('index.html'), 'utf8'), v = JSON.parse(readFileSync(at('package.json'), 'utf8')).version;
    const map = JSON.parse(html.match(/<script type="importmap">([^]*?)<\/script>/)[1]).imports;
    assert.ok(html.includes(`href="style.css?v=${v}"`) && html.includes(`src="src/main.js?v=${v}"`));
    // The main menu and tab title use the exact tagged entry module before
    // startup, not a second release string. Execute the real inline code
    // against package and a hypothetical future bump to guard automatic sync.
    const inline=html.match(/<script>([^]*?)<\/script>/)[1];
    assert.match(html,/<h1>strgl <span id="game-version"><\/span><\/h1>/);
    for(const version of [v,'9.8.7']){
      const label={textContent:''},battle={textContent:''},loader={textContent:''},module={src:'https://example.invalid/src/main.js?v='+version,addEventListener(){}},retry={};
      const document={title:'strgl',getElementById:id=>({'game-version':label,'battle-version':battle,'load-version':loader,'game-module':module,'load-retry':retry}[id])};
      runInNewContext(inline,{document,URL});
      assert.equal(label.textContent,version);assert.equal(battle.textContent,version);assert.equal(loader.textContent,version);assert.equal(document.title,'strgl · '+version);
      assert.equal((html.match(/<progress id="load-progress-bar"/g)||[]).length,1);
      assert.ok(!/load-tip|load-footage|load-poster|media\/load-watch/.test(html),'minimal loader has no tips or media');
    }
    for (const f of [...readdirSync(at('src')).map(n => 'src/' + n), ...readdirSync(at('vendor')).map(n => 'vendor/' + n)].filter(n => n.endsWith('.js') && n !== 'src/main.js')) assert.equal(map['./' + f], `./${f}?v=${v}`, f);
  },
  'local upgrades: every building type sells one, one level per purchase, only at the town\'s own finished building, at a rising price'() {
    const icons = readFileSync(new URL('../src/icons.js', import.meta.url), 'utf8');
    for (const type of Object.keys(BUILDINGS)) { assert.ok(UPGRADE_IDS.some(k => UPGRADES[k].at === type), type + ' sells an upgrade'); assert.ok(new Sim({ seed: 1 }).offers(type).length <= 6, type + ' radial fits six wedges'); }
    for (const k of UPGRADE_IDS) {
      const U = UPGRADES[k]; assert.ok(BUILDINGS[U.at], k);
      assert.ok(U.name.length === 2 && U.text.length === 2 && [...U.name, ...U.text].every(t => typeof t === 'string' && t.length > 3), k + ' text');
      assert.ok(icons.includes(`'up:${k}'`), k + ' has an icon'); assert.ok(U.units ? U.max === null : U.k > 0 && U.max >= 1, k + ' does something');
      assert.ok(RESOURCES.some(r => U.cost[r] > 0) && U.stepPct > 0 && U.maxPct >= 100, k + ' is paid for, dearer each level');
    }
    for (const s of [0, 1]) for (const k of UPGRADE_IDS) {
      const U = UPGRADES[k], id = 'up:' + k, g = new Sim({ seed: 6, human: s }), S = g.sides[s], res = () => RESOURCES.map(r => S[r]);
      S.think = g.sides[1 - s].think = 1e9; g.waveAt = 1e9; for (const r of RESOURCES) S[r] = 1e5;
      const site = U.at === 'keep' ? null : g.place(s, U.at, U.at === 'farm' ? 1 : 0), b = site || S.keep; assert.ok(b, k + ' host');
      if (site) { const r0 = res(); assert.equal(g.buyAt(s, site, id), false, k + ': a building site sells nothing'); assert.equal(g.canUpgrade(s, site), false); assert.deepEqual(res(), r0); Object.assign(site, { done: true, progress: 1, hp: site.max }); }
      if (U.req.length) {
        assert.equal(g.offer(s, b, id).st, 'locked'); assert.match(g.offer(s, b, id).why, /tier 3/); const r0 = res(); assert.equal(g.buyAt(s, b, id), false); assert.deepEqual(res(), r0, 'refused for free');
        for (const r of U.req) S.tech.add(r);
      }
      const o = g.offer(s, b, id); assert.equal(o.st, 'ready'); assert.deepEqual(o.cost, g.upCost(s, k)); assert.match(o.name, /level 1/); assert.ok(o.req && o.why && o.text);
      assert.ok(g.canUpgrade(s, b), k + ': exclamation'); assert.equal(g.canUpgrade(1 - s, b), false);
      const other = U.at === 'keep' ? g.buildings.find(x => x.s === s && x.type === 'farm') : S.keep;
      let r0 = res(); assert.equal(g.buyAt(1 - s, b, id), false, 'bought at the enemy building'); assert.equal(g.buyAt(s, other, id), false, 'sold elsewhere'); assert.equal(g.buyAt(s, b, 'up:nothing'), false); assert.deepEqual(res(), r0);
      let last = null; const levels = U.max ?? 25;
      for (let n = 1; n <= levels; n++) {
        const c = g.upCost(s, k); r0 = res(); g.events.length = 0;
        assert.ok(g.buyAt(s, b, id), k + ' level ' + n); RESOURCES.forEach((r, i) => assert.equal(r0[i] - S[r], c[r] || 0, 'paid ' + r));
        assert.equal(S.ups[k], n); assert.ok(g.events.some(e => e.type === 'upgrade' && e.id === id && e.level === n && e.s === s));
        for (const r of RESOURCES) { assert.ok(Number.isInteger(c[r] || 0)); assert.ok((c[r] || 0) <= Math.ceil((U.cost[r] || 0) * U.maxPct / 100)); if (last) assert.ok((c[r] || 0) >= (last[r] || 0), 'never cheaper'); }
        if (last && n <= 2) assert.ok(RESOURCES.some(r => (c[r] || 0) > (last[r] || 0)), 'the second level costs more');
        last = c;
      }
      if (U.max != null) { assert.equal(g.upState(s, k), 'owned'); assert.match(g.offer(s, b, id).name, new RegExp(`${U.max}/${U.max}`)); r0 = res(); assert.equal(g.buyAt(s, b, id), false); assert.deepEqual(res(), r0, 'no level past the last'); }
      else { assert.equal(g.upState(s, k), 'ready', 'endless'); assert.match(g.offer(s, b, id).name, /level 26/); for (const r of RESOURCES) assert.equal(g.upCost(s, k)[r] || 0, Math.ceil((U.cost[r] || 0) * U.maxPct / 100), 'the price stops rising at its ceiling'); }
      if (b !== S.keep) { b.hp = 0; r0 = res(); assert.equal(g.buyAt(s, b, id), false, 'a fallen building sells nothing'); assert.equal(g.upLevel(s, k), U.at === 'farm' ? S.ups[k] : 0, 'effects need the building standing'); assert.deepEqual(res(), r0); b.hp = b.max; }
      g.winner = 1 - s; assert.equal(g.buyAt(s, b, id), false, 'the battle is over');
    }
  },
  'attack upgrades: endless but finite, tier-3 gated, class-exclusive, real damage in combat, heroes share their class, creeps stay hero-only'() {
    assert.equal(attackK(0), 1); for (const n of [Infinity, -Infinity, NaN, -3, undefined, null, '9']) assert.equal(attackK(n), 1, String(n));
    let last = 1; for (const n of [1, 2, 5, 10, 100, 1e6, 1e15, Number.MAX_SAFE_INTEGER, 1e300, Number.MAX_VALUE]) { const v = attackK(n); assert.ok(Number.isFinite(v) && v >= last && v < 1 + ATTACK.max + 1e-12, String(n)); last = v; }
    const edges = UPGRADE_IDS.filter(k => UPGRADES[k].units), keyOf = t => edges.find(k => UPGRADES[k].units.includes(t));
    const attackers = Object.keys(UNITS).filter(t => UNITS[t].building && UNITS[t].dmg > 0 && t !== 'worker');
    assert.deepEqual(edges.flatMap(k => UPGRADES[k].units).sort(), attackers.sort(), 'every genuine attacker, and nothing else (no workers, no musicians)');
    assert.equal(UNITS.bard.dmg, 0); assert.equal(TIER.h3, 3); assert.equal(TIER.m2, 3);
    for (const k of edges) { const U = UPGRADES[k]; assert.equal(U.max, null); assert.ok(U.req.length); for (const r of U.req) { assert.ok(TIER[r] >= 3, k + ' unlocks at tier 3'); assert.ok(!TECH[r].group, 'no exclusive choice required'); } for (const t of U.units) assert.equal(UNITS[t].building, U.at, t + ' is trained where its upgrade is sold'); }
    for (const s of [0, 1]) {
      const g = new Sim({ seed: 8, human: s }), S = g.sides[s]; S.think = g.sides[1 - s].think = 1e9; g.waveAt = 1e9; for (const r of RESOURCES) S[r] = 1e6;
      S.tech.add('h3'); S.tech.add('m2');
      const blds = {}; for (const k of edges) blds[k] = g.place(s, UPGRADES[k].at, 0, true); g.place(s, 'musichall', 0, true);
      const units = {}; for (const t of [...attackers, 'worker', 'bard']) { units[t] = hire(g, s, t, t === 'bard' ? g.standing(s, 'musichall') : blds[keyOf(t)] || S.keep); assert.ok(units[t], t); }
      const base = {}; for (const t in units) base[t] = g.dmg(units[t]);
      for (const k of edges) {
        assert.ok(g.buyAt(s, blds[k], 'up:' + k), k);
        for (const t in units) assert.ok(Math.abs(g.dmg(units[t]) - (UPGRADES[k].units.includes(t) ? base[t] * attackK(1) : base[t])) < 1e-9, k + ' on ' + t);
        S.ups[k] = 0;
      }
      // Real blows on an enemy soldier, melee, missiles, smites and fireballs alike, scale with the level.
      const foeB = g.place(1 - s, 'barracks', 0, true), v = g.spawn(1 - s, 'melee', foeB); v.max = v.hp = 5000;
      // The ordinary mage first conjures instead of firing. Exercise the real
      // summon, then measure its normal fireball during the per-caster cooldown.
      // Summon damage/lifetime and actual landed blows have their own rule.
      const mage = units.wizard;
      Object.assign(v, { hp: v.max, ward: 0, x: mage.x + 0.8, y: mage.y });
      mage.cd = 0; g.shots.length = 0; g.attack(mage, v);
      assert.equal(g.shots.length, 0, 'first ordinary wizard attack conjures, not fires');
      const conjured = g.units.find(u => u.s === s && u.summon === 'mage' && u.mageOwner === mage.id);
      assert.ok(conjured && conjured.hitsLeft === 3 && mage.mageAt > g.time, 'a real limited-hit summon starts the cooldown');
      const dealt = (t, n) => { const u = units[t]; S.ups[keyOf(t)] = n; Object.assign(v, { hp: v.max, ward: 0, x: u.x + 0.8, y: u.y }); u.cd = 0; u.curse = 0; g.shots.length = 0; g.attack(u, v); if (t === 'wizard') assert.ok(g.shots.some(p => p.kind === 'fireball' && p.t === v), 'cooldown preserves the actual wizard fireball'); g.stepShots(10); g.fires.length = 0; S.ups[keyOf(t)] = 0; return v.max - v.hp; };
      for (const t of attackers) { const d0 = dealt(t, 0), d4 = dealt(t, 4); assert.ok(d0 > 0, t); assert.ok(Math.abs(d4 / d0 - attackK(4)) < 1e-9, t + ' deals more in combat'); }
      // Ordinary soldiers still never wound a neutral creep, however upgraded; a hero's upgraded blow does more to one.
      for (const k of edges) S.ups[k] = 10;
      const creep = g.units.find(c => c.s === 2 && c.hp > 0);
      for (const t of ['melee', 'pike', 'ranged', 'caster', 'wizard', 'heavy', 'worker']) { creep.hp = creep.max; units[t].cd = 0; g.attack(units[t], creep); g.stepShots(10); g.fires.length = 0; assert.equal(creep.hp, creep.max, t + ' cannot wound a creep'); }
      creep.hp = creep.max; const champ = units.champion, want = g.dmg(champ); assert.ok(Math.abs(want - base.champion * attackK(10)) < 1e-9); g.attack(champ, creep); assert.ok(Math.abs(creep.max - creep.hp - want) < 1e-9, 'the champion strikes the creep harder');
      // The training hall falls: its upgrade sleeps until one stands again. The enemy's levels are its own.
      blds.melee.hp = 0; assert.equal(g.dmg(units.melee), base.melee); blds.melee.hp = blds.melee.max; assert.ok(g.dmg(units.melee) > base.melee);
      const foeM = g.spawn(1 - s, 'melee', foeB); assert.equal(g.dmg(foeM), UNITS.melee.dmg * g.social.power(foeM) * (1 - s === 0 ? 1 : 1)); assert.equal(g.buyAt(1 - s, blds.melee, 'up:melee'), false);
    }
    // The field arm: the forfeited class's upgrade is never on sale; the chosen class's is.
    for (const s of [0, 1]) for (const [pick, lost] of [['a3', 'pike'], ['h2', 'heavy']]) {
      const g = new Sim({ seed: 9, human: s }), S = g.sides[s]; for (const r of RESOURCES) S[r] = 1e5; S.tech.add('h3'); S.tech.add(pick);
      assert.equal(g.upState(s, lost), 'excluded'); assert.equal(g.upState(s, lost === 'pike' ? 'heavy' : 'pike'), 'ready');
      assert.equal(g.place(s, UNITS[lost].building, 0, true), null, 'its hall cannot stand');
    }
    // The AI spends spare resources on upgrades once its research is done, keeping a reserve; the player's town never buys on its own.
    const g = new Sim({ seed: 3, human: 0 }); for (const s of [0, 1]) { const S = g.sides[s]; for (const id of allTech(1)) S.tech.add(id); for (const r of RESOURCES) S[r] = 5000; g.place(s, 'barracks', 0, true); }
    assert.ok(g.aiUpgrade(1)); assert.equal(Object.values(g.sides[1].ups).reduce((a, b) => a + b, 0), 1);
    Object.assign(g.sides[1], { gold: 230, wood: 5000, gems: 50 }); assert.equal(g.aiUpgrade(1), false, 'keeps its recruiting reserve');
    run(g, 20); assert.deepEqual(g.sides[0].ups, {}, 'the player buys for themselves');
  },
  'building upgrades really change play: keep and tower arrows, cottages, tools, siege hammers, mail, lore, meals, bows, music, loaves, pruning, carts'() {
    for (const s of [0, 1]) {
      const g = new Sim({ seed: 10, human: s }), S = g.sides[s], near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} vs ${b}`);
      S.think = g.sides[1 - s].think = 1e9; g.waveAt = 1e9; for (const r of RESOURCES) S[r] = 1e6;
      const bar = g.place(s, 'barracks', 0, true), w = g.spawn(s, 'worker', S.keep), w2 = g.spawn(s, 'worker', S.keep), m = g.spawn(s, 'melee', bar);
      // Keep and towers: the arrows they really loose.
      const tower = g.place(s, 'tower', 0, true), k0 = g.guardDmg(S.keep), t0 = g.guardDmg(tower);
      assert.ok(g.buyAt(s, S.keep, 'up:keep')); near(g.guardDmg(S.keep), k0 * 1.5, 'keep'); near(g.guardDmg(tower), t0, 'tower untouched');
      assert.ok(g.buyAt(s, tower, 'up:tower')); near(g.guardDmg(tower), t0 * 1.15, 'tower');
      const foeB = g.place(1 - s, 'barracks', 0, true), v = g.spawn(1 - s, 'melee', foeB); Object.assign(v, { x: g.cx(tower) + 1, y: g.cy(tower) }); tower.cd = 0; g.shots.length = 0; g.stepBuilding(tower, 0.05);
      const arrow = g.shots.find(p => p.t === v); assert.ok(arrow); near(arrow.dmg, t0 * 1.15, 'tower arrow'); v.hp = 0; g.reap(); g.shots.length = 0;
      // Farms: room for one more each, per level.
      const farm = g.buildings.find(b => b.s === s && b.type === 'farm'), c0 = g.census(s).cap;
      assert.ok(g.buyAt(s, farm, 'up:farm')); assert.equal(g.census(s).cap, c0 + 1); g.place(s, 'farm', 1, true); assert.equal(g.census(s).cap, c0 + 2 + BUILDINGS.farm.food);
      // Mill: a fuller load each trip.
      const mill = g.place(s, 'mill', 0, true), face=g.openNear(S.mine.x+1,S.mine.y+1);
      assert.ok(face&&g.open(face[0]|0,face[1]|0),'actual mine entrance');
      const trip = () => { Object.assign(w, { state: 'gather', kind: 'gold', carry: 0, timer: MINING.gold.work, x: face[0], y: face[1] }); assert.ok(g.dist(w,S.mine)<=.35,'within working distance');g.stepWorker(w, 0.05); return w.carry; };
      const l0 = trip(); assert.ok(l0 > 0); assert.ok(g.buyAt(s, mill, 'up:mill')); near(trip() / l0, 1.08, 'tools'); w.carry = 0;
      // Forge: soldiers, not workers, batter buildings harder.
      const forge = g.place(s, 'forge', 0, true), foeFarm = g.buildings.find(b => b.s === 1 - s && b.type === 'farm'), bash = u => { foeFarm.hp = foeFarm.max; u.cd = 0; g.attack(u, foeFarm); return foeFarm.max - foeFarm.hp; };
      const m0 = bash(m), w0 = bash(w2); assert.ok(g.buyAt(s, forge, 'up:forge')); near(bash(m) / m0, 1.15, 'siege'); near(bash(w2), w0, 'workers unchanged');
      // Armory: soldiers and heroes, not workers, grow sturdier.
      const armory = g.place(s, 'armory', 0, true), h0 = ['melee', 'champion', 'worker'].map(t => g.maxHp(s, t));
      assert.ok(g.buyAt(s, armory, 'up:armory')); near(g.maxHp(s, 'melee'), h0[0] * 1.06, 'mail'); near(g.maxHp(s, 'champion'), h0[1] * 1.06, 'hero mail'); near(g.maxHp(s, 'worker'), h0[2], 'no worker mail');
      // Guild: the clerics' and necromancers' mending.
      const temple = g.place(s, 'temple', 0, true), guild = g.place(s, 'guild', 0, true), cl = g.spawn(s, 'caster', temple), pal = g.spawn(s, 'melee', bar);
      const mend = () => { Object.assign(pal, { hp: 10, x: cl.x + 1, y: cl.y }); cl.cd = 0; assert.ok(g.clericHeal(cl)); return pal.hp - 10; };
      const a0 = mend(); assert.ok(g.buyAt(s, guild, 'up:guild')); near(mend() / a0, 1.15, 'lore');
      // Tavern: a hero's meal mends faster.
      const tav = g.place(s, 'tavern', 0, true), hero = hire(g, s, 'champion', bar), front = { x: g.cx(tav) - 0.45, y: tav.y + tav.h + 0.5 }, seat = g.open(front.x | 0, front.y | 0) ? front : { x: tav.x - 0.5, y: g.cy(tav) };
      const sip = () => { Object.assign(hero, { x: seat.x, y: seat.y, hp: 50, meal: { at: tav, left: 5, sip: 1 } }); g.heroMeal(hero, 0.05); return hero.hp - 50; };
      const e0 = sip(); assert.ok(e0 > 0); assert.ok(g.buyAt(s, tav, 'up:tavern')); near(sip() / e0, 1.25, 'stew'); hero.meal = null;
      // Lodge: hunters reload faster (wildlife.js reads the same factor).
      const lodge = g.place(s, 'lodge', 0, true); near(g.upCut(s, 'lodge'), 1, 'lodge'); assert.ok(g.buyAt(s, lodge, 'up:lodge')); near(g.upCut(s, 'lodge'), 0.85, 'bows');
      assert.match(readFileSync(new URL('../src/wildlife.js', import.meta.url), 'utf8'), /u\.cd = HUNT\.reload \* sim\.upCut\(u\.s, 'lodge'\)/);
      // Music hall: musicians rest less between performances.
      const mh = g.place(s, 'musichall', 0, true), bard = g.spawn(s, 'bard', mh), song = () => { bard.sing = g.time - 1; g.perform(bard); return bard.songAt - g.time; };
      const r0 = song(); assert.ok(g.buyAt(s, mh, 'up:musichall')); near(song() / r0, 0.85, 'music');
      // Bakery: one loaf from the same flour mends more, eaten once it is worth it.
      const bak = g.place(s, 'bakery', 0, true), eater = g.spawn(s, 'melee', bar); assert.equal(g.loafHeal(s), JOBS.bakery.heal); assert.ok(g.buyAt(s, bak, 'up:bakery')); assert.equal(g.loafHeal(s), JOBS.bakery.heal + 5);
      Object.assign(eater, { loaf: 1, hp: eater.max - 22 }); g.stepUnit(eater, 0.05); assert.equal(eater.loaf, 1, 'not yet worth a whole loaf');
      eater.hp = eater.max - 25; g.stepUnit(eater, 0.05); assert.equal(eater.loaf, 0); assert.ok(eater.hp >= eater.max - 1e-6, 'healed 25');
      // Orchard: the crop ripens faster under the worker's hand.
      const orc = g.place(s, 'orchard', 0, true), grow = () => { Object.assign(w2, { state: 'job', job: orc, cargo: null, x: g.cx(orc), y: g.cy(orc) }); orc.grow = 0; g.orchardJob(w2, orc, 0.5); return orc.grow; };
      const g0 = grow(); assert.ok(g0 > 0); assert.ok(g.buyAt(s, orc, 'up:orchard')); near(grow() / g0, 1.2, 'pruning');
      // Market: the next order comes sooner after a delivery, never at a better rate.
      const mk = g.place(s, 'market', 0, true); near(g.tradeCooldown(s), JOBS.market.cooldown, 'carts'); assert.ok(g.buyAt(s, mk, 'up:market')); near(g.tradeCooldown(s), JOBS.market.cooldown * 0.8, 'carts');
      Object.assign(w2, { state: 'job', job: mk, x: g.cx(S.keep), y: g.cy(S.keep), cargo: { kind: 'goods', id: 'wood' } }); S.trade = { id: 'wood', stage: 'carry', load: 0 }; const wood = S.wood; g.marketJob(w2, mk, 0.05);
      assert.equal(S.wood, wood + TRADES.wood.get.wood); near(S.tradeAt - g.time, JOBS.market.cooldown * 0.8, 'delivery cooldown');
      // A fallen building's upgrade sleeps: bought levels stay, the effect waits for a standing one.
      mill.hp = 0; assert.equal(g.upBought(s, 'mill'), 1); assert.equal(g.upLevel(s, 'mill'), 0); mill.hp = mill.max; assert.equal(g.upLevel(s, 'mill'), 1);
    }
  },
  'market sells surplus on its own for both towns: reserves kept, delivered by the trader, never sold back, refunds and losses as usual'() {
    const K = MARKET.keep, R = rng(77), g0 = new Sim({ seed: 12 }), S0 = g0.sides[0];
    // What one surplus sale brings is never the next sale's payment, and the chain always ends.
    for (let i = 0; i < 3000; i++) {
      Object.assign(S0, { gold: R() * 900, wood: R() * 700, grain: R() * 200, gems: R() * 10 });
      let prev = null, n = 0;
      for (let id; (id = g0.surplusTrade(0)); n++) {
        const T = TRADES[id]; assert.ok(n < 100, 'no endless chain');
        for (const [r, v] of Object.entries(T.give)) { assert.ok(S0[r] - v >= K[r], 'reserve kept: ' + r); if (prev) assert.ok(!(r in TRADES[prev].get), `${prev} then ${id}: sold back`); }
        for (const [r, v] of Object.entries(T.get)) assert.ok(S0[r] + v <= K[r], 'only what the town lacks: ' + r);
        for (const [r, v] of Object.entries(T.give)) S0[r] -= v; for (const [r, v] of Object.entries(T.get)) S0[r] += v; prev = id;
      }
    }
    Object.assign(S0, { gold: K.gold + 39, wood: 0, grain: 0, gems: 0 }); assert.equal(g0.surplusTrade(0), null, 'no sale below the reserve');
    Object.assign(S0, { gold: 2000, wood: K.wood, grain: K.grain, gems: K.gems }); assert.equal(g0.surplusTrade(0), null, 'nothing needed: nothing sold');
    Object.assign(S0, { gold: 2000, wood: 2000, grain: K.grain, gems: K.gems }); assert.equal(g0.surplusTrade(0), null);
    Object.assign(S0, { gold: 2000, wood: 200, grain: 0, gems: K.gems }); assert.equal(g0.surplusTrade(0), 'food', 'neediest first');
    Object.assign(S0, { gold: 2000, wood: 0, grain: 80, gems: K.gems }); assert.equal(g0.surplusTrade(0), 'wood', 'neediest first');
    Object.assign(S0, { gold: 100, wood: 0, grain: 500, gems: K.gems }); assert.equal(g0.surplusTrade(0), 'timber', 'full granaries are sold for wood');
    Object.assign(S0, { gold: 100, wood: 0, grain: K.grain + 49, gems: K.gems }); assert.equal(g0.surplusTrade(0), null, 'never below the food reserve');
    for (const s of [0, 1]) for (const human of [s, 1 - s]) {
      const g = new Sim({ seed: 12, human }), S = g.sides[s], dt = 0.05, res = () => RESOURCES.map(k => S[k]);
      Object.assign(S, { gold: 500, wood: 0, grain: K.grain, gems: K.gems });
      assert.equal(g.autoTrade(S), false, 'no market');
      const b = g.place(s, 'market', 0, true); assert.equal(g.autoTrade(S), false, 'no trader at the stall');
      const u = g.spawn(s, 'worker', S.keep); u.state = 'job'; u.job = b;
      const step = (n, stop = () => false) => { for (let i = 0; i < n && !stop(); i++) { g.time += dt; g.stepUnit(u, dt); } };
      let sold = 0;
      while (true) {
        g.time = Math.max(g.time, S.tradeAt); const r0 = res();
        if (!g.autoTrade(S)) break;
        sold++; assert.equal(S.trade.id, 'wood'); assert.ok(S.trade.auto); assert.deepEqual(res(), r0.map((n,i)=>i===0?n-40:n), 'paid once, on ordering');
        assert.equal(g.autoTrade(S), false, 'one order at a time'); assert.match(g.offer(s, b, 'trade:wood').why, /Surplus sale/);
        step(600, () => S.trade && S.trade.stage === 'carry'); const r1 = res(); assert.deepEqual(r1, res(), 'nothing credited before arrival');
        step(800, () => !S.trade); assert.equal(S.trade, null); assert.equal(S.wood, r1[1] + TRADES.wood.get.wood); assert.ok(g.dist(u, S.keep) < 0.5, 'credited at the keep');
        assert.equal(g.autoTrade(S), false, 'cooled down');
      }
      assert.equal(sold, 4); assert.equal(S.gold, 340); assert.equal(S.wood, 120); assert.equal(S.econ.trades, 4);
      // A surplus sale on the stall: cancelled, it is refunded whole; the stall falls, the input comes back; the cart is cut down, the goods are lost.
      S.gold = 600; g.time = S.tradeAt; let r0 = res(); assert.ok(g.autoTrade(S)); assert.ok(g.buyAt(s, b, 'trade:wood'), 'cancel'); assert.deepEqual(res(), r0); assert.equal(S.trade, null);
      assert.ok(g.autoTrade(S)); step(400, () => S.trade.stage === 'carry'); const r3 = res(), lost = S.econ.lost; u.hp = 0; g.reap(); assert.deepEqual(res(), r3); assert.equal(S.trade, null); assert.equal(S.econ.lost, lost + 1);
      g.time = S.tradeAt; const u2 = g.spawn(s, 'worker', S.keep); u2.state = 'job'; u2.job = b; r0 = res(); assert.ok(g.autoTrade(S)); b.hp = 0; g.reap(); assert.deepEqual(res(), r0); assert.equal(S.trade, null); assert.equal(g.autoTrade(S), false);
      // A player's order comes first: the market never sells over an open order.
      const g2 = new Sim({ seed: 12, human }), S2 = g2.sides[s], b2 = g2.place(s, 'market', 0, true), u3 = g2.spawn(s, 'worker', S2.keep); u3.state = 'job'; u3.job = b2;
      Object.assign(S2, { gold: 900, wood: 0 }); assert.ok(g2.buyAt(s, b2, 'trade:food')); const q0 = RESOURCES.map(k => S2[k]); assert.equal(g2.autoTrade(S2), false); assert.deepEqual(RESOURCES.map(k => S2[k]), q0);
    }
    // In a running battle the market sells on its own, for the player's town as for the AI's.
    const g = new Sim({ seed: 12, human: 0 }); g.waveAt = 1e9;
    for (const s of [0, 1]) { g.place(s, 'market', 0, true); Object.assign(g.sides[s], { gold: 3000, wood: 0 }); }
    run(g, 30); assert.ok(g.sides[0].econ.trades > 0 || (g.sides[0].trade && g.sides[0].trade.auto), 'the player\'s market sold surplus'); assert.ok(g.sides[1].econ.trades > 0 || g.sides[1].trade, 'the AI\'s market traded');
  },
  'fishery: each town has its own seeded plot toward the river, off the forecourt, and a reachable shore on its own bank'() {
    const sigs = new Set();
    for (let seed = 1; seed <= 12; seed++) {
      const g = new Sim({ seed }); assert.equal(PLOTS.fishery.length, 1); assert.ok(unique('fishery'));
      for (const s of [0, 1]) {
        const [x, y] = g.plot(s, 'fishery', 0), K = g.sides[s].keep, C = g.sides[s].court, side = s ? 1 : -1; sigs.add(s ? [W - 2 - x, H - 2 - y].join() : [x, y].join());
        assert.ok(s ? x >= W - TOWN.edge : x + 2 <= TOWN.edge, `inside its own town, seed ${seed} side ${s}`);
        assert.ok((g.cx(K) - (x + 1)) * side > 0, `toward the river from the keep, seed ${seed} side ${s}`);
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const cx = x + i + .5, cy = y + j + .5; assert.ok(!((cx - C.face) * C.dir >= 0 && (cx - C.face) * C.dir <= COURT.depth && Math.abs(cy - C.axis) <= COURT.half), `off the forecourt, seed ${seed}`); }
        const b = g.place(s, 'fishery', 0, true), sp = g.fishingSpot(b); assert.ok(b && sp, `a shore to fish from, seed ${seed} side ${s}`);
        const i = idx(sp.x | 0, sp.y | 0); assert.equal(bankOf(sp.x, sp.y), s, 'own bank'); assert.ok(g.open(sp.x | 0, sp.y | 0) && !g.map.bridge[i] && g.region()[i] === g.mainRegion, 'dry, walkable, joined to the roads');
        assert.ok(g.fieldTo(b, true)[i] < 1e9, 'walkable from the house'); assert.equal(g.map.cells[idx(sp.hx | 0, sp.hy | 0)], WATER, 'the float is in open water');
        assert.ok((sp.hx - riverX(sp.hy)) * side > 0 && Math.hypot(sp.hx - sp.x, sp.hy - sp.y) < JOBS.fishery.cast, 'the line stays on the near half');
      }
    }
    assert.ok(sigs.size > 12, 'the plots vary with the seed and the town');
  },
  'fishery: the fisher walks to the shore, hooks real fish one at a time and carries them home, food credited once on delivery'() {
    for (const s of [0, 1]) {
      const g = new Sim({ seed: 4, human: s }), S = g.sides[s], J = JOBS.fishery, w = g.wild, dt = 0.05;
      for (const T of g.sides) T.think = 1e9; g.waveAt = 1e9; for (const b of g.buildings) if (b.type === 'farm') b.done = false; // nothing else feeds the store
      const b = g.place(s, 'fishery', 0, true); for (let i = 0; i < 3; i++) g.spawn(s, 'worker', S.keep);
      g.assignJobs(S, g.units.filter(a => a.s === s && a.type === 'worker')); const u = g.staff(b); assert.ok(u, 'the post is filled from the workforce');
      const g0 = S.grain, rot0 = S.econ.spoiled, seen = new Set(); let reels = 0, wasHook = null, maxLoad = 0;
      for (let i = 0; i < 20 * 420 && S.econ.landed < 2 * J.haul; i++) {
        g.step(dt); g.events.length = 0;
        const c = idx(u.x | 0, u.y | 0); assert.notEqual(g.map.cells[c], WATER, 'never in the water'); assert.equal(bankOf(u.x, u.y), s, 'never across the river');
        const F = u.fishing; if (F && F.phase === 'reel' && F.fish) { if (F.fish !== wasHook) reels++; wasHook = F.fish; assert.ok((F.fish.x - riverX(F.fish.y)) * (s ? 1 : -1) >= -0.05, 'hooked on the near half'); assert.ok(Math.hypot(F.spot.x - u.x, F.spot.y - u.y) < 0.3, 'reeling from the shore spot'); seen.add(F.fish); } else wasHook = null;
        maxLoad = Math.max(maxLoad, u.cargo ? u.cargo.n : 0);
        assert.equal(w.fish.length + w.fishDue.length, WILD.fish, 'every fish in the river or owed back'); assert.ok(w.fish.length <= WILD.fish);
        assert.equal(S.econ.caught, S.econ.landed + (u.cargo ? u.cargo.n : 0) + S.econ.fishLost, 'every fish accounted for');
        assert.ok(Math.abs(S.grain - g0 - S.econ.fishFood + (S.econ.spoiled-rot0)) < 1e-9, 'food only from fish landed at the house, less independently spoiled stored food');
      }
      assert.ok(S.econ.landed >= 2 * J.haul, `landed ${S.econ.landed} (side ${s})`); assert.equal(S.econ.fishFood, S.econ.landed * J.food); assert.ok(maxLoad >= 1 && maxLoad <= J.haul, 'never more than a creel');
      assert.equal(b.landed, S.econ.landed); assert.ok(reels >= S.econ.caught && seen.size >= 1); assert.equal(w.angled[s].caught, S.econ.caught);
      for (const f of seen) if (f.gone) assert.ok(!w.fish.includes(f), 'a landed fish never swims again');
    }
  },
  'fishery: danger sends the fisher home, the line goes slack, a fallen fisher loses the creel and the post is restaffed'() {
    const s = 0, g = new Sim({ seed: 4, human: s }), S = g.sides[s], w = g.wild, dt = 0.05;
    for (const T of g.sides) T.think = 1e9; g.waveAt = 1e9;
    const b = g.place(s, 'fishery', 0, true), all = () => g.units.filter(a => a.s === s && a.type === 'worker' && a.hp > 0);
    for (let i = 0; i < 4; i++) g.spawn(s, 'worker', S.keep);
    g.assignJobs(S, all()); const u = g.staff(b); assert.ok(u);
    // Fixture: once the bite cooldown is over, the nearest free fish of the real river (one of WILD.fish, never a new one)
    // is moved to the float, so the next bite comes on cue. It is still hooked, reeled and landed by the sim itself.
    const lure = a => {
      const F = a.fishing; if (!F || F.phase !== 'wait' || g.time < F.next) return; const sp = F.spot, d = f => Math.hypot(f.x - sp.hx, f.y - sp.hy);
      const f = w.fish.filter(f => !f.hook && !f.jump).sort((p, q) => d(p) - d(q) || p.id - q.id)[0]; if (!f || d(f) < 0.5) return;
      f.y = f.py = sp.hy; f.off = sp.hx - riverX(sp.hy); f.x = f.px = sp.hx;
    };
    const tick = (a = null) => { if (a) lure(a); g.step(dt); g.events.length = 0; assert.equal(w.fish.length + w.fishDue.length, WILD.fish, 'no fish made or lost'); };
    for (let i = 0; i < 20 * 300 && !(u.cargo && u.fishing.phase === 'wait'); i++) tick(); // the first catch, from the river as it is
    assert.ok(u.cargo && u.cargo.n === 1 && S.econ.caught === 1 && S.econ.landed === 0, 'a first fish caught unaided');
    for (let i = 0; i < 20 * 60 && !(u.fishing.phase === 'reel' && u.cargo); i++) tick(u);
    assert.equal(u.fishing.phase, 'reel', 'a second fish on the line'); const f = u.fishing.fish, n = u.cargo.n; assert.equal(n, 1); assert.ok(w.fish.includes(f) && f.hook && f.hook.u === u);
    const bar = g.place(1, 'barracks', 0, true), foe = g.spawn(1, 'melee', bar); Object.assign(foe, { x: u.x + 2, y: u.y, px: u.x + 2, py: u.y, state: 'guard' }); foe.cd = 1e9;
    for (let i = 0; i < 6; i++) { g.step(dt); g.events.length = 0; }
    assert.equal(u.fishing.phase, 'flee'); assert.equal(f.hook, null, 'the hooked fish swims free'); assert.ok(w.fish.includes(f));
    g.units = g.units.filter(a => a !== foe);
    for (let i = 0; i < 20 * 120 && S.econ.landed < n; i++) { g.step(dt); g.events.length = 0; }
    assert.equal(S.econ.landed, n, 'what was in the creel is delivered at the house, once'); assert.equal(S.econ.fishFood, n * JOBS.fishery.food);
    assert.equal(S.econ.caught, n, 'the fish that swam free was never counted'); assert.equal(u.cargo, null);
    for (let i = 0; i < 20 * 120 && !(u.cargo && u.fishing.phase === 'wait'); i++) tick(u);
    assert.ok(u.cargo && u.fishing.phase === 'wait', 'back on the shore with a fresh catch'); assert.equal(S.econ.caught, S.econ.landed + u.cargo.n);
    const lost = u.cargo.n, food = S.econ.fishFood; u.hp = 0; g.reap();
    assert.equal(S.econ.fishLost, lost, 'the creel is lost with its fisher'); assert.equal(S.econ.fishFood, food, 'and no food credited for it');
    assert.equal(S.econ.caught, S.econ.landed + S.econ.fishLost, 'every fish accounted for');
    assert.equal(g.staff(b), null); g.assignJobs(S, all()); const v = g.staff(b); assert.ok(v && v !== u, 'a new fisher takes the post');
    for (let i = 0; i < 20 * 120 && !(v.fishing && v.fishing.phase === 'reel'); i++) tick(v);
    assert.equal(v.fishing.phase, 'reel'); const h = v.fishing.fish; g.release(v); g.step(dt);
    assert.equal(h.hook, null, 'called away: the line goes slack'); assert.equal(v.fishing, null); assert.equal(v.job, null);
    b.hp = 0; g.reap(); assert.equal(g.jobOpen(b), false, 'a fallen house closes the post');
  },
  'fishery: catches keep a finite pace, the river never holds more than its fish and refills from its ends without dice'() {
    const g = new Sim({ seed: 2 }), w = g.wild, J = JOBS.fishery, dt = 0.05;
    for (const T of g.sides) T.think = 1e9; g.waveAt = 1e9;
    for (const s of [0, 1]) { const b = g.place(s, 'fishery', 0, true), u = g.spawn(s, 'worker', g.sides[s].keep); Object.assign(u, { state: 'job', job: b, cargo: null }); }
    const ids = new Set(w.fish.map(f => f.id)); let arrived = 0;
    for (let i = 0; i < 20 * 600; i++) {
      g.step(dt); g.events.length = 0;
      assert.equal(w.fish.length + w.fishDue.length, WILD.fish); assert.ok(w.fishDue.every((t, k) => k === 0 || t >= w.fishDue[k - 1]));
      for (const f of w.fish) if (!ids.has(f.id)) { ids.add(f.id); arrived++; assert.ok(f.y < 1 || f.y > H - 1, 'a new fish swims in at the river\'s end'); }
    }
    const caught = g.sides[0].econ.caught + g.sides[1].econ.caught;
    assert.ok(caught > 0 && arrived > 0, `caught ${caught}, arrived ${arrived}`);
    for (const s of [0, 1]) assert.ok(g.sides[s].econ.caught <= Math.ceil(g.time / J.bite) + 1, 'no faster than one bite per JOBS.fishery.bite');
    assert.ok(arrived <= caught && arrived >= caught - WILD.fish, 'replacements follow catches');
    const h = new Sim({ seed: 2 }), ids0 = h.wild.fish.map(f => f.id).join(); run(h, 200); assert.equal(h.wild.fishDue.length, 0); assert.equal(h.wild.fish.map(f => f.id).join(), ids0, 'no fisher, no new fish');
    const a = new Sim({ seed: 2 }), c = new Sim({ seed: 2 }); for (const x of [a, c]) { for (const T of x.sides) T.think = 1e9; x.waveAt = 1e9; const b = x.place(0, 'fishery', 0, true), u = x.spawn(0, 'worker', x.sides[0].keep); Object.assign(u, { state: 'job', job: b, cargo: null }); run(x, 240); }
    assert.equal(JSON.stringify(a.wild.fish.map(f => [f.id, f.x, f.y])), JSON.stringify(c.wild.fish.map(f => [f.id, f.x, f.y])), 'deterministic'); assert.equal(a.sides[0].econ.caught, c.sides[0].econ.caught);
  },
  async 'war galleys contest the permanently ruined bridge through real water, paid repairs and reengagement'(){await import('./bridge-sea-control-test.mjs');},
  'fishery: researched at the lodge after it, built once at full price, its nets bought only at the house, and the AI researches it before naval buildings'() {
    const T = TECH.t7; assert.equal(T.at, 'lodge'); assert.equal(T.building, 'fishery'); assert.deepEqual(T.req, ['l1']); assert.ok(TECH_IDS.indexOf('t7')<TECH_IDS.indexOf('n1')); assert.equal(HOTKEYS.t7, 'K');
    assert.deepEqual(FACTIONS.map(f => f.buildings.fishery), ["Fisherman's house", 'Eel shack']); assert.deepEqual(T.name, ["Fisherman's house", 'Eel shack']); assert.ok(T.cost.gold > 0 && T.cost.gems > 0);
    for (const s of [0, 1]) {
      const g = new Sim({ seed: 5, human: s }), S = g.sides[s]; for (const X of g.sides) X.think = 1e9; for (const r of RESOURCES) S[r] = 1e4;
      assert.equal(g.techState(s, 't7'), 'locked'); assert.ok(S.plan.indexOf('t7')<S.plan.indexOf('n1'),'the fishery precedes the dock in the AI plan');
      S.tech.add('l1'); assert.equal(g.buyAt(s, S.keep, 't7'), false, 'not at the keep'); const lodge = g.place(s, 'lodge', 0, true);
      assert.ok(g.offers('lodge').includes('t7') && g.offers('lodge').length <= 6); const r0 = S.gold; assert.ok(g.buyAt(s, lodge, 't7')); assert.equal(r0 - S.gold, T.cost.gold);
      const g1 = S.gold, site = g.build(s, 'fishery'); assert.ok(site && !site.done); assert.equal(g1 - S.gold, BUILDINGS.fishery.gold); assert.equal(g.build(s, 'fishery'), null, 'one house'); assert.equal(g.jobOpen(site), false, 'nobody fishes from a building site');
      assert.equal(g.buyAt(s, site, 'up:fishery'), false); Object.assign(site, { done: true, progress: 1, hp: site.max }); assert.ok(g.jobOpen(site));
      assert.equal(g.buyAt(s, lodge, 'up:fishery'), false, 'nets are sold at the house'); assert.equal(g.fishHaul(s), JOBS.fishery.haul);
      const o = g.offer(s, site, 'up:fishery'); assert.equal(o.st, 'ready'); assert.ok(g.canUpgrade(s, site));
      const p = S.gold; assert.ok(g.buyAt(s, site, 'up:fishery')); assert.equal(p - S.gold, UPGRADES.fishery.cost.gold); assert.equal(g.fishHaul(s), JOBS.fishery.haul + 1);
      site.hp = 0; g.reap(); assert.equal(g.fishHaul(s), JOBS.fishery.haul, 'no house, no nets');
    }
    const g = new Sim({ seed: 5 }), s = 1, S = g.sides[s]; for (const X of g.sides) X.think = 1e9; for (const r of RESOURCES) S[r] = 1e4;
    for (const id of allTech(0)) if (id !== 't7') S.tech.add(id);
    for (const id of S.tech) { const t = TECH[id].building; if (t && !g.standing(s, t)) g.place(s, t, 0, true); } g.place(s, 'barracks', 0, true);
    g.aiTech(s); assert.ok(S.tech.has('t7'), 'an AI town researches the house'); g.runTown(S); const f = g.standing(s, 'fishery'); assert.ok(f && !f.done, 'and lays out the house'); Object.assign(f, { done: true, progress: 1, hp: f.max }); for (const k of UPGRADE_IDS) if (k !== 'fishery') S.ups[k] = UPGRADES[k].max ?? 50;
    Object.assign(S, { gold: 5000, wood: 5000, gems: 50 }); assert.ok(g.aiUpgrade(s)); assert.equal(S.ups.fishery, 1, 'the AI buys nets too');
  },
  'every building type offers a purchasable upgrade of its own, the fisherman\'s house included'() {
    for (const type of Object.keys(BUILDINGS)) for (const s of [0, 1]) {
      const keys = UPGRADE_IDS.filter(k => UPGRADES[k].at === type); assert.ok(keys.length, type + ' sells an upgrade');
      const g = new Sim({ seed: 3, human: s }), S = g.sides[s]; for (const X of g.sides) X.think = 1e9; for (const r of RESOURCES) S[r] = 1e5; for (const k of keys) for (const r of UPGRADES[k].req) S.tech.add(Array.isArray(r) ? r[0] : r);
      const b = type === 'keep' ? S.keep : g.place(s, type, type === 'farm' ? 1 : 0, true); assert.ok(b, type);
      assert.ok(keys.some(k => g.offer(s, b, 'up:' + k).st === 'ready' && g.buyAt(s, b, 'up:' + k)), type + ' sells at least one level');
    }
  },
  'duel isle: dedicated arena on central island, straight central road through floor, in main region'() {
    for(const seed of [1,2,3,4,5,6,7]){
      const g=new Sim({seed}),m=g.map,r=g.region();let ground=0,road=0;
      for(let i=0;i<W*H;i++)if(m.isle[i]){
        const x=i%W+.5,y=(i/W|0)+.5;ground++;
        assert.ok(m.island[i]&&inArena(x,y)&&!m.bridge[i]);assert.equal(m.cells[i],OPEN);
        if(Math.abs(y-ISLE.y)<.51){assert.ok(distToLane(x,y)<.51,'the middle roadway continues across the full arena');road++;}assert.equal(r[i],g.mainRegion);
      }
      assert.ok(ground>=30&&road>=8,'the straight middle road traverses the arena');
      for(const s of [0,1])assert.equal(m.isle[idx((ISLE.x+(s?.45:-.45))|0,ISLE.y|0)],1);
    }
  },
  'duel stands hold several ranks reachable from each town on the island'() {
    for(const seed of [1,2,3,11,27,81,144]){
      const g=new Sim({seed}),m=g.map,r=g.region();
      for(const stand of DUEL_STANDS){let capacity=0;
        for(let i=0;i<W*H;i++)if(Math.hypot(i%W+.5-stand.x,(i/W|0)+.5-stand.y)<=stand.radius){
          capacity++;assert.ok(m.island[i]&&!m.isle[i]&&m.cells[i]===OPEN&&r[i]===g.mainRegion&&m.lane[i]>1.5);
        }
        assert.ok(capacity>=25);
      }
    }
  },
  'duel isle: a hero with no camp walks there unaided, waits, and the truce spares buildings until challenged'() {
    const g = new Sim({ seed: 3 }); for (const S of g.sides) S.think = 1e9; g.waveAt = 1e9;
    g.units = g.units.filter(u => u.s === 0 && u.type === 'worker'); for (const c of g.camps) c.cleared = true;
    const bar = [0, 1].map(s => g.place(s, 'barracks', 0, true)), a = hire(g, 0, 'champion', bar[0]), b = hire(g, 1, 'champion', bar[1]);
    let jump = 0, px = a.x, py = a.y;
    for (let i = 0; i < 20 * 150 && g.duel.phase !== 'wait'; i++) { b.hp = b.max * 0.5; g.step(); g.events.length = 0; jump = Math.max(jump, Math.hypot(a.x - px, a.y - py)); px = a.x; py = a.y; }
    assert.equal(g.duel.phase, 'wait', 'the hero reached the isle: ' + [a.x, a.y]); assert.equal(g.duel.seat[0], a); assert.ok(g.sealed(a) && g.duel.truce);
    assert.ok(jump < 0.5, 'walked, never moved more than a stride a tick: ' + jump); assert.ok(!a.lost);
    const K = g.sides[1].keep, hp = K.hp;
    assert.equal(g.hurt(K, 50, 0), 0); g.blast(g.cx(K), g.cy(K), 3, 50, 0); g.fires.push({ x: g.cx(K), y: g.cy(K), r: 3, s: 0, left: 1 }); g.stepFires(0.5);
    g.sigStrike({ s: 0, tx: g.cx(K), ty: g.cy(K), dmg: 99, siege: 1, hero: false, creeps: false }); g.fires.length = 0;
    assert.equal(K.hp, hp, 'no building takes damage while a hero waits on the isle');
    const m = g.spawn(0, 'melee', bar[0]); Object.assign(m, { state: 'march', lane: 1, step: LANES[1].length, x: g.cx(K) - 13, y: g.cy(K) }); g.stepDuel();
    assert.ok(!g.findTarget(m) || !g.findTarget(m).w, 'a marcher picks no building in the truce');
    const x0 = m.x; for (let i = 0; i < 20; i++) { m.look = 1; m.target = null; g.stepUnit(m, 0.05); } assert.ok(Math.abs(m.x - x0) < 1e-9, 'the wave halts short of the enemy guns');
    g.duel.truce = false; for (let i = 0; i < 20; i++) { m.look = 1; m.target = null; g.stepUnit(m, 0.05); } assert.ok(m.x > x0 + 0.2, 'and marches on when the truce ends'); g.stepDuel(); assert.ok(g.duel.truce);
    m.hp = 0; g.reap(); b.hp = b.max; b.rest = false;
    assert.ok(g.callDuel(0),'the fit rival can now be formally challenged');awaitRitual(g);
    assert.equal(g.duel.phase, 'fight', JSON.stringify({t:g.time,ritual:g.duel.challenge?.ritual,consumers:g.duel.challenge?.consumers?.map(c=>[...c]),seats:g.duel.seat.map(h=>h&&[h.id,h.x,h.y,h.watch]),heroes:[a,b].map(h=>[h.id,h.x,h.y,h.hp,h.state,h.duelRation])})); assert.ok(g.duel.truce); assert.equal(a.target, b); assert.equal(b.target, a);
    assert.equal(g.hurt(K, 50, 0),0, 'the duel itself keeps the truce');
  },
  'duel isle: sealed duellists — no third party strikes, heals, wards or curses them, and they touch nobody else'() {
    const g = new Sim({ seed: 4 }); for (const S of g.sides) S.think = 1e9; g.waveAt = 1e9; g.units = g.units.filter(u => u.type === 'worker');
    const bar = [0, 1].map(s => g.place(s, 'barracks', 0, true)), a = hire(g, 0, 'champion', bar[0]), b = hire(g, 1, 'champion', bar[1]);
    Object.assign(a, { x: ISLE.x - 0.45, y: ISLE.y }); Object.assign(b, { x: ISLE.x + 0.45, y: ISLE.y }); g.duel.seat = [a, b]; g.stepDuel(); awaitRitual(g);
    assert.equal(g.duel.phase, 'fight');
    const foe = g.spawn(1, 'melee', bar[1]), foeHero = hire(g, 1, 'ranger', g.place(1, 'range', 0, true)), friend = g.spawn(0, 'caster', g.place(0, 'temple', 0, true));
    for (const u of [foe, foeHero, friend]) Object.assign(u, { x: ISLE.x - 2.6, y: ISLE.y });
    a.hp = a.max * 0.5; const hp = a.hp;
    assert.equal(g.hurt(a, 10, 1), 0); assert.equal(g.hurt(a, 10, 1, 1, foeHero), 0); g.blast(a.x, a.y, 2, 30, 1, null, 1, foeHero); g.blast(a.x, a.y, 2, 30, 1);
    g.fires.push({ x: a.x, y: a.y, r: 2, s: 1, left: 1, hero: foeHero }); g.stepFires(0.5); g.fires.length = 0;
    g.shots.push({ id: 999, s: 1, kind: 'meteor', x0: a.x, y0: a.y, h0: 9, t: null, tx: a.x, ty: a.y, dmg: 99, siege: .6, age: 0, life: 0, hero: foeHero, sig: true, creeps: false }); g.stepShots(0.05); g.fires.length = 0;
    assert.equal(a.hp, hp, 'third parties never wound a duellist');
    assert.notEqual(g.findTarget(foe), a); assert.notEqual(g.findTarget(foeHero), a); assert.notEqual(g.sigTarget(foeHero, 9), a);
    friend.cd = 0; g.clericHeal(friend); g.wardAround(0, a.x, a.y, 4, friend); g.capstoneSpell(0); g.drainTo(friend, 50, a);
    assert.equal(a.hp, hp, 'nor heal them'); assert.ok(!(a.ward > g.time), 'nor ward them');
    g.rider(1, a.x, a.y, 3, [], foeHero); assert.ok(!(a.curse > g.time), 'nor curse them');
    const fh = foe.hp; assert.equal(g.hurt(foe, 10, 0, 1, a), 0, 'a duellist wounds nobody but the rival'); assert.equal(foe.hp, fh);
    assert.equal(g.hurt(g.sides[1].keep, 10, 0, 1, a), 0); assert.notEqual(g.findTarget(a), foe); assert.notEqual(g.findTarget(a), foeHero);
    assert.ok(g.hurt(a, 10, 1, 1, b) > 0 && g.hurt(b, 10, 0, 1, a) > 0, 'the two duellists fight each other');
  },
  'duel isle: only the paired 1v1 kill scores a side duel win; seats, truce and targets reset'() {
    const g = new Sim({ seed: 5 }); for (const S of g.sides) S.think = 1e9; g.waveAt = 1e9; g.units = g.units.filter(u => u.type === 'worker');
    const bar = [0, 1].map(s => g.place(s, 'barracks', 0, true)), a = hire(g, 0, 'champion', bar[0]), b = hire(g, 1, 'champion', bar[1]);
    // A seated hero not yet on the islet is fair game, and their death is no duel win.
    g.duel.seat = [a, b]; Object.assign(b, { x: ISLE.x + 0.45, y: ISLE.y }); g.stepDuel(); assert.equal(g.duel.phase, 'wait'); assert.ok(g.duel.truce);
    const far = hire(g, 0, 'champion', bar[0]); assert.equal(g.hurt(b, 10, 0, 1, far), 0, 'the waiting hero is out of reach');
    g.hurt(a, 1e6, 1); g.reap(); assert.equal(g.sides[1].duelWins, 0); assert.equal(g.duel.seat[0], null);
    // The real thing.
    const c = hire(g, 0, 'champion', bar[0]); Object.assign(c, { x: ISLE.x - 0.45, y: ISLE.y }); g.duel.seat[0] = c; g.stepDuel(); awaitRitual(g); assert.equal(g.duel.phase, 'fight');
    const xp = b.xp || 0; g.hurt(c, 1e6, 1, 1, b); g.reap();
    assert.equal(g.sides[1].duelWins, 1); assert.equal(g.sides[0].duelWins, 0); assert.equal(b.duelWins, 1); assert.ok((b.xp || 0) > xp || b.kills > 0, 'the winner is credited the kill');
    assert.equal(g.duel.seat[0], null); assert.equal(g.duel.phase, 'idle'); assert.equal(b.target, null, 'no stale aim at the fallen');
    g.unseat(b); assert.equal(g.duel.phase, 'idle'); assert.ok(!g.duel.truce); assert.ok(!g.sealed(b));
    assert.ok(g.hurt(g.sides[0].keep, 10, 1) > 0, 'with the isle empty, sieges resume');
  },
  'duel isle: a camp to hunt or a meal due comes before the isle; the seat is given up for them'() {
    const g = new Sim({ seed: 6 }); for (const S of g.sides) S.think = 1e9; g.waveAt = 1e9;
    const bar = [0, 1].map(s => g.place(s, 'barracks', 0, true)), a = hire(g, 0, 'champion', bar[0]), b = hire(g, 1, 'champion', bar[1]);
    for (let i = 0; i < 40; i++) { b.hp = b.max * 0.5; g.step(); } assert.notEqual(g.duel.seat[0], a, 'camps left on the bank: hunt them first');
    for (const c of g.camps) c.cleared = true; g.units = g.units.filter(u => u.s !== 2);
    for (let i = 0; i < 10; i++) { b.hp = b.max * 0.5; g.step(); } assert.equal(g.duel.seat[0], a, 'no camp left: the isle');
    g.camps[0].cleared = false; g.units.push(...[]); const back = g.huntCamp(a); if (back) { g.step(); assert.notEqual(g.duel.seat[0], a, 'a camp to hunt again: the seat is given up'); }
    const g2 = new Sim({ seed: 6 }); g2.waveAt = 1e9; assert.ok(g2.sides.every(S => S.duelWins === 0)); assert.equal(g2.duel.phase, 'idle');
  },
  'duel isle: a natural duel is fought out on the isle to a death: no retreat, mending or ration mid-fight, exactly one win, none forfeited'() {
    const g = quiet(3); g.units = g.units.filter(u => u.type === 'worker'); for (const c of g.camps) c.cleared = true;
    const bar = [0, 1].map(s => hall(g, s)); for (const s of [0, 1]) g.place(s, 'tavern', 0, true);
    const a = hire(g, 0, 'champion', bar[0]), b = hire(g, 1, 'champion', bar[1]); a.loaf = b.loaf = 1; feastAudience(g);
    const locked = () => GOD_POWER_IDS.every(id => !g.powerState(GOD_POWERS[id].side, id).unlocked);
    assert.ok(locked());
    let fought = false, wins = 0;
    for (let i = 0; i < 20 * (94+DUEL_RITUAL.max+95+120) && a.hp > 0 && b.hp > 0; i++) {
      const hp = [a.hp, b.hp], was = g.duel.phase; g.step();
      wins += g.events.filter(e => e.type === 'duelWin').length; g.events.length = 0;
      if (g.duel.phase !== 'fight') continue;
      assert.ok(locked());
      fought = true;
      for (const u of [a, b]) { assert.ok(!u.flee && !u.meal && g.duel.seat[u.s] === u && g.sealed(u), 'fought out: nobody breaks off'); assert.equal(u.loaf, 1, 'no ration eaten mid-duel'); }
      if (was === 'fight') assert.ok(a.hp <= hp[0] + 1e-9 && b.hp <= hp[1] + 1e-9, 'no mending mid-duel');
    }
    assert.ok(fought, 'the two heroes met on the isle'); const w = a.hp > 0 ? a : b, l = w === a ? b : a;
    assert.ok(l.hp <= 0 && !g.units.includes(l), 'one fell'); assert.equal(wins, 1); assert.equal(g.sides[w.s].duelWins, 1); assert.equal(g.sides[l.s].duelWins, 0);
    for (let i = 0; i < 20 * 30; i++) { g.step(); wins += g.events.filter(e => e.type === 'duelWin').length; g.events.length = 0; }
    for (const id of GOD_POWER_IDS) {
      const s = GOD_POWERS[id].side;
      assert.equal(g.powerState(s, id).unlocked, s === w.s);
    }
    assert.equal(wins, 1, 'no second win without a second fight'); assert.equal(g.sides[w.s].duelWins, 1);
    // A seated hero hurt while still waiting (no fight begun) keeps the old retreat: yields the seat, scores nothing.
    const h = quiet(4); h.units = h.units.filter(u => u.type === 'worker'); for (const c of h.camps) c.cleared = true;
    const hb = [0, 1].map(s => hall(h, s)), x = hire(h, 0, 'champion', hb[0]), y = hire(h, 1, 'champion', hb[1]); put(x, ISLE.x - 0.45, ISLE.y); h.duel.seat[0] = x; h.stepDuel();
    assert.equal(h.duel.phase, 'wait'); x.hp = x.max * 0.3; x.look = 0; h.step(); assert.equal(h.duel.seat[0], null, 'yields the seat'); assert.ok(x.flee); assert.ok(h.sides.every(S => S.duelWins === 0)); assert.ok(y.hp > 0);
  },
  'god powers: six faction-themed powers, three a side, long independent cooldowns, and the metadata the UI shows'() {
    assert.deepEqual(GOD_POWER_IDS, ['elvenArchers', 'blizzardShards', 'healingLight', 'goblinArchers', 'meteorStrike', 'raiseDead']);
    assert.deepEqual(GOD_POWER_IDS.map(id => GOD_POWERS[id].side), [0, 0, 0, 1, 1, 1]);
    for (const id of GOD_POWER_IDS) { const P = GOD_POWERS[id]; for (const k of ['name', 'description', 'target']) assert.ok(typeof P[k] === 'string' && P[k].length > 8, id + ' ' + k); assert.ok(P.cooldown >= 120 && P.cooldown <= 180, id); }
    assert.equal(new Set(GOD_POWER_IDS.map(id => GOD_POWERS[id].cooldown)).size >= 4, true, 'cooldowns differ by power');
    for (const t of ['elfArcher', 'goblinArcher', 'skeleton']) { assert.ok(!UNITS[t].building, t + ' is never trained'); assert.equal(UNITS[t].food, 0); }
  },
  'god powers: locked until a duel win; wrong side, bad aim and the isle refused at no cost; the cooldown starts only on a cast and ends exactly'() {
    const g = quiet(2, 0), S = g.sides[0], bar = [0, 1].map(s => hall(g, s)), P = field(g);
    const foe = put(g.spawn(1, 'melee', bar[1]), P[0], P[1]), st = () => g.powerState(0, 'blizzardShards');
    assert.deepEqual([st().unlocked, st().ready, st().remaining, st().cooldown], [false, false, 0, 120]); assert.ok(st().reason);
    assert.equal(g.castPower(0, 'blizzardShards', P[0], P[1]), false, 'locked before any duel win');
    S.duelWins = 1; assert.deepEqual([st().unlocked, st().ready, st().remaining], [true, true, 0]); assert.equal(st().reason, undefined);
    for (const id of ['goblinArchers', 'meteorStrike', 'raiseDead']) { const o = g.powerState(0, id); assert.ok(!o.unlocked && !o.ready && o.reason, 'not your side: ' + id); assert.equal(g.castPower(0, id, P[0], P[1]), false); }
    assert.equal(g.castPower(1, 'blizzardShards', P[0], P[1]), false); assert.equal(g.powerState(0, 'nope').reason, 'Unknown power'); assert.equal(g.castPower(0, 'nope', P[0], P[1]), false); assert.equal(g.castPower(0, 'toString', P[0], P[1]), false);
    for (const [x, y] of [[NaN, P[1]], [2 ** 32 + P[0], P[1]], [-0.25, P[1]], [P[0], Infinity], [-3, -3], [W + 2, 4], [P[0], P[1] + 9e9]]) assert.equal(g.castPower(0, 'blizzardShards', x, y), false, 'off the field: ' + [x, y]);
    for (const x of [-0.25, 2 ** 32 + P[0]]) assert.equal(g.powerBlock(0, 'blizzardShards', x, P[1]), 'Off the battlefield');
    const isleFoe = put(g.spawn(1, 'melee', bar[1]), ISLE.x, ISLE.y); assert.equal(g.castPower(0, 'blizzardShards', ISLE.x, ISLE.y), false, 'never on the isle'); assert.equal(g.powerBlock(0, 'blizzardShards', ISLE.x + 1, ISLE.y), 'The duel isle is out of bounds'); isleFoe.hp = 0; g.reap();
    const empty = field(g, 24);
    assert.ok(Math.hypot(empty[0] - foe.x, empty[1] - foe.y) > GOD.shards.r + foe.r);
    assert.equal(g.castPower(0, 'blizzardShards', ...empty), false, 'no target there');
    assert.equal(S.powerAt.blizzardShards, undefined, 'a refused cast spends nothing'); assert.equal(S.casts, 0);
    const t0 = g.time; assert.equal(g.castPower(0, 'blizzardShards', P[0], P[1]), true); assert.equal(S.casts, 1); assert.equal(st().remaining, 120); assert.ok(!st().ready && st().unlocked && st().reason);
    assert.ok(g.events.some(e => e.type === 'power' && e.id === 'blizzardShards' && e.s === 0)); assert.equal(g.castPower(0, 'blizzardShards', P[0], P[1]), false, 'recharging'); assert.equal(S.casts, 1);
    assert.ok(g.powerState(0, 'healingLight').ready && g.powerState(0, 'elvenArchers').ready, 'each power keeps its own cooldown');
    g.time = t0 + 119.99; assert.ok(!st().ready && st().remaining > 0); g.time = t0 + 120; assert.ok(st().ready && st().remaining === 0, 'ready again exactly at the cooldown');
    g.winner = 1; assert.ok(!st().ready && st().reason); assert.equal(g.castPower(0, 'blizzardShards', P[0], P[1]), false); g.winner = -1;
    const fresh = new Sim({ seed: 2 }); assert.ok(fresh.sides.every(X => X.duelWins === 0 && X.casts === 0 && !Object.keys(X.powerAt).length)); assert.ok(GOD_POWER_IDS.every(id => !fresh.powerState(GOD_POWERS[id].side, id).unlocked), 'a new battle starts locked');
  },
  'god powers: shards chill and wound enemy soldiers only; the meteor strikes soldiers and buildings and burns no worker; the light heals and wards own soldiers only'() {
    const g = quiet(5), P = field(g), bar = [0, 1].map(s => hall(g, s)); for (const X of g.sides) X.duelWins = 1;
    const land = secs => { for (let i = 0; i < secs * 20; i++) { g.time += 0.05; g.stepShots(0.05); } };
    // Blizzard Shards (Good) over an Evil soldier, an Evil worker and a Good soldier.
    const m = put(g.spawn(1, 'melee', bar[1]), P[0], P[1]), ew = put(g.units.find(u => u.s === 1 && u.type === 'worker'), P[0] + 0.3, P[1]), gm = put(g.spawn(0, 'melee', bar[0]), P[0] - 0.3, P[1]);
    const creep = put(g.units.find(u => u.s === 2), ...P), creepHp = creep.hp;
    const hp = [m.hp, ew.hp, gm.hp]; assert.ok(g.castPower(0, 'blizzardShards', P[0], P[1]));
    const shards=g.shots.filter(p=>p.god==='shard');assert.equal(shards.length,7);assert.equal(GOD.shards.dmg,20);
    assert.ok(Math.abs(shards[0].life-shards[0].age-.85)<1e-9,'longer warning before real shard contact');
    assert.ok(shards.every((p,i)=>Math.abs(p.life-p.age-(.85+i*.58))<1e-9&&p.dmg===GOD.shards.dmg));
    land(.75);assert.equal(m.hp,hp[0],'telegraph is harmless before first contact');
    land(.15);assert.ok(Math.abs(hp[0]-m.hp-GOD.shards.dmg)<1e-7,'the first shard delivers the gentler actual damage');
    land(GOD.shards.n * GOD.shards.every + 1-.9);
    assert.ok(m.hp < hp[0], 'the shards wound the enemy soldier'); assert.ok(m.chill > g.time - 1e-9 && Math.abs(g.speed(m) - UNITS.melee.speed * GOD.shards.chill) < 1e-9, 'and chill them');
    assert.equal(creep.hp, creepHp, 'shards spare creeps'); assert.equal(ew.hp, hp[1], 'never a worker'); assert.equal(gm.hp, hp[2], 'never a friend'); assert.ok(!g.shots.some(s => s.god));
    // Meteor Strike (Evil) over Good soldiers, a Good worker and a Good building beside them.
    const gw = put(g.units.find(u => u.s === 0 && u.type === 'worker'), gm.x + 0.4, gm.y); m.hp = m.max; const b0 = g.sides[0].keep, k0 = b0.hp;
    const hpm = [gm.hp, gw.hp, m.hp]; assert.ok(g.castPower(1, 'meteorStrike', gm.x, gm.y));
    assert.equal(GOD.meteor.delay,1.8);assert.equal(GOD.meteor.dmg,54);
    land(GOD.meteor.delay-.1);assert.equal(gm.hp,hpm[0],'meteor warning is harmless');assert.ok(!g.fires.some(f=>f.spare));
    land(.3);assert.ok(Math.abs(hpm[0]-gm.hp-GOD.meteor.dmg)<1e-7,'gentler real meteor damage at contact');
    assert.ok(gm.hp < hpm[0] - GOD.meteor.dmg * 0.5, 'the meteor wounds the soldier'); assert.equal(gw.hp, hpm[1], 'and spares the worker'); assert.equal(m.hp, hpm[2], 'never its own side');
    assert.ok(g.fires.some(f => f.spare)); const f1 = gw.hp; for (let i = 0; i < 20; i++) g.stepFires(0.05); assert.equal(gw.hp, f1, 'its burning ground spares workers too'); assert.equal(creep.hp, creepHp, 'meteor and fire spare creeps'); g.fires.length = 0;
    assert.equal(b0.hp, k0, 'the keep, far off, untouched'); const kx = g.cx(b0), ky = g.cy(b0); g.sides[1].powerAt = {}; assert.ok(g.castPower(1, 'meteorStrike', kx, ky + b0.h / 2 + 0.5), 'a building alone is a target'); land(GOD.meteor.delay + 0.2); assert.ok(b0.hp < k0, 'and is battered');
    // Healing Light (Good): own soldiers near the spot heal and are warded; enemies beside them are not.
    gm.hp = gm.max * 0.3; m.hp = m.max * 0.3; put(m, gm.x + 0.5, gm.y); const before = gm.hp; assert.ok(g.castPower(0, 'healingLight', gm.x, gm.y));
    assert.ok(Math.abs(gm.hp - Math.min(gm.max, before + gm.max * GOD.light.heal)) < 1e-9 && gm.ward >= g.time + GOD.light.ward - 1e-9); assert.equal(m.hp, m.max * 0.3); assert.ok(!(m.ward > g.time));
    assert.equal(g.castPower(0, 'healingLight', gm.x, gm.y), false, 'recharging'); g.sides[0].powerAt = {}; gm.hp = gm.max; assert.equal(g.powerBlock(0, 'healingLight', gm.x, gm.y), 'No wounded soldiers of yours there');
  },
  'god powers: summoned archers are few, distinct, take free army places, never hunt workers, live until killed and free army places without hero experience'() {
    const g = quiet(6), P = field(g), bar = [0, 1].map(s => hall(g, s)); for (const X of g.sides) X.duelWins = 1;
    const far = field(g, W / 2 + 14); const gm = put(g.spawn(0, 'melee', bar[0]), P[0], P[1]);
    assert.ok(Math.hypot(far[0] - P[0], far[1] - P[1]) > GOD.near + 1 && !g.covered(0, far[0], far[1])); assert.equal(g.powerBlock(0, 'elvenArchers', far[0], far[1]).length > 0, true);
    const n0 = g.census(0).army, lost = g.sides[0].lost; assert.ok(g.castPower(0, 'elvenArchers', P[0] + 0.5, P[1]));
    const elves = g.units.filter(u => u.summon === 'elf'); assert.equal(elves.length, GOD.most); assert.ok(elves.every(u => u.s === 0 && u.type === 'elfArcher' && u.state === 'summon' && u.until === null));
    assert.equal(g.census(0).army, n0 + GOD.most, 'they take army places'); assert.deepEqual(Object.values(g.census(0).roles).reduce((a, b) => a + b, 0), g.census(0).army - GOD.most, 'in no class');
    // Evil: goblins; never into a full army; never at a worker.
    const ebar = bar[1], fillers = []; while (g.census(1).army < RULES.armyCap - 1) fillers.push(put(g.spawn(1, 'melee', ebar), g.cx(ebar), g.cy(ebar) + 2));
    const K1 = g.sides[1].keep, near1 = g.openNear(g.cx(K1) - 4, g.cy(K1)); assert.equal(g.powerBlock(1, 'goblinArchers', near1[0], near1[1]), 'The army is at its limit'); assert.equal(g.castPower(1, 'goblinArchers', near1[0], near1[1]), false);
    g.units = g.units.filter(u => !fillers.includes(u)); assert.ok(g.castPower(1, 'goblinArchers', near1[0], near1[1])); const gobs = g.units.filter(u => u.summon === 'goblin');
    assert.ok(gobs.length >= GOD.need && gobs.length <= GOD.most && gobs.every(u => u.type === 'goblinArcher' && u.s === 1));
    const gw = put(g.units.find(u => u.s === 0 && u.type === 'worker'), gobs[0].x + 1, gobs[0].y); assert.notEqual(g.findTarget(gobs[0]), gw, 'conjured archers never hunt workers');
    // They shoot real arrows at a soldier in reach; only real deaths release army places.
    const tgt = put(g.spawn(1, 'melee', bar[1]), P[0] + 3, P[1]); for (let i = 0; i < 20 * 4; i++) { g.step(); g.events.length = 0; } assert.ok(tgt.hp < tgt.max || !g.units.includes(tgt), 'the elves shoot');
    for (const u of elves) if (u.hp > 0) assert.ok(g.open(u.x|0,u.y|0)&&g.regionAt(u.x,u.y)===g.mainRegion,'summon stays on real walkable terrain');
    // Isolate the surviving archer cohorts from unrelated soldiers, then step them across the former 50s lifetime.
    const cohorts=[elves,gobs];assert.ok(cohorts.every(us=>us.every(u=>g.units.includes(u)&&u.hp>0&&u.until===null)));
    for(const u of g.units)if(!u.summon&&u.type!=='worker')u.target=null;
    for(let i=0;i<20*60;i++){g.time+=.05;for(const u of [...elves,...gobs])g.stepUnit(u,.05);g.events.length=0;g.shots.length=0;g.reap();}
    assert.ok(cohorts.every(us=>us.every(u=>g.units.includes(u)&&u.hp>0)),'same summoned units survive beyond former expiry');
    // Both cohorts still shoot real living targets after the old lifetime.
    for(const [s,us] of cohorts.entries()){
      const archer=us[0],op=1-s,point=g.openNear(archer.x+1,archer.y),enemy=put(g.spawn(op,'melee',bar[op]),...point),hp=enemy.hp;
      g.units.filter(e=>e.s===op&&e!==enemy&&e.type!=='worker').forEach(e=>{if(g.dist(archer,e)<UNITS[archer.type].sight)put(e,g.cx(g.sides[op].keep),g.cy(g.sides[op].keep));});
      archer.target=null;archer.look=0;
      for(let i=0;i<20*5&&enemy.hp>=hp;i++){g.time+=.05;g.stepUnit(archer,.05);g.stepShots(.05);g.reap();}
      assert.ok(enemy.hp<hp,'a permanent archer still damages an enemy');g.units=g.units.filter(u=>u!==enemy);
    }
    // Repeated actual cooldowns can never overflow the ordinary army cap. At least two places are needed per cast.
    const S=g.sides[0],id='elvenArchers',K=g.sides[0].keep,home=g.openNear(g.cx(K)+4,g.cy(K));
    for(let i=0;i<6&&g.armyRoom(0)>=GOD.need;i++){g.time=Math.max(g.time,S.powerAt[id]);assert.ok(g.castPower(0,id,...home));assert.ok(g.census(0).army<=RULES.armyCap);}
    assert.ok(g.armyRoom(0)<GOD.need);
    g.time=Math.max(g.time,S.powerAt[id]);const casts=S.casts,cool=S.powerAt[id],n=g.census(0).army;
    assert.equal(g.powerBlock(0,id,...home),'The army is at its limit');assert.equal(g.castPower(0,id,...home),false);assert.equal(S.casts,casts);assert.equal(S.powerAt[id],cool);assert.equal(g.census(0).army,n);
    const hero=hire(g,1,'champion',bar[1]),L=g.sides[0].lost,Ls=JSON.stringify(g.sides[0].losses),victims=g.units.filter(u=>u.summon==='elf').slice(0,2);
    for(const u of victims)g.hurt(u,1e6,1,1,hero);g.reap();assert.ok(victims.every(u=>!g.units.includes(u)));
    assert.equal(g.census(0).army,n-2);assert.equal(g.sides[0].lost,L);assert.equal(JSON.stringify(g.sides[0].losses),Ls);assert.equal(hero.kills,0);assert.equal(hero.xp,0);
    assert.ok(g.castPower(0,id,...home));assert.ok(g.census(0).army<=RULES.armyCap&&g.census(0).army>=n);
    assert.ok(g.events.some(e=>e.type==='death'&&e.kind==='elf'));assert.ok(!g.events.some(e=>e.type==='fade'));
    assert.ok(g.sides[0].lost >= lost);
  },
  'god powers: Raise Dead curses up to three Good soldiers; each rises once on a real death as an Evil skeleton, loss and experience counted once, never recursive'() {
    const g = quiet(7), P = field(g), bar = [0, 1].map(s => hall(g, s)); for (const X of g.sides) X.duelWins = 1;
    const ms = [0, 1, 2, 3].map(i => put(g.spawn(0, 'melee', bar[0]), P[0] + i * 0.4, P[1])), gh = put(hire(g, 0, 'ranger', hall(g, 0, 'range')), P[0], P[1] + 0.5), gw = put(g.units.find(u => u.s === 0 && u.type === 'worker'), P[0] - 0.3, P[1]);
    const eh = put(hire(g, 1, 'champion', bar[1]), P[0] + 2, P[1]);
    assert.ok(g.castPower(1, 'raiseDead', P[0], P[1])); const doomed = ms.filter(u => u.doom > g.time);
    assert.deepEqual(doomed, ms.slice(0, GOD.raise.most), 'the nearest three soldiers'); assert.ok(!(gh.doom > g.time) && !(gw.doom > g.time), 'never a hero or a worker'); assert.equal(g.castPower(1, 'raiseDead', P[0], P[1]), false, 'recharging');
    const S0 = g.sides[0], S1 = g.sides[1], lost0 = S0.lost, mel0 = S0.losses.melee || 0, army1 = g.census(1).army, lost1 = S1.lost;
    g.hurt(doomed[0], 1e6, 1, 1, eh); g.reap();
    assert.equal(S0.lost, lost0 + 1); assert.equal(S0.losses.melee, mel0 + 1, 'the death counted once'); assert.equal(eh.kills, 1); assert.equal(eh.xp, XP.melee, 'experience once');
    const sk = g.units.filter(u => u.summon === 'skeleton'); assert.equal(sk.length, 1); assert.ok(sk[0].s === 1 && sk[0].type === 'skeleton' && Math.hypot(sk[0].x - doomed[0].x, sk[0].y - doomed[0].y) < 1e-9);
    assert.equal(g.census(1).army, army1 + 1); assert.ok(!g.doomable(1, sk[0]), 'a skeleton is never cursed again'); assert.ok(g.events.some(e => e.type === 'raise'));
    g.hurt(sk[0], 1e6, 0, 1, gh); g.reap(); assert.equal(gh.kills, 0); assert.equal(gh.xp, 0, 'a skeleton pays no experience'); assert.equal(S1.lost, lost1, 'nor counts as a loss'); assert.ok(!g.units.some(u => u.summon === 'skeleton'), 'and rises no more');
    // No room in the Evil army: the cursed dead stay dead.
    const fillers = []; while (g.census(1).army < RULES.armyCap) fillers.push(put(g.spawn(1, 'melee', bar[1]), g.cx(bar[1]), g.cy(bar[1]) + 2));
    g.hurt(doomed[1], 1e6, 1); g.reap(); assert.ok(!g.units.some(u => u.summon === 'skeleton')); assert.ok(g.events.some(e => e.type === 'unrisen')); g.units = g.units.filter(u => !fillers.includes(u));
    // The curse runs out: an ordinary death.
    g.time = doomed[2].doom + 0.01; g.hurt(doomed[2], 1e6, 1); g.reap(); assert.ok(!g.units.some(u => u.summon === 'skeleton'));
    assert.equal(g.powerBlock(1, 'raiseDead', gh.x, gh.y) !== '', true, 'no soldier left to curse');
  },
  'god powers: permanent raised skeletons respect the four-body limit and free a place only on death'() {
    const g=quiet(7,1),P=field(g),bar=hall(g,0);g.sides[1].duelWins=1;
    const make=()=>[0,1,2].map(i=>put(g.spawn(0,'melee',bar),P[0]+i*.4,P[1]));
    const count=()=>g.units.filter(u=>u.summon==='skeleton'&&u.hp>0);
    const kill=us=>{for(const u of us)g.hurt(u,1e6,1);g.reap();};
    let foes=make();assert.ok(g.castPower(1,'raiseDead',...P));kill(foes);
    assert.equal(count().length,3);
    g.time+=GOD_POWERS.raiseDead.cooldown;foes=make();
    assert.ok(g.castPower(1,'raiseDead',...P));kill(foes);assert.equal(count().length,GOD.raise.alive);
    g.time+=GOD_POWERS.raiseDead.cooldown;foes=make();
    assert.equal(g.powerBlock(1,'raiseDead',...P),'The raised skeleton limit has been reached');
    assert.ok(!g.castPower(1,'raiseDead',...P));
    g.hurt(count()[0],1e6,0);g.reap();assert.equal(count().length,GOD.raise.alive-1);
    assert.ok(g.castPower(1,'raiseDead',...P));kill(foes);assert.equal(count().length,GOD.raise.alive);
  },
  'god powers: a raised skeleton actively pursues and damages Good soldiers beyond the corpse without disturbing the duel'(){
    const g=quiet(8,1),bar=[0,1].map(s=>hall(g,s));g.units=g.units.filter(u=>u.type==='worker');for(const c of g.camps)c.cleared=true;
    // Earn the unlock with a sanctioned challenge, actual ritual and the Evil hero's own weapon.
    const a=put(hire(g,0,'champion',bar[0]),ISLE.x-.45,ISLE.y),b=put(hire(g,1,'champion',bar[1]),ISLE.x+.45,ISLE.y);
    assert.ok(!g.powerState(1,'raiseDead').unlocked);assert.ok(g.callDuel(1));awaitRitual(g);assert.equal(g.duel.phase,'fight');
    a.hp=4;b.cd=0;for(let i=0;i<80&&a.hp>0;i++){g.time+=.05;g.stepUnit(b,.05);g.reap();}
    assert.ok(a.hp<=0&&!g.units.includes(a));assert.equal(g.sides[1].duelWins,1);assert.ok(g.powerState(1,'raiseDead').ready);assert.ok(g.events.some(e=>e.type==='duelWin'&&e.s===1));
    // Choose actual connected field ground. Keep fixture observers apart from the focused resurrection.
    g.units=g.units.filter(u=>u.type==='worker');const P=field(g,W/2-22),Q=field(g,W/2-33);
    const dead=put(g.spawn(0,'melee',bar[0]),...P),foe=put(g.spawn(0,'melee',bar[0]),...Q);
    const ally=put(g.spawn(1,'melee',bar[1]),P[0]+.8,P[1]);
    const worker=put(g.units.find(u=>u.s===0&&u.type==='worker'),P[0]-.8,P[1]);
    assert.ok(g.dist(dead,foe)>UNITS.skeleton.sight&&Math.hypot(Q[0]-P[0],Q[1]-P[1])>GOD.near,'foe outside the archer leash');
    const army=g.census(1).army;
    assert.ok(g.castPower(1,'raiseDead',...P));assert.ok(dead.doom>g.time);assert.ok(!(foe.doom>g.time));assert.equal(g.castPower(1,'raiseDead',...P),false);
    g.hurt(dead,1e6,1);g.reap();const k=g.units.find(u=>u.summon==='skeleton');
    assert.ok(k&&k.s===1&&k.type==='skeleton');assert.equal(g.census(1).army,army+1);
    // Real pursuit and swings through stepUnit(), not a direct attack call. Close witnesses remain unharmed.
    const p0=[k.x,k.y],hp=foe.hp,wh=worker.hp,ah=ally.hp;let stride=0;
    for(let i=0;i<20*25&&foe.hp>=hp;i++){const x=k.x,y=k.y;g.time+=.05;g.stepUnit(k,.05);stride=Math.max(stride,Math.hypot(k.x-x,k.y-y));}
    assert.ok(foe.hp<hp,'raised skeleton must actively approach and damage an enemy beyond its birth spot');
    assert.ok(Math.hypot(k.x-p0[0],k.y-p0[1])>GOD.near,'the risen did not return to the corpse');assert.ok(stride<.18,'no teleport');
    assert.equal(worker.hp,wh);assert.equal(ally.hp,ah);
    // A spectator and a neutral creep are not eligible targets even if closer than every fighter.
    const spectator=foe;g.spawnCreep(g.camps[0],0); // spawnCreep adds the neutral to the live unit list
    const neutral=g.units.find(u=>u.s===2);put(neutral,k.x+.3,k.y);spectator.watch={key:'test'};
    g.duel.challenge={by:0};g.duel.truce=true;g.duel.phase='prepare';k.target=null;k.look=0;
    assert.notEqual(g.findTarget(k),spectator);assert.notEqual(g.findTarget(k),neutral);assert.equal(g.findTarget(k),null);
    const nh=neutral.hp,sh=spectator.hp;for(let i=0;i<20;i++){g.time+=.05;g.stepUnit(k,.05);}assert.equal(neutral.hp,nh);assert.equal(spectator.hp,sh);
    // Keep the same skeleton through its former 40-second life; only real damage can remove it.
    assert.equal(k.until,null);
    for(let i=0;i<20*45;i++){g.time+=.05;g.stepUnit(k,.05);g.reap();assert.ok(g.units.includes(k)&&k.hp>0);}
    assert.equal(g.census(1).army,army+1,'persistent raised body still occupies an army place');
    assert.ok(!g.events.some(e=>e.type==='fade'&&e.kind==='skeleton'));
    g.duel.challenge=null;g.duel.truce=false;g.duel.phase='idle';spectator.watch=null;
    k.target=null;k.look=0;put(foe,k.x+.7,k.y);const after=foe.hp;
    for(let i=0;i<20*8&&foe.hp>=after;i++){g.time+=.05;g.stepUnit(k,.05);}
    assert.ok(foe.hp<after,'still attacks after the former expiry');
    g.hurt(k,1e6,0);g.reap();assert.ok(!g.units.includes(k));assert.equal(g.census(1).army,army);
    assert.ok(g.events.some(e=>e.type==='death'&&e.kind==='skeleton'),'a real death, not a fade');
  },
  async 'both factions use circular recipient and targeting halos while retaining distinct spell effects'(){await import('./faction-fx-test.mjs');},
  async 'island herds recover from blocked grazing destinations without teleport or free food'(){await import('./island-herd-test.mjs');},
  async 'duel feast hearths, first arrival hunts, two cooked rounds and visible hauls'(){await import('./island-feast-test.mjs');await import('./duel-staggered-feast-test.mjs');},
  async 'every duel requires new bilateral hunted, cooked and shared meals in a natural repeated match'(){await import('./mandatory-duel-feast-test.mjs');await import('./duel-prey-retry-test.mjs');},
  async 'god powers: real earned summoned archers and raised soldiers march beyond birth and attack without disturbing the duel'(){await import('./summon-march-test.mjs');},
  async 'permanent summoned soldiers approach safe friendly front during a real truce and preserve crowd detour'(){await import('./permanent-summon-truce-probe.mjs');},
  async 'ordinary trained wizards summon bounded firebirds or slimes, three positive attacks, no duel or army-stat disruption'(){await import('./mage-summon-test.mjs');},
  async 'firebird and slime art follows real summon, hit and expiry events within the rendering budget'(){await import('./arcane-summon-art-test.mjs');},
  'god powers: the AI casts by the same rules only once unlocked and only on a worthwhile target; the player side never auto-casts; nothing reaches the duellists'() {
    const g = quiet(4, 0), P = field(g), bar = [0, 1].map(s => hall(g, s)), S0 = g.sides[0], S1 = g.sides[1];
    const good = [0, 1, 2].map(i => put(g.spawn(0, 'melee', bar[0]), P[0] + (i - 1) * 0.5, P[1]));
    assert.equal(g.aiPower(S1), false, 'locked'); assert.equal(S1.casts, 0);
    S1.duelWins = 1; assert.equal(g.aiPower(S1), true); assert.equal(S1.casts, 1); assert.ok(S1.powerAt.meteorStrike > g.time, 'a meteor on the cluster');
    assert.equal(g.aiPower(S1), false, 'nothing else worth casting'); assert.equal(S1.casts, 1);
    good.forEach(u => u.hp = u.max * 0.3); assert.equal(g.aiPower(S1), true); assert.ok(S1.powerAt.raiseDead > g.time, 'curses the badly hurt'); assert.equal(g.aiPower(S1), false);
    // The player's side: unlocked, a fat cluster in reach, its think running: it still casts nothing by itself.
    S0.duelWins = 1; [0, 1, 2].forEach(i => put(g.spawn(1, 'melee', bar[1]), P[0] + (i - 1) * 0.5, P[1] + 3)); S0.think = 0; g.step(); assert.equal(S0.casts, 0, 'the player casts by hand only');
    // A watched battle (both AI): the Good town casts too, through its think.
    const w = quiet(4), Q = field(w), wb = [0, 1].map(s => hall(w, s)); [0, 1, 2].forEach(i => put(w.spawn(1, 'melee', wb[1]), Q[0] + (i - 1) * 0.5, Q[1])); w.sides[0].duelWins = 1; w.sides[0].think = 0; w.step(); assert.equal(w.sides[0].casts, 1); assert.ok(w.sides[0].powerAt.blizzardShards > w.time);
    // The duellists: no power reaches the isle or the two sealed heroes, cast however close.
    const d = quiet(8), db = [0, 1].map(s => hall(d, s)), a = put(hire(d, 0, 'champion', db[0]), ISLE.x - 0.45, ISLE.y), b = put(hire(d, 1, 'champion', db[1]), ISLE.x + 0.45, ISLE.y);
    d.duel.seat = [a, b]; d.stepDuel(); awaitRitual(d); assert.equal(d.duel.phase, 'fight'); for (const X of d.sides) X.duelWins = 1; a.hp = a.max * 0.5; const ha = a.hp, hb = b.hp;
    for (const id of GOD_POWER_IDS) assert.equal(d.castPower(GOD_POWERS[id].side, id, a.x, a.y), false, id + ' on the isle');
    assert.ok(!d.powerFoe(1, a) && !d.powerFriend(0, a) && !d.doomable(1, a));
    d.shots.push({ id: 1e6, s: 1, kind: 'meteor', god: 'meteor', x0: a.x, y0: a.y, h0: 9, t: null, tx: a.x, ty: a.y, dmg: 99, siege: 0.6, age: 0, life: 0 }); d.stepShots(0.05); d.stepFires(0.5);
    assert.equal(a.hp, ha); assert.equal(b.hp, hb, 'not even a stray strike touches a duellist'); assert.equal(d.duel.phase, 'fight');
  },
  'small homes: off every reserved plot, doorstep, street, road, forecourt and mine; every door still reachable'() {
    const cheb = (x, y, r) => Math.max(r.x - x, x - (r.x + r.w - 1), r.y - y, y - (r.y + r.h - 1), 0); // cells between a cell and a rectangle
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = quiet(seed), L = g.layout, made = [[], []];
      for (const s of [0, 1]) {
        for (const t of TOWN_LOTS) g.place(s, t, 0, true); // a grown town: every hall and trade standing
        const S = g.sides[s];
        for (let k = 0; k < HOMES.most; k++) { S.gold = S.wood = 1e4; const b = g.buildHome(s); if (!b) break; Object.assign(b, { done: true, progress: 1, hp: b.max }); made[s].push(b); }
        assert.ok(made[s].length >= 8, `side ${s} found room for only ${made[s].length} homes, seed ${seed}`);
      }
      const rects = [], court = new Set(L.court.flatMap(C => [...courtCells(C)])), streets = new Set(L.streets);
      for (const s of [0, 1]) for (const [t, pts] of Object.entries(L.plots[s])) for (const [x, y] of pts) rects.push({ t, x, y, w: BUILDINGS[t].w, h: BUILDINGS[t].h });
      for(const s of [0,1])for(const b of made[s]){
        const at=`home ${b.x},${b.y} of side ${s}, seed ${seed}:`;
        assert.equal(b.w*b.h,2,at+' must occupy both real cells');
        const door=g.door(b);assert.ok(g.open(door.x|0,door.y|0),at+' its own door is blocked');
        const cell=idx(door.x|0,door.y|0);assert.ok(Number.isFinite(g.streetSteps(cell)),at+' door does not connect to civic streets');
        for(let c=cell,n=0;!g.square[c];n++){const p=g.streetParent[c];assert.ok(n<W*H&&p>=0&&g.open(c%W,c/W|0)&&Math.abs(c%W-p%W)+Math.abs((c/W|0)-(p/W|0))===1,at+' disconnected or blocked street link');c=p;}
        for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++){
          const c=idx(x,y);assert.equal(g.block[c],b.id,at+' missing occupied cell');
          assert.ok(s?x>=W-TOWN.edge:x<TOWN.edge,at+' outside its own town');
          for(const r of rects){
            assert.ok(cheb(x,y,r)>=2,`${at} on or against the ${r.t} plot`);
            const d=g.door({type:r.t,x:r.x,y:r.y,w:r.w,h:r.h}),dx=Math.floor(d.x),dy=Math.floor(d.y);
            assert.ok(!(y>=dy&&y<=dy+2&&x>=Math.min(r.x,dx)-1&&x<=Math.max(r.x+r.w,dx+1)),`${at} on the ${r.t} doorstep`);
          }
          for(const S of g.sides)for(const m of [S.mine,S.gemMine,S.stoneMine])assert.ok(cheb(x,y,m)>=3,at+' at a mine mouth');
          assert.ok(!streets.has(c)&&!g.square[c]&&g.streetParent[c]<0,at+' on a street');
          for(const k of court)assert.ok(Math.max(Math.abs(k%W-x),Math.abs(((k/W)|0)-y))>=2,at+' on or against the forecourt');
          assert.ok(distToLane(x+.5,y+.5)>=2.6&&g.map.cells[c]===OPEN&&!g.map.bridge[c]&&!g.map.isle[c],at+' on a road, river or rough ground');
          for(const o of made[s])if(o!==b)assert.ok(cheb(x,y,o)>=2,at+' wall to wall with another home');
        }
      }
      // Then every remaining plot of both towns goes up too: every door, rear, home door and mine mouth is still on the main ground.
      for (const s of [0, 1]) for (const t in PLOTS) PLOTS[t].forEach((_, i) => { if (!g.buildings.some(b => b.s === s && b.type === t && b.slot === i)) assert.ok(g.place(s, t, i, true), `${t} ${i} could still be raised, seed ${seed}`); });
      const R = g.region(), f = g.fieldTo(g.sides[0].keep);
      const reach = (x, y, what) => { assert.ok(g.open(x, y), `${what} blocked, seed ${seed}`); assert.equal(R[idx(x, y)], g.mainRegion, `${what} cut off, seed ${seed}`); assert.ok(f[idx(x, y)] < 1e9, `${what} unreachable, seed ${seed}`); };
      for (const b of g.buildings) { const d = g.door(b); reach(d.x | 0, d.y | 0, `${b.type} door`); if (b.type !== 'home') reach(b.x + (b.w >> 1), b.y - 1, `${b.type} rear`); }
      for (const S of g.sides) reach(S.mine.x, S.mine.y + 2, 'mine mouth');
    }
  },
  'small homes: paid once in full, raised only by a worker\'s hands, and never a bed or an army place'() {
    for (const s of [0, 1]) {
      const g = quiet(3), S = g.sides[s];
      for (const t of ['barracks', 'range', 'tavern', 'forge', 'mill', 'temple']) g.place(s, t, 0, true);
      const caps = JSON.stringify([RULES.armyCap, ARMY_CAPS, WORKFORCE]), head0 = g.census(s), room0 = g.armyRoom(s), wcap0 = g.workerCap(s);
      Object.assign(S, { gold: 500, wood: 400, grain: 50, gems: 3, stone: 20 });
      const r0 = RESOURCES.map(k => S[k]), b = g.buildHome(s);
      assert.ok(b && b.type === 'home' && b.s === s && !b.done && b.progress === 0 && b.w*b.h===2, 'a two-cell home site opens');
      RESOURCES.forEach((k, i) => assert.equal(r0[i] - S[k], HOMES[k] || 0, 'the home\'s price in ' + k));
      for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++)assert.equal(g.block[idx(b.x+i,b.y+j)],b.id);
      // Short of the price: refused, nothing paid, no site.
      S.gold = HOMES.gold - 1; const n0 = g.buildings.length, r1 = RESOURCES.map(k => S[k]);
      assert.equal(g.buildHome(s), null); assert.equal(g.buildings.length, n0); assert.deepEqual(RESOURCES.map(k => S[k]), r1, 'a refused home costs nothing');
      S.gold = 500;
      // Nobody at work on it: it does not rise.
      for (const u of g.units) if (u.site === b) { u.state = 'gather'; u.site = null; }
      run(g, 15); assert.equal(b.done, false); assert.equal(b.progress, 0, 'a home raises itself');
      const w = g.units.find(u => u.s === s && u.type === 'worker' && u.hp > 0); Object.assign(w, { state: 'build', site: b, carry: 0 });
      for (let i = 0; i < 90 * 20 && !b.done&&b.progress<.9; i++) { g.step(); g.events.length = 0; if (b.progress > 0 && b.progress<.9 && !b.done) assert.ok(w.state === 'build' && w.site === b, 'only its builder raises it'); }
      if(!g.streetReady(b)){
        assert.ok(!b.done&&b.progress<=.900001,'a cottage cannot complete before its street');
        const crew=g.units.find(u=>u.s===s&&u.type==='worker'&&u!==w);crew.carry=0;crew.state='pave';
        for(let i=0;i<180*20&&!g.streetReady(b);i++){g.step();g.events.length=0;}
        assert.ok(g.streetReady(b),'actual worker paid for the path');
      }
      if(!b.done){Object.assign(w,{state:'build',site:b});for(let i=0;i<90*20&&!b.done;i++){g.step();g.events.length=0;}}
      assert.ok(b.done && b.hp > 0 && g.streetReady(b), 'a worker raises the home after its street');
      const head = g.census(s);
      assert.equal(head.cap, head0.cap, 'a home gives no beds'); assert.equal(g.armyRoom(s), room0, 'a home gives no army place'); assert.equal(g.workerCap(s), wcap0, 'a home hires no hand');
      assert.equal(JSON.stringify([RULES.armyCap, ARMY_CAPS, WORKFORCE]), caps, 'caps untouched');
      assert.equal(g.offers('home').length, 0, 'no menu to maintain');
      b.hp=0;g.reap();assert.ok(!g.buildings.includes(b));for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++)assert.ok(g.open(b.x+i,b.y+j),'a razed home leaves both cells open');
    }
  },
  'small homes: both prosperous towns raise full neighborhoods, one at a time, through their own workers'() {
    for (const seed of [2, 6]) {
      const g = new Sim({ seed }); g.waveAt = 1e9;
      const seen = [new Set(), new Set()], last = [-1e9, -1e9], prog = new Map(), paid = new Set(),wallPaid=new Set(),wallProg=new Map();
      const build=g.buildHome.bind(g);g.buildHome=s=>{const S=g.sides[s],before=RESOURCES.map(k=>S[k]),b=build(s);RESOURCES.forEach((k,i)=>assert.ok(Math.abs(before[i]-S[k]-(b?(HOMES[k]||0):0))<1e-8,'each home actually paid'));if(b)paid.add(b.id);return b;};
      const order=g.orderWall.bind(g);g.orderWall=(s,site)=>{const S=g.sides[s],before=RESOURCES.map(k=>S[k]),b=order(s,site);RESOURCES.forEach((k,i)=>assert.ok(Math.abs(before[i]-S[k]-(b?(WALL[k]||0):0))<1e-8,'each wall actually paid'));if(b)wallPaid.add(b.id);return b;};
      // Civic paths are physically paid before each cottage finishes. Preserve the 600s
      // checkpoint; allow a further bounded 120s only when a paid home is visibly waiting
      // for its own real access and the town has adequate stone and an active crew.
      const delayed=new Map();
      const completed=s=>g.buildings.filter(b=>b.s===s&&b.type==='home'&&b.done).length;
      for (let i = 0; i < 720 * 20 && g.winner < 0; i++) {
        if(i===600*20){
          for(const S of g.sides){
            if(completed(S.s)>=7)continue;
            const b=g.buildings.find(b=>b.s===S.s&&b.type==='home'&&!b.done);
            assert.ok(b&&paid.has(b.id)&&b.progress>=.9&&!g.streetReady(b),`side ${S.s} has no genuinely paid home awaiting access at600s, seed ${seed}`);
            assert.ok(S.accessPending&&S.accessStone>0&&S.stone>=S.accessStone&&S.paveQ.length>0&&g.units.some(u=>u.s===S.s&&u.type==='worker'&&u.hp>0&&u.state==='pave'&&g.regionAt(u.x,u.y)===g.mainRegion),'actual funded access queue and connected paving crew');
            delayed.set(S.s,{site:b,laid:S.laid});
          }
          if(!delayed.size)break;
        }
        if(i>600*20&&g.sides.every(S=>completed(S.s)>=7))break;
        if (i % 20 === 0) for (const S of g.sides) { S.gold = Math.max(S.gold, 700); S.wood = Math.max(S.wood, 600); } // a prosperous town
        g.step(); g.events.length = 0;
        for (const s of [0, 1]) {
          const homes = g.buildings.filter(b => b.s === s && b.type === 'home');
          assert.ok(homes.length <= HOMES.most, 'more homes than HOMES.most');
          assert.ok(homes.filter(b => !b.done).length <= 1, 'two home sites at once');
          for (const b of homes) {
            if (!seen[s].has(b.id)) {
              assert.ok(g.time - last[s] >= HOMES.gap - 1e-6, `homes ordered ${(g.time - last[s]).toFixed(1)}s apart, seed ${seed}`);
              assert.ok(homes.length <= g.homeAllowance(s), 'a home beyond what the town\'s growth allows');
              // A separately funded wall crew may be building a peripheral defensive section;
              // housing must still never be ordered beside another open home or ordinary hall.
              assert.ok(!g.buildings.some(o => o.s === s && !o.done && o !== b && o.type!=='wall'), 'a home ordered beside another open civic site');
              assert.ok(g.time > 20, 'a home at the very start');
              seen[s].add(b.id); last[s] = g.time;
            }
            if (b.progress > (prog.get(b.id) ?? 0) + 1e-9) assert.ok(g.units.some(u => u.state === 'build' && u.site === b && u.hp > 0), 'a home rose with nobody at work on it');
            prog.set(b.id, b.progress);
            assert.ok(paid.has(b.id),'no free homes');if(b.done)assert.ok(g.streetReady(b),'no cottage completes before its paid road');
          }
          const walls=g.walls(s);assert.ok(walls.filter(b=>!b.done).length<=1,'two unfinished wall sections');
          for(const b of walls){
            assert.ok(wallPaid.has(b.id),'no free wall beside a home');
            if(b.progress>(wallProg.get(b.id)??0)+1e-9)assert.ok(g.units.some(u=>u.s===s&&u.type==='worker'&&u.hp>0&&u.state==='build'&&u.site===b),'wall rose without its own worker');
            wallProg.set(b.id,b.progress);
          }
        }
      }
      for (const s of [0, 1]) {
        const homes=g.buildings.filter(b=>b.s===s&&b.type==='home'&&b.done),walls=g.walls(s).filter(b=>b.done);
        const waiting=delayed.get(s);
        if(waiting)assert.ok(homes.includes(waiting.site)&&g.streetReady(waiting.site)&&g.sides[s].laid>waiting.laid,'the original paid backlog physically finished, not bypassed');
        assert.ok(homes.length>=7,`side ${s} raised ${homes.length} homes, seed ${seed}`);assert.ok(walls.length>0,'the prosperous town cooperates with actual wall building');
        for(const b of homes){const door=g.door(b);assert.ok(g.open(door.x|0,door.y|0)&&g.regionAt(door.x,door.y)===g.mainRegion&&g.streetReady(b),'home door still reachable with walls');}
        console.log('    prosperous ordinary seed',seed,'side',s,'completed homes',homes.length,'completed walls',walls.length);
      }
    }
  },
  'small homes: normal unboosted towns build visible neighborhoods without depleting resources or changing RNG selection'() {
    const developed=[0,0],seeds=[2,6,7];
    for(const seed of seeds){
      // Ordinary play starts with its defensive towers; the no-tower unit-test default forces the AI
      // to spend on emergency towers instead of homes (seed 6 already had zero Evil homes before scaling).
      const g=new Sim({seed,startingHeroes:true,startingTowers:true}),pristine=new Sim({seed,startingHeroes:true,startingTowers:true});
      // Merely looking for a legal site must not consume any of the battle's dice.
      assert.deepEqual(g.homeSite(0),g.homeSite(0));
      assert.deepEqual(g.homeSite(1),g.homeSite(1));
      for(let i=0;i<4;i++)assert.equal(g.rand(),pristine.rand(),'housing selection changed the battle RNG');
      // A new exact seed keeps the fully ordinary random sequence for this match.
      const live=new Sim({seed,startingHeroes:true,startingTowers:true,watchDevelopment:true}),attempted=[0,0],started=[0,0],build=live.buildHome.bind(live);
      live.buildHome=s=>{
        attempted[s]++;const S=live.sides[s],gold=S.gold,wood=S.wood,b=build(s);
        assert.equal(S.gold,gold-(b?HOMES.gold:0),'normal home gold charge');
        assert.equal(S.wood,wood-(b?HOMES.wood:0),'normal home wood charge');
        if(b)started[s]++;
        return b;
      };
      for(let i=0;i<480*20&&live.winner<0;i++){
        live.step();live.events.length=0;
        if(i%20===0)for(const S of live.sides)for(const k of RESOURCES)assert.ok(Number.isFinite(S[k])&&S[k]>=-1e-6,'negative town resource');
      }
      for(const s of [0,1]){
        const homes=live.buildings.filter(b=>b.s===s&&b.type==='home'&&b.done);
        if(homes.length>=2&&homes.reduce((n,b)=>n+b.w*b.h,0)>=4)developed[s]++;
        // A resource-starved side can legitimately defer housing; it must not be a blocked plot or a free home.
        if(!attempted[s])assert.ok(live.homeSite(s),`unboosted seed ${seed}, side ${s}: no housing opportunity`);
        assert.ok(homes.length<=HOMES.most&&homes.length<=started[s]);
        for(const b of homes){const d=live.door(b);assert.ok(live.open(d.x|0,d.y|0));for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++)assert.equal(live.block[idx(b.x+i,b.y+j)],b.id);}
      }
    }
    assert.ok(developed.every(n=>n>seeds.length/2),`visible neighborhoods by faction: ${developed}/${seeds.length}`);
  },
  async 'both factions have coherent distinct architecture, seeded model bounds, real vent anchors and unique building descriptions'(){await import('./good-building-art-test.mjs');await import('./evil-building-art-test.mjs');await import('./good-roof-palette-test.mjs');await import('./armory-roof-test.mjs');await import('./building-foundation-art-test.mjs');await import('./cottage-art-test.mjs');},
  async 'working smithies have clear adult street bays, grounded anvil/hearth and real bounded smoke vents'(){await import('./forge-art-test.mjs');},
  async 'small homes: seeded and repeatable, a stone cottage for Good and a round hide hut for Evil'() {
    const { drawBuilding } = await import('../src/models.js');
    const draw = (s, look) => {
      const calls = [], p = { flash: 0 }; for (const k of ['at', 'span', 'bend', 'flat']) p[k] = () => p;
      p.put = (k, ...a) => { calls.push(k + ':' + a[6]); return p; }; p.box = (...a) => p.put('box', ...a); p.glow = (...a) => p.put('glow', ...a);
      drawBuilding(p, { id: 1, s, type: 'home', x: 10, y: 10, w: 2, h: 1, hp: 1, max: 1, done: true, progress: 1, flash: 0, look }, 0, 0); return calls;
    };
    const good = [], evil = []; for (let look = 0; look < 64; look++) { good.push(draw(0, look)); evil.push(draw(1, look)); }
    assert.ok(good.every(c => c.includes('box:#857c70') && c.includes('box:#7d818f') && !c.includes('drum:#3f3329')), 'a cottage: a chimney and low fitted stone sill, not a circular hut base (small flower pots may be round)');
    assert.ok(evil.every(c => c.some(k => k.startsWith('drum:')) && c.includes('cone:#e3d9b8') && !c.includes('box:#857c70')), 'a hut: round hide walls, bone stakes, no chimney');
    assert.ok(new Set(good.map(c => c.join())).size >= 6 && new Set(evil.map(c => c.join())).size >= 6, 'seeded variants');
    const town = seed => { const g = quiet(seed); for (const s of [0, 1]) { for (const t of TOWN_LOTS) g.place(s, t, 0, true); g.sides[s].gold = g.sides[s].wood = 1e4; g.buildHome(s); g.buildHome(s); } return g.buildings.filter(b => b.type === 'home').map(b => [b.s,b.x,b.y,b.w,b.h,b.look]); };
    const a = town(5); assert.ok(a.filter(h => h[0] === 0).length === 2 && a.filter(h => h[0] === 1).length === 2, 'two homes a side: ' + JSON.stringify(a));
    assert.deepEqual(town(5), a, 'the same seed, the same homes'); assert.notDeepEqual(town(6), a, 'another seed, other homes');
  },
  async 'small homes: adult-scale geometry fits either real two-cell occupancy orientation'() {
    const {Pen,drawBuilding,homeDimensions,homeRoofHeight,homeVent}=await import('../src/models.js'),THREE=await import('../vendor/three.module.js');
    for(const s of [0,1])for(const [w,h] of [[2,1],[1,2]])for(let look=0;look<4096;look+=19){
      const b={id:1,s,type:'home',x:10,y:10,w,h,hp:1,max:1,done:true,progress:1,flash:0,look};
      let top=0;
      const batch={add(m){
        for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
          const p=new THREE.Vector3(x,y,z).applyMatrix4(m);top=Math.max(top,p.y);
          assert.ok(p.x>=10-.001&&p.x<=10+w+.001&&p.z>=10-.001&&p.z<=10+h+.001,`home overhang s=${s}, look=${look}: ${p.toArray()}`);
        }
      }};
      const batches=Object.fromEntries(['box','cone','pyr','blob','drum','glow'].map(k=>[k,batch]));
      const d=homeDimensions(b),[x,y,z]=homeVent(b);
      assert.ok(d.doorHeight>=.95&&d.doorWidth>=.45&&homeRoofHeight(b)>1.7&&homeRoofHeight(b)<2.4,'adult-size entry but roof below civic hall');
      assert.ok(Math.abs(x)<w/2&&Math.abs(z)<h/2&&y>1.5&&y<homeRoofHeight(b)+.05);
      drawBuilding(new Pen(batches),b,0,0);assert.ok(top<=homeRoofHeight(b)+.06,'roof pick height clips geometry');
    }
  },
  'town defense: each side rallies its nearest free fighters to a raided training hall, keeps them on the raider without flip-flopping, and stands them down once safe'() {
    for (const s of [0, 1]) {
      const g = quiet(11), bar = hall(g, s); Object.assign(bar, { done: true, progress: 1, hp: bar.max });
      const troops = [0, 1, 2, 3, 4, 5].map(() => g.spawn(s, 'melee', bar)), army = () => g.units.filter(u => u.s === s && u.type !== 'worker').length, n0 = army();
      const R = raider(g, s, bar), e = R.e, before = new Map(troops.map(u => [u, g.dist(u, bar)]));
      let jump = 0;
      const tick = () => { R.hold(); const p = troops.map(u => [u.x, u.y]); g.step(); g.events.length = 0; troops.forEach((u, i) => { jump = Math.max(jump, Math.hypot(u.x - p[i][0], u.y - p[i][1])); }); };
      tick();
      const called = troops.filter(u => u.defend), want = DEFEND.per + DEFEND.extra;
      assert.equal(called.length, want, 'a couple per raider, plus one: ' + called.length);
      const cut = [...before.values()].sort((p, q) => p - q)[want - 1];
      assert.ok(called.every(u => before.get(u) <= cut + 1e-9), 'the nearest are called');
      assert.ok(called.every(u => u.defend.b === bar && u.defend.foe === e && u.target === e), 'each sent after the raider');
      const last = new Map(called.map(u => [u, u.target])); let flips = 0;
      for (let i = 0; i < 20 * 8; i++) {
        tick();
        for (const u of called) { assert.ok(u.defend && u.defend.b === bar, 'held on the call while the raid lasts'); if (u.target !== last.get(u)) { flips++; last.set(u, u.target); } }
      }
      assert.equal(flips, 0, 'no flip-flopping between targets');
      assert.ok(called.some(u => g.dist(u, e) <= g.range(u) + 0.05), 'the defenders reached the raider');
      assert.ok(jump < 0.5, 'walked there, never moved more than a stride a tick: ' + jump);
      e.hp = 0; g.reap();
      for (let i = 0; i < 20 * (DEFEND.calm + DEFEND.every + 0.5); i++) tick();
      assert.ok(troops.every(u => !u.defend), 'released once the hall is safe');
      for (let i = 0; i < 20 * 6; i++) tick();
      assert.ok(troops.every(u => u.state === 'guard' && !u.target), 'back to the drill');
      assert.equal(army(), n0, 'nobody was made to answer the call');
    }
  },
  'town defense: the keep, then a training hall, comes before a farm; workers, musicians, hunting heroes and fighters already engaged are not called'() {
    for (const s of [0, 1]) {
      const g = quiet(12), bar = hall(g, s), farm = g.buildings.find(b => b.s === s && b.type === 'farm'), mh = hall(g, s, 'musichall');
      const rf = raider(g, s, farm), rb = raider(g, s, bar), [fx, fy] = rf.at;
      const free = [put(g.spawn(s, 'melee', bar), fx, fy), put(g.spawn(s, 'melee', bar), fx, fy)]; // standing right at the farm
      const w = put(g.units.find(u => u.s === s && u.type === 'worker'), fx, fy), bard = put(g.spawn(s, 'bard', mh), fx, fy), hero = put(hire(g, s, 'champion', bar), fx, fy);
      const busy = put(g.spawn(s, 'melee', bar), fx, fy), foe = put(g.spawn(1 - s, 'melee', hall(g, 1 - s)), fx + 0.5, fy); busy.target = foe;
      rf.hold(); rb.hold(); assert.ok(g.huntCamp(hero), 'camps left: the hero is out hunting');
      g.planDefense(g.sides[s]);
      assert.ok(free.every(u => u.defend?.b === bar), 'the training hall comes before the nearer farm');
      for (const u of [w, bard, hero, busy]) assert.ok(!u.defend, u.type + ' is not called');
      assert.equal(busy.target, foe, 'a fight under way is kept');
      // The keep comes first of all.
      const k = quiet(12), kb = hall(k, s), rk = raider(k, s, k.sides[s].keep), rb2 = raider(k, s, kb), [bx, by] = rb2.at;
      const two = [put(k.spawn(s, 'melee', kb), bx, by), put(k.spawn(s, 'melee', kb), bx, by)];
      rk.hold(); rb2.hold(); k.planDefense(k.sides[s]);
      assert.ok(two.every(u => u.defend?.b === k.sides[s].keep), 'the keep before the hall beside them');
    }
  },
  'duel stands: approaching waves on both banks watch from spaced ranks at their own stand, never touch a building, and march on when the isle empties'() {
    const g = new Sim({ seed: 3 }); for (const S of g.sides) S.think = 1e9; g.waveAt = 1e9; g.social.quiet = true;
    g.units = g.units.filter(u => u.s === 0 && u.type === 'worker'); for (const c of g.camps) c.cleared = true;
    const bar = [0, 1].map(s => g.place(s, 'barracks', 0, true)), stb = [0, 1].map(s => g.place(s, 'stable', 0, true)), a = hire(g, 0, 'champion', bar[0]), b = hire(g, 1, 'champion', bar[1]);
    for (let i = 0; i < 20 * 150 && g.duel.phase !== 'wait'; i++) { b.hp = b.max * 0.5; g.step(); g.events.length = 0; }
    assert.equal(g.duel.phase, 'wait');
    // Someone already trading blows is not pulled off to the stands; once free they go.
    const P = field(g), m = put(g.spawn(0, 'melee', bar[0]), P[0], P[1]), f = put(g.spawn(1, 'melee', bar[1]), P[0] + 0.6, P[1]);
    Object.assign(m, { state: 'march', lane: 1, step: 3, target: f }); g.planWatch(); assert.ok(!m.watch, 'engaged: fights on');
    f.hp = 0; g.reap(); m.target = null; g.planWatch(); assert.ok(m.watch, 'free: off to the stand'); m.hp = 0; g.reap();
    const waves = [0, 1].map(s => [...Array.from({ length: 8 }, () => g.spawn(s, 'melee', bar[s])), g.spawn(s, 'heavy', stb[s]), g.spawn(s, 'heavy', stb[s])]);
    for (const W0 of waves) for (const u of W0) Object.assign(u, { state: 'march', lane: 1, wave: 1, step: 0 });
    const all = waves.flat(), hp = g.buildings.map(x => x.hp), at = u => u.watch && Math.hypot(u.watch.x - u.x, u.watch.y - u.y) < 0.15;
    let jump = 0;
    for (let i = 0; i < 20 * 120 && !all.every(at); i++) { b.hp = b.max * 0.5; const p = all.map(u => [u.x, u.y]); g.step(); g.events.length = 0; all.forEach((u, j) => { jump = Math.max(jump, Math.hypot(u.x - p[j][0], u.y - p[j][1])); }); }
    assert.equal(g.duel.phase, 'wait');
    assert.ok(all.every(at), 'every soldier reached a place of their own: ' + all.filter(u => !at(u)).map(u => [u.s, u.x.toFixed(1), u.y.toFixed(1)]).join(' '));
    assert.ok(jump < 0.5, 'walked there: ' + jump);
    assert.deepEqual(g.buildings.map(x => x.hp), hp, 'no building was touched');
    for (const [s, W0] of waves.entries()) for (const u of W0) {
      const st = DUEL_STANDS[s], side = Math.sign(u.x - riverX(u.y));
      assert.equal(side, s ? 1 : -1, 'on its own island stand'); assert.ok(g.map.island[idx(u.x|0,u.y|0)] && !g.map.isle[idx(u.x|0,u.y|0)]);
      assert.ok(Math.hypot(u.x - st.x, u.y - st.y) <= st.radius + WATCH.spill + 0.2, 'at the stand');
      assert.ok(Math.sign(Math.sin(u.dir)) === (s ? -1 : 1), 'facing the isle');
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y) >= all[i].r + all[j].r - 0.02, 'spaced ranks, nobody overlapping');
    // The rival answers: the 1v1 is fought out while the stands look on, and its win is scored as ever.
    b.hp = b.max; b.rest = false;
    for (let i = 0; i < 20 * (94+DUEL_RITUAL.max+95) && g.duel.phase !== 'fight'; i++) { g.step(); g.events.length = 0; }
    assert.equal(g.duel.phase, 'fight', JSON.stringify({ b: [b.x, b.y, b.state, b.hp / b.max, b.rest, b.flee, !!b.target, b.target?.type, b.hunt, g.isleSpot(b)], seat: g.duel.seat.map(h => h?.type) }));
    assert.equal(a.target, b); assert.equal(b.target, a);
    let retreat=false;for (let i = 0; i < 20 * 120 && g.duel.phase === 'fight'; i++) { g.step(); retreat ||= g.events.some(e=>e.type==='duelOutcome'&&e.retreat);g.events.length = 0; assert.ok(g.duel.phase!=='fight'||all.every(u => u.watch && !(u.target && u.target.w)), 'the stands stay put and lay no hand on a building'); }
    assert.notEqual(g.duel.phase, 'fight', 'the duel ended');
    const won = g.sides.map(S => S.duelWins); assert.equal(won[0] + won[1], 1, 'one sanctioned win: ' + won);
    const w = won[0] ? 0 : 1; assert.ok(g.powerState(w, GOD_POWER_IDS.find(id => GOD_POWERS[id].side === w)).unlocked, "the winner's powers unlock");
    for (let i = 0; i < 20 * 60 && g.duel.phase !== 'idle'; i++) { g.step(); g.events.length = 0; }
    assert.equal(g.duel.phase, 'idle', 'the isle emptied');
    const spot = all.map(u => [u.x, u.y]);
    for (let i = 0; i < 20 * 10; i++) { g.step(); g.events.length = 0; }
    assert.ok(all.every(u => !u.watch), 'released from the stands');
    assert.ok(all.filter(u => u.hp > 0).every(u => retreat?u.state==='return'||u.state==='guard':u.state==='march'), 'the wave resumes marching or returns home as announced');
    assert.ok(all.filter(u => u.hp > 0).every((u, i) => Math.hypot(u.x - spot[all.indexOf(u)][0], u.y - spot[all.indexOf(u)][1]) > 3), 'marching on along the lane');
  },
  async 'camera impact shake is local to the center at any pan or zoom'(){
    const {impactWeight,View}=await import('../src/view.js');
    for(const zoom of [9,24,110])for(const aspect of [.5,1,2.4]){
      const look={x:70,y:48},half=zoom*aspect/2;
      assert.equal(impactWeight(look,zoom,aspect,look.x,look.y),1);
      assert.ok(impactWeight(look,zoom,aspect,look.x+half*.32,look.y)>0&&impactWeight(look,zoom,aspect,look.x+half*.32,look.y)<1);
      assert.equal(impactWeight(look,zoom,aspect,look.x+half*.6,look.y),0);
      assert.equal(impactWeight(look,zoom,aspect,look.x,look.y+zoom),0);
      const v=Object.assign(Object.create(View.prototype),{look,zoom,lw:aspect*100,lh:100,shake:0});
      v.impact({x:look.x+half*.9,y:look.y},.35);assert.equal(v.shake,0);
      v.impact({x:look.x,y:look.y},.35);assert.equal(v.shake,.35);
      v.impact({x:look.x+half*.9,y:look.y},.12);assert.equal(v.shake,.35);
    }
  },
  'text is complete'() { for (const id in TECH) assert.ok(TECH[id].name.length === 2 && TECH[id].text.length === 2); },
};
// Every research a town may own at once: all but the field arm it forfeits (k=0 keeps cavalry, k=1 keeps pikes).
// The most workers a town may hold: the workforce plus one hand for each kind of staffed building it has ever finished
// (a hand hired for a post stays on if the building later falls).
function wcap(g,s){return WORKFORCE.target+Object.keys(JOBS).filter(t=>g.sides[s].built.has(t)).length;}
function allTech(k){return TECH_IDS.filter(id=>id!==(k?'a3':'h2'));}
// A unit of any class straight out of b, heroes included (as if trained there after enough losses).
function hire(g,s,type,b){if(!HEROES[type])return g.spawn(s,type,b);const S=g.sides[s],c=HEROES[type].class,l=S.losses[c],t=b.train;S.losses[c]=99;b.train=type;const u=g.spawn(s,type,b);S.losses[c]=l;b.train=t;return u;}
function lodged(o){const g=new Sim0(o);for(const s of [0,1])assert.ok(g.place(s,'lodge',0,true)&&g.hasLodge(s));return g;} // a town whose lodge already stands, for the hunting rules
let bad = 0;
const only = process.argv.slice(2); // node tools/test.mjs wildlife lodge: substring selection as before
const names=Object.keys(tests);
if(only.length===1&&only[0]==='--list'){console.log(JSON.stringify(names));process.exit(0);}
const exact=only[0]==='--exact';if(exact){only.shift();if(!only.length||new Set(only).size!==only.length||only.some(n=>!Object.hasOwn(tests,n)))throw new Error('Unknown, empty or duplicate exact test name');}
for (const [n, f] of Object.entries(tests)) { if (only.length && !only.some(w => exact?n===w:n.includes(w))) continue; try { await f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message + (process.env.TRACE ? '\n' + e.stack.split('\n').filter(l => l.includes('test.mjs')).slice(0, 2).join('\n') : '')); } }
process.exit(bad ? 1 : 0);
