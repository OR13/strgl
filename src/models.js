// Everything on the battlefield is built from instanced boxes, cones, drums and
// blobs. A "pen" places parts relative to a unit or building origin.
import * as THREE from '../vendor/three.module.js';
import { GOOD } from './data.js';

const colors = new Map();
export const col = h => { let c = colors.get(h); if (!c) colors.set(h, c = new THREE.Color(h)); return c; };
const roofMixes=new Map();
function roofMix(a,b,k){const key=a+":"+b+":"+k;if(!roofMixes.has(key))roofMixes.set(key,"#"+new THREE.Color(a).lerp(new THREE.Color(b),k).getHexString());return roofMixes.get(key);}
const WHITE = new THREE.Color(1.1, 1.05, 0.95), tmp = new THREE.Color();

export class Batch {
  constructor(scene, geo, mat, max, shadow = true) {
    this.m = new THREE.InstancedMesh(geo, mat, max); this.max = max; this.n = 0; this.dropped = 0; this.overflowWarned = false;
    this.m.setColorAt(0, col('#ffffff')); this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.m.castShadow = shadow; this.m.receiveShadow = shadow; this.m.frustumCulled = false; this.m.count = 0;
    scene.add(this.m);
  }
  add(mat, c) { if (this.n >= this.max) { this.dropped++; return; } mat.toArray(this.m.instanceMatrix.array, this.n * 16); c.toArray(this.m.instanceColor.array, this.n * 3); this.n++; }
  flush() {
    this.m.count = this.n;
    for (const [a, k] of [[this.m.instanceMatrix, 16], [this.m.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * k); a.needsUpdate = true; }
    this.n = 0; this.dropped = 0;
  }
}

export function makeBatches(scene, max, boxMax = max) {
  const lit = new THREE.MeshLambertMaterial({ flatShading: true }), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.9, 1.9) }), flat = new THREE.MeshBasicMaterial();
  const cone = new THREE.ConeGeometry(0.7071, 1, 4); cone.rotateY(Math.PI / 4);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const crystal = new THREE.MeshLambertMaterial({ transparent: true, opacity: .76, depthWrite: false });
  return {
    box: new Batch(scene, cube, lit, boxMax),
    crystal: new Batch(scene, cube, crystal, Math.min(64, max >> 1), false),
    pyr: new Batch(scene, cone, lit, max >> 1),
    cone: new Batch(scene, new THREE.ConeGeometry(0.5, 1, 7), lit, max >> 1),
    drum: new Batch(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 8), lit, max >> 1),
    blob: new Batch(scene, new THREE.IcosahedronGeometry(0.5, 0), lit, max >> 1),
    glow: new Batch(scene, new THREE.BoxGeometry(1, 1, 1), glow, max >> 1, false),
    flat: new Batch(scene, new THREE.BoxGeometry(1, 1, 1), flat, max >> 1, false),
  };
}

// Late naturally grown towns share the lit box pool with both armies. The
// 7,000-box allocation silently dropped body parts (8,987 requested in a
// real full match). Reserve 14,000 boxes once, leaving the other seven
// batch capacities unchanged: no extra draws or per-frame allocations.
export function makeDynamicBatches(scene) {
  return makeBatches(scene, 7000, 14000);
}

export class Pen {
  constructor(b) {
    this.b = b; this.base = new THREE.Matrix4(); this.joint = new THREE.Matrix4(); this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.flash = 0;
  }
  at(x, y, z, ry = 0, s = 1, rx = 0) {
    this.base.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, 0, 'YXZ')), this.s.set(s, s, s)); this.joint.copy(this.base); return this;
  }
  // Following parts hang off a pivot, e.g. a hip or shoulder.
  bend(x, y, z, rx = 0, ry = 0, rz = 0) { this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(1, 1, 1)); this.joint.multiplyMatrices(this.base, this.m); return this; }
  flat() { this.joint.copy(this.base); return this; }
  // Non-uniform footprint scale: building art is drawn for a nominal w×h, then safely mapped onto the real one.
  span(sx, sz) { this.m.makeScale(sx, 1, sz); this.base.multiply(this.m); this.joint.copy(this.base); return this; }
  put(k, x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) {
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(w, h, d)); this.m.premultiply(this.joint);
    this.b[k].add(this.m, this.flash && k !== 'glow' ? tmp.copy(col(c)).lerp(WHITE, this.flash) : col(c)); return this;
  }
  box(...a) { return this.put('box', ...a); }
  glow(...a) { return this.put('glow', ...a); }
}

const TEAM = [{ main: '#2f6fe0', dark: '#1b3f92', trim: '#f2c84b' }, { main: '#d3301f', dark: '#7c1717', trim: '#2b2430' }];
const SKIN = ['#e8b588', '#7f9c4a'], STEEL = '#c3c9d6', IRON = '#5d5866', WOOD = '#7a4e2c';

// Ships share the same world-space convention as units (+z bow, yaw radians), but the origin
// floats at the actual ocean plane. x/y are the caller's interpolated hull centre. No world state mutation.
export function drawShip(p, u, t, night = 0) {
  const s = u.s === GOOD ? 0 : 1, galley = u.type === 'galley', cargo = u.type === 'shipping';
  const L = galley ? 1.88 : cargo ? 1.75 : 1.18, W = galley ? .77 : cargo ? .95 : .66;
  const seed = (u.id || 0) * 1.618, phase = t * 1.5 + seed, wreck = !!u.wreck;
  const y = -.3 + (wreck ? -.22 : .035 + Math.sin(phase) * .035);
  const trim = s ? '#751e23' : '#2f6bb0', wood = s ? '#574033' : '#b48a58', dark = s ? '#29212a' : '#674a35';
  const rail = s ? '#806251' : '#dec294', cloth = s ? '#76403c' : '#e4d8b4';
  p.flash = !wreck && u.flash > 0 ? .3 : 0;
  p.at(u.x,y,u.y,u.face ?? u.dir ?? 0,1,wreck ? .31 : Math.sin(phase+1.2)*.022);
  // Three overlapping tapered courses follow the hull's planform, with an elevated fore/aft sheer.
  for(let i=0;i<5;i++) {
    const z = (i-2)*L*.18, taper = [ .52,.86,1,.92,.43 ][i];
    p.box(0,-.035,z,W*taper*.78,.19,L*.205,dark);
    p.box(0,.10,z,W*taper,.18,L*.205,wood);
    p.box(0,.205,z,W*taper*.90,.055,L*.22,galley && i===4?rail:wood);
    for(const side of [-1,1]) p.box(side*W*taper*.46,.244,z,.065,.17,L*.20, i%2 ? trim : dark);
  }
  // Visible beam ends, contrasting gunwales and stern quarter posts give a
  // built-up timber silhouette without another solid box across the deck.
  for(const z of [-L*.26,0,L*.28])p.box(0,.237,z,W*.83,.025,.052,rail);
  for(const a of [-1,1]){
    p.box(a*W*.45,.331,-L*.15,.064,.06,L*.58,rail);
    p.box(a*W*.28,.325,-L*.39,.075,.22,.075,dark);
    p.box(a*W*.25,.30,L*.34,.062,.18,.069,dark);
    if(s)p.put('cone',a*W*.43,.37,L*.13,.08,.21,.08,'#c7b494',0,0,a*.22);
  }
  // Bow stem, rudder, and a distinctive pointed prow. Dark faction's prow is bound with bone.
  p.box(0,.18,L*.50,.095,.37,.085,rail,.28)
    .box(0,.065,-L*.53,.065,.19,.18,dark,-.16);
  if (s) p.put('cone',0,.42,L*.46,.16,.26,.16,'#d7c5a3',.4);
  else p.box(0,.32,L*.43,.11,.14,.12,trim);
  if (wreck) { // Preserve the hull silhouette as a visible wreck, without upright fictional crew or gear.
    p.box(.08,.20,.03,.08,.66,.075,rail,0,0,1.04);
    p.flash=0; p.flat(); return;
  }
  const mastZ = cargo ? -.14 : galley ? -.05 : .03, mastH = cargo ? 1.44 : galley ? 1.14 : .88;
  p.box(0,.27+mastH*.5,mastZ,.065,mastH,.065,dark);
  const sailW = cargo ? .99 : galley ? .76 : .58;
  p.box(0,.46+mastH*.70,mastZ,sailW+.08,.046,.046,rail);
  for (let i=0;i<4;i++) {
    const q=(i+.5)/4, width=sailW*(.48+q*.52), sway=Math.sin(t*2.6+seed+i*.32)*.025;
    p.box(0,.34+mastH*(.28+q*.59),mastZ+sway+.045,width,mastH*.17,.047,i===1?trim:cloth,0,0,s?.07:0);
  }
  p.box(.15,.35+mastH,mastZ,.30,.16,.043,trim,0,.08,Math.sin(t*4+seed)*.09);
  // Fine rigging angles from mast to both deck rails; decorative at world scale.
  for(const a of [-1,1]){
    const xx=a*W*.39,top=.40+mastH*.82,base=.27,dy=top-base;
    p.box(xx*.5,(top+base)*.5,mastZ-.045,.018,Math.hypot(xx,dy),.018,s?'#a79275':'#c6ac7e',0,0,Math.atan2(xx,dy));
  }
  if(cargo){
    p.box(0,.35,-L*.35,.46,.28,.34,dark).box(0,.50,-L*.35,.51,.09,.39,rail);
    p.box(0,.58,-L*.35,.12,.15,.08,trim);
  }else if(galley){
    p.box(0,.32,L*.37,W*.58,.19,.25,wood).box(0,.43,L*.37,W*.59,.06,.28,rail);
  }else{
    p.box(0,.27,L*.36,W*.60,.10,.15,rail);
  }
  if (galley) {
    // Oars are paired and sweep slowly while moving; tiny deck-mounted fantasy gun silhouettes.
    for(const side of [-1,1]) {
      for(let i=0;i<3;i++){
        const z=(i-1)*.39-.18, sweep=u.moving?Math.sin(t*5+seed+i*.35)*.3:0;
        p.bend(side*W*.44,.15,z,0,sweep,-side*.38)
          .box(side*.23,0,0,.46,.035,.055,rail).box(side*.48,0,0,.21,.055,.11,wood).flat();
      }
      p.box(side*.20,.29,.36,.18,.15,.21,dark);
      p.put('drum',side*.20,.37,.40,.15,.20,.15,s?'#6c5c60':'#677488',Math.PI/2);
      p.box(side*.2,.38,.50,.13,.13,.07,dark);
    }
  } else if (cargo) {
    for (const [cx,cz] of [[-.17,.38],[.17,.38],[-.15,.1],[.16,-.43]]) {
      p.box(cx,.29,cz,.23,.20,.24,dark).box(cx,.405,cz,.235,.035,.245,wood)
        .box(cx,.31,cz-.12,.23,.04,.025,rail);
    }
  } else {
    p.put('drum',.12,.29,-.24,.26,.20,.26,wood).put('drum',.12,.405,-.24,.27,.035,.27,rail);
    p.box(-.13,.24,.22,.24,.09,.31,s?'#776958':'#c5b28b');
    for(let i=0;i<3;i++) p.put('blob',-.23+i*.09,.295,.21,.065,.05,.065,trim);
    if (u.fish || u.cargo) for(let i=0;i<2;i++) p.box(.06+i*.1,.43,-.24,.045,.15,.07,s?'#b9b4a0':'#c2cee1',0,0,(i-.5)*.48);
  }
  // A single helmsman makes the scale of the different hulls clear.
  p.box(0,.36,-L*.35,.16,.22,.14,trim).put('blob',0,.54,-L*.35,.14,.15,.14,SKIN[s]);
  if(night>.45) p.glow(-W*.34,.29,-L*.41,.07,.08,.07,s?'#ff6d2c':'#eed3a5');
  p.flash=0; p.flat();
}

// ---------- units ----------
export function drawUnit(p, u, x, y, z, dir, t, alpha = 1, meal = 0) {
  p.flash = u.flash > 0 ? 0.45 : 0;
  if(u.s===2){
    const troll=u.type==='troll', k=troll?1.5:1, w=u.moving?Math.sin(t*10+u.id)*.4:0, skin=troll?'#73854c':'#bd9874';
    p.at(x,y,z,dir,k);for(const j of [-1,1]){p.bend(j*.13,.28,0,j*w).box(0,-.14,0,.19,.28,.2,troll?'#596442':'#4b3731').box(0,-.24,.06,.21,.08,.28,troll?skin:'#352b29');}
    p.flat().put('blob',0,.52,0,troll?.62:.40,.48,.36,troll?'#647a45':'#645343').put('blob',0,.90,.02,.32,.30,.31,skin).box(0,.84,.17,.22,.08,.06,troll?'#465334':'#392d29').put('blob',0,1.04,-.03,.39,.14,.36,troll?'#657344':'#4f3b2f');
    if(troll)p.put('cone',-.1,.79,.22,.07,.16,.07,'#e3d9b8').put('cone',.1,.79,.22,.07,.16,.07,'#e3d9b8');
    else p.box(0,.9,.19,.07,.09,.07,skin);
    p.bend(troll?-.31:-.23,.62,0,-w*.5).put('blob',0,-.15,.02,.18,.36,.19,skin);
    p.bend(troll?.31:.23,.61,0,-.4-(u.swing||0)*3).put('blob',0,-.14,0,.18,.34,.19,skin).put('blob',0,-.29,.04,.17,.15,.17,skin).box(0,-.22,.37,.12,.12,.72,'#684b31').put('blob',0,-.22,.71,.24,.24,.29,troll?'#8a6b4c':'#b9b0a2');
    p.flash=0;p.flat();return;
  }
  if (u.summon) return drawConjured(p, u, x, y, z, dir, t);
  const type=u.type==='champion'?'melee':u.type==='ranger'?'ranged':u.type==='archmage'?'wizard':u.type;
  const hero=u.type==='champion'||u.type==='ranger'||u.type==='archmage';
  const s = u.s, T = TEAM[s], skin = SKIN[s], step = u.drill === 'march' ? 0 : u.id, walk = u.moving ? Math.sin(t * 11 + step) : 0;
  const talk = !!u.social && u.social.phase === 'talk', sad = u.grief > 0; // social.js: a talker gestures, a mourner bows
  const sw = !meal && u.swing > 0 ? Math.sin((1 - u.swing / 0.35) * Math.PI) * (talk ? 0.45 : 1) : 0, bob = u.moving ? Math.abs(walk) * 0.05 : Math.sin(t * 2.5 + u.id) * 0.012;
  // A hero is a soldier in distinctive gear, not an enlarged copy of the rank and file.
  const big = { worker: 0.95, melee: 1.15, ranged: 1.08, caster: 1.1, wizard: 1.16, pike: 1.15, heavy: 1.15, bard: 1.06 }[type] * (s && u.type === 'melee' ? 1.08 : 1);
  p.at(x, y + bob + (talk ? Math.abs(Math.sin(t * 5 + u.id)) * 0.03 : 0), z, dir, big, sad ? 0.3 + Math.sin(t * 3 + u.id) * 0.05 : meal ? .09*Math.sin(meal*5)**2 : 0);
  const legs = (c, boot = '#332b2a') => { p.bend(-0.12, 0.3, 0, walk * 0.7).box(0, -0.15, 0, 0.15, 0.3, 0.18, c).box(0,-.25,.055,.17,.1,.28,boot); p.bend(0.12, 0.3, 0, -walk * 0.7).box(0, -0.15, 0, 0.15, 0.3, 0.18, c).box(0,-.25,.055,.17,.1,.28,boot); p.flat(); };
  const head = (y, c = skin) => p.box(0, y, 0.02, 0.3, 0.28, 0.3, c);
  const arm = (side, a, c, hand = skin) => p.bend(side * 0.27, 0.66, 0, a).box(0, -0.12, 0.03, 0.13, 0.3, 0.15, c).box(0,-.29,.04,.14,.13,.15,hand);

  switch (type) {
    case 'worker': {
      const woman=u.sex==='female',care=u.care?.phase==='tend',look=u.workerLook>>>0;
      legs(s ? '#4a3a30' : '#5b4630');
      const tunic=woman?(s?['#8d3135','#733b48','#9d4435'][look%3]:['#688cae','#698d74','#86789f'][look%3]):s?'#a83426':'#5f86b8';
      p.box(0,0.47,0,0.36,0.36,0.26,tunic).box(0,.37,.01,.38,.07,.28,s?'#2b2430':'#d9b45a');head(.8);
      if(woman){
        // Work apron, woven shawl and a long plait/headscarf. Same adult body, arms and tools as every worker.
        const cloth=s?'#6d2837':'#ddd2a8',hair=s?'#302329':['#654128','#583727','#8f603a'][look%3];
        p.box(0,.31,.015,.42,.23,.30,tunic).box(0,.40,.165,s?.29:.25,s?.30:.24,.035,s?'#a1473b':cloth).box(0,.59,.11,.34,.09,.14,cloth);
        if(s)p.box(0,.27,.184,.24,.025,.025,'#c4a18a');else p.box(0,.89,.14,.33,.06,.05,'#d9b45a');
        p.box(0,.90,-.01,.34,.13,.33,cloth).box(0,.82,-.13,.33,.26,.10,hair);
        const side=look&1?1:-1;p.box(side*.20,.70,-.105,.12,.24,.11,hair).box(side*.20,.56,-.105,.09,.04,.09,cloth);
        if(s)p.put('cone',-.19,.96,0,.085,.18,.08,'#d8cfae',0,0,.48).put('cone',.19,.96,0,.085,.18,.08,'#d8cfae',0,0,-.48).glow(0,.82,.18,.13,.03,.025,'#ff6a32');
        else p.box(side*.14,.88,.14,.06,.07,.035,'#e9c556');
      }else if (!s) p.box(0, 0.95, 0.02, 0.42, 0.07, 0.42, '#d9b45a').box(0, 1.0, 0, 0.24, 0.1, 0.24, '#d9b45a').box(0,.78,.18,.07,.08,.05,skin);
      else p.box(0,.84,-.1,.36,.3,.18,T.dark).put('cone',-0.18, 0.94, 0, 0.1, 0.22, 0.1, '#d8cfae', 0, 0, 0.5).put('cone',0.18, 0.94, 0, 0.1, 0.22, 0.1, '#d8cfae', 0, 0, -0.5).glow(0,.82,.18,.16,.035,.025,'#ff6a32');
      arm(-1,care?-.42:walk*.6,skin);arm(1,care?-.7-sw*.35:-.5-sw*1.9,skin);
      if(!care)p.box(0,-.28,.22,.06,.06,.55,WOOD);
      if(care){/* open hands, no axe or shovel over a child */}
      else if(u.state==='repair'||u.state==='build'||u.state==='pave') p.box(0,-.28,.48,.22,.17,.18,IRON).box(0,-.28,.56,.20,.16,.04,STEEL);
      else if(u.islandHunt==='stalk'||u.state==='hunt'&&u.hunt&&u.hunt.phase==='stalk') p.box(0,-.28,.5,.05,.74,.05,'#5a3a22').box(0,-.28,.44,.02,.68,.02,'#efe6cf'); // a hunter's bow
      else if(!(u.state==='job'&&u.fishing&&u.fishing.spot&&(u.fishing.phase==='wait'||u.fishing.phase==='reel'))) p.box(0,-.28,.48,.07,.30,.10,STEEL);
      else { // the fisher at the shore: rod up from the hands, the line down to the float on the real water spot (sim.fishingSpot)
        const F = u.fishing, reel = F.phase === 'reel', fish = reel && F.fish;
        // Match the rendered fish's interpolation while reeling, and the actual cast float while waiting.
        // Inverse of the unit's yaw places the endpoint on the water, not just straight ahead of its smoothed facing.
        const tx = fish ? fish.px + (fish.x - fish.px) * alpha : F.spot.hx;
        const tz = fish ? fish.py + (fish.y - fish.py) * alpha : F.spot.hy;
        const fx = ((tx - x) * Math.cos(dir) - (tz - z) * Math.sin(dir)) / big;
        const fz = ((tx - x) * Math.sin(dir) + (tz - z) * Math.cos(dir)) / big;
        const fy = (-.3 + (fish ? .03 + Math.abs(Math.sin(t * 13 + fish.id)) * .05 : .025 + Math.sin(t * 2.6 + u.id) * .018) - y - bob) / big;
        const tipY = reel ? 1.62 : 1.5, tipZ = reel ? .86 : .99, dz = fz - tipZ, dx = fx - .28, dy = fy - tipY, L = Math.hypot(dx, dy, dz);
        p.flat().box(.28, (tipY + .6) / 2, (tipZ + .11) / 2, .035, .035, Math.hypot(tipY - .6, tipZ - .11), s ? '#2b2430' : '#c9a070', -Math.atan2(tipY - .6, tipZ - .11));
        if (s) p.box(.28, tipY, tipZ, .05, .05, .05, '#d8cfae'); // a bone tip on the black rod
        p.box((.28 + fx) / 2, (tipY + fy) / 2, (tipZ + fz) / 2, .012, .012, L, '#e9e6dc', Math.atan2(-dy, Math.hypot(dx, dz)), Math.atan2(dx, dz));
        if (!reel) p.put('blob', fx, fy, fz, .09, .07, .09, '#f6f4ea').put('blob', fx, fy + .04, fz, .07, .05, .07, s ? '#8a1414' : '#d23a2a');
        if (s) p.glow(fx, fy + .07, fz, .04, .04, .04, '#ff5a1a');
      }
      if (u.meat) p.flat().box(0, .64, -.27, .34, .26, .2, '#8f3422').box(0, .7, -.3, .2, .1, .12, '#c8694a').box(.2, .66, -.27, .12, .07, .07, '#efe6cf'); // a haunch for the spit
      if (u.cargo) { // a staffed worker's load: the flour sack on the back, a loaf held out in front
        p.flat(); const k = u.cargo.kind;
        if (k === 'flour') p.put('blob', 0, .66, -.27, .36, .4, .26, '#eee4cc').box(0, .87, -.27, .14, .06, .1, '#b89b71');
        else if (k === 'loaf') p.put('blob', 0, .62, .3, .3, .16, .2, s ? '#4a2f22' : '#c98a42');
        else if (k === 'bolt') p.box(.2, .55, .3, .07, .07, .5, '#3a2c28').glow(.2, .55, .56, .07, .07, .07, '#ff5a2a');
        else if (k === 'goods') p.box(0, .66, -.28, .44, .36, .3, '#8a5a30').box(0, .66, -.12, .46, .08, .04, '#5d5866').box(0, .86, -.28, .3, .06, .2, { wood: '#a06d3c', gold: '#ffd94f', food: '#e0b070', gems: '#8fd0ff' }[u.cargo.id]); // a corded crate on the back
        else if (k === 'fish') { // a creel on the back, a tail showing for each fish in it
          p.box(0, .6, -.28, .32, .34, .24, s ? '#3a2c28' : '#b0793e').box(0, .78, -.28, .34, .04, .26, s ? '#2b2430' : '#8a5a30');
          for (let i = 0; i < Math.min(4, u.cargo.n); i++) p.box(-.1 + i * .07, .86, -.28 + (i % 2) * .06, .03, .1, .08, s ? '#4a4f3a' : '#b9c4cf', 0, 0, (i - 1.5) * .25);
        }
        else if (k === 'seed') { // actual forestry job payload, carried to the chosen growing cell
          p.box(0,.54,.31,.30,.23,.24,s?'#65504a':'#a57a40').box(0,.66,.31,.33,.035,.26,s?'#978273':'#c4a368');
          for(const off of [-.09,.09]) {
            if(s)p.put('blob',off,.72,.31,.12,.085,.12,'#9b614e');
            else p.box(off,.75,.31,.025,.20,.028,'#7c5837').put('blob',off,.84,.31,.11,.12,.11,'#639447');
          }
        }
        else if (k === 'basket') { p.box(0, .5, .32, .4, .2, .28, '#b0793e').box(0, .62, .32, .44, .04, .32, '#8a5a30'); for (const f of [-.1, .1]) p.put('blob', f, .66, .32, .14, .12, .14, s ? '#7c3f8a' : '#d23a2a'); }
      }
      if (u.carry) { p.flat(); if (u.carryKind === 'gold') p.box(0, 0.62, -0.26, 0.34, 0.32, 0.24, '#e8a92c').glow(0, 0.8, -0.26, 0.16, 0.08, 0.14, '#ffd94f');
        else if (u.carryKind === 'gems') p.box(0,.61,-.27,.34,.28,.23,'#49364d').put('crystal',-.07,.78,-.27,.12,.22,.12,'#8fdacf',0,.4,0).put('crystal',.08,.77,-.26,.12,.2,.12,'#b98cdb',0,-.3,0);
        else if (u.carryKind === 'grain') { p.box(0,.59,-.27,.37,.28,.28,s?'#68503b':'#996438').box(0,.74,-.27,.42,.045,.32,'#b28a53');for(const off of [-.10,0,.10])p.put('blob',off,.77,-.27,.125,.11,.18,s?'#aa7cb1':'#d8b44f'); }
        else if (u.carryKind === 'stone') p.box(0,.59,-.26,.4,.22,.25,'#7f7774',0,.08,0).box(.02,.76,-.27,.29,.13,.21,'#b4aba1',0,-.15,0);
        else p.box(0, 0.62, -0.26, 0.7, 0.18, 0.18, '#8a5a30').box(0, 0.78, -0.26, 0.6, 0.15, 0.15, '#a06d3c'); }
      break;
    }
    case 'pike':
    case 'melee': {
      const evilAxe = s && u.type !== 'pike';
      legs(s ? '#3b2f2a' : '#4a5470',s?'#241e24':IRON);
      if (!evilAxe) p.box(0, 0.52, 0, 0.44, 0.42, 0.3, s?IRON:STEEL).box(0,.5,.17,.26,.34,.05,T.main).box(0, 0.38, 0, 0.46, 0.08, 0.32, T.trim).box(-.27,.7,0,.22,.16,.36,s?IRON:STEEL).box(.27,.7,0,.22,.16,.36,s?IRON:STEEL);
      else {
        // Oxide cloth remains visible around a riveted, layered dark cuirass.
        p.box(0,.52,0,.44,.42,.3,'#9b392b').box(0,.5,.17,.32,.31,.05,'#3b333d').box(0,.38,0,.46,.08,.32,'#2b2430');
        p.box(0,.45,.205,.11,.31,.035,'#bd3b35').box(-.12,.5,.205,.045,.25,.035,'#5b4650').box(.12,.5,.205,.045,.25,.035,'#5b4650').box(0,.64,.19,.34,.045,.06,'#74616a');
        for (const rx of [-.14,.14]) for (const ry of [.42,.59]) p.box(rx,ry,.215,.035,.035,.025,'#a47c70');
        p.box(-.27,.7,0,.22,.16,.36,'#c43e38').box(.27,.7,0,.22,.16,.36,'#c43e38').box(-.27,.77,-.01,.24,.055,.38,'#493943').box(.27,.77,-.01,.24,.055,.38,'#493943');
      }
      if (!s) {
        head(0.88, STEEL); p.box(0, 0.86, 0.17, 0.2, 0.06, 0.04, '#1c1b26').box(0,.82,.19,.045,.14,.035,STEEL);
        if(hero) p.box(0,1.01,0,.35,.07,.35,T.trim).box(0,1.13,-.03,.1,.22,.3,'#f6f1e2').box(-.13,1.08,.02,.06,.12,.08,T.trim).box(.13,1.08,.02,.06,.12,.08,T.trim);
        else p.box(0, 1.08, -0.03, 0.08, 0.16, 0.3, T.main);
      } else {
        head(0.86); p.box(0, 0.98, 0, 0.36, 0.16, 0.36, IRON).box(0,.89,.17,.26,.07,.04,T.dark).glow(0,.87,.2,.18,.035,.025,'#ff6a32');
        if(hero) p.box(0,1.01,0,.4,.09,.38,'#2b2430').put('cone',-.21,1.13,0,.13,.32,.13,'#d8cfae',0,0,.45).put('cone',.18,1.1,0,.11,.25,.11,IRON,0,0,-.55).box(0,.99,.18,.28,.055,.04,'#a83426');
        else p.put('cone',-0.24, 1.05, 0, 0.12, 0.24, 0.12, '#e9e0c0', 0, 0, 0.5).put('cone',0.24, 1.05, 0, 0.12, 0.24, 0.12, '#e9e0c0', 0, 0, -0.5).put('cone',-.29,.86,0,.14,.24,.14,IRON).put('cone',.29,.86,0,.14,.24,.14,IRON);
      }
      arm(-1, -0.7, evilAxe ? '#8e302b' : s ? skin : STEEL,s?skin:STEEL);
      if(u.type!=='pike'&&u.islandHunt!=='stalk'&&u.islandHunt!=='haul') {
        if(!s) {
          p.box(-.06,-.13,.2,.36,.3,.08,T.main).put('pyr',-.06,-.34,.2,.36,.22,.08,T.main,0,0,Math.PI).box(-.06,-.17,.25,.08,.28,.04,T.trim).box(-.06,-.15,.25,.27,.07,.04,T.trim);
          if(hero)p.box(-.06,-.02,.25,.4,.055,.04,T.trim).put('drum',-.06,-.15,.3,.11,.04,.11,T.trim,Math.PI/2);
        } else {
          p.put('drum',-.04,-.2,.2,.4,.09,.4,T.dark,Math.PI/2).put('cone',-.04,-.2,.29,.14,.18,.14,STEEL,Math.PI/2);
          if(hero)p.box(-.04,-.2,.31,.055,.28,.035,'#b9b0a0',0,0,.55).box(-.04,-.2,.315,.055,.28,.035,'#b9b0a0',0,0,-.55);
        }
      }
      arm(1, 0.2 - 1.0 - sw * 1.6 - (evilAxe ? (1 - sw) * 0.30 : 0), evilAxe ? '#8e302b' : s ? skin : STEEL,s?skin:STEEL);
      if(u.islandHunt==='stalk'){
        p.box(0,-.24,.42,.054,.68,.065,'#6e472b').box(0,-.49,.35,.052,.27,.048,'#6e472b',.45).box(0,.02,.35,.052,.27,.048,'#6e472b',-.45).box(0,-.24,.29,.015,.76,.018,'#dfd6b9');
      } else if(u.islandHunt==='haul'){
        // The returned meat is displayed below using the real haul state.
      } else if(u.type==='pike') {
        p.box(0,-.23,.7,.065,.065,1.75,WOOD).put('pyr',0,-.23,1.62,.16,.28,.12,STEEL,Math.PI/2);
        if(s)p.box(0,-.23,1.4,.12,.16,.16,IRON).box(-.14,-.23,1.4,.25,.3,.1,STEEL).put('pyr',-.3,-.23,1.4,.18,.14,.1,STEEL,0,0,Math.PI/2);
      } else if(!s) {
        if(hero) p.box(0,-.24,.47,.08,.11,.82,'#eef2fa').put('pyr',0,-.24,.92,.15,.2,.12,'#eef2fa',Math.PI/2).box(0,-.24,.1,.36,.09,.09,T.trim).box(0,-.24,.02,.13,.15,.12,T.trim).box(0,-.24,.48,.025,.025,.62,'#f2c84b');
        else p.box(0,-.24,.42,.065,.09,.72,'#eef2fa').put('pyr',0,-.24,.82,.12,.16,.1,'#eef2fa',Math.PI/2).box(0,-.24,.1,.24,.08,.07,T.trim);
      } else {
        // Turn the cheek down around the arm-local haft so it stays clear
        // of the hand and reads as an axe from the overhead camera.
        const AX = hero ? 1.18 : 1, ay = hero ? -.24 : -.29;
        const ax = (x,z,w,h,d,c,rx=0) => p.box(0,ay-x*AX,z,h,w*AX,d,c,rx);
        p.box(0,ay,.43,.09,.10,1.06,WOOD).box(0,ay,.045,.12,.12,.19,'#4c3023');
        p.box(0,ay,.87,.15,.15,.17,'#413843');
        ax(.14,.85,.25,.12,.20,'#78818d');
        ax(.24,.76,.39,.13,.34,'#9ca8b5',-.13);
        ax(.27,.59,.33,.12,.16,'#7e8995');
        ax(.40,.90,.10,.15,.13,'#c3c9d6');
        ax(.45,.76,.075,.15,.22,'#e3e8ef');
        ax(.40,.61,.13,.15,.13,'#c3c9d6');
        ax(.10,.58,.10,.105,.10,'#5d5866');

      }
      if(hero){
        p.flat().box(-.27,.72,-.02,.25,.13,.38,s?IRON:T.trim).box(.27,.72,-.02,.25,.13,.38,s?'#2b2430':T.trim);
        if(!s)p.box(0,.54,.205,.09,.3,.035,T.trim);
        else p.put('cone',-.35,.85,-.02,.13,.28,.13,'#d8cfae',0,0,.4).box(.28,.72,.2,.16,.08,.05,'#a83426');
      }
      break;
    }
    case 'ranged': {
      const cloth=hero?(s?'#54232d':'#245f49'):skin, hood=s?'#30232e':'#245f49';
      legs(s ? '#3b2f2a' : '#5b4630');
      p.box(0, 0.5, 0, 0.36, 0.42, 0.26, hero?cloth:(s ? '#8f2a1f' : '#2f7a55')).box(0, 0.36, 0, 0.38, 0.07, 0.28, T.main); head(0.84);
      if(hero) {
        p.box(0,.99,-.035,.4,.15,.4,hood).box(0,.85,-.14,.38,.3,.12,hood).box(-.17,.86,.015,.08,.27,.34,hood).box(.17,.86,.015,.08,.27,.34,hood).put('pyr',0,1.12,-.1,.2,.25,.2,hood,0,0,s?-.25:.2).box(0,.82,.18,.07,.08,.05,skin);
        if(!s)p.box(0,.96,.17,.32,.05,.045,'#d8b86a').box(-.2,1.1,-.03,.06,.29,.08,'#f6f1e2',0,0,-.35);
        else p.box(0,.85,.19,.24,.12,.05,IRON).glow(-.065,.88,.22,.045,.035,.025,'#ff6a32').glow(.065,.88,.22,.045,.035,.025,'#ff6a32').put('cone',.21,1.08,-.03,.09,.24,.09,'#b9b0a0',0,0,-.35);
      } else if (!s) p.box(0, 0.96, -0.04, 0.36, 0.14, 0.36, T.main).box(0, 0.82, -0.14, 0.36, 0.3, 0.1, T.main).box(0,.82,.18,.07,.08,.05,skin);
      else p.box(0, 0.96, -0.06, 0.34, 0.12, 0.3, T.dark).box(0, 1.1, -0.04, 0.1, 0.26, 0.38, T.main).box(0,.82,.17,.24,.09,.05,'#4a2929').glow(0,.88,.19,.16,.035,.025,'#ff6a32');
      p.box(.17,.63,-.19,.17,.42,.16,s?'#3a2928':WOOD,0,0,.25).box(.14,.93,-.19,.035,.36,.035,WOOD,0,0,.25).box(.23,.93,-.19,.035,.36,.035,WOOD,0,0,.25).box(.19,1.08,-.19,.22,.08,.07,hero?(s?'#d8cfae':'#f2c84b'):(s?'#b9b0a0':'#eee9d8'),0,0,.25);
      if(!s) {
        const bow=hero?'#caa456':'#b0793e';arm(-1,-1.45,cloth); p.box(0,-.3,.02,.07,.08,.5,bow).box(0,-.24,.3,.07,.07,.22,bow,.8).box(0,-.24,-.26,.07,.07,.22,bow,-.8).box(.035,-.18,.02,.018,.018,.62,hero?'#f6f1e2':'#d8cfae');
        if(hero)p.box(0,-.24,.4,.1,.09,.11,T.trim,.8).box(0,-.24,-.35,.1,.09,.11,T.trim,-.8).box(0,-.3,.02,.11,.12,.12,T.trim).put('pyr',.035,-.18,.36,.07,.12,.055,STEEL,Math.PI/2);
        arm(1,-1.3+sw*.8,cloth);
      } else {
        arm(-1,-.55,cloth);
        p.box(.27,-.28,.22,.1,.1,.72,hero?'#3a2928':WOOD).box(.27,-.28,-.1,.16,.14,.18,WOOD).box(.27,-.215,.24,.055,.035,.67,IRON).box(.27,-.35,.08,.08,.1,.08,IRON);
        p.box(.27,-.28,.46,.16,.1,.14,IRON);
        if(hero) {
          p.box(-.01,-.28,.45,.4,.09,.1,IRON,0,-.28,0).box(.55,-.28,.45,.4,.09,.1,IRON,0,.28,0).box(.27,-.28,.28,.98,.02,.02,'#b9b0a0');
          p.put('cone',-.24,-.28,.43,.11,.22,.11,'#d8cfae',0,0,.65).put('cone',.78,-.28,.43,.11,.22,.11,'#d8cfae',0,0,-.65).box(.27,-.19,.34,.035,.035,.5,'#a83426').glow(.27,-.19,.61,.055,.055,.1,'#ff7a22');
        } else {
          p.box(.01,-.28,.45,.36,.075,.08,WOOD,0,-.22,0).box(.53,-.28,.45,.36,.075,.08,WOOD,0,.22,0).box(.27,-.28,.28,.86,.018,.018,'#d8cfae');
          p.box(.27,-.19,.34,.026,.026,.48,'#d8b06a').put('pyr',.27,-.19,.6,.06,.12,.06,STEEL,Math.PI/2);
        }
        if(u.bolt)p.box(.27,-.17,.34,.06,.06,.5,'#3a2c28').glow(.27,-.17,.62,.08,.08,.1,'#ff5a2a'); // a heavy bolt from the wright, loaded
        arm(1,-.55+sw*.8,cloth);
      }
      if(hero)p.flat().box(0,.65,.16,.22,.07,.05,s?'#b9b0a0':'#d8b86a');
      break;
    }
    case 'wizard':
    case 'caster': {
      const wizard=type==='wizard', robe=wizard?(hero?(s?'#4a254f':'#30488f'):(s?'#663765':'#384f9e')):(s?'#c3aca8':'#eee9d8');
      p.put('pyr', 0, 0.42, 0, 0.62, 0.9, 0.52, robe).box(0,.12,.02,.54,.08,.44,T.trim).box(0, 0.62, 0, 0.36, 0.24, 0.26, robe).box(0, 0.44, 0.16, 0.12, 0.6, 0.12, T.main, -0.25); head(0.88, s ? '#b9b0a0' : skin);
      if(wizard) {
        if(hero&&s) {
          p.box(0,1.0,-.04,.42,.2,.4,'#2b1638').box(0,.85,-.14,.38,.3,.12,'#2b1638').box(-.17,.88,.01,.08,.26,.34,'#2b1638').box(.17,.88,.01,.08,.26,.34,'#2b1638').put('pyr',-.03,1.15,-.06,.46,.48,.44,'#2b1638',0,0,-.22).box(0,.87,.18,.25,.17,.05,'#17141f').glow(-.07,.89,.215,.055,.045,.025,'#ff5a2a').glow(.07,.89,.215,.055,.045,.025,'#ff5a2a');
        } else {
          p.put('cone',0,1.25,0,.46,.65,.46,robe,0,0,s?-.18:0).box(0,1.01,0,.62,.08,.62,robe);
          if(!s) {
            p.box(0,.75,.17,.18,.22,.08,'#e9e6df',.15);
            if(hero)p.box(0,1.055,0,.45,.07,.45,T.trim).box(0,.62,.18,.12,.18,.07,'#e9e6df',.15).glow(0,1.16,.22,.08,.08,.035,'#8fd0ff');
          } else p.glow(0,.88,.18,.18,.04,.025,'#ff7a22');
        }
      } else if (!s) p.box(0, 1.03, -0.02, 0.34, 0.1, 0.34, '#f2c84b').box(0,.82,-.13,.36,.28,.12,'#eee9d8');
      else p.put('pyr', 0, 1.14, -0.04, 0.42, 0.42, 0.42, '#2b1638').glow(-0.07, 0.89, 0.18, 0.06, 0.05, 0.03, '#ff5a2a').glow(0.07, 0.89, 0.18, 0.06, 0.05, 0.03, '#ff5a2a');
      arm(-1, -0.4 - sw * 1.4, robe); arm(1, -0.8 - sw * 0.7, robe);
      p.flat().box(0.36, 0.6, 0.3, 0.07, 1.15, 0.07, hero&&!s?'#d8b06a':(s ? '#2b2430' : '#b88a3a'));
      if(hero) {
        if(!s) {
          const a=t*2.4+step;
          p.glow(.36,1.27,.3,.08,.3+sw*.12,.08,'#fff3a8').glow(.36,1.27,.3,.3+sw*.12,.08,.08,'#fff3a8').glow(.36,1.27,.3,.08,.08,.26,'#8fd0ff').put('blob',.36,1.27,.3,.13,.13,.13,T.trim).glow(.36+Math.cos(a)*.17,1.29+Math.sin(a)*.1,.3+Math.sin(a)*.12,.045,.045,.045,'#8fd0ff');
        } else {
          p.box(.33,1.13,.3,.08,.28,.08,'#2b2430',0,0,.35).put('blob',.36,1.25,.3,.23,.23,.21,'#8f7b6d').put('cone',.24,1.36,.3,.11,.27,.11,'#d8cfae',0,0,.5).put('cone',.48,1.36,.3,.11,.27,.11,'#d8cfae',0,0,-.5).glow(.31,1.26,.415,.05,.05,.025,'#ff5a2a').glow(.41,1.26,.415,.05,.05,.025,'#ff5a2a').glow(.36,1.13,.38,.07,.09+sw*.08,.05,'#ff7a22');
        }
      } else if (wizard) p.glow(0.36, 1.24, 0.3, 0.2 + sw * 0.15, 0.2 + sw * 0.15, 0.2, '#ff7a22');
      else if(!s) p.glow(0.36, 1.24, 0.3, 0.08, 0.28, 0.08, '#fff3a8').glow(0.36, 1.27, 0.3, 0.24, 0.08, 0.08, '#fff3a8');
      else p.put('pyr',.36,1.25,.3,.22,.28,.22,'#7c2f4a').glow(.36,1.25,.38,.09,.12,.05,'#ff5a2a');
      if(hero) {
        p.box(0,.73,0,.52,.11,.34,s?'#8f7b6d':T.trim);
        if(!s)p.box(-.11,.5,.19,.055,.45,.04,T.trim).box(.11,.5,.19,.055,.45,.04,T.trim);
        else p.box(0,.39,.19,.4,.09,.06,'#7c1717').box(-.09,.7,.2,.055,.25,.045,'#d8cfae',0,0,-.5).box(.09,.7,.2,.055,.25,.045,'#d8cfae',0,0,.5);
      }
      break;
    }
    case 'bard': { // Good: a bard with a feathered cap and a lute; Evil: a drummer with a strapped field drum and two mallets
      const play = u.sing ? Math.sin(t * 17) : 0;
      legs(s ? '#3b2f2a' : '#5b4630');
      p.box(0, 0.5, 0, 0.36, 0.42, 0.26, s ? '#5a2a22' : T.main).box(0, 0.36, 0, 0.38, 0.07, 0.28, T.trim); head(0.84);
      if (!s) {
        p.box(0, 0.99, -0.02, 0.4, 0.1, 0.4, '#2f5fa8').box(0, 1.06, 0, 0.26, 0.08, 0.26, '#2f5fa8').box(0.14, 1.16, -0.1, 0.05, 0.3, 0.05, '#f6f4ea', -0.5).box(0,.82,.18,.07,.08,.05,skin);
        p.put('blob', 0.06, 0.5, 0.22, 0.32, 0.36, 0.12, '#b0793e', 0, 0, -0.5).box(0.06, 0.5, 0.29, 0.1, 0.1, 0.02, '#2a1b12').box(-0.2, 0.74, 0.24, 0.06, 0.4, 0.06, '#6b432a', 0, 0, -0.9); // lute across the body
        arm(-1, -1.0, skin); p.flat(); arm(1, -0.75 + play * 0.45, skin);
        if (u.sing) p.flat().glow(0.1, 0.55, 0.34, 0.1 + Math.abs(play) * 0.08, 0.1, 0.05, '#ffe67a');
      } else {
        p.box(0, 0.96, 0, 0.34, 0.14, 0.34, IRON).put('cone', -0.18, 1.06, 0, 0.1, 0.22, 0.1, '#d8cfae', 0, 0, 0.5).put('cone', 0.18, 1.06, 0, 0.1, 0.22, 0.1, '#d8cfae', 0, 0, -0.5).glow(0,.87,.18,.16,.035,.025,'#ff6a32');
        const flex = u.sing ? 1 + Math.abs(play) * 0.12 : 1;
        p.put('drum', 0, 0.42, 0.26, 0.44 * flex, 0.26, 0.44 * flex, '#7a4e2c', Math.PI / 2).put('drum', 0, 0.42, 0.4, 0.4 * flex, 0.03, 0.4 * flex, '#e3d3a8', Math.PI / 2).box(0, 0.42, 0.26, 0.46, 0.05, 0.3, T.main);
        for (const j of [-1, 1]) { arm(j, -1.25 - (u.sing ? play * j * 0.5 : 0), skin); p.box(0, -0.3, 0.16, 0.05, 0.05, 0.34, WOOD).box(0, -0.3, 0.34, 0.1, 0.1, 0.1, '#e3d3a8'); p.flat(); }
      }
      break;
    }
    case 'heavy': {
      const fur = s ? '#5a4238' : '#e9e6df', g = Math.sin(t * 13 + step) * (u.moving ? 0.8 : 0);
      if(!s) {
        for (const [lx, lz, a] of [[-0.17, 0.32, g], [0.17, 0.32, -g], [-0.17, -0.32, -g], [0.17, -0.32, g]]) p.bend(lx, 0.36, lz, a).box(0, -0.18, 0, 0.13, 0.36, 0.14, fur).box(0,-.32,.035,.16,.08,.2,'#4a4545');
        p.flat().box(0, 0.5, 0, 0.42, 0.36, 0.95, fur).box(0, 0.54, -0.05, 0.47, 0.34, 0.5, T.main).box(0,.75,-.09,.32,.1,.36,WOOD);
        p.box(0, 0.82, 0.5, 0.2, 0.44, 0.24, fur, 0.5).box(0, 1.0, 0.68, 0.22, 0.2, 0.4, STEEL).box(0,.93,.88,.18,.14,.22,fur).put('cone',-.07,1.15,.6,.07,.18,.07,fur).put('cone',.07,1.15,.6,.07,.18,.07,fur).box(0, 0.94, 0.4, 0.08, 0.4, 0.12, T.dark, 0.5);
      } else {
        const hide='#49362f', bristle='#251f22';
        for(const [lx,lz,a] of [[-.23,.25,g],[.23,.25,-g],[-.23,-.34,-g],[.23,-.34,g]])p.bend(lx,.3,lz,a).box(0,-.15,0,.19,.3,.2,hide).box(0,-.28,.035,.21,.08,.24,bristle);
        p.flat().put('blob',0,.47,-.1,.66,.48,.88,hide).put('blob',0,.55,.24,.74,.56,.52,'#593f34').put('blob',0,.46,-.36,.58,.44,.42,hide).box(0,.69,-.13,.48,.12,.46,T.main).box(0,.78,-.1,.32,.1,.34,'#2b2430');
        p.put('blob',0,.5,.58,.5,.42,.44,hide).put('blob',0,.38,.83,.42,.25,.34,'#705043').box(0,.37,1.01,.32,.14,.1,bristle).glow(-.15,.55,.77,.055,.045,.03,'#ff5a2a').glow(.15,.55,.77,.055,.045,.03,'#ff5a2a');
        for(const j of [-1,1])p.put('cone',j*.19,.74,.54,.14,.24,.12,hide,-.15,0,-j*.45).put('cone',j*.22,.39,.98,.15,.4,.15,'#f0e8cc',.95,0,-j*.2);
        for(const [bz,by] of [[-.42,.69],[-.2,.75],[.02,.8],[.24,.85]])p.put('cone',0,by,bz,.14,.26,.16,bristle,-.35);
      }
      p.box(0, 0.98, -0.06, 0.38, 0.42, 0.28, s ? skin : STEEL).box(0, 0.9, -0.06, 0.4, 0.12, 0.3, T.main).box(-.25,1.1,-.06,.18,.14,.3,s?IRON:STEEL).box(.25,1.1,-.06,.18,.14,.3,s?IRON:STEEL).box(0, 1.33, -0.04, 0.27, 0.27, 0.27, s ? skin : STEEL);
      if (!s) p.box(0,1.32,.11,.18,.045,.035,'#1c1b26').box(0, 1.52, -0.1, 0.08, 0.2, 0.32, T.main); else p.box(0, 1.44, -0.04, 0.32, 0.14, 0.32, IRON).glow(0,1.34,.11,.18,.04,.025,'#ff5a2a').box(0, 1.56, -0.04, 0.08, 0.2, 0.08, '#f0e8cc');
      p.bend(-.27,1.08,0,-.7).box(0,-.12,.03,.13,.3,.15,s?skin:STEEL).box(0,-.27,.05,.13,.12,.14,s?skin:IRON);
      p.bend(0.27, 1.08, 0, s ? -0.4 - sw * 1.6 : -0.2 - sw * 0.5).box(0,-.12,.03,.13,.3,.15,s?skin:STEEL);
      if (!s) p.box(0,-.1,.08,.14,.14,.15,IRON).box(0.02, -0.1, 0.45 + sw * 0.3, 0.07, 0.07, 1.6, '#d8b06a').box(0.02, -0.1, 1.3 + sw * 0.3, 0.1, 0.1, 0.24, '#f4f6fc').box(0.02, 0, 1.0 + sw * 0.3, 0.04, 0.2, 0.3, T.main);
      else p.box(0,-.12,.03,.14,.14,.15,skin).box(0, 0, 0.35, 0.08, 0.08, 0.8, WOOD).box(0, 0, 0.8, 0.28, 0.28, 0.28, IRON);
      break;
    }
  }
  if(u.loaf)p.flat().put('blob',-.2,.42,.14,.18,.1,.12,s?'#4a2f22':'#c98a42'); // a baker's loaf at the belt, a ration for later
  if(hero){
    const cape=u.type==='champion'?(s?'#4b202b':'#244c9a'):u.type==='ranger'?(s?'#30232e':'#1d4f42'):(s?'#351a42':'#242e70');
    const hem=s?'#b9b0a0':(u.type==='ranger'?'#d8b86a':T.trim), width=u.type==='ranger'?.46:.56;
    const flutter=.04+Math.sin(t*4+step)*.025+Math.abs(walk)*.05;
    p.flat().box(0,.73,-.14,width+.05,.13,.28,cape);
    p.bend(0,.77,-.19,flutter).box(0,-.24,-.05,width,.52,.09,cape).box(-width*.25,-.51,-.05,width*.46,.16,.09,cape,0,0,.06).box(width*.25,-.51,-.05,width*.46,.16,.09,cape,0,0,-.06).box(-width*.25,-.56,-.1,width*.42,.045,.035,hem).box(width*.25,-.56,-.1,width*.42,.045,.035,hem);
    if(u.meal){p.flat();const lift=Math.max(0,Math.sin(t*2.6+u.id))*.22;p.box(-.3,.62+lift,.26,.15,.18,.15,'#9a6a3a').box(-.3,.73+lift,.26,.12,.05,.12,'#f6f1e2').box(-.4,.62+lift,.26,.05,.1,.05,'#9a6a3a');}
  }
  if(u.islandHunt==='haul'){
    const h=type==='heavy'?1.12:.67;
    p.at(x,y+bob,z,dir,big).put('blob',-.20,h,.30,.36,.29,.26,'#9d3825')
      .box(-.20,h+.10,.29,.24,.085,.15,'#ca7150').box(-.42,h,.30,.15,.08,.08,'#e9d7bb')
      .put('drum',-.48,h,.30,.09,.12,.09,'#d7c9a9',Math.PI/2);
  }
  if(meal>0){
    // A real bowl carried in front of the diner, lifting to the mouth in short bites.
    const bite=.5+.5*Math.sin(meal*7.5), h=type==='heavy'?1.18:.73;
    p.at(x,y+bob,z,dir,big).box(0,h+.16*bite,.33,.36,.055,.26,'#503225')
      .put('blob',0,h+.06+.16*bite,.33,.29,.10,.22,'#a16b35')
      .put('blob',-.06,h+.115+.16*bite,.35,.17,.11,.14,u.duelMealSource==='hunt'?'#b75b35':'#e8b65b')
      .box(.13,h+.09+.16*bite,.37,.105,.10,.10,'#d8bb8c');
  }
  p.flash = 0; p.flat();
}

