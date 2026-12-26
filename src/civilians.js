// Town children. Each town has four once its keep stands: Good children, Evil little skeletons. Ids are fixed (Good 1-4,
// Evil 5-8) and each walks its own fixed loop of spots around the keep. They play tag: whoever is "it" chases the
// nearest playmate in sight; the rest run their loops and swerve away when "it" comes close. A touch passes "it" on,
// with no tag-backs for a moment. When the town is raided (social.emergency) or an enemy comes near a child, the child
// runs to the nearest building of its own side whose door it can reach, goes in and hides. Once nothing has threatened
// them for a while they come out of the same door and go back to playing. If their shelter falls they come out and
// run for another.
// Little skeletons also spar (a bout): now and then one who is not "it" dares a playmate, or an off-duty Evil soldier
// standing easy nearby (the same test social.js uses for duels, at most one bout at a time), squares up and trades
// play blows. Blows knock "pluck" out of a skeleton (never hit points); whoever runs low yields, the loser scatters
// to its far spot, sits down to recover and goes back to play. A grown-up pulls their punches, takes no harm, gains
// nothing and rests a long while afterwards. Any danger, the muster or a death ends a bout at once. Good children never
// spar and are never anyone's target.
// Children roll their own dice, are never units, cannot be targeted or hurt, never fight back and are worth nothing to
// anyone. Nothing here changes the battle beyond the single grown-up standing still for a bout.
import { GOOD, EVIL } from './data.js';
import { rng, idx } from './map.js';
import { trot } from './pets.js';
import { BRAWLERS } from './social.js';

export const CIV = {
  perSide: 4, legs: 5, ring: [3.4, 6.5], walk: 1.1, run: 1.6, chase: 1.7, flee: 2.2,
  sight: 3, tagR: 0.45, noTagBack: 4, stun: 1, threat: 9, calm: 8, door: 0.4,
  // bouts (little skeletons only)
  sparFirst: 20, sparEvery: [9, 16], sparRest: [25, 45], sparNear: 7, adultNear: 8, adultChance: 0.35, adultHp: 0.8,
  adultRest: [100, 150], adultPluck: 1.5, dareTime: 7, sparTime: 12, reach: 0.55, adultReach: 0.9, jab: [0.6, 0.95], adultJab: 1.1,
  blow: [0.08, 0.16], pulled: 0.7, yieldAt: 0.3, scatterTime: 2.4, recoverTime: 3, ready: 0.9, regain: 0.08,
};
const K = CIV, GROWN = BRAWLERS.filter(t => t !== 'worker'); // soldiers standing easy; thralls keep working

