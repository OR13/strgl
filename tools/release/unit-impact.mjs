// Exact named rule contracts for release impact selection. Shared simulation,
// map/data, startup, unknown or changed test/gate paths always run everything.
// The audited catalog hashes are deliberate pins; a new or renamed rule cannot
// silently inherit an incomplete narrow scope. Test source edits still run full.
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const UNIT_CATALOGS=Object.freeze([
  '98f3e6bd9df58f867bfdfefb8212d7ae50e642fb97ed031d09874fce99173a02',
  // Reviewed map-fixture consolidation: same 192 contracts, two renamed names.
  '24024b3b6d5bc99fb4d45df204cbc05d03cb1a06cd885dc429253b57514691ab',
]);
export const UNIT_GROUPS=Object.freeze({
  "essential": [
    "same seed gives the same match",
    "upgrades enforce resources and prerequisites",
    "every combat class requires its own paid production building",
    "AI pays construction and trains only completed buildings",
    "a player who picks nothing gets no upgrades",
    "towns grow, unlock units and stay valid",
    "worker allocation: gold and wood first, regular farm harvest and mineral reserves, never fewer than two core gatherers, and handed back",
    "stored food rots only above its protected reserve; farm harvest is grown, carried and delivered, never duplicated",
    "recruiting debits the current price exactly, counts every recruit, and a refusal is free",
    "the army cap and the workforce reserve hold, heroes and workers stay recruitable",
    "every asset url is versioned",
    "text is complete"
  ],
  "art": [
    "stable stock: persistent horses and boars, paid labour, pastoral interactions and raid shelter",
    "the terrain raster draws the plaza and earthen fighting pit; street mask shows only worker-laid stone",
    "the far view fits the whole battlefield on wide, tall and ordinary screens, keeps the close view, and still picks buildings",
    "trees, bridges and ground dress for the wide map fit their batches",
    "larger actual forest herds and all stocked pastures stay bounded and roam without clipping",
    "Good farms keep larger chicken flocks and Evil farms larger pig herds, roaming inside a fixed bound on open ground, with domestic care separate from war",
    "fish keep to the river and surface on their own banks without jumping",
    "birds perch on real trees, forage on open ground and fly between them",
    "a giant beetle stands on six walking legs, never clipping or floating, and lies on its back as a carcass",
    "social effects: hearts ride on conversation events (fond between friends); only duel blows are flagged for red sparks",
    "gentle countryside relief preserves physical support, navigation, footprints, palette and rendering contracts",
    "outer mountain shoulders have natural deterministic crags without changing navigable geography or mesh budget",
    "grounded mixed foothill copses and talus cover exposed mountain interfaces without nav or access changes",
    "civic entrances have framed adult openings, partial leaves and grounded thresholds at actual walkable doorsteps",
    "all mine portal types fit their blocked footprints and rooted crags preserve projected entrance clearance",
    "coastal swash reaches wet beaches and shallow water without changing navigable shore or mesh budget",
    "poisoned water reaches the eastern sea edge; the high lake has a fractured frozen shelf and locally tinted detached ice",
    "the Evil river has grounded and bounded swamp colonies, with genuine damp island and delta banks",
    "dark wilting riverbank trees and stranded branches occupy legal supported shore cells, within existing art budgets",
    "the actual Evil river bank never renders wrongly bright Good-tree foliage",
    "seeded willows replace selected Evil fungal woodland cells with working harvest, regrowth and perches",
    "riverbank shore dressing is seeded, patchy, clear of lanes and within budget",
    "weather is seeded, repeatable and never touches the match",
    "weather opens calm, storms rarely and flashes softly",
    "weather survives frame spikes and its switches keep the same sky",
    "weather light, rain and river tables stay in bounds",
    "both factions use circular recipient and targeting halos while retaining distinct spell effects",
    "firebird and slime art follows real summon, hit and expiry events within the rendering budget",
    "both factions have coherent distinct architecture, seeded model bounds, real vent anchors and unique building descriptions",
    "working smithies have clear adult street bays, grounded anvil/hearth and real bounded smoke vents",
    "small homes: seeded and repeatable, a stone cottage for Good and a round hide hut for Evil",
    "small homes: adult-scale geometry fits either real two-cell occupancy orientation",
    "camera impact shake is local to the center at any pan or zoom"
  ],
  "hud": [
    "upgrades require operational research buildings",
    "graph is acyclic and every node reachable",
    "faction research has distinct paid paths, equal total opportunity and real host gates",
    "heroes spend resources, require class losses and completed buildings",
    "research shares buildings instead of duplicating them",
    "field arm is one exclusive choice: the other option, its building and its unit are locked for the battle",
    "research is bought locally: only at the town's own finished building that hosts it",
    "every host stands whenever its research is unlocked, and early magic is affordable",
    "music hall: researched at the chapel, paid and built, one per town, trains musicians, and gates the wizards for good",
    "heroes are recruited from their building's radial: casualty gate, tavern, paid one-slot queue, never two of one hero",
    "local upgrades: every building type sells one, one level per purchase, only at the town's own finished building, at a rising price",
    "attack upgrades: endless but finite, tier-3 gated, class-exclusive, real damage in combat, heroes share their class, creeps stay hero-only",
    "every building type offers a purchasable upgrade of its own, the fisherman's house included",
    "god powers: six faction-themed powers, three a side, long independent cooldowns, and the metadata the UI shows",
    "god powers: locked until a duel win; wrong side, bad aim and the isle refused at no cost; the cooldown starts only on a cast and ends exactly"
  ],
  "audio": [
    "the bard's refrain heals the most wounded nearby soldiers after a wind-up; never heroes, workers, foes or creeps",
    "the drummer's beat quickens nearby marchers for a while, once per lock, and harms nobody",
    "music hall: researched at the chapel, paid and built, one per town, trains musicians, and gates the wizards for good"
  ]
});

