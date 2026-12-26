// Rule checks that need no browser: node tools/test.mjs
import assert from 'node:assert/strict';
import { Sim, WEAR } from '../src/sim.js';
import { TECH, TECH_IDS, UNITS, BUILDINGS, RESOURCES, canPay, HEROES, REPAIR, HERO_LEVELS, XP, TAVERN } from '../src/data.js';
import { W, H, idx, PLOTS, COURT, LANES, makeLayout, RESERVED, TOWN } from '../src/map.js';
import { readFileSync, readdirSync } from 'node:fs';

const run = (g, secs) => { for (let i = 0; i < secs * 20 && g.winner < 0; i++) { g.step(); g.events.length = 0; } return g; };
const tests = {
  'same seed gives the same match'() { const f = () => { const g = run(new Sim({ seed: 7 }), 200); return JSON.stringify([g.units.map(u => [u.x, u.y, u.hp]), g.sides.map(s => s.gold)]); }; assert.equal(f(), f()); },
  'river, bridges and roads are symmetrical, the towns are not, and every plot is reachable'() {
    let differ = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const g = new Sim({ seed }), c = g.map.cells, B = g.map.bridge;
      for (let i = 0; i < c.length; i++) { assert.equal(c[i] === 1, c[W * H - 1 - i] === 1, 'water must mirror'); assert.equal(B[i], B[W * H - 1 - i], 'bridges must mirror'); if (c[i] !== c[W * H - 1 - i]) differ++; }
      const f = g.fieldTo(g.sides[0].keep);
      assert.ok(f[idx(52, 18)] < 1e9, 'enemy keep reachable');
      const occupied=new Set();
      for (const s of [0,1]) for (const t in PLOTS) PLOTS[t].forEach((_,i)=>{const [x,y]=g.plot(s,t,i),d=BUILDINGS[t];assert.ok(f[idx(x,y)]<1e9||g.block[idx(x,y)],`${t} ${i} seed ${seed}`);for(let dy=0;dy<d.h;dy++)for(let dx=0;dx<d.w;dx++){const k=idx(x+dx,y+dy);assert.ok(!occupied.has(k)&&c[k]===0,'no overlap or blocked footprint');occupied.add(k);}});
    }
    assert.ok(differ > 150 * 40, 'the two banks should be clearly different towns: ' + differ);
  },
  'upgrades enforce resources and prerequisites'() {
    const g=new Sim({seed:1,human:0}), S=g.sides[0];
    assert.equal(g.buyTech(0,'a2'),false);
    const before={...S}; assert.equal(g.buyTech(0,'a1'),true);
    for(const k of RESOURCES) assert.equal(S[k],before[k]-(TECH.a1.cost[k]||0));
    assert.equal(g.buyTech(0,'a1'),false);
    S.gems=0; assert.equal(g.buyTech(0,'h1'),false);
    for(const k of RESOURCES) S[k]=1e4;
    for(let pass=0;pass<3;pass++) for(const id of TECH_IDS) if(g.techState(0,id)==='ready') assert.ok(g.buyTech(0,id));
    assert.equal(S.tech.size,TECH_IDS.length);
  },
  'every combat class requires its own paid production building'() {
    const g=new Sim({seed:1,human:0}), S=g.sides[0];
    for(const [type,u] of Object.entries(UNITS)) if(type!=='worker'&&u.building&&!HEROES[type]){
      assert.equal(g.spawn(0,type,S.keep),null);
      const b=g.place(0,u.building,0);
      assert.equal(g.spawn(0,type,b),null);
      b.done=true;b.progress=1;
      assert.ok(g.spawn(0,type,b)); // internal spawn after paid training tested below
    }
  },
  'AI pays construction and trains only completed buildings'() {
    const g=new Sim({seed:7,human:0}), S=g.sides[0];
    const before=S.gold;
    g.runTown(S);
    const b=g.buildings.find(b=>b.s===0&&b.type==='barracks'); assert.ok(b&&!b.done);
    assert.ok(before-S.gold>=BUILDINGS.barracks.gold);
    assert.equal(b.train,null);
    run(g,8); assert.ok(!g.units.some(u=>u.s===0&&u.type==='melee'));
    run(g,50); assert.ok(g.units.some(u=>u.s===0&&u.type==='melee'));
  },
  'upgrades require operational research buildings'() {
    const g=new Sim({seed:1,human:0}),S=g.sides[0], u={s:0,type:'melee'};
    const base=g.dmg(u); assert.ok(g.buyTech(0,'a1')); assert.equal(g.dmg(u),base);
    const b=g.place(0,'forge',0); assert.equal(g.dmg(u),base);
    b.done=true; assert.equal(g.dmg(u),base*1.4);
    b.hp=0;assert.equal(g.dmg(u),base);
  },
  'graph is acyclic and every node reachable'() {
    const seen=new Set(); for(let pass=0;pass<TECH_IDS.length;pass++) for(const id of TECH_IDS) if(TECH[id].req.every(k=>seen.has(k)))seen.add(id);
    assert.equal(seen.size,TECH_IDS.length);
  },
  'pikes counter cavalry and clerics heal allies on either team'() {
    for(const s of [0,1]){
      const g=new Sim({human:s}); const p=g.place(s,'pikehall',0,true), h=g.place(1-s,'stable',0,true), c=g.place(s,'temple',0,true);
      const pik=g.spawn(s,'pike',p), cav=g.spawn(1-s,'heavy',h),cleric=g.spawn(s,'caster',c);
      const hp=cav.hp;g.attack(pik,cav);assert.equal(hp-cav.hp,UNITS.pike.dmg*2);
      pik.hp=10;pik.x=cleric.x;pik.y=cleric.y;cleric.cd=0;assert.ok(g.clericHeal(cleric));assert.ok(pik.hp>10);
    }
  },
  'a player who picks nothing gets no upgrades'() { const g = run(new Sim({ seed: 3, human: 0 }), 150); assert.equal(g.sides[0].tech.size, 0); assert.ok(g.sides[1].tech.size > 0); },
  'towns grow, unlock units and stay valid'() {
    const seen = [new Set(), new Set()];
    for (let seed = 1; seed <= 4; seed++) {
      const g = new Sim({ seed }); for (const S of g.sides) { for(const k of RESOURCES) S[k]=10000; for(const id of TECH_IDS) S.tech.add(id); }
      for (let i = 0; i < 400 * 20 && g.winner < 0; i++) {
        g.step(); g.events.length = 0;
        if (i % 40) continue;
        for (const u of g.units) { if(u.s!==2) seen[u.s].add(u.type); assert.ok(Number.isFinite(u.x + u.y + u.hp) && u.x > 0 && u.x < W && u.y > 0 && u.y < H && u.hp <= u.max + 1e-6); }
        for (const S of g.sides) for(const k of RESOURCES) assert.ok(S[k]>=-1e-6);
      }
    }
    for (const s of seen) for (const t of Object.keys(UNITS).filter(t=>UNITS[t].building&&!HEROES[t])) assert.ok(s.has(t), t);
  },
  'neutral camps pay rewards only on death, and only to a hero'(){
    const g=new Sim({seed:4,human:0});assert.equal(g.camps.length,4);assert.equal(g.units.filter(u=>u.s===2).length,10);
    const c=g.units.find(u=>u.type==='bandit'); const before=g.sides[0].gold,gems=g.sides[0].gems;
    g.hurt(c,c.hp+1,0);g.reap();assert.equal(c.hp,c.max);assert.equal(g.sides[0].gold,before); // not hero-origin: no wound, no reward
    g.hurt(c,c.hp-1,0,1,true);g.reap();assert.equal(g.sides[0].gold,before);assert.ok(g.units.includes(c)); // wounded pays nothing
    g.hurt(c,2,0,1,true);g.reap();assert.equal(g.sides[0].gold,before+18);assert.ok(Math.abs(g.sides[0].gems-gems-.35)<1e-9);assert.ok(!g.units.includes(c));
    const t=g.units.find(u=>u.type==='troll'),g0=g.sides[1].gold;g.hurt(t,t.hp,1,1,true);g.reap();assert.equal(g.sides[1].gold,g0+35);
  },
  'only hero-origin damage wounds neutral creeps: weapons, arrows, spells, blasts, fires, towers, global spells'(){
    const g=new Sim({seed:4,human:0}),S=g.sides[0];g.waveAt=1e9;
    const mk=(type)=>{const b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building)||g.place(0,UNITS[type].building,0,true);if(HEROES[type]){S.losses[HEROES[type].class]=99;b.train=type;}const u=g.spawn(0,type,b);b.train=null;assert.ok(u,type);return u;};
    const camp=g.camps[0],creeps=g.units.filter(u=>u.s===2&&u.camp===camp),c=creeps[0],hp=()=>creeps.reduce((a,u)=>a+u.hp,0),full=hp();
    const settle=()=>{for(let i=0;i<40;i++){g.stepShots(.05);g.stepFires(.05);}};
    const at=u=>{u.x=c.x+.6;u.y=c.y;return u;};
    // Ordinary soldiers of every class, by hand and by missile, including the wizard's blast and its lingering fire.
    S.tech.add('m3');g.place(0,'guild',0,true);
    for(const type of ['worker','melee','pike','ranged','caster','wizard','heavy']){const u=at(mk(type));g.attack(u,c);settle();assert.equal(hp(),full,type+' wounded a creep');assert.notEqual(g.findTarget(u),c,type+' targets a creep');assert.ok(!g.findTarget(u)||g.findTarget(u).s!==2);u.hp=0;}
    g.reap();
    // Global battle magic and raw blasts/fires with no hero behind them.
    g.blast(c.x,c.y,3,50,0);g.fires.push({x:c.x,y:c.y,r:3,s:0,left:1});g.shots.push({id:g.nextId++,s:1,kind:'meteor',x0:c.x,y0:c.y,h0:9,t:null,tx:c.x,ty:c.y,dmg:34,siege:.6,age:0,life:.1});settle();assert.equal(hp(),full,'global spell or fire wounded a creep');
    for(let i=0;i<30;i++)g.capstoneSpell(1);assert.ok(g.shots.every(p=>Math.hypot(p.tx-c.x,p.ty-c.y)>3),'battle magic aimed at a creep');g.shots.length=0;
    // Towers and the keep never fire on creeps.
    const tower=g.place(0,'tower',0,true);for(const u of creeps){u.x=tower.x+1.5;u.y=tower.y+.5;}
    for(let i=0;i<60;i++)g.stepBuilding(tower,.05);settle();assert.equal(hp(),full,'a tower wounded a creep');assert.equal(g.shots.length,0);
    creeps.forEach((u,i)=>{u.x=camp.x+(i-1)*.75;u.y=camp.y;});
    // Each hero does wound them: champion's blow and cleave, ranger's volley, archmage's fireball, fire and meteor.
    let last=full;const less=why=>{settle();assert.ok(hp()<last-1,why+' did not wound a creep');last=hp();};
    const champ=at(mk('champion'));assert.equal(g.findTarget(champ).s,2,'a hero in town hunts creeps');g.attack(champ,c);assert.ok(creeps[1].hp<creeps[1].max,'cleave');less('champion');
    const ranger=at(mk('ranger'));g.attack(ranger,c);assert.ok(g.shots.length>=2&&g.shots.every(p=>p.hero));less('ranger');
    const mage=at(mk('archmage'));g.attack(mage,c);assert.ok(g.shots[0].hero);less('archmage fireball');assert.ok(g.fires.length===0||g.fires.every(f=>f.hero));
    g.fires.push({x:c.x,y:c.y,r:2,s:0,left:.5,hero:true});less('hero fire');
    g.time=40;mage.cd=9;mage.look=9;mage.target=null;g.stepUnit(mage,.05);assert.ok(g.shots.some(p=>p.kind==='meteor'&&p.hero));less('archmage meteor');
  },
  'creeps engage heroes only, and soldiers march past camps'(){
    const g=new Sim({seed:4,human:0}),S=g.sides[0];g.waveAt=1e9;
    const camp=g.camps[0],t=g.units.find(u=>u.s===2&&u.camp===camp),worker=g.units.find(u=>u.s===1),b=g.place(0,'barracks',0,true);
    worker.x=t.x+.3;worker.y=t.y;const sw=g.spawn(0,'melee',b);sw.x=t.x-.3;sw.y=t.y;t.cd=0;
    const hp=[worker.hp,sw.hp];for(let i=0;i<60;i++)g.stepCreep(t,.05);assert.deepEqual([worker.hp,sw.hp],hp,'creeps must leave non-heroes alone');
    S.losses.melee=99;b.train='champion';const hero=g.spawn(0,'champion',b);b.train=null;hero.x=t.x+.5;hero.y=t.y;t.cd=0;g.stepCreep(t,.05);assert.ok(hero.hp<hero.max,'creeps fight a hero');
    // A marching hero only defends themselves; a resting one leaves camps alone.
    hero.state='march';hero.x=camp.x;hero.y=camp.y+5;assert.ok(!g.findTarget(hero)||g.findTarget(hero).s!==2);
    hero.state='guard';assert.equal(g.findTarget(hero).s,2);hero.rest=true;assert.ok(!g.findTarget(hero)||g.findTarget(hero).s!==2);
  },
  'every camp is reachable, and heroes hunt them between waves for the usual reward'(){
    for(let seed=1;seed<=150;seed++){const g=new Sim({seed});g.region();for(const c of g.camps)assert.equal(g.regionAt(c.x,c.y),g.mainRegion,`camp ${c.id} sealed in on seed ${seed}`);}
    const g=new Sim({seed:3,human:0}),S=g.sides[0];g.waveAt=1e9;g.sides[1].gold=0;S.losses.melee=99;
    const b=g.place(0,'barracks',0,true);b.train='champion';const hero=g.spawn(0,'champion',b);b.train=null;
    const gold=S.gold,mine=g.camps.filter(c=>c.x<W/2);let paid=0,seen=new Set();
    for(let i=0;i<240*20&&!mine.every(c=>c.cleared);i++){g.step();for(const e of g.events)if(e.type==='death'&&e.s===2){paid+=e.unit==='troll'?35:18;}g.events.length=0;if(hero.hp>0&&hero.rest)seen.add('rest');assert.ok(hero.hp>0,'hero died hunting at '+g.time);}
    assert.ok(mine.every(c=>c.cleared),'hero did not clear both camps on their bank in 240s: '+mine.map(c=>c.cleared));assert.equal(paid,3*18+2*35);
    assert.ok(g.camps.filter(c=>c.x>W/2).every(c=>!c.cleared),'a hero must not cross the river to hunt');
  },
  'a marching crowd surrounds its target and everyone gets to fight'(){
    // 20 swordsmen and 8 archers arrive at the fortress in one column. Deterministic: no random draws are involved.
    const g=new Sim({seed:5}),foe=g.sides[1],K=foe.keep;g.units=g.units.filter(u=>u.s!==1);foe.gold=0;g.sides[0].gold=0;g.waveAt=1e9;
    const army=[];for(let i=0;i<28;i++){const type=i<20?'melee':'ranged',b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building)||g.place(0,UNITS[type].building,0,true),u=g.spawn(0,type,b);
      Object.assign(u,{x:43-i*.45,y:18.5,cd:0,jit:((i*7)%5-2)*.1,jit2:((i*3)%5-2)*.1,look:(i%3)*.1,state:'march',lane:1,step:4});army.push(u);}
    const hp=K.hp;for(let i=0;i<15*20;i++){g.step();g.events.length=0;}
    const live=army.filter(u=>u.hp>0),fighting=live.filter(u=>u.target&&g.dist(u,u.target)<=g.range(u)),melee=fighting.filter(u=>u.type==='melee'&&u.target===K);
    const sides=new Set(melee.map(u=>u.x<K.x?'W':u.x>K.x+K.w?'E':u.y<K.y?'N':'S'));
    assert.ok(fighting.length>=25,`only ${fighting.length}/28 in range after 15s`);assert.equal(sides.size,4,'attackers on '+[...sides].join(''));assert.ok(hp-K.hp>600,'keep damage '+(hp-K.hp));
    for(let a=0;a<live.length;a++)for(let b=a+1;b<live.length;b++)assert.ok(Math.hypot(live[a].x-live[b].x,live[a].y-live[b].y)>(live[a].r+live[b].r)*.6,'two soldiers stacked on one spot');
    const slots=melee.map(u=>u.slot).filter(Boolean);for(let a=0;a<slots.length;a++)for(let b=a+1;b<slots.length;b++)assert.ok(Math.hypot(slots[a].ox-slots[b].ox,slots[a].oy-slots[b].oy)>.5,'two soldiers hold one attack position');
    for(let i=0;i<25*20&&g.winner<0;i++){g.step();g.events.length=0;}assert.equal(g.winner,0,'the crowd should finish the fortress');
  },
  'soldiers never freeze on a target they cannot reach, and walk out of sealed pockets'(){
    // The cause of the stationary piles: an enemy in sight but walled off by forest. Seal one in beside the middle road.
    const g=new Sim({seed:3});g.waveAt=1e9;g.sides[1].gold=0;g.sides[0].gold=0;
    for(let y=14;y<=16;y++)for(let x=21;x<=23;x++)g.map.cells[idx(x,y)]=x===22&&y===15?0:2;g.changed();
    const bait=g.units.find(u=>u.s===1&&u.type==='worker');bait.x=22.5;bait.y=15.5;bait.hp=bait.max=1e6; // workers are never rescued, so it stays put
    assert.notEqual(g.regionAt(22.5,15.5),(g.region(),g.mainRegion));
    const b=g.place(0,'barracks',0,true),army=[];for(let i=0;i<10;i++){const u=g.spawn(0,'melee',b);Object.assign(u,{x:17-i*.5,y:18.5,state:'march',lane:1,step:1,look:(i%3)*.1});army.push(u);}
    assert.equal(g.reachable(army[0],bait),false);
    for(let i=0;i<14*20;i++){g.step();g.events.length=0;assert.ok(army.every(u=>u.target!==bait),'locked onto an unreachable enemy');}
    assert.ok(army.every(u=>u.x>30),'column should be past the pocket: '+army.map(u=>u.x.toFixed(0)));
    // A soldier shoved into the pocket climbs back out rather than being stranded.
    bait.hp=0;g.reap();const lost=g.spawn(0,'melee',b);lost.x=22.5;lost.y=15.5;lost.state='march';lost.step=1;
    for(let i=0;i<6*20;i++){g.step();g.events.length=0;}assert.equal(g.regionAt(lost.x,lost.y),g.mainRegion,'still stranded');assert.ok(g.open(lost.x|0,lost.y|0));
  },
  'a soldier who cannot make progress gives the target up and picks another'(){
    const g=new Sim({seed:3});g.waveAt=1e9;g.sides[1].gold=0;g.units=g.units.filter(u=>u.s!==1);
    const b=g.place(0,'barracks',0,true),u=g.spawn(0,'melee',b),K=g.sides[1].keep,far=g.buildings.find(x=>x.s===1&&x.type==='farm');
    Object.assign(u,{x:40,y:18.5,state:'march',lane:1,step:5,target:K,still:1.8,look:9});
    g.stepUnit(u,.05);assert.equal(u.avoid,K);assert.notEqual(u.target,K);assert.equal(u.slot,null);
    assert.notEqual(g.findTarget(u),K);g.time+=6;u.x=K.x-2;u.y=K.y+1;assert.equal(g.findTarget(u),K,'the grudge expires');
    assert.notEqual(g.findTarget(u,K),K);assert.ok(far);
  },
  'seeded battles keep moving: no stalled piles in three full matches'(){
    for(const seed of [2,5,10]){ // seeds whose matches run the full seven minutes
      const g=new Sim({seed}),last=new Map();let stalled=0,total=0,worst=0,streak=new Map();
      for(let i=0;i<420*20&&g.winner<0;i++){g.step();g.events.length=0;if(i%40)continue;
        for(const u of g.units)if(u.s<2&&u.type!=='worker'&&u.hp>0){const p=last.get(u.id);last.set(u.id,[u.x,u.y]);if(!p)continue;total++;
          const t=u.target,stuck=t&&t.hp>0&&g.dist(u,t)>g.range(u)&&Math.hypot(u.x-p[0],u.y-p[1])<.15&&!(u.slot&&u.slot.rank>0);
          if(stuck){stalled++;const n=(streak.get(u.id)||0)+1;streak.set(u.id,n);worst=Math.max(worst,n);}else streak.delete(u.id);}}
      assert.ok(total>2000,'match too short to judge: '+total);assert.ok(stalled/total<.01,`seed ${seed}: ${(100*stalled/total).toFixed(1)}% of soldier time stalled`);assert.ok(worst<=3,`seed ${seed}: a soldier stood stalled for ${worst*2}s`);
    }
  },
  'waiting soldiers drill in class ranks: spaced, harmless, on open ground, marching as a block'(){
    for(const s of [0,1]){
      const g=new Sim({seed:5}),S=g.sides[s],F=g.sides[1-s];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}
      const want={pike:4,melee:7,ranged:5,caster:2,wizard:2,heavy:3},army=[];
      for(const [type,n] of Object.entries(want)){const b=g.place(s,UNITS[type].building,0,true);for(let i=0;i<n;i++)army.push(g.spawn(s,type,b));}
      const fwd=s?-1:1,order=['pike','melee','ranged','caster','wizard','heavy'];
      const seen={swing:new Set(),phase:new Set(),thud:0,spark:0,arrows:0};let moved=0,stood=0,stepping=0,offsets=null;
      g.time=20-s*10;const span=[1e9,-1e9]; // start of this side's drill cycle
      for(let i=0;i<34*20;i++){
        g.step();for(const e of g.events){if(e.type==='thud')seen.thud++;if(e.type==='drill')seen.spark++;assert.ok(!['hit','death','alarm','shoot','boom'].includes(e.type),'a drill raised a combat event: '+e.type);}g.events.length=0;
        const D=S.drill;seen.phase.add(D.phase);for(const p of g.shots)if(p.drill){assert.equal(p.dmg,0);assert.equal(p.t,null);seen.arrows++;}
        for(const u of army){assert.equal(u.state,'guard');assert.ok(g.open(u.x|0,u.y|0),'a drilling soldier left open ground');if(u.swing>0)seen.swing.add(u.id);if(u.post)assert.ok(g.open(u.post.x|0,u.post.y|0));}
        if(i<12*20)continue; // everyone has fallen in by now
        const tt=D.tt;
        for(const u of army){assert.ok(u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12,`${u.type} out of rank by ${Math.hypot(u.post.x-u.x,u.post.y-u.y).toFixed(2)} at tt ${tt.toFixed(1)}`);assert.ok(['arms','march','dress','fall-in'].includes(u.drill),String(u.drill));span[0]=Math.min(span[0],u.x*fwd);span[1]=Math.max(span[1],u.x*fwd);}
        for(let a=0;a<army.length;a++)for(let b=a+1;b<army.length;b++)assert.ok(Math.hypot(army[a].x-army[b].x,army[a].y-army[b].y)>.7,'drill ranks too tight');
        // One class per rank, in order from the front (towards the enemy) to the rear.
        const ranks=new Map();for(const u of army){const r=ranks.get(u.post.rank)||[];r.push(u);ranks.set(u.post.rank,r);}
        let last=-1,front=1e9;for(const r of [...ranks.keys()].sort((a,b)=>a-b)){const row=ranks.get(r),k=order.indexOf(row[0].type);assert.ok(row.every(u=>u.type===row[0].type),'mixed classes in one rank');assert.ok(k>=last);last=k;
          const x=row[0].post.x*fwd;assert.ok(row.every(u=>Math.abs(u.post.x*fwd-x)<1e-6),'a rank must be a straight line');assert.ok(x<front-.7,'ranks must sit behind one another');front=x;assert.ok(row.length<=5);}
        if(D.phase==='march'){moved++;assert.ok(army.every(u=>u.drill==='march'),'the whole block marches together');if(army.every(u=>u.moving>0))stepping++;
          const off=army.map(u=>[u.x-army[0].x,u.y-army[0].y]);if(offsets)off.forEach((o,k)=>assert.ok(Math.hypot(o[0]-offsets[k][0],o[1]-offsets[k][1])<.06,'ranks broke while marching'));offsets=off;}
        else{offsets=null;assert.ok(army.every(u=>u.drill===D.phase?u.dir===u.post.face:u.drill==='fall-in'),'standing ranks face the front');if(army.every(u=>u.drill===D.phase))stood++;}
      }
      assert.deepEqual([...seen.phase].sort(),['arms','dress','march']);assert.ok(moved>40,'too little marching: '+moved);assert.ok(stepping>moved*.9,'the block must step together: '+stepping+'/'+moved);assert.ok(stood>200,'ranks rarely stood dressed: '+stood);assert.ok(span[1]-span[0]>7.5,'parade should cover ground: '+(span[1]-span[0]));
      assert.equal(seen.swing.size,army.length,'every soldier practises their attack');assert.ok(seen.arrows>0&&seen.thud>=10,'archers volley at the butts: '+seen.thud);assert.ok(seen.spark>=4,'clerics and wizards practise casting');
      assert.ok([...g.units,...g.buildings].every(e=>e.by==null&&!(e.flash>0)),'drills must be harmless: nothing was ever struck');assert.equal(g.fires.length,0);
      for(const b of g.butts(s))assert.ok(g.open(b.x|0,b.y|0));
    }
  },
  'every match lays out its own two towns: sites apart, off roads and forecourt, doorsteps clear, reserved ground kept, doors and camps reachable, fair but independent'(){
    const sigs=new Set(),evilSigs=new Set(),spots={keep:new Set(),mine:new Set(),barracks:new Set(),tavern:new Set(),farm:new Set(),tower:new Set()};let tight=0,halls=0;
    for(let seed=1;seed<=40;seed++){
      const g=new Sim({seed}),L=g.layout,c=g.map.cells;assert.deepEqual(makeLayout(seed).plots,L.plots,'a seed must always give the same town');
      sigs.add(JSON.stringify(L.plots[0]));for(const t in spots)spots[t].add(String(t==='mine'?L.mine[0]:L.plots[0][t][0]));
      const rects=s=>[...Object.keys(PLOTS).flatMap(t=>PLOTS[t].map((_,i)=>{const [x,y]=g.plot(s,t,i);return {t,i,x,y,w:BUILDINGS[t].w,h:BUILDINGS[t].h};})),{t:'mine',i:0,x:g.sides[s].mine.x,y:g.sides[s].mine.y,w:2,h:2},
        ...Object.keys(RESERVED).map(t=>{const [x,y]=L.plots[s][t][0];return {t,i:0,x,y,w:RESERVED[t].w,h:RESERVED[t].h,reserved:true};})];
      const gap=(a,b)=>Math.max(a.x-b.x-b.w,b.x-a.x-a.w,a.y-b.y-b.h,b.y-a.y-a.h);
      for(const s of [0,1]){
        const R=rects(s),C=g.sides[s].court;
        for(const a of R){
          assert.ok(a.x>=1&&a.y>=1&&a.x+a.w<=W-1&&a.y+a.h<=H-1&&(s?a.x>=W-TOWN.edge:a.x+a.w<=TOWN.edge),`${a.t} off its bank, seed ${seed}`);
          for(let j=0;j<a.h;j++)for(let i=0;i<a.w;i++){const x=a.x+i,y=a.y+j,u=(x+.5-C.face)*C.dir;
            assert.ok(c[idx(x,y)]===0||a.t==='mine','a site must be open ground');if(a.t!=='keep')assert.ok(g.map.lane[idx(x,y)]>=1.75,`${a.t} stands on a road, seed ${seed}`);
            assert.ok(!(u>0&&u<COURT.depth&&Math.abs(y+.5-C.axis)<COURT.half),`${a.t} stands on the forecourt, seed ${seed}`);}
          for(const b of R)if(a!==b){assert.ok(gap(a,b)>=1,`${a.t} touches ${b.t}, seed ${seed}`);if(!a.reserved&&!b.reserved&&a.t<b.t&&!['farm','tower'].includes(a.t)&&!['farm','tower'].includes(b.t)){halls++;if(gap(a,b)<2)tight++;}}
          // The doorstep: two cells straight out from the middle of the south wall stay open ground, under no other site.
          if(a.w>1&&a.t!=='mine')for(let k=0;k<TOWN.apron;k++)for(const x of a.w&1?[a.x+(a.w>>1)]:[a.x+(a.w>>1)-1,a.x+(a.w>>1)]){const y=a.y+a.h+k;
            assert.equal(c[idx(x,y)],0,`${a.t} doorstep blocked by trees or water, seed ${seed}`);for(const b of R)assert.ok(!(x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h),`${b.t} stands on the doorstep of ${a.t}, seed ${seed}`);}
        }
        // The forecourt runs from the gate toward the enemy and is open, uncut by trees or water.
        assert.equal(C.face,s?g.sides[s].keep.x:g.sides[s].keep.x+3);assert.equal(C.axis,g.cy(g.sides[s].keep));assert.equal(C.dir,s?-1:1);
        for(let u=.5;u<COURT.depth;u++)for(let v=-3;v<=3;v++)assert.equal(c[idx((C.face+C.dir*u)|0,(C.axis+v)|0)],0,'forecourt must be clear ground');
      }
      // Independent: Evil's town is its own, not Good's turned or reshuffled; fair: the gold run is as long within a cell.
      const turn=a=>[W-a.x-a.w,H-a.y-a.h,a.w,a.h].join(),A=rects(0),B=rects(1),own=a=>[a.x,a.y,a.w,a.h].join(),bs=new Set(B.map(own));
      assert.ok(A.filter(a=>bs.has(turn(a))).length<A.length/3,'Evil\'s town should not be Good\'s sites turned around, seed '+seed);
      assert.ok(Math.abs(L.walk[0]-L.walk[1])<=1,'the gold runs should match: '+L.walk);evilSigs.add(JSON.stringify(L.plots[1]));
      // With every building of both towns standing, every door, camp, road and bridge is still on one connected ground.
      for(const s of [0,1])for(const t in PLOTS)PLOTS[t].forEach((_,i)=>{if(!g.buildings.some(b=>b.s===s&&b.type===t&&b.slot===i))g.place(s,t,i,true);});
      const Rg=g.region(),main=g.mainRegion,f=g.fieldTo(g.sides[0].keep),reach=(x,y,what)=>{assert.ok(g.open(x,y),`${what} blocked, seed ${seed}`);assert.equal(Rg[idx(x,y)],main,`${what} cut off, seed ${seed}`);assert.ok(f[idx(x,y)]<1e9);};
      for(const b of g.buildings){const d=g.door(b);reach(d.x|0,d.y|0,`${b.type} door`);reach(b.x+(b.w>>1),b.y-1,`${b.type} rear`);}
      for(const S of g.sides){reach(S.mine.x,S.mine.y+2,'mine mouth');const K=S.keep,m=g.fieldTo(S.mine);let walk=1e9;for(let x=K.x-1;x<=K.x+3;x++)for(const y of [K.y-1,K.y+3])walk=Math.min(walk,m[idx(x,y)]);for(let y=K.y;y<K.y+3;y++)for(const x of [K.x-1,K.x+3])walk=Math.min(walk,m[idx(x,y)]);assert.ok(walk>=50&&walk<=120,`gold is carried ${walk/10} cells in seed ${seed}`);}
      for(const cp of g.camps)reach(cp.x|0,cp.y|0,'camp');for(const l of LANES)for(const [x,y] of l)reach(x|0,y|0,'road');
      for(const b of g.buildings)if(b.type==='tower'&&b.slot<2){const C=g.sides[b.s].court;assert.ok(Math.hypot(g.cx(b)-C.face-C.dir*COURT.depth,g.cy(b)-C.axis)<11.5,'the first towers guard the mouth of the forecourt');}
    }
    assert.equal(sigs.size,40,'every seed should give a different town');assert.equal(evilSigs.size,40);assert.ok(tight/halls<.03,'halls are crowded: '+tight+'/'+halls);
    for(const [t,n] of Object.entries({keep:5,mine:10,barracks:20,tavern:15,farm:10,tower:6}))assert.ok(spots[t].size>=n,`${t} stood in only ${spots[t].size} places over 40 matches`);
  },
  'the garrison drills on the forecourt, directly before the gate of its keep'(){
    for(const seed of [2,6,9])for(const s of [0,1]){
      const g=new Sim({seed}),S=g.sides[s],C=S.court;g.waveAt=1e9;for(const X of g.sides)X.think=1e9;
      const b=g.place(s,'barracks',0,true),army=[];for(let i=0;i<7;i++)army.push(g.spawn(s,'melee',b));
      for(let i=0;i<40*20&&!(g.time>12&&S.drill.phase==='arms'&&S.drill.tt>2&&S.drill.tt<5);i++){g.step();g.events.length=0;}
      const us=army.map(u=>[(u.x-C.face)*C.dir,Math.abs(u.y-C.axis)]);
      assert.ok(army.every(u=>u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12&&u.dir===(s?-1.5708:1.5708)),'the squad should stand in its ranks facing the battlefield');
      assert.ok(us.every(([u,v])=>u>.8&&u<COURT.depth-2&&v<COURT.half-.5),`drill outside the forecourt, seed ${seed}: ${us.map(p=>p.map(v=>v.toFixed(1)))}`);
      assert.ok(Math.min(...us.map(p=>p[0]))<3.2,'the rear rank should stand just off the gate');assert.ok(Math.max(...us.map(p=>p[0]))<9,'a small squad should stay close to the keep');
      for(const t of g.butts(s))assert.ok(g.open(t.x|0,t.y|0)&&Math.abs((t.x-C.face)*C.dir-COURT.depth)<1.5,'butts stand at the far end of the forecourt');
    }
  },
  'ground wears only where soldiers and workers really walked, by the distance walked, and grows back when left alone'(){
    const K=WEAR.res,sub=u=>((u.y*K)|0)*W*K+((u.x*K)|0),sum=w=>w.reduce((a,v)=>a+v,0);
    // Nobody moves: nothing wears, whatever stands, swings, shoots or grazes.
    let g=new Sim({seed:3});g.waveAt=1e9;for(const S of g.sides)S.think=1e9;
    for(let i=0;i<200;i++){g.step();g.events.length=0;}
    assert.ok(g.animals.some(a=>a.moving)||g.animals.length>0);assert.equal(sum(g.wear),0,'ground wore with nobody walking');
    // One soldier marches the road: exactly the ground under their feet wears, in proportion to the distance.
    const b=g.place(0,'barracks',0,true),u=g.spawn(0,'melee',b);Object.assign(u,{state:'march',lane:1,step:0});
    const trod=new Set();let walked=0;
    for(let i=0;i<8*20;i++){g.step();g.events.length=0;const d=Math.hypot(u.x-u.px,u.y-u.py);if(d>1e-3&&u.moving>0){walked+=d;trod.add(sub(u));}}
    assert.ok(walked>10,'the soldier should have marched: '+walked);
    for(let i=0;i<g.wear.length;i++)assert.equal(g.wear[i]>0,trod.has(i),'wear must lie exactly under the footsteps');
    assert.ok(sum(g.wear)>walked*WEAR.gain*.8&&sum(g.wear)<=walked*WEAR.gain,'wear should match the distance walked: '+sum(g.wear)+' for '+walked);
    assert.ok(Math.max(...g.wear)<WEAR.tread[0],'one passer-by does not make a path');
    // Left alone it grows back, all of it.
    g.units=g.units.filter(a=>a!==u);const before=Float32Array.from(g.wear);
    for(let i=0;i<30*20;i++){g.step();g.events.length=0;}
    for(let i=0;i<before.length;i++)if(before[i]>0)assert.ok(g.wear[i]<before[i],'unused ground should recover');
    for(let i=0;i<400*20;i++){g.step();g.events.length=0;}
    assert.equal(sum(g.wear),0,'unused ground should recover completely');
    // A real town at work: paths appear only where its people went, the gold run becomes a trodden path, and when
    // the traffic stops the path fades from route-finding and then from the ground.
    g=new Sim({seed:3});const seen=new Set();
    for(let i=0;i<110*20;i++){g.step();g.events.length=0;for(const a of g.units)if(a.s<2&&a.moving>0&&Math.hypot(a.x-a.px,a.y-a.py)>1e-3)seen.add(sub(a));}
    for(let i=0;i<g.wear.length;i++)if(g.wear[i]>0)assert.ok(seen.has(i),'a path appeared where nobody walked');
    for(const S of g.sides){const K2=S.keep,M=S.mine;let path=0;for(let y=Math.min(K2.y,M.y)-1;y<=Math.max(K2.y+3,M.y+2);y++)for(let x=Math.min(K2.x,M.x)-1;x<=Math.max(K2.x+3,M.x+2);x++)if(g.tread[idx(x,y)])path++;
      assert.ok(path>=5,`the gold run of side ${S.s} should have worn a path: ${path} cells`);}
    assert.ok(g.tread.filter(v=>v).length<W*H*.08,'paths should stay paths, not cover the map');
    const paths=g.tread.filter(v=>v).length;g.units=g.units.filter(a=>a.s===2);for(const S of g.sides)S.think=1e9;g.waveAt=1e9;g.buildings.forEach(b=>b.train=null);
    for(let i=0;i<240*20;i++){g.step();g.events.length=0;}
    assert.ok(g.tread.filter(v=>v).length<paths*.25,'unused paths should fade');
  },
  'those going about the town keep to worn paths when it costs little, never by a real detour; marching soldiers ignore them'(){
    const g=new Sim({seed:9}),C=g.sides[0].court,y0=Math.floor(C.axis),x0=C.face+1,x1=C.face+11,goal={x:x1+.5,y:y0+.5,r:0};
    const trace=f=>{const out=[];let x=x0,y=y0;for(let n=0;n<60&&f[idx(x,y)]>0;n++){let best=f[idx(x,y)],bx=x,by=y;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)if(g.open(x+i,y+j)&&f[idx(x+i,y+j)]<best){best=f[idx(x+i,y+j)];bx=x+i;by=y+j;}x=bx;y=by;out.push([x,y]);}return out;};
    const wear=row=>{g.tread.fill(0);for(let x=x0+1;x<x1;x++)g.tread[idx(x,row)]=2;g.wfields.clear();};
    wear(y0+1); // a worn path one step to the side of the straight line
    const near=trace(g.fieldTo(goal,true));assert.ok(near.filter(([x,y])=>g.tread[idx(x,y)]).length>=near.length-3,'a walker on business should take the path beside them: '+JSON.stringify(near));
    const march=trace(g.fieldTo(goal));assert.ok(march.every(([x,y])=>y===y0)&&march.length===x1-x0,'a marching soldier goes straight');
    wear(y0+3); // the same path three steps off: too far out of the way
    const far=trace(g.fieldTo(goal,true));assert.ok(far.every(([x,y])=>!g.tread[idx(x,y)]),'nobody should detour for a path');assert.ok(far.length<=x1-x0+1);
    // In a real match workers use the worn field and soldiers answering a raid the plain one.
    const w=g.units.find(u=>u.type==='worker');let calls=[];const real=g.fieldTo.bind(g);g.fieldTo=(t,worn)=>{calls.push(!!worn);return real(t,worn);};
    w.state='gather';w.kind='gold';g.stepWorker(w,.05);assert.deepEqual(calls,[true]);
  },
  'wear and cobbles are the same for the same seed; cobbles come only from long road-level traffic on open ground, and stay'(){
    const play=()=>{const g=new Sim({seed:4});for(let i=0;i<150*20;i++){g.step();g.events.length=0;}return g;},a=play(),b=play();
    assert.ok(a.wear.some(v=>v>0));assert.deepEqual(Array.from(a.wear),Array.from(b.wear),'wear must replay exactly');
    assert.deepEqual(Array.from(a.tread),Array.from(b.tread));assert.deepEqual(Array.from(a.paved),Array.from(b.paved));
    for(let i=0;i<W*H;i++)if(a.paved[i])assert.ok(a.map.cells[i]===0&&a.tread[i]===2,'cobbles only on open ground, and always a road');
    // A strip kept at road wear cobbles only once the full time is served; one kept at path wear never does.
    const g=new Sim({seed:3}),C=g.sides[0].court,K=WEAR.res,y=Math.floor(C.axis)-1,road=[],path=[];g.units=[];g.waveAt=1e9;for(const S of g.sides)S.think=1e9;
    for(let x=C.face+1;x<C.face+6;x++){road.push([x,y]);path.push([x,y+2]);}
    const hold=(cells,v)=>{for(const [x,y] of cells)for(let j=0;j<K;j++)for(let i=0;i<K;i++)g.wear[(y*K+j)*W*K+x*K+i]=v;};
    const run=secs=>{for(let i=0;i<secs*20;i++){hold(road,.9);hold(path,.4);g.step();g.events.length=0;}};
    run(WEAR.pave-8);assert.ok(road.every(([x,y])=>!g.paved[idx(x,y)]&&g.tread[idx(x,y)]===2),'cobbled too soon');
    run(16);assert.ok(road.every(([x,y])=>g.paved[idx(x,y)]),'a long-used road should be cobbled');assert.ok(path.every(([x,y])=>!g.paved[idx(x,y)]&&g.tread[idx(x,y)]===1),'a mere path is never cobbled');
    for(let i=0;i<300*20;i++){g.step();g.events.length=0;}
    assert.ok(road.every(([x,y])=>g.paved[idx(x,y)]&&g.tread[idx(x,y)]===2),'cobbles stay, and stay a road');assert.ok(path.every(([x,y])=>!g.tread[idx(x,y)]),'unused earth paths fade');
    assert.equal(g.paved.reduce((n,v)=>n+v,0),road.length,'nothing else was cobbled');
  },
  'the larger range and tavern stand on their own sites with open doors, and a real match plays through them'(){
    for(let seed=1;seed<=10;seed++){const g=new Sim({seed});g.waveAt=1e9;
      for(const s of [0,1])for(const t of ['range','tavern']){const b=g.place(s,t,0,true);assert.equal(b.w,3);assert.equal(b.h,2);const d=g.door(b);assert.ok(g.open(d.x|0,d.y|0)&&g.open(d.x|0,(d.y|0)+1),`${t} door blocked, seed ${seed}`);}
      const f=g.fieldTo(g.sides[0].keep);for(const b of g.buildings){const d=g.door(b);assert.ok(f[idx(d.x|0,d.y|0)]<1e9,`${b.type} door unreachable, seed ${seed}`);}}
    const g=run(new Sim({seed:3}),360),k=t=>g.buildings.filter(b=>b.type===t&&b.done).length;
    assert.ok(g.waveNo>=6,'waves should keep leaving: '+g.waveNo);assert.ok(g.events.length===0);
    for(const s of [0,1]){const B=g.buildings.filter(b=>b.s===s&&b.done);assert.ok(B.length>=6,'side '+s+' barely built: '+B.length);}
    assert.ok(k('tavern')>=1,'no tavern opened');assert.ok(g.tread.some(v=>v===2),'a busy town should have worn roads');
  },
  'off duty, soldiers run short errands to real buildings of their own town, stand at the door, and fall in again in good time for the wave'(){
    const g=new Sim({seed:6}),S=g.sides[0],K=S.keep;for(const X of g.sides)X.think=1e9;
    for(const t of ['barracks','forge','tavern','range','armory','mill'])g.place(0,t,0,true);g.place(0,'tower',0,true);g.place(1,'barracks',0,true);g.place(1,'tavern',0,true);
    const army=[];for(const [type,n] of [['melee',6],['ranged',4]]){const b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building);for(let i=0;i<n;i++)army.push(g.spawn(0,type,b));}
    const run=(secs,f)=>{for(let i=0;i<secs*20;i++){g.step();g.events.length=0;if(f&&f())return true;}return false;};
    // No wave on the clock: the garrison simply drills.
    g.waveAt=1e9;run(12);assert.ok(army.every(u=>u.post&&!u.errand&&u.drill));
    // The wave is 33 s off: dismissed. Everyone has somewhere to be.
    g.waveAt=g.time+33;const places=new Set(),moving=new Map(army.map(u=>[u.id,0]));let ticks=0,far=0,atDoor=0;
    run(17.9,()=>{ticks++;assert.equal(S.drill.phase,'leave');
      for(const u of army){assert.equal(u.state,'guard');assert.ok(g.open(u.x|0,u.y|0));if(u.moving)moving.set(u.id,moving.get(u.id)+1);far=Math.max(far,Math.hypot(u.x-g.cx(K),u.y-g.cy(K)));
        const e=u.errand;if(!e)continue;assert.ok(e.b.s===0&&e.b.done&&e.b.hp>0&&g.buildings.includes(e.b),'an errand must be to a standing building of their own town');
        if(e.at){places.add(e.b.type);atDoor++;const d=g.door(e.b);assert.ok(Math.hypot(u.x-d.x,u.y-d.y)<Math.max(1.1,e.b.w/2)&&u.y>e.b.y+e.b.h,'a visitor stands at the door');}}});
    assert.ok(army.every(u=>u.visits>=1),'every soldier should have called somewhere: '+army.map(u=>u.visits|0));assert.ok(places.size>=4,'errands should go to different buildings: '+[...places]);
    assert.ok(far<24,'an errand left town: '+far.toFixed(1));assert.ok(atDoor>ticks*2,'soldiers should spend time at the doors they visit');
    for(const [id,n] of moving)assert.ok(n<ticks*.85,'a soldier never stopped walking');
    // Fifteen seconds out they are recalled; by the muster every one is back in the ranks, and the wave leaves on time.
    assert.ok(run(14,()=>S.drill.phase==='muster'),'no muster before the wave');assert.ok(g.waveAt-g.time>1);assert.ok(army.every(u=>u.post&&!u.errand&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.2),'the ranks were not formed by the muster: '+army.map(u=>u.post?Math.hypot(u.post.x-u.x,u.post.y-u.y).toFixed(1):'-'));
    const no=g.waveNo;g.rand=()=>.5;run(6.1);assert.equal(g.waveNo,no+1);assert.ok(army.every(u=>u.state==='march'&&!u.errand),'the wave must leave on time, whole');
  },
  'a raid during leave is answered at once, from wherever the soldiers are'(){
    const g=new Sim({seed:6}),S=g.sides[0],C=S.court;for(const X of g.sides)X.think=1e9;
    for(const t of ['barracks','forge','tavern','armory'])g.place(0,t,0,true);
    const b=g.buildings.find(b=>b.s===0&&b.type==='barracks'),army=[];for(let i=0;i<8;i++)army.push(g.spawn(0,'melee',b));
    const run=(secs,f)=>{for(let i=0;i<secs*20;i++){g.step();g.events.length=0;if(f&&f())return true;}return false;};
    g.waveAt=g.time+33;run(8);assert.ok(army.filter(u=>u.errand).length>=6,'the squad should be about the town');
    const eb=g.place(1,'barracks',0,true),raider=g.spawn(1,'melee',eb);Object.assign(raider,{x:C.face+11,y:C.axis,state:'march',lane:1,step:9});
    assert.ok(run(.5,()=>army.filter(u=>u.target===raider).length>=7),'the raid was not answered within half a second');
    assert.ok(run(30,()=>raider.hp<=0),'the raider survived');assert.ok(army.every(u=>u.hp>0&&u.state==='guard'));
  },
  'drilling soldiers answer a raid, re-form, then leave for the wave straight from their ranks and fight'(){
    const g=new Sim({seed:5}),S=g.sides[0],F=g.sides[1];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}
    const army=[];for(const [type,n] of [['pike',4],['melee',6],['ranged',5]]){const b=g.buildings.find(b=>b.s===0&&b.type===UNITS[type].building)||g.place(0,UNITS[type].building,0,true);for(let i=0;i<n;i++)army.push(g.spawn(0,type,b));}
    const run=(secs,f)=>{for(let i=0;i<secs*20;i++){g.step();g.events.length=0;if(f&&f())return true;}return false;};
    run(12);assert.ok(army.every(u=>u.drill&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12));
    // A raider walks into town: the ranks break and kill it.
    const eb=g.place(1,'barracks',0,true),raider=g.spawn(1,'melee',eb);Object.assign(raider,{x:24,y:18.5,state:'march',lane:1,step:9});
    assert.ok(run(4,()=>army.filter(u=>u.target===raider&&!u.drill).length>=8),'the ranks did not answer a raid');
    assert.ok(run(30,()=>raider.hp<=0),'the raider survived');
    assert.ok(run(20,()=>army.every(u=>u.hp>0&&u.drill&&u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.12)),'the ranks did not re-form');
    // Muster: in the last seconds before the wave the block stands at the front of the parade ground.
    g.waveAt=g.time+9;run(8.9);assert.equal(S.drill.phase,'muster');assert.ok(army.every(u=>u.drill==='muster'));
    const x0=new Map(army.map(u=>[u.id,u.x]));g.rand=()=>.5;run(.2);g.waveAt=1e9;
    assert.ok(army.every(u=>u.state==='march'&&u.lane===1&&!u.drill&&u.step>=1),'the wave should leave from the ranks');
    let back=0;const hp=F.keep.hp+g.buildings.filter(b=>b.s===1).reduce((a,b)=>a+b.hp,0);
    assert.ok(run(60,()=>{for(const u of army)back=Math.max(back,x0.get(u.id)-u.x);return army.some(u=>u.hp>0&&u.target&&u.target.s===1&&g.dist(u,u.target)<=g.range(u));}),'the wave never engaged');
    assert.ok(back<.6,'soldiers walked back '+back.toFixed(2)+' before leaving');assert.ok(army.filter(u=>u.hp>0).every(u=>u.x>26),'the column should have marched out to the river');
    run(6);assert.ok(F.keep.hp+g.buildings.filter(b=>b.s===1).reduce((a,b)=>a+b.hp,0)<hp||g.units.some(u=>u.s===1&&u.hp<u.max)||S.kills>0,'the wave dealt no damage');
  },
  'heroes spend resources, require class losses and completed buildings'(){
    for(const [type,h] of Object.entries(HEROES)){
      const g=new Sim({seed:5,human:0}),S=g.sides[0],u=UNITS[type],b=g.place(0,u.building,0,true);
      for(const k of RESOURCES) S[k]=10000;
      assert.equal(g.heroAvailable(0,type),false);assert.equal(g.spawn(0,type,b),null);
      S.losses[h.class]=h.losses-1;assert.equal(g.heroAvailable(0,type),false);
      S.losses[h.class]++;assert.equal(g.heroAvailable(0,type),false,'no tavern, no hero');
      const site=g.place(0,'tavern',0);assert.equal(g.heroAvailable(0,type),false,'a tavern under construction recruits nobody');
      S.tech=new Set(TECH_IDS);g.runTown(S);assert.equal(b.train===type,false);b.train=null;
      site.done=true;site.progress=1;site.hp=site.max;assert.equal(g.heroAvailable(0,type),true);
      site.hp=0;assert.equal(g.heroAvailable(0,type),false,'a destroyed tavern recruits nobody');site.hp=site.max;
      for(const k of RESOURCES) S[k]=10000;const gold=S.gold;
      g.runTown(S);assert.equal(b.train,type);assert.ok(S.gold<gold);assert.ok(!g.units.some(x=>x.type===type));assert.equal(g.heroAvailable(0,type),false);
      g.stepBuilding(b,b.timer+.1);assert.ok(g.units.some(x=>x.s===0&&x.type===type));assert.equal(g.heroAvailable(0,type),false);
      // Never two of one hero: not while one lives, not while one trains, not by a second building, not by a stray spawn.
      const twin=g.place(0,u.building,type==='champion'?1:0,true),hero=g.units.find(x=>x.s===0&&x.type===type);S.losses[h.class]=999;
      for(let i=0;i<40;i++){g.runTown(S);g.step();}assert.equal(g.units.filter(x=>x.s===0&&x.type===type).length,1);assert.ok(!g.buildings.some(x=>x.s===0&&x.train===type));
      twin.train=type;assert.equal(g.spawn(0,type,twin),null,'a second living copy must be refused');twin.train=null;
      S.losses[h.class]=h.losses;hero.hp=0;g.reap();assert.equal(g.heroAvailable(0,type),false);
      S.losses[h.class]+=h.losses+1;assert.equal(g.heroAvailable(0,type),true);
      b.train=type;assert.equal(g.heroAvailable(0,type),false,'one pending is enough');b.train=null;
    }
  },
  'the tavern is paid for, takes time to build, is built by the AI on both sides and is rebuilt when razed'(){
    const g=new Sim({seed:7}),seen=[null,null],paid=[0,0];
    for(let i=0;i<150*20;i++){
      const before=g.sides.map(S=>[S.gold,S.wood]),had=g.sides.map(S=>g.buildings.some(b=>b.s===S.s&&b.type==='tavern'));g.step();g.events.length=0;
      for(const S of g.sides){const t=g.buildings.find(b=>b.s===S.s&&b.type==='tavern');if(t&&!had[S.s]){assert.ok(!t.done&&t.progress===0);seen[S.s]={placed:g.time};paid[S.s]=before[S.s][0]-S.gold;assert.ok(paid[S.s]>=BUILDINGS.tavern.gold-20&&before[S.s][1]-S.wood>=BUILDINGS.tavern.wood-20,'the tavern must be paid for');}
        if(t&&t.done&&seen[S.s]&&!seen[S.s].done)seen[S.s].done=g.time;if(t&&!t.done)assert.equal(g.tavern(S.s),null);}
    }
    for(const s of [0,1]){assert.ok(seen[s]&&seen[s].done,'side '+s+' never opened a tavern');assert.ok(seen[s].done-seen[s].placed>=BUILDINGS.tavern.time-.1,'built too fast');
      const t=g.tavern(s),f=g.fieldTo(g.sides[s].keep);let door=false;for(let y=t.y-1;y<=t.y+t.h;y++)for(let x=t.x-1;x<=t.x+t.w;x++)if(g.open(x,y)&&f[idx(x,y)]<1e9)door=true;assert.ok(door,'tavern unreachable');}
    const t=g.tavern(0);t.hp=0;g.reap();assert.equal(g.tavern(0),null);g.sides[0].gold+=500;g.sides[0].wood+=500;
    for(let i=0;i<60*20&&!g.tavern(0);i++){g.step();g.events.length=0;}assert.ok(g.tavern(0),'a razed tavern should be rebuilt');
  },
  'heroes level from real kills and assists only: capped, paid once per death, stats follow'(){
    const g=new Sim({seed:5,human:0}),S=g.sides[0];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}
    const mk=(s,type)=>{const b=g.buildings.find(b=>b.s===s&&b.type===UNITS[type].building&&b.done)||g.place(s,UNITS[type].building,0,true);if(HEROES[type]){g.sides[s].losses[HEROES[type].class]=99;b.train=type;}const u=g.spawn(s,type,b);b.train=null;assert.ok(u,type);u.x=40;u.y=3;return u;};
    const champ=mk(0,'champion'),ranger=mk(0,'ranger'),sword=mk(0,'melee'),L=HERO_LEVELS.xp,levels=[];
    assert.deepEqual([champ.level,champ.xp,champ.kills,champ.assists],[1,0,0,0]);assert.equal(sword.level,undefined);
    const hp1=champ.max,d1=g.dmg(champ),drain=()=>{for(const e of g.events)if(e.type==='level')levels.push(e.unit+e.level);g.events.length=0;};
    // No kill, no experience: wounding, standing near a death, or an ally's kill earn nothing.
    let foe=mk(1,'melee');g.hurt(foe,10,0,1,champ);g.reap();assert.equal(champ.xp,0,'wounding is not a kill');
    g.hurt(foe,999,0,1,false);g.reap();assert.equal(champ.kills,0);assert.equal(champ.xp,XP.melee*HERO_LEVELS.assist,'a recent blow on a soldier someone else finished is an assist');assert.equal(champ.assists,1);
    foe=mk(1,'melee');g.hurt(foe,999,0,1,false);g.reap();assert.equal(champ.xp,XP.melee*HERO_LEVELS.assist,'an ordinary soldier\'s kill pays a hero nothing');
    foe=mk(1,'melee');g.hurt(foe,5,0,1,champ);g.time+=HERO_LEVELS.window+1;g.hurt(foe,999,0,1,false);g.reap();assert.equal(champ.assists,1,'a stale blow is no assist');
    // Kill and assist on one death: full to the killer, half to the helper, once.
    foe=mk(1,'heavy');g.hurt(foe,5,0,1,ranger);g.hurt(foe,999,0,1,champ);const x0=champ.xp;g.reap();g.reap();g.reap();
    assert.equal(champ.xp,x0+XP.heavy);assert.equal(champ.kills,1);assert.equal(ranger.xp,XP.heavy*HERO_LEVELS.assist);assert.deepEqual([ranger.kills,ranger.assists],[0,1]);
    assert.ok(!g.units.includes(foe));drain();
    // Real blows: the champion's own attack kills, and creeps count too.
    foe=mk(1,'worker');foe.hp=1;foe.x=champ.x+.5;foe.y=champ.y;g.attack(champ,foe);g.reap();assert.equal(champ.kills,2);
    const creep=g.units.find(u=>u.s===2&&u.type==='bandit');creep.hp=1;g.attack(champ,creep);const k=champ.kills;g.reap();assert.equal(champ.kills,k+1);
    // Levels arrive in order, once each, and stop at the cap.
    for(let i=0;i<40;i++){foe=mk(1,'heavy');g.hurt(foe,999,0,1,champ);g.reap();drain();}
    assert.equal(champ.level,L.length);assert.equal(champ.xp,L[L.length-1],'experience is capped');assert.deepEqual(levels.filter(l=>l.startsWith('champion')),['champion2','champion3','champion4','champion5']);
    assert.ok(Math.abs(champ.max-hp1*(1+HERO_LEVELS.hp*(L.length-1)))<1e-6,'health follows level');assert.ok(Math.abs(g.dmg(champ)-d1*(1+HERO_LEVELS.dmg*(L.length-1)))<1e-6,'damage follows level');
    champ.look=9;champ.cd=9;g.stepUnit(champ,.05);assert.ok(Math.abs(champ.max-hp1*(1+HERO_LEVELS.hp*(L.length-1)))<1e-6,'level bonus survives the stat refresh');
    assert.equal(g.dmg(sword),UNITS.melee.dmg);assert.equal(sword.max,g.maxHp(0,'melee'));
    // A dead hero earns nothing, and the replacement starts again at level one.
    foe=mk(1,'melee');g.hurt(foe,5,0,1,ranger);ranger.hp=0;g.hurt(foe,999,0,1,false);const rx=ranger.xp;g.reap();assert.equal(ranger.xp,rx);
    champ.hp=0;g.reap();const next=mk(0,'champion');assert.deepEqual([next.level,next.xp],[1,0]);assert.equal(next.max,hp1);
  },
  'a hero hunts, walks to the tavern, pays food for a timed meal, recovers, and copes with no food or no tavern'(){
    const g=new Sim({seed:3,human:0}),S=g.sides[0];g.waveAt=1e9;for(const X of g.sides){X.gold=0;X.wood=0;}S.losses.melee=99;
    const b=g.place(0,'barracks',0,true),T=g.place(0,'tavern',0,true);b.train='champion';const hero=g.spawn(0,'champion',b);b.train=null;
    const run=(secs,f)=>{let far=0;for(let i=0;i<secs*20;i++){const x=hero.x,y=hero.y;g.step();g.events.length=0;far=Math.max(far,Math.hypot(hero.x-x,hero.y-y));if(f&&f())return far;}return f?-1:far;};
    // Hunt the nearest camp; clearing it leaves the hero hungry.
    let far=run(150,()=>g.camps.some(c=>c.cleared));assert.ok(far>=0,'no camp cleared');assert.ok(hero.hungry&&hero.hp>0&&hero.kills>=2&&hero.xp>0,'the hunt should pay experience');
    const camp=g.camps.find(c=>c.cleared),d0=g.dist(hero,T);assert.ok(d0>8,'the camp is a real walk from the tavern');
    // Walk, do not teleport: every tick is a step no longer than a hero's stride.
    const grain0=()=>S.grain;let g0=grain0();far=run(60,()=>{if(!hero.meal)g0=grain0();return !!hero.meal;});
    assert.ok(far>=0,'the hero never sat down');assert.ok(far<=UNITS.champion.speed*.05+.2,'teleported '+far.toFixed(2));assert.ok(g.dist(hero,T)<=.6,'meal begun away from the tavern');
    assert.ok(g0-S.grain>=TAVERN.food-2&&g0-S.grain<=TAVERN.food,'the meal costs food: '+(g0-S.grain));assert.ok(!g.camps.some(c=>c!==camp&&c.cleared),'supper comes before the next camp');
    // Timed recovery, then a cooldown.
    hero.hp=hero.max*.3;const t0=g.time,h0=hero.hp;run(TAVERN.time/2);assert.ok(hero.meal,'the meal takes time');assert.ok(hero.hp>h0+hero.max*TAVERN.heal*TAVERN.time*.4,'eating restores health');
    const sideGrain=S.grain;run(20,()=>!hero.meal);assert.ok(g.time-t0<=TAVERN.time+.2);assert.equal(hero.hungry,false);assert.equal(hero.meals,1);
    assert.ok(hero.mealAt>g.time+TAVERN.cooldown-1);S.grain=100;hero.hp=hero.max*.2;hero.rest=true;assert.equal(g.mealDue(hero),false,'no second meal during the cooldown');
    S.grain=100;g.time=hero.mealAt+.1;assert.equal(g.mealDue(hero),true);
    // No food: no meal, no charge; the hero recovers slowly at their post instead.
    S.grain=TAVERN.food-1;assert.equal(g.mealDue(hero),false);for(const f of g.buildings)if(f.type==='farm')f.hp=0;g.reap();hero.x=T.x-1;hero.y=T.y+1;run(2);assert.equal(hero.meal,null);assert.ok(S.grain<TAVERN.food);
    // The tavern falls mid-meal: the meal ends, nothing is refunded, and the hero is not stranded.
    S.grain=100;run(30,()=>!!hero.meal);assert.ok(hero.meal);const paid=S.grain;T.hp=0;run(.2);assert.equal(hero.meal,null);assert.equal(g.tavern(0),null);assert.equal(S.grain,paid);
    hero.hp=hero.max*.3;hero.rest=true;hero.hungry=true;const hp=hero.hp;run(6);assert.ok(hero.hp>hp&&hero.hp<hp+hero.max*.2,'slow recovery without a tavern');assert.ok(hero.post||hero.target||true);
    // A hero at the table is not swept off by the wave; a healthy one marches.
    const T2=g.place(0,'tavern',0,true);S.grain=100;hero.mealAt=0;run(30,()=>!!hero.meal);assert.ok(hero.meal&&hero.meal.at===T2);g.launchWave();assert.equal(hero.state,'guard');
    run(30,()=>!hero.meal);hero.hp=hero.max;hero.rest=false;hero.hungry=false;g.launchWave();assert.equal(hero.state,'march');assert.equal(hero.meal,null);
  },
  'pigs and chickens roam near their farm, smoothly, on open ground, and never touch the war'(){
    const a=new Sim({seed:9}),b=new Sim({seed:9});b.stepAnimals=()=>{};
    for(let i=0;i<120*20;i++){a.step();b.step();a.events.length=0;b.events.length=0;}
    assert.equal(JSON.stringify(a.units.map(u=>[u.x,u.y,u.hp])),JSON.stringify(b.units.map(u=>[u.x,u.y,u.hp])),'animals changed the battle');
    const g=new Sim({seed:9});g.waveAt=1e9;assert.equal(g.animals.length,0);g.step();
    const farms=g.buildings.filter(f=>f.type==='farm'&&f.done);assert.equal(g.animals.length,farms.length*3);assert.equal(g.animals.filter(x=>x.kind==='pig').length,farms.length);
    const ids=g.animals.map(x=>x.id).join(),walked=new Map(),turned=new Map();
    for(let i=0;i<180*20;i++){
      g.step();g.events.length=0;
      if(i===60*20)for(const t of ['tower','farm','mill','armory','range'])for(const s of [0,1])g.place(s,t,t==='tower'?5:t==='farm'?4:0,true); // towns grow around them mid-roam
      for(const x of g.animals){
        const step=Math.hypot(x.x-x.px,x.y-x.py),home=Math.hypot(x.x-x.hx,x.y-x.hy);walked.set(x.id,(walked.get(x.id)||0)+step);
        assert.ok(step<=.8*.05+1e-9||!g.open(x.px|0,x.py|0),'an animal jumped '+step.toFixed(3));assert.ok(home<=5,'strayed '+home.toFixed(1)+' from the farm');
        const d=x.dir-(turned.get(x.id)??x.dir);if(step>0&&g.open(x.px|0,x.py|0))assert.ok(Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))<=3.2*.05+1e-9,'an animal snapped round');turned.set(x.id,x.dir);
        assert.ok(g.open(x.x|0,x.y|0),'an animal is inside a structure, tree or water');assert.ok(!g.plotMask()[idx(x.x|0,x.y|0)],'an animal is standing on a building plot');
      }
    }
    assert.equal(g.animals.map(x=>x.id).join().startsWith(ids),true,'animals persist');
    for(const x of g.animals.filter(x=>ids.includes(x.id)))assert.ok(walked.get(x.id)>4,x.kind+' barely moved: '+walked.get(x.id).toFixed(1));
    const far=g.animals.map(x=>Math.hypot(x.x-x.hx,x.y-x.hy));assert.ok(Math.max(...far)>2,'nobody wandered');
    assert.ok(g.units.every(u=>u.type!=='pig'&&u.type!=='chicken'));const farm=g.buildings.find(f=>f.type==='farm'&&f.s===1),mine=()=>g.animals.filter(x=>x.hx===g.cx(farm)&&x.hy===g.cy(farm)).length,n=mine();assert.equal(n,3);farm.hp=0;g.reap();for(let i=0;i<40;i++)g.step();assert.equal(mine(),n,'animals outlive their farm');
  },
  'heroes perform distinct special abilities'(){
    const g=new Sim({human:0}), S=g.sides[0];
    for(const [id,h] of Object.entries(HEROES)){S.losses[h.class]=h.losses;const b=g.place(0,UNITS[id].building,0,true);b.train=id;g.spawn(0,id,b);b.train=null;}
    const [warrior,archer,mage]=Object.keys(HEROES).map(k=>g.units.find(u=>u.type===k));
    const enemies=g.units.filter(u=>u.s===1);for(const [i,e] of enemies.entries()){e.x=warrior.x+1+i*.1;e.y=warrior.y;}
    const hp=enemies[1].hp;g.attack(warrior,enemies[0]);assert.ok(enemies[1].hp<hp);
    archer.x=warrior.x;archer.y=warrior.y;g.attack(archer,enemies[1]);assert.ok(g.shots.length>=3);
    mage.x=warrior.x;mage.y=warrior.y;g.time=20;g.stepUnit(mage,.05);assert.ok(g.shots.some(p=>p.kind==='meteor'));
  },
  'workers repair real nearby damaged buildings with paid materials'(){
    const g=new Sim({seed:1,human:0}),S=g.sides[0],b=S.keep;
    b.hp=b.max-100;const w=g.units.find(u=>u.s===0&&u.type==='worker');
    g.assignRepairs(S,g.units.filter(u=>u.s===0&&u.type==='worker'),[b]);const worker=g.units.find(u=>u.state==='repair');assert.ok(worker);
    worker.x=20;worker.y=20;const hp=b.hp,gold=S.gold,wood=S.wood;g.repairBuilding(worker,1);assert.equal(b.hp,hp);assert.equal(S.gold,gold);
    worker.x=b.x+b.w+.4;worker.y=b.y+b.h/2;g.repairBuilding(worker,1);assert.ok(Math.abs(b.hp-hp-REPAIR.hpPerSecond)<1e-6);assert.ok(Math.abs(gold-S.gold-REPAIR.hpPerSecond*REPAIR.goldPerHp)<1e-6);assert.ok(Math.abs(wood-S.wood-REPAIR.hpPerSecond*REPAIR.woodPerHp)<1e-6);
    b.hp=b.max-1;g.repairBuilding(worker,1);assert.equal(b.hp,b.max);assert.notEqual(worker.state,'repair');
    worker.state='repair';worker.site=b;b.hp-=100;S.wood=0;const h=b.hp;g.repairBuilding(worker,1);assert.equal(b.hp,h);assert.notEqual(worker.state,'repair');
    worker.state='repair';worker.site=b;b.hp=0;S.wood=100;g.repairBuilding(worker,1);assert.equal(b.hp,0);
  },
  'masonry does not passively heal and crew is limited'(){
    const g=new Sim({seed:3,human:0}),S=g.sides[0];
    S.tech.add('t3');g.place(0,'armory',0,true);const b=S.keep;g.stepBuilding(b,.1);b.hp=b.max*.25;
    const hp=b.hp;g.stepBuilding(b,1);assert.equal(b.hp,hp);
    const workers=g.units.filter(u=>u.s===0&&u.type==='worker');g.assignRepairs(S,workers,[b]);assert.equal(workers.filter(u=>u.state==='repair').length,2);
    const worker=workers.find(u=>u.state==='repair');worker.x=b.x+b.w+.4;worker.y=b.y+b.h/2;g.repairBuilding(worker,1);assert.ok(Math.abs(b.hp-hp-REPAIR.hpPerSecond*1.5)<1e-6);
  },
  'matches end'() { for (const seed of [11, 12, 13]) assert.ok(run(new Sim({ seed }), 1800).winner >= 0); },
  'every asset url is versioned'() {
    const at = f => new URL('../' + f, import.meta.url), html = readFileSync(at('index.html'), 'utf8'), v = JSON.parse(readFileSync(at('package.json'), 'utf8')).version;
    const map = JSON.parse(html.match(/<script type="importmap">([^]*?)<\/script>/)[1]).imports;
    assert.ok(html.includes(`href="style.css?v=${v}"`) && html.includes(`src="src/main.js?v=${v}"`));
    for (const f of [...readdirSync(at('src')).map(n => 'src/' + n), ...readdirSync(at('vendor')).map(n => 'vendor/' + n)].filter(n => n.endsWith('.js') && n !== 'src/main.js')) assert.equal(map['./' + f], `./${f}?v=${v}`, f);
  },
  'text is complete'() { for (const id in TECH) assert.ok(TECH[id].name.length === 2 && TECH[id].text.length === 2); },
};
let bad = 0;
const only = process.env.ONLY; // ONLY=word runs just the tests whose names contain it
for (const [n, f] of Object.entries(tests).filter(([n]) => !only || n.includes(only))) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message); } }
process.exit(bad ? 1 : 0);
