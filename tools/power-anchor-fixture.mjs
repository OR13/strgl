import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdirSync} from 'node:fs';
import {devices,launchFixtureBrowser,startServer,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-power-anchor';mkdirSync(out,{recursive:true});
try{
 for(const [name,device] of Object.entries({desktop:devices.desktop,landscape:{...devices.android,viewport:{width:915,height:412}},android:devices.android,small:{...devices.android,viewport:{width:320,height:640}}})){
  if(process.env.STRGL_ONLY&&name!==process.env.STRGL_ONLY)continue;
  const ctx=await browser.newContext({...device,reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);await pressControl(p,'#sides [data-side="0"]',!!device.hasTouch);
  await p.waitForFunction(()=>!__strgl.loading&&__strgl.sim.time>.1);await p.evaluate(()=>{const g=__strgl.sim;g.step=()=>{};window.anchorStart=g.sides.map(S=>({tech:[...S.tech],ups:{...S.ups}}));});
  const sample=async stage=>{
   await p.evaluate(async stage=>{const g=__strgl.sim,{TECH_IDS,UPGRADE_IDS,RESOURCES}=await import('./src/data.js');for(const S of g.sides){for(const [i,k] of RESOURCES.entries())S[k]=stage===0?40+i:stage===1?998+i:98765+i*1234+S.s*12;S.tech.clear();for(const id of (stage===4?TECH_IDS:stage===3?TECH_IDS.slice(0,16):stage===2?TECH_IDS.slice(0,15):stage===1?TECH_IDS.slice(0,12):anchorStart[S.s].tech))S.tech.add(id);S.ups={...anchorStart[S.s].ups};if(stage===4)for(const id of UPGRADE_IDS)S.ups[id]=2;}},stage);
   await p.waitForFunction(stage=>[...document.querySelectorAll('.hud-resources li')].every(li=>Number(li.querySelector('b').textContent)===Math.floor(__strgl.sim.sides[li.closest('.evil')?1:0][li.dataset.resource]))&&[...document.querySelectorAll('.ups')].every((u,s)=>u.children.length===__strgl.sim.sides[s].tech.size+(stage===4?1:0)),stage);
   await p.waitForTimeout(70);
   const metrics=await p.evaluate(()=>{const r=e=>e.getBoundingClientRect(),overlap=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;const groups=[...document.querySelectorAll('.keep')],rows=groups.map(k=>r(k.querySelector('.power-row'))),clock=r(document.querySelector('#clock'));
    return groups.map((k,s)=>{const power=k.querySelector('.power-row'),p=rows[s],o=r(k.querySelector('.orb')),u=r(k.querySelector('.ups')),h=r(k.querySelector('.hero-roster')),a=r(k.querySelector('.hud-resources'));
      return {offsetY:p.top-o.bottom,offsetX:s?o.right-p.right:p.left-o.left,orb:o.toJSON(),power:p.toJSON(),research:u.toJSON(),resources:a.toJSON(),heroes:h.toJSON(),overlap:[u,h,a,clock,rows[1-s]].some(b=>overlap(p,b))||overlap(u,h)||overlap(u,a)||overlap(u,o)||overlap(h,a)||overlap(h,o),within:p.left>=-.5&&p.right<=innerWidth+.5&&p.top>=0&&p.bottom<innerHeight,
        icons:[...k.querySelectorAll('.ups li')].every(li=>{const b=r(li);return b.left>=u.left-.5&&b.right<=u.right+.5&&b.bottom<=u.bottom+.5}),numbers:[...k.querySelectorAll('.hud-resources li')].every(li=>{const q=r(li),b=r(li.querySelector('b'));return b.left>=q.left-.5&&b.right<=q.right+.5}),buttons:[...power.querySelectorAll('[data-power]')].map(e=>{const b=r(e);return [e.dataset.power,s?o.right-b.right:b.left-o.left,b.top-o.bottom];}),touch:[...power.querySelectorAll('button:not([hidden])')].every(e=>{const b=r(e);return b.width>=30&&b.height>=32&&document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')===e;})};});
   });await p.screenshot({path:out+'/'+name+'-'+stage+'.png'});return metrics;
  };
  const initial=await sample(0),middle=await sample(1),before16=await sample(2),after16=await sample(3),rich=await sample(4);console.log(name,JSON.stringify([initial,middle,before16,after16,rich]));
  {for(const m of [initial,middle,before16,after16,rich])for(const [s,q] of m.entries()){assert(Math.abs(q.offsetY)<1&&Math.abs(q.offsetX)<1,JSON.stringify(q));assert(q.within&&!q.overlap&&q.icons&&q.numbers&&q.touch,JSON.stringify(q));assert(Math.abs(q.offsetY-initial[s].offsetY)<.5&&Math.abs(q.offsetX-initial[s].offsetX)<.5);assert.deepEqual(q.buttons,initial[s].buttons);}}
  // Real pointer/touch controls, not injected clicks: arm a god power then call
  // an actual challenge; the location remains fixed when the active side swaps.
  await p.evaluate(()=>{for(const S of __strgl.sim.sides)S.duelWins=1;});
  await p.waitForSelector('[data-power="blizzardShards"]:enabled');await pressControl(p,'[data-power="blizzardShards"]',!!device.hasTouch);assert.equal(await p.locator('[data-power="blizzardShards"]').getAttribute('aria-pressed'),'true');
  await p.waitForSelector('[data-challenge="0"]:enabled');await pressControl(p,'[data-challenge="0"]',!!device.hasTouch);await p.waitForFunction(()=>__strgl.sim.duel.challenge?.by===0);assert.equal(await p.locator('[data-power="blizzardShards"]').getAttribute('aria-pressed'),'false');
  await pressControl(p,'#menu',!!device.hasTouch);await pressControl(p,'#sides [data-side="1"]',!!device.hasTouch);await p.waitForFunction(()=>__strgl.sim.human===1&&!__strgl.paused);
  const switched=await p.evaluate(()=>[0,1].map(s=>{const k=document.querySelector(s?'.keep.evil':'.keep.good'),o=k.querySelector('.orb').getBoundingClientRect();return [...k.querySelectorAll('[data-power]')].map(e=>{const b=e.getBoundingClientRect();return [e.dataset.power,s?o.right-b.right:b.left-o.left,b.top-o.bottom];});}));
  assert.deepEqual(switched,rich.map(x=>x.buttons),'individual god powers do not shift when a duel control switches sides');
  assert.deepEqual(errors,[]);await ctx.close();
 }
}finally{await browser.close();server.close();}
