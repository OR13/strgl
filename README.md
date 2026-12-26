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

Soldiers waiting for the next wave drill on the road before their keep: one rank per class (pikes, swords, archers, clerics, wizards, cavalry), practising harmless attacks on a shared beat, shooting at straw butts, marching out and back as a block and mustering at the front before the wave leaves. A raid breaks the ranks at once.

Every finished farm keeps two or three animals that wander within a few steps of it, around buildings and trees: Good farms keep only chickens, Evil farms only pigs.

Since 0.2.9 the map has ambient wildlife: deer and rabbits graze the forest verge, bolt from anyone who comes near and hide among the trees; birds perch on the tree tops, forage and fly; fish patrol the river and leap, leaving rings. The stock is seeded, capped by the trees left standing, and has no effect on the battle (it cannot be hunted yet).

Each town builds a tavern (mead hall) automatically, paid for and built by workers like any other building. Heroes are recruited only while it stands, one of each kind at a time. Heroes earn experience for kills (half for assists) and gain 12% health and 10% damage per level up to level 5. Between waves a hero hunts the neutral camps on their own bank, then walks to the tavern for a meal: 20 food, six seconds, 48% health, and half a minute before the next. A hero at the table sits out the wave. Without a tavern or food they recover slowly at their post.

Each side can recruit three heroes automatically when enough soldiers of the associated class have fallen: five swordsmen for Vanguard/Dreadlord (cleave and healing aura), four archers for Pathfinder/Nightstalker (triple volley), two wizards for Archmage/Doomcaller (large fireballs and meteors). Heroes require a matching completed production building, resources, population room and training time. Replacements require another set of losses.

Soldiers only attack what they can reach. Around a target each attacker claims its own position, so a wave surrounds a building or enemy instead of queueing on one spot; anyone who makes no progress gives that target up for a few seconds and picks another, and soldiers on the move file around comrades who are standing and fighting.

## Controls

On the battlefield an angel and a demon each hold a glass orb: the liquid is that side's castle or fortress health, and the tiles beside it are the upgrades that side has learned (greyed while their building is not standing). Tap a keep to open its research. The first tap or click on a node selects it and shows its cost and prerequisites; a second tap on the same node researches it, on your own faction only. A hotkey works the same way: the first press opens your research on that node, the second buys it. Drag/pinch or wheel to move and zoom the camera. Menu contains pause, speed, follow, pixel scale, sound and new match; Resume returns to the existing match. Keyboard research shortcuts and arrow-key camera movement remain available.

`npm test` checks deterministic rules. `npm run balance -- 32` plays 32 AI matches. `npm run test:hud` (needs Playwright) checks the orb HUD and two-tap research in a real browser at desktop and phone sizes. `npm run test:fixture` (needs Playwright) replays short seeded combat fixtures in a real browser at desktop and phone sizes. `node tools/browser-wildlife.mjs` (needs Playwright) shows the wildlife in a real browser at desktop and phone sizes. Add `?seed=N` to the URL to replay one battlefield.

Bundled: [three.js](https://threejs.org) (MIT), Jacquard 12 and Jersey 10 fonts (OFL).

### Original chiptune scores
Good uses Hearthlight (D major, 126 BPM); Evil uses Ashen Drum (E Phrygian, 140 BPM), both procedural original WebAudio. Music and sound effects are independent menu switches remembered on the device. Music begins only with a player gesture.
