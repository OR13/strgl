import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {SHIPS} from '../src/naval.js';
const g=new Sim({seed:7,human:0});g.waveAt=1000;
for(const S of g.sides){
  for(const k of ['gold','wood','grain','gems','stone'])S[k]=600;
  for(const type of ['barracks','dock','shipyard','navy','market'])g.place(S.s,type,0,true);
  for(const id of ['n1','n2','n3','n4'])S.tech.add(id);
  g.runTown(S);
}
assert.equal(g.naval.queue[0].length,0,'player must choose naval ships');
assert.equal(g.naval.queue[1][0].type,'fishing','AI uses the shipyard and chooses the first fishing boat');
const before=g.naval.ledger[1].food;
for(let i=0;i<20*120;i++){g.time+=.05;g.naval.step(.05);}
assert(g.naval.ledger[1].food>before,'automatically ordered boat makes a real catch');
console.log('AI shipyard orders, player control, and real food delivery passed');
