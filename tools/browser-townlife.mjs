// Short, targeted real-browser check of town life: deterministic fixtures stepped by hand, rendered by the real view.
// Needs Playwright on NODE_PATH. node tools/browser-townlife.mjs [port]   STRGL_SHOTS=dir saves screenshots.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8192', url = `http://127.0.0.1:${port}/`;
const server = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, port], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => server.stdout.once('data', r));
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
let bad = 0, browser; const done = [];
try {
  browser = await chromium.launch({ channel: process.env.STRGL_CHROME_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  // Advance the real match by hand, in whole ticks, until `until` holds (a function body over g = sim), at most `secs`.
  const advance = (secs, until = 'false') => page.evaluate(([secs, until]) => { const g = __strgl.sim, f = new Function('g', 'return ' + until); for (let i = 0; i < secs * 20; i++) { if (f(g)) return true; g.step(); } return f(g); }, [secs, until]);
  const look = (x, y, zoom) => page.evaluate(([x, y, zoom]) => { const v = __strgl.view; v.auto = false; v.setZoom(zoom); v.aim(x, y, true); }, [x, y, zoom]);

  await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
  await page.click('#sides [data-side="0"]'); await page.waitForFunction(() => __strgl.sim.time > 0.2);
  await page.click('#menu'); // pause the real loop: from here the match only moves when the fixture steps it
  await page.evaluate(() => { document.querySelector('#title').style.opacity = 0; document.querySelector('#title').style.pointerEvents = 'none'; });

  await step('formation drills are visible in the real town', async () => {
    const n = await page.evaluate(async () => {
      const { UNITS } = await import('./src/data.js'), g = __strgl.sim; g.waveAt = g.time + 600;
      for (const s of [0, 1]) for (const [type, k] of Object.entries({ pike: 4, melee: 8, ranged: 5, caster: 2, wizard: 2, heavy: 3 })) {
        const b = g.buildings.find(b => b.s === s && b.type === UNITS[type].building && b.done) || g.place(s, UNITS[type].building, 0, true);
        for (let i = 0; i < k; i++) g.spawn(s, type, b);
      }
      return g.units.filter(u => u.s === 0 && u.state === 'guard').length;
    });
    assert.ok(n >= 24);
    const inRanks = `g.sides[0].drill.phase==='PH'&&g.units.filter(u=>u.s===0&&u.state==='guard').every(u=>u.post&&Math.hypot(u.post.x-u.x,u.post.y-u.y)<.1)`;
    await look(16, 18.5, 12);
    assert.ok(await advance(40, inRanks.replace('PH', 'arms') + '&&g.sides[0].drill.tt>1.7&&g.sides[0].drill.tt<1.8&&g.time>14'), 'ranks never formed for arms practice');
    const A = await page.evaluate(() => { const g = __strgl.sim, us = g.units.filter(u => u.s === 0 && u.state === 'guard'); return { swinging: us.filter(u => u.swing > 0).length, arrows: g.shots.filter(p => p.drill).length, ranks: new Set(us.map(u => u.post.rank)).size, pts: us.slice(0, 3).map(u => __strgl.view.screen(u.x, 0.8, u.y)) }; });
    assert.ok(A.ranks >= 6, 'classes should parade in separate ranks: ' + A.ranks); assert.ok(A.swinging >= 4, 'nobody was practising: ' + JSON.stringify(A));
    for (const [x, y] of A.pts) assert.ok(x > 40 && x < 1400 && y > 60 && y < 860, 'the drill is off screen');
    await shot('drill-arms');
    assert.ok(await advance(8, `g.shots.some(p=>p.drill&&p.age>p.life*.4)`), 'archers never loosed a practice volley'); await shot('drill-volley');
    assert.ok(await advance(12, `g.sides[0].drill.phase==='march'&&g.sides[0].drill.adv>1&&g.units.filter(u=>u.s===0&&u.state==='guard').every(u=>u.drill==='march'&&u.moving>0)`), 'the block never marched'); await shot('drill-march');
    await look(48, 18.5, 12); await shot('drill-evil');
  });

  await step('the drilled wave leaves from its ranks and engages', async () => {
    await look(19, 18.5, 14);
    await page.evaluate(() => { const g = __strgl.sim; g.waveAt = g.time + 7; g.rand = () => 0.5; });
    assert.ok(await advance(6.9, `g.sides[0].drill.phase==='muster'&&g.waveAt-g.time<.2`), 'no muster before the wave'); await shot('drill-muster');
    const x0 = await page.evaluate(() => Math.min(...__strgl.sim.units.filter(u => u.s === 0 && u.state === 'guard').map(u => u.x)));
    assert.ok(await advance(4, `g.waveNo>0&&g.time>g.waveAt-45+3`)); await page.evaluate(() => { __strgl.sim.waveAt += 600; });
    const M = await page.evaluate(() => { const us = __strgl.sim.units.filter(u => u.s === 0 && u.type !== 'worker'); const m = us.filter(u => u.state === 'march'); return { marching: m.length, n: us.length, minX: Math.min(...m.map(u => u.x)) }; });
    assert.ok(M.marching >= 24, 'the wave did not leave: ' + JSON.stringify(M)); assert.ok(M.minX > x0 - 0.3, 'soldiers walked back before leaving'); await shot('wave-leaves');
    assert.ok(await advance(40, `g.units.filter(u=>u.s===0&&u.state==='march'&&u.target&&u.target.s===1&&g.dist(u,u.target)<=g.range(u)).length>=6`), 'the wave never engaged');
    const F = await page.evaluate(() => { const g = __strgl.sim, us = g.units.filter(u => u.s === 0 && u.state === 'march' && u.target); return { x: us.reduce((a, u) => a + u.x, 0) / us.length, y: us.reduce((a, u) => a + u.y, 0) / us.length }; });
    await look(F.x, F.y, 13); await advance(1.5); await shot('wave-engages');
    assert.ok(await page.evaluate(() => { const g = __strgl.sim; return g.units.some(u => u.s === 1 && u.hp < u.max) || g.buildings.some(b => b.s === 1 && b.hp < b.max); }), 'the wave dealt no damage');
  });

  assert.deepEqual(errors, []);
  console.log('ok   town life (desktop, real render): ' + done.length + ' scenarios'); for (const d of done) console.log('       - ' + d);
} catch (e) { bad++; console.log(`FAIL town life\n     ${e.message}\n     passed: ${done.join(', ')}`); }
finally { await browser?.close(); server.kill(); }
process.exit(bad ? 1 : 0);