// Source modules whose effect has been independently bounded to an experience.
// The view/ground/model graph deliberately shares one conservative visual group.
// Habitat and mountain-goats feed Wildlife's actual simulation, so are not here.
const ART=new Set(['src/models.js','src/view.js','src/post.js','src/dress.js','src/shore.js','src/ground.js','src/meadow-relief.js','src/relief-cue.js','src/coastal-view.js','src/wildview.js','src/weather.js']);
const HUD=new Set(['src/hud.js','src/menu.js','src/radial.js','src/guide.js','src/icons.js','style.css']);
const AUDIO=new Set(['src/audio.js','src/music.js','src/music-library.js','src/music-groove.js','src/music-techno.js','src/music-archive/ashen-drum.js','src/music-archive/breakbeat.js','src/music-archive/dubstep.js','src/music-archive/hollow-crown.js']);
const MECHANICAL=new Set(['index.html','package.json']);
const SHARED=new Set(['src/main.js','src/sim.js','src/map.js','src/data.js','src/naval.js','src/habitat.js','src/mountain-goats.js','src/wildlife.js','src/coastal-wildlife.js','src/social.js','src/pets.js','src/civilians.js','src/stable-stock.js']);
const profiles=new Set(['full','nightly','shadow','selective']);
function validNames(names){
  return Array.isArray(names)&&names.length>=4&&names.every(n=>typeof n==='string'&&n&&!/[\r\n]/.test(n))&&new Set(names).size===names.length;
}
function validPaths(paths){return Array.isArray(paths)&&paths.every(p=>typeof p==='string'&&p&&!p.includes('\0'))&&new Set(paths).size===paths.length;}

// Mechanical exemptions are accepted ONLY from exactDelta's Git byte proof;
// hosted and local receipt verification must independently call exactDelta.
export function deriveUnitImpact({allNames,paths,mechanical=[],profile='full'}={}){
  if(!profiles.has(profile)||!validNames(allNames)||!validPaths(paths)||!validPaths(mechanical)||!mechanical.every(p=>paths.includes(p)&&MECHANICAL.has(p)))throw new Error('Invalid unit impact input');
  const catalogHash=hash(allNames),domains=new Set(['essential']),reasons=[];
  if(!UNIT_CATALOGS.includes(catalogHash))reasons.push('unreviewed-rule-catalog');
  if(!Object.values(UNIT_GROUPS).flat().every(n=>allNames.includes(n)))reasons.push('unmapped-rule-contract');
  for(const p of [...paths].sort()){
    if(mechanical.includes(p))continue;
    if(ART.has(p))domains.add('art');
    else if(HUD.has(p))domains.add('hud');
    else if(AUDIO.has(p))domains.add('audio');
    else if(p==='README.md'||(/^docs\/[a-zA-Z0-9_./-]+\.md$/.test(p)&&!p.split('/').includes('..')))domains.add('docs');
    else if(SHARED.has(p))reasons.push('shared-runtime');
    else if(p.startsWith('tools/')||p.startsWith('.github/'))reasons.push('test-or-gate-change');
    else reasons.push('unknown-or-shared-path');
  }
  const proposedNames=reasons.length||profile==='nightly'?allNames.slice():allNames.filter(n=>[...domains].some(d=>UNIT_GROUPS[d]?.includes(n)));
  if(!proposedNames.length)throw new Error('Empty unit impact candidate');
  const names=profile==='selective'?proposedNames.slice():allNames.slice();
  const domainList=[...domains].sort(),reason=[...new Set(reasons)].sort().join(',')||(profile==='full'||profile==='nightly'?'explicit-full':profile==='shadow'?'shadow-full':'reviewed-impact');
  return {profile,mode:names.length===allNames.length?'full':'selective',reason,domains:domainList,names,proposedNames,manifestHash:hash(names),proposedHash:hash(proposedNames),catalogHash};
}

// The stored receipt cannot substitute a different selection, profile, order or catalog.
export function validateUnitPlanReceipt(receipt,expected){
  if(JSON.stringify(receipt?.unitPlan)!==JSON.stringify(expected)||receipt?.config?.unitPlanHash!==hash(expected)||receipt?.config?.unitHash!==expected.manifestHash)throw new Error('stale or incomplete unit impact plan');
  return true;
}
