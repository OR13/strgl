// Town children. Each town has four once its keep stands: Good children, Evil little skeletons. Ids are fixed (Good 1-4,
// Evil 5-8) and each walks its own fixed loop of spots around the keep. They play tag: whoever is "it" chases the
// nearest playmate in sight; the rest run their loops and swerve away when "it" comes close. A touch passes "it" on,
// with no tag-backs for a moment. When the town is raided (social.emergency) or an enemy comes near a child, the child
// runs to the nearest building of its own side whose door it can reach, goes in and hides. Once nothing has threatened
// them for a while they come out of the same door and go back to playing. If their shelter falls they come out and
// run for another.
// Children roll their own dice, are never units, cannot be targeted or hurt, never fight back and are worth nothing to
// anyone. Nothing here changes the battle.
import { GOOD, EVIL } from './data.js';
import { rng, idx } from './map.js';
import { trot } from './pets.js';

export const CIV = {
  perSide: 4, legs: 5, ring: [3.4, 6.5], walk: 1.1, run: 1.6, chase: 1.7, flee: 2.2,
  sight: 3, tagR: 0.45, noTagBack: 4, stun: 1, threat: 9, calm: 8, door: 0.4,
};
const K = CIV;

export class Civilians {
  constructor(sim, seed) {
    this.sim = sim; this.rand = rng(seed * 71 + 2203);
    this.kids = []; this.born = [false, false];
    this.stats = { tags: 0, hides: 0, emerges: 0 };
  }
  get(id) { return this.kids.find(k => k.id === id) || null; }

