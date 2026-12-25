// Rule checks that need no browser: node tools/test.mjs
import assert from 'node:assert/strict';
import { Sim } from '../src/sim.js';
import { TECH, TECH_IDS, UNITS, BUILDINGS, RESOURCES, canPay, HEROES, REPAIR } from '../src/data.js';
import { W, H, idx, PLOTS } from '../src/map.js';
import { readFileSync, readdirSync } from 'node:fs';

const run = (g, secs) => { for (let i = 0; i < secs * 20 && g.winner < 0; i++) { g.step(); g.events.length = 0; } return g; };
const tests = {
  'same seed gives the same match'() { const f = () => { const g = run(new Sim({ seed: 7 }), 200); return JSON.stringify([g.units.map(u => [u.x, u.y, u.hp]), g.sides.map(s => s.gold)]); }; assert.equal(f(), f()); },
  'maps are symmetrical and every plot is reachable'() {
    for (let seed = 1; seed <= 150; seed++) {
      const g = new Sim({ seed }), c = g.map.cells;
      for (let i = 0; i < c.length; i++) assert.equal(c[i], c[W * H - 1 - i]);
      const f = g.fieldTo(g.sides[0].keep);
      assert.ok(f[idx(52, 18)] < 1e9, 'enemy keep reachable');
      const occupied=new Set();
      for (const s of [0,1]) for (const t in PLOTS) PLOTS[t].forEach((_,i)=>{const [x,y]=g.plot(s,t,i),d=BUILDINGS[t];assert.ok(f[idx(x,y)]<1e9||g.block[idx(x,y)],`${t} ${i} seed ${seed}`);for(let dy=0;dy<d.h;dy++)for(let dx=0;dx<d.w;dx++){const k=idx(x+dx,y+dy);assert.ok(!occupied.has(k)&&c[k]===0,'no overlap or blocked footprint');occupied.add(k);}});
    }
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
  'neutral camps oppose both sides and pay rewards only on death'(){
    const g=new Sim({seed:4,human:0});assert.equal(g.camps.length,4);assert.equal(g.units.filter(u=>u.s===2).length,10);
    const c=g.units.find(u=>u.type==='bandit'); const before=g.sides[0].gold;g.hurt(c,c.hp+1,0);g.reap();assert.equal(g.sides[0].gold,before+18);assert.ok(!g.units.includes(c));
    const t=g.units.find(u=>u.type==='troll'),worker=g.units.find(u=>u.s===1);worker.x=t.x;worker.y=t.y;t.cd=0;const hp=worker.hp;g.stepCreep(t,.05);assert.ok(worker.hp<hp);
  },
  'heroes spend resources, require class losses and completed buildings'(){
    for(const [type,h] of Object.entries(HEROES)){
      const g=new Sim({seed:5,human:0}),S=g.sides[0],u=UNITS[type],b=g.place(0,u.building,0,true);
      for(const k of RESOURCES) S[k]=10000;
      assert.equal(g.heroAvailable(0,type),false);assert.equal(g.spawn(0,type,b),null);
      S.losses[h.class]=h.losses-1;assert.equal(g.heroAvailable(0,type),false);
      S.losses[h.class]++;assert.equal(g.heroAvailable(0,type),true);
      S.tech=new Set(TECH_IDS);const gold=S.gold;
      g.runTown(S);assert.equal(b.train,type);assert.ok(S.gold<gold);assert.ok(!g.units.some(x=>x.type===type));assert.equal(g.heroAvailable(0,type),false);
      g.stepBuilding(b,b.timer+.1);assert.ok(g.units.some(x=>x.s===0&&x.type===type));assert.equal(g.heroAvailable(0,type),false);
      const hero=g.units.find(x=>x.s===0&&x.type===type);hero.hp=0;g.reap();assert.equal(g.heroAvailable(0,type),false);
      S.losses[h.class]+=h.losses;assert.equal(g.heroAvailable(0,type),true);
    }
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
for (const [n, f] of Object.entries(tests)) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message); } }
process.exit(bad ? 1 : 0);
