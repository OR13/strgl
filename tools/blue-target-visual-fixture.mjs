import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-blue-target';mkdirSync(out,{recursive:true});const side=process.env.STRGL_TARGET_SIDE==='evil'?1:0;
try{for(const name of selectDevices()){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed='+(side?7:2));await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);await pressControl(p,'#watch',!!devices[name].hasTouch);
 const healed=await p.evaluate(async side=>{
  const g=__strgl.sim,v=__strgl.view,step=g.step.bind(g);g.step=()=>{};v.auto=false;
  window.targetRender=v.render.bind(v);v.render=()=>{};
  for(let i=0;i<180*20&&!g.sides[side].duelWins;i++){step();g.events.length=0;}
  if(!g.sides[side].duelWins)throw Error('no legitimate faction duel victory');g.human=side;
  const id=side?'raiseDead':'healingLight';let own;for(let i=0;i<180*20&&!own;i++){own=g.units.filter(u=>u.s===0&&(side||u.hp<u.max-1)&&u.hp>0&&u.type!=='worker').find(u=>g.powerAim(side,id,u.x,u.y).go);if(!own){step();g.events.length=0;}}
  if(!own)throw Error('no actual wounded ally');g.events.length=0;
  const hp=own.hp;if(!g.castPower(side,id,own.x,own.y)||(!side&&own.hp<=hp)||(side&&!(own.doom>g.time)))throw Error('actual power failed');
  const e=g.events.find(e=>e.type==='power'&&e.id===id);v.fx.length=0;v.bits.length=0;for(const e of g.events)v.onEvent(e);v.setZoom(8);v.aim(e.x,e.y,true);window.targetRender(1,.16);
  return {hp:hp,healed:own.hp,doomed:own.doom>g.time,shapes:v.fx.map(f=>[f.k,f.sides,f.pattern]),spots:e.spots.length};
 },side);
 assert((side?healed.doomed:healed.healed>healed.hp)&&healed.spots>0);await p.screenshot({path:`${out}/${name}-${side?'raise':'healing'}.png`});
 const mage=await p.evaluate(async side=>{
  const g=__strgl.sim,v=__strgl.view,{HEROES,UNITS}=await import('/src/data.js');g.duel.nextChallenge=1e9;
  // Isolated visual-combat staging (same real recruit and damage engine); no fake render event.
  const B=g.standing(side,UNITS.archmage.building)||g.place(side,UNITS.archmage.building,0,true),S=g.sides[side];S.losses[HEROES.archmage.class]=HEROES.archmage.losses;B.train='archmage';const h=g.spawn(side,'archmage',B);B.train=null;
  const b=g.standing(1-side,'barracks')||g.place(1-side,'barracks',0,true),u=g.spawn(1-side,'melee',b);if(!h||!u)throw Error('visual actors not spawned');
  const at=g.openNear(side?110:95,43);Object.assign(h,{x:at[0]-1.2,y:at[1],px:at[0]-1.2,py:at[1],specialAt:g.time,target:u});Object.assign(u,{x:at[0],y:at[1],px:at[0],py:at[1]});
  g.events.length=0;v.fx.length=0;v.bits.length=0;if(!g.heroSignature(h))throw Error('actual archmage cast refused');const e=g.events.find(e=>e.type==='sig'&&e.cast);for(const e of g.events)v.onEvent(e);v.setZoom(10);v.aim(e.tx,e.ty,true);window.targetRender(1,.18);
  return {shapes:v.fx.map(f=>[f.k,f.sides,f.pattern]),x:e.tx,y:e.ty};
 },side);
 await p.screenshot({path:`${out}/${name}-${side?'doomcaller':'archmage'}.png`});assert.deepEqual(errors,[]);console.log(name,{healed,mage});await ctx.close();
}}finally{await browser.close();server.close()}