  // ---------- setting up ----------
  spawn(s) {
    const g = this.sim, keep = g.sides[s].keep, cx = g.cx(keep), cy = g.cy(keep), M = g.plotMask(), r = this.rand;
    const c = g.regionAt(cx, keep.y + keep.h + 0.5), spot = (x, y) => g.open(x | 0, y | 0) && !M[idx(x | 0, y | 0)] && g.regionAt(x, y) === c;
    this.born[s] = true;
    for (let i = 0; i < K.perSide; i++) {
      const route = [], turn = i & 1 ? -1 : 1, a0 = i / K.perSide * 6.283 + r() * 0.5;
      for (let j = 0; j < K.legs * 3 && route.length < K.legs; j++) {
        const a = a0 + turn * j * 6.283 / K.legs, d = K.ring[0] + r() * (K.ring[1] - K.ring[0]), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (spot(x, y)) route.push([x, y]);
      }
      if (!route.length) route.push(this.door(keep, c) || [cx, keep.y + keep.h + 0.5]);
      const [x, y] = route[0];
      this.kids.push({ id: s * K.perSide + i + 1, s, kind: s ? 'skeleton' : 'child', route, leg: 1 % route.length,
        x, y, px: x, py: y, dir: 0, moving: 0, state: 'play', it: i === 0, stun: 0, noBack: 0, noBackAt: 0, shelter: 0, calm: 0, tagged: 0 });
    }
  }
  // The open cell a child would use to go in and out of building b: the middle of its front first, then round the
  // sides, only if it connects to region c. Null when the building has no door anyone on that ground can reach.
  door(b, c) {
    const g = this.sim, mid = b.x + (b.w - 1) / 2, cells = [];
    for (const x of Array.from({ length: b.w }, (_, i) => b.x + i).sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid) || p - q)) cells.push([x, b.y + b.h]);
    for (let j = 0; j < b.h; j++) cells.push([b.x - 1, b.y + j], [b.x + b.w, b.y + j]);
    for (let i = 0; i < b.w; i++) cells.push([b.x + i, b.y - 1]);
    for (const [x, y] of cells) if (g.open(x, y) && g.regionAt(x + 0.5, y + 0.5) === c) return [x + 0.5, y + 0.5];
    return null;
  }
  // Nearest standing building of the child's own side with a reachable door. Towers are fighting posts, not shelters.
  shelter(k, not = 0) {
    const g = this.sim, c = g.regionAt(k.x, k.y); let best = null, bd = 1e9;
    for (const b of g.buildings) if (b.s === k.s && b.done && b.hp > 0 && b.type !== 'tower' && b.id !== not) {
      const d0 = Math.hypot(g.cx(b) - k.x, g.cy(b) - k.y); if (d0 - 3 > bd) continue;
      const door = this.door(b, c); if (!door) continue;
      const d = Math.hypot(door[0] - k.x, door[1] - k.y); if (d < bd) { bd = d; best = { b, door }; }
    }
    return best;
  }

  // ---------- once a tick ----------
  step(dt) {
    const g = this.sim;
    for (const s of [GOOD, EVIL]) if (!this.born[s] && g.sides[s].keep?.done && g.sides[s].keep.hp > 0) this.spawn(s);
    if (!this.kids.length) return;
    const raid = [GOOD, EVIL].map(s => g.social.emergency(s));
    const foes = [GOOD, EVIL].map(s => g.units.filter(e => e.s === 1 - s && e.hp > 0)); // creeps never come to town
    for (const k of this.kids) {
      k.px = k.x; k.py = k.y; k.moving = 0;
      const danger = raid[k.s] || foes[k.s].some(e => Math.abs(e.x - k.x) < K.threat && Math.hypot(e.x - k.x, e.y - k.y) < K.threat);
      if (k.state === 'hide') this.hide(k, danger, dt);
      else if (danger || k.state === 'flee') this.flee(k, danger, dt);
      else this.play(k, dt);
    }
  }
  flee(k, danger, dt) {
    const g = this.sim;
    if (!danger && k.state === 'flee' && (k.calm += dt) >= K.calm) { k.state = 'play'; k.shelter = 0; k.calm = 0; return; } // it blew over before they got in
    if (danger) k.calm = 0;
    if (k.state !== 'flee') { k.state = 'flee'; k.shelter = 0; k.stun = 0; }
    let b = k.shelter && g.buildings.find(b => b.id === k.shelter && b.hp > 0);
    if (!b) { const h = this.shelter(k); if (!h) return; k.shelter = h.b.id; k.door = h.door; b = h.b; }
    if (trot(g, k, k.door[0], k.door[1], K.flee, dt) < K.door) {
      k.state = 'hide'; k.calm = 0; k.x = k.door[0]; k.y = k.door[1]; this.stats.hides++;
      g.emit('hide', { s: k.s, kid: k.id, x: k.x, y: k.y, building: b.type });
    }
  }
  hide(k, danger, dt) {
    const g = this.sim, b = g.buildings.find(b => b.id === k.shelter && b.hp > 0);
    if (!b) { k.state = 'flee'; k.shelter = 0; this.out(k); return; } // the shelter fell: out, and run for another
    if (danger) { k.calm = 0; return; }
    if ((k.calm += dt) >= K.calm) { k.state = 'play'; k.shelter = 0; k.calm = 0; this.out(k); }
  }
  out(k) { this.stats.emerges++; this.sim.emit('emerge', { s: k.s, kid: k.id, x: k.x, y: k.y }); }

  play(k, dt) {
    const g = this.sim, t = g.time, mates = this.kids.filter(o => o.s === k.s && o !== k && o.state === 'play');
    if (k.stun > t) return; // just tagged: count to one
    if (k.it) {
      let prey = null, bd = K.sight * 2;
      for (const o of mates) if (!(o.id === k.noBack && t < k.noBackAt)) { const d = Math.hypot(o.x - k.x, o.y - k.y); if (d < bd) { bd = d; prey = o; } }
      if (prey) {
        if (bd < K.tagR) return this.tag(k, prey);
        trot(g, k, prey.x, prey.y, K.chase, dt); return;
      }
    } else {
      const it = mates.find(o => o.it);
      if (it && Math.hypot(it.x - k.x, it.y - k.y) < K.sight) { // run for whichever of their own spots is furthest from "it"
        let best = k.leg, bd = -1;
        k.route.forEach(([x, y], i) => { const d = Math.hypot(x - it.x, y - it.y) - Math.hypot(x - k.x, y - k.y) * 0.3; if (d > bd) { bd = d; best = i; } });
        k.leg = best; const [x, y] = k.route[k.leg];
        if (trot(g, k, x, y, K.run, dt) < 0.2) k.leg = (k.leg + 1) % k.route.length;
        return;
      }
    }
    const [x, y] = k.route[k.leg];
    if (trot(g, k, x, y, k.it ? K.run : K.walk, dt) < 0.2) k.leg = (k.leg + 1) % k.route.length;
  }
  tag(k, o) {
    const g = this.sim, t = g.time;
    k.it = false; o.it = true; o.stun = t + K.stun; o.noBack = k.id; o.noBackAt = t + K.noTagBack; o.tagged++; this.stats.tags++;
    g.emit('tag', { s: k.s, kid: o.id, by: k.id, x: (k.x + o.x) / 2, y: (k.y + o.y) / 2 });
  }
}
