// STRGL coastal fleet. All values are fictional game-balancing units.
// Independent ships, ledgers and navigation never enter land-unit arrays.
import { W, H, WATER } from './map.js';
import { BUILDINGS, MARKET, TRADES } from './data.js';

export const SHIPS = Object.freeze({
  fishing: { names:['Lugger','Eel skiff'], tech:'n2', cap:2, gold:40, wood:60, time:12, hp:160, speed:2.2, hold:8, net:5, fear:6, calm:10 },
  shipping: { names:['Cog','Cage barge'], tech:'n3', cap:2, gold:70, wood:90, time:16, hp:260, speed:1.9, cargo:40, fear:6 },
  galley: { names:['War galley','Ram galley'], tech:'n4', cap:2, gold:120, wood:130, stone:10, time:24, hp:520, speed:2.5, range:5.5, dmg:24, cd:2.6 },
});
export const NAVAL = Object.freeze({ enabled:true, fleetCap:6, offshore:10, riverLimit:H-16, spawnGrace:4, wreckTime:20, repairRate:4 });
export const BRIDGE_WATERS=Object.freeze({reach:14,leash:17,homeDefense:10,postGap:2.4,posts:4});
const RESOURCE = ['gold','wood','grain','gems','stone'];
const DIR = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
const distance = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const alive=a=>a.hp>0;
const center=(b)=>({x:b.x+(b.w||0)/2,y:b.y+(b.h||0)/2});

