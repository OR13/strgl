// Real browser exercise of the two fisheries, no simulated catches or credited resources.
// One independent seeded match per faction; actual input, real ticks/rendering and local radial upgrade.
import { launchFixtureBrowser, startServer, devices, selectDevices, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(process.argv[2] ?? '0');
const url = `http://127.0.0.1:${server.address().port}/?seed=4`;
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, {recursive:true});
let bad = 0, browser;
async function exercise(name, opts, s) {
 const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
 const press = q => pressControl(page,q,opts.hasTouch);
 const tap = (x,y) => opts.hasTouch ? page.touchscreen.tap(x,y) : page.mouse.click(x,y);
 const shot = async n => { if(shots) await page.screenshot({path:`${shots}/${name}-${s}-${n}.png`}); };
 page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if (m.type()==='error') errors.push(m.text());});
 try {
  await page.goto(url); await page.waitForFunction(()=>globalThis.__strgl?.sim);
  await press(`#sides [data-side="${s}"]`); await page.waitForFunction(s=>__strgl.sim.human===s && __strgl.sim.time>0.1,s);
  await page.evaluate(()=>document.activeElement?.blur()); // focus battlefield after loading
      await page.keyboard.press(' '); assert.equal(await page.evaluate(()=>__strgl.speed),0);
  const init = await page.evaluate(async s=>{
    const g=__strgl.sim, v=__strgl.view, S=g.sides[s], {JOBS}=await import('./src/data.js');
    for(const T of g.sides) T.think=1e9; g.waveAt=1e9;
    for(const b of g.buildings) if(b.type==='farm') b.done=false;
    const b=g.place(s,'fishery',0,true); if(!b) throw new Error('fishery plot unavailable');
    for(let i=0;i<4;i++) g.spawn(s,'worker',S.keep);
    g.assignJobs(S,g.units.filter(a=>a.s===s&&a.type==='worker'));
    const u=g.staff(b); if(!u)throw new Error('fishery unstaffed');
    Object.assign(S,{gold:900,wood:900});
    globalThis.__fishFixture={b,u,g0:S.grain,rot0:S.econ.spoiled,s,phases:new Set(),maxStep:0};
    v.auto=false; v.setZoom(9); v.aim(g.cx(b),g.cy(b),true);
    return {b:b.id,u:u.id,haul:JOBS.fishery.haul};
  },s); assert.ok(init.u&&init.b);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))); await shot('house');
  const next = async (phase,max) => page.evaluate(async ({phase,max})=>{
    const g=__strgl.sim,v=__strgl.view,F=__fishFixture,S=g.sides[F.s],u=F.u; const {idx,WATER}=await import('./src/map.js'); const {bankOf,WILD}=await import('./src/wildlife.js');
    for(let i=0;i<max;i++){
      const x=u.x,y=u.y; g.step();g.events.length=0;
      F.maxStep=Math.max(F.maxStep,Math.hypot(u.x-x,u.y-y)); F.phases.add(u.fishing?.phase);
      if(g.map.cells[idx(u.x|0,u.y|0)]===WATER||bankOf(u.x,u.y)!==F.s) throw new Error('crossed water');
      if(g.wild.fish.length+g.wild.fishDue.length!==WILD.fish)throw new Error('fish stock not conserved');
      if(S.econ.caught!==S.econ.landed+(u.cargo?.n||0)+S.econ.fishLost)throw new Error('catch ledger mismatch');
      const hit=phase==='landed'?S.econ.landed>0:u.fishing?.phase===phase;
      if(hit){v.setZoom(9); v.aim(u.x,u.y,true);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {hit:true,x:u.x,y:u.y,phase:u.fishing?.phase,cargo:u.cargo?.n||0,landed:S.econ.landed,food:S.econ.fishFood,grain:S.grain-F.g0,spoiled:S.econ.spoiled-F.rot0,phases:[...F.phases],maxStep:F.maxStep};}
      if(i%30===29)await new Promise(r=>requestAnimationFrame(r));
    }
    return {hit:false,phase:u.fishing?.phase,landed:S.econ.landed,phases:[...F.phases]};
  },{phase,max});
  const reel=await next('reel',3000);assert.ok(reel.hit,JSON.stringify(reel)); await shot('reeling');
  const back=await next('back',4000);assert.ok(back.hit&&back.cargo>0,JSON.stringify(back)); await shot('carrying');
  const delivered=await next('landed',3200);assert.ok(delivered.hit&&delivered.landed>0,JSON.stringify(delivered)); assert.equal(delivered.food,delivered.landed*5); assert.ok(Math.abs(delivered.grain-delivered.food+delivered.spoiled)<1e-9, "food credited exactly once");
  assert.ok(delivered.maxStep<.3&&delivered.phases.includes('out')&&delivered.phases.includes('reel')&&delivered.phases.includes('back'),JSON.stringify(delivered));
  await page.evaluate(()=>{const g=__strgl.sim,v=__strgl.view,b=__fishFixture.b;v.setZoom(14);v.aim(g.cx(b),g.cy(b),true);});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const target=await page.evaluate(()=>{const g=__strgl.sim,b=__fishFixture.b;return __strgl.view.screen(g.cx(b),.8,g.cy(b));});
  await tap(...target);
  await page.waitForFunction(()=>__strgl.radial.building?.type==='fishery');
  await page.waitForTimeout(220); const w='.rd-opt[data-id="up:fishery"]'; await press(w);
  const n=await page.evaluate(s=>__strgl.sim.upBought(s,'fishery'),s);assert.equal(n,0,'preview is free');
  await page.waitForTimeout(110);await press(w);
  assert.equal(await page.evaluate(s=>__strgl.sim.upBought(s,'fishery'),s),1);
  assert.equal(await page.evaluate(s=>__strgl.sim.fishHaul(s),s),init.haul+1);
  await shot('nets-upgrade');
  assert.deepEqual(errors,[]); console.log(`  ${name} side ${s}: fish landed ${delivered.landed}, credited food ${delivered.food}; max movement ${delivered.maxStep.toFixed(3)}`);
 } finally {await ctx.close();}
}
try { browser=await launchFixtureBrowser(chromium); console.log('browser-build '+browser.version());
 for(const name of selectDevices()) { try { for(const s of [0,1])await exercise(name,devices[name],s); console.log(`ok   ${name}: 2 scenarios`); }catch(e){bad++;console.error(`FAIL ${name}: ${e.stack||e}`); } }
} finally {await browser?.close(); server.close();}
process.exit(bad?1:0);
