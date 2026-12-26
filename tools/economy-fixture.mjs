// Short deterministic economy fixture in a real browser, through the real entrypoint, at desktop and phone sizes.
// Fixed seed (?seed=5), a real click starts the match, a real Space pauses the game's own clock; the test then steps
// the real simulation in bounded increments while the real loop renders it. Covers: the hunting lodge (researched with
// the real two-step hotkey, paid for, raised by workers, drawn for both factions), one building of each type, the prices
// on the research screen against what recruiting really debits, workers leaving with a wave, and tower damage with
// creeps left alone. Needs Playwright on NODE_PATH.
// node tools/economy-fixture.mjs [port]   STRGL_SHOTS=dir saves screenshots.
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
    async run(max, each) { const g = __strgl.sim; for (let i = 0; i < max; i++) { g.step(); g.events.length = 0; if (each && each(g, i)) return i + 1; if (i % 4 === 3) await new Promise(r => requestAnimationFrame(r)); } return max; },
    frame: () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    look(x, y, zoom = 21) { const v = __strgl.view; v.setZoom(zoom); v.aim(x, y, true); },
    finished(s, type) { const g = __strgl.sim, b = g.standing(s, type) || g.place(s, type, 0, true); return Object.assign(b, { done: true, progress: 1, hp: b.max }); },
    rich(s) { Object.assign(__strgl.sim.sides[s], { gold: 5000, wood: 5000, grain: 500, gems: 50 }); },
  };
};

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
    await page.evaluate(HELPERS);

    await step('real click starts seed 5 as Good, real Space pauses, the town AI is parked', async () => {
      await (touch ? page.tap('#sides [data-side="0"]') : page.click('#sides [data-side="0"]'));
      await page.waitForFunction(() => __strgl.sim.human === 0 && __strgl.sim.time > 0);
      await page.keyboard.press(' '); assert.equal(await page.evaluate(() => __strgl.speed), 0, 'Space must pause');
      const S = await page.evaluate(async () => {
        const g = __strgl.sim, { rng } = await import('./src/map.js');
        __strgl.view.auto = false; g.rand = rng(4242); g.time = 10; g.waveAt = 1e9; g.shots = []; g.fires = [];
        for (const S of g.sides) S.think = 1e9;
        for (const b of g.buildings) b.train = null;
        g.units = g.units.filter(u => u.s === 2 || u.type === 'worker');
        return { seed: g.map.seed, creeps: g.units.filter(u => u.s === 2).length, lodges: [g.hasLodge(0), g.hasLodge(1)], workers: g.census(0).town };
      });
      assert.deepEqual(S, { seed: 5, creeps: 10, lodges: [false, false], workers: 5 });
    });

    await step('the lodge is researched in two steps, paid for once, raised by a worker over time, and is the only one', async () => {
      await page.evaluate(() => __fx.rich(0));
      await page.keyboard.press('t'); // first press: opens your research on the node and selects it, buys nothing
      await page.waitForFunction(() => __strgl.panel === 0 && document.querySelector('#tip b')?.textContent === 'Hunting lodge');
      assert.equal(await page.evaluate(() => __strgl.sim.sides[0].tech.has('l1')), false, 'the first press must not buy');
      const tipText = await page.evaluate(() => document.querySelector('#tip').innerText.replace(/\s+/g, ' '));
      assert.match(tipText, /Hunting lodge: construction costs 65 gold · 80 wood · 13s/); assert.match(tipText, /Tap again to research/);
      await shot('research-lodge');
      const gold = await page.evaluate(() => __strgl.sim.sides[0].gold);
      await page.keyboard.press('t'); // second press on the selected node: buys it
      const R = await page.evaluate(async gold => {
        const g = __strgl.sim, S = g.sides[0], fx = __fx, out = { bought: S.tech.has('l1'), techPaid: gold - S.gold, before: g.hasLodge(0) };
        const g0 = S.gold, w0 = S.wood; g.runTown(S); // first town decision opens the site; its building snapshot predates the new site
        const site = g.standing(0, 'lodge'); out.site = !!site && !site.done; out.paid = [g0 - S.gold, w0 - S.wood].map(Math.round); g.runTown(S); // next scheduled decision sees the new site and books its builder
        out.builders = g.units.filter(u => u.state === 'build' && u.site === site).length;
        const z = [S.gold, S.wood]; out.twin = [g.build(0, 'lodge'), g.place(0, 'lodge', 0, true), g.canBuild(0, 'lodge')]; out.twinFree = z[0] === S.gold && z[1] === S.wood;
        out.plot = [site.x, site.y]; out.door = g.door(site); out.doorOpen = g.open(out.door.x | 0, out.door.y | 0);
        return out;
      }, gold);
      assert.equal(R.bought, true, 'the second press must buy'); assert.equal(R.techPaid, 40); assert.equal(R.before, false);
      assert.equal(R.site, true); assert.equal(R.builders, 1); assert.ok(R.paid[0] >= 65 && R.paid[1] >= 80, 'site unpaid: ' + R.paid);
      assert.deepEqual(R.twin, [null, null, false]); assert.equal(R.twinFree, true); assert.deepEqual(R.plot, [8, 7]); assert.equal(R.doorOpen, true);
      await page.keyboard.press('Escape');
      const half = await page.evaluate(async () => { const g = __strgl.sim, site = g.standing(0, 'lodge'); __fx.look(9, 9, 9); await __fx.run(400, () => site.progress > 0.5); await __fx.frame(); return { p: site.progress, has: g.hasLodge(0), t: g.time }; });
      assert.ok(half.p > 0.5 && half.p < 1 && half.has === false, 'a half-built lodge must not count: ' + JSON.stringify(half));
      await shot('lodge-site');
      const end = await page.evaluate(async t0 => { const g = __strgl.sim, site = g.standing(0, 'lodge'); await __fx.run(400, () => site.done); await __fx.frame(); return { done: site.done, has: g.hasLodge(0), same: g.lodge(0) === site, active: g.active(0, 'l1'), n: g.buildings.filter(b => b.type === 'lodge').length, hp: site.hp === site.max }; });
      assert.deepEqual(end, { done: true, has: true, same: true, active: true, n: 1, hp: true });
      await shot('lodge-good');
      const evil = await page.evaluate(async () => { const g = __strgl.sim, b = g.place(1, 'lodge', 0, true), d = g.door(b); __fx.look(55, 30, 9); await __fx.frame(); return { has: g.hasLodge(1), plot: [b.x, b.y], door: g.open(d.x | 0, d.y | 0), reach: g.fieldTo(g.sides[1].keep)[(d.y | 0) * 64 + (d.x | 0)] < 1e9, twin: g.place(1, 'lodge', 0, true) }; });
      assert.deepEqual(evil, { has: true, plot: [54, 28], door: true, reach: true, twin: null });
      await shot('lodge-evil');
      await page.evaluate(async () => { __fx.look(32, 18.5, 30); await __fx.frame(); }); await shot('both-towns');
    });

    await step('the research screen shows the escalation and the exact prices recruiting debits', async () => {
      await page.evaluate(() => { const g = __strgl.sim; __fx.finished(0, 'barracks'); __fx.finished(0, 'range'); __fx.rich(0); g.sides[0].recruited = 13; });
      await page.keyboard.press('t'); await page.waitForFunction(() => __strgl.panel === 0 && document.querySelector('#recruit').dataset.recruited === '13');
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, S = g.sides[0], rows = [...document.querySelectorAll('#recruit-list li')].map(li => ({ type: li.dataset.type, cost: JSON.parse(li.dataset.cost), text: li.innerText.replace(/\s+/g, ' '), none: li.classList.contains('none') }));
        const out = { rules: document.querySelector('#recruit-rules').innerText, notes: document.querySelector('#recruit-notes').innerText, rows, actual: rows.map(r => g.unitCost(0, r.type)), hero: document.querySelector('#hero-champion .hero-what').innerText, heroCost: g.unitCost(0, 'champion') };
        const b = g.standing(0, 'barracks'), before = { gold: S.gold, grain: S.grain }; out.ok = g.recruit(0, b, 'melee'); out.debit = { gold: before.gold - S.gold, grain: before.grain - S.grain }; out.recruited = S.recruited; out.busy = g.recruit(0, b, 'melee');
        document.querySelector('#recruit').scrollIntoView({ block: 'center' }); await __fx.frame();
        return out;
      });
      assert.match(R.rules, /Every 6 soldiers or heroes a town recruits raise the price of the next by 10%, up to \+150%\. 13 recruited so far: prices are at \+20%, next rise in 5\./);
      assert.match(R.notes, /Army 0\/14/); assert.match(R.notes, /One of each building per town, except farms and watchtowers/);
      assert.deepEqual(R.rows.map(r => r.cost), R.actual, 'a shown price differs from the real one');
      const row = t => R.rows.find(r => r.type === t);
      assert.deepEqual(row('worker').cost, { gold: 35, wood: 0, grain: 3, gems: 0 }); assert.match(row('worker').text, /Peasant \d+\/10 35 gold · 3 food/);
      assert.deepEqual(row('melee').cost, { gold: 51, wood: 0, grain: 6, gems: 0 }); assert.match(row('melee').text, /Swordsman 0\/4 51 gold · 6 food$/); assert.equal(row('melee').none, false);
      assert.equal(row('heavy').none, true); assert.match(row('heavy').text, /no stable/);
      assert.ok(R.hero.includes(`${R.heroCost.gold} gold`), 'hero price is not the current one: ' + R.hero); assert.equal(R.heroCost.gold, 138);
      assert.equal(R.ok, true); assert.deepEqual(R.debit, { gold: 51, grain: 6 }, 'the debit is not the price shown'); assert.equal(R.recruited, 14); assert.equal(R.busy, false);
      await page.waitForFunction(() => document.querySelector('#recruit').dataset.recruited === '14' && /Army 1\/14/.test(document.querySelector('#recruit-notes').innerText));
      await shot('research-prices');
      await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => __strgl.panel), -1);
    });

    await step('two workers leave with a wave of twelve, keep to it, and eight stay at work', async () => {
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, S = g.sides[0], fx = __fx, b = fx.finished(0, 'barracks'); b.train = null;
        while (g.census(0).workers < 10) g.spawn(0, 'worker', S.keep);
        g.runTown(S); // idle hands are sent to gather
        const army = []; for (let i = 0; i < 12; i++) { const u = g.spawn(0, 'melee', b); Object.assign(u, { x: 17 + (i % 4) * 0.9, y: 17.2 + ((i / 4) | 0) * 0.9, px: 17, py: 18, jit: 0, jit2: 0, look: 0 }); army.push(u); }
        fx.look(17, 15, 22); await fx.run(40); g.rand = () => 0.5; g.launchWave(); const ev = g.events.find(e => e.type === 'wave' && e.s === 0); g.waveAt = 1e9;
        const hands = g.units.filter(u => u.s === 0 && u.type === 'worker' && u.state === 'march'), x0 = hands.map(w => w.x);
        const out = { ev: ev && [ev.n, ev.workers, ev.lane], hands: hands.length, town: g.census(0).town, total: g.units.filter(u => u.s === 0 && u.type === 'worker').length };
        // Workers begin at their jobs rather than the muster point; allow their documented initial catch-up period.
        // Sample actual escort proximity once per simulated second, just as the deterministic campaign test does.
        let close = 0, samples = 0;
        await fx.run(650, (g,i) => { fx.look(Math.max(17, Math.min(40, army[0].x - 2)), 17, 22);
          if (i>=240 && i%20===0) for (const w of hands) if(w.hp>0) {
            samples++; if(army.some(u=>u.hp>0 && Math.hypot(u.x-w.x,u.y-w.y)<4.5)) close++;
          }
          return i>=480 && hands.every(w=>w.hp<=0||w.x>40);
        }); await fx.frame();
        out.alive = hands.filter(w => w.hp > 0).length; out.marching = hands.every(w => w.state === 'march'); out.east = hands.every((w, i) => w.x > 20);
        out.near = samples>0 && close>=samples*.85; out.proximity = [close,samples]; out.stay = g.units.filter(u => u.s === 0 && u.type === 'worker' && u.state !== 'march').every(w => w.x < 25);
        return out;
      });
      assert.ok(R.near, 'campaign workers strayed from escort: '+JSON.stringify(R)); const {proximity,...observed}=R; assert.deepEqual(observed, { ev: [12, 2, 1], hands: 2, town: 8, total: 10, alive: 2, marching: true, east: true, near: true, stay: true });
      await shot('wave-workers');
    });

    await step('a tower hits an enemy for 26 and never fires at a creep; ordinary soldiers still cannot wound one', async () => {
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, fx = __fx; g.units = g.units.filter(u => u.s !== 0 || u.type === 'worker'); g.shots = [];
        const tower = fx.finished(0, 'tower'), tx = g.cx(tower), ty = g.cy(tower), troll = g.units.find(u => u.s === 2 && u.type === 'troll' && u.camp.x < 32); Object.assign(troll, { x: tx + 1.5, y: ty - 1, px: tx + 1.5, py: ty - 1 });
        const eb = fx.finished(1, 'barracks'), foe = g.spawn(1, 'melee', eb); Object.assign(foe, { x: tx + 3, y: ty + 1.5, px: tx + 3, py: ty + 1.5, state: 'guard', look: 9, cd: 9, target: null }); foe.hp = foe.max = 500;
        fx.look(tx + 1, ty, 14); const seen = { atCreep: 0, atFoe: 0, first: null }, ids = new Set(); tower.cd = 0;
        await fx.run(70, g => { foe.look = 9; foe.target = null; for (const p of g.shots) if (!ids.has(p.id)) { ids.add(p.id); if (p.t === troll) seen.atCreep++; if (p.t === foe) seen.atFoe++; } if (seen.first == null && foe.hp < foe.max) seen.first = foe.max - foe.hp; });
        await fx.frame();
        const b = fx.finished(0, 'barracks'), sw = g.spawn(0, 'melee', b); sw.x = troll.x + 0.5; sw.y = troll.y; g.attack(sw, troll);
        return { ...seen, troll: troll.hp === troll.max, by: foe.by, base: (await import('./src/data.js')).BUILDINGS.tower.dmg, swordTarget: g.findTarget(sw) === troll };
      });
      assert.equal(R.first, 26, 'first tower hit'); assert.equal(R.base, 26); assert.ok(R.atFoe >= 2, 'tower shots at the enemy: ' + R.atFoe); assert.equal(R.atCreep, 0); assert.equal(R.troll, true, 'a creep was wounded'); assert.equal(R.by, 0); assert.equal(R.swordTarget, false);
      await shot('tower');
    });

    await step('Space resumes the real clock; nothing threw', async () => {
      const t = await page.evaluate(() => { for (const S of __strgl.sim.sides) S.think = 0.3; return __strgl.sim.time; });
      await page.keyboard.press(' '); await page.waitForFunction(t => __strgl.sim.time > t + 0.5, t);
      assert.deepEqual(errors, []);
    });
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}): ${done.length} fixtures`); for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; await shot('FAIL').catch(() => {}); console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(', ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

try {
  browser = await chromium.launch({ channel: process.env.STRGL_CHROME_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [name, opts] of Object.entries(SIZES)) await suite(name, opts);
} finally { await browser?.close(); server.kill(); }
process.exit(bad ? 1 : 0);
