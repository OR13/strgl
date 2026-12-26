import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {PIT} from '../src/map.js';
import {recordPitStain,drawPitStains,PIT_STAIN_CAP,PIT_STAIN_LIFE} from '../src/view.js';
import {Pen} from '../src/models.js';
for(const seed of [1,7,19]){
  const g=new Sim({seed,startingHeroes:false,startingTowers:false}),C=g.sides[1].court,x=C.face-PIT.offset,z=C.axis;
  const [a,b]=g.units.filter(u=>u.s===1&&u.type==='worker');assert.ok(a&&b);
  Object.assign(a,{x:x-.18,y:z,px:x-.18,py:z});Object.assign(b,{x:x+.18,y:z,px:x+.18,py:z});
  const pair=g.social.start('duel',a,b);assert.ok(pair);pair.phase='fight';
  const view={sim:g,pitStains:[]};
  for(let i=0;i<8&&!pair.over;i++){g.social.strike(pair,i%2?a:b,i%2?b:a);for(const e of g.events)recordPitStain(view,e);g.events.length=0;g.time+=.3;}
  assert.ok(view.pitStains.length>0&&view.pitStains.length<8,'actual duel creates merged floor marks');
  assert.ok(view.pitStains.every(m=>Math.hypot(m.x-x,m.z-z)<.6));
  assert.equal(recordPitStain(view,{type:'hit',x,y:z}),false,'ordinary combat without a brawl is excluded');
  assert.equal(recordPitStain(view,{type:'hit',duel:true,x:x+10,y:z}),false,'outside actual pit is excluded');
  const parts=[],p=new Pen(Object.fromEntries(['box','flat','blob','glow','cone','drum','pyr','crystal'].map(k=>[k,{add(m,c){parts.push([...m.elements,...c.toArray()])}}])));
  drawPitStains(p,view);assert.ok(parts.length>0&&parts.length<=PIT_STAIN_CAP*3&&parts.every(v=>v.every(Number.isFinite)));
  for(let i=0;i<100;i++){const a=i*2.4,r=2.8*Math.sqrt(i/100);recordPitStain(view,{type:'hit',duel:true,x:x+Math.cos(a)*r,y:z+Math.sin(a)*r});}
  assert.ok(view.pitStains.length<=PIT_STAIN_CAP);
  g.time+=PIT_STAIN_LIFE+1;drawPitStains(p,view);assert.equal(view.pitStains.length,0);
  console.log(seed,'real brawl marks merge, render, expire and remain within cap');
}
