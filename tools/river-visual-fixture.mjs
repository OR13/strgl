import { launchFixtureBrowser,startServer,devices,selectDevices,pressControl } from './browser-support.mjs';
import {createRequire} from 'node:module';import {mkdirSync} from 'node:fs';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-river-shots';
mkdirSync(out,{recursive:true});
try{
  for(const name of selectDevices()){
    const c=await browser.newContext(devices[name]),p=await c.newPage(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
    await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim,{timeout:30000});
    await pressControl(p,'#watch',false);
    const data=await p.evaluate(async()=>{
      const {BRIDGES,bridgeOpen,ISLE,W,H}=await import('/src/map.js'),g=__strgl.sim,v=__strgl.view;v.auto=false;g.waveAt=1e9;
      for(const S of g.sides)S.think=1e9;
      const [x,y]=BRIDGES.find((_,k)=>!bridgeOpen(k));
      const mouth=v.waterU.mouth.value;
      return {x,y,mouth:[mouth.x,mouth.y],island:[ISLE.x,ISLE.y],ruin:g.map.ruin.reduce((n,x)=>n+(x===1),0)};
    });
    assert(data.ruin>0);
    for(const [label,x,z,zoom] of [['ruined-bridge',data.x,data.y,19],['estuary',...data.mouth,30],['frontier',...data.island,36]]){
      await p.evaluate(({x,z,zoom})=>{const v=__strgl.view;v.setZoom(zoom);v.aim(x,z,true)},{x,z,zoom});
      await p.waitForTimeout(700);
      await p.screenshot({path:out+'/'+name+'-'+label+'.png'});
    }
    const f=await p.evaluate(()=>__strgl.view.waterU.flow.value);await p.waitForTimeout(500);
    assert(await p.evaluate(()=>__strgl.view.waterU.flow.value)>f,'world water clock moves');
    assert.deepEqual(errors,[]);console.log(name,data,'zero browser errors');
    await c.close();
  }
}finally{await browser.close();server.close()}
