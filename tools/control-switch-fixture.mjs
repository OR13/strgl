// Speed carry-over and live control switching, through the real entrypoint and real clicks/taps, desktop and Android.
// 4x chosen before Just watch stays 4x (sim ticks against wall time); a watched match is taken over as Good, switched
// to Evil and handed back to Watch both without a new Sim, reset, purchase or grant; purchase, research and god-power
// permissions follow the controlled side; the AI stops researching for the player and resumes on relinquish; Restart
// still starts a new match at the selected speed; an ended match's side buttons start a new one.
// Needs Playwright on NODE_PATH. node tools/control-switch-fixture.mjs [port]   STRGL_ONLY=desktop|android
import { devices, selectDevices, startServer, launchFixtureBrowser, pressControl, openControlPage } from './browser-support.mjs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(process.argv[2] || '0');
const url = `http://127.0.0.1:${server.address().port}/?seed=7`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0, browser;
const results = {};

// In-page helpers: an exact snapshot of match state, AI research calls per side, and the click-time capture.
const HELPERS = () => {
  const snap = () => { const g = __strgl.sim; return JSON.stringify({ time: g.time, seed: g.map.seed, waveAt: g.waveAt,
    sides: g.sides.map(S => [S.gold, S.wood, S.grain, S.gems, S.stone, S.rate, [...S.tech].sort().join()]),
    buildings: g.buildings.map(b => `${b.id}:${b.s}:${b.type}:${b.done}`).join(), units: g.units.length }); };
  globalThis.__cs = { snap, ref: null, at: null, aiTech: [0, 0],
    hook() { const g = __strgl.sim, real = g.aiTech.bind(g); __cs.ref = g; __cs.aiTech = [0, 0]; g.aiTech = s => { __cs.aiTech[s]++; return real(s); }; },
    // A bubbling listener on document runs in the same task, right after the button's own onclick: no frame in between.
    capture() { __cs.at = null; document.addEventListener('click', () => { __cs.at = { snap: snap(), me: __strgl.me, human: __strgl.sim.human, viewMe: __strgl.view.me, same: __strgl.sim === __cs.ref, paused: __strgl.paused, speed: __strgl.speed, armed: !!document.querySelector('#view.targeting'), radial: __strgl.radial.isOpen() }; }, { once: true }); },
  };
};
const labels = page => page.evaluate(() => ({ good: document.querySelector('#sides [data-side="0"] .act').textContent, evil: document.querySelector('#sides [data-side="1"] .act').textContent,
  goodAct: !document.querySelector('#sides [data-side="0"] .act').hidden, watch: document.querySelector('#watch').textContent, restart: document.querySelector('#restart').textContent,
  restartShown: !document.querySelector('#restart').hidden, resumeShown: !document.querySelector('#resume').hidden, note: !document.querySelector('#match-note').hidden, paused: __strgl.paused }));

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [], out = {};
  const press = selector => pressControl(page,selector,touch);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  const menu = async () => { await press('#menu'); await page.waitForFunction(() => __strgl.paused); };
  // Rate of the real game clock against wall time over `ms` of real frames.
  const rate = async ms => { const a = await page.evaluate(() => [__strgl.sim.time, performance.now()]); await sleep(ms); const b = await page.evaluate(() => [__strgl.sim.time, performance.now()]); return { sim: +(b[0] - a[0]).toFixed(3), wall: +((b[1] - a[1]) / 1000).toFixed(3), ratio: +((b[0] - a[0]) / ((b[1] - a[1]) / 1000)).toFixed(2) }; };
  // Live permissions for the side under the player's hand: radial ring, Guide scroll and god powers.
  const perms = async () => page.evaluate(async () => {
    const { powers } = await import('/src/hud.js' + new URL(document.querySelector('script[type="module"][src]').src).search); // same module instance as the page
    const g = __strgl.sim, me = __strgl.me, r = __strgl.radial, out = { radial: [], powers: true };
    for (const s of [0, 1]) { r.open(g.sides[s].keep); r.update(); out.radial.push(document.querySelector('#radial').textContent.match(/Your town|Enemy town · view only|Spectating · view only/)?.[0] || '?'); r.close(); }
    for (const b of document.querySelectorAll('[data-power]')) { const p = powers[b.dataset.power], st = g.powerState?.(p.side, b.dataset.power); if (p.side !== me && !b.disabled) out.powers = false; if (p.side === me && st?.ready && st.unlocked && b.disabled) out.powers = false; }
    return out;
  });
  // The orb opens menu + Guide from the battle; with the menu already up (field inert) go through its Guide button.
  const guideMode = async s => { if (await page.evaluate(() => __strgl.paused)) { await press('#guide-open'); await page.waitForSelector('#guide.open'); await press(`#gd-sides [data-side="${s}"]`); } else await press('#orb' + s); await page.waitForSelector(`#guide.open[data-side="${s}"]`); const m = await page.evaluate(() => [document.querySelector('#guide').dataset.mode, document.querySelector('#gd-status').textContent]); await press('#gd-back'); await page.waitForFunction(() => document.querySelector('#guide').hidden); return m; };
  // Takes a side (or Watch both) from the open menu with a real press; asserts the same match carried on untouched.
  const switchTo = async (selector, side) => {
    await openControlPage(page,selector,touch); const before = await page.evaluate(() => (__cs.capture(), __cs.snap()));
    await press(selector);
    const at = await page.evaluate(() => __cs.at);
    assert.ok(at, 'the click was not captured');
    assert.equal(at.same, true, 'a control switch must keep the same Sim instance'); assert.equal(at.snap, before, 'a control switch changed match state (time, seed, resources, buildings, tech or units)');
    assert.deepEqual([at.me, at.human, at.viewMe], [side, side, side], 'me, sim.human and view.me must agree');
    assert.equal(at.paused, false, 'the switch resumes the battle'); assert.equal(at.speed, 4, 'the switch keeps the selected speed'); assert.equal(at.armed || at.radial, false, 'targeting and radial cleared');
    await page.waitForFunction(t => __strgl.sim.time > t + 0.3, JSON.parse(before).time); // the match runs on from where it was
    assert.equal(await page.evaluate(() => __strgl.sim === __cs.ref && __strgl.sim.map.seed === 7), true);
  };
  const aiResearch = async () => { await page.evaluate(() => { __cs.aiTech = [0, 0]; }); await page.waitForFunction(() => __cs.aiTech[0] + __cs.aiTech[1] >= 6); return page.evaluate(() => __cs.aiTech.slice()); };
  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim); await page.evaluate(HELPERS);

    await step('4x chosen before Just watch stays 4x in real sim ticks', async () => {
      assert.equal(await page.locator('#watch').isVisible(), true, 'Just watch is available on the initial main menu');
      assert.equal(await page.locator('#sides [data-side="0"]').isVisible(),true);assert.equal(await page.locator('#sides [data-side="1"]').isVisible(),true);
      assert.equal(await page.locator('#menu-home > :last-child').getAttribute('id'),'watch');
      const source = page.locator('#github-source');
      assert.ok(await source.isVisible(),'source link visible below gameplay actions');
      assert.equal(await source.getAttribute('href'),'https://github.com/OR13/strgl');
      assert.equal(await source.getAttribute('target'),'_blank');
      assert.equal(await source.getAttribute('rel'),'noopener noreferrer');

      assert.equal(await page.locator('#setup-open').textContent(),'Difficulty');
      await press('.watch-speed [data-speed="4"]'); await press('#watch');
      await page.waitForFunction(() => !__strgl.paused && __strgl.sim.time > 0.5);
      assert.equal(await page.evaluate(() => __strgl.speed), 4);
      await page.evaluate(() => __cs.hook());
      out.watch4x = await rate(3000);
      assert.ok(out.watch4x.ratio > 3.2 && out.watch4x.ratio < 4.3, `4x watch ran at ${out.watch4x.ratio}x wall time`);
    });

    await step('live menu labels say take control, watching, restart is a new match; menu pauses', async () => {
      await menu(); const L = await labels(page), t = await page.evaluate(() => __strgl.sim.time); await sleep(400);
      assert.equal(await page.evaluate(() => __strgl.sim.time), t, 'the menu must freeze the clock');
      assert.deepEqual([L.good, L.evil, L.watch, L.restart, L.restartShown, L.resumeShown, L.note], ['Take control: Good', 'Take control: Evil', 'Resume watching', 'Restart: new match', true, false, true]);
      assert.equal(await page.locator('#resume').isVisible(), false, 'spectators see Resume watching rather than duplicate actions');
      assert.equal(await page.locator('#watch').textContent(), 'Resume watching');
      out.labelsWatching = L;
    });

    await step('take Good mid-watch: same match, own permissions, AI stops researching for Good', async () => {
      await switchTo('#sides [data-side="0"]', 0);
      const P = await perms(); assert.deepEqual(P, { radial: ['Your town', 'Enemy town · view only'], powers: true });
      const ai = await aiResearch(); assert.equal(ai[0], 0, 'AI chose research for the player'); assert.ok(ai[1] > 0);
      out.good = { perms: P, aiTech: ai, theme: await page.evaluate(() => __strgl.audio.want), camGoalX: await page.evaluate(() => __strgl.view.goal.x) };
      assert.equal(out.good.theme, 0);
      const framing=await page.evaluate(()=>{const {sim,view}=__strgl,k=sim.sides[0].keep,p=view.screen(k.x+k.w/2,1.6,k.y+k.h/2);return {p,goal:view.goal.x,own:k.x+k.w/2,reach:view.zoom*view.lw/view.lh/2,viewport:[innerWidth,innerHeight]};});
      assert.ok(Math.abs(framing.goal-framing.own)<=framing.reach&&framing.p[0]>0&&framing.p[0]<framing.viewport[0]&&framing.p[1]>0&&framing.p[1]<framing.viewport[1],'camera frames Good keep: '+JSON.stringify(framing));
      await menu(); assert.deepEqual(await guideMode(0), ['own', 'Your town · battle paused · read only']); assert.equal((await guideMode(1))[0], 'readonly');
      const L = await labels(page); assert.deepEqual([L.good, L.evil, L.watch], ['You control Good · Resume', 'Switch to Evil', 'Just watch']);
    });

    await step('switch to Evil midway: same match, permissions flip at once', async () => {
      await switchTo('#sides [data-side="1"]', 1);
      const P = await perms(); assert.deepEqual(P, { radial: ['Enemy town · view only', 'Your town'], powers: true });
      const ai = await aiResearch(); assert.equal(ai[1], 0, 'AI chose research for the player'); assert.ok(ai[0] > 0, 'AI resumed Good on relinquish');
      out.evil = { perms: P, aiTech: ai, theme: await page.evaluate(() => __strgl.audio.want), evilClass: await page.evaluate(() => document.documentElement.classList.contains('evil')) };
      assert.equal(out.evil.theme, 1); assert.equal(out.evil.evilClass, true);
      await menu(); assert.deepEqual(await guideMode(1), ['own', 'Your town · battle paused · read only']);
      const L = await labels(page); assert.deepEqual([L.good, L.evil, L.watch], ['Switch to Good', 'You control Evil · Resume', 'Just watch']);
    });

    await step('Watch both hands Evil back to the AI, view only, camera kept', async () => {
      const cam = await page.evaluate(() => [__strgl.view.goal.x, __strgl.view.goal.y]);
      assert.equal(await page.locator('#watch').isVisible(), true, 'a player can hand the live battle back from the main menu');
      await switchTo('#watch', -1);
      assert.deepEqual(await page.evaluate(() => [__strgl.view.goal.x, __strgl.view.goal.y]), cam, 'watching must not move the camera');
      const P = await perms(); assert.deepEqual(P, { radial: ['Spectating · view only', 'Spectating · view only'], powers: true });
      const ai = await aiResearch(); assert.ok(ai[0] > 0 && ai[1] > 0, 'AI researches for both while watching');
      out.watchBack = { perms: P, aiTech: ai };
      out.after = await rate(2000); assert.ok(out.after.ratio > 3.2, `still 4x after switching: ${out.after.ratio}x`);
    });

    await step('Restart is a new match and keeps 4x; Pause before a new match is honoured', async () => {
      await menu(); await press('#restart');
      await page.waitForFunction(() => __strgl.sim !== __cs.ref && !__strgl.paused);
      assert.deepEqual(await page.evaluate(() => [__strgl.speed, __strgl.me, __strgl.sim.human, __strgl.sim.map.seed !== 7, __strgl.sim.time < 2]), [4, -1, -1, true, true]);
      await page.reload(); await page.waitForFunction(() => globalThis.__strgl?.sim); await page.evaluate(HELPERS);
      await press('.watch-speed [data-speed="2"]'); await press('#sides [data-side="0"]'); await page.waitForFunction(() => !__strgl.paused);
      assert.deepEqual(await page.evaluate(() => [__strgl.speed, __strgl.me]), [2, 0], 'a side picked before the battle starts it at the selected speed');
      await page.reload(); await page.waitForFunction(() => globalThis.__strgl?.sim);
      await press('.watch-speed [data-speed="0"]'); await press('#watch'); await page.waitForFunction(() => !__strgl.paused);
      const t = await page.evaluate(() => __strgl.sim.time); await sleep(500);
      assert.deepEqual(await page.evaluate(() => [__strgl.speed, __strgl.sim.time]), [0, t], 'a deliberate Pause before Just watch starts paused');
    });

    await step('an ended match: side buttons start a new match again', async () => {
      await page.evaluate(HELPERS); await page.evaluate(() => __cs.hook());
      await page.evaluate(() => { const g = __strgl.sim, k = g.sides[1].keep; g.events.push({ type: 'win', s: 1, x: k.x, y: k.y }); });
      await page.waitForFunction(() => document.querySelector('#title').classList.contains('open'), null, { timeout: 8000 });
      const L = await labels(page); assert.deepEqual([L.goodAct, L.watch, L.resumeShown, L.note], [false, 'Just watch', false, false]);
      await press('#sides [data-side="1"]'); await page.waitForFunction(() => __strgl.sim !== __cs.ref && __strgl.me === 1 && !__strgl.paused);
      await page.evaluate(() => { __cs.hook(); const k = __strgl.sim.sides[0].keep; __strgl.sim.events.push({ type: 'win', s: 0, x: k.x, y: k.y }); });
      await page.waitForFunction(() => document.querySelector('#title').classList.contains('open'), null, { timeout: 8000 });
      await press('#watch'); await page.waitForFunction(() => __strgl.sim !== __cs.ref && __strgl.me === -1 && !__strgl.paused);
    });

    assert.deepEqual(errors, []);
    results[name] = { ok: true, done, ...out };
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}): ${done.length} scenarios; watch4x ${JSON.stringify(out.watch4x)}; after switches ${JSON.stringify(out.after)}`);
    for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; results[name] = { ok: false, error: e.message, done }; console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(', ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

try {
  browser = await launchFixtureBrowser(chromium);
  for (const name of selectDevices()) await suite(name, devices[name]);
  if (process.env.STRGL_JSON) console.log(JSON.stringify(results));
} finally { await browser?.close(); server?.close(); }
process.exit(bad ? 1 : 0);
