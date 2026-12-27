// Short real-browser check of the wildlife: a fixed-seed match stepped by hand and rendered by the real view, once at
// desktop and once at phone size. Needs Playwright on NODE_PATH. node tools/browser-wildlife.mjs [port]   STRGL_SHOTS=dir saves screenshots.
import { launchFixtureBrowser, startServer, devices, selectDevices, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(process.argv[2] ?? '0');
const url = `http://127.0.0.1:${server.address().port}/?seed=5`;
const shots = process.env.STRGL_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
let bad = 0, browser;

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], done = [], { width: VW, height: VH } = opts.viewport;
  try {
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    const frames = n => page.evaluate(n => new Promise(r => { const f = () => n-- > 0 ? requestAnimationFrame(f) : r(); f(); }), n);
    const shot = async n => { await frames(3); if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); };
    const step = async (label, f) => { try { await f(); done.push(label); } catch (e) { e.message = `[${label}] ${e.message}`; throw e; } };
    // Advance the real match in whole ticks until `until` holds (an expression over g = sim, w = sim.wild), at most `secs`.
    const advance = (secs, until = 'false') => page.evaluate(([secs, until]) => { const g = __strgl.sim, f = new Function('g', 'w', 'return ' + until); for (let i = 0; i < secs * 20; i++) { if (f(g, g.wild)) return true; g.step(); g.events.length = 0; } return !!f(g, g.wild); }, [secs, until]);
    const look = async (x, y, zoom) => { await page.evaluate(([x, y, zoom]) => { const v = __strgl.view; v.auto = false; v.setZoom(zoom); v.aim(x, y, true); }, [x, y, zoom * (touch ? 1.75 : 1)]); await frames(3); };
    const onScreen = async (x, h, y, what) => { const [sx, sy] = await page.evaluate(([x, h, y]) => __strgl.view.screen(x, h, y), [x, h, y]); assert.ok(sx > 8 && sx < VW - 8 && sy > 50 && sy < VH - 30, `${what} is off screen at ${sx | 0},${sy | 0}`); };
    await page.goto(url); await page.waitForFunction(() => globalThis.__strgl?.sim&&!__strgl.loading);
    await pressControl(page,'#setup-open',touch); await pressControl(page,'#sides [data-side="0"]',touch); await page.waitForFunction(() => __strgl.sim.time > 0.2);
    const press = selector => pressControl(page,selector,touch);
    await press('#menu'); await press('[data-speed="0"]'); await press('#resume');
    assert.equal(await page.evaluate(() => __strgl.speed), 0);
    await page.evaluate(() => { __strgl.sim.waveAt = __strgl.sim.time + 900; });
    // This fixture exercises the hunt itself, with a completed lodge; economy-fixture verifies the real paid construction path.
    await page.evaluate(() => { const g = __strgl.sim; g.sides[0].tech.add('l1'); if (!g.hasLodge(0)) g.place(0, 'lodge', 0, true); });
    assert.equal(await page.evaluate(() => __strgl.sim.hasLodge(0)), true);
    const Z = 9;

    await step('a villager hunts, butchers, carries the meat home and cooks it on a spit', async () => {
      const man = `g.units.find(u=>u.s===0&&u.state==='hunt')`, at = async (zoom = Z) => { const d = await page.evaluate(m => { const g = __strgl.sim, u = new Function('g', 'return ' + m)(g); return [u.x, u.y]; }, man); await look(d[0], d[1], zoom); await onScreen(d[0], 0.6, d[1], 'the hunter'); };
      assert.ok(await advance(150, `(${man}||{}).hunt?.phase==='stalk'&&${man}.hunt.aim>.3`), 'no hunter ever drew a bow'); await at(); await shot('hunter-aiming');
      assert.ok(await advance(5, `w.arrows.some(a=>a.s===0&&a.age>a.life*.4)`), 'no arrow was loosed'); await shot('hunter-arrow');
      assert.ok(await advance(150, `(${man}||{}).hunt?.phase==='fetch'&&${man}.hunt.work>1.2`), 'nothing was butchered'); await at(); await shot('hunter-butchering');
      assert.ok(await advance(20, `g.units.some(u=>u.s===0&&u.meat>0&&u.moving>0)`), 'no meat was carried');
      const c = await page.evaluate(() => { const u = __strgl.sim.units.find(u => u.s === 0 && u.meat > 0); return [u.x, u.y]; }); await look(c[0], c[1], Z); await shot('hunter-carrying');
      const food = await page.evaluate(() => [__strgl.sim.sides[0].grain, __strgl.sim.wild.ledger[0].cooked]);
      // The arena's separate feast hearth may already be alight, waiting for
      // hunters. Track the actual town spit that satisfies the cooking predicate.
      assert.ok(await advance(60, `w.spits.some(p=>p.s===0&&!p.island&&p.lit&&p.heat>.9&&p.raw>3)`), 'nothing was put on the town spit');
      const sp = await page.evaluate(() => {
        const w=__strgl.sim.wild,p=w.spits.find(p=>p.s===0&&!p.island&&p.lit&&p.heat>.9&&p.raw>3);
        return {id:p.id,x:p.x,y:p.y,turn:p.turn,raw:p.raw,cooked:p.cooked,wood:w.ledger[0].wood};
      });
      await look(sp.x, sp.y - 0.5, Z - 3); await onScreen(sp.x, 0.5, sp.y, 'the town spit'); await frames(40); await shot('spit-cooking');
      await advance(1.5); await frames(20); await shot('spit-turning');
      const after = await page.evaluate(async id => {
        const g=__strgl.sim,p=g.wild.spits.find(p=>p.id===id&&p.s===0&&!p.island),{SPIT}=await import('./src/wildlife.js');
        return p&&{id:p.id,lit:p.lit,heat:p.heat,raw:p.raw,turn:p.turn,cooked:p.cooked,ledger:g.wild.ledger[0],rate:SPIT.rate,fuel:SPIT.fuel};
      }, sp.id);
      assert.ok(after&&after.id===sp.id&&after.lit&&after.heat>.9&&after.ledger.cooked>food[1]&&after.turn>sp.turn,'the town spit is not cooking: '+JSON.stringify(after));
      assert.ok(Math.abs(after.cooked-sp.cooked-after.rate*1.5)<1e-8&&Math.abs(sp.raw-after.raw-(after.cooked-sp.cooked))<1e-8,'the very same spit cooked the delivered meat');
      assert.ok(after.ledger.wood>=8&&Math.abs(after.ledger.wood-sp.wood-after.fuel*1.5)<1e-8,'paid fuel kept the town fire turning');
      await look(sp.x + 3, sp.y + 2, 16); await shot('town-with-spit');
    });
    await step('deer graze at the forest edge and run for the trees', async () => {
      assert.ok(await advance(120, `w.prey.some(a=>a.kind==='deer'&&a.bank===0&&!a.hidden&&a.state==='graze'&&a.wait>2)`), 'no deer ever grazed in the open');
      const d = await page.evaluate(() => { const a = __strgl.sim.wild.prey.find(a => a.kind === 'deer' && a.bank === 0 && !a.hidden && a.state === 'graze' && a.wait > 2); return [a.id, a.x, a.y]; });
      await look(d[1], d[2], Z); await onScreen(d[1], 0.5, d[2], 'the deer'); await shot('deer-grazing');
      // A peasant is stood beside it (fixture); the wildlife does the rest.
      await page.evaluate(([id]) => { const g = __strgl.sim, a = g.wild.prey.find(a => a.id === id), u = g.units.find(u => u.s === 0 && u.type === 'worker'); u.x = a.x - 1.6; u.y = a.y + 1.2; u.px = u.x; u.py = u.y; }, d);
      assert.ok(await advance(2, `w.prey.find(a=>a.id===${d[0]}).state==='flee'&&w.prey.find(a=>a.id===${d[0]}).moving===2`), 'the deer did not run'); await shot('deer-fleeing');
      assert.ok(await advance(8, `w.prey.find(a=>a.id===${d[0]}).state==='hide'`), 'the deer never reached cover');
      assert.ok(await page.evaluate(id => __strgl.sim.wild.prey.find(a => a.id === id).hidden, d[0]), 'it is hiding in the open'); await shot('deer-hidden');
    });
    await step('rabbits come out of the wood', async () => {
      assert.ok(await advance(120, `w.prey.some(a=>a.kind==='rabbit'&&a.bank===0&&!a.hidden&&a.state!=='flee')`), 'no rabbit in the open');
      const d = await page.evaluate(() => { const a = __strgl.sim.wild.prey.find(a => a.kind === 'rabbit' && a.bank === 0 && !a.hidden && a.state !== 'flee'); return [a.x, a.y]; });
      await look(d[0], d[1], Z - 1); await onScreen(d[0], 0.2, d[1], 'the rabbit'); await shot('rabbits');
    });
    await step('Good salmon and Evil catfish surface next to their own banks and leave attached wakes, never leap', async () => {
      for(const species of ['salmon','catfish']){
        const d=await page.evaluate(async species=>{
          const {H,riverX,bankHalf,isleHalf,alpineWaterLevel}=await import('./src/map.js');
          const {sim:g,view:v}=__strgl,w=g.wild,side=species==='salmon'?-1:1;
          for(let tick=0;tick<90*20;tick++){
            for(const f of w.fish){
              if(f.jump||f.alt>1e-8||f.surface<0||f.surface>1)throw Error('fish jumps or invalid surface intensity');
              if(f.species!==(f.channel<0?'salmon':'catfish'))throw Error('fish species swapped river banks');
              if(!f.hook&&Math.sign(f.x-riverX(f.y))!==f.channel)throw Error('fish crossed its own channel');
            }
            const f=w.fish.find(f=>f.species===species&&!f.hook&&f.surface>.85&&f.y>18&&f.y<H-13&&w.wet(f.x,f.y)
              &&Math.sign(f.x-riverX(f.y))===side&&bankHalf(f.y)-Math.abs(f.off)<3
              &&Math.abs(f.off)>=isleHalf(f.y)
              &&w.ripples.some(r=>r.age<r.life&&Math.hypot(r.x-f.x,r.y-f.y)<1.8));
            if(f)return {id:f.id,x:f.x,y:f.y,water:-.3+alpineWaterLevel(f.y)+(v.water?.position.y||0)};
            g.step();g.events.length=0;
          }
          return null;
        },species);
        assert.ok(d,species+' never surfaced with its own nearby wake');
        await look(d.x,d.y,Z-1);await onScreen(d.x,d.water,d.y,'the '+species);
        await shot(species+'-surface');
        assert.ok(await advance(3,`w.fish.some(f=>f.id===${d.id}&&f.surface===0&&f.alt<0&&!f.jump)`),species+' did not dive naturally');
        await shot(species+'-submerged');
      }
    });
    await step('birds perch, forage and fly', async () => {
      assert.ok(await advance(90, `w.birds.some(b=>b.bank===0&&b.state==='fly'&&b.flight.k>.35&&b.flight.k<.6)`), 'no bird flew');
      let d = await page.evaluate(() => { const b = __strgl.sim.wild.birds.find(b => b.bank === 0 && b.state === 'fly'); return [b.x, b.y, b.alt]; });
      await look(d[0], d[1], Z - 1); await onScreen(d[0], d[2], d[1], 'the bird'); await shot('bird-flying');
      assert.ok(await advance(90, `w.birds.some(b=>b.bank===0&&b.state==='forage'&&b.alt===0&&b.wait>2)`), 'no bird foraged');
      d = await page.evaluate(() => { const b = __strgl.sim.wild.birds.find(b => b.bank === 0 && b.state === 'forage' && b.alt === 0); return [b.x, b.y]; });
      await look(d[0], d[1], Z - 2); await onScreen(d[0], 0.1, d[1], 'the bird'); await shot('bird-foraging');
      d = await page.evaluate(() => { const b = __strgl.sim.wild.birds.find(b => b.bank === 1 && b.state === 'perch'), t = __strgl.view.tops.get(b.perch); return t && [t[0], t[1], t[2]]; });
      assert.ok(d, 'a perched bird has no drawn tree under it'); await look(d[0], d[2], Z - 2); await onScreen(d[0], d[1], d[2], 'the perch'); await shot('bird-perched-evil');
    });
    await step('the whole battlefield, as the player sees it', async () => { const [mw, mh] = await page.evaluate(async () => { const m = await import('./src/map.js'); return [m.W, m.H]; }); await look(mw / 2, mh / 2, 1e3); await shot('overview'); });
    assert.deepEqual(errors, [], 'the page reported errors');
    console.log(`ok   ${name}: ${done.length} scenarios`); for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; console.log(`FAIL ${name}\n     ${e.message}${errors.length ? '\n     page: ' + errors.join(' | ') : ''}`); }
  await ctx.close();
}
try { browser = await launchFixtureBrowser(chromium); console.log("browser-build "+browser.version()); for (const [n, o] of selectDevices().map(name => [name, devices[name]])) await suite(n, o); }
finally { await browser?.close(); server.close(); }
process.exit(bad ? 1 : 0);
