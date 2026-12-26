import assert from 'node:assert/strict';
import {Sim,TOWN_LOTS} from '../src/sim.js';
import {BUILDINGS,RESOURCES} from '../src/data.js';
import {idx,rng} from '../src/map.js';
let swaps=0, tavernReserved=0, distance=[];
for(let seed=1;seed<=150;seed++){
 const g=new Sim({seed,wildlife:false}),rand=rng(seed*19+7);
 for(const S of g.sides){
  const s=S.s;for(const k of RESOURCES)S[k]=1e7;
  const steps=t=>{const [x,y]=g.plot(s,t,0),b=BUILDINGS[t],d=g.door({type:t,x,y,w:b.w,h:b.h});return g.streetSteps(idx(d.x|0,d.y|0));};
  const size=t=>BUILDINGS[t].w+'x'+BUILDINGS[t].h;
  const reserved=g.plot(s,'tavern',0).join(),tavernDist=steps('tavern');
  assert.equal(tavernDist,Math.min(...TOWN_LOTS.filter(t=>size(t)===size('tavern')).map(steps)),'tavern holds closest eligible lot at start');
  assert.ok(Number.isFinite(tavernDist));
  const others=TOWN_LOTS.filter(t=>t!=='tavern').sort(()=>rand()-.5);
  for(const type of [...others,'tavern']){
   const free=TOWN_LOTS.filter(t=>size(t)===size(type)&&!g.standing(s,t)&&(type==='tavern'||t!=='tavern'));
   const nearest=Math.min(...free.map(steps)),nominal=g.plot(s,type,0).join(),b=g.build(s,type);
   assert.ok(b,seed+':'+s+':'+type);
   if([b.x,b.y].join()!==nominal)swaps++;
   const d=g.door(b),n=g.streetSteps(idx(d.x|0,d.y|0));assert.equal(n,nearest);assert.ok(Number.isFinite(n));
   if(type==='tavern'){assert.equal([b.x,b.y].join(),reserved);assert.equal(n,tavernDist);tavernReserved++;distance.push(n);}
  }
 }
 const seen=new Map();
 for(const b of [...g.buildings,...g.sides.flatMap(S=>[S.mine,S.gemMine,S.stoneMine])])for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++){const k=idx(b.x+i,b.y+j);assert.ok(!seen.has(k),'overlap '+seed);seen.set(k,b.type);}
 const region=g.region();for(const b of g.buildings){const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&region[idx(d.x|0,d.y|0)]===g.mainRegion,'door unreachable '+seed);}
}
console.log({seeds:150,tavernReserved,swaps,shortest:Math.min(...distance),longest:Math.max(...distance),mean:distance.reduce((a,b)=>a+b,0)/distance.length});
