import { launchFixtureBrowser,startServer,devices } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync,writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'), server=await startServer('0'), browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS||'/tmp/strgl-menu-shuffle-shots';mkdirSync(out,{recursive:true});
const url='http://127.0.0.1:'+server.address().port+'/?seed=7';
let count=0;
try{
for (const [name,opts] of [['desktop',devices.desktop],['android',devices.android],['short',{viewport:{width:844,height:390},hasTouch:true,isMobile:true}]]){
  if(process.env.STRGL_ONLY&&(process.env.STRGL_ONLY==='render'||name!==process.env.STRGL_ONLY))continue;
  const ctx=await browser.newContext(opts),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await page.waitForFunction(()=>globalThis.__strgl?.sim);
  const shot=what=>page.screenshot({path:out+'/'+name+'-'+what+'.png'});
  const visible=s=>page.locator(s).isVisible();
  const home=()=>page.click('[data-menu-home]:visible');
  await shot('home');assert.ok(await visible('#setup-open'));assert.equal(await visible('#settings'),false);
  await page.click('#settings-open');await page.waitForFunction(()=>__strgl.audio.menu&&__strgl.audio.voices>0);await shot('settings');assert.ok(await visible('#shuffle'));
  assert.equal(await page.locator('#shuffle').textContent(),'Faction music');
  await home();await page.click('[data-speed="4"]');await page.click('#setup-open');await shot('setup');
  assert.ok(await visible('#diff'));assert.equal(await visible('#sides'),false);await home();assert.ok(await visible('#sides'));assert.match(await page.locator('#sides [data-side="0"]').textContent(),/Friendships and harmony/);
  assert.match(await page.locator('#sides [data-side="1"]').textContent(),/Violence and pain/);
  await page.click('#sides [data-side="1"]');await page.waitForFunction(()=>!__strgl.audio.menu&&__strgl.audio.theme===1&&__strgl.audio.voices>0);
  assert.equal(await page.evaluate(()=>__strgl.speed),4);
  assert.equal(await page.evaluate(()=>__strgl.audio.track),'Graveyard Groove');
  await page.click('#menu');await page.click('#settings-open');await page.click('#shuffle');
  await page.waitForFunction(()=>__strgl.audio.shuffle&&__strgl.audio.track!==null);
  const track=await page.evaluate(()=>__strgl.audio.matchTrack);assert.ok(track>=0);
  await home();await page.click('#sides [data-side="0"]');
  await page.waitForFunction(track=>!__strgl.audio.menu&&__strgl.audio.theme===track,track);assert.equal(await page.evaluate(()=>__strgl.audio.matchTrack),track,'shuffle stays selected when switching faction');
  await page.click('#menu');await page.click('#settings-open');await page.click('#shuffle');
  assert.equal(await page.evaluate(()=>__strgl.audio.matchTrack),0,'faction preference restored without interrupting the menu shuffle');
  assert.ok(await page.evaluate(()=>__strgl.audio.menu));
  await page.click('#shuffle');await page.click('#music');await page.waitForFunction(()=>__strgl.audio.decks===0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('strgl.shuffle')),'1');
  await page.reload();await page.waitForFunction(()=>globalThis.__strgl?.sim);
  await page.click('#settings-open');assert.equal(await page.locator('#shuffle').textContent(),'Shuffle music');
  assert.equal(await page.locator('#music').textContent(),'Music off');
  await page.click('#music');await home();await page.click('#guide-open');await page.waitForSelector('#guide.open');await page.click('#gd-tab-heroes');assert.ok(await page.locator('.gd-card.hero').count());await page.click('#gd-back');
  assert.ok(await visible('#menu-home'));assert.deepEqual(errors,[]);
  console.log('PASS',name,'page separation, faction labels, 4x, audio mode and persistence, Guide back, no JS errors');
  count++;await ctx.close();
}
const ctx=await browser.newContext(),page=await ctx.newPage();await page.goto(url);
const results=await page.evaluate(async()=>{
 const {TRACKS,render}=await import('/src/music-library.js?v=0.2.25');
 const result=[];
 for(let i=0;i<TRACKS.length;i++){
  const b=await render(i,28,8,24000),L=b.getChannelData(0),R=b.getChannelData(1);let q=0,peak=0,diff=0;
  for(let n=0;n<L.length;n++){const x=(L[n]+R[n])*.5;q+=x*x;peak=Math.max(peak,Math.abs(x));diff+=(L[n]-R[n])**2;}
  result.push({name:TRACKS[i].name,rms:Math.sqrt(q/L.length),peak,stereo:Math.sqrt(diff/L.length)});
 }
 return result;
});
for(const r of results){assert.ok(r.rms>.001&&r.peak<.19&&r.stereo>.0005,JSON.stringify(r));console.log('Rendered',r);}
await ctx.close();assert.equal(count,process.env.STRGL_ONLY==='render'?0:process.env.STRGL_ONLY?1:3);
}finally{await browser.close();server.close();}
