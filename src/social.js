// Off-duty social life. Good folk talk and become friends; Evil folk now and then pick a fight with one of their own.
// Everything here rolls its own dice (never the simulation's), touches only the two units named in a pair, and moves
// them with the simulation's ordinary walking. The sim calls in through five small hooks: step, act, died and the
// power / labour / armour multipliers.
//
// Cause and effect:
//   talk   two off-duty Good units of the same calling walk up to each other, face each other and talk. If neither has
//          a friend yet, finishing the talk makes them friends for life (one friend each, never more).
//   friend while the friend lives: a small bonus to the unit's own trade (damage and healing, or loads carried).
//   grief  the friend dies: the bonus is gone, the survivor mourns on the spot when off duty and works or fights worse
//          until the grief runs out. Then they are free to make a new friend.
//   duel   two off-duty Evil adults (any class: thralls, soldiers, drummers, and heroes with nothing to hunt) walk up
//          and brawl. Never to the death: each blow is applied directly to the opponent alone (no missile, fire, drain or
//          splash, so no delayed or collateral harm), clamped so nobody drops below floor of their health, and the
//          brawl ends when one yields. An honest completed brawl bloods BOTH for the rest of their own life, half a level
//          each. Per level fighters deal 30% more and take 13% less, thralls carry 30% more. Guarded against farming:
//          it counts only up to yieldCap (one level), only against a peer (not a much smaller unit) and never twice
//          against the same partner. A brawl broken off (a raid, an alarm, the muster) or timed out pays nobody. It
//          pays nothing else, counts for no kill, no hero experience or recruitment, and dies with the unit.
//   spar   an off-duty Evil soldier may be dared by one of the town's little skeletons (civilians.js referees the bout).
//          Play only: nobody is hurt, the grown-up earns nothing, and rests a long while before another.
import { HEROES, UNITS, GOOD, EVIL } from './data.js';
import { rng } from './map.js';

export const SOCIAL = {
  near: 6, meetTime: 9, talkTime: 4, sayEvery: 0.9, talkEvery: [7, 15], again: [40, 70], maxTalks: 2,
  friend: 1.08, grief: 0.85, griefTime: 22, mournTime: 2.5,
  duelFirst: 80, duelEvery: [100, 160], duelRetry: [6, 12], duelTime: 26, yieldAt: 0.35, duelHp: 0.8,
  minWorkers: 8, minSoldiers: 5, maxBlood: 2, bloodDmg: 0.30, bloodArmour: 0.13, bloodWork: 0.30,
  yieldGain: 0.5, yieldCap: 1, yieldPeer: 0.75, // a brawl: half a level each, never past one level, only against a partner at least 3/4 one's own size
  floor: 0.3, reach: 1.2, // a brawl blow never takes anyone below 30% health; even archers and casters close to arm's length
};
export const PIG_RITUAL = { hp: 48, radius: .22, recovery: .8, cooldown: 1.3, gain: .25 };
export const BRAWLERS = ['worker', 'melee', 'pike', 'heavy']; // the grown-ups a little skeleton may dare (civilians.js)
export const FIGHTERS = ['worker', 'melee', 'pike', 'ranged', 'caster', 'wizard', 'heavy', 'bard', 'champion', 'ranger', 'archmage']; // every Evil adult who may brawl off duty
const K = SOCIAL, ARMOURED = ['melee', 'pike', 'heavy'];
const isPig = u => u.kind === 'pig' && u.s === EVIL && u.type === 'pig';
const rival = u => isPig(u) ? 'pig:' + u.id : u.id; // separate persistent livestock ids from soldier ids
const peers = (a,b) => isPig(a) !== isPig(b) || (!isPig(a) && !isPig(b) && Math.min(a.max,b.max)>=K.yieldPeer*Math.max(a.max,b.max));
const fought = (a,b) => a.brawled?.has(rival(b)) || b.brawled?.has(rival(a));
const key = (a, b) => a < b ? a + ':' + b : b + ':' + a;

