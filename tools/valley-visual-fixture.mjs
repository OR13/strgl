import {launchFixtureBrowser,startServer,devices} from './browser-support.mjs';
import {createRequire} from 'node:module';import{mkdirSync}from'node:fs';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-valley-real-shots';mkdirSync(out,{recursive:true});
try{
for(const name of ['desktop','android']){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warn=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',x=>{if(x.type()==='error')errors.push(x.text());if(x.type()==='warning')warn.push(x.text())});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim,{timeout:30000});
 if(await p.locator('#setup-open').count())await p.click('#setup-open');
 await p.click('#watch');
 const data=await p.evaluate(async()=>{const{W,H,ISLAND,BRIDGES,ISLE}=await import('/src/map.js?v=0.2.14'),g=__strgl.sim,v=__strgl.view;g.waveAt=1e9;for(const S of g.sides)S.think=1e9;v.auto=false;v.setZoom(v.farZoom());v.aim(W/2,H/2,true);return{W,H,ISLAND,bridges:BRIDGES.length,zoom:v.zoom,ground:v.ground.geometry.attributes.position.count,island:g.map.island.reduce((s,v)=>s+v,0)};});
 await p.waitForTimeout(1100);await p.screenshot({path:out+'/'+name+'-valley.png'});
 for(const s of [0,1]){await p.evaluate(s=>{const g=__strgl.sim,v=__strgl.view,c=g.sides[s].court;v.setZoom(17);v.aim(c.face+c.dir*4,c.axis,true)},s);await p.waitForTimeout(500);await p.screenshot({path:out+'/'+name+'-garden'+s+'.png'});}
 await p.evaluate(async()=>{const {ISLE}=await import('/src/map.js?v=0.2.14');const v=__strgl.view;v.setZoom(32);v.aim(ISLE.x,ISLE.y-7,true);});await p.waitForTimeout(500);await p.screenshot({path:out+'/'+name+'-island.png'});
 console.log(name,data,'warnings',warn.slice(0,3),'errors',errors.slice(0,3));assert.deepEqual(errors,[]);assert.ok(!warn.some(w=>w.includes('batch full')));await ctx.close();
}
}finally{await browser.close();server.close();}