// Bodies called up by god powers (sim.conjure), each its own silhouette: a tall, slender elf with a longbow taller than
// they are and a soft light at the feet; a squat, hunched goblin with huge ears and a crooked short bow; a bare skeleton
// with a ribcage, a rusty blade and violet eye-lights. Their arrival and fading are drawn as effects (view.js).
// Temporary spell-creatures use the very same interpolated unit position
// and terrain support as the caster's other units. Their wings/hops are
// only visual; actual hit/expiry effects come from simulation events.
export function drawArcaneSummon(p,u,x,y,z,dir,t){
  const phase=t*(u.type==='slime'?8:11)+u.id*.83,step=u.moving?.5+.5*Math.sin(phase):.14+.08*Math.sin(phase*.43),
    strike=u.swing>0?Math.max(0,Math.sin((1-u.swing/.35)*Math.PI)):0,
    left=Math.min(3,Math.max(1,u.hitsLeft??3));
  if(u.type==='slime'){
    // A low gelatinous mass compresses against the ground and spills
    // outward, then stretches into its next short hop. The lime surface
    // and dark wet base read as a single rounded creature, not a marker.
    const stretch=.82+step*.38+strike*.19,span=1.08-step*.18+strike*.09,hop=u.moving?Math.max(0,Math.sin(phase))*.14:0;
    p.at(x,y,z,dir,1);
    p.put('blob',0,.025,-.035,.70*span,.043,.66*span,'#263c28');
    p.at(x,y+hop,z,dir,1);
    const skin=['#769e36','#8dbd40','#a0c64c'][left-1],core='#365f2c';
    p.put('blob',0,.12*stretch,0,.67*span,.25*stretch,.65*span,core)
      .put('blob',0,.29*stretch,.025+strike*.07,.64*span,.54*stretch,.62*span,skin)
      .put('blob',-.12,.40*stretch,-.068,.30*span,.20*stretch,.26*span,'#c0d76a');
    // A few irregular bubbles and ooze lobes follow the wobbling main
    // mass; never paint a persistent square, attack path or fake hazard.
    for(const side of [-1,1]){
      const w=.17+(side>0?.03:0),dz=side>0?.13:-.12;
      p.put('blob',side*.27*span,.12*stretch,dz,w,.19*stretch,.22,skin)
        .put('blob',side*.15,.33*stretch,.25+strike*.06,.105,.10,.055,'#27482b')
        .glow(side*.15,.345*stretch,.282+strike*.06,.052,.047,.024,'#f1eb8b');
    }
    p.box(0,.24*stretch,.30+strike*.04,.15,.045,.028,'#283a28');
    if(u.moving)p.put('blob',.06,.075,-.34-.06*step,.18,.07,.22,'#506d33');
    p.put('blob',.11,.42*stretch,.05,.072,.065,.068,'#e0e698');
  }else{
    // An original golden firebird: pointed golden beak, swept orange
    // feathers and a distinct three-feather tail. Wings beat above the
    // real ground support, with an elongated dive on an actual strike.
    const hover=1.50+.10*Math.sin(phase*.51)-strike*.18,
      flap=.18+.67*Math.sin(phase),plume=left===1?'#dc6530':'#ee8840';
    p.at(x,y,z,dir,1);
    p.put('blob',0,.02,0,.55,.035,.47,'#382d28');
    p.at(x,y+hover,z,dir,1,-strike*.17);
    p.put('blob',0,.04,0,.30,.28,.43,'#ef9950')
      .put('blob',0,.105,.145,.225,.235,.24,'#f3c36a')
      .put('cone',0,.09,.285,.095,.19,.10,'#f7db91',Math.PI/2)
      .put('cone',0,.21,.10,.10,.21,.10,'#d9632f',-.49);
    for(const side of [-1,1])p.box(side*.09,.14,.245,.045,.04,.035,'#65432b');
    for(const side of [-1,1]){
      p.bend(side*.13,.06,-.015,0,0,side*flap);
      // Joined wing shoulder + three swept feather blades, broad enough
      // at ordinary gameplay zoom to distinguish a bird from a projectile.
      p.put('blob',side*.16,0,-.035,.35,.13,.31,'#f3ac55')
        .box(side*.31,0,-.06,.36,.075,.19,plume,0,side*.12)
        .box(side*.37,0,-.18,.30,.065,.14,'#e47739',0,side*.40)
        .box(side*.21,-.015,-.235,.26,.058,.14,'#ce4f2d',0,side*.53)
        .box(side*.29,.045,-.035,.27,.035,.10,'#f5cd76',0,side*.15);
    }
    p.flat();
    for(const side of [-1,0,1]){
      p.put('cone',side*.09,-.015,-.31,.13,.36,.11,plume,-Math.PI/2,0,side*.12)
        .put('cone',side*.13,-.035,-.43,.075,.22,.09,'#c9572c',-Math.PI/2,0,side*.14);
    }
    p.glow(0,.055,.055,.12,.105,.10,'#ffe3a1');
    if(u.moving||strike){
      // Small light streak close behind the actual moving body, not a
      // damaging projectile or a trail that persists along attack paths.
      for(let i=0;i<2;i++)p.glow(0,.015+i*.045,-.60-i*.11,.075-i*.025,.065-i*.019,.095, i?'#e36a34':'#f4a64b');
    }
  }
  p.flash=0;p.flat();
}

function drawConjured(p, u, x, y, z, dir, t) {
  if(u.type==='firebird'||u.type==='slime')return drawArcaneSummon(p,u,x,y,z,dir,t);
  const walk = u.moving ? Math.sin(t * 11 + u.id) : 0, sw = u.swing > 0 ? Math.sin((1 - u.swing / 0.35) * Math.PI) : 0;
  const legs = (c, boot, w = 0.13, h = 0.3) => { p.bend(-0.11, h, 0, walk * 0.7).box(0, -h / 2, 0, w, h, 0.16, c).box(0, -h + 0.05, 0.05, w + 0.02, 0.1, 0.26, boot); p.bend(0.11, h, 0, -walk * 0.7).box(0, -h / 2, 0, w, h, 0.16, c).box(0, -h + 0.05, 0.05, w + 0.02, 0.1, 0.26, boot); p.flat(); };
  if (u.type === 'elfArcher') {
    const skin = '#f3dcc0', cloak = '#2f8a6a', silver = '#dfe8ef', hair = '#f4e7a8';
    p.at(x, y + (u.moving ? Math.abs(walk) * 0.04 : Math.sin(t * 2 + u.id) * 0.015), z, dir, 1.12);
    legs('#5f7f6a', '#3a4a3a', 0.11, 0.36);
    p.box(0, 0.56, 0, 0.3, 0.42, 0.22, cloak).box(0, 0.42, 0.01, 0.32, 0.05, 0.24, silver).box(0, 0.6, 0.12, 0.08, 0.3, 0.02, silver);
    p.box(0, 0.92, 0.02, 0.24, 0.26, 0.24, skin).box(0, 1.04, -0.04, 0.27, 0.1, 0.3, hair).box(0, 0.88, -0.13, 0.24, 0.32, 0.08, hair);
    p.put('cone', -0.17, 0.97, 0, 0.05, 0.2, 0.05, skin, 0, 0, 1.2).put('cone', 0.17, 0.97, 0, 0.05, 0.2, 0.05, skin, 0, 0, -1.2); // long ears
    p.box(0, 1.06, 0.13, 0.2, 0.03, 0.03, silver).glow(0, 1.07, 0.15, 0.05, 0.04, 0.02, '#9ff2ff');
    p.bend(0, 0.74, -0.14, 0.08 + Math.abs(walk) * 0.06).box(0, -0.3, -0.03, 0.34, 0.66, 0.06, '#24684f').box(0, -0.62, -0.05, 0.34, 0.04, 0.04, silver); // a long cloak
    p.bend(-0.22, 0.72, 0, -1.45).box(0, -0.13, 0.03, 0.1, 0.3, 0.12, cloak).box(0, -0.3, 0.02, 0.06, 1.15, 0.06, '#e8d9a8').box(0, -0.3, 0.6, 0.07, 0.07, 0.07, silver).box(0, -0.3, -0.56, 0.07, 0.07, 0.07, silver).box(0.04, -0.22, 0.02, 0.015, 0.015, 1.1, '#ffffff'); // a longbow taller than its archer
    p.bend(0.22, 0.72, 0, -1.3 + sw * 0.8).box(0, -0.13, 0.03, 0.1, 0.3, 0.12, cloak);
    p.flat().glow(0, 0.03, 0, 0.55, 0.02, 0.55, '#bff7d0');
  } else if (u.type === 'goblinArcher') {
    const skin = '#7fae3a', rag = '#6a3a24', hood = '#3a2a22';
    p.at(x, y + (u.moving ? Math.abs(walk) * 0.06 : 0), z, dir, 0.86, 0.32); // small and hunched forward
    legs('#4a3a26', '#2b2120', 0.14, 0.24);
    p.put('blob', 0, 0.48, 0, 0.46, 0.4, 0.36, rag).box(0, 0.34, 0.01, 0.46, 0.06, 0.36, '#2b2430').box(0.12, 0.44, 0.19, 0.08, 0.08, 0.03, '#c9a040');
    p.put('blob', 0, 0.82, 0.08, 0.36, 0.3, 0.34, skin).box(0, 0.8, 0.26, 0.08, 0.12, 0.08, '#6c9530').box(0, 0.72, 0.24, 0.16, 0.03, 0.03, '#efe6cf');
    p.put('cone', -0.26, 0.86, 0.06, 0.1, 0.34, 0.06, skin, 0, 0, 1.4).put('cone', 0.26, 0.86, 0.06, 0.1, 0.34, 0.06, skin, 0, 0, -1.4); // huge ears
    p.glow(-0.08, 0.86, 0.25, 0.05, 0.04, 0.02, '#ffd21a').glow(0.08, 0.86, 0.25, 0.05, 0.04, 0.02, '#ffd21a');
    p.box(0, 0.98, -0.02, 0.36, 0.12, 0.34, hood).put('pyr', 0, 1.08, -0.1, 0.22, 0.24, 0.22, hood, -0.5);
    p.box(0.16, 0.56, -0.22, 0.14, 0.32, 0.12, '#4a2f22').box(0.16, 0.78, -0.22, 0.12, 0.08, 0.1, '#d8cfae'); // a quiver of bone-fletched arrows
    p.bend(-0.24, 0.58, 0, -1.4).box(0, -0.1, 0.03, 0.12, 0.24, 0.13, skin).box(0, -0.24, 0.02, 0.07, 0.62, 0.07, '#4c3023', 0.25).box(0.04, -0.2, 0.02, 0.015, 0.015, 0.6, '#b9b0a0');
    p.bend(0.24, 0.58, 0, -1.2 + sw * 0.8).box(0, -0.1, 0.03, 0.12, 0.24, 0.13, skin);
    p.flat().put('blob', 0, 0.03, 0, 0.5, 0.03, 0.5, '#3a3020');
  } else { // skeleton
    const bone = '#e3dcc4', dark = '#8f8670';
    p.at(x, y + (u.moving ? Math.abs(walk) * 0.04 : 0), z, dir, 1.05, Math.sin(t * 3 + u.id) * 0.04);
    legs(bone, dark, 0.07, 0.32);
    p.box(0, 0.36, 0, 0.26, 0.07, 0.14, bone).box(0, 0.5, 0, 0.06, 0.24, 0.06, bone);
    for (let i = 0; i < 3; i++) p.box(0, 0.5 + i * 0.08, 0.02, 0.3 - i * 0.02, 0.035, 0.2, bone); // ribs
    p.box(0, 0.74, 0, 0.36, 0.05, 0.14, bone).box(-0.05, 0.48, 0.14, 0.18, 0.2, 0.03, '#6a1f24', 0, 0, 0.2); // shoulders, a rag of the old colours
    p.box(0, 0.92, 0.02, 0.26, 0.24, 0.26, bone).box(0, 0.82, 0.08, 0.2, 0.06, 0.16, dark);
    p.glow(-0.06, 0.94, 0.15, 0.05, 0.05, 0.02, '#c040ff').glow(0.06, 0.94, 0.15, 0.05, 0.05, 0.02, '#c040ff');
    p.bend(-0.22, 0.72, 0, -0.5).box(0, -0.16, 0.02, 0.06, 0.32, 0.06, bone);
    p.bend(0.22, 0.72, 0, -0.9 - sw * 1.6).box(0, -0.16, 0.02, 0.06, 0.32, 0.06, bone).box(0, -0.32, 0.3, 0.06, 0.08, 0.6, '#8a5a3a').box(0, -0.32, 0.02, 0.2, 0.05, 0.05, dark);
    p.flat().glow(0, 0.03, 0, 0.45, 0.02, 0.45, '#5a2a7a');
  }
  p.flash = 0; p.flat();
}

// ---------- buildings (origin = footprint centre, front faces +z / camera) ----------
// Good's vernacular: three shingle materials, one consistent painted blue
// trim, pale limestone and dark oak. Evil's palette stays independently owned.
export const GOOD_BLUE='#3976a6';
const GOOD_ROOFS=Object.freeze({
  brown:[['#846047','#503d33'],['#75533e','#49372e'],['#8d6a50','#594336']],
  slate:[['#5c636a','#343e43'],['#50595f','#30383e'],['#687077','#3d4449']],
  // The roof material is a muted heraldic blue (TEAM[0]) rather than
  // the low-chroma trim: shaded teal otherwise wins the fixed VGA palette.
  blue:[['#326bbd','#244c91'],['#2f61b0','#203f84'],['#4080cb','#2c528f']]
});
const GOOD_ROOF_STYLE=Object.freeze({farm:'brown',stable:'brown',forestry:'blue',lodge:'brown',bakery:'brown',fishery:'slate',barracks:'slate',forge:'slate',range:'slate',pikehall:'slate',musichall:'blue',tavern:'blue',keep:'blue',temple:'blue',academy:'blue',guild:'blue',mill:'blue',dock:'slate',shipyard:'slate',navy:'blue',tower:'blue'});
const goodRoof=(type,variant)=>GOOD_ROOFS[GOOD_ROOF_STYLE[type]||'slate'][variant%3];
// Fitted ivy and flower boxes use deliberate points on actual wall faces, not
// a generic ring of props around every building. The seeded art variation
// changes which leaves/flowers catch the light with no animation churn.
const GOOD_IVY_COLORS=['#3f642e','#5c853c','#78994a'],GOOD_FLOWER_COLORS=['#e6d7a4','#cb8b88','#d5ba69'];
function goodIvy(p,x,y,z,h,seed){
  p.box(x,y+h*.5,z-.025,.035,h,.035,'#514735',0,0,.08);
  for(let j=0;j<3;j++){
    p.put('blob',x+Math.sin(j*1.7+seed)*.045,y+h*(j+.45)/3,z,.18,.24,.12,GOOD_IVY_COLORS[(j+seed)%3]);
  }
}
function goodFlowers(p,x,y,z,w,seed){
  p.box(x,y,z,w,.105,.16,'#805f40').box(x,y+.062,z,w*.91,.04,.13,'#4e4230')
    .put('blob',x,y+.115,z,w*.88,.13,.16,'#577e37');
  for(let i=0;i<3;i++)p.put('blob',x+(i-1)*w*.28,y+.20+(i%2)*.035,z+.018,.073,.077,.073,GOOD_FLOWER_COLORS[(i+seed)%3]);
}
const GOOD_SMOKE_RATES=Object.freeze({farm:1.2,tavern:2.2,forestry:.40,lodge:.62,fishery:.45,forge:.95});
export const goodSmokeRate=b=>!b.s?GOOD_SMOKE_RATES[b.type]||0:0;
// Both smithies' working flue is above the same contained rear hearth.
export const forgeVent=()=>[-.62,2.36,-.61,.14];
export function goodBuildingVent(b,art){
  // Match nominal geometry, including the wide tavern's horizontal span.
  if(b.s)return null;
  switch(b.type){
    case 'farm':return[art.variant===1?-.5:.5,1.89,-.5,.15];
    case 'tavern':return[.45*b.w/2,2.33,-.48*b.h/2,.17];
    case 'forestry':return[.28,1.538,-.67,.095];
    case 'lodge':return[.30,2.255,-.60,.12];
    case 'fishery':return[.12,1.75,-.55,.095];
    case 'forge':return forgeVent();
    case 'bakery':return[.58,1.31,-.20,.15];
    default:return null;
  }
}
const STONE = ['#b4b6b1', '#5a4f55'], STONE2 = ['#90908a', '#443a41'], ROOF = [GOOD_ROOFS.blue[0][0], '#8a231c'], ROOF2 = [GOOD_BLUE, '#5a1717'], WALL = ['#ded4b8', '#6b4a35'], BEAM = ['#523828', '#2e2226'];
const spikes = (p, y, r, n = 4) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + 0.78; p.put('cone', Math.cos(a) * r, y, Math.sin(a) * r, 0.2, 0.7, 0.2, '#e3d9b8', Math.sin(a) * -0.3, 0, Math.cos(a) * -0.3); } };
// Evil silhouette vocabulary: curved bone horns and twin tusks. Small static hunks that read as
// tusks/gothic crests at normal zoom and never change a footprint or a roofline used for picking.
const horn = (p, x, y, z, w, h, lean = 0.6, c = '#e3d9b8') => p.put('cone', x, y, z, w, h, w, c, 0, 0, lean);
const hornPair = (p, y, z, spread, w, h, c = '#e3d9b8') => { horn(p, -spread, y, z, w, h, 0.55, c); horn(p, spread, y, z, w, h, -0.55, c); };

