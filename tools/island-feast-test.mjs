import assert from 'node:assert/strict';
import { Sim } from '../src/sim.js';
import { bankOf } from '../src/wildlife.js';
import { W, idx } from '../src/map.js';
const snapshot = g => g.wild.prey.filter(a=>a.bank===2).map(a=>[a.id,a.kind,a.x,a.y,a.homeSide]);
for(const seed of [3,7,19]){
 const g=new Sim({seed}), w=g.wild;
 assert.deepEqual(snapshot(g),snapshot(new Sim({seed})));
 assert.ok(snapshot(g).length>=8);
 const ids=new Set(snapshot(g).map(a=>a[0]));
 for(let n=0;n<600;n++){g.time+=.05;w.step(.05);for(const a of w.prey.filter(a=>a.bank===2)){
   assert.ok(w.pass(a.x,a.y,2));assert.equal(bankOf(a.x,a.y),a.homeSide);
   assert.equal(a.kind==='deer'?0:a.kind==='beetle'?1:a.homeSide,a.homeSide);
   assert.ok(ids.has(a.id)); // no respawning while left alone
 }}
}
const g=new Sim({seed:3}), w=g.wild;
g.duel.phase='fight';g.units=[];
for(let s=0;s<2;s++){
  for(let k=0;k<4;k++){
    const watch=g.standSlots(s)[k];const u={id:100+s*10+k,s,type:'melee',hp:74,watch,x:watch.x,y:watch.y,dir:0,still:0};
    g.units.push(u);
  }
  g.sides[s].wood=100;
}
const grain=g.sides.map(s=>s.grain), moved=[false,false];
for(let n=0;n<2500;n++){
 g.time+=.05;for(const u of g.units)g.watchStep(u,.05);w.step(.05);
 for(let s=0;s<2;s++){
  const f=w.feasts[s], L=w.islandLedger[s], p=w.spits.find(p=>p.island&&p.s===s);
  if(f) {assert.ok(w.feastOpen(f.u.x|0,f.u.y|0,s));moved[s]||=Math.hypot(f.u.x-f.u.watch.x,f.u.y-f.u.watch.y)>1;}
  const meat=w.carcasses.filter(c=>c.island&&c.s===s&&!c.gone).reduce((sum,c)=>sum+c.meat,0)+(f?.meat||0)+(p?.raw||0);
  assert.ok(Math.abs(L.killed-meat-L.cooked-L.lost)<1e-6);
  assert.ok(L.eaten<=L.cooked+1e-8);
 }
}
assert.ok(moved.every(Boolean));
for(const L of w.islandLedger){assert.ok(L.killed>0&&L.delivered>0&&L.cooked>0&&L.eaten>0,JSON.stringify(L));}
assert.deepEqual(g.sides.map(s=>s.grain),grain);assert.ok(g.units.every(u=>u.hp===74));
g.duel.phase='idle';w.checkFeasts();assert.deepEqual(w.feasts,[null,null]);
console.log('Island sanctuary deterministic, safe pursuit, finite carcass/meat/fuel/meal ledger, no health or grain changes, duel end cancels hunts',w.islandLedger);
