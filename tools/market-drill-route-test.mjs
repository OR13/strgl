import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {UNITS,HEROES} from '../src/data.js';
import {rng} from '../src/map.js';
// Real browser drill fixture's setup, with actual paid-town geometry and
// physical gate stalls retained. Never teleport troops after recruitment.
function fixture(seed){
  const g=new Sim({seed,human:0});g.step();g.step();
  g.rand=rng(4242);g.waveAt=g.time+600;g.shots=[];g.fires=[];
  for(const S of g.sides){S.think=1e9;S.gold=500;S.wood=500;}
  for(const b of g.buildings)b.train=null;
  g.units=g.units.filter(u=>u.s===2);
  const CLASSES=['worker','pike','melee','ranged','caster','wizard','heavy','champion','ranger','archmage'];
  const hall=(s,type)=>{const b=g.standing(s,UNITS[type].building)||g.place(s,UNITS[type].building,0,true);if(!b.done)Object.assign(b,{done:true,progress:1,hp:b.max});return b;};
  // Same exact prior art lineup and RNG/spawn sequence as actual browser,
  // then recruit both real 24-body formations from their actual halls.
  for(const s of [0,1])for(const type of CLASSES){
    const b=hall(s,type);if(HEROES[type]){g.sides[s].losses[HEROES[type].class]=99;b.train=type;}
    const u=g.spawn(s,type,b);b.train=null;assert.ok(u);g.units=g.units.filter(a=>a!==u);
  }
  for(const s of [0,1])for(const [type,k]of Object.entries({pike:4,melee:8,ranged:5,caster:2,wizard:2,heavy:3})){
    const b=hall(s,type);for(let i=0;i<k;i++)assert.ok(g.spawn(s,type,b));
  }
  assert.ok(g.layout.gateStalls.every(a=>a.length>0),'actual stalls present');
  const us=s=>g.units.filter(u=>u.s===s&&u.state==='guard');
  const advance=(seconds,f)=>{for(let i=0;i<seconds*20;i++){if(f())return true;g.step();}return f();};
  const inRanks=s=>us(s).every(u=>u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.1);
  for(const s of [0,1]){
    assert.equal(us(s).length,24);const D=()=>g.sides[s].drill;
    assert.ok(advance(45,()=>g.time>14&&D().phase==='arms'&&inRanks(s)&&us(s).filter(u=>u.swing>.2).length>=4),'seed '+seed+' side '+s+' must form every rank for real arms practice');
    assert.ok(new Set(us(s).map(u=>u.post.rank)).size>=6);assert.ok(us(s).every(u=>g.open(u.x|0,u.y|0)));
    assert.ok(advance(8,()=>g.shots.some(p=>p.drill&&p.s===s&&p.age>p.life*.4)),'actual practice volley');
    assert.ok(advance(25,()=>D().phase==='march'&&us(s).every(u=>u.drill==='march'&&u.moving>0)),'whole block marches');
  }
  assert.equal(g.units.filter(u=>u.s<2).length,48);assert.ok(g.units.every(u=>u.s===2||u.hp===u.max),'drill is harmless');
  return g.time;
}
for(const seed of [1,5,7,24])console.log({seed,completedAt:fixture(seed)});
// Exact corner from the original seed5 failure: direct old sampled sight
// skipped two orthogonal blocked cells. Formation sight rejects the corner
// while the real path field and unchanged axis collision lead around on foot.
const g=new Sim({seed:5,human:0}),u={x:161.03403230471721,y:46.05010349778929,r:.32};
assert.equal(g.clearLine(u,157.1,40.8),true,'legacy direct sight skips corner');
assert.equal(g.clearLine(u,157.1,40.8,true),false,'formation sight agrees with no corner cut');