// World scale reference: the standing worker is ~1.0 units tall; cottages should have
// a genuine adult doorway and a roof near twice that height. Each dwelling has two
// occupied cells, but seeded eaves and wall trim stay within that rectangle.
export const homeScale=b=>.88+((b.look>>>8)&3)*.018;
export function homeDimensions(b) {
  const v=b.look>>>0,k=v&3,fill=homeScale(b),width=b.w*fill,depth=b.h*fill;
  const eave=b.s?[1.14,1.18,1.15,1.20][k]:[1.24,1.29,1.21,1.26][k];
  const rise=b.s?[.49,.42,.63,.56][k]:[.59,.79,.56,.69][k];
  const longX=b.w>=b.h,side=(v>>>4)&1?1:-1,short=longX?depth:width;
  // The ridge is never centred identically: old timbers and different slopes preserve the exact lot.
  const shift=side*short*[.06,.11,.15,.09][k];
  return{width,depth,eave,rise,ridge:eave+rise,longX,shift,doorWidth:b.s?.47:.49,doorHeight:b.s?.96:1.03};
}
export function homeVent(b) {
  const {width,depth,ridge,longX,shift}=homeDimensions(b),side=(b.look>>>4)&1?1:-1;
  if(b.s)return[longX?0:shift,ridge+.045,longX?shift:0];
  return[longX?side*width*.27:shift*.45,ridge+.20,longX?shift*.45:-side*depth*.29];
}
export const homeRoofHeight=b=>homeDimensions(b).ridge+.23;

