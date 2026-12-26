import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {BUILDINGS,RESOURCES} from '../src/data.js';
const town=(human=-1,coverage=true)=>{
 const g=new Sim({seed:3,human,startingHeroes:false,startingTowers:false,watchDevelopment:false,wildlife:false}),S=g.sides[0];
 g.time=60;g.waveAt=1e9;g.social.quiet=true;for(const X of g.sides)X.think=1e9;
 const b=g.place(0,'barracks',0,true);g.place(0,'lodge',0,true);S.tech.add('l1');if(coverage)g.place(0,'tower',0,true);
 for(let i=0;i<3;i++)g.spawn(0,'melee',b);for(const k of RESOURCES)S[k]=2000;
 for(const w of g.units.filter(u=>u.s===0&&u.type==='worker'))Object.assign(w,{state:'gather',kind:'gold',carry:0});
 return {g,S};};
const towers=g=>g.buildings.filter(b=>b.s===0&&b.type==='tower');
{
 const {g,S}=town(),tower=towers(g)[0];tower.hp=tower.max*.6;
 g.runTown(S);assert.equal(towers(g).length,1,'existing coverage allows the foundational investment first');
 assert.ok(g.units.some(u=>u.s===0&&u.state==='repair'&&u.site===tower),'existing tower is still repaired');
 g.aiTech(0);assert.ok(S.tech.has('t1'),'paid mill research is no longer blocked by discretionary tower sites');
 g.runTown(S);assert.ok(g.standing(0,'mill')&&!g.standing(0,'mill').done);assert.equal(towers(g).length,1);
 const mill=g.standing(0,'mill');Object.assign(mill,{done:true,progress:1,hp:mill.max});g.runTown(S);
 assert.equal(towers(g).length,2,'defenses expand after the economy foundation is functional');
}
{
 const {g,S}=town(-1,false);g.runTown(S);assert.ok(g.standing(0,'tower'),'no coverage: an urgent paid defense is built before mill');
}
{
 const {g,S}=town(0,true);g.runTown(S);assert.equal(towers(g).length,2,'player town behavior was not changed');
}
console.log('Ordinary AI prioritizes paid foundational economy over discretionary towers; existing repair, zero coverage and player defense unchanged.');
