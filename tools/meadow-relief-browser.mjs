import {createRequire} from 'node:module';import assert from 'node:assert/strict';import {mkdirSync,mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const h=await import('./browser-support.mjs'),{chromium}=createRequire(import.meta.url)('playwright'),out=process.env.STRGL_MEADOW_SHOTS||mkdtempSync(join(tmpdir(),'strgl-valley-shots-'));mkdirSync(out,{recursive:true});
const {meadowRelief}=await import('../src/meadow-relief.js'),{W,H,OPEN}=await import('../src/map.js'),{Sim}=await import('../src/sim.js');
console.log('screenshots',out);const server=await h.startServer('0'),browser=await h.launchFixtureBrowser(chromium);
try{for(const [seed,device,side] of [[14,"desktop",1],[7,"android",0]]){
 const probe=new Sim({seed,wildlife:false}),map=probe.map,field=meadowRelief(map),R=probe.region(),options=[];
 for(let i=0;i<W*H;i++){if(map.cells[i]!==OPEN||R[i]!==probe.mainRegion||!probe.open(i%W,i/W|0))continue;const x=i%W+.5,z=(i/W|0)+.5,at=field.at(x,z);if(at>.08&&(x<W/2)===(side===0))options.push({x,z,at});}
 options.sort((a,b)=>b.at-a.at);const target=options[0],hill={x:target.x,z:target.z},c=await browser.newContext(h.devices[device]),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed='+seed);await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});await h.pressControl(p,'#watch',device==='android');
 const setup=await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;g.step=()=>{};g.waveAt=1e9;v.terrainContours=false;v.terrainContourLighting=false;v.load(g);for(const S of g.sides)S.think=1e9;v.auto=false;g.time=17;v.weather.mix=0;v.weather.time=6;const step=v.weather.step.bind(v.weather);v.weather.step=(_,opts)=>step(0,opts);globalThis.baseGround=v.ground.geometry.attributes.position.array.slice();globalThis.baseWater=v.water.geometry.attributes.position.array.slice();globalThis.baseFixed=Object.values(v.fixed).map(b=>b.m.count);return {ground:v.ground.geometry.attributes.position.count};});
 for(const on of [false,true]){
  if(on)await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;v.terrainContours=true;v.terrainContourLighting=true;v.load(g);v.auto=false;g.time=17;v.weather.mix=0;v.weather.time=6;const step=v.weather.step.bind(v.weather);v.weather.step=(_,opts)=>step(0,opts);});
  const snapshot=await p.evaluate(({x,z,on})=>{const g=__strgl.sim,v=__strgl.view;v.setZoom(12);v.aim(x,z,true);return {look:v.look,zoom:v.zoom,field:!!v.meadowField,ground:v.ground.geometry.attributes.position.count}}, {...hill,on});
  assert.equal(snapshot.ground,setup.ground);assert.equal(snapshot.field,on);
  if(on){
    const parity=await p.evaluate(()=>{
      const v=__strgl.view,P=v.ground.geometry.attributes.position.array,W=v.water.geometry.attributes.position.array;
      let changed=0,invalid=0;for(let i=0;i<P.length;i+=3){if(P[i]!==baseGround[i]||P[i+2]!==baseGround[i+2])invalid++;if(P[i+1]!==baseGround[i+1]){changed++;if(!v.meadowField.at(P[i],P[i+2])&&v.meadowField.detailAt(P[i],P[i+2])===1)invalid++;}}
      return{changed,invalid,water:W.every((v,i)=>v===baseWater[i])&&W.length===baseWater.length,fixed:Object.values(v.fixed).map(b=>b.m.count).every((n,i)=>n===baseFixed[i])};
    });assert.ok(parity.changed>100&&parity.invalid===0&&parity.water&&parity.fixed,JSON.stringify(parity));console.log('real mesh parity',parity);
  }
  await p.waitForTimeout(400);await p.screenshot({path:out+'/'+(on?'after':'before')+'-'+seed+'.png'});
  console.log(seed,on,snapshot);
  const route=await p.evaluate(async({cx,cz,on})=>{
    const g=__strgl.sim,v=__strgl.view,ground=await import('/src/ground.js'),W=204,H=87;
    // Use preselected actual main-region open high point and current
    // simulation worker spawn. Normal walk/approach logic is unchanged.
    const caller=g.units.find(a=>a.type==='worker'&&a.s===(cx<W/2?0:1));
    const target={x:cx,y:cz};g.region();
    if(!g.open(cx|0,cz|0)||g.regionAt(cx,cz)!==g.mainRegion)return {ok:false,why:'target unreachable',cx,cz};
    const u={...caller},trace=[];let lift=0,steps=0;
    for(;steps<2400&&Math.hypot(u.x-target.x,u.y-target.y)>.08;steps++){
      g.approach(u,target,.08,false);
      if(steps%10===0)trace.push([u.x,u.y]);lift=Math.max(lift,ground.unitSupportY(g,u.x,u.y,v.unitGroundSampler));
    }
    return {ok:Math.hypot(u.x-target.x,u.y-target.y)<=.08,target,trace,lift,steps,last:[u.x,u.y],base:ground.unitSupportY(g,u.x,u.y,v.unitGroundSampler)};
  },{cx:target.x,cz:target.z,on});
  assert.ok(route.ok,JSON.stringify({...route,trace:route.trace?.slice(-3)}));assert.ok(on?route.lift>.05:route.lift===0);
  if(!on)globalThis.baselineRoute=route;else assert.deepEqual(route.trace,globalThis.baselineRoute.trace);
  console.log('worker route',route.steps,route.lift,route.base);
  const inverse=await p.evaluate(async({x,z,on})=>{
    const v=__strgl.view,g=__strgl.sim,{meadowSupportY}=await import('/src/ground.js');
    v.frame(v.look.x,v.look.y);
    const y=on?meadowSupportY(g.map.terrain,x,z):0,pt=v.screen(x,y,z),r=v.canvas.getBoundingClientRect();
    v.ray.setFromCamera({x:2*(pt[0]-r.left)/r.width-1,y:1-2*(pt[1]-r.top)/r.height},v.cam);
    const q=v.landPointFromRay();return {x:q.x,z:q.z,error:Math.hypot(q.x-x,q.z-z),y};
  },{...hill,on});assert.ok(inverse.error<.001,JSON.stringify(inverse));console.log('actual projected ground inverse',inverse);
  await p.evaluate(({x,z})=>{let v=__strgl.view;v.setZoom(21);v.aim(x,z,true);},{x:hill.x,z:hill.z});await p.waitForTimeout(250);await p.screenshot({path:out+'/'+(on?'after':'before')+'-'+seed+'-normal.png'});
  const perf=await p.evaluate(async()=>{
    const v=__strgl.view,render=v.render,rr=v.r.render,frames=[],cpu=[],world=[];let last=null;
    v.r.render=function(scene,cam){const res=rr.call(this,scene,cam);if(scene===v.scene)world.push([this.info.render.calls,this.info.render.triangles]);return res;};
    v.render=function(...a){const t=performance.now();if(last!==null)frames.push(t-last);last=t;const res=render.apply(this,a);cpu.push(performance.now()-t);return res;};
    await new Promise(r=>setTimeout(r,1400));v.render=render;v.r.render=rr;
    const q=(a,p)=>{const b=[...a].sort((x,y)=>x-y);return +b[Math.floor((b.length-1)*p)].toFixed(2);};
    return{frames:frames.length,p50:q(frames,.5),p95:q(frames,.95),renderP50:q(cpu,.5),renderP95:q(cpu,.95),world:world.at(-1)};
  });console.log(seed,device,on,'still-scene',perf);
  // Verify actual existing keep and building picking: same body base and
  // projected pixel raycast, no new gameplay state.
  const picks=await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;let r=[];for(const S of g.sides){const b=S.keep;v.setZoom(16);v.aim(b.x+1.5,b.y+1.5,true);v.frame(v.look.x,v.look.y);const pt=v.screen(b.x+1.5,v.roofY(b)*.6,b.y+1.5);r.push([S.s,v.pick(...pt),v.pickBuilding(...pt)?.type,v.buildingBaseY(b)]);}return r;});
  console.log('projected picks',picks);assert.deepEqual(picks,[[0,0,'keep',0],[1,1,'keep',0]]);
 }
 assert.deepEqual(errors,[]);await c.close();
}}finally{await browser.close();server.close();}
