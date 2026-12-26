// Ambient fauna only: no hunting targets, resources, units, or battle RNG.
// Use the same continuous ridge as the rendered terrain, not a guessed tile height.
import { W, H, ROCK, rng, idx, riverX, shoreDist } from './map.js';

const TAU = Math.PI * 2, SPEED = .65, MAX_GRADE = 1.9;
export const GOAT_COUNT_PER_BANK = 4;
export function goatHabitat(map, x, z) {
  const T = map.terrain;
  if (x < 1 || x > W - 1 || z < 1 || z > H - 1 ||
      T.beach(x, z) || shoreDist(x,z) < 2) return false;
  const i = idx(Math.floor(x), Math.floor(z)), h = T.mountain(x,z);
  return map.cells[i] === ROCK && !map.bridge[i] && map.lane[i] > 2.4 && h > .9 &&
    !T.flats.some(([fx,fz,r]) => Math.hypot(x-fx,z-fz) < r+2.7) &&
    // Require enough room for all four hooves, and leave sheer faces to the rock itself.
    [[.3,0],[-.3,0],[0,.3],[0,-.3]].every(([dx,dz]) =>
      map.cells[idx(Math.floor(x+dx),Math.floor(z+dz))] === ROCK &&
      Math.abs(T.mountain(x+dx,z+dz)-h) < .3*MAX_GRADE);
}
function walkable(map,x,z,nx,nz) {
  const d=Math.hypot(nx-x,nz-z), n=Math.max(1,Math.ceil(d/.15)), T=map.terrain;
  let h=T.mountain(x,z);
  for(let i=1;i<=n;i++){
    const a=x+(nx-x)*i/n,b=z+(nz-z)*i/n,nh=T.mountain(a,b);
    if(!goatHabitat(map,a,b)||Math.abs(nh-h)>MAX_GRADE*d/n+1e-6)return false;
    h=nh;
  }
  return true;
}
export class MountainGoats {
  constructor(map, seed) {
    this.map=map; this.rand=rng(seed*4319+6173); this.list=[];
    const r=this.rand, candidates=[[],[]];
    for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++){
      const cx=x+.5,cz=z+.5,h=map.terrain.mountain(cx,cz);
      if(h<=9&&goatHabitat(map,cx,cz))candidates[cx<riverX(cz)?0:1].push({x:cx,z:cz});
    }
    for(const bank of [0,1]){
      const sites=candidates[bank];
      for(let n=0;n<GOAT_COUNT_PER_BANK && sites.length;n++){
        const i=Math.floor(r()*sites.length),{x,z}=sites.splice(i,1)[0];
        // Spread the herd along the long ridge; all animals remain the same individuals.
        if(this.list.some(a=>Math.hypot(a.x-x,a.z-z)<6)){n--;continue;}
        this.list.push({id:bank*GOAT_COUNT_PER_BANK+n,x,z,px:x,pz:z,hx:x,hz:z,tx:x,tz:z,
          dir:r()*TAU,wait:.3+r()*2,moving:false,gait:r()*TAU,coat:r()});
      }
    }
  }
  step(dt) {
    if(!(dt>0))return;
    const r=this.rand;
    for(const a of this.list){
      a.px=a.x; a.pz=a.z;
      if(a.wait>0){a.wait-=dt;a.moving=false;continue;}
      let dist=Math.hypot(a.tx-a.x,a.tz-a.z);
      if(dist<.035){
        a.moving=false;
        for(let k=0;k<18;k++){
          const dir=r()*TAU,len=.5+r()*1.6,x=a.x+Math.sin(dir)*len,z=a.z+Math.cos(dir)*len;
          if(Math.hypot(x-a.hx,z-a.hz)>7||!walkable(this.map,a.x,a.z,x,z))continue;
          a.tx=x;a.tz=z;a.dir=dir;dist=len;break;
        }
        if(dist<.035){a.wait=.5+r()*1.5;continue;}
      }
      const step=Math.min(dist,SPEED*dt),x=a.x+(a.tx-a.x)*step/dist,z=a.z+(a.tz-a.z)*step/dist;
      if(!walkable(this.map,a.x,a.z,x,z)){a.tx=a.x;a.tz=a.z;a.wait=1;a.moving=false;continue;}
      a.x=x;a.z=z;a.gait+=step*15;a.moving=true;
      if(dist-step<.035)a.wait=.6+r()*2.4;
    }
  }
}

