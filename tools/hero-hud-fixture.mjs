import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'), server=await startServer('0'), browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS||'/tmp/strgl-hero-hud-shots';mkdirSync(out,{recursive:true});
const url='http://127.0.0.1:'+server.address().port+'/?seed=7';
try{
 console.log('browser-build '+browser.version());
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
  assert.equal(await level(0,'champion').textContent(),'1');
  assert.equal(await level(1,'champion').textContent(),'1');
  assert.equal(await visible(0).first().getAttribute('aria-label'),'Vanguard, level 1');
  assert.equal(await visible(1).first().getAttribute('aria-label'),'Dreadlord, level 1');
  assert.equal(await page.locator('.hero-name').count(),0);
  await page.screenshot({path:out+'/'+name+'-regular.png'});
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
  assert.equal(await level(0,'champion').textContent(),'2');assert.equal(await level(1,'champion').textContent(),'3');
  assert.equal(await level(0,'ranger').textContent(),'3');assert.equal(await level(1,'archmage').textContent(),'4');
  const names=await page.evaluate(async()=>{const {HEROES}=await import('./src/data.js');return [...document.querySelectorAll('.keep')].flatMap((k,s)=>[...k.querySelectorAll('.hero-roster li[data-hero]:not([hidden])')].map(li=>({text:li.textContent,label:li.getAttribute('aria-label'),title:li.title,expected:HEROES[li.dataset.hero].names[s]+', level '+li.textContent,icon:li.querySelector('canvas').getContext('2d').getImageData(0,0,12,12).data.some(Boolean),children:li.children.length})));});
  assert.equal(names.length,6);assert(names.every(n=>/^[0-9]+$/.test(n.text)&&n.label===n.expected&&n.title===n.expected&&n.icon&&n.children===2));
  const layout=await page.evaluate(()=>{
    const r=e=>e.getBoundingClientRect(),intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    return [...document.querySelectorAll('.keep')].map(k=>{
      const roster=k.querySelector('.hero-roster'),box=r(roster),power=r(k.querySelector('.power-row'));
      return {overflow:roster.scrollWidth>roster.clientWidth+1,within:box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight*.4,
        overlap:[power,r(k.querySelector('.ups')),r(k.querySelector('.hud-resources')),r(k.querySelector('.orb')),r(document.querySelector('#clock'))].some(b=>intersects(box,b)),compact:[...roster.querySelectorAll('li:not([hidden])')].every(el=>r(el).width<=40),clip:[...roster.querySelectorAll('li:not([hidden])')].some(el=>el.scrollWidth>el.clientWidth+1),y:box.y,height:box.height};
    });
  });
  for(const state of layout)assert(state.within&&!state.overlap&&!state.clip&&!state.overflow&&state.compact,JSON.stringify(state));
  await page.screenshot({path:out+'/'+name+'-all.png'});
  await page.evaluate(async()=>{const {TECH_IDS,UPGRADE_IDS}=await import('./src/data.js');for(const S of __strgl.sim.sides){for(const id of TECH_IDS)S.tech.add(id);for(const id of UPGRADE_IDS)S.ups[id]=2;}});
  await page.waitForFunction(()=>[0,1].every(s=>document.querySelectorAll('#ups'+s+' li').length===__strgl.sim.sides[s].tech.size+1));
  await page.waitForFunction(()=>[...document.querySelectorAll('.keep')].every(k=>{
    const r=x=>x.getBoundingClientRect(),a=r(k.querySelector('.hero-roster')),ps=['.power-row','.ups','.hud-resources','.orb'].map(q=>r(k.querySelector(q)));ps.push(r(document.querySelector('#clock')));
    return a.left>=0&&a.right<=innerWidth&&ps.every(b=>!(a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5));
  }));
  await page.screenshot({path:out+'/'+name+'-packed.png'});
  // Death while the corpse is still in the unit list; training and respawn must
  // replace the old level rather than keep the previous hero's level.
  await page.evaluate(()=>{const {u}=fixtureHeroes['1:ranger'];u.hp=0;});
  await page.waitForFunction(()=>document.querySelector('.evil .hero-roster [data-hero="ranger"]').dataset.state==='fallen');
  assert.equal(await level(1,'ranger').textContent(),'3');
  const ranger=page.locator('.evil .hero-roster [data-hero="ranger"]');
  assert.equal(await ranger.getAttribute('aria-label'),'Nightstalker, fallen, last level 3');
  assert.equal(await level(1,'ranger').evaluate(el=>getComputedStyle(el).textDecorationLine),'line-through');
  await page.screenshot({path:out+'/'+name+'-fallen.png'});
  await page.evaluate(()=>{fixtureHeroes['1:ranger'].b.train='ranger';});
  await page.waitForFunction(()=>document.querySelector('.evil .hero-roster [data-hero="ranger"]').dataset.state==='training');
  assert.equal(await level(1,'ranger').textContent(),'1');
  assert.equal(await ranger.getAttribute('aria-label'),'Nightstalker, training, starting level 1');
  assert.equal(await ranger.evaluate(el=>getComputedStyle(el).outlineStyle),'dashed');
  await page.evaluate(()=>{const g=__strgl.sim,b=fixtureHeroes['1:ranger'].b;const u=g.spawn(1,'ranger',b);if(!u)throw Error('respawn failed');b.train=null;});
  await page.waitForFunction(()=>document.querySelector('.evil .hero-roster [data-hero="ranger"]').dataset.state==='active');
  assert.equal(await level(1,'ranger').textContent(),'1');
  await page.screenshot({path:out+'/'+name+'-respawn.png'});
  await pressControl(page,'#menu',!!device.hasTouch);await pressControl(page,'#restart',!!device.hasTouch);
  await page.waitForFunction(()=>!__strgl.loading&&!__strgl.paused);
  await page.waitForFunction(()=>[...document.querySelectorAll('.hero-roster li[data-hero]:not([hidden])')].length===2);
  assert.equal(await level(0,'champion').textContent(),'1');
  assert.deepEqual(errors,[]);
  console.log(name,layout,'names, levels, death, training, replacement and restart passed');
  await ctx.close();
  console.log('       - ' + name);
 }
 console.log('ok   heroes: 3 scenarios (desktop, Android, 320px packed heroes and lifecycle)');
}finally{await browser.close();server.close();}
