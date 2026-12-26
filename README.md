# STRGL

A tiny pixel-art strategy game. Two autonomous towns, Good and Evil, gather, build and send armies across a river. You choose research, or watch both AIs.

## Play locally

`npm start` then open http://localhost:8080. No install or build required.

## The war economy

Both sides spend **food, gold, wood and gems**; a faction's counts are shown on its research screen. Farms produce food and support population; workers gather wood and gold, with small gem yields from mining. Neutral bandit and troll camps sit beside the roads and reward whoever clears them, which only a hero can do: creeps fight heroes and nothing else, ordinary soldiers, towers and battle magic neither target nor wound them, and between waves a healthy hero hunts the camps on their own bank. Research spends resources on an interconnected graph. Learned production research queues a paid construction site, built by workers; only complete buildings train their associated class, paying resources and training time.

- Sword barracks: swordsmen; built automatically.
- Pike hall: pikemen, effective against cavalry.
- Archery range: archers; stable: cavalry.
- Chapel: clerics who heal; wizard tower: wizards with splash damage.
- Mill, forge, armory, arcane guild: gathering, attack, armor and magic improvements. Destroying the building removes its associated effects. Workers walk to damaged friendly buildings and repair them by spending gold and wood. They prioritize the keep, return to gathering when done or short of materials, and cannot restore destroyed structures. Masonry speeds actual repair labor rather than restoring buildings for free.

A town has **one of each building**, standing or under construction; only farms and watchtowers repeat. A destroyed building may be built again at full price.

**Recruitment gets dearer.** Every 6 soldiers or heroes a town recruits raise the price of its next by 10% (gold, wood, food and gems, rounded up), to at most two and a half times the base price. Workers always cost the base price, and a town with fewer than six at work holds back a worker's price and bed before training any soldier.

**A small, mixed army.** A town may have at most 14 ordinary soldiers alive or in training, counted in bodies (a rider is one body, though they take two beds), and no class may fill it: at most 4 swordsmen, 3 pikemen, 3 archers, 2 clerics, 2 wizards and 2 cavalry (`ARMY_CAPS`). While a class the town can train right now (its building finished) has nobody at all, the last free places are held for it, one each; a class whose building is missing, unfinished or destroyed holds nothing back. Soldiers in training count. Heroes are outside this count, one of each kind; workers have their own cap of 10, counting those marching with a wave and the one in training. Farms still decide how many beds there are. The research screen shows each class's count, cap and current price. The research screen lists what each class costs right now; that figure is what is debited.

Up to two workers (a fifth of those at work, never leaving fewer than six) march out with each wave. They keep close to its soldiers, hack at the buildings those soldiers attack, can be shot and cut down like anyone, walk home if their escort falls, and are retrained at the keep at the usual price. Watchtowers deal 26 damage a shot (36.4 with Watchtowers research), with 520 base health.

