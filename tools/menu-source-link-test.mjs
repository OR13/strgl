import { launchFixtureBrowser,startServer,devices,pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync,readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
const src='https://github.com/OR13/strgl',url='http://127.0.0.1:'+server.address().port+'/?seed=7';
const out=process.env.STRGL_SHOTS;if(out)mkdirSync(out,{recursive:true});
try{for(const [name,opts] of [['desktop',devices.desktop],['android',devices.android],['short',{viewport:{width:844,height:390},hasTouch:true,isMobile:true}]]){
 const ctx=await browser.newContext(opts),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 // Exercise the actual navigational target without fetching a third-party site.
 await ctx.route(src,r=>r.fulfill({contentType:'text/html',body:'<title>Source link fixture</title>'}));
 await page.goto(url);await page.waitForFunction(()=>globalThis.__strgl?.sim);
 assert.equal(await page.title(),'strgl · '+version);
 const badge=page.locator('#game-version');assert.equal(await badge.textContent(),version);assert.ok(await badge.isVisible());
 const titleBounds=await page.evaluate(()=>{const h=document.querySelector('#menu-home h1').getBoundingClientRect(),b=document.querySelector('#game-version').getBoundingClientRect();return b.x>=h.x&&b.x+b.width<=h.x+h.width&&b.y>=0&&b.y+b.height<=innerHeight;});
 assert.ok(titleBounds,'version fits in main menu heading');
 const link=page.getByRole('link',{name:'GitHub source (opens in a new tab)'});
 assert.ok(await link.isVisible());assert.equal(await link.getAttribute('href'),src);assert.equal(await link.getAttribute('target'),'_blank');assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
 assert.equal(await page.locator('#menu-home > :last-child').getAttribute('id'),'watch');
 const bounds=await page.evaluate(()=>{const r=id=>{const b=document.querySelector(id).getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}};return {source:r('#github-source'),watch:r('#watch'),width:innerWidth,height:innerHeight};});
 for(const b of [bounds.source,bounds.watch])assert(b.x>=0&&b.y>=0&&b.x+b.w<=bounds.width&&b.y+b.h<=bounds.height,'both controls fit initial viewport '+JSON.stringify(bounds));
 assert(bounds.source.y>=bounds.watch.y+bounds.watch.h,'external project link follows last gameplay action');
 if(out)await page.screenshot({path:out+'/'+name+'-main.png'});
 const before=await page.evaluate(()=>({seed:__strgl.sim.map.seed,human:__strgl.sim.human,paused:__strgl.paused,speed:__strgl.speed,menu:document.querySelector('#title').classList.contains('open')}));
 if(!opts.hasTouch){await link.focus();assert.equal(await page.evaluate(()=>document.activeElement.id),'github-source');}
 const popup=ctx.waitForEvent('page');
 await (opts.hasTouch?link.tap():page.keyboard.press('Enter'));
 const newPage=await popup;await newPage.waitForLoadState('domcontentloaded');assert.equal(newPage.url(),src);assert.equal(await newPage.evaluate(()=>window.opener),null);await newPage.close();
 assert.deepEqual(await page.evaluate(()=>({seed:__strgl.sim.map.seed,human:__strgl.sim.human,paused:__strgl.paused,speed:__strgl.speed,menu:document.querySelector('#title').classList.contains('open')})),before,'external link leaves game unchanged');
 for(const id of ['#setup-open','#settings-open']){await page.locator(id).click();assert.equal(await link.isVisible(),false);await page.locator('[data-menu-home]:visible').click();assert.ok(await link.isVisible());}
 await pressControl(page,'#watch',!!opts.hasTouch);assert.equal(await link.isVisible(),false);
 assert.deepEqual(errors,[]);console.log(name,bounds,'PASS');await ctx.close();
}}finally{await browser.close();server.close();}
