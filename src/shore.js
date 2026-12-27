// Riverbank dressing: rooted rush beds, broken wet outcrops and low silt bars.
// Every clump follows the seeded river edge and the carved bank beneath it, with
// clean gaps at lanes and bridges: along both outer banks, round the island's rim and
// round its backwaters. Purely visual and deterministic on its own stream.
import { W, H, rng, distToLane, riverX, bankHalf, isleHalf, standEdge, CAMPS, ISLE, ROCK, WATER, OPEN, idx, POOLS, poolDist, shoreDist, TY } from './map.js';

import { riverbedY } from './ground.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bankY = (x, z) => riverbedY(shoreDist(x, z));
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
  const r = rng(map.seed + 4177), T = map.terrain, reedBeds=[], oldSites=[];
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
  const clump = (x, z, out, evil, type, sd, along, pond=false) => {
    const pad = type === 1 ? 0.5 : 0.38;
    if (!clear(x, z, pad)) return;
    if (map.cells[idx(x | 0, z | 0)] === WATER && shoreDist(x, z) < -0.2) return;
    oldSites.push([x,z]);
    const base = elevation(x,z), C = ROCKS[evil], side = out;
    p.at(x, base, z);
    const gy = (dx, dz) => elevation(x + dx, z + dz) - base;
    // Each fragment is grounded at its own centre instead of bridging the slope.
    const lay = (dx, dz, w, h, d, c, sink = 0.035) =>
      p.box(dx, gy(dx, dz) + h / 2 - sink, dz, w, h, d, c);

    if (type === 0) { // dense rushes rising from one shared, irregular wet root
      reedBeds.push({x,z,out,evil,along,pond});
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
    if(!clear(x,z,1.0)||map.cells[idx(x|0,z|0)]!==WATER||shoreDist(x,z)>-.2||poolDist(x,z)<1.0)continue;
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
      clump(px, pz, ex >= 0 ? 1 : -1, evil, r() < 0.7 ? 0 : 1, sd, along, true);
    }
  }

  // Wetland succession behind the existing rush beds. A separate stream keeps
  // every original rock, reed and silt deposit stable. Clumps spread inland at
  // different angles, rather than tracing a second parallel line on the bank.
  const q=rng(map.seed+56311), planted=[];
  const green=['#3c652e','#537f37','#6b9840','#7b9c48'], sick=['#494a34','#5e633c','#727348','#82734c'];
  for(const bed of reedBeds){
    const {x,z,out,evil,along,pond}=bed,plants=2+((q()*3)|0),palette=evil?sick:green;
    for(let j=0;j<plants&&planted.length<44;j++){
      const pz=z+(q()-.5)*2.55,sd=.36+q()*1.18;
      // Existing shoreline coordinates also cover ponds; for them, use the
      // sampled bank-facing vector rather than an unrelated river cross-section.
      const px=pond?x+out*(.28+q()*.72):along(pz,sd)+(q()-.5)*.28;
      const d=shoreDist(px,pz);
      if(d<.18||d>1.68||!clear(px,pz,.52)||map.cells[idx(px|0,pz|0)]!==OPEN)continue;
      if(planted.some(a=>Math.hypot(a[0]-px,a[1]-pz)<.50)||
        reedBeds.some(a=>Math.hypot(a.x-px,a.z-pz)<.30))continue;
      planted.push([px,pz]);const base=elevation(px,pz);
      p.at(px,base,pz);
      const herb=q(),leaves=4+((q()*3)|0),scale=.70+q()*.42;
      // Broad, low riparian foliage underneath the narrow cattail silhouettes.
      // Each root is sunk into its own sampled ground, and leaves lean outward
      // like a fern or iris instead of floating at the original clump centre.
      const orient=q()*6.283;
      for(let k=0;k<leaves;k++){
        const a=orient+k*6.283/leaves+(q()-.5)*.45,reach=(.19+q()*.16)*scale,h=(.20+q()*.30)*scale;
        const dx=Math.cos(a)*reach,dz=Math.sin(a)*reach;
        const root=elevation(px+dx*.22,pz+dz*.22)-base-.025;
        p.box(dx*.56,root+h*.42,dz*.56,.075+q()*.035,h,.075,palette[k%palette.length],
          0,-a,-Math.atan2(reach,h));
        if(herb<.42&&k<3)p.put('blob',dx,root+h*.66,dz,.17*scale,.07,.12*scale,palette[(k+1)%palette.length],.15,-a,.13);
      }
      // Occasionally a taller flowering flag iris; on the blighted side the
      // corresponding seed pod is a dull ochre/brown rather than bright grass.
      if(herb>.68){
        const h=(.55+q()*.26)*scale;
        p.box(0,h*.5-.028,0,.047,h,.047,palette[1],.05,0,-.12);
        p.put('blob',.025,h-.025,0,.145,.10,.13,evil?'#96744c':herb>.86?'#d6c477':'#9e8ac0');
      }
    }
  }

  // A few taller cattail colonies right at Good's wetted edge. Their narrow
  // silhouettes break bare banks at a distance; leave wide reaches untouched.
  // Separate stream: does not move the rocks, rushes or understory above.
  const flag=rng(map.seed+57639), waterfront=[];
  for(const [inner,lo,hi] of [[false,25,36],[false,46,57],[false,58,68],[true,28,39],[true,47,58]]){
    const aim=lo+(hi-lo)*(.20+flag()*.60);
    for(let attempt=0;attempt<6&&waterfront.length<16;attempt++){
      const z=Math.max(lo,Math.min(hi,aim+(attempt?((attempt%2?1:-1)*attempt*.85):0)));
      if(inner&&isleHalf(z)<1.5)continue;
      let made=0;
      for(let j=0;j<3&&waterfront.length<16;j++){
        const zz=z+(j-1)*(.52+flag()*.20)+(flag()-.5)*.23,sd=.015+flag()*.20;
        if(inner&&isleHalf(zz)<1.2)continue;
        const xx=riverX(zz)-(inner?isleHalf(zz)-sd:bankHalf(zz)+sd),d=shoreDist(xx,zz);
        if(d<-.12||d>.30||!clear(xx,zz,.50)||oldSites.some(a=>Math.hypot(a[0]-xx,a[1]-zz)<.46)
          ||waterfront.some(a=>Math.hypot(a[0]-xx,a[1]-zz)<.45))continue;
        if(map.cells[idx(xx|0,zz|0)]===WATER&&d<-.08)continue;
        waterfront.push([xx,zz]);made++;
        const base=elevation(xx,zz);p.at(xx,base,zz);
        const n=3+((flag()*2)|0);
        for(let i=0;i<n;i++){
          const dx=(flag()-.5)*.35,dz=(flag()-.5)*.35,h=.78+flag()*.40,root=elevation(xx+dx,zz+dz)-base-.035;
          const rz=(flag()-.5)*.28,rx=(flag()-.5)*.22,w=.053+flag()*.016;
          p.box(dx,root+h*.50,dz,w,h,w,i%2?'#6f8a43':'#577b37',rx,0,rz);
          if(i<2){
            const tx=dx-Math.sin(rz)*h*.50,tz=dz+Math.sin(rx)*h*.50;
            p.put('drum',tx,root+h*.5+Math.cos(rx)*Math.cos(rz)*h*.5+.035,tz,.12,.23,.12,'#845c3b',rx,0,rz);
            p.box(dx+.06,root+h*.29,dz,.063,h*.52,.055,'#61813a',rx,.1,rz+.52);
          }
        }
      }
      if(made>=2)break;
    }
  }
  return [...oldSites,...planted,...waterfront];
}

