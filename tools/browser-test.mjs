// Real-browser regressions: a neutral camp death (s = 2) and every building type on both sides must not stop the game loop.
// Needs Playwright on NODE_PATH; serves the repo itself. node tools/browser-test.mjs [port]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || 8191, url = `http://127.0.0.1:${port}/`;
const server = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, port], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => server.stdout.once('data', r));
const SIZES = { desktop: { viewport: { width: 1440, height: 900 } }, android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' } };
let bad = 0;
let browser;
try {
  browser = await chromium.launch({ channel: process.env.STRGL_CHROME_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [name, opts] of Object.entries(SIZES)) {
    const page = await (await browser.newContext(opts)).newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    try {
      await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
      await page.click('#sides [data-side="0"]');
      await page.waitForFunction(() => __strgl.sim.time > 0.5);
      // Kill a real neutral creature; the simulation's own reap() emits the death event with s = 2.
      const killed = await page.evaluate(() => { const s = __strgl.sim, u = s.units.find(u => u.s === 2 && u.hp > 0); if (!u) return null; u.by = 0; u.hp = 0; return { id: u.id, type: u.type, t: s.time }; });
      assert.ok(killed, 'no neutral creature on the map');
      await page.waitForFunction(id => !__strgl.sim.units.some(u => u.id === id), killed.id);
      const t1 = await page.evaluate(() => __strgl.sim.time);
      await page.waitForFunction(t => __strgl.sim.time > t + 2, t1, { timeout: 15000 });
      // Every building type, finished, on both sides must draw without stopping the frame loop (armory once threw in drawBuilding).
      const built = await page.evaluate(async () => {
        const g = __strgl.sim, { BUILDINGS } = await import('./src/data.js'), types = Object.keys(BUILDINGS);
        for (const s of [0, 1]) for (const type of types) if (!g.buildings.some(b => b.s === s && b.type === type && b.done)) g.place(s, type, 0, true);
        const missing = []; for (const s of [0, 1]) for (const type of types) if (!g.buildings.some(b => b.s === s && b.type === type && b.done)) missing.push(s + ':' + type);
        return { n: types.length, missing, t: g.time };
      });
      assert.deepEqual(built.missing, [], 'building types not placed');
      await page.waitForFunction(t => __strgl.sim.time > t + 2, built.t, { timeout: 15000 });
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const urls = await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /\.(js|css)(\?|$)/.test(n)));
      assert.ok(urls.length >= 11, 'expected the whole module graph, got ' + urls.length);
      for (const u of urls) assert.match(u, /\?v=[\d.]+$/, 'unversioned asset ' + u);
      assert.deepEqual(errors, []);
      console.log(`ok   ${name}: neutral ${killed.type} died at ${killed.t.toFixed(1)}s, sim ran on past ${(t1 + 2).toFixed(1)}s, ${urls.length} versioned assets, all ${built.n} building types drew on both sides`);
    } catch (e) { bad++; console.log(`FAIL ${name}\n     ${e.message}\n     ${errors.join('\n     ')}`); }
    await page.context().close();
  }
} finally { await browser?.close(); server.kill(); }
process.exit(bad ? 1 : 0);
