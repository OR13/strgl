import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {BRIDGE_WATERS,NAVAL,SHIPS} from '../src/naval.js';
import {bridgeOpen,WATER,idx} from '../src/map.js';
import {WALL,REPAIR} from '../src/data.js';
const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const seedHarbors=seed=>{
 const g=new Sim({seed,startingHeroes:false});g.waveAt=1e9;g.social.quiet=true;
 const n=g.naval,B=n.bridgeBattle;assert(B);assert.equal(bridgeOpen(3),false);
 for(const S of g.sides){
   S.think=1e9;Object.assign(S,{gold:10000,wood:10000,stone:10000,grain:100,gems:100});
   for(const type of ['dock','shipyard','navy','market'])assert(g.place(S.s,type,0,true));
   for(const id of ['n1','n2','n3','n4'])S.tech.add(id);
   for(const p of B.posts[S.s]){
     assert(n.pass(p.x,p.y,S.s));assert.equal(g.map.cells[idx(p.x|0,p.y|0)],WATER);assert(!g.map.bridge[p.i]&&!g.map.ruin[p.i]);
     assert(p.y>=NAVAL.riverLimit&&d(p,B)<BRIDGE_WATERS.reach);assert(n.field(p,S.s)[n.berths[S.s].at(-1).i]<65535,'paid channel has real connected route');
   }
 }
 return {g,n,B};
};
const pay=(g,s,t)=>{
 const S=g.sides[s],before=[S.gold,S.wood,S.stone];assert(g.buyAt(s,g.finished(s,'shipyard'),'ship:'+t));
 assert.deepEqual(before.map((v,i)=>v-[S.gold,S.wood,S.stone][i]),[SHIPS[t].gold,SHIPS[t].wood,SHIPS[t].stone||0]);
};
for(const seed of [1,2,3,7,11,19]){
 const {g,n,B}=seedHarbors(seed),burnd=[...g.map.ruin],hit=[0,0],shots=[0,0],near=[Infinity,Infinity],retired=[false,false],returned=[false,false],reengage=[false,false],first=[null,null],wood=g.sides.map(S=>S.wood);
 for(const s of [0,1])for(const t of ['galley','fishing','shipping'])pay(g,s,t);
 assert.equal(n.ships.length,0,'paid queue must wait for construction');
 let woodAfterOrder=g.sides.map(S=>S.wood);
 for(let j=0;j<320*20;j++){
   g.time+=.05;n.step(.05);
   for(const a of n.ships)if(a.hp>0){
     assert(n.pass(a.x,a.y,a.s),'boat crossed into a blocked cell or enemy berth');
     assert(d(a,{x:a.px,y:a.py})<=SHIPS[a.type].speed*.05+1e-8,'boat teleported');
     if(a.type==='galley'){
       near[a.s]=Math.min(near[a.s],d(a,B));
       if(a.retire)retired[a.s]=true;
       if(retired[a.s]&&!a.retire)returned[a.s]=true;
     }
   }
   for(const e of g.events){
     if(e.type==='broadside'&&e.ship==='galley'){
       shots[e.s]++;first[e.s]??=d(e,B);assert(d(e,B)<BRIDGE_WATERS.leash&&d({x:e.tx,y:e.ty},B)<BRIDGE_WATERS.reach,'warships exchange fire in the actual crossing approach');
       if(returned[e.s])reengage[e.s]=true;
       const a=n.ships.find(a=>a.id===e.id),bearing=Math.atan2(e.ty-e.y,e.tx-e.x);
       assert(Math.abs(Math.cos(a.dir-bearing))<1e-7,'hull presents broadside to target');
     }
     if(e.type==='shipHit'&&e.ship==='galley')hit[e.from]++;
   }
   g.events.length=0;
 }
 assert(hit.every(n=>n>=10)&&shots.every(n=>n>=10)&&near.every(n=>n<11),'both fleets reached and genuinely fought near bridge');
 assert(retired.every(Boolean)&&returned.every(Boolean)&&reengage.every(Boolean),'low hulls return, pay repairs, and sail back to contest');
 assert(n.ledger.every(L=>L.food>0&&L.tradeGold>0),'fleet activities still deliver real fish/trade');
 assert(g.sides.every((S,s)=>S.wood<woodAfterOrder[s]),'paid repair and trade consume actual wood');
 assert.deepEqual([...g.map.ruin],burnd);assert.equal(bridgeOpen(3),false);
 console.log(seed,{hit,shots,near,first,reengage,food:n.ledger.map(L=>L.food),trade:n.ledger.map(L=>L.tradeGold)});
}
// Without an opposing fleet, several galleys take distinct holding stations near
// the actual crossing, not the opposite shipyard or an unapproachable land tile.
{
 const {g,n,B}=seedHarbors(7);for(let i=0;i<2;i++)pay(g,0,'galley');pay(g,0,'fishing');
 for(let j=0;j<220*20;j++){g.time+=.05;n.step(.05);g.events.length=0;}
 const as=n.ships.filter(a=>a.s===0&&a.type==='galley');assert.equal(as.length,2);assert(as.every(a=>a.state==='hold'&&d(a,B)<8));
 assert(d(as[0],as[1])>1.5&&n.ledger[0].food>0,'distinct holding stations, real fishing continues');
 assert(n.ships.every(a=>n.pass(a.x,a.y,a.s)));
}