export class Civilians {
  constructor(sim, seed) {
    this.sim = sim; this.rand = rng(seed * 71 + 2203);
    this.dice = rng(seed * 89 + 5113); // bouts have their own dice, so the children's routes never depend on them
    this.kids = []; this.born = [false, false];
    this.bouts = []; this.next = K.sparFirst; this.bid = 0;
    this.adults = true; // false: no grown-up is ever dared (tests that need the battle untouched)
    this.stats = { tags: 0, hides: 0, emerges: 0, bouts: 0, blows: 0, yields: 0, broken: 0, adults: 0 };
  }
  get(id) { return this.kids.find(k => k.id === id) || null; }
  span([a, b]) { return a + this.dice() * (b - a); }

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
        x, y, px: x, py: y, dir: 0, moving: 0, state: 'play', it: i === 0, stun: 0, noBack: 0, noBackAt: 0, shelter: 0, calm: 0, tagged: 0,
        bout: null, pluck: 1, sparAt: 0, until: 0, swing: 0, recoil: 0, cheer: 0, wins: 0 });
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
    for (const b of g.buildings) if (b.s === k.s && b.done && b.hp > 0 && b.type !== 'tower' && b.type !== 'wall' && b.id !== not) {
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
    const near = k => raid[k.s] || foes[k.s].some(e => Math.abs(e.x - k.x) < K.threat && Math.hypot(e.x - k.x, e.y - k.y) < K.threat);
    const calm = [];
    for (const k of this.kids) {
      k.px = k.x; k.py = k.y; k.moving = 0;
      if (k.swing > 0) k.swing -= dt; if (k.recoil > 0) k.recoil -= dt; if (k.cheer > 0) k.cheer -= dt;
      const danger = near(k);
      if (danger && k.bout) this.part(k.bout, 'broken'); // shelter first, always
      if (!danger && k.s === EVIL && !(k.careUntil>g.time)) calm.push(k);
      if (k.state === 'hide') this.hide(k, danger, dt);
      else if (danger || k.state === 'flee') this.flee(k, danger, dt);
      else if(k.careUntil>g.time&&k.state==='play'){const w=g.units.find(u=>u.id===k.careBy&&u.care?.target===k);if(w)k.dir=Math.atan2(w.x-k.x,w.y-k.y);else k.careUntil=0;}
      else if (k.state === 'spar') { if (!k.bout || k.bout.over) { k.bout = null; k.state = 'play'; } continue; } // the referee below moves both sides of a bout
      else if (k.state === 'scatter' || k.state === 'recover') this.mend(k, dt);
      else { if (k.pluck < 1) k.pluck = Math.min(1, k.pluck + K.regain * dt); this.play(k, dt); }
    }
    for (const p of this.bouts) if (!p.over) this.referee(p, dt);
    this.bouts = this.bouts.filter(p => !p.over);
    if (g.time >= this.next) this.plan(calm, raid[EVIL]);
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
        k.leg = this.far(k, it); const [x, y] = k.route[k.leg];
        if (trot(g, k, x, y, K.run, dt) < 0.2) k.leg = (k.leg + 1) % k.route.length;
        return;
      }
    }
    const [x, y] = k.route[k.leg];
    if (trot(g, k, x, y, k.it ? K.run : K.walk, dt) < 0.2) k.leg = (k.leg + 1) % k.route.length;
  }
  // The child's own spot furthest from o (and not too far from the child).
  far(k, o) {
    let best = k.leg, bd = -1;
    k.route.forEach(([x, y], i) => { const d = Math.hypot(x - o.x, y - o.y) - Math.hypot(x - k.x, y - k.y) * 0.3; if (d > bd) { bd = d; best = i; } });
    return best;
  }
  tag(k, o) {
    const g = this.sim, t = g.time;
    k.it = false; o.it = true; o.stun = t + K.stun; o.noBack = k.id; o.noBackAt = t + K.noTagBack; o.tagged++; this.stats.tags++;
    g.emit('tag', { s: k.s, kid: o.id, by: k.id, x: (k.x + o.x) / 2, y: (k.y + o.y) / 2 });
  }

  // ---------- bouts: little skeletons spar ----------
  // A grown-up who may be dared: an off-duty Evil soldier standing easy (social.idle: rested, ranks at ease, wave not
  // due, no enemy in mind), unhurt, never a hero.
  sparrable(u) { return u.s === EVIL && GROWN.includes(u.type) && u.hp >= u.max * K.adultHp && this.sim.social.idle(u); }
  // Still fit to carry on: alive, still off duty, the muster not about to sound.
  fit(u) { const g = this.sim; return u.hp > 0 && !u.gone && g.units.includes(u) && g.social.free(u) && g.waveAt - g.time > 5; }
  plan(calm, raided) {
    const g = this.sim, t = g.time;
    this.next = t + this.span(K.sparEvery);
    if (raided || this.bouts.length) return; // one bout per town at a time; never while the town is threatened
    const ready = calm.filter(k => k.state === 'play' && !k.it && !k.bout && t >= k.sparAt && k.stun <= t && k.pluck >= K.ready);
    if (!ready.length) return;
    const a = ready[(this.dice() * ready.length) | 0], c = g.regionAt(a.x, a.y);
    let b = null, bd = K.adultNear;
    if (this.adults && !g.social.quiet && this.dice() < K.adultChance)
      for (const u of g.units) if (this.sparrable(u) && g.regionAt(u.x, u.y) === c) { const d = Math.hypot(u.x - a.x, u.y - a.y); if (d < bd) { bd = d; b = u; } }
    if (b) return this.dare(a, b, true);
    bd = K.sparNear;
    for (const o of ready) if (o !== a) { const d = Math.hypot(o.x - a.x, o.y - a.y); if (d < bd) { bd = d; b = o; } }
    if (b) this.dare(a, b, false);
  }
  dare(a, b, adult) {
    const t = this.sim.time, p = { kind: 'spar', id: ++this.bid, s: a.s, a, b, adult, phase: 'dare', at: t, until: t + K.dareTime,
      cd: [0.3, adult ? K.adultJab : 0.5], pluck: adult ? K.adultPluck : 1, over: false, why: null, winner: null }; // pluck: the grown-up's, for this bout only
    a.bout = p; a.state = 'spar';
    if (adult) { b.social = p; this.stats.adults++; } else { b.bout = p; b.state = 'spar'; }
    this.bouts.push(p); this.stats.bouts++;
    this.sim.emit('dare', { s: a.s, kid: a.id, adult, x: a.x, y: a.y, tx: b.x, ty: b.y });
    return p;
  }
  // Once a tick for a live bout: walk up, face off, trade play blows, and stop it the moment it should stop.
  referee(p, dt) {
    const g = this.sim, t = g.time, { a, b } = p;
    if (p.adult && !this.fit(b)) return this.part(p, 'broken');
    if (t >= p.until) return this.part(p, p.phase === 'dare' ? 'timeout' : 'draw');
    const reach = p.adult ? K.adultReach : K.reach;
    let d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d > reach) { // the challenger closes in; another skeleton steps up to meet them
      trot(g, a, b.x, b.y, K.run, dt);
      if (!p.adult) trot(g, b, a.x, a.y, K.walk, dt);
      d = Math.hypot(b.x - a.x, b.y - a.y);
    }
    a.dir = Math.atan2(b.x - a.x, b.y - a.y); b.dir = Math.atan2(a.x - b.x, a.y - b.y);
    if (d > reach * 1.2) return;
    if (p.phase === 'dare') { p.phase = 'spar'; p.until = t + K.sparTime; }
    p.cd[0] -= dt; p.cd[1] -= dt;
    if (p.cd[0] <= 0) this.blow(p, a, b, 0);
    if (!p.over && p.cd[1] <= 0) this.blow(p, b, a, 1);
  }
  blow(p, u, o, i) {
    const g = this.sim, grown = p.adult && i === 1;
    p.cd[i] = grown ? K.adultJab : this.span(K.jab);
    const hit = this.span(K.blow) * (grown ? K.pulled : 1);
    u.swing = grown ? 0.35 : 0.3;
    if (p.adult && i === 0) p.pluck -= hit; else { o.pluck -= hit; o.recoil = 0.3; }
    this.stats.blows++;
    g.emit('spar', { s: p.s, kid: (grown ? o : u).id, adult: p.adult, grown, x: (u.x + o.x) / 2, y: (u.y + o.y) / 2 }); // grown: the grown-up struck
    const left = p.adult && i === 0 ? p.pluck : o.pluck;
    if (left < K.yieldAt) this.yielded(p, o, u);
  }
  yielded(p, l, w) {
    const g = this.sim, t = g.time;
    const grown = p.adult ? p.b : null; p.winner = w; this.stats.yields++;
    g.emit('yield', { s: p.s, kid: (l === grown ? w : l).id, adult: p.adult, x: l.x, y: l.y });
    if (w !== grown) { w.wins++; w.cheer = 1.4; } // a skeleton's brag: drawn, counted, worth nothing
    this.part(p, 'yield');
    if (l !== grown) { l.state = 'scatter'; l.until = t + K.scatterTime; l.leg = this.far(l, w); }
  }
  // Ends a bout for good, from any cause, and leaves no reference to it behind on either side.
  part(p, why) {
    if (p.over) return;
    const g = this.sim, t = g.time; p.over = true; p.why = why;
    if (why === 'broken' || why === 'death') this.stats.broken++;
    for (const u of [p.a, p.b]) {
      if (u === p.a || !p.adult) { // a skeleton (the challenger always is)
        if (u.bout === p) u.bout = null;
        if (u.state === 'spar') u.state = 'play';
        u.sparAt = t + this.span(K.sparRest);
      } else { // the grown-up: back to the ranks or the work, rested a long while before another dare or duel
        if (u.social === p) u.social = null;
        u.socialAt = Math.max(u.socialAt || 0, t + this.span(K.adultRest));
      }
    }
    this.bouts = this.bouts.filter(q => q !== p);
  }
  // A skeleton that yielded: scatters to its far spot, then sits and gathers itself, then plays again.
  mend(k, dt) {
    const g = this.sim, t = g.time;
    if (k.state === 'scatter') {
      const [x, y] = k.route[k.leg];
      if (trot(g, k, x, y, K.run, dt) < 0.2) k.leg = (k.leg + 1) % k.route.length;
      if (t >= k.until) { k.state = 'recover'; k.until = t + K.recoverTime; }
      return;
    }
    k.pluck = Math.min(1, k.pluck + dt / K.recoverTime);
    if (t >= k.until) { k.state = 'play'; g.emit('rally', { s: k.s, kid: k.id, x: k.x, y: k.y }); }
  }
}
