import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {WALL,REPAIR,BUILDINGS} from '../src/data.js';
import {W,H,idx,PLOTS} from '../src/map.js';
const costKeys=['gold','wood','stone'],wallet=S=>costKeys.map(k=>S[k]),debit=(before,S,cost)=>costKeys.forEach((k,i)=>assert.ok(Math.abs(before[i]-S[k]-(cost[k]||0))<1e-7,k));
const crew=(g,s)=>g.units.filter(u=>u.s===s&&u.type==='worker'&&u.hp>0);
function stallsOpen(g){for(const S of g.sides){for(const t of g.layout.gateStalls[S.s]){assert.ok(g.open(t.front%W,t.front/W|0),'vendor browsing remains accessible through wall expansion');assert.equal(g.regionAt(t.front%W+.5,(t.front/W|0)+.5),g.mainRegion);assert.ok(!g.block[t.cell]&&!g.block[t.front]);}assert.ok(g.gateStreets[S.s].every(c=>g.open(c%W,c/W|0)));}}
function work(g,s,b){
  const S=g.sides[s],ws=crew(g,s);
  for(const u of ws){g.resumeGather(u);u.kind='wood';u.state='gather';u.carry=0;u.cover=0;u.errand=null;u.social=null;u.care=null;}
  g.assignWall(S,ws,g.buildings.filter(b=>b.s===s),null);
  const u=ws.find(u=>u.site===b&&u.state==='build');assert.ok(u,'paid actual wall crew');
  const x=u.x,y=u.y;let walked=0,workTicks=0;
  for(let i=0;i<900&&!b.done;i++){const a=u.x,z=u.y,p=b.progress;g.stepWorker(u,.05);if(b.progress>p)workTicks++;walked+=Math.hypot(u.x-a,u.y-z);}
  assert.ok(b.done&&b.progress===1,'real worker finished actual section');assert.ok(workTicks*.05<=.80&&workTicks*.05>=WALL.time,'workers really labor under one second, no instant completion');stallsOpen(g);assert.ok(walked>.2||Math.hypot(g.cx(b)-x,g.cy(b)-y)<1.5,'walk to work site');
  assert.ok(!S.built.has('wall'));g.resumeGather(u);
  return u;
}
let total=0,adjacent=0,joined=0,gates=[0,0],breaches=[0,0],repairs=[0,0];
for(let seed=1;seed<=20;seed++){
  const g=new Sim({seed,wildlife:false,startingHeroes:false,startingTowers:false,watchDevelopment:false});g.time=200;for(const s of [0,1]){g.place(s,'barracks',0,true);g.place(s,'tavern',0,true);}
  for(const s of [0,1]){
    const S=g.sides[s];S.gold=S.wood=S.stone=1e4;

    const cap=g.census(s).cap,allow=g.homeAllowance(s),before=g.homeReach(s),paths=new Set([...(g.layout.mineTracks||[]).flat(),...(g.layout.forestryTracks||[]).flat(),...(g.layout.millTracks||[]).flat(),...(g.layout.harbor||[]).flatMap(h=>[...(h.track||[]),...(h.boardwalk||[])]),...g.layout.streets]);
    for(let k=0;k<4;k++){
      const site=g.wallSite(s);assert.ok(site,'safe perimeter site seed '+seed+' '+s);
      const n=g.homeReach(s).n,bal=wallet(S);const b=g.orderWall(s,site);
      assert.ok(b&&!b.done&&b.progress===0);assert.ok(g.events.some(e=>e.type==='wallOrdered'&&e.s===s&&e.id===b.id&&e.cell===site.c));debit(bal,S,WALL);assert.ok(!g.open(b.x,b.y)&&g.block[site.c]===b.id);
      const after=wallet(S);assert.equal(g.orderWall(s),null);assert.deepEqual(wallet(S),after);
      assert.equal(g.homeReach(s).n,n-1,'no reachable cell lost except actual footprint');assert.ok(!paths.has(site.c)&&!g.plotMask()[site.c]&&!g.homeBan(true)[site.c]&&g.map.lane[site.c]>=2.8);
      const worker=work(g,s,b);debit(after,S,{});
      assert.equal(g.census(s).cap,cap);assert.equal(g.homeAllowance(s),allow);assert.ok(!BUILDINGS.wall&&PLOTS.wall===undefined);
      const actual=g.walls(s),linked=actual.some(a=>a!==b&&Math.abs(a.x-b.x)+Math.abs(a.y-b.y)===1);
      if(linked)adjacent++;
      if(linked||b.wallGate)joined++;
      for(const a of actual)for(let q=0;q<4;q++)if(a.wallGate&(1<<q)){
        const [dx,dy]=[[1,0],[-1,0],[0,1],[0,-1]][q],x=a.x+dx,y=a.y+dy;
        const opposite=actual.find(z=>z.done&&z.x===a.x+2*dx&&z.y===a.y+2*dy);
        assert.ok(a.done&&opposite&&(opposite.wallGate&(1<<(q^1))),'two paid finished endpoints');
        assert.ok(g.wallPassage(x,y,dx,dy)&&!g.block[idx(x,y)]&&!g.wallClear(s,idx(x,y)),'gate and both approaches remain open');
        if(a===b)gates[s]++;
      }
      for(const a of actual){const mask=[[1,0],[-1,0],[0,1],[0,-1]].reduce((m,[dx,dy],i)=>m+(actual.some(z=>z.x===a.x+dx&&z.y===a.y+dy)?1<<i:0),0);assert.equal(a.wallLinks,mask);}
      g.time+=WALL.gap+1;total++;
      if(k===1&&seed<=4){
        // Damage is real (duel truce still protects the town); a worker walks back and pays exact repair.
        const n=b.hp;assert.equal(g.hurt(b,35,2),0,'neutral never damages wall');g.duel.truce=true;assert.equal(g.hurt(b,35,1-s),0);g.duel.truce=false;assert.ok(g.hurt(b,35,1-s)>0);
        const missing=n-b.hp,bal=wallet(S);
        g.assignRepairs(S,crew(g,s),g.buildings);const repairer=crew(g,s).find(w=>w.site===b&&w.state==='repair');assert.ok(repairer,'town automatically sends a free repairer');
        for(let i=0;i<500&&b.hp<b.max;i++)g.stepWorker(repairer,.05);
        assert.ok(Math.abs(b.hp-b.max)<1e-7);debit(bal,S,{gold:missing*REPAIR.goldPerHp,wood:missing*REPAIR.woodPerHp});g.resumeGather(repairer);repairs[s]++;
      }
    }
    assert.ok(g.homeReach(s).n<=before.n-4);
    const b=g.walls(s)[0],cell=idx(b.x,b.y),foe=g.spawn(1-s,'melee',g.finished(1-s,'barracks'));
    // Real attack target from the outside shoulder, not forced direct damage.
    const pts=[[b.x+(s?-1:1)+.5,b.y+.5],[b.x+.5,b.y-1+.5],[b.x+.5,b.y+1+.5],[b.x+(s?1:-1)+.5,b.y+.5]].filter(([x,y])=>g.open(x|0,y|0));
    const pos=pts.find(([x,y])=>{foe.x=x;foe.y=y;foe.state='march';return g.findTarget(foe)===b;});
    if(pos&&seed<=6){
      const killedBefore=g.sides[1-s].razed;
      for(let i=0;i<2200&&b.hp>0;i++){g.time+=.05;g.stepUnit(foe,.05);g.stepShots(.05);}
      assert.ok(b.hp<=0,'enemy attacks the actual defence to destruction');g.reap();assert.equal(g.sides[1-s].razed,killedBefore);assert.equal(g.block[cell],0);assert.ok(g.open(b.x,b.y));stallsOpen(g);
      const bal=wallet(S);assert.equal(g.orderWall(s,{c:cell,axis:b.wallAxis}),null);assert.deepEqual(wallet(S),bal);
      foe.hp=0;g.reap();g.time+=WALL.rebuild+1;
      const newSite=g.wallSite(s);assert.ok(newSite);assert.equal(newSite.c,cell,'safe destroyed section is preferred after cooldown');
      const built=g.orderWall(s,newSite);assert.ok(built&&built.id!==b.id);debit(bal,S,WALL);work(g,s,built);breaches[s]++;
    }else{foe.hp=0;g.reap();}
  }
}
assert.equal(total,160);assert.ok(adjacent>80&&joined>90,'continuous neighboring sections and paired open gateways, not isolated blocks');assert.ok(gates.every(n=>n>=5),'both sides naturally complete real open gates');assert.ok(breaches.every(n=>n>=3),'real enemy breaches and paid rebuild both sides');assert.deepEqual(repairs,[4,4]);console.log({seeds:20,paidCompletedSections:total,adjacent,joined,gates,breaches,repairs});
