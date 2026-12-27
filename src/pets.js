// Town pets. Good towns keep a dog and a cat, Evil towns a wolf and a bat; each finished keep and tavern adds its pair
// once, and they live for the rest of the match. A pet wanders near its home, now and then trots up to an off-duty
// townsperson of its own side and nuzzles them. Repeated visits to the same person build loyalty; at full loyalty the
// pet bonds with them for good (one pet per person, one person per pet) and the person works and fights a little
// better while the bond holds. A bonded pet keeps visiting its person; loyalty fades slowly between visits and the
// bond breaks if it ever runs out. If the person dies the pet pines and then looks for someone new.
// Pets roll their own dice, are never units, are never targeted and never fight. During a raid they run home and wait.
import { GOOD, EVIL, HEROES } from './data.js';
import { rng, W, H } from './map.js';

export const PETS = {
  kinds: [['dog', 'cat'], ['wolf', 'bat']], home: 3.5, speed: { dog: 1.7, cat: 1.4, wolf: 1.9, bat: 2.0 },
  first: [8, 16], again: [16, 28], near: 11, meet: 10, nuzzle: 2.5,
  gain: 0.34, fade: 0.004, perk: 1.05, pine: 30,
};
const K = PETS;

// Walks a (anything with x, y, dir, moving) toward (x, y): straight when the way is clear, else down the sim's shared
// distance field to that cell. Returns the distance still to go. Shared with civilians.js.
export function trot(g, a, x, y, speed, dt) {
  const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
  if (d < 0.05) return d;
  let tx = x, ty = y;
  if (d > 1 && !g.clearLine(a, x, y)) {
    const f = g.fieldTo({ x, y }), cx = a.x | 0, cy = a.y | 0; let best = f[cy * W + cx], bx = -1, by = -1;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const nx = cx + i, ny = cy + j; if ((!i && !j) || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (i && j && !(g.open(nx, cy) && g.open(cx, ny))) continue;
      const v = f[ny * W + nx]; if (v < best) { best = v; bx = nx; by = ny; }
    }
    if (bx >= 0) { tx = bx + 0.5; ty = by + 0.5; }
  }
  const ex = tx - a.x, ey = ty - a.y, e = Math.hypot(ex, ey) || 1, v = Math.min(e, speed * dt);
  const nx = a.x + ex / e * v, ny = a.y + ey / e * v, stuck = !g.open(a.x | 0, a.y | 0);
  if (stuck || g.open(nx | 0, a.y | 0)) a.x = nx;
  if (stuck || g.open(a.x | 0, ny | 0)) a.y = ny;
  a.dir = Math.atan2(ex, ey); a.moving = 1;
  return Math.hypot(x - a.x, y - a.y);
}

export class Pets {
  constructor(sim, seed) {
    this.sim = sim; this.rand = rng(seed * 61 + 7019);
    this.list = []; this.homes = new Set(); // building ids already stocked
    this.stats = { visits: 0, bonds: 0, strays: 0, pined: 0 };
  }
  span([a, b]) { return a + this.rand() * (b - a); }
  byId(id) { return this.list.find(p => p.id === id) || null; }

  // ---------- what a bond is worth ----------
  perk(u) { return u.pet && this.byId(u.pet)?.owner === u.id ? K.perk : 1; }

  // Somebody a pet may walk up to: alive, off duty (the same test social.js uses), not a hero, not mid-conversation or duel.
  eligible(p, u) { return u.s === p.s && u.hp > 0 && !HEROES[u.type] && !u.social && this.sim.social.free(u); }

