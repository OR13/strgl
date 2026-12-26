// Short deterministic gameplay fixtures in a real browser, through the real entrypoint. One pass per viewport:
// fixed seed (?seed=), a real click starts the match, a real Space pauses the game's own clock, the test arranges a
// handful of units and then steps the real simulation in bounded increments while the real loop renders it.
// Asserts progress, damage and its provenance, and no persistent overlap or stationary pile; never transient contact.
// Needs Playwright on NODE_PATH. node tools/fixture-test.mjs [port | https://live.url/]   STRGL_SHOTS=dir saves screenshots.
import { launchFixtureBrowser, openOverview, closeOverview, verifyKeepRadial, devices, selectDevices, startServer, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = process.argv[2] || '8192', remote = /^https?:/.test(arg);
const server = remote ? null : await startServer(arg);
const base = remote ? arg : `http://127.0.0.1:${server.address().port}/`, url = base + '?seed=5';
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

let bad = 0, browser;

// Runs in the page. Steps the real sim up to `max` ticks, a rendered frame every 4, until `each` says stop.
const HELPERS = () => {
  globalThis.__fx = {
    async run(max, each) { const g = __strgl.sim; for (let i = 0; i < max; i++) { g.step(); if (each(g, i)) return i + 1; if (i % 4 === 3) await new Promise(r => requestAnimationFrame(r)); } return max; },
    frame: () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    look(x, y, zoom = 21) { const v = __strgl.view; v.setZoom(zoom); v.aim(x, y, true); },
    unit(type, s, x, y, more = {}) { // a real unit from its real building, then put in place with every random draw pinned
      const g = __strgl.sim, need = { melee: 'barracks', champion: 'barracks', ranged: 'range', wizard: 'academy', worker: 'keep' }[type];
      const b = g.standing(s, need) || g.place(s, need, 0, true); if (!b.done) { b.done = true; b.progress = 1; b.hp = b.max; } // one of each per town: finish the site rather than add a twin
      if (type === 'champion') { g.sides[s].losses.melee = 99; b.train = type; }
      const u = g.spawn(s, type, b); b.train = null;
      return Object.assign(u, { x, y, px: x, py: y, cd: 0.2, jit: 0, jit2: 0, look: 0, state: type === 'worker' ? 'idle' : 'guard' }, more);
    },
  };
};

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [], { width: VW, height: VH } = opts.viewport;
  const press = selector => pressControl(page,selector,touch);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  const notes = [];
  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
    await page.evaluate(HELPERS);
    await shot('menu');

    await step('real click starts seed 5, real Space pauses, fixture state is pinned', async () => {
      await pressControl(page,'#sides [data-side="0"]',touch);
      await page.waitForFunction(() => __strgl.sim.human === 0 && __strgl.sim.time > 0);
      await page.evaluate(()=>document.activeElement?.blur()); // map hotkey, not Space activation of the focused Menu button
      await page.keyboard.press(' '); assert.equal(await page.evaluate(() => __strgl.speed), 0, 'Space must pause');
      const t = await page.evaluate(() => __strgl.sim.time); await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => __strgl.sim.time), t, 'the paused game must not step itself');
      const S = await page.evaluate(async () => {
        const g = __strgl.sim, { rng, MID, LANES } = await import('./src/map.js'), v = __strgl.view;
        const camp = type => g.camps.find(c => c.type === type && c.x < MID);
        Object.assign(__fx, { trollCamp: camp('troll'), banditCamp: camp('bandit'), road: LANES[1] });
        v.auto = false; // the test places the camera; Follow would cut away
        g.rand = rng(4242); g.time = 10; g.nextId = 1000; g.waveAt = 610; // no wave inside the fixture (under 60 s of battle)
         g.shots = []; g.fires = [];
        for (const S of g.sides) { S.think = 1e9; S.gold = 500; S.wood = 500; } // town AI off: nothing trains, builds or researches by itself
        for (const b of g.buildings) b.train = null;
        g.units = g.units.filter(u => u.s === 2);
        g.sides[0].tech.add('m1').add('m2').add('m3'); for (const t of ['academy', 'guild', 'range']) { const b = g.standing(0, t) || g.place(0, t, 0, true); b.done = true; b.progress = 1; b.hp = b.max; } // wizards with broad blasts that leave fire
        return { seed: g.map.seed, creeps: g.units.length, camps: g.camps.length, m3: g.active(0, 'm3'), winner: g.winner };
      });
      assert.deepEqual(S, { seed: 5, creeps: 20, camps: 8, m3: true, winner: -1 });
    });

    await step('tower shoots an enemy and ignores a creep in range', async () => {
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, fx = __fx, tower = g.standing(0,'tower') || g.place(0, 'tower', 0, true), tx = g.cx(tower), ty = g.cy(tower);
        const troll = g.units.find(u => u.s === 2 && u.type === 'troll' && u.camp === fx.trollCamp);
        // Starting towers now occupy different plots and fire more strongly. Keep
        // the creep on open ground inside range (not embedded in the tower), and
        // keep the opposing worker alive long enough to measure repeat shots.
        const spots=[];for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
          const x=Math.floor(tx)+dx+.5,y=Math.floor(ty)+dy+.5;
          if(g.open(x|0,y|0)&&Math.hypot(x-tx,y-ty)<5.5)spots.push({x,y});
        }
        // Use a local reachable home and leash: the original distant camp
        // is separated by forest and is not the subject of this tower fixture.
        const old={camp:troll.camp,hx:troll.hx,hy:troll.hy};
        const wideLine=(a,b)=>{
          for(let i=0;i<=20;i++){
            const x=a.x+(b.x-a.x)*i/20,y=a.y+(b.y-a.y)*i/20;
            for(const dx of [-.7,0,.7])for(const dy of [-.7,0,.7])if(!g.open(Math.floor(x+dx),Math.floor(y+dy)))return false;
          }return true;
        };
        let pair; outer:
        for(const a of spots)for(const b of spots){
          const d=Math.hypot(a.x-b.x,a.y-b.y);
          if(d>3.1&&d<4.8&&wideLine(a,b)){pair=[a,b];break outer;}
        }
        if(!pair)throw Error('no open tower-range approach to camp');
        const [spot,home]=pair;
        Object.assign(troll,{...spot,px:spot.x,py:spot.y,hx:home.x,hy:home.y,camp:{...old.camp,x:home.x,y:home.y}});
        const initialHome=Math.hypot(troll.x-troll.hx,troll.y-troll.hy);
        const fspot=spots.find(p=>Math.hypot(p.x-spot.x,p.y-spot.y)>1.5&&Math.hypot(p.x-home.x,p.y-home.y)>1.5)||spots.at(-1);
        const foe=fx.unit('worker',1,fspot.x,fspot.y);foe.hp=foe.max=100000;fx.look(tx,ty);
        const seen = { atCreep: 0, atFoe: 0, inRange: 0 }, ids = new Set();
        await fx.run(80, g => { // 4 s
          if (Math.hypot(troll.x - tx, troll.y - ty) < 6.5) seen.inRange++;
          for (const p of g.shots) if (!ids.has(p.id)) { ids.add(p.id); if (p.t === troll) seen.atCreep++; if (p.t === foe) seen.atFoe++; }
        });
        await fx.frame();
        const out = { ...seen, troll: troll.hp === troll.max, foeHurt: foe.hp < foe.max, by: foe.by ?? null, foeDead: foe.hp <= 0, home: Math.hypot(troll.x - troll.hx, troll.y - troll.hy) < initialHome - 1 };
        g.units = g.units.filter(u => u !== foe); g.shots = []; Object.assign(troll, old,{ x:old.hx,y:old.hy,px:old.hx,py:old.hy,hp:troll.max });
        return out;
      });
      await shot('tower');
      assert.ok(R.inRange >= 40, 'the creep must spend the fixture inside tower range: ' + R.inRange); assert.equal(R.atCreep, 0, 'tower shot at a creep'); assert.ok(R.troll, 'tower wounded a creep');
      assert.ok(R.atFoe >= 2 && R.foeHurt && R.by === 0, 'tower must shoot the enemy beside it: ' + JSON.stringify(R)); assert.ok(R.home, 'the creep should walk home');
      notes.push(`tower fired ${R.atFoe} arrows at the enemy, 0 at the creep in range`);
    });

    await step('swordsman, archer and wizard splash/fire fight an enemy inside a camp without touching creeps', async () => {
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, fx = __fx, c = fx.banditCamp, creeps = g.units.filter(u => u.s === 2 && u.camp === c);
        const foe = fx.unit('worker', 1, c.x, c.y + 0.3); foe.hp = foe.max = 1e6; // an enemy standing among the creeps soaks the blows
        const sword = fx.unit('melee', 0, c.x + 1.6, c.y + 0.3), archer = fx.unit('ranged', 0, c.x, c.y + 2.6), wiz = fx.unit('wizard', 0, c.x + 0.6, c.y + 3.4);
        fx.look(c.x, c.y + 1, 14);
        const mine = [sword, archer, wiz], seen = { fireballs: 0, arrows: 0, blastOnCreep: 0, fireOnCreep: 0, creepTargeted: 0, creepShot: 0, swordStruck: 0 }, ids = new Set(), hp0 = mine.map(u => u.hp);
        await fx.run(160, g => { // 8 s
          for (const p of g.shots) { if (!ids.has(p.id)) { ids.add(p.id); if (p.kind === 'fireball') seen.fireballs++; if (p.kind === 'arrow') seen.arrows++; if (p.t && p.t.s === 2) seen.creepShot++; }
            if (p.kind === 'fireball' && p.age + 0.05 >= p.life && creeps.some(u => Math.hypot(u.x - p.tx, u.y - p.ty) < 1.8 + u.r)) seen.blastOnCreep++; }
          for (const f of g.fires) if (creeps.some(u => Math.hypot(u.x - f.x, u.y - f.y) < f.r)) seen.fireOnCreep++;
          for (const u of mine) if (u.target && u.target.s === 2) seen.creepTargeted++;
          if (sword.target === foe && g.dist(sword, foe) <= g.range(sword)) seen.swordStruck++;
        });
        await fx.frame();
        return { ...seen, foeLoss: Math.round(1e6 - foe.hp), by: foe.by, creeps: creeps.map(u => u.hp === u.max && u.by == null), n: creeps.length, mineHp: mine.every((u, i) => u.hp === hp0[i]), camp: c.id, cleared: c.cleared };
      });
      await shot('splash');
      assert.equal(R.n, 3); assert.ok(R.fireballs >= 2 && R.arrows >= 3 && R.swordStruck > 20, 'all three soldiers must actually fight the enemy: ' + JSON.stringify(R));
      assert.ok(R.foeLoss > 60 && R.by === 0, 'the enemy among the creeps must be wounded by Good: ' + JSON.stringify(R));
      assert.ok(R.blastOnCreep >= 1 && R.fireOnCreep >= 10, 'blast and fire must really cover creeps for this to prove anything: ' + JSON.stringify(R));
      assert.deepEqual(R.creeps, [true, true, true], 'a non-hero wounded a creep'); assert.equal(R.creepTargeted + R.creepShot, 0, 'a non-hero aimed at a creep');
      assert.ok(R.mineHp, 'creeps wounded an ordinary soldier'); assert.equal(R.cleared, false);
      notes.push(`${R.fireballs} fireballs, ${R.arrows} arrows and fire over the camp dealt ${R.foeLoss} to the enemy and 0 to creeps`);
    });

    await step('hero and creeps fight each other; the hero alone clears the camp and is paid for it', async () => {
      const A = await page.evaluate(async () => {
        const g = __strgl.sim, fx = __fx, c = fx.banditCamp, creeps = g.units.filter(u => u.s === 2 && u.camp === c);
        g.units = g.units.filter(u => u.s === 2 || u.type === 'melee'); g.shots = []; g.fires = []; // the swordsman stays as a bystander
        const sword = g.units.find(u => u.s === 0), hero = fx.unit('champion', 0, c.x + 1.3, c.y + 1.7), S = g.sides[0];
        const st = __fx.hunt = { c, creeps, hero, sword, gold: S.gold, gems: S.gems, swordHp: sword.hp, heroMin: hero.hp, by: [], swordAimed: 0, ticks: 0 };
        st.each = g => { st.ticks++; st.heroMin = Math.min(st.heroMin, hero.hp); if (sword.target && sword.target.s === 2) st.swordAimed++; for (const u of creeps) if (u.hp <= 0 && !u.seen) { u.seen = true; st.by.push(u.by); } };
        await fx.run(200, g => { st.each(g); return hero.hp < hero.max && creeps.reduce((a, u) => a + Math.max(0, u.hp), 0) < 150; });
        await fx.frame();
        return { heroHurt: hero.hp < hero.max, creepHp: creeps.reduce((a, u) => a + Math.max(0, u.hp), 0), ticks: st.ticks };
      });
      await shot('hunt');
      assert.ok(A.heroHurt && A.creepHp < 150, 'hero and creeps never traded blows: ' + JSON.stringify(A));
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, fx = __fx, st = fx.hunt, S = g.sides[0];
        await fx.run(1200 - st.ticks, g => { st.each(g); return st.c.cleared; }); // bounded: 60 s of battle in all
        await fx.frame();
        const out = { cleared: st.c.cleared, secs: st.ticks / 20, hero: st.hero.hp > 0, heroMin: Math.round(st.heroMin), max: st.hero.max, by: st.by, gold: +(S.gold - st.gold).toFixed(3), gems: +(S.gems - st.gems).toFixed(3), sword: st.sword.hp === st.swordHp, swordAimed: st.swordAimed, others: g.camps.filter(k => k.cleared).length };
        g.units = g.units.filter(u => u.s === 2);
        return out;
      });
      assert.ok(R.cleared, 'the hero did not clear the camp in 60 s: ' + JSON.stringify(R)); assert.ok(R.hero, 'the hero fell'); assert.ok(R.heroMin < R.max, 'creeps must wound the hero');
      assert.deepEqual(R.by, [0, 0, 0], 'every creep must die to Good'); assert.deepEqual([R.gold, R.gems], [54, 1.05], 'the reward is three bandits, paid once');
      assert.ok(R.sword && R.swordAimed === 0, 'creeps and the bystander swordsman must ignore each other: ' + JSON.stringify(R)); assert.equal(R.others, 1, 'only this camp is cleared');
      notes.push(`hero cleared the camp in ${R.secs}s (down to ${R.heroMin}/${R.max} hp) for ${R.gold} gold`);
    });

    await step('a column passes the last waypoint, surrounds the fortress and wounds it; no persistent overlap or stalled pile', async () => {
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, fx = __fx, K = g.sides[1].keep, army = [], types = i => i < 12 ? 'melee' : i < 16 ? 'ranged' : 'wizard';
        // Alternate the final waypoint and the march beyond it.
        const [endX, endY] = fx.road.at(-1), lastStep = fx.road.length - 1;
        for (let i = 0; i < 18; i++) army.push(fx.unit(types(i), 0, endX + 2 - i * 0.45, endY, { state: 'march', lane: 1, step: lastStep + (i & 1), jit: ((i * 7) % 5 - 2) * 0.1, jit2: ((i * 3) % 5 - 2) * 0.1, look: (i % 3) * 0.1, cd: 0 }));
        fx.look(g.cx(K) - 3, g.cy(K), 16);
        const hp = K.hp, x0 = army.map(u => u.x), struck = new Set(), onKeep = new Set(), since = new Map(), last = new Map(), streak = new Map(); let overlap = 0, worstStall = 0, n = 0, fireballsAtKeep = 0; const ids = new Set();
        const ticks = await fx.run(600, g => { // bounded: 30 s
          n++; const live = army.filter(u => u.hp > 0);
          for (const u of live) if (u.target && g.dist(u, u.target) <= g.range(u)) { struck.add(u.id); if (u.target === K) onKeep.add(u.id); }
          for (const p of g.shots) if (!ids.has(p.id)) { ids.add(p.id); if (p.kind === 'fireball' && p.t === K) fireballsAtKeep++; }
          for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) { // overlap only counts once it has lasted a full second of battle
            const k = live[a].id * 1e5 + live[b].id;
            if (Math.hypot(live[a].x - live[b].x, live[a].y - live[b].y) < (live[a].r + live[b].r) * 0.5) { if (!since.has(k)) since.set(k, n); else if (n - since.get(k) === 20) overlap++; } else since.delete(k);
          }
          if (n % 40 === 0) for (const u of live) { // a stall: out of reach of a living target, not queueing for a place, and not moving, for 2 s windows in a row
            const p = last.get(u.id); last.set(u.id, [u.x, u.y]); if (!p) continue;
            const t = u.target, stuck = (!t || (t.hp > 0 && g.dist(u, t) > g.range(u))) && Math.hypot(u.x - p[0], u.y - p[1]) < 0.15 && !(u.slot && u.slot.rank > 0);
            if (stuck) { const k = (streak.get(u.id) || 0) + 1; streak.set(u.id, k); worstStall = Math.max(worstStall, k); } else streak.delete(u.id);
          }
          return n >= 300 && hp - K.hp >= 400 && onKeep.size >= 10; // at least 15 s, so a pile would have time to show
        });
        await fx.frame();
        const live = army.filter(u => u.hp > 0), on = live.filter(u => u.target === K && g.dist(u, K) <= g.range(u));
        return { secs: ticks / 20, loss: Math.round(hp - K.hp), by: K.by, keepLeft: Math.round(K.hp), struck: struck.size, onKeep: onKeep.size, live: live.length, overlap, worstStall, fireballsAtKeep,
          advanced: army.filter((u, i) => u.x > x0[i] + 3).length, pastWaypoint: army.filter(u => u.step > lastStep).length, creepAimed: army.filter(u => u.target && u.target.s === 2).length,
          sides: [...new Set(on.map(u => u.x < K.x ? 'W' : u.x > K.x + K.w ? 'E' : u.y < K.y ? 'N' : 'S'))].sort().join(''), winner: g.winner };
      });
      await shot('crowd');
      assert.ok(R.loss >= 400 && R.by === 0, 'the fortress must lose real hit points to Good: ' + JSON.stringify(R)); assert.equal(R.winner, -1, 'fixture should stop before the fortress falls');
      assert.equal(R.advanced, 18, 'every soldier must make progress up the road: ' + JSON.stringify(R)); assert.ok(R.pastWaypoint >= 9, 'soldiers past the last waypoint must go on to the keep: ' + JSON.stringify(R));
      assert.ok(R.struck >= 16 && R.onKeep >= 10, 'most of the column must reach something to attack: ' + JSON.stringify(R)); assert.ok(R.sides.length >= 2, 'attackers should spread round the fortress: ' + R.sides);
      assert.ok(R.fireballsAtKeep >= 1, 'wizards must fire on the fortress'); assert.equal(R.creepAimed, 0);
      assert.equal(R.overlap, 0, 'soldiers stayed overlapped for a second or more: ' + JSON.stringify(R)); assert.ok(R.worstStall <= 2, `a soldier stood stalled for ${R.worstStall * 2}s: ` + JSON.stringify(R));
      notes.push(`18-soldier column took ${R.loss} off the fortress in ${R.secs}s from sides ${R.sides}, ${R.struck}/18 struck, 0 persistent overlaps, worst stall ${R.worstStall * 2}s`);
    });

    await step('real tap on the castle still opens research; Space resumes', async () => {
      const p = await page.evaluate(async () => { const g = __strgl.sim, k = g.sides[0].keep, v = __strgl.view; __fx.look(k.x + k.w / 2, k.y + k.h / 2); await __fx.frame(); return v.screen(k.x + k.w / 2, 1.6, k.y + k.h / 2); });
      assert.ok(p[0] > 20 && p[0] < VW - 20 && p[1] > 100 && p[1] < VH - 60, 'castle not on screen: ' + p);
      await (touch ? page.touchscreen.tap(...p) : page.mouse.click(...p)); await verifyKeepRadial(page, 0); await openOverview(page, press, 0);
      assert.equal(await page.evaluate(() => document.querySelector('#guide').dataset.mode), 'own');
      await shot('research'); await closeOverview(page, press); await page.waitForFunction(() => __strgl.panel === -1);
      const t = await page.evaluate(() => { document.activeElement?.blur(); return __strgl.sim.time; }); await page.keyboard.press(' ');
      await page.waitForFunction(t => __strgl.speed === 1 && __strgl.sim.time > t + 0.5, t, { timeout: 15000 });
    });

    const urls = await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /\.(js|css)(\?|$)/.test(n)));
    const v = new Set(urls.map(u => u.split('?v=')[1])); assert.deepEqual([...v], [VERSION], 'asset versions ' + [...v]);
    assert.deepEqual(errors, []);
    assert.ok(done.length, 'no scenarios executed');
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}) ${url}: ${done.length} fixtures, ${urls.length} assets at v${VERSION}`);
    for (const d of done) console.log('       - ' + d); for (const n of notes) console.log('       * ' + n);
  } catch (e) { bad++; await shot('FAIL').catch(() => {}); console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(', ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

try {
  browser = await launchFixtureBrowser(chromium);
  console.log("browser-build "+browser.version());
  for (const [name, opts] of selectDevices().map(name => [name, devices[name]])) await suite(name, opts);
} finally { await browser?.close(); server?.close(); }
process.exit(bad ? 1 : 0);
