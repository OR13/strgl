// A stable's own two persistent animals. They are neither farm livestock nor
// army units, provide no resource/HP/loyalty bonus, and never use battle dice.
import { BUILDINGS,HEROES } from './data.js';
import { W,H,MID,OPEN,idx,inside,rng } from './map.js';

export const STABLE_STOCK=Object.freeze({count:2,bound:5.5,near:9,visit:1.45,meet:12,again:22,speed:[1.2,.95],flee:[1.75,1.45]});
const K=STABLE_STOCK,DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
const center=c=>[c%W+.5,(c/W|0)+.5];
export class StableStock {
  constructor(sim,seed){this.sim=sim;this.rand=rng(seed*79+87521);this.list=[];this.cache=[null,null];this.alarm=[false,false];this.visits=[null,null];this.nextVisit=[0,0];}
  active(a){const g=this.sim;return this.list.includes(a)&&a.state==='roam'&&!this.alarm[a.s]&&g.finished(a.s,'stable')?.id===a.home.id&&g.open(a.x|0,a.y|0);}
  raid(s,b){const g=this.sim;return g.social.emergency(s)||g.units.some(u=>u.s===1-s&&u.hp>0&&Math.hypot(u.x-g.cx(b),u.y-g.cy(b))<10);}
  // Choose a connected patch of actual open land beside the building. Never
  // use the civic street, a future building footprint, a farm pasture or the
  // real door/approach and stalls. Recompute only after real map changes.
  paddock(s,b){
    const g=this.sim,old=this.cache[s];if(old?.id===b.id&&old.version===g.version&&old.streetRev===g.streetRev)return old;
    const pm=g.plotMask(),pasture=new Set((g.layout.farmPastures||[]).flat(2)),doors=new Set(),region=g.region(),cx=g.cx(b),cy=g.cy(b);
    const markDoor=d=>{const x=d.x|0,y=d.y|0;for(let j=0;j<2;j++)for(let i=Number.isInteger(d.x)?-1:0;i<=0;i++)if(inside(x+i,y+j))doors.add(idx(x+i,y+j));};
    for(const side of [0,1])for(const [type,pts]of Object.entries(g.layout.plots[side]))for(const [x,y]of pts){const d=BUILDINGS[type];markDoor(g.door({type,x,y,w:d.w,h:d.h}));}
    for(const q of g.buildings)if(q.type==='home'&&q.hp>0)markDoor(g.door(q));
    for(const side of [0,1])for(const d of g.layout.gateStalls?.[side]||[]){doors.add(d.cell);doors.add(d.front);}
    const legal=new Set();
    for(let y=Math.floor(cy-K.bound);y<=cy+K.bound;y++)for(let x=Math.floor(cx-K.bound);x<=cx+K.bound;x++){
      const c=idx(x,y);if(!inside(x,y)||!g.open(x,y)||region[c]!==g.mainRegion||pm[c]||pasture.has(c)||doors.has(c)||g.street[c]||g.streetPlan[c]||g.streetParent[c]>=0||g.square[c]||g.map.lane[c]<1.75||g.map.cells[c]!==OPEN||Math.hypot(x+.5-cx,y+.5-cy)>K.bound)continue;
      legal.add(c);
    }
    const unseen=new Set(legal),groups=[];
    for(const c of legal){if(!unseen.delete(c))continue;const q=[c];for(let j=0;j<q.length;j++){const p=q[j],x=p%W,y=p/W|0;for(const [dx,dy]of DIRS){const n=idx(x+dx,y+dy);if(inside(x+dx,y+dy)&&unseen.delete(n))q.push(n);}}groups.push(q);}
    // Prefer a real roomy connected paddock, then its nearest rear/side cells
    // for each animal to huddle at when the town is threatened.
    groups.sort((a,z)=>z.length-a.length||a[0]-z[0]);const cells=groups[0]||[],dir=g.sides[s].court.dir;
    const near=c=>{const [x,y]=center(c),behind=y<cy&&Math.abs(x-cx)<b.w/2+1;return Math.hypot(x-cx,y-cy)+Math.max(0,(x-cx)*dir)*.4+(behind?3:0);};
    const shelter=[...cells].sort((a,z)=>near(a)-near(z)||a-z);
    return this.cache[s]={id:b.id,version:g.version,streetRev:g.streetRev,cells:new Set(cells),shelter};
  }
  crowded(a,x,y){const g=this.sim,closer=(o,r)=>{const dx=o.x-x,dy=o.y-y,d=dx*dx+dy*dy;if(o===a||d>=r*r)return false;const ox=o.x-a.x,oy=o.y-a.y;return d+.0004<ox*ox+oy*oy;};
    return this.list.some(o=>closer(o,.84))||g.animals.some(o=>closer(o,.62))||g.units.some(o=>o.hp>0&&closer(o,.38+(o.r||.3)));}
  spawn(s,b,pad){
    const g=this.sim,kind=s?'boar':'horse',spots=pad.shelter.filter(c=>{const [x,y]=center(c);return !g.units.some(u=>u.hp>0&&Math.hypot(u.x-x,u.y-y)<.8)&&!g.animals.some(a=>Math.hypot(a.x-x,a.y-y)<.8);});
    if(spots.length<K.count)return;
    for(let n=0;n<K.count;n++){const c=spots[n],[x,y]=center(c);this.list.push({id:10001+s*K.count+n,s,kind,n,home:b,hx:g.cx(b),hy:g.cy(b),x,y,px:x,py:y,dir:this.rand()*Math.PI*2,moving:0,peck:0,state:'roam',route:null,wait:1+this.rand()*2,target:null});}
  }
  // Cardinal cell routes make a large animal's body clear of wall corners.
  // Long rehoming walks only happen if its rebuilt stable uses a new lot.
  path(a,to,pad=null){
    const g=this.sim,start=idx(a.x|0,a.y|0);if(start===to)return [];
    const q=[start],prev=new Map([[start,-1]]),pm=g.plotMask();
    for(let j=0;j<q.length&&j<6000&&!prev.has(to);j++){const c=q[j],x=c%W,y=c/W|0;for(const [dx,dy]of DIRS){const nx=x+dx,ny=y+dy,n=idx(nx,ny);if(!inside(nx,ny)||prev.has(n)||!g.open(nx,ny))continue;
      if(pad?!pad.cells.has(n):pm[n]||g.map.cells[n]!==OPEN||(nx<MID)!==(a.s===0))continue;
      prev.set(n,c);q.push(n);
    }}
    if(!prev.has(to))return null;const route=[];for(let c=to;c!==start;c=prev.get(c))route.push(c);return route.reverse();
  }
  go(a,to,dt,pad=null,fast=false){
    const g=this.sim;if(to==null)return false;
    if(a.target!==to||!a.route){a.target=to;a.route=this.path(a,to,pad);}
    const [tx,ty]=center(to);
    if(!a.route)return false;
    const c=a.route[0]??to,[x,y]=center(c),d=Math.hypot(x-a.x,y-a.y);
    if(d<.02){if(a.route.length)a.route.shift();return !a.route.length&&Math.hypot(tx-a.x,ty-a.y)<.02;}
    if(!g.open(c%W,c/W|0)||(pad&&!pad.cells.has(c))){a.route=null;return false;}
    const v=Math.min(d,(fast?K.flee:K.speed)[a.s]*dt),nx=a.x+(x-a.x)/d*v,ny=a.y+(y-a.y)/d*v;
    if((g.open(a.x|0,a.y|0)&&!g.open(nx|0,ny|0))||this.crowded(a,nx,ny)){a.route=null;return false;}
    a.dir=Math.atan2(x-a.x,y-a.y);a.x=nx;a.y=ny;a.moving=1;
    if(v>=d-1e-9&&a.route.length)a.route.shift();
    return !a.route.length&&Math.hypot(tx-a.x,ty-a.y)<.02;
  }
  step(dt){
    const g=this.sim,t=g.time;
    for(const s of [0,1]){
      const stable=g.finished(s,'stable');let animals=this.list.filter(a=>a.s===s),home=stable||animals[0]?.home;
      if(!home)continue;
      const pad=this.paddock(s,home);this.alarm[s]=this.raid(s,home);
      if(!animals.length&&stable){this.spawn(s,stable,pad);animals=this.list.filter(a=>a.s===s);}
      const visit=this.visits[s];if(visit&&(!this.eligible(visit.u)||!this.active(visit.a)||this.alarm[s]||this.workerClaim(visit.a)))this.cancelVisit(s);
      for(const a of animals){
        a.px=a.x;a.py=a.y;a.moving=0;a.peck=0;
        if(stable&&a.home.id!==stable.id){a.home=stable;a.hx=g.cx(stable);a.hy=g.cy(stable);a.route=null;a.target=null;a.state='rehoming';}
        const here=idx(a.x|0,a.y|0),shelter=pad.shelter[a.n]??pad.shelter[0],local=pad.cells.has(here)?pad:null;
        if(!stable||this.alarm[s]){
          if(a.state!=='shelter'){a.target=null;a.route=null;a.state='shelter';}
          if(shelter!=null)this.go(a,shelter,dt,local,true);continue;
        }
        if(!pad.cells.has(here)){
          a.state='rehoming';if(shelter!=null&&this.go(a,shelter,dt,local,true)){a.state='roam';a.wait=1;a.route=null;a.target=null;}continue;
        }
        if(a.state!=='roam'){a.state='roam';a.target=null;a.route=null;a.wait=1;}
        if(a.careUntil>t){a.peck=1;continue;}
        if(a.wait>0){a.wait-=dt;a.peck=a.wait<1.3?1:0;continue;}
        if(a.target==null||!pad.cells.has(a.target)){
          const cells=[...pad.cells].filter(c=>c!==here&&!animals.some(o=>o!==a&&(idx(o.x|0,o.y|0)===c||o.target===c)));
          a.target=cells.length?cells[Math.floor(this.rand()*cells.length)]:null;a.route=null;
        }
        if(a.target==null||this.go(a,a.target,dt,pad)){a.target=null;a.route=null;a.wait=1+this.rand()*3;}
        else if(!a.moving){a.target=null;a.route=null;a.wait=.5+this.rand();}
      }
    }
  }
  workerClaim(a){return this.sim.units.some(u=>u.hp>0&&u.care?.target===a);}
  eligible(u){
    const g=this.sim,S=g.sides[u.s];return !!S&&u.hp>0&&u.state==='guard'&&!u.target&&!u.post&&!u.watch&&!u.social&&!u.errand&&!u.summon&&!HEROES[u.type]&&!['worker','bard','heavy'].includes(u.type)&&S.drill?.off&&!S.muster&&g.waveAt-g.time>6;
  }
  cancelVisit(s){
    const v=this.visits[s];if(!v)return;
    v.u.stableVisit=null;if(v.u.state==='guard'&&!v.u.target&&!v.u.post&&!v.u.watch)v.u.anchor=false;
    this.visits[s]=null;this.nextVisit[s]=this.sim.time+K.again;
  }
  // An ordinary soldier on leave visits a real animal on foot, just like an
  // errand. A recall, raid or worker caring for it takes priority; no weapons,
  // health, attack, armour, friendship or resources change here.
  visit(u,dt){
    const g=this.sim,t=g.time,s=u.s;let v=this.visits[s];
    if(!this.eligible(u)||this.alarm[s]){if(v?.u===u)this.cancelVisit(s);return false;}
    if(v&&v.u!==u)return false;
    if(!v){
      if(t<this.nextVisit[s])return false;
      const a=this.list.filter(a=>a.s===s&&this.active(a)&&!this.workerClaim(a)&&!(a.careUntil>t)&&Math.hypot(a.x-u.x,a.y-u.y)<K.near&&g.regionAt(a.x,a.y)===g.regionAt(u.x,u.y)).sort((a,b)=>Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y)||a.id-b.id)[0];
      if(!a)return false;
      v=this.visits[s]={u,a,until:t+K.meet,clock:0,phase:'walk'};u.stableVisit={kind:a.kind,phase:'walk'};
    }
    const a=v.a;if(t>v.until||!this.active(a)||this.workerClaim(a)||this.raid(s,a.home)){this.cancelVisit(s);return false;}
    if(Math.hypot(a.x-u.x,a.y-u.y)>.84){v.phase='walk';u.stableVisit.phase='walk';v.clock=0;u.anchor=false;g.approach(u,{x:a.x,y:a.y,r:0},dt,true);return true;}
    u.dir=Math.atan2(a.x-u.x,a.y-u.y);u.anchor=true;v.phase='tend';u.stableVisit.phase='tend';a.careUntil=t+.16;a.careBy=u.id;
    if(v.clock===0)g.emit('stableCare',{s,kind:a.kind,x:u.x,y:u.y,tx:a.x,ty:a.y});
    v.clock+=dt;if(v.clock>=K.visit)this.cancelVisit(s);
    return true;
  }
}
