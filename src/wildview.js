// Draws what wildlife.js simulates, with the same pen and batches as everything else: no textures, no assets.
// Origins are at the feet, facing +z. State kept here (face, nod) is cosmetic smoothing only.
import { WILD } from './wildlife.js';

const lerp = (a, b, t) => a + (b - a) * t;
const turnTo = (o, dir, k) => { const d = dir - (o.face ??= dir); o.face += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, k); return o.face; };
const DEER = [{ body: '#b0743f', belly: '#dcbc8c', dark: '#6b4226', rump: '#f6eeda', antler: '#eadcb4', spot: '#ecd9ae' }, { body: '#84706a', belly: '#ab9a90', dark: '#463836', rump: '#d9d2c6', antler: '#cfc8b6', spot: '#b3a69c' }];
const RABBIT = [{ body: '#b89c78', ear: '#d9a79a', dark: '#8a7257' }, { body: '#77706c', ear: '#a08880', dark: '#57504d' }];
const BIRDS = [[{ body: '#7a5a40', breast: '#e0582c', wing: '#4f3a2b', beak: '#e2ae46' }, { body: '#3f72c8', breast: '#f0a860', wing: '#2b4f96', beak: '#3a3340' }, { body: '#e0bb3a', breast: '#f6dd6a', wing: '#4a4034', beak: '#d9793a' }],
  [{ body: '#221f29', breast: '#2e2a37', wing: '#15131a', beak: '#9a94a0' }, { body: '#2b2630', breast: '#3b3340', wing: '#1b1820', beak: '#c9bfa8' }, { body: '#3a2b2e', breast: '#7a2a26', wing: '#1e181b', beak: '#9a94a0' }]];

export function drawDeer(p, a, x, y, z, dir, t, dt = 0.016) {
  const K = WILD.deer, grown = Math.min(1, a.age / K.grow), s = (0.5 + 0.5 * grown) * 1.4, run = a.moving === 2, C = DEER[a.bank];
  const ph = t * (run ? 15 : 7) + a.id, go = a.moving ? Math.sin(ph) : 0, bob = run ? Math.abs(Math.sin(ph)) * 0.12 : 0;
  const down = a.state === 'graze' && !a.moving && Math.sin(t * 0.45 + a.id * 2.1) > -0.35; // head to the grass, with a look round now and then
  const nod = a.nod = lerp(a.nod ?? 0.3, down ? 2.25 + Math.sin(t * 5 + a.id) * 0.06 : run ? 0.75 : a.state === 'hide' ? 0.12 : 0.3, Math.min(1, dt * 6));
  p.at(x, y + bob, z, dir, s, run ? Math.cos(ph) * 0.12 : 0);
  for (const [lx, lz] of [[-.08, .2], [.08, .2], [-.08, -.2], [.08, -.2]]) p.bend(lx, .36, lz, go * (run ? (lz > 0 ? 0.95 : -0.95) : (lx * lz > 0 ? 0.5 : -0.5))).box(0, -.18, 0, .06, .36, .07, C.dark);
  p.flat().box(0, .5, 0, .2, .24, .56, C.body).box(0, .4, 0, .16, .07, .46, C.belly).box(0, .54, -.29, .15, .15, .05, C.rump).box(0, .6, -.31, .06, .1, .05, run ? C.rump : C.dark);
  if (grown < 1) p.box(-.06, .625, .05, .04, .02, .1, C.spot).box(.05, .625, -.1, .04, .02, .1, C.spot).box(.06, .625, .16, .04, .02, .06, C.spot);
  p.bend(0, .56, .24, nod).box(0, .16, 0, .1, .34, .12, C.body).box(0, .36, .06, .13, .13, .22, C.body).box(0, .34, .18, .08, .07, .06, C.dark).box(-.09, .42, 0, .05, .09, .03, C.dark).box(.09, .42, 0, .05, .09, .03, C.dark);
  if (a.male && grown >= 1) for (const j of [-1, 1]) p.box(j * .08, .52, .0, .03, .2, .03, C.antler, 0, 0, -j * .45).box(j * .15, .6, .0, .03, .14, .03, C.antler, 0, 0, j * .2).box(j * .12, .55, .05, .03, .03, .1, C.antler);
  p.flat();
}
export function drawRabbit(p, a, x, y, z, dir, t) {
  const grown = Math.min(1, a.age / WILD.rabbit.grow), s = (0.6 + 0.4 * grown) * 1.3, run = a.moving === 2, C = RABBIT[a.bank];
  const ph = t * (run ? 17 : 10) + a.id, hop = a.moving ? Math.abs(Math.sin(ph)) * (run ? 0.17 : 0.1) : 0;
  const up = !a.moving && (a.state === 'hide' || Math.sin(t * 0.7 + a.id * 1.7) > 0.55); // sits up to listen
  p.at(x, y + hop, z, dir, s, a.moving ? -Math.cos(ph) * 0.25 : 0);
  p.box(-.06, .03, -.02, .05, .06, .16, C.dark).box(.06, .03, -.02, .05, .06, .16, C.dark).put('blob', 0, .1, -.14, .09, .09, .09, '#f6f1e4');
  p.bend(0, .07, -.08, up ? -0.6 : 0).put('blob', 0, .07, .08, .18, .18, .27, C.body).put('blob', 0, .17, .2, .14, .14, .15, C.body).box(0, .15, .275, .05, .04, .03, C.dark);
  for (const j of [-1, 1]) p.box(j * .04, .31, .16, .04, .18, .045, C.ear, run ? -1.1 : -0.15, 0, -j * 0.12);
  p.flat();
}
export function drawBird(p, b, x, y, z, dir, t) {
  const C = BIRDS[b.bank][b.id % 3], fly = b.state === 'fly' && b.grip < 0.95, flap = fly ? Math.sin(t * 24 + b.id) * 0.95 : 0;
  const dip = !fly && b.state === 'forage' && b.peck > 0 ? Math.max(0, Math.sin(t * 11 + b.id)) * 0.07 : 0, hop = b.moving === 1 ? Math.abs(Math.sin(t * 15 + b.id)) * 0.05 : 0;
  p.at(x, y + hop, z, dir, 1.25, fly ? -0.15 : 0);
  p.put('blob', 0, .09, 0, .12, .12, .19, C.body).box(0, .075, .05, .085, .07, .09, C.breast).box(0, .16 - dip, .09 + dip * .5, .085, .085, .085, C.body).box(0, .15 - dip * 1.3, .15 + dip * .5, .03, .03, .05, C.beak).box(0, .1, -.14, .07, .025, .13, C.wing, fly ? 0 : 0.45);
  if (fly) for (const j of [-1, 1]) p.bend(j * .05, .12, 0, 0, 0, j * flap).box(j * .14, 0, 0, .26, .02, .14, C.wing);
  else p.box(-.065, .1, -.01, .03, .08, .16, C.wing).box(.065, .1, -.01, .03, .08, .16, C.wing).box(-.03, .015, 0, .015, .04, .015, '#3a2f2a').box(.03, .015, 0, .015, .04, .015, '#3a2f2a');
  p.flat();
}
// surface: height of the water. A swimming fish is only a dark shape under it.
export function drawFish(p, f, x, alt, z, t, surface, night) {
  if (!f.jump) { p.at(x, surface + 0.015, z, f.dir + Math.sin(t * 5 + f.id) * 0.15).put('flat', 0, 0, 0, .09, .01, .26, night > 0.5 ? '#0a1430' : '#1a3161').put('flat', 0, 0, -.17, .05, .01, .1, night > 0.5 ? '#0a1430' : '#1a3161'); return; }
  const k = Math.min(1, f.jump.k), rise = Math.cos(k * Math.PI) * 0.85 * Math.PI / f.jump.dur;
  p.at(x, surface + alt, z, f.dir, 1.45, -Math.atan2(rise, 1.6));
  p.box(0, 0, 0, .08, .15, .34, '#b9c4cf').box(0, .065, 0, .06, .04, .3, '#4f7186').box(0, -.055, .02, .07, .04, .26, '#eef2f4').box(0, 0, -.22 , .03, .17, .1, '#4f7186', 0, Math.sin(t * 30) * 0.5).box(0, .1, -.02, .02, .06, .1, '#4f7186').box(.045, .02, .12, .01, .03, .03, '#1b1a22').box(-.045, .02, .12, .01, .03, .03, '#1b1a22');
}

