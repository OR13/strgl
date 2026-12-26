import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
const shots=process.env.STRGL_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
try{for(const name of ['desktop','android']){if(process.env.STRGL_ONLY&&process.env.STRGL_ONLY!==name)continue;
 const context=await browser.newContext(devices[name]),p=await context.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=3');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);
 const touch=!!devices[name].hasTouch;await pressControl(p,'#sides [data-side="0"]',touch);
 assert.ok(!await p.locator('#duel-countdown').isVisible());
 const arena=await p.evaluate(async()=>{
   const g=__strgl.sim,v=__strgl.view,{ISLE}=await import('./src/map.js');g.waveAt=g.time+1000;g.social.quiet=true;g.duel.nextChallenge=1e9;
   if(g.wild)g.wild.hunting=false;const heroes=g.units.filter(u=>u.type==='champion');
   for(const S of g.sides){S.think=1e9;S.grain=100;const h=heroes.find(u=>u.s===S.s);Object.assign(h,{x:ISLE.x+(S.s?.45:-.45),y:ISLE.y,state:'guard',rest:false,flee:false,meal:null,hunt:null});const b=g.standing(S.s,'barracks')||g.place(S.s,'barracks',0,true);for(let i=0;i<3;i++){const u=g.spawn(S.s,'melee',b),q=g.standSlots(S.s)[i+1];Object.assign(u,{x:q.x,y:q.y,state:'guard'});}}
   if(!g.callDuel(0))throw Error('fixture challenge refused');
   for(let i=0;i<3600&&g.duel.challenge?.ritual?.stage!=='countdown';i++){g.step();g.events.length=0;}
   if(!g.duelCountdown()||!g.duel.challenge.consumers.every((C,s)=>C.size>=2&&C.has(heroes[s].id)))throw Error('no real completed feast countdown');
   v.setZoom(24);v.aim(g.cx(g.sides[0].keep),g.cy(g.sides[0].keep),true);v.auto=true;
   return {x:ISLE.x,y:ISLE.y};
 });
 const btn=p.locator('#duel-countdown');await btn.waitFor({state:'visible'});
 const before=await p.evaluate(()=>({speed:__strgl.speed,me:__strgl.me,paused:__strgl.paused,t:__strgl.sim.time,wave:document.querySelector('#wave').textContent}));
 assert.match(before.wave,/^\d+:\d\d$/,'wave clock remains visible');assert.match(await btn.getAttribute('aria-label'),/Center camera/);
 const rect=await btn.boundingBox();assert(rect&&rect.y>=0&&rect.x>=0&&rect.x+rect.width<=devices[name].viewport.width&&rect.height>=44);
 await pressControl(p,'#duel-countdown',touch);
 const after=await p.evaluate(()=>({x:__strgl.view.look.x,y:__strgl.view.look.y,auto:__strgl.view.auto,speed:__strgl.speed,me:__strgl.me,paused:__strgl.paused,t:__strgl.sim.time}));
 assert.ok(Math.hypot(after.x-arena.x,after.y-arena.y)<.05,'camera centered on actual duel');assert.equal(after.auto,false);assert.equal(after.speed,before.speed);assert.equal(after.me,before.me);assert.equal(after.paused,before.paused);assert.ok(after.t>=before.t);
 const worldCountdown=await p.evaluate(()=>{
   // The active HUD countdown must remain intact, but not be queried by/drawn into a world frame.
   const {sim:g,view:v}=__strgl,original=g.duelCountdown;
   let calls=0;g.duelCountdown=function(){calls++;return original.call(this);};
   try{v.render(0,0);}finally{g.duelCountdown=original;}
   return {calls,active:original.call(g)};
 });
 assert.ok(worldCountdown.active>0,'the render was during real countdown');assert.equal(worldCountdown.calls,0,'No world countdown: the simulation count belongs exclusively to the top HUD');
 if(shots)await p.screenshot({path:shots+'/'+name+'-duel-clock-only.png'});
 assert.deepEqual(errors,[]);console.log(name,'live paid-feast countdown centered arena via real pointer/touch while wave clock and simulation stayed live');await context.close();
}}finally{await browser.close();server.close()}
