import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-goat-visual';
mkdirSync(out,{recursive:true});
try{
 const ctx=await browser.newContext(devices.desktop),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await pressControl(page,'#watch');
 const a=await page.evaluate(()=>{
 const g=__strgl.sim,v=__strgl.view;g.waveAt=1e9;for(const s of g.sides)s.think=1e9;g.wild.hunting=false;v.auto=false;
 const all=g.wild.mountainGoats.list;
 const selected=all.filter(a=>a.z>5).sort((a,b)=>g.map.terrain.mountain(a.x,a.z)-g.map.terrain.mountain(b.x,b.z))[0];
 selected.wait=1e5; selected.px=selected.x;selected.pz=selected.z;selected.dir=1.05;selected.gait=.8;
 const h=g.map.terrain.mountain(selected.x,selected.z);v.zoom=2.2;v.aim(selected.x,selected.z-(h+.52)*Math.cos(.92)/Math.sin(.92),true);
 return {x:selected.x,z:selected.z,id:selected.id,height:h};
 });
 await page.waitForTimeout(600);await page.screenshot({path:out+'/standing.png'});
 await page.evaluate(id=>{const g=__strgl.sim,v=__strgl.view,a=g.wild.mountainGoats.list.find(a=>a.id===id);
 // Freeze simulation for identical before/after comparison, then render walking pose.
 g.wild.mountainGoats.step=()=>{};a.moving=true;a.gait=2.3;a.wait=1e5;},a.id);
 await page.waitForTimeout(500);await page.screenshot({path:out+'/walking.png'});
 assert.deepEqual(errors,[]);console.log(a,'screenshots',out);
 await ctx.close();
}finally{await browser.close();server.close();}
