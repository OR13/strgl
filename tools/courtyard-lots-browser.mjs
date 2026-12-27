import { launchFixtureBrowser,startServer,devices,pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-courtyard-local-shots';mkdirSync(out,{recursive:true});
try{for(const name of ['desktop','android']){
 const ctx=await browser.newContext(devices[name]),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');
 await pressControl(page,'#sides [data-side="0"]',!!devices[name].hasTouch);
 const placements=await page.evaluate(async()=>{ const {idx}=await import('/src/map.js?v=0.2.26');
  const g=__strgl.sim,v=__strgl.view;v.auto=false;g.waveAt=1e9;
  const result=[];
  for(const S of g.sides){S.gold=S.wood=S.gems=S.grain=S.stone=100000;S.think=1e9;
    const original=g.plot(S.s,'tavern',0).join();
    for(const t of ['barracks','range','stable','forge','mill','market'])g.build(S.s,t);
    const b=g.build(S.s,'tavern');if(!b)throw Error('missing tavern');b.done=true;b.progress=1;
    const d=g.door(b);result.push({side:S.s,plot:[b.x,b.y].join(),original,steps:g.streetSteps(idx(d.x|0,d.y|0)),door:[d.x,d.y]});
  } return result;
 });
 for(const x of placements)assert.equal(x.plot,x.original);
 for(const x of placements){await page.evaluate(side=>{const g=__strgl.sim,v=__strgl.view,b=g.standing(side,'tavern'),c=g.sides[side].court;v.setZoom(21);v.aim((b.x+c.face)/2,(b.y+c.axis)/2,true);},x.side);await page.waitForTimeout(400);await page.screenshot({path:out+'/'+name+'-side'+x.side+'.png'});}
 assert.deepEqual(errors,[]);console.log('PASS',name,placements);await ctx.close();
}}finally{await browser.close();server.close();}