export class Social {
  constructor(sim, seed) {
    this.sim = sim; this.rand = rng(seed * 53 + 4409);
    this.pairs = [];        // conversations and duels in progress: at most maxTalks per Good side, one duel for Evil
    this.bonds = new Map(); // 'idA:idB' -> [unitA, unitB], living friends only
    this.next = [20 + this.rand() * 10, K.duelFirst + this.rand() * 40];
    this.quiet = false;     // true: nobody new is paired up (tests of other systems; existing pairs and bonds carry on)
    this.sweep = 0; this.stats = { talks: 0, bonds: 0, duels: 0, yields: 0, honours: 0 };
  }
  span([a, b]) { return a + this.rand() * (b - a); }

  // ---------- what a relationship is worth ----------
  mood(u) { return (u.friend ? K.friend : u.grief > this.sim.time ? K.grief : 1) * (u.pet ? this.sim.pets.perk(u) : 1); } // pets.js: a bonded pet's small lift rides along
  power(u) { return this.mood(u) * (u.blood && u.type !== 'worker' ? 1 + K.bloodDmg * u.blood : 1); }   // damage and healing
  labour(u) { return this.mood(u) * (u.blood ? 1 + K.bloodWork * u.blood : 1); }                         // a worker's load
  feuding(u) { return !!u.social && u.social.kind === 'duel'; } // clerics let a duel run its course
  armour(t) { return t.blood && ARMOURED.includes(t.type) ? 1 - K.bloodArmour * t.blood : 1; }           // damage taken

  // ---------- who may be interrupted ----------
  // Off duty and unhurried: a soldier waiting in the ranks with no enemy in mind, a worker gathering. Never anyone
  // marching, fighting, building, repairing, eating, lost, or sent on a town errand (u.errand, reserved for those).
  free(u) {
    if (isPig(u)) return u.hp > 0 && this.sim.animals.includes(u) && this.sim.open(u.x|0,u.y|0);
    if (u.hp <= 0 || u.s > 1 || u.lost || u.errand || u.summon) return false;
    // Heroes and musicians are off duty only while the sim finds them nothing to do (no camp, isle, rival, meal or
    // tune): sim marks u.easy each tick it hands them to act(); a stale mark means duty called them away.
    if ((HEROES[u.type] || u.type === 'bard') && !(u.s===EVIL && u.easy >= this.sim.time - 0.2 && !u.hunt && !u.rest && !u.meal && !u.sing && this.sim.duel?.seat?.[u.s] !== u)) return false;
    return u.type === 'worker' ? u.state === 'gather' : u.state === 'guard' && !u.target;
  }
  // Free, not already engaged, rested since the last time, and at a natural pause: soldiers only while the ranks are
  // standing easy (never during arms practice, the march or the muster), workers only with empty hands.
  idle(u) {
    const g = this.sim, t = g.time;
    if (!this.free(u) || u.social || t < (u.socialAt ?? u.born + 15) || u.grief > t) return false;
    if (isPig(u)) return u.hp >= u.max*K.duelHp && (u.blood||0)<K.yieldCap;
    return u.type === 'worker' ? !u.carry : (HEROES[u.type] || u.drill === 'dress') && g.waveAt - t > 14;
  }
  // The town is under attack, or was moments ago.
  emergency(s) {
    const g = this.sim, k = g.sides[s].keep, x = g.cx(k), y = g.cy(k);
    return g.winner >= 0 || g.buildings.some(b => b.s === s && g.time - b.alarm < 15) || g.units.some(e => e.s === 1 - s && e.hp > 0 && Math.hypot(e.x - x, e.y - y) < 16);
  }
  holds(p) {
    if (!this.free(p.a) || !this.free(p.b)) return false;
    return p.a.type === 'worker' || this.sim.waveAt - this.sim.time > 5; // the muster calls soldiers back
  }

