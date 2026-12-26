import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {W,H,idx,WATER,alpineWaterLevel} from '../src/map.js';
import {groundY,landActorSupportY} from '../src/ground.js';
import {View} from '../src/view.js';
import {Pen,drawAnimal,drawPet,drawKid} from '../src/models.js';
import {drawDeer,drawBeetle,drawRabbit,drawBird,drawFish,drawWildlife} from '../src/wildview.js';
import {SPIT} from '../src/wildlife.js';

// The exact previous rendering emitters are pinned independently of the new anchor helpers.
const lerp = (a, b, t) => a + (b - a) * t;
const turnTo = (o, dir, k) => { const d = dir - (o.face ??= dir); o.face += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, k); return o.face; };
const DEER = [{ body: '#b0743f', belly: '#dcbc8c', dark: '#6b4226', rump: '#f6eeda', antler: '#eadcb4', spot: '#ecd9ae' }, { body: '#84706a', belly: '#ab9a90', dark: '#463836', rump: '#d9d2c6', antler: '#cfc8b6', spot: '#b3a69c' }];
// Evil's giant beetle: near-black segmented chitin, copper elytra with raised ridges and a sheen that shifts green to violet.
const BEETLE = { shell: '#272130', plate: '#3a3245', belly: '#1d1824', band: '#2e2738', leg: '#16131b', joint: '#4a3f57', elytra: '#7c4a22', edge: '#5a3318', ridge: '#c8843c', sheen: ['#3f9a86', '#7b5bbb'], eye: '#d2451e', horn: '#2f2838', flesh: '#b98a3e', fat: '#e3cf8a' };
// Legs front to back: hip z and how far the foot reaches forward (+) or back (-) when standing.
const BEETLE_LEGS = [[0.15, 0.55], [0.03, 0.05], [-0.1, -0.5]];
const BEETLE_HIP = 0.155; // hip height: femur, knee and tibia reach exactly down to the ground from here
const RABBIT = [{ body: '#b89c78', ear: '#d9a79a', dark: '#8a7257' }, { body: '#77706c', ear: '#a08880', dark: '#57504d' }];
const BIRDS = [[{ body: '#7a5a40', breast: '#e0582c', wing: '#4f3a2b', beak: '#e2ae46' }, { body: '#3f72c8', breast: '#f0a860', wing: '#2b4f96', beak: '#3a3340' }, { body: '#e0bb3a', breast: '#f6dd6a', wing: '#4a4034', beak: '#d9793a' }],
  [{ body: '#221f29', breast: '#2e2a37', wing: '#15131a', beak: '#9a94a0' }, { body: '#2b2630', breast: '#3b3340', wing: '#1b1820', beak: '#c9bfa8' }, { body: '#3a2b2e', breast: '#7a2a26', wing: '#1e181b', beak: '#9a94a0' }]];

