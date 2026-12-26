import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,idx} from '../src/map.js';
import {UNITS} from '../src/data.js';
for (const [seed,s] of [[3,0],[7,1]]){
  const g=new Sim({seed,startingHeroes:false,startingTowers:false}),S=g.sides[s];
  g.social.quiet=true;g.waveAt=1e9;S.tech.add('t8');S.wood=S.gold=1000;S.rate=1.25;
  const u=g.units.find(a=>a.s===s&&a.type==='worker');Object.assign(u,{state:'gather',kind:'wood',carry:0,tree:null,sex:'male'});
  const harvest=()=>{
    const c=g.pickTree(u,S);assert.ok(c!=null);
    const spot=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>[c%W+dx,(c/W|0)+dy]).find(([x,y])=>g.open(x,y)&&g.regionAt(x+.5,y+.5)===g.mainRegion);
    assert.ok(spot);Object.assign(u,{x:spot[0]+.5,y:spot[1]+.5,state:'gather',kind:'wood',tree:c,timer:0,carry:0});
    const n=g.wood.get(c);
    for(let i=0;i<200&&!u.carry;i++){g.time+=.05;g.stepWorker(u,.05);}
    assert.ok(u.carry>0&&u.carryKind==='wood');assert.equal(n-(g.wood.get(c)||0),u.carry);
  };
  const deliver=(depot,transition)=>{
    const wood=S.wood,gather=S.econ.gathered.wood||0,load=u.carry,amount=load*S.rate;
    g.events.length=0;let steps=0,walk=0;
    while(u.carry&&steps++<4000){
      if(transition&&steps===15)transition();
      const x=u.x,y=u.y;g.time+=.05;g.stepWorker(u,.05);
      const d=Math.hypot(u.x-x,u.y-y);assert.ok(d<=UNITS.worker.speed*.05+.015,'worker must walk to depot');walk+=d;
      if(u.carry){assert.equal(S.wood,wood,'no credit in transit');assert.equal(S.econ.gathered.wood||0,gather);}
    }
    assert.equal(u.carry,0);assert.ok(walk>.5);
    assert.ok(Math.abs(S.wood-wood-amount)<1e-8);assert.ok(Math.abs(S.econ.gathered.wood-gather-amount)<1e-8);
    const woodEvents=g.events.filter(e=>e.type==='woodDelivery'),all=g.events.filter(e=>e.type==='gatherDelivery');
    assert.equal(woodEvents.length,1);assert.equal(all.length,1);assert.equal(woodEvents[0].depot,depot.type);assert.equal(woodEvents[0].building,depot.id);assert.equal(woodEvents[0].amount,amount);
    if(depot.type==='forestry'){const d=g.door(depot);assert.ok(Math.hypot(d.x-u.x,d.y-u.y)<=.35);}
    else assert.ok(g.dist(u,depot)<=.35);
    g.stepWorker(u,.05);assert.equal(g.events.filter(e=>e.type==='woodDelivery').length,1,'no duplicate credit');
    return walk;
  };
  // No depot: castle. Unfinished site cannot receive. Completed site does receive.
  harvest();const keepWalk=deliver(S.keep);
  const b=g.build(s,'forestry');assert.ok(b&&!b.done);
  harvest();deliver(S.keep);
  b.done=true;b.hp=b.max;b.progress=1;g.changed();
  harvest();const forestWalk=deliver(b);
  // A physically blocked entrance invalidates the destination before credit, even en route.
  harvest();const p=g.door(b),cell=idx(p.x|0,p.y|0),prior=g.block[cell];
  deliver(S.keep,()=>{g.block[cell]=1;g.changed();});
  g.block[cell]=prior;g.changed();harvest();deliver(b);
  // Destroyed while the loaded worker is in transit: same real load returns to castle exactly once.
  harvest();deliver(S.keep,()=>{b.hp=0;g.reap();});assert.ok(!g.finished(s,'forestry'));
  console.log({seed,s,keepWalk:Math.round(keepWalk),forestWalk:Math.round(forestWalk),ledger:S.econ.gathered.wood});
}