  // ---------- once a tick ----------
  step(dt) {
    const g = this.sim, t = g.time;
    for (const p of this.pairs) {
      if (p.over) continue;
      if (!this.holds(p) || this.emergency(p.s)) { this.end(p, 'broken'); continue; } // a broken-off brawl pays nobody
      if (p.phase === 'talk' && t >= p.sayAt) { // they take turns
        p.sayAt = t + K.sayEvery; p.speaker = p.speaker === p.a ? p.b : p.a; p.speaker.swing = 0.35;
        g.emit('chat', { s: p.s, x: p.speaker.x, y: p.speaker.y, fond: p.a.friend === p.b.id });
      }
      if (t < p.until) continue;
      if (p.phase === 'talk') this.befriend(p);
      this.end(p, p.phase === 'talk' ? 'done' : p.phase === 'fight' ? 'draw' : 'timeout');
    }
    this.pairs = this.pairs.filter(p => !p.over);
    if ((this.sweep -= dt) <= 0) { this.sweep = 0.5; for (const u of g.units) if (u.grief && u.grief <= t) { u.grief = 0; g.emit('solace', { s: u.s, x: u.x, y: u.y }); } }
    for (const s of [GOOD, EVIL]) if (t >= this.next[s]) this.plan(s);
  }
  plan(s) {
    const g = this.sim, t = g.time, duel = s === EVIL;
    this.next[s] = t + this.span(duel ? K.duelRetry : K.talkEvery);
    if (this.quiet || this.emergency(s) || this.pairs.filter(p => p.s === s).length >= (duel ? 1 : K.maxTalks)) return;
    const pool = g.units.filter(u => u.s === s && this.idle(u) && (!duel || (FIGHTERS.includes(u.type) && (u.blood || 0) < K.yieldCap && u.hp >= u.max * K.duelHp)));
    if (!pool.length || (!duel && pool.length < 2)) return;
    const a = pool[(this.rand() * pool.length) | 0], worker = a.type === 'worker';
    if (duel) { // never thin a town that is already short of hands or of soldiers
      const n = g.units.filter(u => u.s === s && u.hp > 0 && !HEROES[u.type] && (u.type === 'worker') === worker).length;
      if (n < (worker ? K.minWorkers : K.minSoldiers)) return;
    }
    const c = g.regionAt(a.x, a.y); let b = null, bd = K.near;
    for (const o of pool) if (o !== a && (o.type === 'worker') === worker && g.regionAt(o.x, o.y) === c && (!duel || (peers(a,o) && !fought(a,o)))) {
      const d = Math.hypot(o.x - a.x, o.y - a.y) - (o.id === a.friend ? 3 : 0); // an old friend is worth a longer walk
      if (d < bd) { bd = d; b = o; }
    }
    // Pigs stay where they root; the adult comes to them. Only readily accessible, eligible nearby pigs are
    // challenged and the normal single-bout limit, army reserves, rest and emergency rules still apply.
    if(duel){
      const pig=g.animals.filter(o=>isPig(o)&&this.idle(o)&&!fought(a,o)&&g.regionAt(o.x,o.y)===c&&Math.hypot(o.x-a.x,o.y-a.y)<K.near)
        .sort((a,b)=>a.id-b.id)[0];
      if(pig&&(!b||this.rand()<.35))b=pig;
    }
    if (b) {
      const pair=this.start(duel ? 'duel' : 'talk',a,b);
      // The ritual is held in the nearest walkable tribal pit where possible.
      // Livestock stay within their actual farm; nearby pigs are challenged where they root.
      if(pair&&duel&&!isPig(b)&&g.layout.evilGraph){
        const pit=g.layout.evilGraph.pits.filter(p=>g.open(p.x|0,p.y|0)&&g.regionAt(p.x,p.y)===c)
          .sort((p,q)=>Math.hypot(a.x-p.x,a.y-p.y)+Math.hypot(b.x-p.x,b.y-p.y)-Math.hypot(a.x-q.x,a.y-q.y)-Math.hypot(b.x-q.x,b.y-q.y))[0];
        if(pit&&Math.max(Math.hypot(a.x-pit.x,a.y-pit.y),Math.hypot(b.x-pit.x,b.y-pit.y))<9){
          pair.pit=pit;pair.until=t+16;
        }
      }
    }
  }
  start(kind, a, b) {
    if(a.s!==b.s||a.kind==='chicken'||b.kind==='chicken')return null;
    if((isPig(a)||isPig(b))&&(kind!=='duel'||a.s!==EVIL||b.s!==EVIL||!peers(a,b)))return null;
    const t = this.sim.time, p = { kind, s: a.s, a, b, phase: 'meet', at: t, until: t + K.meetTime, speaker: null, sayAt: 0, over: false, why: null };
    a.social = b.social = p; this.pairs.push(p);
    if (kind === 'duel') { this.stats.duels++; this.next[a.s] = t + this.span(K.duelEvery); this.sim.emit('challenge', { s: a.s, x: a.x, y: a.y, tx: b.x, ty: b.y }); }
    return p;
  }
  end(p, why) {
    if (p.over) return;
    p.over = true; p.why = why;
    for (const u of [p.a, p.b]) { if (u.social === p) u.social = null; u.socialAt = this.sim.time + this.span(K.again); }
    this.sim.emit('parted', { kind: p.kind, why, s: p.s, x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 });
  }
  befriend(p) {
    const { a, b } = p; this.stats.talks++;
    if (a.friend || b.friend || a.s !== GOOD || b.s !== GOOD) return; // one friend each, for life
    a.friend = b.id; b.friend = a.id; this.bonds.set(key(a.id, b.id), [a, b]); this.stats.bonds++;
    this.sim.emit('friends', { s: a.s, x: a.x, y: a.y, tx: b.x, ty: b.y });
  }