function oldProps(p){const sim=this.sim;
    // Straw archery butts at the end of each parade ground, facing the town.
    for (const S of sim.sides) for (const b of sim.butts(S.s)) p.at(b.x, 0, b.y, S.s ? 0.9 : -0.9).box(0, 0.4, -0.12, 0.09, 0.8, 0.09, '#6b432a', 0.25).put('drum', 0, 0.72, 0, 0.72, 0.14, 0.72, '#d8c08a', Math.PI / 2).put('drum', 0, 0.72, 0.05, 0.46, 0.08, 0.46, S.s ? '#a33326' : '#2f5fa8', Math.PI / 2).put('drum', 0, 0.72, 0.08, 0.18, 0.06, 0.18, '#f6f1e2', Math.PI / 2);
    // Neutral camp remnants persist after the defenders are defeated.
    for(const c of sim.camps){p.at(c.x,0,c.y).box(0,.10,0,.72,.18,.72,'#514138').box(.65,.33,-.5,.76,.64,.65,'#69503a').put('pyr',.65,.86,-.5,.94,.48,.82,'#815740');if(!c.cleared)p.glow(0,.28,0,.23,.36,.23,'#ffad46');}
}
function oldTown(p,alpha,dt,t){const sim=this.sim;
    // Farm animals
    for (const a of sim.animals) {
      const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha); let turn = a.dir - (a.face ??= a.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.face += turn * Math.min(1, dt * 8);
      drawAnimal(p, a, x, 0, z, a.face, t);
      if(a.peck&&!a.moving&&a.wait>0){
        const pig=a.kind==='pig',pulse=Math.max(0,Math.sin(t*(pig?3:9)+a.id));
        // Two small flecks lift only while the snout/beak is actually at work.
        if(pulse>.42){const h=(1-pulse)*.11;
          p.at(x,groundY(sim.map.terrain,x,z)+.025,z,a.face);
          p.box(-.06,h,pig?.22:.10,pig?.055:.026,.022,pig?.046:.027,pig?'#6d5446':'#ad9869',.12)
            .box(.055,h*.75,pig?.25:.12,.031,.019,.034,pig?'#43392f':'#c2a572',.24);
        }
      }
    }
    // Town pets
    for (const a of sim.pets.list) {
      const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha); let turn = a.dir - (a.face ??= a.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.face += turn * Math.min(1, dt * 10);
      drawPet(p, a, x, 0, z, a.face, t);
      if (a.owner && a.state === 'nuzzle' && Math.random() < dt * 1.2) this.heart(x, a.kind === 'bat' ? 1.7 : 0.8, z, 0.045);
    }
    // Children at play (hidden ones are indoors and not drawn)
    for (const k of sim.civ.kids) if (k.state !== 'hide') {
      const x = lerp(k.px, k.x, alpha), z = lerp(k.py, k.y, alpha); let turn = k.dir - (k.face ??= k.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); k.face += turn * Math.min(1, dt * 12);
      drawKid(p, k, x, 0, z, k.face, t);
      if (k.it && k.state === 'play') p.at(x, 0.95 + Math.sin(t * 6 + k.id) * 0.05, z, t * 3).glow(0, 0, 0, 0.09, 0.09, 0.09, k.s ? '#ff6a32' : '#fcc84a'); // "it"
    }
}
function oldCarcass(p, c, life) {
  const C = c.kind === 'deer' ? DEER[c.homeSide ?? c.bank] : c.kind === 'beetle' ? BEETLE : RABBIT[c.homeSide ?? c.bank], k = 0.45 + 0.55 * c.meat / c.full, fade = Math.min(1, Math.max(0.2, (life - c.age) / 12));
  if (c.kind === 'beetle') { // on its back, domed shell to the ground, legs curled up; butchering prises the wing cases apart
    const open = (1 - c.meat / c.full) * 0.07;
    p.at(c.x, 0, c.y, c.dir, 1.4 * fade);
    for (const j of [-1, 1]) p.box(j * (0.066 + open), 0.07, -0.11, 0.13, 0.12, 0.42, C.elytra).box(j * (0.128 + open), 0.1, -0.11, 0.014, 0.06, 0.4, C.edge).box(j * (0.07 + open), 0.025, -0.11, 0.1, 0.03, 0.36, C.ridge);
    [[-0.05, 0.24, C.belly], [-0.15, 0.22, C.band], [-0.25, 0.17, C.belly]].forEach(([bz, bw, col]) => p.box(0, 0.16, bz, bw * k, 0.05, 0.095, col));
    p.box(0, 0.1, 0.14, 0.25, 0.14, 0.16, C.shell).box(0, 0.08, 0.27, 0.15, 0.1, 0.1, C.shell);
    for (const j of [-1, 1]) p.box(j * 0.05, 0.06, c.male ? 0.38 : 0.34, 0.03, 0.03, c.male ? 0.16 : 0.08, C.horn, 0, -j * 0.3);
    BEETLE_LEGS.forEach(([hz], i) => { for (const j of [-1, 1]) p.bend(j * 0.1, 0.17, hz, 0, 0, -j * (0.3 + i * 0.12)).box(j * 0.02, 0.07, 0, 0.03, 0.14, 0.03, C.leg).box(-j * 0.01, 0.16, 0, 0.03, 0.1, 0.03, C.leg, 0, 0, j * 0.9); });
    p.flat();
    if (k < 0.99) p.box(0, 0.14, -0.12, 0.04 + open * 2, 0.06, 0.28, C.flesh).box(0, 0.175, -0.05, 0.03 + open, 0.02, 0.1, C.fat);
  } else if (c.kind === 'deer') {
    p.at(c.x, 0, c.y, c.dir, 1.4 * fade).box(0, .11, 0, .24 * k + .06, .2, .56, C.body).box(.02, .2, 0, .16 * k, .04, .44, C.belly).box(0, .1, -.29, .15, .15, .05, C.rump).box(0, .09, .4, .12, .12, .3, C.body, 0, .5).box(.1, .08, .56, .12, .11, .2, C.body);
    for (const lz of [.2, -.2]) p.box(.24, .05, lz, .36, .06, .06, C.dark, 0, lz > 0 ? .3 : -.3);
    if (c.male) p.box(.16, .12, .68, .03, .03, .2, C.antler, 0, .6).box(.04, .12, .7, .03, .03, .2, C.antler, 0, -.4);
    if (k < 0.99) p.box(-.02, .17, -.06, .2, .1, .2, '#8f3422').box(0, .2, .05, .03, .1, .03, '#efe6cf');
  } else p.at(c.x, 0, c.y, c.dir, 1.6 * fade).put('blob', 0, .07, 0, .2, .13, .3, C.body).put('blob', .03, .06, .18, .13, .11, .15, C.body).box(.06, .04, .3, .04, .03, .16, C.ear).put('blob', 0, .07, -.17, .08, .08, .08, '#f6f1e4');
  p.box(0, .34, 0, .03, .5, .03, '#e6cb95', .3, 0, .25).box(-.06, .56, .07, .1, .1, .03, '#f6f4ea', .3, 0, .25); // the arrow
}
// A cooking fire with the meat turning over it. sp.turn only advances while the fire is fed, so a spit that is out stands still.
function oldSpit(view, p, sp, dt, t, lamps) {
  const m = Math.min(1, sp.raw / SPIT.cap), h = sp.heat, night = view.night || 0, lick = 0.75 + 0.25 * Math.sin(t * 13 + sp.id) * Math.sin(t * 7.3 + sp.id * 2);
  p.at(sp.x, 0, sp.y);
  for (let i = 0; i < 7; i++) { const a = i * 0.898 + sp.id; p.box(Math.cos(a) * .34, .05, Math.sin(a) * .3, .15, .1 + (i % 2) * .04, .14, i % 3 ? '#77716a' : '#5d5852', 0, a); }
  p.box(0, .06, 0, .44, .08, .09, '#3b2a20', 0, .5).box(0, .08, 0, .42, .08, .09, h > 0.3 ? '#2a1c16' : '#5a3a26', 0, -.7);
  for (const j of [-1, 1]) p.box(j * .5, .3, 0, .06, .6, .06, '#5a3a22').box(j * .5, .62, .05, .05, .12, .05, '#5a3a22', .5).box(j * .5, .62, -.05, .05, .12, .05, '#5a3a22', -.5);
  p.box(0, .58, 0, 1.22, .035, .035, '#2f2a2e').box(.64, .58, 0, .04, .16, .04, '#2f2a2e').box(.68, .5, 0, .1, .04, .04, '#5a3a22');
  if (m > 0) { const w = .22 + .4 * m; p.bend(0, .58, 0, sp.turn).put('blob', 0, 0, 0, w, .24, .24, '#8f3422').box(0, .09, 0, w * .7, .07, .13, '#c8694a').box(0, -.09, .02, w * .6, .06, .12, '#5d2416').box(w * .5, 0, .05, .12, .06, .06, '#efe6cf').box(-w * .5, 0, -.05, .1, .06, .06, '#b8552f'); p.flat(); }
  if (h > 0.04) {
    p.glow(0, .14 + .1 * h * lick, 0, .3 * h, .2 * h * lick + .06, .3 * h, '#ff7a22').glow(.03, .18 + .12 * h * lick, .02, .15 * h, .26 * h * lick, .15 * h, '#ffd05a');
    if (Math.random() < dt * 5 * h) view.bit({ x: sp.x + (Math.random() - .5) * .25, y: .25, z: sp.y + (Math.random() - .5) * .2, vy: 1.1, life: 0.45, c: Math.random() < .5 ? '#ffc23a' : '#ff6a1c', k: 'glow', size: 0.09 });
    if (Math.random() < dt * 3.2 * h) view.bit({ x: sp.x + (Math.random() - .5) * .2, y: .8, z: sp.y - .1, vy: .75, vx: .22, life: 2, c: m > 0 ? '#b8b2b6' : '#8d8890', size: 0.15 });
    lamps.push({ x: sp.x, y: .7, z: sp.y + .5, c: '#ff8a3a', power: h * (1.5 + night * 8) * lick });
  }
}

