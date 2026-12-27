// Shared rules and technology graph. Resource prices are separate from building
// construction and individual training costs. Both factions use the same rules.
export const GOOD = 0, EVIL = 1;
export const RULES = { tick: 1 / 20, waveFirst: 50, waveEvery: 45, startGold: 300, startWood: 180, startFood: 28, startGems: 4, startStone: 24, escalateAt: 540, escalateRate: 0.006, armyCap: 14 }; // armyCap: ordinary soldiers a town may have alive or in training, counted in bodies (heroes and workers are not counted)
// Repair consumes materials in proportion to restored hit points. Masonry
// increases labor efficiency, never repairs buildings on its own.
export const REPAIR = { hpPerSecond: 13, goldPerHp: .06, woodPerHp: .045, startGold: 5, startWood: 4, maxCrew: 2 };
// Recruitment gets dearer as a town's own lifetime recruitment grows: every `every` soldiers or heroes it has ever
// started training add `stepPct` percent to the price of the next, up to `maxPct` percent of the base price. Workers
// always cost the base price. Whole-number percentages keep every price exact and repeatable.
export const RECRUIT = { every: 6, stepPct: 10, maxPct: 250 };
export const recruitPct = recruited => Math.min(RECRUIT.maxPct, 100 + RECRUIT.stepPct * Math.floor(Math.max(0, recruited || 0) / RECRUIT.every));
// The workforce: the keep trains up to `target`; a town below `min` holds back a worker's price and bed before any
// soldier. A share of the workers at work walks out with every wave, never taking the town below `min`. `target` is a
// hard cap on every living worker, at work or marching, plus the one in training at the keep.
export const WORKFORCE = { target: 10, min: 6, waveShare: 0.2, waveMax: 2, perSoldiers: 3 };
// A diverse army: no ordinary class may have more than ARMY_CAPS[type] bodies alive or in training, so no one class can
// fill the RULES.armyCap bodies even when it is the only one a town can train. The caps add up to more than armyCap, so a
// town that can train everything still chooses; while a class the town can train right now has nobody at all, the last
// free places are held for it (one each). A class the town cannot train (no finished building, or one roleAllowed()
// forbids) holds nothing back. Heroes (one of each kind) and workers (WORKFORCE.target) are counted separately.
export const ARMY_CAPS = { melee: 4, pike: 3, ranged: 3, caster: 2, wizard: 2, heavy: 2, bard: 2 }; // bard: the side's musician (Bard / Drummer)
// stone: quarried by workers and spent only on laying civic street tiles (one per tile, on completion).
export const RESOURCES = ['gold','wood','grain','gems','stone'];
export const LABELS = { gold: 'Gold', wood: 'Wood', grain: 'Food', gems: 'Gems', stone: 'Stone' };
export const canPay = (s,c) => RESOURCES.every(k => s[k] >= (c[k] || 0));
export const pay = (s,c) => { if (!canPay(s,c)) return false; for (const k of RESOURCES) s[k] -= c[k] || 0; return true; };
export const UNITS = {
  worker: {hp:32,dmg:3,cd:1,range:.35,speed:2.1,sight:3,gold:35,wood:0,time:6,food:1,grain:3,r:.28,building:'keep'},
  melee: {hp:74,dmg:9,cd:1,range:.45,speed:1.9,sight:6,gold:42,wood:0,time:6,food:1,grain:5,r:.32,siege:.7,building:'barracks'},
  pike: {hp:78,dmg:8,cd:1.1,range:1.1,speed:1.7,sight:6,gold:36,wood:10,time:7,food:1,grain:5,r:.32,siege:.55,building:'pikehall'},
  ranged: {hp:42,dmg:8,cd:1.3,range:4.6,speed:1.9,sight:7,gold:38,wood:12,time:7,food:1,grain:4,r:.30,siege:.4,building:'range'},
  caster: {hp:44,dmg:4,cd:1.6,range:4.4,speed:1.8,sight:7,gold:42,wood:6,time:8,food:1,grain:4,r:.30,siege:.3,building:'temple'},
  wizard: {hp:40,dmg:12,cd:2.2,range:4.9,speed:1.65,sight:7,gold:50,wood:13,time:11,food:1,grain:5,gems:.5,r:.30,siege:.6,building:'academy'},
  heavy: {hp:165,dmg:20,cd:1.1,range:.55,speed:2.7,sight:6,gold:90,wood:15,time:11,food:2,grain:10,r:.42,siege:1,building:'stable'},
  champion: {hp:260,dmg:24,cd:1.3,range:.8,speed:1.8,sight:8,gold:115,wood:27,time:18,food:3,grain:15,gems:3,r:.46,siege:1.3,building:'barracks'},
  ranger: {hp:115,dmg:15,cd:1.4,range:6,speed:2,sight:9,gold:105,wood:35,time:18,food:2,grain:12,gems:3,r:.34,siege:.65,building:'range'},
  // Support: no weapon at all. Good's bard heals, Evil's drummer quickens marchers (MUSIC); neither can harm anyone.
  bard: {hp:48,dmg:0,cd:1,range:3,speed:1.8,sight:6,gold:60,wood:18,time:14,food:1,grain:8,gems:.5,r:.30,siege:0,building:'musichall'},
  archmage: {hp:140,dmg:18,cd:2.5,range:6,speed:1.7,sight:8,gold:120,wood:35,time:21,food:3,grain:15,gems:4,r:.36,siege:.8,building:'academy'},
  bandit: {hp:60,dmg:7,cd:1.15,range:.5,speed:1.8,sight:5,r:.30},
  troll: {hp:155,dmg:15,cd:1.7,range:.7,speed:1.35,sight:5,r:.46},
  // Conjured by god powers (GOD_POWERS): never trained (no building), no food, no price. They remain until killed;
  // their deaths count as no loss, kill or experience.
  elfArcher: {hp:48,dmg:9,cd:1.2,range:5,speed:2.1,sight:7.5,food:0,r:.29,siege:.35},
  goblinArcher: {hp:44,dmg:9,cd:1.1,range:4.6,speed:2.2,sight:7,food:0,r:.27,siege:.35},
  skeleton: {hp:52,dmg:8,cd:1.1,range:.45,speed:1.7,sight:6,food:0,r:.30,siege:.4},
  // Called by an ordinary wizard (mageCast): transient, never trained (no building), no food, no price; they vanish after
  // three hits or in time, and their end counts as no death, loss, kill or experience.
  firebird: {hp:24,dmg:7,cd:1.25,range:.55,speed:2.6,sight:7,food:0,r:.23,siege:0},
  slime: {hp:24,dmg:7,cd:1.25,range:.55,speed:2.6,sight:7,food:0,r:.23,siege:0},
};
export const HEROES = {
  champion:{class:'melee',losses:5,names:['Vanguard','Dreadlord'],ability:'Cleave, healing aura and a signature shockwave'},
  ranger:{class:'ranged',losses:4,names:['Pathfinder','Nightstalker'],ability:'Volley at up to three enemies and a signature piercing lance'},
  archmage:{class:'wizard',losses:2,names:['Archmage','Doomcaller'],ability:'Large fireballs and a signature strike from the sky'},
};
// Faction magic. Both sides deal and heal the same amounts; what differs is the rider. Good's radiance protects: a ward
// makes an allied soldier take `ward.cut` less damage for `ward.secs`. Evil's shadow takes: a necromancer's bolt drains
// life (the damage it really dealt, times `drain.share`, mends the necromancer or a wounded ally within `drain.range`),
// and a curse makes an enemy deal `curse.cut` less damage for `curse.secs`. Wards and curses refresh, never stack, and
// never touch neutral creeps. Each hero has one signature ability on its own cooldown (`sig`): the same damage for both
// sides, Good's riding a ward for allies within `sig.wardR`, Evil's a curse on those struck. `sig.first` is the wait after
// recruitment. Riders on hero-origin creep hits do nothing to the creep.
export const SPELLS = {
  ward: { cut: 0.15, secs: 3 },
  curse: { cut: 0.15, secs: 3 },
  drain: { share: 1, range: 4 },
  sig: { first: 12, wardR: 3.2,
    champion: { every: 14, reach: 2.2, r: 2, k: 1 },     // shockwave around the hero: hero damage x k to foes within r
    ranger: { every: 12, reach: 6, len: 6.5, width: 0.55, most: 4, k: 1 }, // a lance through the target: up to `most` foes on the line
    archmage: { every: 18, reach: 7, r: 1.8, dmg: 32 },   // a strike from the sky; leaves burning ground
  },
};
// God powers: each side's three, unlocked for good once the side has won one sanctioned 1v1 on the duel isle
// (duelWins >= 1). The player selects one and taps the battlefield (Sim.castPower); the AI uses the same call and rules.
// Each has its own cooldown in sim seconds, started only by a successful cast. `target` says what a valid point is.
// Nothing is ever cast on or near the duel isle (GOD.isleClear), and no power touches workers, children or animals.
export const GOD_POWERS = {
  elvenArchers: { side: 0, name: 'Summon Elven Archers', cooldown: 150, target: 'Open ground near your keep or your own soldiers, away from the duel isle',
    description: 'Up to three elven archers step out of the light where you point, advance toward the battle and shoot enemies until killed. They take free places in the army (at least two needed) and count as no loss when they fall.' },
  blizzardShards: { side: 0, name: 'Blizzard Shards', cooldown: 120, target: 'A point with enemy soldiers or heroes near it, away from the duel isle',
    description: 'Seven shards of ice fall around the spot over about four seconds. Each wounds the enemy soldiers and heroes it lands beside and chills them to 60% speed for 4 seconds. Buildings and workers are spared.' },
  healingLight: { side: 0, name: 'Healing Light', cooldown: 135, target: 'A point with your own wounded soldiers or heroes near it, away from the duel isle',
    description: 'A column of light restores 45% health to your soldiers and heroes near the spot and wards them for 6 seconds.' },
  goblinArchers: { side: 1, name: 'Summon Goblin Archers', cooldown: 150, target: 'Open ground near your keep or your own soldiers, away from the duel isle',
    description: 'Up to three goblin archers scramble out of a smoking pit where you point, advance toward the battle and shoot enemies until killed. They take free places in the army (at least two needed) and count as no loss when they fall.' },
  meteorStrike: { side: 1, name: 'Meteor Strike', cooldown: 165, target: 'A point with enemy soldiers, heroes or buildings near it, away from the duel isle',
    description: 'A burning meteor lands on the spot a moment later, wounding enemy soldiers and heroes and battering buildings around it, and leaves the ground burning. Workers are spared.' },
  raiseDead: { side: 1, name: 'Raise Dead', cooldown: 180, target: 'A point with enemy Good soldiers near it (not heroes, musicians or workers), away from the duel isle',
    description: 'Curses up to three Good soldiers near the spot for 40 seconds. A cursed soldier who dies rises once as an aggressive skeleton for Evil until killed, advancing toward enemy soldiers and buildings instead of guarding its corpse, while the Evil army has room. Needs a free place in the army.' },
};
export const GOD_POWER_IDS = Object.keys(GOD_POWERS);
// The numbers behind GOD_POWERS. r: radius around the point. isleClear: no cast within this distance of the isle's middle.
// Summons: up to `most`, needing `need` free army places, cast within `near` of an own soldier or `keepNear` of the keep.
export const GOD = {
  isleClear: 5.5, most: 3, need: 2, near: 9, keepNear: 12,
  shards: { r: 3, n: 7, delay: 0.85, every: 0.58, hit: 1.25, dmg: 20, chill: 0.6, chillFor: 4 },
  light: { r: 3.5, heal: 0.45, ward: 6 },
  meteor: { r: 2.4, dmg: 54, siege: 0.6, delay: 1.8, fire: 3 },
  raise: { r: 3.5, most: 3, curse: 40, alive: 4, seek: 28 },
};
// Heroes earn experience for the kills they make or help make. Levels are capped; each one adds a fixed share of base stats.
// Musicians perform, never fight. A performance needs an eligible ally within `range`, winds up for `windup` seconds
// (cancelled if the musician falls), then touches up to `most` allies: the bard heals the most wounded nonhero soldiers
// by `heal`; the drummer gives marching nonhero soldiers `haste` times speed for `hasteFor` seconds. A soldier benefits at
// most once per `lock` seconds from any musician of its side; a resolved performance rests the musician for `rest`.
export const MUSIC = { range: 3, windup: 1, most: 3, heal: 5, haste: 1.15, hasteFor: 4, lock: [8, 10], rest: [8, 10] };
export const HERO_LEVELS = { xp: [0, 30, 80, 150, 240], hp: 0.12, dmg: 0.10, assist: 0.5, window: 8 };
export const XP = { worker: 3, melee: 10, pike: 10, ranged: 10, caster: 12, wizard: 12, heavy: 18, champion: 45, ranger: 45, archmage: 45, bandit: 12, troll: 26, bard: 8 };
// A meal at the tavern costs food, takes time, restores a share of health per second and cannot be repeated at once.
export const TAVERN = { food: 20, time: 6, heal: 0.08, cooldown: 30 };
// Staffed buildings. Each finished one takes exactly one worker from the town's own workforce (the keep trains one more
// worker for each), and nothing is produced without that worker on the spot and the inputs they carry. `tech`: the
// research the building also needs before anyone works there.
// bakery: the baker fetches `flour` food from the store at a standing mill, bakes it for `bake` seconds into one loaf,
// keeps at most `stock` on the counter, and hands each loaf to one nonhero soldier resting in the ranks (out of combat
// for `calm` seconds, most wounded first) who has none. The soldier carries it as a ration and eats it, in town or in
// the field, once wounded by at least `heal`: `heal` HP. One loaf, one soldier, eaten once.
export const JOBS = {
  bakery: { flour: 3, bake: 6, stock: 3, heal: 20, calm: 5 },
  // orchard: the crop ripens only while the orchardist tends it, `grow` seconds; they pick one basket and carry it to a
  // standing mill (the keep while none stands) for `basket` food. The next crop starts when they are back.
  orchard: { grow: 15, basket: 9 },
  // A staffed nursery issues a paid seed bundle; only a worker planting it at an actual stump starts regrowth.
  forestry: { tech:'t8', gold:4, wood:2, plant:3, grow:85, timber:70, cap:4, retry:6, patience:65 },
  // market: one barter order at a time. The input is taken when the order is placed; the trader loads the goods at the
  // stall for `load` seconds and carries them to the keep, where the output is credited once. `cooldown` seconds after
  // a delivery before the next order. Cancelling before the cart leaves refunds the input.
  market: { load: 2, cooldown: 30 },
  // range, once its workshop (h4) is researched: the worker puts `wood` on the bench and spends `make` seconds on one
  // piece, racking at most `stock`. Good's fletcher makes bows: a racked bow covers `save` wood of the next archer's
  // price. Evil's wright makes heavy bolts and carries each to a crossbowman in the ranks: that soldier's next shot at an
  // enemy soldier deals `bolt` times its damage. Heroes and towers never use them.
  range: { tech: 'h4', wood: 2, make: 10, stock: 2, save: 5, bolt: 1.6 },
  // fishery: the fisher walks from the house to a dry shore cell on the town's own bank (never a bridge, never across
  // the water), casts a float (within `cast` of the shore, on the near half of the river) and hooks a real fish (wildlife.js)
  // swimming within `cast` cells of that float on the near half, and reels
  // it in over `reel` seconds; that fish is gone from the river. No second bite for `bite` seconds. With `haul` fish in
  // the creel (one more per level of the house's upgrade), or after `patience` seconds without a bite holding at least
  // one, they carry them home: `food` each, credited once at the house. Anyone hostile within `fear` sends them running
  // home, where they stay `calm` seconds. Cut down on the way, the creel is lost.
  fishery: { cast: 2.3, reel: 1.6, bite: 6, haul: 3, food: 5, patience: 40, fear: 6, calm: 10 },
};
// Every barter loses value, so no chain of trades can ever make resources out of nothing.
export const TRADES = {
  wood: { give: { gold: 40 }, get: { wood: 30 } },
  gold: { give: { wood: 40 }, get: { gold: 30 } },
  food: { give: { gold: 40 }, get: { grain: 20 } },
  gems: { give: { gold: 90, wood: 30 }, get: { gems: 1 } },
  timber: { give: { grain: 50 }, get: { wood: 20 } }, // food sold for wood: how a town with full granaries turns them to use
};
// The market also sells surplus on its own, for the player's town as for the AI's, through the same orders (payment on
// ordering, the trader's cart, credit at the keep, cooldown, refund on the stall, loss on the road). Only while a trader
// stands at a finished market with no order open and the cooldown over. `keep`: what the town always holds back. A trade
// is placed only if every resource it gives stays at or above its reserve after paying, and every resource it brings is
// still at or below its own reserve after delivery: what one sale delivers can never be sold back by the next, so no
// two sales can feed each other, and every trade loses value (TRADES). Neediest output first (lowest share of its reserve).
export const MARKET = { keep: { gold: 320, wood: 240, grain: 90, gems: 6, stone: 60 } }; // stone: no trade buys or sells it yet (quarrying stops at MINING.stonePlenty, so there is no surplus to sell); the reserve is here for any that does
// A town has at most one of each building, standing or under construction. Farms and towers are the only exceptions.
// A unique building that has been destroyed may be built again.
export const REPEATABLE = ['farm', 'tower'];
export const unique = type => !REPEATABLE.includes(type) && type !== 'home' && type !== 'wall'; // dynamic homes and protective sections use their own caps
// Small homes: as a town grows, compact cottages (Good) or hide huts (Evil) fill genuine gaps in its neighborhoods and worn
// streets. Not a hall: no plot in the town plan, no menu, no upgrade, and no beds (food 0), so neither the population
// cap nor the army cap moves. The modest offcut-sized price is paid only after the ordinary town decisions, with
// `spare` left, no other site open, nothing being saved for and no muster. Workers raise it like any site; it can be razed like
// any building. `every`: one home allowed per this many finished halls and farms beyond the opening keep and farm, up
// to `most`; `gap`: seconds after one is ordered before the next may be. Where one stands is chosen when it is ordered
// (Sim.homeSite), from the town as it actually stands: never on a reserved plot, street, road, doorstep or mine mouth.
// Defensive sections are paid civic works, not recruit/research buildings or future plots.
export const WALL = Object.freeze({w:1,h:1,hp:220,food:0,gold:4,wood:8,stone:5,time:.75,warm:120,gap:4,rebuild:30,most:24,retireSecs:1,moveDelay:30,moveAge:40,advance:2,forward:6,spare:{gold:45,wood:38,stone:8}});
export const HOMES = { w: 2, h: 1, hp: 180, gold: 8, wood: 12, time: 6, food: 0, most: 12, every: 1, gap: 22, warm: 25, near: 6, approach: 4, spare: { gold: 20, wood: 18 } };
export const FARM_YIELD = { base:.70, mill:.875 }; // each pasture supplies less; a completed mill still boosts production by 25%
export const BUILDINGS = {
  keep: {w:3,h:3,hp:2300,gold:0,wood:0,time:1,food:12},
  farm: {w:2,h:2,hp:260,gold:40,wood:40,time:9,food:4},
  barracks: {w:3,h:2,hp:620,gold:90,wood:60,time:14,food:0},
  pikehall: {w:2,h:2,hp:480,gold:75,wood:60,time:12,food:0},
  range: {w:3,h:2,hp:470,gold:75,wood:65,time:12,food:0},
  temple: {w:2,h:2,hp:480,gold:65,wood:45,time:10,food:0},
  academy: {w:2,h:2,hp:490,gold:105,wood:75,gems:1,time:16,food:0},
  stable: {w:3,h:2,hp:560,gold:110,wood:90,time:14,food:0},
  mill: {w:3,h:2,hp:360,gold:55,wood:45,time:10,food:0},
  forge: {w:2,h:2,hp:420,gold:70,wood:45,time:12,food:0},
  armory: {w:2,h:2,hp:440,gold:70,wood:55,time:12,food:0},
  guild: {w:2,h:2,hp:450,gold:85,wood:60,gems:1,time:14,food:0},
  tavern: {w:3,h:2,hp:420,gold:80,wood:70,time:14,food:0},
  // door: the cell in front of the entrance, measured in cells from the footprint's top-left corner. Every model faces south.
  forestry: {w:2,h:2,hp:360,gold:65,wood:50,time:12,food:0},
  lodge: {w:2,h:2,hp:430,gold:65,wood:80,time:13,food:0,door:[.5,2.5]},
  musichall: {w:2,h:2,hp:430,gold:95,wood:70,gems:1,time:16,food:0}, // Good: minstrels' hall; Evil: war drum lodge. Trains the side's musicians.
  bakery: {w:2,h:2,hp:380,gold:50,wood:40,time:10,food:0}, // Good: bakery; Evil: black oven. Staffed (JOBS.bakery).
  orchard: {w:2,h:2,hp:300,gold:40,wood:35,time:10,food:0}, // Good: orchard; Evil: fungus cellar. Staffed (JOBS.orchard). Houses nobody.
  market: {w:2,h:2,hp:400,gold:65,wood:45,time:12,food:0}, // Good: market; Evil: black market. Staffed (JOBS.market): barter, TRADES.
  fishery: {w:2,h:2,hp:340,gold:55,wood:50,time:11,food:0}, // Good: fisherman's house; Evil: eel shack. Staffed (JOBS.fishery): fish from the river.
  dock: {w:3,h:2,hp:420,gold:60,wood:70,time:12,food:0,door:[1.5,-.5]},
  shipyard: {w:3,h:2,hp:620,gold:90,wood:120,stone:10,time:16,food:0,door:[1.5,-.5]},
  navy: {w:2,h:2,hp:520,gold:110,wood:80,stone:12,gems:1,time:18,food:0,door:[1,-.5]},
  tower: {w:1,h:1,hp:520,gold:80,wood:60,time:12,food:0,dmg:32,cd:1,range:6.5},
};
const unitNames = {worker:'Worker',melee:'Swordsman',pike:'Pikeman',ranged:'Archer',caster:'Cleric',wizard:'Wizard',heavy:'Cavalry',bard:'Bard'};
const buildingNames = {forestry:"Forester's hut",dock:'Fishing dock',shipyard:'Shipyard',navy:'Naval academy',bakery:'Bakery',orchard:'Orchard',market:'Market',fishery:"Fisherman's house",farm:'Farm',barracks:'Sword barracks',pikehall:'Pike hall',range:'Archery range',temple:'Chapel',academy:'Wizard tower',stable:'Stable',mill:'Resource mill',forge:'Forge',armory:'Armory',guild:'Arcane guild',tavern:'Tavern',lodge:'Hunting lodge',tower:'Watchtower',musichall:"Minstrels' hall"};
export const FACTIONS = [
 {id:'good',name:'Good',color:'#3f7fe0',units:{...unitNames,worker:'Peasant',champion:HEROES.champion.names[0],ranger:HEROES.ranger.names[0],archmage:HEROES.archmage.names[0]},buildings:{...buildingNames,keep:'Castle',home:'Cottage',wall:'Curtain wall'}},
 {id:'evil',name:'Evil',color:'#d8372c',units:{...unitNames,worker:'Thrall',caster:'Necromancer',wizard:'Warlock',bard:'Drummer',champion:HEROES.champion.names[1],ranger:HEROES.ranger.names[1],archmage:HEROES.archmage.names[1]},buildings:{...buildingNames,keep:'Fortress',forestry:'Mushroom laboratory',temple:'Dark chapel',academy:'Warlock tower',tavern:'Mead hall',lodge:'Hunting den',musichall:'War drum lodge',bakery:'Black oven',orchard:'Fungus cellar',market:'Black market',fishery:'Eel shack',dock:'Mudflat jetty',shipyard:'Hulk yard',navy:'Corsair academy',home:'Hide hut',wall:'Palisade'}},
];
// Faction-specific building field notes: appearance and actual function, read only.
export const BUILDING_DESCRIPTIONS = Object.freeze({
  keep: Object.freeze(["A pale limestone citadel of four tiered towers with blue trim, climbing ivy and flowers beside its banner-hung gate.", "Sharpened stakes ring a dark basalt drum, where iron chains and an oxblood hide-capped watchtower flank a crimson portcullis."]),
  farm: Object.freeze(["A brown-shingled farmhouse with flowers and a smoking chimney, beside a worn yard where chickens roam.", "A squat red-hide-roofed sty hut stands behind broken rails and a trough where the warband's pigs wallow."]),
  barracks: Object.freeze(["A half-timbered drill hall under dark dormered slate, its blue shield-post and sword drawing soldiers to muster.", "A crimson hide-roofed war lodge flanked by tusks, red shields and an empty iron rack where axe warriors muster."]),
  pikehall: Object.freeze(["An open timber pavilion where pikemen drill beneath a dark slate gable beside a straw dummy and steel-tipped pikes.", "An oxblood hide-roofed drill pavilion whose steep spear-tip canopy shelters pikemen, flanked by tall practice pikes."]),
  range: Object.freeze(["An open shooting court with limestone target wall, blue-trimmed slate workshop, bow rack and straw practice butts.", "A dark crossbow court with scarred red-ringed bolt screens, iron fittings, and an oxblood hide workshop beside the firing lane."]),
  temple: Object.freeze(["A quiet pale limestone chapel with flowers and ivy, where clerics train beneath a blue bell gable.", "A basalt fire-altar where necromancers gather beneath a red-rimmed crooked hide canopy raised on bone-tipped posts."]),
  academy: Object.freeze(["A pale limestone library with amber windows, a tiered stair tower and an open-book crest where wizards study.", "A dark round library and crimson hide-capped stair tower where warlocks study, an open grimoire set above its door."]),
  stable: Object.freeze(["A brown-shingled stable with twin stall doors, hanging tack, hay and a split-rail paddock where horses roam.", "A low oxblood hide stable where giant boars roam beside hanging tack, iron chains and a horned skull pole."]),
  mill: Object.freeze(["A tapered limestone tower mill turns broad canvas sails, grinding the farms' grain so every pasture yields more.", "Three curved red-brown hide sweeps spin on a bare spindle between timber trestles, driving the thralls' grinding stone below."]),
  forge: Object.freeze(["An open limestone-and-oak smithy with a blue-trimmed slate roof, smoking hearth, anvil on a stump, and a quench tub beside the clear southern bay.", "A dark open smithy under an oxblood hide roof, with an iron-banded smoking flue, blazing coal hearth, anvil, tools and a quench tub by the street."]),
  armory: Object.freeze(["A squat crenellated stone armory with a blue X on its limestone roof, a raised shield and flanking buttresses.", "A round dark-stone strongroom with a red parapet, crowned with bone spikes, a skull trophy and an iron rack at its entrance."]),
  guild: Object.freeze(["An arcane observatory of pale masonry whose dark blue dome carries a brass telescope sighting the stars.", "A low basalt diviner's hall ribbed with curved bone, its red-rimmed hide dome crowned by a glowing scrying stone."]),
  tavern: Object.freeze(["A jettied stone-and-timber inn whose foaming tankard sign beckons travellers onto its deep porch.", "A crimson smoke-capped mead yurt behind tusked gateposts, its east firepit crackling beside the keg."]),
  forestry: Object.freeze(["A stone-footed workshop under blue shingles, where a saw rack, stacked logs and sapling beds mark the forester’s work.", "A half-buried fungal laboratory with an oxblood cap venting spores through a bone tripod above its glowing green vat."]),
  lodge: Object.freeze(["A steep brown-shingled log cabin with pale chinking, antlers over the door, smoking chimney and a hide drying nearby.", "A low red-hide dome where great tusks cross the mouth and a skull totem keeps watch."]),
  musichall: Object.freeze(["Minstrels rehearse in a blue-trimmed timber hall with flowers beneath the window and a gilt lute sign over the porch.", "A red-rimmed hide-capped lodge where drummers learn to pound the great gantry drum until it shakes."]),
  bakery: Object.freeze(["A brown-shingled bakehouse marked by a loaf sign, its clay oven glowing while bread bakes.", "A sooty black-stone oven under a tusked flue, beside an oxblood-roofed shelter, its ember mouth turning out dark loaves."]),
  orchard: Object.freeze(["A split-rail orchard of four trees with a picking ladder and blue gate posts, fruit reddening as harvest ripens.", "A dark mound cellar where pale-stemmed mushroom beds swell along the aisle as they ripen."]),
  market: Object.freeze(["A blue-striped cloth awning shades a trading counter with hanging scales, where goods are bartered by the stack.", "A crimson hide canopy shelters a black market counter beneath a hooded ember lantern and hanging iron chain."]),
  fishery: Object.freeze(["A slate-roofed plank cottage with a flower box, stone chimney, upturned boat and drying rack that fills with the catch.", "A red-hide-roofed stilt shack lit by a skull lantern, its rack hung with eels as they are landed."]),
  dock: Object.freeze(["A slate-roofed net loft with a limestone sill and warm window, beside a timber jetty of crates and barrels.", "Thralls haul nets beneath a tusked red-hide loft on a tarred jetty sunk among mudflat pilings."]),
  shipyard: Object.freeze(["A ribbed hull rests on timber launching ways beneath a tall crane, dark slate shed and blue banner.", "Hulks take shape on rough launching ways beside an oxblood hide shed, horn-tipped crane and suspended iron hook."]),
  navy: Object.freeze(["Captains study charts in a limestone and timber hall whose blue-roofed lookout and blue ensign watch over the harbor.", "Corsairs learn their trade in a crimson hide-capped basalt rotunda, a horned lookout glowing over the boardwalk."]),
  tower: Object.freeze(["A round stone watchtower beneath a timber-posted blue conical roof, guarding the approaches with ranged fire.", "A basalt tower crowned by a horned stone skull whose glowing eyes mark every approaching foe."]),
  home: Object.freeze(["An ivy-clad stone-and-timber cottage with warm mullioned windows, pitched brown, dark slate or blue shingles, and chimney smoke.", "A rounded tribal dwelling with weathered oxblood hides, a low rounded roof, warm windows, a lashed door and ivory charm."]),
  wall: Object.freeze(["Low limestone walls meet under a plain cap, with higher jambs marking an open gateway.", "Low dark timber walls sit on simple footings, with a pair of taller gateposts marking a clear passage."]),
});
// Coordinates in a wide, original graph. Edges are derived from req, not decorative. A req entry that is a list is met
// by any one of its members. `at` is the building where the upgrade is bought (its radial menu); `building` is the one it
// raises and whose standing it needs to work. `group` marks an exclusive choice: owning one option forfeits the others.
// `after` names a building the town must have finished at least once (losing it later does not undo that).
const tech = (x,y,cost,req,name,text,building=null,at='keep',group=null,after=null) => ({x,y,cost:{...cost,grain:Math.round((cost.gold||0)/9)},req,name:[name,name],text:[text,text],building,at,group,after});
export const TECH = {
 t1: tech(50,46,{gold:45,wood:20,gems:1},[],'Resource mill','Build a mill; workers gather 35% more and farms yield 25% more.','mill'),
 a1: tech(26,31,{gold:55,wood:25,gems:1},[],'Forge','Build a forge; swords and pikes deal 40% more damage.','forge','barracks'),
 a2: tech(8,47,{gold:65,wood:30,gems:2},['a1'],'Armory','Build an armory; troops gain 35% more health and take 10% less damage.','armory','forge'),
 a3: tech(9,17,{gold:75,wood:45,gems:2},['a1'],'Cavalry','Build a stable to train mounted cavalry. Forfeits pikemen for this battle.','stable','forge','field'),
 h1: tech(73,31,{gold:45,wood:25,gems:1},[],'Archers','Build an archery range to train archers.','range'),
 h2: tech(29,11,{gold:50,wood:30,gems:1},['a1'],'Pikemen','Build a pike hall. Pikes deal double damage against cavalry. Forfeits cavalry for this battle.','pikehall','forge','field'),
 h3: tech(88,17,{gold:65,wood:25,gems:2},['h1',['h2','a3']],'Military drill','Archers gain range and attack damage; soldiers train faster.','forge','forge'),
 t2: tech(50,68,{gold:60,wood:35,gems:2},['t1'],'Watchtowers','Adds defensive towers and strengthens their attacks.',null,'mill'),
 t3: tech(50,87,{gold:90,wood:40,gems:3},['t2','a2'],'Masonry','Buildings gain 50% health; workers repair them 50% faster while the armory stands.','armory','armory'),
 m1: tech(29,69,{gold:35,wood:15},[],'Clerics','Build a chapel. Clerics heal wounded allies.','temple'),
 m4: tech(39,57,{gold:55,wood:35,gems:1},['m1'],'Minstrels',"Build a minstrels' hall to train bards. A bard's refrain heals nearby wounded soldiers. Wizards need the hall finished.",'musichall','temple'),
 m2: tech(71,69,{gold:60,wood:30,gems:2},['m4'],'Wizards','Build a wizard tower. Wizards launch area-damage spells; now and then one instead calls a firebird of its own that fades after three hits or a short time (other attacks remain spells). Needs a finished minstrels\' hall.','academy','temple',null,'musichall'),
 m3: tech(28,87,{gold:75,wood:35,gems:3},['m1','m2'],'Arcane guild','Build an arcane guild; stronger heals and broader explosions.','guild','academy'),
 c1: tech(50,12,{gold:100,wood:50,gems:4},['h3','a2'],'War mastery','All soldiers gain 20% attack speed while the forge stands.','forge','forge'),
 c2: tech(72,87,{gold:95,wood:40,gems:4},['m3','t2'],'Battle magic','Every 20 seconds, a powerful spell heals allies or strikes foes while the guild stands.','guild','guild'),
 l1: tech(88,68,{gold:40,wood:30,gems:1},[],'Hunting lodge','Build a hunting lodge. Hunts will set out from here.','lodge'),
};
// Economy research, placed in the AI's plan after the early military upgrades (the plan follows TECH order).
const insertAfter = (after, id, t) => { const e = Object.entries(TECH), i = e.findIndex(([k]) => k === after); e.splice(i + 1, 0, [id, t]); for (const k in TECH) delete TECH[k]; Object.assign(TECH, Object.fromEntries(e)); };
insertAfter('h3', 'h4', tech(86,44,{gold:55,wood:35,gems:1},['h1'],"Fletcher's yard","A fletcher works at the archery range: 2 wood and 10 seconds make a bow, two on the rack. Each racked bow saves 5 wood on the next archer.",'range','range'));
insertAfter('h4', 't5', tech(37,44,{gold:50,wood:30,gems:1},['t1'],'Orchard','Plant an orchard. An orchardist tends the trees, picks a basket of fruit and carries it to the mill: 9 food a crop.','orchard','mill'));
insertAfter('t5', 't8', tech(20,58,{gold:55,wood:30,gems:1},['t1'],"Forester's hut","Build a forestry hut. A worker carries paid seeds to felled trees; young trees mature slowly into harvestable woodland, away from streets.",'forestry','mill'));
insertAfter('m2', 't6', tech(63,40,{gold:60,wood:30,gems:2},['t1'],'Market','Build a market. A trader barters one order at a time, gold for wood, wood for gold, gold for food or a gem, food for wood, sells surplus on its own, and carts it to the keep.','market'));
insertAfter('t2', 't4', tech(61,56,{gold:55,wood:35,gems:1},['t1'],'Bakery','Build a bakery. A baker carries 3 food from the mill, bakes a loaf and hands it to a soldier in the ranks, who eats it when wounded: 20 health.','bakery','mill'));
// Exclusive choices, one per group and per town, for the whole battle. `unit` is what each option lets the town train.
TECH.m1.name[1] = 'Necromancers'; TECH.m1.text[1] = 'Build a dark chapel. Necromancers mend wounded allies with stolen life.';
TECH.m4.name[1] = 'War drums'; TECH.m4.text[1] = 'Build a war drum lodge to train drummers. A drummer\'s beat quickens nearby marching soldiers. Warlocks need the lodge finished.';
// Last in the graph's order, so it comes last in every AI plan and moves no earlier research. Bought at the lodge.
TECH.t7 = tech(92,82,{gold:45,wood:30,gems:1},['l1'],"Fisherman's house","Build a fisherman's house. A fisher walks to the river on your own bank, casts for the fish swimming there and carries the catch home: 5 food a fish.",'fishery','lodge');
// Late-game coastal research: the host's ring purchases each building, and construction still takes workers and materials.
TECH.n1=tech(12,94,{gold:70,wood:50,gems:1},['t7'],'Fishing dock','Build a shore dock. Receive fish landed by boats.','dock','fishery',null,'fishery');
TECH.n2=tech(31,96,{gold:90,wood:65,stone:4},['n1'],'Shipwrights','Build a shipyard to train fishing boats.','shipyard','dock',null,'dock');
TECH.n3=tech(49,96,{gold:105,wood:70,gems:1,stone:5},['n2'],'Naval academy','Build a naval academy and unlock trading boats.','navy','shipyard',null,'shipyard');
TECH.n4=tech(67,96,{gold:110,wood:70,gems:2,stone:4},['n3'],'Galleys','Unlock galleys for naval battles.',null,'navy',null,'navy');
TECH.n1.name[1]='Mudflat jetty';TECH.n2.name[1]='Hulk yard';TECH.n3.name[1]='Corsair academy';TECH.n4.name[1]='Raiding galleys';
TECH.t7.name[1] = 'Eel shack'; TECH.t7.text[1] = 'Build an eel shack. A thrall walks to the river on your own bank, hooks the fish swimming there and drags the catch home: 5 food a fish.';
TECH.t8.name[1] = 'Mushroom laboratory'; TECH.t8.text[1] = 'Build a mushroom laboratory. A thrall carries paid spores to felled trees; young mushrooms mature slowly into harvestable wood, away from streets.';
TECH.t5.name[1] = 'Fungus cellar'; TECH.t5.text[1] = 'Dig a fungus cellar. A thrall tends the beds, cuts a basket of mushrooms and carries it to the mill: 9 food a crop.';
TECH.t6.name[1] = 'Black market'; TECH.t6.text[1] = 'Build a black market. A thrall barters one order at a time, gold for wood, wood for gold, gold for food or a gem, food for wood, sells surplus on its own, and carts it to the fortress.';
TECH.h4.name[1] = 'Crossbow wright'; TECH.h4.text[1] = 'A wright works at the range: 2 wood and 10 seconds make a heavy bolt, two on the rack, carried to a crossbowman. Its next shot at an enemy soldier deals 60% more damage.';
TECH.t4.name[1] = 'Black oven'; TECH.t4.text[1] = 'Build a black oven. A thrall carries 3 food from the mill, bakes black bread and hands it to a soldier in the ranks, who eats it when wounded: 20 health.';
TECH.m2.name[1] = 'Warlocks'; TECH.m2.text[1] = 'Build a warlock tower. Warlocks hurl area-damage hexes; now and then one instead calls a slime of its own that fades after three hits or a short time (other attacks remain hexes). Needs a finished war drum lodge.';
// Shared ids, prices, hosts and unlocks; the two cultures take different paths to
// three halls/skills. Good learns forestry through orchard stewardship, Evil learns
// baking through fungus farming and military mastery through its war drummers.
TECH.t8.req=['t5'];
TECH.t8.text[0]='Build a forestry hut after researching Orchard. A worker carries paid seeds to felled trees; young trees mature slowly into harvestable woodland, away from streets.';
TECH.t4.text[1]='After researching the fungus cellar, build a black oven. A thrall carries 3 food from the mill, bakes black bread and hands it to a soldier in the ranks, who eats it when wounded: 20 health.';
TECH.c1.name[1]='War cadence';
TECH.c1.text[1]='War drums and military drill inspire all soldiers to attack 20% faster while the forge stands.';
const EVIL_RESEARCH=Object.freeze({
  t8:Object.freeze({...TECH.t8,req:Object.freeze(['t1'])}),
  t4:Object.freeze({...TECH.t4,req:Object.freeze(['t5'])}),
  c1:Object.freeze({...TECH.c1,req:Object.freeze(['h3','m4'])})
});
export const researchFor=(side,id)=>(side===EVIL?EVIL_RESEARCH[id]:null)||TECH[id];
export const GROUPS = { field: { name: 'Field arm', options: { h2: 'pike', a3: 'heavy' } } };
// One source for the actual faction graph and its derived tiers. An either-or
// prerequisite contributes its lowest tier. TIER remains the default Good graph.
const FACTION_TIERS=[GOOD,EVIL].map(side=>{
  const tiers={},visiting=new Set();
  const tier=id=>{
    if(tiers[id])return tiers[id];
    if(visiting.has(id)||!researchFor(side,id))throw Error('Invalid research dependency: '+id);
    visiting.add(id);
    const n=1+Math.max(0,...researchFor(side,id).req.map(r=>Array.isArray(r)?Math.min(...r.map(tier)):tier(r)));
    visiting.delete(id);return tiers[id]=n;
  };
  for(const id in TECH)tier(id);
  return Object.freeze(tiers);
});
export const TIER=FACTION_TIERS[GOOD];
export const researchTier=(side,id)=>FACTION_TIERS[side][id];
// Local upgrades: bought one level at a time, in the radial menu of the side's own finished building `at` (id 'up:'+key).
// Each level's price: `cost` plus `stepPct` percent of it per level already owned, up to `maxPct` percent; whole numbers,
// rounded up. `max`: levels on offer; null for the endless attack upgrades, whose effect saturates (ATTACK) so it stays
// finite however long the battle. `req`: research the side must own (each attack upgrade needs a tier-3 one; none needs
// an exclusive option). `units`: the classes whose blows an attack upgrade strengthens. `k`: the effect of one level.
// An effect counts while a finished building of `at` stands (like research). Extension point: a new building (for example
// a fisherman's house) gets its upgrade by adding an entry here with its own `at` and reading sim.upLevel(s, key) where
// the effect applies; offers(), offer(), buyAt(), canUpgrade() and the radial pick it up with no other change.
export const ATTACK = { max: 0.6, half: 6 }; // damage x (1 + max * n / (n + half)) for n levels: +8.6% at one, +30% at six, never +60%
export const attackK = n => { n = Number.isFinite(n) && n > 0 ? n : 0; return 1 + ATTACK.max * n / (n + ATTACK.half); };
const up = (at, cost, name, text, o = {}) => ({ at, cost, name: Array.isArray(name) ? name : [name, name], text: Array.isArray(text) ? text : [text, text], max: 3, stepPct: 50, maxPct: 200, req: [], k: 0, ...o });
const edge = (at, units, cost, req, name) => up(at, cost, name, 'Sharper weapons: each level strengthens their attacks, with smaller gains as levels add up. No limit on levels; the price rises to a ceiling.', { max: null, stepPct: 25, maxPct: 400, req, units });
export const UPGRADES = {
  melee: edge('barracks', ['melee', 'champion'], { gold: 60, wood: 30, gems: 1 }, ['h3'], 'Swordsmen and champion: honed blades'),
  pike: edge('pikehall', ['pike'], { gold: 55, wood: 35, gems: 1 }, ['h3'], 'Pikemen: tempered heads'),
  ranged: edge('range', ['ranged', 'ranger'], { gold: 55, wood: 40, gems: 1 }, ['h3'], 'Archers and ranger: bodkin points'),
  heavy: edge('stable', ['heavy'], { gold: 70, wood: 40, gems: 1 }, ['h3'], 'Cavalry: war lances'),
  caster: edge('temple', ['caster'], { gold: 50, wood: 30, gems: 1 }, ['m2'], ['Clerics: searing smite', 'Necromancers: hungry bolts']),
  wizard: edge('academy', ['wizard', 'archmage'], { gold: 65, wood: 40, gems: 2 }, ['m2'], ['Wizards and archmage: focused fire', 'Warlocks and doomcaller: focused hexes']),
  keep: up('keep', { gold: 70, wood: 50 }, 'Keep archers', 'The keep\'s own arrows hit 50% harder per level.', { k: 0.5 }),
  tower: up('tower', { gold: 60, wood: 40 }, 'Barbed arrows', 'Every watchtower\'s arrows hit 15% harder per level.', { k: 0.15 }),
  farm: up('farm', { gold: 45, wood: 45 }, 'Cottages', 'Every finished farm houses one more per level.', { k: 1 }),
  mill: up('mill', { gold: 60, wood: 40, gems: 1 }, 'Better tools', 'Workers carry 8% more gold and wood per trip per level.', { k: 0.08 }),
  forge: up('forge', { gold: 65, wood: 35 }, 'Siege hammers', 'Soldiers deal 15% more damage to buildings per level.', { k: 0.15 }),
  armory: up('armory', { gold: 70, wood: 40, gems: 1 }, 'Padded mail', 'Soldiers and heroes gain 6% more health per level.', { k: 0.06 }),
  guild: up('guild', { gold: 70, wood: 35, gems: 1 }, 'Deep lore', 'Clerics\' and necromancers\' mending heals 15% more per level.', { k: 0.15 }),
  tavern: up('tavern', { gold: 50, wood: 30, grain: 20 }, ['Hearty stew', 'Strong mead'], 'A hero\'s meal restores health 25% faster per level.', { k: 0.25 }),
  forestry: up('forestry', { gold: 45, wood: 35 }, ['Nursery beds', 'Spore culture'], 'Seedlings mature 15% faster per level; each requires one paid planting and produces one finite tree.', { k: 0.15 }),
  lodge: up('lodge', { gold: 40, wood: 40 }, 'Hunting bows', 'Hunters reload 15% faster per level.', { k: 0.15 }),
  musichall: up('musichall', { gold: 60, wood: 40, gems: 1 }, ['Practised refrains', 'Practised beats'], 'Musicians rest 15% less between performances per level.', { k: 0.15 }),
  bakery: up('bakery', { gold: 45, wood: 30 }, ['Honey loaves', 'Blood bread'], 'Each loaf heals 5 more per level, from the same flour.', { k: 5 }),
  orchard: up('orchard', { gold: 45, wood: 35 }, ['Pruning', 'Rich loam'], 'The crop ripens 20% faster per level under the worker\'s hand.', { k: 0.2 }),
  market: up('market', { gold: 55, wood: 35 }, 'Swift carts', 'The next order can be placed 20% sooner after a delivery per level.', { k: 0.2 }),
  dock: up('dock',{gold:45,wood:40},['Ocean nets','Tangle nets'],'Larger fishing boat hauls, from the same finite shoals.',{k:1}),
  shipyard: up('shipyard',{gold:75,wood:55,stone:3},['Shipwright tools','Hulkwright tools'],'Ship construction work is faster.',{k:.10}),
  navy: up('navy',{gold:65,wood:40,gems:1},['Navigation charts','Corsair charts'],'Ships travel faster.',{k:.05}),
  fishery: up('fishery', { gold: 45, wood: 40 }, ['Stronger nets', 'Tarred nets'], 'The creel holds one more fish per level before the walk home; every fish is still caught from the river.', { k: 1 }),
};
export const UPGRADE_IDS = Object.keys(UPGRADES);
export const reqOk = (has, r) => Array.isArray(r) ? r.some(has) : has(r); // has: id => boolean
// The option of the same group a town already owns, which forfeits `id`; null when `id` is free to take.
export const rival = (owned, id) => { const g = TECH[id] && TECH[id].group; return g ? Object.keys(GROUPS[g].options).find(o => o !== id && owned.has(o)) || null : null; };
export const TECH_IDS = Object.keys(TECH);
export const HOTKEYS = { a1:'Q',h1:'W',t1:'E',m1:'R',a2:'A',h2:'S',t2:'D',m2:'F',a3:'Z',h3:'X',t3:'C',m3:'V',c1:'1',c2:'2',l1:'T',m4:'G',t4:'H',t5:'Y',t6:'J',h4:'U',t7:'K',n1:'3',n2:'4',n3:'5',n4:'6',t8:'B' };
