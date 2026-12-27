import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer('0'), browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS||'/tmp/strgl-loading';
mkdirSync(out,{recursive:true});
const url='http://127.0.0.1:'+server.address().port+'/?seed=7&v=0.1.0'; // stale page query must not override the real release tag
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
try{
 console.log('browser-build '+browser.version());
 for(const [name,opts] of [['desktop',devices.desktop],['android',devices.android],['short',{viewport:{width:844,height:390},isMobile:true,hasTouch:true}],['tiny',{...devices.android,viewport:{width:320,height:640}}]]){
  const reduce=name==='short'||name==='tiny';
  const ctx=await browser.newContext({...opts,reducedMotion:reduce?'reduce':'no-preference'});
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
  const page=await ctx.newPage(),errors=[],mediaRequests=[];
  page.on('request',r=>{if(/\/(?:media\/|load-watch)/.test(new URL(r.url()).pathname))mediaRequests.push(r.url());});
  page.on('pageerror',e=>errors.push(e.message));
  // Deliberately withhold the module: initial loader must be painted by the
  // HTML and CSS, before a single instruction of game JS has executed.
  let release;
  const held=new Promise(resolve=>release=resolve);
  await page.route('**/src/main.js?*',async route=>{await held;await route.continue();});
  await page.goto(url,{waitUntil:'commit'});
  await page.waitForSelector('#loading');
  await page.locator('link[rel="stylesheet"]').evaluate(e=>new Promise(resolve=>e.sheet?resolve():e.addEventListener('load',resolve,{once:true})));
  assert.equal(await page.locator('.load-logo').getAttribute('src'),'favicon.svg');
  await page.waitForFunction(()=>document.querySelector('.load-logo').complete&&document.querySelector('.load-logo').naturalWidth>0);
  assert.equal(await page.locator('#loading video, #load-poster, .load-tip').count(),0,'no moving footage or tips');
  const stoneStyle=el=>{const c=getComputedStyle(el);return {color:c.backgroundColor,image:c.backgroundImage,size:c.backgroundSize,position:c.backgroundPosition,repeat:c.backgroundRepeat,rendering:c.imageRendering,animation:c.animationName};};
  const bg=await page.locator('#loading').evaluate(stoneStyle),menuStone=await page.locator('#title .card').evaluate(stoneStyle);
  assert.equal(bg.color,'rgb(70, 66, 75)');assert.match(bg.image,/^url\(/);assert.equal(bg.animation,'none');
  assert.deepEqual(bg,menuStone,'loader reuses the exact menu stone tile, scale, tiling and pixel treatment');
  await page.screenshot({path:out+'/'+name+'-initial.png'});
  assert.equal(await page.locator('#load-status').innerText(),'Loading renderer');
  assert.equal(await page.locator('#load-version').textContent(),version);
  assert.equal(await page.locator('#load-progress-bar').evaluate(el=>el.value),0);
  assert.equal(await page.locator('#load-progress-bar').count(),1);
  const fitted=await page.evaluate(()=>['.load-content','.load-logo','#load-progress-bar','#load-status','#load-version'].every(sel=>{
    const {left,right,top,bottom}=document.querySelector(sel).getBoundingClientRect();return left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight;
  }));
  assert(fitted,name+' version, favicon, progress and status fit the viewport');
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
  assert.equal(await page.locator('#battle-version').textContent(),version);
  assert(await page.locator('#battle-version').isVisible());
  assert(await page.evaluate(()=>{const v=document.querySelector('#battle-version').getBoundingClientRect(),m=document.querySelector('#menu').getBoundingClientRect();return v.left>=0&&v.bottom<=innerHeight&&v.right<m.left;}),'version fits next to menu');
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
    storage:localStorage.getItem('strgl.speed')
  }));
  assert.notEqual(after.seed,before.seed);assert.equal(after.side,-1);assert.equal(after.speed,4);
  assert.equal(after.storage,'4');assert.equal(after.inert,false);
  assert.equal(await page.evaluate(()=>__strgl.audio.state),'running');
  assert.equal(await page.locator('#battle-version').textContent(),version);
  assert.deepEqual(after.stages.filter(s=>s.kind==='change').map(s=>s.stage),['1','2','3']);
  assert.deepEqual(after.stages.filter(s=>s.kind==='change').map(s=>s.progress),[1,2,4]);
  for(const stage of ['1','2','3'])assert(after.stages.some(s=>s.kind==='paint'&&s.stage===stage),'stage presented to animation frame: '+stage);
  assert(frames.length>1,'screencast rendered multiple frames');
  assert.deepEqual(errors,[]);
  assert.deepEqual(mediaRequests,[],'no obsolete media requests during initial load, play or restart');
  await page.screenshot({path:out+'/'+name+'-live.png'});
  console.log(name,{before,after,frames:frames.length});
  await ctx.close();
  console.log('       - ' + name);
 }
 const failed=await browser.newPage(),failedMedia=[];
 failed.on('request',r=>{if(/\/(?:media\/|load-watch)/.test(new URL(r.url()).pathname))failedMedia.push(r.url());});
 await failed.route('**/src/main.js?*',route=>route.abort());
 await failed.goto(url);
 await failed.waitForSelector('#load-retry:not([hidden])');
 assert.equal(await failed.locator('#load-status').innerText(),'Could not load the game');
 assert.equal(await failed.evaluate(()=>document.activeElement.id),'load-retry');
 assert(await failed.locator('#load-detail').isVisible());assert(!(await failed.locator('#load-progress-bar').isVisible()));
 assert.deepEqual(failedMedia,[]);
 await failed.close();
 console.log('       - entry retry');
 console.log('ok   loading: 5 scenarios (desktop, Android, short and tiny reduced-motion, entry retry)');
}finally{await browser.close();server.close();}
