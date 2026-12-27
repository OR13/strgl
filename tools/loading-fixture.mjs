import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer('0'), browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS||'/tmp/strgl-loading';
mkdirSync(out,{recursive:true});
const url='http://127.0.0.1:'+server.address().port+'/?seed=7';
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
try{
 for(const [name,opts] of [['desktop',devices.desktop],['android',devices.android],['short',{viewport:{width:844,height:390},isMobile:true,hasTouch:true}]]){
  const ctx=await browser.newContext({...opts,reducedMotion:'reduce'});
  await ctx.addInitScript(()=>{
    localStorage.setItem('strgl.speed','4');
    window.loadStages=[];
    // Observe the stage changes and checkpoints at the actual browser's RAF,
    // not fabricated progress values. The root's busy interval is measured
    // by the normal renderer; this observer never modifies the app's timing.
    new MutationObserver(records=>{
      const el=document.querySelector('#loading');
      if(!el)return;
      for(const record of records)if(record.target===el&&record.attributeName==='data-stage'){
        const stage=el.dataset.stage, progress=document.querySelector('#load-progress-bar')?.value;
        window.loadStages.push({stage,progress,kind:'change',time:performance.now()});
        requestAnimationFrame(()=>window.loadStages.push({stage,progress,kind:'paint',time:performance.now()}));
      }
    }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-stage']});
  });
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Deliberately withhold the module: initial loader must be painted by the
  // HTML and CSS, before a single instruction of game JS has executed.
  let release;
  const held=new Promise(resolve=>release=resolve);
  await page.route('**/src/main.js?*',async route=>{await held;await route.continue();});
  await page.goto(url,{waitUntil:'commit'});
  await page.waitForSelector('#loading');
  await page.locator('link[rel="stylesheet"]').evaluate(e=>new Promise(resolve=>e.sheet?resolve():e.addEventListener('load',resolve,{once:true})));
  await page.screenshot({path:out+'/'+name+'-initial.png'});
  assert.equal(await page.locator('#load-status').innerText(),'Loading renderer');
  assert.equal(await page.locator('#load-version').textContent(),version);
  assert.equal(await page.locator('#load-progress-bar').evaluate(el=>el.value),0);
  assert.equal(await page.locator('#load-progress-bar').count(),1);
  assert.equal(await page.locator('.load-tip:visible').count(),1);
  const firstTip=await page.locator('.load-tip:visible').textContent();
  assert(firstTip.length>35,'readable gameplay tip available before module download');
  const fitted=await page.evaluate(()=>['.load-content','.load-crest','#load-progress-bar','.load-tip:not([hidden])','#load-version'].every(sel=>{
    const {left,right,top,bottom}=document.querySelector(sel).getBoundingClientRect();return left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight;
  }));
  assert(fitted,name+' version, crest, progress and hint fit the viewport');
  assert.equal(await page.evaluate(()=>typeof __strgl),'undefined');
  assert(await page.locator('#title').evaluate(x=>x.inert));
  assert.equal(await page.locator('#loading').evaluate(el=>getComputedStyle(el).display),'grid');
  release();
  await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,{timeout:60000});
  assert(await page.locator('#title').isVisible());
  assert.equal(await page.evaluate(()=>__strgl.speed),4);
  await pressControl(page,'#watch',!!opts.hasTouch);
  await page.waitForFunction(()=>!__strgl.loading&&!__strgl.paused);
  assert.equal(await page.evaluate(()=>__strgl.speed),4);
  await page.waitForFunction(()=>__strgl.audio.state==="running",{timeout:15000});
  const before=await page.evaluate(()=>({seed:__strgl.sim.map.seed,sim:__strgl.sim.time}));
  await pressControl(page,'#menu',!!opts.hasTouch);
  // Capture actual compositor frames during restart. Every frame is ACKed
  // immediately, then persisted locally for inspection.
  const cdp=await ctx.newCDPSession(page), frames=[];
  cdp.on('Page.screencastFrame',e=>{
    cdp.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});
    frames.push(e.data);
  });
  await cdp.send('Page.startScreencast',{format:'png',everyNthFrame:1});
  await page.evaluate(()=>{window.loadStages.length=0;});
  // A second direct click exercises the internal gate even though real input
  // is already disabled by the modal. Only one seed can be created.
  await page.evaluate(()=>{const b=document.querySelector('#restart');b.click();b.click();});
  await page.waitForFunction(()=>!__strgl.loading&&!__strgl.paused,{timeout:60000});
  await cdp.send('Page.stopScreencast');
  for(const [i,data] of frames.entries())writeFileSync(out+'/'+name+'-restart-'+i+'.png',Buffer.from(data,'base64'));
  const after=await page.evaluate(()=>({
    seed:__strgl.sim.map.seed,speed:__strgl.speed,side:__strgl.me,time:__strgl.sim.time,stages:window.loadStages,
    inert:document.querySelector('#field').inert,
    storage:localStorage.getItem('strgl.speed'),tip:document.querySelector('.load-tip:not([hidden])').textContent
  }));
  assert.notEqual(after.seed,before.seed);assert.equal(after.side,-1);assert.equal(after.speed,4);
  assert.equal(after.storage,'4');assert.notEqual(after.tip,firstTip,'next real load selects a new hint');assert.equal(after.inert,false);
  assert.equal(await page.evaluate(()=>__strgl.audio.state),'running');
  assert.deepEqual(after.stages.filter(s=>s.kind==='change').map(s=>s.stage),['1','2','3']);
  assert.deepEqual(after.stages.filter(s=>s.kind==='change').map(s=>s.progress),[1,2,4]);
  for(const stage of ['1','2','3'])assert(after.stages.some(s=>s.kind==='paint'&&s.stage===stage),'stage presented to animation frame: '+stage);
  assert(frames.length>1,'screencast rendered multiple frames');
  assert.deepEqual(errors,[]);
  console.log(name,{before,after,frames:frames.length});
  await ctx.close();
 }
 const failed=await browser.newPage();
 await failed.route('**/src/main.js?*',route=>route.abort());
 await failed.goto(url);
 await failed.waitForSelector('#load-retry:not([hidden])');
 assert.equal(await failed.locator('#load-status').innerText(),'Could not load the game');
 assert.equal(await failed.evaluate(()=>document.activeElement.id),'load-retry');
 await failed.close();
}finally{await browser.close();server.close();}
