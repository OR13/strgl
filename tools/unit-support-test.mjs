import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,WATER,idx} from '../src/map.js';
import {groundY,unitSupportY,legacyUnitSupportY,boardwalkBaseY,pierBaseY,BOARDWALK_WALK_OFFSET,PIER_WALK_OFFSET} from '../src/ground.js';
import {View} from '../src/view.js';
import {Pen,drawUnit,drawBoardwalkCell,drawPierCell} from '../src/models.js';

// Snapshot of the old actor render commands, independent of the new support module.
const PITCH=.92, lerp=(a,b,t)=>a+(b-a)*t;
const FX=[{core:'#fff8dc',main:'#ffd75a',alt:'#7cc4ff'},{core:'#ffb06f',main:'#dd372d',alt:'#a7c45b'}];
function oldUnit(u,p,alpha,dt,t,night,lamps){
  const sim=this.sim;
      const x = lerp(u.px, u.x, alpha), z = lerp(u.py, u.y, alpha), i = idx(Math.max(0, Math.min(W - 1, x | 0)), Math.max(0, Math.min(H - 1, z | 0)));
      let turn = u.dir - (u.face ??= u.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); u.face += turn * Math.min(1, dt * 12);
      const y = sim.map.bridge[i] || sim.map.isle[i] ? 0.14 : 0; drawUnit(p, u, x, y, z, u.face, t, alpha, Math.max(0,(u.duelMealUntil||0)-sim.time));
      if (u.hp < u.max * 0.995 || ['champion','ranger','archmage'].includes(u.type)) this.bar(x, y + (['champion','ranger','archmage'].includes(u.type) ? u.type === 'archmage' ? 1.98 : 1.7 : u.type === 'heavy' ? 2.2 : 1.65), z, u.type === 'champion' ? 1.4 : 0.8, u.hp / u.max, u.s);
      if (u.ward > sim.time) { const k = Math.min(1, (u.ward - sim.time) / 0.5); p.at(x, y + 0.07, z); for (let i = 0; i < 6; i++) { const a = (this.weatherOpts.reducedMotion?0:t*1.4)+i*1.0472; p.put('glow', Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42, 0.16 * k, 0.04, 0.05, i & 1 ? FX[0].main : FX[0].alt, 0, -a - 1.5708, 0); } } // a Good ward: a slow gold and blue circle at the feet
      if (u.curse > sim.time) { const h = y + (u.type === 'heavy' ? 1.85 : u.type === 'archmage' ? 1.5 : 1.3), k = Math.min(1, (u.curse - sim.time) / 0.5); p.at(x, h, z); for (let i = 0; i < 3; i++) { const a = (this.weatherOpts.reducedMotion?0:-t*2.2)+i*2.0944; p.put('glow', Math.cos(a) * 0.24, Math.sin(t * 3 + i) * 0.04, Math.sin(a) * 0.24, 0.07 * k, 0.07 * k, 0.07 * k, i ? FX[1].main : FX[1].core); } } // an Evil curse: motes circling the head
      if (u.doom > sim.time) { p.at(x, y + (u.type === 'heavy' ? 2.05 : 1.5), z, (this.weatherOpts.reducedMotion?0:t*.8)); p.box(0, (this.weatherOpts.reducedMotion?0:Math.sin(t*2+u.id)*.04), 0, 0.16, 0.14, 0.14, '#e3dcc4').glow(-0.04, (this.weatherOpts.reducedMotion?0:Math.sin(t*2+u.id)*.04), 0.07, 0.035, 0.035, 0.02, FX[1].alt).glow(0.04, (this.weatherOpts.reducedMotion?0:Math.sin(t*2+u.id)*.04), 0.07, 0.035, 0.035, 0.02, FX[1].alt); } // Raise Dead: a little bone skull hangs over the cursed
      if (u.chill > sim.time && Math.random() < dt * 6) this.bit({ x: x + (Math.random() - 0.5) * 0.5, y: 0.3 + Math.random() * 0.8, z, vy: 0.3, life: 0.6, c: '#dff6ff', k: 'glow', size: 0.05 }); // chilled by blizzard shards
      if (u.level) for (let k = 0; k < u.level; k++) p.at(x, y + (u.type === 'archmage' ? 2.25 : 1.97), z, 0, 1, -PITCH).put('flat', (k - (u.level - 1) / 2) * 0.2, 0, 0, 0.14, 0.14, 0.02, '#0b0a12').put('flat', (k - (u.level - 1) / 2) * 0.2, 0, 0.03, 0.09, 0.09, 0.02, u.s?FX[1].main:FX[0].main); // faction-tinted hero level pips
      if (u.taunt || u.social || u.friend || u.grief || u.blood) this.social(u, x, y, z, dt);

      if (['champion','ranger','archmage'].includes(u.type)) lamps.push({ x, y: 2.6, z: z + 1, c: u.s ? '#ff5a24' : '#fff0b0', power: 3 + night * 6 });
}
function record(g,u,draw,sampler){
  const stream=[],bits=[],lamps=[],b={};
  for(const k of ['box','blob','cone','pyr','drum','glow','flat','crystal'])
    b[k]={add(m,c){stream.push({k,m:m.toArray(),c:c.toArray()});}};
  const p=new Pen(b),v=Object.assign(Object.create(View.prototype),{
    sim:g,pen:p,t:13.4,weatherOpts:{reducedMotion:false},unitGroundSampler:sampler,
    bit:q=>bits.push(q),heart(){throw Error('Unexpected friend particle in fixture');}
  });
  const copy={...u,face:.23};
  draw.call(v,copy,p,.25,.03,v.t,.4,lamps);
  return {stream,bits,lamps,face:copy.face};
}
function shifted(a,b,dy){
  assert.equal(a.stream.length,b.stream.length);
  for(let i=0;i<a.stream.length;i++){
    const p=a.stream[i],q=b.stream[i];assert.equal(q.k,p.k);assert.deepEqual(q.c,p.c);
    for(let j=0;j<16;j++)assert.ok(Math.abs(q.m[j]-p.m[j]-(j===13?dy:0))<1e-12,'matrix translation only');
  }
  assert.equal(a.lamps.length,b.lamps.length);
  for(let i=0;i<a.lamps.length;i++){const p=a.lamps[i],q=b.lamps[i];assert.ok(Math.abs(q.y-p.y-dy)<1e-12);assert.deepEqual({...q,y:p.y},p);}
  assert.equal(a.face,b.face);
}
// Actual production draw streams (Pen matrices used by lit/shadowing batches,
// bars and pips), with ordinary workers, both armies, heroes and neutral creeps.
for(const seed of [1,7,19,47,73,99]){
  const g=new Sim({seed,wildlife:false,startingHeroes:false,startingTowers:false});
  // No geometry or gameplay reconfiguration beyond creating the real paid
  // harbor structures in a fixture to expose their existing navigation masks.
  for(const s of [0,1]){g.place(s,'dock',0,true);g.place(s,'navy',0,true);}
  const map=g.map,T=map.terrain;
  let bridge=-1,isle=-1,pier=-1,boardwalk=-1,land=-1;
  for(let i=0;i<W*H;i++){
    const x=i%W+.31,z=(i/W|0)+.72,old=(map.bridge[i]||map.isle[i]) ? .14 : 0;
    assert.equal(unitSupportY(g,x,z),old);assert.equal(legacyUnitSupportY(map,x,z),old);
    if(map.bridge[i])bridge=i;
    else if(map.isle[i])isle=i;
    else if(g.pierBuilt[i])pier=i;
    else if(g.boardwalkBuilt[i]&&map.cells[i]!==WATER)boardwalk=i;
    else if(g.open(i%W,i/W|0)&&g.regionAt(x,z)===g.mainRegion)land=i;
  }
  for(const [x,z] of [[-.9,-.9],[-3.4,14.4],[W+.5,H+.5],[15.4,H+7.2]]){
    const i=idx(Math.max(0,Math.min(W-1,x|0)),Math.max(0,Math.min(H-1,z|0)));
    assert.equal(unitSupportY(g,x,z),(map.bridge[i]||map.isle[i]) ? .14 : 0);
  }
  assert.ok([bridge,isle,pier,boardwalk,land].every(i=>i>=0),'all real surface families in seed '+seed);
  const previousRand=Math.random;Math.random=()=>.5; // no stochastic particles in stream comparison
  try{
    for(const [kind,i] of [['land',land],['bridge',bridge],['isle',isle],['pier',pier],['boardwalk',boardwalk]]){
      const cx=i%W+.5,cz=(i/W|0)+.5;
      for(const [type,s] of [['worker',0],['melee',1],['heavy',1],['champion',0],['ranger',1],['archmage',0],['bandit',2],['troll',2]]){
        const u={id:31,type,s,x:cx+.24,y:cz+.28,px:cx-.08,py:cz-.12,dir:.6,moving:1,swing:.2,hp:70,max:100,cd:0,level:['champion','ranger','archmage'].includes(type)?2:0,ward:4,doom:4,curse:4,taunt:{until:4,pattern:2}};
        const before=record(g,u,oldUnit),after=record(g,u,View.prototype.renderUnit);
        assert.deepEqual(after,before,'legacy matrix/marker parity '+seed+' '+kind+' '+type);
        let calls=0,sx,sz;
        const raised=record(g,u,View.prototype.renderUnit,(terrain,x,z)=>{assert.equal(terrain,T);calls++;sx=x;sz=z;return 1;});
        const base=kind==='bridge'||kind==='isle'? .14:0;
        const expected=kind==='bridge'||kind==='isle'? .14:kind==='boardwalk'?Math.max(0,groundY(T,cx,cz)+.038)+.0975:kind==='pier'?Math.max(0,groundY(T,cx,cz)+.07)+.093:1;
        assert.equal(calls,kind==='land'?1:0,'fixed decks must not sample injected land');
        if(calls){assert.equal(sx,lerp(u.px,u.x,.25));assert.equal(sz,lerp(u.py,u.y,.25));}
        shifted(after,raised,expected-base);
      }
    }
  }finally{Math.random=previousRand;}
  // Current draw models actually place the boardwalk and pier bases exactly
  // as the future support resolver expects; dry boards are uniform, wet
  // boards have only a few millimetres of intentionally seeded wear.
  for(const i of [boardwalk,pier]){
    const x=i%W+.5,z=(i/W|0)+.5,bed=groundY(T,x,z),isDry=i===boardwalk;
    const base=isDry?boardwalkBaseY(T,x,z):pierBaseY(bed),parts=[],b={box:{add(m){parts.push(m.toArray());}}},p=new Pen(b);
    if(isDry)drawBoardwalkCell(p,x,z,base,0,0,i);
    else drawPierCell(p,x,z,Math.max(.48,-bed+.05),0,0,i,false,base);
    const expected=unitSupportY(g,x,z,()=>99),nominal=base+(isDry?BOARDWALK_WALK_OFFSET:PIER_WALK_OFFSET);
    assert.equal(expected,nominal);
    const planks=parts.filter(m=>m[0]>.94&&m[5]>.09&&m[5]<.15&&m[10]>.18&&m[10]<.20);
    assert.equal(planks.length,5);
    for(const m of planks)assert.ok(Math.abs(m[13]+m[5]/2-nominal)<(isDry?1e-12:.0061));
  }
  console.log({seed,cellParity:W*H,drawStreams:40,surfaces:['land','bridge','arena','pier','boardwalk']});
}
