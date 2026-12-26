import assert from 'node:assert/strict';
import {Naval, SHIPS, NAVAL} from '../src/naval.js';
import {W,H,WATER,OPEN} from '../src/map.js';
const make=()=>{
  const cells=new Uint8Array(W*H);
  for(let y=H-8;y<H;y++)for(let x=0;x<W;x++)cells[y*W+x]=WATER;
  // A submerged-geometry obstacle entirely separating the near shore from depth in one region.
  for(let y=H-5;y<H-2;y++)for(let x=30;x<35;x++)cells[y*W+x]=OPEN;
  const s={time:0,layout:{harbor:[{berth:[20,H-8]},{berth:[W-21,H-8]}]},map:{cells,bridge:new Uint8Array(W*H),terrain:{sea:(x,y)=>y>=H-8}},
    sides:[0,1].map(()=>({gold:2000,wood:2000,stone:500,grain:0,gems:10,tech:new Set(['n2','n3','n4'])})),
    buildings:[],events:[],emit(type,data){this.events.push({type,...data});},standing(side,type){return this.buildings.find(b=>b.s===side&&b.type===type&&b.hp>0)||null;},finished(side,type){return this.standing(side,type)?.done?this.standing(side,type):null;},upLevel(){return 0;},hurt(b,d){b.hp-=d;}};
  for(let i=0;i<2;i++)for(const type of ['shipyard','dock','navy','market','fishery'])s.buildings.push({id:s.buildings.length+1,s:i,type,hp:500,done:true,x:i?W-22:19,y:H-10,w:3,h:2});
  const n=new Naval(s);
  const tick=(seconds)=>{for(let k=0;k<seconds*10;k++){s.time+=.1;n.step(.1);for(const a of n.ships)assert(n.pass(a.x,a.y,a.s),'ship remained in water');}};
  return {s,n,tick};
};
{
 const {s,n,tick}=make();
 const initial=s.sides[0].wood;
 assert(n.order(0,'fishing'));assert(n.order(0,'fishing'));assert(!n.order(0,'fishing'));
 assert.equal(s.sides[0].wood,initial-2*SHIPS.fishing.wood);
 const grain=s.sides[0].grain;tick(11);assert.equal(n.ships.length,0);assert.equal(s.sides[0].grain,grain);
 tick(160);assert(n.ledger[0].fish>0);assert.equal(s.sides[0].grain,n.ledger[0].fish*5);
 assert.equal(n.ledger[0].food,s.sides[0].grain);assert(n.shoals.every(a=>a.fish>=0&&a.fish<=a.max));
}
{
 const {s,n,tick}=make();assert(n.order(0,'shipping'));tick(17);
 assert(n.ledger[0].loaded>0);assert.equal(n.ledger[0].returned,0);
 const before=s.sides[0].gold;tick(220);
 assert(n.ledger[0].returned>0);assert(n.ledger[0].loaded>=n.ledger[0].returned);
 assert(s.sides[0].gold>before);
 const a=n.ships[0];if(!a.cargo){a.cargo=40;n.ledger[0].loaded+=40;s.sides[0].wood-=40;}
 const gold=s.sides[0].gold;n.damage(a,10000,1);tick(25);assert.equal(s.sides[0].gold,gold);assert(n.ledger[0].lostCargo>0);
}
{
 const {s,n,tick}=make();assert(n.order(0,'galley'));assert(n.order(1,'galley'));tick(25);
 const [a,b]=n.ships;a.x=W/2-2;a.y=H+3;b.x=W/2+2;b.y=H+3;a.grace=b.grace=0;tick(14);
 assert(s.events.some(e=>e.type==='broadside'));assert(a.hp<a.max||b.hp<b.max);
 const tower={s:1,x:a.x+2,y:a.y,w:0,h:0,type:'tower',hp:400,done:true,id:999};assert.equal(n.shoreTarget(tower),a);
 n.shoreAttack(tower,a,40);tick(2);assert(s.events.some(e=>e.type==='shipHit'));
}
{
 const A=make(),B=make();for(const C of [A,B]){
   assert(C.n.order(0,'fishing'));assert(C.n.order(0,'shipping'));assert(C.n.order(1,'galley'));C.tick(180);
 }
 assert.equal(A.n.hash(),B.n.hash());
}
{
 const {s,n}=make(); const a=n.launch(0,'fishing',n.nearest(31,H-6));
 const dest=n.nearest(32,H-1);for(let k=0;k<300;k++)n.sail(a,dest,.1);
 assert(Math.hypot(a.x-dest.x,a.y-dest.y)<.4,'route navigates around obstacle');
}
console.log('naval core: paid queue, caps, water-only detours, fishing/trade ledger, sinking, combat and determinism passed');
