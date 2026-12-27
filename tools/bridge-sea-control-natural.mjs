import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {NAVAL,SHIPS,BRIDGE_WATERS} from '../src/naval.js';
import {bridgeOpen} from '../src/map.js';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
for(const seed of process.argv.slice(2).length?process.argv.slice(2).map(Number):[2,7]){
 const g=new Sim({seed}),n=g.naval,B=n.bridgeBattle,first=[null,null],hits=[0,0],broad=[0,0],orders=[0,0],galleyArrivals=[0,0],stuck=new Map();
 const original=n.order.bind(n);
 n.order=(s,t)=>{const S=g.sides[s],cost=n.status(s,t).cost,before=[S.gold,S.wood,S.stone],r=original(s,t);
   if(r){assert.deepEqual(before.map((v,i)=>v-[S.gold,S.wood,S.stone][i]),[cost.gold||0,cost.wood||0,cost.stone||0]);if(t==='galley')orders[s]++;}
   return r;
 };
 let last=0,peak=[0,0],docks=[0,0],wallBuilt=[0,0],wallLater=[0,0],wallMoved=[0,0],minGrain=[Infinity,Infinity],minWorkers=[Infinity,Infinity];
 while(g.winner<0&&g.time<3000){
   g.step();
   for(const e of g.events){
     if(e.type==='launch'&&e.ship==='galley')first[e.s]??=g.time;
     if(e.type==='broadside'&&e.ship==='galley'&&dist(e,B)<BRIDGE_WATERS.leash&&dist({x:e.tx,y:e.ty},B)<BRIDGE_WATERS.reach)broad[e.s]++;
     if(e.type==='shipHit'&&e.ship==='galley'&&dist(e,B)<BRIDGE_WATERS.leash)hits[e.from]++;
     if(e.type==='dock'&&e.ship==='fishing')docks[e.s]++;
     if(e.type==='built'&&e.building==='wall'){wallBuilt[e.s]++;if(first[e.s]!=null)wallLater[e.s]++;}
     if(e.type==='wallRetired')wallMoved[e.s]++;
   }
   g.events.length=0;
   if(g.time-last>=.5){
     last=g.time;
     for(const s of [0,1]){peak[s]=Math.max(peak[s],n.ships.filter(a=>a.s===s&&a.hp>0).length);assert(peak[s]<=NAVAL.fleetCap);if(first[s]!=null){minGrain[s]=Math.min(minGrain[s],g.sides[s].grain);minWorkers[s]=Math.min(minWorkers[s],g.census(s).workers);}}
     for(const a of n.ships)if(a.hp>0){
       assert(n.pass(a.x,a.y,a.s));if(a.type!=='galley')continue;
       if(dist(a,B)<=BRIDGE_WATERS.reach&&!a.arrivalProbe){galleyArrivals[a.s]++;a.arrivalProbe=true;}
       const stalled=!a.moving&&(a.state==='guard'||a.state==='repair'&&dist(a,n.home(a))>1.5);
       const t=stalled?(stuck.get(a.id)||g.time):g.time;stuck.set(a.id,t);assert(g.time-t<15,'live warship stuck away from objective/dock');
     }
   }
 }
 assert(g.winner>=0);assert.equal(bridgeOpen(3),false);
 const detail={seed,time:g.time,winner:g.winner,orders,first,galleyArrivals,broad,hits,docks,peak,ledger:n.ledger,tech:g.sides.map(s=>[...s.tech]),fleets:n.ships.map(a=>[a.type,a.s,a.hp,a.state,a.x,a.y]),queue:n.queue,resources:g.sides.map(S=>[S.gold,S.wood,S.stone]),built:g.sides.map(S=>[...S.built])};
 assert(orders.every(n=>n>0)&&first.every(n=>n!=null)&&galleyArrivals.every(n=>n>0),JSON.stringify(detail));
 assert(broad.every(n=>n>0)&&hits.every(n=>n>0),JSON.stringify(detail));
 assert(n.ledger.every(l=>l.food>0&&l.tradeGold>=0&&(l.returned>0||l.tradeGold===0)),'food and trade economy continued');
 console.log(JSON.stringify({seed,time:g.time,winner:g.winner,orders,first,galleyArrivals,broad,hits,docks,peak,ledger:n.ledger,tech:g.sides.map(s=>s.tech.size),wallBuilt,wallLater,wallMoved,minGrain,minWorkers,reserveStart:g.sides.map(S=>S.watchGalleyAt)}));
}
