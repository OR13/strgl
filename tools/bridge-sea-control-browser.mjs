import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-bridge-sea-control-shots';mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warn=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warn.push(e.text());});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=1');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});await pressControl(p,'#watch',!!devices[name].hasTouch);await p.waitForFunction(()=>!__strgl.paused&&!__strgl.loading&&__strgl.sim.time>.15);
 const initial=await p.evaluate(()=>{
   const g=__strgl.sim,n=g.naval,v=__strgl.view,B=n.bridgeBattle,step=g.step.bind(g);window.advanceSea=step;g.step=()=>{};g.waveAt=1e9;g.social.quiet=true;g.duel.nextChallenge=1e9;v.auto=false;
   for(const S of g.sides){S.think=1e9;Object.assign(S,{gold:10000,wood:10000,stone:10000,grain:100,gems:100});for(const t of ['dock','shipyard','navy','market'])g.standing(S.s,t)||g.place(S.s,t,0,true);for(const id of ['n1','n2','n3','n4'])S.tech.add(id);
     for(const type of ['galley','fishing']){const before=[S.gold,S.wood,S.stone],price=n.status(S.s,type).cost;if(!g.buyAt(S.s,g.finished(S.s,'shipyard'),'ship:'+type))throw Error('purchase failed');if(before.some((q,i)=>q-[S.gold,S.wood,S.stone][i]!== (price[['gold','wood','stone'][i]]||0)))throw Error('payment not exact');}
   }
   return {B:{x:B.x,y:B.y},queued:n.queue.map(q=>q.length),ships:n.ships.length};
 });
 assert.deepEqual(initial.queued,[2,2]);assert.equal(initial.ships,0);
 const capture=async(kind)=>{
   const state=await p.evaluate(kind=>{
     const g=__strgl.sim,n=g.naval,B=n.bridgeBattle,v=__strgl.view;
     let found=false,hit=0;
     for(let j=0;j<5000;j++){
       advanceSea();
       const ships=n.ships.filter(a=>a.type==='galley'&&a.hp>0);
       const shot=g.events.find(e=>e.type==='broadside'&&e.ship==='galley'&&Math.hypot(e.x-B.x,e.y-B.y)<13);
       hit+=g.events.filter(e=>e.type==='shipHit'&&e.ship==='galley').length;
       if(shot&&kind==='fire'){v.onEvent(shot);found=true;g.events.length=0;break;}
       if(kind==='damage'&&hit>0&&ships.some(a=>a.hp<a.max)){found=true;g.events.length=0;break;}
       if(kind==='approach'&&ships.length===2&&ships.every(a=>Math.hypot(a.x-B.x,a.y-B.y)<18)&&!shot){found=true;g.events.length=0;break;}
       g.events.length=0;
     }
     const ships=n.ships.filter(a=>a.type==='galley'&&a.hp>0).map(a=>({s:a.s,x:a.x,y:a.y,hp:a.hp,max:a.max,state:a.state}));
     v.setZoom(21);v.aim(B.x,(B.y+ships.reduce((a,q)=>a+q.y,0)/Math.max(1,ships.length))/2,true);v.render(0,0);
     return {kind,found,t:g.time,ships,shots:n.shots.length,hit,ruin:g.layout.ruins[0].rubble.length};
   },kind);
   assert(state.found,JSON.stringify(state));assert.equal(state.ships.length,2);assert.ok(state.ships.every(a=>Math.hypot(a.x-initial.B.x,a.y-initial.B.y)<18));
   await p.waitForTimeout(120);await p.screenshot({path:out+'/'+name+'-'+kind+'.png'});return state;
 };
 const a=await capture('approach'),f=await capture('fire'),d=await capture('damage');
 assert(f.shots>0&&d.hit>0&&d.ships.some(a=>a.hp<a.max));assert(a.ruin===f.ruin&&f.ruin===d.ruin);
 assert.deepEqual(errors,[]);assert.ok(!warn.some(w=>w.includes('batch full')));
 console.log(name,JSON.stringify([a,f,d]));await ctx.close();
}}finally{await browser.close();server.close();}
