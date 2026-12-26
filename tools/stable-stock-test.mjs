import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {Sim} from '../src/sim.js';
import {BUILDINGS,RESOURCES} from '../src/data.js';
import {idx} from '../src/map.js';
import {STABLE_STOCK} from '../src/stable-stock.js';

const fund=S=>Object.assign(S,{gold:1000,wood:1000,grain:1000,stone:1000,think:1e9});
const funds=S=>[...RESOURCES].map(k=>S[k]);
const workerList=(g,s)=>g.units.filter(u=>u.s===s&&u.type==='worker'&&u.hp>0);
function buildStable(g,s){
  const S=g.sides[s];const before=funds(S),b=g.build(s,'stable');assert.ok(b&&!b.done);
  for(const [i,k]of RESOURCES.entries())assert.equal(S[k],before[i]-(BUILDINGS.stable[k]||0),'single paid stable order');
  const ws=workerList(g,s);Object.assign(ws[0],{state:'build',site:b,care:null});g.assignPaver(S,ws,g.buildings.filter(b=>b.s===s),null);return b;
}
function finish(g,bs){
  for(let j=0;j<3200&&bs.some(b=>!b.done);j++){
    g.step();g.events.length=0;
    for(const b of bs){if(b.done)continue;const S=g.sides[b.s],ws=workerList(g,b.s);
      assert.equal(g.stableStock.list.filter(a=>a.s===b.s).length,b.rebuild?2:0,'no newborn stock at unfinished site');
      if(j%10===0){g.assignPaver(S,ws,g.buildings.filter(q=>q.s===b.s),null);
        if(!ws.some(w=>w.state==='build'&&w.site===b)&&g.streetReady(b)){const w=ws.find(w=>w.state==='gather'&&!w.carry);if(w)Object.assign(w,{state:'build',site:b});}
      }
    }
  }
  assert.ok(bs.every(b=>b.done&&g.streetReady(b)),'actual labour and paid access completed');
}
const point=(g,u,x,y)=>Object.assign(u,{x,y,px:x,py:y});
function nearAnimal(g,a){
  const p=g.openNear(a.x+2,a.y);assert.ok(p);return p;
}
export function testStableStock(){
  let encounters=0;
  for(const seed of [1,3,5,8,11,17]){
    const g=new Sim({seed,wildlife:false,startingHeroes:false,startingTowers:false,watchDevelopment:false});
    g.waveAt=1e9;g.social.quiet=true;
    for(const S of g.sides){fund(S);for(let i=0;i<5;i++)g.spawn(S.s,'worker',S.keep);for(const u of workerList(g,S.s))Object.assign(u,{state:'gather',kind:'gold'});}
    assert.equal(g.stableStock.list.length,0);
    const bs=g.sides.map(S=>buildStable(g,S.s));g.stableStock.step(.05);assert.equal(g.stableStock.list.length,0);finish(g,bs);
    const list=g.stableStock.list;assert.equal(list.length,4);assert.equal(new Set(list.map(a=>a.id)).size,4);
    // Only isolated stock's step runs here: no other subsystem may debit resources,
    // change farm livestock, battle population, or call the gameplay RNG.
    const pre=g.sides.map(funds),farm=g.animals.map(a=>[a.id,a.x,a.y]),count=g.units.length;
    const rand=g.rand;g.rand=()=>{throw Error('stable stock consumed gameplay RNG');};
    const moves=new Map(list.map(a=>[a.id,0]));
    for(let j=0;j<1000;j++){g.time+=.05;g.stableStock.step(.05);for(const a of list){
      assert.equal(a.kind,a.s?'boar':'horse');assert.ok(!('hp'in a));assert.ok(g.open(a.x|0,a.y|0));assert.equal(a.state,'roam');
      assert.ok(g.stableStock.paddock(a.s,bs[a.s]).cells.has(idx(a.x|0,a.y|0)));
      const d=Math.hypot(a.x-a.px,a.y-a.py);assert.ok(d<=STABLE_STOCK.speed[a.s]*.05+1e-8);moves.set(a.id,moves.get(a.id)+d);
    }}
    g.rand=rand;assert.ok([...moves.values()].every(d=>d>2),'each stable animal roams on real ground');
    assert.deepEqual(g.sides.map(funds),pre);assert.deepEqual(g.animals.map(a=>[a.id,a.x,a.y]),farm);assert.equal(g.units.length,count);
    for(const s of [0,1]){
      const S=g.sides[s],ws=workerList(g,s),a=list.find(a=>a.s===s);
      for(const u of ws)Object.assign(u,{state:'gather',kind:'gold',carry:0,meat:0,cargo:null,timer:0,care:null,social:null,errand:null,cover:0,careTry:0});
      fund(S);S.careN=0;S.careAt=0;S.wants=null;S.muster=null;
      const female=ws.find(u=>u.sex==='female'),male=ws.find(u=>u.sex==='male');assert.ok(female&&male);
      const q=nearAnimal(g,a);point(g,male,q[0],q[1]);assert.equal(g.careStep(male,S,.05),false,'male keeps ordinary worker tasks under existing caregiver rules');
      const q2=nearAnimal(g,a);point(g,female,q2[0],q2[1]);const start=[female.x,female.y],before=funds(S);g.events.length=0;
      for(let j=0;j<300;j++){g.time+=.05;g.careStep(female,S,.05);g.stableStock.step(.05);if(g.events.some(e=>e.type==='stableCare'&&e.s===s)&&!female.care)break;}
      assert.ok(g.events.some(e=>e.type==='stableCare'&&e.kind===(s?'boar':'horse')&&e.s===s),'real worker arrived and cared');
      assert.ok(Math.hypot(female.x-start[0],female.y-start[1])>.15);assert.equal(female.care,null);assert.equal(female.state,'gather');assert.deepEqual(funds(S),before);
      encounters++;
      const u=g.spawn(s,'melee',g.finished(s,'barracks')||g.place(s,'barracks',0,true)),spot=nearAnimal(g,a);point(g,u,spot[0],spot[1]);Object.assign(u,{state:'guard',post:null,target:null,social:null,errand:null});S.drill={off:true};g.events.length=0;
      const start2=[u.x,u.y],hp=u.hp;
      for(let j=0;j<300;j++){g.time+=.05;g.drillStep(u,.05);g.stableStock.step(.05);if(g.events.some(e=>e.type==='stableCare'&&e.s===s)&&!g.stableStock.visits[s])break;}
      assert.ok(g.events.some(e=>e.type==='stableCare'&&e.s===s),'off-duty ordinary soldier visits actual stock');
      assert.ok(Math.hypot(u.x-start2[0],u.y-start2[1])>.1);assert.equal(u.stableVisit,null);assert.equal(u.hp,hp);assert.deepEqual(funds(S),before);encounters++;
      const foe=g.spawn(1-s,'melee',g.finished(1-s,'barracks')||g.place(1-s,'barracks',0,true));const p=nearAnimal(g,a);point(g,foe,p[0],p[1]);
      for(let j=0;j<160;j++){g.time+=.05;g.stableStock.step(.05);}
      assert.ok(list.filter(a=>a.s===s).every(a=>a.state==='shelter'&&!g.stableStock.active(a)));assert.equal(g.stableStock.visits[s],null);
      foe.hp=0;g.reap();
    }
    const ids=list.map(a=>a.id).sort();const old=bs[0];old.hp=0;g.reap();for(let j=0;j<20;j++){g.time+=.05;g.stableStock.step(.05);}
    assert.deepEqual(list.map(a=>a.id).sort(),ids);assert.ok(list.filter(a=>a.s===0).every(a=>a.state==='shelter'));
    fund(g.sides[0]);const replacement=buildStable(g,0);replacement.rebuild=true;finish(g,[replacement]);
    for(let j=0;j<400;j++){g.time+=.05;g.stableStock.step(.05);}
    assert.deepEqual(list.map(a=>a.id).sort(),ids);assert.ok(list.filter(a=>a.s===0).every(a=>a.home===replacement&&a.state==='roam'));
  }
  return {seeds:6,encounters};
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)console.log(testStableStock());