// Timber access is drawn only by the caller on a completed, paid pier cell.
// Local +z follows the path; transverse boards, bolted posts and under-deck
// bracing remain inside the cell so they cannot visually spill into sea channels.
export function drawPierCell(p,x,z,depth,s,angle,seed=0,tip=false,deckY=0){
  const beam=s?'#362c2d':'#60432c',wet=s?'#4c3b36':'#795c3d',boards=s?['#716057','#65504a','#806758']:['#b99a66','#a98b5b','#c2a473'];
  p.at(x,deckY,z,angle);
  const d=Math.max(.42,depth+deckY);
  for(const a of [-1,1]){
    p.box(a*.37,-d*.5,.04,.16,d,.16,beam).box(a*.37,-.105,0,.13,.18,.98,wet);
    p.box(a*.37,.09,.04,.185,.25,.19,beam).box(a*.37,.225,.04,.195,.035,.19,boards[1]);
  }
  p.box(0,-.18,0,.88,.105,.14,wet);
  p.box(0,-Math.min(.38,d*.44),.04,.78,.115,.11,beam,0,0,.57);
  for(let j=0;j<5;j++){
    const h=(seed*17+j*13)%11,k=(seed+j*2)%3,zz=-.4+j*.2;
    p.box((h-5)*.003,.017+(h%3)*.006,zz,.985-(h%3)*.018,.14,.190,boards[k]);
    if(j===1||j===4)p.box(-.33,.081,zz,.038,.018,.039,beam).box(.33,.081,zz,.038,.018,.039,beam);
  }
  if(tip) p.box(0,.09,.44,.92,.095,.085,wet);
}
// Dry academy access joins the paid landfall with low timber decking. Full
// cell width, no floating pile and no new physical obstruction.
export function drawBoardwalkCell(p,x,z,y,s,angle,seed){
  const wood=s?['#716057','#65504a','#806758']:['#b99a66','#a98b5b','#c2a473'],beam=s?'#3e3534':'#765737';
  p.at(x,y,z,angle);
  for(let j=0;j<5;j++){
    const h=(seed*13+j*7)%9;
    p.box((h-4)*.002,.045,-.4+j*.2,.978-(h%3)*.013,.105,.190,wood[(seed+j*2)%3]);
  }
  for(const a of [-1,1])p.box(a*.445,.013,0,.075,.105,.98,beam);
}
export function drawPortPlatform(p,b,height){
  const s=b.s,beam=s?'#382c2d':'#65492f',wet=s?'#514038':'#8b6a44',deck=s?['#6e574b','#806657','#59443d']:['#ab8d61','#bca273','#9e7e50'];
  const progress=b.done?1:Math.max(0,b.progress||0);
  if(progress<=0)return;
  const rows=Math.max(1,Math.ceil(b.h*5*Math.min(1,progress*4.5))),cx=b.x+b.w*.5;
  for(let i=0;i<rows;i++){
    const z=b.y+.1+i*.2,side=b.w*.5-.16;
    p.at(cx,0,z).box(0,-.014,0,b.w*.985,.16,.191,deck[(i+b.id)%3]);
    if(i%3===0){
      for(const a of [-1,1]){
        const x=cx+a*side,d=Math.max(.42,-height(x,z)+.08);
        p.at(x,0,z).box(0,-d*.5,0,.22,d,.22,beam).box(0,.075,0,.25,.16,.25,wet);
      }
      p.at(cx,0,z).box(0,-.18,0,b.w*.94,.18,.15,beam);
    }
  }
  const l=rows*.2;
  p.at(cx,0,b.y+l*.5).box(-b.w*.46,-.13,0,.15,.19,l,wet).box(b.w*.46,-.13,0,.15,.19,l,wet);
}
// Land-building art is deterministic from the actual world and plot identity,
// not animation time, AI/random streams, or resources. The full foundation is
// sampled once per building by the view; no terrain queries per frame.
export const EARTHEN_BUILDINGS=Object.freeze(['keep','farm','barracks','tavern','temple','stable','forge','armory','range','pikehall','lodge','guild','academy','bakery','market','orchard','fishery','musichall']);
export function buildingArt(b,worldSeed=0,ground=()=>0,base=0){
  let h=(worldSeed>>>0)^Math.imul(b.id||0,0x9e3779b1)^Math.imul(b.x+1,0x85ebca6b)^Math.imul(b.y+1,0xc2b2ae35)^Math.imul((b.slot||0)+1,0x27d4eb2f);
  for(const c of b.type)h=Math.imul(h^c.charCodeAt(0),0x85ebca6b);
  let xh=h>>>0; const dice=()=>{xh=Math.imul(xh^xh>>>16,0x7feb352d);xh=Math.imul(xh^xh>>>15,0x846ca68b);return ((xh^xh>>>16)>>>0)/4294967296;};
  const variant= Math.floor(dice()*3),wear=dice(),pitch=.90+dice()*.20,trim=dice(),parts=[];
  if(!EARTHEN_BUILDINGS.includes(b.type))return{variant,wear,pitch,trim,parts};
  const cx=b.x+b.w/2,cz=b.y+b.h/2,s=b.s,stone=s?['#55463c','#625247','#423a36']:['#8d8876','#a49a82','#77776d'];
  const soil=s?['#55443a','#634c3c','#483b34']:['#93784c','#a58a60','#85724e'];
  const add=(kind,dx,dz,w,d,top,color,tilt=0)=>{
    // Every individual footing lives on its sampled ground. The buried lower
    // portion ties it into rough soil rather than resembling a lifted tile.
    const ex=(Math.abs(Math.cos(tilt))*w+Math.abs(Math.sin(tilt))*d)*.5,ez=(Math.abs(Math.cos(tilt))*d+Math.abs(Math.sin(tilt))*w)*.5;
    const xx=Math.max(b.x+ex,Math.min(b.x+b.w-ex,cx+dx)),zz=Math.max(b.y+ez,Math.min(b.y+b.h-ez,cz+dz)),y=ground(xx,zz), topY=base+top,thick=Math.max(kind==='box'?.19:.092,topY-y+.045);
    parts.push({kind,x:xx,z:zz,y:Math.max(y+.028,topY)-thick*.49,w,d,h:thick,c:color,tilt,bed:y});
  };
  const earth=(dx,dz,w,d)=>add('blob',dx,dz,w,d,.015,soil[Math.floor(dice()*3)],(dice()-.5)*.19);
  if(b.type==='farm'){
    // Footprint is an old, asymmetric beaten yard, never a square platform.
    for(const [dx,dz,w,d]of [[-.10,.00,1.66,1.46],[-.46,.34,.83,.65],[.49,.32,.72,.79],[.18,.64,.70,.46]])
      earth(dx+(dice()-.5)*.09,dz+(dice()-.5)*.09,w*(.94+dice()*.08),d*(.94+dice()*.08));
    // Isolated low stones under the shelter posts enlarge the earthy footing
    // without laying an artificial road or blocking the trough.
    for(const dx of [-.61,.61])add('blob',dx,-.54,.34,.30,.044,stone[0],dice()*.3);
  }else if(b.type==='stable'){
    // Stables keep a broad trampled paddock under the actual stall roof;
    // its entrance is earth/straw or mud, not a large square platform.
    earth(-.2,-.18,2.42,1.28);earth(.72,.21,1.15,.99);
    earth(-.67,.48,1.11,.70);earth(.51,.58,.88,.55);
    for(const [px,pz]of [[-1.22,-.62],[-1.22,.14],[.50,-.61],[.50,.14]])add('blob',px,pz,.27,.27,.061,stone[variant],dice()*.35);
    for(const z of [.34,.54])for(const dx of [-.45,.28])add('blob',dx,z,.17,.11,.031,s?'#473a35':'#bda478',dice()*.28);
  }else if(b.type==='forge'){
    // Packed ash and worn earth under the actual open work bay, individual
    // hearth/column stones, and a flush unblocked southern approach.
    earth(0,-.22,1.70,1.33);earth(-.55,.45,.73,.78);earth(.56,.46,.70,.76);
    add('box',-.62,-.61,.47,.45,.075,stone[0]);
    for(const px of [-.83,.83])for(const pz of [-.78,.14])add('blob',px,pz,.23,.23,.06,stone[variant],dice()*.32);
    add('blob',-.65,.67,.36,.23,.025,s?'#413634':'#78644f',dice()*.30);
    add('blob',.62,.60,.32,.29,.025,s?'#524038':'#85745e',dice()*.30);
  }else if(b.type==='range'){
    // Soil joins the side shelter to the open shooting court and existing
    // entry. Irregular low scuffs fade outward instead of a square floor.
    earth(-.64,-.23,1.64,1.24);earth(.56,-.25,1.65,1.11);
    earth(.31,.37,1.73,.86);earth(-.39,.64,.83,.49);
    // Every post and target stand has a sampled native-ground footing.
    for(const dx of [-1.35,-.525])for(const dz of [-.82,.32])
      add('blob',dx,dz,.22,.23,.049,stone[variant],dice()*.35);
    for(const dx of [.0675,1.035])add('blob',dx,-.38,.47,.30,.036,stone[variant],dice()*.35);
    for(const [dx,dz]of [[-.95,.77],[.96,.57],[.21,-.71]])add('blob',dx,dz,.19,.13,.023,soil[variant],dice()*.7);
  }else if(b.type==='pikehall'){
    // Training yards are churned earth from use, not raised platforms.
    const west=.81,east=.81;
    earth(0,-.19,b.w*.85,1.25);earth(-west*.59,.44,b.w*.39,.68);earth(east*.50,.45,b.w*.43,.72);
    for(const xx of [-west,east])for(const zz of [-.76,.76])
      add('blob',xx,zz,.26,.26,.052,stone[variant],dice()*.5);
    for(const xx of [-west*.8,east*.76])add('blob',xx,.67,.23,.15,.025,soil[variant],dice()*.6);
  }else if(b.type==='lodge'){
    // Worn little doorstep and woodland earth blend into the actual forest
    // plot. Low boulders underneath the logs tie the hut to the soil.
    earth(-.17,-.12,1.65,1.30);earth(-.45,.64,.63,.65);earth(.52,.53,.66,.61);
    for(const xx of [-.79,.55])for(const zz of [-.72,.41])add('blob',xx,zz,.29,.24,.071,stone[variant],dice()*.45);
    for(const xx of [-.80,.48])add('blob',xx,.64,.17,.15,.037,s?'#6f5850':'#65734c',dice()*.65);
  }else if(b.type==='guild'||b.type==='academy'){
    // Fitted stones support the actual circular observatory/library walls.
    // Broken perimeter follows soil and leaves the southern door open.
    const round=b.type==='guild'||s,rx=b.type==='guild'?.69:.80,rz=b.type==='guild'?.69:.67;
    earth(0,-.06,rx*1.95,rz*1.95);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5+(dice()-.5)*.12;
      if(Math.cos(a)>.65&&Math.abs(Math.sin(a))<.57)continue;
      const dx=Math.sin(a)*rx,dz=Math.cos(a)*rz-.06;
      add(round?'blob':'box',round?dx:Math.max(-rx,Math.min(rx,dx*1.2)),round?dz:Math.max(-rz,Math.min(rz,dz*1.2)),.27+dice()*.10,.24+dice()*.08,.055+dice()*.045,stone[(i+variant)%3],round?a*.25:(dice()-.5)*.08);
    }
    for(const dx of [-.62,.62])add('blob',dx,.61,.24,.19,.033,s?'#655044':'#6e785b',dice()*.5);
  }else if(b.type==='bakery'){
    // Clay oven, timber shop and trampled working yard each touch native
    // ground independently; no square pavilion floor.
    earth(-.27,-.22,1.30,1.16);earth(.46,.09,.94,.88);earth(-.44,.57,.64,.61);
    for(const xx of [-.78,.34])for(const zz of [-.72,.18])add('blob',xx,zz,.29,.24,.070,stone[variant],dice()*.48);
    for(const zz of [-.23,.33])add('blob',.60,zz,.37,.31,.053,stone[0],dice()*.30);
  }else if(b.type==='market'){
    // Trampled trading yard and grounded sockets for the actual stall posts.
    earth(0,-.10,1.65,1.34);earth(-.50,.43,.74,.83);earth(.48,.48,.75,.72);
    for(const xx of [-.78,.78])for(const zz of [-.65,.38])add('blob',xx,zz,.25,.23,.060,stone[variant],dice()*.45);
    for(const xx of [-.69,.65])add('blob',xx,.73,.20,.13,.028,soil[0],dice()*.5);
  }else if(b.type==='orchard'){
    // Four cultivated root beds or small irregular fungal loam mounds,
    // not a solid rectangle of uniformly colored sod.
    for(const xx of [-.53,.53])for(const zz of [-.50,.42])earth(xx,zz,.70+dice()*.08,.66+dice()*.09);
    earth(-.05,.61,.44,.59);
    for(const xx of [-.83,.83])for(const zz of [-.76,.69])add('blob',xx,zz,.22,.19,.037,stone[variant],dice()*.48);
  }else if(b.type==='fishery'){
    // Damp shoreline yard, land post sockets, and entrance stones; the
    // actual fishing shore/boat/harbor remain independent simulation sites.
    earth(-.20,-.30,1.44,1.14);earth(-.45,.54,.67,.65);earth(.54,.36,.72,.78);
    for(const xx of [-.78,.31])for(const zz of [-.77,.15])add('blob',xx,zz,.27,.24,.066,stone[variant],dice()*.45);
    for(const xx of [-.69,.62])add('blob',xx,.69,.20,.16,.025,s?'#5c4b42':'#738068',dice()*.5);
  }else if(b.type==='musichall'){
    // The music courtyard is worn earth, with individual timber sockets
    // and wall footings supporting the real hall rather than a square slab.
    earth(-.10,-.19,1.55,1.18);earth(.38,.50,.86,.74);earth(-.48,.62,.72,.60);
    for(const xx of [-.76,.66])for(const zz of [-.67,.24])add('blob',xx,zz,.28,.25,.063,stone[variant],dice()*.50);
    for(const xx of [-.78,.76])add('blob',xx,.68,.22,.18,.04,s?'#675047':'#798061',dice()*.5);
  }else if(!s){
    const specs={
      keep:[2.72,2.64,-.04,0],barracks:[2.53,1.43,-.17,0],tavern:[1.62,1.33,-.17,-.07],
      temple:[1.29,1.65,-.08,0],armory:[1.73,1.73,0,0]
    };
    const [w,d,zz,xx]=specs[b.type];
    // Chamfered stepped perimeter courses, uneven sized limestone blocks.
    // The center of the footing under the wall is flush earth; the visible
    // course is made of individual overlapping mortared stones.
    const seg=Math.ceil(w/.57),len=w/seg;
    for(const sign of [-1,1])for(let i=0;i<seg;i++){
      const dx=xx-w/2+len*(i+.5),z=zz+sign*d*.47;
      if(sign>0&&Math.abs(dx)<.42)continue; // doorway joins ground naturally
      add('box',dx,z,len*(.93+dice()*.05),.22+dice()*.08,.09+dice()*.045,stone[(i+variant)%3],(dice()-.5)*.07);
    }
    const ds=Math.ceil(d/.54),dl=d/ds;
    for(const side of [-1,1])for(let i=0;i<ds;i++){
      const dz=zz-d/2+dl*(i+.5);
      add('box',xx+side*w*.47,dz,.24+dice()*.08,dl*(.92+dice()*.055),.08+dice()*.035,stone[(i+variant+1)%3],(dice()-.5)*.07);
    }
    // Footing shoulders crumble into tiny stones and moss, staying inside
    // the actual plot. No broad raised pad over the surrounding ground.
    for(const sign of [-1,1]){
      earth(xx+sign*w*.40,zz+d*.42,.37,.28);
      if(dice()<.67)add('blob',xx+sign*w*.42,zz+d*.41,.20+dice()*.09,.16,.062,['#65734c','#75835a','#58684a'][variant],dice()*.24);
    }
  }else{
    const rx=b.type==='keep'?1.21:b.type==='barracks'?1.22:b.type==='armory'?.82:b.type==='temple'?.77:.74,
      rz=b.type==='keep'?1.20:b.type==='barracks'?.67:b.type==='armory'?.81:b.type==='temple'?.77:.72;
    const count=b.type==='keep'?12:10;
    // Tribal circles rise from packed earth, irregular boulders and timber
    // sockets rather than a mechanical identical disk. Break at south gate.
    earth(0,-.06,Math.min(b.w*.89,rx*2.10),Math.min(b.h*.87,rz*2.20));
    for(let i=0;i<count;i++){
      const a=(i+.12*(dice()-.5))*Math.PI*2/count;
      if(Math.cos(a)>.76&&Math.abs(Math.sin(a))<.62)continue;
      add('blob',Math.sin(a)*rx,Math.cos(a)*rz-.08,.29+dice()*.17,.26+dice()*.15,.065+dice()*.10,stone[(i+variant)%3],a*.31);
      if(i%4===variant&&dice()<.58)add('blob',Math.sin(a)*rx*.92,Math.cos(a)*rz*.91-.08,.20,.14,.038,'#766347',a*.7);
    }
  }
  return{variant,wear,pitch,trim,parts};
}
export function drawBuildingFooting(p,art,progress=1){
  for(let i=0;i<art.parts.length;i++){
    if(i>=Math.ceil(progress*art.parts.length))break;
    const o=art.parts[i];p.at(o.x,o.y,o.z,o.tilt).put(o.kind,0,0,0,o.w,o.h,o.d,o.c);
  }
}
// A paid wall cell is one actual section, not a cosmetic fence stretching
// across unbuilt territory. Its cardinal links are owned by the simulation.
export function drawWall(p,b,base=0){
  p.at(b.x+.5,base,b.y+.5);
  const mask=b.wallLinks||((b.wallAxis===0)?3:12),g=b.done?1:Math.max(.07,b.progress||0);
  const damage=b.done&&b.max&&b.hp/b.max<.47,gate=b.done?(b.wallGate||0):0,evil=!!b.s;
  const color=evil?'#554237':'#aaa69b',cap=evil?'#3e322c':'#cecabd',foot=evil?'#3c322d':'#85877e';
  const h=(evil?.83:.68)*(damage?.72:1);
  // A plain continuous fence or capped limestone wall, with contained end
  // posts. Construction grows from the ground; only actual paid links join.
  p.box(0,.075*g,0,.37,.15*g,.37,foot)
    .box(0,(.15+h*.5)*g,0,.31,h*g,.31,color)
    .box(0,(.19+h)*g,0,.38,.08*g,.38,cap);
  for(const [bit,dx,dz] of [[1,1,0],[2,-1,0],[4,0,1],[8,0,-1]]){
    if(!(mask&bit))continue;
    const span=(y,w,hh,c)=>p.box(dx*.25,y*g,dz*.25,dx?.5:w,hh*g,dx?w:.5,c);
    span(.075,.34,.15,foot);
    span(.15+h*.5,.25,h,color);
    span(.19+h,.31,.08,cap);
    // Restrained vertical timber seams or masonry joints, not individual towers.
    if(evil)span(.44,.27,.055,foot);
  }
  // An existing open passage remains open. Each finished endpoint supplies
  // one taller jamb within its own paid footprint, with no phantom wall.
  for(const [bit,dx,dz] of [[1,1,0],[2,-1,0],[4,0,1],[8,0,-1]]){
    if(!(gate&bit))continue;
    const x=dx*.34,z=dz*.34,jh=evil?1.26:1.16;
    p.box(x,jh*.5,z,.24,jh,.24,evil?'#49362d':'#b8b3a6')
      .box(x,jh+.045,z,.31,.09,.31,cap)
      .box(x,jh-.20,z,.265,.08,.265,evil?'#373235':'#85877e');
  }
  return p;
}
// Evil civic material families: smoked leather, coal-stained timber and
// iron-dark cloth with oxblood hides and faded crimson seams. Dark
// structural material remains distinct from the faction’s dyed coverings.
const EVIL_TAR=['#393238','#443a36','#34343a'];
const EVIL_HIDE=['#524235','#47392f','#59483a'];
const EVIL_COAL=['#2e2c32','#383138','#3c352f'];
const EVIL_RED_HIDE=['#994136','#85333a','#a24a37'];
const EVIL_RED_DARK=['#752e30','#873932','#763b3a'];
const EVIL_RED_TRIM=['#ac493d','#a0393d','#b14c38'];
const EVIL_IRON='#6a6465',EVIL_SHADOW='#332b30',EVIL_BONE='#c7b79a';
// Decorative empty iron rings and hooks, fastened to existing timber/stone.
// A chain uses two small interlocking silhouettes rather than a solid cable.
function evilChain(p,x,y,z,n=2,k=.14){
  const w=k*.70,h=k*.91,bar=k*.22;
  for(let i=0;i<n;i++){
    const yy=y-i*k*.80;
    if(i%2){
      p.box(x,yy,z-w*.50,bar,h,bar,EVIL_IRON).box(x,yy,z+w*.50,bar,h,bar,EVIL_SHADOW);
      p.box(x,yy+h*.43,z,bar,bar,w+bar,EVIL_IRON).box(x,yy-h*.43,z,bar,bar,w+bar,EVIL_SHADOW);
    }else{
      p.box(x-w*.50,yy,z,bar,h,bar,EVIL_IRON).box(x+w*.50,yy,z,bar,h,bar,EVIL_SHADOW);
      p.box(x,yy+h*.43,z,w+bar,bar,bar,EVIL_IRON).box(x,yy-h*.43,z,w+bar,bar,bar,EVIL_SHADOW);
    }
  }
}
function evilHook(p,x,y,z,k=.15){
  p.box(x,y-k*.30,z,k*.24,k*.82,k*.24,EVIL_IRON)
    .box(x+k*.27,y-k*.68,z,k*.62,k*.24,k*.24,EVIL_SHADOW)
    .box(x+k*.55,y-k*.42,z,k*.22,k*.55,k*.22,EVIL_IRON,0,0,-.18);
}
function evilSkull(p,x,y,z,k=.28){
  p.put('blob',x,y+k*.08,z,k,k*.75,k*.37,EVIL_BONE)
    .box(x,y-k*.33,z+k*.10,k*.55,k*.29,k*.24,'#ac9778')
    .box(x-k*.19,y+k*.08,z+k*.19,k*.23,k*.19,k*.09,'#241e26')
    .box(x+k*.19,y+k*.08,z+k*.19,k*.23,k*.19,k*.09,'#241e26')
    .box(x,y-k*.13,z+k*.21,k*.14,k*.13,k*.07,'#30272b');
}
function evilRack(p,x,y,z){
  // An empty, macabre ironwork display mounted on the existing wall:
  // crossed timber braces, two dangling fittings, no victims or gore.
  for(const a of [-1,1])p.box(x+a*.18,y-.21,z,.075,.46,.07,'#392b2a',0,0,a*.16);
  p.box(x,y,z,.47,.075,.10,'#51403a').box(x,y+.012,z+.055,.46,.042,.027,EVIL_IRON);
  evilChain(p,x-.13,y-.10,z+.07,2,.12);
  evilHook(p,x+.13,y-.075,z+.07,.13);
}
// A recessed civic doorway assembled from actual jambs, a lintel, one
// inset leaf and a worn threshold. All pieces stay within the existing plot;
// this is art, not a closed obstacle in the simulation's southern approach.
export function drawCivicDoor(p,s,dx,dz,w,h,halfDepth=1,bottom=0,stone=false){
  const jamb=s?'#49332e':stone?'#b4aa94':'#6e5037',edge=s?'#776662':stone?'#d4c9ae':'#987449';
  const dark='#1a141a',leaf=s?'#56352f':'#5e422e',band=s?'#74666a':'#93846e';
  // The opening is dark, not an oversized dark beam-backed rectangle.
  p.box(dx,bottom+h*.50,dz+.027,w,h,.055,dark);
  const postW=.095,face=Math.min(halfDepth-.045,dz+.059);
  for(const sign of [-1,1]){
    p.box(dx+sign*(w*.5+.035),bottom+h*.51,face,postW,h+.025,.108,jamb);
    p.box(dx+sign*(w*.5+.035),bottom+.075,face+.014,.117,.14,.095,edge);
  }
  if(s){
    // Short stepped iron/oxblood arch impression: two angled shoulder
    // blocks and a small dark cap leave a clear central mouth.
    p.box(dx-w*.30,bottom+h+.019,face,w*.43,.10,.11,'#6a4b43',0,0,.20)
      .box(dx+w*.30,bottom+h+.019,face,w*.43,.10,.11,'#6a4b43',0,0,-.20)
      .box(dx,bottom+h+.064,face,w*.37,.10,.11,'#8c4238');
  }else{
    p.box(dx,bottom+h+.034,face,w+.16,.105,.13,edge);
    if(stone)p.box(dx,bottom+h+.10,face-.012,w*.53,.042,.10,jamb);
    else p.box(dx,bottom+h+.066,face+.055,w*.40,.038,.024,GOOD_BLUE);
  }
  // One narrow hinged leaf reads as timber/iron in the dark entrance
  // without filling the opening. A central open gap remains visible.
  const side=s?1:-1,leafX=dx+side*w*.29,leafZ=Math.min(halfDepth-.018,dz+.079);
  p.box(leafX,bottom+h*.47,leafZ,w*.32,h*.80,.032,leaf)
    .box(leafX,bottom+h*.65,leafZ+.017,w*.33,.045,.022,band)
    .box(leafX-side*w*.075,bottom+h*.42,leafZ+.021,.038,.052,.025,band);
  const stepDepth=Math.min(.185,Math.max(.07,halfDepth-dz+.035)),stepZ=Math.min(halfDepth-stepDepth*.5,dz+.125);
  // Threshold begins at the existing wall foot; never overhangs an adjacent street.
  p.box(dx,bottom+.035,stepZ,w+.13,.075,stepDepth,s?'#594439':stone?'#9b9787':'#99836a');
  return p;
}
const CIVIC_DOORS=new Set(['barracks','temple','stable','mill','armory','guild','academy','tavern','musichall','forestry','lodge','bakery','fishery']);
export function drawBuilding(p, b, t, night, art=null, base=0) {
  const s = b.s, x = b.x + b.w / 2, z = b.y + b.h / 2, lit = night > 0.35 || s, win = s ? '#ff7a2a' : '#ffd873';
  p.flash = b.flash > 0 ? 0.14 : 0;
  if(b.type==='wall'){drawWall(p,b,base);p.flash=0;return;}
  art ||= base?buildingArt(b,0,()=>base,base):buildingArt(b);
  if(EARTHEN_BUILDINGS.includes(b.type)&& (b.done||b.progress>.02))drawBuildingFooting(p,art,b.done?1:Math.min(1,b.progress*3));
  if (!b.done) { // foundations rise inside scaffolding
    const g = Math.max(0.12, b.progress), w = b.w * 0.8, d = b.h * 0.8;
    p.at(x,base,z);
    if(b.type==='dock'||b.type==='shipyard'){
      // Open timber frame is erected over the actual paid deck, not a solid
      // rectangular stone foundation floating on the ocean.
      for(const a of [-1,1])p.box(a*w*.42,g*.55,-d*.28,.12,g*1.1,.12,'#896747');
      p.box(0,g*1.06,-d*.28,w*.9,.10,.11,'#b18d5b');
    }else{
      if(!EARTHEN_BUILDINGS.includes(b.type))p.box(0,0.05,0,b.w*.95,.12,b.h*.95,'#6a5240');
      if(b.progress>.02)p.box(0, g*.6,0,w,g*1.2,d,b.type==='farm'?WALL[s]:STONE[s]);
    }
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.box(i * b.w * 0.45, 0.8, j * b.h * 0.45, 0.1, 1.6, 0.1, '#a5794a');
    p.box(0, 1.1, b.h * 0.45, b.w * 0.95, 0.08, 0.1, '#a5794a').box(0, 1.1, -b.h * 0.45, b.w * 0.95, 0.08, 0.1, '#a5794a'); p.flash = 0; return;
  }
  p.at(x,base,z);
  // Art is drawn for a nominal footprint (2×2, keeps 3×3, barracks/stable 3×2, towers 1×1); scale safely onto the real w×h.
  const nom = b.type==='home'?[b.w,b.h]:b.type === 'keep' ? [3, 3] : (['barracks', 'stable', 'dock', 'shipyard','mill'].includes(b.type)) ? [3, 2] : (b.type === 'tower' || b.type === 'home') ? [1, 1] : [2, 2];
  if (b.w !== nom[0] || b.h !== nom[1]) p.span(b.w / nom[0], b.h / nom[1]);
  const window_ = (wx, wy, wz, w = 0.2, h = 0.28) => (!s||lit) ? p.glow(wx, wy, wz, w, h, 0.06, lit?win:'#ae8d60') : p.box(wx, wy, wz, w, h, 0.06, '#26283a');
  const door = (dx,dz,w=.5,h=.65) => {
    // Workers stand ~1.0 units tall. The larger civic halls have enough wall
    // above their old undersized apertures for a clearer full-height entrance.
    const hall=['barracks','range','pikehall','temple','academy','tavern','guild','armory','forge','musichall','stable','lodge','bakery','fishery'].includes(b.type);
    if(hall){w=Math.max(w,.46);h=Math.max(h,.96);}
    if(CIVIC_DOORS.has(b.type))return drawCivicDoor(p,s,dx,dz,w,h,nom[1]*.5,0,['temple','mill','armory','guild','academy'].includes(b.type));
    return p.box(dx,h/2,dz,w+.14,h+.12,.08,BEAM[s]).box(dx,h/2,dz+.03,w,h,.08,'#1a141a');
  };
  const flag = (fx, fy, fz) => { p.box(fx, fy + 0.45, fz, 0.07, 0.9, 0.07, '#3a2c28'); for (let i = 0; i < 3; i++) p.box(fx + 0.17 + i * 0.2, fy + 0.72 + Math.sin(t * 5 + fx - i * 1.1) * 0.05, fz, 0.21, 0.32 - i * 0.05, 0.06, TEAM[s].main); };
  const materialRoof=['barracks','stable','forge','range','pikehall','lodge','academy','bakery','fishery','market','musichall'].includes(b.type);
  // Broad hide skirt and raised smoke cap share one pole axis.
  const hideCap = (cx, y, cz, w, h, d, hide, binding) => {
    p.put('drum', cx, y + .04, cz, w, .1, d, binding)
      .put('cone', cx, y + h * .44, cz, w, h * .88, d, hide)
      .put('cone', cx, y + h * .77, cz, w * .46, h * .46, d * .46, materialRoof?roofMix(hide,binding,.42):binding);
    if(materialRoof){
      // Short hide repairs follow the shape instead of wrapping it in stripes.
      for(const side of [-1,1]){
        const a=(side>0?.20:.32)+art.trim*.12,r=1-a;
        p.box(cx+(art.variant-1)*w*.10,y+h*.88*a+.034,cz+side*d*.5*r,w*.19,.035,Math.min(.29,d*.23),roofMix(hide,binding,side>0?.24:.42),side*Math.atan2(h*.79,d*.5));
      }
    }
  };
  const gable = (gx, gy, gz, w, h, d, c, c2) => { // stepped pitched roof, ridge along x
    if(!s){[c,c2]=goodRoof(b.type,art.variant);}
    const eaveColor=s?c2:GOOD_BLUE;
    if(materialRoof && w>=.7){
      // Inset solid courses beneath continuous sloping slate, with short,
      // staggered individual repairs instead of broad alternating stripes.
      const span=d*.5, angle=Math.atan2(h,span), slope=Math.hypot(h,span);
      for(let i=0;i<4;i++)p.box(gx,gy+h*(i+.5)/4,gz,w-.07,h/4+.01,d*(1-(i+1)/4.4),roofMix(c,c2,.20));
      for(const side of [-1,1]){
        p.box(gx,gy+h*.5,gz+side*span*.5,w,.086,slope,roofMix(c,c2,.60),side*angle);
        const cols=w<1.6?3:5;
        for(let row=0;row<3;row++){
          const f=(row+.5)/3,dd=slope/3-.021;
          // Every course is a staggered masonry bond, clipped at the
          // verge. Visible seams are narrow, with only a few darker slates.
          const offset=(row+art.variant)%2?.5:0;
          for(let j=-1;j<cols;j++){
            const left=Math.max(0,(j+offset)/cols),right=Math.min(1,(j+offset+1)/cols);
            if(right-left<.045)continue;
            const ww=w*(right-left)-.018,xfrac=(left+right)*.5;
            const tint=(row*7+j*3+art.variant+Math.floor(art.trim*3)+(side>0?3:1)+30)%5;
            p.box(gx+(xfrac-.5)*w,gy+h*f+.051*Math.cos(angle),gz+side*span*(1-f)+side*.051*Math.sin(angle),ww,.025,dd,roofMix(c,c2,[.04,.09,.16,.08,.32][tint]),side*angle);
          }
        }
      }
      p.box(gx,gy+h+.025,gz,w-.08,.068,.105,roofMix(c,c2,.69));
      for(const side of [-1,1])p.box(gx,gy+.012,gz+side*span,w+.02,.065,.065,s?roofMix(c,c2,.63):eaveColor);
      return;
    }
    for (let i = 0; i < 4; i++) p.box(gx, gy + h * (i + 0.5) / 4, gz, w - i * 0.05, h / 4 + 0.01, d * (1 - i / 4.4), s?(i%2?c:c2):roofMix(c,c2,[.20,.28,.34,.25][i%4]));
    p.box(gx, gy + 0.025, gz - d / 2, w + 0.04, 0.07, 0.08, eaveColor).box(gx, gy + 0.025, gz + d / 2, w + 0.04, 0.07, 0.08, eaveColor);
    p.box(gx, gy + h + 0.015, gz, w - 0.12, 0.07, 0.12, c2); // continuous eaves and ridge tie the stepped courses together
  };
  const dormer = (dx, dy, dz, w, c, c2) => { // a framed face embedded in the front slope, with its own cross-gable
    p.box(dx, dy, dz, w, 0.32, 0.28, s ? STONE2[1] : WALL[0]);
    p.box(dx - w / 2, dy, dz + 0.15, 0.05, 0.34, 0.05, BEAM[s]).box(dx + w / 2, dy, dz + 0.15, 0.05, 0.34, 0.05, BEAM[s]);
    window_(dx, dy, dz + 0.16, w * 0.46, 0.18);
    p.bend(dx, dy + 0.16, dz, 0, Math.PI / 2); gable(0, 0, 0, 0.44, 0.25, w + 0.16, c, c2); p.flat();
  };
  switch (b.type) {
    case 'keep': {
      if (!s) { // a limestone citadel: weighty curtain walls, four tiered towers and a ceremonial south gate
        const wall = '#d2cfc1', light = '#eee7d5', shade = '#9b9c92';
        p.box(0, .15, -.09, 2.28, .25, 2.08, shade)
          .box(0, 1.12, -.1, 2.12, 1.68, 1.9, wall).box(0, .5, -.1, 2.2, .16, 1.98, shade)
          .box(0, 1.82, -.1, 2.26, .18, 2.04, light).box(0, 2, -.1, 2.3, .16, 2.08, shade);
        for (const wy of [.72, 1.18, 1.58]) p.box(0, wy, .856, 1.4, .045, .035, shade);
        for (const bx of [-.66, .66]) p.box(bx, .53, 1.01, .27, .58, .38, shade)
          .box(bx, 1.01, .97, .21, .48, .29, wall).box(bx, 1.38, .93, .15, .28, .22, light);
        for (const i of [-1, 1]) {
          const rx = i * .98, tx = i * 1.04, tz = .73;
          p.put('drum', rx, 1.35, -.82, .72, 2.2, .72, wall).put('drum', rx, .53, -.82, .82, .16, .82, shade)
            .put('drum',rx,2.32,-.82,.86,.18,.86,light).put('cone',rx,2.82+art.trim*.05,-.82,.94,.85+art.trim*.1,.94,goodRoof('keep',art.variant)[0]);
          p.box(tx, 1.16, tz, .68, 1.84, .72, wall).box(tx, .48, tz, .76, .16, .8, shade)
            .box(tx, 1.86, tz, .76, .14, .8, light).box(tx, 2.1, tz, .84, .2, .88, shade)
            .box(tx, 2.25, tz, .74, .12, .78, wall).box(tx, 2.325, tz, .5, .05, .54, ROOF2[0]);
          for (const k of [-1, 0, 1]) for (const j of [-1, 1]) p.box(tx + k * .27, 2.44, tz + j * .34, .18, .3, .18, light);
          for (const k of [-1, 1]) p.box(tx + k * .32, 2.44, tz, .18, .3, .2, light);
          for (const wy of [.7, 1.05, 1.4, 1.72]) p.box(tx + i * .23, wy, 1.098, .18, .12, .045, light);
          window_(tx, 1.22, 1.102, .15, .36); window_(tx, 1.7, 1.102, .13, .28);
          p.box(tx + i * .347, 1.38, tz, .045, .38, .14, '#343b49');
        }
        p.box(0, 2.64, -.28, 1.18, 1.2, 1.12, wall).box(0, 2.14, -.28, 1.28, .14, 1.2, shade)
          .box(0, 3.23, -.28, 1.34, .16, 1.28, light).put('pyr', 0, 3.62, -.28, 1.48, .7, 1.4, ROOF[0]);
        for (const wx of [-.36, 0, .36]) window_(wx, 2.69, .286, .17, .42);
        p.box(0, 2.24, .302, .54, .24, .06, TEAM[0].main).box(0, 2.24, .337, .09, .24, .025, TEAM[0].trim);
        // A deep dark arch, pale stepped lintel and large gonfalon make the entrance legible at battlefield zoom.
        p.box(0, .91, .98, .88, 1.38, .44, wall).box(0, .7, 1.218, .7, 1.08, .08, shade)
          .box(0, .66, 1.268, .52, .9, .06, '#202635');
        p.box(-.155,.67,1.307,.20,.80,.034,'#62462f').box(-.155,.91,1.329,.206,.053,.026,'#8d8070')
          .box(-.10,.64,1.332,.036,.064,.025,'#a29b83');
        for (const gx of [-.4, .4]) p.box(gx, .85, 1.25, .16, 1.28, .18, light).box(gx, .28, 1.31, .24, .16, .28, shade);
        p.box(0, 1.44, 1.25, .98, .18, .2, light).box(0, 1.59, 1.22, .74, .14, .24, wall)
          .box(0, 1.69, 1.18, .9, .1, .42, ROOF2[0]).box(0, 1.23, 1.31, .38, .36, .05, TEAM[0].main)
          .box(0, 1.23, 1.343, .07, .36, .025, TEAM[0].trim);
        p.box(0, .07, 1.36, 1.12, .12, .28, shade).box(0, .15, 1.25, .94, .12, .28, wall);
        goodIvy(p,art.variant===1?-1.26:1.26,.34,1.13,.82,art.variant);
        goodFlowers(p,-1.08,.50,1.12,.35,art.variant);
        flag(0, 3.45, -.28);
      } else {
        // A stockade wrapped around the chief's tiered watch drum. Leave the southern gate open.
        const basalt = '#38323b', dark = '#211d27', iron = '#5c5151', red = '#862c2c';
        p.put('drum', 0, .88, -.06, 2.54, 1.74, 2.58, basalt)
          .put('drum', 0, 1.68, -.06, 2.65, .2, 2.67, iron);
        for (let i = 1; i < 12; i++) {
          const a = i * Math.PI / 6, px = 1.24 * Math.sin(a), pz = 1.24 * Math.cos(a);
          const h=(i%2?1.85:2.08)+.11*Math.sin(i*1.7+art.trim*6.28);
          p.put('drum', px, h / 2, pz, .26, h, .26, i % 2 ? '#49392f' : '#322a2e')
            .put('cone', px, h + .2, pz, .26, .45, .26, i%3?'#67564a':'#b3a083');
        }
        p.put('drum', -.22, 2.35, -.23, 1.42, 1.32, 1.44, '#39303a')
          .put('drum', -.22, 2.9, -.23, 1.54, .19, 1.56, iron);
        hideCap(-.22, 3, -.23, 1.74, .78, 1.76, EVIL_RED_DARK[art.variant], EVIL_COAL[art.variant]);
        window_(-.22, 2.44, .5, .21, .4);
        flag(-.22, 3.51, -.23);
        // A recessed crimson gate with an iron portcullis sits under a stepped, skull-topped lintel.
        p.box(0, .85, 1.01, .94, 1.34, .62, dark).box(0, .68, 1.337, .68, 1.04, .08, red)
          .box(0, .63, 1.383, .5, .9, .05, '#130f16');
        for (const gx of [-.18, 0, .18]) p.box(gx, .63, 1.417, .035, .88, .035, iron);
        for (const gy of [.36, .66, .94]) p.box(0, gy, 1.421, .52, .035, .035, iron);
        for (const gx of [-.43, .43]) p.box(gx, .88, 1.34, .16, 1.34, .18, iron);
        p.box(0, 1.52, 1.31, 1.08, .2, .3, basalt).box(0, 1.68, 1.27, .74, .14, .36, red)
          .box(0, 1.68, 1.45, .24, .24, .06, '#d8cbaa')
          .glow(-.055, 1.7, 1.485, .04, .04, .025, '#ff4a24').glow(.055, 1.7, 1.485, .04, .04, .025, '#ff4a24');
        hornPair(p, 1.76, 1.28, .3, .09, .46, '#cfc4a0');
        p.box(0, .09, 1.38, 1.16, .14, .24, dark).box(0,.164,1.405,.63,.025,.13,'#685449');
        for(const a of [-1,1])evilChain(p,a*.43,1.35,1.44,3,.15);
      }
      break;
    }
    case 'farm': {
      // The muddy Evil pig pen is a few overlapping low, irregular patches rather than a square platform.
      if (s) {

        // Broken low rails flank the muddy entrance: no closed fence blocks the roaming pigs.
        for (const [px,pz,angle] of [[-.84,.15,.2+art.trim*.17],[-.71,.59,.62],[.82,.06,-.25+art.wear*.22]]) {
          p.put('drum',px,.18,pz,.09,.34,.09,'#66503d',0,angle,.12)
           .box(px,.22,pz,.08,.07,.40,'#56392c',0,angle,.08);
        }
      } else {
        // An earthen farmyard worn around its shelter and trough, not a square plinth.

        for(const [x,z,r] of [[-.6,.35,.4],[.6,.5,1.1],[.05,.81,-.5],[-.3,.66,-.4]]){
          p.box(x,.035,z,.20,.018,.023,'#c7a673',0,r)
            .box(x+.06,.037,z+.04,.12,.018,.022,'#d5b87c',0,r+.7);
        }
      }
      p.box(.45,.14,.72,.7,.12,.24,BEAM[s]).box(.45,.2,.72,.6,.04,.16,'#c9a85a'); // feed trough; the animals themselves roam (drawAnimal)
      if (s) {
        p.put('drum', 0, .48, -.3, 1.45, .86, 1.06, '#49382e');
        hideCap(0, .91, -.3, 1.74, .78*art.pitch, 1.34, EVIL_RED_DARK[art.variant], EVIL_HIDE[art.variant]);
        if(art.variant===1)p.box(-.65,.48,.18,.10,.80,.10,'#614831').put('cone',-.65,.97,.18,.12,.25,.12,'#bba58a');
        door(-.3, .2, .32, .5); window_(.35, .5, .19);
        p.put('drum', .45, 1.3, -.46, .24, .96, .24, STONE2[1]);
        evilSkull(p,-.30,.84,.26,.19);evilChain(p,-.64,.59,.23,2,.12);
        break;
      }
      p.box(0, 0.5, -0.3, 1.45, 0.85, 1.0, WALL[s]).box(0, 0.88, -0.3, 1.5, 0.1, 1.05, BEAM[s]); door(-0.3, 0.2, 0.32, 0.5); window_(0.35, 0.5, 0.21);
      gable(0,.92,-.3,1.75,.85*art.pitch,1.35,['#c9963e','#b68a41','#d7a953'][art.variant],'#a87830');
      p.box(art.variant===1?-.5:.5,1.59,-.5,.24,.60,.24,STONE2[s]);
      if(art.variant===2)p.box(.72,.45,.22,.07,.80,.09,BEAM[s]).box(.59,.82,.27,.39,.075,.35,'#b48b4e',.18);
      goodFlowers(p,.35,.40,.26,.27,art.variant);
      goodIvy(p,-.67,.12,.23,.63,art.variant);
      break;
    }
    case 'barracks': {
      if (s) {
        p.put('drum', 0, .68, -.15, 2.44, 1.29, 1.38, '#44352e');
        hideCap(0,1.3,-.15,2.74,.9*art.pitch,1.68,EVIL_RED_HIDE[art.variant],EVIL_TAR[art.variant]);
        for (const side of [-1, 1]) {
          p.put('cone', side * .96, .94, .32, .25, 1.82, .25, '#c5ae89', 0, 0, -side * .28)
            .put('drum', side * .77, .72, .42, .44, .12, .44, '#9e4135', Math.PI / 2);
        }
        door(0, .55, .55, .8);
        p.box(-1.14, 1.12, -.15, .09, 2.24, .09, WOOD);
        flag(-1.14, 1.96, -.15);
        evilSkull(p,0,1.21,.64,.31);evilRack(p,1.08,1.18,.54);
        break;
      }
      const roof=[['#46637e','#2d455f'],['#52758b','#354f68'],['#3f668a','#294b6b']][art.variant];
      p.box(0,0.7,-.15,2.4,1.2,1.3,'#c9bb98');
      p.box(0, 0.22, -0.15, 2.5, 0.28, 1.4, STONE2[s]).box(0, 0.1, 0.72, 0.78, 0.12, 0.38, STONE2[s]);
      for (const i of [-1.18, -0.4, 0.4, 1.18]) p.box(i, 0.7, 0.54, 0.12, 1.2, 0.1, BEAM[s]);
      p.box(0, 0.38, 0.56, 2.4, 0.09, 0.08, BEAM[s]).box(0, 1.18, 0.56, 2.48, 0.12, 0.1, BEAM[s]);
      for (const i of [-1, 1]) p.box(i * 1.08, 0.86, 0.59, 0.07, 0.48, 0.06, s ? IRON : BEAM[0], 0, 0, i * 0.55);
      gable(0,1.28,-.15,2.75,.95*art.pitch,1.7,roof[0],roof[1]);
      if(art.variant===2)dormer(0,1.65,.40,.62,roof[0],roof[1]);
      else{dormer(-.72,1.62,.4,.4,roof[0],roof[1]);dormer(.72,1.62,.4,.4,roof[0],roof[1]);}
      door(0, 0.52, 0.55, 0.8); window_(-0.8, 0.8, 0.61); window_(0.8, 0.8, 0.61); flag(-1.2, 1.9, -0.15);
      p.box(1.2, 0.5, 0.8, 0.08, 0.9, 0.08, WOOD).box(1.2, 0.65, 0.84, 0.42, 0.42, 0.1, GOOD_BLUE).box(1.2, 0.65, 0.88, 0.15, 0.15, 0.1, '#f2c84b');
      goodIvy(p,-1.14,.18,.62,.83,art.variant);
      p.box(1.2,.66,.943,.047,.28,.035,STEEL).box(1.2,.56,.948,.18,.045,.035,'#c5af78');
      break;
    }
    case 'temple': {
      if(!s){
        // Quiet white limestone chapel: slender bell gable, stained glass and
        // low wall buttresses, not a generic tall box on a square platform.
        const stone='#e3dbca',trim='#b9ae95',blue=goodRoof('temple',art.variant)[0];
        p.box(0,.73,-.10,1.14,1.36,1.55,stone).box(0,.24,-.10,1.29,.23,1.62,trim);
        gable(0,1.39,-.10,1.36,.63*art.pitch,1.67,blue,'#2b4c76');
        for(const x of [-.54,.54]){
          p.box(x,.37,.08,.24,.57,.28,trim).box(x,.72,.08,.16,.44,.23,stone);
          p.box(x,.90,-.40,.045,.66,.35,'#93c0be');
          p.box(x,.90,-.39,.056,.07,.35,'#d8c9a9');
        }
        // Framed lancet and bell opening above the real southern entrance.
        p.box(0,1.04,.60,.61,1.99,.51,stone).box(0,1.74,.875,.29,.48,.045,'#3b4757');
        p.put('drum',0,1.57,.895,.22,.10,.22,'#bca87c',Math.PI/2);
        p.box(0,2.05,.6,.73,.13,.63,trim).put('pyr',0,2.53,.6,.75,.86,.67,blue);
        p.box(0,3.13,.60,.075,.34,.075,'#d2b97a').box(0,3.22,.60,.31,.06,.075,'#d2b97a');
        p.glow(0,1.32,.87,.20,.28,.035,'#92c3ea');
        door(0,.86,.40,.96);
        p.box(0,.062,.88,.58,.09,.21,trim);
        goodFlowers(p,.67,.10,.76,.30,art.variant);
        goodIvy(p,-.52,.18,.26,.65,art.variant);
      }else{
        // Bone-and-basalt shrine: a low recessed altar under a crooked
        // raised canopy rather than the Good chapel silhouette. Southern
        // gate stays open on the existing ritual approach.
        const stone='#39333c',bone='#bda98b',hide=EVIL_COAL[art.variant];
        p.put('drum',0,.21,-.11,1.41,.40,1.30,stone)
          .put('drum',0,.47,-.13,.84,.24,.85,'#2b2430');
        for(const [x,z]of [[-.69,-.59],[.69,-.59],[-.69,.30],[.69,.30]]){
          const lean=(x<0?-1:1)*(.08+art.trim*.08);
          p.put('drum',x,.82,z,.17,1.59,.17,'#60463e',0,0,lean);
          p.put('cone',x,1.77,z,.22,.46,.22,bone,0,0,lean);
          p.box(x,.57,z+.06,.20,.075,.19,EVIL_IRON); // black iron binding; altar fire remains the focus
        }
        hideCap(0,1.54,-.26,1.75,.66*art.pitch,1.31,hide,EVIL_RED_DARK[art.variant]);
        p.box(0,1.28,.38,1.34,.11,.14,'#47313a');
        p.box(-.49,.56,.63,.14,.95,.14,bone).box(.49,.56,.63,.14,.95,.14,bone);
        for(const x of [-.79,.79])horn(p,x,1.29,.36,.08,.50,x<0?.42:-.42,bone);
        p.box(0,.05,.59,.97,.07,.27,'#493137');
        const f=1+Math.sin(t*9+b.id)*.15;
        p.glow(0,.91*f,-.11,.44,.48*f,.43,'#ff6a1c').glow(0,1.19*f,-.11,.23,.30,.23,'#ffc23a');
        evilSkull(p,0,1.44,.44,.29);
        for(const a of [-1,1])evilChain(p,a*.57,1.25,.47,2,.13);
      }
      break;
    }
    case 'stable': {
      if (s) {
        p.put('drum', -.4, .63, -.3, 2, 1.16, 1.24, '#44362e');
        hideCap(-.4,1.2,-.3,2.2,.78*art.pitch,1.4,EVIL_RED_DARK[art.variant],EVIL_HIDE[art.variant]);
        door(-.85, .26, .5, .75); door(.05, .26, .5, .75);
      } else {
        p.box(-.4,.61,-.3,2.0,1.22,1.1,WALL[s]);
        gable(-.35,1.25,-.28,2.22,.8*art.pitch,1.34,['#42658c','#52728b','#3d6590'][art.variant],ROOF2[s]); door(-0.85, 0.26, 0.5, 0.75); door(0.05, 0.26, 0.5, 0.75);
        goodIvy(p,-1.30,.17,.28,.71,art.variant);
        p.box(-.42,1.06,.32,1.70,.09,.07,GOOD_BLUE);
      }
      // Real stall partitions and tack storage; the horse/boar units are actual
      // gameplay actors, no static decorative animals masquerading as recruits.
      const rail=s?'#5a3c30':'#795431';
      for(const xx of [-1.29,-.40,.50]){
        p.box(xx,.52,.34,.095,1.00,.09,rail);
        p.box(xx,.10,.34,.16,.18,.15,s?'#6c5949':'#948a77');
      }
      p.box(-.40,1.04,.34,1.96,.11,.10,rail);
      p.box(.84,.87,-.38,.53,.055,.08,rail);
      for(const xx of [.72,.99]){
        p.put('blob',xx,.64,-.35,.23,.35,.08,s?'#8a4035':'#956a46');
        p.box(xx,.46,-.33,.055,.23,.035,s?'#bda989':'#695432');
      }
      // Split rail and worn paddock remain within the actual footprint.
      for (let i = 0; i < 4; i++) p.box(0.75 + i * 0.2, 0.35, 0.85, 0.07, 0.6, 0.07, WOOD); p.box(1.05, 0.45, 0.85, 0.8, 0.07, 0.07, WOOD);
      p.put('blob',1.05,.20,-.10,.48,.37,.47,s?'#8f7869':'#d6b35b');
      if (s) { // A trophy pole between the stalls and a blanket on the feed bale.
        p.box(-.4, .78, .45, .13, 1.55, .13, WOOD);
        p.box(-0.4, 1.5, 0.5, 0.44, 0.36, 0.2, '#e3d9b8').put('cone', -0.7, 1.7, 0.5, 0.16, 0.5, 0.16, '#e3d9b8', 0, 0, 0.7).put('cone', -0.1, 1.7, 0.5, 0.16, 0.5, 0.16, '#e3d9b8', 0, 0, -0.7);

        p.box(1.05, 0.44, 0.16, 0.52, 0.03, 0.44, '#8a1414');
        evilChain(p,-.4,.99,.43,2,.13);
      }
      break;
    }
    case 'mill': {
      if(s){drawEvilVerticalMill(p,b,t,door,window_);break;}
      // A tall, tapered stone tower mill. The ground-level working room is
      // subordinate, not a wide barn swallowing the tower. The broad sails
      // sit high on an elevated axle; the canvas is readable at watch zoom.
      const light='#bdb39c',dark='#888478',beam='#66482d',cap=goodRoof('mill',art.variant)[0],trim=GOOD_BLUE,cx=-.06,cz=-.14,hub=3.48;
      p.put('drum',0,.075,0,2.60,.14,1.74,dark);
      // Dramatically upright three courses; subtle stepped taper suggests
      // dressed masonry rather than a squat silo.
      p.put('drum',cx,1.00,cz,1.39,1.88,1.31,light)
        .put('drum',cx,.23,cz,1.48,.20,1.40,dark)
        .put('drum',cx,2.45,cz,1.29,1.15,1.20,light)
        .put('drum',cx,3.40,cz,1.18,.90,1.10,light);
      for(const [wy,ww]of [[.52,1.43],[1.83,1.41],[3.0,1.33],[3.91,1.25]])p.put('drum',cx,wy,cz,ww,.08,ww*.94,dark);
      for(const wy of [.84,1.32,2.12,2.55,3.18,3.62])for(const dx of [-.42,.42])
        p.box(cx+dx,wy,.37,.19,.11,.075,wy%1>.5?'#d6cbb0':'#a9a18d');
      window_(cx,2.42,.49,.22,.38);window_(cx,3.40,.46,.18,.26);
      // Narrow peaked blue slate cap with visible eaves and finial.
      p.put('drum',cx,3.94,cz,1.42,.15,1.36,trim).put('cone',cx,4.45,cz,1.40,.95,1.34,cap)
        .put('cone',cx,4.99,cz,.63,.60,.61,trim).box(cx,5.31,cz,.08,.13,.08,beam);
      // Grounded rustic loading annex attached beside the tower.
      p.box(.75,.71,.03,1.10,1.32,1.41,light);gable(.75,1.41,.03,1.18,.62,1.54,cap,trim);
      p.box(.06,.70,.68,1.60,1.30,.21,light).box(.06,.19,.79,1.63,.14,.12,dark);
      p.box(.06,1.34,.81,1.63,.10,.10,beam);
      for(const px of [-.72,.67])p.box(px,.73,.81,.085,1.31,.085,beam);
      p.box(0,.12,.86,.82,.14,.22,dark);door(0,.88,.65,1.10);window_(.92,.93,.81,.22,.32);
      // Separate axle, circular hub and a visible mechanical gap in front of
      // the masonry. Wider blades remain strictly inside the same plot.
      p.box(cx,hub,.58,.22,.23,.30,beam).put('drum',cx,hub,.76,.31,.13,.31,'#a17f53',Math.PI/2);
      p.put('drum',cx,hub,.865,.21,.065,.21,'#c7b08a',Math.PI/2);
      for(let i=0;i<4;i++){
        const a=t*.55+i*Math.PI/2,at=r=>[cx+Math.sin(a)*r,hub+Math.cos(a)*r];
        const [sx,sy]=at(.65);p.box(sx,sy,.80,.078,1.40,.075,beam,0,0,-a);
        for(const pos of [.46,.68,.90,1.12,1.30]){
          const [x,y]=at(pos),width=.36+.04*pos;
          p.box(x,y,.81,width,.20,.064,beam,0,0,-a)
            .box(x+Math.cos(a)*.022,y-Math.sin(a)*.022,.855,width-.064,.185,.035,'#e9dbb9',0,0,-a);
        }
      }
      for(const [px,pz,k]of [[1.12,.51,.37],[.86,.68,.34],[-1.10,.58,.30]])p.put('blob',px,k*.50,pz,k,k,k*.8,'#c3a46c');
      p.put('drum',1.13,.25,-.57,.28,.46,.27,beam).put('drum',1.13,.18,-.57,.30,.055,.29,dark);break;
    }
    case 'range':
    case 'pikehall':
    case 'forge':
    case 'armory':
    case 'guild':
    case 'academy': {
      const kind=b.type;
      const GOOD=s===0;
      // Foundation meets the terrain; style follows the building (round bases for round halls, packed earth for the range).
      if(!EARTHEN_BUILDINGS.includes(kind))p.box(0,.07,0,1.94,.14,1.94,STONE2[s]);
      if(kind==='pikehall'){
        // open training pavilion: corner posts + gable roof, weapon rack inside
        for(const px of [-.76,.76])for(const pz of [-.76,.76]){
          p.box(px,.77,pz,.14,1.54,.14,GOOD?'#77583c':'#604037');
          p.box(px,.24,pz,.17,.11,.17,GOOD?'#8d8876':'#5e4c43');
          p.box(px,1.30,pz,.11,.43,.10,GOOD?'#436b9b':'#8a3b2a',pz<0?.46:-.46);
        }
        if (s) {
          // A steep spear-tip roof tied to diagonal rafters over the open training floor.
          for (const side of [-1, 1]) p.box(0, 1.54, 0, .1, .12, 1.99, WOOD, 0, side * Math.PI / 4);
          hideCap(0, 1.56, 0, 1.92, .82*art.pitch, 1.92, EVIL_RED_DARK[art.variant], EVIL_COAL[art.variant]);
        } else {
          gable(0,1.55,0,1.92,.6*art.pitch,1.91,['#526f89','#466781','#60798a'][art.variant],'#344958');
          // Opus: straw practice figure, off the actual south entrance.
          p.box(-.58,.38,-.03,.075,.72,.075,'#63482f').put('blob',-.58,.68,-.03,.28,.33,.22,'#c0a06a')
            .put('blob',-.58,.92,-.03,.17,.18,.16,'#d0b07a').box(-.58,.70,-.03,.39,.075,.085,'#72553a');
        }
        p.box(0,.95,-.7,1.3,.06,.06,WOOD);
        for(let i=0;i<4;i++){p.box(-.5+i*.35,.7,-.7,.05,1.15,.05,WOOD);p.box(-.5+i*.35,1.32,-.7,.1,.18,.06,STEEL);}
        for(const xx of [-.65,.65])p.box(xx,.35,.75,.37,.1,.1,WOOD); // open middle entrance
        if(!GOOD){ // tusk gate at the pavilion mouth, bone crest and a crimson banner
          for(const px of [-.8,.8]) horn(p,px,1.62,.8,.1,.55,px<0?.5:-.5,'#d8cfae');

          p.box(.8,1.32,-.8,.16,.55,.03,'#8a1414');
          p.box(0,.78,-.83,1.33,.72,.065,'#3d3030');evilRack(p,.48,1.32,-.69);
          // Two tall practice pikes identify the pavilion above its eaves.
          for (const px of [-.76, -.54]) {
            p.box(px, 1.15, .76, .05, 2.18, .05, WOOD)
              .put('cone', px, 2.35, .76, .14, .31, .14, STEEL);
          }
        }
      }
      if(kind==='range'){
        // A real shooting court: side workshop, open shooting lanes and
        // target butts backed by a low retaining screen. The central mouth
        // is the actual southern access, with no roof or counter across it.
        const wood=GOOD?'#493a2e':'#3b2c2b',stone=GOOD?'#d5cebc':'#51434a',roof=GOOD?goodRoof('range',art.variant):[EVIL_RED_HIDE[art.variant],EVIL_TAR[art.variant]];
        const wx=-.62,rz=-.25,hw=.67+art.trim*.07;
        for(const [px,pz] of [[-.90,-.82],[-.35,-.82],[-.90,.32],[-.35,.32]]){
          p.box(px,.70,pz,.095,1.34,.105,wood)
            .put('blob',px,.085,pz,.17,.16,.17,stone);
        }
        p.box(wx,.43,-.84,.67,.78,.13,stone);
        for(const yy of [.22,.44,.66])p.box(wx,yy,-.765,.62,.033,.035,GOOD?'#aaa18f':'#342b30');
        for(const px of [-.90,-.35])p.box(px,1.34,rz,.115,.10,1.24,wood);
        for(const pz of [-.82,.32])p.box(wx,1.35,pz,.66,.12,.12,wood);
        if(GOOD){
          gable(wx,1.40,rz,hw,.40*art.pitch,1.35,roof[0],roof[1]);
          p.box(wx,1.32,.38,.69,.095,.10,GOOD_BLUE);
        }else{
          // Low curved oxblood shelter with charcoal lashing and visible
          // ironwork; tall sharpened uprights frame the separate bolt butts.
          hideCap(wx,1.40,rz,hw,.47*art.pitch,1.35,roof[0],roof[1]);
          horn(p,-.90,1.40,.32,.07,.39,.28,'#c7b79a');
          evilChain(p,-.35,1.26,.36,2,.115);
          p.box(-.39,1.06,.37,.13,.41,.045,EVIL_RED_TRIM[art.variant]);
        }
        // Clearly exposed rack at the workshop front, not hidden by a
        // back wall/roof. Decorative display only: paid stock remains below.
        p.box(wx,.64,.39,.51,.065,.07,wood).box(wx,.24,.39,.51,.07,.10,wood);
        for(const bx of [-.78,-.48]){
          if(GOOD){
            const bow='#ba8c53';
            p.box(bx-.046,.49,.44,.043,.29,.042,bow)
              .box(bx,.68,.44,.043,.22,.042,bow,0,0,-.47)
              .box(bx,.30,.44,.043,.22,.042,bow,0,0,.47)
              .box(bx+.044,.49,.465,.016,.53,.018,'#e1d6b9');
          }else{
            p.box(bx,.48,.44,.064,.45,.075,'#6e4936')
              .box(bx,.66,.46,.24,.055,.06,IRON)
              .box(bx,.66,.50,.055,.055,.095,'#80625a');
          }
        }
        // Target enclosure is independently supported by native ground;
        // low jagged masonry/wood catches shots rather than a market awning.
        p.box(.37,.28,-.85,1.13,.51,.16,stone);
        for(const [xx,hh]of [[-.14,.61],[.34,.52],[.83,.66]]){
          p.box(xx,hh*.5,-.80,.12,hh,.15,wood);
          p.box(xx,hh+.03,-.80,.16,.07,.18,GOOD?'#b7b1a0':EVIL_RED_DARK[art.variant]);
        }
        p.box(.36,.48,-.754,1.06,.075,.065,wood);
        if(GOOD)p.box(.36,.56,-.78,1.07,.07,.10,GOOD_BLUE);
        else for(const px of [-.13,.83]){
          p.put('cone',px,.83,-.80,.17,.36,.17,IRON);
          p.box(px,.90,-.69,.16,.30,.045,EVIL_RED_TRIM[art.variant]);
        }
        // Both targets face south into an open lane. Large tilted faces
        // remain legible from the actual high camera, with solid braced feet.
        const lean=.94,ny=Math.cos(lean),nz=Math.sin(lean),r=.76,rx=r*2/b.w;
        for(const tx of [.045,.69]){
          const y=.73,z=-.28;
          p.box(tx,.33,z-.12,.09,.66,.10,wood)
            .box(tx-.13,.22,z-.12,.065,.43,.075,wood,0,0,-.29)
            .box(tx+.13,.22,z-.12,.065,.43,.075,wood,0,0,.29)
            .box(tx,.07,z-.10,.31,.10,.24,stone);
          if(GOOD){
            p.put('drum',tx,y,z,rx,.115,r,'#957345',lean)
              .put('drum',tx,y+ny*.071,z+nz*.071,rx*.93,.032,r*.93,'#d6bd83',lean)
              .put('drum',tx,y+ny*.094,z+nz*.094,rx*.66,.035,r*.66,'#537da8',lean)
              .put('drum',tx,y+ny*.116,z+nz*.116,rx*.40,.034,r*.40,'#e5d3ad',lean)
              .put('drum',tx,y+ny*.137,z+nz*.137,rx*.18,.026,r*.18,'#b04f3c',lean);
          }else{
            p.box(tx,y,z,.58,.13,.59,'#614537',lean)
              .box(tx,y+ny*.08,z+nz*.08,.52,.035,.52,'#4c3430',lean)
              .put('drum',tx,y+ny*.105,z+nz*.105,.43,.034,.43,'#b94d39',lean)
              .put('drum',tx,y+ny*.13,z+nz*.13,.27,.028,.27,'#d0b38b',lean)
              .put('drum',tx,y+ny*.15,z+nz*.15,.13,.025,.13,'#713329',lean);
            for(const a of [-1,1])p.box(tx+a*.24,y+ny*.1,z+nz*.1,.048,.044,.49,'#29292c',lean);
            // An ochre scored cross and chips mark a bolt screen, not a
            // second straw target. The face's red rings remain legible.
            p.box(tx,y+ny*.17,z+nz*.17,.23,.025,.038,'#b5a08b',lean)
              .box(tx,y+ny*.17,z+nz*.17,.028,.025,.22,'#b5a08b',lean);
            p.box(tx+(art.variant===1?-.18:.18),y+ny*.10+.075,z+nz*.10-.05,.075,.034,.04,'#8e7058',lean);
          }
          // Broken chalk/ash firing marks and scattered straw stay flush
          // with the open yard, never physical obstacles or false paths.
          const mark=GOOD?'#c0b18b':'#897264';
          p.box(tx,.028,.66,.39,.027,.06,mark)
            .put('blob',tx+.15,.036,.31,.20,.059,.12,GOOD?'#b6a273':'#69534a');
        }
        // Open side boundary and arrow/bolt bundle, below adult height,
        // keep the real south entry and broad middle fully accessible.
        for(const z of [.42,.78])p.box(-.87,.19,z,.085,.35,.09,wood);
        p.box(-.87,.28,.60,.075,.075,.44,wood);
        const qx=-.67,qz=.65;
        p.put('drum',qx,.17,qz,.17,.32,.17,wood);
        for(let i=0;i<3;i++)p.box(qx+(i-1)*.035,.39+i*.035,qz,.023,.32,.023,GOOD?'#ceb077':'#8f7762',0,0,(i-1)*.13);
        if(b.bench){ // real workbench and actual produced bows/bolts
          p.box(wx,.35,-.40,.48,.075,.27,wood).box(wx-.18,.18,-.40,.055,.3,.22,wood).box(wx+.18,.18,-.40,.055,.3,.22,wood);
          if(b.stave)p.box(wx,.42,-.40,.41,.04,.055,GOOD?'#b0793e':'#5d5866');
          p.box(wx,.55,-.68,.49,.06,.06,wood);
          for(let i=0;i<(b.rack||0);i++)GOOD?p.box(wx-.14+i*.22,.46,-.65,.05,.6,.05,'#b0793e').box(wx-.11+i*.22,.46,-.61,.012,.56,.012,'#d8cfae'):p.box(wx-.14+i*.22,.42,-.65,.07,.07,.37,'#3a2c28',Math.PI/2).glow(wx-.14+i*.22,.62,-.65,.06,.06,.06,'#ff5a2a');
        }
      }
      if(kind==='forge'){
        // A working smithy, not a closed house: the rear furnace and chimney
        // share one masonry stack, the quench tub and anvil sit on the east
        // shoulder, and an adult can enter straight from the southern street.
        const post=GOOD?'#5e4431':'#3b2b2a',stone=GOOD?'#b8b1a0':'#524348',foot=GOOD?'#837e70':'#363038',
          face=GOOD?'#d1c5ad':'#645057',dark=GOOD?'#343033':'#211b20',
          iron=GOOD?'#55565b':EVIL_SHADOW,steel=GOOD?'#92949a':EVIL_IRON,
          trim=GOOD?GOOD_BLUE:EVIL_RED_TRIM[art.variant],coal=GOOD?'#433833':'#28242a';
        // Actual post-and-beam shelter. Its recessed roof stops above the bay;
        // the exposed yard and open 1.48-wide entrance remain in view.
        for(const px of [-.83,.83])for(const pz of [-.78,.14]){
          p.box(px,.69,pz,.13,1.38,.14,post).box(px,.12,pz,.19,.19,.19,foot);
          p.box(px,1.22,pz,.145,.095,.15,trim);
        }
        p.box(0,1.35,-.78,1.80,.13,.12,post).box(0,1.35,.14,1.80,.13,.12,post);
        for(const px of [-.83,.83])p.box(px,1.35,-.31,.12,.13,.90,post)
          .box(px,1.18,.14,.085,.33,.09,post,0,0,px<0?-.45:.45);
        // A soot-stained back wall and two side sections, with a real roofline
        // and no solid face across the entrance.
        if(GOOD){
          p.box(0,.56,-.86,1.58,1.08,.10,stone);
          for(const xx of [-.54,0,.54])p.box(xx,.57,-.803,.07,1.08,.045,post);
          p.box(0,.18,-.79,1.55,.16,.13,foot);
          gable(0,1.43,-.35,1.85,.53*art.pitch,1.10,['#526b80','#3d5b7c','#65747e'][art.variant],trim);
        }else{
          p.box(0,.53,-.85,1.58,1.02,.11,EVIL_COAL[art.variant]);
          for(const xx of [-.54,0,.54])p.box(xx,.59,-.78,.075,1.02,.08,post);
          hideCap(0,1.43,-.35,1.85,.66*art.pitch,1.12,EVIL_RED_HIDE[art.variant],EVIL_COAL[art.variant]);
          for(const px of [-.83,.83]){
            horn(p,px,1.47,.14,.075,.30,px<0?.36:-.36,EVIL_BONE);
            p.box(px,1.18,.22,.18,.37,.045,EVIL_RED_DARK[art.variant]);
          }
          // Dark iron shackles hang from the side, never in the entrance.
          evilChain(p,.82,1.14,.24,2,.10);
        }
        // Flue grows directly out of the masonry hearth, not a disconnected
        // decorative tower. Both visible flues top out just below picking Y.
        p.box(-.62,.13,-.61,.47,.24,.47,foot);
        if(GOOD){
          p.box(-.62,1.22,-.61,.36,2.14,.36,stone);
          for(const yy of [.48,.86,1.24,1.62,2.0])p.box(-.62,yy,-.419,.36,.034,.035,foot);
          p.box(-.62,2.27,-.61,.47,.10,.47,face)
            .box(-.62,2.333,-.61,.25,.022,.25,dark);
        }else{
          p.put('drum',-.62,1.22,-.61,.43,2.14,.43,stone);
          for(const yy of [.69,1.25,1.95])p.put('drum',-.62,yy,-.61,.465,.07,.465,iron);
          p.put('drum',-.62,2.27,-.61,.52,.10,.52,steel)
            .put('drum',-.62,2.333,-.61,.26,.022,.26,dark);
        }
        // Recessed black opening, actual flanking piers and lintel; a brazier
        // of red-hot coals extends into daylight so the fire reads from above.
        p.box(-.56,.12,-.08,.57,.20,.58,foot)
          .box(-.56,.46,-.33,.52,.58,.09,dark)
          .box(-.77,.43,-.04,.15,.57,.46,stone)
          .box(-.35,.43,-.04,.15,.57,.46,stone)
          .box(-.56,.73,-.04,.58,.17,.46,face);
        p.box(-.56,.19,.24,.54,.18,.30,iron)
          .box(-.56,.29,.24,.47,.045,.25,coal);
        p.glow(-.56,.31,.25,.38,.05,.19,GOOD?'#e05120':'#ca3e19')
          .glow(-.56,.43,-.258,.30,.33,.022,'#ff842c');
        for(let i=0;i<3;i++){
          const xx=-.69+i*.13,hh=.13+.05*Math.sin(t*4.8+i*2.1+art.variant);
          p.put('blob',xx,.34,.25,.10,.07,.12,i===1?'#fbb447':'#d75b20')
            .put('cone',xx,.35+hh*.50,.25,.095,hh,.10,i===1?'#fbd178':'#ef7b25');
        }
        // A broad flat hammer crest high on the eave; no post or ornament in
        // the adult-height entrance. Side rack carries hammer and tongs only.
        p.box(0,1.44,.19,.43,.24,.06,trim)
          .box(0,1.47,.231,.26,.065,.022,steel)
          .box(0,1.39,.231,.060,.17,.022,GOOD?'#e6cf98':EVIL_BONE);
        p.box(.57,.92,-.71,.55,.075,.085,post);
        p.box(.42,.66,-.66,.05,.46,.05,post).box(.42,.87,-.63,.23,.085,.08,steel);
        for(const j of [-1,1])p.box(.68+j*.045,.66,-.63,.045,.40,.045,iron,0,0,j*.19);
        // Smithing surface: on a stump instead of a square pile, a recognizably
        // shaped anvil with a thin striking face and tapered horn.
        p.put('drum',.61,.15,.48,.34,.30,.33,post)
          .put('drum',.61,.29,.48,.35,.06,.34,foot)
          .box(.59,.35,.48,.23,.13,.18,iron)
          .box(.58,.44,.48,.40,.09,.24,steel)
          .put('pyr',.83,.438,.48,.16,.19,.17,steel,0,0,-Math.PI/2);
        p.box(.56,.507,.48,.19,.038,.045,post,0,.25)
          .box(.66,.52,.45,.077,.08,.11,iron,0,.25);
        // Small wooden quench trough with visible blue/green water, and a
        // pile of raw iron/charcoal on the opposite edge of the actual yard.
        p.put('drum',.72,.13,.81,.31,.23,.28,post)
          .put('drum',.72,.232,.81,.27,.045,.24,steel)
          .put('drum',.72,.257,.81,.22,.024,.19,GOOD?'#6b8d96':'#56675b');
        for(let i=0;i<3;i++){
          const xx=-.76+i*.115;
          p.box(xx,.07+(i%2)*.026,.76+(art.variant-1)*.04,.10,.085,.18,coal,0,art.trim*.45)
            .box(xx,.07,.59,.103,.062,.12,iron,0,(i-1)*.27);
        }
      }
      if(kind==='armory'){
        // secure crenellated store with shield and weapon racks
        if (s) {
          p.put('drum',0,.67,0,1.7,1.34,1.7,EVIL_TAR[art.variant])
            .put('drum', 0, 1.38, 0, 1.84, .18, 1.84, EVIL_RED_DARK[art.variant]);
          for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            p.put('cone',.8*Math.sin(a),1.58+.026*Math.sin(a+art.trim*6.28),.8*Math.cos(a),.19,.43,.19,'#c6ae8d');
          }
        } else {
          p.box(0,.67,0,1.62,1.26,1.62,['#c3b79e','#b5b5ae','#cbbda2'][art.variant]);
          // The blue side band remains, but the paved rooftop is limestone.
          // Two crossed heraldic bars are a distinct X inside the battlements,
          // not an all-blue lid. Split the second bar at the intersection
          // so there are no competing coplanar surfaces at its centre.
          p.box(0,1.325,0,1.74,.05,1.74,GOOD_BLUE)
            .box(0,1.385,0,1.74,.075,1.74,['#a7a6a0','#a3a5a6','#b1ad9e'][art.variant]);
          const cross=TEAM[0].main;
          p.box(0,1.4525,0,1.68,.06,.25,cross,0,Math.PI/4);
          for(const sign of [-1,1])p.box(sign*.3394,1.4525,sign*.3394,.72,.06,.25,cross,0,-Math.PI/4);
          for(const x of [-.68,.68])p.box(x,.49,.78,.22,.74,.21,STONE2[s]);
          for(const y of [.36,.81,1.15])p.box(0,y,.817,1.38,.035,.03,'#9c9182');
          for(let i=0;i<4;i++){
            const c=-.66+i*.44;
            p.box(c,1.56,.8,.24,.28,.16,STONE2[s]);p.box(c,1.56,-.8,.24,.28,.16,STONE2[s]);
            p.box(.8,1.56,c,.16,.28,.24,STONE2[s]);p.box(-.8,1.56,c,.16,.28,.24,STONE2[s]);
          }
        }
        if(s){p.put('drum',-.52,1.28,.84,.42,.08,.42,'#743a31',Math.PI/2).box(-.52,1.28,.90,.13,.13,.05,EVIL_IRON);}
        else{p.put('drum',0,1.27,.84,.5,.08,.5,GOOD_BLUE,Math.PI/2);p.box(0,1.27,.9,.14,.14,.05,STEEL);}
        p.box(-.55,.6,.84,.06,.9,.06,WOOD);p.box(-.55,1.05,.84,.2,.12,.05,STEEL);
        door(0,.83,.48,.55);window_(.45,.95,.83);
        if(s){ // skull trophy over the door, bone tusks at the front corners, a crimson pennant
          p.box(0,1.18,.85,.2,.22,.06,'#e3d9b8').glow(-.05,1.18,.885,.03,.03,.02,'#ff5a1a').glow(.05,1.18,.885,.03,.03,.02,'#ff5a1a');
          for(const px of [-.72,.72]) horn(p,px,1.36,.84,.09,.5,px<0?.5:-.5,'#d8cfae');
          p.box(.86,.95,.3,.03,.55,.16,'#8a1414');
          evilRack(p,.61,1.16,.84);
        }
      }
      if(kind==='guild'){
        // Observatory: a stout masonry octagon supports a true dome and
        // a brass sighting tube. The evil diviner's hall is a lower basalt
        // circle with bone ribs and a glowing scrying stone instead.
        const wall=GOOD?['#d6ccb4','#d9d1bd','#cfcab7'][art.variant]:['#39303b','#41333a','#343039'][art.variant],
          band=GOOD?'#d1cbb7':'#766258',baseRoof=GOOD?goodRoof('guild',art.variant)[0]:EVIL_COAL[art.variant];
        p.put('drum',0,.69,-.08,1.42,1.36,1.40,wall)
          .put('drum',0,.16,-.08,1.51,.18,1.49,band)
          .put('drum',0,1.34,-.08,1.54,.13,1.52,band);
        for(let i=0;i<6;i++){
          const a=(i+.5)*Math.PI/3,dx=.64*Math.sin(a),dz=.64*Math.cos(a)-.08;
          if(Math.cos(a)>.7&&Math.abs(Math.sin(a))<.55)continue;
          p.box(dx,.75,dz,.15,.89,.15,GOOD?'#a3a697':'#725b52',0,a);
          p.box(dx,.26,dz,.19,.15,.18,band,0,a);
        }
        door(0,.65,.48,.96);
        p.box(-.33,.53,.67,.12,.96,.13,band).box(.33,.53,.67,.12,.96,.13,band);
        p.box(0,1.06,.68,.74,.12,.19,band);
        if(GOOD){
          p.put('blob',0,1.64,-.08,1.51,.66,1.49,baseRoof);
          p.put('drum',0,1.43,-.08,1.58,.08,1.55,GOOD_BLUE);
          // Brass telescope seated on a gimbal at the roof's ridge.
          p.put('drum',.27,1.86,.02,.31,.22,.30,'#8a7755');
          p.box(.30,2.05,.02,.09,.46,.09,'#574d40');
          p.put('drum',.39,2.10,.02,.15,.66,.15,'#a58a50',0,0,-.88);
          p.put('drum',.60,2.27,.02,.22,.15,.22,'#d5ba76',0,0,-.88);
          p.glow(.66,2.33,.02,.10,.10,.10,'#bcd7ff');
          p.put('blob',-.48,1.63,.29,.16,.08,.16,roofMix(baseRoof,'#75867b',.35));
        }else{
          p.put('drum',0,1.40,-.08,1.56,.13,1.54,EVIL_RED_DARK[art.variant])
            .put('blob',0,1.66,-.08,1.44,.62,1.42,baseRoof);
          for(const side of [-1,1])for(const zz of [-.44,.34])horn(p,side*.60,1.67,zz,.085,.47,side*.28,'#ccbc9a');
          p.put('drum',0,1.96,-.08,.33,.18,.32,'#372a35')
            .put('blob',0,2.13,-.08,.27,.44,.26,'#af574e');
          p.glow(0,2.14,.045,.11,.18,.065,'#ff7444');
          p.box(-.67,1.14,.21,.04,.53,.18,'#8a1414');
          evilSkull(p,0,1.15,.77,.23);evilChain(p,-.55,1.23,.48,2,.13);
        }
        window_(.46,.89,.43,.16,.25);window_(-.46,.89,.43,.16,.25);
        const a=t*.8;
        p.glow(Math.cos(a)*.78,1.82,Math.sin(a)*.78-.08,.085,.085,.085,GOOD?'#8fe3d2':'#e0b06a');
      }
      if(kind==='academy'){
        // A broad library and an offset stair tower; the huge open-book crest reads at battlefield scale.
        const stone=GOOD?'#b9b5a7':'#463b42', trim=GOOD?'#e0d6b9':'#79615b', ink=GOOD?'#343b50':'#1d171e';
        const roof=GOOD?goodRoof('academy',art.variant)[0]:EVIL_TAR[art.variant], paper=GOOD?'#eee1b7':'#c7ad8b', magic=GOOD?'#a98cf0':'#ff6540';
        if (s) {
          p.put('drum',0,.52,-.15,1.7,1.04,1.42,stone);
          hideCap(0, 1.12, -.15, 1.9, .52, 1.62, roof, EVIL_RED_DARK[art.variant]);
          p.put('drum', -.48, 1.75, -.32, .76, 1.44, .74, stone)
            .put('drum', -.48, 2.43, -.32, .86, .16, .84, trim);
          hideCap(-.48, 2.48, -.32, .97, .64, .95, EVIL_RED_HIDE[art.variant], EVIL_COAL[art.variant]);
        } else {
          p.box(0,.51,-.15,1.68,1.02,1.38,stone).box(0,.13,-.15,1.8,.16,1.5,trim)
            .box(0,1.05,-.15,1.8,.14,1.48,trim).box(0,.61,.552,1.68,.08,.05,ink);
          gable(0,1.12,-.15,1.88,.52*art.pitch,1.59,roof,'#293e68');
          // The tower is square and tiered, not another cone rising directly from the foundation.
          p.box(-.48,1.43,-.32,.62,1.72,.7,stone).box(-.48,.75,-.32,.72,.14,.8,trim)
            .box(-.48,1.82,-.32,.72,.14,.8,trim).box(-.48,2.14,-.32,.54,.56,.62,stone)
            .box(-.48,2.43,-.32,.74,.14,.82,GOOD_BLUE).put('pyr',-.48,2.77,-.32,.9,.62,.94,roof);
        }
        p.box(-.48,3.12,-.32,.06,.22,.06,STEEL).glow(-.48,3.27,-.32,.12,.12,.12,magic);
        window_(-.48,1.37,.034,.19,.38); window_(-.48,2.15,.002,.18,.28);
        p.glow(-.48,1.37,.061,.09,.25,.025,GOOD?'#d7b070':magic).glow(-.48,2.15,.028,.08,.16,.025,GOOD?'#d7b070':magic);
        // Columned entrance, shallow stair and an open grimoire above the lintel.
        p.box(0,.62,.59,.7,1.0,.18,trim).box(0,.58,.696,.48,.82,.06,ink);
        door(0,.733,.4,.7);
        for(const cx of [-.3,.3]) p.box(cx,.61,.73,.12,.94,.14,trim).box(cx,.17,.75,.2,.14,.22,stone);
        p.box(0,1.1,.69,.82,.14,.24,trim);
        for(const i of [-1,1]) p.box(i*.17,1.34,.7,.32,.28,.06,paper,0,0,i*.2)
          .box(i*.17,1.35,.737,.2,.035,.018,roof,0,0,i*.2);
        p.box(0,1.34,.742,.035,.29,.025,BEAM[s]);
        p.box(0,.1,.84,.9,.12,.28,stone).box(0,.17,.69,.72,.1,.22,trim);
        window_(.7,.68,.567,.2,.3);
        // Chained stacks of books and three orbiting runes make the building's purpose unmistakable.
        for(let i=0;i<3;i++) p.box(.72,.23+i*.11,.73,.3-i*.035,.09,.22,i===1?roof:paper,0,i*.08,0);
        for(let i=0;i<3;i++){const a=t*.8+i*2.09;p.glow(-.48+Math.cos(a)*.46,2.18+i*.23,-.32+Math.sin(a)*.46,.085,.085,.085,magic);}
        if(!GOOD){
          hornPair(p,2.48,-.32,.34,.09,.55,'#d8cfae');
          for(const bx of [-.78,.78]) p.box(bx,.77,.565,.16,.58,.035,'#9a242a');
          p.box(0,1.02,.78,.54,.08,.04,'#b73532');
          evilChain(p,.72,.70,.78,2,.12);evilHook(p,-.74,.96,.60,.12);
        }
      }
      break;
    }
    case 'tavern': {
      if (!s) { // A two-storey jettied inn: stone taproom, timber lodging floor, deep porch and brewery annex.
        const timber='#62402b',plaster=['#e4d6b6','#d4c6aa','#e1d4bb'][art.variant],roof=goodRoof('tavern',art.variant)[0],roofDark=goodRoof('tavern',art.variant)[1];
        p.box(-.12, .43, -.18, 1.52, .7, 1.22, '#9a917b').box(-.12, .19, -.18, 1.62, .2, 1.32, STONE2[0])
          .box(-.12, .98, -.18, 1.7, .58, 1.34, plaster).box(-.12, .73, -.18, 1.82, .14, 1.44, timber)
          .box(-.12, 1.25, -.18, 1.82, .1, 1.44, timber);
        // The projecting upper floor and cross-gabled dormer give the inn a broad, hospitable silhouette.
        gable(-.12,1.29,-.18,1.94,.7*art.pitch,1.62,roof,roofDark);
        dormer(art.variant===1?.20:-.42,1.57,.39,.48,roof,roofDark);
        p.box(.45, 1.87, -.48, .26, .82, .28, '#84796b').box(.45, 2.27, -.48, .36, .12, .38, STONE2[0]);
        p.box(.74, .46, -.32, .34, .72, .92, timber).box(.74, .87, -.32, .44, .1, 1.04, roof, 0, 0, -.12);
        for (const bx of [-.9, -.12, .66]) p.box(bx, .99, .51, .09, .56, .07, timber);
        p.box(-.12, .79, .52, 1.7, .08, .07, timber).box(-.12, 1.19, .52, 1.7, .08, .07, timber);
        for (const bx of [-.72, .48]) p.box(bx, .99, .55, .065, .42, .05, timber, 0, 0, bx < 0 ? -.65 : .65);
        // Lower stone courses remain visible between the porch posts.
        for (const wy of [.3, .53]) p.box(-.12, wy, .438, 1.5, .045, .035, '#6f6b63');
        door(-.45, .45, .46, .72); window_(.27, .48, .45, .3, .3);
        window_(-.67, 1.0, .555, .26, .28); window_(.26, 1.0, .555, .28, .28);
        for(const wx of [-.67,.26])for(const d of [-1,1])p.box(wx+d*.175,1.0,.574,.065,.28,.035,GOOD_BLUE);
        goodFlowers(p,.27,.85,.58,.27,art.variant);
        goodIvy(p,-.79,.16,.58,.75,art.variant);
        p.box(-.45, .09, .72, .72, .1, .5, STONE2[0]);
        // Keep the raised narrow awning above the actual adult doorway,
        // rather than covering the entry when viewed from the game camera.
        for (const px of [-.91, .7]) p.box(px, .58, .73, .09, 1.0, .09, timber).box(px, .13, .73, .16, .14, .16, STONE2[0]);
        p.box(-.1, 1.07, .60, 1.84, .09, .34, roof, .16).box(-.1, 1.04, .765, 1.88, .1, .08, timber);
        // An oversized foaming tankard hangs from a chained bracket, not a tiny team-colored plaque.
        p.box(.86, .96, .67, .07, 1.72, .07, timber).box(.65, 1.78, .67, .5, .07, .07, timber)
          .box(.48, 1.64, .67, .035, .26, .035, IRON);
        p.box(.48, 1.4, .7, .36, .36, .08, '#e5b74d').box(.48, 1.6, .71, .43, .1, .1, '#f3e8c8')
          .box(.7, 1.4, .7, .09, .26, .08, '#e5b74d').box(.62, 1.53, .7, .16, .07, .08, '#e5b74d')
          .box(.62, 1.27, .7, .16, .07, .08, '#e5b74d').box(.48, 1.41, .75, .055, .27, .025, '#fff0b0');
        p.put('drum', .68, .28, .68, .36, .44, .36, '#8a5a30').box(.68, .19, .68, .39, .045, .39, IRON)
          .box(.68, .39, .68, .39, .045, .39, IRON);
        p.box(.12, .24, .88, .58, .08, .22, WOOD).box(-.1, .13, .88, .07, .22, .18, WOOD).box(.34, .13, .88, .07, .22, .18, WOOD);
      } else { // Mead yurt with a broad mantle, smoke cap and tusked entry porch.
        const dark = '#38282a', red = '#a42b29';
        p.put('drum', 0, .55, -.14, 1.76, 1.10, 1.54, '#49382f')
          .put('drum', 0, .88, -.14, 1.8, .14, 1.58, red);
        hideCap(0,1.08,-.14,1.99,art.pitch,1.7,EVIL_RED_HIDE[art.variant],EVIL_TAR[art.variant]);
        p.put('cone', -.45, 1.21, .54, 1.02, .32, .74, '#3d3331');
        p.box(-.45, .57, .59, .86, 1.02, .18, dark).box(-.45, .51, .697, .64, .86, .07, red)
          .box(-.45, .51, .741, .48, .78, .04, '#1a1218');
        door(-.45, .77, .46, .78);
        for (const gx of [-.84, -.06]) p.box(gx, .58, .835, .07, 1, .07, '#cfc4a0');
        p.box(-.45, 1.08, .835, .85, .07, .07, '#cfc4a0');
        p.box(-.45, 1.15, .77, .28, .26, .1, '#d8cbaa')
          .glow(-.51, 1.17, .83, .045, .045, .025, '#ff5a24').glow(-.39, 1.17, .83, .045, .045, .025, '#ff5a24');
        window_(.36, .62, .575, .26, .34);
        for (const bx of [-.83, .7]) {
          p.box(bx,.7,.7,.09,1.3,.09,BEAM[1]);
          if(bx<0){evilSkull(p,bx,1.31,.77,.30);horn(p,bx-.15,1.52,.7,.09,.42,.5,'#bdaa8a');}
          else p.box(bx,1.30,.74,.23,.11,.17,'#5b4a3c');
        }
        p.box(-.82, .75, .59, .18, .62, .04, red).box(.7, .68, .575, .2, .52, .04, red);
        // The firepit and radial logs occupy the east forecourt, leaving the south entrance clear.
        p.put('drum', .42, .1, .88, .46, .12, .4, '#29262a');
        for (const i of [-1, 1]) p.put('drum', .42 + i * .18, .17, .88, .08, .38, .08, '#38251f', Math.PI / 2.2);
        p.glow(.42, .25, .88, .26, .24, .24, '#ed6a28').glow(.42, .4, .88, .13, .2, .13, '#ffc047');
        p.put('drum', -.82, .25, .86, .32, .38, .32, '#70432b').box(-.82, .25, .86, .35, .05, .35, IRON);
        evilChain(p,.70,1.11,.79,2,.14);
        horn(p,.70,1.00,.86,.075,.33,-.52,'#b5a080'); // drinking horn on the tavern's side bracket
      }
      break;
    }
    case 'musichall': { // Minstrels' timber hall / war drum lodge.
      const beat=b.train?Math.abs(Math.sin(t*7)):0; // an apprentice practices only while training
      if(!s){
        const wood='#785338',trim='#c2ae83',roof=goodRoof('musichall',art.variant)[0];
        p.box(0,.52,-.25,1.57,1.04,1.13,WALL[0])
          .box(0,.12,-.25,1.65,.16,1.20,'#9a9786');
        for(const xx of [-.74,.74])p.box(xx,.56,.31,.11,1.06,.09,wood);
        p.box(0,.96,.31,1.59,.10,.11,wood).box(0,.22,.31,1.59,.08,.11,wood);
        gable(0,1.06,-.24,1.84,.70*art.pitch,1.32,roof,'#394b60');
        door(-.36,.32,.44,.94);window_(.32,.64,.33,.23,.27);
        goodFlowers(p,.32,.47,.37,.29,art.variant);
        p.box(.32,.86,.35,.28,.065,.04,GOOD_BLUE);
        for(const xx of [-.79,.79])p.box(xx,.59,.70,.09,1.18,.09,wood);
        p.box(0,1.12,.63,1.72,.08,.50,'#657c92',.10).box(0,1.075,.88,1.72,.09,.045,GOOD_BLUE);
        // The instrument is a recognisable gilt lute on a wooden sign
        // above and in front of the porch, not lost underneath the roof.
        p.box(.68,1.30,.77,.10,.50,.10,wood);
        p.put('blob',.50,1.24,.82,.30,.36,.08,'#b98642',0,0,-.20+beat*.10)
          .box(.54,1.50,.82,.068,.31,.07,'#99683b',0,0,-.20)
          .box(.54,1.64,.83,.13,.095,.077,'#b58b55',0,0,-.20)
          .put('drum',.49,1.25,.87,.09,.025,.09,'#473328',Math.PI/2);
        p.box(.525,1.36,.875,.020,.28,.020,'#ebd19b',0,0,-.20);
        if(beat)p.glow(.50,1.24,.887,.055+beat*.04,.07,.035,'#ffe67a');
      }else{
        const wood='#4b3430',red=EVIL_RED_HIDE[art.variant],hide=EVIL_TAR[art.variant];
        p.put('drum',-.20,.52,-.25,1.43,1.04,1.25,wood)
          .put('drum',-.20,.76,-.25,1.46,.085,1.27,red);
        hideCap(-.20,1.02,-.25,1.55,.65*art.pitch,1.39,hide,red);
        for(const xx of [-.79,.38])p.box(xx,.54,.31,.085,.96,.085,'#b7a188',0,0,xx<0?.10:-.10);
        door(-.28,.41,.44,.96);
        p.box(-.28,1.13,.46,.24,.20,.07,'#d8c9aa')
          .glow(-.34,1.15,.505,.035,.035,.025,'#ff5a1a').glow(-.22,1.15,.505,.035,.035,.025,'#ff5a1a');
        // Full-size drum suspended in a grounded timber gantry. The
        // membrane faces the camera side and visibly pulses during training.
        const k=1+beat*.065,dc=.59,dy=.69,dz=.72;
        for(const xx of [.30,.89]){
          p.box(xx,.63,dz,.095,1.26,.10,wood);
          p.box(xx,.13,dz,.14,.20,.14,'#63514a');
        }
        p.box(dc,1.25,dz,.70,.10,.10,wood);
        p.put('drum',dc,dy,dz,.53*k,.24,.53*k,'#67432f',Math.PI/2)
          .put('drum',dc,dy,dz+.13,.55*k,.055,.55*k,red,Math.PI/2)
          .put('drum',dc,dy,dz+.17,.44*k,.045,.44*k,'#d1b68b',Math.PI/2)
          .put('drum',dc,dy,dz+.198,.115*k,.024,.115*k,'#634538',Math.PI/2);
        for(const xx of [.37,.81])horn(p,xx,1.25,dz,.06,.30,xx<dc?.25:-.25,'#d8c5a3');
        p.box(.35,1.03,.55,.14,.35,.045,red);
        evilChain(p,dc,1.19,dz+.065,2,.12);
        for(const a of [-1,1])p.box(dc+a*.11,1.08,dz+.075,.045,.26,.045,'#352b2a',0,0,a*.22).put('blob',dc+a*.15,.94,dz+.075,.075,.08,.075,EVIL_BONE);
      }
      break;
    }
    case 'forestry': { // The forester's timber workshop and growing yard / Evil's fungal laboratory.
      if (!s) {
        // A low stone-footed timber workshop, open lean-to and little nursery beds.
        p.box(-.31,.09,-.34,1.37,.18,1.18,'#8b8477')
          .box(-.31,.53,-.34,1.29,.83,1.06,'#bba67d');
        for(const yy of [.20,.40,.60,.80])p.box(-.31,yy,.20,1.30,.034,.026,'#795a39');
        for(const xx of [-.93,.31])p.box(xx,.60,.21,.085,.86,.08,'#6b432a');
        gable(-.31,.96,-.34,1.56,.43,1.35,'#627a48','#415a35');
        door(-.55,.22,.39,.78);window_(.02,.61,.22,.22,.23);
        p.box(.28,1.31,-.67,.13,.41,.14,'#837f78').box(.28,1.51,-.67,.19,.055,.19,'#5f5d5c');
        // Sawing rack under a small cantilevered shelter, with the end grain visible.
        p.box(.67,.56,-.52,.09,1.04,.09,'#775236').box(.67,.56,.11,.09,1.04,.09,'#775236');
        for(let j=0;j<3;j++)p.box(.61,1.075,-.51+j*.31,.69,.087,.31,j%2?'#c2bba0':'#ded1ae',0,0,.16);
        p.box(.93,1.025,-.20,.07,.07,.95,GOOD_BLUE);
        p.box(.64,.28,-.21,.47,.12,.69,'#6e4d30');
        for(const [xx,yy] of [[.47,.37],[.72,.37],[.60,.52]])p.put('drum',xx,yy,-.22,.21,.71,.21,'#785334',Math.PI/2).put('drum',xx,yy,.145,.17,.025,.17,'#d3b47b',Math.PI/2);
        p.box(.58,.64,-.17,.41,.045,.075,'#c5bda9',0,.15).box(.39,.65,-.14,.075,.095,.08,'#614833');
        // Nursery beds set into soil rather than on a square platform; a front path stays open.
        for(const [xx,zz] of [[.65,.70],[-.10,.73]]){
          p.box(xx,.05,zz,.57,.10,.42,'#765336').box(xx,.09,zz,.48,.015,.33,'#503f2d');
          for(let j=0;j<3;j++){
            const sx=xx+(j-1)*.15,h=.16+(j%2)*.08;
            p.box(sx,.12+h*.5,zz,.037,h,.037,'#896042').put('cone',sx,.14+h,zz,.16,h*.72,.16,'#4f873a');
          }
        }
        p.box(-.83,.18,.72,.22,.35,.22,'#9a7743').box(-.83,.37,.72,.25,.04,.25,'#c1b38b');
      } else {
        // A round half-buried laboratory under a split, oversized fungal hood.
        p.put('drum',-.25,.11,-.21,1.52,.2,1.5,'#3c2d31')
          .put('drum',-.25,.55,-.21,1.38,.87,1.16,'#40323a');
        p.put('cone',-.25,1.02,-.21,1.73,.27,1.63,'#c4a47a',Math.PI)
          .put('blob',-.28,1.38,-.24,1.77,.83,1.63,EVIL_RED_DARK[art.variant]);
        // Ribbed spore vent lashed around the asymmetric bone tripod.
        for(const [xx,zz,r] of [[-.64,-.35,.56],[-.11,-.57,-.36],[.10,.13,-.44]])
          p.box(xx,1.63,zz,.085,.48,.085,'#bca88d',.22,0,r);
        p.put('drum',-.28,1.74,-.23,.19,.15,.19,'#443440').put('drum',-.28,1.82,-.23,.22,.04,.22,'#987760');
        for(const [xx,zz] of [[-.79,-.64],[.29,-.65],[.34,.25],[-.78,.22]])p.box(xx,.57,zz,.075,.78,.075,'#b4a083',0,0,xx<0?.11:-.11);
        for(const [xx,zz] of [[-.50,-.30],[.12,-.60],[-.18,.30],[.04,-.06]])p.put('blob',xx,1.70-Math.hypot(xx+.28,zz+.24)*.24,zz,.16,.075,.15,'#c19c72');
        door(-.35,.40,.40,.77);
        p.box(-.35,.91,.43,.34,.075,.09,'#c9b699');
        p.put('drum',.69,.37,-.49,.52,.62,.52,'#403038').put('drum',.69,.69,-.49,.58,.075,.58,'#805142');
        p.put('drum',-.25,.77,-.21,1.42,.075,1.20,'#7d4a3d');
        p.put('drum',.69,.729,-.49,.42,.024,.42,'#6b9355');
        p.box(.69,.89,-.49,.065,.33,.065,'#776052').box(.69,1.06,-.35,.07,.06,.33,'#776052');
        // Irregular fungal culture pots, each with visible growth, and hanging spore sacks.
        for(const [xx,zz,k] of [[-.76,.69,.32],[.13,.73,.42],[.70,.56,.49]]){
          p.put('drum',xx,.10,zz,.37,.20,.36,'#5b4140')
            .put('drum',xx,.22+k*.38,zz,.09,k*.76,.08,'#b7a080')
            .put('blob',xx,.26+k*.82,zz,k*.65,k*.53,k*.65,'#aa8054')
            .put('blob',xx-k*.16,.26+k*.82,zz+k*.24,.07,.08,.04,'#694c37')
            .put('blob',xx+k*.14,.31+k*.82,zz+k*.24,.06,.07,.04,'#694c37');
        }
        p.put('blob',-.78,.75,.38,.17,.23,.14,'#a58a61').put('blob',.16,.74,.39,.14,.22,.14,'#ac9273');
        p.glow(.69,.76,-.49,.11,.045,.10,'#7fc35a');
        evilChain(p,.69,1.02,-.35,2,.12);evilHook(p,.88,.85,-.34,.11);
      }
      break;
    }
    case 'lodge': { // the entrance is on the south face of the west half, above the doorstep cell (BUILDINGS.lodge.door)
      if (!s) { // Good: a steep A-frame log cabin under a mossy roof, antlers over the door, a hide on its stretching frame
        for (let i = 0; i < 5; i++) p.box(-.15, .11 + i * .2, -.2, 1.5 - (i % 2) * .06, .21, 1.3 - ((i + 1) % 2) * .06, i % 2 ? '#7a5332' : '#8f6540'); // stacked logs
        p.bend(-.10,1.00,-.17,0,Math.PI/2);
        gable(0,0,0,1.53,1.30*art.pitch,1.67,['#507343','#607848','#476a40'][art.variant],'#374c35');
        p.flat(); // north-south muted brown shingle ridge
        for(const yy of [.31,.51,.71])p.box(-.15,yy,.448,1.42,.034,.028,'#d3c3a2');
        goodIvy(p,-.79,.12,.48,.58,art.variant);
        p.box(.3,1.72,-.6,.24,.95,.24,STONE2[0]).box(.3,2.20,-.6,.30,.11,.30,'#756b59');
        door(-.45, .46, .42, .62); window_(.2, .55, .46, .22, .24);
        // The trophy hangs on the south gable, outside the roof verge,
        // not beneath the eave where the old antlers disappeared. Contrast
        // with the moss roof and align the plaque over the actual entrance.
        const trophyX=-.32,trophyY=1.38,face=.64;
        p.put('blob',trophyX,trophyY,face,.38,.30,.075,'#493321')
          .box(trophyX,trophyY-.025,face+.059,.16,.17,.07,'#eadbb7');
        for(const side of [-1,1]){
          p.box(trophyX+side*.13,trophyY+.12,face+.08,.055,.25,.065,'#eadbb7',0,0,-side*.55);
          p.box(trophyX+side*.23,trophyY+.23,face+.08,.052,.21,.06,'#e9dfc2',0,0,-side*.20);
          p.box(trophyX+side*.19,trophyY+.22,face+.08,.12,.045,.06,'#eadbb7',0,0,side*.28);
        }
        p.box(.42,.5,.78,.07,1,.07,WOOD).box(.88,.5,.78,.07,1,.07,WOOD).box(.65,.98,.78,.53,.07,.07,WOOD).box(.65,.55,.78,.39,.6,.04,'#c9a070').box(.65,.55,.8,.2,.26,.03,'#a57c52');
        for (const [lx, ly] of [[-.89,.14],[-.73,.14],[-.81,.28]]) p.put('drum', lx, ly, .72, .16, .5, .16, '#8a5a30', Math.PI / 2); // split logs by the door
      } else { // Evil: a low hide dome ribbed with bone, great tusks crossing over the mouth, a skull totem with ember eyes
        p.put('drum',-.1,.095,-.15,1.55,.19,1.49,BEAM[1]);
        p.put('blob', -.1, .5, -.15, 1.7, 1.75, 1.6,['#5a4232','#604639','#51403a'][art.variant]).put('blob', -.1, .62, -.15, 1.3, 1.72, 1.66,['#3e2c26','#49352a','#392e2c'][art.variant]).put('blob', -.1, .62, -.15, 1.76, 1.6, .5, EVIL_RED_DARK[art.variant]); // hides lashed over the frame
        for (const i of [-1, 1]) p.put('cone', -.35 + i * .35,.90,.68,.18,1.54,.18,'#e3d9b8',0,0,i*.24).put('cone', -.06+i*.69,.62,-.77,.14,1.02,.14,'#cfc4a0',0,0,i*.16);
        door(-.45,.64,.43,.96);
        p.box(.70,.7,.75,.09,1.4,.09, '#3a2c28').box(.70,1.5,.75,.34,.3,.3, '#e3d9b8').box(.70,1.32,.79,.22,.1,.22, '#cfc4a0').glow(.62,1.54,.91, .08, .08, .04, '#ff5a1a').glow(.78,1.54,.91, .08, .08, .04, '#ff5a1a');
        for (const i of [-1, 1]) p.put('cone', .70+i*.13,1.74,.75,.08,.3,.08,'#2b2430',0,0,-i*.24);
        p.glow(-.1, 1.42, -.15, .2, .1, .2, '#ff7a2a'); // the smoke hole glows
        for(const lx of [.25,.53])p.box(lx,.33,.87,.065,.62,.065,'#3a2c28');
        p.box(.39,.64,.87,.34,.065,.065,'#4c3630').box(.39,.42,.87,.20,.29,.035,'#30252a');
        evilChain(p,.70,1.24,.83,2,.14);evilHook(p,.70,.92,.83,.15);
      }
      break;
    }
    case 'bakery': { // Good: a bakehouse with a clay oven dome; Evil: a black stone oven under a sooty chimney. The oven mouth glows while bread bakes; loaves sit on the counter.
      const fire = b.dough ? 0.75 + Math.sin(t * 11 + b.id) * 0.25 : 0, n = b.stock || 0;
      if (!s) {
        p.box(-.25,.51,-.3,1.3,1.02,1.1,WALL[0]); gable(-.25,1.05,-.30,1.52,.64*art.pitch,1.32,['#986d4c','#8e6145','#a27850'][art.variant],'#614631');
        door(-.55, .26, .4, .6); window_(.05, .6, .26, .24, .24);
        p.box(-.55,1.10,.32,.31,.20,.055,GOOD_BLUE).put('blob',-.55,1.10,.36,.22,.11,.07,'#d8b36b');
        p.put('drum',.58,.10,.1,.76,.17,.86,'#92755a')
          .put('blob',.58,.45,.1,.75,.75,.85,['#b5572f','#b7643a','#a85132'][art.variant])
          .box(.58,.30,.54,.34,.30,.06,'#2a1b12').box(.58,.94,-.20,.23,.63,.23,STONE2[0])
          .box(.58,1.27,-.20,.29,.075,.29,'#75665b');
        for(const xx of [.38,.78])p.box(xx,.31,.54,.09,.32,.07,'#a97b52');
        p.box(.58,.48,.54,.43,.08,.07,'#be8f62');
      } else {
        p.put('drum',-.25,.50,-.3,1.3,1.0,1.1,EVIL_TAR[art.variant]);
        hideCap(-.25,1.05,-.3,1.5,.62*art.pitch,1.3,EVIL_RED_DARK[art.variant],EVIL_COAL[art.variant]);
        door(-.55, .26, .4, .6);
        p.put('blob', .6, .45, .1, .8, .8, .9, '#3c353d').box(.6, .3, .56, .34, .3, .06, '#120d12').box(.6, 1.25, -.2, .24, 1.1, .24, '#2b2430');
        for(const xx of [.38,.82])p.box(xx,.31,.565,.075,.35,.075,'#57505a');p.box(.60,.49,.565,.51,.075,.075,'#57505a');
        // Tusks on the flue above the crimson banner.
        for (const side of [-1, 1]) horn(p, .6 + side * .09, 1.83, -.2, .06, .34, -side * .5);
        p.box(.6, 1.05, -.07, .18, .5, .03, '#8a1414');
        evilChain(p,.69,1.35,-.03,2,.12);
      }
      if (fire) p.glow(.6, .3, .6, .26 * fire, .22 * fire, .04, s ? '#ff5a1a' : '#ff9a3a');
      // Front service counter is to the right of the doorway, not across
      // the baker's actual entry tile. Finished stock still matches state.
      p.box(.52,.29,.78,.73,.08,.28,BEAM[s]);
      for(const xx of [.24,.80])p.box(xx,.13,.78,.07,.26,.08,BEAM[s]);
      for(let i=0;i<n;i++)p.put('blob',.32+i*.20,.40,.78,.17,.14,.16,s?'#4a2f22':'#c98a42');
      p.put('blob',-.75,.18,.66,.25,.34,.28,s?'#76604a':'#b8a17a');
      p.put('blob',-.86,.15,.51,.20,.28,.24,s?'#684e40':'#c5ac82');
      break;
    }
    case 'market': { // A fabric-covered trading yard, with actual order stock on its counter.
      const wood=s?'#4a3433':'#745337',trim=s?'#85604d':'#b48d61',
        goods=b.stall==='timber'?'wood':b.stall,cloth=GOOD_BLUE;
      // The broad counter is back from the open southern apron. Its four
      // legs and shelf look like furniture rather than a second building.
      p.box(0,.60,-.31,1.48,.11,.60,trim).box(0,.23,-.31,1.40,.075,.53,wood);
      for(const xx of [-.65,.65])for(const zz of [-.52,-.10])p.box(xx,.29,zz,.095,.58,.09,wood);
      for(const xx of [-.76,.76])for(const zz of [-.66,.36]){
        p.box(xx,.77,zz,.10,1.54,.10,s?'#b39c7b':wood);
        p.box(xx,1.32,zz,.08,.32,.10,trim,zz<0?.42:-.42);
      }
      if(!s){
        // A real cloth awning has sewn alternating fabric panels by design,
        // distinct from the town's shingle roofs; a small hanging valance.
        p.box(0,1.49,-.66,1.61,.08,.09,wood).box(0,1.43,.36,1.61,.08,.10,wood);
        for(let i=0;i<5;i++){
          p.box((i-2)*.326,1.53,-.14,.323,.07,1.13,i%2?'#e3d5b0':cloth,-.08);
          p.box((i-2)*.326,1.40,.43,.31,.17,.04,i%2?'#e3d5b0':cloth);
        }
        p.box(-.79,1.09,.35,.08,.28,.30,'#96704a').box(-.79,1.09,.51,.23,.18,.04,'#c7aa72');
        p.box(-.74,1.12,.40,.27,.04,.04,IRON);
        for(const xx of [-.85,-.63])p.box(xx,1.025,.40,.025,.17,.025,'#95754e').put('drum',xx,.93,.40,.13,.04,.13,'#b9a074');
      }else{
        hideCap(0,1.52,-.15,1.87,.45*art.pitch,1.35,EVIL_RED_HIDE[art.variant],EVIL_HIDE[art.variant]);
        for(const xx of [-.76,.76])horn(p,xx,1.53,.33,.06,.34,xx<0?.24:-.24,'#d5c4a0');
        p.box(-.76,1.17,.39,.15,.43,.035,'#8a2428');
        p.box(.76,1.23,.40,.17,.21,.14,'#312b2f').put('cone',.76,1.37,.40,.22,.14,.19,'#413238').glow(.76,1.21,.48,.095,.12,.035,'#d85d25');evilChain(p,-.76,1.30,.42,2,.12);
      }
      // Empty crates and baskets are actual furniture, not displayed stock.
      p.box(-.64,.18,.48,.40,.36,.39,wood).box(-.64,.37,.48,.42,.06,.41,trim);
      p.put('drum',.65,.14,.48,.36,.26,.36,s?'#685048':'#b79b65').put('drum',.65,.277,.48,.38,.05,.38,trim);
      if(goods==='wood')for(const x of [-.33,-.08,.17])p.put('drum',x,.73,-.25,.20,.48,.20,'#8a5a30',Math.PI/2).put('drum',x,.73,.008,.15,.025,.15,'#c4a172',Math.PI/2);
      else if(goods==='gold'){p.box(-.20,.77,-.22,.37,.24,.34,'#805b31').box(-.20,.91,-.22,.39,.05,.35,'#e8a92c');for(const x of [.11,.29])p.put('drum',x,.69,-.18,.15,.055,.15,'#ffd94f');}
      else if(goods==='food')for(const x of [-.33,-.06,.22])p.put('blob',x,.77,-.24,.24,.28,.24,s?'#a28760':'#dbb884');
      else if(goods==='gems')for(const x of [-.27,.05,.29])p.put('pyr',x,.78,-.22,.15,.28,.15,'#63b1e0',0,x*4).glow(x,.82,-.22,.06,.07,.06,'#8fd0ff');
      break;
    }
    case 'dock': { // A little open-sided net loft and a working jetty; south is the water-facing edge.
      const beam = s ? '#34292b' : '#755039', deck = s ? '#675044' : '#ad905f', cap = s ? '#a78d71' : '#d9c7a0';
      // Timber boards extend to the southern edge. The gaps expose the sea beneath the pilings.
      for (let i = 0; i < 9; i++) p.box(-1.32 + i * .33, .08, .25, .315, .13, 1.44, i % 3 ? deck : (s ? '#4c3c39' : '#93774e'));
      for (const px of [-1.28, -.45, .45, 1.28]) {
        p.box(px, -.19, .85, .15, .72, .15, beam).box(px, .22, .85, .21, .1, .21, cap);
        p.box(px, -.18, -.4, .12, .65, .12, beam);
      }
      // The loft's roof never obscures the fishing deck, crates or the net trolley.
      for (const px of [-1.19, -.08]) for (const zz of [-.88, -.04]) p.box(px, .65, zz, .14, 1.23, .14, beam);
      if (!s) {
        gable(-.64, 1.26, -.47, 1.63, .48, 1.06, '#527a9d', '#365578');
        p.box(-.64, .46, -.88, 1.18, .7, .08, '#b9ac86');
        p.box(-.64,.16,-.88,1.18,.19,.10,'#d6cbb4'); window_(-.64,.60,-.932,.23,.24);
      } else {
        hideCap(-.65, 1.22, -.47, 1.65, .55, 1.10, EVIL_RED_DARK[art.variant], EVIL_TAR[art.variant]);
        horn(p, -1.3, .86, -.05, .075, .48, -.32, '#d9c9aa');
        horn(p, .06, .86, -.05, .075, .48, .32, '#d9c9aa');
        p.box(-.65, .69, -.92, 1.05, .52, .08, '#4d3734');
        evilChain(p,-1.19,1.15,.01,3,.13);
      }
      p.box(.87, .52, -.65, .07, 1.0, .07, beam).box(.14, .52, -.65, .07, 1.0, .07, beam)
        .box(.50, .92, -.65, .84, .065, .07, beam);
      for (let i = 0; i < 4; i++) p.box(.22+i*.18,.65,-.65,.028,.52,.025,s?'#9d927e':'#c6b798',0,0,(i-1.5)*.13);
      p.box(.5,.55,-.65,.65,.024,.025,cap).box(.5,.72,-.65,.65,.024,.025,cap);
      // Wider open unloading frontage, tied fenders and a crate rack.
      p.box(.98,.19,-.11,.12,.15,.78,beam).box(1.20,.47,.13,.11,.61,.11,beam);
      p.box(1.20,.71,.13,.15,.11,.16,cap).box(.91,.46,.13,.45,.06,.09,beam);
      for(const px of [-1.24,1.24])p.put('drum',px,.045,.90,.19,.25,.19,beam);
      for (const cx of [-.94,-.44]) p.put('drum',cx,.28,.36,.32,.32,.32,beam).put('drum',cx,.43,.36,.34,.035,.34,cap);
      p.box(.75,.27,.55,.47,.3,.35,beam).box(.75,.43,.55,.48,.04,.35,cap);
      if (night > .35 || s) p.glow(-1.17,.83,-.04,.09,.13,.08,s?'#f46928':'#ffd89f');
      break;
    }
    case 'shipyard': { // A curved unfinished hull on launching ways, a timber gantry and winch.
      const wood = s ? '#4d3632' : '#a97843', dark = s ? '#292228' : '#63462e';
      const rail = s ? '#776359' : '#d9bd85';
      for (const xx of [-.59,.22]) {
        p.box(xx,.1,.15,.10,.16,1.62,dark).box(xx,.205,.15,.055,.06,1.64,rail);
        for (const zz of [-.58,-.1,.38,.81]) p.box(xx,.065,zz,.25,.11,.12,wood);
      }
      for (const zz of [-.53,-.17,.22,.56]) {
        const w = .26 + (1-Math.abs(zz)*1.2)*.35;
        p.box(-.17,.29,zz,w,.10,.32,wood);
        for (const sign of [-1,1]) p.box(-.17+sign*w*.43,.49,zz,.09,.40,.08,rail,0,0,-sign*.31);
      }
      p.box(-.17,.43,.16,.045,.38,1.75,dark).box(-.17,.68,.83,.10,.42,.075,wood, .27);
      // The mast crane forms a distinctive open silhouette, not a solid workshop block.
      const X=1.04;
      p.box(X,1.12,-.52,.23,2.15,.23,dark).box(X,.11,-.52,.45,.21,.45,STONE2[s]);
      p.box(X-.48,2.15,-.52,1.22,.14,.13,wood).box(X-.24,1.56,-.52,.10,.8,.12,wood,0,0,-.70);
      p.box(X-1.01,1.63,-.52,.035,1.12,.035,rail).put('drum',X-1.01,1.04,-.52,.14,.1,.14,dark);
      p.put('drum',X,.43,.22,.38,.2,.38,dark).box(X,.55,.22,.62,.07,.08,rail,0,.28);
      if (s) {
        p.box(-1.16,.57,-.59,.12,1.08,.12,dark).box(-1.16,.57,.04,.12,1.08,.12,dark);
        hideCap(-1.09,1.07,-.29,.69,.40,.94,EVIL_RED_DARK[art.variant],EVIL_HIDE[art.variant]);
        p.box(X,.89,-.38,.28,.44,.04,'#96332c');
        horn(p,X,1.99,-.52,.07,.31,.23,'#d9c9aa');
        evilChain(p,X-1.01,1.21,-.52,3,.14);evilHook(p,X-1.01,.91,-.52,.17);
      } else {
        p.box(-1.10,.42,-.38,.51,.83,.85,WALL[0]); gable(-1.10,.83,-.38,.70,.44,1.01,ROOF[0],ROOF2[0]);
        window_(-1.10,.57,.05,.19,.18); p.box(X,.89,-.38,.28,.44,.04,GOOD_BLUE);
        p.box(-1.11,.63,.08,.065,.45,.075,BEAM[0],0,0,.38);
      }
      // High braced gantry and weathered timber store.
      p.box(X,.98,-.52,.12,1.54,.11,wood,0,0,-.34);
      p.box(.80,.36,.61,.62,.58,.08,dark).box(.80,.63,.61,.68,.07,.10,rail);
      for (let i=0;i<3;i++) p.box(.65-i*.02,.09+i*.09,.66,.70,.08,.17, i%2?dark:wood,0,.09*i);
      break;
    }
    case 'navy': { // Maritime academy: charts, signal pennants and a lookout instead of another generic barracks.
      if (!s) {
        p.box(-.30,.11,-.08,1.35,.22,1.65,STONE2[0]).box(-.30,.71,-.08,1.21,1.13,1.45,WALL[0]);
        gable(-.30,1.31,-.08,1.52,.57,1.69,ROOF[0],ROOF2[0]);
        door(-.55,.68,.31,.56); window_(.08,.8,.67,.25,.34);
        p.box(.58,.78,-.45,.55,1.56,.63,STONE[0]).box(.58,1.58,-.45,.78,.15,.82,STONE2[0]);
        for(const xx of [.29,.87]) for(const zz of [-.73,-.17]) p.box(xx,1.83,zz,.075,.43,.075,WOOD);
        p.put('pyr',.58,2.14,-.45,.85,.37,.89,ROOF[0]);
        p.box(-.30,1.83,-.08,.60,.08,.13,'#d9bd85');
        window_(-.51,.79,-.81,.20,.26);
        p.box(.58,1.62,-.45,.75,.095,.79,GOOD_BLUE);
      } else {
        p.put('drum',-.28,.46,-.08,1.5,.91,1.58,'#4b3332');
        hideCap(-.28,.89,-.08,1.74,.61,1.77,EVIL_RED_HIDE[art.variant],EVIL_TAR[art.variant]);
        door(-.40,.69,.35,.61);
        p.put('drum',.58,.62,-.46,.64,1.24,.72,'#3d3035').put('drum',.58,1.35,-.46,.86,.21,.83,'#6b5550');
        for(const xx of [.27,.87]) for(const zz of [-.74,-.18]) horn(p,xx,1.53,zz,.065,.44,(.57-xx)*.7,'#d8c8a7');
        p.box(.58,1.49,-.10,.21,.18,.05,'#cab99c').glow(.58,1.47,-.06,.11,.045,.018,'#ff6324');
        // Bone signal rack and a shield-like red insignia on the circular wall.
        p.put('blob',-.85,.60,.29,.26,.30,.09,'#87342c').box(-.85,.60,.35,.055,.26,.035,'#d4c7a7');
        for(const off of [-.12,.12]) p.put('cone',-.54+off,1.04,.67,.085,.27,.085,'#c7b494',.1,0,-off*3);
        evilChain(p,.58,1.23,-.055,2,.13);
      }
      // A real north-facing boardwalk entrance with raised timber porch.
      // It meets the reserved dry boardwalk at the north door, instead of
      // suggesting access through the back wall.
      const post=s?'#473139':'#76553a',step=s?'#665146':'#bba174';
      p.box(0,.075,-.85,1.08,.14,.29,step).box(0,.20,-.71,.86,.14,.21,post);
      p.box(-.42,.20,-.85,.11,.40,.11,post).box(.42,.20,-.85,.11,.40,.11,post);
      p.box(0,.48,-.77,.64,.77,.07,post).box(0,.47,-.81,.47,.65,.04,'#1f1a1e');
      p.box(0,.87,-.80,1.02,.10,.37,s?'#393337':'#617d99');
      // Hanging ensign and the chart chest on a weather-beaten bench.
      p.box(-.89,.8,.62,.06,1.6,.06,BEAM[s]);
      p.box(-.70,1.44,.62,.35,.29,.04,s?TEAM[s].main:GOOD_BLUE);
      p.box(-.70,1.44,.648,.09,.25,.02,s?'#d4c7a7':'#f2d576');
      p.box(.44,.28,.58,.63,.1,.51,BEAM[s]).box(.44,.36,.58,.42,.07,.34,s?'#a99b78':'#e5d3a9',0,-.18);
      p.box(.46,.4,.58,.27,.014,.026,s?'#7b3b32':'#4d7da0',0,.18);
      break;
    }
    case 'fishery': { // Good: a mossy plank fishing shack with an upturned boat and a net on poles; Evil: a tarred stilt shack
      // under a hide roof, with a skull lantern and bone hooks. The drying rack fills with what the fisher has landed (b.landed).
      const hung = Math.min(4, b.landed || 0);
      if (!s) {
        p.box(-.23,.51,-.35,1.21,1.02,1.0,['#b59a6a','#bda77b','#ac9365'][art.variant]);
        for (let i = 0; i < 4; i++) p.box(-.3, .14 + i * .22, .16, 1.22, .03, .02, '#8a6a42'); // plank seams
        gable(-.23,1.05,-.35,1.43,.57*art.pitch,1.21,['#5f7040','#677b4c','#526940'][art.variant],'#465a30'); // a mossy shingle roof, not the town's blue slate
        door(-.20,.16,.40,.94); window_(.26,.60,.16,.18,.22);
        goodFlowers(p,.26,.43,.20,.23,art.variant);
        p.box(.12, 1.5, -.55, .16, .5, .16, '#d6cbb4');
        p.box(.12,1.735,-.55,.21,.05,.21,STONE2[0]);
        p.put('blob',-.69,.14,.53,.41,.25,.86,'#7a5332').box(-.69,.27,.53,.055,.04,.70,'#5a3a22'); // an upturned boat by the door
        p.box(.84,.2,.20,.22,.3,.22,'#8a5a30').box(.84,.36,.20,.24,.03,.24,'#5d5866'); // a barrel
        for (const nx of [.45,.89]) p.box(nx, .45, -.55, .05, .9, .05, WOOD);
        p.box(.7, .62, -.55, .55, .5, .02, '#a89468').box(.7, .87, -.55, .6, .03, .04, WOOD); // the net hung to dry
        for (const [fx, fy] of [[.55, .5], [.75, .7], [.85, .45]]) p.put('blob', fx, fy, -.53, .06, .06, .03, '#d23a2a'); // its floats
      } else {
        for (const [sx, sz] of [[-.85, -.8], [.25, -.8], [-.85, .1], [.25, .1]]) p.box(sx, .14, sz, .1, .28, .1, '#3a2c28'); // stilts
        p.box(-.23,.77,-.35,1.2,.94,.98,['#2b2228','#382a2b','#30252b'][art.variant])
          .box(-.23,.30,-.35,1.27,.09,1.04,'#1e171b');
        hideCap(-.23,1.27,-.35,1.43,.50*art.pitch,1.22,EVIL_RED_DARK[art.variant],EVIL_TAR[art.variant]);
        // Raised floor has a fitted doorway and a real-looking short step
        // on the dry plot, no imaginary offshore boardwalk.
        drawCivicDoor(p,s,-.20,.167,.46,.91,1,.31,false);
        p.box(-.20,.14,.34,.58,.25,.22,'#4d3c36').box(-.20,.07,.54,.58,.12,.20,'#675043');

        p.box(.18, .9, .16, .16, .18, .12, '#e3d9b8').glow(.13, .92, .23, .04, .04, .02, '#ff5a1a').glow(.23, .92, .23, .04, .04, .02, '#ff5a1a'); // skull lantern
        for (let i = 0; i < 3; i++) horn(p, .55 + i * .16, .55, -.6, .04, .22, 3.1, '#cfc4a0'); // bone hooks hanging point down
        p.box(.62, .82, -.6, .6, .04, .04, '#3a2c28').box(.95, .45, -.6, .05, .9, .05, '#3a2c28');
        p.box(.89,.7,.50,.03,.55,.18,'#8a1414'); // a crimson rag
        evilChain(p,.90,.78,.59,2,.12);
      }
      // the drying rack by the door: two posts and a pole, a fish (Evil: an eel) for each one landed, up to four
      p.box(.36,.42,.55,.05,.84,.05,s?'#3a2c28':WOOD).box(.90,.42,.55,.05,.84,.05,s?'#3a2c28':WOOD).box(.63,.82,.55,.61,.04,.04,s?'#3a2c28':WOOD);
      for (let i = 0; i < hung; i++) p.box(.45 + i * .15, .64, .55, s ? .04 : .07, s ? .32 : .24, .03, s ? '#3c4232' : '#b9c4cf');
      break;
    }
    case 'orchard': { // Fruit remains tied to actual ripening; Evil grows fungal loam.
      const g=b.grow||0,ripe=g>.25?Math.min(1,(g-.25)/.75):0;
      if(!s){
        // Split-rail fence leaves a generous open southern entry. Four
        // fruit trees stand in individually worn earth, not a green pad.
        const rail='#886744',post='#765233';
        for(const xx of [-.85,.85])for(const zz of [-.84,.02,.84])p.box(xx,.25,zz,.073,.50,.073,post);
        for(const y of [.20,.38]){
          for(const xx of [-.85,.85])p.box(xx,y,0,.065,.058,1.72,rail);
          p.box(0,y,-.84,1.72,.058,.065,rail);
          for(const xx of [-.69,.69])p.box(xx,y,.84,.34,.058,.065,rail);
        }
        for(let i=0;i<4;i++){
          const tx=i%2?.54:-.54,tz=i<2?-.49:.43,hh=.62+.075*((i+art.variant)%3);
          p.box(tx,hh*.46,tz,.11,hh*.92,.11,'#6b432a');
          p.put('blob',tx,hh+.20,tz,.60,.46,.58,['#427a3b','#4c863c','#52783b'][(i+art.variant)%3])
            .put('blob',tx+.10*(i%2?1:-1),hh+.28,tz-.07,.34,.31,.39,'#54833d');
          if(ripe)for(const [fx,fz]of [[-.15,.19],[.17,.12],[0,-.17]])p.put('blob',tx+fx,hh+.13+(fx+fz)*.25,tz+fz+.07,.105*ripe+.02,.105*ripe+.02,.105*ripe+.02,'#c64c31');
        }
        p.put('drum',.70,.12,.65,.26,.21,.25,'#a78b58').put('drum',.70,.235,.65,.28,.045,.27,'#c4aa6c');
        // Orchard ladder and paint on the open gate's outer rail, not on the path.
        for(const xx of [.56,.72])p.box(xx,.37,-.36,.041,.71,.045,'#725135',-.24);
        for(const yy of [.20,.40,.60])p.box(.64,yy,-.43+yy*.23,.19,.043,.04,'#91704a');
        p.box(-.85,.43,.84,.13,.10,.13,GOOD_BLUE).box(.85,.43,.84,.13,.10,.13,GOOD_BLUE);
      }else{
        // Low dark cellar rooted in a mound with recessed stone-framed
        // service opening; varied living mushroom beds flank the aisle.
        p.put('blob',-.13,.31,-.35,1.48,.75,1.05,['#3e2c26','#493429','#41332e'][art.variant])
          .put('blob',-.42,.14,-.18,.79,.29,.68,'#554139');
        p.box(-.13,.28,.20,.65,.47,.10,'#6d5548').box(-.13,.28,.255,.43,.38,.07,'#120d12');
        for(const xx of [-.43,.17])p.put('blob',xx,.18,.27,.25,.36,.29,'#5e5049');
        for(const [i,mx,mz]of [[0,.43,.40],[1,.67,-.15],[2,.65,.67],[3,-.67,.61],[4,-.63,.23]]){
          const k=.30+ripe*.70,h=(.22+.06*((i+art.variant)%3))*k;
          p.put('blob',mx,.025,mz,.39,.085,.32,'#574038')
            .put('drum',mx,h*.50+.035,mz,.07,h,.075,'#bba583')
            .put('blob',mx,h+.062,mz,.25*k,.17*k,.24*k,['#966749','#89614e','#80506c'][(i+art.variant)%3]);
          if(ripe>.50)p.put('blob',mx+.04,h+.09,mz+.06,.055,.045,.045,'#bc9872');
        }
        for(const [hx,hz] of [[-.83,-.75],[.83,-.75],[-.83,.78],[.83,.78]])horn(p,hx,.22,hz,.065,.46,hx<0?.28:-.28,'#cfc4a0');
        p.box(.85,.40,.10,.035,.53,.22,EVIL_RED_TRIM[art.variant]);
        evilSkull(p,.84,.58,.10,.16);
      }
      break;
    }
    case 'tower': {
      p.box(0, 0.1, 0, 1, 0.2, 1, STONE2[s]).put('drum', 0, 1.05, 0, 0.8, 1.9, 0.8, STONE[s]).put('drum', 0, 2.05, 0, 1.05, 0.3, 1.05, STONE2[s]); window_(0, 1.4, 0.4, 0.13, 0.3);
      if (!s) { for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.box(i * 0.33, 2.4, j * 0.33, 0.09, 0.5, 0.09, WOOD); p.put('cone', 0, 2.95, 0, 1.25, 0.75, 1.25, ROOF[0]); p.put('drum',0,2.63,0,1.05,.085,1.05,GOOD_BLUE); }
      else {
        // A sculpted skull on a tiered basalt parapet. The eyes are set into dark sockets,
        // below ridged brows; split jaw, teeth, cheek plates, horns and iron bands stay legible at pixel scale.
        p.put('drum',0,.34,0,.91,.14,.91,'#463a3c').put('drum',0,1.02,0,.86,.07,.86,'#29252d')
          .put('drum',0,1.86,0,.94,.13,.94,'#4c444a').put('drum',0,2.13,0,1.06,.09,1.06,'#2a252b')
          .box(0,.76,.405,.28,.55,.035,EVIL_RED_DARK[art.variant]).box(0,.91,.43,.24,.065,.035,EVIL_RED_TRIM[art.variant])
          .put('blob',0,2.49,-.02,.74,.65,.66,'#ded0aa')
          .box(0,2.45,.26,.59,.44,.19,'#bcab8a').box(0,2.25,.26,.42,.16,.28,'#9f8b70');
        for(const j of [-1,1]){
          p.put('blob',j*.205,2.36,.30,.22,.18,.17,'#e4d2af')
            .box(j*.155,2.53,.365,.19,.16,.06,'#322824')
            .glow(j*.155,2.52,.40,.095,.08,.035,'#f05224')
            .box(j*.155,2.64,.37,.23,.065,.08,'#d7c39d',0,0,j*.10)
            .put('cone',j*.34,2.86,-.04,.17,.51,.17,'#28242d',0,0,-j*.55)
            .put('cone',j*.39,3.02,-.04,.10,.24,.10,'#6c5347',0,0,-j*.47);
        }
        p.put('pyr',0,2.41,.39,.10,.12,.06,'#342b26',Math.PI/2,0,0)
          .box(0,2.31,.42,.34,.08,.035,'#332a26');
        for(let j=0;j<4;j++)p.box(-.12+j*.08,2.29,.445,.052,.065,.045,'#e0d0aa');
        for(const j of [-1,1])p.box(j*.35,.25,.19,.075,.24,.06,'#93806b');
        evilChain(p,.31,1.79,.40,3,.10);
      }
    }
  }
  if (b.type === 'home') home(p, b, t, lit, win);
  if (b.w > 1 && !['keep','farm','dock','shipyard','navy','forestry','home','mill','temple','stable','forge','armory','range','pikehall','lodge','guild','academy','bakery','market','orchard','fishery','musichall'].includes(b.type)) streetProps(p.at(x, base, z), b, t);
  p.flash = 0;
}

