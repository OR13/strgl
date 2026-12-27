// Run against the current checkout. The integrated path exercises the real cast implementation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { devices, selectDevices, launchFixtureBrowser, startServer, pressControl } from './browser-support.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer('0');
let browser;
try {
  browser = await launchFixtureBrowser(chromium);
  console.log('browser-build '+browser.version());
  for (const name of selectDevices()) {
    const options = devices[name];
    const ctx = await browser.newContext(options), page = await ctx.newPage(), errors = [];
    page.on('pageerror', err => errors.push(err.stack || err.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?seed=7`);
    const press = selector => pressControl(page,selector,options.hasTouch);
    await page.waitForFunction(() => globalThis.__strgl?.sim);
    await press('#sides [data-side="1"]');
    await page.waitForFunction(() => __strgl.sim.human === 1);
    const integrated = await page.evaluate(() => typeof __strgl.sim.powerState === 'function');
    const buttons = page.locator('[data-power]');
    if (!integrated) {
      assert.ok(process.env.STRGL_ALLOW_MISSING_POWERS === '1', 'release candidate must implement actual powers');
      assert.equal(await buttons.count(), 0);
      await press('#orb1');
      await press('#gd-tab-heroes');
      assert.equal(await page.locator('#power-cue').isHidden(), true);
      await press('#gd-back');
      await press('#resume');
      await page.keyboard.press('b');
      await page.waitForFunction(() => __strgl.radial.isOpen());
      assert.deepEqual(errors, []);
      console.log('ok   '+name+': 1 scenarios (standalone fallback)');
      await ctx.close();
      continue;
    }
    assert.equal(await buttons.count(), 6);
    assert.equal(await page.locator('[data-power]:disabled').count(), 6);
    // Place a real Good soldier for Meteor Strike and count human calls by forwarding to the real method.
    await page.evaluate(() => {
      const { sim, view } = __strgl;
      for (const side of sim.sides) side.duelWins = 1;
      const barracks = sim.standing(0, 'barracks') || sim.place(0, 'barracks', 0, true);
      Object.assign(barracks, { done: true, progress: 1, hp: barracks.max });
      const u = sim.spawn(0, 'melee', barracks);
      if (!u) throw new Error('cannot place real target soldier');
      view.auto = false;
      view.aim(u.x, u.y, true);
      window.target = u;
      window.casts = [];
      const cast = sim.castPower.bind(sim);
      sim.castPower = (s, ...args) => {
        if (s === 1) casts.push(args);
        return cast(s, ...args);
      };
    });
    const meteor = '[data-power="meteorStrike"]';
    await page.waitForSelector(meteor + ':enabled');
    assert.equal(await page.locator('.good [data-power]:enabled').count(), 0);
    console.log('       - unlock and faction');
    const boxes = await page.locator('.power-row, .orb, #clock, .ups').evaluateAll(els =>
      els.map(el => ({ row: el.matches('.power-row'), ...el.getBoundingClientRect().toJSON() })));
    for (const row of boxes.filter(b => b.row)) for (const b of boxes.filter(b => b !== row))
      assert.ok(row.right <= b.left || row.left >= b.right || row.top >= b.bottom || row.bottom <= b.top);
    console.log('       - HUD layout');
    await press(meteor);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#power-cue').isHidden());
    await press(meteor);
    await press('#menu');
    await press('#resume');
    assert.ok(await page.locator('#power-cue').isHidden());
    console.log('       - escape/menu cancel');
    await press(meteor);
    if (options.hasTouch) {
      const cdp = await ctx.newCDPSession(page);
      for (const points of [[[180,400]], [[180,400],[230,410]]])
        await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:points.map(([x,y],id) => ({x,y,id})) });
      await cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    } else {
      await page.mouse.move(400,400);
      await page.mouse.down();
      await page.mouse.move(450,400);
      await page.mouse.up();
    }
    assert.ok(await page.locator('#power-cue').isHidden());
    assert.equal(await page.evaluate(() => casts.length), 0);
    console.log('       - drag or pinch cancel');
    await press(meteor);
    const [x,y] = await page.evaluate(() => __strgl.view.screen(target.x, 0, target.y));
    if (options.hasTouch) await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    await page.waitForFunction(() => __strgl.sim.powerState(1,'meteorStrike').remaining > 0);
    assert.equal(await page.evaluate(() => casts.length), 1);
    assert.match(await page.locator(meteor).innerText(), /\d+s/);
    assert.deepEqual(errors, []);
    console.log('       - real cast and cooldown');
    console.log('ok   '+name+': 5 scenarios (unlock and faction, HUD layout, escape/menu cancel, drag or pinch cancel, real cast and cooldown)');
    await ctx.close();
  }
} finally {
  await browser?.close();
  server.close();
}
