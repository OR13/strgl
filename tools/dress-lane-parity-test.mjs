// Reuse of precomputed cell-center lane values must be invisible. Forcing the
// analytic fallback is the independent exact renderer path in this same file.
// Compare active Float32 matrix/color bytes and order, not rounded screenshots.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from '../vendor/three.module.js';
import {Sim} from '../src/sim.js';
import {dress} from '../src/dress.js';
import {FIXED_CAP} from '../src/view.js';
import {makeBatches,Pen} from '../src/models.js';
import {groundY} from '../src/ground.js';
import {W,H,TREE,OPEN,distToLane} from '../src/map.js';
const hash=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex');
let equality=0,fallback=0,scenes=0;
for(const seed of [1,7,19,47,73,99]){
 const g=new Sim({seed,startingHeroes:false,wildlife:false}),fixed=makeBatches(new THREE.Scene(),FIXED_CAP),p=new Pen(fixed),T=g.map.terrain;
 const lane=g.map.lane;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const i=x+y*W,d=lane[i],exact=distToLane(x+.5,y+.5),close=[1.95,3,3.2].some(t=>Math.abs(d-t)<=1e-5),used=close?exact:d;
   if(close)fallback++;
   for(const t of [1.95,3,3.2]){if(exact===t)equality++;assert.equal(used<t,exact<t);assert.equal(used>=t,exact>=t);}
 }
 function capture(values){
   const before=g.map.lane;g.map.lane=values;
   try{dress(p,g.map,g,(x,z)=>groundY(T,x,z));return Object.fromEntries(Object.entries(fixed).map(([k,b])=>[k,[b.n,hash(b.m.instanceMatrix.array.subarray(0,b.n*16)),hash(b.m.instanceColor.array.subarray(0,b.n*3))]]));}
   finally{for(const b of Object.values(fixed))b.n=0;g.map.lane=before;}
 }
 function verify(){
   const direct=capture(undefined);assert.deepEqual(capture(lane),direct,'stored distances must keep the exact analytic draw stream');
   assert.deepEqual(capture(new Float32Array(W*H).fill(NaN)),direct,'nonfinite data uses the exact fallback');scenes++;
 }
 verify();
 // Real worker cuts a natural adjacent tree: the ground mask/RNG sequence
 // changes, therefore geometry may change, but optimized/analytic stay equal.
 const entry=[...g.wood.keys()].filter(c=>c%W<W/2).map(c=>[c,[[1,0],[-1,0],[0,1],[0,-1]].find(([dx,dy])=>g.open(c%W+dx,(c/W|0)+dy))]).find(([c,p])=>p&&g.map.cells[c]===TREE);
 assert.ok(entry);const [c,[dx,dy]]=entry,u=g.units.find(u=>u.s===0&&u.type==='worker');
 g.wood.set(c,1);Object.assign(u,{x:c%W+dx+.5,y:(c/W|0)+dy+.5,state:'gather',site:null,tree:c,kind:'wood',timer:0,carry:0});
 for(let i=0;i<150&&g.wood.has(c);i++)g.stepWorker(u,.05);
 assert.equal(g.map.cells[c],OPEN);assert.ok(g.stumps.has(c)&&u.carry===1);verify();
}
assert.ok(equality>0&&fallback>=equality,'real equality cases must exercise the exact boundary branch');
console.log({seeds:6,scenes,exactThresholdEqualities:equality,thresholdFallbacks:fallback,rawParity:'stored / absent / NaN before and after real worker cuts'});
