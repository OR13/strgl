import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-gate-stalls-shots';mkdirSync(out,{recursive:true});
try{
 for(const name of selectDevices()){
  const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim,{timeout:30000});await pressControl(p,'#watch',!!devices[name].hasTouch);
  await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
  const sites=await p.evaluate(async()=>{const {W}=await import('/src/map.js');const g=__strgl.sim,v=__strgl.view;v.auto=false;g.step=()=>{};return g.sides.map(S=>{const s=S.s,C=S.court,stalls=g.layout.gateStalls[s];if(!g.finished(s,'market'))g.place(s,'market',0,true);const st=stalls[0],u=g.units.find(u=>u.s===s&&u.type==='worker');if(st)Object.assign(u,{x:st.front%W+.5,y:(st.front/W|0)+.5,px:st.front%W+.5,py:(st.front/W|0)+.5,moving:0});return{face:C.face,dir:C.dir,axis:C.axis,n:stalls.length};});});
  // Show actual market-open booths, real gate/yard dimensions and visiting town civilians without a fictitious vendor unit.
  for(let s=0;s<2;s++){
    assert.ok(sites[s].n>0);await p.evaluate(q=>{const v=__strgl.view;v.setZoom(15);v.aim(q.face+q.dir*3.5,q.axis,true);},sites[s]);await p.waitForTimeout(650);await p.screenshot({path:`${out}/${name}-${s}.png`});
  }
  const stats=await p.evaluate(()=>Object.fromEntries(Object.entries(__strgl.view.pen.b).map(([k,b])=>[k,[b.m.count,b.max]])));
  assert.ok(Object.values(stats).every(([n,max])=>n<max));assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));console.log(name,'actual grown market booth counts',sites.map(s=>s.n),'no errors/overflow');await ctx.close();
 }
}finally{await browser.close();server.close();}