export function drawWildlife(view, wild, p, alpha, dt, t, lamps) {
  const SURFACE = -0.3, night = view.night || 0;
  for (const a of wild.prey) {
    const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha), dir = turnTo(a, a.dir, dt * 10);
    if (a.kind === 'deer') drawDeer(p, a, x, 0, z, dir, t, dt); else drawRabbit(p, a, x, 0, z, dir, t);
  }
  for (const b of wild.birds) {
    let x = lerp(b.px, b.x, alpha), z = lerp(b.py, b.y, alpha), y = lerp(b.palt, b.alt, alpha);
    const top = b.grip > 0 && view.tops && view.tops.get(b.perch); // settle onto the tree as it is actually drawn
    if (top) { x = lerp(x, top[0], b.grip); y = lerp(y, top[1], b.grip); z = lerp(z, top[2], b.grip); }
    drawBird(p, b, x, y, z, turnTo(b, b.dir, dt * 10), t);
  }
  for (const f of wild.fish) drawFish(p, f, lerp(f.px, f.x, alpha), Math.max(0, lerp(f.palt, f.alt, alpha)), lerp(f.py, f.y, alpha), t, SURFACE, night);
  for (const r of wild.ripples) {
    const k = r.age / r.life, rad = 0.12 + r.age * 0.5, th = 0.012 + 0.05 * (1 - k), c = night > 0.5 ? '#3d5a86' : k < 0.5 ? '#b5d6f4' : '#7fa9da';
    p.at(r.x, SURFACE + 0.012, r.y);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; p.put('flat', Math.cos(a) * rad, 0, Math.sin(a) * rad, rad * 0.83, 0.01, th, c, 0, -a - Math.PI / 2); }
  }
}

export function wildEvent(view, e) {
  if (e.type === 'splash') view.burst(5, e.x, 0.06, e.y, 1.2, { c: '#cfe6ff', life: 0.4, size: 0.07 });
}
