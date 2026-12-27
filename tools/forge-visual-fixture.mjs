import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-forge-shots';mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warnings.push(e.text());});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});await pressControl(p,'#watch',!!devices[name].hasTouch);await p.waitForFunction(()=>!__strgl.paused&&!__strgl.loading&&__strgl.sim.time>.2);
 const data=await p.evaluate(()=>{
   const g=__strgl.sim,v=__strgl.view,step=g.step.bind(g);g.step=()=>{};v.auto=false;g.waveAt=1e6;g.social.quiet=true;
   const fs=[];
   for(const S of g.sides){
     Object.assign(S,{gold:1000,wood:1000,stone:1000,grain:1000,gems:100});
     S.tech.add('a1');const before=[S.gold,S.wood,S.stone],b=g.build(S.s,'forge');
     if(!b||before[0]-S.gold!==70||before[1]-S.wood!==45||before[2]-S.stone!==0)throw Error('actual paid forge order failed');
     fs.push(b);
   }
   // Real workers must lay the connected paid street and finish each building.
   for(let i=0;i<220*20&&!fs.every(b=>b.done&&g.street[b.accessDoor]);i++){step();g.events.length=0;}
   if(!fs.every(b=>b.done&&g.street[b.accessDoor]))throw Error('actual worker forge/street failed to finish');
   return {time:g.time,sites:fs.map(b=>({s:b.s,x:g.cx(b),z:g.cy(b),id:b.id,access:b.accessDoor,done:b.done}))};
 });
 for(const b of data.sites)for(const [tag,zoom] of [['normal',18],['close',9]]){
   await p.evaluate(({b,zoom})=>{const v=__strgl.view;v.auto=false;v.setZoom(zoom);v.aim(b.x,b.z-.20,true);},{b,zoom});
   await p.waitForTimeout(500);await p.screenshot({path:`${out}/${name}-${b.s}-${tag}.png`});
 }
 const stats=await p.evaluate(()=>Object.fromEntries(Object.entries(__strgl.view.pen.b).map(([k,b])=>[k,[b.m.count,b.max]])));
 assert(Object.values(stats).every(([a,z])=>a<z),JSON.stringify(stats));assert.deepEqual(errors,[]);assert(!warnings.some(s=>s.includes('batch full')));
 console.log(name,JSON.stringify({data,stats}));await ctx.close();
}}finally{await browser.close();server.close();}