The **hunting lodge** (Evil: hunting den) is researched like any production building, then paid for and raised by workers on its own plot (`PLOTS.lodge`); its door faces south onto a cell kept clear (`BUILDINGS.lodge.door`). `sim.hasLodge(side)` is true only while a finished lodge stands, and villagers hunt only while it is: no hunter sets out before the lodge is finished, and when it falls the hunt is called off (meat already on a hunter's back is still carried to the fire, nothing more is shot or butchered) until the town has paid for and rebuilt it.

Soldiers waiting for the next wave drill on the road before their keep: one rank per class (pikes, swords, archers, clerics, wizards, cavalry), practising harmless attacks on a shared beat, shooting at straw butts, marching out and back as a block and mustering at the front before the wave leaves. A raid breaks the ranks at once.

Every finished farm keeps two or three animals that wander within a few steps of it, around buildings and trees: Good farms keep only chickens, Evil farms only pigs.

Deer and rabbits live in the woods on each bank: a fixed, seeded population that grazes the forest verge, bolts from anyone who comes near and stands hidden under the trees until it is quiet. Birds perch in the treetops and come down to forage; fish patrol the river and leap over open water. The woods carry only what the trees left standing support. Young are born beside a mother; a bank hunted out is restocked only by the odd wanderer walking in from the map edge.

A town with a finished hunting lodge that is short of food (less than 30 plus 6 per head in store) and has eight or more workers sends one out with a bow. The hunter stalks a grown animal on their own bank, shoots (two arrows for a deer, one for a rabbit; a running target is missed), butchers the carcass and carries up to 12 meat home to a cooking spit: a fire set up for 8 wood beside one of the town's buildings. A spit holds 24 raw meat and turns it into food at 0.6 a second while there is wood to burn. Game deep in the forest cannot be reached, hunters never touch the neutral camps, and meat left lying spoils.

Each town builds a tavern (mead hall) automatically, paid for and built by workers like any other building. Heroes are recruited only while it stands, one of each kind at a time. Heroes earn experience for kills (half for assists) and gain 12% health and 10% damage per level up to level 5. Between waves a hero hunts the neutral camps on their own bank, then walks to the tavern for a meal: 20 food, six seconds, 48% health, and half a minute before the next. A hero at the table sits out the wave. Without a tavern or food they recover slowly at their post.

Each side can recruit three heroes automatically when enough soldiers of the associated class have fallen: five swordsmen for Vanguard/Dreadlord (cleave and healing aura), four archers for Pathfinder/Nightstalker (triple volley), two wizards for Archmage/Doomcaller (large fireballs and meteors). Heroes require a matching completed production building, resources, population room and training time. Replacements require another set of losses.

Soldiers only attack what they can reach. Around a target each attacker claims its own position, so a wave surrounds a building or enemy instead of queueing on one spot; anyone who makes no progress gives that target up for a few seconds and picks another, and soldiers on the move file around comrades who are standing and fighting.

## Controls

On the battlefield an angel and a demon each hold a glass orb: the liquid is that side's castle or fortress health, and the tiles beside it are the upgrades that side has learned (greyed while their building is not standing). Tap any building to open its **radial menu**: a small ring of the upgrades bought at that building (the keep sells the mill, archers, chapel and lodge; the barracks the forge; the forge armory, the field arm, drill and war mastery; and so on), with live costs, prerequisites and lock reasons. Tapping a wedge only previews it; buying takes one separate **Confirm**. The ring never pauses the battle, closes on Escape or a tap outside (that tap neither pans nor clicks anything), stays on screen at the edges, and is read-only for enemy buildings and spectators. A gold exclamation mark floats over your building only while one of its upgrades can be bought right now. A research hotkey opens the selling building's ring with that upgrade previewed and Confirm focused; B steps through your buildings. **Menu genuinely pauses**: no simulation tick (AI, waves, gathering, training) runs while it or its research overview is open, and Resume restores the exact prior speed. The overview (research graph, resources, recruitment, heroes, either faction) is inspect-only.

**Tiers and the field arm.** The chapel is cheap and early (Good clerics, Evil necromancers; both heal). After the forge each town makes one **exclusive choice** for the whole battle: **Pikemen** (cheap, double damage against cavalry) or **Cavalry** (dear, fast, durable). The forfeited option, its hall and its unit stay locked (`GROUPS` in data.js; `sim.techState` reports `excluded`, and `recruit`, `spawn`, `build` and `place` all refuse it). Military drill accepts either arm. AI towns lean to one arm on their own dice but answer enemy cavalry with pikes, and never hold both. Wizards now follow the chapel. Drag/pinch or wheel to move and zoom the camera. Menu contains pause, speed, follow, pixel scale, sound and new match; Resume returns to the existing match. Keyboard research shortcuts and arrow-key camera movement remain available.

`npm test` checks deterministic rules (`node tools/test.mjs wildlife` runs only the tests whose name contains a word). `npm run balance -- 32` plays 32 AI matches. `node tools/radial-test.mjs` (needs Playwright) checks the radial menus, exclusive choice and Menu pause at desktop and phone sizes. `npm run test:hud` (needs Playwright; predates the radial menus, still drives the old keep research screen) checks the orb HUD and two-tap research in a real browser at desktop and phone sizes. `npm run test:economy` (needs Playwright) checks the lodge, prices, wave workers and towers in a real browser at desktop and phone sizes. `npm run test:fixture` (needs Playwright) replays short seeded combat fixtures in a real browser at desktop and phone sizes. `node tools/browser-wildlife.mjs` (needs Playwright) shows the wildlife in a real browser at desktop and phone sizes. Add `?seed=N` to the URL to replay one battlefield.

Bundled: [three.js](https://threejs.org) (MIT), Jacquard 12 and Jersey 10 fonts (OFL).

### Original chiptune scores
Good uses Hearthlight (D major, 126 BPM); Evil uses Ashen Drum (E Phrygian, 140 BPM), both procedural original WebAudio. Music and sound effects are independent menu switches remembered on the device. Music begins only with a player gesture.
