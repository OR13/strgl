// Actual paid wizard training and ordinary full game-loop mage combat.
// Only scenario setup places infantry/casters on a legal dry route; every
// spell, hit, and expiry comes from Sim.step(), never a fake render event.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {devices,selectDevices,launchFixtureBrowser,startServer,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer('0'), out=process.env.STRGL_SHOTS;
if(out)mkdirSync(out,{recursive:true});
let browser;
try{
  browser=await launchFixtureBrowser(chromium);console.log('browser-build '+browser.version());
  for(const name of selectDevices()){
    const opts=devices[name],ctx=await browser.newContext(opts),page=await ctx.newPage(),errors=[],warnings=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warnings.push(e.text());});
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=5');
      await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:60000});
      await pressControl(page,'#watch',opts.hasTouch);await page.waitForFunction(()=>!__strgl.paused);
      await pressControl(page,'#menu',opts.hasTouch);await page.waitForFunction(()=>__strgl.paused);
      const setup=await page.evaluate(async()=>{
        const {Sim}=await import('./src/sim.js'),{UNITS,RESOURCES}=await import('./src/data.js'),{W,H,MID}=await import('./src/map.js');
        const v=__strgl.view,g=new Sim({seed:5,startingHeroes:false,watchDevelopment:false,wildlife:false}),dt=.05;
        g.waveAt=1e9;g.social.quiet=true;
        for(const S of g.sides){
          S.think=1e9;Object.assign(S,{gold:1000,wood:1000,grain:1000,gems:1000,stone:1000});
          for(const t of ['academy','barracks','farm'])if(!g.standing(S.s,t)&&!g.place(S.s,t,0,true))throw Error('missing legal '+t);
          S.tech.add('m2');
        }
        const wizards=[],costs=[];
        for(const s of [0,1]){
          const S=g.sides[s],hall=g.finished(s,'academy'),before=RESOURCES.map(k=>S[k]),cost=g.unitCost(s,'wizard');
          if(!g.recruit(s,hall,'wizard'))throw Error('paid wizard training refused');
          const paid=before.map((n,i)=>n-S[RESOURCES[i]]);
          if(JSON.stringify(paid)!==JSON.stringify(RESOURCES.map(k=>cost[k]||0)))throw Error('wrong paid wizard cost');
          costs.push(paid);const ids=new Set(g.units.map(u=>u.id));
          for(let i=0;i<UNITS.wizard.time/dt+2&&hall.train;i++){g.time+=dt;g.stepBuilding(hall,dt);}
          const u=g.units.find(u=>!ids.has(u.id)&&u.s===s&&u.type==='wizard');
          if(!u||u.summon)throw Error('missing paid wizard');wizards.push(u);
        }
        let a,b;
        outer:for(let y=18;y<H-18;y++)for(let x=15;x<MID-20;x++)if([0,1,2,3,4,5].every(i=>g.open(x+i,y)&&g.regionAt(x+i+.5,y+.5)===g.mainRegion)&&!g.nearIsle(x+3,y+.5)){a=[x+.5,y+.5];b=[x+4.5,y+.5];break outer;}
        if(!a)throw Error('no real open battlefield corridor');
        for(const s of [0,1]){
          const p=s?b:a,u=wizards[s];Object.assign(u,{x:p[0],y:p[1],px:p[0],py:p[1],state:'march',lane:1,step:0,target:null,look:0});
          for(let j=0;j<2;j++){
            const ally=g.spawn(s,'melee',g.finished(s,'barracks')),x=p[0]+(s?-.5:.5),y=p[1]+(j?-.18:.18);
            Object.assign(ally,{x,y,px:x,py:y,state:'march',lane:1,step:0,target:null,look:0});
          }
        }
        document.querySelector('#title').style.visibility='hidden';
        // Reuse the running game's real production View, renderer and
        // terrain support with the exact headless battle fixture's Sim.
        v.load(g);v.auto=false;v.setZoom(9);v.aim((a[0]+b[0])/2,a[1],true);v.render(1,0);
        g.events.length=0;
        window.mageArtFixture={g,v,records:[],seen:[],ticks:0};
        return {costs,route:[a,b],wizards:wizards.map(u=>u.id)};
      });
      assert(setup.costs.every(w=>w.some(n=>n>0)));assert.equal(setup.wizards.length,2);
      const captures=new Set();
      for(let i=0;i<12&&captures.size<8;i++){
        const batch=await page.evaluate(()=>{
          const F=window.mageArtFixture,{g,v}=F;let requests=[];
          for(;F.ticks<400&&!requests.length;F.ticks++){
            g.step();
            // Advance already emitted particles through the production
            // particle clock while skipping intermediate GPU draws. The
            // actual capture render runs at each selected event.
            const sink={at(){return this;},put(){return this;}};
            v.drawBits(sink,.05,{windX:0,windZ:0});
            for(const e of g.events){
              // Production event path, actual events only. The mage FX
              // particle count is measured at each real emission.
              if(!['mageSummon','mageHit','mageExpire'].includes(e.type))continue;
              const before=v.bits.length;v.onEvent(e);
              const a=g.units.find(u=>u.id===e.id),key=e.s+'-'+e.type;
              const count=v.bits.length-before,spot=e.type==='mageHit'?[e.tx,e.ty]:[e.x,e.y];
              const first=v.bits.slice(before).filter(o=>Math.hypot(o.x-spot[0],o.z-spot[1])<.22).length;
              if(count<6||count>9||first<6)throw Error('actual event FX not visible at true event coordinates');
              F.records.push({type:e.type,s:e.s,id:e.id,kind:e.kind,reason:e.reason,hitsLeft:e.hitsLeft,spot,count,time:g.time,exists:!!a,body:a?.type});
              if(!F.seen.includes(key)){F.seen.push(key);requests.push({key,...F.records.at(-1)});}
            }
            g.events.length=0;
            // A real moving body, before its first landed strike. This is
            // a visual checkpoint only, not a synthetic event or hit.
            for(const a of g.units)if(a.summon==='mage'&&a.hp>0&&a.hitsLeft===3&&a.moving){
              const start=F.records.find(e=>e.type==='mageSummon'&&e.id===a.id),key=a.s+'-movement';
              if(start&&!F.seen.includes(key)&&Math.hypot(a.x-start.spot[0],a.y-start.spot[1])>.20){
                F.seen.push(key);requests.push({key,type:'movement',s:a.s,id:a.id,kind:a.type,spot:[a.x,a.y]});
              }
            }
          }
          return {requests,done:F.ticks>=400};
        });
        for(const e of batch.requests){
          const proof=await page.evaluate(e=>{
            const {g,v}=window.mageArtFixture,body=g.units.find(u=>u.id===e.id);
            const x=body&&e.type!=='mageExpire'?(body.x+e.spot[0])/2:e.spot[0],z=body&&e.type!=='mageExpire'?(body.y+e.spot[1])/2:e.spot[1];
            v.aim(x,z,true);v.render(1,.05);
            const px=v.screen(x,0,z),rect=document.querySelector('#view').getBoundingClientRect();
            return {px,fit:px[0]>=rect.left&&px[0]<=rect.right&&px[1]>=rect.top&&px[1]<=rect.bottom,exists:!!body,actual:body?.type||null};
          },e);
          assert(proof.fit,'real spell subject in camera');
          if(e.type!=='mageExpire')assert.equal(proof.actual,e.kind,'actual model supported by living unit');
          else assert.equal(proof.exists,false,'expired creature absent');
          if(out)await page.screenshot({path:out+'/'+name+'-'+e.kind+'-'+e.type+'.png'});
          captures.add(e.key);
        }
        if(batch.done)break;
      }
      const records=await page.evaluate(()=>window.mageArtFixture.records);
      assert.equal(captures.size,8,'both actual creatures captured at summon/movement/hit/expiry');
      for(const s of [0,1]){
        const kind=s?'slime':'firebird',events=records.filter(e=>e.s===s);
        assert(events.every(e=>e.kind===kind));
        assert.equal(events.filter(e=>e.type==='mageSummon').length,1);
        assert.deepEqual(events.filter(e=>e.type==='mageHit').map(e=>e.hitsLeft),[2,1,0]);
        const expiry=events.filter(e=>e.type==='mageExpire');assert.equal(expiry.length,1);assert.equal(expiry[0].reason,'spent');
      }
      assert.deepEqual(errors,[]);assert(!warnings.some(w=>/batch.*full|overflow/i.test(w)));
      console.log('       - both paid casters, 3 actual strikes each, spent expiry, 8 actual model/FX captures');
      console.log('ok   '+name+': 1 scenario (both paid casters, 3 actual strikes each, spent expiry, 8 actual model/FX captures)');
    }finally{await ctx.close();}
  }
}finally{await browser?.close();server.close();}
