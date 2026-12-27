// Focused real-browser checks for the orb HUD and two-step research, at desktop (mouse) and Android (touch) sizes, on a
// fixed seed with the battle paused so every number is exact: Guide taps (the Main Menu's research scroll, reached from an
// orb) inspect without spending, and Confirm on the building radial spends exactly its cost, resources appear only in the
// Guide, the orbs follow real keep health, learned upgrades appear beside them, enemy/spectator research is read-only, and the
// clock and upgrade tiles pass input through.
// Needs Playwright on NODE_PATH. node tools/orb-hud-test.mjs [port]   STRGL_SHOTS=dir saves screenshots.
import { launchFixtureBrowser, openOverview, closeOverview, verifyKeepRadial, devices, selectDevices, startServer, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8192';
const server = await startServer(port);
const url = `http://127.0.0.1:${server.address().port}/?seed=7`;
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0, browser;

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [];
  const cdp = touch ? await ctx.newCDPSession(page) : null, { width: VW, height: VH } = opts.viewport;
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
  const press = sel => pressControl(page,sel,touch);
  const tapAt = (x, y) => touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const fingers = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  async function drag(x0, y0, x1, y1, steps = 6) {
    const at = i => [x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps];
    if (touch) { await fingers('touchStart', [[x0, y0]]); for (let i = 1; i <= steps; i++) await fingers('touchMove', [at(i)]); await fingers('touchEnd', []); }
    else { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= steps; i++) await page.mouse.move(...at(i)); await page.mouse.up(); }
  }
  const settle = () => page.evaluate(() => new Promise(done => { let n = 0; const f = () => { const v = __strgl.view; if (++n > 2 && Math.hypot(v.look.x - v.goal.x, v.look.y - v.goal.y) < 0.02 || n > 240) done(); else requestAnimationFrame(f); }; f(); }));
  const keepPt = side => page.evaluate(s => { const k = __strgl.sim.sides[s].keep; return __strgl.view.screen(k.x + k.w / 2, 1.6, k.y + k.h / 2); }, side);
  // Fixture: only the camera is placed (the game's own setZoom/aim); the tap that follows is real and goes through picking.
  const frame = async side => { await page.evaluate(s => { const k = __strgl.sim.sides[s].keep, v = __strgl.view; v.auto = false; v.setZoom(21); v.aim(k.x + k.w / 2, k.y + k.h / 2, true); }, side); await settle(); return keepPt(side); };
  const openKeep = async side => { await tapAt(...await frame(side)); await verifyKeepRadial(page, side); await openOverview(page, press, side); await sleep(380); };
  const pause = async () => { await press('#menu'); await press('.watch-speed [data-speed="0"]'); await press('#resume'); assert.equal(await page.evaluate(() => __strgl.speed), 0); };
  const node = id => `#gd-graph .tech[data-id="${id}"]`;
  const state = () => page.evaluate(() => { const S = __strgl.sim.sides, r = s => ({ gold: S[s].gold, wood: S[s].wood, grain: S[s].grain, gems: S[s].gems, tech: [...S[s].tech].join() }); return { 0: r(0), 1: r(1), sel: document.querySelector('#gd-graph .tech.selected')?.dataset.id || null, act: document.querySelector('#gd-act')?.textContent || '', status: document.querySelector('#gd-status')?.textContent || '', time: __strgl.sim.time }; });
  const escBack = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelector('#guide').hidden && __strgl.paused); await press('#resume'); await page.waitForFunction(() => !__strgl.paused); };
  const cost = id => page.evaluate(async id => (await import('./src/data.js')).TECH[id].cost, id);
  const spent = (a, b, c = {}) => { for (const k of ['gold', 'wood', 'grain', 'gems']) assert.equal(a[k] - b[k], c[k] || 0, `${k} spent`); };
  const same = (a, b, why) => { assert.deepEqual([b[0], b[1]], [a[0], a[1]], why); };
  const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };

  try {
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim);
    await step('title menu opens navigable read-only parchment guide: all factions, classes and heroes', async () => {
      await press('#guide-open');
      await page.waitForSelector('#guide[data-mode="rules"] #gd-graph');
      const before = await page.evaluate(async () => {
        const { TECH_IDS } = await import('./src/data.js'), g = document.querySelector('#gd-graph'), sheet = g.querySelector('.gd-sheet');
        return { count: g.querySelectorAll('.tech').length, expected: TECH_IDS.length, width: sheet.offsetWidth, vw: innerWidth, sw: document.documentElement.scrollWidth, actions: document.querySelectorAll('#guide .rd-confirm, #guide [data-buy]').length };
      });
      assert.equal(before.count,before.expected); assert.equal(before.actions,0); assert.equal(before.sw,before.vw);
      await page.locator('#guide .gd-z[data-z="1"]').scrollIntoViewIfNeeded();
      await press('#guide .gd-z[data-z="1"]');
      await page.waitForFunction(n => document.querySelector('.gd-sheet').offsetWidth > n,before.width);
      const graph = page.locator('#gd-graph'); await graph.scrollIntoViewIfNeeded();
      const box = await graph.boundingBox(), y = box.y + Math.min(box.height - 35, 90);
      await graph.evaluate(e => { e.scrollLeft = 0; });
      if (touch) await drag(box.x + box.width * .8,y,box.x + box.width * .2,y);
      else { await graph.hover({position:{x:Math.min(100,box.width-15),y:25}}); await page.mouse.wheel(300,0); }
      await page.waitForFunction(() => document.querySelector('#gd-graph').scrollLeft > 10);
      assert.ok(await graph.evaluate(e => e.scrollWidth > e.clientWidth));
      await shot('0-guide-research');
      await press('#gd-tab-recruiting'); await page.waitForSelector('#guide .gd-units .gd-card');
      assert.equal(await page.locator('#guide .gd-units .gd-card').count(),8); await shot('0-guide-recruiting');
      await press('#gd-sides [data-side="1"]');
      await press('#gd-tab-heroes'); await page.waitForSelector('#guide .gd-card.hero');
      assert.deepEqual(await page.locator('#guide .gd-card.hero h5 span').allTextContents(),['Dreadlord','Nightstalker','Doomcaller']);
      await shot('0-guide-heroes');
      await press('#gd-back'); await page.waitForFunction(() => document.querySelector('#guide').hidden && !document.querySelector('#title').inert);
      assert.equal(await page.locator('#resume').isVisible(),false); assert.equal(await page.locator('#setup-open').isVisible(),true);
    });
    await press('#sides [data-side="0"]'); await page.waitForFunction(() => __strgl.sim.time > 0.3);
    await page.waitForSelector('#top [data-challenge="0"]:not([hidden])');
    assert.equal(await page.locator('#top [data-challenge]:visible').count(),1,'one challenge control for the active faction');
    await pause(); await shot('1-battle');

    await step('battle HUD: both resource balances, orbs and upgrades', async () => {
      const L = await page.evaluate(() => {
        const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        return { vw: innerWidth, vh: innerHeight, orbs: [r('#orb0'), r('#orb1')], clock: r('#clock'), menu: r('#menu'), text: document.querySelector('#clock').innerText.replace(/\s+/g, ' ').trim(), clockText: document.querySelector('#wave').textContent,
          res: [0, 1].map(s => [...document.querySelectorAll((s ? '.evil' : '.good') + ' .hud-resources li')].map(li => ({key:li.dataset.resource, shown:Number(li.textContent), expected:Math.floor(__strgl.sim.sides[s][li.dataset.resource]), icons:li.querySelectorAll('i').length, numeric:/^\d+$/.test(li.textContent)}))), heroes:[...document.querySelectorAll('#top .hero-roster [data-state="active"]')].map(e=>({value:e.textContent,label:e.getAttribute('aria-label'),title:e.title,portrait:e.querySelectorAll('canvas').length})), challenge:document.querySelectorAll('#top [data-challenge]:not([hidden])').length, oldPanels:document.querySelectorAll('#field [id^="r0-"], #field [id^="r1-"], #field .hero').length, panel: getComputedStyle(document.querySelector('#guide')).display,
          art: [0, 1].map(s => ({ paths: document.querySelectorAll(`#orb${s} svg path`).length, label: document.querySelector('#orb' + s).getAttribute('aria-label') })), buttons: [...document.querySelectorAll('#field button')].filter(b => b.getClientRects().length && !b.matches('[data-power],[data-challenge]')).map(b => b.id) };
      });
      assert.equal(L.oldPanels, 0, 'no legacy hero panels on the battle page'); assert.deepEqual(L.heroes,[{value:'1',label:'Vanguard, level 1',title:'Vanguard, level 1',portrait:1},{value:'1',label:'Dreadlord, level 1',title:'Dreadlord, level 1',portrait:1}]); assert.equal(L.challenge,0,'challenge unavailable while time is paused'); for(const side of L.res) { assert.equal(side.length,5); assert.deepEqual(side.map(v=>v.key), ['grain','gold','wood','gems','stone']); for(const v of side) assert.ok(v.shown===v.expected&&v.icons===1&&v.numeric,'resource icon and actual count'); } assert.equal(L.panel, 'none');
      assert.equal(L.text, L.clockText + ' until the next wave', 'wave clock and its screen-reader label'); assert.deepEqual(L.buttons, ['orb0', 'orb1', 'menu'], 'battle controls');
      for (const [s, o] of L.orbs.entries()) { assert.ok(o.w >= 60 && o.h >= 60 && o.l >= 0 && o.r <= L.vw && o.t >= 0 && o.b < L.vh * 0.18, 'orb size/placement ' + JSON.stringify(o)); assert.ok(L.art[s].paths > 20, 'statue art missing'); }
      assert.ok(L.orbs[0].r < L.clock.l && L.clock.r < L.orbs[1].l, 'angel left, clock, demon right'); assert.match(L.art[0].label, /Good castle health \d+%/); assert.match(L.art[1].label, /Evil fortress health \d+%/);
      assert.ok(L.menu.w * L.menu.h < L.vw * L.vh * 0.01, 'menu stays small');
    });

    await step('clock, heroes and upgrade tiles leave the map reachable', async () => {
      const pts = await page.evaluate(() => [...document.querySelectorAll('#top .ups, #clock, #top .hero-roster')].map(el => { const b = el.getBoundingClientRect(); return [b.left + Math.max(b.width, 20) / 2, b.top + Math.max(b.height, 20) / 2]; }));
      for (const p of pts) assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, p), 'view', 'HUD covers the map at ' + p);
      const k = await frame(0), orbs = await page.evaluate(() => [...document.querySelectorAll('#top .keep')].map(el => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }));
      assert.ok(orbs.every(b => !(k[0] > b[0] && k[0] < b[2] && k[1] > b[1] && k[1] < b[3])), 'HUD sits over the framed keep');
    });

    await step('keyboard: an orb opens the menu Guide paused; Escape goes back to the menu, still paused; Resume resumes', async () => {
      await page.focus('#orb1');
      await page.keyboard.press('Enter');
      assert.deepEqual(await page.evaluate(() => [__strgl.panel, __strgl.paused, document.activeElement.id, __strgl.guide.tab]), [1, true, 'gd-back', 'research']);
      await page.keyboard.press('Escape');
      assert.deepEqual(await page.evaluate(() => [__strgl.panel, __strgl.paused, document.activeElement.id]), [-1, true, 'guide-open']);
      await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => __strgl.paused), true, 'Escape on the menu does not resume');
      await press('#resume'); assert.deepEqual(await page.evaluate(() => [__strgl.panel, __strgl.paused]), [-1, false]);
    });

    await step('orbs track real keep health, liquid clipped in the sphere', async () => {
      for (const [f0, f1] of [[1, 1], [0.62, 0.25], [0.1, 0.03], [0.8, 0.5]]) {
        await page.evaluate(([f0, f1]) => { for (const [s, f] of [[0, f0], [1, f1]]) { const k = __strgl.sim.sides[s].keep; k.hp = k.max * f; } }, [f0, f1]);
        await page.waitForFunction(([f0, f1]) => Math.abs(document.querySelector('#orb0').dataset.frac - f0) < 1e-3 && Math.abs(document.querySelector('#orb1').dataset.frac - f1) < 1e-3, [f0, f1], { timeout: 3000 });
        const G = await page.evaluate(() => [0, 1].map(s => { const o = document.querySelector('#orb' + s), b = e => e.getBoundingClientRect(), l = b(o.querySelector('.liquid')), g = b(o.querySelector('.glass')), k = __strgl.sim.sides[s].keep;
          return { real: k.hp / k.max, drawn: l.height / g.height, inside: l.top >= g.top - 0.5 && l.bottom <= g.bottom + 0.5 && Math.abs(l.bottom - g.bottom) < 0.6 && l.left >= g.left - 0.5 && l.right <= g.right + 0.5, clipped: !!o.querySelector('.liquid').parentNode.getAttribute('clip-path'), fill: getComputedStyle(o.querySelector('.liquid')).fill, low: o.classList.contains('low'), label: o.getAttribute('aria-label') }; }));
        for (const [s, g] of G.entries()) { assert.ok(Math.abs(g.drawn - g.real) < 0.012, `orb ${s} shows ${g.drawn}, keep is at ${g.real}`); assert.ok(g.inside && g.clipped, 'liquid leaves the sphere'); assert.equal(g.low, g.real < 0.25); assert.ok(g.label.includes(Math.ceil(g.real * 100) + '%')); }
        assert.match(G[0].fill, /orb-liq0/); assert.match(G[1].fill, /orb-liq1/);
        if (f1 === 0.25) await shot('2-wounded');
      }
    });

    let c;
    await step('own research: resources shown; first tap selects and spends nothing; second tap spends the exact cost', async () => {
      await page.evaluate(() => {
        const g = __strgl.sim;
        Object.assign(g.sides[0], { gold: 900, wood: 600, gems: 20 });
        const barracks = g.standing(0, 'barracks') || g.place(0, 'barracks', 0, true);
        Object.assign(barracks, { done: true, progress: 1, hp: barracks.max });
      });
      await openKeep(0); c = await cost('t1');
      const R = await page.evaluate(() => ({ mode: document.querySelector('#guide').dataset.mode, res: [...document.querySelectorAll('#gd-res li')].map(li => [li.title, li.querySelector('b').textContent, li.querySelector('i').getBoundingClientRect().width >= 12]), want: ['grain', 'gold', 'wood', 'gems', 'stone'].map(k => String(Math.floor(__strgl.sim.sides[0][k]))), buy: document.querySelectorAll('#guide .rd-confirm, #guide [data-buy]').length, tip: document.querySelector('#gd-note').textContent, sheet: document.querySelector('.gd-frame').getBoundingClientRect().toJSON(), vw: innerWidth, vh: innerHeight }));
      assert.equal(R.mode, 'own'); assert.deepEqual(R.res.map(r => r[0]), ['Food', 'Gold', 'Wood', 'Gems', 'Stone']); assert.deepEqual(R.res.map(r => r[1]), R.want, 'the Guide shows this faction\'s counts'); assert.ok(R.res.every(r => r[2]), 'resource icons render');
      assert.equal(R.buy, 0, 'no buy button anywhere in the Guide'); assert.equal(R.tip, '', 'nothing is explained until a node is chosen'); assert.ok(R.sheet.left >= 0 && R.sheet.top >= 0 && R.sheet.right <= R.vw && R.sheet.bottom <= R.vh, 'the Guide leaves the viewport');
      const a = await state(); assert.equal(a.sel, null, 'nothing is selected on open');
      if (!touch) { await page.hover(node('t1')); await sleep(80); assert.equal((await state()).sel, null, 'hover must not select'); }
      await press(node('t1')); const b = await state();
      assert.equal(b.sel, 't1'); same(a, b, 'the first tap must not spend or learn anything'); assert.match(b.act, /resume, tap the castle and confirm there/);
      const T = await page.evaluate(() => ({ text: document.querySelector('#gd-note').innerText, cost: [...document.querySelectorAll('#gd-note .cost li')].map(li => [li.dataset.k, +li.querySelector('b').textContent]), pressed: document.querySelector('#gd-graph .tech.selected').getAttribute('aria-pressed') }));
      assert.deepEqual(Object.fromEntries(T.cost), Object.fromEntries(Object.entries(c).filter(e => e[1]))); assert.match(T.text, /Resource mill/); assert.match(T.text, /No prerequisites/); assert.equal(T.pressed, 'true');
      await shot('3-selected'); await sleep(350);
      await press(node('t1')); same(a, await state(), 'the Guide only explains');
      await closeOverview(page, press);
      await tapAt(...await frame(0)); await verifyKeepRadial(page, 0);
      await press('.rd-opt[data-id="t1"]'); await sleep(350);
      const confirm = page.locator('.rd-confirm');
      const box = await confirm.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      await drag(x - 10, y, x + 10, y);
      same(a, await state(), 'dragging across Confirm must not buy');
      await page.evaluate(() => { __strgl.sim.sides[0].gold = 0; });
      await page.waitForFunction(() => document.querySelector('.rd-confirm').disabled);
      const poor = await state(); await tapAt(x, y);
      same(poor, await state(), 'unaffordable confirmation must spend nothing');
      await page.evaluate(gold => { __strgl.sim.sides[0].gold = gold; }, a[0].gold);
      await page.waitForFunction(() => !document.querySelector('.rd-confirm').disabled);
      await press('.rd-confirm');
      await openOverview(page, press, 0); await sleep(380); await press(node('t1')); const d = await state();
      assert.equal(d[0].tech, [a[0].tech, 't1'].filter(Boolean).join()); spent(a[0], d[0], c); assert.deepEqual(d[1], a[1], 'the enemy is untouched'); assert.match(d.act, /Researched/);
      await sleep(350); await press(node('t1')); same(d, await state(), 'a third tap buys nothing more'); await shot('4-purchased');
    });

    await step('no accidental purchase: other node, locked, unaffordable, drag, double fire, held key', async () => {
      const a = await state();
      await press(node('a1')); await sleep(350); await press(node('h1')); await sleep(350); await press(node('a1')); let b = await state();
      assert.equal(b.sel, 'a1'); same(a, b, 'tapping a different node only moves the selection');
      await press(node('a2')); await sleep(350); await press(node('a2')); b = await state(); same(a, b, 'a locked node must not be bought'); assert.match(b.act, /Locked: needs Forge/);
      assert.equal(await page.evaluate(() => document.querySelector('#gd-note .reqs .unmet')?.textContent), 'Forge');
      await page.evaluate(() => { __strgl.sim.sides[0].gold = 10; }); const poor = await state();
      await press(node('h1')); await sleep(350); await press(node('h1')); b = await state(); same(poor, b, 'an unaffordable node must not be bought'); assert.match(b.act, /not enough resources/i);
      await page.waitForFunction(() => [...document.querySelectorAll('#gd-note .cost .short')].map(li => li.dataset.k).join() === 'gold'); // the short resource is marked
      await page.evaluate(g => { __strgl.sim.sides[0].gold = g; }, a[0].gold); await page.waitForFunction(() => /resume, tap the/.test(document.querySelector('#gd-act').textContent));
      await page.locator(node('h1')).scrollIntoViewIfNeeded();
      const box = await page.locator(node('h1')).boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2; // h1 is selected and affordable: a drag across it must still not buy
      await drag(x - 8, y - 8, x + 9, y + 9, 4); await sleep(120); same(a, await state(), 'a drag released on the selected node must not buy');
      if (touch) { await drag(x, y, x, y - 70, 5); await sleep(120); same(a, await state(), 'a scroll flick over the selected node must not buy'); }
      await press(node('m1')); if (touch) { // two touches queued back to back, faster than any deliberate second tap
        await page.locator(node('a1')).scrollIntoViewIfNeeded();
        const m = await page.locator(node('a1')).boundingBox(), pt = [[m.x + m.width / 2, m.y + m.height / 2]];
        await page.evaluate(() => { window.__clicks = []; document.querySelector('#gd-graph').addEventListener('click', e => window.__clicks.push(e.timeStamp), true); });
        await Promise.all([fingers('touchStart', pt), fingers('touchEnd', []), fingers('touchStart', pt), fingers('touchEnd', [])]); await sleep(120);
        const t = await page.evaluate(() => window.__clicks); assert.ok(t.length === 2 && t[1] - t[0] < 300, 'fixture: expected two clicks under 300ms apart, got ' + t);
        b = await state(); assert.equal(b.sel, 'a1'); same(a, b, 'one touch firing twice is a single tap');
      }
      await page.focus(node('m2')); await sleep(60); assert.notEqual((await state()).sel, 'm2', 'focus alone must not select');
      await page.keyboard.down('Enter'); for (let i = 0; i < 4; i++) await page.keyboard.down('Enter'); await page.keyboard.up('Enter'); b = await state(); // auto-repeat
      assert.equal(b.sel, 'm2'); same(a, b, 'a held Enter selects once and never buys');
      await page.keyboard.press('Enter'); same(a, await state(), 'Guide keyboard activation is inspection only');
      await closeOverview(page, press);
      // The deliberate keyboard-purchase sequence is an affordable fixture; the unaffordable case was checked above.
      await page.evaluate(() => Object.assign(__strgl.sim.sides[0], { gold: 1000, wood: 1000, grain: 1000, gems: 30 }));
      for (const [key,id] of [['r','m1'],['g','m4'],['f','m2'],['q','a1']]) {
        // Training sites normally finish over simulation time. This exact-price fixture runs at zero speed.
        if (id === 'm4' || id === 'm2') await page.evaluate(type => {
          const g = __strgl.sim;
          g.place(0, type, 0, true);
          g.sides[0].built.add(type);
        }, id === 'm4' ? 'temple' : 'musichall');
        const before = await state();
        await page.keyboard.press(key); await page.waitForFunction(id => __strgl.radial.selected === id, id);
        same(before, await state(), 'preview spends nothing');
        await page.waitForFunction(() => !document.querySelector('.rd-confirm').hidden && !document.querySelector('.rd-confirm').disabled);
        await page.keyboard.press('Enter'); const after = await state();
        assert.ok(after[0].tech.endsWith(id), id + ': ' + await page.locator('.rd-card').innerText() + ' focus=' + await page.evaluate(() => document.activeElement.outerHTML.slice(0, 180))); spent(before[0], after[0], await cost(id));
        await page.keyboard.press('Escape');
      }
    });

    await step('learned upgrades appear beside the orbs; a full set still leaves the map and keep free', async () => {
      await page.evaluate(() => { __strgl.sim.sides[1].tech.add('l1'); });
      await page.waitForFunction(() => [0,1].every(s=>document.querySelectorAll('#ups'+s+' li').length===__strgl.sim.sides[s].tech.size));
      let U = await page.evaluate(() => [0, 1].map(s => ({ ids: [...document.querySelectorAll(`#ups${s} li`)].map(li => li.dataset.id).join(), tech: [...__strgl.sim.sides[s].tech].join(), named: [...document.querySelectorAll(`#ups${s} li`)].every(li => li.title && li.querySelector('.sr').textContent.startsWith(li.title)),
        drawn: [...document.querySelectorAll(`#ups${s} canvas`)].every(c => c.getBoundingClientRect().width >= 16 && c.getContext('2d').getImageData(0, 0, 12, 12).data.some(v => v)), dormant: [...document.querySelectorAll(`#ups${s} li.dormant`)].map(li => li.dataset.id).join(), want: [...__strgl.sim.sides[s].tech].filter(id => !__strgl.sim.active(s, id)).join() })));
      assert.equal(U[0].ids, 't1,m1,m4,m2,a1'); assert.ok(U[1].ids.includes('l1'),'opponent learned icon must be visible'); for (const u of U) { assert.equal(u.ids, u.tech, 'icons must be exactly the learned upgrades'); assert.ok(u.named && u.drawn, 'upgrade icon missing or unnamed'); assert.equal(u.dormant, u.want, 'an upgrade whose building is not standing shows dormant'); }
      await shot('5-upgrades');
      await page.evaluate(async () => { const { TECH_IDS, UPGRADE_IDS } = await import('./src/data.js'); for (const S of __strgl.sim.sides) { for (const id of TECH_IDS) S.tech.add(id); for (const id of UPGRADE_IDS) S.ups[id] = 2; } }); // all research plus the compact local-improvement total
      await page.waitForFunction(() => [0,1].every(s=>document.querySelectorAll('#ups'+s+' li').length===__strgl.sim.sides[s].tech.size+1));
      assert.ok(await page.evaluate(()=>[0,1].every(s=>+document.querySelector('#ups'+s+' .local-count').textContent===Object.values(__strgl.sim.sides[s].ups).reduce((n,v)=>n+v,0))), 'local levels roll up in one tile per faction');
      const L = await page.evaluate(() => {
        const r=el=>{const b=el.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom];},clock=r(document.querySelector('#clock'));
        const groups=[...document.querySelectorAll('.keep')];
        return {clock,vw:innerWidth,vh:innerHeight,sides:groups.map(k=>{
          const ups=k.querySelector('.ups'),style=getComputedStyle(ups),u=r(ups),tile=parseFloat(style.getPropertyValue('--tile')),gap=parseFloat(style.getPropertyValue('--tg')),pad=parseFloat(style.getPropertyValue('--tp'));
          const cols=Math.max(1,Math.floor((u[2]-u[0]-2*pad+gap+.01)/(tile+gap))),rows=Math.ceil(ups.children.length/cols);
          return {u,orb:r(k.querySelector('.orb')),power:r(k.querySelector('.power-row')),resources:r(k.querySelector('.hud-resources')),hero:r(k.querySelector('.hero-roster')),packed:k.classList.contains('hud-stacked'),budget:2*pad+rows*(tile+gap)-gap,
            tiles:[...ups.children].map(li=>{const t=r(li),canvas=li.querySelector('canvas');return {t,hit:document.elementFromPoint((t[0]+t[2])/2,(t[1]+t[3])/2)?.id,drawn:canvas&&canvas.getBoundingClientRect().width>=12&&canvas.getContext('2d').getImageData(0,0,12,12).data.some(Boolean)};})};
        })};
      });
      const overlap=(a,b)=>a[0]<b[2]-.5&&a[2]>b[0]+.5&&a[1]<b[3]-.5&&a[3]>b[1]+.5;
      for(const [s,side] of L.sides.entries()){
        const {u,orb,power,resources,hero,tiles}=side;
        const correctHalf=s?u[0]>=L.clock[2]-1&&u[2]<=orb[2]+.5:u[0]>=orb[0]-.5&&u[2]<=L.clock[0]+1;
        assert.ok(correctHalf,'upgrades remain entirely on their side of the clock: '+JSON.stringify(L));
        assert.ok(Math.abs(power[1]-orb[3])<1&&Math.abs(s?power[2]-orb[2]:power[0]-orb[0])<1,'power controls are fixed directly beneath their statue');
        if(side.packed){
          assert.ok(touch&&L.vw<=760,'only narrow touch layouts pack research beneath the powers');
          assert.ok(Math.abs(u[1]-power[3])<1&&Math.abs(s?u[2]-orb[2]:u[0]-orb[0])<1&&Math.abs(u[3]-u[1]-side.budget)<1,'packed research starts immediately below the powers and uses exactly its necessary rows');
        }else assert.ok(s?u[2]<=orb[0]+.5:u[0]>=orb[2]-.5,'desktop upgrades still sit between the orb and clock');
        assert.ok(![orb,power,hero,resources,L.clock,L.sides[1-s].power,L.sides[1-s].u].some(b=>overlap(u,b)),'research never covers another HUD area');
        const limit=L.vh*(side.packed?(L.vw<=350?.28:.20):touch?.16:.14);
        assert.ok(tiles.every(({t,hit,drawn})=>t[0]>=u[0]-.5&&t[2]<=u[2]+.5&&t[1]>=u[1]-.5&&t[3]<=u[3]+.5&&t[0]>=0&&t[2]<=L.vw&&t[3]<limit&&(s?t[0]>=L.clock[2]-1:t[2]<=L.clock[0]+1)&&drawn&&hit==='view'),'every upgrade stays drawn, contained, and passes through to the battlefield');
      }
      await shot('6-all-upgrades');
      await page.evaluate(()=>{for(const S of __strgl.sim.sides) S.ups={};});
      await openKeep(0); assert.equal(await page.evaluate(() => __strgl.panel), 0, 'the keep is still tappable under a full HUD'); await escBack(); await sleep(200);
    });

    await step('enemy research is read-only', async () => {
      await page.evaluate(() => { for (const S of __strgl.sim.sides) { S.tech.delete('c1'); S.tech.delete('c2'); S.gold = 900; S.wood = 900; S.gems = 20; S.grain = 90; S.stone = 24; } }); // fixture: both could afford the last nodes
      await openKeep(1); const a = await state();
      const R = await page.evaluate(() => ({ mode: document.querySelector('#guide').dataset.mode, res: [...document.querySelectorAll('#gd-res b')].map(b => b.textContent).join(' '), title: document.querySelector('#gd-page h2').textContent }));
      assert.equal(R.mode, 'readonly'); assert.equal(R.res, '90 900 900 20 24', 'the Guide shows the chosen faction\'s food, gold, wood, gems and stone'); assert.match(R.title, /Evil: Research/);
      await press(node('c1')); await sleep(350); await press(node('c1')); await sleep(350); await press(node('c1')); await page.keyboard.press('1'); await page.keyboard.press('1');
      const b = await state(); assert.equal(b.sel, 'c1'); same(a, b, 'nothing may be bought from the Guide, for either side'); assert.match(b.status, /^Enemy town · battle paused · read only$/);
      await shot('7-enemy-readonly'); await closeOverview(page, press); await sleep(200);
    });

    await step('spectator research is read-only', async () => {
      await press('#menu'); await press('#watch'); await page.waitForFunction(() => __strgl.sim.time > 0.3); await pause();
      await page.evaluate(() => { for (const S of __strgl.sim.sides) { S.gold = 900; S.wood = 900; S.gems = 20; S.grain = 90; S.stone = 24; } });
      for (const s of [0, 1]) {
        await openKeep(s); const a = await state(); await press(node('t1')); await sleep(350); await press(node('t1')); await page.keyboard.press('e'); await page.keyboard.press('e');
        const b = await state(); assert.equal(b.sel, 't1'); same(a, b, 'spectators buy nothing'); assert.match(b.status, /^Spectating/); await closeOverview(page, press); await sleep(200);
      }
    });

    assert.deepEqual(errors, []);
    assert.ok(done.length, 'no scenarios executed');
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}): ${done.length} scenarios`); for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; await shot('FAIL').catch(() => {}); console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(' | ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

try {
  browser = await launchFixtureBrowser(chromium);
  console.log("browser-build "+browser.version());
  for (const [name, opts] of selectDevices().map(name => [name, devices[name]])) await suite(name, opts);
} finally { await browser?.close(); server.close(); }
process.exit(bad ? 1 : 0);