// Two-cell homes, door to the south (+z). A 2x1 cottage has a long frontage;
// a narrow 1x2 cottage keeps its roof ridge along depth. Both have adult-sized entrances.
function home(p,b,t,lit,win) {
  const v=b.look>>>0,k1=v&3,k2=v>>>2&3,k3=v>>>4&1,k4=v>>>5&3,side=k3?1:-1;
  const {width,depth,eave,rise,ridge,longX,shift,doorWidth,doorHeight}=homeDimensions(b);
  const dw=doorWidth,dh=doorHeight,wallW=width*(b.s?[.90,.91,.89,.92]:[.85,.81,.83,.88])[k1],wallD=depth*(b.s?[.86,.88,.85,.87]:[.83,.84,.78,.84])[k1],front=wallD*.5-.025;
  const pane=(x,y,z,w,h)=>(!b.s||lit)?p.glow(x,y,z,w,h,.035,lit?win:'#ae8d60'):p.box(x,y,z,w,h,.035,'#26283a');
  // Ivy creeps up one return wall, around a corner and onto a few eaves.
  // Narrow plots keep the frontal adult doorway free. Stable seed determines
  // height, side, and color, never animation time or simulation random state.
  const vine=(blight=false)=>{
    const leaves=blight?['#5e573b','#77734c','#8e8154']:['#3b602f','#568039','#82a44b'];
    const stem=blight?'#5d4d38':'#59492f',d=side;
    const lowZ=wallD*[.31,.12,-.10,.22][k2];
    const n=4+(k4&1),reach=(blight?.68:.88)+(k2%3)*.045;
    let prevZ=lowZ;
    for(let i=0;i<n;i++){
      const u=i/(n-1),z=lowZ+Math.sin(i*1.4+k1)*.055,y=.16+u*(eave*reach-.13);
      if(!blight&&longX){
        // Ivy wraps an exposed front corner, not the central adult door.
        // The connected dark core and overlapping bright leaves read at
        // actual game zoom as growth, not a row of tiny green dots.
        const x=d*(wallW*.5-.075+(Math.sin(i*.90+k2)*.04)),pz=Math.min(depth*.5-.065,front+.060);
        p.box(x,y,pz-.025,.034,.23,.033,stem,0,0,Math.sin(i+k1)*.18)
          .put('blob',x,y+.045,pz,.20,.22,.125,leaves[(i+k2)%3],0,0,(i%2?1:-1)*.18)
          .put('blob',x-d*.075,y-.02,pz,.16,.14,.115,leaves[(i+k2+1)%3]);
      }else if(blight){
        // Blighted vines cling to the exposed timber entrance post rather than
        // hiding behind the elliptical hide wall. Dull olive/moss gives the
        // Evil hut a readable material detail without healthy emerald ivy.
        const x=d*Math.min(width*.5-.079,dw*.5+.115+Math.sin(i*.8+k2)*.022),
          pz=Math.min(depth*.5-.070,front+.080);
        p.box(x,y,pz-.022,.028,.21,.03,stem,0,0,Math.sin(i+k1)*.18)
          .put('blob',x,y+.045,pz,.135,.21,.115,leaves[(i+k2)%3])
          .put('blob',x+d*.016,y-.035,pz,.123,.14,.115,leaves[(i+k2+1)%3]);
      }else{
        const x=d*Math.min(width*.5-.071,wallW*.5+.037);
        p.box(d*(wallW*.5+.024),y,z,.025,.21,.035,stem,(z-prevZ)*3);
        p.put('blob',x,y+.04,z,.14,.22,.21,leaves[(i+k2)%3],0,0,(i%2?1:-1)*.23)
         .put('blob',x,y-.035,z+(i%2?.065:-.055),.13,.14,.17,leaves[(i+k2+1)%3]);
      }
      prevZ=z;
    }
    // A small irregular ivy patch spills up the exposed low roof courses.
    // The clump tops follow actual step heights and overlap the leading edge,
    // so they stay readable from the normal elevated camera. No broad trim,
    // no false green roof on every slope.
    if(!blight){
      const long=longX?width:depth,short=longX?depth:width;
      for(let i=0;i<5+(k4&1);i++){
        const f=[.12,.22,.32,.42,.52,.28][i],j=longX?1:d;
        const edge=j*short*.45*(1-f)+shift*f;
        const along=longX?d*(long*.31-i*.024):depth*[.29,.26,.24,.18,.21,.15][i];
        const yy=eave+rise*f+.08;
        const x=longX?along:edge,z=longX?edge:along;
        const w=longX?.23+(i%2)*.055:.15+(i%2)*.027,dep=longX?.14+(i%2)*.027:.23+(i%2)*.034;
        const px=Math.max(-width*.5+.012+w*.5,Math.min(width*.5-.012-w*.5,x)),pz=Math.max(-depth*.5+.012+dep*.5,Math.min(depth*.5-.012-dep*.5,z));
        p.put('blob',px,yy,pz,w,.135,dep,leaves[(i+k2)%3],0,(i%2?1:-1)*.10);
      }
    }
  };
  if(!b.s){
    const stone=['#b1b0a0','#a9a69b','#c4bdaa','#b2aa9c'][k2],daub=['#e0d2ac','#d6c49a','#e6dcc0','#d9caa6'][k4],beam='#513826';
    const roof=[GOOD_ROOFS.brown[k2%3],GOOD_ROOFS.slate[k2%3],GOOD_ROOFS.brown[(k2+1)%3],GOOD_ROOFS.blue[k2%3]][k1];
    // Fitted stone footing, masonry lower storey and timbered upper walls.
    // Nothing projects beyond the real two-cell parcel: soil surrounds a
    // low weathered collar instead of a broad artificial pavement tile.
    p.box(0,.045,0,wallW+.044,.11,wallD+.044,'#7d818f')
      .box(0,.245,0,wallW,.41,wallD,stone)
      .box(0,(.45+eave)/2,0,wallW,eave-.45,wallD,daub);
    const mason=['#8e8a80','#b9b2a2','#9d9789','#a7a091'];
    // Broken stone bond along the return walls is visible around the corner
    // in the top-down camera, and gives all four seeded wall colors a shared
    // vernacular without adding a heavy raised foundation.
    for(const j of [-1,1])for(let i=0;i<2;i++){
      const z=(i-.5)*wallD*.48;
      p.box(j*(wallW*.5+.006),.14+(i%2)*.16,z,.034,.116,wallD*.25,mason[(i+k2+(j>0?1:0))%4]);
    }
    if(longX)for(const j of [-1,1])for(let i=0;i<1;i++){
      const x=j*(dw*.5+.11+i*.14);
      p.box(x,.21+i*.11,front+.043,.108,.09,.033,mason[(i+k2)%4]);
    }
    // An unequal bay on only one end gives the old cottage a lived-in outline, rather than
    // moving the doorway or pretending that a decorative notch is walkable.
    if(k1===2||k1===3){
      const offset=side*(longX?width:depth)*.29,bayLong=(longX?width:depth)*.36,bayShort=(longX?depth:width)*.72;
      p.box(longX?offset:0,.56,longX?0:offset,longX?bayLong:bayShort,.86,longX?bayShort:bayLong,daub);
      p.box(longX?offset:0,1.05,longX?0:offset,longX?bayLong*.98:bayShort*.98,.12,longX?bayShort*.98:bayLong*.98,roof[1]);
    }
    for(const j of [-1,1]){
      p.box(j*(wallW*.5-.025),(eave-.22)*.5+.16,front,.055,eave-.16,.055,beam);
    }
    p.box(0,.45,front,wallW,.065,.05,beam).box(0,eave-.03,front,wallW,.07,.05,beam);
    for(const j of [-1,1]){
      p.box(j*(wallW*.5+.008),.45,0,.047,.064,wallD,beam);
      p.box(j*(wallW*.5+.008),eave-.045,0,.047,.066,wallD,beam);
      p.box(j*(wallW*.5-.018),(.45+eave)*.5,-wallD*.43,.066,eave-.45,.064,beam);
    }
    if(!longX){
      for(const j of [-1,1])p.box(j*(wallW*.5+.018),.82,wallD*.25,.043,.52,.058,beam,.55);
    }else{
      for(const j of [-1,1])p.box(j*(wallW*.5-.10),.89,front+.022,.053,.41,.052,beam,0,0,j*.42);
    }
    // Adult-height entry and latch, aligned to the actual doorstep.
    p.box(0,.10+dh*.5,front+.035,dw+.085,dh+.07,.06,beam)
      .box(0,.10+dh*.5,front+.075,dw,dh,.032,k4&1?'#456b9b':'#69432e')
      .box(dw*.34,.50,front+.097,.035,.035,.025,'#d2ac5e')
      .box(-dw*.15,.10+dh*.5,front+.094,.025,dh*.91,.018,'#483322');
    p.box(0,.07,Math.min(depth*.5-.04,front+.095),dw+.14,.06,.085,stone);
    // Windows alongside the long face or on the deep return wall when frontage is narrow.
    if(longX){
      for(const j of [-1,1]){
        const wx=j*(dw*.5+.20);pane(wx,.73,front+.037,.20,.25);
        p.box(wx,.57,front+.05,.25,.055,.06,beam);
        if((v>>>10&3)===0)for(const d of [-1,1])p.box(wx+d*.125,.73,front+.063,.047,.28,.025,'#769072');
      }
    }else{
      for(const j of [-1,1]){
        const sx=j*(wallW*.5+.015);
        const z=-depth*.16;
        p.glow(sx,.73,z,.035,.25,.24,lit?win:'#ae8d60');
        p.box(sx,.57,z,.055,.055,.29,beam);
      }
    }
    // The raised camera often sees the rear wall rather than the doorway.
    // Give it a real window, stone sill and timber mullions; no blank rectangular end.
    const rear=-front,backW=longX?.27:.22;
    p.box(0,.74,rear-.033,backW+.085,.33,.068,beam)
      .glow(0,.74,rear-.071,backW,.24,.027,lit?win:'#ae8d60')
      .box(0,.74,rear-.090,.035,.25,.025,GOOD_BLUE)
      .box(0,.54,rear-.05,backW+.105,.058,.09,stone);
    p.box(0,.45,rear,wallW,.065,.05,beam)
      .box(0,eave-.03,rear,wallW,.07,.05,beam);
    // Two actual sloped continuous shingle faces instead of horizontal roof
    // stairs; the timber/plaster gable closes the ends under the overhang.
    const long=longX?width:depth,short=longX?depth:width,reach=short*.46,
      ridgeSpan=long*[.94,.84,.88,.90][k1],sheetLong=long*.96;
    for(let i=0;i<3;i++){
      const f=(i+.5)/4,q=(i+1)/4,sz=short*.86*(1-q),sk=shift*q;
      // Taper to the *upper* cross-section so corners stay underneath
      // each actual sloped roof plane, not through the shingle surface.
      p.box(longX?0:sk,eave+rise*f,longX?sk:0,longX?wallW:sz,rise*.25-.008,longX?sz:wallD,daub);
    }
    for(const j of [-1,1]){
      const edge=j*reach,d=edge-shift,angle=Math.atan2(rise,Math.abs(d)),span=Math.hypot(d,rise),mid=(edge+shift)*.5,a=longX?j*angle:0,c=longX?0:-j*angle;
      p.box(longX?0:mid,eave+rise*.5,longX?mid:0,longX?sheetLong:span,.052,longX?span:sheetLong,j===side?roof[0]:roofMix(roof[0],roof[1],.27),a,0,c);
      p.box(longX?0:edge,eave+.024,longX?edge:0,longX?sheetLong:.055,.065,longX?.055:sheetLong,roof[1]);
      // Staggered short shingle patches follow the true pitch, not solid color stripes.
      const f=.31+(j===side?.32:0),cross=edge*(1-f)+shift*f,along=long*(j===side?-.22:.18)*j,sc=short*.15;
      p.box(longX?along:cross,eave+rise*f+.035,longX?cross:along,longX?long*.32:sc,.027,longX?sc:long*.32,roofMix(roof[0],roof[1],.18+k2%3*.12),a,0,c);
    }
    p.box(longX?0:shift,ridge+.008,longX?shift:0,longX?ridgeSpan:.09,.075,longX?.09:ridgeSpan,roof[1]);
    // Timber awnings, doors and side trims vary independently of the roof; the actual south door never moves.
    const entry=v>>>10&3,awningZ=Math.min(depth*.5-.075,front+.055);
    if(entry===1||entry===3){
      p.box(0,1.17,awningZ,dw+.19,.075,.13,entry===1?roof[0]:beam,-.12,0,0);
      for(const j of [-1,1])p.box(j*(dw*.5+.06),.62,awningZ+.015,.035,1.04,.035,beam);
    }else if(entry===2)p.box(0,1.17,front+.045,dw+.21,.12,.07,stone);
    if(longX){
      const wx=side*(dw*.5+.20);
      p.box(wx,.88,front+.035,.24,.055,.045,beam);
    }else p.box(side*(wallW*.5+.015),.93,-depth*.20,.035,.07,depth*.35,beam);
    const [vx,vy,vz]=homeVent(b);
    p.box(vx,ridge-.015,vz,.14,.40,.14,'#857c70').box(vx,vy-.025,vz,.17,.055,.17,'#6e665c');
    const porch=v>>>10&3;
    if(porch!==0&&porch!==1){
      const lx=side*(dw*.5+.08);
      p.box(lx,.85,front+.047,.06,.05,.06,'#564736').box(lx,.77,front+.073,.085,.105,.067,'#6f542a');
      if(lit)p.glow(lx,.78,front+.11,.05,.07,.026,'#f2c967');
    }
    // A single narrow pot/flower box is anchored inside the occupied sill, never out in the lane.
    const gx=side*(width*.5-.10),gz=-Math.min(depth*.5-.08,front+.035);
    if(porch===0||porch===2)p.put('drum',gx,.09,gz,.12,.13,.12,'#966045').put('blob',gx,.18,gz,.15,.13,.14,porch===0?'#91a74b':'#e6b35d');
    else if(porch===3)p.box(gx,.11,gz,.12,.18,.12,'#8a6a45').box(gx,.16,gz,.10,.025,.13,beam);
    vine();
    return;
  }
  const roofRed=[EVIL_RED_HIDE[0],EVIL_RED_HIDE[1],EVIL_RED_HIDE[2],EVIL_RED_DARK[1]][k2],
    roofShade=['#583335','#794033','#752e30','#763b3a'][k2],
    hide=['#504135','#45382f','#5c4838','#403739'][k2],dark=['#342c29','#38302e','#40352e','#302a2e'][k2],bone='#e3d9b8',cord='#2f2420';
  p.put('drum',0,.035,0,wallW+.075,.10,wallD+.075,'#3f3329');
  // Adult-sized shelter wall and roof. Elliptical hides follow the actual parcel orientation.
  p.put('drum',0,.065+(eave-.065)*.5,0,wallW,eave-.065,wallD,hide)
    .put('drum',0,.19,0,wallW*1.03,.27,wallD*1.03,'#5e5148')
    .put('drum',0,eave-.04,0,wallW*1.04,.12,wallD*1.04,roofShade);
  // Crude timber ribs frame the old hide walls; irregular mineral blocks
  // at their feet weather into native ground instead of a full round slab.
  for(const j of [-1,1])for(let i=0;i<2;i++){
    const ang=j*(.70+i*1.08),x=Math.sin(ang)*wallW*.46,z=-Math.cos(ang)*wallD*.46;
    p.box(x,.58,z,.068,.79,.065,cord,0,0,j*.08);
    p.put('blob',x,.13,z,.15,.15,.15,['#6e5e50','#5f5149','#7a6757'][(i+k2)%3]);
  }
  if(k1!==0){
    const bump=(longX?width:depth)*side*.23,bw=longX?width*.45:width*.60,bd=longX?depth*.60:depth*.45;
    p.put('drum',longX?bump:0,.39,longX?0:bump,bw,.73,bd,k1===2?dark:hide);
    p.put('blob',longX?bump:0,.76,longX?0:bump,bw*.96,.25,bd*.96,dark);
  }
  const rx=longX?0:shift,rz=longX?shift:0;
  // A round camp dwelling rather than a narrow coffin-shaped ridge.
  // One broad faceted rounded hide canopy, a dark collar at its hem, and
  // an uneven smaller overlapping hide patch. All within the same lot.
  const short=longX?depth:width,long=longX?width:depth,
    roofRise=rise*[.93,.95,.92,.94][k1],patch=long*.18*side;
  p.put('drum',0,eave+.015,0,width*.98,.115,depth*.98,dark);
  p.put('blob',rx*.20,eave+roofRise*.34,rz*.20,width*.98,roofRise*1.46,depth*.98,roofShade);
  // A second older leather piece lies at one rounded hip, not on the
  // entire roof. Its quieter oxblood hue is carried down to the entrance.
  const pw=longX?long*.48:short*.84,pd=longX?short*.84:long*.48;
  p.put('blob',longX?patch:rx*.30,eave+roofRise*.30,longX?rz*.30:patch,pw,roofRise*1.20,pd,roofMix(roofShade,roofRed,.42));
  p.put('drum',rx,eave+roofRise*.88,rz,.20,.12,.21,dark);
  // Timber end panel under the roof rather than a hollow pointed end.
  p.box(0,eave*.5,front-.035,wallW*.89,eave-.04,.12,hide);
  // A small lit window makes the shelter feel inhabited. On the narrow
  // dwelling it faces both return walls, leaving its full adult door
  // on the actual south frontage. The wide home has a front window.
  if(longX){
    const wx=-side*(dw*.5+.16);
    p.box(wx,.70,front+.035,.24,.33,.065,cord)
      .glow(wx,.70,front+.075,.15,.22,.03,'#ed9244')
      .box(wx,.50,front+.055,.27,.055,.075,'#82705c');
  }else{
    const wz=depth*.12;
    for(const j of [-1,1]){
      const wx=j*(wallW*.5+.009);
      p.box(wx,.70,wz,.06,.33,.29,cord)
        .glow(wx+j*.035,.70,wz,.026,.22,.18,'#ed9244')
        .box(wx,.50,wz,.065,.055,.32,'#82705c');
    }
  }
  // Opposite the entry a little warm window breaks up the rounded hide
  // wall. Curved end cap and a narrow oxblood hem keep the tribal silhouette.
  const back=-wallD*.5+.009,bw=longX?.23:.19;
  p.box(0,.70,back-.026,bw+.09,.32,.067,cord)
    .glow(0,.70,back-.067,bw,.21,.026,'#d88242')
    .box(0,.70,back-.081,.032,.22,.025,cord)
    .box(0,.49,back-.045,bw+.12,.055,.085,'#82705c');
  p.box(0,.34,back-.025,wallW*.55,.12,.045,roofRed);
  // Uneven hems and leather repairs on one side, not an ornamental repeated ring.
  const patchX=longX?-.15*width:side*width*.31,patchZ=longX?side*depth*.31:-.15*depth;
  p.box(patchX,.37,patchZ,longX?width*.13:.055,.18,longX?.055:depth*.13,'#935241',0,0,side*.08);
  // One lashed entrance at the front wall, with a substantial upright dark flap and warm interior.
  p.box(0,.10+dh*.5,front+.04,dw+.085,dh+.06,.075,'#422a28')
    .box(0,.10+dh*.5,front+.088,dw,dh,.03,'#1b1518')
    .box(side*(dw*.5+.022),.57,front+.09,.07,.98,.032,'#842c29');
  for(const j of [-1,1]){
    const post=j*(dw*.5+.066),pz=Math.min(depth*.5-.047,front+.077);
    // Two rough timber posts and low fitted stone shoulders give the
    // otherwise dark slit of doorway a visibly built, grounded threshold.
    p.box(post,.58,pz,.105,.98,.085,'#927252')
      .box(post,.83,pz+.025,.11,.055,.05,cord)
      .box(post,.29,pz,.125,.18,.11,'#807063');
    p.put('blob',post+j*.014,.095,pz,.16,.18,.13,'#908072');
  }
  p.box(0,1.10,front+.07,dw+.14,.085,.085,roofShade);
  p.box(0,.055,Math.min(depth*.5-.055,front+.09),dw+.10,.07,.10,'#82705c');
  evilSkull(p,0,1.14,Math.min(depth*.5-.045,front+.095),.12);
  p.put('drum',rx,ridge-.055,rz,.15,.115,.16,dark)
    .put('drum',rx,ridge+.012,rz,.19,.04,.19,'#6a5244');
  p.glow(rx,ridge+.035,rz,.09,.032,.09,'#ff6a1c');
  // Irregular binding, hides and bone stakes hug the sides of the shelter, not the road.
  for(const j of [-1,1]){const sx=j*(width*.5-.105),sz=-depth*(j===side?.22:.11),h=j===side?.47:.34;horn(p,sx,h*.5+.04,sz,.06,h,-j*.22,bone);}
  const charm=v>>>10&3;
  if(charm===0)p.box(-side*(dw*.5+.11),.77,front+.033,.10,.23,.025,'#943b30',0,0,-side*.12);
  else if(charm===1)p.put('blob',side*(width*.5-.12),.49,front*.65,.105,.095,.065,'#b9ab89');
  else p.box(0,ridge-.08,.06,.16,.04,.038,'#d8c5a0',0,0,side*.16);
  const fx=side*(width*.5-.12),fz=Math.min(depth*.5-.09,front+.02);
  p.put('blob',fx,.09,fz,.14,.12,.13,'#5d5866').glow(fx,.18+Math.sin(t*7+b.id)*.018,fz,.06,.05,.05,'#ff6a1c');
  if(k4!==3)vine(true);
}