  // ---------- a unit's own turn ----------
  // Called for a soldier with nothing to fight and for a gathering worker. True: the unit is busy with its partner
  // (or its grief) this tick, so drill and gathering wait.
  act(u, dt) {
    const g = this.sim, p = u.social;
    if (!p || p.over) {
      if (p) u.social = null;
      if (u.mourn > g.time) return true; // stands where they are, head bowed
      return false;
    }
    const o = p.a === u ? p.b : p.a, face = () => { u.dir = Math.atan2(o.x - u.x, o.y - u.y); };
    if (p.kind === 'spar') { face(); return true; } // a little skeleton's dare: stand and play along (civilians.js referees)
    if (p.kind === 'talk') {
      if (p.phase === 'meet') {
        if (Math.hypot(o.x - u.x, o.y - u.y) > 0.95) { g.approach(u, o, dt); return true; }
        p.phase = 'talk'; p.until = g.time + K.talkTime; p.sayAt = g.time; p.speaker = o;
      }
      face(); return true;
    }
    if(p.pit&&p.phase==='meet'){
      // Both step onto opposing points on the earthen floor before either delivers a blow.
      const spot={x:p.pit.x+(u===p.a?-.45:.45),y:p.pit.y,r:0};
      if(Math.hypot(u.x-spot.x,u.y-spot.y)>.3){g.approach(u,spot,dt);return true;}
      if(Math.hypot(o.x-p.pit.x,o.y-p.pit.y)>1.1){face();return true;}
    }
    if (g.dist(u, o) > Math.min(g.range(u), isPig(o) ? .45 : K.reach)) { g.approach(u, o, dt); return true; }
    if (p.phase === 'meet') { p.phase = 'fight'; p.until = g.time + K.duelTime; }
    face();
    if (u.cd <= 0) this.strike(p, u, o);
    return true;
  }
  // The animal never becomes a soldier or leaves its farm. It pauses its wandering, faces the challenger and
  // delivers a headbutt only once they have met. Recovery and model animation are updated by stepAnimals.
  actPig(u,dt) {
    if(u.kind!=='pig'||u.type!=='pig')return false;
    const p=u.social,g=this.sim;
    u.cd=Math.max(0,(u.cd||0)-dt);u.swing=Math.max(0,(u.swing||0)-dt);u.flash=Math.max(0,(u.flash||0)-dt);
    if(!p||p.over){u.hp=Math.min(u.max,u.hp+dt*PIG_RITUAL.recovery);return false;}
    if(!this.holds(p)||this.emergency(p.s)){this.end(p,'broken');return false;}
    const o=p.a===u?p.b:p.a;
    u.dir=Math.atan2(o.x-u.x,o.y-u.y);u.tx=null;u.peck=0;
    if(p.phase==='fight'&&g.dist(o,u)<=.6&&u.cd<=0)this.strike(p,u,o);
    return true;
  }
  // One brawl blow, on the chosen opponent and nobody else, applied directly (never through sim.hurt or a missile: no
  // splash, burn, drain, hero credit or kill) and clamped to the floor, so nobody ever dies of it, then or later.
  strike(p, u, o) {
    if(p.over||u.hp<=0||o.hp<=0||this.emergency(p.s)){this.end(p,'broken');return;}
    const g = this.sim, base = (isPig(u) ? 5*(1+K.bloodDmg*(u.blood||0)) : Math.max(g.dmg(u), UNITS.worker.dmg)) * (u.type === 'pike' && o.type === 'heavy' ? 2 : 1); // a drummer still has fists
    u.cd = isPig(u) ? PIG_RITUAL.cooldown : g.cooldown(u); u.swing = 0.35; u.dir = Math.atan2(o.x - u.x, o.y - u.y);
    const d = Math.max(0, Math.min(Math.max(o.max*.085,Math.min(o.max*.18,base*this.armour(o))), o.hp - o.max * K.floor));
    o.hp -= d; o.flash = 0.12; o.calm = g.time;
    g.emit('hit', { x: (u.x + o.x) / 2, y: (u.y + o.y) / 2, heavy: u.type === 'heavy', duel: true });
    if (o.hp < o.max * K.yieldAt) {
      this.stats.yields++; g.emit('yield', { s: o.s, x: o.x, y: o.y });
      this.end(p, 'yield');
      if(peers(u,o)&&!fought(u,o))for (const [x, y] of [[u, o], [o, u]]) this.honour(x, y); // only now, the brawl honestly completed: both are blooded
    }
  }
  honour(u, o) {
    const b = u.blood || 0, seen = u.brawled ||= new Set();
    if (u.hp <= 0 || b >= K.yieldCap || !peers(u,o) || seen.has(rival(o))) return; // capped, peers only, once per partner
    seen.add(rival(o)); u.blood = Math.min(K.yieldCap, b + K.yieldGain); this.stats.honours++;
    this.sim.emit('blooded', { s: u.s, unit: u.type, x: u.x, y: u.y, blood: u.blood, yield: true });
  }

  // ---------- death ----------
  // Called once for every unit the simulation buries. Ends its pair, forgets its friendship, and leaves the friend grieving.
  died(u) {
    if (u.social) { if (u.social.kind === 'spar') this.sim.civ.part(u.social, 'death'); else this.end(u.social, 'death'); }
    if (!u.friend) return;
    const k = key(u.id, u.friend), bond = this.bonds.get(k), o = bond && (bond[0] === u ? bond[1] : bond[0]);
    this.bonds.delete(k); u.friend = 0;
    if (!o) return;
    o.friend = 0;
    if (o.hp <= 0) return;
    const t = this.sim.time; o.grief = t + K.griefTime; o.mourn = t + K.mournTime;
    this.sim.emit('grief', { s: o.s, x: o.x, y: o.y });
  }
}
