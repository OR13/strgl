// Actual trusted desktop/mobile gestures and WebAudio; does not wait a whole song (music-shuffle-cycle does).
import { launchFixtureBrowser,startServer,pressControl,devices } from './browser-support.mjs';
import {createRequire} from 'node:module';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
try{for(const name of ['desktop','android']){
 const context=await browser.newContext(devices[name]),p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const press=selector=>pressControl(p,selector,name==='android'),audio=()=>p.evaluate(()=>__strgl.audio),until=(f,a)=>p.waitForFunction(f,a,{timeout:30000});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await until(()=>globalThis.__strgl?.sim&&!__strgl.loading);assert.equal((await audio()).state,'none');
 await p.evaluate(()=>{globalThis.rand0=Math.random;Math.random=()=>.99;});await press('#settings-open');await until(()=>__strgl.audio.menu&&__strgl.audio.theme===0&&__strgl.audio.voices>0);await p.evaluate(()=>{Math.random=rand0;delete globalThis.rand0;});
 const title=await audio();assert.equal(title.theme,0);assert.equal(title.matchTrack,-1);
 await press('#sides [data-side="0"]');await until(()=>!__strgl.audio.menu&&__strgl.audio.theme===0&&__strgl.audio.bar>=1);const battle=await audio();assert.ok(battle.bar>=1);
 await press('#menu');await until(()=>__strgl.audio.menu&&__strgl.audio.theme===0);const paused=await audio();assert.ok(paused.matchBar>=battle.bar,'same ID independent bar');
 await press('#resume');await until(n=>!__strgl.audio.menu&&__strgl.audio.theme===0&&__strgl.audio.bar>=n,paused.matchBar);
 await press('#menu');await press('#settings-open');const menu=await audio();await p.evaluate(()=>{globalThis.rand0=Math.random;Math.random=()=>.13;});await press('#shuffle');await p.evaluate(()=>{Math.random=rand0;delete globalThis.rand0;});
 assert.equal((await audio()).theme,menu.theme);assert.equal((await audio()).matchTrack,7);await press('#resume');await until(()=>!__strgl.audio.menu&&__strgl.audio.theme===7&&__strgl.audio.voices>0);
 await press('#menu');await press('#shuffle');assert.ok((await audio()).menu);assert.equal((await audio()).matchTrack,0);
 await press('#music');await until(()=>__strgl.audio.decks===0&&!__strgl.audio.timer);await press('#resume');assert.equal((await audio()).decks,0);
 await press('#menu');await press('#music');await until(()=>__strgl.audio.menu&&__strgl.audio.voices>0);assert.ok((await audio()).decks<=2);assert.deepEqual(errors,[]);
 console.log('PASS',name,'trusted title gesture, same-score independent bar, explicit match shuffle, muted resume, menu restoration');await context.close();
}}finally{await browser.close();server.close();}
