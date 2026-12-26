// Draws what wildlife.js simulates, with the same pen and batches as everything else: no textures, no assets.
// Origins are at the feet, facing +z. State kept here (face, nod) is cosmetic smoothing only.
import { WILD, SPIT } from './wildlife.js';
import { alpineWaterLevel } from './map.js';
import { landActorSupportY } from './ground.js';

const lerp = (a, b, t) => a + (b - a) * t;
const turnTo = (o, dir, k) => { const d = dir - (o.face ??= dir); o.face += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, k); return o.face; };
const DEER = [{ body: '#b0743f', belly: '#dcbc8c', dark: '#6b4226', rump: '#f6eeda', antler: '#eadcb4', spot: '#ecd9ae' }, { body: '#84706a', belly: '#ab9a90', dark: '#463836', rump: '#d9d2c6', antler: '#cfc8b6', spot: '#b3a69c' }];
// Evil's giant beetle: near-black segmented chitin, copper elytra with raised ridges and a sheen that shifts green to violet.
const BEETLE = { shell: '#272130', plate: '#3a3245', belly: '#1d1824', band: '#2e2738', leg: '#16131b', joint: '#4a3f57', elytra: '#7c4a22', edge: '#5a3318', ridge: '#c8843c', sheen: ['#3f9a86', '#7b5bbb'], eye: '#d2451e', horn: '#2f2838', flesh: '#b98a3e', fat: '#e3cf8a' };
// Legs front to back: hip z and how far the foot reaches forward (+) or back (-) when standing.
const BEETLE_LEGS = [[0.15, 0.55], [0.03, 0.05], [-0.1, -0.5]];
const BEETLE_HIP = 0.155; // hip height: femur, knee and tibia reach exactly down to the ground from here
const RABBIT = [{ body: '#b89c78', ear: '#d9a79a', dark: '#8a7257' }, { body: '#77706c', ear: '#a08880', dark: '#57504d' }];
const BIRDS = [[{ body: '#7a5a40', breast: '#e0582c', wing: '#4f3a2b', beak: '#e2ae46' }, { body: '#3f72c8', breast: '#f0a860', wing: '#2b4f96', beak: '#3a3340' }, { body: '#e0bb3a', breast: '#f6dd6a', wing: '#4a4034', beak: '#d9793a' }],
  [{ body: '#221f29', breast: '#2e2a37', wing: '#15131a', beak: '#9a94a0' }, { body: '#2b2630', breast: '#3b3340', wing: '#1b1820', beak: '#c9bfa8' }, { body: '#3a2b2e', breast: '#7a2a26', wing: '#1e181b', beak: '#9a94a0' }]];

