import assert from 'node:assert/strict';
import { Pen, drawShip, drawBuilding, drawPierCell, drawBoardwalkCell, drawPortPlatform } from '../src/models.js';
const kinds = ['box','crystal','pyr','cone','drum','blob','glow','flat'];
function capture(fn){
  const parts=[];
  const batches=Object.fromEntries(kinds.map(k=>[k,{add(m,c){parts.push({k,m:m.toArray(),c:c.toArray()})}}]));
  const p=new Pen(batches);
  fn(p);
  assert(parts.every(({m,c})=>m.every(Number.isFinite)&&c.every(Number.isFinite)));
  assert.equal(p.flash,0);
  return parts;
}
for(const type of ['fishing','shipping','galley']){
  const u={type,id:7,s:0,x:10,y:16,dir:0,hp:100,max:100,fish:2,moving:true};
  const render=(unit,t=2)=>capture(p=>drawShip(p,unit,t,.8));
  const a=render(u), evil=render({...u,s:1}), wreck=render({...u,wreck:true});
  assert(a.length >= 29 && a.length <= 70, type+' mobile art budget');
  assert.notDeepEqual(a,evil);
  assert.deepEqual(a,render(u));
  assert.notDeepEqual(a,render(u,4));
  assert(wreck.length<a.length);
  assert(a.some(({m})=>Math.abs(m[13]+.3)<.2),'hull intersects water baseline');
  assert(a.every(({m})=>Math.abs(m[12]-10)<1.5&&Math.abs(m[14]-16)<1.5));
  const facing=render({...u,dir:Math.PI/2});
  assert.notDeepEqual(a,facing);
  assert.equal(u.x,10);
}
for(const [type,w,h,max] of [['dock',3,2,65],['shipyard',3,2,65],['navy',2,2,65]]){
  const b={type,id:1,s:0,x:10,y:12,w,h,done:true,hp:100};
  const draw=building=>capture(p=>drawBuilding(p,building,2,.8));
  const a=draw(b), evil=draw({...b,s:1});
  console.log(type,a.length,evil.length);
  assert(a.length>=22&&a.length<=max,type+' mobile art budget');
  assert(evil.length>=22&&evil.length<=max,type+' evil mobile art budget');
  assert.notDeepEqual(a,evil);
  assert.deepEqual(a,draw(b));
  assert(draw({...b,done:false,progress:.5}).length>=5);
}
console.log('Naval art: 6 faction hull variants, 6 harbour models, construction, deterministic pose, bob, wreck and budgets passed.');

for(const side of [0,1]){
  const pier=(angle,tip)=>capture(p=>drawPierCell(p,4.5,7.5,1.6,side,angle,91,tip));
  const north=pier(0,false),east=pier(Math.PI*.5,false);
  assert(north.length>=14&&north.length<=23);
  assert.deepEqual(north,pier(0,false));assert.notDeepEqual(north,east);
  assert(north.some(({m})=>m[13]<-.6),'posts descend into bed');
  assert(north.every(({m})=>Math.abs(m[12]-4.5)<.5&&Math.abs(m[14]-7.5)<.5),'stay in paid cell');
  assert(pier(0,true).length===north.length+1);
  const b={id:3,type:'dock',x:6,y:8,w:3,h:2,s:side};
  const platform=progress=>capture(p=>drawPortPlatform(p,{...b,progress,done:progress===1},()=>-1.3));
  assert.equal(platform(0).length,0,'unbuilt platform invisible');
  assert(platform(.065).length<platform(.2).length);
  const complete=platform(1);
  assert(complete.length<37&&complete.length>platform(.065).length);
  assert(complete.every(({m})=>m[12]>=6&&m[12]<=9&&m[14]>=8&&m[14]<=10));
  assert(complete.some(({m})=>m[13]<-.4));
}
console.log('Timber piers: deterministic in-cell rotation, bed-reaching posts and partial paid platform growth passed.');

const dry=capture(p=>drawBoardwalkCell(p,8.5,9.5,0.2,0,Math.PI/2,19));
assert.equal(dry.length,7);assert(dry.every(({m})=>Math.abs(m[12]-8.5)<.5&&Math.abs(m[14]-9.5)<.5&&m[13]>=.20));
console.log('Dry purchased academy boardwalk stays within its actual land cell.');
