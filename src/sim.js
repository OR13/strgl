// Headless simulation: no rendering, no DOM. Runs in the browser and in Node.
import { RULES as R, UNITS, BUILDINGS, TECH, TECH_IDS, GOOD, EVIL, canPay, pay, HEROES, REPAIR, HERO_LEVELS, XP, TAVERN, unique, recruitPct, WORKFORCE, ARMY_CAPS, GROUPS, reqOk, rival, MUSIC, JOBS, TRADES, LABELS, FACTIONS, SPELLS, MARKET, UPGRADES, UPGRADE_IDS, attackK, researchFor, researchTier, RESOURCES, GOD_POWERS, GOD_POWER_IDS, GOD, HOMES, WALL, FARM_YIELD } from './data.js';
import { W, H, MID, OPEN, TREE, WATER, ROCK, idx, inside, rng, makeMap, LANES, PLOTS, CAMPS, COURT, riverX, bankHalf, ISLE, DUEL_STANDS, courtCells, TOWN, GARDEN, FARM_PASTURE } from './map.js';
import { ISLAND_ROUNDS, Wildlife, SPIT } from './wildlife.js';
import { Social, PIG_RITUAL } from './social.js';
import { Pets } from './pets.js';
import { Civilians } from './civilians.js';
import { Naval, SHIPS } from './naval.js';
import {StableStock} from './stable-stock.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SOLDIERS = ['melee', 'pike', 'ranged', 'caster', 'wizard', 'heavy', 'bard'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DRILL_ORDER = ['pike', 'melee', 'ranged', 'caster', 'bard', 'wizard', 'heavy'];
export const FARM_STOCK=Object.freeze({chicken:[5,6],pig:[4,5]});
const ANIMAL_BOUND = FARM_PASTURE.radius; // how far, in cells, a farm animal may ever roam from the middle of its home farm
const SPACING = 0.72; // room one soldier needs in a fighting line
// Defending the town (planDefense). every: seconds between a side's looks; reach: how far from a building under attack
// soldiers answer the call; strike: how far past their own reach an enemy may stand and still count as at work on the
// building; per, extra, most: defenders asked for each attacker, plus a few, at most; calm: seconds without an attacker
// before the defenders are released to their drill, errand or wave.
export const DEFEND = { every: 0.5, reach: 20, strike: 1.5, per: 2, extra: 1, most: 8, calm: 2.5 };
// Watching a duel from the stands (planWatch). front: the front rank's distance from the stand's middle toward the
// isle; gap: the space between files and between ranks; files: files each side of the middle one; ranks: the most a
// stand lays out; spill: how far past the stand's own edge the rear ranks may stand when it is full.
export const DUEL_RITUAL = { min: 40, max: 180, tauntEvery: 2, feastMin: 24, rounds: ISLAND_ROUNDS, countdown: 8, diners: 2, crowd: .75, crowdHold: 75, workerMax: 2, workerInvite: 2.5 };
const DUEL_TAUNTS = 4; // purely abstract speech marks; no readable insults
const DUEL_PACE = [[1.15,-1.75],[2.25,0],[1.4,1.75],[.9,.20]]; // mirrored pacing around the duellists’ own half
export const WATCH = { front: 2.2, gap: 0.92, files: 3, ranks: 9, spill: 2.6 };
// Ground wears under real footsteps and grows back when left alone. res: wear cells per map cell. gain: wear per cell
// walked. fade, bare: share and flat amount regrown each second. tread: wear at which a cell counts as path, then road.
// pave: seconds of road-level traffic, net of quiet spells, after which a cell is laid with cobbles that stay for good.
export const WEAR = { res: 2, gain: 0.12, fade: 0.0035, bare: 0.0004, tread: [0.28, 0.6], pave: 90 }; // fade: worn tracks linger a while after the traffic stops, then grass over
// Farm trampling is purely visual; unlike soldier tread it cannot change
// pathfinding, harvest output, or lay roads. Sample actual grazing/walking
// positions sparsely and keep a bounded set of gradually recovering patches.
export const PASTURE_WEAR = { res:3, sample:.25, refresh:1, fade:.004, bare:.0009, cells:3200, manure:96, manureLife:100 };
export class PastureWear {
  constructor(){
    this.bytes=new Uint8Array(W*H*PASTURE_WEAR.res**2);
    this.patches=new Map();this.drops=[];this.clock=0;this.refresh=0;this.rev=0;
  }
  tick(sim,dt){
    const C=PASTURE_WEAR,K=C.res,WW=W*K;
    if((this.clock+=dt)<C.sample-1e-8)return;
    const elapsed=this.clock;this.clock=0;
    const plots=sim.plotMask();
    const legal=(x,z)=>{
      if(x<0||z<0||x>=W||z>=H)return false;
      const i=idx(x|0,z|0);return !plots[i]&&!sim.street[i]&&sim.open(x|0,z|0);
    };
    for(const a of sim.animals){
      if(a.hp===0||!legal(a.x,a.y))continue;
      const graze=!a.moving&&a.wait>0&&a.peck;
      if(!graze&&!a.moving)continue;
      const pig=a.kind==='pig',r=graze?(pig?.62:.43):(pig?.37:.27);
      const cx=a.x+(graze?Math.sin(a.dir)*.14:0),cz=a.y+(graze?Math.cos(a.dir)*.14:0);
      const gain=(graze?(pig?.31:.26):(pig?.13:.08))*elapsed;
      for(let j=Math.floor((cz-r)*K);j<=Math.floor((cz+r)*K);j++)for(let i=Math.floor((cx-r)*K);i<=Math.floor((cx+r)*K);i++){
        const x=(i+.5)/K,z=(j+.5)/K,d=Math.hypot(x-cx,z-cz);
        if(d>=r||!legal(x,z))continue;
        const key=j*WW+i,old=this.patches.get(key)||0;
        if(!old&&this.patches.size>=C.cells)continue;
        const weight=(1-d/r)**.72;
        this.patches.set(key,Math.min(1,old+gain*weight*(1-old*.65)));
      }
      // An accumulating meal produces a small deposit at the actual animal,
      // on an independent deterministic cycle. Never add a free resource.
      if(graze){
        a.grazed=(a.grazed||0)+elapsed;
        const target=5+(a.id*7%11)*.48;
        if(a.grazed>=target){
          a.grazed-=target;
          if(this.drops.length>=C.manure)this.drops.shift();
          this.drops.push({x:a.x,z:a.y,s:a.s,kind:a.kind,id:a.id,at:sim.time,life:C.manureLife});
        }
      }
    }
    if((this.refresh+=elapsed)<C.refresh-1e-8)return;
    const span=this.refresh;this.refresh=0;let changed=false;
    for(const [cell,val] of this.patches){
      const x=(cell%WW+.5)/K,z=((cell/WW|0)+.5)/K;
      const v=legal(x,z)?Math.max(0,val-(val*C.fade+C.bare)*span):0;
      const px=v>.002?Math.round(v*255):0;if(this.bytes[cell]!==px){this.bytes[cell]=px;changed=true;}
      if(v>.002)this.patches.set(cell,v);else {this.patches.delete(cell);this.bytes[cell]=0;}
    }
    this.drops=this.drops.filter(d=>sim.time-d.at<d.life&&legal(d.x,d.z));
    if(changed)this.rev++;
  }
}
// Stone streets are laid by hand, one tile at a time, outward from the civic square toward each finished building's
// door. secs: labour per tile, hammering; beat: seconds between hammer blows; keep: gatherers that must stay on the
// gold and wood after the crew is taken; giveUp, rest: a crew that cannot reach its tile goes back to gathering for a
// while. Each tile costs stone. Rural farms and lodges get dirt tracks; the keep has one paid central civic approach and four open gates.
export const PAVE = { secs: 3, beat: 0.6, keep: 3, giveUp: 25, rest: 12, stone: 1 }; // stone: paid per tile, only on completion
// The gold mine, gem mine and stone quarry, each its own 2x2 blocked site. work: seconds at the face per load; load: one
// trip's carry before the haul multiplier; least, most: the bounds on one load. Only a delivery at the keep credits anything.
// stoneWant: stock below which a town with streets waiting sends a quarryman; stonePlenty: stock at which quarrymen go
// back to gold and wood. gemsLow: a spare hand mines gems while the stock is below this.
export const MINING = { gold: { work: 2, load: 22 }, gems: { work: 3, load: 1.25, least: 1, most: 2 }, stone: { work: 2.4, load: 11, least: 10, most: 14 }, stoneWant: 8, stonePlenty: 30, gemsLow: 6 };
// Families contribute a small subsistence share directly; the rest grows into harvestable, finite farm stock.
export const FOOD_STORE = {reserve:48, decay:.025, reportEvery:20, stock:24, basket:10, ready:5, work:1.2, subsistence:.45, emergency:.65};
const STREETLESS = new Set(['keep', 'farm', 'lodge', 'mill', 'forestry', 'tower', 'dock','shipyard','navy','wall']); // mills and farms are rural; homes extend the paid civic street tree
// A building's numbers: a hall's or trade's from BUILDINGS, a small home's from HOMES (not a hall, so not in BUILDINGS).
export const SPEC = type => BUILDINGS[type] || (type === 'home' ? HOMES : type === 'wall' ? WALL : null);
// The town's halls and trades: every one has a lot fronting the streets. Lots of one footprint are interchangeable, and a
// purchased hall takes the free one nearest the drill square (see claimLot).
export const TOWN_LOTS = ['barracks', 'range', 'stable', 'tavern', 'fishery', 'pikehall', 'bakery', 'orchard', 'temple', 'academy', 'forge', 'armory', 'guild', 'market', 'musichall'];
// Between drills a soldier has business in town: first their own hall, then the places their trade takes them.
const HAUNTS = { bard: ['musichall', 'tavern', 'keep'], melee: ['barracks', 'forge', 'armory', 'tavern', 'farm', 'keep'], pike: ['pikehall', 'forge', 'armory', 'tavern', 'farm', 'tower'], ranged: ['range', 'mill', 'tavern', 'farm', 'tower', 'keep'],
  caster: ['temple', 'guild', 'farm', 'tavern', 'keep'], wizard: ['academy', 'guild', 'tavern', 'mill', 'keep'], heavy: ['stable', 'forge', 'farm', 'tavern', 'armory'], hero: ['keep', 'tavern', 'tower', 'forge'] };
// The attack upgrade (UPGRADES key) that strengthens each class's blows, its ordinary soldiers and its hero alike. Workers
// and musicians have none: workers are not soldiers, musicians carry no weapon.
const EDGE = {}; for (const k of UPGRADE_IDS) for (const t of UPGRADES[k].units || []) EDGE[t] = k;
const LEAVE = { from: 33, until: 15 }; // off duty while the next wave is between these many seconds away

// Reserve a small paid garrison during the opening, then a four-body reserve after a full army has been recruited.
// Long hauling routes leave fewer spare coins; avoid researching a whole town while its halls sit empty.
const MUSTER = { army: 4, after: R.armyCap, opening: 3 };
// Watch is a paced exhibition: build a living settlement first, contest the middle roads with real
// patrols, then lift the strategic siege limit. No price, damage, health or unlock rule is bypassed.
export const WATCH_DEVELOPMENT={min:780,max:1800,patrolHold:14,patrolPush:9,waveEvery:62,homeGoal:4,siegeArmy:9};
const WATCH_RESEARCH=['t1','l1','h1','m1','a1','t5','t6','t4','t8','t7','n1','n2','n3','n4','m4','h2','a3','a2','h3','m2','h4','t2','t3','m3','c1','c2'];

const START_TOWERS = [0,1]; // middle and northern approach posts; coastal and farther posts remain buildable
export const PIER = {wood:3,secs:1.8,boardWood:1,boardSecs:.9,dredgeWood:1,dredgeSecs:1.4};
const WORKER_COVER = 4.5; // local threat radius for workers, including the remote countryside
const ESCORT_BOOST = 0.3, ESCORT_MAX = 1.5; // a campaign worker who trails their wave hurries, never past 1.5x their own pace

