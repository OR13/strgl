import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
try{for(const name of ['desktop','android']){
 const context=await browser.newContext(devices[name]),p=await context.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim);
 await pressControl(p,'#setup-open');await pressControl(p,'#sides [data-side="0"]');
 await p.evaluate(async()=>{const g=__strgl.sim,{HEROES}=await import('/src/data.js?v=0.2.14');g.waveAt=1e9;g.social.quiet=true;for(const S of g.sides){S.think=1e9;const b=g.standing(S.s,'barracks')||g.place(S.s,'barracks',0,true);b.done=true;S.losses[HEROES.champion.class]=99;b.train='champion';const h=g.spawn(S.s,'champion',b);if(!h)throw Error('cannot train hero');b.train=null;}g.duel.nextChallenge=1e9;});
 const btn=p.locator('[data-challenge="0"]');await btn.waitFor({state:'visible'});await p.waitForFunction(()=>!document.querySelector('[data-challenge="0"]').disabled);
 assert(!await p.locator('[data-challenge="1"]').isVisible());await pressControl(p,'[data-challenge="0"]');await p.waitForFunction(()=>__strgl.sim.duel.challenge?.by===0);
 assert.equal(await p.evaluate(()=>__strgl.sim.duel.seat.filter(Boolean).length),2);assert.deepEqual(errors,[]);console.log(name,'manual challenge called via real visible Duel button');await context.close();
}}finally{await browser.close();server.close()}
