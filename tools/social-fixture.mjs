// Social life and hero rivalry in a real browser, through the real entrypoint, at desktop and phone sizes. Fixed seed,
// a real click starts the match, a real Space pauses the game's own clock; each fixture arranges a few real units and
// then steps the real simulation while the real loop renders it. Screenshots are taken while the thing is on screen.
// Needs Playwright on NODE_PATH. node tools/social-fixture.mjs [port]   STRGL_SHOTS=dir saves screenshots.
// STRGL_SIZE=desktop|android and STRGL_PART=social|hero narrow a run.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8193', url = `http://127.0.0.1:${port}/?seed=5`;
const server = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, port], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => server.stdout.once('data', r));
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const SIZES = { desktop: { viewport: { width: 1440, height: 900 } }, android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' } };
let bad = 0, browser;

const HELPERS = () => {
  globalThis.__fx = {
    // Steps the real sim up to `max` ticks, a rendered frame every 4, until `each` says stop. Every tick it also checks
    // the standing rules of this suite: no creep is ever wounded unless `creepsMayBleed`, and nobody moves faster than walking.
    creepsMayBleed: false, maxStep: 0,
    async run(max, each, every = 6) { // every: sim ticks per drawn frame; long waits draw fewer (software rendering is slow)
      const g = __strgl.sim;
      for (let i = 0; i < max; i++) {
        const at = new Map(g.units.map(u => [u, [u.x, u.y]]));
        g.step();
        for (const u of g.units) { const p = at.get(u); if (p) this.maxStep = Math.max(this.maxStep, Math.hypot(u.x - p[0], u.y - p[1])); }
        if (!this.creepsMayBleed) for (const u of g.units) if (u.s === 2 && u.hp < u.max) throw new Error('a creep was wounded: ' + u.type);
        if (each && each(g, i)) return i + 1;
        if (i % every === every - 1) { __strgl.view.render(1, every * 0.05); await new Promise(r => requestAnimationFrame(r)); } // the clock is paused, so the fixture also moves the view's own time on: effects animate and fade as in play
      }
      return max;
    },
    frame: () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), // nothing ages here: the picture is of this instant
    look(x, y, zoom = 12) { const v = __strgl.view; v.setZoom(zoom); v.aim(x, y, true); },
    unit(type, s, x, y, more = {}) {
      const g = __strgl.sim, need = { melee: 'barracks', champion: 'barracks', ranged: 'range', ranger: 'range', worker: 'keep' }[type], hero = { champion: 'melee', ranger: 'ranged' }[type];
      const b = g.buildings.find(b => b.s === s && b.type === need && b.done) || g.place(s, need, need === 'barracks' ? 1 : 0, true);
      if (hero) { g.sides[s].losses[hero] = 99; b.train = type; }
      const u = g.spawn(s, type, b); b.train = null;
      return Object.assign(u, { x, y, px: x, py: y, cd: 0.2, jit: 0, jit2: 0, look: 0, state: type === 'worker' ? 'gather' : 'guard', socialAt: 1e9 }, type === 'worker' ? { kind: 'gold' } : {}, more);
    },
    seen: new WeakSet(), drawn: new WeakSet(), // events stay queued until the game's own loop draws them: count each once
    events(types) { const g = __strgl.sim, n = {}; for (const e of g.events) if (types.includes(e.type) && !this.seen.has(e)) { this.seen.add(e); n[e.type] = (n[e.type] || 0) + 1; } return n; },
  };
};

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const part = process.env.STRGL_PART; // 'social' or 'hero' runs only those fixtures (each part stands alone); unset runs all
  const step = async (label, f) => { if (part && !label.startsWith('real') && (part === 'hero') !== label.startsWith('Hero')) return; try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  // Run page code until it reports a moment worth a picture, photograph it with the game paused there, then carry on.
  const until = (f, arg) => page.evaluate(f, arg);
  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
    await page.evaluate(HELPERS);

    await step('real click starts seed 5, real Space pauses, fixture state is pinned', async () => {
      await (touch ? page.tap('#sides [data-side="0"]') : page.click('#sides [data-side="0"]'));
      await page.waitForFunction(() => __strgl.sim.human === 0 && __strgl.sim.time > 0);
      await page.keyboard.press(' '); assert.equal(await page.evaluate(() => __strgl.speed), 0, 'Space must pause');
      const S = await page.evaluate(() => {
        const g = __strgl.sim, v = __strgl.view;
        v.auto = false; g.time = 10; g.waveAt = 900; // no wave inside the fixtures g.shots = []; g.fires = [];
        for (const S of g.sides) { S.think = 1e9; S.gold = 500; S.wood = 500; S.grain = 200; } // town AI off: nothing trains, builds or researches by itself
        for (const b of g.buildings) b.train = null;
        g.units = g.units.filter(u => u.s === 2);
        g.social.quiet = true; g.social.next = [1e9, 1e9]; // pairs are made only when a fixture asks the planner for one
        return { seed: g.map.seed, creeps: g.units.length, pairs: g.social.pairs.length, bonds: g.social.bonds.size };
      });
      assert.deepEqual(S, { seed: 5, creeps: 10, pairs: 0, bonds: 0 });
    });

    await step('Good: the planner pairs two idle peasants; they walk together, face each other, talk under a speech bubble and become friends', async () => {
      const A = await until(async () => {
        const g = __strgl.sim, fx = __fx, so = g.social;
        const a = fx.unit('worker', 0, 6.5, 8.5, { socialAt: 0 }), b = fx.unit('worker', 0, 8.5, 12.0, { socialAt: 0 }), c = fx.unit('worker', 0, 7.5, 10.2);
        globalThis.__s = { a, b, c }; fx.look(7.5, 10.5);
        const gap = Math.hypot(a.x - b.x, a.y - b.y);
        so.quiet = false; so.plan(0); so.quiet = true;
        const p = __s.p = so.pairs[0]; if (!p) return { paired: false };
        await fx.run(200, () => p.phase === 'talk' && g.time > p.until - 2.2 && p.speaker === a); fx.look((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.5, 10); await fx.frame();
        const turn = (u, o) => { const d = Math.atan2(o.x - u.x, o.y - u.y) - u.dir; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
        return { paired: true, kind: p.kind, who: [p.a, p.b].every(u => u === a || u === b), gap, now: Math.hypot(a.x - b.x, a.y - b.y), phase: p.phase, facing: Math.max(turn(a, b), turn(b, a)), friendYet: !!a.friend, cIdle: !c.social };
      });
      assert.ok(A.paired && A.kind === 'talk' && A.who && A.cIdle, JSON.stringify(A)); assert.ok(A.gap > 3 && A.now < 1.2, 'they walked up to each other'); assert.equal(A.phase, 'talk'); assert.ok(A.facing < 0.1, 'facing: ' + A.facing); assert.equal(A.friendYet, false);
      await shot('1-good-conversation');
      const B = await until(async () => {
        const g = __strgl.sim, fx = __fx, so = g.social, { a, b, c, p } = __s; let chats = 0, friends = 0;
        await fx.run(120, () => { const e = fx.events(['chat', 'friends']); chats += e.chat || 0; friends += e.friends || 0; return friends > 0; }); // the game's own loop draws the hearts
        await fx.run(6); await fx.frame();
        return { why: p.why, friends, a: a.friend === b.id, b: b.friend === a.id, bonds: so.bonds.size, labour: [so.labour(a), so.labour(b), so.labour(c)], c: !!c.friend };
      });
      assert.equal(B.why, 'done'); assert.equal(B.friends, 1); assert.ok(B.a && B.b && !B.c); assert.equal(B.bonds, 1); assert.deepEqual(B.labour, [1.08, 1.08, 1]);
      await shot('2-good-friends');
    });

    await step('Good: while the friend lives a peasant really carries 8% more gold than the friendless one beside them', async () => {
      const R = await until(async () => {
        const g = __strgl.sim, fx = __fx, { a, b, c } = __s, got = new Map(), gold0 = g.sides[0].gold;
        await fx.run(600, () => { for (const u of [a, b, c]) if (u.carry) got.set(u, u.carry); return got.size === 3 && ![a, b, c].some(u => u.carry); }, 30);
        return { a: got.get(a), b: got.get(b), c: got.get(c), banked: g.sides[0].gold - gold0 };
      });
      assert.ok(Math.abs(R.a / R.c - 1.08) < 1e-9 && Math.abs(R.b / R.c - 1.08) < 1e-9, JSON.stringify(R)); assert.ok(R.banked >= R.a + R.b + R.c, 'and it reaches the keep');
    });

    await step('Good: an enemy arrow really kills the friend; the survivor mourns in view and works worse, then the grief expires', async () => {
      const A = await until(async () => {
        const g = __strgl.sim, fx = __fx, so = g.social, { a, b } = __s;
        fx.look(a.x, a.y + 1);
        g.shoot({ s: 1, x: b.x + 5, y: b.y + 2, h: 1.2, siege: 1 }, b, 999, 'arrow', 0.3); // a real enemy projectile, at the friend and nobody else
        let grief = 0, death = 0;
        await fx.run(60, () => { const e = fx.events(['grief', 'death']); grief += e.grief || 0; death += e.death || 0; return grief > 0; });
        const t0 = g.time, at = [a.x, a.y]; await fx.run(24); fx.look(a.x, a.y - 0.5, 10); await fx.frame();
        __s.t0 = t0; __s.c0 = null;
        return { dead: !g.units.includes(b) && b.hp <= 0, death, grief, bonds: so.bonds.size, friend: a.friend, left: a.grief - t0, labour: so.labour(a), stood: Math.hypot(a.x - at[0], a.y - at[1]), mourning: a.mourn > g.time };
      });
      assert.ok(A.dead && A.death === 1 && A.grief === 1, JSON.stringify(A)); assert.equal(A.bonds, 0); assert.equal(A.friend, 0); assert.equal(A.left, 22); assert.equal(A.labour, 0.85); assert.ok(A.mourning && A.stood < 0.3, 'stands and mourns');
      await shot('3-good-grief');
      const B = await until(async () => {
        const g = __strgl.sim, fx = __fx, so = g.social, { a, c, t0 } = __s, got = new Map(); let solace = 0, early = 0;
        await fx.run(600, () => { // through the whole grief: every load taken while grieving is the smaller one
          solace += fx.events(['solace']).solace || 0;
          if (g.time < t0 + 21) { if (so.labour(a) !== 0.85) early++; for (const u of [a, c]) if (u.carry) got.set(u, u.carry); }
          return g.time > t0 + 23;
        }, 30);
        fx.look(a.x, a.y - 0.5, 10); await fx.frame();
        const after = new Map(); a.carry = 0; a.timer = 0; await fx.run(400, () => { if (a.carry) after.set(a, a.carry); return after.size > 0; }, 30);
        return { solace, early, grief: a.grief, labour: so.labour(a), sad: got.get(a), plain: got.get(c), after: after.get(a), friend: a.friend, idle: (a.socialAt = 0, a.carry = 0, so.idle(a)) };
      });
      assert.equal(B.solace, 1); assert.equal(B.early, 0); assert.equal(B.grief, 0); assert.equal(B.labour, 1); assert.ok(Math.abs(B.sad / B.plain - 0.85) < 1e-9, JSON.stringify(B)); assert.equal(B.after, B.plain, 'full loads again'); assert.ok(B.idle && !B.friend, 'free to make a new friend');
      await shot('4-good-grief-expired');
    });

    await step('Evil: the planner sets two idle swordsmen from the ranks at each other; a real duel to the death, in the open, hurts nobody else', async () => {
      const A = await until(async () => {
        const g = __strgl.sim, fx = __fx, so = g.social;
        const squad = [0, 1, 2, 3, 4].map(i => fx.unit('melee', 1, 47 - (i % 2) * 0.9, 17.2 + i * 0.6));
        const creep = g.units.find(u => u.s === 2 && u.type === 'bandit' && u.camp.x > 32); // a neutral, walked past the ranks
        Object.assign(creep, { x: 45.2, y: 20.6, px: 45.2, py: 20.6 });
        fx.look(46, 18.5);
        await fx.run(700, () => g.sides[1].drill.phase === 'dress' && squad.every(u => u.drill === 'dress'), 30); // fallen in and standing easy
        const [a, b] = squad; a.socialAt = b.socialAt = 0;
        const watch = g.units.filter(u => u !== a && u !== b), hp = new Map(watch.map(u => [u, u.hp]));
        const S = g.sides[1], before = { kills: g.sides.map(X => X.kills), losses: JSON.stringify(S.losses), gold: S.gold, wood: S.wood, gems: S.gems, grain: S.grain, dmg: g.dmg(a) };
        so.quiet = false; so.plan(1); so.quiet = true;
        const p = so.pairs[0]; if (!p) return { paired: false, phase: g.sides[1].drill.phase, drill: squad.map(u => u.drill) };
        p.mortal = true; // the one die this fixture pins: this duel is to the death
        globalThis.__d = { a, b, squad, p, watch, hp, before, creep, hits: 0 };
        await fx.run(300, () => { __d.hits += fx.events(['hit']).hit || 0; return p.phase === 'fight' && Math.min(a.hp / a.max, b.hp / b.max) < 0.7; }); fx.look((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.5, 10); await fx.frame();
        const turn = (u, o) => { const d = Math.atan2(o.x - u.x, o.y - u.y) - u.dir; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
        return { paired: true, kind: p.kind, who: [p.a, p.b].every(u => u === a || u === b), phase: p.phase, gap: g.dist(a, b), facing: Math.max(turn(a, b), turn(b, a)), hp: [a.hp / a.max, b.hp / b.max], hits: __d.hits };
      });
      assert.ok(A.paired && A.kind === 'duel' && A.who, JSON.stringify(A)); assert.equal(A.phase, 'fight'); assert.ok(A.gap < 0.6 && A.facing < 0.1 && A.hits >= 3, JSON.stringify(A)); assert.ok(A.hp[0] < 1 && A.hp[1] < 1, 'both are bleeding');
      await shot('5-evil-duel');
      const B = await until(async () => {
        const g = __strgl.sim, fx = __fx, so = g.social, { a, b, p, watch, hp, before, creep } = __d, S = g.sides[1]; let blooded = 0, death = 0, harmed = null;
        await fx.run(700, () => { const e = fx.events(['blooded', 'death']); blooded += e.blooded || 0; death += e.death || 0; for (const u of watch) if (u.hp < hp.get(u) - 1e-9) harmed = u.type + ' of side ' + u.s; return p.over; }, 12);
        const w = a.hp > 0 ? a : b, l = w === a ? b : a; __d.w = w;
        fx.look(w.x, w.y - 0.5, 10); await fx.run(5); await fx.frame();
        return { why: p.why, blooded, death, harmed, loserGone: l.hp <= 0 && !g.units.includes(l), blood: w.blood, dmg: g.dmg(w) / before.dmg, armour: so.armour(w), labour: so.labour(w), creepHp: creep.hp / creep.max,
          kills: g.sides.map(X => X.kills), kills0: before.kills, losses: JSON.stringify(S.losses) === before.losses, paid: [S.gold - before.gold, S.wood - before.wood, S.gems - before.gems], free: !w.social };
      });
      assert.equal(B.why, 'death'); assert.ok(B.loserGone && B.death === 1 && B.blooded === 1, JSON.stringify(B)); assert.equal(B.harmed, null, 'an unselected unit was hurt'); assert.equal(B.creepHp, 1);
      assert.equal(B.blood, 1); assert.ok(Math.abs(B.dmg - 1.1) < 1e-9); assert.equal(B.armour, 0.95); assert.deepEqual(B.kills, B.kills0); assert.ok(B.losses, 'a duel death counted toward a hero'); assert.deepEqual(B.paid, [0, 0, 0]); assert.ok(B.free);
      await shot('6-evil-blooded');
    });

    await step('Evil: the blooded swordsman really hits an enemy 10% harder than a comrade does, and is hurt 5% less, for the rest of their life', async () => {
      const R = await until(async () => {
        const g = __strgl.sim, fx = __fx, { w, squad } = __d, plain = squad.find(u => u.hp > 0 && u !== w);
        for (const u of [w, plain]) u.hp = u.max;
        Object.assign(w, { x: 44, y: 28.6, px: 44, py: 28.6 }); Object.assign(plain, { x: 50, y: 28.6, px: 50, py: 28.6 });
        const v1 = fx.unit('melee', 0, 44.9, 28.6), v2 = fx.unit('melee', 0, 50.9, 28.6), first = new Map(), last = new Map([w, plain, v1, v2].map(u => [u, u.hp]));
        fx.look(47, 28.6);
        await fx.run(200, () => { for (const u of [w, plain, v1, v2]) { if (u.hp < last.get(u) - 1e-9 && !first.has(u)) first.set(u, last.get(u) - u.hp); last.set(u, u.hp); } return first.size === 4; });
        await fx.frame(); const out = { dealt: first.get(v1), plainDealt: first.get(v2), taken: first.get(w), plainTaken: first.get(plain), blood: w.blood };
        for (const u of [v1, v2]) u.hp = 0; await fx.run(3); // the sparring partners leave the field
        await fx.run(400, null, 30); fx.look(w.x, w.y - 0.5, 10); await fx.run(12); await fx.frame(); return { ...out, still: w.blood, alive: w.hp > 0 };
      });
      assert.ok(Math.abs(R.dealt / R.plainDealt - 1.1) < 1e-9 && Math.abs(R.taken - R.plainTaken * 0.95) < 0.01, JSON.stringify(R)); // both blows land in a tick that also regenerates 0.075 assert.ok(R.alive && R.still === 1, 'the bonus is for life');
      await shot('7-evil-blooded-later');
    });

    await step('Evil: two thralls duel; the winner is blooded as a worker (heavier loads, no combat bonus)', async () => {
      const R = await until(async () => {
        const g = __strgl.sim, fx = __fx, so = g.social, S = g.sides[1];
        const a = fx.unit('worker', 1, 58.6, 25.4), b = fx.unit('worker', 1, 56.2, 24.2), c = fx.unit('worker', 1, 57.6, 26.6);
        fx.look(58, 26);
        const p = so.start('duel', a, b, true);
        await fx.run(900, () => p.over, 20);
        const w = a.hp > 0 ? a : b, got = new Map();
        await fx.run(700, () => { for (const u of [w, c]) if (u.carry) got.set(u, u.carry); return got.size === 2; }, 30); fx.look(w.x, w.y - 0.5, 10); await fx.frame();
        return { why: p.why, blood: w.blood, power: so.power(w), armour: so.armour(w), labour: so.labour(w), load: got.get(w) / got.get(c), cHp: c.hp / c.max };
      });
      assert.equal(R.why, 'death'); assert.equal(R.blood, 1); assert.equal(R.power, 1); assert.equal(R.armour, 1); assert.equal(R.labour, 1.12); assert.ok(Math.abs(R.load - 1.12) < 1e-9, JSON.stringify(R)); assert.equal(R.cHp, 1);
      await shot('8-evil-thrall-blooded');
    });

    await step('Hero: with a live camp on their own bank a hero hunts it (only a hero can wound a creep) and does not go after the enemy hero', async () => {
      const R = await until(async () => {
        const g = __strgl.sim, fx = __fx;
        g.units = g.units.filter(u => u.s !== 1 || u.type === 'worker'); // the Evil squad leaves the field between fixtures
        for (const s of [0, 1]) { const t = g.buildings.find(b => b.s === s && b.type === 'tavern'); if (t) Object.assign(t, { done: true, progress: 1, hp: t.max }); else g.place(s, 'tavern', 0, true); }
        const a = fx.unit('champion', 0, 20, 18.5), b = fx.unit('champion', 1, 44, 18.5), camp = g.huntCamp(a), d0 = Math.hypot(camp.x - a.x, camp.y - a.y);
        globalThis.__h = { a, b }; fx.look(camp.x, camp.y); fx.creepsMayBleed = true;
        let hunted = 0, bled = null; const creeps = g.units.filter(u => u.s === 2 && u.camp === camp);
        await fx.run(500, () => { if (a.hunt || b.hunt) hunted++; bled = creeps.find(c => c.hp < c.max); return !!bled && a.hp < a.max; }, 12); await fx.frame();
        return { camp: !!camp, live: !camp.cleared, hunted, near: Math.hypot(camp.x - a.x, camp.y - a.y), d0, bled: !!bled, by: bled && bled.last === a.id, target: a.target && a.target.s, rivalFar: Math.hypot(a.x - b.x, a.y - b.y) > 10, heroes: g.units.filter(u => ['champion', 'ranger', 'archmage'].includes(u.type)).length };
      });
      assert.ok(R.camp && R.live && R.bled && R.by, JSON.stringify(R)); assert.equal(R.hunted, 0, 'a rival hunt began with a camp still standing'); assert.ok(R.near < R.d0 - 3 && R.d0 > 5 && R.target === 2 && R.rivalFar, JSON.stringify(R)); assert.equal(R.heroes, 2);
      await shot('9-hero-camp-first');
    });

    await step('Hero: with every camp cleared the two heroes seek each other out, meet in the open by the bridge and fight with real blows', async () => {
      const R = await until(async () => {
        const g = __strgl.sim, fx = __fx, { a, b } = __h;
        g.units = g.units.filter(u => u.s !== 2); g.reap(); // the camps are spent
        for (const u of [a, b]) Object.assign(u, { hp: u.max, hungry: false, rest: false, target: null, slot: null, cd: 0.3, look: 0 });
        Object.assign(a, { x: 20, y: 18.5, px: 20, py: 18.5 }); Object.assign(b, { x: 44, y: 18.5, px: 44, py: 18.5 });
        Object.assign(__h, { hits: 0, dive: 0, sought: 0 }); fx.look(32, 18.5, 14);
        await fx.run(600, () => { __h.hits += fx.events(['hit']).hit || 0; if (a.hunt && b.hunt) __h.sought++; for (const u of [a, b]) if (g.covered(1 - u.s, u.x, u.y)) __h.dive++; return a.target === b && b.target === a && Math.max(a.hp / a.max, b.hp / b.max) < 0.85; }, 8);
        fx.look((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.5, 10); await fx.frame();
        return { cleared: g.camps.every(c => c.cleared), sought: __h.sought, hits: __h.hits, hp: [a.hp / a.max, b.hp / b.max], at: [a.x, b.x], y: [a.y, b.y], gap: g.dist(a, b), dive: __h.dive };
      });
      assert.ok(R.cleared && R.sought > 20, JSON.stringify(R)); assert.ok(R.hits >= 2 && R.hp[0] < 0.85 && R.hp[1] < 0.85, 'both are wounded: ' + JSON.stringify(R)); assert.ok(R.at.every(x => Math.abs(x - 32) < 6) && R.gap < 1, 'in the middle, toe to toe'); assert.equal(R.dive, 0);
      await shot('10-hero-rival-fight');
    });

    await step('Hero: the badly hurt hero breaks off, walks home and recovers over a paid tavern meal; the other does not follow under the guns', async () => {
      const A = await until(async () => {
        const g = __strgl.sim, fx = __fx, { a, b } = __h; let fled = null, low = 1, paid = 0, last = g.sides.map(S => S.grain);
        await fx.run(900, () => { for (const u of [a, b]) { if (g.covered(1 - u.s, u.x, u.y)) __h.dive++; if (!fled && u.flee) { fled = u; low = u.hp / u.max; } } if (fled && fled.meal && !paid) paid = last[fled.s] - g.sides[fled.s].grain; last = g.sides.map(S => S.grain); return a.hp <= 0 || b.hp <= 0 || !!(fled && fled.meal && fled.meal.left < 4); }, 12);
        if (!fled) return { fled: false, hp: [a.hp / a.max, b.hp / b.max] };
        __h.fled = fled; fx.look(fled.x, fled.y - 0.5, 10); await fx.frame();
        const other = fled === a ? b : a;
        return { fled: true, side: fled.s, low, eating: !!fled.meal, hp: fled.hp / fled.max, paid, alive: a.hp > 0 && b.hp > 0, dive: __h.dive, otherTarget: other.target === fled, home: Math.hypot(fled.x - g.cx(g.sides[fled.s].keep), fled.y - g.cy(g.sides[fled.s].keep)) };
      });
      assert.ok(A.fled && A.alive && A.eating, JSON.stringify(A)); assert.ok(A.low < 0.4 && A.low > 0.1, 'broke off hurt, not dead: ' + A.low); assert.ok(A.paid > 19 && A.paid <= 20, 'the meal costs 20 food: ' + A.paid); assert.ok(A.home < 13 && !A.otherTarget, JSON.stringify(A)); assert.equal(A.dive, 0, 'a hero followed under the enemy guns');
      await shot('11-hero-tavern-recovery');
      const B = await until(async () => {
        const g = __strgl.sim, fx = __fx, { a, b, fled } = __h;
        await fx.run(500, () => { for (const u of [a, b]) if (g.covered(1 - u.s, u.x, u.y)) __h.dive++; return !fled.meal && fled.hp > fled.max * 0.9 && !!fled.hunt; }, 20);
        return { hp: fled.hp / fled.max, rest: !!fled.rest, flee: !!fled.flee, hunting: !!fled.hunt, dive: __h.dive, levels: [a.level, b.level], heroes: g.units.filter(u => ['champion', 'ranger', 'archmage'].includes(u.type)).length };
      });
      assert.ok(B.hp > 0.9 && !B.rest && !B.flee && B.hunting, 'recovered and out again: ' + JSON.stringify(B)); assert.equal(B.dive, 0); assert.equal(B.heroes, 2);
    });

    const F = await page.evaluate(() => ({ maxStep: __fx.maxStep, creeps: __strgl.sim.units.filter(u => u.s === 2).every(u => u.hp === u.max), pairs: __strgl.sim.social.pairs.length }));
    assert.ok(F.maxStep < 0.3, 'someone moved faster than walking: ' + F.maxStep);
    assert.deepEqual(errors, []);
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}) ${url}: ${done.length} fixtures, fastest step ${F.maxStep.toFixed(3)} cells`);
    for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; await shot('FAIL').catch(() => {}); console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(', ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

try {
  browser = await chromium.launch({ channel: process.env.STRGL_CHROME_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.env.STRGL_SIZE;
  for (const [name, opts] of Object.entries(SIZES)) if (!only || only === name) await suite(name, opts);
} finally { await browser?.close(); server?.kill(); }
process.exit(bad ? 1 : 0);
