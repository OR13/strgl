import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-vertical-mill-shots';mkdirSync(out,{recursive:true});
try{
 for(const name of selectDevices()){
  const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim,{timeout:30000});await pressControl(p,'#watch',!!devices[name].hasTouch);
  await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
  const sites=await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;v.auto=false;g.step=()=>{};
    return [0,1].map(s=>{let mill=g.finished(s,'mill');if(!mill)mill=g.place(s,'mill',0,true);for(let n=0;n<g.layout.plots[s].farm.length;n++)if(!g.buildings.some(b=>b.s===s&&b.type==='farm'&&b.slot===n))g.place(s,'farm',n,true);g.stepAnimals(.1);
      const farms=g.buildings.filter(b=>b.type==='farm'&&b.s===s),x=mill.x+mill.w/2,z=mill.y+mill.h/2;
      const f=farms.sort((a,b)=>Math.hypot(a.x+1-x,a.y+1-z)-Math.hypot(b.x+1-x,b.y+1-z))[0],door=g.door(mill),u=g.units.find(u=>u.s===s&&u.type==='worker');Object.assign(u,{x:door.x,y:door.y,px:door.x,py:door.y,moving:0});return{x,z,fx:f.x+1,fz:f.y+1};});});
  for(let s=0;s<2;s++){
    const site=sites[s];await p.evaluate(q=>{const v=__strgl.view;v.setZoom(10);v.aim(q.x,q.z-.8,true);},site);await p.waitForTimeout(650);await p.screenshot({path:`${out}/${name}-${s}.png`}); if(s===1){const t0=await p.evaluate(()=>__strgl.view.t);await p.waitForTimeout(1100);assert.ok(await p.evaluate(()=>__strgl.view.t)>t0);await p.screenshot({path:`${out}/${name}-${s}-later.png`});}
  }
  const stats=await p.evaluate(()=>Object.fromEntries(Object.entries(__strgl.view.pen.b).map(([k,b])=>[k,[b.m.count,b.max]])));
  assert.ok(Object.values(stats).every(([n,max])=>n<max),JSON.stringify(stats));assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));console.log(name,'actual mill and all crop models, no errors/overflow',stats);await ctx.close();
 }
}finally{await browser.close();server.close();}
