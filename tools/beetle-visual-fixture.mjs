import { launchFixtureBrowser,startServer,devices,pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-beetle-shots';mkdirSync(out,{recursive:true});
try{
for(const name of ['desktop','android']){
 const ctx=await browser.newContext(devices[name]),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await pressControl(page,'#sides [data-side="1"]',!!devices[name].hasTouch);
 const q=await page.evaluate(async()=>{const {TREE,OPEN,idx,W,H}=await import('/src/map.js?v=0.2.15'),g=__strgl.sim,v=__strgl.view;g.waveAt=1e9;for(const S of g.sides)S.think=1e9;g.wild.hunting=false;v.auto=false;
 const bugs=g.wild.prey.filter(a=>a.kind==='beetle'&&a.bank===1);
 const a=bugs[0]; if(!a)throw Error('missing Evil beetle');
 // Use an adjacent open cell near the actual animal's woodland, and only for this visual fixture.
 let spot;for(let radius=1;radius<=10&&!spot;radius++)for(let dy=-radius;dy<=radius&&!spot;dy++)for(let dx=-radius;dx<=radius;dx++){let x=(a.hx|0)+dx,y=(a.hy|0)+dy;if(g.open(x,y)&&g.map.cells[idx(x,y)]===OPEN&&g.wild.cover[idx(x,y)]>=2&&g.wild.cover[idx(x,y)]<=4){spot=[x+.5,y+.5];break;}}
 if(!spot)throw Error('no open spot near woodland');
 [a.x,a.y]=spot;a.px=a.x;a.py=a.y;a.hidden=false;a.wait=1e5;a.state='graze';v.setZoom(9);v.aim(a.x,a.y,true);
 return {count:bugs.length,goodDeer:g.wild.prey.filter(a=>a.kind==='deer'&&a.bank===0).length,evilDeer:g.wild.prey.filter(a=>a.kind==='deer'&&a.bank===1).length,spot};});
 assert.ok(q.count>0&&q.goodDeer>0&&q.evilDeer===0);
 await page.waitForTimeout(400);await page.screenshot({path:out+'/'+name+'.png'});assert.deepEqual(errors,[]);console.log('PASS',name,q);await ctx.close();}
}finally{await browser.close();server.close();}
