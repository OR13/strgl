// Short deterministic drill and unit-art fixture in a real browser, through the real entrypoint, at desktop and Android size.
// Fixed seed, a real click starts the match, a real Space pauses the game's own clock; the test then steps the real sim.
// Shows every unit class of both factions, formation drills in both towns, and a real wave leaving its ranks to fight.
// Needs Playwright on NODE_PATH. node tools/drill-fixture.mjs [port | https://live.url/]   STRGL_SHOTS=dir saves screenshots.
import { launchFixtureBrowser, devices, selectDevices, startServer, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = process.argv[2] || '8193', remote = /^https?:/.test(arg);
const server = remote ? null : await startServer(arg);
const base = remote ? arg : `http://127.0.0.1:${server.address().port}/`, url = base + '?seed=5';
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const CLASSES = ['worker', 'pike', 'melee', 'ranged', 'caster', 'wizard', 'heavy', 'champion', 'ranger', 'archmage'];
let bad = 0, browser;

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [], notes = [], { width: VW, height: VH } = opts.viewport;
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  // Advance the real match in whole ticks until `until` holds (an expression over g = sim), at most `secs` of battle.
  const advance = (secs, until = 'false') => page.evaluate(async ([secs, until]) => { const g = __strgl.sim, f = new Function('g', 'return ' + until); for (let i = 0; i < secs * 20; i++) { if (f(g)) return true; g.step(); if (i % 8 === 7) await new Promise(r => requestAnimationFrame(r)); } return !!f(g); }, [secs, until]);
  const look = (x, y, zoom) => page.evaluate(([x, y, zoom]) => { const v = __strgl.view; v.auto = false; v.setZoom(zoom); v.aim(x, y, true); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }, [x, y, zoom]);
  const onScreen = (pts, what) => { for (const [x, y] of pts) assert.ok(x > 4 && x < VW - 4 && y > 50 && y < VH - 40, `${what} is off screen at ${x | 0},${y | 0}`); };
  const inRanks = s => `g.units.filter(u=>u.s===${s}&&u.state==='guard').every(u=>u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.1)`;
  const screenOf = s => page.evaluate(s => __strgl.sim.units.filter(u => u.s === s && u.state === 'guard').map(u => __strgl.view.screen(u.x, 0.8, u.y)), s);
  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);

    await step('real click starts seed 5, real Space pauses, town AI off', async () => {
      await pressControl(page,'#sides [data-side="0"]',touch);
      await page.waitForFunction(() => __strgl.sim.human === 0 && __strgl.sim.time > 0);
      await page.evaluate(()=>document.activeElement?.blur()); // map hotkey, not Space activation of the focused Menu button
      await page.keyboard.press(' '); assert.equal(await page.evaluate(() => __strgl.speed), 0, 'Space must pause');
      const S = await page.evaluate(async () => {
        const g = __strgl.sim, { rng } = await import('./src/map.js'); __strgl.view.auto = false;
        g.rand = rng(4242); g.waveAt = g.time + 600; g.shots = []; g.fires = [];
        for (const S of g.sides) { S.think = 1e9; S.gold = 500; S.wood = 500; }
        for (const b of g.buildings) b.train = null;
        g.units = g.units.filter(u => u.s === 2);
        return { seed: g.map.seed, winner: g.winner };
      });
      assert.deepEqual(S, { seed: 5, winner: -1 });
    });

    await step('every unit class of both factions, heroes included, is drawn by the real renderer', async () => {
      for (const s of [0, 1]) {
        const R = await page.evaluate(async ([s, CLASSES, zoom]) => {
          const { UNITS, HEROES } = await import('./src/data.js'), g = __strgl.sim, v = __strgl.view, C=g.sides[s].court, cx = C.face+C.dir*6, cy=C.axis, out = [];
          CLASSES.forEach((type, i) => {
            const need = UNITS[type].building, b = (b => (b.done || Object.assign(b, { done: true, progress: 1, hp: b.max }), b))(g.standing(s, need) || g.place(s, need, 0, true));
            if (HEROES[type]) { g.sides[s].losses[HEROES[type].class] = 99; b.train = type; }
            const u = g.spawn(s, type, b); b.train = null; if (!u) { out.push(null); return; }
            const x = cx + ((i % 5) - 2) * 1.5, y = cy - .95 + ((i / 5) | 0) * 1.9;
            Object.assign(u, { x, y, px: x, py: y, dir: 0, lineup: true, state: type === 'worker' ? 'idle' : 'guard' }); out.push(u);
          });
          v.setZoom(zoom); v.aim(cx, cy, true); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          return out.map(u => u && { type: u.type, pt: v.screen(u.x, 0.8, u.y) });
        }, [s, CLASSES, touch ? 18 : 9]);
        assert.deepEqual(R.map(u => u?.type), CLASSES, 'a class failed to spawn'); onScreen(R.map(u => u.pt), 'a unit in the line-up');
        await shot(`classes-${s ? 'evil' : 'good'}`);
        await page.evaluate(() => { const g = __strgl.sim; g.units = g.units.filter(u => !u.lineup); });
      }
      assert.deepEqual(errors, [], 'drawing the classes raised errors');
      notes.push(`${CLASSES.length} classes x 2 factions drawn without error`);
    });

    await step('formation drills are visible in both towns: class ranks, arms practice, volleys, block march; nobody is hurt', async () => {
      const n = await page.evaluate(async () => {
        const { UNITS } = await import('./src/data.js'), g = __strgl.sim; g.waveAt = g.time + 600;
        for (const s of [0, 1]) for (const [type, k] of Object.entries({ pike: 4, melee: 8, ranged: 5, caster: 2, wizard: 2, heavy: 3 })) {
          const b = (b => (b.done || Object.assign(b, { done: true, progress: 1, hp: b.max }), b))(g.standing(s, UNITS[type].building) || g.place(s, UNITS[type].building, 0, true));
          for (let i = 0; i < k; i++) g.spawn(s, type, b);
        }
        return [0, 1].map(s => g.units.filter(u => u.s === s && u.state === 'guard').length);
      });
      assert.deepEqual(n, [24, 24]);
      const MW = await page.evaluate(async () => (await import('./src/map.js')).W); // the battlefield's width: drill fronts are given in Good's frame
      const Z = touch ? 24 : 12, stats = s => page.evaluate(s => { const g = __strgl.sim, us = g.units.filter(u => u.s === s && u.state === 'guard'); return { swinging: us.filter(u => u.swing > 0).length, ranks: new Set(us.map(u => u.post.rank)).size, front: g.sides[s].drill.front, axis:g.sides[s].court.axis }; }, s);
      for (const s of [0, 1]) {
        const side = s ? 'evil' : 'good', D = `g.sides[${s}].drill`, mx = x => s ? MW - x : x;
        assert.ok(await advance(45, `g.time>14&&${D}.phase==='arms'&&${inRanks(s)}&&g.units.filter(u=>u.s===${s}&&u.swing>.2).length>=4`), side + ' ranks never formed for arms practice');
        const A = await stats(s); await look(mx(A.front - 3.2), A.axis, Z);
        assert.ok(A.ranks >= 6, 'classes should parade in separate ranks: ' + A.ranks); assert.ok(A.swinging >= 4, 'nobody was practising: ' + JSON.stringify(A));
        onScreen(await screenOf(s), `a drilling ${side} soldier`); await shot(`drill-arms-${side}`);
        assert.ok(await advance(8, `g.shots.some(p=>p.drill&&p.s===${s}&&p.age>p.life*.4)`), side + ' archers never loosed a practice volley'); await shot(`drill-volley-${side}`);
        assert.ok(await advance(25, `${D}.phase==='march'&&g.units.filter(u=>u.s===${s}&&u.state==='guard').every(u=>u.drill==='march'&&u.moving>0)`), `the ${side} block never marched`);
        const M = await stats(s); await look(mx(M.front - 3.2), M.axis, Z); onScreen(await screenOf(s), `a marching ${side} soldier`); await shot(`drill-march-${side}`);
      }
      const H = await page.evaluate(() => { const g = __strgl.sim; return { hurt: g.units.filter(u => u.s < 2 && u.hp < u.max).length, bld: g.buildings.filter(b => b.hp < b.max && b.done).length, n: g.units.filter(u => u.s < 2).length }; });
      assert.deepEqual(H, { hurt: 0, bld: 0, n: 48 }, 'drilling must be harmless');
      notes.push('both towns drilled in 7 class ranks: arms practice, archery volley and block march, 0 damage');
    });

    await step('a real wave musters, leaves from its ranks, fights and deals damage without stacking', async () => {
      const court=await page.evaluate(()=>__strgl.sim.sides[0].court); await look(court.face+court.dir*6,court.axis,touch ? 24 : 14);
      await page.evaluate(() => { const g = __strgl.sim; g.waveAt = g.time + 7; g.rand = () => 0.5; });
      assert.ok(await advance(6.9, `g.sides[0].drill.phase==='muster'&&g.waveAt-g.time<.2`), 'no muster before the wave'); await shot('wave-muster');
      const before = await page.evaluate(() => ({ x0: Math.min(...__strgl.sim.units.filter(u => u.s === 0 && u.state === 'guard').map(u => u.x)), waveNo: __strgl.sim.waveNo }));
      assert.ok(await advance(4, `g.waveNo>${before.waveNo}&&g.units.filter(u=>u.s===0&&u.state==='march'&&u.moving>0).length>=20`), 'the wave did not launch'); await page.evaluate(() => { __strgl.sim.waveAt += 600; });
      const M = await page.evaluate(() => { const g = __strgl.sim, m = g.units.filter(u => u.s < 2 && u.state === 'march'); return { good: m.filter(u => !u.s).length, evil: m.filter(u => u.s).length, minX: Math.min(...m.filter(u => !u.s).map(u => u.x)) }; });
      assert.deepEqual([M.good, M.evil], [24, 24], 'both armies must leave: ' + JSON.stringify(M)); assert.ok(M.minX > before.x0 - 0.3, 'soldiers walked back before leaving'); await shot('wave-leaves');
      assert.ok(await advance(40, `g.units.filter(u=>u.s===0&&u.state==='march'&&u.target&&u.target.s===1&&g.dist(u,u.target)<=g.range(u)).length>=6`), 'the wave never engaged');
      const F = await page.evaluate(() => { const g = __strgl.sim, us = g.units.filter(u => u.s === 0 && u.state === 'march' && u.target); return { x: us.reduce((a, u) => a + u.x, 0) / us.length, y: us.reduce((a, u) => a + u.y, 0) / us.length }; });
      await look(F.x + 1, F.y, touch ? 20 : 13);
      const R = await page.evaluate(async () => { // 8 s of battle: overlap only counts once the same pair has stayed half-merged for a full second
        const g = __strgl.sim, since = new Map(); let overlap = 0, n = 0; const hp0 = [0, 1].map(s => g.units.filter(u => u.s === s).reduce((a, u) => a + u.hp, 0)), n0 = [0, 1].map(s => g.units.filter(u => u.s === s).length);
        for (let i = 0; i < 160; i++) {
          g.step(); n++; const live = g.units.filter(u => u.s < 2 && u.hp > 0 && u.type !== 'worker');
          for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) {
            const k = live[a].id * 1e5 + live[b].id;
            if (Math.hypot(live[a].x - live[b].x, live[a].y - live[b].y) < (live[a].r + live[b].r) * 0.5) { if (!since.has(k)) since.set(k, n); else if (n - since.get(k) === 20) { overlap++; (window.__pairs ||= []).push([live[a], live[b]].map(({id,type,s,x,y,squeeze,anchor}) => ({id,type,s,x,y,squeeze,anchor,time:g.time}))); } } else since.delete(k);
          }
          if (i === 30) await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        }
        const left = s => g.units.filter(u => u.s === s && u.hp > 0).reduce((a, u) => a + u.hp, 0);
        return { overlap, pairs: window.__pairs, loss: [0, 1].map(s => Math.round(hp0[s] - left(s))), dead: [0, 1].map(s => n0[s] - g.units.filter(u => u.s === s && u.hp > 0).length), byGood: g.units.concat(g.buildings).some(e => e.s === 1 && e.hp < e.max && e.by === 0), creepAimed: g.units.filter(u => u.s < 2 && u.target && u.target.s === 2).length, winner: g.winner };
      });
      await shot('wave-engages');
      assert.ok(R.loss[1] > 100 && R.loss[0] > 100 && R.byGood, 'both armies must deal real damage: ' + JSON.stringify(R)); assert.equal(R.creepAimed, 0, 'a soldier aimed at a creep');
      assert.equal(R.overlap, 0, 'soldiers stayed overlapped for a second or more: ' + JSON.stringify(R)); assert.equal(R.winner, -1);
      notes.push(`wave of 24+24 left its ranks and fought: Good lost ${R.loss[0]} hp, Evil lost ${R.loss[1]} hp in 8 s, 0 persistent overlaps`);
    });

    await step('developed natural towns and actors fit every dynamic render batch', async () => {
      // Seed 19 at 850 seconds saturated the previous 7,000-box pool.
      // Use the actual Watch entrypoint and whole sim ticks, with no synthetic population.
      await page.goto(base + '?seed=19');
      await page.waitForFunction(() => globalThis.__strgl?.sim && !__strgl.loading, {timeout:60000});
      await pressControl(page, '#watch', touch);
      await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape'})));
      await page.waitForFunction(() => __strgl.paused);
      const R = await page.evaluate(() => {
        const {sim:g,view:v}=__strgl; v.auto=false;
        for(let n=0;g.time<850&&g.winner<0&&n<70000;n++){g.step();g.events.length=0;}
        const counts={}, rejected={};
        for(const [k,b] of Object.entries(v.dyn)){
          counts[k]=0;rejected[k]=0;
          const add=b.add;
          b.add=function(...args){
            counts[k]++;
            if(b.n>=b.max)rejected[k]++;
            return add.apply(this,args);
          };
        }
        v.render(1,0);
        return {time:g.time,winner:g.winner,units:g.units.filter(u=>u.hp>0&&u.s<2).length,
          buildings:g.buildings.filter(b=>b.done&&b.hp>0).length,counts,rejected,
          submitted:Object.fromEntries(Object.entries(v.dyn).map(([k,b])=>[k,b.m.count]))};
      });
      assert.ok(R.time>=850&&R.winner<0&&R.units>=30&&R.buildings>=40,'natural populated witness: '+JSON.stringify(R));
      assert.ok(R.counts.box>7000,'must exercise the old capacity: '+JSON.stringify(R));
      for(const k of Object.keys(R.counts)){
        assert.equal(R.rejected[k],0,k+' rejected instances: '+JSON.stringify(R));
        assert.equal(R.submitted[k],R.counts[k],k+' submitted instances');
      }
      notes.push('populated Watch seed 19 at 850s: '+JSON.stringify(R));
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
