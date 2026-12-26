import { launchFixtureBrowser,startServer,devices, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-skull-fungus-shots';mkdirSync(out,{recursive:true});
try{
for(const name of ['desktop','android']){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim);
 await pressControl(p,'#sides [data-side="1"]',!!devices[name].hasTouch);await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;v.auto=false;const b=g.standing(1,'tower')||g.place(1,'tower',0,true);v.setZoom(9);v.aim(b.x+.5,b.y+.5,true);});await p.waitForTimeout(600);await p.screenshot({path:out+'/'+name+'-tower.png'});
 await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view,k=g.sides[1].keep;v.aim(k.x+2,k.y-5,true);v.setZoom(16);});await p.waitForTimeout(500);await p.screenshot({path:out+'/'+name+'-wood.png'});
 assert.deepEqual(errors,[]);console.log('PASS',name);await ctx.close();
}
}finally{await browser.close();server.close();}
