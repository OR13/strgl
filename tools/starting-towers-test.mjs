import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {BUILDINGS,RULES} from '../src/data.js';
import {W,H,OPEN,idx,LANES} from '../src/map.js';
function roadDist(L,x,y){let best=Infinity;for(let i=1;i<L.length;i++){const [ax,ay]=L[i-1],[bx,by]=L[i],dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));best=Math.min(best,Math.hypot(x-ax-t*dx,y-ay-t*dy));}return best;}
for(let seed=1;seed<=30;seed++){
  const g=new Sim({seed,wildlife:false}),baseline=new Sim({seed,wildlife:false,startingTowers:false});
  for(const s of [0,1]){
    const S=g.sides[s],ts=g.buildings.filter(b=>b.s===s&&b.type==='tower');
    assert.deepEqual(ts.map(b=>b.slot),[0,1]);
    assert.equal(S.gold,baseline.sides[s].gold);assert.equal(S.wood,baseline.sides[s].wood);
    const f=g.fieldTo(S.keep);
    for(const b of ts){const x=b.x+.5,y=b.y+.5,c=idx(b.x,b.y),door=g.door(b);
      assert(b.done&&b.hp===b.max);assert.equal(g.block[c],b.id);assert.equal(g.map.cells[c],OPEN);assert(g.map.lane[c]>=2.3);
      assert(roadDist(LANES[b.slot?0:1],x,y)<3.5,'correct real-world north or middle lane, both factions');
      assert(roadDist(LANES[b.slot?0:1],x,y)>2.2,'beside not on road');
      assert(g.open(door.x|0,door.y|0)&&f[idx(door.x|0,door.y|0)]<1e9,'tower door remains walkable');
    }
    const coast=g.layout.plots[s].tower.filter(([x,y])=>g.map.terrain.shoreY(x+.5)-(y+.5)<3.6);assert.deepEqual(coast,[g.layout.plots[s].tower[2]],'one harbor tower only');
    assert.equal(g.freeSlot(s,'tower'),2,'coastal plot next, not a duplicate');
    assert.equal(g.guardDmg(ts[0]),BUILDINGS.tower.dmg);
    assert(g.covered(s,g.cx(ts[0])+BUILDINGS.tower.range,g.cy(ts[0])));
  }
}
{
 const g=new Sim({seed:12,wildlife:false}),t=g.buildings.find(b=>b.s===0&&b.type==='tower'),foe=g.spawn(1,'melee',g.place(1,'barracks',0,true)),creep=g.units.find(u=>u.s===2),hero=g.units.find(u=>u.s===1&&u.type==='champion');
 const put=(u,dx)=>Object.assign(u,{x:g.cx(t)+dx,y:g.cy(t)});
 put(foe,3);put(creep,1);put(hero,1.5);hero.isled=true;g.duel.seat[1]=hero;
 t.cd=0;g.stepBuilding(t,.05);assert.equal(g.shots.length,1);assert.equal(g.shots[0].t,foe);assert.equal(g.shots[0].dmg,32);
 g.sides[0].tech.add('t2');assert.equal(g.guardDmg(t),32*1.4);
 const S=g.sides[0],w=g.units.find(u=>u.s===0&&u.type==='worker');t.hp-=30;w.state='repair';w.site=t;put(w,.6);
 const gold=S.gold;for(let i=0;i<120;i++)g.repairBuilding(w,.05);assert.equal(t.hp,t.max);assert(S.gold<gold);
 t.hp=0;g.reap();assert.equal(g.freeSlot(0,'tower'),0);S.gold=1000;S.wood=1000;
 const before=S.gold,b=g.build(0,'tower');assert.equal(b.slot,0);assert(!b.done);assert.equal(before-S.gold,BUILDINGS.tower.gold);
}
console.log('starting towers: 30 seeded road/door checks, symmetric access, unchanged resource grants, attack filters, damage, repairs and paid rebuild passed');
