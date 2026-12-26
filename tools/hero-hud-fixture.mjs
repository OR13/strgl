import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'), server=await startServer('0'), browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS||'/tmp/strgl-hero-hud-shots';mkdirSync(out,{recursive:true});
const url='http://127.0.0.1:'+server.address().port+'/?seed=7';
try{
 for(const [name,device] of Object.entries({...devices,small:{...devices.android, viewport:{width:320,height:640}}})){
  const ctx=await browser.newContext(device),page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);
  await pressControl(page,'#watch',!!device.hasTouch);
  await page.waitForFunction(()=>!__strgl.loading&&!__strgl.paused);
  const visible=(side)=>page.locator('.keep.'+(side?'evil':'good')+' .hero-roster li[data-hero]:visible');
  const level=(side,type)=>page.locator('.keep.'+(side?'evil':'good')+' .hero-roster [data-hero="'+type+'"] .hero-level');
  await page.waitForFunction(()=>document.querySelector('.good .hero-roster [data-hero="champion"]').dataset.state==='active');
  assert.equal(await visible(0).count(),1);assert.equal(await visible(1).count(),1);
  assert.equal(await level(0,'champion').textContent(),'Lv 1');
  assert.equal(await level(1,'champion').textContent(),'Lv 1');
  assert.equal(await visible(0).first().locator('.hero-name').textContent(),'Vanguard');
  assert.equal(await visible(1).first().locator('.hero-name').textContent(),'Dreadlord');
  // A fixture only: stop time and populate real heroes using real Sim spawn/XP
  // methods, so the HUD reads the same unit state produced during a match.
  await page.evaluate(()=>{const g=__strgl.sim;g.waveAt=1e6;for(const side of g.sides)side.think=1e6;g.step=()=>{};
    window.fixtureHeroes={};for(const s of [0,1]){
      const champion=g.units.find(u=>u.s===s&&u.type==='champion');
      g.gainXp(champion,s?80:30);
      for(const [type,building,cls] of [['ranger','range','ranged'],['archmage','academy','wizard']]){
        const b=g.place(s,building,0,true);if(!b)throw Error('fixture placement');
        g.sides[s].losses[cls]=8;b.train=type;
        const u=g.spawn(s,type,b);if(!u)throw Error('fixture spawn');
        g.gainXp(u,type==='ranger'?80:150);b.train=null;
        window.fixtureHeroes[s+':'+type]={u,b};
      }
    }
  });
  await page.waitForFunction(()=>[...document.querySelectorAll('.hero-roster li[data-state="active"]')].length===6);
  assert.equal(await level(0,'champion').textContent(),'Lv 2');assert.equal(await level(1,'champion').textContent(),'Lv 3');
  assert.equal(await level(0,'ranger').textContent(),'Lv 3');assert.equal(await level(1,'archmage').textContent(),'Lv 4');
  const layout=await page.evaluate(()=>{
    const r=e=>e.getBoundingClientRect(),intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    return [...document.querySelectorAll('.keep')].map(k=>{
      const roster=k.querySelector('.hero-roster'),box=r(roster),power=r(k.querySelector('.power-row'));
      return {overflow:roster.scrollWidth>roster.clientWidth+1,within:box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight*.4,
        overlap:intersects(box,power),clip:[...roster.querySelectorAll('li:not([hidden])')].some(el=>el.scrollWidth>el.clientWidth+1),y:box.y,height:box.height};
    });
  });
  for(const state of layout)assert(state.within&&!state.overlap&&!state.clip&&!state.overflow,JSON.stringify(state));
  await page.screenshot({path:out+'/'+name+'-all.png'});
  // Death while the corpse is still in the unit list; training and respawn must
  // replace the old level rather than keep the previous hero's level.
  await page.evaluate(()=>{const {u}=fixtureHeroes['1:ranger'];u.hp=0;});
  await page.waitForFunction(()=>document.querySelector('.evil .hero-roster [data-hero="ranger"]').dataset.state==='fallen');
  assert.equal(await level(1,'ranger').textContent(),'Fallen');
  await page.evaluate(()=>{fixtureHeroes['1:ranger'].b.train='ranger';});
  await page.waitForFunction(()=>document.querySelector('.evil .hero-roster [data-hero="ranger"]').dataset.state==='training');
  assert.equal(await level(1,'ranger').textContent(),'Training');
  await page.evaluate(()=>{const g=__strgl.sim,b=fixtureHeroes['1:ranger'].b;const u=g.spawn(1,'ranger',b);if(!u)throw Error('respawn failed');b.train=null;});
  await page.waitForFunction(()=>document.querySelector('.evil .hero-roster [data-hero="ranger"]').dataset.state==='active');
  assert.equal(await level(1,'ranger').textContent(),'Lv 1');
  await page.screenshot({path:out+'/'+name+'-respawn.png'});
  await pressControl(page,'#menu',!!device.hasTouch);await pressControl(page,'#restart',!!device.hasTouch);
  await page.waitForFunction(()=>!__strgl.loading&&!__strgl.paused);
  await page.waitForFunction(()=>[...document.querySelectorAll('.hero-roster li[data-hero]:not([hidden])')].length===2);
  assert.equal(await level(0,'champion').textContent(),'Lv 1');
  assert.deepEqual(errors,[]);
  console.log(name,layout,'names, levels, death, training, replacement and restart passed');
  await ctx.close();
 }
}finally{await browser.close();server.close();}
