import assert from 'node:assert/strict';
import {Sim,DUEL_RITUAL} from '../src/sim.js';
import {ISLE} from '../src/map.js';
// A sanctuary with prey living in genuinely unreachable cover must not cause repeated empty truces.
const g=new Sim({seed:12});g.waveAt=1e9;g.social.quiet=true;for(const c of g.camps)c.cleared=true;g.units=g.units.filter(u=>u.s!==2);
const hs=g.units.filter(u=>u.type==='champion');
for(const S of g.sides){S.think=1e9;S.wood=160;S.grain=160;const b=g.place(S.s,'barracks',0,true);for(let i=0;i<3;i++){const u=g.spawn(S.s,'melee',b),q=g.standSlots(S.s)[i+1];Object.assign(u,{x:q.x,y:q.y,state:'guard'});}}
// Temporarily retain the actual real sanctuary animals away from accessible ground; restore those exact
// objects afterward to represent them returning to huntable woodland. No minted meat or win counters.
const prey=g.wild.prey.filter(a=>a.bank===2&&a.homeSide===0),park=new Map(prey.map(a=>[a,{x:a.x,y:a.y}]));
const original=g.wild.stepPrey.bind(g.wild);for(const a of prey){a.x=94.1;a.y=53.85;}
g.wild.stepPrey=function(a,dt){if(!park.has(a))return original(a,dt);};
assert.ok(prey.some(a=>g.wild.feastPrey(a,0)));assert.equal(g.wild.feastReachable(0),false);
assert(g.callDuel(0),'a manual invitation may still wait for the hunt');
let cancelled=false;
for(let i=0;i<(DUEL_RITUAL.max+100)*20&&g.duel.challenge;i++){g.step();assert.notEqual(g.duel.phase,'fight');assert.equal(g.duelCountdown(),0);cancelled||=g.events.some(e=>e.type==='duelCancelled');g.events.length=0;}
assert(cancelled);assert(g.duel.foodDeferred);assert(!g.duel.truce);assert(g.sides.every(S=>S.duelWins===0));
let calls=0;for(let i=0;i<80*20;i++){g.step();calls+=g.events.filter(e=>e.type==='heroChallenge').length;assert(!g.duel.challenge&&!g.duel.truce,'no new freeze while the prey remain unreachable');g.events.length=0;}
assert.equal(calls,0);
// Restore actual animals at their former legal sites; once there is a real firing position on both sides,
// allow their normal life and automatic invitations again instead of a permanent disablement.
for(const [a,p] of park)if(g.wild.prey.includes(a))Object.assign(a,p);g.wild.stepPrey=original;
assert(g.wild.feastReachable(0));
let retried=false;for(let i=0;i<240*20&&!retried;i++){g.step();retried=g.events.some(e=>e.type==='heroChallenge')||!!g.duel.challenge;g.events.length=0;}
assert(retried,JSON.stringify({ready:[0,1].map(s=>g.wild.feastReachable(s)),challenge:g.challengeState(0),deferred:g.duel.foodDeferred,hs:hs.map(h=>[h.hp,h.state,h.x,h.y]),phase:g.duel.phase}));assert(!g.duel.foodDeferred);
console.log('unreachable live surplus, bounded manual cancellation, normal battle, automatic retry after real prey return');