// A separate Evil-only riparian succession: the same irregular wet pockets
// tint peat in the raster and support rooted sedges, dead knees and seed heads.
export function evilRiverMarshProfile(z,inner,seed){
  const p=(seed%997)*.026+(inner?2.70:0);
  return smooth(-.55,.76,.56*Math.sin(z*.29+p)+.27*Math.sin(z*.61-p*.47)+.17*Math.sin(z*.14+p*1.7));
}
const evilRiverPlans=new WeakMap();
export function evilRiverMarshPlan(map,avoid=[]){
  if(evilRiverPlans.has(map))return evilRiverPlans.get(map);
  const T=map.terrain,r=rng(map.seed+73143),out=[];
  const reserve=new Set([...(map.layout.streets||[]),...(map.layout.mineTracks||[]).flat(),...(map.layout.forestryTracks||[]).flat(),...(map.layout.millTracks||[]).flat(),...(map.layout.campTrails||[]).flatMap(t=>t.cells||[]),...(map.layout.harbor||[]).flatMap(h=>[...(h.track||[]),...(h.boardwalk||[])])]);
  const safe=(x,z)=>{
    if(x<=.65||x>=W-.65||z<=8||z>=H-1||x<=riverX(z)+.6)return false;
    const i=idx(x|0,z|0),d=shoreDist(x,z);
    if(map.cells[i]!==OPEN||reserve.has(i)||d<.10||d>2.35||T.mountain(x,z)>.19||z>T.shoreY(x)-1.7||distToLane(x,z)<3.85||standEdge(x,z)<1.35||Math.hypot(x-ISLE.x,z-ISLE.y)<ISLE.len+1.95)return false;
    if(CAMPS.some(c=>Math.abs(x-c.x)<2.8&&Math.abs(z-c.y)<2.8))return false;
    if(avoid.some(a=>Math.hypot(a[0]-x,a[1]-z)<.52)||out.some(a=>Math.hypot(a.x-x,a.z-z)<.70))return false;
    return true;
  };
  // Split the allocation by reach so the first river turn cannot consume
  // every plant. Sparse groups have irregular 2D scatter, not a second row.
  for(const [inner,lo,hi,limit] of [[false,13,29,8],[false,29,42,7],[false,44,58,8],[false,58,H-5,8],[true,TY+1,H/2-2,8],[true,H/2+2,H-TY-1,8]]){
    let made=0;
    for(let attempt=0;attempt<20&&made<limit;attempt++){
      const z=lo+r()*(hi-lo);
      const habitat=evilRiverMarshProfile(z,inner,map.seed);
      if(r()>(made<2?.82:.30+.66*habitat))continue;
      const cluster=2+((r()*3)|0),anchor=.20+r()*1.70;
      for(let j=0;j<cluster&&made<limit;j++){
        const zz=z+(r()-.5)*2.8,d=Math.max(.13,anchor+(r()-.5)*1.16);
        if(zz<lo-.7||zz>hi+.7||(inner&&isleHalf(zz)<1.4))continue;
        const x=riverX(zz)+(inner?isleHalf(zz)-d:bankHalf(zz)+d)+(r()-.5)*.24;
        if(!safe(x,zz))continue;
        out.push({x,z:zz,inner,kind:r()<.23?'knees':r()<.48?'flags':'sedge',seed:(r()*0x100000000)>>>0});made++;
      }
    }
  }
  evilRiverPlans.set(map,out);return out;
}
export function evilRiverMarsh(p,map,elevation=bankY,avoid=[]){
  const plan=evilRiverMarshPlan(map,avoid);
  for(const a of plan){
    const r=rng(a.seed),base=elevation(a.x,a.z),scale=1.05+r()*.36,rot=r()*6.28;
    p.at(a.x,base,a.z);
    // Tiny broken root skirt, sunk into soil; no blob batch additions.
    if(a.kind==='knees'){
      const h=.43+r()*.35;
      p.box(-.055,h*.29-.03,.04,.14,h*.62,.14,'#4b392e',.22,rot,.25);
      p.box(.14,h*.36-.03,-.09,.11,h*.77,.12,'#6a5038',-.27,rot,.29);
      p.box(-.07,.02,.08,.48,.10,.10,'#3c322b',0,rot+.9,.10);
      for(let j=0;j<3;j++){
        const ang=rot+j*2.21,dx=Math.cos(ang)*.21,dz=Math.sin(ang)*.21,gy=elevation(a.x+dx,a.z+dz)-base;
        p.box(dx,gy+.025,dz,.24,.07,.12,j===1?'#58633b':'#35462f',0,ang,.12);
      }
    }else{
      const palette=['#3e5328','#647144','#7f8050','#485733'],n=a.kind==='flags'?4:5;
      for(let j=0;j<n;j++){
        const ang=rot+j*6.28/n+(r()-.5)*.65,rad=.12+r()*.20,dx=Math.cos(ang)*rad,dz=Math.sin(ang)*rad;
        const gy=elevation(a.x+dx,a.z+dz)-base,h=(a.kind==='flags'?.82+r()*.43:.32+r()*.43)*scale;
        p.box(dx,gy+h*.37-.03,dz,.075+(.030*r()),h*.80,.085,palette[j%4],.08,-ang,-.24-r()*.50);
        if(a.kind==='flags'&&j<2){
          p.box(dx,gy+h*.54-.02,dz,.045,h*.92,.045,'#5d603c',.07,0,-.10);
          p.put('drum',dx+.045,gy+h-.018,dz,.095,.21,.095,'#856744',.07,0,-.10);
        }else if(j<3){
          p.box(dx*1.62,gy+h*.36,dz*1.62,.115,h*.47,.10,palette[(j+1)%4],.09,-ang,-.92);
        }
      }
    }
  }
  return plan;
}