// The Evil rural mill is a wind-driven vertical-axis grinder, not a horizontal windmill
// wearing a red roof. An exposed spindle turns three curved hide sweeps between fixed timber
// trestles; the lower stone millhouse still faces the real southern loading doorway.
function drawEvilVerticalMill(p,b,t,door,window_){
  const stone='#40363b',base='#302931',beam='#392c28',oak='#705341',iron='#5d5555',cloth=['#794033','#583335','#8d4237'];
  const cx=-.48,cz=-.06;
  // Heavy drum-shaped foundation and squat working chamber, squared off at the loading entrance.
  p.put('drum',0,.08,0,2.86,.14,1.87,base)
    .put('drum',cx,.78,cz,1.57,1.38,1.63,stone)
    .put('drum',cx,.23,cz,1.68,.16,1.74,base)
    .put('drum',cx,1.43,cz,1.72,.17,1.79,iron);
  for(let n=0;n<6;n++){const a=n*Math.PI/3;p.box(cx+.72*Math.cos(a),.46,cz+.72*Math.sin(a),.18,.24,.16,'#756259',0,-a);}
  // Attached dark board shed with a steep low, split-corrugated roof and a full-height adult door.
  p.box(.65,.78,.03,1.48,1.42,1.55,beam).box(.56,.93,.79,1.49,.98,.12,'#685045');
  for(let j=0;j<7;j++)p.box(.03+j*.19,.78,.87,.045,1.12,.045,oak);
  for(const x of [.12,1.18])p.box(x,.78,.83,.085,1.46,.085,iron);
  for(let j=0;j<5;j++)p.box(.66,1.51+(j+.5)*.10,.03,1.57,.105,1.65-j*.24,j%2?'#68332e':'#3b3032');
  p.box(.66,2.06,.03,1.53,.075,.12,'#514037');
  p.box(0,.13,.83,.73,.16,.29,iron);door(0,.88,.63,1.09);window_(.83,.94,.86,.24,.29);
  // The shaft and dark iron bearing are clear above the grinding chamber. Fixed uprights and
  // diagonal braces stand outside its full swept radius, supporting a plain cross-beam, no roof.
  for(const [dx,dz]of [[-.76,-.72],[.76,-.72],[-.76,.72],[.76,.72]]){
    const x=cx+dx,z=cz+dz;
    p.box(x,2.69,z,.10,2.48,.095,beam).box(x,1.56,z,.17,.26,.15,iron).box(x,3.90,z,.13,.12,.13,oak);
    p.box(x+dx*-.17,1.83,z,.085,.70,.085,oak,0,0,Math.sign(dx)*-.45);
  }
  for(const j of [-1,1])p.box(cx,3.90,cz+j*.72,1.62,.13,.12,beam).box(cx+j*.76,3.90,cz,.12,.13,1.55,beam);
  p.box(cx,3.99,cz,1.54,.13,.11,oak).put('drum',cx,3.99,cz,.32,.16,.32,iron);
  p.put('drum',cx,2.65,cz,.16,2.74,.16,'#a08a67').put('drum',cx,1.56,cz,.29,.15,.29,iron).put('drum',cx,4.09,cz,.18,.20,.18,iron);
  // Three wind-catching curved vertical blades, rotating as a single rotor about world Y.
  // Each blade traces a quarter arc with three individual weathered hide/wood segments; unlike flat radial
  // spokes, its asymmetric curved face has visible scoop depth. Their ribs and end arms share the same joint.
  p.bend(cx,0,cz,0,t*.85+b.id*.21);
  for(let n=0;n<3;n++){
    const a=n*2*Math.PI/3,pts=[[.16,.68],[.38,.51],[.59,.20],[.73,-.15]].map(([r,ang])=>[Math.cos(a+ang)*r,Math.sin(a+ang)*r]);
    for(let j=0;j<3;j++){
      const [x0,z0]=pts[j],[x1,z1]=pts[j+1],mx=(x0+x1)/2,mz=(z0+z1)/2,d=Math.hypot(x1-x0,z1-z0),yaw=Math.atan2(z0-z1,x1-x0),c=cloth[(n+j)%cloth.length];
      p.box(mx,2.66,mz,d+.025,2.0,.055,c,0,yaw)
        .box(mx,1.68,mz,d+.026,.075,.075,beam,0,yaw)
        .box(mx,3.64,mz,d+.026,.075,.075,beam,0,yaw)
        .box(mx,2.69,mz,d+.022,.06,.071,n===1?'#9f6350':oak,0,yaw);
      // Simple seam rivet/wood rib at each join makes the curve legible in pixel art.
      p.box(x1,2.66,z1,.062,2.03,.065,beam);
    }
    for(const h of [1.60,3.73])p.box(Math.cos(a)*.36,h,Math.sin(a)*.36,.74,.085,.075,oak,0,-a);
  }
  p.flat();
  // Stones, buckets and real-looking sacks beside the loading door, all inside the real plot.
  p.put('drum',1.15,.26,-.57,.30,.49,.29,beam).put('drum',1.15,.46,-.57,.32,.065,.31,iron);
  for(const [x,z,k]of [[1.13,.54,.31],[.84,.66,.34],[-1.17,.58,.27]])p.put('blob',x,k*.48,z,k,k,k*.83,'#8e7150');
  evilChain(p,1.17,1.23,.88,3,.13);evilHook(p,1.17,.88,.88,.13);
}

