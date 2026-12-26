// Exact revision browser performance diagnostic. Host-emulated mobile, not handset GPU measurements.
// STRGL_ONLY=desktop|android STRGL_PERF_OUT=/tmp/result.json node tools/pathfield-browser-perf.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { launchFixtureBrowser, startServer, devices, selectDevices, pressControl } from './browser-support.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const server=await startServer('0'),url='http://127.0.0.1:'+server.address().port+'/?seed=7';
const seconds=Number(process.env.STRGL_PERF_SECONDS||6);
assert.ok(Number.isFinite(seconds)&&seconds>=2&&seconds<=60,'sample duration must be 2–60s');
const browser=await launchFixtureBrowser(chromium),out=[];
const q=(a,p)=>{const s=a.slice().sort((x,y)=>x-y);return +(s[Math.min(s.length-1,Math.floor(s.length*p))]||0).toFixed(2)};
const summary=a=>({n:a.length,p50:q(a,.5),p95:q(a,.95),p99:q(a,.99),max:q(a,1),over50:a.filter(x=>x>50).length,over100:a.filter(x=>x>100).length});
try{
 for(const device of selectDevices()){
  const ctx=await browser.newContext(devices[device]);await ctx.addInitScript(()=>localStorage.setItem('strgl.speed','4'));
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url);await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,{timeout:60000});
  const load=await page.evaluate(()=>performance.now());
  await pressControl(page,'#watch',!!devices[device].hasTouch);await page.waitForFunction(()=>!__strgl.paused&&!__strgl.loading&&__strgl.speed===4);
  await page.evaluate(()=>{
    const {sim:g,view:v}=__strgl;
    globalThis.perfFixture={g,v,frames:[],renders:[],steps:[],counts:[],plants:[],pixel:[],orders:[],orderGaps:[],frameOrder:0,fieldMs:0,fieldCount:0,record:false};
    const p=perfFixture,render=v.render,step=g.step,field=g.field,plant=v.plant,pix=v.pix.render,r=v.r.render;
    g.field=function(key,seeds,worn=false){const miss=!(worn?this.wfields:this.fields).has(key);if(!p.record||!miss)return field.call(this,key,seeds,worn);const t=performance.now(),f=field.call(this,key,seeds,worn);p.fieldMs+=performance.now()-t;p.fieldCount++;return f;};
    v.render=function(...a){const t=performance.now();const result=render.apply(this,a);if(p.record){p.renders.push(performance.now()-t);p.counts.push([Object.values(v.fixed).reduce((n,b)=>n+b.m.count,0),Object.values(v.dyn).reduce((n,b)=>n+b.m.count,0)]);}return result;};
    g.step=function(...a){const t=performance.now(),n=this.events.length;p.fieldMs=p.fieldCount=0;const result=step.apply(this,a);if(p.record){const ms=performance.now()-t;p.steps.push(ms);for(let j=n;j<this.events.length;j++)if(this.events[j].type==='wallOrdered'){p.frameOrder++;p.orders.push({time:this.time,side:this.events[j].s,cell:this.events[j].cell,ms,fieldMs:p.fieldMs,fieldCount:p.fieldCount});}}return result;};
    v.plant=function(...a){const t=performance.now();const result=plant.apply(this,a);if(p.record)p.plants.push(performance.now()-t);return result;};
    v.pix.render=function(...a){const t=performance.now();const result=pix.apply(this,a);if(p.record)p.pixel.push(performance.now()-t);return result;};
    v.r.render=function(...a){const result=r.apply(this,a);if(p.record&&a[0]===v.scene){const i=this.info.render;p.world=[i.calls,i.triangles];}return result;};
    v.auto=false;
  });
  const reports=[];
  for(const [name,target] of [['firstWall',159],['secondWall',234]]){
   const state=await page.evaluate(async ([name,target])=>{
      const p=perfFixture,g=p.g,v=p.v,{W,H}=await import('./src/map.js');
      // Natural deterministic match advancement, no free buildings/units/inventory. The timed sample
      // then runs the actual RAF loop at Watch 4x rather than a synthetic render-only benchmark.
      const t=performance.now();for(let n=0;g.time<target&&g.winner<0&&n<70000;n++){g.step();g.events.length=0;}
      const advanceMs=performance.now()-t;
      let x,y;
      if(name==='firstWall'||name==='secondWall'){const k=g.sides[0].keep;x=g.cx(k)+8;y=g.cy(k);}
      else {x=W/2;y=H/2;const candidates=g.units.filter(u=>u.s<2&&u.type!=='worker'&&u.hp>0&&Math.abs(u.x-W/2)<20);if(candidates.length){const a=candidates.reduce((best,u)=>{const n=candidates.filter(v=>v.s!==u.s&&Math.hypot(v.x-u.x,v.y-u.y)<7).length;return !best||n>best.n?{u,n}:best;},null);x=a.u.x;y=a.u.y;}}
      v.setZoom(21);v.aim(x,y,true);v.fixedDirty=true;
      return {advanceMs,simTime:g.time,seed:g.map.seed,units:g.units.length,buildings:g.buildings.filter(b=>b.done&&b.hp>0).length,camera:[x,y,v.zoom],winner:g.winner};
   },[name,target]);
   assert.equal(state.seed,7);assert.equal(state.winner,-1);
   await page.waitForTimeout(500);
   const raw=await page.evaluate(seconds=>new Promise(resolve=>{
      const p=perfFixture;for(const k of ['frames','renders','steps','counts','plants','pixel','orders','orderGaps'])p[k].length=0;
      p.record=true;p.frameOrder=0;let previousOrder=false,prev=performance.now(),start=prev,simStart=p.g.time;
      const f=now=>{const gap=now-prev;p.frames.push(gap);if(previousOrder)p.orderGaps.push(gap);previousOrder=p.frameOrder>0;p.frameOrder=0;prev=now;if(now-start<seconds*1000)requestAnimationFrame(f);else {p.record=false;resolve({orders:p.orders,orderGaps:p.orderGaps,frames:p.frames,renders:p.renders,steps:p.steps,counts:p.counts,plants:p.plants,pixel:p.pixel,world:p.world,simDelta:p.g.time-simStart,res:[p.v.lw,p.v.lh],wall:now-start});}};
      requestAnimationFrame(f);
   }),seconds);
   assert.ok(raw.frames.length>1&&raw.counts.some(c=>c[0]>0&&c[1]>0)&&raw.world?.[0]>0,'actual rendered frames and populated batches required');
   assert.ok(raw.orders.length>0,'natural paid wall order must happen in sample');
   const report={name,...state,orders:raw.orders,orderFrameGap:summary(raw.orderGaps),wallMs:Math.round(raw.wall),simDelta:+raw.simDelta.toFixed(2),resolution:raw.res,frame:summary(raw.frames.slice(1)),renderCPU:summary(raw.renders),stepCPU:summary(raw.steps),pixelSubmitCPU:summary(raw.pixel),staticRebuildCPU:summary(raw.plants),fixedInstances:{p50:q(raw.counts.map(c=>c[0]),.5),max:q(raw.counts.map(c=>c[0]),1)},dynamicInstances:{p50:q(raw.counts.map(c=>c[1]),.5),max:q(raw.counts.map(c=>c[1]),1)},worldDraws:raw.world?.[0],worldTriangles:raw.world?.[1]};
   reports.push(report);console.log(JSON.stringify({device,...report}));
  }
  assert.deepEqual(errors,[]);out.push({device,loadMs:Math.round(load),reports});await ctx.close();
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
if(process.env.STRGL_PERF_OUT)writeFileSync(process.env.STRGL_PERF_OUT,JSON.stringify(out,null,2)+'\n');
