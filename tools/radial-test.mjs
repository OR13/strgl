// Short real-browser check of the building radial menus and the Main Menu pause, at desktop (mouse) and Android (touch)
// sizes: a tap on a building opens its ring without pausing; a wedge previews; a second tap or Confirm buys once; the exclusive
// field arm locks its rival; outside taps close without panning; enemy rings are read-only; the ring stays on screen at
// the viewport's edges; Menu freezes every tick (AI included) and Resume restores the exact speed.
// Needs Playwright on NODE_PATH. node tools/radial-test.mjs [port]   STRGL_SHOTS=dir saves screenshots. STRGL_GPU=metal adds --use-angle=metal.
import { launchFixtureBrowser, startServer, devices, selectDevices, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(process.argv[2] ?? '0');
const url = `http://127.0.0.1:${server.address().port}/?seed=7`;
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const browser = await launchFixtureBrowser(chromium);

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [];
  const cdp = touch ? await ctx.newCDPSession(page) : null, { width: VW, height: VH } = opts.viewport;
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const press = sel => pressControl(page,sel,touch);
  const tapAt = (x, y) => touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const fingers = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const settle = () => page.evaluate(() => new Promise(done => { let n = 0; const f = () => { const v = __strgl.view; if (++n > 2 && Math.hypot(v.look.x - v.goal.x, v.look.y - v.goal.y) < 0.02 || n > 240) done(); else requestAnimationFrame(f); }; f(); }));
  // Fixture: the camera is placed on a building (optionally off-centre by dx, dy: shares of the half screen); the tap that follows is real and goes through picking.
  const frame = async (s, type, dx = 0, dy = 0) => { await page.evaluate(([s, type, dx, dy]) => { const b = __strgl.sim.buildings.find(b => b.s === s && b.type === type && b.hp > 0), v = __strgl.view; v.auto = false; v.setZoom(21); const hw = v.zoom * v.lw / v.lh / 2, hh = v.zoom / 2 / Math.sin(0.92); v.aim(b.x + b.w / 2 + dx * hw, b.y + b.h / 2 + dy * hh, true); }, [s, type, dx, dy]); await settle();
    return page.evaluate(([s, type]) => { const b = __strgl.sim.buildings.find(b => b.s === s && b.type === type && b.hp > 0); return __strgl.view.screen(b.x + b.w / 2, 1.2, b.y + b.h / 2); }, [s, type]); };
  const open = async (s, type, dx, dy) => { await tapAt(...await frame(s, type, dx, dy)); await page.waitForFunction(([s, type]) => __strgl.radial.building?.s === s && __strgl.radial.building?.type === type, [s, type], { timeout: 3000 }); await sleep(320); };
  const info = () => page.evaluate(() => {
    const r = q => { const e = document.querySelector(q); if (!e || e.hidden || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const S = __strgl.sim.sides[0];
    return { open: __strgl.radial.isOpen(), ring: r('#radial .rd-ring'), card: r('#radial .rd-card'), opts: [...document.querySelectorAll('#radial .rd-opt')].map(o => o.dataset.id + ':' + o.dataset.st), confirm: !document.querySelector('#radial .rd-confirm').hidden,
      disabled: document.querySelector('#radial .rd-confirm').disabled, tech: [...S.tech].join(), picks: S.picks, time: __strgl.sim.time, paused: __strgl.paused, speed: __strgl.speed, vw: innerWidth, vh: innerHeight, goal: [__strgl.view.goal.x, __strgl.view.goal.y], zoom: __strgl.view.zoom,
      sub: document.querySelector('#radial .rd-sub').textContent, cues: [...__strgl.view.cues] };
  });
  // A tap on open battlefield, clear of the ring and the card wherever they ended up: closes the ring (and nothing else).
  const outside = async () => { const a = await info(), hit = (b, x, y) => b && x >= b.l - 4 && x <= b.r + 4 && y >= b.t - 4 && y <= b.b + 4;
    const pt = [[VW / 2, VH * 0.85], [VW / 2, VH * 0.3], [24, VH / 2], [VW - 24, VH / 2]].find(([x, y]) => !hit(a.ring, x, y) && !hit(a.card, x, y)); await tapAt(...pt); await sleep(250); assert.equal((await info()).open, false, 'an outside tap did not close the ring'); return pt; };
  const inside = (box, why) => { assert.ok(box, why + ': not shown'); assert.ok(box.l >= 0 && box.t >= 0 && box.r <= VW + 0.5 && box.b <= VH + 0.5, `${why}: ${JSON.stringify(box)} outside ${VW}x${VH}`); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
    await press('#sides [data-side="0"]'); await page.waitForFunction(() => __strgl.sim.time > 0.3);
    await page.evaluate(() => { const S = __strgl.sim.sides[0]; Object.assign(S, { gold: 900, wood: 600, grain: 300, gems: 20 }); __strgl.sim.waveAt = 1e9; });

    await step('a tap on the keep opens its ring, the battle keeps running, and the upgrade cue is lit', async () => {
      await open(0, 'keep'); const a = await info(); await sleep(400); const b = await info();
      assert.ok(a.open && !a.paused && b.time > a.time + 0.2, 'the radial must never pause'); assert.equal(a.speed, 1);
      assert.deepEqual(a.opts.map(o => o.slice(0, o.lastIndexOf(':'))).sort(), ['h1', 'l1', 'm1', 't1', 't6', 'up:keep']); inside(a.ring, 'ring'); inside(a.card, 'card');
      assert.ok(a.cues.length >= 1, 'exclamation cue for an affordable local upgrade'); await shot('1-keep');
    });
    await step('a wedge previews; one Confirm buys exactly once', async () => {
      const t0 = await info(); await press('#radial .rd-opt[data-id="m1"]'); await sleep(320);
      const a = await info(); assert.equal(a.picks, t0.picks, 'a wedge tap bought something'); assert.ok(a.confirm && !a.disabled, 'Confirm offered');
      const confirm = await page.locator('#radial .rd-confirm').boundingBox();
      await press('#radial .rd-confirm'); await tapAt(confirm.x + confirm.width / 2, confirm.y + confirm.height / 2); await sleep(200);
      const b = await info(); assert.equal(b.picks, t0.picks + 1, 'one confirm, one purchase'); assert.ok(b.tech.includes('m1')); assert.ok(!b.confirm, 'no Confirm on an owned upgrade');
      // After the first purchase the Confirm disappears. On a narrow screen its old spot can lie on the battlefield
      // and the follow-up tap correctly dismisses the ring. Reopen it for the independent double-tap scenario.
      if (!b.open) await open(0, 'keep');
      assert.equal((await info()).picks, t0.picks + 1, 'reopening does not spend');
    });
    await step('two deliberate wedge taps buy once', async () => {
      const wedge = '.rd-opt[data-id="h1"]', before = await info();
      await press(wedge); assert.equal((await info()).picks, before.picks);
      await sleep(620); await press(wedge);
      assert.equal((await info()).picks, before.picks, 'expired tap only previews');
      await sleep(120); await press(wedge);
      const after = await info();
      assert.ok(after.tech.includes('h1')); assert.equal(after.picks, before.picks + 1);
    });
    await step('local upgrade purchases refresh the next level and price, one deliberate pair per purchase', async () => {
      const wedge = '.rd-opt[data-id="up:keep"]', levels = () => page.evaluate(() => __strgl.sim.upBought(0, 'keep'));
      await page.evaluate(() => Object.assign(__strgl.sim.sides[0], {gold: 900, wood: 600}));
      const n = await levels();
      await press(wedge); await sleep(120); assert.equal(await levels(), n, 'preview is free');
      const title = await page.locator(wedge).getAttribute('title');
      const cost0 = await page.textContent('#radial .rd-confirm');
      assert.match(title, /level 1/);
      await press(wedge); await sleep(120); assert.equal(await levels(), n + 1);
      assert.match(await page.locator(wedge).getAttribute('title'), /level 2/);
      const cost1 = await page.textContent('#radial .rd-confirm');
      assert.notEqual(cost1, cost0, 'next level has a new price');
      // The next single tap previews: it cannot accidentally buy a third.
      await press(wedge); await sleep(120); assert.equal(await levels(), n + 1);
      await press(wedge); await sleep(120); assert.equal(await levels(), n + 2);
      assert.match(await page.locator(wedge).getAttribute('title'), /level 3/);
      assert.equal(await page.locator('#ups0 .local-count').textContent(), String(n + 2));
      assert.match(await page.locator('#ups0 li.local-levels').getAttribute('title'), /Keep archers · 2/);
      await shot('2-local-levels');
    });
    await step('an outside tap closes the ring without panning or opening anything', async () => {
      const a = await info(); await outside(); const b = await info();
      assert.equal(b.open, false); assert.deepEqual(b.goal, a.goal, 'the dismissing tap panned the map');
    });
    await step('the exclusive field arm: taking pikes locks cavalry at the forge', async () => {
      await page.evaluate(() => { const g = __strgl.sim; g.sides[0].tech.add('a1'); if (!g.standing(0, 'forge')) g.place(0, 'forge', 0, true); else Object.assign(g.standing(0, 'forge'), { done: true, progress: 1 }); });
      await open(0, 'forge'); await press('#radial .rd-opt[data-id="h2"]'); await sleep(320);
      assert.match(await page.textContent('#radial .rd-warn'), /forfeits Cavalry/); await press('#radial .rd-confirm'); await sleep(200);
      await press('#radial .rd-opt[data-id="a3"]'); await sleep(250); const a = await info();
      assert.ok(a.tech.includes('h2') && !a.tech.includes('a3')); assert.ok(a.opts.includes('a3:excluded')); assert.equal(a.confirm, false, 'no Confirm for a forfeited option');
      assert.match(await page.textContent('#radial .rd-warn'), /Forfeited: Pikemen was chosen/); await shot('2-forge');
      if (!touch) { await page.keyboard.press('Escape'); assert.equal((await info()).open, false, 'Escape closes'); } else await outside();
    });
    await step('the chapel sells the music hall; wizards stay locked until the hall stands', async () => {
      await page.evaluate(() => { const g = __strgl.sim; if (!g.standing(0, 'temple')) g.place(0, 'temple', 0, true); else Object.assign(g.standing(0, 'temple'), { done: true, progress: 1 }); });
      await open(0, 'temple'); const a = await info(); assert.deepEqual(a.opts.map(o => o.slice(0, o.lastIndexOf(':'))).sort(), ['m2', 'm4', 'up:caster']);
      await press('#radial .rd-opt[data-id="m2"]'); await sleep(250); assert.match(await page.textContent('#radial .rd-state'), /finished minstrels' hall/i); assert.equal((await info()).disabled, true);
      await shot('2b-temple'); await outside();
    });
    await step('musicians and their halls draw and perform on both sides without errors', async () => {
      await page.evaluate(() => { const g = __strgl.sim; for (const s of [0, 1]) { const h = g.standing(s, 'musichall') || g.place(s, 'musichall', 0, true); Object.assign(h, { done: true, progress: 1, hp: h.max }); const bar = g.standing(s, 'barracks') || g.place(s, 'barracks', 0, true); Object.assign(bar, { done: true, progress: 1, hp: bar.max });
        for (let i = 0; i < 2; i++) { const b = g.spawn(s, 'bard', h); const m = g.spawn(s, 'melee', bar); m.x = b.x + 0.6; m.y = b.y; m.hp = m.max * 0.4; if (s) m.state = 'march'; b.songAt = 0; } } });
      await frame(0, 'musichall'); await sleep(1400); await shot('2c-bards'); await frame(1, 'musichall'); await sleep(1400); await shot('2d-drummers');
    });
    await step('double tapping a pending market order leaves it pending', async () => {
      await page.evaluate(() => {
        const g = __strgl.sim;
        const market = g.standing(0, 'market') || g.place(0, 'market', 0, true);
        Object.assign(market, { done: true, progress: 1, hp: market.max });
        g.sides[0].gold = 900;
      });
      await open(0, 'market');
      const wedge = '.rd-opt[data-id="trade:wood"]';
      await press(wedge); await sleep(120); await press(wedge);
      assert.ok(await page.evaluate(() => __strgl.sim.sides[0].trade));
      await press(wedge); await sleep(120); await press(wedge);
      assert.ok(await page.evaluate(() => __strgl.sim.sides[0].trade));
      await outside();
    });
    await step('enemy rings are read-only', async () => {
      await open(1, 'keep'); const a = await info(); assert.equal(a.confirm, false); assert.match(a.sub, /Enemy town/);
      await press('#radial .rd-opt[data-id="t1"]'); await sleep(250); assert.equal((await info()).confirm, false); await outside();
    });
    await step('at the viewport edges the ring and card stay fully on screen', async () => {
      // The clickable health orb now owns part of the desktop upper-left corner. The four sides plus a near-corner
      // unobstructed canvas location must still support real picking; the orb itself is covered by orb-hud-test.
      for (const [dx, dy] of [[0.8, 0], [-0.8, 0], [0, 0.75], [0, -0.75], [0.8, touch ? 0.75 : 0.58]]) {
        let point=null;
        // The added god powers/hero roster legitimately occupy some corner
        // pixels. Find a nearby unobstructed point still close to the same
        // requested edge; never tap through a UI control.
        for(const scale of [1,.94,.87,.80,.73,.65]){
          const p=await frame(0,'keep',dx*scale,dy*scale);
          if(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id==='view',p)){point=p;break;}
        }
        assert.ok(point,`no unobstructed canvas at edge ${dx},${dy}`);
        if(dx) assert.ok(dx>0?point[0]<VW*.30:point[0]>VW*.70,`not near horizontal edge: ${point}`);
        if(dy) assert.ok(dy>0?point[1]<VH*.30:point[1]>VH*.70,`not near vertical edge: ${point}`);
        await tapAt(...point); await page.waitForFunction(()=>__strgl.radial.building?.s===0&&__strgl.radial.building?.type==='keep',null,{timeout:3000});
        await sleep(320);const a=await info();inside(a.ring,`ring ${dx},${dy}`);inside(a.card,`card ${dx},${dy}`);await outside();
      }
      await shot('3-edge');
    });
    if (touch) await step('a pinch that starts while the ring is open only closes it', async () => {
      await open(0, 'keep'); const a = await info();
      await fingers('touchStart', [[100, 600], [300, 600]]); for (let i = 1; i <= 5; i++) await fingers('touchMove', [[100 - i * 10, 600], [300 + i * 10, 600]]); await fingers('touchEnd', []); await sleep(200);
      const b = await info(); assert.equal(b.open, false); assert.equal(b.zoom, a.zoom, 'the pinch zoomed'); assert.deepEqual(b.goal, a.goal, 'the pinch panned');
    });
    await step('Main Menu freezes every tick, AI included, and Resume restores the exact speed', async () => {
      await press('#menu');
      const a = await page.evaluate(() => ({ t: __strgl.sim.time, foe: [...__strgl.sim.sides[1].tech].join(), g1: __strgl.sim.sides[1].gold, n: __strgl.sim.units.length, paused: __strgl.paused })); await sleep(700);
      assert.equal(await page.locator('#title #overview').count(), 0);
      const b = await page.evaluate(() => ({ t: __strgl.sim.time, foe: [...__strgl.sim.sides[1].tech].join(), g1: __strgl.sim.sides[1].gold, n: __strgl.sim.units.length, paused: __strgl.paused, menu: document.querySelector('#title').classList.contains('open') }));
      assert.ok(a.paused && b.paused && b.menu); assert.equal(b.t, a.t, 'simulation time moved while paused'); assert.equal(b.n, a.n); assert.equal(b.foe, a.foe); assert.equal(b.g1, a.g1, 'the enemy economy moved while paused');
      await press('#resume'); await sleep(400); const c = await info(); assert.equal(c.speed, 1); assert.ok(!c.paused && c.time > b.t, 'resumed');
    });
    assert.deepEqual(errors, [], 'page errors');
    console.log(`ok   ${name}: ${done.length} scenarios`); for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message}\n     passed: ${done.join(' | ')}`); await shot('fail'); }
  await ctx.close();
}
try { console.log("browser-build "+browser.version()); for (const [n, o] of selectDevices().map(name => [name, devices[name]])) await suite(n, o); } finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
