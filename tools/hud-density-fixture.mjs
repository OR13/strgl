import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {devices,launchFixtureBrowser,startServer,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS||'/tmp/strgl-hud-density';mkdirSync(out,{recursive:true});
try{
 for(const [name,viewport] of [['android',{width:412,height:915}],['small',{width:320,height:640}]]){
  const ctx=await browser.newContext({...devices.android,viewport}),page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');
  await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);
  await pressControl(page,'#sides [data-side="0"]',true);
  await page.waitForFunction(()=>!__strgl.loading&&__strgl.sim.time>.1);
  await page.evaluate(async()=>{
   const {TECH_IDS,UPGRADE_IDS}=await import('./src/data.js'),g=__strgl.sim;
   g.step=()=>{};for(const S of g.sides){for(const id of TECH_IDS)S.tech.add(id);for(const id of UPGRADE_IDS)S.ups[id]=2;}
  });
  await page.waitForFunction(()=>[0,1].every(s=>document.querySelectorAll('#ups'+s+' li').length===__strgl.sim.sides[s].tech.size+1));
  const L=await page.evaluate(()=>{
   const r=e=>e.getBoundingClientRect(),overlap=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
   return [...document.querySelectorAll('.keep')].map(k=>{
    const ups=k.querySelector('.ups'),power=k.querySelector('.power-row'),roster=k.querySelector('.hero-roster'),orb=k.querySelector('.orb'),res=k.querySelector('.hud-resources'),clock=document.querySelector('#clock');
    const u=r(ups),p=r(power),h=r(roster),o=r(orb),a=r(res),c=r(clock);
    const css=getComputedStyle(ups),tile=parseFloat(css.getPropertyValue('--tile')),gap=parseFloat(css.getPropertyValue('--tg')),pad=parseFloat(css.getPropertyValue('--tp')),cols=Math.max(1,Math.floor((u.width-2*pad+gap+.01)/(tile+gap))),rows=Math.ceil(ups.children.length/cols),budget=2*pad+rows*(tile+gap)-gap;
    return {count:ups.children.length,width:u.width,bottom:u.bottom,viewH:innerHeight,anchor:p.top-o.bottom,packed:Math.abs(u.height-budget)<1,startsAfterPower:u.top>=p.bottom-.5?Math.abs(u.top-p.bottom)<1:true,within:[...ups.children].every(li=>{const b=r(li);return b.left>=u.left-.5&&b.right<=u.right+.5&&b.bottom<=u.bottom+.5;}),
      icons:[...ups.querySelectorAll('canvas')].every(c=>r(c).width>=12&&c.getContext('2d').getImageData(0,0,12,12).data.some(v=>v)),
      overlap:[p,h,o,a,c].some(b=>overlap(u,b)),powerHeroOverlap:overlap(p,h),pass: [...ups.children].every(li=>{const b=r(li);return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id==='view';})};
   });
  });
  await page.screenshot({path:out+'/'+name+'.png'});
  for(const k of L){assert(k.within&&k.icons&&k.pass&&!k.overlap&&!k.powerHeroOverlap,JSON.stringify(k));assert(Math.abs(k.anchor)<1&&k.packed&&k.startsAfterPower,JSON.stringify(k));assert(k.bottom<k.viewH*(name==='small'?.28:.20),JSON.stringify(k));}
  assert.deepEqual(errors,[]);console.log(name,L);
  await ctx.close();
 }
}finally{await browser.close();server.close();}