function oldWildlife(view, wild, p, alpha, dt, t, lamps) {
  const surface=z=>-.3+alpineWaterLevel(z)+(view.water?.position.y||0), night = view.night || 0;
  for (const a of wild.prey) {
    const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha), dir = turnTo(a, a.dir, dt * 10);
    if (a.kind === 'deer') drawDeer(p, a, x, 0, z, dir, t, dt); else if (a.kind === 'beetle') drawBeetle(p, a, x, 0, z, dir, t, dt); else drawRabbit(p, a, x, 0, z, dir, t);
  }
  for (const b of wild.birds) {
    let x = lerp(b.px, b.x, alpha), z = lerp(b.py, b.y, alpha), y = lerp(b.palt, b.alt, alpha);
    const top = b.grip > 0 && view.tops && view.tops.get(b.perch); // settle onto the tree as it is actually drawn
    if (top) { x = lerp(x, top[0], b.grip); y = lerp(y, top[1], b.grip); z = lerp(z, top[2], b.grip); }
    drawBird(p, b, x, y, z, turnTo(b, b.dir, dt * 10), t);
  }
  for(const f of wild.fish){
    const z=lerp(f.py,f.y,alpha),rise=lerp(f.psurface??f.surface??0,f.surface??0,alpha);
    drawFish(p,f,lerp(f.px,f.x,alpha),Math.min(0,lerp(f.palt??f.alt,f.alt,alpha)),z,t,surface(z),night,rise);
  }
  for (const c of wild.carcasses) oldCarcass(p, c, 150);
  for (const f of wild.feasts || []) if (f?.meat>0) {
    const u=f.u;
    p.at(lerp(u.px ?? u.x,u.x,alpha),0,lerp(u.py ?? u.y,u.y,alpha),u.dir).box(0,.75,-.27,.38,.28,.20,'#8f3422').box(0,.81,-.3,.22,.1,.12,'#c8694a').box(.22,.76,-.27,.13,.07,.07,'#efe6cf');
  }
  for (const sp of wild.spits) oldSpit(view, p, sp, dt, t, lamps);
  for (const a of wild.arrows) { // the same arrow the archers loose
    const k = Math.min(1, (a.age + alpha * 0.05) / a.life), len = Math.hypot(a.tx - a.x0, a.ty - a.y0) || 1;
    p.at(lerp(a.x0, a.tx, k), lerp(0.9, 0.35, k) + Math.sin(k * Math.PI) * 0.5, lerp(a.y0, a.ty, k), Math.atan2(a.tx - a.x0, a.ty - a.y0), 1, -Math.atan2(-0.55 + Math.cos(k * Math.PI) * Math.PI * 0.5, len));
    p.put('flat', 0, 0, 0, .06, .06, .55, '#e6cb95').put('flat', 0, 0, .28, .1, .1, .12, '#f6f4ea');
  }
  for (const r of wild.ripples) {
    const k = r.age / r.life, rad = 0.12 + r.age * 0.5, th = 0.012 + 0.05 * (1 - k), c = night > 0.5 ? '#3d5a86' : k < 0.5 ? '#b5d6f4' : '#7fa9da';
    p.at(r.x, surface(r.y)+.027, r.y);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; p.put('flat', Math.cos(a) * rad, 0, Math.sin(a) * rad, rad * 0.83, 0.01, th, c, 0, -a - Math.PI / 2); }
  }
}


