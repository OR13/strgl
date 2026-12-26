// Persistent, purely ambient shore life. No unit, combat, fish-stock or economy coupling.
// Four-neighbour routes use actual map cells; the separate stream chooses habitats and destinations.
import { goodHabitat,pollutionAt } from './habitat.js';
import { W,H,MID,OPEN,WATER,inside,idx,rng,riverX,shoreDist } from './map.js';

const K={
  snake:{count:5,range:9,land:.62,water:.93,rest:[2,7],hide:[6,13]},
  turtle:{count:4,range:12,land:.34,water:1.05,rest:[2,5],hide:[9,17]},
  frog:{range:8,land:.58,water:.52,rest:[1,3],hide:[1,4],grow:9},
  jelly:{range:12,land:0,water:.29,rest:[.5,2],hide:[1,2],grow:12},
  shorebird:{range:10,land:.7,water:.45,rest:[2,5],hide:[2,5]},

};
const N=[[0,1],[1,0],[0,-1],[-1,0]];
const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const point=i=>[i%W+.5,(i/W|0)+.5];

export class CoastalWildlife {
  constructor(sim,seed){
    this.sim=sim;this.rand=rng(seed*823+13751);this.list=[];this.reserved=sim.plotMask();this.ecoRand=rng(seed*719+12077);this.prey=[];this.shorebirds=[];this.replacements=[];this.lastMeal=null;this.age=0;this.nextPrey=3000;this.ledger={frog:{found:0,born:0,eaten:0},jelly:{found:0,born:0,eaten:0}};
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
          a.hungryAt=12+this.ecoRand()*12; this.list.push(a);break;
        }
      }
    }
    for(const a of this.list)for(let i=0;i<3;i++)this.newPrey(a,a.kind==='snake'?'frog':'jelly',true);
    // One shorebird family territory on each stretch of the Good coast, independent of garden birds.
    for(let i=0;i<5;i++){
      const x=10+(MID-23)*(i+.5)/5,y=sim.map.terrain.shoreY(x),a=this.ecoAnimal('shorebird',4000+i,x,y);
      const sites=this.ecoSites(a,false);
      if(sites.length){[a.x,a.y]=point(sites[0]);a.px=a.x;a.py=a.y;this.shorebirds.push(a);}
    }
  }
  wet(x,y){const T=this.sim.map.terrain;return T.sea(x,y)||shoreDist(x,y)<-.04;}
  pass(a,x,y){
    const m=this.sim.map,T=m.terrain;
    if(!inside(x,y)||x<2||x>W-3||y<H-23||y>=(a.kind==='jelly'?H:H-1))return false;
    const c=idx(x,y),px=x+.5,py=y+.5;
    if(m.bridge[c]||m.ruin[c]||m.island[c]||m.lane[c]<2.5||this.reserved[c]||this.sim.block[c]||(m.cells[c]!==OPEN&&m.cells[c]!==WATER))return false;
    if(Math.hypot(px-a.hx,py-a.hy)>K[a.kind].range||Math.abs(px-riverX(py))<3.6)return false;
    const sea=py-T.shoreY(px),river=shoreDist(px,py),wet=this.wet(px,py);
    if(['turtle','shorebird','jelly'].includes(a.kind)&&(!goodHabitat(px,py,m.seed)||(wet&&pollutionAt(T,px,py)>.15)))return false;
    if(a.kind==='jelly')return px<MID-5&&m.cells[c]===WATER&&T.sea(px,py)&&sea>1.15&&sea<10;
    if(a.kind==='shorebird')return px<MID-5&&(wet?T.sea(px,py)&&sea<1.2:sea>-T.beachW(px)+.1&&river>1.2);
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
  ecoAnimal(kind,id,x,y){
    return {id,kind,hx:x,hy:y,x,y,px:x,py:y,dir:this.ecoRand()*6.283,phase:this.ecoRand()*6.283,route:[],state:'rest',wait:this.ecoRand()*2,travel:0,moving:false,age:0,alt:0,palt:0};
  }
  ecoSites(a,edge){
    const sites=[];
    for(let y=Math.max(H-22,Math.floor(a.hy-5));y<H;y++)for(let x=Math.floor(a.hx)-7;x<=Math.ceil(a.hx)+7;x++){
      if(!this.pass(a,x,y))continue;const c=idx(x,y),[px,py]=point(c),wet=this.wet(px,py);
      if(a.kind==='frog'&&wet&&edge)continue;
      if(a.kind==='shorebird'&&wet)continue;
      // Founders disperse near the predator's home. Replacements are tiny hatchlings in the reeds,
      // or ocean-edge drifters, and grow in before becoming available as food.
      const score=edge?(a.kind==='jelly'?-py:Math.abs(this.sim.map.terrain.shoreY(px)-py-2)) : Math.hypot(px-a.hx,py-a.hy);
      sites.push({c,score});
    }
    return sites.sort((a,b)=>a.score-b.score||a.c-b.c).map(a=>a.c);
  }
  newPrey(home,kind,found){
    const a=this.ecoAnimal(kind,this.nextPrey++,home.hx,home.hy),sites=this.ecoSites(a,!found);
    if(!sites.length)return false;
    const c=sites[Math.floor(this.ecoRand()*Math.min(12,sites.length))];[a.x,a.y]=point(c);a.px=a.x;a.py=a.y;a.wet=this.wet(a.x,a.y);a.home=home.id;
    a.age=found?K[kind].grow:0;a.desire=kind==='jelly'||!a.wet;this.prey.push(a);this.ledger[kind][found?'found':'born']++;return true;
  }
  routeTo(a,goal){
    const {start,prev}=this.reach(a);if(!prev.has(goal))return null;
    const path=[];for(let c=goal;c!==start;c=prev.get(c))path.push(c);
    return path.reverse();
  }
  // A pursuit is actual travel toward one finite live animal in the predator's own range.
  hunt(a,dt){
    if(this.age<a.hungryAt)return false;
    const kind=a.kind==='snake'?'frog':'jelly';
    let prey=this.prey.find(p=>p.id===a.quarry);
    if(!prey&&this.age>=(a.seekAt||0)){
      a.seekAt=this.age+2;
      prey=this.prey.filter(p=>p.kind===kind&&p.age>=K[kind].grow&&Math.hypot(p.x-a.x,p.y-a.y)<7.5&&this.pass(a,p.x|0,p.y|0))
        .sort((p,q)=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(q.x-a.x,q.y-a.y)||p.id-q.id)[0];
      if(prey){a.quarry=prey.id;a.huntUntil=this.age+24;a.replanAt=0;a.wait=0;}
    }
    if(!prey||this.age>a.huntUntil){a.quarry=null;return false;}
    a.dir+=clamp(angle(Math.atan2(prey.x-a.x,prey.y-a.y),a.dir),-dt*6,dt*6);
    if(Math.hypot(a.x-prey.x,a.y-prey.y)<(kind==='frog'?.38:.48)){
      const i=this.prey.indexOf(prey);if(i<0)return false;
      this.lastMeal={kind,predator:a.id,prey:prey.id,x:a.x,y:a.y,tx:prey.x,ty:prey.y,at:this.age};this.prey.splice(i,1);this.ledger[kind].eaten++;this.replacements.push({kind,home:prey.home,at:this.age+42+this.ecoRand()*25});
      a.quarry=null;a.route=[];a.feed=2.4;a.mealKind=kind;a.wait=2.4;a.state='feed';a.hungryAt=this.age+18+this.ecoRand()*24;a.desire=!a.wet;return true;
    }
    if(this.age>=(a.replanAt||0)||!a.route.length){
      a.replanAt=this.age+.85;
      const path=this.routeTo(a,idx(prey.x|0,prey.y|0));
      if(!path){a.quarry=null;a.seekAt=this.age+3;return false;}a.route=path;
    }
    if(!a.route.length){
      const dx=prey.x-a.x,dy=prey.y-a.y,d=Math.hypot(dx,dy),v=Math.min(d,dt*(a.wet?K[a.kind].water:K[a.kind].land));
      const nx=a.x+dx/d*v,ny=a.y+dy/d*v;
      if(this.pass(a,nx|0,ny|0)){a.x=nx;a.y=ny;a.travel+=v;a.moving=true;this.record(a);}
      return true;
    }
    const moved=this.walkRoute(a,dt);if(moved)a.state=a.wet?'swim':'crawl';return moved;
  }
  walkRoute(a,dt){
    if(!a.route.length)return false;
    const c=a.route[0];if(!this.pass(a,c%W,c/W|0)){a.route=[];a.wait=.8;return false;}
    const [tx,ty]=point(c),dx=tx-a.x,dy=ty-a.y,d=Math.hypot(dx,dy);
    if(d<.015){a.x=tx;a.y=ty;a.route.shift();return true;}
    const k=K[a.kind],v=Math.min(d,dt*(this.wet(a.x,a.y)?k.water:k.land)),nx=a.x+dx/d*v,ny=a.y+dy/d*v;
    if(!this.pass(a,nx|0,ny|0)||(a.kind==='jelly'&&!this.wet(nx,ny))){a.route=[];a.wait=.5;return false;}
    a.x=nx;a.y=ny;a.travel+=v;a.moving=true;a.wet=this.wet(a.x,a.y);
    a.dir+=clamp(angle(Math.atan2(dx,dy),a.dir),-dt*5,dt*5);return true;
  }
  ecoStep(a,dt){
    a.px=a.x;a.py=a.y;a.palt=a.alt;a.age+=dt;a.moving=false;a.wet=this.wet(a.x,a.y);
    if(a.flight){
      const f=a.flight;f.t=Math.min(f.dur,f.t+dt);const q=f.t/f.dur;
      a.x=f.x+(f.tx-f.x)*q;a.y=f.y+(f.ty-f.y)*q;a.alt=Math.sin(Math.PI*q)*.85;a.moving=true;
      if(q>=1){a.flight=null;a.alt=0;a.state='forage';a.wait=2+this.ecoRand()*3;}
      return;
    }
    if(a.wait>0){a.wait-=dt;return;}
    if(a.route.length){if(this.walkRoute(a,dt))a.state=a.kind==='frog'?(a.wet?'swim':'hop'):a.kind==='jelly'?'drift':'wade';return;}
    const {start,q,prev}=this.reach(a);
    let candidates=q.filter(c=>c!==start&&Math.hypot(c%W+.5-a.x,(c/W|0)+.5-a.y)>1.1);
    if(a.kind==='frog'){
      const predator=this.list.find(p=>p.kind==='snake'&&Math.hypot(p.x-a.x,p.y-a.y)<2.1);
      if(predator){const far=candidates.filter(c=>Math.hypot(c%W+.5-predator.x,(c/W|0)+.5-predator.y)>2.3);if(far.length)candidates=far;}
      else{const next=candidates.filter(c=>this.wet(...point(c))!==a.wet);if(next.length)candidates=next;}
    }
    if(!candidates.length){a.wait=2;return;}
    if(a.kind==='shorebird'&&this.ecoRand()<.28){
      const targets=candidates.filter(c=>{const [x,y]=point(c);return !this.wet(x,y)&&Math.hypot(x-a.x,y-a.y)<5.5;});
      if(targets.length){const [tx,ty]=point(targets[Math.floor(this.ecoRand()*targets.length)]);a.dir=Math.atan2(tx-a.x,ty-a.y);a.flight={x:a.x,y:a.y,tx,ty,t:0,dur:Math.max(.8,Math.hypot(tx-a.x,ty-a.y)/2.1)};a.state='fly';return;}
    }
    // Slow, finite drift, short frog hops and bird wades rather than long trans-map excursions.
    candidates.sort((p,q)=>Math.hypot(p%W+.5-a.x,(p/W|0)+.5-a.y)-Math.hypot(q%W+.5-a.x,(q/W|0)+.5-a.y)||p-q);
    const goal=candidates[Math.floor(this.ecoRand()*Math.min(24,candidates.length))],path=[];
    for(let c=goal;c!==start;c=prev.get(c))path.push(c);
    a.route=path.reverse();a.state=a.kind==='shorebird'?'forage':a.kind==='frog'?'rest':'drift';a.wait=.6+this.ecoRand()*2.2;
  }
  // Trail samples are fixed-distance, not time. The same persistent snake spine follows the head through turns.
  record(a){
    if(a.kind!=='snake')return;
    const last=a.trail[0],d=Math.hypot(a.x-last.x,a.y-last.y);
    if(d>.055)a.trail.unshift({x:a.x,y:a.y});
    if(a.trail.length>42)a.trail.length=42;
  }
  step(dt){
    this.age+=dt;
    for(const a of this.prey)this.ecoStep(a,dt);
    for(const a of this.shorebirds)this.ecoStep(a,dt);
    for(const r of [...this.replacements])if(this.age>=r.at){
      const h=this.list.find(a=>a.id===r.home);
      if(h&&this.newPrey(h,r.kind,false))this.replacements.splice(this.replacements.indexOf(r),1);else r.at=this.age+8;
    }
    for(const a of this.list){
      a.px=a.x;a.py=a.y;a.moving=false;a.wet=this.wet(a.x,a.y);
      if(a.feed>0)a.feed=Math.max(0,a.feed-dt);
      if(this.hunt(a,dt))continue;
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