// Sparse woody succession: compact willow/snag silhouettes beside actual
// open river and tidal landing pockets, plus tiny stranded broken branches.
// Existing decorations supply exclusion sites; no map or navigation mutation.
const riverWoodCache=new WeakMap();
export function evilRiverWoodPlan(map,reserved,shoreRoots,marshRoots,coastalRoots=[]){
  if(riverWoodCache.has(map))return riverWoodCache.get(map);
  const T=map.terrain,r=rng(map.seed+73629),trees=[],wrack=[],port=map.layout.harbor?.[1];
  const avoid=[...shoreRoots,...marshRoots.map(a=>[a.x,a.z]),...coastalRoots];
  const safe=(x,z,tree,coast=false)=>{
    if(x<1||x>W-1||z<10||z>H-1||x<=riverX(z)+1)return false;
    const i=idx(x|0,z|0),d=coast?T.shoreY(x)-z:shoreDist(x,z);
    if(map.cells[i]!==OPEN||reserved?.[i]||T.sea(x,z)||T.mountain(x,z)>.24||distToLane(x,z)<(tree?4.5:3.85)||standEdge(x,z)<1.5||Math.hypot(x-ISLE.x,z-ISLE.y)<ISLE.len+2.15)return false;
    if(d<(tree?1.35:.12)||d>(tree?4.8:1.70))return false;
    if(port&&['dock','shipyard','navy'].some(k=>Math.hypot(x-port[k][0]-1.4,z-port[k][1]-1)<(tree?3.8:2.5)))return false;
    if(CAMPS.some(c=>Math.abs(x-c.x)<3.0&&Math.abs(z-c.y)<3.0))return false;
    if(avoid.some(q=>Math.hypot(x-q[0],z-q[1])<(tree?.96:.44)))return false;
    if(trees.some(q=>Math.hypot(x-q.x,z-q.z)<(tree?3.0:1.2))||wrack.some(q=>Math.hypot(x-q.x,z-q.z)<.72))return false;
    if(tree){for(const [dx,dz] of [[-.65,0],[.65,0],[0,-.65],[0,.65]]){const j=idx(Math.floor(x+dx),Math.floor(z+dz));if(map.cells[j]!==OPEN||reserved?.[j])return false;}}
    return true;
  };
  // Reserve trees independently by river reach; roots favor irregular ground
  // near the water but never a path, bridge, port deck or existing tree cell.
  for(const [inner,lo,hi,most] of [[false,13,38,3],[false,45,H-5,3],[true,TY+1,H-TY-1,2]]){
    let made=0;
    for(let j=0;j<75&&made<most;j++){
      const z=lo+r()*(hi-lo),d=1.6+r()*1.75;if(inner&&isleHalf(z)<3.0)continue;
      const x=riverX(z)+(inner?isleHalf(z)-d:bankHalf(z)+d);
      if(!safe(x,z,true))continue;
      trees.push({x,z,ry:r()*6.28,k:.16+r()*.64,snag:r()<.27});made++;
    }
  }
  if(port){
    const cx=(port.dock[0]+port.shipyard[0])*.5+1.5;let made=0;
    for(let j=0;j<55&&made<2;j++){
      const x=cx+(r()<.5?-1:1)*(5.3+r()*7),z=T.shoreY(x)-(2.0+r()*2.55);
      if(!safe(x,z,true,true))continue;
      trees.push({x,z,ry:r()*6.28,k:.16+r()*.60,snag:r()<.24,coast:true});made++;
    }
  }
  for(const [inner,lo,hi,most] of [[false,14,38,5],[false,46,H-5,6],[true,TY+1,H-TY-1,5]]){
    let made=0;
    for(let j=0;j<55&&made<most;j++){
      const z=lo+r()*(hi-lo),d=.20+r()*1.34;if(inner&&isleHalf(z)<1.6)continue;
      const x=riverX(z)+(inner?isleHalf(z)-d:bankHalf(z)+d);
      if(!safe(x,z,false))continue;
      wrack.push({x,z,ry:r()*6.28,len:.42+r()*.41});made++;
    }
  }
  const result={trees,wrack};riverWoodCache.set(map,result);return result;
}
export function drawEvilRiverWrack(p,plan,elevation){
  for(const a of plan.wrack){
    const base=elevation(a.x,a.z);p.at(a.x,base,a.z,a.ry)
      .box(0,.035,0,a.len,.08,.11,'#4b392e',.03,0,.08)
      .box(a.len*.14,.09,.055,.28,.057,.065,'#706047',0,.76,.17)
      .box(-a.len*.24,.07,-.08,.22,.045,.075,'#41432b',0,-.63)
      .box(.05,.045,.095,.22,.045,.12,'#54633b',0,.14);
  }
}

