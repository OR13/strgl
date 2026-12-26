import {launchFixtureBrowser,startServer,devices} from './browser-support.mjs';
import {createRequire} from 'node:module';import{mkdirSync}from'node:fs';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-naval-play-shots';mkdirSync(out,{recursive:true});
try{for(const name of ['desktop','android']){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warn=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',x=>{if(x.type()==='error')errors.push(x.text());if(x.type()==='warning')warn.push(x.text())});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});
 if(await p.locator('#setup-open').count())await p.click('#setup-open');await p.click('#watch');await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused,null,{timeout:45000});
 const data=await p.evaluate(async()=>{
  const {W,H,BRIDGES,bridgeOpen}=await import('/src/map.js?v=0.2.14'),g=__strgl.sim,v=__strgl.view;
  g.waveAt=1e9;g.social.quiet=true;g.civ.adults=false;
  for(const S of g.sides){S.think=1e9;for(const k of ['gold','wood','gems','stone','grain'])S[k]=10000;
    for(const type of ['dock','shipyard','navy','market'])g.standing(S.s,type)||g.place(S.s,type,0,true);
    for(const tech of ['n1','n2','n3','n4'])S.tech.add(tech);
    for(const type of ['fishing','shipping','galley'])if(!g.buyAt(S.s,g.finished(S.s,'shipyard'),'ship:'+type))throw Error('cannot pay for '+type);
  }
  let broadside=0,landed=0;for(let i=0;i<20*240;i++){
   g.step();for(const e of g.events){if(e.type==='broadside')broadside++;if(e.type==='dock'&&e.ship==='fishing')landed++;}g.events.length=0;
  }
  const berth=g.layout.harbor[0].berth;v.auto=false;v.setZoom(24);v.aim(berth[0],berth[1]+2,true);
  return {W,H,bridges:BRIDGES.map((_,i)=>bridgeOpen(i)),ships:g.naval.ships.map(s=>({type:s.type,s:s.s,x:s.x,y:s.y})),ledger:g.naval.ledger,broadside,landed};
 });
 await p.waitForTimeout(700);await p.screenshot({path:out+'/'+name+'-good-harbor.png'});
 await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;const h=g.layout.harbor[1].berth;v.aim(h[0],h[1]+2,true)});await p.waitForTimeout(500);await p.screenshot({path:out+'/'+name+'-evil-harbor.png'});
 await p.evaluate(async()=>{const {W,H,BRIDGES}=await import('/src/map.js?v=0.2.14');const v=__strgl.view;v.setZoom(36);v.aim(BRIDGES[3][0],H-9,true)});await p.waitForTimeout(500);await p.screenshot({path:out+'/'+name+'-sea.png'});
 assert.ok(data.ships.length>=4);assert.ok(data.broadside>0);assert.ok(data.landed>0);assert.ok(data.ledger.every(r=>r.food>0&&r.tradeGold>0));assert.deepEqual(data.bridges,[true,true,true,false]);assert.deepEqual(errors,[]);assert.ok(!warn.some(w=>w.includes('batch full')));
 console.log(name,JSON.stringify(data),'warnings',warn.slice(0,3));await ctx.close();
}}finally{await browser.close();server.close();}
