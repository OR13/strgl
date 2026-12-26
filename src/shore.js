// Riverbank dressing: rooted rush beds, broken wet outcrops and low silt bars.
// Every clump follows the seeded river edge and the carved bank beneath it, with
// clean gaps at lanes and bridges: along both outer banks, round the island's rim and
// round its backwaters. Purely visual and deterministic on its own stream.
import { W, H, rng, distToLane, riverX, bankHalf, isleHalf, standEdge, CAMPS, ISLE, ROCK, WATER, idx, POOLS, shoreDist, TY } from './map.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const groundY = d => -0.9 * (1 - smooth(-0.7, 0.35, d)); // same dip makeGround() carves
const bankY = (x, z) => groundY(shoreDist(x, z));
const pick = (r, a) => a[(r() * a.length) | 0];
const ROCKS = [
  { wet: ['#303c39', '#37443f', '#3d4942'], face: ['#4b5750', '#536058', '#46534d'], edge: ['#626c60', '#59645a'], moss: ['#35532d', '#426135', '#4b6838'] },
  { wet: ['#25272b', '#2c2d31', '#323237'], face: ['#3c393e', '#454146', '#38363b'], edge: ['#50494c', '#494448'], moss: ['#514b43', '#49453f'] },
];
const REED = [
  ['#435d2e', '#506b32', '#60763a', '#718044'],
  ['#5b4d3e', '#6c5843', '#79644b', '#4e453b'],
];
const HEAD = [['#91805a', '#a08c60'], ['#55493e', '#655443']];
const SILT = [
  { mud: ['#514b3b', '#5d5440', '#685c43'], gravel: ['#88795e', '#978364', '#7d725b'] },
  { mud: ['#373236', '#40383a', '#493e3e'], gravel: ['#575053', '#615659', '#4c464a'] },
];
// Long intermittent habitats along each bank. The same sediment field tints actual
// terrain in view.js, making sparse deposits and reed colonies look rooted, not stamped on.
export function shoreProfile(z,key,seed){
  const phase=(seed%997)*.018+key*2.81;
  const wave=.57*Math.sin(z*.23+phase)+.26*Math.sin(z*.43-phase*.71)+.17*Math.sin(z*.101+phase*1.23);
  const pools=.63*Math.sin(z*.19+phase*1.73+1.9)+.37*Math.sin(z*.57-phase*.57);
  return { reeds:smooth(.04,.78,wave), rock:smooth(.15,.93,pools), silt:smooth(-.25,.72,-wave*.72+pools*.34) };
}

