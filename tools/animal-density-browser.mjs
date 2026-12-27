import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),out=process.env.STRGL_SHOTS||'/tmp/strgl-animal-density-shots';mkdirSync(out,{recursive:true});
const jobs=[['after',server]],visualOnly=process.env.STRGL_VISUAL_ONLY==='1';
if(process.env.STRGL_BASELINE){const {createStaticServer}=await import(pathToFileURL(process.env.STRGL_BASELINE+'/tools/serve.mjs'));const base=createStaticServer();await new Promise(r=>base.listen(0,'127.0.0.1',r));jobs.push(['before',base]);}
const browser=await launchFixtureBrowser(chromium);
const percentile=(a,p)=>+(a.slice().sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]||0).toFixed(2);
try{for(const name of selectDevices()){
 let matched=null;const reports=[];
 for(const [label,server] of jobs){
  const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warnings.push(e.text());});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});await pressControl(p,'#watch',!!devices[name].hasTouch);
  await p.waitForFunction(()=>!__strgl.paused&&!__strgl.loading&&__strgl.sim.time>.1);
  await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;window.advanceAnimal=g.step.bind(g);g.step=()=>{};v.auto=false;});
  const snap=async(label,q)=>{
   const data=await p.evaluate(q=>{const g=__strgl.sim,v=__strgl.view;while(g.time<q.time-1e-8){advanceAnimal();g.events.length=0;}v.setZoom(q.zoom);v.aim(q.x,q.y,true);v.render(0,0);
    const inView=a=>Math.abs(a.x-q.x)<q.zoom*v.lw/v.lh*.47&&Math.abs(a.y-q.y)<q.zoom*.6;
    return {time:g.time,prey:g.wild.prey.filter(a=>a.bank!==2&&a.bank===q.s&&inView(a)&&!a.hidden).map(a=>a.kind),extraVisible:g.wild.prey.filter(a=>a.bank===q.s&&a.extraStock&&!a.hidden&&inView(a)).length,farm:g.animals.filter(a=>a.s===q.s&&inView(a)).map(a=>a.kind),counts:g.wild.prey.filter(a=>a.bank!==2&&a.bank===q.s).length,zoom:v.zoom};
   },q);await p.waitForTimeout(150);await p.screenshot({path:out+'/'+name+'-'+label+'.png'});return data;
  };
  if(!matched){
   matched=await p.evaluate(()=>{
    const g=__strgl.sim;while(g.time<12||g.time<45&&[0,1].some(s=>!g.wild.prey.some(a=>a.bank===s&&a.extraStock&&!a.hidden))){advanceAnimal();g.events.length=0;}
    const farm=[0,1].map(s=>{const b=g.finished(s,'farm');return {s,x:g.cx(b),y:g.cy(b),zoom:12,time:g.time};});
    // Find genuine visible grazing groups; no movement, habitat or stock changes.
    const forest=[0,1].map(s=>{const herd=g.wild.prey.filter(a=>a.bank===s&&!a.hidden);
     const best=herd.filter(a=>a.extraStock).map(a=>({a,n:herd.filter(b=>Math.hypot(b.x-a.x,b.y-a.y)<7).length})).sort((a,b)=>b.n-a.n||a.a.id-b.a.id)[0];
     const a=best?.a||herd[0]||g.wild.prey.find(a=>a.bank===s&&a.extraStock);return {s,x:a.x,y:a.y,zoom:21,time:g.time};});
    return {farm,forest};
   });
  }
  for(const q of matched.farm){const data=await snap(label+'-farm-'+q.s,q);console.log(name,label,'farm',q.s,data);}
  for(const q of matched.forest){const data=await snap(label+'-forest-'+q.s,q);console.log(name,label,'forest',q.s,data);}
  if(visualOnly){assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));await ctx.close();continue;}
  const late=await p.evaluate(()=>{
    const g=__strgl.sim,v=__strgl.view;while(g.time<850&&g.winner<0){advanceAnimal();g.events.length=0;}
    const b=g.finished(0,'farm');v.setZoom(21);v.aim(g.cx(b),g.cy(b),true);v.fixedDirty=true;g.step=advanceAnimal;
    const record=window.animalFrame={frames:[],render:[],counts:[],active:false};const r=v.render.bind(v);v.render=(...a)=>{const t=performance.now(),res=r(...a);if(record.active){record.render.push(performance.now()-t);record.counts.push(Object.values(v.dyn).reduce((n,b)=>n+b.m.count,0));}return res;};
    return {time:g.time,winner:g.winner,units:g.units.length,livestock:g.animals.length,forest:g.wild.prey.filter(a=>a.bank!==2).length,army:g.sides.map(S=>g.census(S.s).army),grain:g.sides.map(S=>S.grain),buildings:g.buildings.filter(b=>b.hp>0&&b.done).length};
  });
  assert.equal(late.winner,-1);await p.waitForTimeout(500);
  const raw=await p.evaluate(()=>new Promise(resolve=>{const a=animalFrame;a.active=true;let last=performance.now(),start=last;
   const f=now=>{a.frames.push(now-last);last=now;if(now-start<3200)requestAnimationFrame(f);else{a.active=false;resolve(a);}};requestAnimationFrame(f);
  }));
  assert(raw.frames.length>1&&raw.counts.length>0);assert.ok(!warnings.some(w=>w.includes('batch full')));assert.deepEqual(errors,[]);const stats={label,...late,frameP95:percentile(raw.frames,.95),renderP95:percentile(raw.render,.95),dynamicMax:Math.max(...raw.counts),fps:(raw.frames.length/3.2).toFixed(1)};reports.push(stats);console.log(name,JSON.stringify(stats));await p.screenshot({path:out+'/'+name+'-'+label+'-late.png'});await ctx.close();
 }
 if(!visualOnly)assert.ok(reports[0].livestock>0);
}}finally{await browser.close();for(const [,s]of jobs)s.close();}