// Low street dressing beside a finished building's side walls, never before its door and never taller than a
// soldier's knee: Good keeps flower beds and a short paling, Evil bone stakes and a smouldering brazier.
function streetProps(p, b, t) {
  const s = b.s, z = b.h * 0.2, k = (b.id * 7 + b.x) % 3; // which side gets what, varied by building
  for (const side of [-1, 1]) {
    const x = side * (b.w / 2 + 0.24), first = (side < 0) === (k === 0);
    if (!s) {
      if (first) { p.box(x, .05, z, .3, .1, .62, '#5a3d28'); for (const [dz, c] of [[-.2, '#e86a8a'], [0, '#f2c84b'], [.2, '#f6f1e2']]) p.put('blob', x, .16, z + dz, .13, .12, .13, c).put('blob', x + .06, .12, z + dz + .07, .1, .08, .1, '#4f8a3a'); }
      else { for (const dz of [-.3, 0, .3]) p.box(x, .2, z + dz, .06, .4, .06, '#c9a36a'); p.box(x, .3, z, .04, .05, .68, '#c9a36a'); }
    } else if (first) {
      const f = 1 + Math.sin(t * 8 + b.id) * .2;
      p.put('drum', x, .18, z, .3, .3, .3, '#3a3236').put('drum', x, .34, z, .36, .05, .36, '#5d5866').glow(x, .42 * f, z, .2, .16 * f, .2, '#ff6a1c');
    } else for (const dz of [-.28, .28]) p.put('cone', x, .24, z + dz, .08, .48, .08, '#e3d9b8', dz * .5, 0, side * .2).put('blob', x, .5, z + dz, .1, .09, .1, '#d8cdb0');
  }
}

// One adult's market booth: a modest counter and stock appear in the opening settlement;
// a canvas or hide canopy is raised as the civic market/construction expands. All solid pieces
// fit one genuine occupied shoulder cell (the browsing ground in front remains open).
export function drawGateStall(p,d,side,y,grown,t){
  p.at(d.x,y+.012,d.z,d.face+(d.look-.5)*.06);
  const wood=side?'#483126':'#875a34',edge=side?'#6b4939':'#ac8150',board=side?'#5b4037':'#c9a16a';
  p.put('blob',0,.025,0,.88,.065,.87,side?'#493b36':'#89734f');
  p.box(0,.32,-.03,.73,.47,.43,wood).box(0,.59,-.03,.85,.08,.55,board);
  for(const x of [-.32,.32])p.box(x,.23,.16,.07,.44,.07,edge);
  p.box(0,.12,.20,.73,.06,.09,edge);
  if(!side){
    // Wicker fruit baskets and folded lengths of dyed cloth, with different local goods.
    for(const [x,z]of [[-.25,.04],[.23,-.13]]){
      p.put('drum',x,.68,z,.27,.12,.24,'#b69b6a').put('drum',x,.74,z,.29,.04,.26,'#d6b47f');
      for(let j=0;j<3;j++)p.put('blob',x+(j-1)*.07,.79,z+.03*Math.sin(j*2),.083,.08,.08,(j+(d.look>.5?1:0))%3===0?'#b34636':'#c2ad47');
    }
    p.box(.03,.69,.13,.19,.07,.18,d.look>.5?'#537d9b':'#b76e55').box(.03,.74,.12,.18,.035,.18,'#e8c99d');
    p.box(-.25,.13,-.33,.32,.22,.24,wood).box(-.25,.26,-.33,.33,.045,.25,edge);
    if(grown){
      const canvas=d.look>.55?'#8f5045':'#497e98';
      for(const x of [-.36,.36]){p.box(x,.93,-.32,.065,.71,.065,edge);p.box(x,.93,.29,.065,.71,.065,edge);}
      p.box(0,1.26,-.32,.83,.06,.075,wood).box(0,1.26,.29,.83,.06,.075,wood);
      for(let i=0;i<5;i++)p.box((i-2)*.171,1.33,0,.168,.058,.84,i%2?'#e7d9b7':canvas,-.14);
      for(let i=0;i<4;i++)p.box((i-1.5)*.205,1.19,.39,.19,.14,.04,i%2?'#e7d9b7':canvas);
    }
  }else{
    // A rough lean-to vendor: stitched hide, little bone pegs, a barrel and bundles of roots.
    p.put('drum',-.27,.67,.09,.25,.15,.25,'#4c362a').put('drum',-.27,.74,.09,.28,.045,.28,'#907051');
    for(let i=0;i<3;i++)p.box(-.34+i*.07,.79,.09,.06,.11,.15,i%2?'#806744':'#d3be9b',.08,0,(i-1)*.21);
    p.put('blob',.22,.69,-.05,.30,.13,.25,'#88634b').put('blob',.17,.79,-.05,.16,.12,.17,'#674633');
    p.put('drum',.27,.18,-.32,.29,.31,.26,wood).put('drum',.27,.31,-.32,.32,.05,.28,'#9a7750');
    if(grown){
      for(const x of [-.34,.34]){p.box(x,.94,-.32,.075,.73,.08,'#9f896f',.08,0,x*.2);p.box(x,.93,.31,.075,.72,.08,wood,0,0,x*.2);}
      p.box(0,1.28,-.31,.83,.08,.095,edge).box(0,1.17,.31,.83,.08,.095,wood);
      p.put('blob',-.11,1.28,-.01,.64,.15,.83,'#4c3a31',-.13,0,-.06)
        .put('blob',.20,1.28,.03,.44,.11,.70,'#373032',-.13,0,.17)
        .box(-.14,1.35,.04,.18,.06,.70,'#5d4438',-.13,0,-.14);
      for(const x of [-.25,.19])p.box(x,1.17,.36,.21,.045,.045,'#c3a27b',0,0,x*.23);
      for(const sign of [-1,1])p.put('cone',sign*.29,1.41,.27,.10,.36,.10,'#cbb697',0,0,-sign*.25);
      p.put('blob',-.31,1.14,.34,.155,.19,.13,'#cdb999').put('blob',-.31,1.04,.36,.09,.08,.08,'#d4c3a5');
      p.box(.22,1.11,.34,.25,.24,.04,'#963a2e',0,0,.08);
    }
  }
}

// Low cultivation in the actual pasture crop reservation. Render the whole
// contiguous bed, not repeated tiles. Tapered irregular furrows and real little
// stalks/leaves/spores remain underneath feet and consume no simulation resources.
export function drawFarmBed(p,cells,side,seed,height,wearAt){
  if(!cells.length)return;
  const xs=cells.map(c=>c.x),zs=cells.map(c=>c.z),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  const cx=(minX+maxX)/2,cz=(minZ+maxZ)/2,w=maxX-minX+1,l=maxZ-minZ+1;
  const alongX=w>l||(w===l&&seed%2===0),a=alongX?Math.PI/2:0,L=alongX?w:l,B=alongX?l:w;
  const random=i=>Math.abs(Math.sin(seed*.017+i*13.73)*43758.52)%1;
  const dirt=side?'#59473b':'#947247',dark=side?'#463733':'#785c3c',light=side?'#72604b':'#ab8955';
  const y=height(cx,cz)+.025;
  // A dark, irregular contiguous footprint gives furrows context without a
  // plastic rectangular mat or repeating square tile seams.
  p.at(cx,y,cz,a);
  p.put('blob',0,0,0,B*.91,.035,L*.92,dirt)
    .put('blob',-.12,.008,-L*.18,B*.76,.032,L*.67,dark)
    .put('blob',.14,.006,L*.20,B*.77,.029,L*.63,dirt);
  const rows=Math.max(2,Math.floor(B/.42)),step=B/(rows+1);
  for(let row=0;row<rows;row++){
    const offset=-B/2+step*(row+1),sway=(random(row+1)-.5)*.065;
    const trim=.15+random(row*7+11)*.14,length=L-trim*2;
    // Low raised rounded ridges, narrow enough not to dominate the ground colour.
    p.at(cx,y+.005,cz,a);
    p.put('blob',offset,0,sway,step*.64,.035,length,light)
      .put('blob',offset+.05,.012,sway-.04,step*.42,.027,length*.94,dirt);
    const count=Math.max(3,Math.floor(length/.24));
    for(let j=0;j<count;j++){
      const q=row*29+j*7,localX=offset+(random(q+1)-.5)*.105,localZ=-length*.5+(j+.5)*length/count+(random(q+3)-.5)*.07+sway;
      const x=cx+localX*Math.cos(a)+localZ*Math.sin(a),z=cz-localX*Math.sin(a)+localZ*Math.cos(a);
      const wear=wearAt(x,z);
      if(random(q+12)<wear*.68+.035)continue; // a genuinely picked-over patch gets bare gaps
      const py=height(x,z)+.030,turn=a+(random(q+7)-.5)*1.1,h=.17+random(q+2)*.15;
      p.at(x,py,z,turn);
      if(side){
        const r=.09+random(q+9)*.065,mush=('#917653');
        p.put('drum',0,h*.35,0,.036,h*.73,.04,'#a48b70')
          .put(random(q+4)>.52?'cone':'blob',0,h*.73,0,r*1.7,.075+r*.26,r*1.50,random(q+6)>.65?'#74523f':mush);
        if(random(q+10)>.62)p.put('blob',.065,.054,-.043,.085,.067,.075,'#695245');
      }else if((row+seed)%3===0){
        // Compact broad-leaf greens, three angled lobes instead of spherical dots.
        p.put('blob',-.045,.055,0,.15,.055,.086,'#486c34',0,.26)
          .put('blob',.04,.061,.02,.14,.06,.09,'#688e42',0,-.40)
          .put('blob',0,.087,-.041,.085,.080,.15,'#7a9b4a',0,.25);
      }else{
        // Individual jointed grain stalks with elongated seed heads and swept leaf.
        const lean=(random(q+8)-.5)*.48;
        p.box(0,h*.46,0,.021,h*.93,.020,'#94763c',0,0,lean)
          .put('cone',-h*.31*lean,h*.94,0,.046,.112,.038,random(q+5)>.5?'#dfc478':'#c9a354',0,0,lean);
        if(random(q+6)>.34)p.box(.021,h*.49,0,.025,.11,.025,'#a59d55',0,0,-.64);
      }
    }
  }
  // Scatter straw and worn dirt at bed ends, not bright artificial geometry.
  for(let k=0;k<7;k++){
    const dx=(random(k*17+1)-.5)*B*.87,dz=(k%2?1:-1)*(L*.43+random(k*17+7)*.035);
    p.at(cx,y,cz,a);
    p.box(dx,.018,dz,.10+random(k)*.09,.013,.02,side?'#6b5846':'#c0a06a',0,random(k+4)*6.28);
  }
}

// Farm animals: a pig and chickens that wander near each farm (sim.animals). Origin at their feet, facing +z.
export function drawAnimal(p, a, x, y, z, dir, t) {
  const go = a.moving ? Math.sin(t * 9 + a.id) : 0, dip = a.peck ? Math.max(0, Math.sin(t * (a.kind === 'pig' ? 3 : 9) + a.id)) : 0;
  if (a.kind === 'pig') {
    // Domestic pigs have pale rose skin even under Evil's cool, dim lighting; darker snout, ears and hooves.
    const c = a.flash>0?['#f4b4ad','#ffd3bf','#d98683','#995d60']:['#ebaaa5', '#ffc6b9', '#d98683', '#995d60'];
    const ram = a.swing>0 ? Math.sin(Math.PI*Math.min(1,a.swing/.35))*.09 : 0;
    p.at(x, y+ram*.45, z, dir, 1.15).box(0, .2, ram, .26, .24, .4, c[0]).box(0, .21 - dip * .07, .25+ram, .2, .18, .16, c[1]).box(0, .18 - dip * .09, .35+ram, .11, .08, .06, c[2]).box(-.07, .32 - dip * .05, .2, .05, .06, .05, c[2]).box(.07, .32 - dip * .05, .2, .05, .06, .05, c[2]).box(0, .26, -.22, .04, .04, .06, c[2]);
    for (const k of [-1, 1]) {
      p.box(k * .026, .18 - dip * .09, .382+ram, .017, .019, .012, '#784952');
      p.box(k * .102, .244 - dip * .07, .281+ram, .016, .023, .021, '#432c30');
    }
    for (const [lx, lz, k] of [[-.09, .13, 1], [.09, .13, -1], [-.09, -.13, -1], [.09, -.13, 1]]) p.bend(lx, .1, lz, go * k * .6).box(0, -.04, 0, .07, .13, .07, c[3]);
  } else {
    const c = a.s ? '#5a4a44' : '#f6e9c6';
    p.at(x, y + Math.abs(go) * .03, z, dir, 1.1).put('blob', 0, .16, 0, .17, .2, .22, c).box(0, .13, -.13, .08, .1, .08, c, -.5).box(0, .29 - dip * .13, .09 + dip * .05, .08, .1, .08, c).box(0, .36 - dip * .13, .09 + dip * .05, .04, .06, .06, '#d94c37').box(0, .28 - dip * .14, .16 + dip * .05, .04, .035, .06, '#e2ae46');
    for (const lx of [-.04, .04]) p.bend(lx, .06, 0, go * (lx < 0 ? .7 : -.7)).box(0, -.03, 0, .025, .07, .025, '#e2ae46');
  }
  p.flat();
}

