import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS;
if(out)mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
 const context=await browser.newContext(devices[name]),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
 await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);
 await pressControl(page,'#watch',!!devices[name].hasTouch);
 await page.evaluate(()=>{const g=__strgl.sim;window.advanceFeast=g.step.bind(g);g.step=()=>{};__strgl.view.auto=false;});
 const capture=async(kind,side)=>{
   const state=await page.evaluate(async({kind,side})=>{const g=__strgl.sim,v=__strgl.view,{ISLE}=await import('../src/map.js');let found=false;
     for(let i=0;i<4000&&!found;i++){
       if(kind==='cook')found=g.wild.spits.some(p=>p.island&&p.s===side&&p.lit&&p.raw>.1&&p.heat>.65);
       else if(kind==='eat')found=g.duel.seat[side]?.duelMealUntil>g.time&&g.duel.seat[side].duelMealSource==='hunt';
       else found=g.duelCountdown()>0;
       if(!found){window.advanceFeast();g.events.length=0;}
     }
     const p=g.feastCenter(side),h=g.duel.seat[side];v.setZoom(kind==='countdown'?19:9);v.aim(kind==='countdown'?ISLE.x:p.x,kind==='countdown'?ISLE.y:p.y,true);v.render(0,0);
     return {found,t:g.time,ledger:g.wild.islandLedger,consumers:g.duel.challenge?.consumers?.map(c=>c.size),heroMeal:h?.duelMealSource,stage:g.duel.challenge?.ritual?.stage};
   },{kind,side});assert.ok(state.found,JSON.stringify(state));await page.waitForTimeout(120);if(out)await page.screenshot({path:`${out}/${name}-${kind}-${side}.png`});return state;
 };
 // In natural seed7 Good cooks before Evil. Capture in order without resetting any gameplay.
 const good=await capture('cook',0),evil=await capture('cook',1);
 // One hero may already have eaten during asymmetric cooking; if so, its recorded meal is
 // verified at countdown alongside both distinct diners; capture whichever hero still eats now.
 const eating=await page.evaluate(()=>{const g=__strgl.sim;for(let i=0;i<2000;i++){const h=g.duel.seat.find(u=>u?.duelMealUntil>g.time&&u.duelMealSource==='hunt');if(h)return h.s;window.advanceFeast();g.events.length=0;}return -1;});
 assert(eating>=0);await capture('eat',eating);const countdown=await capture('countdown',0);
 assert(countdown.consumers.every(n=>n>=3));assert(countdown.ledger.every(L=>L.killed>0&&L.delivered>0&&L.cooked>0&&L.eaten>=3));
 assert(await page.locator('#duel-countdown').isVisible());assert.deepEqual(errors,[]);
 console.log(name,JSON.stringify({good:good.t,evil:evil.t,eating,countdown:countdown.t,ledger:countdown.ledger}));await context.close();
}}finally{await browser.close();server.close()}
