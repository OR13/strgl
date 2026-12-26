// A real WebAudio clock, not simulated elapsed time. An unplayed title/menu is silent;
// its first trusted gesture starts the shortest original score, then the next actual bag member.
import { launchFixtureBrowser,startServer,pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
try{
 const page=await browser.newPage({viewport:{width:1000,height:600}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');
 await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);assert.equal(await page.evaluate(()=>__strgl.audio.state),'none');
 await page.evaluate(()=>{globalThis.__originalRandom=Math.random;Math.random=()=>.35;});
 await pressControl(page,'#settings-open');await page.waitForFunction(()=>__strgl.audio.menu&&__strgl.audio.track==='Ashen Drum (Breakbeat)'&&__strgl.audio.voices>0);
 await page.evaluate(()=>{Math.random=__originalRandom;delete globalThis.__originalRandom;});
 const start=Date.now();await page.waitForFunction(()=>__strgl.audio.menu&&__strgl.audio.track==='Hearthlight',null,{timeout:100_000});
 assert.ok(Date.now()-start>55_000,'track must play through rather than immediately skip');
 let a=await page.evaluate(()=>__strgl.audio);assert.ok(a.bar===0||a.bar===1);assert.ok(a.decks<=2&&a.timer);
 console.log('PASS real automatic MENU rotation after',((Date.now()-start)/1000).toFixed(1),'seconds, next',a.track,'bar',a.bar);
 await pressControl(page,'#sides [data-side="1"]');await page.waitForFunction(()=>!__strgl.audio.menu&&__strgl.audio.track==='Graveyard Groove'&&__strgl.audio.voices>0&&__strgl.audio.bar>=2);
 await pressControl(page,'#menu');await page.waitForFunction(()=>__strgl.audio.menu&&__strgl.audio.track==='Hearthlight');
 const paused=await page.evaluate(()=>__strgl.audio.matchBar);assert.ok(paused>=2);console.log('PASS faction theme paused at bar',paused);
 await pressControl(page,'#resume');await page.waitForFunction(paused=>!__strgl.audio.menu&&__strgl.audio.track==='Graveyard Groove'&&__strgl.audio.bar>=paused,paused);
 // Both new tracks are available in gameplay shuffle. The menu is always independent of that preference.
 for(const [r,name] of [[.13,'Silver Circuit'],[.12,'Iron Ritual']]){
  await pressControl(page,'#menu');await pressControl(page,'#settings-open');const menuTrack=await page.evaluate(()=>__strgl.audio.track);
  await page.evaluate(r=>{globalThis.__originalRandom=Math.random;Math.random=()=>r;},r);
  await pressControl(page,'#shuffle');await page.evaluate(()=>{Math.random=__originalRandom;delete globalThis.__originalRandom;});
  assert.equal(await page.evaluate(()=>__strgl.audio.track),menuTrack,'game selector must not reset the menu');
  await pressControl(page,'#resume');await page.waitForFunction(name=>!__strgl.audio.menu&&__strgl.audio.track===name&&__strgl.audio.voices>0,name);console.log('PASS explicit gameplay shuffle',name);
  await pressControl(page,'#menu');await pressControl(page,'#shuffle');await pressControl(page,'#resume');await page.waitForFunction(()=>!__strgl.audio.menu&&__strgl.audio.track==='Graveyard Groove');
 }
 await pressControl(page,'#menu');await pressControl(page,'#music');await page.waitForFunction(()=>__strgl.audio.decks===0&&!__strgl.audio.timer);
 await pressControl(page,'#resume');assert.equal(await page.evaluate(()=>__strgl.audio.decks),0);
 await pressControl(page,'#menu');await pressControl(page,'#music');await page.waitForFunction(()=>__strgl.audio.menu&&__strgl.audio.voices>0);
 assert.deepEqual(errors,[]);console.log('PASS menu/match bags independent; faction default, resumed bar, explicit shuffle tracks and Music off/on all verified.');
}finally{await browser.close();server.close();}
