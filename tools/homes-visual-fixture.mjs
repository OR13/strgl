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
      const {TOWN_LOTS}=await import('/src/sim.js?v=0.2.27'),{HOMES}=await import('/src/data.js?v=0.2.27');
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
        const adjacent=homes.filter(b=>b.w===(s===0?2:1)&&!g.buildings.some(o=>o!==b&&o.x<b.x+b.w+.3&&o.x+o.w>b.x-.3&&o.y>=b.y+b.h&&o.y<b.y+b.h+3));
        const target=adjacent.sort((a,b)=>Math.hypot(a.x-center.x,a.y-center.y)-Math.hypot(b.x-center.x,b.y-center.y))[0]||center;
        const doorway=g.door(target),worker=g.units.find(u=>u.s===s&&u.type==='worker');
        // A real simulated adult worker with the real model, standing on this home's traversable doorstep.
        Object.assign(worker,{x:doorway.x,y:doorway.y,px:doorway.x,py:doorway.y,moving:0});
        // Freeze the simulation for the close comparison, not the camera or renderer.
        g.step=()=>{};g.waveAt=g.time+45;
        v.setZoom(14);v.aim(target.x+target.w/2,target.y+target.h/2+.5,true);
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
