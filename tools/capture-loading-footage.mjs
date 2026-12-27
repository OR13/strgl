// Reproducible silent capture from the real Watch simulator and renderer.
// Run locally with STRGL_ANGLE=metal; FFmpeg encode commands live in docs.
// Raw frame output is outside the repository and never staged for release.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launchFixtureBrowser, startServer, pressControl } from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const out=process.env.STRGL_SHOTS||'/tmp/strgl-loading-footage-frames';
mkdirSync(out,{recursive:true});
const server=await startServer('0'), browser=await launchFixtureBrowser(chromium);
try{
  const context=await browser.newContext({viewport:{width:960,height:540}, deviceScaleFactor:1});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');
  await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,{timeout:60000});
  await pressControl(page,'#watch'); await page.waitForFunction(()=>!__strgl.paused);
  await pressControl(page,'#menu'); await page.waitForFunction(()=>__strgl.paused);
  // The menu pauses the live match while the normal deterministic simulator
  // advances to an actual developed Watch scene. No units, buildings, combat
  // state or geometry are created or scripted for the camera.
  const state=await page.evaluate(async()=>{
    const {sim:g,view:v}=__strgl,{ISLE}=await import('./src/map.js'),{RULES}=await import('./src/data.js');
    document.querySelector('#title').style.visibility='hidden';
    for(const sel of ['#top','#tools','#log','#power-cue','#radial'])document.querySelector(sel).style.visibility='hidden';
    while(g.time<690&&g.winner<0)g.step();
    v.auto=false;v.setZoom(17);v.aim(g.cx(g.sides[0].keep)+3,g.cy(g.sides[0].keep),true);v.fixedDirty=true;
    v.render(1,0);
    return {time:g.time,finished:g.buildings.filter(b=>b.done).length,duel:g.duel.phase,units:g.units.filter(u=>u.hp>0&&u.s<2&&Math.hypot(u.x-ISLE.x,u.y-ISLE.y)<17).length,tick:RULES.tick};
  });
  console.log('Actual Watch scene',state);assert(state.time>=690&&state.finished>30&&state.units>8);
  const steps=Math.max(1,Math.round(1/(12*state.tick)));
  for(let i=0;i<72;i++){
    await page.evaluate(({i,steps})=>{
      const {sim:g,view:v}=__strgl;
      if(i===36){
        // Cut to a second genuine event: the next hero duel. Since the
        // simulator remains untouched except for real ticks, the action is
        // the same event a Watch player naturally reaches from this seed.
        while(g.duel.phase!=='fight'&&g.time<810&&g.winner<0)g.step();
        if(g.duel.phase!=='fight')throw Error('No genuine duel in this capture');
        const h=g.duel.seat;v.setZoom(13);v.aim((h[0].x+h[1].x)/2,(h[0].y+h[1].y)/2,true);v.fixedDirty=true;
      }
      for(let k=0;k<steps;k++)g.step();
      // Static camera at the genuine town or duel, no invented action,
      // audio, UI overlay, or time-based progress.
      v.render(1,1/12);
    },{i,steps});
    await page.locator('#view').screenshot({path:path.join(out,'frame-'+String(i).padStart(3,'0')+'.png')});
  }
  assert.deepEqual(errors,[]);console.log('72 actual 960×540 frames, 12 fps');
  await context.close();
}finally{await browser.close();server.close();}
