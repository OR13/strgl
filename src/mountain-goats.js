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

// +z faces forward, four separately planted feet use real landscape heights.
// Dark curved horns, rearward ears, beard, short raised tail, pale shaggy shoulders.
export function drawMountainGoats(p, goats, alpha, ground) {
  if(!goats)return;
  for(const a of goats.list){
    const x=a.px+(a.x-a.px)*alpha,z=a.pz+(a.z-a.pz)*alpha,dir=a.dir;
    const cs=Math.cos(dir),sn=Math.sin(dir);
    const height=(lx,lz)=>ground(x+cs*lx+sn*lz,z-sn*lx+cs*lz);
    const body=a.coat<.22?'#a19a82':a.coat<.60?'#d4cfb5':'#e4dfcb',dark='#524d40';
    const feet=[];
    for(const lx of [-.13,.13])for(const lz of [-.23,.23]){
      const phase=a.gait+(lx*lz>0?Math.PI:0),swing=a.moving?Math.sin(phase)*.065:0;
      feet.push({lx,lz,fz:lz+swing,h:height(lx,lz+swing),
        lift:a.moving?Math.max(0,Math.cos(phase))*.055:0});
    }
    const high=Math.max(...feet.map(f=>f.h)),low=Math.min(...feet.map(f=>f.h));
    const base=(high+low)*.5, hip=high-base+.24;
    p.at(x,base,z,dir);
    for(const f of feet){
      const foot=f.h-base+f.lift+.04;
      const len=hip-foot; // adapt leg length to the slope without floating the hooves
      p.box(f.lx,(hip+foot)/2,f.fz,.075,Math.max(.06,len),.085,body)
       .box(f.lx,foot,f.fz,.086,.075,.115,dark);
    }
    p.put('blob',0,hip+.12,0,.36,.33,.63,body)
      .put('blob',0,hip+.21,.20,.39,.38,.30,body)
      .box(0,hip+.20,-.31,.095,.13,.105,body,-.4)
      .box(0,hip+.32,.26,.22,.31,.20,body,-.27)
      .put('blob',0,hip+.48,.37,.22,.22,.28,body)
      .box(0,hip+.45,.49,.15,.12,.14,'#8d8878')
      .box(0,hip+.33,.46,.075,.16,.073,'#b1ac95',-.2);
    for(const j of [-1,1]){
      p.box(j*.106,hip+.49,.36,.022,.046,.035,'#211e1a')
       .box(j*.16,hip+.50,.29,.16,.07,.10,body,0,j*.29)
       .box(j*.087,hip+.61,.32,.064,.20,.065,dark,-.27,0,-j*.18)
       .box(j*.108,hip+.70,.25,.055,.13,.06,dark,-.78,0,-j*.12)
       .box(j*.116,hip+.72,.18,.038,.09,.045,'#77705c',-1.18);
    }
  }
}
