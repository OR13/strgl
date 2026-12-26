import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-duel-rounds';
mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});
 await pressControl(p,'#watch',!!devices[name].hasTouch);
 const initial=await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;window.advanceFeast=g.step.bind(g);g.step=()=>{};v.auto=false;
  const a=g.wild.islandHearths;v.setZoom(23);v.aim((a[0].x+a[1].x)/2,(a[0].y+a[1].y)/2,true);v.render(0,0);
  window.feastFrames=new Set();window.feastEvents=[];return a.map(a=>[a.s,a.x,a.y]);});
 assert.equal(initial.length,2);await p.waitForTimeout(180);await p.screenshot({path:out+'/'+name+'-cold-both.png'});
 const frames=[];
 for(let pass=0;pass<12;pass++){
  const state=await p.evaluate(()=>{
    const g=__strgl.sim,v=__strgl.view;
    for(let i=0;i<2600;i++){
      const C=g.duel.challenge;
      for(const s of [0,1]){const fire=g.wild.spits.find(p=>p.island&&p.s===s),r=C?.rounds?.[s]?.length||0,label='cook-'+s+'-'+r;
        if(r>0&&fire?.lit&&fire.raw>.1&&fire.heat>.5&&!window.feastFrames.has(label)){
          window.feastFrames.add(label);v.setZoom(9);v.aim(fire.x,fire.y,true);v.render(0,0);
          return {label,s,round:r,time:g.time,raw:fire.raw,heat:fire.heat};
        }
        const h=g.duel.seat[s],eat='eat-'+s;if(h?.duelMealUntil>g.time&&h.duelMealSource==='hunt'&&!window.feastFrames.has(eat)){window.feastFrames.add(eat);const q=g.feastCenter(s);v.setZoom(9);v.aim(q.x,q.y,true);v.render(0,0);return {label:eat,s,time:g.time};}
      }
      if(g.duelCountdown()>0){const a=g.wild.islandHearths;v.setZoom(23);v.aim((a[0].x+a[1].x)/2,(a[0].y+a[1].y)/2,true);v.render(0,0);return {label:'countdown',time:g.time,rounds:C.rounds.map(rs=>rs.map(r=>({hunter:r.hunter,done:r.complete,diners:r.served.size,meat:r.meat}))),events:window.feastEvents};}
      window.advanceFeast();
      window.feastEvents.push(...g.events.filter(e=>['duelHuntStart','duelHuntDelivery','duelFeastRound','duelFeastComplete'].includes(e.type)).map(e=>({type:e.type,s:e.s,round:e.round,time:g.time})));
      g.events.length=0;
    }return {label:'timeout',time:g.time};
  });
  assert.notEqual(state.label,'timeout',JSON.stringify(state));frames.push(state);
  await p.waitForTimeout(130);await p.screenshot({path:out+'/'+name+'-'+state.label+'.png'});
  if(state.label==='countdown')break;
 }
 const last=frames.at(-1);assert.equal(last.label,'countdown');assert.ok(last.rounds.every(rs=>rs.length===2&&rs.every(r=>r.done&&r.diners>0&&r.meat>0)));
 for(const s of [0,1])for(const r of [1,2])assert.ok(frames.some(f=>f.label==='cook-'+s+'-'+r),'actual separate cooking round '+s+':'+r);
 assert.ok(frames.some(f=>f.label==='eat-0')&&frames.some(f=>f.label==='eat-1'));assert.deepEqual(errors,[]);
 console.log(name,JSON.stringify({frames:frames.map(f=>[f.label,f.time]),rounds:last.rounds,events:last.events}));await ctx.close();
}}finally{await browser.close();server.close();}