export function drawDeer(p, a, x, y, z, dir, t, dt = 0.016) {
  const K = WILD.deer, grown = Math.min(1, a.age / K.grow), s = (0.5 + 0.5 * grown) * 1.4, run = a.moving === 2, C = DEER[a.homeSide ?? a.bank];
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
// Six legs in an alternating tripod: front and back on one side with the middle on the other plant while the other three
// swing forward, lifted clear. A planted foot always ends on the ground, so the body never floats or sinks.
export function drawBeetle(p, a, x, y, z, dir, t, dt = 0.016) {
  const K = WILD.beetle, grown = Math.min(1, a.age / K.grow), s = (0.5 + 0.5 * grown) * 1.4, run = a.moving === 2, C = BEETLE;
  const ph = t * (run ? 16 : 8) + a.id, amp = a.moving ? (run ? 0.42 : 0.3) : 0;
  const down = a.state === 'graze' && !a.moving && Math.sin(t * 0.45 + a.id * 2.1) > -0.35; // mandibles to the leaf litter
  const nod = a.nod = lerp(a.nod ?? 0, down ? 0.32 + Math.sin(t * 5 + a.id) * 0.04 : a.state === 'hide' ? -0.05 : 0, Math.min(1, dt * 6));
  p.at(x, y, z, dir, s);
  BEETLE_LEGS.forEach(([hz, reach], i) => {
    for (const j of [-1, 1]) {
      const k = ph + ((i + (j > 0 ? 1 : 0)) % 2) * Math.PI, fwd = reach + amp * Math.sin(k), lift = a.moving ? Math.max(0, Math.cos(k)) * (run ? 0.06 : 0.04) : 0;
      p.bend(j * 0.1, BEETLE_HIP + lift, hz, 0, -j * fwd, 0)
        .box(j * 0.08, 0.035, 0, 0.17, 0.035, 0.04, C.leg, 0, 0, j * 0.4) // femur, up and out
        .box(j * 0.16, 0.066, 0, 0.045, 0.045, 0.045, C.joint) // knee
        .box(j * 0.19, -0.04, 0, 0.03, 0.23, 0.03, C.leg, 0, 0, j * 0.27) // tibia, down and out to the ground
        .box(j * 0.232, -0.142, 0, 0.05, 0.02, 0.025, C.leg); // claw
    }
  });
  p.flat();
  // Underside: three abdominal plates, banded so the segments read from the side.
  [[-0.05, 0.24, C.belly], [-0.15, 0.22, C.band], [-0.25, 0.17, C.belly], [-0.33, 0.1, C.band]].forEach(([bz, bw, c]) => p.box(0, 0.16, bz, bw, 0.07, 0.095, c));
  // Elytra: two domed copper wing cases with ridges, a dark seam and a shifting sheen.
  const sheen = C.sheen[Math.sin(t * 0.8 + a.id + dir * 2) > 0 ? 0 : 1];
  for (const j of [-1, 1]) {
    p.box(j * 0.066, 0.24, -0.11, 0.13, 0.1, 0.42, C.elytra).box(j * 0.06, 0.296, -0.11, 0.1, 0.03, 0.36, C.elytra).box(j * 0.128, 0.21, -0.11, 0.014, 0.05, 0.4, C.edge);
    p.box(j * 0.035, 0.314, -0.11, 0.014, 0.012, 0.34, C.ridge).box(j * 0.1, 0.292, -0.11, 0.014, 0.012, 0.32, C.ridge).box(j * 0.07, 0.313, -0.15, 0.03, 0.006, 0.22, sheen);
  }
  p.box(0, 0.23, -0.34, 0.17, 0.07, 0.08, C.elytra).box(0, 0.302, -0.11, 0.012, 0.02, 0.4, C.shell);
  // Pronotum: the armoured plate behind the head.
  p.box(0, 0.22, 0.14, 0.25, 0.13, 0.16, C.shell).box(0, 0.29, 0.13, 0.2, 0.03, 0.13, C.plate).box(0, 0.25, 0.22, 0.2, 0.06, 0.03, C.plate);
  // Head on a neck pivot: eyes, mandibles (great curved jaws on a grown male) and small clubbed antennae.
  const flick = a.moving ? 0 : Math.sin(t * 3 + a.id) * 0.15;
  p.bend(0, 0.2, 0.2, nod).box(0, -0.01, 0.07, 0.15, 0.1, 0.1, C.shell).box(-0.065, 0.01, 0.09, 0.025, 0.035, 0.035, C.eye).box(0.065, 0.01, 0.09, 0.025, 0.035, 0.035, C.eye);
  for (const j of [-1, 1]) {
    if (a.male && grown >= 1) p.box(j * 0.06, -0.01, 0.18, 0.03, 0.035, 0.16, C.horn, -0.25, j * 0.3).box(j * 0.035, 0.01, 0.25, 0.025, 0.025, 0.05, C.horn, 0, -j * 0.6);
    else p.box(j * 0.045, -0.04, 0.14, 0.025, 0.025, 0.08, C.horn, 0, -j * 0.4);
    p.box(j * 0.06, 0.05, 0.14, 0.015, 0.015, 0.09, C.leg, -0.5 + flick, j * 0.6).box(j * 0.09, 0.075, 0.18, 0.03, 0.025, 0.03, C.joint);
  }
  p.flat();
}
export function drawRabbit(p, a, x, y, z, dir, t) {
  const grown = Math.min(1, a.age / WILD.rabbit.grow), s = (0.6 + 0.4 * grown) * 1.3, run = a.moving === 2, C = RABBIT[a.homeSide ?? a.bank];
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
// Species-specific fish silhouettes are drawn as a subtle optical proxy at the
// opaque water shader's surface. The actual fish meshes swim below it and only
// their fins/back break the surface during the simulation's brief surface phase.
const FISH = {
  salmon: { shadow:'#284955',deep:'#203747',body:'#9fafb2',belly:'#d6d2c2',back:'#536d72',fin:'#687d7b',line:'#bd8186',wake:'#80b5bb' },
  catfish: { shadow:'#35433b',deep:'#26372d',body:'#5b6250',belly:'#98927a',back:'#323c38',fin:'#414d44',line:'#847967',wake:'#838e62' }
};
const clamp01=x=>Math.max(0,Math.min(1,x));
export function drawFish(p,f,x,alt,z,t,surface,night,intensity=f.surface||0) {
  const evil=f.species==='catfish'||(f.species==null&&f.channel===1),C=evil?FISH.catfish:FISH.salmon;
  const s=clamp01(intensity), hook=!!f.hook, phase=t*(hook?18:7)+f.id*.71;
  const wag=Math.sin(phase)*(hook?.64:.24),yaw=(f.dir||0)+Math.sin(phase*.65)*.08;
  const scale=evil?1.18:1.34;
  // Keep shadow aligned with the actual fish; no launch height or detached silhouette.
  p.at(x,surface+.006,z,yaw,scale);
  const shadow=night>.5?C.deep:C.shadow;
  if(evil){
    p.put('flat',0,0,.11,.18,.006,.25,shadow).put('flat',0,0,-.075,.13,.006,.21,shadow)
      .put('flat',0,0,-.22,.06,.006,.13,shadow);
    p.bend(0,0,-.23,0,wag).put('flat',0,0,-.065,.15,.007,.095,shadow).flat();
    // Lateral whiskers make the rounded catfish profile recognisable even under murk.
    for(const side of [-1,1])p.put('flat',side*.107,0,.205,.016,.007,.12,shadow,0,side*.82);
  }else{
    p.put('flat',0,0,.02,.11,.006,.30,shadow).put('flat',0,0,.18,.078,.006,.10,shadow)
      .put('flat',0,0,-.174,.055,.006,.12,shadow);
    p.bend(0,0,-.23,0,wag).put('flat',-.037,0,-.045,.082,.007,.083,shadow,0,-.38)
      .put('flat',.037,0,-.045,.082,.007,.083,shadow,0,.38).flat();
  }
  if(!hook&&s<=.015){p.flat();return;} // the buried mesh cannot contribute visible pixels
  // Model origin is never airborne while free-swimming. At s=0 the entire fish
  // lies below the opaque surface; at s=1 the dorsal line and fins just emerge.
  const depth=Number.isFinite(alt)?Math.min(0,alt):-.2;
  const buried=Math.min(-.20,depth),near=Math.max(-.06,Math.min(-.025,depth));
  const bodyY=hook?surface+.016+Math.abs(Math.sin(phase))*.022:surface+lerp(buried,near,s);
  p.at(x,bodyY,z,yaw,scale,hook?Math.sin(phase)*.25:Math.sin(phase*.5)*.018*s);
  if(evil){
    // A flat, blunt head, long tapering body, tiny top-set eyes and moustache barbels.
    p.put('blob',0,-.02,-.025,.145,.105,.31,C.body)
      .put('blob',0,.008,.14,.19,.075,.19,C.back)
      .put('blob',0,-.034,.16,.16,.062,.145,C.belly)
      .box(0,-.006,.228,.11,.018,.022,C.back)
      .put('blob',0,-.025,-.207,.068,.075,.15,C.body);
    for(const side of [-1,1]){
      p.box(side*.064,.035,.158,.026,.021,.027,'#282737')
        .box(side*.076,-.002,.215,.018,.015,.14,C.line,0,side*.93)
        .box(side*.104,-.012,.156,.012,.014,.105,C.line,0,side*1.20)
        .box(side*.09,-.018,.012,.09,.022,.12,C.fin,0,side*.23,side*-.25);
    }
    p.box(0,.037,-.065,.031,.082,.12,C.fin,-.38);
    p.bend(0,-.018,-.23,0,wag).put('blob',0,0,-.065,.145,.095,.095,C.fin)
      .box(0,.036,-.083,.105,.025,.075,C.back).flat();
  }else{
    // Streamlined salmon flanks with a soft pink lateral stripe (not a red jumper),
    // a narrow silver snout, pectoral fins and distinctly forked tail.
    p.put('blob',0,0,.018,.102,.125,.32,C.body)
      .put('blob',0,.004,.162,.083,.09,.135,C.body)
      .put('blob',0,-.043,.035,.088,.05,.26,C.belly)
      .box(0,.052,.014,.065,.032,.28,C.back)
      .box(0,.013,-.18,.056,.075,.145,C.body);
    for(const side of [-1,1]){
      p.box(side*.049,.005,.03,.011,.021,.22,C.line)
        .box(side*.036,.018,.188,.014,.02,.024,'#26242b')
        .box(side*.058,-.021,.063,.071,.017,.102,C.fin,0,side*.34,side*.30);
    }
    p.box(0,.075,-.038,.022,.095,.112,C.fin,-.31);
    p.bend(0,.007,-.235,0,wag)
      .box(0,.042,-.056,.029,.092,.125,C.fin,.45)
      .box(0,-.041,-.056,.029,.091,.125,C.fin,-.45).flat();
  }
  // A small, tapered wake stays at the real water plane. Its width grows from zero
  // as the fish approaches the surface and vanishes smoothly when it dives.
  const w=hook?1:s;
  if(w>.015){
    p.at(x,surface+.012,z,yaw,scale);
    for(const side of [-1,1]){
      p.put('flat',side*(.085+.035*w),0,-.05,.014*w,.006,.20*w,C.wake,0,side*.20)
        .put('flat',side*(.13+.052*w),0,-.195,.011*w,.005,.16*w,C.wake,0,side*.46);
    }
    if(w>.35)p.put('flat',0,0,-.36,.10*w,.005,.028*w,C.wake);
  }
  p.flat();
}

// What the hunter left: the animal on its side with the arrow in it, less of it as it is butchered.
export function drawCarcass(p, c, life, y=0) {
  const C = c.kind === 'deer' ? DEER[c.homeSide ?? c.bank] : c.kind === 'beetle' ? BEETLE : RABBIT[c.homeSide ?? c.bank], k = 0.45 + 0.55 * c.meat / c.full, fade = Math.min(1, Math.max(0.2, (life - c.age) / 12));
  if (c.kind === 'beetle') { // on its back, domed shell to the ground, legs curled up; butchering prises the wing cases apart
    const open = (1 - c.meat / c.full) * 0.07;
    p.at(c.x, y, c.y, c.dir, 1.4 * fade);
    for (const j of [-1, 1]) p.box(j * (0.066 + open), 0.07, -0.11, 0.13, 0.12, 0.42, C.elytra).box(j * (0.128 + open), 0.1, -0.11, 0.014, 0.06, 0.4, C.edge).box(j * (0.07 + open), 0.025, -0.11, 0.1, 0.03, 0.36, C.ridge);
    [[-0.05, 0.24, C.belly], [-0.15, 0.22, C.band], [-0.25, 0.17, C.belly]].forEach(([bz, bw, col]) => p.box(0, 0.16, bz, bw * k, 0.05, 0.095, col));
    p.box(0, 0.1, 0.14, 0.25, 0.14, 0.16, C.shell).box(0, 0.08, 0.27, 0.15, 0.1, 0.1, C.shell);
    for (const j of [-1, 1]) p.box(j * 0.05, 0.06, c.male ? 0.38 : 0.34, 0.03, 0.03, c.male ? 0.16 : 0.08, C.horn, 0, -j * 0.3);
    BEETLE_LEGS.forEach(([hz], i) => { for (const j of [-1, 1]) p.bend(j * 0.1, 0.17, hz, 0, 0, -j * (0.3 + i * 0.12)).box(j * 0.02, 0.07, 0, 0.03, 0.14, 0.03, C.leg).box(-j * 0.01, 0.16, 0, 0.03, 0.1, 0.03, C.leg, 0, 0, j * 0.9); });
    p.flat();
    if (k < 0.99) p.box(0, 0.14, -0.12, 0.04 + open * 2, 0.06, 0.28, C.flesh).box(0, 0.175, -0.05, 0.03 + open, 0.02, 0.1, C.fat);
  } else if (c.kind === 'deer') {
    p.at(c.x, y, c.y, c.dir, 1.4 * fade).box(0, .11, 0, .24 * k + .06, .2, .56, C.body).box(.02, .2, 0, .16 * k, .04, .44, C.belly).box(0, .1, -.29, .15, .15, .05, C.rump).box(0, .09, .4, .12, .12, .3, C.body, 0, .5).box(.1, .08, .56, .12, .11, .2, C.body);
    for (const lz of [.2, -.2]) p.box(.24, .05, lz, .36, .06, .06, C.dark, 0, lz > 0 ? .3 : -.3);
    if (c.male) p.box(.16, .12, .68, .03, .03, .2, C.antler, 0, .6).box(.04, .12, .7, .03, .03, .2, C.antler, 0, -.4);
    if (k < 0.99) p.box(-.02, .17, -.06, .2, .1, .2, '#8f3422').box(0, .2, .05, .03, .1, .03, '#efe6cf');
  } else p.at(c.x, y, c.y, c.dir, 1.6 * fade).put('blob', 0, .07, 0, .2, .13, .3, C.body).put('blob', .03, .06, .18, .13, .11, .15, C.body).box(.06, .04, .3, .04, .03, .16, C.ear).put('blob', 0, .07, -.17, .08, .08, .08, '#f6f1e4');
  p.box(0, .34, 0, .03, .5, .03, '#e6cb95', .3, 0, .25).box(-.06, .56, .07, .1, .1, .03, '#f6f4ea', .3, 0, .25); // the arrow
}
// A cooking fire with the meat turning over it. sp.turn only advances while the fire is fed, so a spit that is out stands still.
export function drawSpit(view, p, sp, dt, t, lamps, y=0) {
  const m = Math.min(1, sp.raw / SPIT.cap), h = sp.heat, night = view.night || 0, lick = 0.75 + 0.25 * Math.sin(t * 13 + sp.id) * Math.sin(t * 7.3 + sp.id * 2);
  p.at(sp.x, y, sp.y,0,sp.island?1.28:1); // larger shared arena cooking pits, not decorative fake fires
  for (let i = 0; i < 7; i++) { const a = i * 0.898 + sp.id; p.box(Math.cos(a) * .34, .05, Math.sin(a) * .3, .15, .1 + (i % 2) * .04, .14, i % 3 ? '#77716a' : '#5d5852', 0, a); }
  p.box(0, .06, 0, .44, .08, .09, '#3b2a20', 0, .5).box(0, .08, 0, .42, .08, .09, h > 0.3 ? '#2a1c16' : '#5a3a26', 0, -.7);
  for (const j of [-1, 1]) p.box(j * .5, .3, 0, .06, .6, .06, '#5a3a22').box(j * .5, .62, .05, .05, .12, .05, '#5a3a22', .5).box(j * .5, .62, -.05, .05, .12, .05, '#5a3a22', -.5);
  p.box(0, .58, 0, 1.22, .035, .035, '#2f2a2e').box(.64, .58, 0, .04, .16, .04, '#2f2a2e').box(.68, .5, 0, .1, .04, .04, '#5a3a22');
  if (m > 0) { const w = .22 + .4 * m; p.bend(0, .58, 0, sp.turn).put('blob', 0, 0, 0, w, .24, .24, '#8f3422').box(0, .09, 0, w * .7, .07, .13, '#c8694a').box(0, -.09, .02, w * .6, .06, .12, '#5d2416').box(w * .5, 0, .05, .12, .06, .06, '#efe6cf').box(-w * .5, 0, -.05, .1, .06, .06, '#b8552f'); p.flat(); }
  if (h > 0.04) {
    if(sp.island){ // visible tongues around the real skewer, grounded in its paid fuel and heat
      for(const z of [-.16,.16])p.glow(z*.3,.25+h*.13*lick,z,.16*h,.35*h*lick+.05,.16*h,'#ff8528').glow(z*.3,.19+h*.06,z,.08*h,.2*h+.04,.08*h,'#ffe071');
    }
    p.glow(0, .14 + .1 * h * lick, 0, .3 * h, .2 * h * lick + .06, .3 * h, '#ff7a22').glow(.03, .18 + .12 * h * lick, .02, .15 * h, .26 * h * lick, .15 * h, '#ffd05a');
    if (Math.random() < dt * 5 * h) view.bit({ x: sp.x + (Math.random() - .5) * .25, y: y+.25, z: sp.y + (Math.random() - .5) * .2, vy: 1.1, life: 0.45, c: Math.random() < .5 ? '#ffc23a' : '#ff6a1c', k: 'glow', size: 0.09 });
    if (Math.random() < dt * 3.2 * h) view.bit({ x: sp.x + (Math.random() - .5) * .2, y: y+.8, z: sp.y - .1, vy: .75, vx: .22, life: 2, c: m > 0 ? '#b8b2b6' : '#8d8890', size: 0.15 });
    lamps.push({ x: sp.x, y: y+.7, z: sp.y + .5, c: '#ff8a3a', power: h * (1.5 + night * 8) * lick });
  }
}

export function drawWildlife(view, wild, p, alpha, dt, t, lamps) {
  const surface=z=>-.3+alpineWaterLevel(z)+(view.water?.position.y||0), night = view.night || 0;
  for (const a of wild.prey) {
    const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha), dir = turnTo(a, a.dir, dt * 10);
    const y=landActorSupportY(view.sim,x,z,view.unitGroundSampler);
    if (a.kind === 'deer') drawDeer(p, a, x, y, z, dir, t, dt); else if (a.kind === 'beetle') drawBeetle(p, a, x, y, z, dir, t, dt); else drawRabbit(p, a, x, y, z, dir, t);
  }
  for (const b of wild.birds) {
    let x = lerp(b.px, b.x, alpha), z = lerp(b.py, b.y, alpha), y = lerp(b.palt, b.alt, alpha);
    const top = b.grip > 0 && view.tops && view.tops.get(b.perch); // settle onto the tree as it is actually drawn
    if (top) { x = lerp(x, top[0], b.grip); y = lerp(y, top[1], b.grip); z = lerp(z, top[2], b.grip); }
    drawBird(p, b, x, y, z, turnTo(b, b.dir, dt * 10), t);
  }
  for(const f of wild.fish){
    const z=lerp(f.py,f.y,alpha),rise=lerp(f.psurface??f.surface??0,f.surface??0,alpha);
    drawFish(p,f,lerp(f.px,f.x,alpha),Math.min(0,lerp(f.palt??f.alt,f.alt,alpha)),z,t,surface(z),night,rise);
  }
  for (const c of wild.carcasses) drawCarcass(p,c,150,landActorSupportY(view.sim,c.x,c.y,view.unitGroundSampler));
  for (const f of wild.feasts || []) if (f?.meat>0) {
    const u=f.u,x=lerp(u.px??u.x,u.x,alpha),z=lerp(u.py??u.y,u.y,alpha);
    p.at(x,landActorSupportY(view.sim,x,z,view.unitGroundSampler),z,u.dir).box(0,.75,-.27,.38,.28,.20,'#8f3422').box(0,.81,-.3,.22,.1,.12,'#c8694a').box(.22,.76,-.27,.13,.07,.07,'#efe6cf');
  }
  for(const sp of wild.islandHearths||[])if(!wild.spits.some(p=>p.island&&p.s===sp.s&&!p.gone))drawSpit(view,p,sp,dt,t,lamps,landActorSupportY(view.sim,sp.x,sp.y,view.unitGroundSampler));
  for (const sp of wild.spits) drawSpit(view,p,sp,dt,t,lamps,landActorSupportY(view.sim,sp.x,sp.y,view.unitGroundSampler));
  for (const a of wild.arrows) { // the same arrow the archers loose
    const k = Math.min(1, (a.age + alpha * 0.05) / a.life), len = Math.hypot(a.tx - a.x0, a.ty - a.y0) || 1;
    const start=landActorSupportY(view.sim,a.x0,a.y0,view.unitGroundSampler),end=landActorSupportY(view.sim,a.tx,a.ty,view.unitGroundSampler);
    p.at(lerp(a.x0, a.tx, k), lerp(0.9, 0.35, k) + lerp(start,end,k) + Math.sin(k * Math.PI) * 0.5, lerp(a.y0, a.ty, k), Math.atan2(a.tx - a.x0, a.ty - a.y0), 1, -Math.atan2(-0.55 + end-start + Math.cos(k * Math.PI) * Math.PI * 0.5, len));
    p.put('flat', 0, 0, 0, .06, .06, .55, '#e6cb95').put('flat', 0, 0, .28, .1, .1, .12, '#f6f4ea');
  }
  for (const r of wild.ripples) {
    const k = r.age / r.life, rad = 0.12 + r.age * 0.5, th = 0.012 + 0.05 * (1 - k), c = night > 0.5 ? '#3d5a86' : k < 0.5 ? '#b5d6f4' : '#7fa9da';
    p.at(r.x, surface(r.y)+.027, r.y);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; p.put('flat', Math.cos(a) * rad, 0, Math.sin(a) * rad, rad * 0.83, 0.01, th, c, 0, -a - Math.PI / 2); }
  }
}

