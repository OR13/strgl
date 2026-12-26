import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {WALL,BUILDINGS} from '../src/data.js';
import {W,idx,TOWN} from '../src/map.js';
const keys=['gold','wood','stone'],balance=S=>keys.map(k=>S[k]),cost=(S,before)=>keys.forEach((k,i)=>assert.equal(before[i]-S[k],WALL[k],k+' actual once-paid replacement'));
const workers=(g,s)=>g.units.filter(u=>u.s===s&&u.type==='worker'&&u.hp>0);
function free(g,s){const ws=workers(g,s);for(const u of ws){g.resumeGather(u);Object.assign(u,{kind:'wood',state:'gather',carry:0,meat:0,cargo:null,errand:null,social:null,cover:0,care:null});}return ws;}
function complete(g,S,b,u){
  const sx=u.x,sy=u.y;let steps=0,walk=0;
  for(let i=0;i<1000&&!b.done;i++){
    const x=u.x,y=u.y,p=b.progress;g.time+=.05;g.stepWorker(u,.05);if(b.progress>p)steps++;walk+=Math.hypot(u.x-x,u.y-y);
  }
  assert.ok(b.done&&b.progress===1&&b.wallBuiltAt,'actual wall labor finished');
  assert.ok(Math.abs(steps*.05-WALL.time)<=.051,'wall-only faster labor duration '+steps);
  assert.ok(walk>.1||Math.hypot(g.cx(b)-sx,g.cy(b)-sy)<1.5,'actual travel to the section');g.resumeGather(u);
}
assert.ok(WALL.time<=2.5&&WALL.gap<=10,'defensive work faster than old 4.5s/15s');
const moved=[];
for(const seed of [1,5]){
  const g=new Sim({seed,wildlife:false,startingHeroes:false,startingTowers:false,watchDevelopment:false});g.time=200;
  for(const s of [0,1]){
    const S=g.sides[s];S.gold=S.wood=S.stone=1000;
    g.place(s,'barracks',0,true);g.place(s,'tavern',0,true);
    for(let i=0;i<3;i++){const ws=free(g,s),bal=balance(S);g.assignWall(S,ws,g.buildings,null);const u=ws.find(u=>u.state==='build'&&u.site?.type==='wall');assert.ok(u);const b=u.site;cost(S,bal);complete(g,S,b,u);g.time+=WALL.gap+1;}
    const oldFront=g.wallFrontier(s).front;
    const far=Object.keys(BUILDINGS).filter(t=>!['keep','farm','wall','lodge','forestry','mill','tower','dock','shipyard','navy','barracks','tavern'].includes(t)).sort((a,b)=>{
      const f=t=>{const [x]=g.plot(s,t,0);return(x+BUILDINGS[t].w*.5-g.cx(S.keep))*S.court.dir+BUILDINGS[t].w*.5;};return f(b)-f(a);})[0];
    assert.ok(g.place(s,far,0,true),'test fixture adds actual completed outer civic hall on its reserved plot');
    g.time+=WALL.moveAge+1;assert.ok(g.wallFrontier(s).front-oldFront>=WALL.advance);
    const start=()=>{const ws=free(g,s);g.assignWall(S,ws,g.buildings,null);const u=ws.find(u=>u.wallMove);assert.ok(u,'actual town crew chooses obsolete section');return u;};
    let u=start(),old=u.wallMove.old,next=u.wallMove.site,cell=idx(old.x,old.y),pre=balance(S),oldHp=old.hp,raze=g.sides[1-s].razed;
    assert.ok(g.cx(old)*S.court.dir+.5<=g.cx(S.keep)*S.court.dir+g.wallFrontier(s).front,'old wall really inside developed edge');
    // A truce interrupts actual assignment without spending or losing protection.
    g.duel.truce=true;g.stepWorker(u,.1);g.duel.truce=false;assert.ok(!u.wallMove&&old.hp===oldHp&&g.block[cell]===old.id);assert.deepEqual(balance(S),pre);
    g.time+=WALL.gap+1;u=start();assert.equal(u.wallMove.old,old);
    // Attackers approaching on foot (positioned for this focused test) cancel a worker's active demolition.
    const enemyHall=g.finished(1-s,'barracks')||g.place(1-s,'barracks',0,true),enemy=g.spawn(1-s,'melee',enemyHall);
    assert.ok(enemy);const near=[[old.x-1+.5,old.y+.5],[old.x+1+.5,old.y+.5],[old.x+.5,old.y-1+.5],[old.x+.5,old.y+1+.5]].find(([x,y])=>g.open(x|0,y|0));
    Object.assign(enemy,{x:near[0],y:near[1],state:'march'});g.stepWorker(u,.1);assert.ok(!u.wallMove&&old.hp===oldHp&&g.block[cell]===old.id);assert.deepEqual(balance(S),pre);enemy.hp=0;g.reap();
    g.time+=WALL.gap+1;u=start();assert.equal(u.wallMove.old,old);
    // A fallen demolition hand cannot spend or erase the defensive section.
    u.hp=0;g.reap();assert.ok(!g.units.includes(u)&&old.hp===oldHp&&g.block[cell]===old.id);assert.deepEqual(balance(S),pre);
    g.time+=WALL.gap+1;u=start();next=u.wallMove.site;assert.equal(u.wallMove.old,old);
    const homeBan=g.homeBan(),wallBan=g.homeBan(true);for(let i=0;i<homeBan.length;i++)if(homeBan[i]!==wallBan[i]){const x=i%W;assert.ok(homeBan[i]&&!wallBan[i]&&(x>=TOWN.edge&&x<TOWN.edge+WALL.forward||x<W-TOWN.edge&&x>=W-TOWN.edge-WALL.forward),'only the narrow wall-specific frontier band changes the home reserve');}
    const before=g.homeReach(s),count=g.walls(s).length;let walked=0,workTicks=0;
    for(let i=0;i<1500&&u.wallMove;i++){const x=u.x,y=u.y,t=u.timer;g.time+=.05;g.stepWorker(u,.05);walked+=Math.hypot(x-u.x,y-u.y);if(u.timer>t||!u.wallMove)workTicks++;if(u.wallMove){assert.equal(g.block[cell],old.id);assert.equal(old.hp,oldHp);assert.deepEqual(balance(S),pre);}}
    assert.ok(!u.wallMove&&u.site?.type==='wall'&&u.site!==old,'real demolition hands off to new paid site');
    assert.ok(walked>.1||g.dist(u,old)<.35,'actual approach to old wall');
    assert.ok(Math.abs(workTicks*.05-WALL.retireSecs)<=.1,'actual dismantling work seconds');
    const b=u.site;assert.equal(idx(b.x,b.y),next.c);assert.ok(!b.done&&b.progress===0);cost(S,pre);assert.equal(g.walls(s).length,count);assert.equal(g.block[cell],0);assert.ok(g.open(old.x,old.y)&&!g.buildings.includes(old)&&S.wallRetired.has(cell)&&!S.wallLost?.has(cell));assert.equal(g.sides[1-s].razed,raze);assert.ok(!g.wallClear(s,cell),'retired site will not cycle back to wall');
    const ev=g.events.find(e=>e.type==='wallRetired'&&e.id===old.id);assert.ok(ev&&ev.newCell===next.c&&g.events.some(e=>e.type==='wallOrdered'&&e.id===b.id),'distinct retire and paid replacement receipt');
    assert.ok((g.cx(b)-g.cx(old))*S.court.dir>=3);const after=g.homeReach(s);
    for(let i=0;i<before.seen.length;i++)if(before.seen[i]&&i!==next.c)assert.ok(after.seen[i],'existing accessible cell retained after actual replacement');
    assert.ok(!g.homeBan(true)[next.c]&&!g.plotMask()[next.c]&&!g.street[next.c]&&g.streetParent[next.c]<0&&g.map.lane[next.c]>=2.8);
    const boundary=s?W-TOWN.edge:TOWN.edge;if(s?b.x<boundary:b.x>=boundary)assert.ok(g.homeBan()[next.c],'wall-only extension never extends home limit');
    const paid=balance(S);complete(g,S,b,u);assert.deepEqual(balance(S),paid);g.time+=WALL.moveAge+WALL.moveDelay+1;assert.notEqual(g.wallMoveIdea(S)?.old,b,'no repeat move without another actual frontier advance');
    moved.push({seed,s,advance:(g.cx(b)-g.cx(old))*S.court.dir,workTicks});
  }
}
console.log('focused real paid move',moved);
// Unboosted actual match: both factions naturally expand and complete their
// genuinely ordered replacement sections, no direct resources or placements.
const g=new Sim({seed:1}),moves=[[],[]],orders=new Map(),finished=new Set();
for(let i=0;i<=18000&&g.winner<0;i++){
  g.step(.1);const events=g.events;
  for(const e of events){
    if(e.type==='wallRetired'){assert.ok(!g.duel.truce);const S=g.sides[e.s];assert.ok(S.wallRetired.has(e.cell)&&g.block[e.cell]===0);assert.ok(((e.newCell%W+.5)-e.x)*S.court.dir>=3);moves[e.s].push(e);assert.ok(events.some(o=>o.type==='wallOrdered'&&o.s===e.s&&o.cell===e.newCell),'same-tick paid replacement');}
    if(e.type==='wallOrdered')orders.set(e.cell,e.id);
    if(e.type==='built'&&e.building==='wall'){const b=g.buildings.find(b=>b.s===e.s&&b.type==='wall'&&b.done&&b.x+.5===e.x&&b.y+.5===e.y);if(b)finished.add(b.id);}
  }
  g.events.length=0;
  if(g.time>=1200&&moves.every(a=>a.some(e=>finished.has(orders.get(e.newCell)))))break;
}
assert.ok(moves.every(a=>a.length>0),'actual natural expansion retires walls on both sides');for(const a of moves)assert.ok(a.some(e=>finished.has(orders.get(e.newCell))),'actual replacement finished in both towns');
assert.ok(g.sides.every(S=>g.walls(S.s).length<=WALL.most&&S.gold>=0&&S.wood>=0&&S.stone>=0));
console.log('natural paid wall moves',moves.map(a=>a.length),'actual completed at',g.time);
