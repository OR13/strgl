import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-ecotone-shots';mkdirSync(out,{recursive:true});
try{
 for(const name of selectDevices()){
  const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim,{timeout:30000});await pressControl(p,'#watch',!!devices[name].hasTouch);
  await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
  const sites=await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view,T=g.map.terrain,L=g.layout;v.auto=false;g.step=()=>{};
    return [0,1].map(side=>{const trees=L.slopeGroves.filter(t=>t.side===side),stones=L.ecotoneScree.filter(t=>t.side===side);
      const sites=trees.filter(t=>T.mountain(t.x,t.z)>.9&&T.mountain(t.x,t.z)<3&&t.z>8).map(t=>({...t,score:trees.filter(a=>Math.hypot(t.x-a.x,t.z-a.z)<5.5).length+stones.filter(a=>Math.hypot(t.x-a.x,t.z-a.z)<5.5).length*1.7}));
      sites.sort((a,b)=>b.score-a.score);return sites[0];});});
  for(let s=0;s<2;s++){
    const site=sites[s];assert.ok(site?.score>=12);await p.evaluate(t=>{const v=__strgl.view;v.setZoom(24);v.aim(t.x,t.z,true);},site);await p.waitForTimeout(650);await p.screenshot({path:`${out}/${name}-${s}.png`});
  }
  console.log(name,sites.map(({x,z,score})=>({x,z,score})),'no errors/overflow');assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));await ctx.close();
 }
}finally{await browser.close();server.close();}