// A slow four-beat walk: three supporting feet during most of the cycle. Gait
// advances by 15 radians per cell in the simulation, so the stance portion
// travels backwards at the goat's ground speed on level ground; climbing
// shortens the stride along the slope.
const STRIDE=TAU/15, STANCE=.74;
export function goatFootMotion(gait, moving, phaseOffset) {
  if(!moving)return {stride:0,lift:0};
  const phase=((gait/TAU+phaseOffset)%1+1)%1;
  if(phase<STANCE)return {stride:STRIDE*(STANCE/2-phase),lift:0};
  const q=(phase-STANCE)/(1-STANCE),ease=q*q*(3-2*q);
  return {stride:STRIDE*STANCE*(ease-.5),lift:.075*Math.sin(Math.PI*q)};
}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// Pen boxes can be actual bones, not vertical telescoping sticks. Rotate the
// local Y axis onto the segment; the box ends coincide with its two joints.
function bone(p,a,b,w,d,color){
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=Math.hypot(dx,dy,dz);
  if(len<.001)return;
  p.box((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,len+.018,d,color,
    Math.atan2(dz,dy),0,-Math.asin(clamp(dx/len,-1,1)));
}
const across=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// The same local rotation used by Pen.bend (Euler YXZ, with yaw zero).
function orient([x,y,z],rx,rz){
  const sx=Math.sin(rx),cx=Math.cos(rx),sz=Math.sin(rz),cz=Math.cos(rz);
  const yy=x*sz+y*cz;
  return [x*cz-y*sz,yy*cx-z*sx,yy*sx+z*cx];
}
export function goatPose(a,alpha,ground){
  const x=a.px+(a.x-a.px)*alpha,z=a.pz+(a.z-a.pz)*alpha,dir=a.dir,cs=Math.cos(dir),sn=Math.sin(dir);
  const sample=(lx,lz)=>ground(x+cs*lx+sn*lz,z-sn*lx+cs*lz);
  const gait=a.gait-Math.hypot(a.x-a.px,a.z-a.pz)*15*(1-alpha);
  // Fit the torso to the local slope instead of raising a horizontal body
  // to its highest foot and leaving giant legs on the downhill side.
  const front=sample(0,.25),back=sample(0,-.25),left=sample(-.14,0),right=sample(.14,0);
  const rx=clamp(-Math.atan((front-back)/.5),-.99,.99);
  const rz=clamp(Math.atan((right-left)/.28)*Math.cos(rx),-.88,.88);
  const base=sample(0,0); let bodyY=(front+back+left+right)/4-base+.43;
  const anchor=(lx,ly,lz)=>{const q=orient([lx,ly,lz],rx,rz);q[1]+=bodyY;return q;};
  const legs=[];
  // Hind-left, front-left, hind-right, front-right: true lateral walk.
  for(const [lx,lz,phase] of [[-.125,-.235,0],[-.125,.23,.75],[.125,-.235,.5],[.125,.23,.25]]){
    const motion=goatFootMotion(gait,a.moving,phase);
    const hip=anchor(lx,-.035,lz);
    const fx=hip[0]*1.06,fz=hip[2]+motion.stride*Math.cos(rx);
    const hoofH=sample(fx,fz)-base;
    const pitch=clamp(-Math.atan((sample(fx,fz+.052)-sample(fx,fz-.052))/.104),-.85,.85);
    const roll=clamp(Math.atan((sample(fx+.037,fz)-sample(fx-.037,fz))/.074),-.85,.85);
    // Lift just enough for all four bottom corners to clear the sampled
    // ground plane, even on a convex or sharply changing rocky slope.
    let pad=0;
    for(const hx of [-.039,.039])for(const hz of [-.055,.055]){
      const q=orient([hx,0,hz],pitch,roll);
      pad=Math.max(pad,sample(fx+q[0],fz+q[2])-base-hoofH-q[1]);
    }
    const hoof=[fx,hoofH+pad+motion.lift+.004,fz],top=orient([0,.065,0],pitch,roll).map((v,i)=>v+hoof[i]);
    legs.push({hip,hoof,top,pitch,roll,frontLeg:lz>0,motion});
  }
  // Small vertical compliance follows the roughest contact rather than
  // letting an uphill knee invert through the body. The other three feet
  // stay on the same ground, and the entire torso moves together.
  const shift=Math.max(0,.16-Math.min(...legs.map(l=>l.hip[1]-l.top[1])));
  bodyY+=shift;
  for(const l of legs){
    const {hip,top,frontLeg}=l;hip[1]+=shift;
    // Forelimb: shoulder to rearward elbow, forward carpus, then cannon.
    // Hind limb: powerful forward stifle, rearward hock and forward pastern.
    const upper=across(hip,top,frontLeg?.27:.33),joint=across(hip,top,frontLeg?.58:.65);
    upper[2]+=frontLeg?-.045:.072;
    joint[2]+=frontLeg?.025:-.075;
    l.upper=upper;l.joint=joint;
  }
  return {x,z,dir,base,bodyY,rx,rz,legs};
}

// Shaggy mountain goat, distinctly caprine: thick shoulders, thin articulated
// cannons, cloven hooves, backward-curving tapered horns, ears and beard.
export function drawMountainGoats(p, goats, alpha, ground) {
  if(!goats)return;
  for(const a of goats.list){
    const q=goatPose(a,alpha,ground),body=a.coat<.22?'#9b927e':a.coat<.60?'#c0b9a4':'#d1c9b7',
      shag=a.coat<.22?'#827967':'#a49b86',lower='#746c5c',hoof='#38362f',horn='#504c40';
    p.at(q.x,q.base,q.z,q.dir);
    for(const l of q.legs){
      bone(p,l.hip,l.upper,l.frontLeg?.090:.126,l.frontLeg?.1:.14,body);
      bone(p,l.upper,l.joint,l.frontLeg?.066:.077,.078,shag);
      bone(p,l.joint,l.top,.047,.052,lower);
      p.put('blob',...l.joint,.065,.068,.066,lower);
      // Two little separated toes, sloped to the rock, no disconnected foot.
      p.bend(...l.hoof,l.pitch,0,l.roll);
      for(const toe of [-1,1])p.box(toe*.020,.027,.002,.035,.054,.105,hoof);
      p.flat();
    }
    p.bend(0,q.bodyY,0,q.rx,0,q.rz);
    p.put('blob',0,.073,-.10,.32,.28,.57,body)
      .put('blob',0,.075,.17,.365,.34,.31,body)
      .put('blob',0,.041,-.266,.31,.29,.26,shag)
      .put('blob',0,-.004,.02,.274,.21,.46,shag)
      .box(0,.157,-.365,.092,.14,.11,shag,-.52)
      // Neck and head sit in front of the shoulders rather than on top.
      .put('blob',0,.226,.255,.23,.32,.23,body,-.28)
      .put('blob',0,.348,.36,.176,.21,.25,body,-.12)
      .put('blob',0,.295,.48,.13,.105,.17,'#7b7466')
      .box(0,.247,.52,.092,.062,.07,lower)
      .put('blob',0,.177,.418,.070,.17,.070,shag,-.19);
    for(const j of [-1,1]){
      p.box(j*.088,.36,.413,.023,.035,.042,'#302b24')
       .box(j*.134,.386,.307,.147,.05,.075,shag,0,j*.3,-j*.12)
       .box(j*.058,.449,.33,.051,.14,.054,horn,-.22,0,-j*.12)
       .box(j*.070,.541,.294,.043,.105,.045,horn,-.69)
       .box(j*.074,.58,.246,.032,.078,.035,'#686151',-1.03)
       .box(j*.073,.59,.197,.021,.048,.027,'#817763',-1.32);
    }
    p.flat();
  }
}