// Seed19 exposed a subcell beach-corner ray false-positive on the real repair
// route. The previous sampled ray said clear while the next step failed forever.
{
 const {g,n}=seedHarbors(19),q={x:145.87661584451868,y:80.98399855455796};
 assert(n.pass(q.x,q.y,1));const home=n.berths[1].at(-1);assert.equal(n.clear(q,home,1),false,'exact ray rejects the clipped corner');
 const a=n.launch(1,'galley',q);for(let i=0;i<40*20&&d(a,home)>.32;i++){g.time+=.05;n.sail(a,home,.05);}
 assert(d(a,home)<.4,'actual paid-harbour route navigates around the beach from the old stuck location');
}

// The existing bounded first-hull reserve starts with a working fishery and
// full naval capability, so neither side must wait for the other to invest.
{
 const {g,n,B}=seedHarbors(2),S=g.sides[0];g.human=-1;g.watchEnabled=true;
 S.wants=null;S.muster=null;S.grain=48;g.time=200;
 const open=g.orderWall(0);assert(open&&!open.done,'an actual wall paid before reserve');
 assert(!g.watchGalleySaving(S),'finished yards without a working fishing boat cannot save for naval combat');
 pay(g,0,'fishing');pay(g,1,'galley');
 for(let i=0;i<20*20;i++){g.time+=.05;n.step(.05);g.events.length=0;}
 assert(n.ships.some(a=>a.type==='fishing'&&a.s===0));assert(!n.ships.some(a=>a.s===1&&a.type==='galley'&&d(a,B)<BRIDGE_WATERS.reach));
 assert(g.watchGalleySaving(S),'real fishing and naval capability permit reserve before an opposing ship arrives');
 const start=S.watchGalleyAt;
 const crew=()=>{const ws=g.units.filter(u=>u.s===0&&u.type==='worker'&&u.hp>0);for(const u of ws){g.resumeGather(u);Object.assign(u,{state:'gather',kind:'wood',carry:0,meat:0,cargo:null,errand:null,social:null,cover:0,care:null});}return ws;};
 const ws=crew(),bal=[S.gold,S.wood,S.stone];g.assignWall(S,ws,g.buildings,null);
 const labor=ws.find(u=>u.state==='build'&&u.site===open);assert(labor,'already-paid open wall still receives crew');
 for(let i=0;i<600&&!open.done;i++){g.time+=.05;g.stepWorker(labor,.05);}
 assert(open.done);assert.deepEqual([S.gold,S.wood,S.stone],bal,'already-paid wall completed without another debit');
 const nWalls=g.walls(0).length;assert(g.wallSite(0),'another safe optional wall could be ordered');g.assignWall(S,crew(),g.buildings,null);assert.equal(g.walls(0).length,nWalls,'only new optional wall costs defer during reserve');assert.deepEqual([S.gold,S.wood,S.stone],bal);
 const damage=35;assert(g.hurt(open,damage,1)>0);const missing=open.max-open.hp,preRepair=[S.gold,S.wood,S.stone];
 g.assignRepairs(S,crew(),g.buildings);const repairer=g.units.find(u=>u.site===open&&u.state==='repair');assert(repairer,'existing damaged wall gets repair during reserve');
 for(let i=0;i<600&&open.hp<open.max;i++){g.time+=.05;g.stepWorker(repairer,.05);}
 assert(Math.abs(open.hp-open.max)<1e-7);assert(Math.abs(preRepair[0]-S.gold-missing*REPAIR.goldPerHp)<1e-7&&Math.abs(preRepair[1]-S.wood-missing*REPAIR.woodPerHp)<1e-7&&preRepair[2]===S.stone);
 S.muster={gold:35};assert(!g.watchGalleySaving(S));S.muster=null;
 S.grain=10;assert(!g.watchGalleySaving(S));S.grain=48;
 const previousHP=S.keep.hp;S.keep.hp=1;assert(!g.watchGalleySaving(S));S.keep.hp=previousHP;
 S.gold=155;S.wood=155;S.stone=14;const before=[S.gold,S.wood,S.stone];g.aiFleet(S);
 assert.equal(n.queue[0][0].type,'galley');assert.deepEqual(before.map((v,i)=>v-[S.gold,S.wood,S.stone][i]),[SHIPS.galley.gold,SHIPS.galley.wood,SHIPS.galley.stone]);
 assert(!g.watchGalleySaving(S),'one paid reservation only');
 S.watchGalleyPaid=false;g.time=start+181;assert(!g.watchGalleySaving(S),'no extension or repeated saving window');
 Object.assign(S,{gold:1000,wood:1000,stone:1000});const after=[S.gold,S.wood,S.stone];g.assignWall(S,crew(),g.buildings,null);assert.equal(g.walls(0).length,nWalls+1,'discretionary wall expansion resumes after reserve');assert.deepEqual(after.map((v,i)=>v-[S.gold,S.wood,S.stone][i]),[WALL.gold,WALL.wood,WALL.stone]);
}
