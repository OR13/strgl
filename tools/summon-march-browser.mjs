// Actual touch/mouse cast into a naturally won active match, then accelerated real simulation and real render.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {devices,selectDevices,launchFixtureBrowser,startServer,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer('0');let browser;
try{
  browser=await launchFixtureBrowser(chromium);console.log('browser-build '+browser.version());
  for(const name of selectDevices()){
    const options=devices[name],ctx=await browser.newContext(options),page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.goto(`http://127.0.0.1:${server.address().port}/?seed=7`);
      await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading);
      const press=sel=>pressControl(page,sel,options.hasTouch);
      await press('#watch');await page.waitForFunction(()=>!__strgl.loading&&!__strgl.paused);
      await press('#menu');await page.waitForFunction(()=>__strgl.paused);
      const won=await page.evaluate(()=>{const g=__strgl.sim;for(let i=0;i<180*20&&!g.sides.some(S=>S.duelWins);i++){g.step();g.events.length=0;}return {time:g.time,wins:g.sides.map(S=>S.duelWins),room:g.armyRoom(1)};});
      assert.equal(won.wins[1],1,'actual Evil duel victory');assert.ok(won.room>=2);
      await press('#sides [data-side="1"]');await page.waitForFunction(()=>__strgl.sim.human===1&&!__strgl.paused);
      const at=await page.evaluate(()=>{const g=__strgl.sim,v=__strgl.view,K=g.sides[1].keep,p=g.openNear(g.cx(K)-4,g.cy(K));v.auto=false;v.setZoom(21);v.aim(p[0],p[1],true);return p;});
      await page.waitForTimeout(200);
      const button='[data-power="goblinArchers"]';await page.waitForSelector(button+':enabled');await press(button);
      const target=await page.evaluate(p=>__strgl.view.screen(p[0],0,p[1]),at);
      if(options.hasTouch)await page.touchscreen.tap(...target);else await page.mouse.click(...target);
      await page.waitForFunction(()=>__strgl.sim.units.some(u=>u.summon==='goblin'));
      await press('#menu');await page.waitForFunction(()=>__strgl.paused);
      const actual=await page.evaluate(()=>{
        const g=__strgl.sim,us=g.units.filter(u=>u.summon==='goblin'),original=g.attack.bind(g),records=new Map(us.map(u=>[u.id,{start:[u.x,u.y],far:0,shots:0}])),t=g.time;
        g.attack=(u,target)=>{if(records.has(u.id)){if(target.s!==0||target.type==='worker'||g.apart(u,target)||target.w&&g.duel.truce)throw Error('invalid summon target');records.get(u.id).shots++;}return original(u,target);};
        for(let i=0;i<150*20&&g.winner<0;i++){g.step();g.events.length=0;for(const u of us){const r=records.get(u.id);r.far=Math.max(r.far,Math.hypot(u.x-r.start[0],u.y-r.start[1]));}if([...records.values()].every(r=>r.far>9)&&[...records.values()].some(r=>r.shots))break;}
        g.attack=original;return {n:us.length,records:[...records.values()],alive:us.filter(u=>u.hp>0&&g.units.includes(u)).length,elapsed:g.time-t,room:g.armyRoom(1),camera:us[0]?[us[0].x,us[0].y]:null};
      });
      assert.ok(actual.n>=2&&actual.n<=3);assert.ok(actual.records.every(r=>r.far>9)&&actual.records.some(r=>r.shots>0),JSON.stringify(actual));
      await press('#resume');await page.evaluate(p=>{const v=__strgl.view;v.auto=false;v.setZoom(21);v.aim(p[0],p[1],true);},actual.camera);await page.waitForTimeout(500);
      if(process.env.STRGL_SHOTS)await page.screenshot({path:`${process.env.STRGL_SHOTS}/summon-march-${name}.png`});
      assert.deepEqual(errors,[]);console.log(`ok   ${name}: 1 scenario (actual duel, UI cast, physical advances and combat; ${JSON.stringify(actual)})`);
    }finally{await ctx.close();}
  }
}finally{await browser?.close();server.close();}