export function shore(p,map,elevation=bankY) {
  const r = rng(map.seed + 4177), T = map.terrain;
  // Camps and trails use a footprint margin; established road/deck clearance is unchanged.
  const clear = (x, y, pad) => {
    if (x < 0.5 || y < 0.5 || x > W - 0.5 || y > H - 0.5) return false;
    const c = map.cells[idx(x | 0, y | 0)];
    if (c === ROCK || (T && (T.beach(x, y) || y < T.ridge(x) + 0.6))) return false; // not in the gorge rock, not on the beach
    if (standEdge(x, y) < pad + 0.5 || distToLane(x, y) < 3.6) return false;
    if (Math.hypot(x - ISLE.x, y - ISLE.y) < ISLE.len + 1.2 + pad) return false; // the duel floor keeps its own stone rim
    for (const c of CAMPS) {
      if (Math.abs(x - c.x) <= 2 + pad && Math.abs(y - c.y) <= 2 + pad) return false;
      const cy = c.y | 0, y0 = Math.min(cy, H >> 1) - 1, y1 = Math.max(cy, H >> 1) + 1;
      if (y >= y0 - pad && y <= y1 + pad) for (const tx of [(c.x | 0) - 1, c.x | 0, (c.x | 0) + 1, W - 2 - (c.x | 0), W - 1 - (c.x | 0), W - (c.x | 0)])
        if (Math.abs(x - tx) <= pad) return false;
    }
    return true;
  };

  // One clump at (x, z), its land side toward `out` (+1 or -1 in x), on the bank's carved slope.
  const clump = (x, z, out, evil, type, sd, along) => {
    const pad = type === 1 ? 0.5 : 0.38;
    if (!clear(x, z, pad)) return;
    if (map.cells[idx(x | 0, z | 0)] === WATER && shoreDist(x, z) < -0.2) return;
    const base = elevation(x,z), C = ROCKS[evil], side = out;
    p.at(x, base, z);
    const gy = (dx, dz) => elevation(x + dx, z + dz) - base;
    // Each fragment is grounded at its own centre instead of bridging the slope.
    const lay = (dx, dz, w, h, d, c, sink = 0.035) =>
      p.box(dx, gy(dx, dz) + h / 2 - sink, dz, w, h, d, c);

    if (type === 0) { // dense rushes rising from one shared, irregular wet root
      const S = SILT[evil];
      lay(0, 0, 0.3 + r() * 0.2, 0.07, 0.46 + r() * 0.24, pick(r, S.mud), 0.045);
      const cattail=!evil&&r()<.72,n=3+((r()*5)|0), a=pick(r,REED[evil]), b=pick(r,REED[evil]);
      for (let i = 0; i < n; i++) {
        const dx=(r()-.5)*.52,dz=(r()-.5)*.74;
        let h = (evil ? 0.34 : 0.48) + r() * (evil ? 0.62 : 0.65);
        if (evil && r() < 0.28) h *= 0.45; // snapped dead stems between the tall ones
        if (i === n - 1) h *= 0.62; // a low outer leaf gives the bed a ragged skirt
        const w = 0.045 + r() * 0.027, rx = (r() - 0.5) * (evil ? 0.55 : 0.34), rz = (r() - 0.5) * (evil ? 0.65 : 0.44);
        const root = gy(dx, dz) - 0.04;
        p.box(dx, root + h / 2, dz, w, h, w, r() < 0.76 ? a : b, rx, 0, rz);
        if(cattail && i<2){
          p.box(dx-.055,root+h*.29,dz,.043,h*.58,.045,b,rx+.15,0,rz-.58);
          p.box(dx+.045,root+h*.24,dz,.045,h*.46,.041,a,rx-.16,0,rz+.58);
        }
        if ((cattail?i<2:i===0) && r() < (evil ? 0.26 : 0.82)) {
          const tx = dx - Math.sin(rz) * h * 0.5, tz = dz + Math.sin(rx) * h * 0.5;
          const ty = root + h * 0.5 + Math.cos(rx) * Math.cos(rz) * h * 0.5;
          p.put('drum',tx,ty+.02,tz,w*(cattail?2.0:1.5),cattail?.19:.10,w*1.65,cattail?'#775036':pick(r,HEAD[evil]),rx,0,rz);
        }
      }
    } else if (type === 1 && r() < 0.23) { // broad, low ledges with a broken landward step
      const wet = pick(r, C.wet), face = pick(r, C.face), dz = (r() - 0.5) * 0.16;
      lay(-side * 0.12, 0, 0.5 + r() * 0.16, 0.13 + r() * 0.05, 0.82 + r() * 0.28, wet, 0.065);
      const dx = side * 0.08, w = 0.4 + r() * 0.16, h = 0.15 + r() * 0.07, d = 0.5 + r() * 0.2, y0 = gy(dx, dz) - 0.025;
      p.box(dx, y0 + h / 2, dz, w, h, d, face);
      p.box(dx - side * 0.025, y0 + h + 0.012, dz - 0.035, w * 0.84, 0.035, d * 0.74, pick(r, C.edge));
      lay(-side * 0.04, dz + (r() < 0.5 ? -1 : 1) * d * 0.43, w * 0.58, h * 0.7, d * 0.28, wet, 0.025);
      if (r() < (evil ? 0.12 : 0.68)) { // moss is attached to the actual upper ledge
        const mh = 0.025 + r() * 0.018;
        p.box(dx + side * w * 0.08, y0 + h + 0.027 + mh / 2, dz + d * 0.06, w * 0.5, mh, d * 0.42, pick(r, C.moss));
      }
    } else if (type === 1) { // an asymmetric cluster, not a ring of identical pebbles
      const n=2+((r()*4)|0),spread=.35+r()*.47;
      for(let i=0;i<n;i++){
        const main=i===0,a=r()*Math.PI*2,radius=main?.07:r()*spread;
        const dx=Math.cos(a)*radius-side*(main?.15:0),dz=Math.sin(a)*radius;
        const w=(main?.65:.16)+r()*(main?.55:.30),h=(main?.36:.10)+r()*(main?.58:.28),d=w*(.7+r()*.55);
        const sink=.055+r()*.07,top=gy(dx,dz)+h-sink;
        p.put('blob',dx,gy(dx,dz)+h*.5-sink,dz,w,h,d,pick(r,i===n-1?C.wet:C.face),.12,r()*6.28,.10);
        if(r()<(evil?.10:.30))p.put('blob',dx+side*w*.09,top-h*.11,dz,w*.39,.065,d*.35,pick(r,C.moss));
      }
    } else { // a connected, low silt bar with only a few embedded gravel chips
      const S=SILT[evil],n=2+((r()*3)|0),mud=pick(r,S.mud),sandy=pick(r,S.gravel);
      for(let i=0;i<n;i++){
        const dz=(i-(n-1)/2)*.31+(r()-.5)*.23;
        const pz=z+dz,psd=Math.max(.03,sd+(r()-.5)*.25),dx=along(pz,psd)-x;
        const w=.28+r()*.43,h=.06+r()*.07,d=.36+r()*.40;
        p.put('blob',dx,gy(dx,dz)+h*.28,dz,w,h,d,evil?mud:sandy,0,r()*6.28,0);
        if(r()<.35)p.put('blob',dx+(r()-.5)*w*.4,gy(dx,dz)+h*.7,dz,.10+r()*.10,.055,.12,pick(r,S.gravel));
      }
    }
  };
  // Sparse deposits occupy separated stretches. Unmarked banks are real grassy, muddy
  // or sandy slopes, not an artificial continuous line of posts.
  const bankRun=(side,inner)=>{
    const key=side*(inner?3:1),evil=side>0?1:0;
    const a=inner?TY+1:1,b=inner?H-TY-1:H-1;
    const along=(z,d)=>riverX(z)+side*(inner?Math.max(0,isleHalf(z)-d):bankHalf(z)+d);
    for(let z=a+r()*1.6;z<b;z+=.81+r()*1.15){
      if(inner&&isleHalf(z)<1.25)continue;
      const eco=shoreProfile(z,key,map.seed),chance=.13+.59*Math.max(eco.reeds,eco.rock,eco.silt*.61);
      if(r()>chance)continue;
      const weights=[eco.reeds*(evil?.66:1.1)+.06,eco.rock*.86+.055,eco.silt*.55+.02],v=r()*(weights[0]+weights[1]+weights[2]);
      const type=v<weights[0]?0:v<weights[0]+weights[1]?1:2;
      const count=type===0?(eco.reeds>.65?2+((r()*2)|0):1):type===1&&eco.rock>.64?2:1;
      for(let j=0;j<count;j++){
        const zz=z+(j-(count-1)*.5)*(.55+r()*.45)+(r()-.5)*.32;
        if(inner&&isleHalf(zz)<.8)continue;
        const sd=type===0?.04+r()*.61:type===1?.04+r()*.83:.08+r()*.42;
        const xx=along(zz,sd)+(r()-.5)*.20;
        clump(xx,zz,inner?-side:side,evil,type,sd,along);
      }
    }
  };
  for(const inner of [false,true])for(const side of [-1,1])bankRun(side,inner);
  // Very occasional rooted rocks in the flowing channel; keep the bridge and main
  // river transit lanes open, the islands no longer surrounded by a continuous wall.
  for(let z=TY+1+r();z<H-TY-1;z+=3.8+r()*3.9)for(const side of [-1,1]){
    const h=isleHalf(z),eco=shoreProfile(z,side*3,map.seed);
    if(h<2.7||eco.rock<.55||r()>.58)continue;
    const x=riverX(z)+side*(h+.38+r()*.75);
    if(!clear(x,z,1.0)||map.cells[idx(x|0,z|0)]!==WATER||shoreDist(x,z)>-.2)continue;
    const base=elevation(x,z),C=ROCKS[side>0?1:0];p.at(x,base,z,r()*6.28);
    const size=.45+r()*.53;
    p.put('blob',0,.39,0,size,.78,size*.82,pick(r,C.wet));
    if(r()>.31)p.put('blob',.12,.58,-.08,size*.53,.31,size*.47,pick(r,C.face));
    if(r()>.5)p.put('blob',-.28,.27,.18,size*.44,.51,size*.48,pick(r,C.wet));
  }
  // The backwaters: rushes round each pond and inlet.
  for (const [ax, ay, bx, by, rad] of POOLS) {
    const n=Math.round(3+rad*3+Math.hypot(bx-ax,by-ay)*.65);
    for (let k = 0; k < n; k++) {
      if (r() < 0.46) continue;
      const t = r(), a = r() * 6.283, sd = 0.12 + r() * 0.25, px = ax + (bx - ax) * t + Math.cos(a) * (rad + sd), pz = ay + (by - ay) * t + Math.sin(a) * (rad + sd);
      if (shoreDist(px, pz) < 0.05) continue; // that edge lies on the inlet's other side, or in the river
      const ex = Math.cos(a), evil = px > riverX(pz) ? 1 : 0;
      const along = () => px; // a pond's silt bar keeps to its own spot
      clump(px, pz, ex >= 0 ? 1 : -1, evil, r() < 0.7 ? 0 : 1, sd, along);
    }
  }
}