// Coupled coastal habitat field for the Evil tidal flats and the plume offshore. No
// simulation state or terrain masks are changed by the ecology. The rocky cape remains distinct.
export function marshProfile(x, seed) {
  const phase=(seed%997)*.027;
  return smooth(-.46,.77,.62*Math.sin(x*.22+phase)+.26*Math.sin(x*.61-phase*.44)+.12*Math.sin(x*.073+phase*1.2));
}
export function marshBank(x,T) {
  const coast=T.shoreY(x);
  return smooth(3,13,x-W/2)*(1-smooth(W-18,W-5,x))*(1-smooth(.20,1.1,T.coastalRelief?.(x,coast-.7)||0));
}
export function swampCoast(p,map,reserved,elevation) {
  const T=map.terrain,r=rng(map.seed+6917),port=map.layout.harbor?.[1],seen=[];
  const clear=(x,z,wet=false)=>{
    const i=idx(Math.floor(x),Math.floor(z)),inside=z>=0&&z<H&&x>=0&&x<W;
    if(!inside||reserved?.[i]||map.lane[i]<3.5||shoreDist(x,z)<.75&&Math.abs(x-riverX(z))<bankHalf(z)+.7)return false;
    if(port&&(Math.hypot(port.berth[0]+.5-x,port.berth[1]+.5-z)<4.2||port.track.includes(i)||['dock','shipyard','navy'].some(k=>Math.abs(x-port[k][0]-1.2)<4&&Math.abs(z-port[k][1]-.8)<3.6)))return false;
    if(wet)return map.cells[i]===WATER&&T.sea(x,z)&&!T.rockSea?.(x,z)&&T.seaDepth(x,z)<.82;
    return map.cells[i]===0&&!T.sea(x,z)&&T.mountain(x,z)<.38;
  };
  const roots=(x,z,size)=>{
    const h=elevation(x,z),yaw=r()*6.28;
    p.at(x,h,z,yaw,size);
    p.put('blob',0,.015,0,.83,.12,.61,'#3d3b31');
    // Leaning mangrove trunk, gnarled roots clutch the muddy incline.
    p.box(0,.48,0,.19,.98,.21,'#443734',.10,0,.26)
      .box(-.14,.98,.05,.14,.53,.15,'#58463b',.19,0,.63);
    for(let k=0;k<4;k++){
      const a=k*1.57+r()*.48,dx=Math.cos(a)*.34,dz=Math.sin(a)*.34;
      p.box(dx*.7,.085,dz*.7,.48,.12,.12,'#382f2a',0,-a,.20)
        .box(dx,.18,dz,.08,.31,.09,'#665143',.24,0,-.36);
    }
    p.box(-.30,1.19,.04,.4,.095,.11,'#514034',0,.20,-.44)
      .box(.16,.79,-.08,.36,.11,.095,'#5b463d',.14,.30,.5)
      .box(-.42,1.32,.09,.065,.29,.07,'#463733',.27,0,.31);
    // Drooping swamp vine/tattered moss from a wet branch, not a bright green crown.
    for(let k=0;k<3;k++)p.box(-.41+k*.15,1.01-(k%2)*.07,.08,.055,.40+(k%2)*.20,.07,k%2?'#62634f':'#383c32',.05,0,-.18);
    p.put('cone',-.30,1.05,.03,.29,.63,.23,'#484c3e',Math.PI,.12,-.08).put('pyr',-.44,.91,.07,.23,.65,.20,'#62634f',Math.PI,.21,.11);
    p.put('cone',.23,.57,-.06,.22,.52,.19,'#383c32',Math.PI,.2,.07);
    for(let k=0;k<2;k++)p.put('blob',-.22+k*.18,.45+k*.12,.11,.15,.21,.13,'#685343');
  };
  // A contorted swamp willow, with a crown of draped leaf strands rather than a
  // round tree blob. Every branch is attached to a visible fork and every root ends
  // against the muddy ground. Keep the crown entirely on land, away from berths.
  const willow=(x,z,size,q)=>{
    const base=elevation(x,z),yaw=q()*6.28,side=q()<.5?-1:1,bark='#493b35',deep='#372f32',pale='#685447',leaf=['#383c32','#484c3e','#62634f','#414437'];
    p.at(x,base,z,yaw,size);
    p.put('blob',0,.012,0,.92,.12,.84,'#363a2d');
    const limb=(a,b,w,c,depth=w)=>{
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],L=Math.hypot(dx,dy,dz);
      p.box((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,w,L,depth,c,
        Math.atan2(dz,dy),0,-Math.atan2(dx,Math.hypot(dy,dz)));
    };
    const bend=[side*.18,.82,-.07],fork=[side*.11,1.59,.05];
    limb([0,.04,0],bend,.32,deep,.30);limb(bend,fork,.24,bark,.23);
    limb([-.09,.1,.13],[side*.14,1.06,.07],.055,pale,.09);
    for(let k=0;k<6;k++){
      const a=k*Math.PI/3+q()*.44,len=.47+q()*.31,dx=Math.cos(a)*len,dz=Math.sin(a)*len;
      // The outer root follows the real sloping bed rather than being suspended.
      const wx=x+size*(dx*Math.cos(yaw)+dz*Math.sin(yaw)),wz=z+size*(-dx*Math.sin(yaw)+dz*Math.cos(yaw));
      const endY=Math.max(-.15,Math.min(.18,(elevation(wx,wz)-base)/size+.025));
      limb([0,.27,0],[dx*.55,.12,dz*.55],.115,bark,.09);
      limb([dx*.55,.12,dz*.55],[dx,endY,dz],.078,deep,.075);
    }
    for(let k=0;k<5;k++){
      const angle=k*1.256+q()*.4,reach=.67+q()*.56,dx=Math.cos(angle)*reach,dz=Math.sin(angle)*reach;
      const start=[fork[0]+(q()-.5)*.10,1.20+q()*.40,fork[2]],mid=[dx*.55,1.83+q()*.35,dz*.54],tip=[dx,1.67+q()*.36,dz];
      limb(start,mid,.13,bark,.10);limb(mid,tip,.085,pale,.073);
      const down=[dx*1.04,tip[1]-.36-q()*.28,dz*1.04];limb(tip,down,.05,deep,.045);
      // Heavy hanging curtains, varying drop lengths and dark olive/lichen tones.
      p.put('cone',mid[0],mid[1]-.35,mid[2],.31+q()*.15,.72+q()*.19,.34,pick(q,leaf),Math.PI,angle,.10*dx);
      p.put('cone',tip[0]*.90,tip[1]-.40,tip[2]*.93,.32+q()*.16,.84+q()*.16,.31,pick(q,leaf),Math.PI,angle,-.09*dz);
      const vines=3+((q()*2)|0);
      for(let j=0;j<vines;j++){
        const bx=tip[0]+(q()-.5)*.51,bz=tip[2]+(q()-.5)*.49,h=.55+q()*.82,drop=tip[1]-.06-h;
        limb([bx,tip[1]-.08,bz],[bx+(q()-.5)*.12,drop,bz+.035],.052,pick(q,leaf),.055);
        // Long leafy tassels give the curtain the characteristic cascading willow outline.
        p.put('cone',bx,drop+h*.47,bz,.20,h*.90,.17,pick(q,leaf),Math.PI,angle,.10*dx)
          .put('pyr',bx+(q()-.5)*.055,drop+.15,bz,.15,.37,.13,pick(q,leaf),Math.PI,angle,-.08*dz);
      }
    }
    // A broken central crown sprouts one short leafless fork above the drooping mass.
    limb(fork,[side*.28,2.12,.02],.12,bark,.10);limb([side*.28,2.12,.02],[side*.47,2.36,.07],.06,pale,.065);
    if(q()<.65)p.put('blob',side*.18,.44,-.16,.22,.24,.18,'#65603f');
  };
  const rush=(x,z,wet=false)=>{
    const base=elevation(x,z),yaw=r()*6.28;
    p.at(x,base,z,yaw);
    if(wet) {
      // Low tidal grass and seaweed peep out only at the shallow water's edge.
      const a=Math.min(.35,Math.max(.12,-.30-base+.08));
      for(let k=0;k<3;k++){
        const dx=(r()-.5)*.38,dz=(r()-.5)*.35;
        p.box(dx,a*.52,dz,.055,a,.075,k%2?'#3b5032':'#50633b',.18,0,(r()-.5)*.90);
      }
      return;
    }
    p.put('blob',0,.035,0,.62,.12,.45,r()>.5?'#424638':'#6a6745',0,r()*6.28);
    const n=3+((r()*5)|0),a=r()>.7?'#767047':'#4f5734';
    for(let k=0;k<n;k++){
      const dx=(r()-.5)*.47,dz=(r()-.5)*.47,h=.37+r()*.81,rz=(r()-.5)*.65;
      p.box(dx,h*.49,dz,.05,h,.06,k%3?a:'#3e492b',.15,0,rz);
      if(k<2&&r()<.75){
        p.box(dx+Math.sin(-rz)*h*.23,h*.25,dz,.07,h*.47,.045,'#77764a',.06,0,rz-.68);
        p.put('drum',dx-Math.sin(rz)*h*.45,h*.97,dz,.095,.15,.09,'#614735',.15,0,rz);
      }
    }
    if(r()<.32){
      // Broad choking algae leaves and little fungal growth in the wet soil.
      for(let k=0;k<3;k++)p.put('blob',(r()-.5)*.45,.075,(r()-.5)*.4,.15+r()*.15,.07,.22,k===0?'#637144':'#3e5131',0,r()*6.28);
      p.put('drum',.17,.14,.13,.062,.19,.066,'#927e65').put('blob',.17,.23,.13,.17,.09,.17,'#6b5c45');
    }
  };
  // Cluster centres step in uneven lengths; healthy gaps along the shore are deliberate.
  for(let x=W/2+8+r()*3;x<W-7;x+=1.8+r()*2.7){
    const habitat=marshProfile(x,map.seed),bank=marshBank(x,T);
    if(bank<.18||r()>.29+.65*habitat)continue;
    const count=2+((r()*(habitat>.6?4:3))|0),trunk=r()<.30+habitat*.46;
    for(let j=0;j<count;j++){
      const px=x+(j-(count-1)*.5)*(.6+r()*.45)+(r()-.5)*.36;
      if(px< W/2+5||px>W-8)continue;
      const z=T.shoreY(px)-(.35+r()*T.beachW(px)*.83);
      if(!clear(px,z)||seen.some(a=>Math.hypot(a[0]-px,a[1]-z)<.75))continue;
      seen.push([px,z]);
      if(trunk&&j===0)roots(px,z,.95+r()*.39);
      else rush(px,z);
    }
    if(habitat>.43&&r()<.80){
      const px=x+(r()-.5)*1.25,z=T.shoreY(px)+.15+r()*.48;
      if(clear(px,z,true))rush(px,z,true);
    }
  }
  // Separate fixed stream for mature willows and debris; growing the mess does not
  // move previously seeded clusters. Tamarisk-like silhouettes and mossy driftwood
  // pile up in irregular wet pockets, not in a fence along the sea.
  const wrack=rng(map.seed+25437),willows=[];
  for(let x=W/2+11+wrack()*5;x<W-12;x+=3.8+wrack()*4.6){
    const habitat=marshProfile(x,map.seed);
    if(marshBank(x,T)<.35||wrack()>.48+.43*habitat)continue;
    for(let n=0;n<5;n++){
      const px=x+(wrack()-.5)*3.2,z=T.shoreY(px)-(1.88+wrack()*1.52);
      if(!clear(px,z)||seen.some(a=>Math.hypot(a[0]-px,a[1]-z)<1.05)||willows.some(a=>Math.hypot(a[0]-px,a[1]-z)<3.05))continue;
      // Broad willow foliage stays over dry land; a boat never clips a hanging branch.
      if(T.sea(px-1.48,z+1.48)||T.sea(px+1.48,z+1.48)||T.mountain(px,z)>.18)continue;
      willow(px,z,1.10+wrack()*.35,wrack);willows.push([px,z]);break;
    }
  }
  // Broad reed and rotten-root colonies occupy actual mud pockets. Draw a few
  // irregular little tidal islands of vegetation, not a chain parallel to the shore.
  const colony=rng(map.seed+81409);
  for(let x=W/2+9+colony()*3;x<W-9;x+=2.1+colony()*4.1){
    const habitat=marshProfile(x,map.seed);
    if(marshBank(x,T)<.28||colony()>.48+.46*habitat)continue;
    const z=T.shoreY(x)-(.65+colony()*1.8),rad=.75+colony()*1.05;
    if(!clear(x,z))continue;
    const n=5+((colony()*6)|0);
    for(let k=0;k<n;k++){
      const angle=colony()*6.283,d=Math.sqrt(colony())*rad,px=x+Math.cos(angle)*d,pz=z+Math.sin(angle)*d*.75;
      if(!clear(px,pz)||seen.some(a=>Math.hypot(a[0]-px,a[1]-pz)<.32)||willows.some(a=>Math.hypot(a[0]-px,a[1]-pz)<.65))continue;
      const q=colony(),base=elevation(px,pz),size=.64+colony()*.85;
      p.at(px,base,pz,colony()*6.28,size);
      p.put('blob',0,.012,0,.84,.095,.63,'#4e4937');
      if(q<.36){
        // Buried cypress root knees, rotting wood and low tangled moss.
        const h=.29+colony()*.65;
        p.box(0,h*.37,0,.19,h*.74,.15,'#493c31',.20,0,.24)
          .put('cone',.04,h*.83,0,.105,h*.48,.13,'#68503c',0,0,.17)
          .box(-.12,.07,.12,.48,.12,.085,'#43372e',0,.68,.04);
        p.put('blob',-.13,.055,.08,.47,.17,.35,'#535538')
          .put('blob',.13,.14,-.03,.27,.18,.28,'#66643f');
      }else{
        // Broad, drooping sedge leaves: black centres with yellow-brown tips.
        const leaves=5+((colony()*3)|0);
        for(let j=0;j<leaves;j++){
          const ang=j*6.283/leaves+(colony()-.5)*.45,h=.35+colony()*.67;
          const dx=Math.cos(ang)*.19,dz=Math.sin(ang)*.19;
          p.box(dx,h*.26,dz,.075,h*.65,.10,'#3c4830',.20,-ang,.49)
            .box(dx*1.85,h*.48,dz*1.85,.072,h*.54,.105,j%3?'#777046':'#59613b',0,-ang,.98);
        }
        if(q>.78)p.put('blob',.06,.09,.16,.23,.08,.26,'#8a7950');
      }
    }
    // Tiny mats float in the flooded shallows without blocking boats or berths.
    if(colony()<.84){
      const px=x+(colony()-.5)*2.1,pz=T.shoreY(px)+.10+colony()*.55;
      if(clear(px,pz,true)){
        p.at(px,-.30,pz,colony()*6.28);
        for(let j=0;j<5;j++)p.put('flat',(colony()-.5)*.8,.006,(colony()-.5)*.52,.16+colony()*.25,.018,.10+colony()*.24,j%2?'#4e5536':'#6b663c',0,colony()*6.28);
      }
    }
  }
  // Tangled tidal debris caught on the wet sand and among roots. Only tiny floating
  // natural fragments occur in navigable shallow water; all branches sit at water level.
  for(let x=W/2+8+wrack()*3;x<W-9;x+=1.75+wrack()*2.6){
    const habitat=marshProfile(x,map.seed),wetness=marshBank(x,T);
    if(wetness<.32||wrack()>.35+.45*habitat)continue;
    const n=2+((wrack()*3)|0);
    for(let j=0;j<n;j++){
      const px=x+(wrack()-.5)*1.7,z=T.shoreY(px)-(.12+wrack()*2.25);
      if(!clear(px,z)||seen.some(a=>Math.hypot(a[0]-px,a[1]-z)<.30))continue;
      const base=elevation(px,z),yaw=wrack()*6.28;
      p.at(px,base,z,yaw);
      p.put('blob',0,.035,0,.54+wrack()*.36,.12,.41+wrack()*.18,wrack()>.46?'#3e5031':'#53583a');
      if(wrack()>.41){
        const len=.44+wrack()*.58;
        p.box(0,.10,0,len,.115,.11,'#544138',0,.16,.11)
          .box(-len*.20,.125,.04,.32,.055,.065,'#75624d',0,.76,-.12)
          .box(len*.16,.14,-.10,.23,.065,.085,'#3d3330',0,-.65,.18);
      }
      if(wrack()<.66){
        // Rotted leaf mats, tangled broad algae foliage and snapped stalks.
        p.put('blob',-.13,.08,.12,.24,.09,.20,'#59643d').put('blob',.17,.07,-.07,.24,.10,.22,'#3e5037');
        p.box(.08,.13,.12,.04,.25,.04,'#4c4832',.35,0,-.6);
      }
    }
    if(habitat>.40&&wrack()<.62){
      const px=x+(wrack()-.5)*1.26,z=T.shoreY(px)+.16+wrack()*.48;
      if(clear(px,z,true)){
        p.at(px,-.304,z,wrack()*6.28);
        p.box(0,.005,0,.41+wrack()*.23,.06,.105,'#5c493a',0,.15,.08)
          .box(.02,.024,0,.28,.028,.065,'#8e7960').box(.09,.017,-.12,.18,.04,.055,'#3f3530',0,.75);
        p.put('flat',-.13,.005,.07,.24,.012,.10,'#59643b',0,.24);
      }
    }
  }
  return [...seen,...willows];
}
