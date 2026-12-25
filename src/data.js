// All game rules live here. Both sides share the same ids; only names and the
// magic column (heal vs. area damage) differ.

export const GOOD = 0, EVIL = 1;

export const RULES = {
  tick: 1 / 20,
  waveFirst: 50, waveEvery: 45,
  insightEvery: 21,        // seconds per upgrade point
  insightKill: 0.025, insightRaze: 0.4,
  startGold: 220, startWood: 120,
  escalateAt: 420,         // after this, buildings get steadily weaker
  escalateRate: 0.007,
};

export const UNITS = {
  worker:   { hp: 32,  dmg: 3,  cd: 1.0, range: 0.35, speed: 2.1, sight: 3, gold: 45,  wood: 0,  time: 6,  food: 1, r: 0.28 },
  melee:    { hp: 74,  dmg: 9,  cd: 1.0, range: 0.45, speed: 1.9, sight: 6, gold: 55,  wood: 0,  time: 6,  food: 1, r: 0.32, siege: 0.7 },
  ranged:   { hp: 42,  dmg: 8,  cd: 1.3, range: 4.6,  speed: 1.9, sight: 7, gold: 50,  wood: 15, time: 7,  food: 1, r: 0.30, siege: 0.4 },
  caster:   { hp: 44,  dmg: 6,  cd: 1.6, range: 4.4,  speed: 1.8, sight: 7, gold: 80,  wood: 20, time: 11, food: 1, r: 0.30, siege: 0.5 },
  heavy:    { hp: 215, dmg: 24, cd: 1.1, range: 0.55, speed: 2.3, sight: 6, gold: 120, wood: 15, time: 11, food: 2, r: 0.42, siege: 1.0 },
  champion: { hp: 720, dmg: 42, cd: 1.4, range: 0.8,  speed: 1.7, sight: 7, gold: 260, wood: 40, time: 25, food: 3, r: 0.60, siege: 1.6 },
};

export const BUILDINGS = {
  keep:     { w: 3, h: 3, hp: 1700, gold: 0,   wood: 0,   time: 1,  food: 12 },
  farm:     { w: 2, h: 2, hp: 260,  gold: 40,  wood: 40,  time: 9,  food: 7 },
  barracks: { w: 3, h: 2, hp: 620,  gold: 100, wood: 70,  time: 14, food: 0 },
  temple:   { w: 2, h: 2, hp: 480,  gold: 90,  wood: 70,  time: 13, food: 0 },
  stable:   { w: 3, h: 2, hp: 560,  gold: 110, wood: 90,  time: 14, food: 0 },
  tower:    { w: 1, h: 1, hp: 420,  gold: 80,  wood: 60,  time: 12, food: 0, dmg: 13, cd: 1.1, range: 6.5 },
};

export const FACTIONS = [
  { id: 'good', name: 'Good', color: '#3f7fe0',
    units: { worker: 'Peasant', melee: 'Footman', ranged: 'Archer', caster: 'Cleric', heavy: 'Knight', champion: 'Seraph' },
    buildings: { keep: 'Castle', farm: 'Farm', barracks: 'Barracks', temple: 'Chapel', stable: 'Stable', tower: 'Watchtower' } },
  { id: 'evil', name: 'Evil', color: '#d8372c',
    units: { worker: 'Thrall', melee: 'Brute', ranged: 'Hurler', caster: 'Warlock', heavy: 'Ravager', champion: 'Fiend' },
    buildings: { keep: 'Fortress', farm: 'Pig Hut', barracks: 'War Pit', temple: 'Dark Altar', stable: 'Beast Den', tower: 'Skull Tower' } },
];

// Tree layout: 4 columns x 3 rows, then 2 capstones.
export const COLUMNS = [['Arms', 'Arms'], ['Drill', 'Fury'], ['Town', 'Town'], ['Light', 'Fire']];

const both = (name, text) => ({ name: [name, name], text: [text, text] });
export const TECH = {
  a1: { col: 0, row: 0, cost: 1, name: ['Tempered Steel', 'Jagged Iron'], text: ['Melee damage +40%.', 'Melee damage +40%.'] },
  a2: { col: 0, row: 1, cost: 2, req: ['a1'], name: ['Plate Armor', 'Thick Hide'], text: ['All soldiers gain +35% health.', 'All soldiers gain +35% health.'] },
  a3: { col: 0, row: 2, cost: 3, req: ['a2'], name: ['Knights', 'Ravagers'], text: ['Builds a Stable. Armored riders join the waves.', 'Builds a Beast Den. Boar riders join the waves.'] },
  h1: { col: 1, row: 0, cost: 1, name: ['Fletching', 'Barbed Spears'], text: ['Archers: +30% damage, +1 range.', 'Hurlers: +30% damage, +1 range.'] },
  h2: { col: 1, row: 1, cost: 2, req: ['h1'], name: ['Drill Yard', 'Bloodlust'], text: ['All soldiers attack 20% faster.', 'All soldiers attack 20% faster.'] },
  h3: { col: 1, row: 2, cost: 3, req: ['h2'], name: ['Conscription', 'Endless Horde'], text: ['Soldiers train 35% faster and cost 15% less.', 'Soldiers train 35% faster and cost 15% less.'] },
  t1: { col: 2, row: 0, cost: 1, ...both('Better Tools', 'Workers haul 35% more gold and lumber.') },
  t2: { col: 2, row: 1, cost: 2, req: ['t1'], name: ['Watchtowers', 'Skull Towers'], text: ['Builds four more towers. Tower damage +40%.', 'Builds four more towers. Tower damage +40%.'] },
  t3: { col: 2, row: 2, cost: 3, req: ['t2'], name: ['Masonry', 'Bone Walls'], text: ['Buildings gain +50% health and slowly repair.', 'Buildings gain +50% health and slowly repair.'] },
  m1: { col: 3, row: 0, cost: 1, name: ['Clerics', 'Warlocks'], text: ['Builds a Chapel. Clerics heal the wounded.', 'Builds a Dark Altar. Warlocks throw fireballs that hit groups.'] },
  m2: { col: 3, row: 1, cost: 2, req: ['m1'], name: ['Mending Light', 'Wildfire'], text: ['Heals are 40% stronger and leap to 2 more allies.', 'Fireballs burst wider and leave the ground burning.'] },
  m3: { col: 3, row: 2, cost: 3, req: ['m2'], name: ['Second Dawn', 'Corpse Fire'], text: ['Fallen soldiers have a 35% chance to rise again.', 'Fallen soldiers explode, burning nearby foes.'] },
  c1: { cap: 0, cost: 4, req: ['a3', 'h3'], any: true, name: ['Seraph', 'Fiend'], text: ['A winged champion whose aura heals allies. Needs Knights or Conscription.', 'A giant whose blows strike everyone near. Needs Ravagers or Endless Horde.'] },
  c2: { cap: 1, cost: 4, req: ['m3', 't3'], any: true, name: ['Grace', 'Meteors'], text: ['Every 20s, light heals your whole army. Needs Second Dawn or Masonry.', 'Every 20s, meteors rain on enemy troops. Needs Corpse Fire or Bone Walls.'] },
};
export const TECH_IDS = Object.keys(TECH);
export const HOTKEYS = { a1: 'Q', h1: 'W', t1: 'E', m1: 'R', a2: 'A', h2: 'S', t2: 'D', m2: 'F', a3: 'Z', h3: 'X', t3: 'C', m3: 'V', c1: '1', c2: '2' };
