import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
import {riverX,bankHalf,W,H} from '../src/map.js';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-foothill-shots';
mkdirSync(out,{recursive:true});
try{
 for(const name of selectDevices()){
  const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,{timeout:30000});await pressControl(p,'#watch',!!devices[name].hasTouch);
  await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
  await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;v.auto=false;g.step=()=>{};});
  const sites=[{label:'west-gorge',x:riverX(13)-bankHalf(13)-4,z:13,zoom:15},{label:'east-gorge',x:riverX(13)+bankHalf(13)+4,z:13,zoom:15},{label:'west-north',x:W*.32,z:18,zoom:15},{label:'east-flank',x:W-13,z:45,zoom:15},{label:'west-cape',x:10,z:H-16,zoom:15},{label:'east-cape',x:W-10,z:H-16,zoom:15}];
  for(const site of sites){if(name==='android')site.zoom=24;await p.evaluate(t=>{const v=__strgl.view;v.setZoom(t.zoom);v.aim(t.x,t.z,true);},site);await p.waitForTimeout(400);await p.screenshot({path:`${out}/${name}-${site.label}.png`});}
  console.log(name,'no errors/overflow');assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));await ctx.close();
 }
}finally{await browser.close();server.close();}
