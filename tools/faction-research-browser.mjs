import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-faction-research-shots';
mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
 const opts=devices[name],touch=!!opts.hasTouch;
 const ctx=await browser.newContext(opts),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
 const press=q=>pressControl(p,q,touch),tap=(x,y)=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y);
 const url='http://127.0.0.1:'+server.address().port+'/?seed=5';
 await p.goto(url);await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});
 await press('#guide-open');
 for(const s of [0,1]){
   if(s)await press('#gd-sides [data-side="1"]');
   const graph=await p.evaluate(()=>({edges:[...document.querySelectorAll('#gd-graph .gd-edges line')].map(e=>[e.dataset.from,e.dataset.to]),labels:Object.fromEntries([...document.querySelectorAll('#gd-graph .tech')].map(e=>[e.dataset.id,e.getAttribute('aria-label')]))}));
   const from=id=>graph.edges.filter(e=>e[1]===id).map(e=>e[0]);
   assert.deepEqual(from('t8'),[s?'t1':'t5']);assert.deepEqual(from('t4'),[s?'t5':'t1']);assert.deepEqual(from('c1'),['h3',s?'m4':'a2']);
   assert.match(graph.labels[s?'t4':'t8'],/tier 3/);assert.match(graph.labels[s?'t8':'t4'],/tier 2/);
   await press('#gd-graph .tech[data-id="'+(s?'t4':'t8')+'"]');
   assert.match(await p.locator('#gd-note .reqs').textContent(),s?/Fungus cellar/:/Orchard/);
   const card=p.locator('.gd-card[data-id="'+(s?'t4':'t8')+'"]');assert.match(await card.textContent(),s?/RequiresFungus cellar/:/RequiresOrchard/);
   await p.screenshot({path:out+'/'+name+'-guide-'+s+'.png'});
 }
 await press('#gd-back');
 for(const s of [0,1]){
  if(s){await p.goto(url);await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:45000});}
  await press('#sides [data-side="'+s+'"]');
  await p.waitForFunction(()=>!__strgl.paused&&!__strgl.loading&&__strgl.sim.time>.2);
  const point=await p.evaluate(s=>{
    const g=__strgl.sim,v=__strgl.view,S=g.sides[s];g.step=()=>{};Object.assign(S,{gold:900,wood:600,grain:300,gems:20});if(!g.buyTech(s,'t1'))throw Error('mill research');
    const b=g.place(s,'mill',0,true);if(!b)throw Error('mill fixture');v.auto=false;v.setZoom(19);v.aim(g.cx(b),g.cy(b),true);v.render(0,0);return {x:g.cx(b),y:g.cy(b)};
  },s);
  await p.waitForTimeout(300);const pos=await p.evaluate(q=>__strgl.view.screen(q.x,1.2,q.y),point);await tap(...pos);
  await p.waitForFunction(s=>__strgl.radial.building?.s===s&&__strgl.radial.building?.type==='mill',s,{timeout:5000});
  const id=s?'t4':'t8',req=s?'Fungus cellar':'Orchard';
  await press('#radial .rd-opt[data-id="'+id+'"]');
  assert.match(await p.locator('.rd-req').textContent(),new RegExp(req));assert.match(await p.locator('.rd-state').textContent(),/Locked: needs/);
  assert.ok(await p.locator('.rd-confirm').isDisabled());await p.screenshot({path:out+'/'+name+'-locked-'+s+'.png'});
  const before=await p.evaluate(s=>__strgl.sim.sides[s].picks,s);
  await press('#radial .rd-opt[data-id="t5"]');await p.waitForTimeout(250);await press('#radial .rd-confirm');
  await p.waitForFunction(s=>__strgl.sim.sides[s].tech.has('t5'),s);
  assert.equal(await p.evaluate(s=>__strgl.sim.sides[s].picks,s),before+1);
  await press('#radial .rd-opt[data-id="'+id+'"]');
  assert.ok(await p.locator('.rd-confirm').isEnabled());await p.screenshot({path:out+'/'+name+'-ready-'+s+'.png'});
  await p.waitForTimeout(250);await press('#radial .rd-confirm');await p.waitForFunction(({s,id})=>__strgl.sim.sides[s].tech.has(id),{s,id});
  assert.equal(await p.evaluate(s=>__strgl.sim.sides[s].picks,s),before+2);
 }
 assert.deepEqual(errors,[]);console.log(name,'side-specific graph, tier, card, real radial locked/unlock/purchase on both factions passed');await ctx.close();
}}finally{await browser.close();server.close();}