export class Sim {
  // rates: gathering multiplier per side. human: side index the player picks for, or -1.
  constructor({ seed = 1, human = -1, rates = [1, 1], wildlife = true, startingHeroes = true, startingTowers = true, watchDevelopment = true } = {}) {
    this.startingTowers=startingTowers;this.watchEnabled=watchDevelopment;this.watchFinished=false;this.watchSiegeAt=null;
    this.rand = rng(seed); this.lean = rng(seed * 53 + 11); this.human = human; this.map = makeMap(seed); this.layout = this.map.layout; // lean: each AI town's field-arm preference, on its own dice
    this.time = 0; this.winner = -1; this.nextId = 1; this.version = 0;
    this.units = []; this.buildings = []; this.shots = []; this.fires = []; this.events = [];
    this.duel = { seat: [null, null], phase: 'idle', truce: false, challenge: null, nextChallenge: 12, waitSince: null };
    this.duelRand = rng(seed*173+8741); // the duel isle: one hero per side admitted (see stepDuel)
    this.block = new Int32Array(W * H);             // building id per cell
    this.pierBuilt=new Uint8Array(W*H); this.boardwalkBuilt=new Uint8Array(W*H); this.dredged=new Uint8Array(W*H);
    this.wood = new Map(); this.stumps = new Map(); this.saplings = new Map(); this.forestRev = 0;                          // lumber left per tree cell
    this.wear = new Float32Array(W * H * WEAR.res * WEAR.res); this.tread = new Uint8Array(W * H); this.paved = new Uint8Array(W * H); this.paveAge = new Uint16Array(W * H); this.wearRev = 0; this.wearT = 0; this.wfields = new Map();
    this.erand = rng(seed * 53 + 411); // errands roll their own dice
    this.animals = []; this.stableStock=new StableStock(this,seed); this.pasture=new PastureWear(); this.arand = rng(seed * 31 + 977); // farm animals wander on their own dice, so they never change a battle
    this.fields = new Map(); this.waveAt = R.waveFirst; this.waveNo = 0;
    this.social = new Social(this, seed); // friendships and feuds, on their own dice (see social.js)
    this.pets = new Pets(this, seed);     // dogs and cats, wolves and bats, on their own dice (see pets.js)
    this.civ = new Civilians(this, seed); // children at play, who hide from raids, on their own dice (see civilians.js)
    this.map.cells.forEach((c, i) => { if (c === TREE) this.wood.set(i, 70); });
    this.sides = [0, 1].map(s => ({
      s, gold: R.startGold, wood: R.startWood, grain: R.startFood, gems: R.startGems, stone: R.startStone, rate: rates[s]*(s===GOOD?1.075:1), tech: new Set(), goal: null,
      food: 0, cap: 0, kills: 0, lost: 0, losses: {}, heroRecruitments: {}, recruited: 0, built: new Set(), razed: 0, spellAt: 0, think: 0.3 * s, picks: 0, duelWins: 0, // duelWins: rival heroes slain alone on the duel isle
      powerAt: {}, casts: 0, // powerAt: when each god power (GOD_POWERS) is ready again, in sim seconds; casts: successful casts

      econ: { baked: 0, served: 0, eaten: 0, picked: 0, fruit: 0, trades: 0, made: 0, used: 0, lost: 0, caught: 0, landed: 0, fishFood: 0, fishLost: 0, grown:0, subsistence:0, harvestDelivered:0, harvestLost:0, spoiled:0, gathered:{} }, trade: null, tradeAt: 0, ups: {}, // ups: levels bought of each local upgrade (UPGRADES) // trade: the one open barter order // the staffed buildings' ledger: what was made, delivered and lost on the way
      mine: { id: -1 - s, kind: 'gold', x: this.layout.mine[s][0], y: this.layout.mine[s][1], w: 2, h: 2 },
      gemMine: { id: -3 - s, kind: 'gem', x: this.layout.gemMine[s][0], y: this.layout.gemMine[s][1], w: 2, h: 2 },
      stoneMine: { id: -5 - s, kind: 'stone', x: this.layout.stoneMine[s][0], y: this.layout.stoneMine[s][1], w: 2, h: 2 }, court: this.layout.court[s],
      plan: this.makePlan(s),
    }));
    for (const S of this.sides) for (const M of [S.mine, S.gemMine, S.stoneMine]) for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) this.block[idx(M.x + x, M.y + y)] = M.id;
    for (const S of this.sides) {
      S.keep = this.place(S.s, 'keep', 0, true);
      this.place(S.s, 'farm', 0, true);
      // The two open land crossings each begin with a completed forward post. Coastal and farther posts remain buildable.
      if(startingTowers)for(const slot of START_TOWERS)this.place(S.s,'tower',slot,true);
      for (let i = 0; i < 5; i++) this.spawn(S.s, 'worker', S.keep);
      if(startingHeroes)this.spawn(S.s,'champion',S.keep,true); // one free founding champion; every replacement follows normal rules
      S.food=5+(startingHeroes?UNITS.champion.food:0); S.cap=BUILDINGS.keep.food+BUILDINGS.farm.food;
    }
    this.planStreets();
    this.planGateStalls();
    this.camps=CAMPS.map((c,i)=>({...c,id:i,cleared:false}));
    for(const c of this.camps) for(let i=0;i<(c.type==='troll'?2:3);i++) this.spawnCreep(c,i);
    this.naval=new Naval(this);
    this.wild = wildlife ? new Wildlife(this, seed) : null; // deer, rabbits, birds and fish: see wildlife.js
  }

  spawnCreep(c,i){
    const d=UNITS[c.type],x=c.x+(i-1)*.75,y=c.y+(i%2)*.65;
    this.units.push({id:this.nextId++,s:2,type:c.type,x,y,px:x,py:y,hp:d.hp,max:d.hp,r:d.r,cd:this.rand(),dir:0,look:0,jit:0,jit2:0,camp:c,hx:x,hy:y,moving:0,swing:0,flash:0,state:'camp',born:this.time});
  }
  tavern(s){return this.buildings.find(b=>b.s===s&&b.type==='tavern'&&b.done&&b.hp>0)||null;}
  // The side's finished, standing hunting lodge, or null: not while it is a building site, not once it has fallen.
  // hasLodge() is the one predicate anything that needs a lodge asks: wildlife.js sends no hunter out without it.
  lodge(s){return this.buildings.find(b=>b.s===s&&b.type==='lodge'&&b.done&&b.hp>0)||null;}
  hasLodge(s){return !!this.lodge(s);}
  finished(s,type){return this.buildings.find(b=>b.s===s&&b.type===type&&b.done&&b.hp>0)||null;} // the side's finished, standing building of a type
  // The doorstep: the middle of the open cell in front of a building's entrance, for the types that declare one.
  heroBusy(s,type){return this.units.some(u=>u.s===s&&u.type===type&&u.hp>0)||this.buildings.some(b=>b.s===s&&b.hp>0&&(b.train===type||b.next===type));} // living, in training or queued: never two at once
  // A hero is recruited only through an operational tavern, after enough of their class have fallen, one at a time.
  heroAvailable(s,type){const S=this.sides[s],h=HEROES[type];return !!h&&!!this.tavern(s)&&(S.losses[h.class]||0)>=h.losses*((S.heroRecruitments[type]||0)+1)&&!this.heroBusy(s,type);}
  heroK(u,k){return 1+HERO_LEVELS[k]*((u.level||1)-1);}
  gainXp(h,n){
    if(!h||h.hp<=0||!HEROES[h.type]||n<=0)return;
    const L=HERO_LEVELS.xp;h.xp=Math.min(L[L.length-1],h.xp+n);
    while(h.level<L.length&&h.xp>=L[h.level]){h.level++;const max=this.maxHp(h.s,h.type)*this.heroK(h,'hp');h.hp+=max-h.max;h.max=max;this.emit('level',{s:h.s,unit:h.type,level:h.level,x:h.x,y:h.y});}
  }

  emit(type, data) { if (this.events.length < 400) this.events.push({ type, ...data }); }
  has(s, t) { return this.sides[s].tech.has(t); }

  completed(s, type) { return this.buildings.some(b => b.s === s && b.type === type && b.done && b.hp > 0); }
  active(s, id) { return this.has(s,id) && (!TECH[id].building || this.completed(s,TECH[id].building)); }

  // ---------- stats ----------
  // Research effects are gated by completed infrastructure.
  maxHp(s,type) { return UNITS[type].hp * (s===GOOD && ['melee','pike','heavy'].includes(type) ? 1.1 : 1) * (type !== 'worker' && this.active(s,'a2') ? 1.35 : 1) * (type !== 'worker' ? this.upK(s,'armory') : 1); }
  buildingHp(s,type) { return SPEC(type).hp * (this.active(s,'t3') ? 1.5 : 1); }
  dmg(u) {
    let d=UNITS[u.type].dmg*this.heroK(u,'dmg')*this.edgeK(u.s,u.type);
    if (this.active(u.s,'a1') && ['melee','pike','heavy'].includes(u.type)) d*=1.4;
    if (this.active(u.s,'h3') && u.type==='ranged') d*=1.3;
    if (u.curse > this.time) d*=1-SPELLS.curse.cut; // an Evil hex or signature weakens this soldier's blows for a moment
    return d*this.social.power(u);
  }
  range(u) { return UNITS[u.type].range + (u.type==='ranged' && this.active(u.s,'h3') ? 1 : 0); }
  cooldown(u) { return UNITS[u.type].cd / (u.type!=='worker' && this.active(u.s,'c1') ? 1.2 : 1); }

  // 'owned', 'excluded' (its group's other option is owned: never buyable this battle), 'locked', 'ready' or 'saving'.
  techState(s,id) {
    const S=this.sides[s], t=researchFor(s,id);
    if (S.tech.has(id)) return 'owned';
    if (rival(S.tech,id)) return 'excluded';
    return !t.req.every(r=>reqOk(k=>S.tech.has(k),r)) || (t.after && !S.built.has(t.after)) ? 'locked' : canPay(S,t.cost) ? 'ready' : 'saving';
  }
  forfeit(s,id) { return rival(this.sides[s].tech,id); } // the owned option that rules `id` out, or null
  // A unit or building the town gave up with an exclusive choice: the forfeited option's building and the unit it trains.
  forfeitedUnit(s,type) { for (const g of Object.values(GROUPS)) for (const [id,unit] of Object.entries(g.options)) if (unit===type && this.forfeit(s,id)) return this.forfeit(s,id); return null; }
  forfeitedBuilding(s,type) { for (const g of Object.values(GROUPS)) for (const id in g.options) if (TECH[id].building===type && this.forfeit(s,id)) return this.forfeit(s,id); return null; }
  buyTech(s,id) {
    if (this.winner>=0 || !TECH[id] || this.techState(s,id)!=='ready') return false;
    const S=this.sides[s];
    if (!pay(S,researchFor(s,id).cost)) return false;
    S.tech.add(id); S.picks++;
    if (id==='c2') S.spellAt=this.time+5;
    this.emit('tech',{s,id});
    return true;
  }
  // Upgrades bought at one building (its radial menu), in graph order.
  localTech(type) { return TECH_IDS.filter(id=>TECH[id].at===type); }
  // The player's purchase path: only at that side's own finished, standing building that hosts the upgrade.
  hostOk(s,b,id) { return !!b && !!TECH[id] && b.s===s && b.done && b.hp>0 && TECH[id].at===b.type && this.buildings.includes(b); }
  buyAt(s,b,id) {
    if(typeof id==='string'&&id.startsWith('ship:'))return this.winner<0&&!!b&&b.s===s&&b.type==='shipyard'&&b.done&&b.hp>0&&this.buildings.includes(b)&&this.naval.order(s,id.slice(5));
    if (typeof id === 'string' && id.startsWith('hero:')) return !!HEROES[id.slice(5)] && this.recruit(s, b, id.slice(5), true); // the same route, rules and price as the AI's
    if (typeof id === 'string' && id.startsWith('trade:')) return this.tradeState(s, id.slice(6)) === 'pending' ? !!b && b.s === s && b.type === 'market' && this.cancelTrade(s) : this.orderTrade(s, b, id.slice(6));
    if (typeof id === 'string' && id.startsWith('up:')) return this.buyUpgrade(s, b, id.slice(3)); // one level, the same route and price as the AI's
    return this.hostOk(s,b,id) && this.buyTech(s,id);
  }
  // Something worth an exclamation mark: an upgrade at this finished building the side can buy right now.
  canUpgrade(s,b) { return !!b && b.s===s && b.done && b.hp>0 && (this.localTech(b.type).some(id=>this.techState(s,id)==='ready') || UPGRADE_IDS.some(k=>UPGRADES[k].at===b.type&&this.upState(s,k)==='ready') || this.offers(b.type).some(id=>(id.startsWith('hero:')||id.startsWith('ship:'))&&this.offer(s,b,id).st==='ready')); }

  // ---------- local upgrades (UPGRADES) ----------
  // Levels bought, and the level in force: an effect counts only while a finished building of its kind stands.
  upBought(s, key) { const S = this.sides[s], n = S && S.ups[key]; return Number.isSafeInteger(n) && n > 0 ? n : 0; }
  upLevel(s, key) { const n = this.upBought(s, key); return n && this.completed(s, UPGRADES[key].at) ? n : 0; }
  upK(s, key) { return 1 + UPGRADES[key].k * this.upLevel(s, key); } // "k more per level"; the capped upgrades only (max levels)
  upCut(s, key) { return Math.max(0, 1 - UPGRADES[key].k * this.upLevel(s, key)); } // "k less per level", for times
  // The attack upgrade's factor on a soldier's or hero's blows: finite and below 1 + ATTACK.max at any level.
  edgeK(s, type) { const k = EDGE[type]; return k && (s === GOOD || s === EVIL) ? attackK(this.upLevel(s, k)) : 1; }
  // The price of the next level: `cost` plus stepPct percent per level owned, at most maxPct percent; whole numbers.
  upCost(s, key) {
    const U = UPGRADES[key], pct = Math.min(U.maxPct, 100 + U.stepPct * this.upBought(s, key)), c = {};
    for (const r of RESOURCES) if (U.cost[r]) c[r] = Math.ceil(U.cost[r] * pct / 100 - 1e-9);
    return c;
  }
  // 'owned' (every level on offer bought), 'excluded' (its classes given up with an exclusive choice), 'locked'
  // (research missing), 'ready' or 'saving'.
  upState(s, key) {
    const U = UPGRADES[key], S = this.sides[s]; if (!U) return 'locked';
    const n = this.upBought(s, key);
    if (U.max != null && n >= U.max) return 'owned';
    if (U.units && U.units.every(t => this.forfeitedUnit(s, t))) return 'excluded';
    if (!U.req.every(r => reqOk(k => S.tech.has(k), r)) || !Number.isSafeInteger(n + 1)) return 'locked';
    return canPay(S, this.upCost(s, key)) ? 'ready' : 'saving';
  }
  // The one paid way to raise an upgrade: at the side's own finished, standing building that hosts it, one level per
  // call, the price debited once. A refused call charges nothing.
  buyUpgrade(s, b, key) {
    const U = UPGRADES[key];
    if (this.winner >= 0 || !U || !b || b.s !== s || !b.done || b.hp <= 0 || b.type !== U.at || !this.buildings.includes(b) || this.upState(s, key) !== 'ready') return false;
    const S = this.sides[s], n = this.upBought(s, key) + 1;
    if (!pay(S, this.upCost(s, key))) return false;
    S.ups[key] = n; this.emit('upgrade', { s, id: 'up:' + key, level: n, x: this.cx(b), y: this.cy(b) });
    return true;
  }
  // With nothing left to research, an AI town spends what it can spare on local upgrades, cheapest first, keeping enough
  // back to keep recruiting.
  aiUpgrade(s) {
    const S = this.sides[s], keep = { gold: 220, wood: 140, gems: 1 }, worth = c => (c.gold || 0) + (c.wood || 0) + (c.grain || 0) + 50 * (c.gems || 0);
    const pick = UPGRADE_IDS.filter(k => this.upState(s, k) === 'ready' && this.finished(s, UPGRADES[k].at)).map(k => [k, this.upCost(s, k)])
      .filter(([, c]) => ['gold', 'wood', 'gems'].every(r => S[r] - (c[r] || 0) >= keep[r])).sort((a, b) => worth(a[1]) - worth(b[1]))[0];
    return !!pick && this.buyUpgrade(s, this.finished(s, UPGRADES[pick[0]].at), pick[0]);
  }
  makePlan(s=GOOD) {
    // The lodge is worth most while a young town is short of food, so it is every plan's first step (no dice rolled for it).
    // Six dice, as many as there were root upgrades before the field-arm choice, so a seed still plays out its battlefield.
    const dice=[0,1,2,3,4,5].map(()=>this.rand());
    const roots=TECH_IDS.filter(k=>!researchFor(s,k).req.length&&k!=='l1').map((k,i)=>[k,dice[i]+(['h1','m1','t1'].includes(k)?.4:0)]).sort((a,b)=>a[1]-b[1]).map(a=>a[0]);
    roots.unshift('l1');
    const rest=TECH_IDS.filter(k=>!roots.includes(k));
    // The viable coastal branch must not wait behind every mutually exclusive late-game upgrade.
    // Preserve military priority in aiTech; open fishing after the first town/economy steps.
    const coast=['t7','n1','n2','n3','n4'], land=rest.filter(k=>!coast.includes(k));
    const split=Math.min(4,land.length);
    const plan=[...roots,...land.slice(0,split),...coast,...land.slice(split)];
    if (this.lean()<.5) { const i=plan.indexOf('h2'), j=plan.indexOf('a3'); [plan[i],plan[j]]=[plan[j],plan[i]]; } // which field arm this town leans to
    return plan;
  }
  // An AI town settles an exclusive group by watching the enemy: cavalry on the other side calls for pikes; otherwise
  // its own plan's earlier option. Until the purchase it may still change its mind; afterwards the choice is final.
  aiPick(s,g) {
    const S=this.sides[s], opts=Object.keys(GROUPS[g].options), mine=opts.find(o=>S.tech.has(o)); if (mine) return mine;
    if (g==='field') { const foe=1-s, cav=this.sides[foe].tech.has('a3')||this.units.some(u=>u.s===foe&&u.type==='heavy'&&u.hp>0); if (cav) return 'h2'; }
    return opts.slice().sort((a,b)=>S.plan.indexOf(a)-S.plan.indexOf(b))[0];
  }
  watchingTown() { return this.watchEnabled&&this.human===-1; }
  watchingDevelopment() {
    return this.watchingTown()&&!this.watchFinished&&this.time<WATCH_DEVELOPMENT.max;
  }
  decisiveWatchSiege(){return this.watchingTown()&&this.watchFinished&&this.time-this.watchSiegeAt>240;}
  watchResearch(S) {
    const ids=[...new Set([...WATCH_RESEARCH,...S.plan])];
    const field=this.aiPick(S.s,'field');
    return ids.find(id=>TECH[id]&&(!TECH[id].group||id===field)&&this.finished(S.s,TECH[id].at)&&['ready','saving'].includes(this.techState(S.s,id)))||null;
  }
  watchCivicUpgrade(S) {
    // Once the mill is available invest in the first efficiency level, then research broadly.
    // After the graph is complete, buy one level per obtainable building before stacking repeated attack levels.
    const candidates=this.upBought(S.s,'mill')===0?['mill']:this.watchResearch(S)?[]:UPGRADE_IDS.filter(k=>this.upBought(S.s,k)===0);
    for(const k of candidates){
      const b=this.finished(S.s,UPGRADES[k].at),cost=this.upCost(S.s,k);
      if(b&&this.upState(S.s,k)==='ready'&&S.gold-(cost.gold||0)>=30&&S.wood-(cost.wood||0)>=18)
        return this.buyUpgrade(S.s,b,k);
    }
    return false;
  }
  watchHomeWanted(S) {
    return this.watchingDevelopment()&&this.time>=Math.max(HOMES.warm,S.homeAt||0)&&S.tech.size>=2&&
      this.buildings.filter(b=>b.s===S.s&&b.type==='home'&&b.hp>0).length<Math.min(WATCH_DEVELOPMENT.homeGoal,this.homeAllowance(S.s))&&
      !this.buildings.some(b=>b.s===S.s&&b.hp>0&&!b.done&&b.type!=='wall');
  }
  watchReady() {
    return this.sides.every(S=>TECH_IDS.every(id=>S.tech.has(id)||this.forfeit(S.s,id))&&
      TECH_IDS.every(id=>!S.tech.has(id)||!TECH[id].building||this.completed(S.s,TECH[id].building))&&
      UPGRADE_IDS.filter(k=>this.completed(S.s,UPGRADES[k].at)&&this.upState(S.s,k)!=='excluded').every(k=>this.upBought(S.s,k)>0));
  }
  aiTech(s) {
    const S=this.sides[s];
    if (!this.completed(s,'barracks') || S.wants || S.muster || this.buildings.some(b=>b.s===s&&b.type!=='wall'&&!b.done&&!(b.type==='home'&&b.accessDoor!=null&&!this.streetReady(b)&&b.progress>=.9))) return; // a cottage waiting on its street must not block all further research
    if(this.watchingTown()){
      if(this.watchGalleySaving(S))return;
      if(this.watchCivicUpgrade(S))return;
      const id=this.watchResearch(S);if(id){if(this.techState(s,id)==='ready')this.buyTech(s,id);return;}
      if(UPGRADE_IDS.some(k=>this.completed(s,UPGRADES[k].at)&&this.upBought(s,k)===0&&!['excluded','locked'].includes(this.upState(s,k))))return;
      this.aiUpgrade(s);return;
    }
    // With the class caps a town's army can only be as big as the classes it can train. While those caps add up to less
    // than the army cap, research that raises a new training building moves up, behind the plan's opening step only (a
    // locked one is simply skipped).
    const trains=id=>TECH[id].building&&SOLDIERS.some(t=>UNITS[t].building===TECH[id].building&&this.roleAllowed(s,t));
    const room=SOLDIERS.filter(t=>this.roleAllowed(s,t)&&(UNITS[t].building==='barracks'||TECH_IDS.some(id=>TECH[id].building===UNITS[t].building&&S.tech.has(id)))).reduce((n,t)=>n+ARMY_CAPS[t],0);
    // Complete the resource mill immediately after the opening lodge: this is a paid investment in long hauls.
    const tail=S.plan.slice(1),economy=tail.filter(id=>id==='t1'),rest=tail.filter(id=>id!=='t1');
    const plan=room<R.armyCap?[S.plan[0],...economy,...rest.filter(trains),...rest.filter(id=>!trains(id))]:[S.plan[0],...economy,...rest];
    for (const id of plan) {
      if (TECH[id].group && this.aiPick(s,TECH[id].group)!==id) continue;
      const st=this.techState(s,id); if(st==='ready') { this.buyTech(s,id); return; } if(st==='saving') return;
    }
    this.aiUpgrade(s);
  }

  // ---------- geometry & navigation ----------
  rect(e) { return e.w ? e : null; }
  dist(u, t) { // from unit centre to target edge
    if (t.w) { const dx = Math.max(t.x - u.x, 0, u.x - t.x - t.w), dy = Math.max(t.y - u.y, 0, u.y - t.y - t.h); return Math.hypot(dx, dy) - u.r; }
    return Math.hypot(t.x - u.x, t.y - u.y) - u.r - t.r;
  }
  door(b) { const offset = SPEC(b.type).door; if (offset) return { x: b.x + offset[0], y: b.y + offset[1], r: 0 }; return { x: b.x + b.w / 2, y: b.y + b.h + 0.5, r: 0 }; } // every building's door is in its south wall; this is the ground just outside it
  cx(t) { return t.w ? t.x + t.w / 2 : t.x; }
  cy(t) { return t.h ? t.y + t.h / 2 : t.y; }
  open(x, y) { if (!inside(x, y)) return false; const i = idx(x, y); return (this.map.cells[i] === OPEN || this.pierBuilt[i]===1) && !this.block[i]; }
  changed() { this.version++; this.fields.clear(); this.wfields.clear(); this.regions = null; }

  // Connected regions of walkable ground, rebuilt when the map changes. Two cells can reach each other only inside one region.
  region() {
    if (this.regions) return this.regions;
    const c = this.regions = new Int16Array(W * H).fill(-1); let n = 0;
    for (let s = 0; s < W * H; s++) if (c[s] < 0 && this.open(s % W, (s / W) | 0)) {
      const q = [s]; c[s] = n;
      while (q.length) {
        const i = q.pop(), x = i % W, y = (i / W) | 0;
        for (let k = 0; k < 8; k++) {
          const [dx, dy] = DIRS[k], nx = x + dx, ny = y + dy;
          if (!this.open(nx, ny) || (k > 3 && !(this.open(x + dx, y) && this.open(x, y + dy)))) continue;
          const j = idx(nx, ny); if (c[j] < 0) { c[j] = n; q.push(j); }
        }
      }
      n++;
    }
    this.mainRegion = c[idx(LANES[1][0][0] | 0, LANES[1][0][1] | 0)];
    return c;
  }
  regionAt(x, y) { // region of a point; someone standing on blocked ground counts as the open ground beside them
    const c = this.region(); x |= 0; y |= 0;
    if (this.open(x, y)) return c[idx(x, y)];
    for (const [dx, dy] of DIRS) if (this.open(x + dx, y + dy)) return c[idx(x + dx, y + dy)];
    return -1;
  }
  // Can u ever strike t? Already in range, or ground beside the target connects to where u stands.
  reachable(u, t) {
    if (this.dist(u, t) <= this.range(u)) return true;
    const c = this.regionAt(u.x, u.y); if (c < 0) return true;
    if (!t.w) { const k = this.regionAt(t.x, t.y); return k < 0 || k === c; }
    const R = this.region();
    for (let y = t.y - 1; y <= t.y + t.h; y++) for (let x = t.x - 1; x <= t.x + t.w; x++) if (this.open(x, y) && R[idx(x, y)] === c) return true;
    return false;
  }

  // Distance field outward from a set of cells; shared by everyone heading there.
  // worn: a trodden cell is a little cheaper to cross, so those going about their business keep to existing paths
  // where that costs them at most a quarter more walking. Soldiers marching or fighting always take the plain field.
  _edgeMask() {
    const e = this._edges;
    if (e && e.version === this.version) return e;
    const N = W * H, pass = new Uint8Array(N), mask = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pass[idx(x, y)] = this.open(x, y) ? 1 : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y), ea = x < W - 1 && pass[i + 1], wa = x > 0 && pass[i - 1], sa = y < H - 1 && pass[i + W], na = y > 0 && pass[i - W];
      mask[i] = (ea ? 1 : 0) | (wa ? 2 : 0) | (sa ? 4 : 0) | (na ? 8 : 0) | (ea && sa && pass[i + W + 1] ? 16 : 0) | (ea && na && pass[i - W + 1] ? 32 : 0) | (wa && sa && pass[i + W - 1] ? 64 : 0) | (wa && na && pass[i - W - 1] ? 128 : 0);
    }
    return (this._edges = { version: this.version, mask, off: [1, -1, W, -W, W + 1, 1 - W, W - 1, -W - 1] });
  }
  field(key, seeds, worn = false) {
    const cache = worn ? this.wfields : this.fields, T = this.tread;
    let f = cache.get(key);
    if (f) return f;
    if (cache.size > 160) cache.clear();
    const { mask, off } = this._edgeMask();
    f = new Int32Array(W * H).fill(1e9);
    const buckets = [[]];
    for (const i of seeds) { f[i] = 0; buckets[0].push(i); }
    for (let d = 0; d < buckets.length; d++) {
      const b = buckets[d]; if (!b) continue;
      for (const i of b) {
        if (f[i] !== d) continue;
        const bits = mask[i];
        for (let k = 0; k < 8; k++) {
          if (!(bits & (1 << k))) continue;
          const j = i + off[k], nd = d + (k > 3 ? 14 : 10) - (worn ? T[j] * (k > 3 ? 1.5 : 1) | 0 : 0);
          if (nd < f[j]) { f[j] = nd; (buckets[nd] ||= []).push(j); }
        }
      }
    }
    cache.set(key, f);
    return f;
  }
  fieldTo(t, worn = false) {
    if (t.w) {
      const seeds = [];
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) seeds.push(idx(t.x + x, t.y + y));
      return this.field('b' + t.id, seeds, worn);
    }
    const i = idx(clamp(t.x | 0, 0, W - 1), clamp(t.y | 0, 0, H - 1));
    return this.field(i, [i], worn);
  }
  clearLine(u, x, y, cornerSafe = false) {
    const n = Math.ceil(Math.hypot(x - u.x, y - u.y) * 2.5);
    if(!cornerSafe){ // Preserve the existing fast path for all non-formation movement.
      for(let i=1;i<=n;i++)if(!this.open((u.x+(x-u.x)*i/n)|0,(u.y+(y-u.y)*i/n)|0))return false;
      return true;
    }
    let px=u.x|0,py=u.y|0;
    for (let i = 1; i <= n; i++) {
      const nx=(u.x+(x-u.x)*i/n)|0,ny=(u.y+(y-u.y)*i/n)|0;
      if(!this.open(nx,ny))return false;
      // Formation movement must agree with the field's no-corner-cut rule.
      // Sampling the destination cell alone may miss both obstructed side cells
      // of a diagonal crossing; axis-separated shift then cannot move at all.
      if(nx!==px&&ny!==py&&(!this.open(nx,py)||!this.open(px,ny)))return false;
      px=nx;py=ny;
    }
    return true;
  }
  steer(u, x, y, dt) {
    const dx = x - u.x, dy = y - u.y, d = Math.hypot(dx, dy);
    if (d < 0.02) return;
    const v = Math.min(d, this.speed(u) * dt);
    this.shift(u, dx / d * v, dy / d * v);
    u.dir = Math.atan2(dx, dy); u.moving = 2;
  }
  shift(u, dx, dy) {
    const stuck = !this.open(u.x | 0, u.y | 0);
    if (stuck || this.open((u.x + dx) | 0, u.y | 0)) u.x = clamp(u.x + dx, 0.3, W - 0.3);
    if (stuck || this.open(u.x | 0, (u.y + dy) | 0)) u.y = clamp(u.y + dy, 0.3, H - 0.3);
  }
  walk(u, f, dt, wide = false) {
    const x = u.x | 0, y = u.y | 0, here = f[idx(x, y)];
    // A soldier who has got nowhere for a while is likely pressed against comrades standing and fighting. Cells they
    // hold are passed over for the best free one, even a step uphill when every way down is held, so the soldier files
    // around the firing line rather than shoving into it on the spot, and keeps doing so for a moment after getting
    // going so as not to turn straight back in.
    if (u.type !== 'worker' && u.still > 0.6) u.round = this.time + 1.5;
    const held = this.time < (u.round || 0) ? this.units.filter(a => a !== u && a.s === u.s && a.anchor && a.hp > 0 && Math.abs(a.x - u.x) < 2.5 && Math.abs(a.y - u.y) < 2.5) : null;
    let best = here, bx = -1, by = -1, free = here + 15, fx = -1, fy = -1;
    for (let k = 0; k < 8; k++) {
      const [dx, dy] = DIRS[k], nx = x + dx, ny = y + dy;
      if (!inside(nx, ny) || (k > 3 && !(this.open(nx, y) && this.open(x, ny)))) continue;
      const v = f[idx(nx, ny)];
      if (v < best) { best = v; bx = nx; by = ny; }
      if (held?.length && v < free) {
        const sx = nx + 0.5 - u.x, sy = ny + 0.5 - u.y;
        const blocked = held.some(a => {
          const ax = a.x - u.x, ay = a.y - u.y;
          const t = Math.min(1, (ax * sx + ay * sy) / (sx * sx + sy * sy));
          // An overlapping soldier can step away, but never steer deeper into the held body.
          return t > 0 && (ax - t * sx) ** 2 + (ay - t * sy) ** 2 < (u.r + a.r) ** 2;
        });
        if (!blocked) { free = v; fx = nx; fy = ny; }
      }
    }
    if (bx < 0) return;
    if (fx >= 0) return this.steer(u, fx + 0.5, fy + 0.5, dt);
    if (wide && best > 0 && u.type !== 'worker') { // soldiers hold their own file across the road's width
      const px = -(by - y), py = bx - x, n = Math.hypot(px, py);
      for (const off of [u.jit * 4, u.jit * 2]) {
        const tx = bx + 0.5 + px / n * off, ty = by + 0.5 + py / n * off;
        if (this.open(tx | 0, ty | 0) && f[idx(tx | 0, ty | 0)] <= here && this.clearLine(u, tx, ty)) return this.steer(u, tx, ty, dt);
      }
    }
    const j = best > 0 ? u.jit : 0;
    this.steer(u, bx + 0.5 + j, by + 0.5 + (best > 0 ? u.jit2 : 0), dt);
  }
  approach(u, t, dt, worn = u.type === 'worker') { // workers at their chores keep to the paths
    const x = this.cx(t), y = this.cy(t);
    if (!t.w && Math.hypot(x - u.x, y - u.y) < (worn ? 2.5 : 7) && this.clearLine(u, x, y)) this.steer(u, x, y, dt);
    else this.walk(u, this.fieldTo(t, worn), dt);
  }

  // ---------- attack positions ----------
  // Places to stand around a target, one body apart, as offsets from its centre. Rank 0 is the fighting line. Melee
  // ranks queue outward behind it; ranged ranks step inward so every rank can still shoot.
  ring(u, t, rank) {
    const reach = this.range(u), far = reach >= 2, sp = SPACING;
    const D = u.r + (far ? Math.max(1.2, reach * 0.85 - rank * sp) : reach * 0.7 + rank * sp), out = [];
    if (!t.w) {
      const R = D + t.r, n = Math.max(3, Math.floor(6.283 * R / sp));
      for (let i = 0; i < n; i++) out.push([Math.cos(i * 6.283 / n) * R, Math.sin(i * 6.283 / n) * R]);
      return out;
    }
    const hw = t.w / 2, hh = t.h / 2, nx = Math.max(1, Math.round(t.w / sp)), ny = Math.max(1, Math.round(t.h / sp)), nc = Math.floor(1.571 * D / sp);
    for (let i = 0; i < nx; i++) { const x = -hw + (i + 0.5) * t.w / nx; out.push([x, -hh - D], [x, hh + D]); }
    for (let i = 0; i < ny; i++) { const y = -hh + (i + 0.5) * t.h / ny; out.push([-hw - D, y], [hw + D, y]); }
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let i = 0; i < nc; i++) { const a = (i + 0.5) * 1.571 / nc; out.push([sx * (hw + Math.cos(a) * D), sy * (hh + Math.sin(a) * D)]); }
    return out;
  }
  // Claim the nearest free, walkable, reachable position. Claims are per target, so attackers surround it instead of
  // all heading for the same point. Returns null when three ranks are full or nothing is reachable.
  pickSlot(u, t) {
    const claims = [], cx = this.cx(t), cy = this.cy(t), c = this.regionAt(u.x, u.y), R = this.region(), old = u.slot && u.slot.t === t ? u.slot : null;
    for (const a of this.units) if (a !== u && a.s === u.s && a.hp > 0 && a.slot && a.slot.t === t) claims.push(a.slot);
    for (let rank = 0; rank < 3; rank++) {
      let best = null, bd = 1e9;
      for (const [ox, oy] of this.ring(u, t, rank)) {
        const x = cx + ox, y = cy + oy;
        if (!this.open(x | 0, y | 0) || (c >= 0 && R[idx(x | 0, y | 0)] !== c)) continue;
        if (claims.some(k => Math.abs(k.ox - ox) < SPACING * 0.85 && Math.abs(k.oy - oy) < SPACING * 0.85 && Math.hypot(k.ox - ox, k.oy - oy) < SPACING * 0.85)) continue;
        const d = Math.hypot(x - u.x, y - u.y) - (old && old.rank === rank && Math.hypot(old.ox - ox, old.oy - oy) < 0.05 ? 0.6 : 0); // prefer the one already held
        if (d < bd) { bd = d; best = { t, ox, oy, rank }; }
      }
      if (best) return u.slot = best;
    }
    return u.slot = null;
  }
  toSlot(u, t, dt) {
    const x = this.cx(t) + u.slot.ox, y = this.cy(t) + u.slot.oy, d = Math.hypot(x - u.x, y - u.y);
    if (d < 0.08) return;
    if (d > 5) return this.approach(u, t, dt);
    if (this.clearLine(u, x, y)) this.steer(u, x, y, dt); else this.walk(u, this.fieldTo({ x, y }), dt);
  }
  // Someone who slipped into a pocket cut off from the roads walks straight back out.
  rescue(u, dt) {
    const R = this.region(), x0 = u.x | 0, y0 = u.y | 0; let best = null, bd = 1e9;
    for (let y = y0 - 5; y <= y0 + 5; y++) for (let x = x0 - 5; x <= x0 + 5; x++) if (this.open(x, y) && R[idx(x, y)] === this.mainRegion) {
      const d = Math.hypot(x + 0.5 - u.x, y + 0.5 - u.y); if (d < bd) { bd = d; best = [x + 0.5, y + 0.5]; }
    }
    if (!best) return false;
    const v = Math.min(bd, this.speed(u) * dt);
    u.x += (best[0] - u.x) / bd * v; u.y += (best[1] - u.y) / bd * v; u.dir = Math.atan2(best[0] - u.x, best[1] - u.y); u.moving = 2;
    return true;
  }

  // ---------- creation ----------
  spawn(s, type, from, opening=false) {
    const founding=opening&&this.time===0&&type==='champion'&&from===this.sides[s].keep;
    if(!from.done||(!founding&&from.type!==UNITS[type].building)||this.forfeitedUnit(s,type))return null;
    if(HEROES[type]&&(this.units.some(u=>u.s===s&&u.type===type&&u.hp>0)||(!founding&&(from.train!==type||(this.sides[s].losses[HEROES[type].class]||0)<HEROES[type].losses))))return null;
    const m = this.maxHp(s, type), a = this.rand() * 6.28;
    let x = this.cx(from), y = this.cy(from);
    if (from.w) for (let i = 0, d = Math.max(from.w, from.h) / 2 + 0.6; i < 24; i++) {
      const ax = this.cx(from) + Math.cos(a + i) * (d + i * 0.05), ay = this.cy(from) + Math.sin(a + i) * (d + i * 0.05);
      if (this.open(ax | 0, ay | 0)) { x = ax; y = ay; break; }
    }
    const u = { id: this.nextId++, s, type, x, y, px: x, py: y, r: UNITS[type].r, hp: m, max: m, cd: this.rand(), dir: s ? -1.57 : 1.57,
      jit: (this.rand() - 0.5) * 0.5, jit2: (this.rand() - 0.5) * 0.5, look: this.rand() * 0.3, target: null, moving: 0, swing: 0, flash: 0,
      state: type === 'worker' ? 'idle' : 'guard', lane: 1, step: 0, carry: 0, kind: null, timer: 0, born: this.time };
    if(type==='worker'){
      const S=this.sides[s],n=S.workerBirths||0;S.workerBirths=n+1;
      const alive=this.units.filter(w=>w.s===s&&w.type==='worker'&&w.hp>0),female=alive.filter(w=>w.sex==='female').length,male=alive.length-female;
      u.sex=female===male?(((n+s+(this.map.seed|0))&1)?'female':'male'):female<male?'female':'male'; // balanced living workers, no battle RNG
      u.workerLook=(Math.imul(u.id+17,0x9e3779b1)^Math.imul((this.map.seed|0)+31,0x85ebca6b))>>>0;
    }
    if (HEROES[type]) { u.level = 1; u.xp = 0; u.kills = 0; u.assists = 0; }
    this.units.push(u);
    return u;
  }
  plot(s, type, i) {
    return this.layout.plots[s][type][i]; // this match's site for the building, already in that side's own frame
  }
  // ---------- recruitment rules ----------
  // What this side would pay for one of these right now. The same figures are debited by recruit() and shown on the
  // research screen. Soldiers and heroes scale with the side's lifetime recruitment; workers never do.
  recruitPct(s) { return recruitPct(this.sides[s].recruited); }
  unitCost(s, type) {
    const u = UNITS[type]; if (!u || !u.building) return null;
    const troop = type !== 'worker', pct = troop ? this.recruitPct(s) : 100, drill = troop && this.active(s, 'h3') ? 85 : 100;
    const up = (v, d, per = 1) => v ? Math.ceil(v * pct * d * per / 10000 - 1e-9) / per : 0; // rounded up: whole gold, wood and food, tenths of a gem
    const wood = up(u.wood, drill) - (type === 'ranged' && this.bowReady(s) ? Math.min(up(u.wood, drill), JOBS.range.save) : 0); // a racked bow covers part of the wood
    return { gold: up(u.gold, drill), wood, grain: up(u.grain, 100), gems: up(u.gems, 100, 10), stone: 0 };
  }
  // Head count as it stands this instant: population used and housed; ordinary soldiers in bodies (army) and per class
  // (roles), alive or in training; workers at work in town (town) and all of them, marching or in training (workers).
  census(s) {
    let food = 0, cap = 0, army = 0, town = 0, workers = 0; const roles = {}, cottage = this.upLevel(s, 'farm') * UPGRADES.farm.k; for (const t of SOLDIERS) roles[t] = 0;
    const count = type => { if (type === 'worker') workers++; else if (!HEROES[type]) { army++; roles[type]++; } };
    for (const u of this.units) if (u.s === s && u.hp > 0) { if (u.summon === 'mage') continue; /* a wizard's transient summon holds no place at all */ if (u.summon) { army++; continue; } // a conjured body (god power) holds a place in the army, in no class, eating nothing
      food += UNITS[u.type].food; count(u.type); if (u.type === 'worker' && u.state !== 'march' && u.state !== 'return') town++; }
    for (const b of this.buildings) if (b.s === s && b.hp > 0) { if (b.done) cap += SPEC(b.type).food + (b.type === 'farm' ? cottage : 0); if (b.train) { food += UNITS[b.train].food; count(b.train); } if (b.next) { food += UNITS[b.next].food; count(b.next); } } // b.next: a paid, queued hero
    return { food, cap, army, town, workers, roles };
  }
  // The town's worker cap: the usual workforce and one more for each staffed building open for work.
  workerCap(s) { return WORKFORCE.target + this.jobs(s).length; }
  // Integration point for research that restricts classes (e.g. tier branches): return false and the class can be neither
  // trained nor have places held for it. A class given up with an exclusive choice (GROUPS) is not allowed.
  roleAllowed(s, type) { return !this.forfeitedUnit(s, type); }
  // A class this side could train right now: allowed, with a finished, standing building of its kind.
  roleOpen(s, type) { return !!ARMY_CAPS[type] && this.roleAllowed(s, type) && this.completed(s, UNITS[type].building); }
  // Why an ordinary soldier of this class may not join the army now, or null if the army has room: the body cap, the
  // class cap, or places held for open classes that have nobody. Counts the living and those in training.
  armyBlock(s, type, n = this.census(s)) {
    if (!this.roleAllowed(s, type)) return 'not allowed';
    if (n.army >= R.armyCap) return 'army full';
    if (n.roles[type] >= ARMY_CAPS[type]) return 'class full';
    if (!n.roles[type]) return null; // a missing class may always take a free place
    const held = SOLDIERS.filter(t => t !== type && !n.roles[t] && this.roleOpen(s, t)).length;
    if (n.army + 1 + held > R.armyCap) return 'held for missing classes';
    return null;
  }
  // The one way anyone enters training: a finished building of the right kind (idle, or busy with a free queue slot for
  // a hero), room to house them, the army and class caps (workers: the workforce cap), and the full current price,
  // debited here. Returns false, charging nothing, when any of that fails.
  // queue: a hero ordered at a building that is busy training is paid now and starts the moment it is free (one slot).
  recruit(s, b, type, queue = false) {
    if (this.recruitBlock(s, b, type, queue)) return false;
    const S = this.sides[s], u = UNITS[type], c = this.unitCost(s, type), n = this.census(s), troop = type !== 'worker', bow = type === 'ranged' && this.bowReady(s);
    if (!pay(S, c)) return false;
    if (bow) { b.rack--; S.econ.used++; } // the bow that lowered the price leaves the rack with this archer
    const time = u.time * (troop && this.active(s, 'h3') ? 0.65 : 1);
    if (b.train) { b.next = type; b.nextCost = c; b.nextTime = time; } else { b.train = type; b.timer = time; }
    S.food = n.food + u.food; S.cap = n.cap;
    if (troop) S.recruited++;
    if (HEROES[type]) S.heroRecruitments[type] = (S.heroRecruitments[type] || 0) + 1;
    return true;
  }

  // Why this side cannot start (or queue) one of these at b right now; '' when it can. recruit() and the radial share it.
  recruitBlock(s, b, type, queue = false) {
    const S = this.sides[s], u = UNITS[type];
    if (this.winner >= 0) return 'The battle is over';
    if (!u || !u.building || !b || b.s !== s || b.hp <= 0 || !b.done || b.type !== u.building) return 'Not trained here';
    if (b.train && !(queue && HEROES[type] && !b.next)) return 'Busy training';
    if (HEROES[type] && !this.heroAvailable(s, type)) return 'Not available';
    if (this.forfeitedUnit(s, type)) return 'Forfeited'; // given up with an exclusive choice
    const c = this.unitCost(s, type), n = this.census(s), troop = type !== 'worker';
    const short = troop ? Math.max(0, WORKFORCE.min - n.town) : 0; // a town short of hands keeps a bed and a wage back for one
    if (n.food + u.food + short > n.cap) return 'No room: the town needs more farms';
    if (!troop && n.workers >= this.workerCap(s)) return 'The workforce is full'; // the workforce, plus one hand per open staffed post
    if (troop && !HEROES[type]) { const why = this.armyBlock(s, type, n); if (why) return { 'not allowed': 'Forfeited', 'army full': 'The army is at its limit', 'class full': 'This class is at its limit', 'held for missing classes': 'A place is held for a missing class' }[why]; }
    if (short && (S.gold - c.gold < UNITS.worker.gold || S.grain - c.grain < UNITS.worker.grain)) return "Holding back a worker's wage";
    if (!canPay(S, c)) return 'Not enough resources yet';
    return '';
  }

  // ---------- construction rules ----------
  // The building of this type a side has standing or under construction, if any.
  standing(s, type) { return this.buildings.find(b => b.s === s && b.type === type && b.hp > 0) || null; }
  freeSlot(s, type) { return PLOTS[type] ? PLOTS[type].findIndex((_, i) => !this.buildings.some(b => b.s === s && b.type === type && b.slot === i)) : -1; }
  // One of each building per town, finished or not; only farms and towers repeat. A destroyed one may be built again.
  canBuild(s, type) { return !!BUILDINGS[type] && (type!=='forestry'||this.has(s,'t8')) && !this.forfeitedBuilding(s, type) && (!unique(type) || !this.standing(s, type)) && this.freeSlot(s, type) >= 0; }
  // The one paid way to start a building: checks the rule, debits the full cost once, and opens the site. A refused
  // request returns null and costs nothing, however many times it is repeated.
  build(s, type) {
    if (this.winner >= 0 || !this.canBuild(s, type)) return null;
    const slot = this.freeSlot(s, type),S=this.sides[s];
    if (!canPay(S,BUILDINGS[type])) return null;
    this.claimLot(s, type);
    const [x,y]=this.plot(s,type,slot),d=BUILDINGS[type],door=this.door({type,x,y,w:d.w,h:d.h}),access=idx(door.x|0,door.y|0);
    // A paid civic site must have a connected planned branch before we take its payment.
    // Initial standing buildings and explicit test fixtures use place() directly.
    if(!STREETLESS.has(type)&&!this.streetBranch(access))return null;
    if (!pay(S,d)) return null;
    const b=this.place(s,type,slot);if(b&&!STREETLESS.has(type))this.orderStreetAccess(b,access);
    return b;
  }
  // Street steps from a cell to its side's drill square along the planned street tree; Infinity off the tree.
  streetSteps(c) {
    let n = 0;
    while (c >= 0 && !this.square[c] && n <= W * H) { c = this.streetParent[c]; n++; }
    return c >= 0 && this.square[c] ? n : Infinity;
  }
  // A purchased hall or trade takes the free town lot of its footprint nearest the drill square (the forecourt, or the
  // fighting pit's stone) along the streets, so each town fills outward from it and the paving follows. The type whose
  // nominal lot it takes swaps lots with it; no lot moves, so every lot keeps its footprint, doorstep and street.
  claimLot(s, type, reserveTavern = true) {
    if (!TOWN_LOTS.includes(type)) return;
    const P = this.layout.plots[s], d = BUILDINGS[type];
    let best = null, bv = Infinity;
    for (const t of TOWN_LOTS) {
      if(reserveTavern && type!=='tavern' && t==='tavern' && !this.standing(s,'tavern')) continue;
      const e = BUILDINGS[t]; if (e.w !== d.w || e.h !== d.h) continue;
      const [x, y] = P[t][0]; if (this.buildings.some(b => b.s === s && b.x === x && b.y === y)) continue;
      const door = this.door({ type: t, x, y, w: e.w, h: e.h }), v = this.streetSteps(idx(Math.floor(door.x), Math.floor(door.y)));
      if (v < bv || (v === bv && t === type)) { bv = v; best = t; }
    }
    if (best && best !== type) [P[type][0], P[best][0]] = [P[best][0], P[type][0]];
  }
  // Puts a building on its plot. Never a second unique building for a town that still has one.
  place(s, type, slot, done = false) {
    if (!BUILDINGS[type] || (unique(type) && this.standing(s, type)) || this.forfeitedBuilding(s, type)) return null;
    const [x, y] = this.plot(s, type, slot), d = BUILDINGS[type], max = this.buildingHp(s, type);
    const b = { id: this.nextId++, s, type, slot, x, y, w: d.w, h: d.h, hp: done ? max : max * 0.1, max, done, progress: done ? 1 : 0, train: null, timer: 0, cd: 0, flash: 0, alarm: -99 };
    for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) { const c=idx(x+i,y+j); this.block[c]=b.id;this.clearStump(c); }
    this.buildings.push(b);
    // A finished building from an explicit setup/fixture already includes its finished access; ordinary paid
    // construction never takes that shortcut. Piers remain after a port falls and can support rebuilding.
    if(done&&type==='navy')for(const c of this.layout.harbor[s].boardwalk||[])this.boardwalkBuilt[c]=1;
    if(done&&(type==='dock'||type==='shipyard')){
      const h=this.layout.harbor[s];for(const c of h.piers?.[type]||[])if(this.map.cells[c]===WATER)this.pierBuilt[c]=1;
      for(const c of h.channels?.[type]||[])this.dredged[c]=1;this.naval?.fields.clear();
    }
    this.changed();
    return b;
  }

  // Protective works occupy real ground but do not reserve any civic lot, access path or production slot.
  walls(s){return this.buildings.filter(b=>b.s===s&&b.type==='wall'&&b.hp>0);}
  // Cardinal neighbour mask for actual connected sections, including corners: E=1,W=2,S=4,N=8.
  // Only existing standing sections create a connector; a fallen section opens a real gap.
  linkWalls(s){
    const walls=this.walls(s),cells=new Map(walls.map(b=>[idx(b.x,b.y),b]));
    for(const b of walls){
      let m=0,gate=0;
      for(let k=0;k<4;k++){
        const [dx,dy]=DIRS[k];
        if(cells.has(idx(b.x+dx,b.y+dy)))m|=1<<k;
        else if(b.done&&cells.get(idx(b.x+2*dx,b.y+2*dy))?.done&&this.wallPassage(b.x+dx,b.y+dy,dx,dy))gate|=1<<k;
      }
      b.wallLinks=m;b.wallGate=gate;
    }
  }
  // Gate jambs are paid wall endpoints separated by a clear passage.
  // The middle and both approaches must actually be walkable.
  wallPassage(x,y,dx,dy){
    const pm=this.plotMask(),clear=(a,b)=>inside(a,b)&&!pm[idx(a,b)]&&!this.stumps.has(idx(a,b))&&this.open(a,b);
    return clear(x,y)&&clear(x+dy,y+dx)&&clear(x-dy,y-dx);
  }
  wallLimit(s){return Math.min(WALL.most,6+2*this.homeAllowance(s));}
  wallClear(s,c){
    const x=c%W,y=(c/W)|0,M=this.map;
    if(!inside(x,y)||!this.open(x,y)||this.homeBan(true)[c]||this.plotMask()[c]||this.street[c]||this.streetPlan[c]||this.streetParent[c]>=0||this.square[c]||this.tread[c]||this.paved[c]||M.bridge[c]||M.isle[c]||M.lane[c]<2.8||this.saplings.has(c))return false;
    if((x<MID)!==(s===GOOD))return false;
    // Retain a finished gateway rather than filling its open walking cell.
    if(this.buildings.some(b=>b.s===s&&b.type==='wall'&&b.hp>0&&b.wallGate&&DIRS.slice(0,4).some(([dx,dy],k)=>(b.wallGate&(1<<k))&&(dx?x===b.x+dx&&Math.abs(y-b.y)<=1:y===b.y+dy&&Math.abs(x-b.x)<=1))))return false;
    if(this.layout.gateStalls?.[s]?.some(a=>a.front===c||a.cell===c))return false;
    // Actual houses keep their door and one-cell approach; other lot rings are already reserved.
    if(this.buildings.some(b=>b.s===s&&b.type==='home'&&x>=b.x-1&&x<=b.x+b.w&&y>=b.y-1&&y<=b.y+b.h+1))return false;
    const occupied=a=>a.hp!==0&&Math.abs(a.x-x-.5)<.85&&Math.abs(a.y-y-.5)<.85;
    if([this.units,this.animals,this.stableStock.list,this.civ.kids,this.pets.list,this.wild?.prey||[]].some(list=>list.some(occupied)))return false;
    return !this.sides[s].wallRetired?.has(c)&&!(this.sides[s].wallLost?.get(c)>this.time);
  }
  // A local bypass among all actual cardinal neighbours proves this block cannot cut the live walk graph.
  // A second exact reach check separately proves future reserved hall footprints do not create a trap.
  wallSafe(s,c,before=this.homeReach(s)){
    if(!before.seen[c]||!this.wallClear(s,c))return false;
    const x=c%W,y=(c/W)|0,ns=DIRS.slice(0,4).filter(([dx,dy])=>this.open(x+dx,y+dy)).map(([dx,dy])=>idx(x+dx,y+dy));
    if(ns.length<2)return false;
    const seen=new Set([ns[0]]),q=[ns[0]];
    for(let h=0;h<q.length;h++){
      const i=q[h],ix=i%W,iy=(i/W)|0;
      for(const [dx,dy] of DIRS.slice(0,4)){
        const nx=ix+dx,ny=iy+dy,n=idx(nx,ny);
        if(n===c||seen.has(n)||Math.abs(nx-x)>5||Math.abs(ny-y)>5||!this.open(nx,ny))continue;
        seen.add(n);q.push(n);
      }
    }
    if(ns.some(n=>!seen.has(n)))return false;
    return this.homeReach(s,[c]).n===before.n-1;
  }
  wallFrontier(s){
    const S=this.sides[s],cx=this.cx(S.keep),dir=S.court.dir;
    const halls=this.buildings.filter(b=>b.s===s&&b.hp>0&&b.done&&!['wall','farm','lodge','forestry','mill','tower','dock','shipyard','navy'].includes(b.type));
    return {halls,front:Math.max(...halls.map(b=>(this.cx(b)-cx)*dir+b.w*.5))};
  }
  wallSite(s,minForward=-Infinity){
    const S=this.sides[s],K=S.keep,C=S.court,dir=C.dir,wall=this.walls(s),cx=this.cx(K),cy=this.cy(K);
    const {halls,front}=this.wallFrontier(s);if(halls.length<2)return null;
    // Follow the actual settled edge; the separate small wall-only reserve
    // allows the outer defensive line ahead of a fully occupied civic fringe.
    const cands=[],moving=Number.isFinite(minForward);
    for(let y=Math.max(1,Math.floor(cy-20));y<Math.min(H-1,cy+20);y++)for(let x=Math.max(1,Math.floor(cx-32));x<Math.min(W-1,cx+32);x++){
      const c=idx(x,y),f=(x+.5-cx)*dir;if(f<Math.max(front-3,minForward)||f>front+12||!this.wallClear(s,c))continue;
      const dist=Math.min(...halls.map(b=>Math.hypot(Math.max(0,Math.abs(x+.5-this.cx(b))-b.w*.5),Math.max(0,Math.abs(y+.5-this.cy(b))-b.h*.5))));
      if(dist<2||dist>10)continue;
      const beside=wall.filter(b=>Math.abs(b.x-x)+Math.abs(b.y-y)===1),line=beside.find(b=>b.x===x);
      // Grow contiguous forward-facing shoulders first, then a short return along the town edge.
      const axis=line?1:beside.length?0:1;
      // Once a shoulder exists, favor one real open entrance in its run.
      // Do not force every subsequent section into another isolated pair.
      const gateway=!moving&&wall.length>=3&&!wall.some(b=>b.wallGate)&&wall.some(b=>b.done&&b.x===x&&Math.abs(b.y-y)===2&&this.wallPassage(x,(b.y+y)/2,0,1));
      const score=(moving?0:S.wallLost?.has(c)?-30:0)+(gateway?-23:line?(moving?-6:-20):beside.length?(moving?-4:-16):0)+Math.abs(f-front-5)*1.3+Math.abs(dist-4)*.8+Math.abs(y+.5-C.axis)*.17;
      cands.push({c,x,y,axis,score});
    }
    cands.sort((a,b)=>a.score-b.score||a.c-b.c);
    const before=this.homeReach(s);
    for(const a of cands.slice(0,32))if(this.wallSafe(s,a.c,before))return a;
    return null;
  }
  orderWall(s,site=null){
    const S=this.sides[s],walls=this.walls(s);if(this.winner>=0||this.time<WALL.warm||this.time<(S.wallAt||0)||walls.length>=this.wallLimit(s)||walls.some(b=>!b.done)||!canPay(S,WALL))return null;
    const a=site||this.wallSite(s);if(!a||!this.wallSafe(s,a.c)||!pay(S,WALL))return null;
    return this.#openPaidWall(S,a);
  }
  // Only reached after the actual resource debit: normal order or completed relocation.
  #openPaidWall(S,a){
    const s=S.s,max=this.buildingHp(s,'wall'),b={id:this.nextId++,s,type:'wall',slot:a.c,x:a.c%W,y:(a.c/W)|0,w:1,h:1,wallAxis:a.axis===0?0:1,wallFrontAt:this.wallFrontier(s).front,hp:max*.1,max,done:false,progress:0,train:null,timer:0,cd:0,flash:0,alarm:-99};
    this.block[a.c]=b.id;this.clearStump(a.c);this.buildings.push(b);this.linkWalls(s);this.changed();S.wallLost?.delete(a.c);S.wallAt=this.time+WALL.gap;this.emit('wallOrdered',{s,id:b.id,cell:a.c,x:b.x+.5,y:b.y+.5});return b;
  }
  wallSpare(S){return Object.keys(WALL.spare).every(k=>S[k]>=WALL[k]+WALL.spare[k]);}
  wallQuiet(S,b,a){
    if(this.duel.truce||this.urgentRepair(S.keep)||b.hp<b.max-.01||this.time-b.alarm<10||this.buildings.some(z=>z.s===S.s&&z.hp>0&&this.time-z.alarm<8))return false;
    const x=a.c%W+.5,y=(a.c/W|0)+.5;
    return !this.units.some(u=>u.s===1-S.s&&u.hp>0&&(u.type!=='worker'||u.state==='march')&&!this.apart(null,u)&&
      (Math.hypot(u.x-this.cx(S.keep),u.y-this.cy(S.keep))<14||Math.hypot(u.x-this.cx(b),u.y-this.cy(b))<12||Math.hypot(u.x-x,u.y-y)<12));
  }
  wallMoveIdea(S){
    const walls=this.walls(S.s);if(walls.length<3||walls.length>this.wallLimit(S.s)||walls.some(b=>!b.done))return null;
    const front=this.wallFrontier(S.s).front,forward=b=>(this.cx(b)-this.cx(S.keep))*S.court.dir;
    const old=walls.filter(b=>b.hp>=b.max-.01&&this.time-b.alarm>=10&&this.time-(b.wallBuiltAt??this.time)>=WALL.moveAge&&front-(b.wallFrontAt??front)>=WALL.advance&&forward(b)+.5<=front)
      .sort((a,b)=>forward(a)-forward(b)||a.id-b.id)[0];
    if(!old)return null;
    const site=this.wallSite(S.s,Math.max(front+1,forward(old)+3));
    return site&&this.wallQuiet(S,old,site)?{old,site}:null;
  }
  cancelWallMove(u){if(u.wallMove){u.wallMove=null;u.timer=0;}}
  // Existing build crew walks to the obsolete section and takes it apart.
  // A stopped/raided crew has not removed a single block or spent anything;
  // all conditions, including the FINAL open graph, are checked again.
  stepWallMove(u,dt){
    const S=this.sides[u.s],m=u.wallMove,b=m.old,a=m.site,cell=idx(b.x,b.y),front=this.wallFrontier(S.s).front;
    const f=(this.cx(b)-this.cx(S.keep))*S.court.dir,newF=(a.c%W+.5-this.cx(S.keep))*S.court.dir,walls=this.walls(S.s);
    if(u.site!==b||b.hp<=0||!b.done||this.block[cell]!==b.id||front-(b.wallFrontAt??front)<WALL.advance||f+.5>front||newF<f+3||newF<front+1||walls.length<3||walls.length>this.wallLimit(S.s)||walls.some(z=>!z.done)||!this.wallSpare(S)||!this.wallQuiet(S,b,a)||this.takeCover(u,S,dt)){this.resumeGather(u);return;}
    if(this.dist(u,b)>.35){u.timer=0;return this.approach(u,b,dt);}
    u.dir=Math.atan2(this.cx(b)-u.x,this.cy(b)-u.y);
    if(u.cd<=0){u.cd=.45;u.swing=.35;this.emit('tap',{s:u.s,x:u.x,y:u.y});}
    if((u.timer+=dt)<WALL.retireSecs)return;
    // Pure synchronous probe: after retiring the old block, the replacement
    // must still preserve all existing and future paths. No transient impact
    // on simulation/nav caches or any irreversible work before this passes.
    this.block[cell]=0;let safe;try{safe=this.wallSafe(S.s,a.c);}finally{this.block[cell]=b.id;}
    if(!safe||this.winner>=0||!pay(S,WALL)){this.resumeGather(u);return;}
    this.block[cell]=0;b.hp=0;b.gone=true;this.buildings=this.buildings.filter(z=>z!==b);
    (S.wallRetired??=new Set()).add(cell);S.wallLost?.delete(cell);S.wallMoveAt=this.time+WALL.moveDelay;
    this.emit('wallRetired',{s:S.s,id:b.id,cell,x:this.cx(b),y:this.cy(b),newCell:a.c,front,worker:u.id});
    // Exactly one real paid new section and one topology revision, not an
    // enemy raze or cooldown rebuild. The same worker first raises it.
    const next=this.#openPaidWall(S,a);this.cancelWallMove(u);u.site=next;u.timer=0;
  }

  assignWall(S,workers,blds,guard){
    const open=this.walls(S.s).find(b=>!b.done),crew=workers.find(w=>w.state==='build'&&w.site===open),moving=workers.find(w=>w.state==='build'&&w.wallMove&&w.site===w.wallMove.old);
    // Defer new discretionary perimeter spending during the one-time naval reserve; paid sites and urgent repairs remain.
    const critical=guard||S.wants||S.accessPending||this.buildings.some(b=>b.s===S.s&&b.type!=='wall'&&!b.done&&b.hp>0)||this.watchGalleySaving(S);
    if(moving){if(critical||this.urgentRepair(S.keep)||workers.filter(w=>w.state==='gather'||w.state==='idle').length<2)this.resumeGather(moving);return;}
    if(crew){if(this.urgentRepair(S.keep)||workers.filter(w=>w.state==='gather'||w.state==='idle').length<2)this.resumeGather(crew);return;}
    if(critical&&!open)return;
    const free=workers.filter(w=>w.state==='gather'&&!w.carry&&!w.meat&&!w.cargo&&!w.errand&&!w.social&&!(w.cover>this.time)&&!w.care);
    if(free.length<(open?3:4))return;
    if(!open&&(this.time<Math.max(WALL.warm,S.wallAt||0)||!this.wallSpare(S)))return;
    if(workers.some(w=>w.state==='repair'&&w.site?.type==='wall'))return;
    if(!open&&this.time>=(S.wallMoveAt||0)){
      S.wallMoveAt=this.time+WALL.gap;
      const move=this.wallMoveIdea(S);
      if(move){const w=free.sort((p,q)=>this.dist(p,move.old)-this.dist(q,move.old)||p.id-q.id)[0];w.state='build';w.site=move.old;w.timer=0;w.tree=null;w.hunt=null;w.wallMove=move;return;}
    }
    const b=open||this.orderWall(S.s);if(!b){S.wallAt=this.time+WALL.gap;return;}
    const w=free.sort((a,z)=>this.dist(a,b)-this.dist(z,b)||a.id-z.id)[0];w.state='build';w.site=b;w.timer=0;w.tree=null;w.hunt=null;
  }

  // ---------- small homes (HOMES) ----------
  // Cells no home may ever take, for both towns, from this match's actual layout: every plot of every kind (built or not)
  // with the ring of street round it, the door and the three cells before it, each mine with two cells round it, the
  // forecourt and one cell round it, every planned street tile, the roads, the camps, the river, bridges and isle, and
  // anything outside the town's own clearing (TOWN.edge from its own map edge).
  homeBan(forWalls=false) {
    const key=forWalls?'wallBanMask':'homeBanMask',edge=TOWN.edge+(forWalls?WALL.forward:0);
    if(this[key])return this[key];
    const ban=this[key]=new Uint8Array(W*H),M=this.map;
    const mark = (x, y, w, h, r = 0) => { for (let j = -r; j < h + r; j++) for (let i = -r; i < w + r; i++) if (inside(x + i, y + j)) ban[idx(x + i, y + j)] = 1; };
    for (const s of [0, 1]) for (const [t, pts] of Object.entries(this.layout.plots[s])) for (const [x, y] of pts) {
      const d = BUILDINGS[t], o = this.door({ type: t, x, y, w: d.w, h: d.h }), dx = Math.floor(o.x), dy = Math.floor(o.y);
      mark(x, y, d.w, d.h, 1); mark(Math.min(x, dx) - 1, dy, Math.max(d.w, dx - x + 1) + 2, 3);
    }
    for (const S of this.sides) for (const m of [S.mine, S.gemMine, S.stoneMine]) mark(m.x, m.y, m.w, m.h, 2);
    for (const C of this.layout.court) for (const c of courtCells(C)) mark(c % W, (c / W) | 0, 1, 1, 1);
    for (const c of [...this.layout.streets,...(this.layout.evilGraph?.floorCells||[]),...(this.layout.mineTracks||[]).flat(),...(this.layout.forestryTracks||[]).flat(),...(this.layout.millTracks||[]).flat(),...(this.layout.harbor||[]).flatMap(h=>[...(h.track||[]),...(h.boardwalk||[])]),...(this.layout.campTrails||[]).flatMap(t=>t.cells||[]),...(this.layout.farmPastures||[]).flat(2)]) ban[c] = 1;
    for (let c = 0; c < W * H; c++) if (this.square[c] || this.streetParent[c] >= 0) ban[c] = 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = idx(x, y);
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || (x >= edge && x < W - edge) || M.lane[c] < 2.6 || M.bridge[c] || M.isle[c] || M.cells[c] === WATER) ban[c] = 1;
      else if (CAMPS.some(k => Math.hypot(k.x - x - 0.5, k.y - y - 0.5) < 5)) ban[c] = 1;
    }
    return ban;
  }
  // Every cell walkable from side s's forecourt (4-way steps, so never through a corner) with every plot of both towns
  // built, everything standing now, and the extra cell `also` blocked. Returns the count of cells reached.
  homeReach(s, also = []) {
    const pm = this.plotMask(), C = this.sides[s].court, start = idx(Math.floor(C.face + C.dir * 0.5), Math.floor(C.axis)), extra=new Set(also);
    const ok = c => !extra.has(c) && !pm[c] && !this.block[c] && this.map.cells[c] === OPEN, seen = new Uint8Array(W * H), q = [start]; seen[start] = 1;
    for (let h = 0; h < q.length; h++) { const c = q[h], x = c % W; for (const n of [c - W, c + W, x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1]) if (n >= 0 && n < W * H && !seen[n] && ok(n)) { seen[n] = 1; q.push(n); } }
    return { n: q.length, seen };
  }
  // Where side s's next home would stand: an unreserved dry cell in a finished civic neighborhood.
  // The south doorway must already front the civic street or have a short connected street branch reserved
  // for worker-laid access. A worn dirt track is not a civic root. Every prospective hall stays usable.
  homeSite(s) {
    const ban = this.homeBan(), pm = this.plotMask(), seed = this.map.seed >>> 0;
    const halls = this.buildings.filter(b => b.s === s && b.done && b.hp > 0 && b.type !== 'home' && b.type !== 'tower' && b.type !== 'farm' && b.type !== 'wall');
    const homes = this.buildings.filter(b => b.s === s && b.hp > 0 && b.type === 'home');
    if (!halls.length) return null;
    const way = c => this.street[c] || this.streetPlan[c] || this.square[c] || this.streetParent[c] >= 0 || this.tread[c] || this.paved[c];
    const K=this.sides[s].keep;
    const rural=new Set([...(this.layout.mineTracks||[]).flat(),...(this.layout.forestryTracks||[]).flat(),...(this.layout.harbor||[]).flatMap(h=>[...(h.track||[]),...(h.boardwalk||[])]),...(this.layout.campTrails||[]).flatMap(t=>t.cells||[]),...(this.layout.farmPastures||[]).flat(2)]);
    const root=c=>{
      let k=c,n=0;while(k>=0&&!this.square[k]&&n++<=W*H)k=this.streetParent[k];
      return k>=0&&!!this.square[k]&&(k%W<MID)===(s===GOOD);
    };
    const safe=c=>{
      const x=c%W+.5,y=(c/W|0)+.5;
      return !rural.has(c)&&this.map.cells[c]===OPEN&&!this.block[c]&&!pm[c]&&this.map.lane[c]>=1.5&&
        (x<MID)===(s===GOOD)&&Math.hypot(x-this.cx(K),y-this.cy(K))>=GARDEN.radius-.1;
    };
    const accessPath=(door,footprint)=>{
      const q=[[door]],seen=new Set([door]);
      for(let h=0;h<q.length;h++){
        const route=q[h],c=route.at(-1),x=c%W;
        if(root(c))return route;
        if(route.length>HOMES.approach||!safe(c))continue;
        for(const n of [c-W,c+W,x>0?c-1:-1,x<W-1?c+1:-1]){
          if(n<0||n>=W*H||seen.has(n)||footprint.includes(n)||!safe(n))continue;
          seen.add(n);q.push([...route,n]);
        }
      }
      return null;
    };
    const cands=[];
    // A wide cottage or a narrow deep dwelling: both occupy exactly two cells, so a winding camp's
    // gaps remain usable without squeezing the rendered house into one tiny square.
    for(const [w,h] of [[HOMES.w,HOMES.h],[HOMES.h,HOMES.w]])
    for(let y=1;y<H-h-1;y++)for(let x=1;x<W-w;x++){
      if(s===GOOD?x+w>TOWN.edge:x<W-TOWN.edge)continue;
      const cx=x+w*.5,cy=y+h*.5,d=idx(Math.floor(cx),y+h),c=idx(x,y),footprint=[];
      if(!this.open(Math.floor(cx),y+h)||pm[d])continue;
      let free=true;
      for(let j=0;j<h&&free;j++)for(let i=0;i<w;i++){
        const k=idx(x+i,y+j);
        if(ban[k]||pm[k]||!this.open(x+i,y+j)||way(k)){free=false;break;}
        footprint.push(k);
      }
      if(!free)continue;
      for(let j=-1;j<=h&&free;j++)for(let i=-1;i<=w;i++)if(inside(x+i,y+j)&&this.block[idx(x+i,y+j)]){free=false;break;}
      if(!free)continue;
      let near=1e9;
      for(const b of halls){
        const gx=Math.max(b.x-(x+w-1),0,x-(b.x+b.w-1)),gy=Math.max(b.y-(y+h-1),0,y-(b.y+b.h-1));
        if(Math.max(gx,gy)>HOMES.near)continue;
        const o=this.door(b);near=Math.min(near,Math.hypot(o.x-cx,o.y-cy));
      }
      if(near>1e8)continue;
      const access=accessPath(d,footprint);if(!access)continue;
      const unlaid=this.streetBranch(access.at(-1))?.length||0;
      const jit=((Math.imul(seed^0x9e3779b9,31)^Math.imul(c+1,0x85ebca6b)^(s*0x27d4eb2f))>>>0)/4294967296;
      const close=homes.filter(b=>Math.hypot(b.x+b.w*.5-cx,b.y+b.h*.5-cy)<4).length;
      const pit=s===EVIL&&this.layout.evilGraph?.pits?.length?Math.min(...this.layout.evilGraph.pits.map(p=>Math.abs(Math.hypot(cx-p.x,cy-p.y)-p.r-1.4))):0;
      cands.push({x,y,w,h,c,d,footprint,access,v:near+(access.length-1)*2.0+unlaid*1.5+jit*1.5+Math.max(0,close-2)*1.1+pit*.32+(w<h?.27:0)});
    }
    cands.sort((a,b)=>a.v-b.v||a.c-b.c||b.w-a.w);
    const before=this.homeReach(s);
    for(const k of cands.slice(0,48)){
      if(!before.seen[k.d]||k.footprint.some(c=>!before.seen[c]))continue;
      if(this.homeReach(s,k.footprint).n===before.n-k.footprint.length)return{x:k.x,y:k.y,w:k.w,h:k.h,access:k.access};
    }
    return null;
  }
  // Homes a side may have standing (finished or rising) for the size of its town: one per HOMES.every finished halls and
  // farms beyond the opening keep and farm, at most HOMES.most. Watchtowers and homes do not count.
  homeAllowance(s) {
    const n = this.buildings.filter(b => b.s === s && b.done && b.hp > 0 && b.type !== 'home' && b.type !== 'tower' && b.type !== 'keep' && b.type !== 'wall').length - 1;
    return clamp(Math.floor(n / HOMES.every), 0, HOMES.most);
  }
  // The town's own unhurried order for a home, both towns alike: only with no site of any kind open, nothing being saved
  // for (S.wants), no muster, more than the minimum workforce at work, the allowance not yet reached, HOMES.gap seconds
  // since the last one, and HOMES.spare still left over after paying. Returns the new site or null.
  raiseHome(S) {
    const s = S.s; if (this.winner >= 0 || S.muster || S.wants || this.watchGalleySaving(S) || this.time < Math.max(HOMES.warm,S.homeAt||0)) return null;
    const mine = this.buildings.filter(b => b.s === s && b.hp > 0);
    const homes=mine.filter(b=>b.type==='home').length;
    // Keep a genuine growing village, but after six homes do not divert the sole paving crew and
    // mineral/wood supply into extra cottages while Watch still needs the broad civic research tree.
    if(this.watchingDevelopment()&&S.tech.size<20&&homes>=WATCH_DEVELOPMENT.homeGoal+2)return null;
    if (mine.some(b => !b.done && b.type!=='wall') || homes >= this.homeAllowance(s)) return null;
    if (this.units.filter(u => u.s === s && u.type === 'worker' && u.hp > 0 && u.state !== 'march').length <= WORKFORCE.min) return null;
    if (S.gold - HOMES.gold < HOMES.spare.gold || S.wood - HOMES.wood < HOMES.spare.wood) return null;
    const b = this.buildHome(s); if (!b) S.homeAt = this.time + 10; // no gap fits yet: look again in a while, not every round
    return b;
  }
  // The one paid way to start a home: pays HOMES in full once and opens a site for workers to raise. Refused (no site,
  // short of money, battle over): null, nothing paid.
  buildHome(s) {
    const S=this.sides[s];
    if(this.winner>=0||!canPay(S,HOMES)||this.buildings.filter(b=>b.s===s&&b.type==='home'&&b.hp>0).length>=HOMES.most)return null;
    const at=this.homeSite(s); if(!at)return null;
    pay(S, HOMES); S.homeAt = this.time + HOMES.gap;
    const max = this.buildingHp(s, 'home'), look = (Math.imul((this.map.seed >>> 0) + 7, 0x9e3779b1) ^ Math.imul(idx(at.x, at.y) + 1, 0x85ebca6b) ^ s) >>> 0;
    const b = { id: this.nextId++, s, type: 'home', slot: -1, x: at.x, y: at.y, w: at.w, h: at.h, hp: max * 0.1, max, done: false, progress: 0, train: null, timer: 0, cd: 0, flash: 0, alarm: -99, look };
    for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++){const c=idx(at.x+i,at.y+j);this.block[c]=b.id;this.clearStump(c);}
    // Reserve a continuous branch before any later dwelling can occupy it. The only
    // way it becomes a street is through queueStreet/stepPave paying stone per tile.
    for(let i=0;i<at.access.length-1;i++){
      const c=at.access[i];this.streetParent[c]=at.access[i+1];if(!this.layout.streets.includes(c))this.layout.streets.push(c);
    }
    this.homeBanMask=this.wallBanMask=null;
    this.buildings.push(b); this.changed();const door=this.door(b);this.orderStreetAccess(b,idx(door.x|0,door.y|0));
    return b;
  }

  // ---------- main loop ----------
  step(dt = R.tick) {
    if (this.winner >= 0) { this.time += dt; for (const u of this.units) { u.px = u.x; u.py = u.y; u.moving = 0; u.flash = 0; } for (const b of this.buildings) b.flash = 0; this.stepShots(dt); this.stepFires(dt); if (this.wild) this.wild.step(dt); return; }
    this.time += dt;
    if(this.watchEnabled&&this.human===-1&&!this.watchFinished&&
      (this.time>=WATCH_DEVELOPMENT.max||(this.time>=WATCH_DEVELOPMENT.min&&this.waveNo%2===0&&this.time>=this.waveAt-1&&this.watchReady()))){this.watchFinished=true;this.watchSiegeAt=this.time;}
    for (const S of this.sides) {
      this.farmProduce(S,dt); this.spoilFood(S,dt);
      if ((S.think -= dt) <= 0) { S.think = 0.6; this.runTown(S); if(this.watchHomeWanted(S))this.raiseHome(S); if (S.s !== this.human) { this.aiTech(S.s); this.aiTrade(S); this.aiPower(S); } this.autoTrade(S); this.raiseHome(S); } // raiseHome: a small home from a surplus, both towns alike // the player's side casts god powers only by the player's hand // the market sells surplus for both towns
      if (this.active(S.s,'c2') && this.time >= S.spellAt) { S.spellAt = this.time + 20; this.capstoneSpell(S.s); }
    }
    if (this.time >= this.waveAt) this.launchWave();
    for (const S of this.sides) this.planDrill(S, dt);
    this.social.step(dt); this.stepChallenge(); this.stepDuel(); this.planWatch();
    for (const S of this.sides) this.planDefense(S);
    this.planMarch();
    // Alternate update order so neither side always strikes first.
    const n = this.units.length, flip = (this.time / R.tick | 0) & 1;
    for (let k = 0; k < n; k++) { const u = this.units[flip ? n - 1 - k : k]; u.px = u.x; u.py = u.y; if (u.hp > 0) this.stepUnit(u, dt); }
    this.separate(); this.stepWear(dt);
    for (const b of this.buildings) if (b.hp > 0) this.stepBuilding(b, dt);
    this.stepShots(dt); this.stepFires(dt); this.naval.step(dt); this.stepForest(dt);
    this.reap(); this.stepAnimals(dt); this.stableStock.step(dt); this.pasture.tick(this,dt); this.pets.step(dt); this.civ.step(dt);
    if (this.wild) this.wild.step(dt);
  }

  // Farm growth is conserved: subsistence, stored harvest, loaded harvest, delivered harvest or recorded field loss.
  farmProduce(S,dt) {
    const D=FOOD_STORE, yieldRate=this.active(S.s,'t1')?FARM_YIELD.mill:FARM_YIELD.base;
    for(const b of this.buildings) if(b.s===S.s&&b.type==='farm'&&b.done&&b.hp>0){
      const amount=dt*yieldRate, direct=amount*(S.grain<12?D.emergency:D.subsistence), stored=amount-direct;
      S.grain+=direct;S.econ.grown+=amount;S.econ.subsistence+=direct;
      const before=b.harvest||0; b.harvest=Math.min(D.stock,before+stored);S.econ.harvestLost+=Math.max(0,stored-(b.harvest-before));
    }
  }
  // Spoil stored food only, never wages already paid or a ration/harvest in transit. The reserve cannot rot.
  spoilFood(S,dt) {
    const D=FOOD_STORE, lost=Math.max(0,S.grain-D.reserve)*(-Math.expm1(-D.decay*dt));
    S.grain-=lost;S.econ.spoiled+=lost;S.spoilPending=(S.spoilPending||0)+lost;
    if(S.spoilPending>=3&&this.time>=(S.spoilAt||D.reportEvery)){
      this.emit('foodSpoiled',{s:S.s,amount:S.spoilPending,x:this.cx(S.keep),y:this.cy(S.keep)});
      S.spoilPending=0;S.spoilAt=this.time+D.reportEvery;
    }
  }

  // One bounded investment in a first warship, after a working fishery and finished naval capability.
  // The hull is still charged at the shipyard. Emergency farms, workers, defense and real repairs take priority.
  watchGalleySaving(S) {
    if(!this.watchingTown()||S.watchGalleyPaid||!S.tech.has('n4')||
       !this.finished(S.s,'shipyard')||!this.finished(S.s,'navy')||
       !this.naval.ships.some(a=>a.s===S.s&&a.type==='fishing'&&a.hp>0))return false;
    S.watchGalleyAt??=this.time;
    return this.time-S.watchGalleyAt<180&&(!this.watchFinished||this.time-this.watchSiegeAt<240)&&
      !S.wants&&!S.muster&&!this.urgentRepair(S.keep)&&S.grain>=24;
  }

  // Autonomous naval orders obey the same costs and access as the player's shipyard, and preserve land reserves.
  aiFleet(S){
    const watch=this.watchingTown();
    if(!this.finished(S.s,'shipyard')||this.waveAt-this.time<12||this.naval.queue[S.s].length)return;
    const saving=this.watchGalleySaving(S),types=saving?['galley']:watch?['fishing','shipping','galley']:['fishing','galley','shipping'];
    for(const type of types){
      if(type==='shipping'&&!this.finished(S.s,'market'))continue;
      const st=this.naval.status(S.s,type);
      const first=!this.naval.ships.some(u=>u.s===S.s&&u.type===type&&u.hp>0)&&(watch||type==='fishing');
      if(S.muster&&!watch&&!first)continue; // one working fishing boat may be paid from real surplus during muster
      if(this.watchingDevelopment()&&!first)continue; // build one of each hull before strengthening the fleet in the siege phase
      const critical=S.wants===BUILDINGS.farm||S.wants===BUILDINGS.barracks;
      const gold=Math.max(first?35:150,S.muster?.gold||0,first&&!critical?0:S.wants?.gold||0),wood=Math.max(first?25:95,S.muster?.wood||0,first&&!critical?0:S.wants?.wood||0);
      if(st.available&&S.gold-(st.cost.gold||0)>=gold&&S.wood-(st.cost.wood||0)>=wood&&S.stone-(st.cost.stone||0)>=Math.max(S.accessStone||0,type!=='galley'?0:4)){if(this.naval.order(S.s,type)&&type==='galley')S.watchGalleyPaid=true;break;}
    }
  }

  launchWave() {
    this.waveAt += this.watchingDevelopment()?WATCH_DEVELOPMENT.waveEvery:R.waveEvery; this.waveNo++;
    for (const S of this.sides) {
      const army = this.units.filter(u => u.s === S.s && u.state === 'guard' && !this.mealDue(u) && this.duel.seat[S.s] !== u); // a hero at, or bound for, the tavern joins the next wave; the isle's hero stays there
      // A young AI town waits for a small coherent patrol instead of sending isolated ordinary recruits to the towers.
      // A player or an available hero retains the usual scheduled-wave behaviour.
      if (!army.length || (S.s!==this.human && army.length<MUSTER.opening && army.every(u=>SOLDIERS.includes(u.type)))) continue;
      // A mature spectator town mounts a real siege column rather than feeding its rival's upgraded
      // towers isolated handfuls of units. After repeated balanced assaults, strike opposite lanes.
      const siege=this.watchingTown()&&this.watchFinished;
      if(siege&&army.filter(u=>SOLDIERS.includes(u.type)).length<WATCH_DEVELOPMENT.siegeArmy&&(S.siegeWait||0)<2){S.siegeWait=(S.siegeWait||0)+1;continue;}
      if(siege)S.siegeWait=0;
      const openLanes = this.map.openLanes || [0, 1, 2], drawn=(this.rand()*openLanes.length)|0;
      const lane = openLanes[siege&&this.time-this.watchSiegeAt>240?(this.waveNo+S.s)%openLanes.length:drawn];
      const L = LANES[lane], wp = k => L[S.s ? L.length - 1 - k : k], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      for (const u of army) { // leave straight from the drill ranks: a waypoint already behind the soldier is not walked back to
        u.state = 'march'; u.lane = lane; u.wave = this.waveNo;u.marchStartX=u.x;u.patrolAt=null; u.step = 0; u.still = 0; u.lx = null; u.drill = null; u.post = null; u.errand = null;
        while (u.step < L.length - 1 && gap([u.x, u.y], wp(u.step + 1)) < gap(wp(u.step), wp(u.step + 1))) u.step++;
      }
      const allHands=this.waveWorkers(S.s,army.length),hands=this.watchingDevelopment()?allHands.slice(0,1):allHands;
      for (const w of hands) { w.state = 'march'; w.lane = lane; w.wave = this.waveNo; w.carry = 0; w.site = null; w.tree = null; w.timer = 0; }
      this.emit('wave', { s: S.s, lane, n: army.length, workers: hands.length });
    }
  }

  // A few workers leave with every wave and share its dangers: a small share of those at work, never so many that the
  // town drops below its minimum workforce, never builders or repair crews, and fewer for a small wave. Picked by rule,
  // not by dice: empty-handed first, then the newest.
  waveWorkers(s, soldiers) {
    const town = this.units.filter(u => u.s === s && u.type === 'worker' && u.hp > 0 && u.state !== 'march' && u.state !== 'return');
    const free = town.filter(w => (w.state === 'gather' || w.state === 'idle') && !w.meat).sort((a, b) => (a.carry ? 1 : 0) - (b.carry ? 1 : 0) || b.id - a.id);
    const n = Math.min(WORKFORCE.waveMax, Math.floor(town.length * WORKFORCE.waveShare), town.length - WORKFORCE.min, Math.floor(soldiers / WORKFORCE.perSoldiers), free.length);
    return free.slice(0, Math.max(0, n));
  }
  // A worker on campaign keeps close to the nearest soldier of their own wave and hacks at whatever building that
  // soldier is attacking. They can be shot and cut down like anyone. When no soldier of the wave is left they walk home
  // and take up their old work.
  stepFollower(u, dt) {
    let lead = null, bd = 1e9;
    for (const a of this.units) if (a.s === u.s && a.hp > 0 && a.type !== 'worker' && a.state === 'march' && a.wave === u.wave) { const d = Math.hypot(a.x - u.x, a.y - u.y); if (d < bd) { bd = d; lead = a; } }
    if (!lead) { u.wave = null; if(this.watchingDevelopment()){u.state='return';u.returnSpot=null;}else this.resumeGather(u); return; }
    const t = lead.target && lead.target.w && lead.target.hp > 0 && bd < 6 ? lead.target : null;
    if (t) {
      if (this.dist(u, t) > UNITS.worker.range) return this.approach(u, t, dt);
      if (u.cd <= 0) this.attack(u, t); else u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y);
      return;
    }
    if (bd > 1.6) { // trailing: close the gap by ordinary walking at a bounded hurry, at least the leader's pace, faster the further behind
      const pace = Math.max(1, UNITS[lead.type].speed / UNITS.worker.speed), lag = clamp((bd - 1.6) / 4, 0, 1);
      this.approach(u, lead, dt * Math.min(ESCORT_MAX, pace + ESCORT_BOOST * lag));
    }
  }

  // ---------- the town AI ----------
  runTown(S) {
    const s = S.s, mine = this.units.filter(u => u.s === s), blds = this.buildings.filter(b => b.s === s);
    const workers = mine.filter(u => u.type === 'worker' && u.hp > 0 && u.state !== 'march' && u.state !== 'return'), count = t => blds.filter(b => b.type === t && b.hp > 0).length;
    const head = this.census(s); S.food = head.food; S.cap = head.cap;
    const siteOpen = blds.some(b => !b.done && b.type!=='wall');
    S.wants = null;
    const guard = S.muster = this.muster(S, head), both = c => Object.fromEntries(RESOURCES.map(k => [k, (c[k] || 0) + (guard[k] || 0)]));

    // 1. What to build next.
    const want = [];
    if (!count('barracks')) want.push('barracks');
    // A small first pasture is enough for the starting households, not a growing town.
    const growing=head.workers>=8 && count('barracks') && count('farm')<2;
    if ((growing || S.cap - S.food < 3 || S.grain < 12) && count('farm') < PLOTS.farm.length) want.push('farm');
    for (const id of S.tech) { const type=TECH[id].building; if(type && !count(type) && !want.includes(type)) want.push(type); }
    if (!count('tavern') && this.time > 75) want.push('tavern');
    const towerCover=blds.some(b=>b.type==='tower'&&b.done&&b.hp>0),raided=this.units.some(u=>u.s===1-s&&u.hp>0&&u.type!=='worker'&&!this.apart(null,u)&&Math.hypot(u.x-this.cx(S.keep),u.y-this.cy(S.keep))<14);
    // In ordinary AI play, an existing watchtower can guard a town while it buys its foundational mill.
    // Repeated discretionary third-post rebuilds otherwise consume every coin and block research.
    // No change to Watch's goals, human orders, urgent defense or repairing existing towers.
    const deferTower=s!==this.human&&!this.watchingTown()&&towerCover&&!raided&&!this.completed(s,'mill');
    if (!deferTower&&count('tower') < (S.tech.has('t2') ? PLOTS.tower.length : this.startingTowers ? START_TOWERS.length+1 : 2) && this.time > 40) want.push('tower');
    const type = want.find(t => this.canBuild(s, t)); // one of each: a type already standing or under way is never asked for again
    const later = type && guard && type !== 'farm' && !canPay(S, both(BUILDINGS[type])); // mustering: a site only from what the next soldier leaves over
    if (type && workers.length && blds.filter(b => !b.done && b.type !== 'home' && b.type!=='wall').length < 2 && (later || !this.build(s, type))) S.wants = BUILDINGS[type]; // save up

    // 2. Critical civic access is part of construction, not cosmetic work. An active required crew
    // is retained except when the castle itself needs emergency repair. Cosmetic pavers still yield.
    if(S.accessPending)this.refreshStreetQueue(S);
    const required=S.accessPending,paver=workers.find(w=>w.state==='pave');
    if(paver&&(!required||this.urgentRepair(S.keep)))paver.state='gather';
    for (const b of [...blds].sort((p, q) => (p.type === 'home') - (q.type === 'home'))) if (b.type!=='wall' && !b.done && (this.streetReady(b)||b.progress<.9) && !workers.some(w => w.state === 'build' && w.site === b)) { // halls before homes
      const w = workers.filter(w => (w.state !== 'build'||w.site?.type==='wall') && w.state !== 'repair' && !(required&&w.state==='pave')).sort((p, q) => (p.state === 'job') - (q.state === 'job') || (p.site?.type==='wall')-(q.site?.type==='wall') || this.dist(p, b) - this.dist(q, b))[0];
      if (w && !(w.state === 'job' && b.type === 'home')) { if (w.state === 'job') this.release(w); w.state = 'build'; w.site = b; w.hunt = null; } // a staffed worker is taken only when nobody else is free
    }
    if (guard) for (const w of workers) if (w.state === 'repair' && !this.urgentRepair(w.site)) this.resumeGather(w); // mustering: only a keep below half is mended
    this.assignRepairs(S, workers, blds, !!guard);
    if(required)this.assignPaver(S,workers,blds,guard);
    this.assignJobs(S, workers);
    if (this.wild) this.wild.assignHunters(S, workers); // a low larder sends someone out with a bow (wildlife.js)
    if (paver && paver.state === 'gather' && !required && !guard && !(paver.cover > this.time) && S.stone >= PAVE.stone) paver.state = 'pave';
    else { if (paver && paver.state === 'gather') paver.paveCell = null; this.assignPaver(S, workers, blds, guard); }
    if(S.wood<60 && S.gold>180) {const w=workers.find(w=>w.kind==='gold'&&w.state==='gather'&&!w.carry&&workers.filter(w=>w.kind==='wood').length<Math.ceil(workers.length*.55));if(w){w.kind='wood';w.timer=0;w.tree=null;}}
    if(S.gold<55 && S.wood>140) {const w=workers.find(w=>w.kind==='wood'&&w.state==='gather'&&!w.carry&&workers.filter(w=>w.kind==='gold').length<Math.ceil(workers.length*.7));if(w){w.kind='gold';w.timer=0;w.tree=null;}}
    let gold = workers.filter(w => w.kind === 'gold').length, lumber = workers.filter(w => w.kind === 'wood').length;
    for (const w of workers) if (w.state === 'idle') {
      if (gold <= lumber * 1.8) { w.kind = 'gold'; gold++; } else { w.kind = 'wood'; lumber++; }
      w.state = 'gather';
    }
    this.assignMiners(S, workers);
    this.assignWall(S,workers,blds,guard);

    // 3. Train.
    if(s!==this.human)this.aiFleet(S);
    const planned = S.s===this.human ? null : this.watchingTown()?this.watchResearch(S):S.plan.find(id=>['ready','saving'].includes(this.techState(s,id))&&(!TECH[id].group||this.aiPick(s,TECH[id].group)===id));
    const galleySave=this.watchGalleySaving(S);
    const reserve = guard ? {} : S.wants || (galleySave?SHIPS.galley:null) || (this.watchHomeWanted(S)?HOMES:null) || (planned ? researchFor(S.s,planned).cost : S.tech.size<TECH_IDS.length ? {gold:70,wood:35} : {}); // mustering: soldiers before savings
    const spare = (c,type) => canPay(S,c) && (type==='worker' || HEROES[type] || !this.watchingDevelopment()&&this.time<40 || (S.gold-(reserve.gold||0)>=c.gold && S.wood-(reserve.wood||0)>=c.wood));
    const patrolCap=this.watchingDevelopment()?Math.min(R.armyCap,6+Math.floor(S.tech.size/5)):R.armyCap;
    const start = (b, type) => spare(this.unitCost(s, type), type) && this.recruit(s, b, type); // the AI only decides when; recruit() holds the rules and takes the money
    // Emptiest class first (share of its cap), so a missing or thin role is filled before a strong one grows.
    const roles = this.census(s).roles, fill = b => { const t = SOLDIERS.find(t => UNITS[t].building === b.type); return t ? roles[t] / ARMY_CAPS[t] : -1; };
    for (const b of blds.filter(b => b.done && !b.train).sort((p, q) => fill(p) - fill(q))) {
      if (b.type === 'keep') { if (this.census(s).workers < this.workerCap(s)) start(b,'worker'); } // workers lost on campaign are replaced at the usual price; one more hand per staffed building
      else {
        const hero=Object.keys(HEROES).find(t=>UNITS[t].building===b.type&&this.heroAvailable(s,t));
        if(hero&&start(b,hero)) continue;
        const type=SOLDIERS.find(t=>UNITS[t].building===b.type);
        if (type&&this.census(s).army<patrolCap) start(b,type);
      }
    }
    S.siteOpen = siteOpen;
  }
  // An AI town below its opening or established troop floor musters first: the price of the cheapest soldier it could train now at an idle, finished building but for the money,
  // or null. While it is set the town's resources go to that soldier before new sites, research, upgrades or repairs
  // (a keep below half excepted); prices, caps and the recruitment rules are untouched. Never for the player's town.
  muster(S, head = this.census(S.s)) {
    const s = S.s; if (s === this.human || head.army >= (this.watchingDevelopment()?MUSTER.opening:this.watchingTown()&&this.watchFinished&&(S.siegeWait||0)<2?WATCH_DEVELOPMENT.siegeArmy:S.recruited < MUSTER.after ? MUSTER.opening : MUSTER.army)) return null;
    let best = null;
    for (const b of this.buildings) if (b.s === s && b.done && b.hp > 0 && !b.train) for (const t of SOLDIERS) {
      if (UNITS[t].building !== b.type) continue;
      const why = this.recruitBlock(s, b, t); if (why && why !== 'Not enough resources yet') continue; // blocked by a rule, not by the price
      const c = this.unitCost(s, t); if (!best || c.gold + c.wood < best.gold + best.wood) best = c;
    }
    return best;
  }
  urgentRepair(b) { return !!b && b.type === 'keep' && b.hp < b.max * .5; }

  // One arrow from a watchtower or the keep: Watchtowers research, and the tower's or keep's own upgrade.
  guardDmg(b) { return (b.type === 'tower' ? BUILDINGS.tower.dmg : 9) * (this.has(b.s, 't2') ? 1.4 : 1) * this.upK(b.s, b.type === 'tower' ? 'tower' : 'keep'); }
  stepBuilding(b, dt) {
    if (b.flash > 0) b.flash -= dt;
    if (!b.done) return;
    const max=this.buildingHp(b.s,b.type); if(max!==b.max){b.hp*=max/b.max;b.max=max;}
    if (b.type === 'market') { const T = this.sides[b.s].trade; b.stall = T && T.stage === 'wait' ? T.id : null; } // what is on show at the stall, for the renderer
    if (b.train && (b.timer -= dt) <= 0) { this.spawn(b.s, b.train, b); this.emit('spawn', { s: b.s, unit: b.train }); b.train = null; if (b.next) { b.train = b.next; b.timer = b.nextTime; b.next = null; b.nextCost = null; } } // a queued hero starts at once
    const d = b.type === 'tower' ? BUILDINGS.tower : b.type === 'keep' ? { dmg: 9, cd: 1.2, range: 6 } : null;
    if (d && (b.cd -= dt) <= 0) {
      b.cd = 0.25;
      let best = null, bd = d.range;
      for (const u of this.units) if (u.s !== b.s && u.s !== 2 && u.hp > 0 && !this.apart(null,u)) { const q = Math.hypot(u.x - this.cx(b), u.y - this.cy(b)); if (q < bd) { bd = q; best = u; } }
      if (best) { b.cd = d.cd; this.shoot({ s: b.s, x: this.cx(b), y: this.cy(b), h: b.type === 'keep' ? 3 : 2.6 }, best, this.guardDmg(b), 'arrow', 0.3); }
    }
  }

  // ---------- units ----------
  stepUnit(u, dt) {
    u.easy=-Infinity; // refreshed only if a special unit actually reaches its off-duty social/drill turn
    if (u.moving > 0) u.moving--;
    if (u.flash > 0) u.flash -= dt;
    if (u.swing > 0) u.swing -= dt;
    u.cd -= dt;
    if(u.s===2) return this.stepCreep(u,dt);
    if (u.summon === 'mage') return this.stepMageSummon(u, dt); // a wizard's transient summon: its own clock and hit count first
    if (u.state === 'return') return this.stepReturn(u,dt);
    if (u.type === 'worker') return this.stepWorker(u, dt);
    if (!u.summon) { const max=this.maxHp(u.s,u.type)*this.heroK(u,'hp'); if(max!==u.max){u.hp*=max/u.max;u.max=max;} }

    const S = this.sides[u.s], foe = this.sides[1 - u.s], fight = this.duelFight(u);
    if (this.duel.challenge && this.duel.seat[u.s]===u && !fight) {
      u.target=null;u.slot=null;u.hunt=null;u.anchor=false;u.drill=null;u.still=0;
      const C=this.duel.challenge,R=C.ritual,o=this.duel.seat[1-u.s],sign=u.s?1:-1;
      if(!R||R.stage==='feast'){if(u.watch)return this.watchStep(u,dt);return;}
      let p={x:ISLE.x+sign*.45,y:ISLE.y,r:0};
      if(R.stage==='taunt'){const [dx,dy]=DUEL_PACE[(Math.floor((this.time-R.tauntAt)/DUEL_RITUAL.tauntEvery)+(u.s?1:0))%DUEL_PACE.length];p={x:ISLE.x+sign*dx,y:ISLE.y+sign*dy,r:0};}
      if(Math.hypot(u.x-p.x,u.y-p.y)>.17)this.approach(u,p,dt*(R.stage==='taunt'?.58:1));
      else if(o){u.dir=Math.atan2(o.x-u.x,o.y-u.y);u.anchor=true;}
      else u.dir=u.s?-Math.PI/2:Math.PI/2;
      return;
    }
    const loaf = this.loafHeal(u.s);
    if (u.loaf && !fight && u.hp <= u.max - loaf) { u.loaf = 0; u.hp += loaf; S.econ.eaten++; this.emit('loaf', { s: u.s, x: u.x, y: u.y }); } // the ration, eaten once it is worth a whole loaf
    if(u.type==='champion') for(const a of this.units) if(a.s===u.s&&a!==u&&a.hp>0&&Math.hypot(a.x-u.x,a.y-u.y)<3.4&&!this.apart(u,a)) a.hp=Math.min(a.max,a.hp+2*dt);
    if(HEROES[u.type]) this.heroSignature(u);
    u.anchor = false; u.drill = null; if (u.meal && (u.state !== 'guard' || u.meal.at.hp <= 0)) u.meal = null;
    const look = (u.look -= dt) <= 0;
    if (look) {
      u.look = 0.3;
      // Time since u last got anywhere: shuffling on the spot counts as standing still.
      if (u.lx == null || Math.hypot(u.x - u.lx, u.y - u.ly) > 0.35) { u.lx = u.x; u.ly = u.y; u.still = 0; } else u.still = (u.still || 0) + 0.3;
      u.lost = this.regionAt(u.x, u.y) !== this.mainRegion;
      if (HEROES[u.type] && u.state === 'guard') { // out after a rival and badly hurt: break off and go home to recover
        if (fight) { u.flee = false; u.hunt = null; } // a sanctioned 1v1 on the isle is fought out: nobody breaks off, it ends in a death
        else if (u.hunt && u.hp < u.max * 0.4) { u.rest = u.flee = true; u.hunt = null; }
        else if (this.duel.seat[u.s] === u && u.hp < u.max * 0.4) { u.rest = u.flee = true; this.unseat(u); } // hurt while holding the seat, no fight begun: give it up and walk home
        else if (u.flee && (u.hp >= u.max * 0.9 || Math.hypot(u.x - this.cx(S.keep), u.y - this.cy(S.keep)) < 13)) u.flee = false;
      }
      u.target = this.findTarget(u);
      this.defendAim(u);
    }
    if (u.lost && this.rescue(u, dt)) return;
    if (u.target && u.target.hp <= 0) { u.target = this.findTarget(u); this.defendAim(u); }
    if (u.summon && u.target && (u.target.w ? this.duel.truce : this.apart(u, u.target) || (this.duel.challenge && this.onIsle(u.target)))) { u.target = null; u.slot = null; } // conjured: drop an aim the truce or the arena has since put out of bounds
    if (u.slot && (u.slot.t !== u.target || u.slot.t.hp <= 0)) u.slot = null;

    if (u.type === 'caster' && !this.social.feuding(u) && this.clericHeal(u)) return;
    if (u.type === 'bard') return this.stepBard(u, dt);

    let t = u.target;
    if (t) {
      // Buildings are surrounded by everyone; moving enemies only by those who must touch them.
      const slotted = !!t.w || this.range(u) < 2;
      if (slotted && (!u.slot || (look && (u.slot.rank > 0 || !this.open((this.cx(t) + u.slot.ox) | 0, (this.cy(t) + u.slot.oy) | 0))))) {
        this.pickSlot(u, t);
        // No room on the fighting line: hit something else nearby rather than queue.
        if ((!u.slot || (u.slot.rank > 0 && this.range(u) < 2)) && this.dist(u, t) > this.range(u)) {
          const alt = this.findTarget(u, t);
          if (alt) { this.giveUp(u, t, 4); t = u.target = alt; u.slot = null; if (t.w || this.range(u) < 2) this.pickSlot(u, t); }
        }
      }
      const s = u.slot, inRange = this.dist(u, t) <= this.range(u);
      if (inRange) {
        u.anchor = true; u.still = 0;
        if (u.cd <= 0) this.attack(u, t); else u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y);
        // Dress the line on a building so those arriving behind have somewhere to go.
        if (t.w && s && s.rank === 0 && Math.hypot(this.cx(t) + s.ox - u.x, this.cy(t) + s.oy - u.y) > 0.15) { const d = u.dir; this.toSlot(u, t, dt * 0.6); u.dir = d; }
        return;
      }
      const queued = s && s.rank > 0 && Math.hypot(this.cx(t) + s.ox - u.x, this.cy(t) + s.oy - u.y) < 0.4;
      if (u.still > 1.5 && !queued && !fight && u.defend?.foe === t && t.hp > 0) { u.slot=null; u.still=0; } // a defender refreshes its approach without abandoning a live raider
      else if (u.still > 1.5 && !queued && !fight) { // going nowhere: give this target up for a while and look again (never the rival in a 1v1)
        this.giveUp(u, t, 5); u.slot = null; u.still = 0; u.target = this.findTarget(u);
        return;
      }
      if (u.slot) this.toSlot(u, t, dt); else this.approach(u, t, dt);
      return;
    }
    if (u.summon) { // conjured or risen with nothing eligible in reach: press on along the central open lane toward the enemy, holding through the isle truce and at the watched front
      const M = LANES[1], n = M.length, fx = u.s ? -1 : 1;
      let i = 0; while (i < n && (M[u.s ? n - 1 - i : i][0] - u.x) * fx < 2) i++;
      if (this.duel.truce) { // isle truce: step only to the next own-side real-land mid waypoint the foe does not cover; never onto bridge/isle, never past MID, no keep fallback
        const land = (x, y) => { const k = idx(Math.floor(x), Math.floor(y)); return !this.map.island[k] && !this.map.bridge[k]; };
        const t = i < n ? M[u.s ? n - 1 - i : i] : null;
        if (!t || !land(u.x, u.y) || !land(t[0], t[1]) || (t[0] - MID) * fx >= 0 || this.covered(foe.s, t[0], t[1]) || (this.watchingDevelopment() && (t[0] - MID) * fx > WATCH_DEVELOPMENT.patrolPush)) { u.still = 0; return; }
        return this.walk(u, this.fieldTo({ x: t[0], y: t[1] }), dt, true);
      }
      const q = i < n ? M[u.s ? n - 1 - i : i] : [this.cx(foe.keep), this.cy(foe.keep)];
      if (this.watchingDevelopment() && (q[0] - MID) * fx > WATCH_DEVELOPMENT.patrolPush) { u.still = 0; return; }
      if (i >= n) return this.approach(u, foe.keep, dt);
      return this.walk(u, this.fieldTo({ x: q[0], y: q[1] }), dt, true);
    }
    if (u.state === 'guard') {
      u.still = 0; // standing in the ranks is not being stuck: a raid must be answered at once
      if (u.hp < u.max && !fight) u.hp = Math.min(u.max, u.hp + dt * 1.5); // no mending at rest mid-duel
      if (HEROES[u.type]) { // between waves a healthy hero hunts the nearest neutral camp on their own bank
        if (u.hp < u.max * 0.4) u.rest = true; else if (u.hp >= u.max * 0.9) u.rest = false;
        const D = this.duel, seated = D.seat[u.s] === u;
        if (fight) { u.hunt = null; const o = D.seat[1 - u.s]; if (o) { u.target = o; this.approach(u, o, dt); } return; } // a 1v1 is fought out: no meal, no camp, no retreat
        if (!u.target && this.heroMeal(u, dt)) { if (seated) this.unseat(u); return; }
        const c = !u.rest && this.huntCamp(u);
        if (c) { if (seated) this.unseat(u); u.hunt = null; if (Math.hypot(c.x - u.x, c.y - u.y) > 1.5) this.approach(u, { x: c.x, y: c.y, r: 0 }, dt); return; }
        const isle = !u.rest && this.isleSpot(u); // no camp to hunt: wait on the duel isle to be challenged
        if (isle) { u.hunt = null; if (Math.hypot(isle.x - u.x, isle.y - u.y) > 0.3) this.approach(u, isle, dt); else u.dir = u.s ? -1.5708 : 1.5708; return; }
        if (seated) this.unseat(u);
        const h = u.hunt = u.rest ? null : this.huntRival(u); // no camp left: look for the enemy's hero instead
        if (h) { if (h.t || Math.hypot(h.x - u.x, h.y - u.y) > 0.6) this.approach(u, h.t || h, dt); else u.dir = u.s ? -1.5708 : 1.5708; return; }
      }
      if(HEROES[u.type]&&u.s===EVIL&&!u.rest)u.easy=this.time;
      if (this.social.act(u, dt)) return; // talking, duelling or mourning: the ranks can wait
      return this.drillStep(u, dt);
    }
    // March: lane waypoints, then the enemy keep. A wave sent to the stands watches the duel there instead.
    if (u.watch) return this.watchStep(u, dt);
    const L = LANES[u.lane], k = u.step;
    if(this.watchingDevelopment()&&!this.duel.truce){
      const next=k>=L.length?[this.cx(foe.keep),this.cy(foe.keep)]:L[u.s?L.length-1-k:k];
      if((next[0]-MID)*(u.s?-1:1)>WATCH_DEVELOPMENT.patrolPush){
        u.patrolAt??=this.time;u.still=0;
        if(this.time-u.patrolAt>=WATCH_DEVELOPMENT.patrolHold){u.state='return';u.returnSpot=null;u.patrolAt=null;u.target=null;u.slot=null;}
        return;
      }
    }
    if (this.duel.truce) { const q = k >= L.length ? [this.cx(foe.keep), this.cy(foe.keep)] : L[u.s ? L.length - 1 - k : k]; if (this.covered(foe.s, q[0], q[1])) { u.still = 0; return; } } // the isle truce: the wave halts short of the enemy's guns, and marches on when it ends
    if (k >= L.length) return this.approach(u, foe.keep, dt);
    const p = L[u.s ? L.length - 1 - k : k],dTo=Math.hypot(p[0]-u.x,p[1]-u.y);
    const prev=k>0?L[u.s?L.length-k:k-1]:null;
    // A flank can pass the plane of a corner without touching its exact center. Do not turn the column back.
    const passed=prev&&dTo<4.5&&(u.x-p[0])*(p[0]-prev[0])+(u.y-p[1])*(p[1]-prev[1])>0;
    if (dTo < 2 || passed || u.still > 2.4) { u.step++; u.still = 0; return; } // a blocked waypoint is skipped, not waited on
    const f=u.marchForm;
    if(f&&f.until>=this.time&&!this.duel.truce&&!u.defend){
      if(f.leader===u)dt*=f.pace;
      else if(f.leader.hp>0&&!f.leader.target&&!f.leader.watch&&f.leader.state==='march'){
        const x=f.leader.x+f.dx,y=f.leader.y+f.dy,d=Math.hypot(x-u.x,y-u.y);
        const forward=u.s?-1:1,departing=Number.isFinite(u.marchStartX)&&(u.x-u.marchStartX)*forward<6;
        const backToRank=departing&&(x-u.x)*forward<-.02; // first join the road; dress into a trailing row only as it catches up
        // Only steer locally into a slot on real walkable ground; at a bend, obstruction or wider gap use
        // the usual waypoint field. Never invent a path across a river, nor wait for a leader unable to move.
        if(!backToRank&&d<5&&this.open(x|0,y|0)&&this.clearLine(u,x,y)&&u.still<1.2){
          if(d>.08)this.steer(u,x,y,dt);else u.dir=f.leader.dir;
          if(d<.2)u.still=0;
          return;
        }
      }
    }
    this.walk(u, this.fieldTo({ x: p[0], y: p[1] }), dt, true);
  }
  // Moving waves dress into class rows, not a rigid collision object. Reuse the existing lane field for
  // the lead soldier, and only local steering for nearby followers. No dynamic per-slot path fields.
  planMarch() {
    if(this.time<(this.marchPlanAt||0))return;
    this.marchPlanAt=this.time+.25;
    const groups=new Map();
    for(const u of this.units){
      u.marchForm=null;
      if(u.s>1||u.hp<=0||u.state!=='march'||u.type==='worker'||u.type==='bard'||u.summon||u.wave==null||u.watch||u.defend||u.patrolAt!=null||u.lost)continue;
      const key=u.s+':'+u.wave+':'+u.lane;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(u);
    }
    if(this.duel.truce)return;
    for(const a of groups.values()){
      if(a.length<3||a.some(u=>u.target&&u.target.hp>0))continue;
      const sortKey=u=>HEROES[u.type]?-1:DRILL_ORDER.indexOf(u.type);
      a.sort((u,v)=>sortKey(u)-sortKey(v)||u.id-v.id);
      const front=a.filter(u=>sortKey(u)===sortKey(a[0])),lead=front[(front.length-1)>>1];
      if(a.some(u=>Math.hypot(u.x-lead.x,u.y-lead.y)>13)||lead.still>1.2)continue;
      const lane=LANES[lead.lane];if(!lane||lead.step>=lane.length)continue;
      const p=lane[lead.s?lane.length-1-lead.step:lead.step],dx=p[0]-lead.x,dy=p[1]-lead.y,len=Math.hypot(dx,dy);
      if(len<.5)continue;
      const fx=dx/len,fy=dy/len,lx=-fy,ly=fx;
      const open=(x,y)=>this.open(x|0,y|0);
      // The row compresses to single file wherever its shoulders would otherwise be in trees, water or walls.
      const files=[-1.2,1.2].every(d=>open(lead.x+lx*d,lead.y+ly*d)&&open(lead.x+fx*1.4+lx*d,lead.y+fy*1.4+ly*d))?3:1;
      const ranked=[lead,...a.filter(u=>u!==lead)],slots=[];let back=0;
      for(let i=0;i<ranked.length;){
        const type=sortKey(ranked[i]);let j=i+1;while(j<ranked.length&&sortKey(ranked[j])===type)j++;
        const sp=ranked[i].type==='heavy'?1.15:.9;
        while(i<j){
          const n=Math.min(files,j-i);
          // Keep the walking leader in the central front position, others staggered on each flank.
          const offsets=i===0?[0,-sp,sp]:n===1?[0]:n===2?[-sp*.5,sp*.5]:[-sp,0,sp];
          for(let k=0;k<n;k++){const u=ranked[i+k],d=offsets[k],ox=-back*fx+lx*d,oy=-back*fy+ly*d;if(u!==lead&&open(lead.x+ox,lead.y+oy)&&Math.hypot(u.x-lead.x-ox,u.y-lead.y-oy)<5&&Math.abs(u.step-lead.step)<=1)slots.push({u,dx:ox,dy:oy});}
          i+=n;back+=sp+.18;
        }
        back+=.12;
      }
      if(slots.length<2)continue;
      const until=this.time+.3;
      const pace=Math.min(1,Math.max(.65,Math.min(...a.map(u=>this.speed(u)))/this.speed(lead)*(slots.length<a.length-1?.8:.9)));
      lead.marchForm={leader:lead,pace,until,files};
      for(const f of slots)f.u.marchForm={leader:lead,dx:f.dx,dy:f.dy,until};
    }
  }
  // ---------- musicians ----------
  speed(u) { return UNITS[u.type].speed * (u.haste > this.time ? MUSIC.haste : 1) * (u.chill > this.time ? GOD.shards.chill : 1); } // a drummer's beat quickens the step; blizzard shards chill it
  // Who a musician can serve right now: nearby nonhero soldiers of its own side (never workers, heroes, musicians or
  // anyone else's units) not served in the last few seconds. The bard picks the most wounded; the drummer, the nearest
  // marchers. Ties go to the lower id, so a seed always plays out the same.
  audience(u) {
    const good = u.s === GOOD, d = a => Math.hypot(a.x - u.x, a.y - u.y);
    const list = this.units.filter(a => a.s === u.s && a !== u && a.hp > 0 && a.type !== 'worker' && a.type !== 'bard' && !HEROES[a.type] && d(a) <= MUSIC.range && this.time >= (a.cheer || 0) && (good ? a.hp < a.max - 1e-9 : a.state === 'march'));
    return list.sort(good ? (a, b) => a.hp / a.max - b.hp / b.max || a.id - b.id : (a, b) => d(a) - d(b) || a.id - b.id).slice(0, MUSIC.most);
  }
  // A performance: a visible wind-up, then the effect on whoever is still eligible at that moment. A musician that falls
  // during the wind-up performs nothing (reap removes it). Returns true while performing.
  perform(u) {
    const k = u.s === GOOD ? 0 : 1;
    if (u.sing) {
      if (this.time < u.sing) return true;
      const picks = this.audience(u);
      for (const a of picks) { if (!k) a.hp = Math.min(a.max, a.hp + MUSIC.heal); else a.haste = this.time + MUSIC.hasteFor; a.cheer = this.time + MUSIC.lock[k]; }
      u.sing = 0; u.songAt = this.time + MUSIC.rest[k] * this.upCut(u.s, 'musichall');
      this.emit('perform', { s: u.s, x: u.x, y: u.y, kind: k ? 'beat' : 'refrain', to: picks.map(a => [a.x, a.y]) });
      return false;
    }
    if (this.time < (u.songAt || 0) || !this.audience(u).length) return false;
    u.sing = this.time + MUSIC.windup; this.emit('tune', { s: u.s, x: u.x, y: u.y, kind: k ? 'beat' : 'refrain' });
    return true;
  }
  // Musicians never pick a target and never strike. Between waves they stand in the drill ranks; on campaign they keep
  // just behind the nearest soldier of their own wave and walk home when none is left.
  stepBard(u, dt) {
    u.target = null; u.slot = null;
    const busy = this.perform(u);
    if (u.state === 'march') {
      let lead = null, bd = 1e9;
      for (const a of this.units) if (a.s === u.s && a.hp > 0 && a.state === 'march' && a.wave === u.wave && a.type !== 'worker' && a.type !== 'bard') { const d = Math.hypot(a.x - u.x, a.y - u.y); if (d < bd) { bd = d; lead = a; } }
      if (!lead) { u.state = 'guard'; u.wave = null; return; }
      if (!busy && bd > 1.6) this.approach(u, lead, dt);
      return;
    }
    if (u.hp < u.max) u.hp = Math.min(u.max, u.hp + dt * 1.5);
    if (!busy) { if(u.s===EVIL){u.easy=this.time;if(this.social.act(u,dt))return;} this.drillStep(u, dt); }
  }
  // ---------- formation drill ----------
  // Soldiers waiting for the next wave parade on the road in front of their keep: one rank per class, pikes in front,
  // then swords, archers, clerics, wizards and cavalry. The block practises arms, marches out and back, and musters at
  // the front just before the wave leaves. Everything here is ordinary movement and harmless: no damage is ever dealt.
  butts(s) { const C = this.sides[s].court; return [-1.6, 1.6].map(d => ({ x: C.face + C.dir * (COURT.depth - 0.6), y: C.axis + d * C.dir })); } // straw targets at the far end of the forecourt
  planDrill(S, dt) {
    const s = S.s, D = S.drill ||= { adv: 0, phase: 'dress', tt: 0, n: 0 }, left = this.waveAt - this.time;
    D.off = left < LEAVE.from && left > LEAVE.until; // dismissed after the wave has gone, recalled in good time for the next
    const all = this.units.filter(u => u.s === s && u.state === 'guard' && u.hp > 0 && u.type !== 'worker');
    const troops = all.filter(u => !HEROES[u.type]).sort((a, b) => DRILL_ORDER.indexOf(a.type) - DRILL_ORDER.indexOf(b.type) || a.id - b.id);
    const n = troops.length, wide = n <= 6 ? 3 : n <= 12 ? 4 : n <= 24 ? 5 : 6, posts = []; let back = 0, rank = 0;
    for (let i = 0; i < troops.length;) {
      const type = troops[i].type, sp = type === 'heavy' ? 1.1 : 0.85; let j = i; while (j < troops.length && troops[j].type === type) j++;
      for (const files = type === 'heavy' ? 4 : wide; i < j; rank++, back += sp + 0.1) {
        const m = Math.min(files, j - i); for (let f = 0; f < m; f++) posts.push([troops[i + f], -back, (f - (m - 1) / 2) * sp, rank]);
        i += m;
      }
      back += 0.15;
    }
    // The block forms up on the forecourt with its rear rank just off the keep's gate, and parades a few paces out and
    // back; a deep block has less room to march. Distances are measured from the gate toward the battlefield.
    const C = S.court, frontMax = COURT.depth - 2.7, frontMin = Math.min(frontMax, Math.max(3.4, 1.2 + back)), travel = Math.min(3.5, frontMax - frontMin);
    const tt = D.tt = (this.time + s * 10) % 20, muster = this.waveAt - this.time < 6, goal = muster || (tt >= 5 && tt < 14) ? travel : 0;
    D.adv = clamp(D.adv + clamp(goal - D.adv, -dt, dt), 0, travel);
    D.phase = D.off ? 'leave' : Math.abs(goal - D.adv) > 1e-6 ? 'march' : muster ? 'muster' : tt < 5 || (tt >= 10 && tt < 14) ? 'arms' : 'dress';
    const gate = s ? W - C.face : C.face; D.n = n; D.front = gate + frontMin + D.adv; // as seen from Good's side of the map
    const put = (u, fx, ly, rank) => { const x = C.face + C.dir * (fx - gate), y = C.axis + C.dir * ly; u.post = this.open(x | 0, y | 0) ? { x, y, rank, face: s ? -1.5708 : 1.5708 } : null; };
    for (const u of all) u.post = null;
    if (D.off) return;
    for (const [u, lx, ly, r] of posts) put(u, D.front + lx, ly, r);
    all.filter(u => HEROES[u.type]).forEach((u, i) => put(u, D.front + 1.4, [0, -1.5, 1.5][i % 3], -1)); // heroes command from the front
  }
  drillStep(u, dt) {
    const p = u.post, D = this.sides[u.s].drill;
    if (!p && D?.off && this.stableStock.visit(u, dt)) return;
    if (!p && D?.off && this.errandStep(u, dt)) return;
    if (!p) { const g = this.guardSpot(u); if (Math.hypot(g.x - u.x, g.y - u.y) > 0.8) this.approach(u, g, dt); return; }
    u.errand = null;
    const d = Math.hypot(p.x - u.x, p.y - u.y);
    if (d >= .03) {
      u.drill = d>1.2?'fall-in':D.phase==='march'?'march':'fall-in';
      if(this.clearLine(u,p.x,p.y,true))this.steer(u,p.x,p.y,dt);else this.walk(u,this.fieldTo(p),dt);
      return;
    }
    u.dir = p.face; u.drill = D.phase;
    if (D.phase !== 'arms' || p.rank < 0) return;
    // Arms practice on a shared beat that ripples back through the ranks.
    const far = this.range(u) >= 2, period = far ? 3.2 : 1.6, at = D.tt - p.rank * 0.25, k = Math.floor(at / period);
    if (k === u.beat) return;
    u.beat = k; if (k < 0 || at - k * period > 0.2) return;
    u.swing = 0.35;
    if (u.type === 'ranged') { // a volley at the straw butts down the road
      const b = this.butts(u.s)[(p.y < H / 2) === !u.s ? 0 : 1], len = Math.hypot(b.x - u.x, b.y - u.y);
      this.shots.push({ id: this.nextId++, s: u.s, kind: 'arrow', x0: u.x, y0: u.y, h0: 0.9, t: null, tx: b.x, ty: b.y, dmg: 0, siege: 0, age: 0, life: Math.max(0.3, len / 11), drill: true });
    } else if (far) this.emit('drill', { s: u.s, unit: u.type, x: u.x, y: u.y });
  }
  // ---------- errands ----------
  // Off duty, a soldier walks to the door of one of their own town's standing buildings, stays a few seconds and moves
  // on to another: never out of town, never far, and by the trodden paths. A threat or the recall ends it at once,
  // because targets and drill posts are both decided before this is reached.
  pickErrand(u) {
    const r = this.erand, list = HAUNTS[HEROES[u.type] ? 'hero' : u.type]; let best = null, bs = 0;
    for (const b of this.buildings) if (b.s === u.s && b.done && b.hp > 0 && b !== u.lastVisit) {
      const k = list.indexOf(b.type), d = Math.hypot(this.cx(b) - u.x, this.cy(b) - u.y); if (k < 0 || d > 16) continue;
      const door = this.door(b);
      const visitors = this.units.filter(a => a !== u && a.errand?.b === b);
      const x = [0, -0.75, 0.75].map(offset => door.x + offset).find(x =>
        this.open(x | 0, door.y | 0) && visitors.every(a => Math.abs(x - a.errand.x) >= u.r + a.r));
      if (x === undefined) continue;
      const v = (k ? 1 : 2.5) * (0.3 + r()) / (4 + d); if (v > bs) { bs = v; best = { b, x, y: door.y }; }
    }
    if (!best) return null;
    return { ...best, r: 0, by: this.time + 14, stay: 2.5 + r() * 3, at: 0 };
  }
  errandStep(u, dt) {
    let e = u.errand;
    if (!e || e.b.hp <= 0 || (!e.at && this.time > e.by)) e = u.errand = this.pickErrand(u);
    if (!e) return false;
    if (!e.at) {
      if (Math.hypot(e.x - u.x, e.y - u.y) > 0.1) { this.approach(u, e, dt, true); return true; }
      e.at = this.time; this.emit('errand', { s: u.s, unit: u.type, building: e.b.type, x: u.x, y: u.y });
    } else if (Math.hypot(e.x - u.x, e.y - u.y) > 0.1) { this.steer(u, e.x, e.y, dt); return true; } // jostled off the doorstep by the crowd: step back to it
    u.dir = Math.atan2(this.cx(e.b) - u.x, this.cy(e.b) - u.y);
    if (this.time - e.at > e.stay) { u.lastVisit = e.b; u.visits = (u.visits || 0) + 1; u.errand = null; }
    return true;
  }
  // A wounded hero, or one back from clearing a camp, walks to the tavern, pays for a meal in food and sits down to
  // it. No tavern, no food or a recent meal: they recover slowly at their post instead. Returns true while occupied.
  mealDue(u) { return !!HEROES[u.type] && (!!u.meal || ((u.rest || u.hungry) && !!this.tavern(u.s) && this.time >= (u.mealAt || 0) && this.sides[u.s].grain >= TAVERN.food)); }
  heroMeal(u, dt) {
    const S = this.sides[u.s], T = this.tavern(u.s);
    if (u.meal && u.meal.at !== T) u.meal = null; // the tavern fell with the hero at the table
    // The table is the bench by the door, in front of the building; beside it if that ground is taken.
    const front = T && { x: this.cx(T) - 0.45, y: T.y + T.h + 0.5, r: 0 }, seat = !T ? null : this.open(front.x | 0, front.y | 0) ? front : { x: T.x - 0.5, y: this.cy(T), r: 0 };
    if (!u.meal) {
      if (!this.mealDue(u)) return false;
      if (Math.hypot(seat.x - u.x, seat.y - u.y) > 0.3) { this.approach(u, seat, dt, true); return true; }
      S.grain -= TAVERN.food; u.meal = { at: T, left: TAVERN.time, sip: 0 }; this.emit('meal', { s: u.s, unit: u.type, x: u.x, y: u.y, first: true });
    }
    if (Math.hypot(seat.x - u.x, seat.y - u.y) > 0.5) { this.approach(u, seat, dt, true); return true; }
    u.dir = 1.5708; u.meal.left -= dt; u.hp = Math.min(u.max, u.hp + u.max * TAVERN.heal * this.upK(u.s, 'tavern') * dt);
    if ((u.meal.sip -= dt) <= 0) { u.meal.sip = 1.2; this.emit('meal', { s: u.s, unit: u.type, x: u.x, y: u.y }); }
    if (u.meal.left <= 0) { u.meal = null; u.hungry = false; u.mealAt = this.time + TAVERN.cooldown; u.meals = (u.meals || 0) + 1; }
    return true;
  }
  huntCamp(u) {
    let best = null, bd = 1e9;
    for (const c of this.camps) if (!c.cleared && (c.x < W / 2) === !u.s && this.regionAt(c.x, c.y) === this.mainRegion) { const d = Math.hypot(c.x - u.x, c.y - u.y); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  // Under side s's guns: inside its town (the same radius its guards defend) or within reach of one of its finished towers.
  covered(s, x, y) { return this.buildings.some(b => b.s === s && b.done && b.hp > 0 && (b.type === 'tower' || b.type === 'keep') && Math.hypot(this.cx(b) - x, this.cy(b) - y) < (b.type === 'keep' ? 15 : BUILDINGS.tower.range+1.5)); }
  // With no camp left to hunt on their own bank, a healthy hero goes after a living enemy hero. Returns { t } for a
  // rival worth walking to: reachable, outside the enemy town and the reach of its towers, with at most two soldiers and no
  // second hero beside them. When every rival is still under cover the hero waits in the open at their own end of the
  // middle bridge (returns that spot), where two such heroes find each other; not while enemy soldiers are about.
  // Null (drill as usual) when the enemy has no hero, the town is threatened or this hero is not fit for it. The fight
  // itself is ordinary combat: once the rival is in sight findTarget picks them like any other enemy.
  huntRival(u) {
    const foe = 1 - u.s, K = this.sides[u.s].keep, army = this.units.filter(e => e.s === foe && e.hp > 0 && e.type !== 'worker'), rivals = army.filter(e => HEROES[e.type]);
    if (!rivals.length || (!u.hunt && u.hp < u.max * 0.6)) return null;
    if (army.some(e => Math.hypot(e.x - this.cx(K), e.y - this.cy(K)) < 15)) return null; // the town comes first
    const beside = (x, y, r, not) => army.reduce((n, e) => n + (e !== not && Math.hypot(e.x - x, e.y - y) < r ? (HEROES[e.type] ? 3 : 1) : 0), 0);
    let best = null, bd = 1e9;
    for (const e of rivals) { const d = Math.hypot(e.x - u.x, e.y - u.y); if (d < bd && !this.apart(u, e) && !this.covered(foe, e.x, e.y) && beside(e.x, e.y, 6, e) <= 2 && this.reachable(u, e)) { bd = d; best = e; } }
    if (best) return { t: best };
    const x = W / 2 + (u.s ? 3.2 : -3.2), y = H / 2;
    return army.some(e => !HEROES[e.type] && Math.hypot(e.x - x, e.y - y) < 12) ? null : { x, y, r: 0 };
  }
  // ---------- bilateral hero challenges ----------
  // Either town may invite a fit rival. A separate seeded stream decides initiator and whether armies resume or withdraw.
  challengeHero(s) {
    const D=this.duel,K=this.sides[s].keep;
    if(this.units.some(e=>e.s===1-s&&e.hp>0&&e.type!=='worker'&&Math.hypot(e.x-this.cx(K),e.y-this.cy(K))<15))return null;
    const fit=u=>u&&u.s===s&&HEROES[u.type]&&u.hp>=u.max*.68&&!u.rest&&!u.flee&&!u.meal&&!u.social&&!u.defend&&!u.lost&&this.time>=(u.isleAt||0)&&
      (u.state==='guard'||u.state==='march')&&(!this.engaged(u)||D.seat[s]===u)&&!this.covered(1-s,u.x,u.y)&&this.regionAt(u.x,u.y)===this.mainRegion;
    if(fit(D.seat[s]))return D.seat[s];
    return this.units.filter(fit).sort((a,b)=>Math.hypot(a.x-ISLE.x,a.y-ISLE.y)-Math.hypot(b.x-ISLE.x,b.y-ISLE.y)||a.id-b.id)[0]||null;
  }
  challengeState(s) {
    const D=this.duel;
    if(this.winner>=0||![0,1].includes(s))return {ready:false,reason:'Battle over'};
    if(D.challenge||D.phase==='fight')return {ready:false,reason:'Duel underway'};
    if(this.regionAt(ISLE.x,ISLE.y)!==this.mainRegion)return {ready:false,reason:'Arena unreachable'};
    if(this.time<(D.cooldown||0))return {ready:false,reason:'Heroes resting',remaining:D.cooldown-this.time};
    if(!this.challengeHero(s))return {ready:false,reason:'No fit hero'};
    if(!this.challengeHero(1-s))return {ready:false,reason:'No fit rival'};
    return {ready:true,reason:'Call a hero duel'};
  }
  callDuel(s) {
    if(!this.challengeState(s).ready)return false;
    const D=this.duel,pair=[this.challengeHero(0),this.challengeHero(1)];
    for(const old of D.seat)if(old&&!pair.includes(old)){old.isled=false;old.isleAt=this.time+15;}
    D.seat=pair;D.challenge={by:s,at:this.time,until:this.time+94};D.nextChallenge=this.time+20;
    for(const u of pair){u.state='guard';u.target=null;u.slot=null;u.hunt=null;u.defend=null;u.watch=null;u.drill=null;u.still=0;u.lx=null;}
    for(const u of this.units)if(u.target?.w){u.target=null;u.slot=null;}
    this.emit('heroChallenge',{s,x:ISLE.x,y:ISLE.y});this.stepDuel();return true;
  }
  // A failed feast must not repeatedly freeze the battle while the sanctuary has no
  // reachable prey. An existing or manually called challenge still gets its full wait.
  retryFeastReady() {
    const D=this.duel;
    if(this.time<(D.foodCheckAt||0))return !D.foodDeferred;
    D.foodCheckAt=this.time+5;
    const w=this.wild;
    if(!w?.hunting||![GOOD,EVIL].every(s=>w.feastReachable(s,DUEL_RITUAL.rounds))){D.foodDeferred=true;return false;}
    D.foodDeferred=false;return true;
  }
  stepChallenge() {
    const D=this.duel,C=D.challenge;
    if(C) {
      if(D.phase==='fight')return;
      if(C.ritual?.cancelled||this.time>C.until||D.seat.some(u=>!u||u.hp<u.max*.4||u.gone||u.state!=='guard'))this.closeChallenge(false);
      return;
    }
    if(D.phase==='fight')return;
    if(D.phase==='wait'&&D.waitSince!=null&&this.time-D.waitSince>150){this.closeChallenge(false);return;}
    // Existing challenges, feasts and countdowns finish untouched. A decisive spectator siege stops
    // issuing fresh invitations so repeated retreats cannot indefinitely interrupt the armies.
    if(this.decisiveWatchSiege()||this.time<D.nextChallenge||!this.retryFeastReady())return;
    D.nextChallenge=this.time+10;
    if(this.challengeState(0).ready)this.callDuel(this.duelRand()<.5?0:1);
  }
  closeChallenge(won) {
    const D=this.duel,C=D.challenge,retreat=!!won&&this.duelRand()<.47,heroes=D.seat.filter(h=>h&&h.hp>0);
    if(!won&&C?.ritual?.stage==='feast'&&![GOOD,EVIL].every(s=>this.duelFeastEnough(s))){D.foodDeferred=true;D.foodCheckAt=this.time;}
    for(const u of this.units){if(u.duelPackFor===C)u.duelPackFor=null;if(u.feastWorker)this.endWatch(u);} // spectators always go back to work, even if their army presses on
    D.challenge=null;D.cooldown=this.time+(won?38:18);D.nextChallenge=D.cooldown;D.waitSince=null;
    for(const h of D.seat)if(h){h.isled=false;h.target=null;h.slot=null;h.taunt=null;h.watch=null;h.isleAt=D.cooldown;}
    D.seat=[null,null];D.phase='idle';D.truce=false;
    if(retreat){
      for(const u of this.units)if(u.s<2&&u.hp>0&&!u.summon&&(u.state==='march'||heroes.includes(u))){
        u.state='return';u.target=null;u.slot=null;u.defend=null;u.still=0;u.lx=null;u.returnSpot=null;
      }
      this.waveAt=Math.max(this.waveAt,this.time+55);
    }
    this.emit('duel',{phase:'idle',x:ISLE.x,y:ISLE.y});
    if(!won)this.emit('duelCancelled',{s:C?.by??0,x:ISLE.x,y:ISLE.y});
    if(won)this.emit('duelOutcome',{s:C?.by??0,retreat,x:ISLE.x,y:ISLE.y});
  }
  stepReturn(u,dt) {
    const S=this.sides[u.s];u.watch=null;u.target=null;u.slot=null;u.anchor=false;u.still=0;
    if(!u.returnSpot){const p=this.door(S.keep),spot=this.openNear(p.x,p.y);u.returnSpot=spot?{x:spot[0],y:spot[1],r:0}:p;}
    if(Math.hypot(u.x-u.returnSpot.x,u.y-u.returnSpot.y)>1.2){this.approach(u,u.returnSpot,dt);return;}
    u.returnSpot=null;u.wave=null;u.lx=null;
    if(u.type==='worker'){if(u.duelRation){S.grain+=u.duelRation;this.emit('duelRationRefund',{s:u.s,unit:u.id,amount:u.duelRation});u.duelRation=0;}this.resumeGather(u);}else{u.state='guard';u.drill=null;u.post=null;}
  }

  // Every duel meal comes from finite freshly hunted and cooked meat. Distinct participants
  // are tracked for this challenge, never counted twice just because they eat a second helping.
  duelMeals(C=this.duel.challenge){
    if(C){C.consumers||=[new Set(),new Set()];C.packed||=[[0,0,0],[0,0,0]];C.lastMeal||=[-Infinity,-Infinity];C.rounds||=[[],[]];C.hunters||=[new Set(),new Set()];C.heroArrived||=[false,false];
      // Freeze this challenge's hunting baseline once; no wildlife ledger means no feast can ever qualify.
      if(C.feastBase===undefined){const L=this.wild?.islandLedger;C.feastBase=L?[0,1].map(s=>L[s]?{killed:+L[s].killed||0,delivered:+L[s].delivered||0,cooked:+L[s].cooked||0,eaten:+L[s].eaten||0,raw:this.wild.spits.filter(p=>p.island&&p.s===s&&!p.gone).reduce((sum,p)=>sum+p.raw,0)}:null):null;}}
    return C;
  }
  // Rations are no longer packed for duels; kept as a safe hook that only prepares meal state.
  packDuelMeal(u){this.duelMeals();}
  duelMeal(u,source){
    const C=this.duelMeals(),hunt=source==='hunt';
    if(hunt&&C&&this.duel.phase==='prepare'){C.consumers[u.s].add(u.id);C.lastMeal[u.s]=this.time;}
    if(hunt&&u.feastWorker){u.feastFed=true;this.emit('duelWorkerFeast',{s:u.s,unit:u.id,x:u.x,y:u.y,source});}
    u.duelMealUntil=this.time+2.4;u.duelMealSource=source;
    this.emit('duelMeal',{s:u.s,unit:u.id,x:u.x,y:u.y,source});
  }

  // Both heroes dine at the same stands as their own people. The challenge reserves genuine stand
  // places and uses ordinary movement from town (or the arena if a hero was already waiting there).
  reserveHeroFeast(C){
    if(C.heroSeats)return;
    C.heroSeats=[];
    for(const h of this.duel.seat){
      if(!h)continue;
      const taken=new Set(this.units.filter(u=>u.s===h.s&&u.watch&&u!==h).map(u=>u.watch.key));
      const p=this.standSlots(h.s).find(q=>!taken.has(q.key));
      if(!p){C.failed=true;continue;}
      C.heroSeats[h.s]=p;h.watch=p;this.packDuelMeal(h);
    }
  }
  duelFeastEnough(s){
    const C=this.duel.challenge?this.duelMeals():null,h=this.duel.seat[s],B=C?.feastBase?.[s],L=this.wild?.islandLedger?.[s];
    if(!C||!h||!B||!L||!C.consumers[s].has(h.id)||C.rounds[s].filter(r=>r.complete).length<DUEL_RITUAL.rounds)return false;
    // This side must have really hunted, hauled, cooked and eaten during this challenge.
    if(!['killed','delivered','cooked','eaten'].every(k=>(+L[k]||0)>B[k]))return false;
    let n=0;for(const id of C.consumers[s]){if(id===h.id)continue;const a=this.units.find(v=>v.id===id);if(a&&a.s===s&&a.hp>0&&!a.dead&&!a.gone)n++;}
    return n>=DUEL_RITUAL.diners;
  }
  duelFeastAge(s){const at=this.duel.challenge?.ritual?.sideAt?.[s];return at==null?0:this.time-at;}
  duelCountdown(){const R=this.duel.challenge?.ritual;return R?.stage==='countdown'?Math.max(0,Math.ceil((R.countAt+DUEL_RITUAL.countdown-this.time)/2)):0;}
  // A feast must finish before the heroes leave their stands. Failed attendance/food or a blocked
  // procession has a finite cancellation deadline; no countdown or combat cheats its way around it.
  ritualReady() {
    const D=this.duel,C=this.duelMeals();if(!C)return false;
    this.reserveHeroFeast(C);
    const atStand=h=>h?.watch&&Math.hypot(h.x-h.watch.x,h.y-h.watch.y)<.38,
      arrived=()=>D.seat.every((u,s)=>u&&Math.hypot(u.x-(ISLE.x+(s?.45:-.45)),u.y-ISLE.y)<.6&&this.onIsle(u));
    if(C.failed){if(!C.ritual)C.ritual={at:this.time,stage:'feast',sideAt:[null,null],allAt:null};C.ritual.cancelled=true;return false;}
    if(!C.ritual) {
      // First party at its real stand begins its own feast, without waiting for the rival.
      // Do not extend the original invitation's travel deadline until both heroes arrive.
      if(!this.units.some(u=>u.s<2&&u.hp>0&&atStand(u)))return false;
      C.ritual={at:this.time,spoken:0,stage:'feast',sideAt:[null,null],allAt:null};
    }
    const R=C.ritual;
    if(R.stage==='feast'){
      const parties=[GOOD,EVIL].map(s=>{
        const crowd=this.units.filter(u=>u.s===s&&u.hp>0&&u.watch);
        return {crowd,seated:crowd.filter(atStand)};
      });
      for(const s of [GOOD,EVIL])if(R.sideAt[s]==null&&parties[s].seated.length){
        R.sideAt[s]=this.time;this.emit('duelFeastStart',{s,x:DUEL_STANDS[s].x,y:DUEL_STANDS[s].y});
      }
      for(const h of D.seat)if(h&&atStand(h))C.heroArrived[h.s]=true;
      if(R.allAt==null&&C.heroArrived.every(Boolean)){R.allAt=this.time;C.until=this.time+DUEL_RITUAL.max+8;}
      const ready=[GOOD,EVIL].every(s=>{
        const hero=D.seat[s],{crowd,seated}=parties[s],age=this.duelFeastAge(s);
        if(R.sideAt[s]==null||age<DUEL_RITUAL.feastMin||!atStand(hero)||!this.duelFeastEnough(s)||seated.filter(u=>u!==hero&&C.consumers[s].has(u.id)).length<DUEL_RITUAL.diners)return false;
        if((age<DUEL_RITUAL.crowdHold&&seated.length<Math.ceil(crowd.length*DUEL_RITUAL.crowd))||this.time-C.lastMeal[s]<2.4)return false;
        // Workers no longer carry duel rations, so there is no carried-food hold here.
        const sp=this.wild?.spits.find(p=>p.island&&p.s===s&&!p.gone);
        return !this.wild?.feasts[s]&&!(sp?.raw>.01);
      });
      if(ready){R.stage='parade';R.finishedAt=this.time;for(const h of D.seat)h.watch=null;C.until=this.time+95;this.emit('duelFeastComplete',{s:C.by,consumers:C.consumers.map(v=>v.size),x:ISLE.x,y:ISLE.y});}
      else if(R.allAt!=null&&this.time-R.allAt>=DUEL_RITUAL.max)R.cancelled=true;
      return false;
    }
    if(R.stage==='parade'){if(arrived()){R.stage='taunt';R.tauntAt=this.time;}return false;}
    if(R.stage==='taunt'){
      const elapsed=this.time-R.tauntAt;
      if(R.spoken<DUEL_TAUNTS&&elapsed>=R.spoken*DUEL_RITUAL.tauntEvery){
        const s=(C.by+R.spoken)%2,u=D.seat[s],pattern=R.spoken;
        u.taunt={pattern,until:this.time+DUEL_RITUAL.tauntEvery-.4};u.swing=.28;
        this.emit('duelTaunt',{s,unit:u.id,pattern,x:u.x,y:u.y});R.spoken++;
      }
      if(elapsed>=DUEL_TAUNTS*DUEL_RITUAL.tauntEvery){R.stage='align';for(const h of D.seat)h.taunt=null;}
      return false;
    }
    if(R.stage==='align'){if(arrived()){R.stage='countdown';R.countAt=this.time;R.lastCount=0;}return false;}
    if(R.stage==='countdown'){
      if(!arrived()){R.stage='align';return false;}
      const value=this.duelCountdown();if(value&&value!==R.lastCount){R.lastCount=value;this.emit('duelCountdown',{value,x:ISLE.x,y:ISLE.y});}
      return this.time-R.countAt>=DUEL_RITUAL.countdown;
    }
    return false;
  }
  // ---------- the duel isle ----------
  // One hero per side may hold the side's seat on the isle (ISLE). A seated hero standing on the islet is sealed: only the
  // other side's sealed hero may strike, heal, ward or curse them, and they touch nobody else; nothing ever moves them
  // there but their own feet. duel.phase: 'idle', nobody on the islet; 'wait', one sealed hero waiting to be challenged,
  // which is the truce (no building takes damage, and waves halt short of the enemy's guns); 'fight', both sealed, a 1v1
  // until one falls or leaves. Only that fight's kill counts as a side's duel win (duelWins).
  onIsle(u) { return inside(u.x | 0, u.y | 0) && this.map.isle[idx(u.x | 0, u.y | 0)] === 1; }
  sealed(u) { return !!u && (u.s === GOOD || u.s === EVIL) && this.duel.seat[u.s] === u && !!u.isled; }
  apart(a, b) {
    if(this.duel.challenge&&(a?.watch||b?.watch||this.duel.phase!=='fight'&&((a&&this.duel.seat[a.s]===a)||(b&&this.duel.seat[b.s]===b))))return true;
    const sa = this.sealed(a), sb = this.sealed(b); return sa !== sb || (sa && this.duel.phase !== 'fight'); } // a and b may not touch
  duelFight(u) { return this.duel.phase === 'fight' && this.sealed(u); } // in a sanctioned 1v1 right now: fought to a death, no retreat or mending
  // u and e hold the two seats and are not both on the islet yet: they keep their fight for the isle and do not seek each
  // other out on the way (anyone else may still strike either of them there).
  isleBound(u, e) { const D = this.duel; return !!u && !!e && (u.s === GOOD || u.s === EVIL) && e.s === 1 - u.s && D.seat[u.s] === u && D.seat[e.s] === e && !(u.isled && e.isled); }
  // Where a hero with no camp to hunt stands to wait: their side's seat, if free and they are fit, a rival hero is at home
  // to answer (one away with a wave cannot), and their own town is not under attack when they set out. Null otherwise.
  isleSpot(u) {
    const D = this.duel, s = u.s, mine = D.seat[s] === u, K = this.sides[s].keep;
    if(!mine&&(this.decisiveWatchSiege()||!this.retryFeastReady()))return null; // no new seat during decisive siege; existing duels still fight
    if ((!mine&&this.time<Math.max(u.isleAt||0,D.cooldown||0)) || (D.seat[s] && !mine)) return null;
    if (!this.units.some(e => e.s === 1 - s && e.hp > 0 && HEROES[e.type] && e.state === 'guard')) return null;
    if (!mine) {
      if (u.hp < u.max * 0.6 || this.regionAt(ISLE.x, ISLE.y) !== this.mainRegion) return null;
      if (this.units.some(e => e.s === 1 - s && e.hp > 0 && e.type !== 'worker' && Math.hypot(e.x - this.cx(K), e.y - this.cy(K)) < 15)) return null; // the town comes first
      D.seat[s] = u;
    }
    return { x: ISLE.x + (s ? 0.45 : -0.45), y: ISLE.y, r: 0 };
  }
  unseat(h) { const D = this.duel; if (D.seat[h.s] === h) D.seat[h.s] = null; h.isled = false; this.stepDuel(); }
  stepDuel() {
    const D = this.duel, was = D.phase;
    for (const h of D.seat) if (h && (h.hp <= 0 || h.gone || h.state !== 'guard')) { D.seat[h.s] = null; h.isled = false; }
    for (const h of D.seat) if (h) h.isled = this.onIsle(h) || (was === 'fight' && h.isled && Math.hypot(h.x - ISLE.x, h.y - ISLE.y) < ISLE.len + 1); // jostled to the shore mid-fight is still the fight
    const [a, b] = D.seat, n = (a?.isled ? 1 : 0) + (b?.isled ? 1 : 0);
    if(n===2&&!D.challenge&&was!=='fight')D.challenge={by:this.duelRand()<.5?0:1,at:this.time,until:this.time+94};
    D.phase = D.challenge&&was!=='fight' ? (this.ritualReady()?'fight':'prepare') : n === 2 ? 'fight' : n ? 'wait' : 'idle'; D.truce = n === 1 || !!D.challenge;
    if(D.phase==='fight'&&was!=='fight')for(const h of D.seat)if(h)h.taunt=null;
    if(D.phase==='wait'&&was!=='wait')D.waitSince=this.time;else if(D.phase!=='wait')D.waitSince=null;
    if (D.phase === was) return;
    for (const u of this.units) if (u.target && (u.target.w ? this.sealed(u) || D.truce : this.apart(u, u.target))) { u.target = null; u.slot = null; } // no stale aim across the seal
    if (D.phase === 'fight') { a.target = b; b.target = a; a.slot = b.slot = null; }
    this.emit('duel', { phase: D.phase, x: ISLE.x, y: ISLE.y });
  }
  // A seated hero falls. Struck down by the other seated hero in a fight: the winner's side scores a duel win.
  duelDeath(u) {
    const D = this.duel, o = D.seat[1 - u.s];
    const won=D.phase === 'fight' && o && o.hp > 0 && o.isled && u.last === o.id;
    if (won) { this.sides[o.s].duelWins++; o.duelWins = (o.duelWins || 0) + 1; this.emit('duelWin', { s: o.s, unit: o.type, x: u.x, y: u.y }); }
    D.seat[u.s] = null; u.isled = false; if (o && o.target === u) o.target = null;
    if(D.challenge){this.closeChallenge(won);return;}
    this.stepDuel();
  }
  // ---------- watching the duel ----------
  // While a hero waits on the isle or the 1v1 is fought, a wave still on its way (marching, not yet under the enemy's
  // guns) turns aside to its own bank's stand (DUEL_STANDS: Good's west of the river, Evil's east) and watches from spaced
  // ranks facing the isle, each soldier on a place of their own, walked to by the ordinary paths. Anyone trading blows
  // finishes that fight first, and a watcher still answers an enemy who comes near; heroes keep their own business, and
  // musicians and the workers with the wave follow their soldiers as ever. A watcher lays no hand on a building. When the
  // isle empties the waves march on along their lanes.
  feastCenter(s) {const st=DUEL_STANDS[s];return {x:Math.floor(st.x)+.5,y:Math.floor(st.y)+.5};}
  standSlots(s) {
    const C = this.standCache ||= [];
    if (C[s] && C[s].v === this.version) return C[s].list;
    const st = DUEL_STANDS[s], center=this.feastCenter(s), list = [];
    // Open concentric rings around the actual fire. Fill each ring across opposite quadrants
    // before most adjacent slots, so even a small party surrounds the spit instead of queuing.
    const rings=[[1.75,9,4],[2.9,15,7],[4.05,22,9],[5.05,27,13]];
    for(let r=0;r<rings.length;r++){
      const [radius,count,stride]=rings[r];
      for(let j=0;j<count;j++){
        const f=r===0?[0,1,5,3,7,2,6,4,8][j]:(j*stride)%count, a=(s?Math.PI:0)+2*Math.PI*f/count+(r%2?.19:0), rr=radius+.04*Math.sin(f*2.3+s);
        const x=center.x+Math.cos(a)*rr,y=center.y+Math.sin(a)*rr,i=idx(x|0,y|0);
        if(Math.hypot(x-st.x,y-st.y)>st.radius+WATCH.spill||!this.map.island[i]||this.map.lane[i]<1.6||this.map.isle[i]||this.map.bridge[i]||!this.open(x|0,y|0)||this.regionAt(x,y)!==this.mainRegion||Math.sign((x|0)+.5-riverX((y|0)+.5))!==(s?1:-1)||Math.hypot((x|0)+.5-ISLE.x,(y|0)+.5-ISLE.y)<=ISLE.len+.8)continue;
        if(list.some(q=>Math.hypot(q.x-x,q.y-y)<WATCH.gap))continue;
        list.push({x,y,r:0,rank:r,key:x.toFixed(2)+','+y.toFixed(2)});
      }
    }
    C[s] = { v: this.version, list };
    return list;
  }
  canWatch(u) {
    return (u.state === 'march'||(this.duel.challenge&&this.duel.phase!=='fight'&&(!this.duel.challenge.ritual||this.duel.challenge.ritual.stage==='feast')&&u.state==='guard'&&!u.social&&!this.mealDue(u))) && u.type !== 'worker' && u.type !== 'bard' && !HEROES[u.type] && !u.summon && !u.defend && !this.engaged(u)
      && !this.covered(1 - u.s, u.x, u.y) && this.regionAt(u.x, u.y) === this.mainRegion;
  }
  planWatch() {
    if (this.duel.phase === 'idle'&&!this.duel.challenge) {
      if (this.watched) { this.watched = false; for (const u of this.units) if (u.watch) this.endWatch(u); }
      return;
    }
    this.watched = true;
    const C=this.duel.challenge,invite=C&&this.duel.phase!=='fight'&&(!C.ritual||C.ritual.stage==='feast')&&this.time>=(C.nextInvite||0);
    if(invite)C.nextInvite=this.time+DUEL_RITUAL.workerInvite;
    for (const s of [GOOD, EVIL]) {
      let slots = null, taken = null;
      for (const u of this.units) {
        if (u.s !== s || u.hp <= 0) continue;
        if(C&&this.duel.seat[s]===u)continue; // hero's reserved feast seat is not a marching formation slot
        if (u.watch) { if (u.state !== 'march') u.watch = null; else if(this.duel.challenge){u.target=null;u.slot=null;this.packDuelMeal(u);} continue; }
        if (!this.canWatch(u)) continue;
        slots ||= this.standSlots(s); taken ||= new Set(this.units.filter(a => a.s === s && a.watch).map(a => a.watch.key));
        const p = slots.find(q => !taken.has(q.key));
        if (!p) break; // the stand is full: the rest keep to the old rule (the truce halts them short of the enemy's guns)
        if(u.state==='guard'){u.state='march';u.lane=1;u.step=0;u.wave=this.waveNo;u.drill=null;u.post=null;u.errand=null;u.still=0;}
        u.watch = p; taken.add(p.key); u.slot = null; if(this.duel.challenge){u.target=null;this.packDuelMeal(u);}
        if (u.target && u.target.w) u.target = null; // a building aimed at but not yet reached is left alone
      }
      if(invite){
        const town=this.units.filter(u=>u.s===s&&u.type==='worker'&&u.hp>0&&u.state!=='march'&&u.state!=='return');
        const current=this.units.filter(u=>u.s===s&&u.feastWorker&&u.hp>0).length;
        const early=current===0&&town.length>=5&&town.length<=WORKFORCE.min&&!town.some(u=>u.state==='build'||u.state==='repair');
        const spare=early?1:Math.min(DUEL_RITUAL.workerMax-current,town.length-WORKFORCE.min);
        if(spare>0){
          slots||=this.standSlots(s);taken||=new Set(this.units.filter(a=>a.s===s&&a.watch).map(a=>a.watch.key));
          const free=town.filter(u=>['gather','idle'].includes(u.state)&&!u.carry&&!u.cargo&&!u.meat&&!u.hunt&&!u.social&&!u.job&&!(u.timer>.1)&&!(u.cover>this.time)&&!this.covered(1-s,u.x,u.y)&&this.regionAt(u.x,u.y)===this.mainRegion)
            .sort((a,b)=>Math.hypot(a.x-ISLE.x,a.y-ISLE.y)-Math.hypot(b.x-ISLE.x,b.y-ISLE.y)||a.id-b.id);
          for(const u of free.slice(0,spare)){const p=slots.find(q=>q.rank>=1&&!taken.has(q.key))||slots.find(q=>!taken.has(q.key));if(!p)break;
            u.feastWorker=true;u.feastFed=false;u.state='march';u.wave=null;u.watch=p;u.target=null;u.slot=null;u.still=0;u.lx=null;taken.add(p.key);this.packDuelMeal(u);
            this.emit('duelWorkerInvite',{s,unit:u.id,x:u.x,y:u.y});
          }
        }
      }
    }
  }
  watchStep(u, dt) {
    if (this.wild?.watchFeast(u, dt)) return;
    const p = u.watch, d = Math.hypot(p.x - u.x, p.y - u.y);
    if (d > 0.15) { this.approach(u, p, dt); return; }
    const C=this.duelMeals();
    // No ration fallback: duel feast food comes only from this side's own hunt and cooking spit.
    if (d > 0.02) this.steer(u, p.x, p.y, dt * 0.5); // settling in: a last shuffle onto the spot
    const focus=C?.ritual?.stage==='feast'||this.duel.phase==='prepare'?this.feastCenter(u.s):ISLE;
    u.still = 0; u.anchor = true; u.dir = Math.atan2(focus.x - u.x, focus.y - u.y); // face the fire until the fight begins
  }
  // The duel is over: back on the lane, from the waypoint ahead rather than one already passed.
  endWatch(u) {
    u.watch = null; u.still = 0; u.lx = null;
    if(u.feastWorker){u.feastWorker=false;u.feastFed=false;u.state='return';u.wave=null;u.returnSpot=null;return;}
    const L = LANES[u.lane]; if (!L || u.step >= L.length) return;
    const wp = k => L[u.s ? L.length - 1 - k : k], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    while (u.step < L.length - 1 && gap([u.x, u.y], wp(u.step + 1)) < gap(wp(u.step), wp(u.step + 1))) u.step++;
  }
  // ---------- defending the town ----------
  // An enemy soldier is at work on a building when it aims at it and stands close enough to strike, or nearly. While any
  // of a side's buildings has such attackers, the side's free fighters near it are called: the keep first, then the halls
  // that train soldiers, then the rest; for each building the nearest fighters, a couple per attacker (DEFEND), each sent
  // after the attacker nearest to them on their own feet. Nobody is moved by magic, and no one is made: only those
  // already standing answer. Anyone already trading blows keeps their fight. A worker, musician or conjured body is never
  // called, nor a hero who is out hunting, holding the isle's seat, hurt or at supper (creeps stay the heroes' business,
  // and the call names enemy soldiers only). Once a building has had no attacker for DEFEND.calm its defenders are
  // released: guards to their drill, errand or wave, marchers back to their lane or the stands.
  besieging(e, b) { return e.target === b && e.hp > 0 && (e.s === GOOD || e.s === EVIL) && e.s !== b.s && !this.sealed(e) && this.dist(e, b) <= this.range(e) + DEFEND.strike; }
  defendRank(b) { return b.type === 'keep' ? 0 : b.type==='wall'?3: Object.values(UNITS).some(d => d.building === b.type) ? 1 : 2; }
  engaged(u) { const t = u.target; return !!t && t.hp > 0 && this.dist(u, t) <= this.range(u) + 1; }
  heroFree(u) { return u.state === 'guard' && !u.rest && !u.flee && !u.hunt && !u.meal && !this.mealDue(u) && this.duel.seat[u.s] !== u && !this.huntCamp(u); }
  canDefend(u) {
    if (u.hp <= 0 || u.type === 'worker' || u.type === 'bard' || u.summon || u.lost || (u.state !== 'guard' && u.state !== 'march')) return false;
    if (this.social.feuding(u) || this.engaged(u)) return false;
    return !HEROES[u.type] || this.heroFree(u);
  }
  nearestAttacker(u, b, foes = null) {
    const now = this.time, skip = e => (now < (u.avoidUntil || 0) && u.avoid === e) || (now < (u.avoid2Until || 0) && u.avoid2 === e);
    let best = null, bd = 1e9;
    for (const e of foes || this.units) {
      if (!foes && !this.besieging(e, b)) continue;
      if (e.hp <= 0 || skip(e) || this.apart(u, e)) continue;
      const d = this.dist(u, e); if (d < bd && this.reachable(u, e)) { bd = d; best = e; }
    }
    return best;
  }
  planDefense(S) {
    const s = S.s, now = this.time;
    if (now < (S.defendAt || 0)) return;
    S.defendAt = now + DEFEND.every;
    const threats = new Map();
    if (!this.duel.truce) for (const e of this.units) { const b = e.target; if (b && b.w && b.s === s && b.hp > 0 && this.besieging(e, b)) { if (!threats.has(b)) threats.set(b, []); threats.get(b).push(e); } }
    for (const b of threats.keys()) b.threatAt = now;
    const mine = this.units.filter(u => u.s === s && u.hp > 0), held = new Map();
    for (const u of mine) if (u.defend) {
      const b = u.defend.b;
      if (b.hp <= 0 || now - (b.threatAt ?? -1e9) > DEFEND.calm || (u.state !== 'guard' && u.state !== 'march')) u.defend = null; // safe again: back to the drill, the town or the wave
      else held.set(b, (held.get(b) || 0) + 1);
    }
    if (!threats.size) return;
    const pool = mine.filter(u => !u.defend && this.canDefend(u));
    const order = [...threats.keys()].sort((a, b) => this.defendRank(a) - this.defendRank(b) || a.id - b.id);
    for (const b of order) {
      const foes = threats.get(b);
      let need = Math.min(DEFEND.most, foes.length * DEFEND.per + DEFEND.extra) - (held.get(b) || 0);
      if (need <= 0) continue;
      const near = pool.filter(u => !u.defend && this.dist(u, b) < DEFEND.reach).sort((p, q) => this.dist(p, b) - this.dist(q, b) || p.id - q.id);
      for (const u of near) {
        if (need <= 0) break;
        const foe = this.nearestAttacker(u, b, foes); if (!foe) continue;
        u.defend = { b, foe, at: now }; need--;
        if (u.watch) u.watch = null; // called home from the stands: rejoins them, or the lane, once it is safe
        if (u.target !== foe) { u.target = foe; u.slot = null; }
      }
    }
  }
  // A called defender's aim: the raider they were sent after, or the nearest other one if that one fell or cannot be
  // reached. Someone already in a fight, or already after another raider of their own town, keeps to it.
  defendAim(u) {
    const d = u.defend; if (!d) return;
    const now = this.time, skip = e => (now < (u.avoidUntil || 0) && u.avoid === e) || (now < (u.avoid2Until || 0) && u.avoid2 === e);
    if (!d.foe || d.foe.hp <= 0 || this.apart(u, d.foe) || skip(d.foe)) d.foe = this.nearestAttacker(u, d.b);
    const t = u.target, f = d.foe;
    if (!f || t === f) return;
    if (t && !t.w && t.hp > 0 && t.s !== 2 && (this.dist(u, t) <= this.range(u) + 1 || (t.target && t.target.w && t.target.s === u.s))) return;
    u.target = f; u.slot = null;
  }
  stepCreep(u,dt){
    const c=u.camp, dist=Math.hypot(u.x-c.x,u.y-c.y);
    let target=null,best=5;
    if(dist<6) for(const a of this.units) if(a.s!==2&&HEROES[a.type]&&a.hp>0&&Math.hypot(a.x-c.x,a.y-c.y)<6){
      const d=this.dist(u,a); if(d<best){best=d;target=a;}
    }
    if(target){if(best<=UNITS[u.type].range){if(u.cd<=0){u.cd=UNITS[u.type].cd;u.swing=.35;this.hurt(target,UNITS[u.type].dmg,2);this.emit('hit',{x:target.x,y:target.y,heavy:u.type==='troll'});}}else this.approach(u,target,dt);}
    else if(dist>1.7) this.approach(u,{x:u.hx,y:u.hy,r:0},dt);
  }
  guardSpot(u) {
    const C = this.sides[u.s].court, a = (u.id * 2.4) % 6.28, r = 0.6 + (u.id % 5) * 0.55;
    return { x: C.face + C.dir * 5 + Math.cos(a) * r, y: C.axis + Math.sin(a) * r * 0.9 };
  }
  // Remember a target given up on for a while. The one before it is remembered too, so a soldier stuck between two
  // unreachable buildings does not swap from one to the other forever.
  giveUp(u, t, secs) {
    if (u.avoid && u.avoid !== t && this.time < (u.avoidUntil || 0)) { u.avoid2 = u.avoid; u.avoid2Until = u.avoidUntil; }
    u.avoid = t; u.avoidUntil = this.time + secs;
    if (u.avoid2 && this.time < (u.avoid2Until || 0)) u.squeeze = this.time + 3; // a third give-up in a row: hemmed in by friends, so slip through them for a moment
  }
  // Nearest enemy worth attacking. Skips `not`, the targets recently given up on, and anything u cannot get to.
  // Neutral creeps are a hero's business: other soldiers pass them by, and a resting hero leaves them alone.
  findTarget(u, not = null) {
    if(u.watch&&this.duel.challenge)return null;
    const risen = u.summon === 'skeleton', sight = risen ? GOD.raise.seek : UNITS[u.type].sight, K = this.sides[u.s].keep, hero = !!HEROES[u.type];
    const fight = this.duelFight(u), skip = !fight && this.time < (u.avoidUntil || 0) ? u.avoid : null, skip2 = !fight && this.time < (u.avoid2Until || 0) ? u.avoid2 : null;
    const off = !hero || u.rest || this.mealDue(u); // wounded, or on the way to supper: camps can wait
    let best = null, bd = 1e9;
    for (const e of this.units) if (e.s !== u.s && e.hp > 0 && e !== not && e !== skip && e !== skip2 && !this.apart(u, e)) {
      if (this.watchingDevelopment()&&(u.state==='march'||u.summon)&&(e.x-MID)*(u.s?-1:1)>WATCH_DEVELOPMENT.patrolPush+4)continue;
      if (u.summon && this.duel.challenge && this.onIsle(e)) continue; // conjured and risen fighters must not disrupt the arena
      if (u.summon && e.type === 'worker') continue; // conjured fighters fight soldiers, never workers
      if (hero && this.isleBound(u, e)) continue; // the seated rival is met on the isle, not on the stones
      const d = this.dist(u, e);
      if (e.s === 2 && (off || (u.state !== 'guard' && d > 2.5))) continue;
      if (hero && u.state === 'guard' && e.s !== 2) { // out hunting a rival: fight for the town only when breaking off, and never follow anyone under the enemy's guns
        if (u.flee && Math.hypot(e.x - this.cx(K), e.y - this.cy(K)) >= 15) continue;
        if (u.hunt && this.covered(e.s, e.x, e.y)) continue;
      }
      if (d < sight && !this.reachable(u, e)) continue;
      // Guards answer any threat inside their own town.
      const reach = u.state === 'guard' && Math.hypot(e.x - this.cx(K), e.y - this.cy(K)) < 15 ? 22 : sight;
      const score = d + (e.type === 'worker' ? 2.5 : 0);
      if (d < reach && score < bd) { bd = score; best = e; }
    }
    if (best && (bd < 4 || u.state === 'guard' || u.summon)) return best;
    if (this.duel.truce || this.sealed(u) || u.watch) return best; // the isle truce: no one lays a hand on a building; nor does a wave watching the duel
    for (const b of this.buildings) if (b.s !== u.s && b.hp > 0 && b !== not && b !== skip && b !== skip2) {
      if(this.watchingDevelopment()&&b.type!=='tower')continue;
      if(this.watchingDevelopment()&&u.summon&&(this.cx(b)-MID)*(u.s?-1:1)>WATCH_DEVELOPMENT.patrolPush+4)continue;
      const d = this.dist(u, b) + (b.type === 'tower' ? 0.5 : b.type==='wall'?3:1.5);
      if (d < sight && d < bd && this.reachable(u, b)) { bd = d; best = b; }
    }
    return best;
  }
  clericHeal(u) {
    if (u.cd > 0) return false;
    let best = null, need = 0.92;
    for (const a of this.units) if (a.s === u.s && a !== u && a.hp > 0 && a.type !== 'worker' && !this.social.feuding(a) && !this.apart(u, a)) {
      const f = a.hp / a.max; if (f < need && Math.hypot(a.x - u.x, a.y - u.y) < 5.5) { need = f; best = a; }
    }
    if (!best) return false;
    const up = this.active(u.s,'m3'), amt = (up ? 28 : 20) * this.upK(u.s, 'guild') * this.social.power(u);
    u.cd = this.cooldown(u); u.swing = 0.35; u.dir = Math.atan2(best.x - u.x, best.y - u.y);
    this.heal(best, amt, u);
    if (u.s === GOOD) this.ward(best); // radiance: the healed soldier is briefly shielded (the necromancer's mending carries no ward)
    if (up) {
      const more = this.units.filter(a => a.s === u.s && a !== best && a.hp > 0 && a.hp < a.max && !this.apart(u, a) && Math.hypot(a.x - best.x, a.y - best.y) < 4).sort((p, q) => p.hp / p.max - q.hp / q.max).slice(0, 2);
      for (const a of more) this.heal(a, amt * 0.6, best);
    }
    return true;
  }
  heal(a, amt, from) { a.hp = Math.min(a.max, a.hp + amt); this.emit('heal', { s: a.s, x: a.x, y: a.y, fx: from ? from.x : a.x, fy: from ? from.y : a.y }); }

  attack(u, t) {
    u.calm = this.time; u.cd = this.cooldown(u); u.swing = 0.35; u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y);
    const siege = (UNITS[u.type].siege ?? 1) * (u.type !== 'worker' ? this.upK(u.s, 'forge') : 1); // siege hammers: soldiers only
    const d = this.dmg(u) * (u.type==='pike' && t.type==='heavy' ? 2 : 1), from = { s: u.s, x: u.x, y: u.y, h: 0.9, siege, src: u };
    const bolt = u.bolt && u.type === 'ranged' && !t.w && (t.s === GOOD || t.s === EVIL); // a heavy bolt is spent on an enemy soldier only
    if (bolt) { u.bolt = 0; this.sides[u.s].econ.used++; }
    if (u.type === 'ranged'||u.type==='ranger'||u.type==='elfArcher'||u.type==='goblinArcher') { this.shoot(from,t,bolt?d*JOBS.range.bolt:d,bolt?'bolt':'arrow',.28);if(u.type==='ranger')for(const a of this.units.filter(a=>a!==t&&a.s!==u.s&&a.hp>0&&this.dist(u,a)<6&&!this.apart(u,a)).slice(0,2))this.shoot(from,a,d*.65,'arrow',.28); }
    else if (u.type === 'caster') { const p = this.shoot(from,t,d,'smite',.3); if (u.s === EVIL) p.drain = u; } // a necromancer's bolt steals what it deals
    else if (u.type === 'wizard'||u.type==='archmage') { if (u.type !== 'wizard' || !this.mageCast(u, t)) this.shoot(from,t,d,'fireball',.55); } // an ordinary wizard's summon replaces this one fireball
    else {
      this.hurt(t, d, u.s, siege, HEROES[u.type] ? u : false);
      if(u.type==='champion')this.blast(this.cx(t),this.cy(t),1.4,d*.5,u.s,t,.5,u);
      this.emit('hit', { x: (u.x + this.cx(t)) / 2, y: (u.y + this.cy(t)) / 2, heavy: u.type === 'champion', wood: !!t.w });

    }
  }
  shoot(from, t, dmg, kind, time) {
    const d = Math.hypot(this.cx(t) - from.x, this.cy(t) - from.y);
    const life = Math.max(0.12, time * d / 4.5);
    const p = { id: this.nextId++, s: from.s, kind, x0: from.x, y0: from.y, h0: from.h, t, tx: this.cx(t), ty: this.cy(t), dmg, siege: from.siege ?? 1, hero: from.src && HEROES[from.src.type] ? from.src : false, age: 0, life };
    this.shots.push(p); this.emit('shoot', { kind, x: from.x, y: from.y, s: from.s });
    return p;
  }
  stepShots(dt) {
    for (const p of this.shots) {
      p.age += dt;
      if (p.t && p.t.hp > 0) { p.tx = this.cx(p.t); p.ty = this.cy(p.t); }
      if (p.age < p.life) continue;
      p.dead = true;
      if (p.drill) { this.emit('thud', { x: p.tx, y: p.ty }); continue; }
      if (p.kind === 'fireball') {
        const up = this.active(p.s,'m3'), r = p.dmg>=18 ? 2 : up ? 1.8 : 1.25;
        const hit = this.blast(p.tx, p.ty, r, p.dmg, p.s, null, p.siege, p.hero);
        const marks = this.rider(p.s, p.tx, p.ty, r + 0.6, hit, p.hero); // radiant bolts ward allies in the light; hexes curse those struck
        this.emit('boom', { x: p.tx, y: p.ty, r, s: p.s, marks });
        if (up) this.fires.push({ x: p.tx, y: p.ty, r: 1.1, s: p.s, left: 2.4, hero: p.hero });
      } else if (p.god) this.powerLand(p);
      else if (p.kind === 'meteor' && p.sig) this.sigStrike(p);
      else if (p.kind === 'meteor') {
        this.blast(p.tx, p.ty, 1.8, p.dmg, p.s, null, 0.6, p.hero);
        this.emit('boom', { x: p.tx, y: p.ty, r: 2.6, big: true, s: p.s });
        this.fires.push({ x: p.tx, y: p.ty, r: 1.2, s: p.s, left: 2, hero: p.hero });
      } else if (p.t && p.t.hp > 0) { const dealt = this.hurt(p.t, p.dmg, p.s, p.siege, p.hero); if (p.drain && dealt > 0) this.drainTo(p.drain, dealt * SPELLS.drain.share, p.t); }
    }
    this.shots = this.shots.filter(p => !p.dead);
  }
  stepFires(dt) {
    for (const f of this.fires) { f.left -= dt; for (const u of this.units) if (u.s !== f.s && u.hp > 0 && !(u.s === 2 && f.calm) && !(f.spare && u.type === 'worker') && Math.hypot(u.x - f.x, u.y - f.y) < f.r) this.hurt(u,4*dt,f.s,1,f.hero); } // calm: a signature's ground that was not aimed at a camp; spare: a god power's, which burns no worker
    this.fires = this.fires.filter(f => f.left > 0);
  }
  blast(x, y, r, dmg, s, skip, siege = 1, hero = false) { // returns the units it really wounded
    const hit = [];
    for (const u of this.units) if (u.s !== s && u !== skip && u.hp > 0 && Math.hypot(u.x - x, u.y - y) < r + u.r && this.hurt(u, dmg, s, 1, hero)) hit.push(u);
    for (const b of this.buildings) if (b.s !== s && b !== skip && b.hp > 0 && this.dist({ x, y, r: 0 }, b) < r * 0.6) this.hurt(b, dmg, s, siege, hero);
    return hit;
  }
  // ---------- faction magic (SPELLS) ----------
  // A ward (Good) shields one of a side's soldiers; a curse (Evil) weakens an enemy. Either refreshes, never stacks, and
  // never lands on a building, the fallen or a neutral creep. A ward is for soldiers only, never workers.
  ward(a) { if (a && !a.w && (a.s === GOOD || a.s === EVIL) && a.hp > 0 && a.type !== 'worker') a.ward = Math.max(a.ward || 0, this.time + SPELLS.ward.secs); }
  curse(a) { if (a && !a.w && (a.s === GOOD || a.s === EVIL) && a.hp > 0) a.curse = Math.max(a.curse || 0, this.time + SPELLS.curse.secs); }
  wardAround(s, x, y, r, src = null) { const at = []; for (const a of this.units) if (a.s === s && a.hp > 0 && a.type !== 'worker' && Math.hypot(a.x - x, a.y - y) < r && (a === src || !this.apart(src, a))) { this.ward(a); at.push([a.x, a.y]); } return at; } // src: the hero casting it, if any; nobody wards across the isle's seal
  // The side's rider on a blast that wounded `hit`: Good wards its own soldiers within r; Evil curses whoever was struck.
  rider(s, x, y, r, hit, src = null) {
    if (s === GOOD) return this.wardAround(s, x, y, r, src || null);
    const at = []; for (const a of hit) if (a.s !== 2 && a.hp > 0) { this.curse(a); at.push([a.x, a.y]); } return at;
  }
  // Stolen life: what a necromancer's bolt really dealt mends the necromancer, or else the most wounded soldier near them.
  drainTo(src, amt, from) {
    if (!src || src.hp <= 0 || amt <= 0) return;
    let to = src.hp < src.max ? src : null;
    if (!to) { let need = 1; for (const a of this.units) if (a.s === src.s && a.hp > 0 && a.type !== 'worker' && a.hp < a.max && !this.apart(src, a) && Math.hypot(a.x - src.x, a.y - src.y) < SPELLS.drain.range && a.hp / a.max < need) { need = a.hp / a.max; to = a; } }
    if (!to) return;
    to.hp = Math.min(to.max, to.hp + amt);
    this.emit('drain', { s: src.s, x: from.x, y: from.y, tx: to.x, ty: to.y });
  }
  // A hero's signature is aimed at what the hero is fighting, so at a creep only while hunting one; otherwise at the
  // nearest enemy soldier in reach, never at a creep. Buildings are never a signature's target.
  sigTarget(u, reach) {
    const t = u.target;
    if (t && !t.w && t.hp > 0 && t.s !== u.s && this.dist(u, t) <= reach && !this.apart(u, t) && !this.isleBound(u, t)) return t;
    let best = null, bd = reach;
    for (const a of this.units) if (a.s !== u.s && a.s !== 2 && a.hp > 0 && !this.apart(u, a) && !this.isleBound(u, a)) { const d = this.dist(u, a); if (d <= bd) { bd = d; best = a; } }
    return best;
  }
  // One signature ability per hero (SPELLS.sig). The same damage on both sides; Good's rider wards allies, Evil's curses
  // those struck. Creeps are struck only when the signature was aimed at one (the hero is hunting), and only by the hero.
  heroSignature(u) {
    const C = SPELLS.sig[u.type]; if (!C || this.time < (u.specialAt ?? u.born + SPELLS.sig.first)) return false;
    const t = this.sigTarget(u, C.reach); if (!t) return false;
    u.specialAt = this.time + C.every; u.sigs = (u.sigs || 0) + 1;
    const creeps = t.s === 2, good = u.s === GOOD;
    if (u.type === 'archmage') { // falls a second later: sigStrike
      this.shots.push({ id: this.nextId++, s: u.s, kind: 'meteor', x0: t.x + 3, y0: t.y - 2, h0: 9, t: null, tx: t.x, ty: t.y, dmg: C.dmg * this.heroK(u, 'dmg') * this.edgeK(u.s, u.type), siege: .6, age: 0, life: 1, hero: u, sig: true, creeps });
      this.emit('sig', { s: u.s, unit: u.type, x: u.x, y: u.y, tx: t.x, ty: t.y, r: C.r, cast: true, hits: [], wards: [] });
      return true;
    }
    const foe = a => a.s !== u.s && a.hp > 0 && (a.s !== 2 || creeps) && !this.apart(u, a), d = this.dmg(u) * C.k, hits = [];
    const strike = a => { if (this.hurt(a, d, u.s, 1, u) > 0) { hits.push([a.x, a.y]); if (!good) this.curse(a); } };
    let ex = u.x, ey = u.y;
    u.swing = 0.35; u.dir = Math.atan2(t.x - u.x, t.y - u.y);
    if (u.type === 'champion') { for (const a of this.units.filter(foe)) if (Math.hypot(a.x - u.x, a.y - u.y) < C.r + a.r) strike(a); }
    else { // the lance runs from the ranger through the target
      const n = Math.hypot(t.x - u.x, t.y - u.y) || 1, ux = (t.x - u.x) / n, uy = (t.y - u.y) / n; ex = u.x + ux * C.len; ey = u.y + uy * C.len;
      const line = [];
      for (const a of this.units) if (foe(a)) { const al = (a.x - u.x) * ux + (a.y - u.y) * uy, off = Math.abs((a.x - u.x) * -uy + (a.y - u.y) * ux); if (al > 0 && al <= C.len && off < C.width + a.r) line.push([al, a]); }
      line.sort((p, q) => p[0] - q[0] || p[1].id - q[1].id).slice(0, C.most).forEach(([, a]) => strike(a));
    }
    const at = u.type === 'champion' ? u : t, wards = good ? this.wardAround(u.s, at.x, at.y, SPELLS.sig.wardR, u) : [];
    this.emit('sig', { s: u.s, unit: u.type, x: u.x, y: u.y, tx: ex, ty: ey, r: C.r || 0, hits, wards });
    return true;
  }
  sigStrike(p) { // the archmage's signature lands
    const C = SPELLS.sig.archmage, good = p.s === GOOD, hits = [];
    for (const a of this.units) if (a.s !== p.s && a.hp > 0 && (a.s !== 2 || p.creeps) && Math.hypot(a.x - p.tx, a.y - p.ty) < C.r + a.r && this.hurt(a, p.dmg, p.s, 1, p.hero) > 0) { hits.push([a.x, a.y]); if (!good) this.curse(a); }
    for (const b of this.buildings) if (b.s !== p.s && b.hp > 0 && this.dist({ x: p.tx, y: p.ty, r: 0 }, b) < C.r * 0.6) this.hurt(b, p.dmg, p.s, p.siege, p.hero);
    const wards = good ? this.wardAround(p.s, p.tx, p.ty, SPELLS.sig.wardR, p.hero || null) : [];
    this.emit('boom', { x: p.tx, y: p.ty, r: 2.6, big: true, s: p.s, sig: true });
    this.emit('sig', { s: p.s, unit: 'archmage', x: p.tx, y: p.ty, tx: p.tx, ty: p.ty, r: C.r, hits, wards, land: true });
    this.fires.push({ x: p.tx, y: p.ty, r: 1.2, s: p.s, left: 2, hero: p.hero, calm: !p.creeps });
  }
  capstoneSpell(s) {
    if (s === GOOD) {
      const army = this.units.filter(u => u.s === s && u.type !== 'worker' && u.hp > 0 && !this.sealed(u)); // grace does not reach the duel isle
      for (const u of army) { u.hp = Math.min(u.max, u.hp + u.max * 0.4); }
      this.emit('grace', { spots: army.map(u => [u.x, u.y]) });
      return;
    }
    const foes = this.units.filter(u => u.s === 1 - s && u.type !== 'worker' && !this.sealed(u));
    if (!foes.length) return;
    for (let i = 0; i < 5; i++) {
      const t = foes[(this.rand() * foes.length) | 0], x = t.x + (this.rand() - 0.5) * 1.5, y = t.y + (this.rand() - 0.5) * 1.5;
      this.shots.push({ id: this.nextId++, s, kind: 'meteor', x0: x + 5, y0: y - 3, h0: 13, t: null, tx: x, ty: y, dmg: 34, siege: 0.6, age: -i * 0.3, life: 1 });
    }
    this.emit('meteors', {});
  }
  // ---------- god powers (GOD_POWERS, GOD) ----------
  // Earned, not bought: a side's three powers unlock for good with its first sanctioned duel win (duelWins), each on its
  // own cooldown in sim seconds that only a successful cast starts. The player casts through castPower for their own side
  // only; the AI towns use the same call (aiPower). No power reaches the duel isle, a worker, a creep or an animal.
  nearIsle(x, y) { return Math.hypot(x - ISLE.x, y - ISLE.y) < GOD.isleClear; }
  powerFoe(s, a) { return a.s === 1 - s && a.hp > 0 && !a.gone && a.type !== 'worker' && !this.sealed(a) && !this.onIsle(a); } // an enemy soldier or hero a power may strike
  powerFriend(s, a) { return a.s === s && a.hp > 0 && !a.gone && a.type !== 'worker' && !this.sealed(a) && !this.onIsle(a); } // an own soldier or hero a power may help
  // Who Raise Dead may curse: a living Good soldier (not a hero, musician, worker or conjured body), not cursed already.
  doomable(s, a) { return s === EVIL && a.s === GOOD && a.hp > 0 && !a.gone && !a.summon && SOLDIERS.includes(a.type) && a.type !== 'bard' && !this.sealed(a) && !this.onIsle(a) && !(a.doom > this.time); }
  armyRoom(s) { return Math.max(0, R.armyCap - this.census(s).army); }
  // { unlocked, ready, remaining, cooldown, reason? } for side s and power id.
  powerState(s, id) {
    const P = Object.hasOwn(GOD_POWERS, id) ? GOD_POWERS[id] : null, S = (s === GOOD || s === EVIL) ? this.sides[s] : null;
    if (!P) return { unlocked: false, ready: false, remaining: 0, cooldown: 0, reason: 'Unknown power' };
    const remaining = S ? Math.max(0, (S.powerAt[id] || 0) - this.time) : 0, st = { unlocked: false, ready: false, remaining, cooldown: P.cooldown };
    if (!S || P.side !== s) return { ...st, reason: 'Not your side\'s power' };
    st.unlocked = S.duelWins >= 1;
    if (!st.unlocked) return { ...st, reason: 'Win a duel on the isle to unlock' };
    if (this.winner >= 0) return { ...st, reason: 'The battle is over' };
    if (remaining > 0) return { ...st, reason: 'Recharging' };
    st.ready = true; return st;
  }
  // Why side s cannot cast id at (x, y) right now, or '' when it can.
  powerBlock(s, id, x, y) { const st = this.powerState(s, id); return !st.ready ? st.reason || 'Not ready' : this.powerAim(s, id, x, y).why || ''; }
  // The one way any power is cast. Refused (false, nothing spent) unless ready and aimed at a valid point.
  castPower(s, id, x, y) {
    if (!this.powerState(s, id).ready) return false;
    const aim = this.powerAim(s, id, x, y); if (!aim.go) return false;
    const S = this.sides[s], out = aim.go() || {};
    S.powerAt[id] = this.time + GOD_POWERS[id].cooldown; S.casts++;
    this.emit('power', { s, id, x, y, ...out });
    return true;
  }
  // Checks a point for a power: { why } when it is no good, { go } to carry the cast out.
  powerAim(s, id, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y)) return { why: 'Off the battlefield' };
    if (this.nearIsle(x, y)) return { why: 'The duel isle is out of bounds' };
    const foes = this.units.filter(a => this.powerFoe(s, a)), near = (a, r) => Math.hypot(a.x - x, a.y - y) < r + a.r;
    switch (id) {
      case 'elvenArchers': case 'goblinArchers': {
        if (!this.open(x | 0, y | 0) || this.regionAt(x, y) !== this.mainRegion) return { why: 'No open ground there' };
        const K = this.sides[s].keep, home = !!K && K.hp > 0 && Math.hypot(this.cx(K) - x, this.cy(K) - y) < GOD.keepNear;
        if (!home && !this.units.some(a => this.powerFriend(s, a) && Math.hypot(a.x - x, a.y - y) < GOD.near)) return { why: 'Too far from your keep and soldiers' };
        const n = Math.min(GOD.most, this.armyRoom(s)); if (n < GOD.need) return { why: 'The army is at its limit' };
        return { go: () => {
          const type = s ? 'goblinArcher' : 'elfArcher', kind = s ? 'goblin' : 'elf', spots = [];
          for (let i = 0; i < n; i++) {
            const a = i * 2.094 + (s ? 0.5 : 0), q = i ? 0.75 : 0; let px = x + Math.cos(a) * q, py = y + Math.sin(a) * q;
            if (!this.open(px | 0, py | 0)) { px = x; py = y; }
            const u = this.conjure(s, type, px, py, kind); spots.push([u.x, u.y]);
          }
          return { n, spots };
        } };
      }
      case 'blizzardShards': {
        if (!foes.some(a => near(a, GOD.shards.r))) return { why: 'No enemy soldiers there' };
        return { go: () => {
          const C = GOD.shards; // a golden-angle spiral over the spot: no dice, the same every time
          for (let i = 0; i < C.n; i++) {
            const a = i * 2.39996, q = C.r * 0.85 * Math.sqrt((i + 0.5) / C.n), tx = x + Math.cos(a) * q, ty = y + Math.sin(a) * q;
            this.shots.push({ id: this.nextId++, s, kind: 'shard', god: 'shard', x0: tx + 1.4, y0: ty - 1, h0: 8, t: null, tx, ty, dmg: C.dmg, siege: 0, age: -i * C.every, life: C.delay });
          }
          return { r: C.r };
        } };
      }
      case 'healingLight': {
        const list = this.units.filter(a => this.powerFriend(s, a) && near(a, GOD.light.r));
        if (!list.some(a => a.hp < a.max - 1)) return { why: 'No wounded soldiers of yours there' };
        return { go: () => {
          const spots = [];
          for (const a of list) { a.hp = Math.min(a.max, a.hp + a.max * GOD.light.heal); a.ward = Math.max(a.ward || 0, this.time + GOD.light.ward); spots.push([a.x, a.y]); }
          return { r: GOD.light.r, spots };
        } };
      }
      case 'meteorStrike': {
        const C = GOD.meteor, blds = this.duel.truce ? [] : this.buildings.filter(b => b.s === 1 - s && b.hp > 0 && this.dist({ x, y, r: 0 }, b) < C.r * 0.7);
        if (!foes.some(a => near(a, C.r)) && !blds.length) return { why: 'No enemy soldiers or buildings there' };
        return { go: () => {
          this.shots.push({ id: this.nextId++, s, kind: 'meteor', god: 'meteor', x0: x + 5, y0: y - 3, h0: 14, t: null, tx: x, ty: y, dmg: C.dmg, siege: C.siege, age: 0, life: C.delay });
          return { r: C.r };
        } };
      }
      case 'raiseDead': {
        const C = GOD.raise, d = a => Math.hypot(a.x - x, a.y - y);
        const list = this.units.filter(a => this.doomable(s, a) && near(a, C.r)).sort((a, b) => d(a) - d(b) || a.id - b.id).slice(0, C.most);
        if (!list.length) return { why: 'No Good soldiers to curse there' };
        if (this.armyRoom(s) < 1) return { why: 'The army is at its limit' };
        if (this.units.filter(a => a.s === s && a.summon === 'skeleton' && a.hp > 0).length >= C.alive) return { why: 'The raised skeleton limit has been reached' };
        return { go: () => { for (const a of list) { a.doom = this.time + C.curse; a.doomBy = s; } return { r: C.r, spots: list.map(a => [a.x, a.y]) }; } };
      }
    }
    return { why: 'Unknown power' };
  }
  // A power's shard or meteor lands: it wounds enemy soldiers and heroes only (never a worker, creep or the sealed isle).
  powerLand(p) {
    const s = p.s, hits = [];
    if (p.god === 'shard') {
      const C = GOD.shards;
      for (const a of this.units) if (this.powerFoe(s, a) && Math.hypot(a.x - p.tx, a.y - p.ty) < C.hit + a.r && this.hurt(a, p.dmg, s, 0, false) > 0) { a.chill = Math.max(a.chill || 0, this.time + C.chillFor); hits.push([a.x, a.y]); }
      this.emit('shard', { s, x: p.tx, y: p.ty, r: C.hit, hits });
      return;
    }
    const C = GOD.meteor;
    for (const a of this.units) if (this.powerFoe(s, a) && Math.hypot(a.x - p.tx, a.y - p.ty) < C.r + a.r && this.hurt(a, p.dmg, s, 1, false) > 0) hits.push([a.x, a.y]);
    for (const b of this.buildings) if (b.s === 1 - s && b.hp > 0 && this.dist({ x: p.tx, y: p.ty, r: 0 }, b) < C.r * 0.7) this.hurt(b, p.dmg, s, C.siege, false);
    this.emit('boom', { x: p.tx, y: p.ty, r: C.r + 0.6, big: true, s, god: true });
    this.fires.push({ x: p.tx, y: p.ty, r: 1.4, s, left: C.fire, spare: true });
  }
  // Transient mage summons: a wizard's firebird (Good) or slime (Evil) lasts 14s or three real blows, near its caster.
  // May u (a mage summon, or the casting wizard) strike t? A live enemy soldier only: no worker, creep, building or gone body,
  // nothing set apart by the duel, no spectator, seat or arena fighter while a challenge stands, nothing past the watched front.
  mageFoe(u, t) {
    const D = this.duel;
    return !!t && !t.w && !t.gone && t.hp > 0 && (t.s === GOOD || t.s === EVIL) && t.s !== u.s && t.type !== 'worker' && !this.apart(u, t)
      && !(D.challenge && (t.watch || u.watch || D.seat[t.s] === t || D.seat[u.s] === u || this.onIsle(t) || this.onIsle(u)))
      && !(this.watchingDevelopment() && (t.x - MID) * (u.s ? -1 : 1) > WATCH_DEVELOPMENT.patrolPush + 4);
  }
  // An ordinary wizard with a fair target calls one summon onto open ground within 2 (no teleport, no water). No RNG, no price.
  mageCast(u, t) {
    const D = this.duel;
    if (u.type !== 'wizard' || u.summon || u.hp <= 0 || u.gone || this.winner >= 0 || this.time < (u.mageAt || 0) || D.truce || u.watch || (D.challenge && this.onIsle(u)) || !this.mageFoe(u, t)) return false;
    const live = this.units.filter(m => m.summon === 'mage' && m.hp > 0 && m.s === u.s);
    if (live.length >= 2 || live.some(m => m.mageOwner === u.id)) return false;
    const p = this.openNear(u.x, u.y);
    if (!p || Math.hypot(p[0] - u.x, p[1] - u.y) > 2 || this.regionAt(p[0], p[1]) !== this.regionAt(u.x, u.y)) return false;
    const type = u.s === GOOD ? 'firebird' : 'slime', m = this.conjure(u.s, type, p[0], p[1], 'mage');
    m.mageOwner = u.id; m.hitsLeft = 3; m.until = this.time + 14; m.target = t; u.mageAt = this.time + 18;
    this.emit('mageSummon', { s: u.s, kind: type, id: m.id, x: m.x, y: m.y });
    return true;
  }
  // One tick of a mage summon: expire with its caster or its time; hold through the truce and the arena; else fight near the caster.
  stepMageSummon(u, dt) {
    const o = this.units.find(a => a.id === u.mageOwner), D = this.duel;
    if (!o || o.hp <= 0 || o.gone || o.type !== 'wizard' || o.summon) { u.hp = 0; u.mageEnd = 'caster'; return; }
    if (this.time >= u.until) { u.hp = 0; u.mageEnd = 'timeout'; return; }
    if (D.truce || (D.challenge && (this.onIsle(u) || this.onIsle(o)))) { u.target = null; u.anchor = false; u.still = 0; return; }
    const ok = e => this.mageFoe(u, e) && this.dist(u, e) <= 7 && Math.hypot(e.x - o.x, e.y - o.y) <= 9 && this.regionAt(e.x, e.y) === this.regionAt(u.x, u.y) && this.reachable(u, e);
    let t = ok(u.target) ? u.target : null;
    if (!t) { let bd = 1e9; for (const e of this.units) if (ok(e)) { const d = this.dist(u, e); if (d < bd) { bd = d; t = e; } } }
    u.target = t;
    if (!t) { u.anchor = false; if (Math.hypot(o.x - u.x, o.y - u.y) > 2) this.approach(u, o, dt); return; }
    u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y);
    if (this.dist(u, t) > UNITS[u.type].range) { u.anchor = false; return this.approach(u, t, dt); }
    u.anchor = true; u.still = 0;
    if (u.cd > 0) return;
    u.cd = UNITS[u.type].cd; u.swing = 0.35;
    if (!this.mageFoe(u, t) || this.hurt(t, this.dmg(u), u.s, 0, false) <= 0) return;
    u.hitsLeft--;
    this.emit('mageHit', { s: u.s, kind: u.type, id: u.id, x: u.x, y: u.y, tx: t.x, ty: t.y, hitsLeft: u.hitsLeft });
    if (u.hitsLeft <= 0) { u.hp = 0; u.mageEnd = 'spent'; }
  }
  // A body a power calls up: no building, no price, no class; all advance to fight and remain until killed.
  conjure(s, type, x, y, kind) {
    const d = UNITS[type], id = this.nextId++;
    const u = { id, s, type, x, y, px: x, py: y, r: d.r, hp: d.hp, max: d.hp, cd: 0.4, dir: s ? -1.57 : 1.57, jit: ((id * 7) % 5 - 2) * 0.08, jit2: ((id * 3) % 5 - 2) * 0.08,
      look: 0, target: null, moving: 0, swing: 0, flash: 0, state: 'summon', summon: kind, until: null, hx: x, hy: y, lane: 1, step: 0, carry: 0, kind: null, timer: 0, born: this.time };
    this.units.push(u);
    return u;
  }
  // A soldier cursed by Raise Dead has died for real (its loss and experience already counted once in reap): one skeleton
  // rises for the curser while that army has room and fewer than GOD.raise.alive skeletons stand. Never on the isle.
  rise(u) {
    const s = u.doomBy ?? EVIL; u.doom = 0;
    if (this.winner >= 0 || this.nearIsle(u.x, u.y) || this.armyRoom(s) < 1 || this.units.filter(a => a.s === s && a.summon === 'skeleton' && a.hp > 0).length >= GOD.raise.alive) { this.emit('unrisen', { s, x: u.x, y: u.y }); return null; }
    const k = this.conjure(s, 'skeleton', u.x, u.y, 'skeleton'); k.risen = u.type;
    this.emit('raise', { s, unit: u.type, x: u.x, y: u.y });
    return k;
  }
  // An AI town with a power ready casts at most one per think, only where it pays: three or more enemies under shards or a
  // meteor, three or more badly hurt friends under the light, two or more hurt Good soldiers to curse, archers to answer
  // raiders in the town or to stand by own soldiers who are outnumbered. The same castPower, rules and cooldowns.
  aiPower(S) {
    const s = S.s; if (this.winner >= 0 || !(S.duelWins >= 1)) return false;
    for (const id of GOD_POWER_IDS) if (GOD_POWERS[id].side === s && this.powerState(s, id).ready) { const p = this.aiAim(s, id); if (p && this.castPower(s, id, p[0], p[1])) return true; }
    return false;
  }
  aiAim(s, id) {
    const foes = this.units.filter(a => this.powerFoe(s, a)), mine = this.units.filter(a => this.powerFriend(s, a));
    const around = (list, x, y, r, f) => { let n = 0; for (const a of list) if (Math.hypot(a.x - x, a.y - y) < r && (!f || f(a))) n++; return n; };
    const pick = (list, score, min) => { let b = null, bs = 0; for (const a of list) { const v = score(a); if (v >= min && (!b || v > bs)) { b = a; bs = v; } } return b; };
    const at = a => a && !this.nearIsle(a.x, a.y) ? [a.x, a.y] : null;
    if (id === 'blizzardShards') return at(pick(foes, a => around(foes, a.x, a.y, GOD.shards.r), 3));
    if (id === 'meteorStrike') return at(pick(foes, a => around(foes, a.x, a.y, GOD.meteor.r), 3));
    if (id === 'healingLight') { const low = a => a.hp < a.max * 0.6; return at(pick(mine.filter(low), a => around(mine, a.x, a.y, GOD.light.r, low), 3)); }
    if (id === 'raiseDead') { const list = this.units.filter(a => this.doomable(s, a) && a.hp < a.max * 0.6); return at(pick(list, a => around(list, a.x, a.y, GOD.raise.r), 2)); }
    const K = this.sides[s].keep, kx = this.cx(K), ky = this.cy(K), raiders = foes.filter(a => Math.hypot(a.x - kx, a.y - ky) < 15);
    if (raiders.length >= 2) { const r = raiders.reduce((m, a) => Math.hypot(a.x - kx, a.y - ky) < Math.hypot(m.x - kx, m.y - ky) ? a : m), d = Math.hypot(r.x - kx, r.y - ky) || 1; return this.openNear(kx + (r.x - kx) / d * 4, ky + (r.y - ky) / d * 4); }
    return at(pick(mine.filter(a => !a.summon), a => around(foes, a.x, a.y, 6) - around(mine, a.x, a.y, 6), 1));
  }
  openNear(x, y) { // the middle of the nearest open, reachable cell within three of (x, y), or null
    let best = null, bd = 9;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const cx = (x | 0) + i, cy = (y | 0) + j; if (!this.open(cx, cy) || this.regionAt(cx + 0.5, cy + 0.5) !== this.mainRegion) continue;
      const d = Math.hypot(cx + 0.5 - x, cy + 0.5 - y); if (d < bd) { bd = d; best = [cx + 0.5, cy + 0.5]; }
    }
    return best;
  }
  // hero: the blow came from a hero (weapon, spell, blast or the fire it left). Nothing else can wound a neutral creep.
  // Returns the damage really dealt (0 when refused), so a drain can take no more than that.
  hurt(t, dmg, s, siege = 1, hero = false) {
    if (t.hp <= 0 || (t.s === 2 && !hero) || (t.type==='wall'&&s===2)) return 0;
    if (t.w ? this.duel.truce || this.sealed(hero) : this.apart(hero || null, t)) return 0; // the duel isle: truce on buildings, and a seal no third party crosses
    if (t.w) {
      const escalate=this.watchEnabled&&this.human===-1?(this.watchSiegeAt??Infinity):R.escalateAt;
      dmg *= siege * (1 + Math.max(0, this.time - escalate) * R.escalateRate);
      if (this.time - t.alarm > 12) this.emit('alarm', { s: t.s, x: this.cx(t), y: this.cy(t) });
      t.alarm = this.time;
    }
    if(!t.w && t.s!==2 && this.active(t.s,'a2') && t.type!=='worker') dmg*=.9;
    if(!t.w && t.s!==2) dmg*=this.social.armour(t);
    if(!t.w && t.ward > this.time) dmg*=1-SPELLS.ward.cut; // a Good ward
    const dealt = Math.min(dmg, t.hp);
    t.hp -= dmg; t.flash = 0.12; t.by = s; if (!t.w) t.calm = this.time; // calm: the last moment u fought or was struck
    // Remember which hero struck, and when: the last blow is the kill, recent ones are assists.
    if (!t.w) { t.last = hero && hero.id ? hero.id : 0; if (t.last) (t.hits ||= new Map()).set(hero.id, this.time); }
    return dealt;
  }

  // Workers respond to actual damage, prioritize the keep and threatened buildings,
  // and leave at least two hands gathering. A destroyed building cannot be repaired.
  // urgent: an AI town mustering (muster()) mends only a keep below half.
  assignRepairs(S, workers, buildings, urgent = false) {
    if (S.gold < REPAIR.startGold || S.wood < REPAIR.startWood) return;
    const damaged = buildings.filter(b=>b.s===S.s&&b.done&&b.hp>0&&b.hp<b.max-1&&(!urgent||this.urgentRepair(b)))
      .sort((a,b)=>(a.type==='keep'?-2:a.type==='wall'?4:a.type==='home'?2:0)+(a.hp/a.max)-(b.type==='keep'?-2:b.type==='wall'?4:b.type==='home'?2:0)-(b.hp/b.max)||a.id-b.id); // homes last
    let assigned = workers.filter(w=>w.state==='repair').length;
    const limit = Math.min(REPAIR.maxCrew,Math.max(0,workers.length-2-workers.filter(w=>w.state==='build').length));
    for (const b of damaged) {
      if(b.type==='wall'&&(workers.some(w=>w.state==='build'&&w.site?.type==='wall'||w.state==='repair'&&w.site?.type==='wall')||S.wants||S.accessPending||workers.some(w=>w.state==='build'&&w.site?.type!=='wall')||workers.filter(w=>w.state==='gather'&&!w.carry).length<4))continue;
      const at=workers.filter(w=>w.state==='repair'&&w.site===b).length;
      const desired=b.type==='keep'&&b.hp<b.max*.5?2:1;
      for(let n=at;n<desired&&assigned<limit;n++){
        const w=workers.filter(w=>(w.state==='gather'||w.state==='idle')&&!w.carry)
          .sort((a,z)=>this.dist(a,b)-this.dist(z,b)||a.id-z.id)[0];
        if(!w) return;
        w.state='repair';w.site=b;w.timer=0;assigned++;
      }
    }
  }
  resumeGather(u){this.cancelWallMove(u);u.state=u.kind?'gather':'idle';u.site=null;u.timer=0;u.paveCell=null;}
  repairBuilding(u,dt) {
    const S=this.sides[u.s],b=u.site;
    if(!b||b.s!==u.s||!b.done||b.hp<=0||b.hp>=b.max){this.resumeGather(u);return;}
    const rate=REPAIR.hpPerSecond*(this.active(u.s,'t3')?1.5:1);
    const amount=Math.min(b.max-b.hp,rate*dt,S.gold/REPAIR.goldPerHp,S.wood/REPAIR.woodPerHp);
    if(amount<=1e-8){this.resumeGather(u);return;}
    if(this.dist(u,b)>.35){this.approach(u,b,dt);return;}
    u.dir=Math.atan2(this.cx(b)-u.x,this.cy(b)-u.y);
    if(!pay(S,{gold:amount*REPAIR.goldPerHp,wood:amount*REPAIR.woodPerHp})){this.resumeGather(u);return;}
    b.hp=Math.min(b.max,b.hp+amount);
    if(u.cd<=0){u.cd=.7;u.swing=.35;this.emit('repair',{s:u.s,x:u.x,y:u.y,building:b.type,bx:this.cx(b),by:this.cy(b)});}
    if(b.hp>=b.max-1e-8){b.hp=b.max;this.resumeGather(u);}
  }

  // ---------- staffed buildings ----------
  // A staffed building is open for work while it stands finished and its research (if any) is owned. It takes one worker.
  jobOpen(b) { const J = b && JOBS[b.type]; return !!J && b.hp > 0 && b.done && this.buildings.includes(b) && (!J.tech || this.has(b.s, J.tech)); }
  jobs(s) { return this.buildings.filter(b => b.s === s && this.jobOpen(b)); }
  staff(b) { return this.units.find(u => u.state === 'job' && u.job === b && u.hp > 0) || null; }
  // Fill each open post from the town's own free hands, nearest first, never leaving fewer than the minimum workforce
  // at other work. Picked by rule, not by dice.
  assignJobs(S, workers) {
    for (const b of this.jobs(S.s)) {
      if (this.staff(b)) continue;
      if (workers.filter(w => w.state !== 'job').length <= WORKFORCE.min) return;
      const w = workers.filter(w => (w.state === 'gather' || w.state === 'idle') && !w.carry && !w.meat && !w.social && !w.errand && !(w.grief > this.time)).sort((p, q) => this.dist(p, b) - this.dist(q, b) || p.id - q.id)[0];
      if (!w) return;
      w.state = 'job'; w.job = b; w.cargo = null; w.timer = 0; w.tree = null;
    }
  }
  // A worker leaves the post (called away, or the building is gone): whatever they carry goes back where it came from,
  // exactly once, and they return to gathering.
  release(u) {
    const c = u.cargo, b = u.job, S = this.sides[u.s], here = !!b && b.hp > 0 && this.buildings.includes(b);
    u.cargo = null;
    if (c) { if (c.kind === 'flour') S.grain += c.n; else if (c.kind === 'loaf' && here) b.stock++; else if (c.kind === 'basket' && here) b.grow = 1; // a basket set down: ripe again, for whoever comes next
      else if (c.kind === 'bolt' && here) b.rack++;
      else if (c.kind === 'seed') { S.gold += JOBS.forestry.gold; S.wood += JOBS.forestry.wood; } // unused seed bundle goes back to the store
      else if (c.kind === 'goods') { if (here && S.trade) { S.trade.stage = 'wait'; S.trade.load = 0; } else this.refundTrade(S); } // back on the stall; no stall left: the input comes back
      else { if (c.kind === 'fish') S.econ.fishLost += c.n; S.econ.lost++; } } // a creel taken off the river side: the catch is lost, and counted
    u.job = null; u.fishing = null; u.planting = null; this.resumeGather(u);
  }
  dropCargo(u) { const S = this.sides[u.s]; if (u.cargo.kind === 'goods') { S.trade = null; S.tradeAt = this.time + this.tradeCooldown(u.s); } if (u.cargo.kind === 'fish') S.econ.fishLost += u.cargo.n; u.cargo = null; u.planting=null; S.econ.lost++; }
  stepJob(u, dt) {
    const b = u.job;
    if (!this.jobOpen(b)) return this.release(u);
    if (b.type === 'bakery') return this.bakeryJob(u, b, dt);
    if (b.type === 'orchard') return this.orchardJob(u, b, dt);
    if (b.type === 'market') return this.marketJob(u, b, dt);
    if (b.type === 'range') return this.rangeJob(u, b, dt);
    if (b.type === 'fishery') return this.fisherJob(u, b, dt);
    if (b.type === 'forestry') return this.forestryJob(u,b,dt);
  }
  at(u, t, dt, reach = 0.35) { if (this.dist(u, t) > reach) { this.approach(u, t, dt); return false; } return true; } // walks there; true once arrived
  // A loaf goes to a nonhero soldier of the town resting in the ranks, out of combat for a while, who carries none yet;
  // most wounded first, then the lowest id.
  hungry(a, s) { const J = JOBS.bakery; return a.s === s && a.hp > 0 && a.type !== 'worker' && !HEROES[a.type] && !!UNITS[a.type].building && a.state === 'guard' && !a.target && !a.loaf && this.time - (a.calm ?? -99) >= J.calm; }
  loafFor(s) { let best = null; for (const a of this.units) if (this.hungry(a, s) && (!best || a.hp / a.max < best.hp / best.max - 1e-9)) best = a; return best; }
  bakeryJob(u, b, dt) {
    const S = this.sides[u.s], J = JOBS.bakery, c = u.cargo;
    b.stock ||= 0;
    if (c && c.kind === 'loaf') { // deliver: to the soldier it was meant for, or the most wounded now; back on the counter if nobody needs it
      const t = c.to && this.hungry(c.to, u.s) ? c.to : this.loafFor(u.s);
      if (!t) { if (this.at(u, b, dt)) { b.stock++; u.cargo = null; } return; }
      c.to = t;
      if (Math.hypot(t.x - u.x, t.y - u.y) > t.r + u.r + 0.3) return this.approach(u, t, dt);
      t.loaf = 1; u.cargo = null; S.econ.served++; u.swing = 0.35; // handed over: the soldier carries it as a ration
      this.emit('ration', { s: u.s, x: t.x, y: t.y });
      return;
    }
    if (c && c.kind === 'flour') { if (this.at(u, b, dt)) { b.dough = c.n; b.bake = 0; u.cargo = null; } return; }
    if (b.dough) { // the oven bakes only with the baker tending it
      if (!this.at(u, b, dt)) return;
      u.dir = Math.atan2(this.cx(b) - u.x, this.cy(b) - u.y); b.bake += dt;
      if (u.cd <= 0) { u.cd = 0.9; u.swing = 0.35; this.emit('bake', { s: u.s, x: this.cx(b), y: this.cy(b) }); }
      if (b.bake >= J.bake) { b.dough = 0; b.bake = 0; b.stock++; S.econ.baked++; }
      return;
    }
    if (b.stock > 0) { const t = this.loafFor(u.s); if (t) { if (this.at(u, b, dt)) { b.stock--; u.cargo = { kind: 'loaf', to: t }; } return; } }
    const mill = this.finished(u.s, 'mill');
    if (b.stock < J.stock && mill && S.grain >= J.flour) { // fetch flour: the food leaves the store only when the sack is lifted
      if (this.at(u, mill, dt)) { S.grain -= J.flour; u.cargo = { kind: 'flour', n: J.flour }; }
      return;
    }
    this.at(u, b, dt, 0.6); // nothing to do: wait by the oven
  }

  orchardJob(u, b, dt) {
    const S = this.sides[u.s], J = JOBS.orchard, c = u.cargo;
    b.grow ||= 0;
    if (c && c.kind === 'basket') { // to the mill; to the keep while no mill stands. Credited once, on arrival.
      const to = this.finished(u.s, 'mill') || S.keep;
      if (this.at(u, to, dt)) { S.grain += c.n; u.cargo = null; S.econ.picked++; S.econ.fruit += c.n; this.emit('basket', { s: u.s, x: u.x, y: u.y }); }
      return;
    }
    if (!this.at(u, b, dt)) return;
    u.dir = Math.atan2(this.cx(b) - u.x, this.cy(b) - u.y); b.grow = Math.min(1, b.grow + dt * this.upK(u.s, 'orchard') / J.grow); // the crop ripens only under the orchardist's hand
    if (u.cd <= 0) { u.cd = 1.1; u.swing = 0.35; this.emit('tend', { s: u.s, x: this.cx(b), y: this.cy(b) }); }
    if (b.grow >= 1 - 1e-9) { b.grow = 0; u.cargo = { kind: 'basket', n: J.basket }; }
  }

  // ---------- fisherman's house ----------
  // Fish the creel holds before the walk home: JOBS.fishery.haul, one more per level of the house's own upgrade.
  fishHaul(s) { return JOBS.fishery.haul + UPGRADES.fishery.k * this.upLevel(s, 'fishery'); }
  // Someone the fisher should run from: a soldier or hero of the other town within r, or anyone at all coming for them.
  threatAt(s, x, y, r, u = null) { for (const a of this.units) if (a.hp > 0 && a.s !== s && (a.s === 1 - s ? a.type !== 'worker' : u && a.target === u) && Math.hypot(a.x - x, a.y - y) < r) return true; return false; }
  // Where the house's fisher casts from: an open, walkable cell on the town's own bank whose side touches the water,
  // off the roads and bridges, joined to the roads and so to the house, with open water (not under a bridge) for the
  // line; and no enemy near it. The shortest walk from the house; null when no shore can be reached.
  fishingSpot(b, seekFish=false) {
    const s = b.s, side = s ? 1 : -1, R = this.region(), f = this.fieldTo(b, true), c = this.map.cells, wet = (x, y) => this.wild ? this.wild.wet(x, y) : c[idx(x | 0, y | 0)] === WATER;
    let best = null, bv = 1e9;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = idx(x, y), cx = x + 0.5, cy = y + 0.5, half = bankHalf(cy), gap = (cx - riverX(cy)) * side - half; // the bank where it stands: the broad reaches lie further out
      if (gap < 0 || gap > 1.4 || !this.open(x, y) || this.map.bridge[i] || this.map.lane[i] < 2.5 || R[i] !== this.mainRegion || f[i] >= 1e9) continue;
      if (![idx(x - 1, y), idx(x + 1, y), idx(x, y - 1), idx(x, y + 1)].some(j => c[j] === WATER)) continue;
      const hx = riverX(cy) + side * (half - 0.9), hy = cy; // the float: in the water on the near half, never across it
      if (!wet(hx, hy) || this.threatAt(s, cx, cy, JOBS.fishery.fear + 1)) continue;
      const nearFish=seekFish?Math.min(12,...(this.wild?.fish||[]).filter(p=>!p.hook&&(p.x-riverX(p.y))*side>0).map(p=>Math.hypot(p.x-hx,p.y-hy))):0;
      const score=f[i]+nearFish*8;
      if(score<bv){bv=score;best={x:cx,y:cy,hx,hy,cell:i};}
    }
    return best;
  }
  // Deliver the creel at the house: food credited once, on arrival, for the fish actually caught.
  landCatch(u, b) {
    const S = this.sides[u.s], n = u.cargo.n, food = n * JOBS.fishery.food;
    S.grain += food; S.econ.landed += n; S.econ.fishFood += food; b.landed = (b.landed || 0) + n; u.cargo = null;
    this.emit('fishLanded', { s: u.s, n, x: this.cx(b), y: this.cy(b) });
  }
  // home -> out (walk to the shore) -> wait (line in) -> reel (a real fish on the line) -> wait ... -> back (creel home).
  // flee: anyone hostile near; home at once with whatever is in the creel, and in for JOBS.fishery.calm seconds.
  fisherJob(u, b, dt) {
    const J = JOBS.fishery, wild = this.wild, F = u.fishing ||= { phase: 'home', spot: null, fish: null, t: 0, next: 0, idle: 0, calm: 0 };
    if (((this.time / R.tick | 0) + u.id) % 5 === 0 && this.threatAt(u.s, u.x, u.y, J.fear, u)) {
      if (F.phase !== 'flee') this.emit('fisherFlee', { s: u.s, x: u.x, y: u.y });
      F.phase = 'flee'; F.fish = null; F.calm = this.time + J.calm; // the line goes slack: a hooked fish swims free
    }
    if (F.phase === 'flee' || F.phase === 'back' || F.phase === 'home') {
      if (!this.at(u, b, dt)) return;
      if (u.cargo) this.landCatch(u, b);
      if (F.phase === 'flee' && this.time < F.calm) return;
      F.phase = 'home'; if (!wild) return; // no river life, nothing to fish
      const spot = this.fishingSpot(b,true); if (!spot) return; // no shore to be reached: wait at the house
      Object.assign(F, { phase: 'out', spot, fish: null, idle: this.time });
      return;
    }
    const sp = F.spot;
    if (F.phase === 'out') {
      if (!this.open(sp.cell % W, (sp.cell / W) | 0) || this.region()[sp.cell] !== this.mainRegion) { const n = this.fishingSpot(b); if (n) F.spot = n; else F.phase = 'back'; return; }
      if (Math.hypot(sp.x - u.x, sp.y - u.y) > 0.25) { this.approach(u, { x: sp.x, y: sp.y, r: 0 }, dt); return; }
      F.phase = 'wait'; F.idle = this.time; u.swing = 0.35; this.emit('cast', { s: u.s, x: sp.hx, y: sp.hy });
      return;
    }
    u.dir = Math.atan2(sp.hx - u.x, sp.hy - u.y); // facing the float
    if (F.phase === 'reel') {
      const f = F.fish;
      if (!f || f.gone || !f.hook || f.hook.u !== u) { F.fish = null; F.phase = 'wait'; return; }
      F.t += dt; if (u.cd <= 0) { u.cd = 0.45; u.swing = 0.25; }
      if (F.t >= J.reel && Math.hypot(f.x - sp.hx, f.y - sp.hy) < 0.3 && wild.land(f, u.s)) {
        u.cargo ||= { kind: 'fish', n: 0 }; u.cargo.n++; this.sides[u.s].econ.caught++;
        Object.assign(F, { fish: null, phase: 'wait', next: this.time + J.bite, idle: this.time });
        this.emit('catch', { s: u.s, x: sp.hx, y: sp.hy, n: u.cargo.n });
      } else if (F.t > J.reel + 4) { F.fish = null; F.phase = 'wait'; F.next = this.time + J.bite; } // it threw the hook
      return;
    }
    // wait: the line is in; a fish swimming near enough to the float on this side bites once the last catch is far enough
    // behind. Reach is measured from the float (always on the near half, within `cast` of the shore spot), not from the
    // fisher: a spot a little back from the bank would otherwise lie out of reach of every fish lane and catch nothing.
    if (u.cargo && (u.cargo.n >= this.fishHaul(u.s) || this.time - F.idle > J.patience)) { F.phase = 'back'; return; }
    if(!u.cargo&&this.time-F.idle>J.patience){
      const spot=this.fishingSpot(b,true);F.idle=this.time;
      if(spot&&spot.cell!==sp.cell){F.spot=spot;F.phase='out';return;}
    }
    if (this.time < F.next) return;
    const f = wild.bite(sp.hx, sp.hy, u.s, J.cast);
    if (f) { Object.assign(F, { fish: f, phase: 'reel', t: 0 }); wild.hook(f, u, sp.hx, sp.hy); u.swing = 0.35; this.emit('bite', { s: u.s, x: f.x, y: f.y }); }
  }

  // ---------- forester / mushroom laboratory ----------
  // Only the exact stump a worker cut may be replanted. The stump is decorative (dry/open ground);
  // a seed is not wood until the sapling grows into one finite mature tree.
  clearStump(c) { if(this.stumps.delete(c))this.forestRev++; this.saplings.delete(c); }
  forestSite(s,c) {
    if(!this.stumps.has(c)||this.stumps.get(c).s!==s||this.map.cells[c]!==OPEN||this.block[c]||this.wood.has(c))return false;
    const x=c%W,y=c/W|0,px=x+.5,py=y+.5,m=this.map;
    if(!inside(x,y)||x<1||y<1||x>=W-1||y>=H-1||m.island[c]||m.bridge[c]||m.lane[c]<3.4||Math.abs(px-riverX(py))<bankHalf(py)+2)return false;
    if(this.layout.forestryTracks?.[s]?.includes(c)||this.homeBan()[c]||this.plotMask()[c]||this.tread[c]||this.paved[c]||this.street[c]||this.streetPlan[c]||this.square[c]||this.streetParent[c]>=0)return false;
    return true;
  }
  // Local 4-way ring connectivity is a sufficient no-cut condition: every entry to the old open
  // cell must remain connected without it. Reject uncertain narrow routes, rather than risking a blockage.
  forestSafe(c) {
    const x=c%W,y=c/W|0;
    const ns=DIRS.slice(0,4).map(([dx,dy])=>[x+dx,y+dy]).filter(([x,y])=>this.open(x,y));
    if(!ns.length)return false;
    const q=[ns[0]],seen=new Set([idx(...ns[0])]);
    for(let h=0;h<q.length;h++)for(const [dx,dy] of DIRS.slice(0,4)){
      const nx=q[h][0]+dx,ny=q[h][1]+dy,k=idx(nx,ny);
      if(k===c||Math.abs(nx-x)>3||Math.abs(ny-y)>3||seen.has(k)||!this.open(nx,ny))continue;
      seen.add(k);q.push([nx,ny]);
    }
    return ns.every(n=>seen.has(idx(...n)));
  }
  forestOccupied(c) {
    return [...this.units,...this.animals,...(this.wild?.prey||[]),...(this.civ?.kids||[]),...(this.pets?.list||[])].some(u=>u.hp!==0&&idx(u.x|0,u.y|0)===c);
  }
  forestPick(s,b) {
    const f=this.fieldTo(b),J=JOBS.forestry,options=[];
    if([...this.saplings.values()].filter(p=>p.s===s).length>=J.cap)return null;
    for(const [c] of this.stumps){
      if(this.saplings.has(c)||!this.forestSite(s,c))continue;
      const x=c%W,y=c/W|0;
      if(!DIRS.some(([dx,dy])=>inside(x+dx,y+dy)&&this.map.cells[idx(x+dx,y+dy)]===TREE))continue;
      const d=f[c];if(d>=1e8||d>420)continue;
      options.push([d,c]);
    }
    options.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    return options.slice(0,18).find(([,c])=>this.forestSafe(c))?.[1]??null;
  }
  forestryJob(u,b,dt) {
    const S=this.sides[u.s],J=JOBS.forestry;
    if(this.takeCover(u,S,dt)){u.planting=null;u.timer=0;return;}
    if(u.cargo?.kind==='seed'){
      const p=u.planting;
      if(!p||this.time>p.until||!this.forestSite(u.s,p.cell)||this.saplings.has(p.cell)||!this.forestSafe(p.cell)){
        // Return a valid unused bundle physically to the nursery; never claim the same seed twice.
        if(this.at(u,b,dt)){S.gold+=J.gold;S.wood+=J.wood;u.cargo=null;u.planting=null;u.timer=0;b.plantAt=this.time+J.retry;}
        return;
      }
      const x=p.cell%W+.5,y=(p.cell/W|0)+.5;
      if(Math.hypot(u.x-x,u.y-y)>.32){u.timer=0;return this.approach(u,{x,y,r:0},dt);}
      u.dir=Math.atan2(x-u.x,y-u.y);
      if(u.cd<=0){u.cd=.75;u.swing=.35;this.emit('tap',{x,y,plant:true});}
      if((u.timer+=dt)<J.plant)return;
      this.saplings.set(p.cell,{s:u.s,age:0,duration:J.grow/this.upK(u.s,'forestry')});u.cargo=null;u.planting=null;u.timer=0;
      this.emit('plant',{s:u.s,cell:p.cell,x,y});return;
    }
    if(!this.at(u,b,dt)||this.time<(b.plantAt||0))return;
    b.plantAt=this.time+J.retry;
    const cell=this.forestPick(u.s,b);
    if(cell==null||!pay(S,{gold:J.gold,wood:J.wood}))return;
    u.cargo={kind:'seed',n:1};u.planting={cell,until:this.time+J.patience};u.timer=0;
  }
  stepForest(dt) {
    const J=JOBS.forestry;
    for(const [c,p] of this.saplings){
      if(!this.forestSite(p.s,c)){this.saplings.delete(c);continue;}
      p.age=Math.min(p.duration,p.age+dt);
      if(p.age<p.duration||this.forestOccupied(c)||!this.forestSafe(c))continue;
      this.saplings.delete(c);this.stumps.delete(c);this.map.cells[c]=TREE;this.wood.set(c,J.timber);this.forestRev++;this.changed();
      this.emit('regrow',{s:p.s,cell:c,x:c%W+.5,y:(c/W|0)+.5});
    }
  }

  // ---------- range workshop ----------
  // Good: a bow on the rack of the town's finished range with its fletcher's yard, ready to lower the next archer's price.
  bowReady(s) { const r = s === GOOD && this.has(s, 'h4') && this.finished(s, 'range'); return !!r && (r.rack || 0) > 0; }
  // Evil: a crossbowman in the ranks with no heavy bolt yet, lowest id first.
  boltFor(s) { return s !== EVIL ? null : this.units.find(a => a.s === s && a.type === 'ranged' && a.hp > 0 && a.state === 'guard' && !a.bolt) || null; }
  rangeJob(u, b, dt) {
    const S = this.sides[u.s], J = JOBS.range, c = u.cargo;
    b.rack ||= 0; b.make ||= 0; b.bench = true;
    if (c && c.kind === 'bolt') { // carried to the crossbowman it was meant for, or the next one waiting; back on the rack if none
      const t = c.to && c.to.hp > 0 && c.to.state === 'guard' && !c.to.bolt ? c.to : this.boltFor(u.s);
      if (!t) { if (this.at(u, b, dt)) { b.rack++; u.cargo = null; } return; }
      c.to = t;
      if (Math.hypot(t.x - u.x, t.y - u.y) > t.r + u.r + 0.3) return this.approach(u, t, dt);
      t.bolt = 1; u.cargo = null; u.swing = 0.35; this.emit('arm', { s: u.s, x: t.x, y: t.y });
      return;
    }
    if (b.rack > 0) { const t = this.boltFor(u.s); if (t) { if (this.at(u, b, dt)) { b.rack--; u.cargo = { kind: 'bolt', to: t }; } return; } }
    if (b.rack >= J.stock) return this.at(u, b, dt, 0.6); // a full rack: any half-made piece waits on the bench
    if (!this.at(u, b, dt)) return;
    if (!b.stave) { if (S.wood < J.wood) return; S.wood -= J.wood; b.stave = true; b.make = 0; } // the wood leaves the store when it goes on the bench
    u.dir = Math.atan2(this.cx(b) - u.x, this.cy(b) - u.y); b.make += dt;
    if (u.cd <= 0) { u.cd = 0.8; u.swing = 0.35; this.emit('tap', { x: u.x, y: u.y }); }
    if (b.make >= J.make) { b.stave = false; b.make = 0; b.rack++; S.econ.made++; this.emit('racked', { s: u.s, x: this.cx(b), y: this.cy(b) }); }
  }

  // ---------- market barter ----------
  // 'pending' (this order is open), 'busy' (another is), 'locked' (no finished market), 'cooldown', 'saving' or 'ready'.
  tradeState(s, id) {
    const S = this.sides[s];
    if (!TRADES[id]) return 'locked';
    if (S.trade) return S.trade.id === id ? 'pending' : 'busy';
    if (!this.finished(s, 'market')) return 'locked';
    if (this.time < S.tradeAt) return 'cooldown';
    return canPay(S, TRADES[id].give) ? 'ready' : 'saving';
  }
  // The one way to place an order: at the side's own finished market, one open order, the input debited once.
  orderTrade(s, b, id) {
    if (this.winner >= 0 || !b || b.s !== s || b.type !== 'market' || !b.done || b.hp <= 0 || !this.buildings.includes(b) || this.tradeState(s, id) !== 'ready') return false;
    const S = this.sides[s]; if (!pay(S, TRADES[id].give)) return false;
    S.trade = { id, stage: 'wait', load: 0 }; this.emit('order', { s, id, x: this.cx(b), y: this.cy(b) });
    return true;
  }
  // Cancelling is possible while the goods are still on the stall: the input comes back, whole.
  cancelTrade(s) { const S = this.sides[s]; if (!S.trade || S.trade.stage !== 'wait') return false; this.refundTrade(S); return true; }
  refundTrade(S) { if (!S.trade) return; for (const [k, v] of Object.entries(TRADES[S.trade.id].give)) S[k] += v; S.trade = null; }
  marketJob(u, b, dt) {
    const S = this.sides[u.s], J = JOBS.market, T = S.trade, c = u.cargo;
    if (c && c.kind === 'goods') { // the cart to the keep; credited once, on arrival
      if (!this.at(u, S.keep, dt)) return;
      for (const [k, v] of Object.entries(TRADES[c.id].get)) S[k] += v;
      u.cargo = null; S.trade = null; S.tradeAt = this.time + this.tradeCooldown(u.s); S.econ.trades++;
      this.emit('trade', { s: u.s, id: c.id, x: u.x, y: u.y });
      return;
    }
    if (T && T.stage === 'wait') {
      if (!this.at(u, b, dt)) return;
      u.dir = Math.atan2(this.cx(b) - u.x, this.cy(b) - u.y); T.load += dt;
      if (u.cd <= 0) { u.cd = 0.8; u.swing = 0.35; }
      if (T.load >= J.load) { T.stage = 'carry'; u.cargo = { kind: 'goods', id: T.id }; }
      return;
    }
    this.at(u, b, dt, 0.6); // minding the stall
  }
  // An AI town barters its surplus for what it is short of, one order at a time.
  aiTrade(S) {
    const s = S.s, b = this.finished(s, 'market'); if (!b || S.trade || this.time < S.tradeAt) return;
    const id = S.wood < 50 && S.gold >= 200 ? 'wood' : S.gold < 50 && S.wood >= 200 ? 'gold' : S.grain < 15 && S.gold >= 200 ? 'food' : S.gems < 1 && S.gold >= 260 && S.wood >= 120 ? 'gems' : null;
    if (id) this.orderTrade(s, b, id);
  }
  tradeCooldown(s) { return JOBS.market.cooldown * this.upCut(s, 'market'); } // seconds after a delivery (or a lost cart) before the next order
  // The surplus sale (MARKET) the market would place now, or null: the trade must leave every resource it gives at or
  // above its reserve, and bring only resources that stay at or below their reserve once delivered. Neediest output first.
  surplusTrade(s) {
    const S = this.sides[s], K = MARKET.keep;
    let best = null, need = Infinity;
    for (const [id, T] of Object.entries(TRADES)) {
      if (!Object.entries(T.give).every(([r, v]) => S[r] - v >= K[r]) || !Object.entries(T.get).every(([r, v]) => S[r] + v <= K[r])) continue;
      const n = Math.min(...Object.keys(T.get).map(r => S[r] / K[r])); if (n < need) { need = n; best = id; }
    }
    return best;
  }
  // Both towns, the player's too: a trader at the stall of a finished market, no order open, the cooldown over. The sale
  // is an ordinary order (orderTrade): paid now, carted to the keep, refunded if the stall falls, lost with the cart.
  autoTrade(S) {
    const s = S.s, b = this.finished(s, 'market'); if (!b || S.trade || this.time < S.tradeAt || !this.staff(b)) return false;
    const id = this.surplusTrade(s); if (!id || !this.orderTrade(s, b, id)) return false;
    S.trade.auto = true; return true;
  }
  loafHeal(s) { return JOBS.bakery.heal + UPGRADES.bakery.k * this.upLevel(s, 'bakery'); } // what one ration mends, eaten once it is worth that much
  // Options in a building's radial menu besides its research: heroes, the market's barter orders, local upgrades.
  offers(type) { return [...this.localTech(type), ...(type==='shipyard'?Object.keys(SHIPS).map(t=>'ship:'+t):[]), ...Object.keys(HEROES).filter(t => UNITS[t].building === type).map(t => 'hero:' + t), ...(type === 'market' ? Object.keys(TRADES).map(k => 'trade:' + k) : []), ...UPGRADE_IDS.filter(k => UPGRADES[k].at === type).map(k => 'up:' + k)]; }
  // A non-research option, described for the radial menu: what it costs, its state and why.
  offer(s, b, id) {
    const S = this.sides[s];
    if(id.startsWith('ship:')){
      const type=id.slice(5),D=SHIPS[type];if(!D)return null;const n=this.naval.status(s,type),q=this.naval.queue[s];
      const title=D.names[s],ownedTech=S.tech.has(D.tech),other=type==='fishing'?this.finished(s,'dock'):this.finished(s,'navy');
      const st=!ownedTech||!other?'locked':n.count+n.queued>=n.cap?'owned':n.total>=6?'owned':n.available?'ready':'saving';
      const note=q.find(x=>x.type===type);
      const why=!ownedTech?('Requires '+TECH[D.tech].name[s]):!other?'Needs finished coastal infrastructure':st==='owned'?'Fleet capacity reached':note?'Paid build underway · '+Math.ceil(note.left)+'s':st==='saving'?'Not enough resources':'Ready to build';
      const text={fishing:'Catches real fish in ocean shoals and returns to the dock.',shipping:'Trades surplus cargo for gold; needs a market.',galley:'Patrols the coast and fights ships in naval battles.'}[type];
      return{name:title,text,cost:n.cost,st,why,req:n.count+' of '+n.cap+' launched · '+n.queued+' queued'};
    }
    if (id.startsWith('trade:')) {
      const k = id.slice(6), T = TRADES[k], st = this.tradeState(s, k), list = c => Object.entries(c).map(([r, v]) => `${v} ${LABELS[r].toLowerCase()}`).join(' and ');
      const why = { pending: (S.trade && S.trade.auto ? 'Surplus sale · ' : '') + (S.trade && S.trade.stage === 'carry' ? 'On its way to the keep' : this.staff(b) ? 'Loading at the stall' : 'Waiting for a free trader'), busy: S.trade && S.trade.auto ? 'A surplus sale is open' : 'Another order is open', locked: 'Needs a finished market', cooldown: `Next order in ${Math.ceil(S.tradeAt - this.time)}s`, saving: 'Not enough resources yet', ready: '' }[st];
      return { name: `${list(T.give)} for ${list(T.get)}`, text: `Barter ${list(T.give)} for ${list(T.get)}, delivered to the keep by the trader.`, cost: T.give, st, why, cancel: st === 'pending' && S.trade.stage === 'wait' };
    }
    if (id.startsWith('hero:')) {
      const type = id.slice(5), h = HEROES[type], name = h.names[s], cls = FACTIONS[s].units[h.class].toLowerCase(), have = S.losses[h.class] || 0, need = h.losses * ((S.heroRecruitments[type] || 0) + 1);
      const alive = this.units.find(u => u.s === s && u.type === type && u.hp > 0), cost = this.unitCost(s, type), block = this.recruitBlock(s, b, type, true);
      let st = 'ready', why = b.train ? 'Joins the queue: starts when the current training ends' : '';
      if (alive) { st = 'owned'; why = `${name} is in the field · level ${alive.level}`; }
      else if (b.train === type) { st = 'pending'; why = `In training · ${Math.ceil(b.timer)}s`; }
      else if (b.next === type) { st = 'pending'; why = 'Paid and queued: starts when the current training ends'; }
      else if (!this.tavern(s)) { st = 'locked'; why = 'Needs a finished tavern'; }
      else if (have < need) { st = 'locked'; why = `Needs ${need - have} more fallen ${cls}s (${have}/${need})`; }
      else if (block) { st = block === 'Busy training' ? 'busy' : block === 'Not enough resources yet' ? 'saving' : 'locked'; why = block === 'Busy training' ? 'Another order is already queued here' : block; }
      return { name, text: `${h.ability}. Paid now, trained here, one at a time.`, cost, st, why, req: `Requires a finished tavern and ${need} fallen ${cls}s` };
    }
    if (id.startsWith('up:')) {
      const key = id.slice(3), U = UPGRADES[key]; if (!U) return null;
      const n = this.upBought(s, key), st = this.upState(s, key), nm = r => TECH[r].name[s] + ` (tier ${researchTier(s,r)})`, label = r => Array.isArray(r) ? r.map(nm).join(' or ') : nm(r);
      const missing = U.req.filter(r => !reqOk(k => S.tech.has(k), r)).map(label), have = n ? `Level ${n} owned` : 'No levels yet', of = U.max == null ? '' : ` of ${U.max}`;
      const why = { owned: `All ${U.max} levels owned`, excluded: 'Forfeited with the field arm', locked: `Locked: needs ${missing.join(' + ')}`, saving: `${have} · not enough resources yet`, ready: `${have} · buys level ${n + 1}${of}` }[st];
      const more = U.units ? ` Now ${Math.round((attackK(n) - 1) * 100)}% stronger; level ${n + 1} makes it ${Math.round((attackK(n + 1) - 1) * 100)}%.` : '';
      return { name: st === 'owned' ? `${U.name[s]} ${n}/${U.max}` : `${U.name[s]} · level ${n + 1}${of}`, text: U.text[s] + more, cost: this.upCost(s, key), st, why, level: n, max: U.max,
        req: U.req.length ? 'Requires ' + U.req.map(label).join(' + ') : `Requires a finished ${FACTIONS[s].buildings[U.at].toLowerCase()}` };
    }
    return null;
  }

  // ---------- workers ----------
  // ---------- streets ----------
  // The planned street tree, once: every planned street cell's parent is the neighbour one step nearer a civic square.
  // street: the authoritative mask of laid stone (the squares from the start); streetLog: every tile laid since, in order;
  // streetRev: bumps once per laid tile. streetPlan marks cells already queued, so no tile is ever claimed twice.
  planStreets() {
    this.street = new Uint8Array(W * H); this.streetPlan = new Uint8Array(W * H); this.streetParent = new Int32Array(W * H).fill(-1);
    this.streetLog = []; this.streetRev = 0;
    const planned = new Set(this.layout.streets), ruralTrack=new Set((this.layout.millTracks||[]).flat().filter(i=>!planned.has(i))), q = []; this.square = new Uint8Array(W * H);
    for (const court of this.layout.court) for (const cell of courtCells(court)) {
      const u = (cell % W + .5 - court.face) * court.dir;
      if (u >= 0 && u < GARDEN.depth) continue; // the castle garden is not a free plaza
      this.street[cell] = 1; this.square[cell] = 1; q.push(cell);
    }
    // The garden is a four-way pedestrian ring, not three competing roads.
    // Its north, south and rear exits remain open walkable ground, but the
    // only paved connection across the gap to the civic plaza is the front.
    const gardenDirt=(S,i)=>{
      const C=S.court,K=S.keep,x=i%W+.5,y=(i/W|0)+.5;
      const u=(x-C.face)*C.dir,v=Math.abs(y-C.axis),r=Math.hypot(x-K.x-K.w/2,y-K.y-K.h/2);
      const front=u>=-.05&&v<GARDEN.walk;
      const outerFrontage=r>=GARDEN.radius-.50&&(v>=COURT.half+.60||u>=GARDEN.depth-1.6);
      return !front&&!outerFrontage&&(r<GARDEN.radius+.58||u>=0&&u<GARDEN.depth&&v<COURT.half+.6);
    };
    for(const i of planned)if(gardenDirt(this.sides[i%W<MID?0:1],i))planned.delete(i);
    for (let h = 0; h < q.length; h++) for (const n of [q[h] - W, q[h] + W, q[h] - 1, q[h] + 1]) if (planned.delete(n)) { this.streetParent[n] = q[h]; q.push(n); }
    // The circular pit cuts corners from the older rectangular square. Reconnect any hall doorstep
    // omitted by that trim, using only walkable ground outside every reserved footprint. These are
    // planned tiles, not free paving; crews will lay them after construction.
    const reserved = new Uint8Array(W * H);
    const reserve = (x,y,w,h) => { for(let j=0;j<h;j++) for(let i=0;i<w;i++) reserved[idx(x+i,y+j)] = 1; };
    for (const S of this.sides) {
      for (const [t,points] of Object.entries(this.layout.plots[S.s])) for (const [x,y] of points) reserve(x,y,BUILDINGS[t].w,BUILDINGS[t].h);
      for(const m of [S.mine,S.gemMine,S.stoneMine]) reserve(m.x,m.y,m.w,m.h);
    }
    // Connect from the nearest available civic root, never through a plot or the rear garden.
    // Only the forward gate may join the stone network through the garden. Side and rear walkers still use the open radial paths.
    const connect=(S,start,gate=false)=>{
      const K=S.keep,C=S.court,kx=K.x+K.w/2,ky=K.y+K.h/2;
      const allowed=i=>{
        if(reserved[i]||this.map.cells[i]!==OPEN||ruralTrack.has(i)||(i!==start&&gardenDirt(S,i)))return false;
        const x=i%W+.5,y=(i/W|0)+.5,dx=(x-kx)*C.dir,dy=Math.abs(y-ky);
        if(gate&&dx<-.65)return false; // rear gate and countryside stay earthen
        return true;
      };
      if(this.square[start]||this.streetParent[start]>=0)return true;
      if(!allowed(start))return false;
      const todo=[start],parent=new Int32Array(W*H).fill(-2);parent[start]=-1;
      let end=-1;
      for(let h=0;h<todo.length&&end<0;h++){
        const i=todo[h],cx=i%W,cy=i/W|0;
        if(this.square[i]||this.streetParent[i]>=0){end=i;break;}
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const nx=cx+dx,ny=cy+dy;if(!inside(nx,ny)||(nx<MID)!==(S.s===0))continue;
          const j=idx(nx,ny);if(parent[j]!==-2||!allowed(j))continue;
          parent[j]=i;todo.push(j);
        }
      }
      if(end<0)return false;
      for(let i=end;parent[i]>=0;i=parent[i]){
        const prev=parent[i];this.streetParent[prev]=i;
        if(!this.layout.streets.includes(prev))this.layout.streets.push(prev);
      }
      return true;
    };
    this.gateStreets=[[],[]];const gateAprons=[[],[]];
    for(const S of this.sides){
      const K=S.keep,C=S.court, x=K.x+(K.w>>1),y=K.y+(K.h>>1);
      const front=idx(C.dir>0?K.x+K.w:K.x-1,y);
      if(connect(S,front,true))this.gateStreets[S.s].push(front);
      // One connected throat with a short widening at the plaza mouth.
      // These two end tiles are also ordered materials/labour, not free paint.
      const lip=Math.floor(C.face+C.dir*(GARDEN.depth-.5));
      for(const off of [-1,1]){const i=idx(lip,y+off);
        if(connect(S,i,true))gateAprons[S.s].push(i);
      }
    }
    for (const S of this.sides) for (const t of TOWN_LOTS) {
      const [x,y]=this.plot(S.s,t,0), d=this.door({type:t,x,y,w:BUILDINGS[t].w,h:BUILDINGS[t].h});
      const start=idx(d.x|0,d.y|0);
      // Halls elsewhere in town still use the pre-existing shared street tree.
      connect(S,start);
    }
    for (const S of this.sides) {
      // The gathering place gets first claim to the nearest street-fronting 3x2 site, even if researched late.
      this.claimLot(S.s,'tavern',false);
      S.paveQ = []; S.laid = 0; S.paveAt = 0; S.streetOrders=new Set(); S.accessPending=false; S.accessStone=0;
      for(const gate of this.gateStreets[S.s])this.queueStreet(S,gate);
      for(const lip of gateAprons[S.s])this.queueStreet(S,lip);
    }
  }
  // Real single-cell vendor booths at the transition from the garden to the civic square,
  // on the unpaved mouth's shoulders outside the parade ranks and never a future building doorway. They start as a modest table of wares;
  // the renderer adds cloth/hides as the market opens. Their tiny physical obstruction exists from the start.
  planGateStalls() {
    this.layout.gateStalls=[[],[]];
    const pm=this.plotMask(),reserve=new Set([...this.layout.streets,...(this.layout.mineTracks||[]).flat(),...(this.layout.forestryTracks||[]).flat(),...(this.layout.millTracks||[]).flat(),...(this.layout.harbor||[]).flatMap(h=>[...(h.track||[]),...(h.boardwalk||[])]),...(this.layout.farmPastures||[]).flat(2)]);
    const hard=new Set(reserve);
    const mark=(set,x,y,w,h,r=0)=>{for(let j=-r;j<h+r;j++)for(let i=-r;i<w+r;i++)if(inside(x+i,y+j))set.add(idx(x+i,y+j));};
    for(const C of this.layout.court)for(const i of courtCells(C)){
      const u=(i%W+.5-C.face)*C.dir,v=Math.abs((i/W|0)+.5-C.axis);
      // The conceptual court extends to the castle, but the actual square starts later.
      // Only this short outer lip between garden beds and square can host vendors.
      if(u<2.05||u>=GARDEN.depth||v<3){reserve.add(i);hard.add(i);}
    }
    for(const S of this.sides)for(const [t,plots]of Object.entries(this.layout.plots[S.s]))for(const [x,y]of plots){
      const d=BUILDINGS[t],door=this.door({type:t,x,y,w:d.w,h:d.h});
      mark(hard,x,y,d.w,d.h);mark(reserve,x,y,d.w,d.h);
      // Keep the actual door's clear center corridor and every street as hard reserves.
      // The old three-cell-wide porch reservation is preferred empty, but its unused side cell can host a table.
      mark(hard,(door.x|0)-(Number.isInteger(door.x)?1:0),(door.y|0)-1,Number.isInteger(door.x)?2:1,4);mark(reserve,door.x|0,door.y|0,1,2,1);
      mark(hard,x+Math.floor(d.w/2)-(d.w%2===0?1:0),y-2,d.w%2===0?2:1,3);mark(reserve,x+Math.floor(d.w/2),y-1,1,1,1);
    }
    for(const u of this.units){reserve.add(idx(u.x|0,u.y|0));hard.add(idx(u.x|0,u.y|0));}
    for(const S of this.sides){
      const s=S.s,C=S.court,R=rng(this.map.seed*3391+s*811+793),K=S.keep,lip=(Math.floor(C.face+C.dir*(GARDEN.depth-.5))+.5-C.face)*C.dir;
      for(const sign of R()<.5?[-1,1]:[1,-1]){
        const sites=[];
        for(let u=lip-2;u<=lip+1;u++)for(let v=3;v<=4;v++){
          const x=Math.floor(C.face+C.dir*u),y=Math.floor(C.axis+sign*v),i=idx(x,y),front=idx(x,y-sign);
          const cu=(x+.5-C.face)*C.dir,cv=Math.abs(y+.5-C.axis);
          // Actual cell centers, including either parity of an eventual court axis. Keep the entire
          // visible booth outside the widest six-file drill rank; only the outer plaza shoulder may
          // extend one cell forward of the lip as a fallback.
          if(cv<3||cv>4.5||cu>lip+1||cu>=GARDEN.depth&&cv<=COURT.half)continue;
          if(!inside(x,y)||hard.has(i)||pm[i]||!this.open(x,y)||!this.open(x,y-sign)||pm[front]||this.streetParent[i]>=0||this.streetPlan[i]||this.street[i]||this.square[i])continue;
          if(Math.hypot(x+.5-this.cx(K),y+.5-this.cy(K))<GARDEN.radius+.55)continue;
          // An open browsing position on the aisle-facing side is kept clear by the same walkability proof.
          if(this.map.lane[i]<1.6||this.units.some(a=>Math.hypot(a.x-x-.5,a.y-y-.5)<1.1))continue;
          const beside=[i-1,i+1,i-W,i+W].filter(c=>pm[c]).length;
          sites.push({i,x:x+.5,y:y+.5,front,u,v,q:Math.abs(cu-(lip-1))*1.45+(cv-3)*2.5+beside*2+(reserve.has(i)?5:0)+(cu>=GARDEN.depth?8:0)+(s===GOOD&&cu<3?4:0)+R()*.35,look:R()});
        }
        sites.sort((a,b)=>a.q-b.q);
        const before=this.homeReach(s);
        for(const t of sites){
          if(!before.seen[t.i]||!before.seen[t.front]||this.homeReach(s,[t.i]).n!==before.n-1)continue;
          this.map.cells[t.i]=ROCK;reserve.add(t.i);reserve.add(t.front);hard.add(t.i);hard.add(t.front);
          this.layout.gateStalls[s].push({cell:t.i,x:t.x,z:t.y,face:sign>0?Math.PI:0,front:t.front,look:t.look});break;
        }
      }
    }
    // Only the four tiny, verified shoulder cells can have changed; all existing route caches are refreshed.
    this.changed();
  }
  // A building just finished: optional legacy/fixture street branch (paid sites already ordered it).
  planStreet(b) {
    if (!b || STREETLESS.has(b.type) || !b.done) return 0;
    const d = this.door(b), x = Math.floor(d.x), y = Math.floor(d.y); if (!inside(x, y)) return 0;
    return this.queueStreet(this.sides[b.s],idx(x,y));
  }
  // The exact unlaid cells between a door and its existing paved root, in connected work order.
  streetBranch(start) {
    const chain=[];let c=start;
    while(c>=0&&c<this.street.length&&!this.street[c]&&chain.length<W*H){chain.push(c);c=this.streetParent[c];}
    if(c<0||c>=this.street.length||!this.street[c])return null;
    return chain.reverse();
  }
  queueStreet(S,start) {
    const branch=this.streetBranch(start);if(!branch)return 0;
    S.streetOrders ||= new Set();S.streetOrders.add(start);
    const chain=branch.filter(c=>!this.streetPlan[c]);
    for(const c of chain)this.streetPlan[c]=1;
    S.paveQ.push(...chain);return chain.length;
  }
  orderStreetAccess(b,door){
    const S=this.sides[b.s];b.accessDoor=door;S.paveAt=Math.min(S.paveAt,this.time);this.refreshStreetQueue(S);
  }
  streetReady(b){return b.accessDoor==null||!!this.street[b.accessDoor];}
  // Connected access to current unfinished sites outranks aesthetic paving, regardless of mustering.
  // A cancelled/razed site releases unlaid, unshared tiles; actual paid stone remains for later use.
  refreshStreetQueue(S){
    const required=this.buildings.filter(b=>b.s===S.s&&!b.done&&b.hp>0&&b.accessDoor!=null&&!this.streetReady(b)).sort((a,b)=>(a.type==='home')-(b.type==='home')||a.id-b.id);
    const q=[],seen=new Set();
    const add=start=>{for(const c of this.streetBranch(start)||[])if(!seen.has(c)){seen.add(c);q.push(c);}};
    for(const b of required)add(b.accessDoor);
    S.accessPending=required.length>0;S.accessStone=q.length*PAVE.stone;
    for(const c of S.streetOrders||[])add(c);
    for(const c of S.paveQ)if(!seen.has(c))this.streetPlan[c]=0;
    for(const c of q)this.streetPlan[c]=1;
    S.paveQ=q;
  }
  // One crew. A necessary construction path may use a spare hand earlier than decorative paving,
  // but always leaves at least two gatherers working. A completely unstaffed optional site still wins.
  assignPaver(S, workers, blds, guard) {
    const required=S.accessPending;
    if (!S.paveQ.length || (!required&&guard) || this.time < S.paveAt || S.stone < PAVE.stone || workers.some(w => w.state === 'pave')) return;
    if (!required&&blds.some(b => b.type!=='wall' && !b.done && b.hp > 0 && !workers.some(w => w.state === 'build' && w.site === b))) return;
    if (!required&&workers.filter(w => w.state !== 'job').length <= WORKFORCE.min) return;
    const free = workers.filter(w => (w.state === 'gather'||required&&w.state==='idle') && !w.carry && !w.meat && !w.cargo && !w.social && !w.errand && !(w.grief > this.time) && !(w.cover > this.time));
    if(required?(!free.length||workers.filter(w=>w.state==='gather'||w.state==='idle').length<3):free.length<=PAVE.keep)return;
    const p = this.streetParent[S.paveQ[0]], px = p % W + 0.5, py = ((p / W) | 0) + 0.5;
    const weight=w=>Math.hypot(w.x-px,w.y-py)+(required&&w.kind==='grain'?10:0)+(required&&w.kind==='stone'&&S.stone<S.accessStone?8:0);
    const w=free.sort((a,b)=>weight(a)-weight(b)||a.id-b.id)[0];
    w.state='pave'; w.paveCell=null; w.timer=0; w.tree=null;
  }
  // Gems a town is waiting on right now: the AI's next planned research, the site it is saving for, a hero it could hire
  // at a finished hall (both towns), and for the player the cheapest research still out of reach for want of gems.
  gemNeed(S) {
    const s = S.s; let n = (S.wants && S.wants.gems) || 0;
    if (s !== this.human) { const id = this.watchingTown()?this.watchResearch(S):S.plan.find(id => ['ready', 'saving'].includes(this.techState(s, id))); if (id) n = Math.max(n, researchFor(s,id).cost.gems || 0); }
    else { const short = TECH_IDS.filter(id => this.techState(s, id) === 'saving' && (researchFor(s,id).cost.gems || 0) > S.gems).map(id => researchFor(s,id).cost.gems); if (short.length) n = Math.max(n, Math.min(...short)); }
    for (const t of Object.keys(HEROES)) if (this.heroAvailable(s, t) && this.finished(s, UNITS[t].building)) n = Math.max(n, this.unitCost(s, t).gems || 0);
    return n;
  }
  // Always keep at least two hands on gold and wood. Once there are spare workers, one harvests real farm stock,
  // miners answer construction/tech demand and keep a modest mineral reserve even between orders.
  assignMiners(S, workers) {
    const hands = workers.filter(w => w.state === 'gather'), n = k => hands.filter(w => w.kind === k).length, N = hands.length;
    let room = Math.max(0, N - 2);
    const take = k => { const v = Math.min(room, k); room -= v; return v; };
    const need = this.gemNeed(S), haveGems = n('gems'), haveStone = n('stone');
    const wantResearch=this.watchingTown()?this.watchResearch(S):S.s!==this.human?S.plan.find(id=>['ready','saving'].includes(this.techState(S.s,id))):null;
    const navalStone=this.watchingTown()&&this.finished(S.s,'shipyard')&&S.tech.has('n4')&&!this.naval.ships.some(a=>a.s===S.s&&a.type==='galley'&&a.hp>0)?SHIPS.galley.stone+4:0;
    const upgradeStone=this.watchingTown()&&this.finished(S.s,'shipyard')&&!this.upBought(S.s,'shipyard')?UPGRADES.shipyard.cost.stone||0:0;
    const mineralNeed=Math.max(S.wants?.stone||0,wantResearch?researchFor(S.s,wantResearch).cost.stone||0:0,navalStone,upgradeStone,S.accessStone||0);
    const grain=take(N>=4&&this.buildings.some(b=>b.s===S.s&&b.type==='farm'&&b.done&&b.hp>0)?1:0);
    const accessUrgent=S.accessPending&&S.stone<(S.accessStone||PAVE.stone);
    let stone=accessUrgent?take(N>=3?(N>=7&&S.accessStone>6?2:1):0):0;
    let gems = take(S.gems < need ? (N >= 6 ? 2 : 1) : 0);
    const streets = S.paveQ.length > 0;
    if(!accessUrgent)stone=take(N < 4 ? 0 : streets&&S.stone < PAVE.stone && S.paveQ.length > 6 && N >= 7 ? 2 :
      (S.stone<mineralNeed||(streets&&(S.stone<MINING.stoneWant||haveStone&&S.stone<MINING.stonePlenty))||N>=6&&S.stone<MINING.stonePlenty) ? 1 : 0);
    if (!gems && N >= 5 && (S.gems < MINING.gemsLow || (haveGems && S.gems < MINING.gemsLow + 2))) gems = take(1);
    const want = { grain, gems, stone };
    // Retain assigned gatherers, especially someone already working or carrying, before picking new specialists.
    for (const k of ['grain','gems','stone']) {
      const crew=hands.filter(w=>w.kind===k).sort((a,b)=>!!b.carry-!!a.carry||b.timer-a.timer||a.id-b.id);
      for(const w of crew.slice(want[k])){w.kind=n('gold')<=n('wood')*1.8?'gold':'wood';w.timer=0;w.tree=null;w.farm=null;}
    }
    for (const k of ['grain','gems','stone']) for(let i=n(k);i<want[k];i++){
      const from=n('gold')>=n('wood')?'gold':'wood';
      const w=hands.filter(w=>w.kind===from).sort((a,b)=>!!a.carry-!!b.carry||a.timer-b.timer||a.id-b.id)[0];if(!w)break;
      w.kind=k;w.timer=0;w.tree=null;w.farm=null;
    }
  }
  // The crew walks to the laid stone beside the next tile, faces it and hammers for PAVE.secs; only then is the tile
  // stone. Called away, cut down or sent to cover, the tile stays earth and the next crew starts it afresh.
  stepPave(u, dt) {
    const S = this.sides[u.s];
    if (this.takeCover(u, S, dt)) { u.timer = 0; return; }
    const c = S.paveQ[0]; if (c == null || S.stone < PAVE.stone) return this.resumeGather(u); // no stone in the keep: the tile waits for a delivery
    if (u.paveCell !== c) { u.paveCell = c; u.timer = 0; u.paveWalk = 0; }
    const p = this.streetParent[c]; if (p < 0 || !this.street[p]) return this.resumeGather(u); // never a tile off the stone
    const cx = c % W + 0.5, cy = ((c / W) | 0) + 0.5, px = p % W + 0.5, py = ((p / W) | 0) + 0.5, spot = { x: px + (cx - px) * 0.25, y: py + (cy - py) * 0.25, r: 0 };
    if (Math.hypot(u.x - spot.x, u.y - spot.y) > 0.3) {
      u.timer = 0;
      if ((u.paveWalk += dt) > PAVE.giveUp) { S.paveAt = this.time + PAVE.rest; return this.resumeGather(u); }
      return this.approach(u, spot, dt);
    }
    u.dir = Math.atan2(cx - u.x, cy - u.y);
    if (u.cd <= 0) { u.cd = PAVE.beat; u.swing = 0.35; this.emit('tap', { x: cx, y: cy, pave: true }); }
    if ((u.timer += dt) < PAVE.secs) return;
    S.stone -= PAVE.stone; // checked on entry this step, so never below zero
    this.street[c] = 1; this.streetPlan[c] = 0; this.clearStump(c); S.paveQ.shift(); this.streetLog.push(c); this.streetRev++; S.laid++;
    u.timer = 0; u.paveCell = null; u.paveWalk = 0;
    this.emit('paved', { s: u.s, cell: c, x: cx, y: cy });
    if(S.accessPending)this.refreshStreetQueue(S);
  }

  // Workers construct offshore decks in order, always standing at the last completed segment. Dredging
  // happens from the finished pier's winch, opening the actual blocked navigation channel cell by cell.
  portAccess(u,b,dt) {
    if(b.type==='navy'){
      const deck=this.layout.harbor[b.s].boardwalk||[],work=deck.find(c=>!this.boardwalkBuilt[c]);
      if(work==null){u.pierWork=null;return false;}
      const x=work%W+.5,y=(work/W|0)+.5,spot={x,y,r:0};
      if(!this.open(x|0,y|0))return true;
      if(u.pierWork!==work){u.pierWork=work;u.timer=0;}
      if(Math.hypot(u.x-x,u.y-y)>.3){u.timer=0;this.approach(u,spot,dt);return true;}
      const S=this.sides[u.s];if(S.wood<PIER.boardWood){u.timer=0;return true;}
      if(u.cd<=0){u.cd=.7;u.swing=.35;this.emit('tap',{s:u.s,x,y,boardwalk:true});}
      if((u.timer+=dt)<PIER.boardSecs)return true;
      S.wood-=PIER.boardWood;u.timer=0;u.pierWork=null;this.boardwalkBuilt[work]=1;
      this.emit('boardwalk',{s:u.s,x,y,cell:work});return true;
    }
    if(b.type!=='dock'&&b.type!=='shipyard')return false;
    const h=this.layout.harbor[b.s], path=h.piers?.[b.type]||[], channel=h.channels?.[b.type]||[];
    const i=path.findIndex(c=>this.map.cells[c]===WATER&&!this.pierBuilt[c]);
    let work, at, cost, duration, dredge=false;
    if(i>=0){work=path[i];at=path[i-1];cost=PIER.wood;duration=PIER.secs;}
    else {
      work=channel.find(c=>!this.dredged[c]);if(work==null){u.pierWork=null;return false;}
      at=path.at(-1);cost=PIER.dredgeWood;duration=PIER.dredgeSecs;dredge=true;
    }
    if(at==null||!this.open(at%W,(at/W)|0))return true;
    const point={x:at%W+.5,y:((at/W)|0)+.5,r:0};
    if(u.pierWork!==work){u.pierWork=work;u.timer=0;}
    if(Math.hypot(u.x-point.x,u.y-point.y)>.3){u.timer=0;this.approach(u,point,dt);return true;}
    const S=this.sides[u.s];if(S.wood<cost){u.timer=0;return true;}
    const x=work%W+.5,y=((work/W)|0)+.5;u.dir=Math.atan2(x-u.x,y-u.y);
    if(u.cd<=0){u.cd=.7;u.swing=.35;this.emit('tap',{s:u.s,x:u.x,y:u.y,pier:!dredge,dredge});}
    if((u.timer+=dt)<duration)return true;
    S.wood-=cost;u.timer=0;u.pierWork=null;
    if(dredge){this.dredged[work]=1;this.naval.fields.clear();}
    else {this.pierBuilt[work]=1;this.changed();}
    this.emit(dredge?'dredge':'pier',{s:u.s,x,y,cell:work});
    return true;
  }

  stepWorker(u, dt) {
    const S = this.sides[u.s];
    if(u.wallMove&&(u.state!=='build'||u.site!==u.wallMove.old))this.cancelWallMove(u);
    if(u.care&&u.state!=='gather'){u.care=null;u.anchor=false;} // a real job, site, repair or campaign always wins
    if (u.feastWorker&&u.watch)return this.watchStep(u,dt);
    if (u.state === 'march') return this.stepFollower(u, dt);
    if (u.state === 'job') return this.stepJob(u, dt);
    if (u.hunt && u.state !== 'hunt') u.hunt = null; // called off the hunt (to build): no stale stalk is kept; meat on the back is hauled anew
    if (this.wild && (u.state === 'hunt' || u.meat) && this.wild.stepHunter(u, dt)) return;
    if(u.state==='repair') { if(u.site?.type==='wall'&&this.takeCover(u,S,dt))return; return this.repairBuilding(u,dt); }
    if (u.state === 'pave') return this.stepPave(u, dt);
    if (u.state === 'build') {
      if(u.wallMove)return this.stepWallMove(u,dt);
      const b = u.site;
      if (!b || b.hp <= 0 || b.done) { u.state = u.kind ? 'gather' : 'idle'; u.site = null;u.pierWork=null; return; }
      if(b.type==='wall'&&this.takeCover(u,S,dt))return;
      if(this.portAccess(u,b,dt))return;
      if (this.dist(u, b) > 0.35) return this.approach(u, b, dt);
      u.dir = Math.atan2(this.cx(b) - u.x, this.cy(b) - u.y);
      const ready=this.streetReady(b),limit=ready?1:.9;
      if(!ready&&b.progress>=limit){b.accessWaiting=true;this.resumeGather(u);return;}
      b.accessWaiting=!ready;
      const g = Math.max(0,Math.min(dt / SPEC(b.type).time,limit-b.progress));
      b.progress += g; b.hp = Math.min(b.max, b.hp + b.max * 0.9 * g);
      if (u.cd <= 0) { u.cd = 0.7; u.swing = 0.35; this.emit('tap', { x: u.x, y: u.y }); }
      if (b.progress >= 1&&ready) { b.accessWaiting=false;b.done = true; if(b.type==='wall'){b.wallBuiltAt=this.time;this.linkWalls(b.s);}else this.sides[b.s].built.add(b.type); this.planStreet(b); this.emit('built', { s: b.s, building: b.type, x: this.cx(b), y: this.cy(b) }); }
      else if(!ready&&b.progress>=limit)this.resumeGather(u);
      return;
    }
    if (u.state !== 'gather') return;
    if (this.takeCover(u, S, dt)) {if(u.care){u.care=null;u.anchor=false;}return;}
    if(this.careStep(u,S,dt))return;
    if (this.social.act(u, dt)) return;
    if(u.carry){
      const mine=this.mineOf(S,u.carryKind);
      if(mine){
        const rear=this.rearGate(S);
        if(Math.hypot(u.x-rear.x,u.y-rear.y)>.35)return this.approach(u,rear,dt);
      }else if(u.carryKind==='wood'){
        const b=this.woodDrop(u,S);
        if(b!==S.keep){const p=this.door(b);if(Math.hypot(u.x-p.x,u.y-p.y)>.35)return this.approach(u,p,dt);}
        else if(this.dist(u,S.keep)>.35)return this.approach(u,S.keep,dt);
        this.deliverGather(u,S,b);return;
      }else if(this.dist(u,S.keep)>.35)return this.approach(u,S.keep,dt);
      this.deliverGather(u,S);return;
    }
    if(u.kind==='grain')return this.harvestFarm(u,S,dt);
    const haul = (this.active(u.s,'t1') ? 1.35 : 1) * this.upK(u.s, 'mill') * this.social.labour(u);
    const M = this.mineOf(S, u.kind);
    if (M) { // gold, gems or stone: walk to its own face, work a load loose, carry it home (credited only at the keep)
      const D = MINING[u.kind];
      if (this.dist(u, M) > 0.35) { u.timer = 0; return this.approach(u, M, dt); }
      if (this.work(u, M, dt) > D.work) { u.carry = Math.max(D.least || 0, Math.min(D.most || Infinity, D.load * haul)); u.carryKind = u.kind; u.timer = 0; }
      return;
    }
    if (u.tree == null || !this.wood.has(u.tree)) { u.tree = this.pickTree(u, S); u.timer = 0; if (u.tree == null) { u.kind = 'gold'; return; } }
    const T = { id: 't' + u.tree, x: u.tree % W, y: (u.tree / W) | 0, w: 1, h: 1 };
    if (this.dist(u, T) > 0.35) return this.approach(u, T, dt);
    if (this.work(u, T, dt) > 2.4) {
      u.carry = Math.min(this.wood.get(u.tree),14 * haul); u.carryKind = 'wood'; u.timer = 0;
      const left = this.wood.get(u.tree) - u.carry;
      if (left <= 0) { this.wood.delete(u.tree); this.map.cells[u.tree] = OPEN; this.stumps.set(u.tree,{s:(u.tree%W<MID?0:1),at:this.time}); this.forestRev++; this.changed(); this.emit('timber', { x: T.x + 0.5, y: T.y + 0.5, cell: u.tree }); u.tree = null; }
      else this.wood.set(u.tree, left);
    }
  }
  // A functioning forester/mushroom lab receives timber at its actual door. If the
  // building is unfinished, destroyed, or its door is cut off, the castle remains the depot.
  woodDrop(u,S){
    const b=this.finished(u.s,'forestry');if(!b)return S.keep;
    const p=this.door(b),region=this.regionAt(u.x,u.y);
    return region>=0&&this.open(p.x|0,p.y|0)&&this.regionAt(p.x,p.y)===region?b:S.keep;
  }
  deliverGather(u,S,depot=S.keep) {
    const kind=u.carryKind, amount=u.carry*(kind==='grain'?1:S.rate), e={s:u.s,kind,x:u.x,y:u.y,unit:u.id,amount,building:depot.id,depot:depot.type};
    S[kind]+=amount;S.econ.gathered[kind]=(S.econ.gathered[kind]||0)+amount;
    if(kind==='grain')S.econ.harvestDelivered+=amount;
    if(this.mineOf(S,kind))this.emit('mineDelivery',e);
    if(kind==='wood')this.emit('woodDelivery',e);
    this.emit('gatherDelivery',e);u.carry=0;
  }
  harvestFarm(u,S,dt) {
    const D=FOOD_STORE, farms=this.buildings.filter(b=>b.s===S.s&&b.type==='farm'&&b.done&&b.hp>0);
    if(!farms.includes(u.farm)){
      u.farm=farms.sort((a,b)=>(b.harvest||0)-(a.harvest||0)||this.dist(u,a)-this.dist(u,b)||a.id-b.id)[0];
      u.timer=0;
    }
    const b=u.farm;if(!b)return;
    if(this.dist(u,b)>.35){u.timer=0;return this.approach(u,b,dt);}
    if((b.harvest||0)<D.ready){u.timer=0;return;}
    u.dir=Math.atan2(this.cx(b)-u.x,this.cy(b)-u.y);
    if(u.cd<=0){u.cd=.6;u.swing=.35;this.emit('harvest',{s:u.s,x:u.x,y:u.y,unit:u.id});}
    if((u.timer+=dt)<D.work)return;
    u.carry=Math.min(D.basket,b.harvest);u.carryKind='grain';b.harvest-=u.carry;u.timer=0;u.farm=null;
    this.emit('harvestLoad',{s:u.s,unit:u.id,farm:b.id,x:u.x,y:u.y,amount:u.carry});
  }
  // An occasional unpaid domestic errand from genuine spare hands. Gender never changes cost,
  // speed, health, capacity or labour: a care visit is just a short walk and grooming/comfort.
  careStep(u,S,dt){
    if(u.sex!=='female'||(!u.care&&this.time<Math.max(18,S.careAt||0,u.careTry||0)))return false;
    const cancel=()=>{u.care=null;u.anchor=false;u.careTry=this.time+12;return false;};
    const safe=k=>k&&k.s===u.s&&this.open(k.x|0,k.y|0)&&this.regionAt(k.x,k.y)===this.mainRegion&&!k.social&&
      (k.kind==='child'||k.kind==='skeleton'?this.civ.kids.includes(k)&&k.state==='play'&&!k.bout:(this.animals.includes(k)&&(k.hp==null||k.hp>0)||this.stableStock.active(k)));
    if(u.carry||u.meat||u.cargo||u.social||u.errand||u.timer>.1||S.muster||u.cover>this.time||this.social.emergency(u.s))return u.care?cancel():false;
    if(S.gold<30||S.wood<22||S.grain<16||S.wants===BUILDINGS.farm||S.wants===BUILDINGS.barracks)return u.care?cancel():false;
    if(!u.care){
      if(this.time<Math.max(18,S.careAt||0,u.careTry||0))return false;
      const workers=this.units.filter(w=>w.s===u.s&&w.type==='worker'&&w.hp>0);
      if(workers.some(w=>w.care)||workers.filter(w=>w.state==='gather'&&!w.care).length<4||workers.length<WORKFORCE.min+1)return false;
      if(this.buildings.some(b=>b.s===u.s&&b.type!=='wall'&&!b.done&&b.hp>0&&!workers.some(w=>w.state==='build'&&w.site===b)))return false;
      const groups=[this.animals,this.civ.kids],careN=S.careN||0,order=careN&1;
      const stable=this.stableStock.list.filter(k=>k&&k.s===u.s&&this.stableStock.active(k));
      const lists=!stable.length?[groups[order],groups[1-order]]:careN%3===0?[stable,groups[order],groups[1-order]]:[groups[order],groups[1-order],stable];
      let target=null;
      for(const list of lists){
        target=list.filter(k=>safe(k)&&Math.hypot(k.x-u.x,k.y-u.y)<12)
          .sort((a,b)=>Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y)||a.id-b.id)[0];
        if(target)break;
      }
      if(!target){u.careTry=this.time+3;return false;}
      u.care={target,until:this.time+13,clock:0,phase:'walk'};S.careAt=this.time+18;
    }
    const c=u.care,k=c.target;
    if(!safe(k)||this.time>c.until||this.regionAt(u.x,u.y)!==this.mainRegion)return cancel();
    if(Math.hypot(u.x-k.x,u.y-k.y)>.72){c.phase='walk';c.clock=0;u.anchor=false;this.approach(u,{x:k.x,y:k.y,r:0},dt);return true;}
    u.dir=Math.atan2(k.x-u.x,k.y-u.y);u.anchor=true;c.phase='tend';
    k.careUntil=this.time+.16;k.careBy=u.id;
    if(c.clock===0)this.emit(this.stableStock.active(k)?'stableCare':'workerCare',{s:u.s,kind:k.kind,x:u.x,y:u.y,tx:k.x,ty:k.y});
    c.clock+=dt;if(u.cd<=0){u.swing=.28;u.cd=.65;}
    if(c.clock>=1.35){S.careN=(S.careN||0)+1;S.careAt=this.time+18;return cancel();}
    return true;
  }
  // A gatherer with an enemy soldier close by drops the round and walks to whichever of the town's standing buildings is
  // furthest from the raiders (the keep, unless they are at its walls), unloading if that is the keep, and goes back to
  // work a little after the last one is out of sight. Raiders kill hands; they should not be fed them one at a time at
  // the mine or the wood's edge.
  takeCover(u, S, dt) {
    // A raid can be at the rear mines or remote woods, well past the courtyard's old 16-cell limit.
    // Cache actual opposing combatants once per tick; only the worker's own position or imminent worksite
    // triggers shelter, never a global town-wide alarm.
    if (this.foes?.t !== this.time) this.foes = { t: this.time, s: [0, 1].map(s => this.units.filter(e => e.s === 1 - s && e.hp > 0 && !e.gone && e.type !== 'worker' && !e.summon && !this.apart(null,e))) };
    const foes = this.foes.s[u.s], gap = (x, y) => foes.reduce((m, e) => e.hp > 0 && !e.gone ? Math.min(m, Math.hypot(e.x - x, e.y - y)) : m, 1e9);
    const clear = () => { u.refuge = null; u.coverSite = null; u.cover = 0; return false; };
    if (!foes.length && !(u.cover > this.time)) return clear();
    const M = u.state === 'gather' ? this.mineOf(S,u.kind)||(u.kind==='grain'?u.farm:null) : null;
    const cell = u.state === 'pave' ? u.paveCell : u.state === 'job' ? u.planting?.cell : u.tree;
    const site = u.carry ? null : M ? [this.cx(M), this.cy(M)] : cell != null ? [cell % W + 0.5, ((cell / W) | 0) + 0.5] : null;
    const close = gap(u.x,u.y) < WORKER_COVER;
    const atWork = site && Math.hypot(u.x-site[0],u.y-site[1]) < WORKER_COVER*2 && gap(site[0],site[1]) < WORKER_COVER;
    if (close || atWork) {
      u.cover = this.time + 2;
      // Remember the actual threatened locality while the worker walks back to a shelter, even if a mine
      // is far away or the worker has already loaded the cart. Do not continually change a safe destination.
      u.coverSite = atWork ? site : [u.x,u.y];
      if (!u.refuge || u.refuge.hp<=0 || gap(this.cx(u.refuge),this.cy(u.refuge))<WORKER_COVER) {
        let best = null, bs = -Infinity;
        for (const b of this.buildings) if (b.s === u.s && b.done && b.hp > 0 && b.type!=='wall' && this.reachable(u,b)) {
          const v = Math.min(12, gap(this.cx(b), this.cy(b))) + (b === S.keep ? 1 : 0) - this.dist(u, b) * 0.05;
          if (v > bs) { bs = v; best = b; }
        }
        u.refuge = best;
      }
    } else if (u.refuge && ((site && gap(site[0],site[1]) < WORKER_COVER) || (u.coverSite && gap(...u.coverSite) < WORKER_COVER))) u.cover = this.time + 2;
    else if (!(u.cover > this.time)) return clear();
    const R = u.refuge; if (!R || R.hp <= 0) return clear();
    if(R===S.keep&&u.carry&&this.mineOf(S,u.carryKind)){
      const rear=this.rearGate(S);
      if(gap(rear.x,rear.y)>WORKER_COVER){
        if(Math.hypot(u.x-rear.x,u.y-rear.y)>.35){this.approach(u,rear,dt);return true;}
        this.deliverGather(u,S);u.timer=0;return true;
      }
      // The rear entrance is threatened. Shelter without pretending a carried load was delivered.
      if(this.dist(u,R)>.35)this.approach(u,R,dt);u.timer=0;return true;
    }
    if(u.carry&&u.carryKind==='wood'&&R===this.woodDrop(u,S)&&R!==S.keep){
      const p=this.door(R);
      if(gap(p.x,p.y)>WORKER_COVER){
        if(Math.hypot(u.x-p.x,u.y-p.y)>.35){this.approach(u,p,dt);return true;}
        this.deliverGather(u,S,R);u.timer=0;return true;
      }
    }
    if (this.dist(u, R) > 0.35) { this.approach(u, R, dt); return true; }
    // Shelter is not an imaginary timber delivery to a different building.
    if (R === S.keep && u.carry&&(u.carryKind!=='wood'||this.woodDrop(u,S)===S.keep)) this.deliverGather(u,S);
    u.timer = 0; return true;
  }
  rearGate(S){const K=S.keep;return {x:S.s?K.x+K.w+.5:K.x-.5,y:K.y+K.h*.5,r:0};}
  mineOf(S, kind) { return kind === 'gold' ? S.mine : kind === 'gems' ? S.gemMine : kind === 'stone' ? S.stoneMine : null; } // the site a gatherer of this kind works
  work(u, t, dt) {
    u.dir = Math.atan2(this.cx(t) - u.x, this.cy(t) - u.y);
    if (u.cd <= 0) { u.cd = 0.7; u.swing = 0.35; this.emit('chop', { x: this.cx(t), y: this.cy(t), gold: u.kind === 'gold', mine: this.mineOf(this.sides[u.s], u.kind)?.kind || null }); }
    return (u.timer += dt);
  }
  pickTree(u, S) {
    const f = this.fieldTo(S.keep); let best = null, bd = 1e9;
    for (const i of this.wood.keys()) {
      const x = i % W, y = (i / W) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
        if (!this.open(nx, ny)) continue;
        const v = f[idx(nx, ny)] + ((i * 31 + u.id * 17) % 40) + 5 * Math.max(0, (x - this.cx(S.keep)) * S.court.dir); // timber behind the town before timber toward the enemy
        if (v < bd) { bd = v; best = i; }
      }
    }
    return best;
  }

  // ---------- farm animals ----------
  // Every finished farm keeps a small persistent flock or sounder of its faction's own kind: Good farms keep chickens and only chickens,
  // Evil farms keep pigs and only pigs. Each is bound for life to a fixed radius around its home farm (a.bound) and wanders
  // inside it, around buildings, trees and water, pausing to peck or root. They take no part in the war and nothing targets them.
  plotMask() { // every cell a building may ever stand on, for both towns: animals keep off them
    if (this.plots) return this.plots;
    const m = this.plots = new Uint8Array(W * H);
    for (const s of [0, 1]) for (const type in PLOTS) PLOTS[type].forEach((_, i) => { const [x, y] = this.plot(s, type, i), d = BUILDINGS[type]; for (let j = 0; j < d.h; j++) for (let k = 0; k < d.w; k++) m[idx(x + k, y + j)] = 1; });
    return m;
  }
  stepAnimals(dt) {
    const r = this.arand, M = this.plotMask(), clear = (x, y) => this.open(x | 0, y | 0) && !M[idx(x | 0, y | 0)], free = (x, y) => clear(x, y) && this.open((x + 0.3) | 0, y | 0) && this.open((x - 0.3) | 0, y | 0) && this.open(x | 0, (y + 0.3) | 0) && this.open(x | 0, (y - 0.3) | 0);
    for(const b of this.buildings)if(b.type==='farm'&&b.done&&!b.stock){
      b.stock=true;
      const s=b.s,kind=s?'pig':'chicken',hx=this.cx(b),hy=this.cy(b),range=FARM_STOCK[kind];
      // Rebuilding the same farm must not mint another herd: the actual survivors
      // remain to graze in their own pasture.
      if(this.animals.some(a=>a.s===s&&a.hx===hx&&a.hy===hy))continue;
      const pasture=new Set(this.layout.farmPastures[s][b.slot]);
      const legal=[...pasture].filter(c=>{const x=c%W+.5,y=(c/W|0)+.5;return Math.hypot(x-hx,y-hy)<=ANIMAL_BOUND-.2&&free(x,y);});
      const desired=range[0]+(r()<.5?1:0),count=Math.min(desired,Math.floor(legal.length/4));
      // Sample without replacement, with clear physical separation between the
      // actual bodies; no fallback spawns inside the barn or another plot.
      for(let n=0;n<count&&legal.length;n++){
        const i=Math.floor(r()*legal.length),c=legal.splice(i,1)[0],x=c%W+.5,y=(c/W|0)+.5;
        this.animals.push({id:this.animals.length+1,s,kind,hx,hy,bound:ANIMAL_BOUND,pasture,x,y,px:x,py:y,dir:r()*6.283,tx:null,ty:0,wait:r()*3,moving:0,peck:0,...(kind==='pig'?{type:'pig',hp:PIG_RITUAL.hp,max:PIG_RITUAL.hp,r:PIG_RITUAL.radius,cd:0,swing:0,flash:0,socialAt:this.time+15,born:this.time,blood:0}: {})});
      }
    }
    // Small per-pasture groups bound body separation work by a single herd,
    // even after both towns raise every farm.
    const herds=new Map();for(const a of this.animals)if(a.pasture){let h=herds.get(a.pasture);if(!h)herds.set(a.pasture,h=[]);h.push(a);}
    const tending=new Map();for(const u of this.units)if(u.hp>0&&u.care?.target?.pasture)tending.set(u.care.target,u);
    for (const a of this.animals) {
      a.px = a.x; a.py = a.y; a.moving = 0;
      if (!this.open(a.x | 0, a.y | 0)) { // something was built here: step off it, back toward home
        const d = Math.hypot(a.hx - a.x, a.hy - a.y) || 1; let best = null, bd = 1e9;
        for (let y = (a.y | 0) - 2; y <= (a.y | 0) + 2; y++) for (let x = (a.x | 0) - 2; x <= (a.x | 0) + 2; x++) if (clear(x+.5,y+.5)&&(!a.pasture||a.pasture.has(idx(x,y)))) { const q = Math.hypot(x + 0.5 - a.x, y + 0.5 - a.y); if (q < bd) { bd = q; best = [x + 0.5, y + 0.5]; } }
        if (best) { const v = Math.min(bd, dt); a.x += (best[0] - a.x) / bd * v; a.y += (best[1] - a.y) / bd * v; a.dir = Math.atan2(best[0] - a.x, best[1] - a.y); a.moving = 1; }
        a.tx = null; continue;
      }
      if (this.social.actPig(a,dt)) continue;
      if(a.careUntil>this.time){a.peck=0;continue;}
      // Livestock recognize their real approaching carer, walk a little toward
      // her on their own grazing ground, then stop to root or peck for the visit.
      // Neither a new worker task nor a resource is created; duties can recall her.
      const carer=tending.get(a),toward=carer?Math.hypot(carer.x-a.x,carer.y-a.y):Infinity;
      if(toward<5.5){
        let meet=null;
        if(toward>1.05)for(let d=Math.min(toward-.9,1.4);d>.08;d-=.2){
          const x=a.x+(carer.x-a.x)/toward*d,y=a.y+(carer.y-a.y)/toward*d;
          if(Math.hypot(x-a.hx,y-a.hy)<=a.bound&&free(x,y)&&a.pasture.has(idx(x|0,y|0))&&this.clearLine(a,x,y)){meet=[x,y];break;}
        }
        if(meet){[a.tx,a.ty]=meet;a.wait=0;}
        else{a.tx=null;a.wait=Math.max(a.wait,.5);a.peck=1;continue;}
      }
      if (a.wait > 0) { a.wait -= dt; a.peck = a.wait > 0 && a.wait < 1.6 ? 1 : 0; continue; }
      if (a.tx == null) { // somewhere new, between about one and four steps from the farm
        for (let i = 0; i < 4 && a.tx == null; i++) { const ang = r() * 6.283, d = 1.4 + r() * (a.bound - 1.4), x = a.hx + Math.cos(ang) * d, y = a.hy + Math.sin(ang) * d; if (free(x, y) && (!a.pasture||a.pasture.has(idx(x|0,y|0))) && this.clearLine(a, x, y)) { a.tx = x; a.ty = y; } }
        if (a.tx == null) { a.wait = 0.4; continue; }
      }
      const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
      if (d < 0.12) { a.tx = null; a.wait = 1 + r() * (a.kind === 'pig' ? 5 : 3); continue; }
      // Turn gradually and walk the way they face, so paths curve instead of snapping.
      let turn = Math.atan2(dx, dy) - a.dir; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.dir += clamp(turn, -3.2 * dt, 3.2 * dt);
      const v = Math.min(d, (a.kind === 'pig' ? 0.5*(1+PIG_RITUAL.gain*(a.blood||0)) : 0.8) * dt * Math.max(0.25, Math.cos(turn))), nx = a.x + Math.sin(a.dir) * v, ny = a.y + Math.cos(a.dir) * v;
      const out = Math.hypot(nx - a.hx, ny - a.hy);
      if (!clear(nx, ny) || (a.pasture&&!a.pasture.has(idx(nx|0,ny|0))) || (out > a.bound && out > Math.hypot(a.x - a.hx, a.y - a.hy))) { a.tx = null; a.wait = 0.3; continue; } // never onto a plot, never further out than its bound
      const minimum=a.kind==='pig'?.68:.42;
      if(herds.get(a.pasture)?.some(o=>o!==a&&Math.abs(o.x-nx)<minimum&&Math.abs(o.y-ny)<minimum&&Math.hypot(o.x-nx,o.y-ny)<minimum&&Math.hypot(o.x-nx,o.y-ny)+.001<Math.hypot(o.x-a.x,o.y-a.y))){a.tx=null;a.wait=.3;continue;}
      a.x = nx; a.y = ny; a.moving = 1;
    }
  }

  // ---------- wear ----------
  // Every soldier and worker wears the ground by exactly the distance they actually moved this tick. Nothing else
  // makes a path. Twice a second the whole map grows back a little; every four seconds the paths used for route-finding
  // are re-read from it, and a cell that has stayed a road long enough is cobbled: a cobbled cell is a road for good.
  stepWear(dt) {
    const w = this.wear, K = WEAR.res, WW = W * K;
    for (const u of this.units) if (u.s < 2 && u.hp > 0 && u.moving > 0) { // walking, not being jostled where they stand
      const d = Math.hypot(u.x - u.px, u.y - u.py); if (d < 1e-3 || d > 0.6) continue;
      const i = ((u.y * K) | 0) * WW + ((u.x * K) | 0); w[i] += d * WEAR.gain * (u.type === 'heavy' ? 1.6 : 1) * (1 - w[i]);
    }
    if ((this.wearT += dt) < 0.5) return;
    this.wearT -= 0.5; this.wearRev++;
    for (let i = 0; i < w.length; i++) if (w[i] > 0) w[i] = Math.max(0, w[i] - (w[i] * WEAR.fade + WEAR.bare) * 0.5);
    if (this.wearRev % 8) return;
    let moved = false; const T = this.tread, P = this.paved, A = this.paveAge, dtT = 4; // seconds between re-reads
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = idx(x, y); if (P[c]) continue;
      let m = 0; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) m = Math.max(m, w[(y * K + j) * WW + x * K + i]);
      const lvl = m > WEAR.tread[1] ? 2 : m > WEAR.tread[0] ? 1 : 0; if (lvl !== T[c]) { T[c] = lvl; moved = true; }
      A[c] = lvl === 2 ? A[c] + dtT : Math.max(0, A[c] - dtT);
      if (A[c] >= WEAR.pave && this.map.cells[c] === OPEN) { P[c] = 1; T[c] = 2; this.pavedN = (this.pavedN || 0) + 1; }
    }
    if (moved) this.wfields.clear();
  }
  wearAt(x, y) { return inside(x | 0, y | 0) ? this.wear[((y * WEAR.res) | 0) * W * WEAR.res + ((x * WEAR.res) | 0)] : 0; }

  separate() {
    const U = this.units, n = U.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = U[i], b = U[j]; let dx = b.x - a.x, dy = b.y - a.y; const m = a.r + b.r;
      if (dx > m || dx < -m || dy > m || dy < -m) continue;
      if (a.s === b.s && (a.type === 'worker') !== (b.type === 'worker')) continue; // workers slip through
      if (a.s === b.s && ((a.squeeze > this.time && !a.anchor && a.moving > 0) || (b.squeeze > this.time && !b.anchor && b.moving > 0))) continue; // only actively moving squeezers pass friendly ranks; anchored fighters separate
      if (a.s === b.s && a.drill && b.drill && (a.drill === 'fall-in' || b.drill === 'fall-in')) continue; // so does a soldier finding their place in the ranks
      if (a.s === b.s && ((a.watch && HEROES[b.type]) || (b.watch && HEROES[a.type]))) continue; // a hero files through the stands on the way to the isle
      let d = Math.hypot(dx, dy); if (d >= m) continue;
      if (d < 0.01) { dx = 0.01 * ((a.id % 3) - 1 || 1); dy = 0.01; d = 0.014; }
      const p = (m - d) * (a.type === 'worker' && b.type === 'worker' ? 0.08 : 0.4);
      const ka = a.anchor && !b.anchor ? 0.25 : b.anchor && !a.anchor ? 1.75 : 1, kb = 2 - ka;
      const pa = [-dx / d * p * ka, -dy / d * p * ka], pb = [dx / d * p * kb, dy / d * p * kb];
      if (a.s === b.s) { if (b.anchor && !a.anchor) this.slip(a, pa); else if (a.anchor && !b.anchor) this.slip(b, pb); }
      this.shift(a, pa[0], pa[1]); this.shift(b, pb[0], pb[1]);
    }
  }

  // A soldier on the move is never shoved backwards by a comrade who is standing and fighting: the push is turned
  // sideways, so they file around the firing line instead of stopping behind it.
  slip(u, p) {
    if (!u.moving) return;
    const hx = Math.sin(u.dir), hy = Math.cos(u.dir), back = p[0] * hx + p[1] * hy;
    if (back >= 0) return;
    p[0] -= back * hx * 0.6; p[1] -= back * hy * 0.6; // still some resistance, so nobody walks through anybody
    const lat = p[0] * -hy + p[1] * hx, side = Math.abs(lat) < 1e-4 ? (u.id & 1 ? -1 : 1) : Math.sign(lat); // dead ahead: pick a side by id
    p[0] += -hy * side * -back * 0.8; p[1] += hx * side * -back * 0.8;
  }

  reap() {
    let dead = this.units.filter(u => u.hp <= 0);
    for (let guard = 0; dead.length && guard < 4; guard++) { // corpse explosions may chain
      for (const u of dead) {
        u.gone = true; this.social.died(u); this.pets.died(u);
        if(u.duelRation){this.emit('duelRationLost',{s:u.s,unit:u.id,amount:u.duelRation});u.duelRation=0;}
        if (u.summon === 'mage') { this.emit('mageExpire', { s: u.s, kind: u.type, id: u.id, x: u.x, y: u.y, reason: u.mageEnd || 'killed' }); continue; } // a wizard's transient summon: no death, loss, kill, experience or rising
        if (u.summon) { this.emit('death', { s: u.s, unit: u.type, kind: u.summon, x: u.x, y: u.y }); continue; } // conjured: no loss, kill, experience or rising
        if ((u.s === GOOD || u.s === EVIL) && this.duel.seat[u.s] === u) this.duelDeath(u); // before the seat is freed: was it the 1v1's kill?
        if(u.carryKind==='grain'&&u.carry){this.sides[u.s].econ.harvestLost+=u.carry;u.carry=0;}
        if (u.cargo) this.dropCargo(u); // a staffed worker cut down on the way: what they carried is lost, and counted
        if (u.loaf) { u.loaf = 0; this.sides[u.s].econ.lost++; } // a ration that fell with its soldier
        if (u.meat > 0 && this.wild) { this.wild.ledger[u.s].lost += u.meat; u.meat = 0; } // a hunter cut down on the way home: the meat is lost, and counted
        if(u.s===2){
          if(u.by===0||u.by===1){this.sides[u.by].gold+=u.type==='troll'?35:18;this.sides[u.by].gems+=u.type==='troll'?1:.35;}
        }else{
          const S=this.sides[u.s];S.lost++;if(!u.feud)S.losses[u.type]=(S.losses[u.type]||0)+1; // a death in a duel summons no hero
          if(u.by===0||u.by===1)this.sides[u.by].kills++;
        }
        if (u.hits && (u.by === 0 || u.by === 1)) for (const [id, at] of u.hits) { // each death pays its experience exactly once
          const h = this.units.find(a => a.id === id && a.hp > 0 && a.s !== u.s); if (!h) continue;
          if (id === u.last) { h.kills++; this.gainXp(h, XP[u.type] || 0); }
          else if (this.time - at <= HERO_LEVELS.window) { h.assists++; this.gainXp(h, (XP[u.type] || 0) * HERO_LEVELS.assist); }
        }
        this.emit('death', { s: u.s, unit: u.type, x: u.x, y: u.y });
        if (u.doom > this.time) this.rise(u); // Raise Dead: a cursed soldier's one real death raises one skeleton
      }
      this.units = this.units.filter(u => !u.gone);
      dead = this.units.filter(u => u.hp <= 0);
    }
    for(const c of this.camps) if(!c.cleared&&!this.units.some(u=>u.s===2&&u.camp===c&&u.hp>0)){c.cleared=true;this.emit('campClear',{x:c.x,y:c.y});for(const h of this.units)if(HEROES[h.type]&&h.hp>0&&Math.hypot(h.x-c.x,h.y-c.y)<9)h.hungry=true;}
    const accessGone=new Set();
    for (const b of this.buildings) if (b.hp <= 0) {
      b.gone = true;if(!b.done&&b.accessDoor!=null)accessGone.add(b.s);
      if(b.type==='farm'&&b.harvest){this.sides[b.s].econ.harvestLost+=b.harvest;b.harvest=0;}
      if (b.next) { const S = this.sides[b.s]; for (const k in b.nextCost) S[k] += b.nextCost[k]; S.recruited--; S.heroRecruitments[b.next]--; b.next = null; } // a queued hero never started: the order is refunded
      if (b.type === 'market' && this.sides[b.s].trade && this.sides[b.s].trade.stage === 'wait') this.refundTrade(this.sides[b.s]); // the stall fell with the goods unsold
      for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) if(this.block[idx(b.x+i,b.y+j)]===b.id)this.block[idx(b.x + i, b.y + j)] = 0;
      if(b.type==='wall'){const S=this.sides[b.s];(S.wallLost??=new Map()).set(idx(b.x,b.y),this.time+WALL.rebuild);this.linkWalls(b.s);this.changed();this.emit('wallDown',{s:b.s,x:this.cx(b),y:this.cy(b),w:1});continue;}
      const K = this.sides[1 - b.s]; K.razed++;
      this.changed(); this.emit('razed', { s: b.s, building: b.type, x: this.cx(b), y: this.cy(b), w: b.w });
      if (b.type === 'keep' && this.winner < 0) { this.winner = 1 - b.s; this.emit('win', { s: this.winner, x: this.cx(b), y: this.cy(b) }); }
    }
    this.buildings = this.buildings.filter(b => !b.gone);
    for(const s of accessGone)this.refreshStreetQueue(this.sides[s]);
  }
}
export { SOLDIERS, TECH_IDS };
