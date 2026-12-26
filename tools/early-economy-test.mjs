import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {RESOURCES, RULES, WORKFORCE} from '../src/data.js';
const guard=new Sim({seed:7,startingHeroes:false,human:0});
for(const s of [0,1]){const S=guard.sides[s],b=guard.place(s,'barracks',0,true);assert.ok(b);
  assert.equal(!!guard.muster(S),s===1,'only the AI reserves funds for the opening patrol');
  guard.spawn(s,'melee',b);guard.spawn(s,'melee',b);
}
guard.launchWave();
assert.ok(guard.units.filter(u=>u.s===0&&u.type==='melee').every(u=>u.state==='march'),'two player soldiers may still march');
assert.ok(guard.units.filter(u=>u.s===1&&u.type==='melee').every(u=>u.state==='guard'),'the AI keeps its two soldiers in reserve');
guard.spawn(1,'melee',guard.standing(1,'barracks'));assert.equal(guard.muster(guard.sides[1]),null);guard.launchWave();
assert.ok(guard.units.filter(u=>u.s===1&&u.type==='melee').every(u=>u.state==='march'),'a three-person patrol goes out');

// The spectator-development opening and longer ritual deliberately postpone repeated waves.
// Test both ordinary battle and Watch through their first eight real simulation minutes.
const modes=process.argv.includes('--watch-only')?[true]:process.argv.includes('--ordinary-only')?[false]:[false,true];
for(const watchDevelopment of modes)for(const seed of [3,4,7,9]){
  const g=new Sim({seed,watchDevelopment}), paid=[0,0], waves=[0,0],max=[0,0],mine=[0,0],types=[new Set(),new Set()];
  const recruit=g.recruit.bind(g);
  g.recruit=(s,b,type,queue)=>{const S=g.sides[s],c=g.unitCost(s,type),before=RESOURCES.map(k=>S[k]),ok=recruit(s,b,type,queue);
    for(const [i,k] of RESOURCES.entries())assert.ok(Math.abs(before[i]-S[k]-(ok?c[k]:0))<1e-7,'recruits are paid in full');
    if(ok&&type!=='worker')paid[s]++;return ok;
  };
  for(let i=0;i<480*20 && g.winner<0;i++){
    g.step();
    for(const S of g.sides){const c=g.census(S.s);max[S.s]=Math.max(max[S.s],c.army);for(const [type,n]of Object.entries(c.roles))if(n)types[S.s].add(type);assert.ok(c.army<=RULES.armyCap && c.workers<=g.workerCap(S.s));}
    for(const e of g.events)if(e.type==='wave')waves[e.s]++;else if(e.type==='mineDelivery'&&e.kind==='gold'){
      const S=g.sides[e.s],at=g.rearGate(S);
      assert.ok(Math.hypot(e.x-at.x,e.y-at.y)<=.35 && e.amount>0,'gold physically arrives at the rear entrance');
      mine[e.s]+=e.amount;
    }
    g.events.length=0;
  }
  for(const S of g.sides){const s=S.s;
    assert.ok(paid[s]>=6 && max[s]>=3 && waves[s]>=2 && g.census(s).workers>=WORKFORCE.min,'an opening town must field and replace paid patrols, seed '+seed+' side '+s+' watch '+watchDevelopment+' '+JSON.stringify({paid,waves,max,types:types.map(t=>[...t])}));
    assert.ok(g.finished(s,'mill') && g.finished(s,'lodge'),'both paid economy buildings complete');
    if(watchDevelopment)assert.ok(types[s].size>=2&&S.tech.size>=4,'Watch opening expands both the army and the research tree');
    assert.ok(mine[s]>500,'gold comes from the distant mine');
    assert.ok(S.recruited===paid[s]&&RESOURCES.every(k=>S[k]>=-1e-6),'no free recruitment or credit debt');
  }
  console.log({watchDevelopment,seed,paid,waves,max,classes:types.map(t=>t.size),deliveredGold:mine.map(Math.round)});
}
