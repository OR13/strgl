// The rock recipe is a bounded exact append, not a new rendering batch or
// substitute for mutable timber/civic scenery. Verify replay and fallback.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Sim } from '../src/sim.js';
import { View, FIXED_CAP } from '../src/view.js';
import { makeBatches, Pen } from '../src/models.js';
import { setMeadowField } from '../src/ground.js';
import { meadowRelief } from '../src/meadow-relief.js';
import { ROCK, OPEN } from '../src/map.js';
import * as THREE from '../vendor/three.module.js';
const bytes=(a,n=a.length)=>Buffer.from(a.buffer,a.byteOffset,n*a.BYTES_PER_ELEMENT);
const hash=a=>createHash('sha256').update(a).digest('hex');
function image(v,active=false){
  return Object.entries(v.fixed).map(([k,b])=>{
    const n=active?b.n:b.m.count;
    return [k,n,hash(bytes(b.m.instanceMatrix.array,n*16)),hash(bytes(b.m.instanceColor.array,n*3))];
  });
}
function create(seed){
  const sim=new Sim({seed,wildlife:false}),fixed=makeBatches(new THREE.Scene(),FIXED_CAP);
  const v=Object.assign(Object.create(View.prototype),{sim,fixed,fpen:new Pen(fixed)});
  v.meadowField=meadowRelief(sim.map);setMeadowField(sim.map.terrain,v.meadowField);
  return v;
}
let max=0;
for(const seed of [1,7,19,47,73,99]){
  const v=create(seed),map=v.sim.map,T=map.terrain;
  v.plant();const first=v.rockArtCache,a=image(v);
  assert.ok(first,'complete bounded recipe captured');
  const n=Object.values(first.parts).reduce((s,a)=>s+a.matrix.byteLength+a.color.byteLength,0);
  max=Math.max(max,n);assert.ok(n>0&&n<=1024*1024);
  assert.equal(first.rock.byteLength,map.cells.length);
  v.plant();assert.equal(v.rockArtCache,first,'actual cache reused');assert.deepEqual(image(v),a);
  // Real alternate support identity, including a view with contours disabled.
  setMeadowField(T,null);v.meadowField=null;v.plant();
  assert.notEqual(v.rockArtCache,first);const plain=v.rockArtCache,plainImage=image(v);
  v.plant();assert.equal(v.rockArtCache,plain);assert.deepEqual(image(v),plainImage);
  // A ROCK membership change is a conservative miss, even if the specific
  // changed cell is outside this art segment. TREE↔OPEN alone does not miss.
  const i=map.cells.indexOf(ROCK);assert.ok(i>=0);map.cells[i]=OPEN;
  v.plant();assert.notEqual(v.rockArtCache,plain);const changed=image(v);
  v.rockArtCache=null;v.plant();assert.deepEqual(image(v),changed);
  map.cells[i]=ROCK;v.plant();assert.deepEqual(image(v),plainImage);
  // Force the segment to run at a near-full prefix: direct rendering is the
  // original truncation behavior, and must never be cached as a full recipe.
  const b=v.fixed.blob,p=v.fpen,cached=v.rockArtCache;
  assert.ok(cached.parts.blob.n>1);b.n=b.max-1;
  v.plantRockArt(p,map,T);assert.equal(v.rockArtCache,null);const truncated=image(v,true);
  for(const batch of Object.values(v.fixed))batch.n=0;
  b.n=b.max-1;v.drawRockArt(p,map,T);assert.deepEqual(image(v,true),truncated);
  for(const batch of Object.values(v.fixed))batch.n=0;
  v.plant();assert.deepEqual(image(v),plainImage);assert.ok(v.rockArtCache);
}
// The running View is reused on restart with a different terrain object.
const restarted=create(7);restarted.plant();const old=restarted.rockArtCache;
const fresh=create(23);fresh.plant();setMeadowField(restarted.sim.map.terrain,null);
restarted.sim=fresh.sim;restarted.meadowField=fresh.meadowField;restarted.plant();
assert.notEqual(restarted.rockArtCache,old);assert.equal(restarted.rockArtCache.map,fresh.sim.map);
assert.deepEqual(image(restarted),image(fresh));
console.log('Rock art: six actual valleys; exact replay, support and ROCK invalidation, full-batch fallback and recovery; max recipe '+max+' bytes.');
