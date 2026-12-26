import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
const url='http://127.0.0.1:'+server.address().port+'/?seed=7';
try{for(const name of ['desktop','android']){
 const c=await browser.newContext(devices[name]),p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));await p.goto(url);await p.waitForFunction(()=>globalThis.__strgl?.sim);
 await pressControl(p,'#setup-open');const watch=p.locator('#watch'),controls=p.locator('.watch-speed');
 assert(await watch.isVisible()&&await controls.isVisible());
 const a=await watch.boundingBox(),b=await controls.boundingBox();assert(Math.abs(a.y-b.y)<2&&b.x>=a.x+a.width-2,'speed control beside Watch');
 await pressControl(p,'[data-speed="4"]');assert.equal(await p.evaluate(()=>__strgl.speed),4);
 assert.equal(await p.evaluate(()=>localStorage.getItem('strgl.speed')),'4');
 await pressControl(p,'#watch');await p.waitForTimeout(500);
 assert.equal(await p.evaluate(()=>__strgl.speed),4);
 await p.reload();await p.waitForFunction(()=>globalThis.__strgl?.sim);assert.equal(await p.evaluate(()=>__strgl.speed),4);
 await pressControl(p,'#setup-open');assert.equal(await p.locator('[data-speed="4"]').getAttribute('aria-pressed'),'true');await pressControl(p,'#watch');assert.equal(await p.evaluate(()=>__strgl.me),-1);
 await pressControl(p,'#menu');await pressControl(p,'#restart');await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>__strgl.speed),4);
 await pressControl(p,'#menu');await pressControl(p,'[data-speed="0"]');assert.equal(await p.evaluate(()=>__strgl.speed),0);assert.equal(await p.evaluate(()=>localStorage.getItem('strgl.speed')),'4');
 assert.deepEqual(errors,[]);console.log(name,'Watch speed beside control; 4x reload and restart persisted; temporary pause separate');await c.close();
}}finally{await browser.close();server.close()}
