// One short actual Android-sized smoke after exact deployed asset verification.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { devices } from '../browser-support.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url, out, kind = 'android', version, candidate] = process.argv.slice(2);
if (!url || !out || !version || !candidate || !Object.hasOwn(devices,kind)) throw new Error('usage: smoke.mjs URL OUTPUT_DIRECTORY android|desktop EXPECTED_VERSION EXPECTED_SHA|local');
const target = new URL(url); target.searchParams.set('seed','5');
await mkdir(out,{recursive:true});
let browser;
try {
  browser = await chromium.launch({channel:process.env.STRGL_CHROME_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']});
  const ctx = await browser.newContext(devices[kind]), page = await ctx.newPage(), errors = [], assets = [];
  page.on('requestfailed',r=>{if(r.url().startsWith(target.origin))errors.push(r.failure()?.errorText+' '+r.url())});
  page.on('request',r=>{if(r.url().startsWith(target.origin)&&/\.(?:js|css)$/.test(new URL(r.url()).pathname))assets.push(r.url())});
  page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('response',r=>{if(r.status()>=400 && r.url().startsWith(target.origin))errors.push(r.status()+' '+r.url());});
  await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>globalThis.__strgl?.sim,{},{timeout:60000});
  const touch=!!devices[kind].hasTouch;
  const button = '#sides [data-side="0"]'; if(touch) await page.tap(button); else await page.click(button);
  await page.waitForFunction(()=>__strgl.sim.human===0,{},{timeout:60000});
  const t=await page.evaluate(()=>__strgl.sim.time);
  await page.waitForFunction(t=>__strgl.sim.time>t+0.2,t,{timeout:60000});
  assert.ok(await page.locator('#orb0').isVisible()); assert.ok(await page.locator('#orb1').isVisible());
  await page.evaluate(()=>{const k=__strgl.sim.sides[0].keep,v=__strgl.view;v.auto=false;v.setZoom(21);v.aim(k.x+k.w/2,k.y+k.h/2,true);});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.screenshot({path:path.join(out,kind+'-battle.png')});
  const [x,y]=await page.evaluate(()=>{const k=__strgl.sim.sides[0].keep;return __strgl.view.screen(k.x+k.w/2,1.6,k.y+k.h/2);});
  if(touch) await page.touchscreen.tap(x,y); else await page.mouse.click(x,y);
  // The fixed radial root intentionally has zero area; its visible ring and card are the interactive surface.
  await page.waitForSelector('#radial:not([hidden]) .rd-ring:visible',{timeout:30000});
  await page.waitForSelector('#radial:not([hidden]) .rd-card:visible',{timeout:30000});
  assert.ok(await page.evaluate(()=>__strgl.radial.isOpen()),'radial runtime did not open');
  const before=await page.evaluate(()=>__strgl.sim.time);
  await page.waitForFunction(t=>__strgl.sim.time>t+0.2,before,{timeout:30000});
  await page.screenshot({path:path.join(out,kind+'-radial.png')});
  const press=async sel=>touch?await page.tap(sel):await page.click(sel);
  await press('#radial .rd-opt[data-id="m1"]');
  await page.waitForSelector('#radial .rd-confirm:visible');
  await press('#menu'); await page.waitForSelector('#title.open');
  const paused=await page.evaluate(()=>__strgl.sim.time);
  await page.waitForTimeout(350); assert.equal(await page.evaluate(()=>__strgl.sim.time),paused,'main menu did not pause simulation');
  assert.equal(await page.locator('#title #overview').count(), 0);
  await press('#resume'); await press('#orb0');
  await page.waitForSelector('#research-panel.open[data-side="0"][data-mode="own"]',{timeout:30000});
  assert.ok(assets.length>=4,'missing required JS/CSS');
  assert.ok(assets.every(a=>new URL(a).searchParams.get('v')===version), 'mixed asset versions');
  if(candidate!=='local'){const marker=await (await page.request.get(new URL('release.json',target).href)).json();assert.deepEqual(marker,{sha:candidate,version});}
  await page.screenshot({path:path.join(out,kind+'-research.png')});
  await press('#rp-close');
  await page.waitForFunction(t=>__strgl.sim.time>t+0.2,paused);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,device:kind,candidate,version,url:target.href,checks:['real-start','clock-advance','orbs-visible','radial-preview','paused-own-overview','resume','no-page-or-asset-errors']}));
} finally {await browser?.close();}