const DT=.05,T=7.2,ALPHA=.37;
function penRecord(sim,draw,sampler,t=T){
  const commands=[],bits=[],hearts=[],lamps=[],b={};
  for(const k of ['box','blob','cone','pyr','drum','glow','flat','crystal'])
    b[k]={add(m,c){commands.push({k,m:m.toArray(),c:c.toArray()});}};
  const p=new Pen(b),v=Object.assign(Object.create(View.prototype),{
    sim,pen:p,t,night:.4,water:{position:{y:.012}},tops:new Map(),unitGroundSampler:sampler,
    bit:q=>bits.push(q),heart:(x,y,z,k)=>hearts.push({x,y,z,k})
  });
  for(const bird of sim.wild?.birds||[])if(bird.perch>=0)v.tops.set(bird.perch,[bird.perch%W+.5,groundY(sim.map.terrain,bird.perch%W+.5,(bird.perch/W|0)+.5)+1.4,(bird.perch/W|0)+.5]);
  draw(v,p,lamps,t);
  return {commands,bits,hearts,lamps};
}
function deltaStream(a,b,expected,otherExpected=expected){
  assert.equal(b.commands.length,a.commands.length);
  for(let i=0;i<a.commands.length;i++){
    const p=a.commands[i],q=b.commands[i],dy=typeof expected==='function'?expected(i):expected;
    assert.equal(q.k,p.k);assert.deepEqual(q.c,p.c);
    for(let j=0;j<16;j++)assert.ok(Math.abs(q.m[j]-p.m[j]-(j===13?dy:0))<1e-12,'one Y translation at slot '+i+' matrix '+j);
  }
  for(const kind of ['bits','hearts','lamps']){
    assert.equal(b[kind].length,a[kind].length);
    for(let i=0;i<a[kind].length;i++){const p=a[kind][i],q=b[kind][i];assert.ok(Math.abs(q.y-p.y-otherExpected)<1e-12,kind+' support');assert.deepEqual({...q,y:p.y},p);}
  }
}
const emptyWild=()=>({prey:[],birds:[],fish:[],carcasses:[],feasts:[],spits:[],arrows:[],ripples:[]});
const townFixture=(g,key,entity)=>Object.assign(Object.create(g),{animals:key==='animals'?[{...entity}]:[],pets:{list:key==='pets'?[{...entity}]:[]},civ:{kids:key==='kids'?[{...entity}]:[]}});
const propsFixture=(g,key,entity)=>Object.assign(Object.create(g),{camps:key==='camps'?[entity]:[],butts:s=>key==='butts'&&s===entity.s?[entity]:[]});
for(const seed of [1,7,19,47,73,99]){
  const g=new Sim({seed}),map=g.map;
  for(const s of [0,1]){g.place(s,'farm',1,true);g.place(s,'range',0,true);g.place(s,'dock',0,true);g.place(s,'navy',0,true);}
  g.stepAnimals(.05);g.pets.step(.05);g.civ.step(.05);
  let landSamples=0;
  for(let i=0;i<W*H;i++){
    const x=i%W+.31,z=(i/W|0)+.72;assert.equal(landActorSupportY(g,x,z),0);
    if(map.cells[i]===WATER&&!g.pierBuilt[i]&&!map.bridge[i])assert.equal(landActorSupportY(g,x,z,()=>{throw Error('waterbed sampled as terrestrial terrain');}),0);
    if(map.bridge[i]||map.isle[i])assert.equal(landActorSupportY(g,x,z,()=>{throw Error('absolute deck sampled as land');}),.14);
  }
  let families=0;const previousRand=Math.random;Math.random=()=>.01;
  try{
    for(const [key,entities] of [['animals',g.animals],['pets',g.pets.list],['kids',g.civ.kids]]){
      assert.ok(entities.length,key);
      for(const raw of entities){
        if(key==='kids'&&raw.state==='hide')continue;
        const entity={...raw};
        // Exercise the actual peck fleck/id marker/heart path on real seeded animals.
        if(key==='animals')Object.assign(entity,{peck:1,moving:0,wait:1});
        if(key==='pets')Object.assign(entity,{owner:1,state:'nuzzle'});
        if(key==='kids')Object.assign(entity,{it:true,state:'play'});
        // Interpolate a subcell instead of implicitly sampling the endpoint.
        entity.px=entity.x-.10;entity.py=entity.y+.05;
        const x=lerp(entity.px,entity.x,ALPHA),z=lerp(entity.py,entity.y,ALPHA);
        // Keep a real farm fleck active at a known moment.
        const t=key==='animals'?(Math.PI/2-entity.id+(Math.PI*2*8))/(entity.kind==='pig'?3:9):T;
        const before=penRecord(townFixture(g,key,entity),(v,p,l,t)=>oldTown.call(v,p,ALPHA,DT,t),undefined,t);
        const after=penRecord(townFixture(g,key,entity),(v,p,l,t)=>v.renderTownAnimals(p,ALPHA,DT,t),undefined,t);
        assert.deepEqual(after,before,'town legacy '+seed+' '+key+' '+entity.kind);
        let calls=0;
        const raised=penRecord(townFixture(g,key,entity),(v,p,l,t)=>v.renderTownAnimals(p,ALPHA,DT,t),(terrain,a,b)=>{assert.equal(terrain,map.terrain);assert.equal(a,x);assert.equal(b,z);calls++;return 1;},t);
        const expected=entity.kind==='bat'?0:landActorSupportY(g,x,z,()=>1);
        const fleck=key==='animals'?groundY(map.terrain,x,z):0;
        deltaStream(after,raised,i=>key==='animals'&&i>=after.commands.length-2?expected-fleck:expected,expected);
        assert.equal(calls,entity.kind==='bat'?0:1,'ground actor sampled once, flying bat never');families++;
      }
    }
    for(const [key,entities] of [['camps',g.camps],['butts',[0,1].flatMap(s=>g.butts(s).map(b=>({...b,s})))]]){
      assert.ok(entities.length,key);
      for(const entity of entities){
        const before=penRecord(propsFixture(g,key,entity),(v,p)=>oldProps.call(v,p));
        const after=penRecord(propsFixture(g,key,entity),(v,p)=>v.renderCampProps(p));
        assert.deepEqual(after,before,'camp/target old emitter parity');
        const raised=penRecord(propsFixture(g,key,entity),(v,p)=>v.renderCampProps(p),()=>1);
        deltaStream(after,raised,landActorSupportY(g,entity.x,entity.y,()=>1));families++;
      }
    }

    const prey=g.wild.prey.filter(a=>['deer','beetle','rabbit'].includes(a.kind));
    const workers=g.units.filter(u=>u.type==='worker');
    const cases=[
      ...prey.map(a=>['prey',a,true]),
      ...g.wild.birds.slice(0,3).map(a=>['birds',a,false]),...g.wild.fish.slice(0,3).map(a=>['fish',a,false]),
      ...['deer','beetle','rabbit'].map(kind=>{const a=prey.find(a=>a.kind===kind);assert.ok(a);return ['carcasses',{...a,meat:5,full:kind==='rabbit'?8:24,age:3},true];}),
      ['feasts',{u:workers[0],meat:5},true],
      ...[0,1].map(s=>{const p=g.feastCenter(s);return ['spits',{id:18+s,s,x:p.x,y:p.y,raw:8,heat:.8,turn:.4,island:true},true];}),
      ['arrows',{x0:70,y0:30,tx:72,ty:31,age:.2,life:.7},false],
      ['ripples',{x:g.wild.fish[0].x,y:g.wild.fish[0].y,age:.3,life:1.4},false]
    ];
    for(const [key,entity,onLand] of cases){
      const make=()=>{const w=emptyWild();w[key]=[structuredClone(entity)];return w;};
      const before=penRecord(g,(v,p,lamps)=>oldWildlife(v,make(),p,ALPHA,DT,T,lamps));
      const after=penRecord(g,(v,p,lamps)=>drawWildlife(v,make(),p,ALPHA,DT,T,lamps));
      assert.deepEqual(after,before,'wildlife legacy '+seed+' '+key);
      let calls=0;
      const raised=penRecord(g,(v,p,lamps)=>drawWildlife(v,make(),p,ALPHA,DT,T,lamps),()=>{calls++;return 1;});
      const x=key==='feasts'?lerp(entity.u.px??entity.u.x,entity.u.x,ALPHA):key==='prey'?lerp(entity.px,entity.x,ALPHA):entity.x,
        z=key==='feasts'?lerp(entity.u.py??entity.u.y,entity.u.y,ALPHA):key==='prey'?lerp(entity.py,entity.y,ALPHA):entity.y;
      const expected=onLand?landActorSupportY(g,x,z,()=>1):0;
      deltaStream(after,raised,expected);
      if(!onLand)assert.equal(calls,0,'air/water/projectile sampler excluded');
      else if(calls){assert.equal(calls,1);landSamples++;}
      assert.ok(after.commands.length);families++;
    }
  }finally{Math.random=previousRand;}
  console.log({seed,cellParity:W*H,rawStreams:families,landSamples});
}
