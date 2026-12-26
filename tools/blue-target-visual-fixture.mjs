import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-blue-target';mkdirSync(out,{recursive:true});
try{for(const name of selectDevices()){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=2');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);await pressControl(p,'#watch',!!devices[name].hasTouch);
 const healed=await p.evaluate(async()=>{
  const g=__strgl.sim,v=__strgl.view,step=g.step.bind(g);g.step=()=>{};v.auto=false;
  window.targetRender=v.render.bind(v);v.render=()=>{};
  for(let i=0;i<180*20&&!g.sides[0].duelWins;i++){step();g.events.length=0;}
  if(!g.sides[0].duelWins)throw Error('no legitimate Good duel victory');g.human=0;
  let own;for(let i=0;i<180*20&&!own;i++){own=g.units.filter(u=>u.s===0&&u.hp<u.max-1&&u.hp>0&&u.type!=='worker').find(u=>g.powerAim(0,'healingLight',u.x,u.y).go);if(!own){step();g.events.length=0;}}
  if(!own)throw Error('no actual wounded ally');g.events.length=0;
  const hp=own.hp;if(!g.castPower(0,'healingLight',own.x,own.y)||own.hp<=hp)throw Error('healing failed');
  const e=g.events.find(e=>e.type==='power'&&e.id==='healingLight');v.fx.length=0;v.bits.length=0;for(const e of g.events)v.onEvent(e);v.setZoom(8);v.aim(e.x,e.y,true);window.targetRender(1,.16);
  return {hp:hp,healed:own.hp,shapes:v.fx.map(f=>[f.k,f.sides,f.pattern]),spots:e.spots.length};
 });
 assert(healed.healed>healed.hp&&healed.spots>0);await p.screenshot({path:`${out}/${name}-healing.png`});
 const mage=await p.evaluate(async()=>{
  const g=__strgl.sim,v=__strgl.view,{HEROES,UNITS}=await import('/src/data.js');g.duel.nextChallenge=1e9;
  // Isolated visual-combat staging (same real recruit and damage engine); no fake render event.
  const B=g.place(0,UNITS.archmage.building,0,true),S=g.sides[0];S.losses[HEROES.archmage.class]=HEROES.archmage.losses;B.train='archmage';const h=g.spawn(0,'archmage',B);B.train=null;
  const b=g.standing(1,'barracks')||g.place(1,'barracks',0,true),u=g.spawn(1,'melee',b);if(!h||!u)throw Error('visual actors not spawned');
  const at=g.openNear(95,43);Object.assign(h,{x:at[0]-1.2,y:at[1],px:at[0]-1.2,py:at[1],specialAt:g.time,target:u});Object.assign(u,{x:at[0],y:at[1],px:at[0],py:at[1]});
  g.events.length=0;v.fx.length=0;v.bits.length=0;if(!g.heroSignature(h))throw Error('actual archmage cast refused');const e=g.events.find(e=>e.type==='sig'&&e.cast);for(const e of g.events)v.onEvent(e);v.setZoom(10);v.aim(e.tx,e.ty,true);window.targetRender(1,.18);
  return {shapes:v.fx.map(f=>[f.k,f.sides,f.pattern]),x:e.tx,y:e.ty};
 });
 await p.screenshot({path:`${out}/${name}-archmage.png`});assert.deepEqual(errors,[]);console.log(name,{healed,mage});await ctx.close();
}}finally{await browser.close();server.close()}