// Stable animals are persistent unmounted beasts, not mounted troop models or
// farm livestock. Caller supplies interpolated world coordinates and ground Y;
// animation only reads actual roaming and grazing state. Origin is at the feet,
// with the same +z forward convention as every land model.
const STABLE_COATS=Object.freeze([
  ['#9b623f','#b47c53','#523729','#3d302b'], // bay
  ['#c1b9a5','#e1d7c1','#8d8273','#5b524d'], // grey
  ['#ac694c','#c18b61','#784836','#4f3830'], // chestnut
  ['#624c3c','#8c6b50','#3a2d29','#322b2b'], // dark bay
]);
const BOAR_COATS=Object.freeze([
  ['#514039','#6b4d3d','#2d2828','#58453d'],
  ['#453738','#59443d','#292529','#4f3e3b'],
  ['#665044','#80634c','#3a302d','#6f5545'],
]);
export function drawStableAnimal(p,a,x,y,z,dir,t){
  if(a.kind!=='horse'&&a.kind!=='boar')return;
  const horse=a.kind==='horse',id=(a.id||0)>>>0,phase=t*(horse?9:8)+id;
  const walk=a.moving?Math.sin(phase):0;
  const graze=a.peck?(.78+.22*Math.sin(t*3.6+id)):0;
  const wag=Math.sin(t*(a.moving?5:2.7)+id)*.25;
  const C=horse?STABLE_COATS[id%STABLE_COATS.length]:BOAR_COATS[id%BOAR_COATS.length];
  const lift=a.moving?Math.abs(walk)*.026:0;
  p.flash=0;p.at(x,y+lift,z,dir);
  // Four separate limbs, diagonally phased in a trot. Low joint angles keep
  // hooves close to the ground and no idle bob makes an animal levitate.
  const lx=horse?.15:.205, lz=horse?.32:.31, hip=horse?.40:.26;
  for(let j=0;j<4;j++){
    const side=(j&1)?1:-1,front=j<2?1:-1,swing=side*front*walk*(horse?.34:.29);
    p.bend(lx*side,hip,lz*front,swing);
    p.box(0,-hip*.30,0,horse?.12:.16,hip*.66,horse?.12:.17,C[0])
      .box(0,-hip*.72,0,horse?.095:.13,hip*.32,horse?.10:.15,C[2])
      .box(0,-hip+.038,.028,horse?.135:.18,.076,horse?.16:.20,C[horse?3:2]);
  }
  p.flat();
  if(horse){
    // Full chest and rounded rump close into a single long silhouette.
    p.put('blob',0,.57,-.03,.46,.37,.90,C[0])
      .put('blob',0,.57,-.30,.45,.39,.40,C[0])
      .put('blob',0,.61,.28,.42,.43,.39,C[1]);
    p.put('blob',0,.68,-.06,.36,.16,.68,C[1]);
    const headPitch=graze*1.27+.035*Math.sin(t*2.4+id);
    p.bend(0,.64,.24,headPitch)
      .box(0,.18,.105,.24,.48,.26,C[0],.43)
      .put('blob',0,.38,.29,.24,.27,.35,C[1],.13)
      .box(0,.31,.48,.19,.18,.25,C[0],.16)
      .box(0,.27,.60,.17,.13,.07,C[3],.16);
    for(const s of [-1,1]){
      p.put('cone',s*.082,.56,.22,.075,.16,.085,C[2],-.12,0,-s*.16)
        .box(s*.113,.414,.36,.026,.035,.042,'#312927');
    }
    if(id%3!==0)p.box(0,.392,.47,.075,.16,.045,'#e8d9c0',.18);
    // Mane follows the bend of the neck; a stable tail, not a saddle/rider.
    p.box(0,.23,-.02,.09,.44,.13,C[2],.43)
      .box(0,.44,.10,.13,.17,.17,C[2],.22)
      .box(0,.48,.30,.12,.09,.15,C[2]);
    p.flat().bend(0,.65,-.45,-.35,0,wag)
      .box(0,-.20,-.045,.10,.41,.12,C[2])
      .box(0,-.37,-.07,.14,.18,.14,C[2]);
  }else{
    // A stocky dark war boar, distinct from the little rosy domestic pigs.
    p.put('blob',0,.42,-.09,.67,.47,.86,C[0])
      .put('blob',0,.49,.22,.73,.55,.53,C[1])
      .put('blob',0,.40,-.35,.57,.43,.41,C[0]);
    for(let j=0;j<5;j++)p.put('cone',0,.66+j*.035,-.39+j*.145,.13,.24,.14,C[2],-.30);
    p.bend(0,.48,.38,graze*.54+.025*Math.sin(t*2.6+id))
      .put('blob',0,-.01,.18,.47,.43,.45,C[0])
      .put('blob',0,-.13,.39,.35,.25,.31,C[1])
      .box(0,-.145,.535,.29,.13,.075,C[2]);
    for(const s of [-1,1]){
      p.put('cone',s*.17,.225,.12,.12,.23,.12,C[2],-.10,0,-s*.34)
        .box(s*.198,.035,.33,.031,.044,.035,'#ad794e')
        .box(s*.065,-.15,.578,.034,.028,.014,'#201d20')
        .put('cone',s*.17,-.095,.45,.105,.29,.105,'#d7c7a2',.83,0,-s*.22);
    }
    p.flat().bend(0,.46,-.49,-.65,0,wag)
      .box(0,-.065,-.04,.064,.16,.07,C[2])
      .box(0,-.12,-.09,.072,.075,.115,C[2]);
  }
  p.flat();
}

// Town pets (sim.pets): Good dogs and cats, Evil wolves and bats. Origin at their feet, facing +z.
export function drawPet(p, a, x, y, z, dir, t) {
  const go = a.moving ? Math.sin(t * 12 + a.id) : 0, wag = Math.sin(t * (a.state === 'nuzzle' ? 16 : 5) + a.id);
  if (a.kind === 'bat') {
    const flap = Math.sin(t * 14 + a.id), h = 1.05 + Math.sin(t * 3 + a.id) * 0.12 + (a.state === 'nuzzle' ? 0.35 : 0);
    p.at(x, y + h, z, dir, 1).box(0, 0, 0, .12, .12, .18, '#2b2430').box(0, .05, .1, .1, .1, .09, '#3a3646').glow(-.03, .07, .15, .025, .025, .02, '#ff5a1a').glow(.03, .07, .15, .025, .025, .02, '#ff5a1a');
    p.bend(-.06, 0, 0, 0, 0, flap * .9).box(-.14, 0, 0, .24, .02, .16, '#48205a'); p.flat(); p.at(x, y + h, z, dir, 1).bend(.06, 0, 0, 0, 0, -flap * .9).box(.14, 0, 0, .24, .02, .16, '#48205a');
    p.flat(); return;
  }
  const C = { dog: ['#a0703c', '#7a4e2c', '#2b2430'], cat: ['#d98a3a', '#f6e7b0', '#3a3646'], wolf: ['#5a566c', '#7c7a8a', '#252231'] }[a.kind];
  const big = a.kind === 'wolf' ? 1.35 : a.kind === 'dog' ? 1.1 : 0.85, ear = a.kind === 'dog' ? .03 : .05;
  p.at(x, y + Math.abs(go) * .02, z, dir, big).box(0, .2, 0, .17, .15, .36, C[0]).box(0, .27, .22, .16, .14, .15, C[0]).box(0, .23, .31, .09, .07, .08, C[1]).box(0, .25, .35, .04, .035, .02, C[2]);
  p.box(-.05, .36, .2, .045, ear * 2, .04, C[0]).box(.05, .36, .2, .045, ear * 2, .04, C[0]);
  if (a.kind === 'wolf') p.glow(-.04, .3, .3, .025, .02, .02, '#ffb02a').glow(.04, .3, .3, .025, .02, .02, '#ffb02a');
  p.bend(0, .25, -.18, a.kind === 'cat' ? -.9 : -.5, 0, wag * .5).box(0, 0, -.1, .045, .045, .2, a.kind === 'cat' ? C[0] : C[1]); p.flat();
  p.at(x, y + Math.abs(go) * .02, z, dir, big);
  for (const [lx, lz, k] of [[-.055, .12, 1], [.055, .12, -1], [-.055, -.12, -1], [.055, -.12, 1]]) p.bend(lx, .13, lz, go * k * .7).box(0, -.06, 0, .045, .13, .045, C[0]);
  p.flat();
}

// Town children (sim.civ.kids): Good children in bright smocks, Evil little skeletons. Origin at their feet, facing +z.
// A sparring skeleton (civilians.js bouts) bounces with its fists up, lunges with one arm on a blow and rocks back
// when struck; one that yielded runs off flailing, then sits with its legs out to recover; a winner hops, arms high.
export function drawKid(p, k, x, y, z, dir, t) {
  const walk = k.moving ? Math.sin(t * 14 + k.id) : 0, bob = k.moving ? Math.abs(walk) * 0.04 : Math.sin(t * 3 + k.id) * 0.01;
  const bone = '#e3d9b8', smock = ['#e2553a', '#6cb0f2', '#99c25d', '#fcc84a'][k.id % 4];
  const body = k.s ? bone : smock, limb = k.s ? bone : SKIN[0], legC = k.s ? bone : '#6a432b';
  const spar = k.state === 'spar', sit = k.state === 'recover', flail = k.state === 'scatter', cheer = k.cheer > 0, jab = k.swing > 0;
  const lean = k.recoil > 0 ? -0.32 : jab ? 0.22 : spar ? 0.08 : 0;
  const hop = cheer ? Math.abs(Math.sin(t * 12 + k.id)) * 0.09 : spar ? Math.abs(Math.sin(t * 9 + k.id)) * 0.03 : 0;
  p.at(x, y + bob + hop - (sit ? 0.17 : 0), z, dir, 0.62, lean);
  const leg = sit ? -1.45 : walk * 0.9;
  p.bend(-0.1, 0.3, 0, leg).box(0, -0.15, 0, k.s ? 0.07 : 0.13, 0.3, k.s ? 0.07 : 0.14, legC); p.flat();
  p.bend(0.1, 0.3, 0, sit ? leg : -leg).box(0, -0.15, 0, k.s ? 0.07 : 0.13, 0.3, k.s ? 0.07 : 0.14, legC); p.flat();
  if (k.s) p.box(0, 0.48, 0, 0.08, 0.36, 0.08, bone).box(0, 0.52, 0.02, 0.3, 0.05, 0.16, bone).box(0, 0.42, 0.02, 0.26, 0.05, 0.15, bone).box(0, 0.62, 0.02, 0.28, 0.05, 0.15, bone);
  else p.box(0, 0.48, 0, 0.34, 0.38, 0.24, body);
  p.box(0, 0.86, 0.02, 0.36, 0.34, 0.34, k.s ? bone : SKIN[0]);
  if (k.s) p.box(-0.08, 0.88, 0.19, 0.08, 0.08, 0.02, '#0b0a12').box(0.08, 0.88, 0.19, 0.08, 0.08, 0.02, '#0b0a12').glow(-0.08, 0.88, 0.2, 0.03, 0.03, 0.02, '#ff6a32').glow(0.08, 0.88, 0.2, 0.03, 0.03, 0.02, '#ff6a32');
  else p.box(0, 1.04, 0, 0.38, 0.08, 0.36, ['#6a432b', '#cba56b', '#2c2526', '#ab7e4c'][k.id % 4]).box(-0.08, 0.88, 0.19, 0.05, 0.05, 0.02, '#0b0a12').box(0.08, 0.88, 0.19, 0.05, 0.05, 0.02, '#0b0a12');
  const reach = k.it && k.moving ? 1.3 : 0, wave = Math.sin(t * 18 + k.id) * 0.45;
  const armL = flail ? -2.75 + wave : cheer ? -2.9 : spar ? -1.15 : sit ? -0.35 : -walk * 0.8 - reach;
  const armR = flail ? -2.75 - wave : cheer ? -2.9 : spar ? (jab ? -1.7 : -0.95) : sit ? -0.35 : walk * 0.8 - reach;
  p.bend(-0.22, 0.64, 0, armL).box(0, -0.13, 0.02, k.s ? 0.06 : 0.1, 0.28, k.s ? 0.06 : 0.11, limb); p.flat();
  p.bend(0.22, 0.64, 0, armR).box(0, -0.13, 0.02, k.s ? 0.06 : 0.1, 0.28, k.s ? 0.06 : 0.11, limb);
  p.flat();
}

// x,z are the minimum world coordinates of the 2×2 footprint. height is peak
// height in world units (clamped to .65–1.65, default 1.2). seed is numeric.
// side is optional: GOOD (0, default) or EVIL (1). Ground level is y=0.
// y lifts the crag onto raised ground; scale grows the whole crag; snow caps its crest.
export function drawMountain(p, x, z, height = 1.2, seed = 0, side = GOOD, y = 0, scale = 1, snow = false) {
  const h = Number.isFinite(height) ? Math.max(.65, Math.min(3.2, height)) : 1.2;
  const turn = Math.sin(Number.isFinite(seed) ? seed : 0);
  const evil = side !== GOOD;
  const foot = evil ? '#39353c' : '#666856', face = evil ? '#565156' : '#898777';
  const seam = evil ? '#755d58' : '#b2a994', crust = snow ? '#e4e8ee' : evil ? '#964f3b' : '#758651';
  p.at(x + 1, y, z + 1, turn * Math.PI, Number.isFinite(scale) && scale > 0 ? scale : 1);
  if (snow) p.put('pyr', -.19, 1.02 * h - .02, -.09, .5, .16 * h, .38, '#f2f5f8', 0, .14);
  // The bedding planes taper toward an offset crest. A lower spur breaks the skyline.
  p.put('blob', 0, .15*h, 0, 1.92, .53*h, 1.53, foot)
    .put('blob', -.09, .35*h, -.03, 1.65, .33*h, 1.33, seam)
    .put('blob', -.10, .43*h, -.04, 1.60, .46*h, 1.32, face)
    .put('pyr', -.19, .74*h, -.09, 1.08, .52*h, .80, face, 0, .14)
    .put('pyr', .42, .45*h, .10, .68, .53*h, .68, foot, 0, -.22)
    .put('blob', -.28, .46*h, .43, .62, .12*h, .45, crust)
    .put('blob', .41, .32*h, .36, .35, .08*h, .31, crust);
}

// The portal occupies the real blocked 2×2 mine footprint. The adjacent
// uphill rock is dressed separately at actual terrain height by the view.
// All three use a recognizable excavated black opening and ore-specific work.
export function drawMine(p,m,s,t){
  const gem=m.kind==='gem',stone=m.kind==='stone',phase=((m.x*31+m.y*17+s*13)%7-3)*.018;
  const rock=s?['#3f3a3e','#635854','#80716b','#332f34']:['#505750','#74736a','#999486','#44494a'];
  const wood=s?'#51383a':'#886443',beam=s?'#332a30':'#59432f',iron=s?'#785048':'#777a75';
  p.at(m.x+1,0,m.y+1);
  // A broad black throat sits at the actual south face of the excavated
  // hill, behind irregular layered shoulders rather than a freestanding
  // hut. Its lower edge reads as a level floor; the crown is broken rock.
  p.put('blob',-.02,.60,.924,1.27,1.35,.135,rock[3],.025,0,-.07)
    .put('blob',.025,.61,.984,1.08,1.19,.035,'#151318',0,0,.025)
    .box(.013,.30,.987,.92,.59,.022,'#151318');
  // Massive natural split cheeks and smaller bedding flakes. Slight
  // seeded asymmetry follows each real portal instead of a squared frame.
  for(const a of [-1,1]){
    const dx=a*.67,z=.70+a*phase,h=.79+a*phase;
    p.put('blob',dx,.35,z,.59,h,.43,rock[0],.08,a*.18,a*.15)
      .put('blob',dx+a*.045,.54+a*phase,.80,.46,.71,.29,rock[1],-.05,a*.16,a*.17)
      .put('pyr',dx-a*.045,.79+a*phase,.72,.47,.36,.36,rock[2],0,a*.32,-a*.20)
      .put('blob',a*.82,.145,.88,.31,.30,.20,rock[1],.09,0,a*.18);
  }
  // The native relief behind the opening is the main mountain; these
  // uneven stone fragments are the exposed cut lintel and its crumbling lip.
  p.put('blob',-.29,1.13,.78,.72,.33,.36,rock[0],.05,.14,-.17)
    .put('blob',.31,1.19+phase,.72,.76,.36,.37,rock[1],-.09,-.24,.14)
    .put('pyr',-.10,1.34,.66,.57,.26,.43,rock[2],.04,.26,-.12);
  // Real old timber posts, a dark inner brace, iron bindings and an
  // unmistakable deep aperture. The Evil frame uses charred oxblood iron.
  for(const a of [-1,1]){
    p.box(a*.448,.51,.943,.15,1.01,.084,beam,0,0,-a*.065)
      .box(a*.448,.51,.974,.105,1.01,.043,wood,0,0,-a*.065);
    for(const y of [.28,.82])p.box(a*.448+(y-.51)*a*.065,y,.991,.145,.064,.017,iron,0,0,-a*.065);
  }
  p.box(0,1.02,.952,1.08,.14,.08,beam,0,0,-.035)
    .box(-.015,1.068,.978,1.05,.105,.039,wood,0,0,-.035)
    .box(0,1.054,.992,.16,.12,.015,iron,0,0,-.035);
  // Narrow rail ends and worn transverse sleepers are inside the blocked
  // shaft only; the actual worker path outside remains entirely untouched.
  for(const z of [.872,.947])p.box(0,.022,z,.64,.04,.047,wood);
  for(const a of [-1,1])p.box(a*.225,.045,.904,.047,.034,.176,iron);
  if(gem){
    for(const [x,y,z,w,h,lean,body,tip]of [
      [-.75,.21,.865,.20,.49,.24,'#7659ae','#c89be6'],[-.61,.39,.826,.145,.31,-.19,'#399e9e','#91ded3'],
      [.72,.25,.86,.23,.54,-.25,'#8462b9','#d0acec'],[.80,.47,.77,.16,.29,-.28,'#398b92','#8ed4d2']]){
      p.bend(x,y,z,0,.14,lean).put('crystal',0,h*.5,0,w,h,w,body).put('pyr',0,h+w*.4,0,w,w*.8,w,tip);p.flat();
    }
  }else if(stone){
    // Cut, stacked blocks at the side of the broad entrance identify the
    // quarry. Pale fractured slab edges contrast with the darker hillside.
    p.box(.68,.11,.80,.48,.19,.32,rock[2],0,-.08).box(.70,.245,.81,.40,.10,.28,rock[1],0,.10)
      .box(-.68,.11,.81,.43,.20,.30,rock[2],0,.08).box(-.68,.245,.79,.36,.09,.28,rock[1],0,-.10);
    p.box(-.72,.292,.913,.22,.021,.018,rock[3],0,0,-.06).box(.69,.157,.959,.23,.022,.018,rock[3],0,0,.1);
  }else{
    // Gold is embedded along a ragged exposed seam, not a floating pile of
    // coins. Oxidised ochre surrounds each small brighter mineral face.
    for(const [x,y,z,w] of [[-.73,.36,.935,.18],[-.69,.61,.925,.17],[.70,.30,.94,.20],[.68,.65,.92,.16]]){
      p.put('blob',x,y,z,w,w*.86,w*.51,'#bc812e',0,x*.4,.22)
        .put('pyr',x-w*.1,y+w*.22,z-.006,w*.53,w*.42,w*.40,'#e3b44b',0,.41);
    }
  }
  // The small hooded work lamp is mounted to one side, away from the walk.
  p.box(-.54,.80,.972,.12,.15,.047,beam)
    .box(-.54,.77,.986,.075,.078,.018,s?'#8e3c24':'#c28d45');
  if(Math.sin(t*2.8+s)>.3)p.glow(-.54,.77,.994,.055,.06,.013,s?'#df642c':'#eac478');
}

// The rim and apex are shared by the cap model and its landing point.
function fungalCrown(k, twist, side, blight) {
  const form = (k * 97 | 0) % 3;
  const rareRed = form === 0 && (k * 137.73 % 1) < .27 && blight >= .65;
  return {
    form, rareRed, x: side * (.14 + twist * .06),
    rim: 1.13 + k * .36 + twist * .09,
    rise: rareRed ? .32+k*.08 : [.30,1.06,.20][form]+k*.08,
    width: rareRed ? 1.36+twist*.09 : [1.23,.74,1.48][form]+k*.10+twist*.06,
    skin: rareRed ? '#a52c2f' : blight < .68 ? ['#c8b285','#99733e','#8c754a'][form] : ['#b7a079','#876335','#7b673e'][form],
  };
}

// Sparse dead snags in summer woods, more common in the fungal wasteland. The flat broken trunk is a real perch.
const deadTree = (k, blight, dense=false) => {
  const q=(k*79.137)%1;
  if(q<(blight<.5?.085:.24))return true;
  // Existing living scarlet caps must survive the increased mortality look.
  const rare=(k*97|0)%3===0&&(k*137.73%1)<.27&&blight>=.65;
  return dense&&blight>=.5&&!rare&&q<.375;
};
const snagTop = k => 1.55 + .40 * k;
function drawSnag(p, k, side, twist, blight, dense=false) {
  const h = snagTop(k), bark = dense ? '#514b48' : blight >= .5 ? '#3a3035' : '#655344', pale = dense ? '#81796f' : blight >= .5 ? '#77665f' : '#998475';
  p.box(0,h*.5,0,.19,h,.19,bark)
    .box(-side*.075,h*.47,.025,.055,h*.89,.14,pale)
    .box(side*.15,.15,0,.24,.24,.12,bark,0,0,-side*.4);
  const limb = (ax,ay,bx,by,width,c,z=0) => {
    const dx=bx-ax, dy=by-ay;
    p.box((ax+bx)*.5,(ay+by)*.5,z,width,Math.hypot(dx,dy),width,c,0,0,-Math.atan2(dx,dy));
  };
  limb(0,h*.52,side*.42,h*.77,.105,bark,.03);
  limb(side*.42,h*.77,side*.62,h*.89,.06,pale,.03);
  limb(0,h*.68,-side*.34,h*.85,.08,bark,-.04);
  limb(-side*.34,h*.85,-side*.49,h*.79,.045,pale,-.04);
  // A web stretches from the branch fork to the trunk, rather than hovering in the woods.
  if (blight >= .5 && ((k*43.7)%1)<(dense&&(k*79.137)%1>=.24?.16:.74)) {
    const node=[side*.25,h*.73], anchors=[[side*.03,h*.89],[side*.60,h*.88],[side*.06,h*.55]], silk='#93888e';
    for(const [ax,ay] of anchors) limb(node[0],node[1],ax,ay,.018,silk,.055);
    for(const f of [.48,.82]) for(let i=0;i<3;i++){
      const a=anchors[i], b=anchors[(i+1)%3]; limb(node[0]+(a[0]-node[0])*f,node[1]+(a[1]-node[1])*f,node[0]+(b[0]-node[0])*f,node[1]+(b[1]-node[1])*f,.013,silk,.055);
    }
  }
}
// Forest willows are small, low-cost relatives of the ornate tidal willows.
// Only living non-scarlet fungi are eligible for replacement, preserving every
// original dead snag and rare fly-agaric. The open branch geometry and
// tapered leaf curtains take no blob instances from the shared forest batch.
export function canBeForestWillow(k,blight){
  return blight>=.65&&!deadTree(k,blight)&&(k*97|0)%3!==0;
}
const willowCrown=(k,ry)=>{const side=k%.22<.11?-1:1;return [side*.11+Math.sin(ry*2.17)*.04,2.12+k*.17,0];};
export const WILLOW_LEAVES=['#3e4937','#505a43','#696d51'];
export function drawForestWillow(p,x,z,ry,k,y,progress=1){
  const size=(.85+k*.4)*(.16+.84*Math.max(0,Math.min(1,progress)));
  const [cx,top]=willowCrown(k,ry),side=cx<0?-1:1,deep='#443d36',bark='#706152',leaf=WILLOW_LEAVES;
  p.at(x,y,z,ry,size);
  const limb=(a,b,w,c)=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
    p.put('drum',(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,w,Math.hypot(dx,dy,dz),w*.83,c,Math.atan2(dz,dy),0,-Math.atan2(dx,Math.hypot(dy,dz)));
  };
  const bend=[side*.22,.72,-.06],fork=[cx-.13*side,1.39,.07];
  limb([0,0,0],bend,.24,deep);limb(bend,fork,.17,bark);limb(fork,[cx,top-.10,0],.13,deep);
  // The exposed cut tip is a real root-relative bird perch; no floating crown.
  p.box(cx,top-.075,0,.12,.15,.10,bark);
  // Broad, crooked open arms. Willow foliage hangs in ragged curtains beneath
  // the fork, rather than sitting in round balls on top of the branches.
  for(let i=0;i<3;i++){
    const a=i*2.094+k*.90,rx=Math.cos(a),rz=Math.sin(a),reach=.73+.12*Math.sin(a*3.3+ry);
    const mid=[rx*reach*.52,top-.08-.13*(i%2),rz*reach*.52],tip=[rx*reach,top-.34-.10*(i%2),rz*reach];
    limb(fork,mid,.095,bark);limb(mid,tip,.07,deep);
    const h=.95+.24*Math.sin(a*2.31+k),h2=h*.76+.21;
    // Upside-down asymmetric tapered foliage wedges, each attached at its broad
    // end; narrow long strips overlap slightly like drooping willow leaves.
    // Flat, narrow cross-sections avoid round stone-like caps in the game's
    // steep view. Each leaf curtain ends at a slightly different height.
    p.put('pyr',tip[0],tip[1]-h*.50,tip[2],.25,h,.14,leaf[0],Math.PI,.20+a,.06*rx);
    p.put('pyr',tip[0]-rz*.17,tip[1]-.07-h2*.50,tip[2]+rx*.17,.18,h2,.29,leaf[(i+1)%3],Math.PI,a,-.08*rx);
    p.box(tip[0]+rz*.14,tip[1]-.12-h*.51,tip[2]-rx*.14,.16,h*.92,.075,leaf[1],.04,a,.09*rz);
    p.put('pyr',tip[0]+rx*.14-rz*.06,tip[1]-.16-h*.55,tip[2]+rz*.14+rx*.06,.12,h*1.08,.16,leaf[2],Math.PI,a+.34,-.09*rx);
    p.put('pyr',mid[0]+rx*.11,mid[1]-.37,mid[2]+rz*.11,.18,.74,.13,leaf[1],Math.PI,a,.10*rz);
  }
}
// Stumps are small persistent cut cross-sections, not a claim that a tree still exists.
// Evil's fungus has a ragged fibrous core, while timber has visible annual growth rings.
export function drawStump(p,x,z,ry,k,blight,y=0,willow=false){
  const evil=blight>=.5&&!willow,w=.23+k*.13,h=.14+k*.12;
  const bark=evil?'#6d594b':'#64432e',cut=evil?'#b89d7a':'#d3ad77';
  const s=.85+k*.4;
  p.at(x,y,z,ry,s).put('drum',0,h*.47,0,w,h,w*.91,bark)
    .put('drum',0,h,.01,w*.91,.039,w*.83,cut);
  if(evil) {
    p.box(.02,h+.022,.01,w*.39,.017,w*.10,'#856253',0,.47);
    if(k>.65)p.put('blob',w*.45,h*.7,-.035,w*.38,.075,w*.33,'#9b896a');
  } else {
    p.put('drum',0,h+.022,.01,w*.51,.016,w*.48,'#a67a47');
    if(k>.57)p.put('blob',-w*.43,.065,.025,w*.43,.07,w*.35,'#5c7543');
  }
  // Low broken surface root makes the stump legible without any collision footprint.
  p.box(-w*.42,.035,.015,w*.64,.07,w*.32,bark,0,.34);
}
export function drawSapling(p,x,z,ry,k,s,progress,y=0,willow=false){
  if(willow){drawForestWillow(p,x,z,ry,k,y,progress);return;}
  const g=.16+.84*Math.max(0,Math.min(1,progress)),evil=s!==GOOD;
  p.at(x,y,z,ry,g*(.85+k*.4));
  if(evil){
    const h=.5+k*.48,red=k>.94&&progress>.65;
    p.put('drum',0,h*.48,0,.15,h,.14,'#b6a081');
    if(red)p.put('blob',0,h+.17,.015,.72,.34,.64,'#a94743').put('blob',.05,h+.30,.11,.10,.035,.1,'#d7ccad');
    else p.put('blob',0,h+.22,.015,.49,.60,.48,'#a27f51').put('blob',-.10,h+.20,.22,.08,.12,.045,'#72533a').put('blob',.12,h+.32,.18,.07,.10,.045,'#6e5037');
  }else{
    p.box(0,.39,0,.09,.78,.09,'#705438');
    const growth=Math.max(.0,Math.min(1,(progress-.1)*2));
    if(progress<.55) {
      p.put('blob',-.18,.62,0,.28,.10+growth*.1,.19,'#679348',0,0,.4)
        .put('blob',.19,.75,.02,.27,.12+growth*.12,.19,'#44823d',0,0,-.36);
    } else p.put('cone',0,.63,0,.52,.62,.52,'#3c6d36').put('cone',.025,1.01,.025,.40,.57,.40,'#659453');
  }
}
export function treePerch(k, blight, ry, willow=false, denseDead=false) {
  const s = .85 + k * .4, side = k % .22 < .11 ? -1 : 1, twist = Math.sin(ry * 2.17);
  let x, y, z;
  if(willow) [x,y,z]=willowCrown(k,ry);
  else if (deadTree(k, blight,denseDead)) [x,y,z] = [0,snagTop(k),0];
  else if (blight < .5) {
    if (k > .45) [x,y,z] = [side*.13+twist*.04, 2.1, -side*.04];
    else [x,y,z] = [side*.22, 1.72, side*.12];
  } else {
    const cap = fungalCrown(k, twist, side, blight);
    [x,y,z] = [cap.x, cap.rim + cap.rise, 0];
  }
  return [s*(x*Math.cos(ry)+z*Math.sin(ry)), s*y, s*(-x*Math.sin(ry)+z*Math.cos(ry))];
}
// Trees blend from summer green to fungal woodland as x crosses the river.
export function drawTree(p, x, z, ry, k, blight, y, willow=false, denseDead=false) {
  if(willow){drawForestWillow(p,x,z,ry,k,y);return;}
  p.at(x, y, z, ry, 0.85 + k * 0.4);
  const side = k % 0.22 < 0.11 ? -1 : 1, twist = Math.sin(ry * 2.17);
  if (deadTree(k,blight,denseDead)) { drawSnag(p,k,side,twist,blight,denseDead); return; }
  if (blight < 0.5) {
    // The same coherent canopy habitat crosses the rooted tree cells:
    // cool pine shadows, greener firs and warm sunlit deciduous crowns.
    const habitat=.8*Math.sin(x*.29+z*.21)+.6*Math.sin(z*.16-x*.27)+(k-.5)*.12;
    const zone=habitat>.42?0:habitat<-.38?1:2;
    const c=(k>.45?[['#234b38','#3f7854'],['#2d572b','#518943'],['#3c582e','#648541']]:
      [['#325d3b','#57945e'],['#3d6832','#74a24f'],['#48642f','#78994b']])[zone];
    if (k > 0.45) {
      // Dense broad firs and airy slender pines share the same real rooted
      // tree and crown landing point. Only their overlapping shelves vary.
      const narrow=side>0,spread=narrow?.78:1.19;
      p.box(0, 0.28, 0, 0.17, 0.56, 0.17, '#493426');
      p.put('cone', twist * 0.05, 0.82, 0, 1.04*spread, 0.86, 1.04*spread, c[0], 0, 0.12)
        .put('cone', -side * 0.1 - twist * 0.02, 1.31, side * 0.035, 0.82*spread, 0.78, 0.78*spread, c[1], 0, -0.16)
        .put('cone', side * 0.13 + twist * 0.04, 1.75, -side * 0.04, narrow?.35:.60, 0.7, narrow?.36:.62, c[1], 0, 0.24);
    } else {
      // Broad rounded crowns and narrower oval leaves break the forest edge
      // without changing trunk position, height, or shared bird perches.
      const round=side>0;
      p.box(0, 0.34, 0, 0.24, 0.68, 0.22, '#6a4830', 0, 0, side * 0.06);
      p.put('blob', -side * 0.06, 0.95, 0, round?1.08:1.26, 1.0, round?1.10:.83, c[0], twist * 0.06, side * 0.18, -side * 0.08)
        .put('blob', side * 0.22, 1.37, side * 0.12, round?.84:.95, 0.7, round?.86:.57, c[1], -twist * 0.12, -side * 0.22, side * 0.1);
    }
  } else {
    const cap = fungalCrown(k, twist, side, blight);
    const depth = cap.width * (cap.form===2?.66+.08*twist:.82+.08*twist), flesh = cap.rareRed?'#ad8968':cap.form===2?'#a18b65':cap.form===1?'#987b54':'#bfa789';
    // Two overlapping lengths of fibre turn at the knee below the fluted skirt.
    const knee = -side * .09, joint = cap.rim * .48;
    p.put('drum', knee / 2, joint / 2, 0, .24, joint + .05, .21, '#63504a', 0, 0, -Math.atan2(knee, joint))
      .put('drum', (knee + cap.x) / 2, (joint + cap.rim) / 2, 0, .18,
        Math.hypot(cap.x - knee, cap.rim - joint) + .05, .16, '#957761', 0, 0, -Math.atan2(cap.x - knee, cap.rim - joint));

    // Exposed ochre folds run downhill from the thin lip to the cap attachment.
    p.put('cone', cap.x, cap.rim - .105, 0, cap.width, .21, depth, flesh, Math.PI, Math.PI)
      .put(cap.form===1?'blob':'cone', cap.x, cap.rim + cap.rise / 2, 0, cap.width, cap.rise, depth, cap.skin);
    for (let i = 0; i < 4; i++) {
      const angle = (i * 2) * Math.PI * 2 / 7;
      const dx = Math.sin(angle) * cap.width * .48, dz = Math.cos(angle) * depth * .48;
      p.box(cap.x + dx * .52, cap.rim - .108, dz * .52, .035, .034,
        Math.hypot(dx, dz, .21) * .91, '#79594d', -Math.atan2(.21, Math.hypot(dx, dz)), Math.atan2(dx, dz));
    }
    // Two unmistakable fungal silhouettes: a scarlet fly-agaric with bone-white warts and
    // a tall morel with deep brown pits in a warm ochre honeycomb. All details cling to the
    // seven-sided crown; no detached glowing dots or giant textures.
    if (cap.rareRed) {
      for (let i=0;i<3;i++){
        const angle=(i*2.1+k)*Math.PI/2, r=.25+(i%2)*.13;
        const spot=.12+(i%3)*.035;
        p.put('drum',cap.x+Math.sin(angle)*cap.width*r,cap.rim+cap.rise*(1-2*r)+.025,Math.cos(angle)*depth*r,spot,.055,spot*.84,'#e8d8bf');
      }
      p.put('drum',cap.x,cap.rim+cap.rise+.02,0,.10,.05,.09,'#f0e3ca');
    } else if (cap.form === 0) {
      // The dark parasol knob sits flush with its real cap apex; the same
      // shared landing point therefore remains supported.
      p.put('drum',cap.x,cap.rim+cap.rise-.035,0,cap.width*.22,.07,depth*.21,'#62472a');
    } else if (cap.form === 1) {
      // Readable honeycomb on the upper, visible shoulder of the tall morel.
      // Six dark pockets stay partly embedded, not detached round ornaments.
      for(let i=0;i<6;i++){
        const row=i%2, angle=(i*2.1+k);
        const frac=row?.32:.42, yy=cap.rim+cap.rise*(row?.80:.60);
        const xx=cap.x+Math.sin(angle)*cap.width*frac, zz=Math.cos(angle)*depth*frac;
        p.put('blob',xx,yy,zz,.17,.19,.14,'#3d2a18',0,angle);
      }
    } else {
      // Brackets grow directly from the concave side of the stalk.
      for (let i = 0; i < 2; i++) {
        const bx = knee - side * (.1 + i * .048), by = joint - .21 + i * .31;
        p.put('blob', bx, by, .05, .39 + i * .09, .11, .32, flesh)
          .put('blob', bx, by + .044, .05, .41 + i * .10, .14, .34, '#79563f');
      }
    }
  }
}
export { TEAM, GOOD };
