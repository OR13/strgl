import assert from 'node:assert/strict';
import {Sim,DUEL_RITUAL} from '../src/sim.js';
// Unmodified spectator match: no grants, fixture recruitment, HP edits or forced duel.
const g=new Sim({seed:7});let completed=0,wins=0,ceremony=null,previous=null;
for(let i=0;i<1300*20&&g.winner<0&&wins<2;i++){
 g.step();const C=g.duel.challenge;
 if(C!==ceremony?.challenge){ceremony=C?{challenge:C,lit:[false,false],meals:[new Set(),new Set()],complete:false}:null;}
 if(ceremony){for(const p of g.wild.spits)if(p.island&&p.lit&&p.raw>0)ceremony.lit[p.s]=true;}
 for(const e of g.events){
  if(e.type==='duelMeal'&&ceremony){assert.equal(e.source,'hunt');ceremony.meals[e.s].add(e.unit);}
  if(e.type==='duelFeastComplete'){
   assert(ceremony);assert(C.rounds.every(rs=>rs.length===DUEL_RITUAL.rounds&&rs.every(r=>r.complete&&r.served.size>0&&r.meat>0)));assert(ceremony.lit.every(Boolean),'both genuine fire pits burned while meat cooked');
   for(const s of [0,1]){const L=g.wild.islandLedger[s],B=C.feastBase[s],h=g.duel.seat[s];assert(ceremony.meals[s].has(h.id)&&ceremony.meals[s].size>=3);assert(L.killed>B.killed&&L.delivered>B.delivered&&L.cooked-B.cooked-B.raw>=3-1e-7&&L.eaten-B.eaten>=3);assert(L.eaten<=L.cooked+1e-7&&L.cooked<=L.delivered+1e-7&&L.delivered<=L.butchered+1e-7&&L.butchered<=L.killed+1e-7);if(previous)assert(B.killed>=previous[s].killed&&B.cooked>=previous[s].cooked);}
   previous=g.wild.islandLedger.map(L=>({...L}));ceremony.complete=true;completed++;
   console.log('real fresh bilateral feast',completed,g.time.toFixed(2),JSON.stringify(previous));
  }
  if(e.type==='duelCountdown')assert(ceremony?.complete,'countdown never precedes the actual meal');
  if(e.type==='duelWin'){assert(completed>wins,'earned win follows a fresh ceremony');wins++;}
 }
 g.events.length=0;
}
assert.equal(wins,2);assert.equal(completed,2);assert.equal(g.sides.reduce((n,S)=>n+S.duelWins,0),2);
