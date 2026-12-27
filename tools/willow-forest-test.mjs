import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {forest,forestWillowAt,groundY} from '../src/view.js';
import {drawSapling,drawTree,treePerch,canBeForestWillow} from '../src/models.js';
import {W,H,MID,TREE,OPEN,idx,shoreDist} from '../src/map.js';
import {JOBS} from '../src/data.js';
const J=JOBS.forestry;
let total=[0,0,0],willows=[0,0,0],testedCut=false;
const noop={at(){return noop;},put(){return noop;},box(){return noop;}};
const trace=()=>{const events=[],p={at(...args){events.push(['at',...args]);return p;},put(...args){events.push(['put',...args]);return p;},box(...args){events.push(['box',...args]);return p;}};return {p,events};};
const around=(g,c)=>[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dz])=>[c%W+dx,(c/W|0)+dz]).find(([x,z])=>g.open(x,z));
for(const seed of [1,7,12,19,23,47,73,99]){
 const g=new Sim({seed,startingHeroes:false,wildlife:false}),pos=new Float32Array(W*H*4),cells=Buffer.from(g.map.cells),before=[...g.wood],tops=forest(noop,g.map,g.stumps,pos,g.block),chosen=[];
 assert.deepEqual(Buffer.from(g.map.cells),cells);assert.deepEqual([...g.wood],before);
 for(let i=0;i<W*H;i++){
  const x=i%W,z=i/W|0,j=i*4,k=pos[j+2],ry=pos[j+3],w=forestWillowAt(g.map,x,z,k,ry,pos[j],pos[j+1]);
  if(x<=MID||g.map.island[i])assert.equal(w,false,'no Good or mixed island conversion');
  if(g.map.cells[i]!==TREE||x<=MID||g.map.island[i])continue;
  const T=g.map.terrain,zone=shoreDist(x+.5,z+.5)<12?0:T.shoreY(x+.5)-z-.5<12?1:2;
  total[zone]++;if(!w)continue;willows[zone]++;chosen.push(i);
  assert.ok(canBeForestWillow(k,1),'no red-cap form or dead snag replaced');
  assert.ok(tops.has(i),'real tree has a perch');
  const [dx,y,dz]=treePerch(k,1,ry,true),t=tops.get(i);
  assert.ok(Math.abs(t[0]-pos[j]-dx)<1e-5&&Math.abs(t[2]-pos[j+1]-dz)<1e-5&&Math.abs(t[1]-groundY(T,pos[j],pos[j+1])-y)<.01,'perch is actual willow crown '+JSON.stringify({seed,i,x,z,dx,y,dz,t,pos:Array.from(pos.slice(j,j+4)),h:groundY(T,pos[j],pos[j+1]),delta:[t[0]-pos[j]-dx,t[1]-groundY(T,pos[j],pos[j+1])-y,t[2]-pos[j+1]-dz]}));
  const a=trace(),b=trace();drawTree(a.p,pos[j],pos[j+1],ry,k,1,0,true);drawSapling(b.p,pos[j],pos[j+1],ry,k,1,1,0,true);
  assert.deepEqual(a.events,b.events,'mature sapling is identical to regrown willow');assert.ok(a.events.filter(e=>e[1]==='blob').length<=4,'no unlimited blob growth');
 }
 console.log('seed',seed,'willows',chosen.length);
 if(seed===7){
  g.waveAt=1e9;g.social.quiet=true;for(const S of g.sides){S.think=1e9;S.gold=S.wood=S.grain=1000;S.gems=30;}
  const s=1,S=g.sides[s],u=g.units.find(u=>u.type==='worker'&&u.s===s),planter=g.units.find(a=>a.type==='worker'&&a.s===s&&a!==u);
  S.tech.add('t1');const mill=g.place(s,'mill',0,true);assert.ok(mill&&g.buyAt(s,mill,'t8'));const b=g.build(s,'forestry');assert.ok(b);
  Object.assign(u,{state:'build',site:b,kind:'wood'});for(let n=0;n<2000&&!b.done;n++){g.time+=.05;g.stepWorker(u,.05);}assert.ok(b.done);
  let cell=null;for(const c of chosen.filter(c=>around(g,c)).sort((a,k)=>Math.hypot(a%W-b.x,(a/W|0)-b.y)-Math.hypot(k%W-b.x,(k/W|0)-b.y))){
   const wood=g.wood.get(c);g.map.cells[c]=OPEN;g.wood.delete(c);g.stumps.set(c,{s,at:g.time});g.changed();
   const ok=g.forestPick(s,b)===c;g.stumps.delete(c);g.wood.set(c,wood);g.map.cells[c]=TREE;g.changed();if(ok){cell=c;break;}
  }
  assert.ok(cell!=null,'one real reachable willow can be replanted by nursery');
  const p=around(g,cell),j=cell*4,k=pos[j+2],ry=pos[j+3],initial=tops.get(cell);
  g.wood.set(cell,1);Object.assign(u,{x:p[0]+.5,y:p[1]+.5,state:'gather',site:null,tree:cell,kind:'wood',timer:0,carry:0});
  for(let n=0;n<150&&g.wood.has(cell);n++)g.stepWorker(u,.05);
  assert.equal(g.map.cells[cell],OPEN);assert.ok(!g.wood.has(cell)&&g.stumps.get(cell).s===s&&u.carry===1,'actual worker harvest');
  const stump=forest(noop,g.map,g.stumps,pos,g.block);assert.ok(!stump.has(cell));assert.ok(forestWillowAt(g.map,cell%W,cell/W|0,k,ry,pos[j],pos[j+1]),'chopping does not reroll willow');
  Object.assign(planter,{state:'job',job:b,cargo:null,kind:'wood'});const cash=[S.gold,S.wood];
  for(let n=0;n<2000&&!g.saplings.has(cell);n++){g.time+=.05;g.stepJob(planter,.05);g.stepForest(.05);}
  assert.ok(g.saplings.has(cell));assert.deepEqual([S.gold,S.wood],[cash[0]-J.gold,cash[1]-J.wood]);
  const door=g.door(b);for(const a of g.units)if(a===planter||idx(a.x|0,a.y|0)===cell){a.x=door.x;a.y=door.y;}
  g.stepForest(J.grow+1);assert.equal(g.map.cells[cell],TREE);assert.equal(g.wood.get(cell),J.timber);assert.ok(!g.stumps.has(cell));
  const regrown=forest(noop,g.map,g.stumps,pos,g.block);assert.deepEqual(regrown.get(cell),initial,'real paid regrowth returns same willow perch');
  testedCut=true;
 }
}
assert.ok(testedCut);
for(let zone=0;zone<3;zone++){const fraction=willows[zone]/total[zone];assert.ok(fraction>(zone===2?.01:.05)&&fraction<(zone===2?.08:.25),'occasional mixed willow, majority other species');console.log(['river','coast','inland'][zone],willows[zone],total[zone],(fraction*100).toFixed(1)+'%');}
