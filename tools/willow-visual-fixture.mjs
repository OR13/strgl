import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
import {riverX,bankHalf,W,H} from '../src/map.js';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-willow-shots';
mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,{timeout:30000});await pressControl(p,'#watch',!!devices[name].hasTouch);
 await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
 await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;v.auto=false;g.step=()=>{};});
 const sites=[{label:'evil-river',x:riverX(24)+bankHalf(24)+5,z:24},{label:'evil-inland',x:W*.66,z:28},{label:'evil-coast',x:W*.72,z:H-12},{label:'good',x:riverX(24)-bankHalf(24)-5,z:24}];
 for(const site of sites){await p.evaluate(t=>{const v=__strgl.view;v.setZoom(t.zoom);v.aim(t.x,t.z,true);},{...site,zoom:name==='android'?22:15});await p.waitForTimeout(450);await p.screenshot({path:`${out}/${name}-${site.label}.png`});}
 console.log(name,'no errors/overflow');assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));await ctx.close();
}}finally{await browser.close();server.close();}
