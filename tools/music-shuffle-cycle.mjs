// A real WebAudio clock, not simulated elapsed time. Pick the shortest original score in a
// fresh browser's shuffle bag, let it finish, and prove the next track begins at bar zero.
import { launchFixtureBrowser,startServer,pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
try{
 const page=await browser.newPage({viewport:{width:1000,height:600}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');
 await pressControl(page,'#sides [data-side="1"]');await page.waitForFunction(()=>__strgl.audio.track==='Graveyard Groove'&&__strgl.audio.voices>0);
 await pressControl(page,'#menu');await pressControl(page,'#settings-open');
 // Both new tracks must actually be available in the shuffle selector and play.
 for(const [r,name] of [[.13,'Silver Circuit'],[.12,'Iron Ritual']]){
  await page.evaluate(r=>{globalThis.__originalRandom=Math.random;Math.random=()=>r;},r);
  await pressControl(page,'#shuffle');await page.evaluate(()=>{Math.random=__originalRandom;delete globalThis.__originalRandom;});
  await page.waitForFunction(name=>__strgl.audio.track===name&&__strgl.audio.voices>0,name);
  await pressControl(page,'#shuffle');
  await page.waitForFunction(()=>__strgl.audio.track==='Graveyard Groove');
 }
 await page.evaluate(()=>{globalThis.__originalRandom=Math.random;Math.random=()=>.35;});
 await pressControl(page,'#shuffle');await page.evaluate(()=>{Math.random=__originalRandom;delete globalThis.__originalRandom;});
 await page.waitForFunction(()=>__strgl.audio.track==='Ashen Drum (Breakbeat)');
 const start=Date.now();
 await page.waitForFunction(()=>__strgl.audio.track==='Hearthlight',null,{timeout:95_000});
 assert.ok(Date.now()-start>55_000,'track must play through rather than immediately skip');
 const a=await page.evaluate(()=>__strgl.audio);assert.ok(a.bar===0||a.bar===1);assert.ok(a.decks<=2&&a.timer);assert.deepEqual(errors,[]);
 console.log('PASS real automatic track rotation after',((Date.now()-start)/1000).toFixed(1),'seconds, next',a.track,'bar',a.bar);
}finally{await browser.close();server.close();}
