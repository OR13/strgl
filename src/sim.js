// Headless simulation: no rendering, no DOM. Runs in the browser and in Node.
import { RULES as R, UNITS, BUILDINGS, TECH, TECH_IDS, GOOD, EVIL } from './data.js';
import { W, H, OPEN, TREE, idx, inside, rng, makeMap, LANES, PLOTS, MINE } from './map.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SOLDIERS = ['melee', 'ranged', 'caster', 'heavy', 'champion'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Sim {
  // rates: insight multiplier per side. human: side index the player picks for, or -1.
  constructor({ seed = 1, human = -1, rates = [1, 1] } = {}) {
    this.rand = rng(seed); this.human = human; this.map = makeMap(seed);
    this.time = 0; this.winner = -1; this.nextId = 1; this.version = 0;
    this.units = []; this.buildings = []; this.shots = []; this.fires = []; this.events = [];
    this.block = new Int32Array(W * H);             // building id per cell
    this.wood = new Map();                          // lumber left per tree cell
    this.fields = new Map(); this.waveAt = R.waveFirst; this.waveNo = 0;
    this.map.cells.forEach((c, i) => { if (c === TREE) this.wood.set(i, 70); });
    this.sides = [0, 1].map(s => ({
      s, gold: R.startGold, wood: R.startWood, insight: 1, rate: rates[s], tech: new Set(), goal: null,
      food: 0, cap: 0, kills: 0, lost: 0, razed: 0, spellAt: 0, think: 0.3 * s, picks: 0,
      mine: s ? { id: -2, x: W - MINE[0] - 2, y: H - MINE[1] - 2, w: 2, h: 2 } : { id: -1, x: MINE[0], y: MINE[1], w: 2, h: 2 },
      plan: this.makePlan(),
    }));
    for (const S of this.sides) for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) this.block[idx(S.mine.x + x, S.mine.y + y)] = S.mine.id;
    for (const S of this.sides) {
      S.keep = this.place(S.s, 'keep', 0, true);
      this.place(S.s, 'farm', 0, true);
      for (let i = 0; i < 5; i++) this.spawn(S.s, 'worker', S.keep);
      for (let i = 0; i < 2; i++) this.spawn(S.s, 'melee', S.keep);
    }
  }

  emit(type, data) { if (this.events.length < 400) this.events.push({ type, ...data }); }
  has(s, t) { return this.sides[s].tech.has(t); }

  // ---------- stats ----------
  // Good's front line is a little sturdier; Evil's magic hits harder.
  maxHp(s, type) { return UNITS[type].hp * (s === GOOD && (type === 'melee' || type === 'heavy') ? 1.1 : 1) * (type !== 'worker' && this.has(s, 'a2') ? 1.35 : 1); }
  buildingHp(s, type) { return BUILDINGS[type].hp * (this.has(s, 't3') ? 1.5 : 1); }
  dmg(u) {
    let d = UNITS[u.type].dmg;
    if (this.has(u.s, 'a1') && (u.type === 'melee' || u.type === 'heavy')) d *= 1.4;
    if (this.has(u.s, 'h1') && u.type === 'ranged') d *= 1.3;
    return d;
  }
  range(u) { return UNITS[u.type].range + (u.type === 'ranged' && this.has(u.s, 'h1') ? 1 : 0); }
  cooldown(u) { return UNITS[u.type].cd * (u.type !== 'worker' && this.has(u.s, 'h2') ? 1 / 1.2 : 1); }

  // ---------- tech ----------
  techState(s, id) {
    const S = this.sides[s], t = TECH[id];
    if (S.tech.has(id)) return 'owned';
    const ok = !t.req || (t.any ? t.req.some(r => S.tech.has(r)) : t.req.every(r => S.tech.has(r)));
    return !ok ? 'locked' : S.insight >= t.cost ? 'ready' : 'saving';
  }
  buyTech(s, id) {
    if (this.winner >= 0 || !TECH[id] || this.techState(s, id) !== 'ready') return false;
    const S = this.sides[s], old = {};
    for (const t of SOLDIERS) old[t] = this.maxHp(s, t);
    S.insight -= TECH[id].cost; S.tech.add(id); S.picks++;
    if (id === 'a2') for (const u of this.units) if (u.s === s && old[u.type]) { const m = this.maxHp(s, u.type); u.hp *= m / old[u.type]; u.max = m; }
    if (id === 't3') for (const b of this.buildings) if (b.s === s) { b.hp *= 1.5; b.max *= 1.5; }
    if (id === 'c2') S.spellAt = this.time + 5;
    this.emit('tech', { s, id });
    return true;
  }
  // The AI walks a shuffled plan: columns in random order, capstones when possible.
  makePlan() {
    const cols = ['a', 'h', 't', 'm'].map(c => [c, this.rand() * (c === 't' ? 0.8 : 1)]).sort((p, q) => q[1] - p[1]).map(p => p[0]);
    const [a, b, c, d] = cols, plan = [a + 1, b + 1, a + 2, a + 3, b + 2, c + 1, b + 3];
    plan.push(...(this.rand() < 0.5 ? ['c1', 'c2'] : ['c2', 'c1']), d + 1, c + 2, d + 2, c + 3, d + 3);
    return plan;
  }
  aiTech(s) {
    for (const id of this.sides[s].plan) {
      const st = this.techState(s, id);
      if (st === 'ready') { this.buyTech(s, id); return; }
      if (st === 'saving') return;
    }
  }

  // ---------- geometry & navigation ----------
  rect(e) { return e.w ? e : null; }
  dist(u, t) { // from unit centre to target edge
    if (t.w) { const dx = Math.max(t.x - u.x, 0, u.x - t.x - t.w), dy = Math.max(t.y - u.y, 0, u.y - t.y - t.h); return Math.hypot(dx, dy) - u.r; }
    return Math.hypot(t.x - u.x, t.y - u.y) - u.r - t.r;
  }
  cx(t) { return t.w ? t.x + t.w / 2 : t.x; }
  cy(t) { return t.h ? t.y + t.h / 2 : t.y; }
  open(x, y) { if (!inside(x, y)) return false; const i = idx(x, y); return this.map.cells[i] === OPEN && !this.block[i]; }
  changed() { this.version++; this.fields.clear(); }

  // Distance field outward from a set of cells; shared by everyone heading there.
  field(key, seeds) {
    let f = this.fields.get(key);
    if (f) return f;
    if (this.fields.size > 160) this.fields.clear();
    f = new Int32Array(W * H).fill(1e9);
    const buckets = [[]];
    for (const i of seeds) { f[i] = 0; buckets[0].push(i); }
    for (let d = 0; d < buckets.length; d++) {
      const b = buckets[d]; if (!b) continue;
      for (const i of b) {
        if (f[i] !== d) continue;
        const x = i % W, y = (i / W) | 0;
        for (let k = 0; k < 8; k++) {
          const [dx, dy] = DIRS[k], nx = x + dx, ny = y + dy;
          if (!this.open(nx, ny) || (k > 3 && !(this.open(x + dx, y) && this.open(x, y + dy)))) continue;
          const nd = d + (k > 3 ? 14 : 10), j = idx(nx, ny);
          if (nd < f[j]) { f[j] = nd; (buckets[nd] ||= []).push(j); }
        }
      }
    }
    this.fields.set(key, f);
    return f;
  }
  fieldTo(t) {
    if (t.w) {
      const seeds = [];
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) seeds.push(idx(t.x + x, t.y + y));
      return this.field('b' + t.id, seeds);
    }
    const i = idx(clamp(t.x | 0, 0, W - 1), clamp(t.y | 0, 0, H - 1));
    return this.field(i, [i]);
  }
  clearLine(u, x, y) {
    const n = Math.ceil(Math.hypot(x - u.x, y - u.y) * 2.5);
    for (let i = 1; i <= n; i++) if (!this.open((u.x + (x - u.x) * i / n) | 0, (u.y + (y - u.y) * i / n) | 0)) return false;
    return true;
  }
  steer(u, x, y, dt) {
    const dx = x - u.x, dy = y - u.y, d = Math.hypot(dx, dy);
    if (d < 0.02) return;
    const v = Math.min(d, UNITS[u.type].speed * dt);
    this.shift(u, dx / d * v, dy / d * v);
    u.dir = Math.atan2(dx, dy); u.moving = 2;
  }
  shift(u, dx, dy) {
    const stuck = !this.open(u.x | 0, u.y | 0);
    if (stuck || this.open((u.x + dx) | 0, u.y | 0)) u.x = clamp(u.x + dx, 0.3, W - 0.3);
    if (stuck || this.open(u.x | 0, (u.y + dy) | 0)) u.y = clamp(u.y + dy, 0.3, H - 0.3);
  }
  walk(u, f, dt) {
    const x = u.x | 0, y = u.y | 0, here = f[idx(x, y)];
    let best = here, bx = -1, by = -1;
    for (let k = 0; k < 8; k++) {
      const [dx, dy] = DIRS[k], nx = x + dx, ny = y + dy;
      if (!inside(nx, ny) || (k > 3 && !(this.open(nx, y) && this.open(x, ny)))) continue;
      const v = f[idx(nx, ny)];
      if (v < best) { best = v; bx = nx; by = ny; }
    }
    if (bx < 0) return;
    const j = best > 0 ? u.jit : 0;
    this.steer(u, bx + 0.5 + j, by + 0.5 + (best > 0 ? u.jit2 : 0), dt);
  }
  approach(u, t, dt) {
    const x = this.cx(t), y = this.cy(t);
    if (!t.w && Math.hypot(x - u.x, y - u.y) < 7 && this.clearLine(u, x, y)) this.steer(u, x, y, dt);
    else this.walk(u, this.fieldTo(t), dt);
  }

  // ---------- creation ----------
  spawn(s, type, from) {
    const m = this.maxHp(s, type), a = this.rand() * 6.28;
    let x = this.cx(from), y = this.cy(from);
    if (from.w) for (let i = 0, d = Math.max(from.w, from.h) / 2 + 0.6; i < 24; i++) {
      const ax = this.cx(from) + Math.cos(a + i) * (d + i * 0.05), ay = this.cy(from) + Math.sin(a + i) * (d + i * 0.05);
      if (this.open(ax | 0, ay | 0)) { x = ax; y = ay; break; }
    }
    const u = { id: this.nextId++, s, type, x, y, px: x, py: y, r: UNITS[type].r, hp: m, max: m, cd: this.rand(), dir: s ? -1.57 : 1.57,
      jit: (this.rand() - 0.5) * 0.5, jit2: (this.rand() - 0.5) * 0.5, look: this.rand() * 0.3, target: null, moving: 0, swing: 0, flash: 0,
      state: type === 'worker' ? 'idle' : 'guard', lane: 1, step: 0, carry: 0, kind: null, timer: 0, born: this.time };
    this.units.push(u);
    return u;
  }
  plot(s, type, i) {
    const p = PLOTS[type][i], d = BUILDINGS[type];
    return s ? [W - p[0] - d.w, H - p[1] - d.h] : p;
  }
  place(s, type, slot, done = false) {
    const [x, y] = this.plot(s, type, slot), d = BUILDINGS[type], max = this.buildingHp(s, type);
    const b = { id: this.nextId++, s, type, slot, x, y, w: d.w, h: d.h, hp: done ? max : max * 0.1, max, done, progress: done ? 1 : 0, train: null, timer: 0, cd: 0, flash: 0, alarm: -99 };
    for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) this.block[idx(x + i, y + j)] = b.id;
    this.buildings.push(b); this.changed();
    return b;
  }

  // ---------- main loop ----------
  step(dt = R.tick) {
    if (this.winner >= 0) { this.time += dt; for (const u of this.units) { u.px = u.x; u.py = u.y; u.moving = 0; u.flash = 0; } for (const b of this.buildings) b.flash = 0; this.stepShots(dt); this.stepFires(dt); return; }
    this.time += dt;
    for (const S of this.sides) {
      S.insight += dt / R.insightEvery * S.rate;
      if ((S.think -= dt) <= 0) { S.think = 0.6; this.runTown(S); if (S.s !== this.human) this.aiTech(S.s); }
      if (S.tech.has('c2') && this.time >= S.spellAt) { S.spellAt = this.time + 20; this.capstoneSpell(S.s); }
    }
    if (this.time >= this.waveAt) this.launchWave();
    // Alternate update order so neither side always strikes first.
    const n = this.units.length, flip = (this.time / R.tick | 0) & 1;
    for (let k = 0; k < n; k++) { const u = this.units[flip ? n - 1 - k : k]; u.px = u.x; u.py = u.y; if (u.hp > 0) this.stepUnit(u, dt); }
    this.separate();
    for (const b of this.buildings) if (b.hp > 0) this.stepBuilding(b, dt);
    this.stepShots(dt); this.stepFires(dt);
    this.reap();
  }

  launchWave() {
    this.waveAt += R.waveEvery; this.waveNo++;
    for (const S of this.sides) {
      const army = this.units.filter(u => u.s === S.s && u.state === 'guard');
      if (!army.length) continue;
      const lane = (this.rand() * 3) | 0;
      for (const u of army) { u.state = 'march'; u.lane = lane; u.step = 0; }
      this.emit('wave', { s: S.s, lane, n: army.length });
    }
  }

  // ---------- the town AI ----------
  runTown(S) {
    const s = S.s, mine = this.units.filter(u => u.s === s), blds = this.buildings.filter(b => b.s === s);
    const workers = mine.filter(u => u.type === 'worker'), count = t => blds.filter(b => b.type === t).length;
    S.food = mine.reduce((a, u) => a + UNITS[u.type].food, 0) + blds.reduce((a, b) => a + (b.train ? UNITS[b.train].food : 0), 0);
    S.cap = blds.reduce((a, b) => a + (b.done ? BUILDINGS[b.type].food : 0), 0);
    const siteOpen = blds.some(b => !b.done);
    S.wants = null;

    // 1. What to build next.
    const want = [];
    if (!count('barracks')) want.push('barracks');
    if (S.tech.has('m1') && !count('temple')) want.push('temple');
    if (S.tech.has('a3') && !count('stable')) want.push('stable');
    if (S.cap - S.food < 4 && count('farm') < PLOTS.farm.length) want.push('farm');
    if (count('tower') < (S.tech.has('t2') ? 6 : 2) && this.time > 40) want.push('tower');
    if (count('barracks') === 1 && this.time > 110) want.push('barracks');
    if (want.length && workers.length && blds.filter(b => !b.done).length < 2) {
      const type = want[0], c = BUILDINGS[type];
      if (S.gold >= c.gold && S.wood >= c.wood) {
        const slot = PLOTS[type].findIndex((_, i) => !blds.some(b => b.type === type && b.slot === i));
        if (slot >= 0) { S.gold -= c.gold; S.wood -= c.wood; this.place(s, type, slot); }
      } else S.wants = c; // save up
    }

    // 2. Give idle hands something to do.
    for (const b of blds) if (!b.done && !workers.some(w => w.state === 'build' && w.site === b)) {
      const w = workers.filter(w => w.state !== 'build').sort((p, q) => this.dist(p, b) - this.dist(q, b))[0];
      if (w) { w.state = 'build'; w.site = b; }
    }
    let gold = workers.filter(w => w.kind === 'gold').length, lumber = workers.filter(w => w.kind === 'wood').length;
    for (const w of workers) if (w.state === 'idle') {
      if (gold <= lumber * 1.8) { w.kind = 'gold'; gold++; } else { w.kind = 'wood'; lumber++; }
      w.state = 'gather';
    }

    // 3. Train.
    const spare = c => S.gold - (S.wants ? S.wants.gold * 0.6 : 0) >= c.gold && S.wood - (S.wants ? S.wants.wood * 0.6 : 0) >= c.wood;
    const start = (b, type) => {
      const u = UNITS[type], k = type !== 'worker' && S.tech.has('h3') ? 0.85 : 1, c = { gold: u.gold * k, wood: u.wood * k };
      if (S.food + u.food > S.cap || !spare(c)) return;
      S.gold -= c.gold; S.wood -= c.wood; S.food += u.food; b.train = type; b.timer = u.time * (k < 1 ? 0.65 : 1);
    };
    const n = t => mine.filter(u => u.type === t).length;
    for (const b of blds) if (b.done && !b.train) {
      if (b.type === 'keep') {
        if (workers.length < 11) start(b, 'worker');
        else if (S.tech.has('c1') && !n('champion')) start(b, 'champion');
      } else if (b.type === 'barracks') start(b, n('ranged') * 1.4 < n('melee') ? 'ranged' : 'melee');
      else if (b.type === 'temple' && n('caster') < 7) start(b, 'caster');
      else if (b.type === 'stable') start(b, 'heavy');
    }
    S.siteOpen = siteOpen;
  }

  stepBuilding(b, dt) {
    if (b.flash > 0) b.flash -= dt;
    if (!b.done) return;
    if (this.has(b.s, 't3') && b.hp < b.max) b.hp = Math.min(b.max, b.hp + dt * 2.5);
    if (b.train && (b.timer -= dt) <= 0) { this.spawn(b.s, b.train, b); this.emit('spawn', { s: b.s, unit: b.train }); b.train = null; }
    const d = b.type === 'tower' ? BUILDINGS.tower : b.type === 'keep' ? { dmg: 9, cd: 1.2, range: 6 } : null;
    if (d && (b.cd -= dt) <= 0) {
      b.cd = 0.25;
      let best = null, bd = d.range;
      for (const u of this.units) if (u.s !== b.s && u.hp > 0) { const q = Math.hypot(u.x - this.cx(b), u.y - this.cy(b)); if (q < bd) { bd = q; best = u; } }
      if (best) { b.cd = d.cd; this.shoot({ s: b.s, x: this.cx(b), y: this.cy(b), h: b.type === 'keep' ? 3 : 2.6 }, best, d.dmg * (this.has(b.s, 't2') ? 1.4 : 1), 'arrow', 0.3); }
    }
  }

  // ---------- units ----------
  stepUnit(u, dt) {
    if (u.moving > 0) u.moving--;
    if (u.flash > 0) u.flash -= dt;
    if (u.swing > 0) u.swing -= dt;
    u.cd -= dt;
    if (u.type === 'worker') return this.stepWorker(u, dt);
    if (u.type === 'champion' && u.s === GOOD) for (const a of this.units) if (a.s === GOOD && a !== u && a.hp > 0 && Math.hypot(a.x - u.x, a.y - u.y) < 4) a.hp = Math.min(a.max, a.hp + 4 * dt);

    const S = this.sides[u.s], foe = this.sides[1 - u.s];
    if ((u.look -= dt) <= 0) { u.look = 0.3; u.target = this.findTarget(u); }
    if (u.target && u.target.hp <= 0) u.target = this.findTarget(u);

    if (u.type === 'caster' && u.s === GOOD && this.clericHeal(u)) return;

    const t = u.target;
    if (t) {
      if (this.dist(u, t) <= this.range(u)) { if (u.cd <= 0) this.attack(u, t); else u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y); }
      else this.approach(u, t, dt);
      return;
    }
    if (u.state === 'guard') {
      if (u.hp < u.max) u.hp = Math.min(u.max, u.hp + dt * 1.5);
      const g = this.guardSpot(u);
      if (Math.hypot(g.x - u.x, g.y - u.y) > 0.8) this.approach(u, g, dt);
      return;
    }
    // March: lane waypoints, then the enemy keep.
    const L = LANES[u.lane], k = u.step;
    if (k >= L.length) return this.approach(u, foe.keep, dt);
    const p = L[u.s ? L.length - 1 - k : k];
    if (Math.hypot(p[0] - u.x, p[1] - u.y) < 2) { u.step++; return; }
    this.walk(u, this.fieldTo({ x: p[0], y: p[1] }), dt);
  }
  guardSpot(u) {
    const a = (u.id * 2.4) % 6.28, r = 0.6 + (u.id % 5) * 0.55, x = 14 + Math.cos(a) * r, y = 18.5 + Math.sin(a) * r * 0.9;
    return u.s ? { x: W - x, y: H - y } : { x, y };
  }
  findTarget(u) {
    const sight = UNITS[u.type].sight, K = this.sides[u.s].keep;
    let best = null, bd = 1e9;
    for (const e of this.units) if (e.s !== u.s && e.hp > 0) {
      const d = this.dist(u, e);
      // Guards answer any threat inside their own town.
      const reach = u.state === 'guard' && Math.hypot(e.x - this.cx(K), e.y - this.cy(K)) < 15 ? 22 : sight;
      const score = d + (e.type === 'worker' ? 2.5 : 0);
      if (d < reach && score < bd) { bd = score; best = e; }
    }
    if (best && (bd < 4 || u.state === 'guard')) return best;
    for (const b of this.buildings) if (b.s !== u.s && b.hp > 0) {
      const d = this.dist(u, b) + (b.type === 'tower' ? 0.5 : 1.5);
      if (d < sight && d < bd) { bd = d; best = b; }
    }
    return best;
  }
  clericHeal(u) {
    if (u.cd > 0) return false;
    let best = null, need = 0.92;
    for (const a of this.units) if (a.s === u.s && a !== u && a.hp > 0 && a.type !== 'worker') {
      const f = a.hp / a.max; if (f < need && Math.hypot(a.x - u.x, a.y - u.y) < 5.5) { need = f; best = a; }
    }
    if (!best) return false;
    const up = this.has(GOOD, 'm2'), amt = up ? 28 : 20;
    u.cd = this.cooldown(u); u.swing = 0.35; u.dir = Math.atan2(best.x - u.x, best.y - u.y);
    this.heal(best, amt, u);
    if (up) {
      const more = this.units.filter(a => a.s === u.s && a !== best && a.hp > 0 && a.hp < a.max && Math.hypot(a.x - best.x, a.y - best.y) < 4).sort((p, q) => p.hp / p.max - q.hp / q.max).slice(0, 2);
      for (const a of more) this.heal(a, amt * 0.6, best);
    }
    return true;
  }
  heal(a, amt, from) { a.hp = Math.min(a.max, a.hp + amt); this.emit('heal', { x: a.x, y: a.y, fx: from ? from.x : a.x, fy: from ? from.y : a.y }); }

  attack(u, t) {
    u.cd = this.cooldown(u); u.swing = 0.35; u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y);
    const d = this.dmg(u), from = { s: u.s, x: u.x, y: u.y, h: 0.9, siege: UNITS[u.type].siege, src: u };
    if (u.type === 'ranged') this.shoot(from, t, d, u.s ? 'spear' : 'arrow', 0.28);
    else if (u.type === 'caster') this.shoot(from, t, u.s ? d * 1.3 : d, u.s ? 'fireball' : 'smite', u.s ? 0.55 : 0.25);
    else {
      this.hurt(t, d, u.s, UNITS[u.type].siege);
      this.emit('hit', { x: (u.x + this.cx(t)) / 2, y: (u.y + this.cy(t)) / 2, heavy: u.type === 'champion', wood: !!t.w });
      if (u.type === 'champion') { // The Fiend cleaves widely, the Seraph a little.
        const r = u.s ? 1.7 : 0.9;
        this.blast(this.cx(t), this.cy(t), r, d * 0.5, u.s, t);
        this.emit('slam', { x: this.cx(t), y: this.cy(t), s: u.s });
      }
    }
  }
  shoot(from, t, dmg, kind, time) {
    const d = Math.hypot(this.cx(t) - from.x, this.cy(t) - from.y);
    const life = Math.max(0.12, time * d / 4.5);
    this.shots.push({ id: this.nextId++, s: from.s, kind, x0: from.x, y0: from.y, h0: from.h, t, tx: this.cx(t), ty: this.cy(t), dmg, siege: from.siege ?? 1, age: 0, life });
    this.emit('shoot', { kind, x: from.x, y: from.y });
  }
  stepShots(dt) {
    for (const p of this.shots) {
      p.age += dt;
      if (p.t && p.t.hp > 0) { p.tx = this.cx(p.t); p.ty = this.cy(p.t); }
      if (p.age < p.life) continue;
      p.dead = true;
      if (p.kind === 'fireball') {
        const up = this.has(EVIL, 'm2'), r = up ? 1.8 : 1.25;
        this.blast(p.tx, p.ty, r, p.dmg, p.s, null, p.siege);
        this.emit('boom', { x: p.tx, y: p.ty, r });
        if (up) this.fires.push({ x: p.tx, y: p.ty, r: 1.1, s: p.s, left: 2.4 });
      } else if (p.kind === 'meteor') {
        this.blast(p.tx, p.ty, 1.8, p.dmg, p.s, null, 0.6);
        this.emit('boom', { x: p.tx, y: p.ty, r: 2.6, big: true });
        this.fires.push({ x: p.tx, y: p.ty, r: 1.2, s: p.s, left: 2 });
      } else if (p.t && p.t.hp > 0) this.hurt(p.t, p.dmg, p.s, p.siege);
    }
    this.shots = this.shots.filter(p => !p.dead);
  }
  stepFires(dt) {
    for (const f of this.fires) { f.left -= dt; for (const u of this.units) if (u.s !== f.s && u.hp > 0 && Math.hypot(u.x - f.x, u.y - f.y) < f.r) u.hp -= 4 * dt; }
    this.fires = this.fires.filter(f => f.left > 0);
  }
  blast(x, y, r, dmg, s, skip, siege = 1) {
    for (const u of this.units) if (u.s !== s && u !== skip && u.hp > 0 && Math.hypot(u.x - x, u.y - y) < r + u.r) this.hurt(u, dmg, s);
    for (const b of this.buildings) if (b.s !== s && b !== skip && b.hp > 0 && this.dist({ x, y, r: 0 }, b) < r * 0.6) this.hurt(b, dmg, s, siege);
  }
  capstoneSpell(s) {
    if (s === GOOD) {
      const army = this.units.filter(u => u.s === s && u.type !== 'worker' && u.hp > 0);
      for (const u of army) { u.hp = Math.min(u.max, u.hp + u.max * 0.4); }
      this.emit('grace', { spots: army.map(u => [u.x, u.y]) });
      return;
    }
    const foes = this.units.filter(u => u.s !== s && u.type !== 'worker');
    if (!foes.length) return;
    for (let i = 0; i < 5; i++) {
      const t = foes[(this.rand() * foes.length) | 0], x = t.x + (this.rand() - 0.5) * 1.5, y = t.y + (this.rand() - 0.5) * 1.5;
      this.shots.push({ id: this.nextId++, s, kind: 'meteor', x0: x + 5, y0: y - 3, h0: 13, t: null, tx: x, ty: y, dmg: 34, siege: 0.6, age: -i * 0.3, life: 1 });
    }
    this.emit('meteors', {});
  }
  hurt(t, dmg, s, siege = 1) {
    if (t.hp <= 0) return;
    if (t.w) {
      dmg *= siege * (1 + Math.max(0, this.time - R.escalateAt) * R.escalateRate);
      if (this.time - t.alarm > 12) this.emit('alarm', { s: t.s, x: this.cx(t), y: this.cy(t) });
      t.alarm = this.time;
    }
    t.hp -= dmg; t.flash = 0.12; t.by = s;
  }

  // ---------- workers ----------
  stepWorker(u, dt) {
    const S = this.sides[u.s];
    if (u.state === 'build') {
      const b = u.site;
      if (!b || b.hp <= 0 || b.done) { u.state = u.kind ? 'gather' : 'idle'; u.site = null; return; }
      if (this.dist(u, b) > 0.35) return this.approach(u, b, dt);
      u.dir = Math.atan2(this.cx(b) - u.x, this.cy(b) - u.y);
      const g = dt / BUILDINGS[b.type].time;
      b.progress += g; b.hp = Math.min(b.max, b.hp + b.max * 0.9 * g);
      if (u.cd <= 0) { u.cd = 0.7; u.swing = 0.35; this.emit('tap', { x: u.x, y: u.y }); }
      if (b.progress >= 1) { b.done = true; this.emit('built', { s: b.s, building: b.type, x: this.cx(b), y: this.cy(b) }); }
      return;
    }
    if (u.state !== 'gather') return;
    if (u.carry) {
      if (this.dist(u, S.keep) > 0.35) return this.approach(u, S.keep, dt);
      S[u.carryKind] += u.carry; u.carry = 0; return;
    }
    const haul = S.tech.has('t1') ? 1.35 : 1;
    if (u.kind === 'gold') {
      if (this.dist(u, S.mine) > 0.35) { u.timer = 0; return this.approach(u, S.mine, dt); }
      if (this.work(u, S.mine, dt) > 1.6) { u.carry = 17 * haul; u.carryKind = 'gold'; u.timer = 0; }
      return;
    }
    if (u.tree == null || !this.wood.has(u.tree)) { u.tree = this.pickTree(u, S); u.timer = 0; if (u.tree == null) { u.kind = 'gold'; return; } }
    const T = { id: 't' + u.tree, x: u.tree % W, y: (u.tree / W) | 0, w: 1, h: 1 };
    if (this.dist(u, T) > 0.35) return this.approach(u, T, dt);
    if (this.work(u, T, dt) > 2.4) {
      u.carry = 14 * haul; u.carryKind = 'wood'; u.timer = 0;
      const left = this.wood.get(u.tree) - 14;
      if (left <= 0) { this.wood.delete(u.tree); this.map.cells[u.tree] = OPEN; this.changed(); this.emit('timber', { x: T.x + 0.5, y: T.y + 0.5, cell: u.tree }); u.tree = null; }
      else this.wood.set(u.tree, left);
    }
  }
  work(u, t, dt) {
    u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y);
    if (u.cd <= 0) { u.cd = 0.7; u.swing = 0.35; this.emit('chop', { x: this.cx(t), y: this.cy(t), gold: u.kind === 'gold' }); }
    return (u.timer += dt);
  }
  pickTree(u, S) {
    const f = this.fieldTo(S.keep); let best = null, bd = 1e9;
    for (const i of this.wood.keys()) {
      const x = i % W, y = (i / W) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
        if (!this.open(nx, ny)) continue;
        const v = f[idx(nx, ny)] + ((i * 31 + u.id * 17) % 40);
        if (v < bd) { bd = v; best = i; }
      }
    }
    return best;
  }

  separate() {
    const U = this.units, n = U.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = U[i], b = U[j]; let dx = b.x - a.x, dy = b.y - a.y; const m = a.r + b.r;
      if (dx > m || dx < -m || dy > m || dy < -m) continue;
      if (a.s === b.s && (a.type === 'worker') !== (b.type === 'worker')) continue; // workers slip through
      let d = Math.hypot(dx, dy); if (d >= m) continue;
      if (d < 0.01) { dx = 0.01 * ((a.id % 3) - 1 || 1); dy = 0.01; d = 0.014; }
      const p = (m - d) * (a.type === 'worker' && b.type === 'worker' ? 0.08 : 0.25);
      this.shift(a, -dx / d * p, -dy / d * p); this.shift(b, dx / d * p, dy / d * p);
    }
  }

  reap() {
    let dead = this.units.filter(u => u.hp <= 0);
    for (let guard = 0; dead.length && guard < 4; guard++) { // corpse explosions may chain
      for (const u of dead) {
        u.gone = true;
        const S = this.sides[u.s], K = this.sides[1 - u.s], soldier = u.type !== 'worker';
        if (soldier && S.tech.has('m3') && u.type !== 'champion') {
          if (u.s === GOOD) { if (!u.risen && this.rand() < 0.35) { u.gone = false; u.risen = true; u.hp = u.max * 0.5; this.emit('rise', { x: u.x, y: u.y }); continue; } }
          else { this.blast(u.x, u.y, 1.4, 12, u.s, null, 0.5); this.emit('boom', { x: u.x, y: u.y, r: 1.2 }); }
        }
        S.lost++; K.kills++; K.insight += R.insightKill * K.rate;
        this.emit('death', { s: u.s, unit: u.type, x: u.x, y: u.y });
      }
      this.units = this.units.filter(u => !u.gone);
      dead = this.units.filter(u => u.hp <= 0);
    }
    for (const b of this.buildings) if (b.hp <= 0) {
      b.gone = true;
      for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) this.block[idx(b.x + i, b.y + j)] = 0;
      const K = this.sides[1 - b.s]; K.razed++; K.insight += R.insightRaze * K.rate;
      this.changed(); this.emit('razed', { s: b.s, building: b.type, x: this.cx(b), y: this.cy(b), w: b.w });
      if (b.type === 'keep' && this.winner < 0) { this.winner = 1 - b.s; this.emit('win', { s: this.winner, x: this.cx(b), y: this.cy(b) }); }
    }
    this.buildings = this.buildings.filter(b => !b.gone);
  }
}
export { SOLDIERS, TECH_IDS };
