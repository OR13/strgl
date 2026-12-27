import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {launchFixtureBrowser,startServer,devices,selectDevices,pressControl} from './browser-support.mjs';
import {W,H,TREE,riverX,bankHalf,shoreDist} from '../src/map.js';
import {forestWillowAt,forest} from '../src/view.js';
import {Sim} from '../src/sim.js';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-willow-style-shots';
mkdirSync(out,{recursive:true});
const sim=new Sim({seed:7,wildlife:false}),m=sim.map,a=new Float32Array(W*H*4),p0={at(){return p0;},put(){return p0;},box(){return p0;}};forest(p0,m,sim.stumps,a,sim.block);
const sites=[];
for(let i=0;i<W*H;i++)if(m.cells[i]===TREE&&forestWillowAt(m,i%W,i/W|0,a[4*i+2],a[4*i+3],a[4*i],a[4*i+1]))sites.push({x:a[4*i],z:a[4*i+1]});
const picks=(fn,r)=>sites.filter(fn).map(t=>({...t,score:sites.filter(q=>Math.hypot(q.x-t.x,q.z-t.z)<r).length})).sort((a,b)=>b.score-a.score);
const near=picks(t=>shoreDist(t.x,t.z)<8&&t.z>19&&t.z<45,3.3)[0],wood=picks(t=>shoreDist(t.x,t.z)>12&&t.z<62,4.5)[0],coast=picks(t=>m.terrain.shoreY(t.x)-t.z<8,4.0)[0];
assert.ok(near&&wood&&coast);
const camera=[{...near,label:'river-close',zoom:8},{...wood,label:'woods-normal',zoom:15},{...wood,label:'woods-close',zoom:8},{...coast,label:'coast-close',zoom:10}];
console.log('fixed cameras',camera.map(({x,z,label,zoom})=>({x,z,label,zoom})));
try{
 for(const name of selectDevices()){
  const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,{timeout:30000});await pressControl(p,'#watch',!!devices[name].hasTouch);
  await p.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.2,null,{timeout:30000});
  await p.evaluate(()=>{const g=__strgl.sim,v=__strgl.view;v.auto=false;g.step=()=>{};});
  for(const c of camera){await p.evaluate(t=>{const v=__strgl.view;v.setZoom(t.zoom);v.aim(t.x,t.z,true);},{...c,zoom:name==='android'?c.zoom*1.35:c.zoom});await p.waitForTimeout(400);await p.screenshot({path:`${out}/${name}-${c.label}.png`});}
  console.log(name,'no errors/overflow');assert.deepEqual(errors,[]);assert.ok(!warnings.some(w=>w.includes('batch full')));await ctx.close();
 }
}finally{await browser.close();server.close();}
