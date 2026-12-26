// Persistent, purely ambient shore life. No unit, combat, fish-stock or economy coupling.
// Four-neighbour routes use actual map cells; the separate stream chooses habitats and destinations.
import { W,H,MID,OPEN,WATER,inside,idx,rng,riverX,shoreDist } from './map.js';

const K={
  snake:{count:5,range:9,land:.62,water:.93,rest:[2,7],hide:[6,13]},
  turtle:{count:4,range:12,land:.34,water:1.05,rest:[2,5],hide:[9,17]},
};
const N=[[0,1],[1,0],[0,-1],[-1,0]];
const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const point=i=>[i%W+.5,(i/W|0)+.5];

export class CoastalWildlife {
  constructor(sim,seed){
    this.sim=sim;this.rand=rng(seed*823+13751);this.list=[];this.reserved=sim.plotMask();
    for(const kind of ['snake','turtle']){
      const k=K[kind], left=kind==='snake'?MID+8:9,right=kind==='snake'?W-9:MID-12;
      for(let j=0;j<k.count;j++){
        const x=left+(right-left)*(j+.45+this.rand()*.1)/k.count,y=sim.map.terrain.shoreY(x);
        const a={id:(kind==='snake'?1000:2000)+j,kind,hx:x,hy:y,x,y,px:x,py:y,dir:this.rand()*6.283,phase:this.rand()*6.283,route:[],state:'rest',wait:1+this.rand()*3,travel:0,trail:[],moving:false};
        const candidates=[];
        for(let cy=Math.max(H-19,Math.floor(y-3));cy<Math.min(H-1,y+6);cy++)for(let cx=Math.floor(x)-5;cx<=Math.ceil(x)+5;cx++){
          if(!this.pass(a,cx,cy))continue;
          const [px,py]=point(idx(cx,cy)),wet=this.wet(px,py);
          if(wet!==(kind==='turtle'||j%2===0))continue;
          candidates.push({c:idx(cx,cy),d:Math.hypot(px-x,py-y)});
        }
        candidates.sort((a,b)=>a.d-b.d||a.c-b.c);
        if(!candidates.length)continue;
        // Select the first founding point with both water and dry reachable, so nothing is spawned into a closed rock pool.
        for(const item of candidates.slice(0,25)){
          [a.x,a.y]=point(item.c);
          const paths=this.reach(a);
          if(!paths.q.some(c=>this.wet(...point(c)))||!paths.q.some(c=>!this.wet(...point(c))))continue;
          a.px=a.x;a.py=a.y; a.wet=this.wet(a.x,a.y);a.desire=!a.wet;
          a.trail=[{x:a.x,y:a.y}];
          if(a.kind==='snake')for(let k=1;k<=32;k++){
            const theta=a.dir+k*.22,r=.19*(1-k/90);
            a.trail.push({x:a.x+Math.sin(theta)*r-Math.sin(a.dir)*.19,y:a.y+Math.cos(theta)*r-Math.cos(a.dir)*.19});
          }
          this.list.push(a);break;
        }
      }
    }
  }
  wet(x,y){const T=this.sim.map.terrain;return T.sea(x,y)||shoreDist(x,y)<-.04;}
  pass(a,x,y){
    const m=this.sim.map,T=m.terrain;
    if(!inside(x,y)||x<2||x>W-3||y<H-23||y>=H-1)return false;
    const c=idx(x,y),px=x+.5,py=y+.5;
    if(m.bridge[c]||m.ruin[c]||m.island[c]||m.lane[c]<2.5||this.reserved[c]||this.sim.block[c]||(m.cells[c]!==OPEN&&m.cells[c]!==WATER))return false;
    if(Math.hypot(px-a.hx,py-a.hy)>K[a.kind].range||Math.abs(px-riverX(py))<3.6)return false;
    const sea=py-T.shoreY(px),river=shoreDist(px,py),wet=this.wet(px,py);
    if(a.kind==='turtle'){
      if(px>=MID-5)return false;
      return wet?T.sea(px,py)&&sea<9:sea<0&&sea>-T.beachW(px)+.3&&river>1.2;
    }
    if(px<=MID+4)return false;
    // The marsh is the eastern coast and its river mouth. Swim in the shallows, not the deep ocean,
    // or slide into the same dry mud/reed fringe; never roam inland, across the river or onto the arena.
    return wet?(T.sea(px,py)?sea<3.5:river>-3.1):(sea<0&&sea>-T.beachW(px)+.15)||(river<2.0&&py>H-18);
  }
  reach(a){
    const start=idx(a.x|0,a.y|0),q=[start],prev=new Map([[start,start]]);
    for(let h=0;h<q.length;h++){
      const c=q[h],x=c%W,y=c/W|0;
      for(const [dx,dy]of N){const nx=x+dx,ny=y+dy,k=idx(nx,ny);if(!prev.has(k)&&this.pass(a,nx,ny)){prev.set(k,c);q.push(k);}}
    }
    return {start,q,prev};
  }
  choose(a){
    const {start,q,prev}=this.reach(a),want=a.desire,here=this.wet(a.x,a.y);
    let cand=q.filter(c=>c!==start&&this.wet(...point(c))===want&&Math.hypot(c%W+.5-a.x,(c/W|0)+.5-a.y)>1.4);
    // Snake seeks sheltered land just above the water; turtles use a slightly higher sunny patch to rest.
    if(!want){
      const fringe=c=>{const [x,y]=point(c),T=this.sim.map.terrain,d=T.shoreY(x)-y;return d>0.35&&d<(a.kind==='snake'?2.4:3.2);};
      const preferred=cand.filter(fringe);if(preferred.length)cand=preferred;
    }
    if(!cand.length){a.desire=!here;return false;}
    cand.sort((x,y)=>x-y);
    const goal=cand[Math.floor(this.rand()*cand.length)],path=[];
    for(let c=goal;c!==start;c=prev.get(c))path.push(c);
    a.route=path.reverse();a.state=here?'swim':'crawl';return !!a.route.length;
  }
  // Trail samples are fixed-distance, not time. The same persistent snake spine follows the head through turns.
  record(a){
    if(a.kind!=='snake')return;
    const last=a.trail[0],d=Math.hypot(a.x-last.x,a.y-last.y);
    if(d>.055)a.trail.unshift({x:a.x,y:a.y});
    if(a.trail.length>42)a.trail.length=42;
  }
  step(dt){
    for(const a of this.list){
      a.px=a.x;a.py=a.y;a.moving=false;a.wet=this.wet(a.x,a.y);
      if(a.wait>0){a.wait-=dt;continue;}
      if(!a.route.length){
        if(a.state==='swim'||a.state==='crawl'){
          a.state=a.wet?'rest':a.kind==='snake'?'hide':'bask';
          const span=a.wet?K[a.kind].rest:K[a.kind].hide;a.wait=span[0]+this.rand()*(span[1]-span[0]);
          // Swim/crawl alternates, with occasional short same-mode explorations.
          a.desire=this.rand()<.82?!a.wet:a.wet;continue;
        }
        if(!this.choose(a)){a.wait=2;continue;}
      }
      const c=a.route[0];
      if(!this.pass(a,c%W,c/W|0)){a.route=[];a.wait=.8;continue;}
      const [tx,ty]=point(c),dx=tx-a.x,dy=ty-a.y,d=Math.hypot(dx,dy);
      if(d<.015){a.x=tx;a.y=ty;a.route.shift();continue;}
      const s=K[a.kind],v=Math.min(d,dt*(a.wet?s.water:s.land));
      const nx=a.x+dx/d*v,ny=a.y+dy/d*v;
      // Never cross a blocked cell, even if somebody builds while the animal is en route.
      if(!this.pass(a,nx|0,ny|0)){a.route=[];a.wait=.5;continue;}
      a.x=nx;a.y=ny;a.travel+=v;a.moving=true;a.wet=this.wet(a.x,a.y);a.state=a.wet?'swim':'crawl';
      a.dir+=clamp(angle(Math.atan2(dx,dy),a.dir),-dt*5,dt*5);
      this.record(a);
    }
  }
  spine(a,n=15,spacing=.095){
    const result=[{x:a.x,y:a.y}];let from=result[0],left=spacing;
    for(const q of a.trail){
      let d=Math.hypot(q.x-from.x,q.y-from.y);
      while(d>=left&&result.length<n){
        const k=left/d;from={x:from.x+(q.x-from.x)*k,y:from.y+(q.y-from.y)*k};result.push(from);d=Math.hypot(q.x-from.x,q.y-from.y);left=spacing;
      }
      if(result.length>=n)break;left-=d;from=q;
    }
    // A newly founded animal is curled in place until it has made enough trail to extend its full spine.
    while(result.length<n)result.push(result[result.length-1]);
    return result;
  }
}
