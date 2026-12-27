import {launchFixtureBrowser,startServer,devices,pressControl} from './browser-support.mjs';
import {createRequire} from 'node:module';import{mkdirSync}from'node:fs';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer('0'),browser=await launchFixtureBrowser(chromium),out=process.env.STRGL_SHOTS||'/tmp/strgl-forestry-final';mkdirSync(out,{recursive:true});
try{for(const name of ['desktop','android']){
 const ctx=await browser.newContext(devices[name]),p=await ctx.newPage(),errors=[],warnings=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warnings.push(e.text())});
 await p.goto('http://127.0.0.1:'+server.address().port+'/?seed=7');await p.waitForFunction(()=>globalThis.__strgl?.sim,{timeout:45000});await pressControl(p,'#watch',false);
 const data=await p.evaluate(async()=>{
  const g=__strgl.sim,v=__strgl.view,{W,OPEN,TREE,idx}=await import('/src/map.js?v=0.2.24');
  g.waveAt=1e9;g.social.quiet=true;g.civ.adults=false;v.auto=false;
  for(const S of g.sides){S.think=1e9;for(const k of ['gold','wood','grain','gems','stone'])S[k]=1000;
   S.tech.add('t1');const mill=g.place(S.s,'mill',0,true);if(S.s===0&&!g.buyAt(S.s,mill,'t5'))throw Error('orchard research locked');if(!g.buyAt(S.s,mill,'t8'))throw Error('research locked');
   const b=g.build(S.s,'forestry'),w=g.units.find(u=>u.s===S.s&&u.type==='worker');Object.assign(w,{state:'build',site:b,kind:'wood'});
   for(let i=0;i<2400&&!b.done;i++){g.time+=.05;g.stepWorker(w,.05);}if(!b.done)throw Error('forestry not built');
   const trees=[...g.wood.keys()].filter(c=>(c%W<W/2)===(S.s===0)).sort((a,k)=>Math.hypot(a%W-b.x,(a/W|0)-b.y)-Math.hypot(k%W-b.x,(k/W|0)-b.y));
   let cell=null;
   for(const c of trees.slice(0,150)){g.map.cells[c]=OPEN;g.wood.delete(c);g.stumps.set(c,{s:S.s,at:g.time});g.changed();const ok=g.forestPick(S.s,b)===c;g.stumps.delete(c);g.wood.set(c,70);g.map.cells[c]=TREE;g.changed();if(ok){cell=c;break;}}
   if(cell===null)throw Error('no safe woodland');
   let spot=null;for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const x=cell%W+dx,y=(cell/W|0)+dy;if(g.open(x,y)){spot=[x+.5,y+.5];break;}}
   g.wood.set(cell,1);Object.assign(w,{x:spot[0],y:spot[1],state:'gather',site:null,tree:cell,kind:'wood',timer:0,carry:0});
   for(let i=0;i<150&&g.wood.has(cell);i++)g.stepWorker(w,.05);if(!g.stumps.has(cell))throw Error('no stump');
   const planter=g.units.find(u=>u.s===S.s&&u.type==='worker'&&u!==w);Object.assign(planter,{state:'job',job:b,cargo:null,kind:'wood'});
   for(let i=0;i<2000&&!g.saplings.has(cell);i++){g.time+=.05;g.stepJob(planter,.05);g.stepForest(.05);}if(!g.saplings.has(cell))throw Error('not planted');
   g.saplings.get(cell).age=25;
  }
  return {stumps:g.stumps.size,saplings:g.saplings.size,plots:g.sides.map(S=>{const b=g.finished(S.s,'forestry');return [b.x+b.w*.5,b.y+b.h*.5]})};
 });
 for(let s=0;s<2;s++){await p.evaluate(([x,y])=>{const v=__strgl.view;v.setZoom(15);v.aim(x,y,true)},data.plots[s]);await p.waitForTimeout(500);await p.screenshot({path:out+'/'+name+'-forestry'+s+'.png'});}
 assert.equal(data.stumps,2);assert.equal(data.saplings,2);assert.deepEqual(errors,[]);assert.ok(!warnings.some(x=>x.includes('batch full')));console.log(name,data,'no browser errors');await ctx.close();
}}finally{await browser.close();server.close()}
