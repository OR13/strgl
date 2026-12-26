// Wildlife: deer and rabbits that live in the woods, birds in the trees and fish in the river. Headless, like the
// rest of the simulation. Everything here rolls its own dice (this.rand), reads the map through cell queries and
// never touches a soldier, so the woods can be switched off (new Sim({ wildlife: false })) without changing a battle.
import { W, H, WATER, TREE, idx, inside, rng, riverX, riverHalf } from './map.js';

// cap: most animals one bank's woods will carry; trees: forest cells needed per animal; scare: how near anyone may come.
export const WILD = {
  deer: { cap: 5, trees: 70, walk: 0.8, run: 3.6, scare: 3.6, roam: 4.5, edge: 2, breed: 55, grow: 50, meat: 24, hp: 2, herds: [3, 2] },
  rabbit: { cap: 7, trees: 45, walk: 1.1, run: 3.2, scare: 2.6, roam: 3.2, edge: 2, breed: 30, grow: 30, meat: 8, hp: 1, herds: [3, 2, 2] },
  birds: 6, fish: 8, migrate: 75, perch: 2, ripples: 24,
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = k => k * k * (3 - 2 * k);
export const bankOf = (x, y) => x < riverX(y) ? 0 : 1;

export class Wildlife {
  constructor(sim, seed) {
    this.sim = sim; this.rand = rng(seed * 131 + 4243);
    this.prey = []; this.birds = []; this.fish = []; this.ripples = []; this.arrows = []; this.carcasses = []; this.spits = [];
    this.nextId = 1; this.tick = 0; this.version = -1;
    this.cover = new Uint8Array(W * H); this.depth = new Uint8Array(W * H); this.meadow = new Uint8Array(W * H); this.trees = [[], []]; this.sites = [[], []];
    this.survey(); this.populate();
    this.birthAt = [0, 1].map(() => ({ deer: WILD.deer.breed, rabbit: WILD.rabbit.breed }));
  }

  // ---------- habitat ----------
  // cover: steps to the nearest tree (0 on one). depth: steps from a tree cell to the nearest gap in the canopy.
  // meadow: open ground with open ground round it, a verge or a real clearing rather than a gap between trunks.
  // Rebuilt whenever lumber is felled or something is built, so the woods the animals know are the woods on the map.
  survey() {
    const sim = this.sim, c = sim.map.cells, far = (seedIf, out) => {
      const q = []; out.fill(9);
      for (let i = 0; i < W * H; i++) if (seedIf(i)) { out[i] = 0; q.push(i); }
      for (let h = 0; h < q.length; h++) {
        const i = q[h], x = i % W, y = (i / W) | 0, d = out[i] + 1; if (d > 8) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (inside(nx, ny) && out[idx(nx, ny)] > d) { out[idx(nx, ny)] = d; q.push(idx(nx, ny)); } }
      }
    };
    this.version = sim.version;
    far(i => c[i] === TREE, this.cover); far(i => c[i] !== TREE, this.depth);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inside(x + dx, y + dy) && c[idx(x + dx, y + dy)] !== TREE) n++;
      this.meadow[idx(x, y)] = c[idx(x, y)] !== TREE && n >= 6 ? 1 : 0;
    }
    this.trees = [[], []];
    for (let i = 0; i < W * H; i++) if (c[i] === TREE) this.trees[bankOf(i % W + 0.5, ((i / W) | 0) + 0.5)].push(i);
    // A home wood: thick forest within a few steps of open ground that connects to the roads.
    const R = sim.region(), main = sim.mainRegion; this.sites = [[], []];
    for (const b of [0, 1]) for (const i of this.trees[b]) {
      const x = i % W, y = (i / W) | 0; let n = 0, edge = false;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const nx = x + dx, ny = y + dy; if (!inside(nx, ny)) continue; const k = idx(nx, ny);
        if (c[k] === TREE) { if (Math.abs(dx) < 3 && Math.abs(dy) < 3) n++; } else if (R[k] === main && this.meadow[k] && sim.map.lane[k] > 1.3 && sim.open(nx, ny)) edge = true;
      }
      if (n >= 12 && edge && this.pass(x + 0.5, y + 0.5, b)) this.sites[b].push(i);
    }
    for (const a of this.prey) if (this.cover[idx(a.hx | 0, a.hy | 0)] > 2) this.rehome(a); // their wood was felled: move to the nearest one left
  }
  capacity(bank, kind) { return Math.min(WILD[kind].cap, Math.floor(this.trees[bank].length / WILD[kind].trees)); }
  count(bank, kind) { let n = 0; for (const a of this.prey) if (a.bank === bank && a.kind === kind) n++; return n; }
  // Ground a wild animal may stand on: dry, unbuilt, on its own bank and off the bridges. Trees are no obstacle to them.
  pass(x, y, bank, clear = false) { // clear: not under a tree either
    if (!(x > 0.3 && y > 0.3 && x < W - 0.3 && y < H - 0.3)) return false;
    const i = idx(x | 0, y | 0), m = this.sim.map;
    return m.cells[i] !== WATER && !(clear && m.cells[i] === TREE) && !m.bridge[i] && !this.sim.block[i] && (x - riverX(y)) * (bank ? 1 : -1) > riverHalf + 0.45;
  }
  hiddenAt(x, y) { return this.sim.map.cells[idx(clamp(x | 0, 0, W - 1), clamp(y | 0, 0, H - 1))] === TREE; }
  rehome(a) {
    let bd = 1e9;
    for (const i of this.sites[a.bank]) { const x = i % W + 0.5, y = ((i / W) | 0) + 0.5, d = Math.hypot(x - a.x, y - a.y); if (d < bd) { bd = d; a.hx = x; a.hy = y; } }
  }

  // ---------- founding stock ----------
  // Herds and warrens are seeded on the west bank and mirrored east, like the map itself. After that every animal
  // lives its own life: nothing is ever respawned, only born beside a mother or walked in from the forest edge.
  populate() {
    const r = this.rand, S = this.sites[0];
    for (const kind of ['deer', 'rabbit']) {
      const homes = [];
      for (const size of WILD[kind].herds) {
        let home = null;
        for (let i = 0; i < 60 && !home && S.length; i++) { const c = S[(r() * S.length) | 0], x = c % W + 0.5, y = ((c / W) | 0) + 0.5; if (homes.every(h => Math.hypot(h[0] - x, h[1] - y) > 7)) home = [x, y]; }
        if (!home) continue; homes.push(home);
        for (let n = 0; n < size && this.count(0, kind) < this.capacity(0, kind); n++) {
          let x = home[0], y = home[1];
          for (let i = 0; i < 12; i++) { const a = r() * 6.283, d = 0.5 + r() * 1.6, ax = home[0] + Math.cos(a) * d, ay = home[1] + Math.sin(a) * d; if (this.pass(ax, ay, 0) && this.cover[idx(ax | 0, ay | 0)] <= 1) { x = ax; y = ay; break; } }
          const dir = r() * 6.283, wait = r() * 6, male = kind === 'deer' && n === 0, age = WILD[kind].grow;
          this.addPrey(kind, 0, x, y, dir, home[0], home[1], age, male, wait);
          if (this.pass(W - x, H - y, 1)) this.addPrey(kind, 1, W - x, H - y, dir + Math.PI, W - home[0], H - home[1], age, male, wait);
        }
      }
    }
    for (let n = 0; n < WILD.birds; n++) for (const b of [0, 1]) {
      const T = this.trees[b]; if (!T.length) continue;
      const c = b ? W * H - 1 - this.birds[this.birds.length - 1].perch : T[(r() * T.length) | 0], cell = this.sim.map.cells[c] === TREE ? c : T[0];
      this.birds.push({ id: this.nextId++, bank: b, x: cell % W + 0.5, y: ((cell / W) | 0) + 0.5, alt: WILD.perch, px: 0, py: 0, palt: WILD.perch, dir: r() * 6.283, state: 'perch', perch: cell, grip: 1, wait: 2 + r() * 14, flight: null, peck: 0, moving: 0 });
    }
    for (const b of this.birds) { b.px = b.x; b.py = b.y; }
    for (let n = 0; n < WILD.fish; n++) {
      const y = 1.5 + (H - 3) * (n + r()) / WILD.fish, off = (r() - 0.5) * 1.5, f = { id: this.nextId++, y, off, vy: (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.45), x: riverX(y) + off, alt: -1, dir: 0, jump: null, next: 2 + r() * 14 };
      f.px = f.x; f.py = f.y; f.palt = f.alt; this.fish.push(f);
    }
  }
  addPrey(kind, bank, x, y, dir, hx, hy, age, male, wait) {
    const a = { id: this.nextId++, kind, bank, x, y, px: x, py: y, dir, hx, hy, age, male, hp: WILD[kind].hp, state: 'graze', wait, tx: 0, ty: 0, moving: 0, hidden: this.hiddenAt(x, y), threat: null, fright: null, mother: 0 };
    this.prey.push(a); return a;
  }

  // ---------- one tick ----------
  step(dt) {
    this.tick++;
    if (this.sim.version !== this.version) this.survey();
    for (const a of this.prey) this.stepPrey(a, dt);
    for (const b of this.birds) this.stepBird(b, dt);
    for (const f of this.fish) this.stepFish(f, dt);
    for (const r of this.ripples) r.age += dt;
    if (this.ripples.length && this.ripples[0].age >= this.ripples[0].life) this.ripples = this.ripples.filter(r => r.age < r.life);
    this.breed();
  }

  // Whoever is nearest, soldier, worker or creep. Looked for a few times a second, not every tick.
  nearest(a, reach) {
    let best = null, bd = reach;
    for (const u of this.sim.units) if (u.hp > 0) {
      const dx = u.x - a.x, dy = u.y - a.y; if (dx > bd || dx < -bd || dy > bd || dy < -bd) continue;
      const d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = u; }
    }
    return best && { x: best.x, y: best.y, d: bd };
  }
  // Walk the way they face, turning gradually; slide along water and walls. True on arrival, null when stuck.
  move(a, x, y, speed, turn, dt, near = 0.12, clear = false) {
    const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
    if (d < near) return true;
    const off = wrap(Math.atan2(dx, dy) - a.dir); a.dir += clamp(off, -turn * dt, turn * dt);
    const v = Math.min(d, speed * dt * Math.max(0.3, Math.cos(off)));
    let nx = a.x + Math.sin(a.dir) * v, ny = a.y + Math.cos(a.dir) * v;
    if (!this.pass(nx, ny, a.bank, clear)) { if (this.pass(nx, a.y, a.bank, clear)) ny = a.y; else if (this.pass(a.x, ny, a.bank, clear)) nx = a.x; else return null; }
    a.x = nx; a.y = ny; a.moving = speed > 2 ? 2 : 1;
    return false;
  }

  // ---------- deer and rabbits ----------
  // graze -> walk -> graze, near the edge of the home wood. Anyone coming close sends them running for the trees
  // (flee), where they stand still (hide) until it has been quiet for a while. Under the canopy they hold their nerve
  // far longer than in the open.
  stepPrey(a, dt) {
    const K = WILD[a.kind], r = this.rand;
    a.px = a.x; a.py = a.y; a.moving = 0; a.age += dt;
    if (!this.pass(a.x, a.y, a.bank)) return this.stepOff(a, dt); // something was built where they stood
    this.live(a, K, r, dt); a.hidden = this.hiddenAt(a.x, a.y);
  }
  stepOff(a, dt) {
    let best = null, bd = 1e9;
    for (let y = (a.y | 0) - 3; y <= (a.y | 0) + 3; y++) for (let x = (a.x | 0) - 3; x <= (a.x | 0) + 3; x++) if (this.pass(x + 0.5, y + 0.5, a.bank)) { const d = Math.hypot(x + 0.5 - a.x, y + 0.5 - a.y); if (d < bd) { bd = d; best = [x + 0.5, y + 0.5]; } }
    if (!best) return;
    const v = Math.min(bd, WILD[a.kind].run * dt); a.x += (best[0] - a.x) / bd * v; a.y += (best[1] - a.y) / bd * v; a.dir = Math.atan2(best[0] - a.x, best[1] - a.y); a.moving = 2; a.state = 'graze'; a.wait = 1;
  }
  live(a, K, r, dt) {
    if ((this.tick + a.id) % 4 === 0) a.threat = this.nearest(a, K.scare * 1.3);
    const t = a.threat, calm = a.hidden && a.state !== 'flee' ? 0.45 : 1;
    if (a.fright) { this.bolt(a, a.fright.x, a.fright.y); a.fright = null; }
    else if (t && t.d < K.scare * calm && (a.state !== 'flee' || (this.tick + a.id) % 12 === 0)) this.bolt(a, t.x, t.y);
    if (a.state === 'flee') {
      a.wait -= dt;
      const at = this.move(a, a.tx, a.ty, K.run * (a.hp < K.hp ? 0.7 : 1), 9, dt, 0.2);
      if (at !== false || a.wait <= 0) { a.state = 'hide'; a.wait = 5 + r() * 5; }
    } else if (a.state === 'hide') {
      if ((a.wait -= dt) <= 0) { if (t) a.wait = 2; else { a.state = 'graze'; a.wait = 1 + r() * 3; } }
    } else if (a.state === 'graze') {
      if ((a.wait -= dt) <= 0) {
        const mum = a.age < K.grow && a.mother && this.prey.find(m => m.id === a.mother); // the young keep to their mother
        if (mum) { a.hx = mum.x; a.hy = mum.y; }
        for (let i = 0; i < 6; i++) {
          const ang = r() * 6.283, d = (mum ? 0.4 : 0.8) + r() * (mum ? 1.2 : K.roam), x = a.hx + Math.cos(ang) * d, y = a.hy + Math.sin(ang) * d;
          if (!this.pass(x, y, a.bank)) continue; const c = idx(x | 0, y | 0);
          if (this.cover[c] > K.edge || this.sim.map.lane[c] < 1.3 || (i < 4 && !this.meadow[c])) continue; // the grass beside the trees first, off the road: that is where the grazing is
          a.tx = x; a.ty = y; a.state = 'walk'; break;
        }
        if (a.state !== 'walk') a.wait = 1;
      }
    } else if (this.move(a, a.tx, a.ty, K.walk, 3.5, dt) !== false) { a.state = 'graze'; a.wait = (a.kind === 'deer' ? 3 : 1.5) + r() * (a.kind === 'deer' ? 6 : 4); }
  }
  // Run for the best cover: trees further from the danger than from me, the deeper the better.
  bolt(a, fx, fy) {
    const c = this.sim.map.cells, x0 = a.x | 0, y0 = a.y | 0; let best = null, bs = -1e9;
    for (let y = y0 - 6; y <= y0 + 6; y++) for (let x = x0 - 6; x <= x0 + 6; x++) {
      if (!inside(x, y) || c[idx(x, y)] !== TREE || !this.pass(x + 0.5, y + 0.5, a.bank)) continue;
      const dT = Math.hypot(x + 0.5 - fx, y + 0.5 - fy), dS = Math.hypot(x + 0.5 - a.x, y + 0.5 - a.y); if (dT < dS + 1) continue;
      const s = dT - dS * 0.7 + Math.min(3, this.depth[idx(x, y)]) * 1.2; if (s > bs) { bs = s; best = [x + 0.5, y + 0.5]; }
    }
    if (!best) { // no trees in reach: straight away from it
      const d = Math.hypot(a.x - fx, a.y - fy) || 1; best = [a.x, a.y];
      for (let k = 5; k > 0; k--) { const x = a.x + (a.x - fx) / d * k, y = a.y + (a.y - fy) / d * k; if (this.pass(x, y, a.bank)) { best = [x, y]; break; } }
    }
    a.state = 'flee'; a.tx = best[0]; a.ty = best[1]; a.wait = 4;
  }

  // The woods refill slowly and only as far as the trees left standing will carry. Two adults of a kind can raise
  // young, which are born small beside their mother under the trees. A bank hunted down to one or none is restocked
  // only by a wanderer walking in from the forest beyond the map edge.
  breed() {
    const now = this.sim.time, r = this.rand;
    for (const bank of [0, 1]) for (const kind of ['deer', 'rabbit']) {
      if (now < this.birthAt[bank][kind]) continue;
      const K = WILD[kind], n = this.count(bank, kind);
      this.birthAt[bank][kind] = now + 10;
      if (n >= this.capacity(bank, kind)) continue;
      const adults = this.prey.filter(a => a.bank === bank && a.kind === kind && a.age >= K.grow);
      if (adults.length >= 2) {
        const mums = adults.filter(a => !a.male && a.state !== 'flee' && this.cover[idx(a.x | 0, a.y | 0)] <= 1); if (!mums.length) continue;
        const m = mums[(r() * mums.length) | 0], y = this.addPrey(kind, bank, m.x, m.y, m.dir, m.hx, m.hy, 0, kind === 'deer' && r() < 0.4, 1 + r() * 2);
        y.mother = m.id; this.birthAt[bank][kind] = now + K.breed * (0.8 + r() * 0.4);
      } else {
        const edge = this.trees[bank].filter(i => { const x = i % W, y = (i / W) | 0; return y === 0 || y === H - 1 || x === 0 || x === W - 1; }); if (!edge.length) continue;
        const c = edge[(r() * edge.length) | 0], cx = c % W, cy = (c / W) | 0, x = cx === 0 ? 0.35 : cx === W - 1 ? W - 0.35 : cx + 0.5, y = cy === 0 ? 0.35 : cy === H - 1 ? H - 0.35 : cy + 0.5;
        if (!this.pass(x, y, bank)) continue;
        const a = this.addPrey(kind, bank, x, y, cy === 0 ? 0 : Math.PI, x, y, K.grow, kind === 'deer' && r() < 0.5, 0.5);
        this.rehome(a); this.birthAt[bank][kind] = now + WILD.migrate * (0.8 + r() * 0.4);
      }
    }
  }

  // ---------- birds ----------
  // perch on a tree top -> fly down to forage on open ground nearby -> fly back up. Flight is a timed glide from one
  // point to the other with a rise in the middle; `grip` eases the bird on and off the real tree top the view draws.
  launch(b, x, y, alt, cell) {
    const d = Math.hypot(x - b.x, y - b.y);
    b.flight = { x0: b.x, y0: b.y, a0: b.alt, x1: x, y1: y, a1: alt, k: 0, dur: Math.max(0.9, d / 4.2), arc: Math.min(1.3, 0.3 + d * 0.2), from: b.state === 'perch' ? b.perch : -1, to: cell };
    b.state = 'fly'; b.peck = 0; if (d > 0.01) b.dir = Math.atan2(x - b.x, y - b.y);
  }
  tree(b) { // a tree to land on: one nearby, or failing that any left on this bank
    const c = this.sim.map.cells, r = this.rand;
    for (let i = 0; i < 8; i++) { const x = (b.x + (r() - 0.5) * 14) | 0, y = (b.y + (r() - 0.5) * 14) | 0; if (inside(x, y) && c[idx(x, y)] === TREE && idx(x, y) !== b.perch && bankOf(x + 0.5, y + 0.5) === b.bank) return idx(x, y); }
    const T = this.trees[b.bank]; return T.length ? T[(r() * T.length) | 0] : -1;
  }
  toTree(b) { const c = this.tree(b); if (c < 0) return false; this.launch(b, c % W + 0.5, ((c / W) | 0) + 0.5, WILD.perch, c); return true; }
  stepBird(b, dt) {
    const r = this.rand, sim = this.sim;
    b.px = b.x; b.py = b.y; b.palt = b.alt; b.moving = 0;
    if (b.state === 'fly') {
      const f = b.flight, k = f.k = Math.min(1, f.k + dt / f.dur), e = ease(k);
      b.x = f.x0 + (f.x1 - f.x0) * e; b.y = f.y0 + (f.y1 - f.y0) * e; b.alt = f.a0 + (f.a1 - f.a0) * e + Math.sin(k * Math.PI) * f.arc; b.moving = 2;
      b.perch = k < 0.5 ? f.from : f.to; b.grip = k < 0.5 ? (f.from >= 0 ? 1 - Math.min(1, k / 0.25) : 0) : f.to >= 0 ? Math.max(0, (k - 0.75) / 0.25) : 0;
      if (k >= 1) { b.flight = null; b.state = f.to >= 0 ? 'perch' : 'forage'; b.wait = f.to >= 0 ? 4 + r() * 12 : 5 + r() * 6; b.tx = null; if (f.to >= 0 && sim.map.cells[f.to] !== TREE) b.wait = 0; }
      return;
    }
    if (b.state === 'perch') {
      b.grip = 1; b.wait -= dt;
      if (sim.map.cells[b.perch] !== TREE) { if (!this.toTree(b)) { b.state = 'forage'; b.perch = -1; b.grip = 0; b.wait = 8; } return; } // felled under them: glide off
      if (b.wait > 0) return;
      if (r() < 0.6) for (let i = 0; i < 6; i++) { // down to the forest floor
        const x = b.x + (r() - 0.5) * 9, y = b.y + (r() - 0.5) * 9;
        if (!this.pass(x, y, b.bank)) continue; const c = idx(x | 0, y | 0);
        if (!this.meadow[c] || this.cover[c] > 2 || sim.map.lane[c] < 1.2 || this.nearest({ x, y }, 3)) continue;
        return this.launch(b, x, y, 0, -1);
      }
      if (!this.toTree(b)) b.wait = 3;
      return;
    }
    // Foraging: short hops and pecks; up into a tree when done or when anyone walks by.
    b.grip = 0; b.alt = Math.max(0, b.alt - dt * 2); b.wait -= dt;
    const scared = (this.tick + b.id) % 4 === 0 && this.nearest(b, 2.6);
    if (scared || b.wait <= 0 || sim.block[idx(b.x | 0, b.y | 0)]) { if (this.toTree(b)) return; b.wait = 4; }
    if (b.tx == null) {
      if ((b.peck -= dt) > 0) return;
      const a = r() * 6.283, d = 0.25 + r() * 0.6, x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d;
      if (this.pass(x, y, b.bank) && sim.map.cells[idx(x | 0, y | 0)] !== TREE) { b.tx = x; b.ty = y; } else b.peck = 0.3;
      return;
    }
    if (this.move(b, b.tx, b.ty, 1.3, 12, dt, 0.06, true) !== false) { b.tx = null; b.peck = 0.6 + r() * 1.6; }
  }

  // ---------- fish ----------
  // Each fish patrols a stretch of the real river, a fixed distance off its centre line, and passes unseen under the
  // bridges. Now and then one leaps: out and back in over open water only, leaving a ring where it left and where it lands.
  ripple(x, y) { if (this.ripples.length < WILD.ripples) this.ripples.push({ x, y, age: 0, life: 1.8 }); }
  wet(x, y) { return inside(x | 0, y | 0) && this.sim.map.cells[idx(x | 0, y | 0)] === WATER && Math.abs(x - riverX(y)) < riverHalf - 0.35; }
  stepFish(f, dt) {
    f.px = f.x; f.py = f.y; f.palt = f.alt;
    const j = f.jump, lim = riverHalf - 0.9; // far enough from the bank that the cell they are over is always water
    if ((f.y < 1 && f.vy < 0) || (f.y > H - 1 && f.vy > 0)) f.vy = -f.vy;
    f.off = clamp(f.off + Math.sin(this.sim.time * 0.5 + f.id) * 0.12 * dt, -lim, lim);
    f.y += f.vy * dt * (j ? 2.2 : 1); f.x = riverX(f.y) + f.off; f.dir = Math.atan2(f.x - f.px, f.y - f.py);
    if (j) {
      j.k += dt / j.dur; f.alt = Math.sin(Math.min(1, j.k) * Math.PI) * 0.85;
      if (j.k >= 1) { f.jump = null; f.alt = -1; f.next = this.sim.time + 8 + this.rand() * 22; this.ripple(f.x, f.y); this.sim.emit('splash', { x: f.x, y: f.y }); }
      return;
    }
    f.alt = -1;
    if (this.sim.time < f.next) return;
    const dur = 0.75, ly = f.y + f.vy * 2.2 * dur;
    if (this.wet(f.x, f.y) && this.wet(riverX(ly) + f.off, ly) && this.wet(riverX((f.y + ly) / 2) + f.off, (f.y + ly) / 2)) { f.jump = { k: 0, dur }; f.alt = 0; this.ripple(f.x, f.y); }
    else f.next = this.sim.time + 1; // under a bridge: wait for open water
  }
}
