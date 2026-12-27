// Wildlife: deer (Good's bank), giant beetles (Evil's bank) and rabbits (both) that live in the woods, birds in the trees and fish in the river. Headless, like the
// rest of the simulation. Everything here rolls its own dice (this.rand), reads the map through cell queries and
// never touches a soldier, so the woods can be switched off (new Sim({ wildlife: false })) without changing a battle.
import { goodHabitat, pollutionAt } from './habitat.js';
import { CoastalWildlife } from './coastal-wildlife.js';
import { MountainGoats } from './mountain-goats.js';
import { W, H, REAR, WATER, TREE, ROCK, idx, inside, rng, riverX, bankHalf, isleHalf, ISLE, standEdge } from './map.js';

// cap: most animals one bank's woods will carry; trees: forest cells needed per animal; scare: how near anyone may come.
export const WILD = {
  // big: large game a hunter walks further for. males: born male or female (a herd needs a female to breed).
  deer: { cap: 8, trees: 70, walk: 0.8, run: 3.6, scare: 3.6, roam: 4.5, edge: 2, breed: 55, grow: 50, meat: 24, hp: 2, herds: [3, 2], big: true, males: true },
  // The giant beetle stands in for the deer on Evil's bank: the same woods, numbers, meat and two arrows, so a hunt
  // there feeds a town exactly as one on Good's bank does. Only the animal, and how it is drawn, differs.
  beetle: { cap: 8, trees: 70, walk: 0.8, run: 3.6, scare: 3.6, roam: 4.5, edge: 2, breed: 55, grow: 50, meat: 24, hp: 2, herds: [3, 2], big: true, males: true },
  rabbit: { cap: 11, trees: 45, walk: 1.1, run: 3.2, scare: 2.6, roam: 3.2, edge: 2, breed: 30, grow: 30, meat: 8, hp: 1, herds: [3, 2, 2] },
  birds: 6, fish: 24, migrate: 75, perch: 2, ripples: 24,
  // fishBack: seconds after a fish is landed before another swims in from the river's end (top and bottom by turns),
  // never more than `fish` in the river. hookPull: how fast a hooked fish is drawn toward the line, in cells a second.
  fishBack: 40, hookPull: 1.4,
};
// larder: food a town wants in store before it stops hunting, plus perHead for each mouth. first: workers a town needs
// before it spares one for the hunt; a second goes only from `second` workers with the store below `hungry`. carry: meat one back holds. bow: reach of a shot; close: of one into cover.
// The species each bank's woods hold, in the order their founding stock is seeded (bank 0 is Good's, 1 is Evil's).
export const KINDS = [['deer', 'rabbit'], ['beetle', 'rabbit']];
export const HUNT = { larder: 30, perHead: 6, first: 8, second: 10, hungry: 15, carry: 12, bow: 4.2, close: 2.3, hit: 0.55, aim: 0.5, reload: 1.8, arrow: 11, butcher: 2.5, patience: 70, wait: 8, rest: 12, spoil: 150 };
// wood: to set one up. cap: raw meat it holds. rate: food cooked per second. fuel: wood burnt per second of cooking.
export const ISLAND_ROUNDS=2,ISLAND_POP=5;
export const SPIT = { wood: 8, cap: 24, rate: 0.6, islandRate: 1.2, fuel: 0.04, max: 2 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = k => k * k * (3 - 2 * k);
export const bankOf = (x, y) => x < riverX(y) ? 0 : 1;

export class Wildlife {
  constructor(sim, seed) {
    this.sim = sim; this.rand = rng(seed * 131 + 4243);
    this.prey = []; this.birds = []; this.fish = []; this.ripples = []; this.arrows = []; this.carcasses = []; this.spits = [];
    this.nextId = 1; this.tick = 0; this.version = -1; this.hunting = true;
    this.fishDue = []; this.angled = [0, 1].map(() => ({ caught: 0 })); // fishDue: when each landed fish is replaced, oldest first
    this.ledger = [0, 1].map(() => ({ killed: 0, butchered: 0, delivered: 0, cooked: 0, lost: 0, wood: 0 })); // where every scrap of meat went, per town
    this.cover = new Uint8Array(W * H); this.depth = new Uint8Array(W * H); this.meadow = new Uint8Array(W * H); this.trees = [[], []]; this.sites = [[], []];
    this.survey(); this.populate();
    this.mountainGoats = new MountainGoats(sim.map, seed); this.coastal = new CoastalWildlife(sim,seed);
    this.islandRand = rng(seed * 197 + 9731); this.feasts = [null, null]; this.feastRetry = [0,0]; this.islandBirth = [0, 0];
    this.islandLedger = [0, 1].map(() => ({ killed: 0, butchered: 0, delivered: 0, cooked: 0, eaten: 0, lost: 0, wood: 0 }));
    this.islandHearths=[0,1].map(s=>({id:-1-s,s,...sim.feastCenter(s),raw:0,ready:0,heat:0,turn:0,island:true}));
    this.populateIsland();
    this.extraRand=rng(seed*359+22481);this.populateExtra();
    this.birthAt = KINDS.map(ks => Object.fromEntries(ks.map(k => [k, WILD[k].breed]))); this.loneAt = KINDS.map(ks => Object.fromEntries(ks.map(k => [k, null])));
  }

  // ---------- habitat ----------
  // cover: steps to the nearest tree (0 on one). depth: steps from a tree cell to the nearest gap in the canopy.
  // meadow: open ground with open ground round it, a verge or a real clearing rather than a gap between trunks.
  // Rebuilt whenever lumber is felled or something is built, so the woods the animals know are the woods on the map.
  survey() {
    const sim = this.sim, c = sim.map.cells, far = (seedIf, out) => {
      const q = []; out.fill(9);
      for (let i = 0; i < W * H; i++) if (seedIf(i)) { out[i] = 0; q.push(i); }
      for (let h = 0; h < q.length; h++) {
        const i = q[h], x = i % W, y = (i / W) | 0, d = out[i] + 1; if (d > 8) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (inside(nx, ny) && out[idx(nx, ny)] > d) { out[idx(nx, ny)] = d; q.push(idx(nx, ny)); } }
      }
    };
    this.version = sim.version;
    far(i => c[i] === TREE, this.cover); far(i => c[i] !== TREE, this.depth);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inside(x + dx, y + dy) && c[idx(x + dx, y + dy)] !== TREE) n++;
      this.meadow[idx(x, y)] = c[idx(x, y)] !== TREE && n >= 6 ? 1 : 0;
    }
    this.trees = [[], []];
    for (let i = 0; i < W * H; i++) if (c[i] === TREE) {const x=i%W+.5,y=(i/W|0)+.5,b=bankOf(x,y);if(b||goodHabitat(x,y,sim.map.seed))this.trees[b].push(i);}
    // A home wood: thick forest within a few steps of open ground that connects to the roads.
    const R = sim.region(), main = sim.mainRegion; this.sites = [[], []];
    for (const b of [0, 1]) for (const i of this.trees[b]) {
      const x = i % W, y = (i / W) | 0; let n = 0, edge = false;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const nx = x + dx, ny = y + dy; if (!inside(nx, ny)) continue; const k = idx(nx, ny);
        if (c[k] === TREE) { if (Math.abs(dx) < 3 && Math.abs(dy) < 3) n++; } else if (R[k] === main && this.meadow[k] && sim.map.lane[k] > 1.3 && sim.open(nx, ny)) edge = true;
      }
      if (n >= 12 && edge && this.pass(x + 0.5, y + 0.5, b)) this.sites[b].push(i);
    }
    // A wooded valley no longer necessarily touches its rectangular map boundary: the high
    // mountains and coastal headlands form its actual ecological frontier. Survey only outer,
    // sheltered timber that touches the natural range on its world-facing side. A gateway must
    // still physically connect inward to habitat when immigration is scheduled (see entryRoute).
    this.gates=[[],[]];
    const T=sim.map.terrain;
    for(const b of [0,1])for(const i of this.trees[b]){
      const x=i%W,z=i/W|0,cx=x+.5,cz=z+.5;
      if(!this.pass(cx,cz,b)||sim.map.island[i])continue;
      const dx=b?1:-1;
      if(x===(b?W-1:0)){this.gates[b].push({cell:i,dx,dz:0,edge:true});continue;}
      if(z===0||z===H-1){this.gates[b].push({cell:i,dx:0,dz:z===0?-1:1,edge:true});continue;}
      if((b?W-cx:cx)>REAR+10)continue;
      // A real rocky shoulder, not a constructed boulder, sea wall, or road. Facing the side
      // range is preferred; an upper/lower slope in the same outer countryside is also legitimate.
      for(const [ox,oz]of [[dx,0],[0,-1],[0,1]]){
        const nx=x+ox,nz=z+oz,k=idx(nx,nz);
        if(!inside(nx,nz)||c[k]!==ROCK||sim.block[k]||T.rockCapeStrength(nx+.5,nz+.5)>.20)continue;
        if(T.flank(nx+.5,nz+.5)<=.55&&T.mountain(nx+.5,nz+.5)<=.42)continue;
        this.gates[b].push({cell:i,dx:ox,dz:oz,edge:false});break;
      }
    }
    this.islandEdge||=this.islandRange(); // sanctuary terrain is fixed, unlike the towns
    this.sites[2] = [];
    for (let i = 0; i < W * H; i++) if (c[i] === TREE && this.pass(i % W + .5, (i / W | 0) + .5, 2)) this.sites[2].push(i);
    for (const a of this.prey) if (this.cover[idx(a.hx | 0, a.hy | 0)] > 2) this.rehome(a); // their wood was felled: move to the nearest one left
  }
  capacity(bank, kind) { return Math.min(WILD[kind].cap, Math.floor(this.trees[bank].length / WILD[kind].trees)); }
  count(bank, kind) { let n = 0; for (const a of this.prey) if (a.bank === bank && a.kind === kind) n++; return n; }
  // Ground a wild animal may stand on: dry, unbuilt, on its own bank and off the bridges. Trees are no obstacle to them.
  pass(x, y, bank, clear = false, homeSide = null) { // clear: not under a tree either
    if (!(x > 0.3 && y > 0.3 && x < W - 0.3 && y < H - 0.3)) return false;
    const i = idx(x | 0, y | 0), m = this.sim.map;
    if((bank===0||homeSide===0)&&!goodHabitat(x,y,m.seed))return false;
    if(bank===2&&homeSide!=null&&bankOf(x,y)!==homeSide)return false;
    if (bank === 2) return !!m.island[i] && !m.isle[i] && m.cells[i] !== WATER && m.cells[i] !== ROCK && !(clear && m.cells[i] === TREE) && !m.bridge[i] && !this.sim.block[i] && m.lane[i] > 1.5 && standEdge(x,y) > .7 && Math.hypot(x-ISLE.x,y-ISLE.y) > ISLE.len + 1;
    return m.cells[i] !== WATER && m.cells[i] !== ROCK && !(clear && m.cells[i] === TREE) && !m.bridge[i] && !this.sim.block[i] && (x - riverX(y)) * (bank ? 1 : -1) > bankHalf(y) + 0.45;
  }
  hiddenAt(x, y) { return this.sim.map.cells[idx(clamp(x | 0, 0, W - 1), clamp(y | 0, 0, H - 1))] === TREE; }
  rehome(a) {
    let bd = 1e9;
    for (const i of this.sites[a.bank]) { const x = i % W + 0.5, y = ((i / W) | 0) + 0.5; if(!this.pass(x,y,a.bank,false,a.homeSide??null)||a.bank===2&&!this.islandEdge[a.homeSide]?.[i])continue; const d = Math.hypot(x - a.x, y - a.y); if (d < bd) { bd = d; a.hx = x; a.hy = y; } }
  }

  // A frontier cell is not enough: require a short cardinal route to a second, actual healthy
  // interior wood. No crossing a river, settlement, impassable cliff or exposed ash. Route
  // calculation is bounded and only runs when a population has been depleted long enough.
  entryRoute(bank,gate){
    const start=gate.cell,x0=start%W,z0=start/W|0,c=this.sim.map.cells;
    if(c[start]!==TREE||!this.pass(x0+.5,z0+.5,bank))return null;
    const home=new Set(this.sites[bank]),q=[start],prev=new Map([[start,-1]]),steps=new Map([[start,0]]);let found=-1;
    for(let h=0;h<q.length;h++){
      const i=q[h],x=i%W,z=i/W|0,d=steps.get(i),inward=-(x-x0)*gate.dx-(z-z0)*gate.dz;
      // At least two cells toward the actual wood; don't count the entrance tree itself.
      if(i!==start&&d>=3&&inward>=2&&c[i]===TREE&&home.has(i)){found=i;break;}
      if(d>=8)continue;
      for(const [dx,dz]of [[-gate.dx,-gate.dz],[gate.dz,-gate.dx],[-gate.dz,gate.dx],[gate.dx,gate.dz]]){
        const nx=x+dx,nz=z+dz,j=idx(nx,nz);
        if(!inside(nx,nz)||prev.has(j)||this.cover[j]>2||this.sim.map.lane[j]<=1.3||!this.pass(nx+.5,nz+.5,bank))continue;
        prev.set(j,i);steps.set(j,d+1);q.push(j);
      }
    }
    if(found<0)return null;
    const route=[];for(let i=found;i!==start;i=prev.get(i))route.push([i%W+.5,(i/W|0)+.5]);return route.reverse();
  }
  immigrant(kind,bank,r){
    const gates=this.gates[bank],first=Math.floor(r()*gates.length),K=WILD[kind];
    for(let n=0;n<gates.length;n++){
      const gate=gates[(first+n)%gates.length],route=this.entryRoute(bank,gate);if(!route)continue;
      const x0=gate.cell%W,z0=gate.cell/W|0,x=x0+.5,y=z0+.5,[hx,hy]=route.at(-1);
      const a=this.addPrey(kind,bank,x,y,Math.atan2(route[0][0]-x,route[0][1]-y),hx,hy,K.grow,!!K.males&&r()<.5,0);
      // At first observation the migrant is concealed in a certified frontier tree. It then enters
      // the wood step by step using the same speed/turn/collision rules as a resident; no relocation.
      a.entryGate=gate.cell;a.migrantRoute=route;a.state='migrate';return a;
    }
    return null;
  }

  // ---------- founding stock ----------
  // Herds and warrens are seeded in each bank’s own woods. After that every animal
  // lives its own life: nothing is ever respawned, only born beside a mother or walked in from the forest edge.
  populate() {
    const r = this.rand;
    for (const bank of [0, 1]) for (const kind of KINDS[bank]) {
      const S = this.sites[bank];
      const homes = [];
      for (const size of WILD[kind].herds) {
        let home = null;
        for (let i = 0; i < 60 && !home && S.length; i++) { const c = S[(r() * S.length) | 0], x = c % W + 0.5, y = ((c / W) | 0) + 0.5; if (homes.every(h => Math.hypot(h[0] - x, h[1] - y) > 7)) home = [x, y]; }
        if (!home) continue; homes.push(home);
        for (let n = 0; n < size && this.count(bank, kind) < this.capacity(bank, kind); n++) {
          let x = home[0], y = home[1];
          for (let i = 0; i < 12; i++) { const a = r() * 6.283, d = 0.5 + r() * 1.6, ax = home[0] + Math.cos(a) * d, ay = home[1] + Math.sin(a) * d; if (this.pass(ax, ay, bank) && this.cover[idx(ax | 0, ay | 0)] <= 1) { x = ax; y = ay; break; } }
          const dir = r() * 6.283, wait = r() * 6, male = !!WILD[kind].males && n === 0, age = WILD[kind].grow;
          this.addPrey(kind, bank, x, y, dir, home[0], home[1], age, male, wait);
        }
      }
    }
    for (let n = 0; n < WILD.birds; n++) for (const b of [0, 1]) {
      const T = this.trees[b]; if (!T.length) continue;
      const c = b ? W * H - 1 - this.birds[this.birds.length - 1].perch : T[(r() * T.length) | 0], cell = this.sim.map.cells[c] === TREE ? c : T[0];
      this.birds.push({ id: this.nextId++, bank: b, x: cell % W + 0.5, y: ((cell / W) | 0) + 0.5, alt: WILD.perch, px: 0, py: 0, palt: WILD.perch, dir: r() * 6.283, state: 'perch', perch: cell, grip: 1, wait: 2 + r() * 14, flight: null, peck: 0, moving: 0 });
    }
    for (const b of this.birds) { b.px = b.x; b.py = b.y; }
    for (let n = 0; n < WILD.fish; n++) {
      const y=1.5+(H-3)*(n+r())/WILD.fish,side=n%2?1:-1,inner=isleHalf(y),outer=bankHalf(y)-.85,
        off=side*Math.max(inner+.35,outer-(.3+r()*.8)),f={id:this.nextId++,y,off,channel:side,species:side<0?'salmon':'catfish',surface:0,vy: (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.45), x: riverX(y) + off, alt: -1, dir: 0, jump: null, next: 2 + r() * 14 };
      // Island ground interrupts the river. Search at most one map height for a wet home.
      for (let i = 0; i < H && !this.swimmable(f.x, f.y); i++) {
        f.y = f.y > 1 ? f.y - 1 : H - 1;
        f.x = riverX(f.y) + f.off;
      }
      f.px = f.x; f.py = f.y; f.palt = f.alt; this.fish.push(f);
    }
  }
  // Additional founding herds inhabit real, spaced forest edges. A separate
  // initial stream leaves the original wildlife, birds, fish and island ids/dice
  // intact. No extra herd is created beyond the actual timber carrying capacity.
  populateExtra() {
    const r=this.extraRand;
    for(const bank of [0,1])for(const kind of KINDS[bank]){
      const K=WILD[kind],sites=this.sites[bank],homes=this.prey.filter(a=>a.bank===bank&&a.kind===kind).map(a=>[a.hx,a.hy]);
      let remaining=this.capacity(bank,kind)-this.count(bank,kind);
      while(remaining>0&&sites.length){
        let home=null;
        for(let i=0;i<60&&!home;i++){const c=sites[Math.floor(r()*sites.length)],x=c%W+.5,y=(c/W|0)+.5;
          if(homes.every(h=>Math.hypot(h[0]-x,h[1]-y)>7))home=[x,y];}
        if(!home){let best=-1;for(const c of sites){const x=c%W+.5,y=(c/W|0)+.5,d=Math.min(...homes.map(h=>Math.hypot(h[0]-x,h[1]-y)));
          if(d>best){best=d;home=[x,y];}}}
        if(!home)break;
        homes.push(home);
        const n0=Math.min(remaining,K.big?3:2);
        for(let n=0;n<n0;n++){
          let x=home[0],y=home[1];
          for(let i=0;i<12;i++){const a=r()*6.283,d=.5+r()*1.6,ax=home[0]+Math.cos(a)*d,ay=home[1]+Math.sin(a)*d;
            if(this.pass(ax,ay,bank)&&this.cover[idx(ax|0,ay|0)]<=1){x=ax;y=ay;break;}}
          const a=this.addPrey(kind,bank,x,y,r()*6.283,home[0],home[1],K.grow,!!K.males&&n===0,r()*6);
          a.extraStock=true;
        }
        remaining-=n0;
      }
    }
  }
  addPrey(kind, bank, x, y, dir, hx, hy, age, male, wait) {
    const a = { id: this.nextId++, kind, bank, x, y, px: x, py: y, dir, hx, hy, age, male, hp: WILD[kind].hp, state: 'graze', wait, tx: 0, ty: 0, moving: 0, hidden: this.hiddenAt(x, y), threat: null, fright: null, mother: 0 };
    this.prey.push(a); return a;
  }

  // ---------- one tick ----------
  step(dt) {
    this.tick++;
    this.mountainGoats.step(dt); this.coastal.step(dt);
    if (this.sim.version !== this.version) this.survey();
    for (const a of this.prey) this.stepPrey(a, dt);
    for (const b of this.birds) this.stepBird(b, dt);
    for (const f of this.fish) this.stepFish(f, dt);
    this.restock();
    for (const r of this.ripples) r.age += dt;
    if (this.ripples.length && this.ripples[0].age >= this.ripples[0].life) this.ripples = this.ripples.filter(r => r.age < r.life);
    this.stepArrows(dt); this.stepCarcasses(dt); this.stepSpits(dt);
    this.breed(); this.checkFeasts(); this.breedIsland();
  }

  // Whoever is nearest, soldier, worker or creep. Looked for a few times a second, not every tick.
  nearest(a, reach) {
    let best = null, bd = reach;
    for (const u of this.sim.units) if (u.hp > 0) {
      const dx = u.x - a.x, dy = u.y - a.y; if (dx > bd || dx < -bd || dy > bd || dy < -bd) continue;
      const d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = u; }
    }
    return best && { x: best.x, y: best.y, d: bd };
  }
  // Walk the way they face, turning gradually; slide along water and walls. True on arrival, null when stuck.
  move(a, x, y, speed, turn, dt, near = 0.12, clear = false) {
    const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
    if (d < near) return true;
    const off = wrap(Math.atan2(dx, dy) - a.dir); a.dir += clamp(off, -turn * dt, turn * dt);
    const v = Math.min(d, speed * dt * Math.max(0.3, Math.cos(off)));
    let nx = a.x + Math.sin(a.dir) * v, ny = a.y + Math.cos(a.dir) * v;
    // Prey may cross a clearing, but never widen their exposure beyond five cells. If felling
    // exposes an animal already standing farther out, allow it to walk back toward cover.
    const limit=WILD[a.kind]?.run?Math.max(5,this.cover[idx(a.x|0,a.y|0)]):Infinity;
    const pass = (x,y) => this.pass(x,y,a.bank,clear,a.homeSide??null)&&this.cover[idx(x|0,y|0)]<=limit;
    if (!pass(nx, ny)) { if (pass(nx, a.y)) ny = a.y; else if (pass(a.x, ny)) nx = a.x; else return null; }
    a.x = nx; a.y = ny; a.moving = speed > 2 ? 2 : 1;
    return false;
  }

  // ---------- deer, beetles and rabbits ----------
  // graze -> walk -> graze, near the edge of the home wood. Anyone coming close sends them running for the trees
  // (flee), where they stand still (hide) until it has been quiet for a while. Under the canopy they hold their nerve
  // far longer than in the open.
  stepPrey(a, dt) {
    const K = WILD[a.kind], r = a.bank === 2 ? this.islandRand : a.extraStock ? this.extraRand : this.rand;
    a.px = a.x; a.py = a.y; a.moving = 0; a.age += dt;
    if (!this.pass(a.x, a.y, a.bank,false,a.homeSide??null)) return this.stepOff(a, dt); // something was built where they stood
    this.live(a, K, r, dt);
    if(a.bank===2){
      // Sliding along a blocked bank can return "walking" even with no forward progress.
      // Watch actual displacement, not the animation flag; normal grazing and hiding
      // deliberately pause, so only a continuously walking animal needs recovery.
      if(a.state==='walk'&&!a.islandWalk?.length){
        a.walkStall=Math.hypot(a.x-a.px,a.y-a.py)<K.walk*dt*.15?(a.walkStall||0)+dt:0;
        if(a.walkStall>=.6){a.walkStall=0;a.islandWalk=this.islandWalkPath(a);if(!a.islandWalk?.length){a.state='graze';a.wait=1;}}
      }else {a.walkStall=0;if(a.state!=='walk')a.islandWalk=null;}
    }
    a.hidden = this.hiddenAt(a.x, a.y);
  }
  stepOff(a, dt) {
    a.escapePath=null;if(a.bank===2)a.islandWalk=null;
    let best = null, bd = 1e9;
    for (let y = (a.y | 0) - 3; y <= (a.y | 0) + 3; y++) for (let x = (a.x | 0) - 3; x <= (a.x | 0) + 3; x++) if (this.pass(x+.5,y+.5,a.bank,false,a.homeSide??null)) { const d = Math.hypot(x + 0.5 - a.x, y + 0.5 - a.y); if (d < bd) { bd = d; best = [x + 0.5, y + 0.5]; } }
    if (!best) return;
    const v = Math.min(bd, WILD[a.kind].run * dt); a.x += (best[0] - a.x) / bd * v; a.y += (best[1] - a.y) / bd * v; a.dir = Math.atan2(best[0] - a.x, best[1] - a.y); a.moving = 2; a.state = 'graze'; a.wait = 1;
  }
  live(a, K, r, dt) {
    if ((this.tick + a.id) % 4 === 0) a.threat = this.nearest(a, K.scare * 1.3);
    const t = a.threat, calm = a.hidden && a.state !== 'flee' ? 0.45 : 1;
    if(a.escapePath&&a.escapeVersion!==this.sim.version){
      const limit=Math.max(5,this.cover[idx(a.x|0,a.y|0)]);
      if(a.escapePath.some(([x,y])=>!this.pass(x,y,a.bank,false,a.homeSide??null)||this.cover[idx(x|0,y|0)]>limit))a.escapePath=null;
      a.escapeVersion=this.sim.version;
    }
    if (a.fright) { a.escapePath=null;this.bolt(a, a.fright.x, a.fright.y); a.fright = null; }
    else if (!a.escapePath&&t && t.d < K.scare * calm && (a.state !== 'flee' || (this.tick + a.id) % 12 === 0)) this.bolt(a, t.x, t.y);
    if(a.state==='migrate'){
      const path=a.migrantRoute;
      if(!path?.length||path.some(([x,y])=>!this.pass(x,y,a.bank,false,a.homeSide??null)||this.cover[idx(x|0,y|0)]>2)){
        a.migrantRoute=null;a.state='graze';a.wait=1;this.rehome(a);return;
      }
      const [x,y]=path[0],at=this.move(a,x,y,K.walk,5,dt,.10);
      if(at===true)path.shift();
      if(!path.length||at===null){a.migrantRoute=null;a.state='graze';a.wait=1;if(at===null)this.rehome(a);}
      return;
    }
    if(a.migrantRoute){a.migrantRoute=null;this.rehome(a);} // a real threat interrupted immigration
    if (a.state === 'flee') {
      a.wait -= dt;
      if(a.escapePath?.length){
        const p=a.escapePath[0],at=this.move(a,p[0],p[1],K.run*(a.hp<K.hp?.7:1),9,dt,.2);
        if(at===true)a.escapePath.shift();
        if(a.escapePath.length&&a.wait>0)return; // a turn against a bank is not a reason to abandon reachable shelter
        a.escapePath=null;a.state='hide';a.wait=5+r()*5;
      }else{
        const at = this.move(a, a.tx, a.ty, K.run * (a.hp < K.hp ? 0.7 : 1), 9, dt, 0.2);
        if (at !== false || a.wait <= 0) { a.state = 'hide'; a.wait = 5 + r() * 5; }
      }
    } else if (a.state === 'hide') {
      if ((a.wait -= dt) <= 0) { if (t) a.wait = 2; else { a.state = 'graze'; a.wait = 1 + r() * 3; } }
    } else if (a.state === 'graze') {
      if ((a.wait -= dt) <= 0) {
        const mum = a.age < K.grow && a.mother && this.prey.find(m => m.id === a.mother); // the young keep to their mother
        if (mum) { a.hx = mum.x; a.hy = mum.y; }
        for (let i = 0; i < 6; i++) {
          const ang = r() * 6.283, d = (mum ? 0.4 : 0.8) + r() * (mum ? 1.2 : K.roam), x = a.hx + Math.cos(ang) * d, y = a.hy + Math.sin(ang) * d;
          if (!this.pass(x,y,a.bank,false,a.homeSide??null)) continue; const c = idx(x | 0, y | 0);if(a.bank===2&&!this.islandEdge[a.homeSide]?.[c])continue;
          if (this.cover[c] > K.edge || this.sim.map.lane[c] < 1.3 || (i < 4 && !this.meadow[c])) continue; // the grass beside the trees first, off the road: that is where the grazing is
          a.tx = x; a.ty = y; a.state = 'walk'; break;
        }
        if (a.state !== 'walk') a.wait = 1;
      }
    } else {
      const done=a.bank===2&&a.islandWalk?.length?this.stepIslandWalk(a,K,dt):this.move(a,a.tx,a.ty,K.walk,3.5,dt);
      if(done!==false){if(a.bank===2)a.islandWalk=null;a.state='graze';a.wait=(K.big?3:1.5)+r()*(K.big?6:4);}
    }
  }
  // A failed direct step is local, not a reason to strand the animal forever.
  // Search a bounded cardinal neighbourhood, keeping its own habitat and woodland
  // exposure. Prefer the original grazing destination if reachable; otherwise
  // select a nearby reachable edge, away from the other herd members when tied.
  islandWalkPath(a){
    const x0=a.x|0,y0=a.y|0,start=idx(x0,y0),limit=Math.max(5,this.cover[start]),
      q=[start],prev=new Map([[start,-1]]),depth=new Map([[start,0]]);
    let best=-1,score=Infinity;
    const legal=(x,y)=>this.pass(x,y,2,false,a.homeSide)&&this.cover[idx(x|0,y|0)]<=limit;
    // Cell centres alone do not certify the continuous Good/pollution boundary.
    const segment=(x,y,tx,ty)=>{
      const n=Math.ceil(Math.hypot(tx-x,ty-y)*8);
      for(let k=1;k<=n;k++)if(!legal(x+(tx-x)*k/n,y+(ty-y)*k/n))return false;
      return true;
    };
    if(!segment(a.x,a.y,x0+.5,y0+.5))return null;
    for(let h=0;h<q.length;h++){
      const i=q[h],x=i%W,y=i/W|0,d=depth.get(i),cx=x+.5,cy=y+.5;
      if(i!==start&&this.islandEdge[a.homeSide]?.[i]&&this.cover[i]<=WILD[a.kind].edge){
        const crowd=this.prey.some(b=>b!==a&&b.bank===2&&b.homeSide===a.homeSide&&Math.hypot(b.x-cx,b.y-cy)<.65)?1.2:0;
        const s=Math.hypot(cx-a.tx,cy-a.ty)+d*.12+crowd;
        if(s<score){best=i;score=s;}
      }
      if(d>=10)continue;
      for(const [dx,dy]of [[0,1],[1,0],[0,-1],[-1,0]]){
        const nx=x+dx,ny=y+dy,j=idx(nx,ny);
        if(!inside(nx,ny)||prev.has(j)||!segment(cx,cy,nx+.5,ny+.5))continue;
        prev.set(j,i);depth.set(j,d+1);q.push(j);
      }
    }
    if(best<0)return null;
    const route=[];for(let i=best;i>=0;i=prev.get(i))route.push([i%W+.5,(i/W|0)+.5]);
    return route.reverse();
  }
  stepIslandWalk(a,K,dt){
    const route=a.islandWalk,[x,y]=route[0],dx=x-a.x,dy=y-a.y,d=Math.hypot(dx,dy);
    if(d<.001){route.shift();return !route.length;}
    // Slow turn in place, then use the certified centreline rather than sliding
    // against the same obstacle again. No step exceeds the ordinary walking speed.
    const off=wrap(Math.atan2(dx,dy)-a.dir);
    a.dir+=clamp(off,-3.5*dt,3.5*dt);
    if(Math.abs(off)>.7)return false;
    const v=Math.min(d,K.walk*dt),nx=a.x+dx/d*v,ny=a.y+dy/d*v;
    if(!this.pass(nx,ny,2,false,a.homeSide)||this.cover[idx(nx|0,ny|0)]>Math.max(5,this.cover[idx(a.x|0,a.y|0)]))return null;
    a.x=nx;a.y=ny;a.moving=1;
    if(v===d){route.shift();return !route.length;}
    return false;
  }
  // Run for the best cover: trees further from the danger than from me, the deeper the better.
  bolt(a, fx, fy) {
    const c = this.sim.map.cells, x0 = a.x | 0, y0 = a.y | 0; let best = null, bs = -1e9;
    for (let y = y0 - 6; y <= y0 + 6; y++) for (let x = x0 - 6; x <= x0 + 6; x++) {
      if (!inside(x, y) || (a.bank === 2 && bankOf(x+.5,y+.5) !== a.homeSide) || c[idx(x, y)] !== TREE || !this.pass(x+.5,y+.5,a.bank,false,a.homeSide??null) || a.bank===2&&!this.islandEdge[a.homeSide]?.[idx(x,y)]) continue;
      const dT = Math.hypot(x + 0.5 - fx, y + 0.5 - fy), dS = Math.hypot(x + 0.5 - a.x, y + 0.5 - a.y);
      const s = dT - dS * 0.7 + Math.min(3, this.depth[idx(x, y)]) * 1.2;
      if(dT>=dS+1){if(s>bs){bs=s;best=[x+.5,y+.5];}}
    }
    if(!best){
      const route=this.shelterPath(a,fx,fy);
      if(route?.length){a.escapePath=route;a.escapeVersion=this.sim.version;a.state='flee';[a.tx,a.ty]=route.at(-1);a.wait=Math.min(12,Math.max(5,route.length*.8+2));return;}
    }
    if (!best) { // no trees in reach: move away only along ground that stays near cover
      const d = Math.hypot(a.x - fx, a.y - fy) || 1; best = [a.x, a.y];
      for (let k = 5; k > 0; k--) { const x = a.x + (a.x - fx) / d * k, y = a.y + (a.y - fy) / d * k; if (this.pass(x,y,a.bank,false,a.homeSide??null)&&(a.bank!==2||this.islandEdge[a.homeSide]?.[idx(x|0,y|0)])&&this.cover[idx(x|0,y|0)]<=Math.max(5,this.cover[idx(x0,y0)])) { best = [x, y]; break; } }
    }
    a.state = 'flee'; a.tx = best[0]; a.ty = best[1]; a.wait = 4;
  }

  // A short local search only for the difficult escape: every waypoint is traversable on this
  // animal's own habitat, and cannot increase exposure beyond the woodland edge. Prefer a real
  // tree reachable without running directly into the threat, even if it is not straight away.
  shelterPath(a,fx,fy){
    const x0=a.x|0,y0=a.y|0,start=idx(x0,y0),limit=Math.max(5,this.cover[start]),q=[start],prev=new Map([[start,-1]]),steps=new Map([[start,0]]);let best=null,score=-Infinity,edge=null,edgeScore=-Infinity;
    const initialThreat=Math.hypot(a.x-fx,a.y-fy);
    for(let h=0;h<q.length;h++){
      const i=q[h],x=i%W,y=i/W|0,d=steps.get(i),threat=Math.hypot(x+.5-fx,y+.5-fy);
      if(i!==start&&this.sim.map.cells[i]===TREE&&threat>.8&&(a.bank!==2||this.islandEdge[a.homeSide]?.[i])){const s=threat*.5-d+Math.min(3,this.depth[i]);if(s>score){score=s;best=i;}}
      else if(i!==start&&threat>=initialThreat-.1&&(a.bank!==2||this.islandEdge[a.homeSide]?.[i])){const s=(limit-this.cover[i])*3+Math.min(5,threat)-d*.3;if(s>edgeScore){edgeScore=s;edge=i;}}
      if(d>=12)continue;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,ny=y+dy;if(!inside(nx,ny)||Math.abs(nx-x0)>8||Math.abs(ny-y0)>8)continue;
        const j=idx(nx,ny);if(prev.has(j)||this.cover[j]>limit||!this.pass(nx+.5,ny+.5,a.bank,false,a.homeSide??null))continue;
        if(Math.hypot(nx+.5-fx,ny+.5-fy)<.8)continue;
        prev.set(j,i);steps.set(j,d+1);q.push(j);
      }
    }
    best ??= edge;if(best===null)return null;const route=[];for(let i=best;i!==start;i=prev.get(i))route.push([i%W+.5,(i/W|0)+.5]);return route.reverse();
  }

  // The woods refill slowly and only as far as the trees left standing will carry. Two adults of a kind can raise
  // young, which are born small beside their mother under the trees. A bank hunted down to one or none (or to stags
  // alone) is restocked only by a wanderer walking in from the sheltered frontier of the actual forest, one every WILD.migrate seconds.
  breed() {
    const now = this.sim.time, r = this.rand;
    for (const bank of [0, 1]) for (const kind of KINDS[bank]) {
      if (now < this.birthAt[bank][kind]) continue;
      const K = WILD[kind], n = this.count(bank, kind);
      this.birthAt[bank][kind] = now + 10;
      const adults = this.prey.filter(a => a.bank === bank && a.kind === kind && a.age >= K.grow), lone = n < 2 || !this.prey.some(a => a.bank === bank && a.kind === kind && !a.male);
      if (!lone) this.loneAt[bank][kind] = null;
      if (n >= this.capacity(bank, kind)) continue;
      if (adults.length >= 2 && !lone) {
        const mums = adults.filter(a => !a.male && a.state !== 'flee' && a.state !== 'migrate' && this.cover[idx(a.x | 0, a.y | 0)] <= 1); if (!mums.length) continue;
        const m = mums[(r() * mums.length) | 0], y = this.addPrey(kind, bank, m.x, m.y, m.dir, m.hx, m.hy, 0, !!K.males && r() < 0.4, 1 + r() * 2);
        y.mother = m.id; if(m.extraStock)y.extraStock=true; this.birthAt[bank][kind] = now + K.breed * (0.8 + r() * 0.4);
      } else if (lone) {
        if (now - (this.loneAt[bank][kind] ??= now) < WILD.migrate) continue; // word of an empty wood takes a while to travel
        if(this.immigrant(kind,bank,r))this.loneAt[bank][kind]=now;
      }
    }
  }

  // The sanctuary is a separate habitat, not an extension of either town's hunting grounds.
  populateIsland() {
    for (const s of [0,1]) for (const kind of KINDS[s]) {
      const sites = this.sites[2].filter(i => this.pass(i%W+.5,(i/W|0)+.5,2,false,s)&&this.islandEdge[s][i]);
      if (!sites.length) continue;
      for (let n=0;n<ISLAND_POP;n++) {
        const i=sites[Math.floor(this.islandRand()*sites.length)], x=i%W+.5,y=(i/W|0)+.5;
        const a=this.addPrey(kind,2,x,y,this.islandRand()*6.283,x,y,WILD[kind].grow,n===0&&WILD[kind].males,2+this.islandRand()*5);
        a.homeSide=s;
      }
    }
  }
  breedIsland() {
    for(const s of [0,1]) {
      if(this.sim.time<this.islandBirth[s]) continue;
      this.islandBirth[s]=this.sim.time+80;
      for(const kind of KINDS[s]) {
        const a=this.prey.filter(a=>a.bank===2&&a.homeSide===s&&a.kind===kind);
        const m=a.find(a=>!a.male&&a.age>=WILD[kind].grow&&a.state!=='flee');
        if(a.length>=2&&a.length<ISLAND_POP&&m&&this.pass(m.x,m.y,2,false,s)) {
          const baby=this.addPrey(kind,2,m.x,m.y,m.dir,m.hx,m.hy,0,false,2);
          baby.homeSide=s; baby.mother=m.id;
        }
      }
    }
  }
  // Four-neighbour paths cannot cross a bridge, arena, opposing wood or a road.
  feastOpen(x,y,s) {
    if(!inside(x,y))return false;
    const i=idx(x,y),m=this.sim.map,px=x+.5,py=y+.5;
    return m.island[i]&&!m.isle[i]&&!m.bridge[i]&&m.lane[i]>1.05&&this.sim.open(x,y)&&bankOf(px,py)===s&&Math.hypot(px-ISLE.x,py-ISLE.y)>ISLE.len+.8;
  }
  // Island herds favour forest edges with a connected actual footpath nearby,
  // rather than settle indefinitely behind an impassable tongue of forest.
  // They retain the entire sanctuary as legal habitat, and still flee to cover.
  islandRange() {
    return [0,1].map(s=>{
      const p=this.sim.feastCenter(s),start=idx(p.x|0,p.y|0),seen=new Set([start]),q=[start],edge=new Uint8Array(W*H);
      if(!this.feastOpen(p.x|0,p.y|0,s))return edge;
      for(let h=0;h<q.length;h++){
        const c=q[h],x=c%W,y=c/W|0;
        for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if(dx*dx+dy*dy<=5&&inside(x+dx,y+dy)){
          const i=idx(x+dx,y+dy),tx=x+dx+.5,ty=y+dy+.5;
          if(this.pass(tx,ty,2,false,s)&&this.feastSight(x+.5,y+.5,tx,ty))edge[i]=1;
        }
        for(const [dx,dy]of [[0,1],[1,0],[0,-1],[-1,0]]){
          const nx=x+dx,ny=y+dy,n=idx(nx,ny);if(!seen.has(n)&&this.feastOpen(nx,ny,s)){seen.add(n);q.push(n);}
        }
      }
      return edge;
    });
  }
  feastSight(x,y,tx,ty) {
    const n=Math.ceil(Math.hypot(tx-x,ty-y)*2.5);
    for(let k=1;k<n;k++) {
      const px=x+(tx-x)*k/n,py=y+(ty-y)*k/n;
      if((px|0)===(tx|0)&&(py|0)===(ty|0))continue;
      if(!this.sim.open(px|0,py|0))return false;
    }
    return true;
  }
  feastPath(u,goal) {
    const start=idx(u.x|0,u.y|0), prev=new Int32Array(W*H).fill(-1), q=[start];prev[start]=start;
    for(let h=0;h<q.length;h++) {
      const i=q[h],x=i%W,y=i/W|0;
      if(goal(x+.5,y+.5)&&this.feastOpen(x,y,u.s)) {
        const path=[];for(let j=i;j!==start;j=prev[j])path.push({x:j%W+.5,y:(j/W|0)+.5});
        return {path:path.reverse(),x:x+.5,y:y+.5};
      }
      for(const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0]]) {
        const nx=x+dx,ny=y+dy,j=idx(nx,ny);
        if(this.feastOpen(nx,ny,u.s)&&prev[j]===-1){prev[j]=i;q.push(j);}
      }
    }
    return null;
  }
  feastWalk(u,f,dt) {
    const p=f.route?.[0]; if(!p)return true;
    if(Math.hypot(p.x-u.x,p.y-u.y)<.025){f.route.shift();return !f.route.length;}
    const oldX=u.x,oldY=u.y;
    this.sim.steer(u,p.x,p.y,dt);
    if(!this.feastOpen(u.x|0,u.y|0,u.s)){u.x=oldX;u.y=oldY;f.route=null;}
    u.anchor=false;u.squeeze=this.sim.time+.3;u.still=0;return false;
  }
  checkFeasts() {
    if(!this.feasts)return;
    for(const s of [0,1]){
      const f=this.feasts[s],u=f?.u;
      if(f&&(!this.hunting||!((this.sim.duel.phase==='prepare'&&(!this.sim.duel.challenge?.ritual||this.sim.duel.challenge.ritual.stage==='feast'))||(!this.sim.duel.challenge&&this.sim.duel.phase==='fight'))||!u.watch||u.hp<=0||!this.sim.units.includes(u))){
        if(f.meat>0)this.islandLedger[s].lost+=f.meat;
        if(u)u.islandHunt=null;this.feasts[s]=null;
      }
    }
  }
  feastPrey(a,s) {
    return a.bank===2&&a.homeSide===s&&!a.gone&&a.age>=WILD[a.kind].grow&&this.prey.filter(p=>p.bank===2&&p.homeSide===s&&!p.gone&&p.kind===a.kind).length>2;
  }
  feastReachable(s,need=1) {
    const p=this.sim.feastCenter(s);let n=0;
    for(const kind of KINDS[s]){
      const living=this.prey.filter(a=>a.bank===2&&a.homeSide===s&&a.kind===kind&&!a.gone);
      const surplus=Math.max(0,living.length-2);if(!surplus)continue;
      let reachable=0;
      for(const a of living)if(this.feastPrey(a,s)&&this.feastPath({...p,s},(x,y)=>Math.hypot(x-a.x,y-a.y)<4.1&&this.feastSight(x,y,a.x,a.y)))reachable++;
      n+=Math.min(surplus,reachable);if(n>=need)return true;
    }
    return false;
  }
  islandSpit(u,sp) {
    if(sp)return sp;
    const S=this.sim.sides[u.s],L=this.islandLedger[u.s],p=this.sim.feastCenter(u.s);
    if(S.wood<SPIT.wood||!this.feastPath(u,(x,y)=>Math.hypot(x-p.x,y-p.y)<.01))return null;
    S.wood-=SPIT.wood;L.wood+=SPIT.wood;
    sp={id:this.nextId++,s:u.s,x:p.x,y:p.y,raw:0,ready:0,turn:0,heat:0,lit:false,cooked:0,gone:false,island:true};
    this.spits.push(sp);this.sim.emit('spit',{s:u.s,x:p.x,y:p.y});return sp;
  }
  watchFeast(u,dt) {
    if(!this.hunting||!((this.sim.duel.phase==='prepare'&&(!this.sim.duel.challenge?.ritual||this.sim.duel.challenge.ritual.stage==='feast'))||(!this.sim.duel.challenge&&this.sim.duel.phase==='fight'))||!u.watch)return false;
    const s=u.s,L=this.islandLedger[s],S=this.sim.sides[s],d=Math.hypot(u.x-u.watch.x,u.y-u.watch.y);
    let f=this.feasts[s],sp=this.spits.find(p=>p.island&&p.s===s&&!p.gone);
    const C=this.sim.duel.challenge?this.sim.duelMeals():null,rounds=C?.rounds[s],batch=rounds?.at(-1);
    const seated=d<.23&&this.feastOpen(u.x|0,u.y|0,s);
    if(C&&seated){if(this.sim.duel.seat[s]===u)C.heroArrived[s]=true;if(!sp)sp=this.islandSpit(u,sp);}
    const eligible=a=>a.s===s&&a.hp>0&&a.watch&&!a.summon&&(a.type!=='worker'||a.feastWorker)&&Math.hypot(a.x-a.watch.x,a.y-a.watch.y)<.23&&this.feastOpen(a.x|0,a.y|0,s);
    const hunter=C?eligible(u)&&(!C.hunters[s].has(u.id)||!this.sim.units.some(a=>eligible(a)&&!C.hunters[s].has(a.id))):['melee','pike','ranged'].includes(u.type)||(u.type==='worker'&&u.feastWorker);
    // Each round is a physically separate delivery, cooking and meal. Let the first
    // arrival hunt, then favour new arrivals over a hunter who has already served.
    const need=C?rounds.length<ISLAND_ROUNDS&&(!batch||batch.complete):!sp||sp.ready<2;
    if(!f&&need&&hunter&&this.sim.time>=this.feastRetry[s]&&seated&&(!sp||sp.raw<.01)&&S.wood>=(sp?SPIT.fuel:SPIT.wood)) {
      this.feastRetry[s]=this.sim.time+4;
      const target=this.prey.filter(a=>this.feastPrey(a,s))
        .sort((a,b)=>Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y));
      for(const a of target) {
        const path=this.feastPath(u,(x,y)=>Math.hypot(x-a.x,y-a.y)<4.1&&this.feastSight(x,y,a.x,a.y));
        if(!path)continue;
        const center=this.sim.feastCenter(s),p=sp||this.feastPath(u,(x,y)=>Math.hypot(x-center.x,y-center.y)<.01);
        if(!p)continue;
        f=this.feasts[s]={u,prey:a,phase:'stalk',route:path.path,until:this.sim.time+40,clock:0,meat:0,site:p};u.islandHunt='stalk';
        if(C){C.hunters[s].add(u.id);this.sim.emit('duelHuntStart',{s,unit:u.id,round:rounds.length+1,x:u.x,y:u.y});}
        break;
      }
    }
    if(f?.u!==u) {
      const waitingWorker=u.type!=='worker'&&this.sim.units.some(a=>a.s===s&&a.feastWorker&&!a.feastFed&&a.watch&&Math.hypot(a.x-a.watch.x,a.y-a.watch.y)<.23);
      const h=this.sim.duel.seat[s],heroWaiting=h!==u&&h?.watch&&!C?.consumers?.[s]?.has(h.id)&&Math.hypot(h.x-h.watch.x,h.y-h.watch.y)<.23;
      const reserveHero=C&&h&&h!==u&&!C.consumers?.[s]?.has(h.id)&&rounds.length===ISLAND_ROUNDS;
      const required=reserveHero?2:1,unfed=!C||batch&&!batch.served.has(u.id);
      const available=batch?L.cooked-batch.cookedStart-(L.eaten-batch.eatenStart):0;
      if(unfed&&(!C||available>=required-1e-8)&&sp?.ready>=required&&d<.23&&!heroWaiting&&(!waitingWorker||u===h)&&this.sim.time>=(u.feastEat||0)) {
        sp.ready--; L.eaten++; u.feastEat=this.sim.time+9;
        if(batch){batch.served.add(u.id);this.finishIslandRound(s,batch,sp);}
        this.sim.duelMeal(u,'hunt');
        this.sim.emit('ration',{s,x:u.x,y:u.y});
      }
      return false;
    }
    u.islandHunt=f.phase;
    if(f.until<this.sim.time&&f.phase==='stalk'){f.phase='return';f.route=null;}
    if(f.phase==='stalk') {
      const a=f.prey;
      if(a.gone||!this.prey.includes(a)){f.phase='return';f.route=null;}
      else if(Math.hypot(a.x-u.x,a.y-u.y)<4.2&&this.feastSight(u.x,u.y,a.x,a.y)){
        u.dir=Math.atan2(a.x-u.x,a.y-u.y);u.swing=.35;
        if((f.clock+=dt)>=1.2){
          f.clock=0;
          if(!this.arrows.some(p=>p.island&&p.hunter===f)){
            this.arrows.push({id:this.nextId++,s,by:u.id,prey:a,x0:u.x,y0:u.y,tx:a.x,ty:a.y,age:0,life:Math.max(.12,Math.hypot(a.x-u.x,a.y-u.y)/HUNT.arrow),island:true,hunter:f});
            this.sim.emit('loose',{x:u.x,y:u.y});
          }
        }
      }else{
        f.clock=0;
        if(!f.route?.length||this.sim.time>(f.replan||0)){
          let path=this.feastPath(u,(x,y)=>Math.hypot(x-a.x,y-a.y)<4.1&&this.feastSight(x,y,a.x,a.y));
          if(!path){
            // Prey can flee into cover where this hunter has no legal firing position.
            // Pick another real reachable animal rather than stare at the same blocked
            // tree until the entire early hunting window has elapsed.
            (f.failedPrey||=new Set()).add(a.id);
            const others=this.prey.filter(p=>this.feastPrey(p,s)&&!f.failedPrey.has(p.id))
              .sort((p,q)=>Math.hypot(p.x-u.x,p.y-u.y)-Math.hypot(q.x-u.x,q.y-u.y)||p.id-q.id);
            for(const p of others){path=this.feastPath(u,(x,y)=>Math.hypot(x-p.x,y-p.y)<4.1&&this.feastSight(x,y,p.x,p.y));if(path){f.prey=p;break;}f.failedPrey.add(p.id);}
            if(!path){f.phase='return';f.route=null;return true;}
          }
          f.route=path.path.length?path.path:[{x:path.x,y:path.y}];
          f.replan=this.sim.time+1;
        }
        this.feastWalk(u,f,dt);
      }
      return true;
    }
    if(f.phase==='fetch'){
      const c=f.carcass;
      if(c.gone){f.phase='return';f.route=null;return true;}
      if(Math.hypot(c.x-u.x,c.y-u.y)<2.4){
        u.dir=Math.atan2(c.x-u.x,c.y-u.y);u.swing=.35;
        if((f.clock+=dt)>=2){f.meat=c.meat;L.butchered+=c.meat;c.meat=0;c.gone=true;f.phase='haul';f.route=null;}
      }else{
        f.route ||=this.feastPath(u,(x,y)=>Math.hypot(x-c.x,y-c.y)<2.3)?.path;
        if(!f.route){f.phase='return';f.route=null;return true;}
        this.feastWalk(u,f,dt);
      }
      return true;
    }
    if(f.phase==='haul'){
      const p=sp||f.site;
      if(Math.hypot(p.x-u.x,p.y-u.y)<.4) {
        if(!sp)sp=this.islandSpit(u,sp);
        if(sp){sp.raw+=f.meat;L.delivered+=f.meat;this.sim.emit('spitted',{x:p.x,y:p.y});
          if(C){rounds.push({hunter:u.id,meat:f.meat,cookedStart:L.cooked,eatenStart:L.eaten,served:new Set(),complete:false});this.sim.emit('duelHuntDelivery',{s,unit:u.id,round:rounds.length,meat:f.meat,x:p.x,y:p.y});}}
        else L.lost+=f.meat;
        f.meat=0;f.phase='return';f.route=null;
      }else{
        f.route ||=this.feastPath(u,(x,y)=>Math.hypot(x-p.x,y-p.y)<.1)?.path;
        if(!f.route){L.lost+=f.meat;f.meat=0;f.phase='return';return true;}
        this.feastWalk(u,f,dt);
      }
      return true;
    }
    // The haul is complete. Hand the hunter back to normal spectator pathing; it must
    // still physically return to its seat before it can dine. A packed crowd may
    // block the narrow hunting route, which must not keep a finished hunt active.
    u.islandHunt=null;this.feasts[s]=null;return false;
  }

  // ---------- birds ----------
  // perch on a tree top -> fly down to forage on open ground nearby -> fly back up. Flight is a timed glide from one
  // point to the other with a rise in the middle; `grip` eases the bird on and off the real tree top the view draws.
  launch(b, x, y, alt, cell) {
    const d = Math.hypot(x - b.x, y - b.y);
    b.flight = { x0: b.x, y0: b.y, a0: b.alt, x1: x, y1: y, a1: alt, k: 0, dur: Math.max(0.9, d / 4.2), arc: Math.min(1.3, 0.3 + d * 0.2), from: b.state === 'perch' ? b.perch : -1, to: cell };
    b.state = 'fly'; b.peck = 0; if (d > 0.01) b.dir = Math.atan2(x - b.x, y - b.y);
  }
  birdRoute(b,x,y){
    if(b.bank!==0)return true;
    const m=this.sim.map,n=Math.ceil(Math.hypot(x-b.x,y-b.y));
    for(let i=1;i<=Math.max(1,n);i++){
      const k=i/Math.max(1,n),px=b.x+(x-b.x)*k,py=b.y+(y-b.y)*k;
      if(!goodHabitat(px,py,m.seed)||((m.terrain.sea(px,py)||m.cells[idx(px|0,py|0)]===WATER)&&pollutionAt(m.terrain,px,py)>.18))return false;
    }
    return true;
  }
  tree(b) { // a tree to land on: one nearby, or failing that any left on this bank
    const c = this.sim.map.cells, r = this.rand;
    for (let i = 0; i < 8; i++) { const x = (b.x + (r() - 0.5) * 14) | 0, y = (b.y + (r() - 0.5) * 14) | 0; if (inside(x, y) && c[idx(x, y)] === TREE && idx(x, y) !== b.perch && bankOf(x+.5,y+.5)===b.bank&&this.birdRoute(b,x+.5,y+.5))return idx(x,y); }
    const T=this.trees[b.bank];if(!T.length)return -1;
    for(let i=0;i<18;i++){const c=T[(r()*T.length)|0];if(this.birdRoute(b,c%W+.5,(c/W|0)+.5))return c;}
    return T.find(c=>this.birdRoute(b,c%W+.5,(c/W|0)+.5))??-1;
  }
  toTree(b) { const c = this.tree(b); if (c < 0) return false; this.launch(b, c % W + 0.5, ((c / W) | 0) + 0.5, WILD.perch, c); return true; }
  stepBird(b, dt) {
    const r = this.rand, sim = this.sim;
    b.px = b.x; b.py = b.y; b.palt = b.alt; b.moving = 0;
    if (b.state === 'fly') {
      const f = b.flight, k = f.k = Math.min(1, f.k + dt / f.dur), e = ease(k);
      b.x = f.x0 + (f.x1 - f.x0) * e; b.y = f.y0 + (f.y1 - f.y0) * e; b.alt = f.a0 + (f.a1 - f.a0) * e + Math.sin(k * Math.PI) * f.arc; b.moving = 2;
      b.perch = k < 0.5 ? f.from : f.to; b.grip = k < 0.5 ? (f.from >= 0 ? 1 - Math.min(1, k / 0.25) : 0) : f.to >= 0 ? Math.max(0, (k - 0.75) / 0.25) : 0;
      if (k >= 1) { b.flight = null; b.state = f.to >= 0 ? 'perch' : 'forage'; b.wait = f.to >= 0 ? 4 + r() * 12 : 5 + r() * 6; b.tx = null; if (f.to >= 0 && sim.map.cells[f.to] !== TREE) b.wait = 0; }
      return;
    }
    if (b.state === 'perch') {
      b.grip = 1; b.wait -= dt;
      if (sim.map.cells[b.perch] !== TREE) { if (!this.toTree(b)) { b.state = 'forage'; b.perch = -1; b.grip = 0; b.wait = 8; } return; } // felled under them: glide off
      if (b.wait > 0) return;
      if (r() < 0.6) for (let i = 0; i < 6; i++) { // down to the forest floor
        const x = b.x + (r() - 0.5) * 9, y = b.y + (r() - 0.5) * 9;
        if (!this.pass(x,y,b.bank)||!this.birdRoute(b,x,y))continue; const c = idx(x | 0, y | 0);
        if (!this.meadow[c] || this.cover[c] > 2 || sim.map.lane[c] < 1.2 || this.nearest({ x, y }, 3)) continue;
        return this.launch(b, x, y, 0, -1);
      }
      if (!this.toTree(b)) b.wait = 3;
      return;
    }
    // Foraging: short hops and pecks; up into a tree when done or when anyone walks by.
    b.grip = 0; b.alt = Math.max(0, b.alt - dt * 2); b.wait -= dt;
    const scared = (this.tick + b.id) % 4 === 0 && this.nearest(b, 2.6);
    if (scared || b.wait <= 0 || sim.block[idx(b.x | 0, b.y | 0)]) { if (this.toTree(b)) return; b.wait = 4; }
    if (b.tx == null) {
      if ((b.peck -= dt) > 0) return;
      const a = r() * 6.283, d = 0.25 + r() * 0.6, x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d;
      if (this.pass(x, y, b.bank) && sim.map.cells[idx(x | 0, y | 0)] !== TREE) { b.tx = x; b.ty = y; } else b.peck = 0.3;
      return;
    }
    if (this.move(b, b.tx, b.ty, 1.3, 12, dt, 0.06, true) !== false) { b.tx = null; b.peck = 0.6 + r() * 1.6; }
  }

  // ---------- fish ----------
  // Each fish patrols a stretch of the real river, a fixed distance off its centre line, and passes unseen under the
  // bridges. Now and then one leaps: out and back in over open water only, leaving a ring where it left and where it lands.
  ripple(x, y) { if (this.ripples.length < WILD.ripples) this.ripples.push({ x, y, age: 0, life: 1.8 }); }
  wet(x, y) { return this.swimmable(x, y) && this.sim.map.cells[idx(x | 0, y | 0)] === WATER && Math.abs(x - riverX(y)) < bankHalf(y) - 0.35; }
  swimmable(x, y) {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    const offset = Math.abs(x - riverX(y));
    if (offset >= bankHalf(y) || offset < isleHalf(y)) return false;
    const i = idx(x | 0, y | 0), map = this.sim.map;
    return map.cells[i] === WATER || !!map.bridge[i];
  }
  stepFish(f, dt) {
    f.px = f.x; f.py = f.y; f.palt = f.alt; f.psurface=f.surface||0;
    const lim = bankHalf(f.y) - 0.9; // far enough from the bank that the cell they are over is always water
    if (f.hook && !this.holds(f)) f.hook = null; // the line went slack: the fisher left, fled or fell, and the fish swims on
    if (f.hook) { // drawn toward the line in the water by the fisher's bank, thrashing at the surface; never out of the river
      const h = f.hook, dx = h.x - f.x, dy = h.y - f.y, d = Math.hypot(dx, dy), v = Math.min(d, WILD.hookPull * dt);
      if (d > 1e-6) { f.x += dx / d * v; f.y += dy / d * v; f.dir = Math.atan2(dx, dy) + Math.sin(this.sim.time * 14 + f.id) * 0.6; }
      if (!this.wet(f.x, f.y)) { f.x = f.px; f.y = f.py; f.hook = null; }
      f.off = f.x - riverX(f.y); f.alt = -1; f.jump = null; f.surface=0;f.surfAt=null;
      return;
    }
    if ((f.y < 1 && f.vy < 0) || (f.y > H - 1 && f.vy > 0)) f.vy = -f.vy;
    // Each fish follows one bank, not a centre-line that runs through the island. Approach the
    // wide split in advance; where the bank bends too rapidly, swim sideways before moving downriver.
    f.channel ||= Math.sign(f.off) || (f.id%2 ? 1 : -1);
    const reach=Math.max(.3,lim), inner=isleHalf(f.y);
    const target=f.channel*Math.max(inner+.35,reach-(.3+.55*(.5+.5*Math.sin(this.sim.time*.24+f.id))));
    const nextOff=f.off+clamp(target-f.off,-.82*dt,.82*dt);
    const slope=(riverX(f.y+.05)-riverX(f.y-.05))/.1;
    const nextY=f.y+f.vy*dt/Math.hypot(1,slope);
    const nextX=riverX(nextY)+nextOff;
    if(this.swimmable(nextX,nextY)){
      f.x=nextX;f.y=nextY;f.off=nextOff;
    }else if(this.swimmable(riverX(f.y)+nextOff,f.y)&&Math.abs(nextOff-f.off)>1e-6){
      // A fish can work around a headland on the same stretch, never snapping across it.
      f.x=riverX(f.y)+nextOff;f.off=nextOff;
    }else{
      f.vy=-f.vy;f.off=f.x-riverX(f.y);
    }
    f.dir = Math.atan2(f.x - f.px, f.y - f.py);
    // Both species only rise gently at the outer bank. A visible surface wake is tied to the same
    // animal, never a jump or a detached ornamental splash; no surfacing under bridges or on land.
    const near=bankHalf(f.y)-Math.abs(f.off)<3.0&&this.wet(f.x,f.y);
    f.jump=null;
    if(f.surfAt!=null){
      const age=this.sim.time-f.surfAt;
      if(!near||age>=2.3){
        if(near)this.ripple(f.x,f.y);
        f.surfAt=null;f.surface=0;f.next=this.sim.time+8+this.rand()*14;
      }else{
        f.surface=Math.sin(Math.PI*age/2.3);
        if(age>=1.1&&!f.wakeShown){this.ripple(f.x,f.y);f.wakeShown=true;}
      }
    }else if(near&&this.sim.time>=f.next&&this.wet(riverX(f.y+f.vy*2.3)+f.off,f.y+f.vy*2.3)){
      f.surfAt=this.sim.time;f.surface=0;f.wakeShown=false;this.ripple(f.x,f.y);
    }else if(this.sim.time>=f.next)f.next=this.sim.time+1;
    f.alt=-1+Math.min(1,f.surface||0);

  }

  // ---------- angling (the fisher's side of it is sim.fisherJob) ----------
  // The fish a fisher standing at (x, y) on bank `bank` could hook: swimming free (not leaping, not on another line),
  // within `reach`, and on the near half of the river, so no line ever crosses to the far bank. Nearest first, then id.
  bite(x, y, bank, reach) {
    let best = null, bd = reach;
    for (const f of this.fish) {
      if (!this.wet(f.x, f.y) || f.hook || f.jump || (f.x - riverX(f.y)) * (bank ? 1 : -1) < -0.05) continue;
      const d = Math.hypot(f.x - x, f.y - y); if (d < bd - 1e-9 || (best && Math.abs(d - bd) < 1e-9 && f.id < best.id)) { bd = d; best = f; }
    }
    return best;
  }
  // A line holds while its fisher is alive, at work at their house and still reeling this very fish.
  holds(f) { const u = f.hook && f.hook.u; return !!u && u.hp > 0 && !u.gone && u.state === 'job' && !!u.fishing && u.fishing.fish === f && u.fishing.phase === 'reel'; }
  hook(f, u, x, y) { f.hook = { u, x, y }; f.jump = null; f.surface=0;f.surfAt=null; this.ripple(f.x, f.y); }
  // Out of the water and into the creel: gone from the river for good, and a replacement owed WILD.fishBack seconds on.
  land(f, s) {
    const i = this.fish.indexOf(f); if (i < 0 || !this.holds(f)) return false;
    this.fish.splice(i, 1); f.gone = true; f.hook = null; this.angled[s].caught++;
    this.fishDue.push(this.sim.time + WILD.fishBack); this.ripple(f.x, f.y); this.sim.emit('splash', { x: f.x, y: f.y });
    return true;
  }
  // A new fish swims in from the river's end, on the less populated bank and reach; no dice are rolled for it.
  restock() {
    while (this.fishDue.length && this.fishDue[0] <= this.sim.time && this.fish.length < WILD.fish) {
      this.fishDue.shift();
      const north = this.fish.filter(f => f.y < ISLE.y).length;
      const top = north * H < this.fish.length * ISLE.y, y = top ? .6 : H-.6,left=this.fish.filter(f=>f.channel<0).length,side=left*2<this.fish.length?-1:1,
        off=side*Math.max(.1,bankHalf(y)-1.3),f={id:this.nextId++,y,off,channel:side,species:side<0?'salmon':'catfish',surface:0,vy:top?.6:-.6,x:riverX(y)+off,alt:-1,dir:top?0:Math.PI,jump:null,next:this.sim.time+10};
      if(!this.swimmable(f.x,f.y)){f.x=riverX(y);f.off=0;}
      f.px = f.x; f.py = f.y; f.palt = f.alt; this.fish.push(f);
    }
  }

  // ---------- hunting ----------
  // When the larder is low a town sends a worker out with a bow. The hunter stalks one animal on their own bank,
  // shoots from outside the distance at which it would bolt, butchers the carcass where it fell, and carries what
  // one back can hold to a cooking spit in town. A town hunts only while its hunting lodge stands finished (sim.hasLodge). Neutral creeps, soldiers and farm animals are never quarry: the
  // only things an arrow here can touch are the deer, beetles and rabbits in this.prey.
  larder(S) { return HUNT.larder + HUNT.perHead * S.food; }
  // Game a hunter can get at: on ground joined to the roads, or under a tree right beside such ground. Deeper in, it is safe.
  exposed(a) {
    const sim = this.sim, R = sim.region(), main = sim.mainRegion, x = a.x | 0, y = a.y | 0;
    if (sim.open(x, y)) return R[idx(x, y)] === main;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (sim.open(x + dx, y + dy) && R[idx(x + dx, y + dy)] === main) return true;
    return false;
  }
  raid(s, x, y, reach) { for (const u of this.sim.units) if (u.s === 1 - s && u.hp > 0 && u.type !== 'worker' && Math.hypot(u.x - x, u.y - y) < reach) return true; return false; }
  // Something worth the walk: meat already lying on the ground first, otherwise the nearest grown animal in reach.
  game(s, from, taken) {
    let best = null, bd = 1e9;
    for (const c of this.carcasses) if (c.bank === s && c.meat > 0 && !taken.has(c) && this.exposed(c) && !this.raid(s, c.x, c.y, 7)) { const d = Math.hypot(c.x - from.x, c.y - from.y) - 20; if (d < bd) { bd = d; best = c; } }
    if (best) return best;
    for (const a of this.prey) if (a.bank === s && a.age >= WILD[a.kind].grow && !taken.has(a) && this.exposed(a) && !this.raid(s, a.x, a.y, 7)) { const d = Math.hypot(a.x - from.x, a.y - from.y) - (WILD[a.kind].big ? 4 : 0); if (d < bd) { bd = d; best = a; } }
    return best;
  }
  assignHunters(S, workers) {
    const sim = this.sim, now = sim.time;
    if (!this.hunting || !sim.hasLodge(S.s) || S.grain >= this.larder(S) || now < (S.huntAt || 0)) return; // no finished, standing lodge: no hunt
    const out = workers.filter(w => w.state === 'hunt'), mine = this.spits.filter(p => p.s === S.s && !p.island);
    if (out.length >= (workers.length >= HUNT.second && S.grain < HUNT.hungry ? 2 : workers.length >= HUNT.first ? 1 : 0)) return;
    if (mine.reduce((n, p) => n + p.raw, 0) + out.reduce((n, w) => n + (w.meat || 0) + HUNT.carry, 0) > SPIT.cap * Math.max(1, mine.length)) return; // the spits are loaded: nothing more could be cooked
    const free = workers.filter(w => (w.state === 'gather' || w.state === 'idle') && !w.carry && !w.meat); if (!free.length) return;
    const taken = new Set(out.map(w => w.hunt && (w.hunt.quarry || w.hunt.carcass))), t = this.game(S.s, S.keep, taken);
    if (!t || !this.spitFor(S)) return; // nothing to hunt, or nowhere to cook it and no wood to build a spit
    const w = free.sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y) || a.id - b.id)[0];
    w.state = 'hunt'; w.timer = 0; w.hunt = { phase: t.meat != null ? 'fetch' : 'stalk', quarry: t.meat != null ? null : t, carcass: t.meat != null ? t : null, spit: null, until: now + HUNT.patience, aim: 0, lost: 0, work: 0, stuck: 0 };
  }
  done(u, rest) { u.hunt = null; u.state = u.kind ? 'gather' : 'idle'; u.timer = 0; if (rest) this.sim.sides[u.s].huntAt = this.sim.time + HUNT.rest; return true; }
  // One hunter, one tick. True while the worker is busy with the hunt.
  stepHunter(u, dt) {
    const sim = this.sim, S = sim.sides[u.s], now = sim.time, face = t => { u.dir = Math.atan2(t.x - u.x, t.y - u.y); };
    if (u.state !== 'hunt') { // called away to build with meat on their back: finish the delivery afterwards
      if (!(u.meat > 0) || (u.state !== 'gather' && u.state !== 'idle')) return false;
      u.state = 'hunt'; u.hunt = { phase: 'haul', quarry: null, carcass: null, spit: null, until: now, aim: 0, lost: 0, work: 0, stuck: 0 };
    }
    const h = u.hunt; if (!h) return this.done(u);
    // The lodge has fallen: the hunt is off. Nothing more is shot or butchered; meat already on a back still goes to
    // the fire, and a carcass left lying waits for a rebuilt lodge or spoils into the ledger as lost.
    const lodge = sim.hasLodge(u.s);
    if (!lodge && h.phase !== 'haul') return this.done(u);
    if (h.phase === 'stalk') {
      const p = h.quarry, again = () => { const t = now < h.until && !this.raid(u.s, u.x, u.y, 5) && this.game(u.s, u, new Set(sim.units.filter(w => w !== u && w.s === u.s && w.state === 'hunt' && w.hunt).map(w => w.hunt.quarry || w.hunt.carcass))); if (!t) return this.done(u, true); h.lost = 0; h.aim = 0; if (t.meat != null) { h.phase = 'fetch'; h.carcass = t; h.quarry = null; } else h.quarry = t; return true; };
      if (!p || p.gone || now > h.until || ((this.tick + u.id) % 10 === 0 && this.raid(u.s, u.x, u.y, 5))) return again();
      if (!this.exposed(p)) { face(p); return (h.lost += dt) > HUNT.wait ? again() : true; } // gone to ground where nobody can follow: wait a little, then give it up
      h.lost = 0;
      const d = Math.hypot(p.x - u.x, p.y - u.y);
      if (p.hidden ? d <= HUNT.close : d <= HUNT.bow && sim.clearLine(u, p.x, p.y)) {
        face(p); h.aim += dt;
        if (h.aim >= HUNT.aim && u.cd <= 0) { u.cd = HUNT.reload * sim.upCut(u.s, 'lodge'); u.swing = 0.35; h.aim = 0; this.arrows.push({ id: this.nextId++, s: u.s, by: u.id, prey: p, x0: u.x, y0: u.y, tx: p.x, ty: p.y, age: 0, life: Math.max(0.12, d / HUNT.arrow) }); sim.emit('loose', { x: u.x, y: u.y }); }
        return true;
      }
      h.aim = 0; sim.approach(u, { x: p.x, y: p.y, r: 0 }, dt);
      return true;
    }
    if (h.phase === 'fetch') {
      const c = h.carcass; if (!c || c.gone || c.meat <= 0) return this.done(u);
      // Walk up to it. Under a tree the hunter cannot enter, they press in from the open ground beside it as far as they can get.
      const distance = Math.hypot(c.x - u.x, c.y - u.y);
      const beside = Math.abs((c.x | 0) - (u.x | 0)) <= 1 && Math.abs((c.y | 0) - (u.y | 0)) <= 1;
      if (distance > 1.2 && !(beside && h.pressed && distance < 1.75)) {
        h.work = 0; if (h.stuck > 30) return this.done(u, true);
        const x = u.x, y = u.y;
        if (beside) { sim.steer(u, c.x, c.y, dt); h.pressed = Math.hypot(u.x - x, u.y - y) < 0.01; } else { h.pressed = false; sim.approach(u, { x: c.x, y: c.y, r: 0 }, dt); }
        h.stuck = Math.hypot(u.x - x, u.y - y) < dt * 0.2 ? h.stuck + dt : 0;
        return true;
      }
      face(c); h.stuck = 0; h.work += dt;
      if (u.cd <= 0) { u.cd = 0.7; u.swing = 0.35; sim.emit('butcher', { x: c.x, y: c.y }); }
      if (h.work >= HUNT.butcher) { const take = Math.min(HUNT.carry, c.meat); c.meat -= take; u.meat = take; this.ledger[u.s].butchered += take; if (c.meat <= 1e-9) { c.meat = 0; c.gone = true; } h.phase = 'haul'; h.work = 0; h.spit = null; h.pressed = false; }
      return true;
    }
    // Haul: to a spit with room on it; wait beside a full one. With no spit and no wood to build one the meat spoils.
    let sp = h.spit; if (!sp || sp.gone || sp.raw >= SPIT.cap) sp = h.spit = this.spitFor(S) || (sp && !sp.gone ? sp : null);
    if (!sp) { if ((h.stuck += dt) > 20) { this.ledger[u.s].lost += u.meat; u.meat = 0; return this.done(u, true); } if (sim.dist(u, S.keep) > 0.6) sim.approach(u, S.keep, dt); return true; }
    if (Math.hypot(sp.x - u.x, sp.y - u.y) > 0.85) { sim.approach(u, { x: sp.x, y: sp.y, r: 0 }, dt); return true; }
    face(sp); h.stuck = 0;
    const give = Math.min(u.meat, SPIT.cap - sp.raw); sp.raw += give; u.meat -= give; this.ledger[u.s].delivered += give;
    if (give > 0) sim.emit('spitted', { x: sp.x, y: sp.y });
    if (u.meat > 1e-9) return true;
    u.meat = 0;
    if (lodge && h.carcass && !h.carcass.gone && h.carcass.meat > 0) { h.phase = 'fetch'; h.work = 0; return true; } // more left on the carcass than one load
    return this.done(u);
  }
  stepArrows(dt) {
    for (const a of this.arrows) {
      if ((a.age += dt) < a.life) continue;
      a.dead = true; const p = a.prey;
      if(a.island){
        const s=a.s,f=a.hunter,L=this.islandLedger[s];
        if(!((this.sim.duel.phase==='prepare'&&(!this.sim.duel.challenge?.ritual||this.sim.duel.challenge.ritual.stage==='feast'))||(!this.sim.duel.challenge&&this.sim.duel.phase==='fight'))||this.feasts[s]!==f||f.phase!=='stalk'||f.prey!==p||p.gone||!this.prey.includes(p))continue;
        if(Math.hypot(p.x-a.tx,p.y-a.ty)>HUNT.hit){p.fright={x:a.x0,y:a.y0};this.sim.emit('thud',{x:a.tx,y:a.ty});continue;}
        p.hp--;p.fright={x:a.x0,y:a.y0};this.sim.emit('struck',{x:p.x,y:p.y,kill:p.hp<=0});
        if(p.hp<=0){
          p.gone=true;this.prey=this.prey.filter(q=>q!==p);
          const c={id:this.nextId++,kind:p.kind,bank:2,homeSide:s,island:true,male:p.male,x:p.x,y:p.y,dir:p.dir,meat:WILD[p.kind].meat,full:WILD[p.kind].meat,age:0,s,gone:false};
          this.carcasses.push(c);L.killed+=c.meat;f.carcass=c;f.phase='fetch';f.route=null;f.clock=0;
        }
        continue;
      }
      for (const o of this.prey) if (o !== p && Math.hypot(o.x - a.tx, o.y - a.ty) < 3) o.fright = { x: a.x0, y: a.y0 }; // the rest of the herd scatters
      if (p.gone || !this.sim.hasLodge(a.s) || Math.hypot(p.x - a.tx, p.y - a.ty) > HUNT.hit) { if (!p.gone) p.fright = { x: a.x0, y: a.y0 }; this.sim.emit('thud', { x: a.tx, y: a.ty }); continue; } // it had moved: a miss
      if (--p.hp > 0) { p.fright = { x: a.x0, y: a.y0 }; this.sim.emit('struck', { x: p.x, y: p.y }); continue; }
      p.gone = true; this.prey = this.prey.filter(o => o !== p);
      const c = { id: this.nextId++, kind: p.kind, bank: p.bank, male: p.male, x: p.x, y: p.y, dir: p.dir, meat: WILD[p.kind].meat, full: WILD[p.kind].meat, age: 0, s: a.s, gone: false };
      this.carcasses.push(c); this.ledger[a.s].killed += c.meat; this.sim.emit('struck', { x: p.x, y: p.y, kill: true });
      const u = this.sim.units.find(u => u.id === a.by && u.hp > 0 && u.state === 'hunt' && u.hunt && u.hunt.quarry === p);
      if (u) { u.hunt.phase = 'fetch'; u.hunt.carcass = c; u.hunt.quarry = null; u.hunt.work = 0; u.hunt.stuck = 0; }
    }
    if (this.arrows.some(a => a.dead)) this.arrows = this.arrows.filter(a => !a.dead);
  }
  stepCarcasses(dt) {
    for (const c of this.carcasses) if (!c.gone && (c.age += dt) > HUNT.spoil && !this.sim.units.some(u => u.state === 'hunt' && u.hunt && u.hunt.carcass === c && u.hp > 0)) { c.gone = true; (c.island ? this.islandLedger : this.ledger)[c.s].lost += c.meat; } // left too long: the crows have it
    if (this.carcasses.some(c => c.gone)) this.carcasses = this.carcasses.filter(c => !c.gone);
  }

  // ---------- cooking spits ----------
  // A spit is a campfire a hunter sets up for a little wood on open ground beside one of the town's standing
  // buildings, found by looking at the map, not at a list of plots. Raw meat on it turns into food at a fixed rate
  // while the fire is fed with wood; nothing else here ever adds to a town's food.
  spitSite(S) {
    const sim = this.sim, R = sim.region(), f = sim.fieldTo(S.keep), M = sim.plotMask ? sim.plotMask() : null, order = ['tavern', 'keep', 'farm'];
    const mine = this.spits.filter(p => p.s === S.s && !p.island), rank = b => (order.indexOf(b.type) + 1 || 9);
    const anchors = sim.buildings.filter(b => b.s === S.s && b.done && b.hp > 0 && b.type !== 'tower' && b.type !== 'wall' && !mine.some(p => Math.hypot(p.x - sim.cx(b), p.y - sim.cy(b)) < 6)).sort((a, b) => rank(a) - rank(b) || a.id - b.id);
    for (const b of anchors) {
      let best = null, bd = 1e9;
      for (let y = b.y - 2; y <= b.y + b.h + 1; y++) for (let x = b.x - 2; x <= b.x + b.w + 1; x++) {
        if (x > b.x - 2 && x < b.x + b.w + 1 && y > b.y - 2 && y < b.y + b.h + 1) continue; // the ring two steps out: room to walk between
        if (!sim.open(x, y)) continue; const i = idx(x, y);
        if (R[i] !== sim.mainRegion || f[i] >= 1e9 || sim.map.lane[i] < 1.8 || sim.map.bridge[i] || (M && M[i])) continue;
        let room = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (sim.open(x + dx, y + dy)) room++;
        if (room < 7 || this.spits.some(p => Math.hypot(p.x - x - 0.5, p.y - y - 0.5) < 4)) continue;
        if (f[i] < bd) { bd = f[i]; best = [x + 0.5, y + 0.5]; }
      }
      if (best) return best;
    }
    return null;
  }
  // A spit of this town's with room on it, building one (or a second, once the first is loaded) if wood allows.
  spitFor(S) {
    const mine = this.spits.filter(p => p.s === S.s && !p.island), room = mine.find(p => p.raw < SPIT.cap - 1e-9);
    if (room) return room;
    if (mine.length >= SPIT.max || S.wood < SPIT.wood) return null;
    const at = this.spitSite(S); if (!at) return null;
    S.wood -= SPIT.wood; this.ledger[S.s].wood += SPIT.wood;
    const sp = { id: this.nextId++, s: S.s, x: at[0], y: at[1], raw: 0, turn: 0, heat: 0, lit: false, cooked: 0, gone: false };
    this.spits.push(sp); this.sim.emit('spit', { s: S.s, x: sp.x, y: sp.y });
    return sp;
  }
  finishIslandRound(s,batch,sp) {
    if(!batch.complete&&batch.served.size>0&&sp.raw<=1e-8){
      batch.complete=true;this.sim.emit('duelFeastRound',{s,round:this.sim.duel.challenge.rounds[s].length,hunter:batch.hunter,meat:batch.meat,x:sp.x,y:sp.y});
    }
  }
  stepSpits(dt) {
    for (const p of this.spits) {
      const S = this.sim.sides[p.s], L = (p.island ? this.islandLedger : this.ledger)[p.s];
      if (!this.sim.open(p.x | 0, p.y | 0)) { p.gone = true; L.lost += p.raw; p.raw = 0; continue; } // built over: the fire is gone, and whatever was on it
      const C=this.sim.duel.challenge,ceremony=this.hunting&&this.sim.duel.phase==='prepare'&&(!C?.ritual||C.ritual.stage==='feast'),active=p.island&&ceremony&&C?.ritual?.sideAt?.[p.s]!=null;
      const fuel = SPIT.fuel * dt; p.lit = (p.raw > 0&&(!p.island||ceremony||(this.hunting&&!C&&this.sim.duel.phase==='fight'))||!!active)&&S.wood>=fuel&&this.sim.winner<0;
      if (p.lit) {
        const n=Math.min(p.raw,(p.island?SPIT.islandRate:SPIT.rate)*dt);S.wood-=fuel;L.wood+=fuel;p.raw-=n;if(p.raw<1e-9)p.raw=0;
        if(p.island)p.ready+=n;else S.grain+=n;L.cooked=p.island?Math.min(L.delivered,L.cooked+n):L.cooked+n;p.cooked+=n;p.turn+=n>0?dt*2.4:0;
        const batch=C?.rounds?.[p.s]?.at(-1);if(p.island&&ceremony&&batch)this.finishIslandRound(p.s,batch,p);
      }
      p.heat=clamp(p.heat+(p.lit?dt/2:-dt/8),0,1);
    }
    if (this.spits.some(p => p.gone)) this.spits = this.spits.filter(p => !p.gone);
  }
}
