// Real-browser regressions, driven through the real entrypoint with real pointer input (mouse on desktop, touch on Android):
// the map fills the viewport, a keep tap opens its radial and health orbs open the Main Menu's read-only Guide, drags/pinches never open it,
// a local purchase requires two activations (tools/orb-hud-test.mjs covers that and the orb HUD in detail), only the player's own research is buyable, and neutral deaths, repairs and all building types keep the loop alive.
// Needs Playwright on NODE_PATH. node tools/browser-test.mjs [port | https://live.url/]   STRGL_SHOTS=dir saves screenshots.
import { openOverview, closeOverview, verifyKeepRadial, devices, selectDevices, startServer, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = process.argv[2] || '8191', remote = /^https?:/.test(arg);
const server = remote ? null : await startServer(arg);
const url = remote ? arg : `http://127.0.0.1:${server.address().port}/`;
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0, browser;

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [];
  const cdp = touch ? await ctx.newCDPSession(page) : null, { width: VW, height: VH } = opts.viewport;
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  // ---- real input ----
  const press = sel => pressControl(page,sel,touch);
  const tapAt = (x, y) => touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const fingers = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  async function drag(x0, y0, x1, y1, steps = 8) {
    const at = i => [x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps];
    if (touch) { await fingers('touchStart', [[x0, y0]]); for (let i = 1; i <= steps; i++) await fingers('touchMove', [at(i)]); await fingers('touchEnd', []); }
    else { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= steps; i++) await page.mouse.move(...at(i)); await page.mouse.up(); }
  }
  // ---- state ----
  const settle = () => page.evaluate(() => new Promise(done => { let n = 0; const f = () => { const v = __strgl.view; if (++n > 2 && Math.hypot(v.look.x - v.goal.x, v.look.y - v.goal.y) < 0.02 || n > 240) done(); else requestAnimationFrame(f); }; f(); }));
  const cam = () => page.evaluate(() => { const v = __strgl.view; return { x: v.goal.x, y: v.goal.y, lx: v.look.x, ly: v.look.y, zoom: v.zoom, auto: v.auto }; });
  const keepPt = (side, h = 1.6, dx = 0, dz = 0) => page.evaluate(([side, h, dx, dz]) => { const k = __strgl.sim.sides[side].keep; return __strgl.view.screen(k.x + k.w / 2 + dx, h, k.y + k.h / 2 + dz); }, [side, h, dx, dz]);
  // The Guide never offers a purchase: `buy` looks for anything that could confirm one inside it.
  const panel = () => page.evaluate(() => { const el = document.querySelector('#guide'); return { side: __strgl.panel, open: el.classList.contains('open') && getComputedStyle(el).display !== 'none', mode: el.dataset.mode, title: document.querySelector('#gd-page h2')?.textContent || '', buy: !!document.querySelector('#guide .rd-confirm, #guide [data-buy]') }; });
  const escBack = async why => { await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelector('#guide').hidden && __strgl.paused); await press('#resume'); await closed(why); }; // Escape: Guide to the paused menu; Resume: battle
  const time = () => page.evaluate(() => __strgl.sim.time);
  const runs = async (secs = 1) => { const t = await time(); await page.waitForFunction(([t, s]) => __strgl.sim.time > t + s, [t, secs], { timeout: 20000 }); };
  const visible = ([x, y]) => x > 30 && x < VW - 30 && y > 110 && y < VH - 90;
  async function bring(side) { // real drags only: scale the finite travel budget to the projected map, not the old 64-wide field
    await settle();
    const { W, H } = await page.evaluate(async () => { const { W, H } = await import('./src/map.js'); return { W, H }; });
    const { zoom } = await cam(), cap = 2 + Math.ceil((W + 4) * VH / (zoom * VW * .8)) + Math.ceil((H + 4) / (zoom * .5));
    let p = await keepPt(side);
    for (let i = 0; i < cap; i++) {
      if (visible(p)) return p;
      const c = (v, m) => Math.max(-m, Math.min(m, v)), dx = c(VW / 2 - p[0], VW * 0.8), dy = c(VH / 2 - p[1], VH * 0.5);
      const distance = q => Math.hypot(q[0] - VW / 2, q[1] - VH / 2);
      await drag(VW / 2 - dx / 2, VH / 2 - dy / 2, VW / 2 + dx / 2, VH / 2 + dy / 2);
      await settle(); const q = await keepPt(side);
      assert.ok(visible(q) || distance(q) < distance(p) - 1, 'real drag did not advance toward keep ' + side + ': ' + p + ' -> ' + q);
      p = q;
    }
    assert.ok(visible(p), 'could not pan keep ' + side + ' into view after ' + cap + ' real drags: ' + p);
    return p;
  }
  // Fixture for the far town: one real drag stops Follow, then the game's own camera (view.setZoom / view.aim, the same
  // calls the input handlers make) frames that keep. Only the camera is placed; the tap that follows is real and goes through picking.
  async function frame(side) {
    if ((await cam()).auto) { await drag(VW / 2, VH * 0.75, VW / 2 + 40, VH * 0.75); assert.equal((await cam()).auto, false, 'a drag must stop Follow'); }
    await page.evaluate(s => { const k = __strgl.sim.sides[s].keep, v = __strgl.view; v.setZoom(21); v.aim(k.x + k.w / 2, k.y + k.h / 2, true); }, side);
    await settle(); const p = await keepPt(side); assert.ok(visible(p), `keep ${side} is not on screen after framing: ${p}`);
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, p), 'view', 'something covers the keep');
    return p;
  }
  async function openKeep(side, h = 1.6, far = false) { await (far ? frame : bring)(side); await settle(); await tapAt(...await keepPt(side, h)); await verifyKeepRadial(page, side); await openOverview(page, press, side); await sleep(380); return panel(); } // the opening tap's own click is ignored for a moment
  const inspectTwice = async id => { const n = `#gd-graph .tech[data-id="${id}"]`; await page.$eval(n, b => b.scrollIntoView({ block: 'center', inline: 'center' })); await press(n); await sleep(350); await press(n); }; // Repeated inspection must never purchase.
  const closed = async why => { await sleep(250); assert.equal((await panel()).open, false, why); assert.equal(await page.evaluate(() => __strgl.radial.isOpen()), false, why); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };

  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
    await shot('menu');
    await press('#sides [data-side="0"]'); await runs(0.5);

    await step('map-first layout', async () => {
      const L = await page.evaluate(() => {
        const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        return { vw: innerWidth, vh: innerHeight, canvas: r('#view'), good: r('.keep.good'), evil: r('.keep.evil'), clock: r('#clock'), menu: r('#menu'), gone: ['#side', '#mini', '#foe', '#foetech'].filter(s => document.querySelector(s)),
          panelShown: getComputedStyle(document.querySelector('#guide')).display, counters: document.querySelectorAll('#top .resources').length, orbs: document.querySelectorAll('#top .orb svg').length, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
      });
      assert.deepEqual(L.gone, [], 'sidebar/minimap elements still in the page');
      assert.equal(L.panelShown, 'none', 'research is not a permanent panel');
      assert.ok(L.canvas.l <= 0 && L.canvas.t <= 0 && L.canvas.r >= L.vw && L.canvas.b >= L.vh, 'map must fill the viewport: ' + JSON.stringify(L.canvas));
      assert.ok(L.canvas.w < L.vw + 12 && L.canvas.h < L.vh + 12, 'map canvas overshoots the viewport');
      assert.ok(L.sw <= L.vw && L.sh <= L.vh, 'page scrolls');
      assert.equal(L.counters, 2, 'both faction resource rows are visible'); assert.equal(L.orbs, 2, 'both health orbs must render');
      assert.ok(L.good.l >= 0 && L.good.r <= L.clock.l + 1 && L.clock.r <= L.evil.l + 1 && L.evil.r <= L.vw, 'HUD overlaps or overflows');
      assert.ok(Math.max(L.good.b, L.evil.b, L.clock.b) < L.vh * 0.18, 'HUD is not compact');
      assert.ok(L.menu.w * L.menu.h < L.vw * L.vh * 0.01 && L.menu.r <= L.vw && L.menu.b <= L.vh, 'Menu must stay small and on screen');
    });
    await shot('map');
    await step('good player starts at their own castle', async () => { const p = await keepPt(0); assert.ok(visible(p), 'the good player must start looking at their own castle: ' + p); });

    await step('drags, pinches and long presses never open research', async () => {
      const p = await bring(0), a = await cam();
      await drag(p[0], p[1], p[0] - 130, p[1] + 40); await closed('a drag that starts on the castle opened research');
      const b = await cam(); assert.ok(Math.abs(b.x - a.x) > 0.5 && !b.auto, 'drag should pan the camera and stop follow');
      const q = await bring(0);
      if (touch) {
        await fingers('touchStart', [[q[0] - 25, q[1]], [q[0] + 25, q[1]]]); for (let i = 1; i <= 6; i++) await fingers('touchMove', [[q[0] - 25 - i * 10, q[1]], [q[0] + 25 + i * 10, q[1]]]); await fingers('touchEnd', []);
        await closed('a pinch on the castle opened research'); assert.ok((await cam()).zoom < b.zoom - 1, 'pinch should zoom in');
        const r = await bring(0); await fingers('touchStart', [r]); await sleep(900); await fingers('touchEnd', []); await closed('a long press opened research');
        await fingers('touchStart', [[r[0] - 30, r[1]]]); await fingers('touchStart', [[r[0] - 30, r[1]], [r[0] + 30, r[1]]]); await fingers('touchEnd', [[r[0] - 30, r[1]]]); await fingers('touchEnd', []); await closed('a two-finger tap opened research');
      } else {
        await page.mouse.move(...q); await page.mouse.wheel(0, 300); await settle(); assert.ok((await cam()).zoom > b.zoom + 1, 'wheel should zoom out'); await closed('wheel opened research');
        const r = await bring(0); await page.mouse.click(...r, { button: 'right' }); await closed('right click opened research');
        await page.mouse.move(...r); await page.mouse.down(); await sleep(900); await page.mouse.up(); await closed('a long press opened research');
        assert.equal(await page.evaluate(() => document.querySelector('#view').classList.contains('pick')), true, 'pointer cursor over the castle');
      }
    });

    await step('hit zone follows the tall model, not the ground around it', async () => {
      await bring(0); await frame(0); await settle();
      // Town lots now vary around the castle. A real barracks may stand at an old fixed ground-test coordinate.
      // Find each required empty-screen point using an independent projected envelope of the OTHER buildings,
      // not pickBuilding (the implementation under test). Keep the negative castle offsets as the first choice.
      for (const [dx, dz, why] of [[0, 2.6, 'ground in front of the castle'], [0, -6.4, 'ground far behind the castle'], [3.2, 0, 'ground beside the castle']]) {
        const p = await page.evaluate(([dx, dz]) => {
          const { sim, view } = __strgl, k = sim.sides[0].keep, x = k.x + k.w / 2, z = k.y + k.h / 2;
          const r = view.canvas.getBoundingClientRect(), pad = Math.max(.45, 5 * view.zoom / r.height);
          const bounds = sim.buildings.filter(b => b !== k && b.hp > 0).map(b => {
            const pts = [];
            const h = b.type === 'keep' ? 4.4 : b.type === 'tower' ? 3.4 : 2.4;
            for (const a of [b.x - pad, b.x + b.w + pad]) for (const c of [b.y - pad, b.y + b.h + pad]) for (const y of [0, h]) pts.push(view.screen(a,y,c));
            return [Math.min(...pts.map(p=>p[0])), Math.min(...pts.map(p=>p[1])), Math.max(...pts.map(p=>p[0])), Math.max(...pts.map(p=>p[1]))];
          });
          const offsets = [0, .7, -.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8, 3.5, -3.5];
          for (const d of [0, .8, 1.6, 2.4, 3.2]) for (const q of offsets) {
            const xx = x + dx + (dx ? Math.sign(dx) * d : q), zz = z + dz + (dz ? Math.sign(dz) * d : q);
            // Exclude the castle's projected roof shadow geometrically by keeping the original directional depth.
            const t = view.screen(xx, 0, zz);
            if (t[0] < 30 || t[0] > innerWidth - 30 || t[1] < 110 || t[1] > innerHeight - 90 || document.elementFromPoint(...t)?.id !== 'view') continue;
            if (!bounds.some(([l,top,r,bottom])=> t[0] >= l-4 && t[0]<=r+4 && t[1]>=top-4 && t[1]<=bottom+4)) return t;
          }
          return null;
        }, [dx, dz]);
        assert.ok(p && visible(p), 'no visible empty point for ' + why);
        await tapAt(...p); await closed(why + ' opened research');
      }
      for (const [h, dx, dz, why] of [[3.9, 0, -0.1, 'central roof'], [3.0, -1.15, -1.05, 'rear tower top'], [0.5, 0, 1.3, 'gate']]) {
        await settle(); const p = await keepPt(0, h, dx, dz); await tapAt(...p);
        await verifyKeepRadial(page, 0);
        await page.keyboard.press('Escape'); await closed('Escape should close research');
      }
    });

    let before;
    await step('own castle: research, heroes, purchase, close', async () => {
      await bring(0); await settle(); before = { cam: await cam(), speed: await page.evaluate(() => __strgl.speed) };
      const P = await openKeep(0); assert.deepEqual([P.open, P.mode, P.buy], [true, 'own', false]); assert.match(P.title, /Good: Research/);
      const R = await page.evaluate(async () => {
        const { TECH_IDS } = await import('./src/data.js'), b = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
        return { nodes: [...document.querySelectorAll('#gd-graph .tech')].map(b => b.dataset.id).sort(), expectedNodes: [...TECH_IDS].sort(), small: [...document.querySelectorAll('#gd-graph .tech')].filter(t => t.getBoundingClientRect().width < 40).length,
          sheet: b('.gd-frame'), close: b('#gd-back'), vw: innerWidth, vh: innerHeight, status: document.querySelector('#gd-status').textContent, menu: document.querySelector('#title').classList.contains('open'), focus: document.activeElement.id };
      });
      assert.deepEqual(R.nodes, R.expectedNodes); assert.equal(R.small, 0, 'tech nodes too small to tap');
      assert.ok(R.sheet[0] >= 0 && R.sheet[1] >= 0 && R.sheet[2] <= R.vw && R.sheet[3] <= R.vh, 'the Guide leaves the viewport');
      assert.ok(R.close[0] >= 0 && R.close[1] >= 0 && R.close[2] <= R.vw && R.close[3] <= R.vh && R.close[3] - R.close[1] >= 40, 'Back must be visible and tappable');
      assert.match(R.status, /^Your town · battle paused · read only$/); assert.equal(R.menu, true, 'the Guide sits on the Main Menu'); assert.equal(R.focus, 'gd-back');
      await shot('research');
      // The Heroes scroll: every hero, its real ability text, a drawn icon, and a status that tracks the faction's real losses.
      await press('#gd-tab-heroes'); await page.waitForSelector('#guide[data-tab="heroes"] .gd-card.hero');
      const H = await page.evaluate(async () => {
        const { HEROES } = await import('./src/data.js');
        const heroes = [...document.querySelectorAll('#guide .gd-card.hero')].map(h => { const c = h.querySelector('h5 canvas'), px = c.getContext('2d').getImageData(0, 0, 12, 12).data; return { name: h.querySelector('h5 span').textContent, about: h.querySelector('p').textContent, status: h.querySelector('.gd-state').textContent, drawn: px.some(v => v) && c.getBoundingClientRect().width >= 24 }; });
        return { heroes, want: Object.values(HEROES).map(h => h.names[0]), abilities: Object.values(HEROES).map(h => h.ability) };
      });
      assert.deepEqual(H.heroes.map(h => h.name), H.want); H.heroes.forEach((h, i) => { assert.ok(h.about.includes(H.abilities[i])); assert.match(h.status, /fallen|In the field|Training|Queued|Awaiting|Casualties met/); assert.ok(h.drawn, 'hero icon not rendered'); });
      await page.evaluate(() => { __strgl.sim.sides[0].losses.melee = 5; }); await page.waitForFunction(() => !/fallen/.test(document.querySelector('.gd-state[data-hero="champion"]').textContent));
      await press('#gd-tab-research'); await page.waitForSelector('#guide[data-tab="research"] #gd-graph');
      const t0 = await page.evaluate(() => ({ gems: __strgl.sim.sides[0].gems, tech: [...__strgl.sim.sides[0].tech] }));
      await inspectTwice('a2'); assert.deepEqual(await page.evaluate(() => [[...__strgl.sim.sides[0].tech].join(), document.querySelector('#gd-act').className]), [t0.tech.join(), 'locked'], 'a locked node is only explained');
      await press('#gd-graph .tech[data-id="t1"]'); assert.deepEqual(await page.evaluate(() => [...__strgl.sim.sides[0].tech]), t0.tech, 'a tap only selects'); await closeOverview(page, press);
      await tapAt(...await bring(0)); await verifyKeepRadial(page, 0);
      await press('.rd-opt[data-id="t1"]'); await sleep(350); await press('.rd-confirm');
      await openOverview(page, press, 0); await sleep(380); await press('#gd-graph .tech[data-id="t1"]');
      const t1 = await page.evaluate(() => ({ tech: [...__strgl.sim.sides[0].tech], foe: [...__strgl.sim.sides[1].tech], gems: __strgl.sim.sides[0].gems, cls: document.querySelector('#gd-graph .tech[data-id="t1"]').className, tip: document.querySelector('#gd-note').innerText, buy: !!document.querySelector('#guide .rd-confirm, #guide [data-buy]') }));
      assert.deepEqual(t1.tech, [...t0.tech, 't1']); assert.ok(t1.gems < t0.gems - 0.5, 'research must be paid for'); assert.match(t1.cls, /owned/); assert.match(t1.tip, /Researched/); assert.equal(t1.buy, false);
      const frozen = await time(); await sleep(400); assert.equal(await time(), frozen);
      await closeOverview(page, press); await closed('Back, then Resume, returns to the battle');
      const after = { cam: await cam(), speed: await page.evaluate(() => __strgl.speed) };
      assert.deepEqual(after, before, 'closing research must leave the camera and speed alone'); await runs(0.5);
      await drag(VW / 2, VH / 2, VW / 2 - 60, VH / 2); assert.ok(Math.abs((await cam()).x - before.cam.x) > 0.2, 'camera controls must work after closing');
    });

    await step('enemy fortress is view only', async () => {
      const mine = await page.evaluate(() => [...__strgl.sim.sides[0].tech].join());
      const P = await openKeep(1, 1.6, true); assert.deepEqual([P.open, P.mode, P.side, P.buy], [true, 'readonly', 1, false]); assert.match(P.title, /Evil: Research/);
      await page.$eval('#gd-graph .tech[data-id="h1"]', b => b.scrollIntoView({ block: 'center', inline: 'center' })); await press('#gd-graph .tech[data-id="h1"]');
      const R = await page.evaluate(() => ({ buy: !!document.querySelector('#guide .rd-confirm, #guide [data-buy]'), note: document.querySelector('#gd-note b')?.textContent, mode: document.querySelector('#gd-status').textContent, foe: [...__strgl.sim.sides[1].tech].join() }));
      assert.equal(R.buy, false, 'enemy research must not be buyable'); assert.equal(R.note, 'Archers'); assert.match(R.mode, /Enemy town · battle paused · read only/);
      await page.keyboard.press('w'); await sleep(150); // the Archers hotkey must not buy while the Guide is open
      assert.equal(await page.evaluate(() => [...__strgl.sim.sides[0].tech].join()), mine); assert.equal(await page.evaluate(() => __strgl.sim.sides[1].tech.has('h1') ? 'x' : ''), R.foe.includes('h1') ? 'x' : '');
      await press('#gd-tab-heroes'); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#guide .gd-card.hero h5 span')].map(b => b.textContent)), ['Dreadlord', 'Nightstalker', 'Doomcaller']);
      await shot('enemy'); await sleep(200);
      await closeOverview(page, press); await closed('Back and Resume return to the battle'); await runs(0.5);
    });

    await step('menu pauses, resumes and keeps speed', async () => {
      await settle(); const c0 = await cam(); await press('#menu');
      assert.equal(await page.evaluate(() => document.querySelector('#title').classList.contains('open') && !document.querySelector('#resume').hidden), true);
      const t = await time(); await sleep(500); assert.equal(await time(), t, 'menu should pause the battle');
      await press('.watch-speed [data-speed="2"]'); await press('#resume');
      assert.equal(await page.evaluate(() => document.querySelector('#title').classList.contains('open')), false); assert.equal(await page.evaluate(() => __strgl.speed), 2);
      await runs(1); assert.deepEqual(await cam(), c0, 'resume must keep the camera');
      await openKeep(0); await escBack('Escape');
    });

    let report;
    await step('neutral death, worker repair and all building types', async () => {
      const killed = await page.evaluate(() => { const s = __strgl.sim, u = s.units.find(u => u.s === 2 && u.hp > 0); if (!u) return null; u.by = 0; u.hp = 0; return { id: u.id, type: u.type, t: s.time }; });
      assert.ok(killed, 'no neutral creature on the map');
      await page.waitForFunction(id => !__strgl.sim.units.some(u => u.id === id), killed.id); await runs(2);
      const hurt = await page.evaluate(() => { const g = __strgl.sim, k = g.sides[0].keep; g.sides[0].gold += 200; g.sides[0].wood += 200; k.hp = k.max - 400; return k.hp; });
      await page.waitForFunction(hp => { const g = __strgl.sim; return g.sides[0].keep.hp > hp + 20 && g.units.some(u => u.s === 0 && u.state === 'repair'); }, hurt, { timeout: 45000 });
      const built = await page.evaluate(async () => {
        const g = __strgl.sim, { BUILDINGS } = await import('./src/data.js'), types = Object.keys(BUILDINGS);
        for (const s of [0, 1]) for (const type of types) if (!g.buildings.some(b => b.s === s && b.type === type && b.done)) { const b = g.standing(s, type) || g.place(s, type, 0, true); Object.assign(b, { done: true, progress: 1, hp: b.max }); }
        const missing = []; for (const s of [0, 1]) for (const type of types) if (!g.buildings.some(b => b.s === s && b.type === type && b.done)) missing.push(s + ':' + type);
        return { n: types.length, missing };
      });
      assert.ok(built.n >= 16); assert.deepEqual(built.missing, [], 'building types not placed'); await runs(2);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await bring(0); await shot('buildings'); await openKeep(0); await escBack('Escape'); // still pickable among the full town
      report = `neutral ${killed.type} died, keep repaired, ${built.n} building types drew on both sides`;
    });

    await step('spectator sees both towns, buys nothing', async () => {
      await press('#menu'); await press('#watch'); await runs(0.5);
      for (const s of [0, 1]) {
        const P = await openKeep(s, 1.6, true); assert.deepEqual([P.side, P.mode], [s, 'readonly']);
        const was = await page.evaluate(() => __strgl.sim.sides.map(S => [...S.tech].join()).join('|')); await inspectTwice('t1'); assert.equal(await page.evaluate(() => __strgl.sim.sides.map(S => [...S.tech].join()).join('|')), was, 'two taps as a spectator must buy nothing');
        await press('#gd-tab-heroes');
        const R = await page.evaluate(() => ({ buy: !!document.querySelector('#guide .rd-confirm, #guide [data-buy]'), mode: document.querySelector('#gd-status').textContent, hero: document.querySelector('#guide .gd-card.hero h5 span').textContent }));
        assert.equal(R.buy, false, 'spectators must not buy'); assert.match(R.mode, /Spectating/); assert.equal(R.hero, s ? 'Dreadlord' : 'Vanguard');
        if (s) await shot('spectator');
        await closeOverview(page, press); await closed('Back');
      }
    });

    await step('evil player buys from the fortress, not the castle', async () => {
      await press('#menu'); await press('#sides [data-side="1"]'); await runs(0.5);
      // Taking control preserves the old match. This fixture needs a fresh treasury and tech tree.
      await press('#menu'); await press('#restart'); await runs(0.5);
      const first = await keepPt(1); assert.ok(visible(first), 'the evil player must start looking at their own fortress: ' + first);
      let P = await openKeep(1); assert.deepEqual([P.side, P.mode], [1, 'own']);
      await closeOverview(page, press); await tapAt(...await bring(1)); await verifyKeepRadial(page, 1); await press('.rd-opt[data-id="h1"]'); await sleep(350); await press('.rd-confirm'); await openOverview(page, press, 1);
      assert.equal(await page.evaluate(() => __strgl.sim.sides[1].tech.has('h1') && !__strgl.sim.sides[0].tech.has('h1')), true);
      await closeOverview(page, press); await closed('Back');
      P = await openKeep(0, 1.6, true); assert.deepEqual([P.side, P.mode, P.buy], [0, 'readonly', false]); await escBack('Escape'); await runs(1);
    });

    const urls = await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /\.(js|css)(\?|$)/.test(n)));
    assert.ok(urls.length >= 11, 'expected the whole module graph, got ' + urls.length);
    for (const u of urls) assert.match(u, /\?v=[\d.]+$/, 'unversioned asset ' + u);
    const v = new Set(urls.map(u => u.split('?v=')[1])); assert.equal(v.size, 1, 'mixed asset versions ' + [...v]);
    assert.deepEqual(errors, []);
    assert.ok(done.length, 'no scenarios executed');
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}): ${done.length} scenarios; ${report}; ${urls.length} assets at v${[...v][0]}`);
    for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; await shot('FAIL').catch(() => {}); console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(', ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

try {
  browser = await chromium.launch({ channel: process.env.STRGL_CHROME_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  console.log("browser-build "+browser.version());
  for (const [name, opts] of selectDevices().map(name => [name, devices[name]])) await suite(name, opts);
} finally { await browser?.close(); server?.close(); }
process.exit(bad ? 1 : 0);
