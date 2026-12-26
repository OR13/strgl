import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {Sim,WATCH_DEVELOPMENT} from '../src/sim.js';
import {BUILDINGS,TECH,RULES,RESOURCES} from '../src/data.js';
import {SHIPS} from '../src/naval.js';
const snapshot=(g,s)=>Object.fromEntries(RESOURCES.map(k=>[k,g.sides[s][k]]));
const paid=(a,b,c)=>{for(const k of RESOURCES)assert(Math.abs(a[k]-b[k]-(c[k]||0))<1e-7,'actual paid '+k);};
if(!isMainThread){
 const seed=workerData,g=new Sim({seed,human:-1});
 const launched=[new Set(),new Set()],first=[{},{}],events={waves:0,hits:0,duels:0};
 const tech=g.buyTech.bind(g),build=g.build.bind(g),order=g.naval.order.bind(g.naval);
 g.buyTech=(s,id)=>{const before=snapshot(g,s),r=tech(s,id);if(r)paid(before,snapshot(g,s),TECH[id].cost);return r;};
 g.build=(s,type)=>{const before=snapshot(g,s),r=build(s,type);if(r)paid(before,snapshot(g,s),BUILDINGS[type]);return r;};
 g.naval.order=(s,type)=>{const before=snapshot(g,s),c=g.naval.status(s,type).cost,r=order(s,type);if(r)paid(before,snapshot(g,s),c);return r;};
 let peak=0,phase=null,minArmy=RULES.armyCap,maxArmy=0,elapsed=Date.now();
 while(g.winner<0&&g.time<3000){
  g.step();
  for(const e of g.events){
   if(e.type==='wave')events.waves++;if(e.type==='hit')events.hits++;if(e.type==='duelWin')events.duels++;
   if(e.type==='launch'){launched[e.s].add(e.ship);first[e.s][e.ship]??=Math.round(g.time);}
  }
  g.events.length=0;peak=Math.max(peak,g.units.length);
  if((g.time*20|0)%120===0){for(const S of g.sides){const a=g.census(S.s).army;maxArmy=Math.max(maxArmy,a);minArmy=Math.min(minArmy,a);assert(a<=RULES.armyCap);for(const k of RESOURCES)assert(S[k]>=-1e-8);}}
  if(!phase&&!g.watchingDevelopment()){
   phase={at:Math.round(g.time),tech:g.sides.map(S=>S.tech.size),built:g.sides.map(S=>[...S.built]),ups:g.sides.map(S=>Object.keys(S.ups).length),homes:g.sides.map(S=>g.buildings.filter(b=>b.s===S.s&&b.type==='home'&&b.done).length),launched:launched.map(x=>[...x]),ledger:g.naval.ledger.map(L=>({...L}))}; 
  }
 }
 const result={seed,winner:g.winner,time:Math.round(g.time),phase,tech:g.sides.map(S=>S.tech.size),ups:g.sides.map(S=>Object.keys(S.ups).length),fleet:launched.map(x=>[...x]),first,ledger:g.naval.ledger.map(L=>({...L})),events,peak,maxArmy,wall:Math.round((Date.now()-elapsed)/1000)};
 parentPort.postMessage(result);
}else{
 const match=seed=>new Promise((resolve,reject)=>new Worker(new URL(import.meta.url),{workerData:seed}).once('message',r=>{console.log(JSON.stringify(r));resolve(r);}).once('error',reject));
 const results=await Promise.all([2,6,7].map(match));
 for(const r of results){
  assert(r.phase&&r.phase.at>=WATCH_DEVELOPMENT.min&&r.phase.at<=WATCH_DEVELOPMENT.max+1, 'bounded growth phase');
  assert(r.winner>=0&&r.time>=WATCH_DEVELOPMENT.min,'real eventual keep destruction');
  assert(r.phase.tech.every(t=>t>=20),'broad development before siege');
  assert(r.phase.homes.every(n=>n>=4),'actual paid village housing');
  for(const b of r.phase.built)for(const k of ['forestry','dock','shipyard','navy','market','orchard'])assert(b.includes(k),'both factions build '+k);
  assert(r.fleet.every(a=>a.includes('fishing')&&a.some(t=>t==='shipping'||t==='galley')),'both factions launch actual diverse ships');
  assert(r.ledger.every(a=>a.food>0),'both factions land actual fish');
  assert(r.events.waves>=10&&r.events.hits>50&&r.events.duels>0,'real combat and duels throughout watch');
  assert(r.maxArmy<=RULES.armyCap);
 }
 // Stone-free fishing hulls must not be blocked by a reserve for stone they never consume.
 const port=new Sim({seed:6,human:-1,wildlife:false}),P=port.sides[1];port.waveAt=1e6;
 for(const type of ['dock','shipyard','navy','market'])port.place(1,type,0,true);
 for(const id of ['n1','n2','n3','n4'])P.tech.add(id);
 P.gold=220;P.wood=220;P.stone=0;P.muster={gold:55,wood:25};
 port.aiFleet(P);assert.equal(port.naval.queue[1][0].type,'fishing');assert.equal(P.gold,180);assert.equal(P.wood,160);assert.equal(P.stone,0);
 // Role changes take effect on the same world, no altered stats or artificial damage immunity.
 // Working fleet + completed naval academy permits a bounded paid first hull reserve.
 const save=new Sim({seed:6,human:-1,wildlife:false}),S=save.sides[1];
 save.time=500;save.waveAt=1000;
 for(const type of ['dock','shipyard','navy','market'])save.place(1,type,0,true);
 for(const id of ['n1','n2','n3','n4'])S.tech.add(id);
 for(const type of ['fishing','shipping'])save.naval.launch(1,type,save.naval.berths[1][type==='fishing'?0:1]);
 S.gold=154;S.wood=155;S.stone=14;S.grain=48;S.muster=null;S.wants=null;
 assert(save.watchGalleySaving(S)); save.aiFleet(S);assert.equal(save.naval.queue[1].length,0);
 assert.equal(S.gold,154);
 S.gold=155;const beforeHull=snapshot(save,1);save.aiFleet(S);
 assert.equal(save.naval.queue[1][0].type,'galley');paid(beforeHull,snapshot(save,1),SHIPS.galley);
 assert(!save.watchGalleySaving(S),'first hull charged once');
 S.watchGalleyPaid=false;save.human=0;assert(!save.watchGalleySaving(S),'ordinary opponent unchanged');
 save.human=-1;S.muster={gold:35};assert(!save.watchGalleySaving(S),'muster takes precedence');
 S.muster=null;save.time+=181;assert(!save.watchGalleySaving(S),'savings delay is bounded');
 const g=new Sim({seed:3,human:-1,wildlife:false}),K=g.sides[1].keep;
 g.time=600;g.hurt(K,100,0,1);assert.equal(K.max-K.hp,100,'base damage applies during watch development');
 const hp=K.hp,identity=g.sides[1].keep;g.human=0;assert(!g.watchingDevelopment());assert.equal(identity,K);
 g.hurt(K,100,0,1);assert(Math.abs(hp-K.hp-136)<1e-6,'human role restores normal siege escalation');
 g.human=-1;assert(g.watchingDevelopment());assert.equal(g.sides[1].keep,identity);
 // Decisive siege refuses only new autonomous invitations; a human can still issue manual challenges.
 g.watchFinished=true;g.watchSiegeAt=100;g.time=WATCH_DEVELOPMENT.max+241;
 const before=g.duel.nextChallenge;g.stepChallenge();assert.equal(g.duel.nextChallenge,before);
 g.human=1;assert(!g.decisiveWatchSiege());
 // A smaller force cannot wait forever for nine soldiers: two skipped scheduled waves, then launch.
 const fallback=new Sim({seed:3,human:-1,wildlife:false,startingHeroes:false});
 fallback.watchFinished=true;fallback.watchSiegeAt=100;fallback.time=1700;
 const barracks=fallback.place(0,'barracks',0,true),troops=[0,1,2].map(()=>fallback.spawn(0,'melee',barracks));
 fallback.launchWave();fallback.launchWave();assert(troops.every(u=>u.state==='guard'));
 fallback.launchWave();assert(troops.every(u=>u.state==='march'));
 console.log('Watch development: paid breadth, fleet, combat, eventual winner, caps and live role switch passed.');
}
