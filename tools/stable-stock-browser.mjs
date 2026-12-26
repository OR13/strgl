import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-stable-stock-shots';mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
  const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warnings.push(e.text());});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=5');await p.waitForFunction(()=>globalThis.__strgl?.sim,null,{timeout:45000});await pressControl(p,'#watch',!!devices[name].hasTouch);
  await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
  const sites=await p.evaluate(()=>{
    const g=__strgl.sim,v=__strgl.view,step=g.step.bind(g);g.step=()=>{};g.waveAt=1e9;g.social.quiet=true;v.auto=false;
    const ws=s=>g.units.filter(u=>u.s===s&&u.type==='worker'&&u.hp>0);
    const bs=g.sides.map(S=>{Object.assign(S,{gold:1000,wood:1000,grain:1000,stone:1000,think:1e9});for(let i=0;i<5;i++)g.spawn(S.s,'worker',S.keep);const pre=[S.gold,S.wood],b=g.build(S.s,'stable');if(!b||S.gold!==pre[0]-110||S.wood!==pre[1]-90)throw Error('stable order not paid');const w=ws(S.s);for(const u of w)Object.assign(u,{state:'gather',kind:'gold'});Object.assign(w[0],{state:'build',site:b});g.assignPaver(S,w,g.buildings.filter(b=>b.s===S.s),null);return b;});
    for(let j=0;j<3200&&bs.some(b=>!b.done);j++){step();g.events.length=0;for(const b of bs){if(b.done)continue;const S=g.sides[b.s],w=ws(b.s);if(g.stableStock.list.some(a=>a.s===b.s))throw Error('stock before completion');if(j%10===0){g.assignPaver(S,w,g.buildings.filter(q=>q.s===b.s),null);if(g.streetReady(b)&&!w.some(u=>u.state==='build'&&u.site===b)){const u=w.find(u=>u.state==='gather'&&!u.carry);if(u)Object.assign(u,{state:'build',site:b});}}}}
    if(bs.some(b=>!b.done)||g.stableStock.list.length!==4)throw Error('stable completion failed');
    return bs.map(b=>({s:b.s,x:g.cx(b),y:g.cy(b),kind:g.stableStock.list.find(a=>a.s===b.s).kind}));
  });
  for(const q of sites){
    const interaction=await p.evaluate(q=>{
      const g=__strgl.sim,v=__strgl.view,S=g.sides[q.s],as=g.stableStock.list.filter(a=>a.s===q.s),a=as[0];
      const ws=g.units.filter(u=>u.s===q.s&&u.type==='worker');for(const u of ws)Object.assign(u,{state:'gather',kind:'gold',carry:0,meat:0,cargo:null,timer:0,care:null,social:null,errand:null,cover:0,careTry:0});
      Object.assign(S,{careAt:0,careN:0,wants:null,muster:null,grain:1000,gold:1000,wood:1000});
      const u=ws.find(u=>u.sex==='female');for(const b of g.buildings.filter(b=>b.s===q.s&&b.hp>0&&!b.done&&b.type!=='wall')){const w=ws.find(w=>w!==u&&w.state==='gather');if(w)Object.assign(w,{state:'build',site:b});}const at=g.openNear(a.x+2,a.y);Object.assign(u,{x:at[0],y:at[1],px:at[0],py:at[1]});g.events.length=0;
      for(let i=0;i<270;i++){g.time+=.05;g.careStep(u,S,.05);g.stableStock.step(.05);if(g.events.some(e=>e.type==='stableCare'&&e.s===q.s))break;}
      const e=g.events.find(e=>e.type==='stableCare'&&e.s===q.s);if(!e||u.care?.phase!=='tend')throw Error('no actual caregiver event '+JSON.stringify({s:q.s,care:u.care?.phase,x:u.x,y:u.y,animal:[a.x,a.y,a.state],active:g.stableStock.active(a),emergency:g.social.emergency(q.s),until:S.careAt,time:g.time,site:g.buildings.filter(b=>b.s===q.s&&!b.done).map(b=>b.type),events:g.events.slice(-4)}));
      v.auto=false;v.setZoom(9);v.aim((q.x+e.tx)/2,(q.y+e.ty)/2,true);v.onEvent(e);return {kind:e.kind,body:[e.tx,e.ty],worker:[u.x,u.y],phase:u.care.phase};
    },q);
    await p.waitForTimeout(500);await p.screenshot({path:out+'/'+name+'-'+q.kind+'.png'});console.log(name,q,interaction);
  }
  assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));await ctx.close();
}}finally{await browser.close();server.close();}
