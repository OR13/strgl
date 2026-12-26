// Actual Three.js renderer: populate both developed seeded neighborhoods with real blocked
// homes at legal sites, then frame the densest clusters at desktop and phone sizes.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {devices,selectDevices,launchFixtureBrowser,startServer,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer('0'),browser=await launchFixtureBrowser(chromium);
const out=process.env.STRGL_SHOTS||'/tmp/strgl-home-density-shots';mkdirSync(out,{recursive:true});
try{
  for(const name of selectDevices()){
    const opts=devices[name],ctx=await browser.newContext(opts),p=await ctx.newPage(),errors=[],warnings=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text())});
    await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');
    await p.waitForFunction(()=>globalThis.__strgl?.sim,{timeout:30000});
    await pressControl(p,'#watch',!!opts.hasTouch);
    await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
    const counts=await p.evaluate(async()=>{
      const {TOWN_LOTS}=await import('/src/sim.js?v=0.2.14'),{HOMES}=await import('/src/data.js?v=0.2.14');
      const g=__strgl.sim,v=__strgl.view;
      g.waveAt=1e9;v.auto=false;
      for(const s of [0,1]){
        const S=g.sides[s];S.think=1e9;
        for(const t of TOWN_LOTS)g.place(s,t,0,true);
        for(let i=0;i<HOMES.most;i++){
          S.gold=S.wood=1e4;const b=g.buildHome(s);if(!b)break;
          Object.assign(b,{done:true,progress:1,hp:b.max});
        }
      }
      return [0,1].map(s=>g.buildings.filter(b=>b.s===s&&b.type==='home'&&b.done).length);
    });
    assert.ok(counts.every(n=>n>=8),name+' dense homes: '+counts);
    for(const s of [0,1]){
      await p.evaluate(s=>{
        const g=__strgl.sim,v=__strgl.view,homes=g.buildings.filter(b=>b.s===s&&b.type==='home');
        const center=homes.map(b=>({b,n:homes.filter(o=>Math.hypot(o.x-b.x,o.y-b.y)<5).length})).sort((a,b)=>b.n-a.n)[0].b;
        v.setZoom(18);v.aim(center.x+.5,center.y+.5,true);
      },s);
      await p.waitForTimeout(650);await p.screenshot({path:out+'/'+name+'-'+s+'.png'});
      const batch=await p.evaluate(()=>Object.fromEntries(Object.entries(__strgl.view.pen.b).map(([k,b])=>[k,[b.m.count,b.max]])));
      assert.ok(Object.values(batch).every(([n,max])=>n<max),JSON.stringify(batch));
    }
    assert.deepEqual(errors,[]);assert.ok(!warnings.some(x=>x.includes('batch full')));
    console.log(name,'actual renderer homes',counts.join('/'),'no errors or batch overflow');
    await ctx.close();
  }
}finally{await browser.close();server.close();}
