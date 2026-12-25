// Rule checks that need no browser: node tools/test.mjs
import assert from 'node:assert/strict';
import { Sim } from '../src/sim.js';
import { TECH, TECH_IDS } from '../src/data.js';
import { W, H, idx, PLOTS } from '../src/map.js';

const run = (g, secs) => { for (let i = 0; i < secs * 20 && g.winner < 0; i++) { g.step(); g.events.length = 0; } return g; };
const tests = {
  'same seed gives the same match'() { const f = () => { const g = run(new Sim({ seed: 7 }), 200); return JSON.stringify([g.units.map(u => [u.x, u.y, u.hp]), g.sides.map(s => s.gold)]); }; assert.equal(f(), f()); },
  'maps are symmetrical and every plot is reachable'() {
    for (let seed = 1; seed <= 150; seed++) {
      const g = new Sim({ seed }), c = g.map.cells;
      for (let i = 0; i < c.length; i++) assert.equal(c[i], c[W * H - 1 - i]);
      const f = g.fieldTo(g.sides[0].keep);
      assert.ok(f[idx(52, 18)] < 1e9, 'enemy keep reachable');
      for (const s of [0, 1]) for (const t in PLOTS) PLOTS[t].forEach((_, i) => { const [x, y] = g.plot(s, t, i); assert.ok(f[idx(x, y)] < 1e9 || g.block[idx(x, y)], `${t} ${i} seed ${seed}`); });
    }
  },
  'upgrades enforce cost and order'() {
    const g = new Sim({ seed: 1, human: 0 }); assert.equal(g.buyTech(0, 'a2'), false); assert.equal(g.buyTech(0, 'a1'), true); assert.equal(g.sides[0].insight, 0); assert.equal(g.buyTech(0, 'h1'), false);
    g.sides[0].insight = 99; assert.equal(g.buyTech(0, 'c1'), false); for (const id of TECH_IDS) assert.equal(g.buyTech(0, id), id !== 'a1', id); assert.equal(g.buyTech(0, 'c1'), false);
  },
  'a player who picks nothing gets no upgrades'() { const g = run(new Sim({ seed: 3, human: 0 }), 150); assert.equal(g.sides[0].tech.size, 0); assert.ok(g.sides[1].tech.size > 2); },
  'towns grow, unlock units and stay valid'() {
    const seen = [new Set(), new Set()];
    for (let seed = 1; seed <= 4; seed++) {
      const g = new Sim({ seed }); for (const S of g.sides) S.insight = 40;
      for (let i = 0; i < 400 * 20 && g.winner < 0; i++) {
        g.step(); g.events.length = 0;
        if (i % 40) continue;
        for (const u of g.units) { seen[u.s].add(u.type); assert.ok(Number.isFinite(u.x + u.y + u.hp) && u.x > 0 && u.x < W && u.y > 0 && u.y < H && u.hp <= u.max + 1e-6); }
        for (const S of g.sides) assert.ok(S.gold >= -1e-6 && S.wood >= -1e-6);
      }
    }
    for (const s of seen) for (const t of ['worker', 'melee', 'ranged', 'caster', 'heavy', 'champion']) assert.ok(s.has(t), t);
  },
  'matches end'() { for (const seed of [11, 12, 13]) assert.ok(run(new Sim({ seed }), 1800).winner >= 0); },
  'text is complete'() { for (const id in TECH) assert.ok(TECH[id].name.length === 2 && TECH[id].text.length === 2); },
};
let bad = 0;
for (const [n, f] of Object.entries(tests)) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message); } }
process.exit(bad ? 1 : 0);
