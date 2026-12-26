// Exact visual parity against a second checkout of the pre-optimization renderer.
// Run both same-revision simulations with --out, then compare using --against.
// Active Float32 bytes (not rounded numerical samples), count, order, tree perches,
// and per-cell tree positions are checked, including actual timber changes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {Sim} from '../src/sim.js';
import {View,FIXED_CAP} from '../src/view.js';
import {makeBatches,Pen} from '../src/models.js';
import * as THREE from '../vendor/three.module.js';
import {W,H,MID,TREE,OPEN,idx,rng,shoreDist} from '../src/map.js';
import {JOBS} from '../src/data.js';
const result=[],times=[],seeds=[1,7,19,47,73,99],J=JOBS.forestry;
const hash=a=>createHash('sha256').update(a).digest('hex');
const bytes=(a,n=a.length)=>Buffer.from(a.buffer,a.byteOffset,n*a.BYTES_PER_ELEMENT);
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
function coastal(g){
 const T=g.map.terrain,seed=g.map.seed,r=rng(seed+41761),layout=new Set(g.layout.palms.map(p=>p.cell)),a=[];
 for(let z=H-24;z<H-3;z++)for(let x=12;x<MID-9;x++){
   const i=idx(x,z),roll=r();if(g.map.cells[i]!==TREE||layout.has(i))continue;
   const cx=x+.5,cz=z+.5,d=T.shoreY(cx)-cz-T.beachW(cx),patch=.75+1.7*Math.sin(cx*.23+seed*.071)+.65*Math.sin(cx*.48+seed*.031);
   if(d<-1||d>8.2||T.rockCapeStrength(cx,cz)>.11||T.mountain(cx,cz)>.25||shoreDist(cx,cz)<2)continue;
   if(roll<(1-smooth(2.5+patch,7+patch,d))*.94)a.push({i,score:d+.7*roll});
 }
 return a.sort((a,b)=>a.score-b.score).map(t=>t.i);
}
function make(seed){
 const g=new Sim({seed,startingHeroes:false,wildlife:false}),fixed=makeBatches(new THREE.Scene(),FIXED_CAP),v=Object.assign(Object.create(View.prototype),{sim:g,fixed,fpen:new Pen(fixed)});
 g.waveAt=1e9;g.social.quiet=true;for(const S of g.sides){S.think=1e9;S.gold=S.wood=S.grain=1000;S.gems=30;}
 return {g,v};
}
function snap(v,stage){
 const t=performance.now();v.plant();times.push({seed:v.sim.map.seed,stage,ms:+(performance.now()-t).toFixed(2)});
 const batches=Object.fromEntries(Object.entries(v.fixed).map(([k,b])=>[k,{n:b.m.count,mat:hash(bytes(b.m.instanceMatrix.array,b.m.count*16)),color:hash(bytes(b.m.instanceColor.array,b.m.count*3))}]));
 for(const b of Object.values(v.fixed))assert.ok(Number.isInteger(b.m.count)&&b.m.count>=0&&b.m.count<b.max,'no dropped instances in parity fixtures');
 assert.ok(batches.box.n>0&&v.tops.size>0,'scene actually contains visible forest geometry');
 const h=hash(JSON.stringify([...v.tops]));result.push({seed:v.sim.map.seed,stage,batches,tops:h,positions:hash(bytes(v.treePos)),embers:hash(JSON.stringify([v.islandEmbers,v.ruinSmoke]))});
}
function around(g,c){return [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>[c%W+dx,(c/W|0)+dy]).find(([x,y])=>g.open(x,y));}
function cut(g,c,s){
 const p=around(g,c);assert.ok(p);const u=g.units.find(u=>u.type==='worker'&&u.s===s);
 g.wood.set(c,1);Object.assign(u,{x:p[0]+.5,y:p[1]+.5,state:'gather',site:null,tree:c,kind:'wood',timer:0,carry:0});
 for(let n=0;n<150&&g.wood.has(c);n++)g.stepWorker(u,.05);
 assert.equal(g.map.cells[c],OPEN);assert.ok(!g.wood.has(c)&&g.stumps.get(c).s===s&&u.carry===1);return u;
}
for(const seed of seeds){
 const {g,v}=make(seed);
 snap(v,'initial');snap(v,'warm');
 const before=coastal(g);assert.ok(before.length>112);
 // Cut a real candidate from the chosen first 112; candidate 113 must join the visible set.
 const c=before.slice(0,112).find(c=>around(g,c));assert.ok(c!=null);cut(g,c,0);
 const after=coastal(g);assert.ok(!after.includes(c)&&after.slice(0,112).includes(before[112]));snap(v,'coastal-replacement');
 // Stump hidden by an occupied footprint is a supported render state; not a new gameplay rule.
 g.block[c]=424242;snap(v,'blocked-stump');g.block[c]=0;
 // A real planned town purchase changes active civic state; snapshot uses actual placement.
 g.sides[0].tech.add('t1');const m=g.place(0,'mill',0,true);assert.ok(m);snap(v,'civic-mill');
 // Use existing paid forestry placement and worker planting rule on two real valleys.
 if(seed===7||seed===19){
   const s=seed===7?1:0,S=g.sides[s];S.tech.add('t1');const mill=s?g.place(s,'mill',0,true):m;assert.ok(mill);
   if(s===0)assert.ok(g.buyAt(s,mill,'t5'));assert.ok(g.buyAt(s,mill,'t8'));const b=g.build(s,'forestry');assert.ok(b);
   const worker=g.units.find(a=>a.type==='worker'&&a.s===s);Object.assign(worker,{state:'build',site:b,kind:'wood'});
   for(let n=0;n<2000&&!b.done;n++){g.time+=.05;g.stepWorker(worker,.05);}assert.ok(b.done);
   let cell=null;const candidates=[...g.wood.keys()].filter(c=>(c%W<MID)===(s===0)&&around(g,c)).sort((a,k)=>Math.hypot(a%W-b.x,(a/W|0)-b.y)-Math.hypot(k%W-b.x,(k/W|0)-b.y));
   for(const c of candidates.slice(0,150)){
     const wood=g.wood.get(c);g.map.cells[c]=OPEN;g.wood.delete(c);g.stumps.set(c,{s,at:g.time});g.changed();
     const ok=g.forestPick(s,b)===c;g.stumps.delete(c);g.wood.set(c,wood);g.map.cells[c]=TREE;g.changed();if(ok){cell=c;break;}
   }
   assert.ok(cell!=null);const feller=cut(g,cell,s),planter=g.units.find(a=>a.type==='worker'&&a.s===s&&a!==feller);
   Object.assign(planter,{state:'job',job:b,cargo:null,kind:'wood'});snap(v,'actual-stump');
   const cash=[S.gold,S.wood];
   for(let n=0;n<2000&&!g.saplings.has(cell);n++){g.time+=.05;g.stepJob(planter,.05);g.stepForest(.05);}
   assert.ok(g.saplings.has(cell));assert.deepEqual([S.gold,S.wood],[cash[0]-J.gold,cash[1]-J.wood]);snap(v,'paid-sapling');
   const door=g.door(b);for(const a of g.units)if(a===planter||idx(a.x|0,a.y|0)===cell){a.x=door.x;a.y=door.y;}
   g.stepForest(J.grow+1);assert.equal(g.map.cells[cell],TREE);assert.equal(g.wood.get(cell),J.timber);assert.ok(!g.stumps.has(cell));snap(v,'real-regrowth');
 }
}
const val=process.argv.slice(2),opt=k=>val[val.indexOf(k)+1];
if(val.includes('--against'))assert.deepEqual(result,JSON.parse(readFileSync(opt('--against'),'utf8')).result,'exact raw matrix/color/order/tree/perch parity');
if(val.includes('--out'))writeFileSync(opt('--out'),JSON.stringify({result,times},null,2)+'\n');
console.log(JSON.stringify({seeds,sequences:result.length,warmPlantMs:times.filter(t=>t.stage==='warm').map(t=>t.ms)}));
