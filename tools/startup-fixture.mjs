// Drive the real frame callback one frame at a time, independent of compositor timing.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchFixtureBrowser, startServer } from './browser-support.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer('0');
let browser;
try {
  browser = await launchFixtureBrowser(chromium);
  for (const selector of [null, '#sides [data-side="0"]', '#sides [data-side="1"]', '#watch']) {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const queue = [];
      let now = 0;
      window.requestAnimationFrame = cb => queue.push(cb);
      window.frame = () => {
        now += 50;
        for (const cb of queue.splice(0)) cb(now);
      };
      // Loading intentionally waits for an actual frame boundary. Drive that
      // same queue without advancing world time until the loading gate falls.
      window.finishLoad = async () => {
        for(let i=0;i<300 && (!globalThis.__strgl || __strgl.loading);i++){
          frame(); await new Promise(resolve=>setTimeout(resolve,0));
        }
        if(!globalThis.__strgl || __strgl.loading)throw new Error('loading gate did not finish');
      };
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/?seed=7`,{waitUntil:"domcontentloaded"});
    await page.evaluate(()=>finishLoad());
    assert.equal(await page.locator('#restart').isVisible(), false);
    await page.locator('#setup-open').evaluate(b=>b.click());
    await page.locator('#diff [data-rate="1.3"]').evaluate(b => b.click());
    const result = await page.evaluate(async selector => {
      const { sim: title, view } = __strgl;
      let ticks = 0, lastPlant = -1, maxChunk = 0, renders = 0;
      const step = title.step.bind(title), plant = view.plant.bind(view), render = view.render.bind(view);
      title.step = () => { ticks++; step(); };
      view.plant = () => { lastPlant = ticks; plant(); };
      view.render = (...args) => { renders++; render(...args); };
      const initialTime = title.time;
      frame();
      const first = [ticks, renders];
      frame();
      const early = ticks;
      maxChunk = early;
      if (selector) {
        document.querySelector(selector).click(); await finishLoad();
      } else {
        for (let i = 0; ticks < 1500 && i < 1500; i++) {
          const before = ticks;
          frame();
          maxChunk = Math.max(maxChunk, ticks - before);
        }
      }
      const end = ticks, silent = __strgl.audio.state === 'none', before = __strgl.sim.time;
      frame();
      if(selector)frame(); // first frame after a match load discards elapsed wall time
      return { initialTime, first, early, end, ticks, maxChunk, lastPlant, silent,
        replaced: title !== __strgl.sim, elapsed: __strgl.sim.time - before };
    }, selector);
    assert.equal(result.initialTime, 0);
    assert.deepEqual(result.first, [0, 1]);
    assert.ok(result.early > 0 && result.maxChunk <= 32);
    assert.equal(result.replaced, !!selector);
    if (selector) {
      assert.equal(result.ticks, result.early);
    } else {
      assert.equal(result.end, 1500);
      assert.equal(result.lastPlant, 1500);
      assert.equal(result.ticks, 1501);
      assert.ok(result.silent);
    }
    assert.ok(Math.abs(result.elapsed - 0.05) < 1e-9);
    if (selector) {
      const before = await page.evaluate(() => ({
        seed: __strgl.sim.map.seed, side: __strgl.sim.human, rates: __strgl.sim.sides.map(s => s.rate)
      }));
      await page.locator('#menu').evaluate(b => b.click());
      await page.locator('#settings-open').evaluate(b=>b.click());
      await page.locator('[data-speed="2"]').evaluate(b => b.click());
      await page.locator('[data-menu-home]:visible').evaluate(b=>b.click());
      await page.locator('#setup-open').evaluate(b=>b.click());
      await page.locator('#restart').evaluate(b => b.click());
      await page.evaluate(()=>finishLoad());
      const after = await page.evaluate(() => ({
        seed: __strgl.sim.map.seed, side: __strgl.sim.human, rates: __strgl.sim.sides.map(s => s.rate),
        time: __strgl.sim.time, speed: __strgl.speed, paused: __strgl.paused
      }));
      assert.notEqual(after.seed, before.seed);
      assert.deepEqual(after, { ...before, seed: after.seed, time: 0, speed: 2, paused: false });
    }
    await page.close();
  }
  console.log('Title warmup, player start and spectator start passed.');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