export class Naval {
  constructor(sim) {
    this.sim=sim; this.ships=[]; this.shots=[]; this.queue=[[],[]]; this.nextId=1;
    this.ledger=Array.from({length:2},()=>({fish:0,food:0,loaded:0,returned:0,tradeGold:0,lostCargo:0,lostFish:0}));
    this.width=W; this.height=H+NAVAL.offshore; this.nav=new Uint8Array(W*this.height);
    this.fields=new Map(); this.channelCells=new Set();this.initializing=true; this.berths=[[],[]]; this.shoals=[]; this.buoys=[]; this.guards=[null,null]; this.towerAt=new Map(); this.bridgeBattle=null;
    if(!NAVAL.enabled||!sim.layout?.harbor?.[0]||!sim.layout?.harbor?.[1])return;
    // Permit only water south of the ruined crossing; flood from the outer ocean.
    const {map}=sim; const wet=new Uint8Array(this.nav.length),deck=new Set();
    for(const h of sim.layout.harbor){
      for(const type of ['dock','shipyard']){
        for(const c of h.piers?.[type]||[])deck.add(c);
        for(const c of h.channels?.[type]||[])this.channelCells.add(c);
        const [x,y]=h[type]||[];if(x!=null)for(let dy=0;dy<2;dy++)for(let dx=0;dx<3;dx++)deck.add((y+dy)*W+x+dx);
      }
    }
    for(let y=NAVAL.riverLimit;y<this.height;y++) for(let x=0;x<W;x++){
      const i=y*W+x;
      if(y<H) wet[i]=map.cells[i]===WATER&&!map.bridge?.[i]&&!deck.has(i)&&!map.terrain?.rockSea?.(x+.5,y+.5)?1:0;
      else wet[i]=map.terrain?.sea?.(x+.5,y+.5)&&!map.terrain?.rockSea?.(x+.5,y+.5)?1:0;
    }
    const q=new Int32Array(wet.length);let head=0,tail=0;
    for(let x=0;x<W;x++){const i=(this.height-1)*W+x;if(wet[i]){q[tail++]=i;this.nav[i]=1;}}
    while(head<tail){const i=q[head++],x=i%W,y=(i/W)|0;for(let k=0;k<4;k++){
      const nx=x+DIR[k][0],ny=y+DIR[k][1];if(nx<0||nx>=W||ny<0||ny>=this.height)continue;
      const j=ny*W+nx;if(wet[j]&&!this.nav[j]){this.nav[j]=1;q[tail++]=j;}
    }}
    for(const s of [0,1]){
      const [x,y]=sim.layout.harbor[s].berth; const b=this.nearest(x+.5,y+.5);
      if(!b)continue;
      const sb=sim.layout.harbor[s].shipBerth;const second=sb?this.nearest(sb[0]+.5,sb[1]+.5):this.nearest(b.x+ (s?-1:1),b.y+1);
      this.berths[s]=[b]; if(second&&second.i!==b.i)this.berths[s].push(second);
      this.guards[s]=this.nearest(b.x+(s?-5:5),b.y+4);
      for(let k=0;k<2;k++){
        const n=this.nearest(b.x+(s?-1:1)*(8+9*k),Math.min(this.height-2,b.y+6+3*k));
        if(n)this.shoals.push({...n,s,fish:20,max:20,regen:0});
      }
      this.buoys[s]=this.nearest(b.x+(s?-22:22),this.height-3);
    }
    if(this.berths.every(b=>b.length)){
      const x=(this.berths[0][0].x+this.berths[1][0].x)/2,n=this.nearest(x,this.height-4);
      if(n){this.contested=n;this.shoals.push({...n,s:-1,fish:32,max:32,regen:0});}
    }
    this.initializing=false;
    // The ruined low crossing sits just above the ocean-connected navigation
    // limit. Only actual flood-connected water on the southern approach counts;
    // the ruined span and every land route are left untouched.
    const ruin=sim.layout.ruins?.[0];
    if(ruin){
      const center=this.nearest(ruin.x,ruin.y),posts=[[],[]],used=new Set();
      if(center&&distance(center,ruin)<BRIDGE_WATERS.reach){
        for(const s of [0,1])for(let k=0;k<BRIDGE_WATERS.posts;k++){
          const x=ruin.x+(s?1:-1)*1.9,y=Math.max(ruin.y+3,NAVAL.riverLimit+1.5)+k*BRIDGE_WATERS.postGap;
          const p=this.nearest(x,y,s);
          if(p&&!used.has(p.i)&&distance(p,ruin)<BRIDGE_WATERS.reach&&!sim.map.ruin?.[p.i]){posts[s].push(p);used.add(p.i);}
        }
        if(posts.every(p=>p.length))this.bridgeBattle={x:ruin.x,y:ruin.y,center,posts};
      }
    }
  }
  bridgeThreat(s){return !!this.bridgeBattle&&this.ships.some(a=>a.s!==s&&a.type==='galley'&&alive(a)&&distance(a,this.bridgeBattle)<BRIDGE_WATERS.reach);}
  cell(x,y){return x>=0&&y>=0&&x<W&&y<this.height?Math.floor(y)*W+Math.floor(x):-1;}
  pass(x,y,s=-1){
    const i=this.cell(x,y);if(i<0||!this.nav[i]||(!this.initializing&&this.channelCells.has(i)&&!this.sim.dredged?.[i]))return false;
    return s<0||!this.berths[1-s].some(b=>Math.hypot(x-b.x,y-b.y)<2.5);
  }
  nearest(x,y,s=-1){
    let best=null,d=Infinity;
    for(let r=0;r<=Math.max(W,this.height);r++){
      const cx=Math.floor(x),cy=Math.floor(y);
      for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
        if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
        const nx=cx+dx+.5,ny=cy+dy+.5;
        if(!this.pass(nx,ny,s))continue;
        const v=Math.hypot(nx-x,ny-y);if(v<d){best={x:nx,y:ny,i:this.cell(nx,ny)};d=v;}
      }
      if(best&&r>d+1)return best;
    }
    return best;
  }
  // Cached, side-specific distance field; no diagonal corner-cutting.
  field(n,s){
    const key=n.i+':'+s;if(this.fields.has(key))return this.fields.get(key);
    const f=new Uint16Array(this.nav.length);f.fill(65535);
    const q=new Int32Array(f.length);let h=0,t=0;f[n.i]=0;q[t++]=n.i;
    while(h<t){const i=q[h++],x=i%W,y=(i/W)|0;for(const [dx,dy]of DIR){
      const xx=x+dx,yy=y+dy,j=this.cell(xx,yy);
      if(j<0||f[j]!==65535||!this.pass(xx+.5,yy+.5,s))continue;
      if(dx&&dy&&(!this.pass(x+dx+.5,y+.5,s)||!this.pass(x+.5,y+dy+.5,s)))continue;
      f[j]=f[i]+1;q[t++]=j;
    }}
    // Static fields dominate; bound the cache if a moving opponent detours.
    if(this.fields.size>=16)this.fields.delete(this.fields.keys().next().value);
    this.fields.set(key,f);return f;
  }
  clear(a,b,s){
    const dx=b.x-a.x,dy=b.y-a.y,d=distance(a,b),n=Math.max(1,Math.ceil(d*4));
    // A sampled long ray can skip a tiny sliver of beach at a cell corner:
    // it then claims a direct path that its very next sailing step rejects.
    // Walk the exact grid boundaries as the field does; no cut corners, and
    // still sample real positions for the continuous rival-berth clearance.
    let x=Math.floor(a.x),y=Math.floor(a.y);
    const sx=Math.sign(dx),sy=Math.sign(dy),txd=dx?Math.abs(1/dx):Infinity,tyd=dy?Math.abs(1/dy):Infinity;
    let tx=dx?((sx>0?x+1:x)-a.x)/dx:Infinity,ty=dy?((sy>0?y+1:y)-a.y)/dy:Infinity;
    for(;Math.min(tx,ty)<1-1e-10;){
      if(Math.abs(tx-ty)<1e-10){
        if(!this.pass(x+sx+.5,y+.5,s)||!this.pass(x+.5,y+sy+.5,s))return false;
        x+=sx;y+=sy;tx+=txd;ty+=tyd;
      }else if(tx<ty){x+=sx;tx+=txd;}else{y+=sy;ty+=tyd;}
      if(!this.pass(x+.5,y+.5,s))return false;
    }
    for(let k=1;k<=n;k++){const t=k/n;if(!this.pass(a.x+dx*t,a.y+dy*t,s))return false;}
    return true;
  }
  sail(a,b,dt){
    if(!b){a.moving=0;return false;}
    const d=distance(a,b);if(d<.32){a.moving=0;return true;}
    let goal=b;
    if(!this.clear(a,b,a.s)){
      const n=b.i!=null?b:this.nearest(b.x,b.y,a.s);if(!n)return false;
      const f=this.field(n,a.s),i=this.cell(a.x,a.y),x=i%W,y=(i/W)|0;
      let best=f[i];goal=null;
      for(const [dx,dy]of DIR){const xx=x+dx+.5,yy=y+dy+.5,j=this.cell(xx,yy);
        if(j>=0&&f[j]<best&&this.clear(a,{x:xx,y:yy},a.s)){best=f[j];goal={x:xx,y:yy};}
      }
      if(!goal){
        // An off-centre hull can reach its cell centre, then take the
        // cardinal/diagonal step already proven by the water field.
        const c={x:x+.5,y:y+.5};
        if(f[i]===65535||distance(a,c)<.025||!this.clear(a,c,a.s)){a.moving=0;return false;}
        goal=c;
      }
    }
    const dx=goal.x-a.x,dy=goal.y-a.y,len=Math.hypot(dx,dy)||1,k=Math.min(len,SHIPS[a.type].speed*dt*(1+.05*Math.min(5,this.sim.upLevel?.(a.s,'navy')||0)));
    const p={x:a.x+dx*k/len,y:a.y+dy*k/len};
    if(this.clear(a,p,a.s)){a.x=p.x;a.y=p.y;a.dir=Math.atan2(dy,dx);a.look=a.dir;a.moving=1;}
    else a.moving=0;
    return distance(a,b)<.32;
  }
  yard(s){const b=this.sim.standing?.(s,'shipyard');return b?.done&&b.hp>0?b:null;}
  dock(s){const b=this.sim.standing?.(s,'dock');return b?.done&&b.hp>0?b:null;}
  academy(s){const b=this.sim.standing?.(s,'admiralty')||this.sim.standing?.(s,'navy');return b?.done&&b.hp>0?b:null;}
  cap(s,type){return type==='galley'?Math.min(4,2+(this.sim.upLevel?.(s,'shipyard')||0)):SHIPS[type]?.cap||0;}
  status(s,type){
    const d=SHIPS[type],q=this.queue[s]||[],count=this.ships.filter(a=>a.s===s&&a.type===type&&alive(a)).length,queued=q.filter(a=>a.type===type).length;
    const total=this.ships.filter(a=>a.s===s&&alive(a)).length+q.length, cap=this.cap(s,type),cost={};
    if(d)for(const k of RESOURCE)if(d[k])cost[k]=d[k];
    const available=!!(d&&this.berths[s]?.length&&this.yard(s)&&(type==='fishing'?this.dock(s):this.academy(s))&&this.sim.sides[s]?.tech?.has(d.tech)&&count+queued<cap&&total<NAVAL.fleetCap&&Object.entries(cost).every(([k,v])=>this.sim.sides[s][k]>=v));
    return {count,queued,cap,total,available,cost};
  }
  canOrder(s,type){return this.status(s,type).available;}
  order(s,type){
    const st=this.status(s,type);if(!st.available)return false;
    for(const [k,v]of Object.entries(st.cost))this.sim.sides[s][k]-=v;
    this.queue[s].push({type,left:SHIPS[type].time,time:SHIPS[type].time,cost:st.cost});return true;
  }
  launch(s,type,b){
    const d=SHIPS[type],max=d.hp*(1+.1*(this.sim.upLevel?.(s,'shipyard')||0));
    const a={id:this.nextId++,s,type,x:b.x,y:b.y,px:b.x,py:b.y,hp:max,max,dir:s?Math.PI:0,look:0,moving:0,state:'home',fish:0,cargo:0,hold:0,cd:0,grace:this.sim.time+NAVAL.spawnGrace,wreck:0,think:0};
    this.ships.push(a);this.event('launch',a);return a;
  }
  event(type,a,more={}){this.sim.emit(type,{s:a.s,x:a.x,y:a.y,ship:a.type,id:a.id,...more});}
  threat(a,r){return this.ships.find(b=>b.s!==a.s&&b.type==='galley'&&alive(b)&&distance(a,b)<r);}
  home(a){if(this.sim.layout.harbor[a.s].shipBerth)return this.berths[a.s][a.type==='fishing'?0:1]||this.berths[a.s][0];return this.berths[a.s].reduce((b,n)=>!b||distance(a,n)<distance(a,b)?n:b,null);}
  deliver(a){
    const S=this.sim.sides[a.s],L=this.ledger[a.s]; if(!this.yard(a.s)||(a.type==='fishing'&&!this.dock(a.s)))return;
    if(a.fish){const rate=this.sim.finished?.(a.s,'fishery')?5:4,food=a.fish*rate;S.grain+=food;L.fish+=a.fish;L.food+=food;a.fish=0;}
    if(a.cargo&&a.traded){const gold=Math.floor(a.cargo*(TRADES.gold.get.gold/TRADES.gold.give.wood)*(a.contested?1.75:1.25));S.gold+=gold;L.returned+=a.cargo;L.tradeGold+=gold;a.cargo=0;a.traded=false;}
    this.event('dock',a);
  }
  work(a,dt){
    const d=SHIPS[a.type], S=this.sim.sides[a.s],home=this.home(a);
    if(!home)return;
    if(!this.yard(a.s)||(a.type==='fishing'&&!this.dock(a.s))){a.state='anchor';this.sail(a,this.guards[a.s],dt);return;}
    // A fishing boat headed for a compromised shoal turns back before reaching
    // the cannon exchange; quieter home shoals remain available on its next trip.
    if(this.threat(a,d.fear||6)||(a.type==='fishing'&&a.state==='fish'&&a.goal&&this.threat({...a.goal,s:a.s},d.fear))){a.state='return';a.calm=this.sim.time+10;}
    if(a.state==='anchor')a.state='return';
    if(a.state==='return'){
      if(this.sail(a,home,dt)){this.deliver(a);a.state='home';}return;
    }
    if(a.state==='home'){
      if(a.calm>this.sim.time)return;
      if(a.type==='fishing'){
        const nodes=this.shoals.filter(n=>(n.s===a.s||n.s===-1)&&n.fish>0&&!this.threat(n.s===-1?{...n,s:a.s}:n,6));
        if(!nodes.length)return;
        a.goal=nodes.sort((x,y)=>distance(a,x)-distance(a,y)||x.i-y.i)[0];a.state='fish';
      }else{
        if(!this.sim.finished?.(a.s,'market'))return;
        if(!a.cargo){
          const keys=['wood','stone'].sort((x,y)=>(S[y]-(MARKET.keep[y]||0))-(S[x]-(MARKET.keep[x]||0)));
          const k=keys[0],amount=Math.min(d.cargo,Math.floor(S[k]-(MARKET.keep[k]||0)));
          if(amount<8)return;S[k]-=amount;a.cargo=amount;a.cargoType=k;this.ledger[a.s].loaded+=amount;
        }
        a.contested=!!this.contested&&!this.threat({...this.contested,s:a.s},8);a.goal=a.contested?this.contested:this.buoys[a.s];a.state='trade';
      }
    }
    if(a.state==='fish'&&this.sail(a,a.goal,dt)){
      a.hold+=dt;if(a.hold>=d.net&&a.goal.fish>0){a.hold-=d.net;a.goal.fish--;a.fish++;this.event('catch',a);}
      if(a.fish>=d.hold+Math.min(5,this.sim.upLevel?.(a.s,'dock')||0)||a.goal.fish<=0)a.state='return';
    }
    if(a.state==='trade'&&this.sail(a,a.goal,dt)){a.traded=true;a.state='return';}
  }
  shoot(a,target,damage=SHIPS.galley.dmg){
    const p=center(target),from=center(a);
    this.shots.push({s:a.s,from:a,target,tx:p.x,ty:p.y,x:from.x,y:from.y,left:distance(from,p)/9,damage});
    this.event('broadside',a,{tx:p.x,ty:p.y});
  }
  fight(a,dt){
    const d=SHIPS.galley,home=this.home(a);if(!home)return;
    if(a.hp<a.max*.35)a.retire=true;
    if(a.retire){
      a.state='repair';
      if(this.sail(a,home,dt)&&this.yard(a.s)){if(a.hp>=a.max*.8)a.retire=false;}
      return;
    }
    if(this.bridgeBattle)return this.fightBridge(a,home,dt);
    let target=null,best=Infinity;
    for(const b of this.ships){
      if(b.s===a.s||!alive(b))continue;
      const dist=distance(a,b),score=dist+(b.type==='galley'?0:4);
      if(dist<14&&score<best){target=b;best=score;}
    }
    if(!target){
      const own=this.ships.filter(b=>b.s===a.s&&alive(b)&&b.type==='galley').length,foe=this.ships.filter(b=>b.s!==a.s&&alive(b)&&b.type==='galley').length;
      if(own>foe&&this.contested){const yard=this.yard(1-a.s);if(yard&&distance(a,center(yard))<8)target=yard;}
      if(!target){
        const escort=this.ships.find(b=>b.s===a.s&&b.type==='shipping'&&alive(b)&&b.state==='trade');
        a.state=escort?'escort':own>foe?'raid':'guard';this.sail(a,escort||((own>foe&&this.contested)||this.guards[a.s]),dt);return;
      }
    }
    const p=center(target),dist=distance(a,p);a.state='fight';
    if(dist>d.range){this.sail(a,p,dt);return;}
    a.moving=0;if(a.cd<=0){a.cd=d.cd;this.shoot(a,target,target.w?d.dmg*.5:d.dmg);}
  }
  fightBridge(a,home,dt){
    const B=this.bridgeBattle,K=BRIDGE_WATERS,d=SHIPS.galley;
    const line=this.ships.filter(b=>b.s===a.s&&b.type==='galley'&&alive(b)&&!b.retire).sort((x,y)=>x.id-y.id);
    const posts=B.posts[a.s],slot=Math.max(0,line.indexOf(a)),post=posts[slot%posts.length];
    let target=null,best=Infinity;
    for(const b of this.ships){
      if(b.s===a.s||!alive(b))continue;
      const gap=distance(a,b),war=b.type==='galley';
      // Give enemy combat ships the priority near the crossing. A withdrawing
      // enemy is not pursued all the way across the ocean: the surviving fleet
      // stays to control the bridge. A nearby raid on its own harbour still counts.
      const atBridge=distance(b,B)<K.reach&&distance(a,B)<K.leash;
      const defending=war&&distance(a,home)<K.homeDefense&&distance(b,home)<K.homeDefense;
      if(gap>=14||(!atBridge&&!defending))continue;
      const score=gap+(war?0:9)+(b.retire?2:0);
      if(score<best){target=b;best=score;}
    }
    if(target){
      const gap=distance(a,target);
      a.state='fight';
      if(gap<=d.range&&this.clear(a,target,-1)){
        // Turn the hull's side cannons toward the opposing ship, choosing
        // the nearer of the two broadside headings. The view eases the turn.
        const bearing=Math.atan2(target.y-a.y,target.x-a.x),port=bearing+Math.PI/2,starboard=bearing-Math.PI/2;
        const turn=h=>Math.abs(Math.atan2(Math.sin(h-a.dir),Math.cos(h-a.dir)));
        a.dir=turn(port)<=turn(starboard)?port:starboard;a.moving=0;
        if(a.cd<=0){a.cd=d.cd;this.shoot(a,target,d.dmg);}
        return;
      }
      this.sail(a,target,dt);
      if(a.moving)return;
      // A target behind an impassable bank is not a reason to stand stuck
      // forever; the ship can fall back on a reachable actual holding post.
    }
    a.state='guard';
    if(this.sail(a,post,dt)){
      a.dir=Math.atan2(B.y-a.y,B.x-a.x);
      a.state='hold';a.moving=0;
    }
  }
  damage(a,amt,s){
    if(!alive(a)||this.sim.time<a.grace)return;
    if(this.berths[a.s].some(n=>distance(a,n)<4))amt*=.5;
    a.hp=Math.max(0,a.hp-amt);this.event('shipHit',a,{from:s});
    if(!a.hp){a.wreck=NAVAL.wreckTime;const L=this.ledger[a.s];L.lostCargo+=a.cargo;L.lostFish+=a.fish;a.cargo=a.fish=0;this.event('shipSink',a);}
  }
  shoreTarget(tower,range=Math.max(7,BUILDINGS.tower.range)){
    const p=center(tower);let best=null,d=range;
    for(const a of this.ships){if(a.s===tower.s||!alive(a))continue;const m=distance(a,p);if(m<d){best=a;d=m;}}
    return best;
  }
  shoreAttack(tower,target,damage=(this.sim.guardDmg?.(tower)||BUILDINGS.tower.dmg)*.7){this.shoot(tower,target,damage);}
  step(dt){
    if(!this.berths[0].length||!this.berths[1].length||!NAVAL.enabled)return;
    for(const n of this.shoals){n.regen+=dt;while(n.regen>=6){n.regen-=6;n.fish=Math.min(n.max,n.fish+1);}}
    for(const s of [0,1]){
      const q=this.queue[s];if(q.length&&this.yard(s)){
        q[0].left-=dt*(1+.1*Math.min(5,this.sim.upLevel?.(s,'shipyard')||0));
        if(q[0].left<=0){const wanted=this.berths[s][q[0].type==='fishing'?0:1],b=[wanted,...this.berths[s]].find(n=>n&&this.pass(n.x,n.y,s)&&!this.ships.some(a=>alive(a)&&distance(a,n)<.9));if(b)this.launch(s,q.shift().type,b);}
      }
    }
    for(const a of this.ships){
      if(!alive(a)){a.wreck-=dt;continue;}
      a.px=a.x;a.py=a.y;a.cd-=dt;
      if(a.type==='galley')this.fight(a,dt);else this.work(a,dt);
      const home=this.home(a);if(this.yard(a.s)&&home&&distance(a,home)<1.5&&a.hp<a.max){
        const S=this.sim.sides[a.s],heal=Math.min(a.max-a.hp,NAVAL.repairRate*dt*(1+.1*Math.min(5,this.sim.upLevel?.(a.s,'shipyard')||0)),S.wood*10);
        S.wood-=heal/10;a.hp+=heal;
      }
    }
    // Existing land towers engage nearby hostile hulls without altering land targeting.
    for(const t of this.sim.buildings||[]){
      if(t.type!=='tower'||!t.done||t.hp<=0||center(t).y<NAVAL.riverLimit-4)continue;
      if((this.towerAt.get(t.id)||0)>this.sim.time)continue;
      const a=this.shoreTarget(t);if(a){this.towerAt.set(t.id,this.sim.time+1.7);this.shoreAttack(t,a);}
    }
    for(let i=this.shots.length-1;i>=0;i--){
      const p=this.shots[i];if((p.left-=dt)>0)continue;
      const a=p.target,q=center(a);if(a.hp>0&&Math.hypot(q.x-p.tx,q.y-p.ty)<.8){if(a.w)this.sim.hurt?.(a,p.damage,p.s);else this.damage(a,p.damage,p.s);}
      else this.sim.emit('splash',{s:p.s,x:p.tx,y:p.ty});this.shots.splice(i,1);
    }
    for(let i=this.ships.length-1;i>=0;i--)if(!alive(this.ships[i])&&this.ships[i].wreck<=0)this.ships.splice(i,1);
  }
  hash(){return JSON.stringify([this.queue,this.ships.map(a=>[a.id,a.s,a.type,a.x,a.y,a.hp,a.state,a.fish,a.cargo,a.wreck]),this.shoals.map(n=>n.fish),this.ledger]);}
}
