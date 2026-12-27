// Short, targeted real-browser check of town life: deterministic fixtures stepped by hand, rendered by the real view.
// Needs Playwright on NODE_PATH. node tools/browser-townlife.mjs [port | https://live.url/]   STRGL_SHOTS=dir saves screenshots.
// One pass per viewport (desktop and Android phone), fixed seed.
import { launchFixtureBrowser, openOverview, closeOverview, verifyKeepRadial, devices, selectDevices, startServer, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = process.argv[2] || '8377', remote = /^https?:/.test(arg);
const server = remote ? null : await startServer(arg);
const base = remote ? arg : `http://127.0.0.1:${server.address().port}/`, url = base + '?seed=5';
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

let bad = 0, browser;

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [], { width: VW, height: VH } = opts.viewport;
  const press = sel => pressControl(page,sel,touch);
  try {
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  // Advance the real match by hand, in whole ticks, until `until` holds (a function body over g = sim), at most `secs`.
  const advance = (secs, until = 'false') => page.evaluate(([secs, until]) => { const g = __strgl.sim, f = new Function('g', 'return ' + until); for (let i = 0; i < secs * 20; i++) { if (f(g)) return true; g.step(); } return f(g); }, [secs, until]);
  const look = (x, y, zoom) => page.evaluate(([x, y, zoom]) => { const v = __strgl.view; v.auto = false; v.setZoom(zoom); v.aim(x, y, true); }, [x, y, zoom * (touch ? 1.75 : 1)]); // zoom is the view's height in tiles: a portrait phone needs more of it to show the same width
  await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
  assert.equal(await page.evaluate(() => document.querySelector('script[src^="src/main.js"]').getAttribute('src')), 'src/main.js?v=' + VERSION, 'the page is not serving this version');
  await press('#sides [data-side="0"]'); await page.waitForFunction(() => __strgl.sim.time > 0.2);
  await press('#menu'); await press('[data-speed="0"]'); await press('#resume');
  assert.equal(await page.evaluate(() => __strgl.speed), 0);

  await step('formation drills are visible in the real town', async () => {
    const n = await page.evaluate(async () => {
      const { UNITS } = await import('./src/data.js'), g = __strgl.sim; g.waveAt = g.time + 600;
      // These separate drill, town and ordinary-wave scenarios must not be interrupted by a real
      // autonomous hero invitation that moves the entire audience to the arena (tested independently).
      // Founding champions remain alive and continue ordinary camp hunting.
      g.duel.nextChallenge = g.duel.cooldown = 1e9;
      for (const s of [0, 1]) for (const [type, k] of Object.entries({ pike: 4, melee: 8, ranged: 5, caster: 2, wizard: 2, heavy: 3 })) {
        const b = (b => (b.done || Object.assign(b, { done: true, progress: 1, hp: b.max }), b))(g.standing(s, UNITS[type].building) || g.place(s, UNITS[type].building, 0, true));
        for (let i = 0; i < k; i++) g.spawn(s, type, b);
      }
      return g.units.filter(u => u.s === 0 && u.state === 'guard' && u.type !== 'worker' && !u.level).length;
    });
    assert.ok(n >= 24);
    // Founding champions are real autonomous heroes: they hunt while troops
    // drill. Require all ordinary soldiers (not workers or heroes) in rank.
    const soldiers = `g.units.filter(u=>u.s===0&&u.state==='guard'&&u.type!=='worker'&&!u.level)`;
    const inRanks = `g.sides[0].drill.phase==='PH'&&${soldiers}.length>=24&&${soldiers}.every(u=>u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.1)`;
    const C=await page.evaluate(()=>__strgl.sim.sides[0].court);
    await look(C.face+C.dir*6,C.axis,12);
    assert.ok(await advance(40, inRanks.replace('PH', 'arms') + '&&g.sides[0].drill.tt>1.7&&g.sides[0].drill.tt<1.8&&g.time>14'), 'ranks never formed for arms practice');
    const centroid=await page.evaluate(touch=>{let us=__strgl.sim.units.filter(u=>u.s===0&&u.state==='guard'&&u.type!=='worker'&&!u.level);if(touch)us=us.slice(0,3);return [us.reduce((a,u)=>a+u.x,0)/us.length,us.reduce((a,u)=>a+u.y,0)/us.length];},touch);
    await look(centroid[0],centroid[1],12); // frame actual ranks on both desktop and phone
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const A = await page.evaluate(() => { const g = __strgl.sim, us = g.units.filter(u => u.s === 0 && u.state === 'guard' && u.type !== 'worker' && !u.level); return { n:us.length, classes:new Set(us.map(u=>u.type)).size, mixed:[...new Set(us.map(u=>u.post.rank))].some(rank=>new Set(us.filter(u=>u.post.rank===rank).map(u=>u.type)).size!==1), swinging: us.filter(u => u.swing > 0).length, arrows: g.shots.filter(p => p.drill).length, ranks: new Set(us.map(u => u.post.rank)).size, pts: us.slice(0, 3).map(u => __strgl.view.screen(u.x, 0.8, u.y)) }; });
    assert.ok(A.n>=24&&A.classes===6&&!A.mixed&&A.ranks>=6, 'classes should parade in separate populated ranks: '+JSON.stringify(A)); assert.ok(A.swinging >= 4, 'nobody was practising: ' + JSON.stringify(A));
    for (const [x, y] of A.pts) assert.ok(x > VW * 0.028 && x < VW * 0.972 && y > 60 && y < VH - 40, 'the drill is off screen: ' + JSON.stringify(A.pts));
    await shot('drill-arms');
    assert.ok(await advance(8, `g.shots.some(p=>p.drill&&p.age>p.life*.4)`), 'archers never loosed a practice volley'); await shot('drill-volley');
    assert.ok(await advance(12, `g.sides[0].drill.phase==='march'&&g.sides[0].drill.adv>1&&${soldiers}.length>=24&&${soldiers}.every(u=>u.drill==='march'&&u.moving>0)`), 'the block never marched'); await shot('drill-march');
    const E=await page.evaluate(()=>__strgl.sim.sides[1].court); await look(E.face+E.dir*6,E.axis,12); await shot('drill-evil');
  });

  await step('both town AIs pay for a tavern and their workers build it over time', async () => {
    const T = await page.evaluate(async () => {
      const { BUILDINGS } = await import('./src/data.js'), g = __strgl.sim, C = BUILDINGS.tavern, seen = [null, null], errs = []; g.waveAt = g.time + 900;
      if (g.buildings.some(b => b.type === 'tavern')) return { errs: ['a tavern stood before the fixture watched it built'] };
      for (let i = 0; i < 200 * 20 && !(g.tavern(0) && g.tavern(1)); i++) {
        const before = g.sides.map(S => [S.gold, S.wood]), had = g.sides.map(S => g.buildings.some(b => b.s === S.s && b.type === 'tavern')); g.step();
        for (const S of g.sides) { const t = g.buildings.find(b => b.s === S.s && b.type === 'tavern');
          if (t && !had[S.s]) { seen[S.s] = { placed: g.time, gold: before[S.s][0] - S.gold, wood: before[S.s][1] - S.wood, fresh: !t.done && t.progress === 0 }; }
          if (t && !t.done && g.tavern(S.s)) errs.push('an unfinished tavern counted as open');
          if (t && !t.done && g.heroAvailable(S.s, 'champion')) errs.push('a hero was on offer before the tavern opened');
          if (t && t.done && seen[S.s] && !seen[S.s].done) seen[S.s].done = g.time; }
      }
      const t = g.tavern(0); return { errs, seen, cost: [C.gold, C.wood, C.time], at: t && [t.x + 1, t.y + 1], time: g.time };
    });
    assert.deepEqual(T.errs, []);
    for (const s of [0, 1]) { const S = T.seen[s]; assert.ok(S && S.done, `side ${s} never opened a tavern: ` + JSON.stringify(T)); assert.ok(S.fresh, 'the tavern appeared already built');
      assert.ok(S.gold >= T.cost[0] - 20 && S.wood >= T.cost[1] - 20, 'the tavern must be paid for: ' + JSON.stringify(S)); assert.ok(S.done - S.placed >= T.cost[2] - 0.1, 'built too fast: ' + JSON.stringify(S)); }
    await look(T.at[0], T.at[1] + 0.5, 9); await shot('tavern-built');
    await page.evaluate(() => { const t = __strgl.sim.tavern(1); __strgl.view.aim(t.x + 1, t.y + 1.5, true); }); await shot('tavern-evil');
  });

  await step('the drilled wave leaves from its ranks and engages', async () => {
    const C=await page.evaluate(()=>__strgl.sim.sides[0].court); await look(C.face+C.dir*6,C.axis,14);
    await page.evaluate(() => { const g = __strgl.sim; g.waveAt = g.time + 7; g.rand = () => 0.5; });
    assert.ok(await advance(6.9, `g.sides[0].drill.phase==='muster'&&g.waveAt-g.time<.2`), 'no muster before the wave'); await shot('drill-muster');
    const x0 = await page.evaluate(() => Math.min(...__strgl.sim.units.filter(u => u.s === 0 && u.state === 'guard' && !u.level).map(u => u.x)));
    assert.ok(await advance(4, `g.waveNo>0&&g.time>g.waveAt-45+3`)); await page.evaluate(() => { __strgl.sim.waveAt += 600; });
    const M = await page.evaluate(() => { const us = __strgl.sim.units.filter(u => u.s === 0 && u.type !== 'worker' && !u.level); const m = us.filter(u => u.state === 'march'); return { marching: m.length, n: us.length, minX: Math.min(...m.map(u => u.x)) }; });
    assert.ok(M.marching >= 24, 'the wave did not leave: ' + JSON.stringify(M)); assert.ok(M.minX > x0 - 0.3, 'soldiers walked back before leaving'); await shot('wave-leaves');
    assert.ok(await advance(40, `g.units.filter(u=>u.s===0&&u.state==='march'&&u.target&&u.target.s===1&&g.dist(u,u.target)<=g.range(u)).length>=6`), 'the wave never engaged');
    const F = await page.evaluate(() => { const g = __strgl.sim, us = g.units.filter(u => u.s === 0 && u.state === 'march' && u.target); return { x: us.reduce((a, u) => a + u.x, 0) / us.length, y: us.reduce((a, u) => a + u.y, 0) / us.length }; });
    await look(F.x, F.y, 13); await advance(1.5); await shot('wave-engages');
    assert.ok(await page.evaluate(() => { const g = __strgl.sim; return g.units.some(u => u.s === 1 && u.hp < u.max) || g.buildings.some(b => b.s === 1 && b.hp < b.max); }), 'the wave dealt no damage');
  });

  await step('farm animals roam near their farms', async () => {
    const A = await page.evaluate(() => { const g = __strgl.sim, f = g.buildings.find(b => b.s === 0 && b.type === 'farm' && b.done); const e = g.buildings.find(b => b.s === 1 && b.type === 'farm' && b.done);
      return { n: g.animals.length, herds: g.buildings.filter(b => b.type === 'farm' && b.done).map(b => ({ s: b.s, kinds: g.animals.filter(a => a.hx === g.cx(b) && a.hy === g.cy(b)).map(a => a.kind) })), x: f.x + 1, y: f.y + 1, ex: e.x + 1, ey: e.y + 1, at: g.animals.map(a => [a.x, a.y]) }; });
    assert.ok(A.herds.some(h => h.s === 0) && A.herds.some(h => h.s === 1), 'both towns need a finished farm');
    for (const h of A.herds) { assert.ok(h.kinds.length >= (h.s?4:5) && h.kinds.length <= (h.s?5:6), 'larger bounded herd per farm: ' + JSON.stringify(h)); assert.ok(h.kinds.every(k => k === (h.s ? 'pig' : 'chicken')), 'Good farms keep only chickens, Evil farms only pigs: ' + JSON.stringify(h)); }
    assert.equal(A.n, A.herds.reduce((n, h) => n + h.kinds.length, 0), 'an animal without a home farm');
    await look(A.x + 2, A.y + 1, 9); await shot('animals-1');
    const B = await page.evaluate(at => { const g = __strgl.sim; let jump = 0; for (let i = 0; i < 200; i++) { g.step(); for (const a of g.animals) jump = Math.max(jump, Math.hypot(a.x - a.px, a.y - a.py)); }
      return { jump, moved: g.animals.filter((a, i) => at[i] && Math.hypot(a.x - at[i][0], a.y - at[i][1]) > 0.5).length, n: g.animals.length, far: Math.max(...g.animals.map(a => Math.hypot(a.x - a.hx, a.y - a.hy))), out: g.animals.filter(a => Math.hypot(a.x - a.hx, a.y - a.hy) > a.bound + 1e-9).length, wrong: g.animals.filter(a => a.kind !== (a.s ? 'pig' : 'chicken')).length, blocked: g.animals.filter(a => !g.open(a.x | 0, a.y | 0)).length }; }, A.at);
    assert.ok(B.moved >= B.n / 3, 'animals stood still: ' + JSON.stringify(B)); assert.ok(B.jump <= 0.045, 'an animal jumped'); assert.ok(B.far <= 5 && B.blocked === 0 && B.out === 0 && B.wrong === 0, JSON.stringify(B));
    await shot('animals-2'); await look(A.ex - 1, A.ey + 1, 9); await shot('animals-evil');
  });

  let H;
  await step('a hero hunts creeps, levels up, then walks to the tavern for a paid meal', async () => {
    H = await page.evaluate(async () => {
      const {XP,HERO_LEVELS}=await import('./src/data.js'),{MID}=await import('./src/map.js');
      const g = __strgl.sim, S = g.sides[0]; g.waveAt = g.time + 900;
      const T = g.tavern(0) || (() => { const t = g.buildings.find(b => b.s === 0 && b.type === 'tavern') || g.place(0, 'tavern', 0); t.done = true; t.progress = 1; t.hp = t.max; return t; })();
      let hero = g.units.find(u => u.s === 0 && u.type === 'champion' && u.hp > 0);
      if (!hero) { const b = g.buildings.find(b => b.s === 0 && b.type === 'barracks' && b.done), was = b.train, need = S.losses.melee; S.losses.melee = 99; b.train = 'champion'; hero = g.spawn(0, 'champion', b); b.train = was; S.losses.melee = need; }
      // Reuse a possible naturally spawned champion, but start this independent camp-and-meal fixture healthy and without
      // a previous meal, ration, duel seat or cooldown from the earlier battle scenarios.
      g.unseat(hero); Object.assign(hero, {state:'guard', hp:g.maxHp(hero.s,hero.type), max:g.maxHp(hero.s,hero.type), meal:null, mealAt:0, meals:0, rest:false, hungry:false, flee:false, loaf:0, target:null, hunt:null, look:0, level:1, xp:0, kills:0, assists:0});
      S.grain = Math.max(S.grain, 200);
      // The prior wave fixture leaves armies on the battlefield. Park recruitment and remove those unrelated
      // combatants/projectiles for this isolated hero-vs-camp and paid-tavern scenario; workers and creeps persist.
      for (const side of g.sides) side.think = 1e9;
      g.units = g.units.filter(u => u === hero || u.s === 2 || u.type === 'worker');
      g.shots.length = 0; g.fires.length = 0;
      // The founders may already have depleted a camp during the earlier town-life scenes.
      // This independent XP scenario needs at least a level's worth of real living creatures.
      const live=c=>g.units.filter(u=>u.s===2&&u.camp===c&&u.hp>0),mine=g.camps.filter(c=>c.x<MID);
      const approach=c=>Array.from({length:16},(_,i)=>g.openNear(c.x+Math.cos(i*Math.PI/8)*3.5,c.y+Math.sin(i*Math.PI/8)*3.5)).find(p=>p&&g.huntCamp({...hero,x:p[0],y:p[1]})===c&&live(c).every(u=>Math.hypot(p[0]-u.x,p[1]-u.y)>g.range(hero)+.75));
      let c=mine.find(c=>!c.cleared&&live(c).reduce((xp,u)=>xp+XP[u.type],0)>=HERO_LEVELS.xp[1]&&approach(c));
      if(!c){
        // Restore one ordinary camp to its original population for this isolated scenario only.
        // A fixture may seed creatures, but the hero must actually walk, strike, kill and earn every XP point.
        c=mine[0];g.units=g.units.filter(u=>u.camp!==c);c.cleared=false;
        for(let i=0;i<(c.type==='troll'?2:3);i++)g.spawnCreep(c,i);
      }
      const spot=approach(c);
      if(!spot||live(c).reduce((xp,u)=>xp+XP[u.type],0)<HERO_LEVELS.xp[1])throw Error('no reachable complete hunt camp');
      const [x,y]=spot;
      Object.assign(hero, { x, y, px: x, py: y });
      for (const u of g.units) if (u.s === 2 && u.camp === c) u.hp = Math.min(u.hp, 30); // a weakened camp, so the hunt ends in a clear rather than a retreat
      return { hero: hero.id, camp: c.id, cx: c.x, cy: c.y, tx: T.x + 1, ty: T.y + 1, copies: g.units.filter(u => u.s === 0 && u.type === 'champion').length };
    });
    assert.equal(H.copies, 1);
    const U = await page.evaluate(H => { // never two of one hero: neither a second living one nor one in training beside it
      const g = __strgl.sim, S = g.sides[0], b = g.buildings.find(b => b.s === 0 && b.type === 'barracks' && b.done), r = (b => (b.done || Object.assign(b, { done: true, progress: 1, hp: b.max }), b))(g.standing(0, 'range') || g.place(0, 'range', 0, true)), keep = [S.losses.melee, S.losses.ranged, b.train, r.train];
      S.losses.melee = 99; S.losses.ranged = 99; b.train = 'champion'; const second = g.spawn(0, 'champion', b); b.train = keep[2];
      const out = { second: !!second, living: g.heroAvailable(0, 'champion'), busy: g.heroBusy(0, 'champion'), free: g.heroAvailable(0, 'ranger') || g.units.some(u => u.s === 0 && u.type === 'ranger') };
      r.train = 'ranger'; out.pending = g.heroAvailable(0, 'ranger'); r.train = keep[3]; [S.losses.melee, S.losses.ranged] = keep;
      out.copies = g.units.filter(u => u.s === 0 && u.type === 'champion' && u.hp > 0).length; return out; }, H);
    assert.equal(U.second, false, 'a second living hero of one class was spawned'); assert.equal(U.living, false); assert.equal(U.busy, true); assert.equal(U.pending, false, 'a hero already in training was offered again'); assert.equal(U.copies, 1); assert.ok(U.free, 'a different hero class should still be available');
    await look(H.cx, H.cy, 11);
    assert.ok(await advance(60, `(h=>h&&h.target&&h.target.s===2&&g.dist(h,h.target)<=g.range(h)&&h.swing>0)(g.units.find(u=>u.id===${H.hero}))`), 'the hero never reached the camp'); await shot('hero-hunt');
    const R = await page.evaluate(H => { // step by hand to the meal, watching every stride
      const g = __strgl.sim, S = g.sides[0], hero = g.units.find(u => u.id === H.hero), ev = { level: [], meal: 0 }; g.events.length = 0; const paidBalance=()=>S.grain+S.econ.spoiled-S.econ.subsistence-S.econ.harvestDelivered; let jump = 0, grain = paidBalance(), cleared = -1, towers = 0;
      for (let i = 0; i < 150 * 20 && !hero.meal && hero.hp > 0; i++) { const x = hero.x, y = hero.y; grain = paidBalance(); g.step(); jump = Math.max(jump, Math.hypot(hero.x - x, hero.y - y)); if (cleared < 0 && g.camps[H.camp].cleared) { cleared = g.time; if (!g.mealDue(hero)) hero.hp = Math.min(hero.hp, hero.max * .39); }
        for (const e of g.events) { if (e.type === 'level' && e.s === 0) ev.level.push(e.level); if (e.type === 'meal' && e.first) ev.meal++; } g.events.length = 0; }
      return { meal: !!hero.meal, jump, paid: grain - paidBalance(), cleared, level: hero.level, xp: hero.xp, kills: hero.kills, ev, atTavern: hero.meal ? g.dist(hero, hero.meal.at) : -1, hp: hero.hp / hero.max };
    }, H);
    assert.ok(R.cleared > 0, 'the camp was never cleared'); assert.ok(R.kills >= 2 && R.level >= 2 && R.xp > 0, 'no experience from real kills: ' + JSON.stringify(R));
    assert.deepEqual(R.ev.level, [...Array(R.level - 1)].map((_, i) => i + 2), 'each level is announced exactly once'); assert.equal(R.ev.meal, 1, 'one meal, announced once: ' + JSON.stringify(R));
    assert.ok(R.meal && R.atTavern <= 0.6, 'the hero never sat down at the tavern: ' + JSON.stringify(R)); assert.ok(R.jump < 0.3, 'the hero teleported ' + R.jump); assert.ok(Math.abs(R.paid-20)<1e-8, 'the meal was not paid for in food: ' + R.paid);
    await look(H.tx, H.ty + 0.5, 8); await advance(1.5); await shot('hero-meal');
    const hp = R.hp; assert.ok(await advance(10, `!g.units.find(u=>u.id===${H.hero}).meal`), 'the meal never ended');
    const E = await page.evaluate(H => { const g = __strgl.sim, h = g.units.find(u => u.id === H.hero); return { hp: h.hp / h.max, cool: h.mealAt - g.time, due: g.mealDue(h), meals: h.meals }; }, H);
    assert.ok(E.hp > hp || E.hp >= 0.999, 'no recovery'); assert.ok(E.cool > 25 && !E.due && E.meals === 1, 'no cooldown: ' + JSON.stringify(E));
  });

  await step('towers and battle magic still cannot wound creeps', async () => {
    const C = await page.evaluate(() => {
      const g = __strgl.sim, c = g.camps.find(c => !c.cleared), creeps = g.units.filter(u => u.s === 2 && u.camp === c && u.hp > 0), hp = () => creeps.reduce((a, u) => a + u.hp, 0), full = hp();
      const tower = (b => (b.done || Object.assign(b, { done: true, progress: 1, hp: b.max }), b))(g.standing(0, 'tower') || g.place(0, 'tower', 0, true)), home = creeps.map(u => [u.x, u.y, u.hx, u.hy]);
      creeps.forEach((u, i) => { u.x = u.hx = tower.x + 1.6 + i * 0.4; u.y = u.hy = tower.y + 0.5; }); const cc = { x: c.x, y: c.y }; c.x = tower.x + 2; c.y = tower.y + 0.5;
      const heroes = g.units.filter(u => u.level && u.hp > 0), rest = heroes.map(u => u.rest); for (const h of heroes) { h.rest = true; h.cd = 99; h.specialAt = g.time + 99; } // heroes may wound creeps (a cleave did): they sit this one out
      let aimed = 0; for (let i = 0; i < 80; i++) { g.step(); aimed += g.shots.filter(p => p.t && p.t.s === 2).length; } const afterTower = hp();
      g.blast(creeps[0].x, creeps[0].y, 3, 60, 0); g.fires.push({ x: creeps[0].x, y: creeps[0].y, r: 3, s: 1, left: 1 }); g.shots.push({ id: g.nextId++, s: 1, kind: 'meteor', x0: creeps[0].x, y0: creeps[0].y, h0: 9, t: null, tx: creeps[0].x, ty: creeps[0].y, dmg: 34, siege: 0.6, age: 0, life: 0.1 });
      for (let i = 0; i < 40; i++) g.step(); const afterMagic = hp();
      creeps.forEach((u, i) => { [u.x, u.y, u.hx, u.hy] = home[i]; }); Object.assign(c, cc); heroes.forEach((h, i) => { h.rest = rest[i]; h.cd = 0; });
      return { full, afterTower, afterMagic, aimed, n: creeps.length };
    });
    assert.ok(C.n > 0); assert.equal(C.afterTower, C.full, 'a tower wounded a creep'); assert.equal(C.aimed, 0, 'something shot at a creep'); assert.equal(C.afterMagic, C.full, 'spells or fire wounded a creep');
  });

  await step('research screen shows tavern and hero progress (one real tap on the castle)', async () => {
    await page.evaluate(() => { const g = __strgl.sim, k = g.sides[0].keep, v = __strgl.view; v.auto = false; v.setZoom(21); v.aim(k.x + 1.5, k.y + 1.5, true); });
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const pt = await page.evaluate(() => { const k = __strgl.sim.sides[0].keep; return __strgl.view.screen(k.x + 1.5, 1.6, k.y + 1.5); });
    await (touch ? page.touchscreen.tap(...pt) : page.mouse.click(...pt)); await verifyKeepRadial(page, 0); await openOverview(page, press, 0, 'heroes');
    await page.waitForFunction(() => /level \d/.test(document.querySelector('.gd-state[data-hero="champion"]').textContent));
    const P = await page.evaluate(() => ({ tavern: document.querySelector('#gd-tavern').textContent, page: document.querySelector('#gd-page').innerText, champ: document.querySelector('.gd-state[data-hero="champion"]').textContent, ranger: document.querySelector('.gd-state[data-hero="ranger"]').textContent, rangerLive: __strgl.sim.units.some(u => u.s === 0 && u.type === 'ranger' && u.hp > 0),
      fits: (r => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.querySelector('.gd-frame').getBoundingClientRect()) }));
    assert.match(P.tavern, /^Tavern: open · \d+\/\d+ hp$/);
    assert.match(P.page, /A meal costs 20 food, takes 6s and restores 48% health; 30s between meals\./); assert.match(P.page, /helping with a kill \(within 8s\) earns 50% of it/);
    assert.match(P.champ, /^In the field · level [2-5]( \(max\)| · \d+\/\d+ xp) · \d+ kills, \d+ assists$/); assert.match(P.ranger, P.rangerLive ? /^In the field · level [1-5]( \(max\)| · \d+\/\d+ xp) · \d+ kills, \d+ assists$/ : /fallen|Awaiting|Training|Queued|Casualties met/); // with a real tavern the town may have recruited its own ranger by now
    assert.ok(P.fits, 'the Guide leaves the viewport');
    await shot('research-heroes');
    // With the tavern gone the same screen says so, and no hero can be recruited.
    await page.evaluate(() => { const g = __strgl.sim; g.sides[0].gold = 0; for (const b of g.buildings) if (b.s === 0 && b.type === 'tavern') b.hp = 0; });
    const idle = await page.evaluate(async () => { const { HEROES } = await import('./src/data.js'), g = __strgl.sim, id = ['ranger', 'archmage'].find(t => !g.heroBusy(0, t)); if (id) g.sides[0].losses[HEROES[id].class] = 99; return id; }); // a hero class owed to the town, with nobody living or in training
    assert.ok(idle, 'no hero class left to recruit');
    await page.waitForFunction(id => /^Tavern: none standing/.test(document.querySelector('#gd-tavern').textContent) && /Awaiting a tavern/.test(document.querySelector(`.gd-state[data-hero="${id}"]`).textContent), idle, { timeout: 5000 });
    assert.equal(await page.evaluate(id => __strgl.sim.heroAvailable(0, id), idle), false);
    await closeOverview(page, press);
  });

  assert.deepEqual(errors, []);
  assert.ok(done.length, 'no scenarios executed');
  console.log(`ok   town life (${name} ${VW}x${VH}, real render, v${VERSION}${remote ? ', ' + base : ''}): ${done.length} scenarios`); for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; console.log(`FAIL town life (${name})\n     ${e.message}\n     passed: ${done.join(', ')}`); }
  finally { await ctx.close(); }
}
try {
  browser = await launchFixtureBrowser(chromium);
  console.log("browser-build "+browser.version());
  for (const [name, opts] of selectDevices().map(name => [name, devices[name]])) await suite(name, opts);
} catch (e) { bad++; console.log('FAIL town life\n     ' + e.message); }
finally { await browser?.close(); server?.close(); }
process.exit(bad ? 1 : 0);
