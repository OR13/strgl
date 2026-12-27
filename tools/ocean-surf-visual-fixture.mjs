import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {devices,selectDevices,launchFixtureBrowser,startServer,pressControl} from './browser-support.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),out=process.env.STRGL_SHOTS||'/tmp/strgl-ocean-surf-shots';
mkdirSync(out,{recursive:true});let browser;
try{
 browser=await launchFixtureBrowser(chromium);
 for(const name of selectDevices()){
  const opt=devices[name],ctx=await browser.newContext(opt),page=await ctx.newPage(),errors=[],warnings=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warnings.push(e.text());});
  await page.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:60000});
  await pressControl(page,'#watch',!!opt.hasTouch);await pressControl(page,'#menu',!!opt.hasTouch);await page.waitForFunction(()=>!__strgl.loading&&__strgl.paused);
  const coords=await page.evaluate(async()=>{
   document.querySelector('#title').style.visibility='hidden';const v=__strgl.view,g=__strgl.sim,T=g.map.terrain,{W}=await import('./src/map.js'),{coastWaterline}=await import('./src/view.js');
   g.time=70;v.auto=false;
   return [{label:'good-close',x:35,zoom:11,off:-.1},{label:'good-overview',x:58,zoom:23,off:2},{label:'evil-close',x:W-65,zoom:11,off:-.1},{label:'evil-harbor',x:W-39,zoom:21,off:2},{label:'cape',x:8,zoom:15,off:2}].map(c=>({...c,z:coastWaterline(T,c.x).z+c.off}));
  });
  for(const c of coords){
   if(process.env.STRGL_COAST_ONLY&&!c.label.startsWith(process.env.STRGL_COAST_ONLY))continue;
   const phases=c.label.endsWith('close')?(name==='desktop'?[0,1.2,2.4]:[0,1.2]):[1.2];
   for(const phase of phases){
    await page.evaluate(({x,z,phase,zoom})=>{const v=__strgl.view,g=__strgl.sim;g.time=70+phase;v.setZoom(zoom);v.aim(x,z,true);v.weather.wavePhase=3.2+phase;v.render(0,0);},{...c,zoom:name==='android'?c.zoom*1.36:c.zoom,phase});
    await page.waitForTimeout(80);await page.screenshot({path:out+'/'+name+'-'+c.label+'-'+phase+'.png'});
   }
  }
  assert.deepEqual(errors,[]);assert(!warnings.some(w=>w.includes('batch full')));console.log(name,coords,errors,warnings.length);await ctx.close();
 }
}finally{await browser?.close();server.close();}