  step(dt) {
    const g = this.sim, t = g.time;
    for (const b of g.buildings) if (b.done && b.hp > 0 && (b.type === 'keep' || b.type === 'tavern') && b.s < 2 && !this.homes.has(b.s + b.type)) {
      this.homes.add(b.s + b.type); // stocked once per side and role, not per building
      for (const kind of K.kinds[b.s]) {
        const hx = g.cx(b), hy = b.y + b.h + 0.8, x = hx + (kind === K.kinds[b.s][0] ? -0.7 : 0.7);
        this.list.push({ id: this.list.length + 1, s: b.s, kind, role: b.type, home: b.id, hx, hy, x, y: hy, px: x, py: hy, dir: 0, moving: 0,
          state: 'roam', tx: null, ty: 0, wait: 0, with: 0, until: 0, next: t + this.span(K.first), owner: 0, fond: 0, loyalty: 0 });
      }
    }
    const alarm = [GOOD, EVIL].map(s => g.social.emergency(s));
    for (const p of this.list) {
      p.px = p.x; p.py = p.y; p.moving = 0;
      const re = p.state === 'rehome';
      if (p.owner) { // loyalty fades between visits; at nothing the pet wanders off
        const o = g.units.find(u => u.id === p.owner);
        if (!o || o.hp <= 0) this.orphan(p);
        else if ((p.loyalty -= K.fade * dt) <= 0) { p.loyalty = 0; o.pet = 0; p.owner = 0; p.fond = 0; this.stats.strays++; g.emit('strayed', { s: p.s, kind: p.kind, x: p.x, y: p.y }); }
      }
      if (re) p.state = 'rehome';
      // Home: its live role building, else its own side's other keep/tavern; with neither it stays put and makes no visits.
      const ok = b => b.done && b.hp > 0 && b.s === p.s, cur = g.buildings.find(b => b.id === p.home && ok(b));
      const h = cur && cur.type === p.role ? cur : g.buildings.find(b => ok(b) && b.type === p.role) || cur || g.buildings.find(b => ok(b) && (b.type === 'keep' || b.type === 'tavern'));
      if (!h) { p.home = 0; p.state = 'rehome'; p.with = 0; p.tx = null; continue; }
      if (h.id !== p.home) { p.home = h.id; p.hx = g.cx(h); p.hy = h.y + h.h + 0.8; p.state = 'rehome'; p.with = 0; p.tx = null; p.wait = 0; }
      if (alarm[p.s]) { if (p.state !== 'rehome') p.state = 'home'; p.with = 0; trot(g, p, p.hx, p.hy, K.speed[p.kind] * 1.2, dt); continue; }
      if (p.state === 'rehome') { if (Math.hypot(p.x - p.hx, p.y - p.hy) <= K.home || trot(g, p, p.hx, p.hy, K.speed[p.kind], dt) <= K.home) p.state = 'roam'; continue; }
      if (p.state === 'home') p.state = 'roam';
      if (p.state === 'visit' || p.state === 'nuzzle') { this.visit(p, dt); continue; }
      if (t >= p.next && this.choose(p)) continue;
      this.roam(p, dt);
    }
  }
  // Prefer its own person, then the one it is fond of, then the nearest eligible person on the same ground.
  choose(p) {
    const g = this.sim, c = g.regionAt(p.x, p.y), ok = u => this.eligible(p, u) && g.regionAt(u.x, u.y) === c && Math.hypot(u.x - p.x, u.y - p.y) < K.near * (u.id === p.owner || u.id === p.fond ? 2 : 1);
    let u = p.owner || p.fond ? g.units.find(u => u.id === (p.owner || p.fond) && ok(u)) : null;
    if (!u && !p.owner) { let bd = 1e9; for (const o of g.units) if (!o.pet && ok(o)) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < bd) { bd = d; u = o; } } } // a bonded pet visits only its person
    p.next = g.time + this.span(K.again);
    if (!u) return false;
    p.state = 'visit'; p.with = u.id; p.until = g.time + K.meet; p.tx = null;
    return true;
  }
  visit(p, dt) {
    const g = this.sim, t = g.time, u = g.units.find(u => u.id === p.with);
    if (!u || !this.eligible(p, u) || (p.state === 'visit' && t > p.until)) { p.state = 'roam'; p.with = 0; return; } // a nuzzle always ends in settle()
    const side = (p.id & 1 ? 1 : -1) * 0.5, x = u.x + Math.cos(u.dir) * side, y = u.y - Math.sin(u.dir) * side;
    const d = trot(g, p, x, y, K.speed[p.kind] * (p.state === 'nuzzle' ? 1.3 : 1), dt);
    if (p.state === 'visit' && d < 0.35) {
      p.state = 'nuzzle'; p.until = t + K.nuzzle; this.stats.visits++;
      g.emit('petted', { s: p.s, kind: p.kind, x: u.x, y: u.y, px: p.x, py: p.y });
    } else if (p.state === 'nuzzle' && t >= p.until - 1e-9) return this.settle(p, u);
    if (p.state === 'nuzzle' && d < 0.6) p.dir = Math.atan2(u.x - p.x, u.y - p.y);
  }
  // A visit is over: loyalty grows toward the person visited; at full loyalty an unclaimed pet bonds with them.
  settle(p, u) {
    const g = this.sim; p.state = 'roam'; p.with = 0; p.next = g.time + this.span(K.again);
    if (p.owner && p.owner !== u.id) return; // a bonded pet's visits to others earn nothing
    if (!p.owner && p.fond !== u.id) { // someone new: the old fondness wears down before it moves over
      if ((p.loyalty -= K.gain / 2) > 1e-9) return;
      p.fond = u.id; p.loyalty = 0;
    }
    p.loyalty = Math.min(1, p.loyalty + K.gain);
    if (!p.owner && p.loyalty >= 1 - 1e-9 && !u.pet) {
      p.owner = u.id; u.pet = p.id; this.stats.bonds++;
      g.emit('bonded', { s: p.s, kind: p.kind, unit: u.type, x: u.x, y: u.y });
    }
  }
  orphan(p) {
    const g = this.sim; p.owner = 0; p.fond = 0; p.loyalty = 0; p.state = 'roam'; p.with = 0;
    p.next = g.time + K.pine; this.stats.pined++;
    g.emit('pine', { s: p.s, kind: p.kind, x: p.x, y: p.y });
  }
  // Called for every unit the simulation buries.
  died(u) { if (u.pet) { const p = this.byId(u.pet); u.pet = 0; if (p && p.owner === u.id) this.orphan(p); } }

  roam(p, dt) {
    const g = this.sim, r = this.rand;
    if (p.wait > 0) { p.wait -= dt; return; }
    if (p.tx == null) {
      for (let i = 0; i < 4 && p.tx == null; i++) { const a = r() * 6.283, d = 0.8 + r() * (K.home - 0.8), x = p.hx + Math.cos(a) * d, y = p.hy + Math.sin(a) * d; if (g.open(x | 0, y | 0) && g.clearLine(p, x, y)) { p.tx = x; p.ty = y; } }
      if (p.tx == null) { p.wait = 0.5; if (Math.hypot(p.x - p.hx, p.y - p.hy) > K.home) trot(g, p, p.hx, p.hy, K.speed[p.kind], dt); return; }
    }
    if (trot(g, p, p.tx, p.ty, K.speed[p.kind] * 0.55, dt) < 0.12) { p.tx = null; p.wait = 1 + r() * 4; }
  }
}