export function wildEvent(view, e) {
  if (e.type === 'splash') view.burst(5, e.x, alpineWaterLevel(e.y)+0.06, e.y, 1.2, { c: '#cfe6ff', life: 0.4, size: 0.07 });
  else if (e.type === 'cast' || e.type === 'bite') view.burst(e.type === 'bite' ? 6 : 3, e.x, alpineWaterLevel(e.y)-.2, e.y, 1.1, { c: '#cfe6ff', life: 0.35, size: 0.06 }); // the float goes in; a fish takes it
  else if (e.type === 'catch') view.burst(8, e.x, alpineWaterLevel(e.y)-.1, e.y, 1.6, { c: e.s ? '#8fa0a8' : '#e6f2ff', life: 0.5, size: 0.07 });
  else if (e.type === 'fishLanded') view.burst(5, e.x, 0.8, e.y, 1.2, { c: e.s ? '#4a4f3a' : '#b9c4cf', life: 0.45, size: 0.08 });
  else if (e.type === 'struck') view.burst(e.kill ? 7 : 4, e.x, 0.5, e.y, 1.6, { c: e.kill ? '#b03a2a' : '#e6cb95', life: 0.4, size: 0.08 });
  else if (e.type === 'butcher') view.burst(2, e.x, 0.3, e.y, 1.1, { c: '#b8552f', life: 0.35, size: 0.07 });
  else if (e.type === 'spitted') view.burst(6, e.x, 0.6, e.y, 1.3, { c: '#ffc23a', k: 'glow', life: 0.4, size: 0.07 });
  else if (e.type === 'spit') view.burst(8, e.x, 0.2, e.y, 1.5, { c: '#cba56b', life: 0.5, size: 0.09 });
}
