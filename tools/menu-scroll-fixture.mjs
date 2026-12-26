import { launchFixtureBrowser, startServer, devices, selectDevices, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium }=createRequire(import.meta.url)('playwright'), server=await startServer('0'), browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS || '/tmp/strgl-scroll-shots';mkdirSync(out,{recursive:true});
try{
for (const [name,opts] of [['desktop',devices.desktop],['android',devices.android],['short',{viewport:{width:844,height:390},hasTouch:true,isMobile:true}]]){
 const ctx=await browser.newContext(opts),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await page.waitForFunction(()=>globalThis.__strgl?.sim);await page.screenshot({path:out+'/'+name+'-start.png'});
 await pressControl(page,'#watch',!!opts.hasTouch);await page.click('#menu');await page.click('#setup-open');await page.screenshot({path:out+'/'+name+'-live-menu.png'});
 const menu=await page.evaluate(()=>{const r=document.querySelector('.card').getBoundingClientRect(),w=document.querySelector('#watch').getBoundingClientRect(),rr=document.querySelector('#restart').getBoundingClientRect(),v=document.querySelector('#title');return {card:[r.x,r.y,r.width,r.height],watch:[w.x,w.y,w.width,w.height],restart:[rr.x,rr.y,rr.width,rr.height],viewport:[innerWidth,innerHeight],scroll:[v.clientHeight,v.scrollHeight],bodyScroll:[document.body.scrollWidth,document.body.clientWidth]};});
 await pressControl(page,'#guide-open',!!opts.hasTouch);await page.waitForSelector('#guide.open');await page.screenshot({path:out+'/'+name+'-guide.png'});
 const guide=await page.evaluate(()=>{const f=document.querySelector('.gd-frame').getBoundingClientRect(),p=document.querySelector('.gd-paper').getBoundingClientRect(),b=document.querySelector('#gd-back').getBoundingClientRect();return {frame:[f.x,f.y,f.width,f.height],paper:[p.x,p.y,p.width,p.height],back:[b.x,b.y,b.width,b.height],viewport:[innerWidth,innerHeight],scroll:[document.querySelector('.gd-paper').clientHeight,document.querySelector('.gd-paper').scrollHeight]}});
 if(process.env.STRGL_ASSERT){
  assert.ok(guide.frame[2]<guide.viewport[0]-7 && guide.frame[3]<guide.viewport[1]-7,'contained scroll');
  assert.ok(guide.paper[3]>100,'paper area usable');
  assert.ok(guide.back[1]>=0 && guide.back[1]+guide.back[3]<=guide.viewport[1],'back visible');
  assert.ok(menu.watch[0]>=0&&menu.restart[0]+menu.restart[2]<=menu.viewport[0],'bottom actions fit horizontally');
  assert.ok(menu.watch[1]+menu.watch[3]<=menu.viewport[1]&&menu.restart[1]+menu.restart[3]<=menu.viewport[1],'bottom actions visible vertically');
  await page.click('#gd-tab-heroes');assert.ok(await page.locator('.gd-card.hero').count()>0);await page.click('#gd-tab-research');await page.click('#gd-back');assert.ok(await page.locator('#title.open').isVisible());
 }
 assert.deepEqual(errors,[]);console.log(name,JSON.stringify({menu,guide}));
 await ctx.close();
}
}finally{await browser.close();server.close();}
