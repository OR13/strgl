// Short deterministic economy fixture in a real browser, through the real entrypoint, at desktop and phone sizes.
// Fixed seed (?seed=5), a real click starts the match, a real Space pauses the game's own clock; the test then steps
// the real simulation in bounded increments while the real loop renders it. Covers: the hunting lodge (researched with
// a real hotkey preview and Confirm click, paid for, raised by workers, drawn for both factions), one building of each type, the prices
// on the research screen against what recruiting really debits, workers leaving with a wave, and tower damage with
// creeps left alone. Needs Playwright on NODE_PATH.
// node tools/economy-fixture.mjs [port]   STRGL_SHOTS=dir saves screenshots.
import { openOverview, closeOverview, launchFixtureBrowser, startServer, devices, selectDevices, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(process.argv[2] ?? '0');
const url = `http://127.0.0.1:${server.address().port}/?seed=5`;
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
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
  const press = selector => pressControl(page,selector,touch);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); await page.waitForFunction(() => globalThis.__strgl?.sim);
    await page.evaluate(HELPERS);

    await step('real click starts seed 5 as Good, real Space pauses, the town AI is parked', async () => {
      await pressControl(page,'#sides [data-side="0"]',touch);
      await page.waitForFunction(() => __strgl.sim.human === 0 && __strgl.sim.time > 0);
      await page.evaluate(()=>document.activeElement?.blur()); // focus battlefield after loading
      await page.keyboard.press(' '); assert.equal(await page.evaluate(() => __strgl.speed), 0, 'Space must pause');
      const S = await page.evaluate(async () => {
        const g = __strgl.sim, { rng } = await import('./src/map.js');
        __strgl.view.auto = false; g.rand = rng(4242); g.time = 10; g.waveAt = 1e9; g.shots = []; g.fires = [];
        for (const S of g.sides) S.think = 1e9;
        for (const b of g.buildings) b.train = null;
        g.units = g.units.filter(u => u.s === 2 || u.type === 'worker');
        return { seed: g.map.seed, creeps: g.units.filter(u => u.s === 2).length, lodges: [g.hasLodge(0), g.hasLodge(1)], workers: g.census(0).town };
      });
      assert.deepEqual(S, { seed: 5, creeps: 20, lodges: [false, false], workers: 5 });
    });

    await step('the lodge is researched in two steps, paid for once, raised by a worker over time, and is the only one', async () => {
      await page.evaluate(() => __fx.rich(0));
      await openOverview(page, press, 0);
      await page.waitForTimeout(380);
      await press('#gd-graph .tech[data-id="l1"]');
      assert.match(await page.innerText('#gd-note'), /Hunting lodge: construction 65 gold · 80 wood · 13s · 430 hp\./);
      await closeOverview(page, press);
      await page.keyboard.press('t');
      await page.waitForFunction(() => __strgl.radial.selected === 'l1');
      assert.equal(await page.evaluate(() => __strgl.sim.sides[0].tech.has('l1')), false);
      await shot('research-lodge');
      const funds = await page.evaluate(() => { const S = __strgl.sim.sides[0]; return [S.gold, S.wood, S.gems]; });
      await page.waitForTimeout(350); await press('.rd-confirm');
      const R = await page.evaluate(async funds => {
        const g = __strgl.sim, S = g.sides[0], fx = __fx, out = { bought: S.tech.has('l1'), techPaid: [funds[0] - S.gold, funds[1] - S.wood, funds[2] - S.gems], before: g.hasLodge(0) };
        S.gold = 65; S.wood = 80; // Isolate the site payment from automatic recruitment in the same town decision.
        const g0 = S.gold, w0 = S.wood; g.runTown(S); // first town decision opens the site; its building snapshot predates the new site
        const site = g.standing(0, 'lodge'); out.site = !!site && !site.done; out.paid = [g0 - S.gold, w0 - S.wood].map(Math.round); g.runTown(S); // next scheduled decision sees the new site and books its builder
        out.builders = g.units.filter(u => u.state === 'build' && u.site === site).length;
        const z = [S.gold, S.wood]; out.twin = [g.build(0, 'lodge'), g.place(0, 'lodge', 0, true), g.canBuild(0, 'lodge')]; out.twinFree = z[0] === S.gold && z[1] === S.wood;
        out.plot = [site.x, site.y]; out.door = g.door(site); out.doorOpen = g.open(out.door.x | 0, out.door.y | 0);
        return out;
      }, funds);
      assert.equal(R.bought, true, 'the second press must buy'); assert.deepEqual(R.techPaid, [40, 30, 1]); assert.equal(R.before, false);
      assert.equal(R.site, true); assert.equal(R.builders, 1); assert.deepEqual(R.paid, [65, 80], 'exact lodge construction charge');
      assert.deepEqual(R.twin, [null, null, false]); assert.equal(R.twinFree, true); assert.deepEqual(R.plot, await page.evaluate(() => __strgl.sim.layout.plots[0].lodge[0])); assert.equal(R.doorOpen, true);
      await page.keyboard.press('Escape');
      const half = await page.evaluate(async () => { const g = __strgl.sim, site = g.standing(0, 'lodge'); __fx.look(g.cx(site), g.cy(site), 9); await __fx.run(400, () => site.progress > 0.5); await __fx.frame(); return { p: site.progress, has: g.hasLodge(0), t: g.time }; });
      assert.ok(half.p > 0.5 && half.p < 1 && half.has === false, 'a half-built lodge must not count: ' + JSON.stringify(half));
      await shot('lodge-site');
      const end = await page.evaluate(async t0 => { const g = __strgl.sim, site = g.standing(0, 'lodge'); await __fx.run(400, () => site.done); await __fx.frame(); return { done: site.done, has: g.hasLodge(0), same: g.lodge(0) === site, active: g.active(0, 'l1'), n: g.buildings.filter(b => b.type === 'lodge').length, hp: site.hp === site.max }; });
      assert.deepEqual(end, { done: true, has: true, same: true, active: true, n: 1, hp: true });
      await shot('lodge-good');
      const evil = await page.evaluate(async () => { const { W } = await import('./src/map.js'), g = __strgl.sim, b = g.place(1, 'lodge', 0, true), d = g.door(b); __fx.look(g.cx(b), g.cy(b), 9); await __fx.frame(); return { has: g.hasLodge(1), plot: [b.x, b.y], door: g.open(d.x | 0, d.y | 0), reach: g.fieldTo(g.sides[1].keep)[(d.y | 0) * W + (d.x | 0)] < 1e9, twin: g.place(1, 'lodge', 0, true) }; });
      assert.deepEqual(evil, { has: true, plot: await page.evaluate(() => __strgl.sim.layout.plots[1].lodge[0]), door: true, reach: true, twin: null });
      await shot('lodge-evil');
      await page.evaluate(async () => { const { W, H } = await import('./src/map.js'); __fx.look(W / 2, H / 2, __strgl.view.farZoom()); await __fx.frame(); }); await shot('both-towns');
    });

    await step('the research screen shows the escalation and the exact prices recruiting debits', async () => {
      await page.evaluate(() => { const g = __strgl.sim; __fx.finished(0, 'barracks'); __fx.finished(0, 'range'); __fx.rich(0); g.sides[0].recruited = 13; });
      await openOverview(page, press, 0, 'recruiting'); await page.waitForFunction(() => __strgl.panel === 0 && document.querySelector('#gd-live').dataset.recruited === '13');
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, S = g.sides[0], rows = [...document.querySelectorAll('#guide .gd-state[data-type]')].map(p => ({ type: p.dataset.type, cost: JSON.parse(p.dataset.cost), name: p.closest('.gd-card').querySelector('h5 span').textContent, text: p.textContent, st: p.className }));
        const out = { live: document.querySelector('#gd-live').innerText, page: document.querySelector('#gd-page').innerText, rows, actual: rows.map(r => g.unitCost(0, r.type)), heroCost: g.unitCost(0, 'champion') };
        const b = g.standing(0, 'barracks'), before = { gold: S.gold, grain: S.grain }; out.ok = g.recruit(0, b, 'melee'); out.debit = { gold: before.gold - S.gold, grain: before.grain - S.grain }; out.recruited = S.recruited; out.busy = g.recruit(0, b, 'melee');
        document.querySelector('#guide .gd-card[data-type="melee"]').scrollIntoView({ block: 'center' }); await __fx.frame();
        return out;
      });
      assert.match(R.live, /army 0\/14 · .* · 13 recruited, prices at 120%, next rise in 5$/);
      assert.match(R.page, /every 6 soldiers or heroes a town recruits raise the price of the next by 10% \(gold, wood, food, gems and stone, rounded up\), to at most 250% of the base price/i); assert.match(R.page, /only farms and watchtowers repeat/);
      assert.deepEqual(R.rows.map(r => r.cost), R.actual, 'a shown price differs from the real one');
      const row = t => R.rows.find(r => r.type === t);
      assert.deepEqual(row('worker').cost, { gold: 35, wood: 0, grain: 3, gems: 0, stone: 0 }); assert.equal(row('worker').name, 'Peasant'); assert.match(row('worker').text, /^\d+\/1\d now · next costs 35 gold · 3 food$/);
      assert.deepEqual(row('melee').cost, { gold: 51, wood: 0, grain: 6, gems: 0, stone: 0 }); assert.match(row('melee').text, /^0\/4 now · next costs 51 gold · 6 food$/); assert.match(row('melee').st, /ready/);
      assert.match(row('heavy').st, /locked/); assert.match(row('heavy').text, /no finished stable/);
      assert.equal(R.heroCost.gold, 138);
      assert.equal(R.ok, true); assert.deepEqual(R.debit, { gold: 51, grain: 6 }, 'the debit is not the price shown'); assert.equal(R.recruited, 14); assert.equal(R.busy, false);
      await page.waitForFunction(() => document.querySelector('#gd-live').dataset.recruited === '14' && /army 1\/14/.test(document.querySelector('#gd-live').innerText));
      await shot('research-prices');
      await press('#gd-tab-heroes'); await page.waitForFunction(c => document.querySelector('.gd-state[data-hero="champion"]').textContent.includes(`${c} gold`) || /In the field|Training|Queued/.test(document.querySelector('.gd-state[data-hero="champion"]').textContent), R.heroCost.gold);
      await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => __strgl.panel), -1);
      await press('#resume'); await page.waitForFunction(() => !__strgl.paused);
    });

    await step('two workers leave with a wave of fourteen, keep to it, and eight stay at work', async () => {
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, S = g.sides[0], fx = __fx, b = fx.finished(0, 'barracks'); b.train = null;
        while (g.census(0).workers < 10) g.spawn(0, 'worker', S.keep);
        for (let slot = 1; slot < 4; slot++) g.place(0, 'farm', slot, true);
        const { UNITS } = await import('./src/data.js');
        const types = ['melee','melee','melee','pike','pike','pike','ranged','ranged','ranged','caster','caster','wizard','wizard','heavy'];
        const army = [], C=S.court, start=C.face+C.dir*4;
        for (const [i, type] of types.entries()) {
          const host = fx.finished(0, UNITS[type].building);
          if (!g.recruit(0, host, type)) throw Error('Recruitment refused for ' + type);
          g.stepBuilding(host, host.timer + 0.01);
          const unit = g.units.at(-1);
          if (unit.type !== type) throw Error('Wrong recruit from ' + host.type);
          const x=start+C.dir*(i%4)*.9,y=C.axis-1.4+Math.floor(i/4)*.9;
          Object.assign(unit, { x,y,px:x,py:y,jit:0,jit2:0,look:0 });
          army.push(unit);
        }
        const cap = g.census(0).army, reason = g.armyBlock(0, 'melee');
        const before = [S.gold, S.grain];
        const extra = g.recruit(0, b, 'melee'), debit = [before[0] - S.gold, before[1] - S.grain];
        g.runTown(S); // assign the remaining workers to their jobs
        fx.look(start,C.axis,22); await fx.run(40); g.rand = () => 0.5; g.launchWave(); const ev = g.events.find(e => e.type === 'wave' && e.s === 0); g.waveAt = 1e9;
        const hands = g.units.filter(u => u.s === 0 && u.type === 'worker' && u.state === 'march'), x0 = hands.map(w => w.x);
        const out = { cap, reason, extra, debit, ev: ev && [ev.n, ev.workers, ev.lane], hands: hands.length, town: g.census(0).town, total: g.units.filter(u => u.s === 0 && u.type === 'worker').length };
        // Workers begin at their jobs rather than the muster point; allow their documented initial catch-up period.
        // Sample actual escort proximity once per simulated second, just as the deterministic campaign test does.
        let close = 0, samples = 0;
        await fx.run(650, (g,i) => { fx.look(army[0].x-2,army[0].y,22);
          if (i>=240 && i%20===0) for (const w of hands) if(w.hp>0) {
            samples++; if(army.some(u=>u.hp>0 && Math.hypot(u.x-w.x,u.y-w.y)<4.5)) close++;
          }
          return i>=480 && hands.every(w=>w.hp<=0||w.x>C.face+23);
        }); await fx.frame();
        out.alive = hands.filter(w => w.hp > 0).length; out.marching = hands.every(w => w.state === 'march'); out.east = hands.every((w, i) => w.x > x0[i]+3);
        out.near = samples>0 && close>samples*.85; out.proximity = [close,samples]; out.stay = g.units.filter(u => u.s === 0 && u.type === 'worker' && u.state !== 'march').every(w => w.x < C.face+8);
        return out;
      });
      assert.ok(R.near, 'campaign workers strayed from escort: '+JSON.stringify(R)); const {proximity,...observed}=R; assert.deepEqual(observed, { cap: 14, reason: 'army full', extra: false, debit: [0, 0], ev: [14, 2, 1], hands: 2, town: 8, total: 10, alive: 2, marching: true, east: true, near: true, stay: true });
      await shot('wave-workers');
    });

    await step('a tower hits an enemy for 32 and never fires at a creep; ordinary soldiers still cannot wound one', async () => {
      const R = await page.evaluate(async () => {
        const g = __strgl.sim, fx = __fx; g.units = g.units.filter(u => u.s !== 0 || u.type === 'worker'); g.shots = [];
        const tower = fx.finished(0, 'tower'), tx = g.cx(tower), ty = g.cy(tower);
        const { W } = await import('./src/map.js');
        const troll = g.units.find(u => u.type === 'troll' && u.hp > 0 && u.camp.x < W / 2);
        const [cx, cy] = g.openNear(tx + 1.5, ty - 1), [ex, ey] = g.openNear(tx + 3, ty + 1.5);
        Object.assign(troll, { x: cx, y: cy, px: cx, py: cy, hx: cx, hy: cy });
        const eb = fx.finished(1, 'barracks'), foe = g.spawn(1, 'melee', eb); Object.assign(foe, { x: ex, y: ey, px: ex, py: ey, state: 'guard', look: 9, cd: 9, target: null }); foe.hp = foe.max = 500;
        fx.look(tx + 1, ty, 14); const seen = { atCreep: 0, atFoe: 0, first: null }, ids = new Set(); for (const b of g.buildings) if(b.type==='tower'&&b!==tower)b.cd=99; tower.cd = 0;
        await fx.run(70, g => { foe.look = 9; foe.target = null; for (const p of g.shots) if (!ids.has(p.id)) { ids.add(p.id); if (p.t === troll) seen.atCreep++; if (p.t === foe) seen.atFoe++; } if (seen.first == null && foe.hp < foe.max) seen.first = foe.max - foe.hp; });
        await fx.frame();
        const b = fx.finished(0, 'barracks'), sw = g.spawn(0, 'melee', b); sw.x = troll.x + 0.5; sw.y = troll.y; g.attack(sw, troll);
        return { ...seen, troll: troll.hp === troll.max, by: foe.by, base: (await import('./src/data.js')).BUILDINGS.tower.dmg, swordTarget: g.findTarget(sw) === troll };
      });
      assert.equal(R.first, 32, 'first tower hit'); assert.equal(R.base, 32); assert.ok(R.atFoe >= 2, 'tower shots at the enemy: ' + R.atFoe); assert.equal(R.atCreep, 0); assert.equal(R.troll, true, 'a creep was wounded'); assert.equal(R.by, 0); assert.equal(R.swordTarget, false);
      await shot('tower');
    });

    await step('Space resumes the real clock; nothing threw', async () => {
      const t = await page.evaluate(() => {
        for (const S of __strgl.sim.sides) S.think = 0.3;
        // The last button used earlier in the fixture can still have focus. Space on a
        // focused button is intentionally button activation; return focus to the field.
        if (__strgl.radial.isOpen() || __strgl.panel >= 0) throw new Error('fixture left an overlay open');
        document.activeElement?.blur(); return __strgl.sim.time;
      });
      await page.keyboard.press(' '); assert.notEqual(await page.evaluate(() => __strgl.speed), 0, 'Space did not restore speed');
      await page.waitForFunction(t => __strgl.sim.time > t + 0.5, t, {timeout: 10000});
      assert.deepEqual(errors, []);
    });
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}): ${done.length} fixtures`); for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; await shot('FAIL').catch(() => {}); console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(', ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

try {
  browser = await launchFixtureBrowser(chromium);
  console.log("browser-build "+browser.version());
  for (const [name, opts] of selectDevices().map(name => [name, devices[name]])) await suite(name, opts);
} finally { await browser?.close(); server.close(); }
process.exit(bad ? 1 : 0);
