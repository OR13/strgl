# STRGL

A tiny pixel-art strategy game. Two autonomous towns, Good and Evil, gather, build and send armies across a river. You choose research, or watch both AIs.

## Play locally

`npm start` then open http://localhost:8080. No install or build required.

## The war economy

Both sides display **food, gold, wood and gems**. Farms produce food and support population; workers gather wood and gold, with small gem yields from mining. Neutral bandit and troll camps sit beside the roads and reward whoever clears them, which only a hero can do: creeps fight heroes and nothing else, ordinary soldiers, towers and battle magic neither target nor wound them, and between waves a healthy hero hunts the camps on their own bank. Research spends resources on an interconnected graph. Learned production research queues a paid construction site, built by workers; only complete buildings train their associated class, paying resources and training time.

- Sword barracks: swordsmen; built automatically.
- Pike hall: pikemen, effective against cavalry.
- Archery range: archers; stable: cavalry.
- Chapel: clerics who heal; wizard tower: wizards with splash damage.
- Mill, forge, armory, arcane guild: gathering, attack, armor and magic improvements. Destroying the building removes its associated effects. Workers walk to damaged friendly buildings and repair them by spending gold and wood. They prioritize the keep, return to gathering when done or short of materials, and cannot restore destroyed structures. Masonry speeds actual repair labor rather than restoring buildings for free.

Every match lays out its own two towns from the seed: Good and Evil each get their own uneven clearing, keep, mine, halls, tavern, farms, towers and copses, with a street around every building, two clear cells before every door and every door reachable. Fairness comes from the same siting rules on both banks and a gold run of equal length; the river, bridges and roads stay mirrored. The archery range and tavern are three cells wide, with a shooting lane and a drinking yard. Each keep's gatehouse faces the battlefield and opens onto a forecourt kept clear of buildings.

The ground remembers foot traffic: grass is trodden pale, then bare, then packed; workers and soldiers on errands prefer the worn paths when it costs little extra; unused paths grow back, but a stretch kept busy as a road for a minute and a half is laid with cobbles for good. Off duty between waves, soldiers call at the buildings of their own town. Finished halls carry low street dressing: flower beds and palings for Good, bone stakes and braziers for Evil.

Soldiers waiting for the next wave drill on that forecourt, directly before the gate: one rank per class (pikes, swords, archers, clerics, wizards, cavalry), practising harmless attacks on a shared beat, shooting at straw butts, marching out and back as a block and mustering at the front before the wave leaves. A raid breaks the ranks at once.

Every finished farm keeps a pig and two chickens that wander near it, around buildings and trees.

Each town builds a tavern (mead hall) automatically, paid for and built by workers like any other building. Heroes are recruited only while it stands, one of each kind at a time. Heroes earn experience for kills (half for assists) and gain 12% health and 10% damage per level up to level 5. Between waves a hero hunts the neutral camps on their own bank, then walks to the tavern for a meal: 20 food, six seconds, 48% health, and half a minute before the next. A hero at the table sits out the wave. Without a tavern or food they recover slowly at their post.

Each side can recruit three heroes automatically when enough soldiers of the associated class have fallen: five swordsmen for Vanguard/Dreadlord (cleave and healing aura), four archers for Pathfinder/Nightstalker (triple volley), two wizards for Archmage/Doomcaller (large fireballs and meteors). Heroes require a matching completed production building, resources, population room and training time. Replacements require another set of losses.

Soldiers only attack what they can reach. Around a target each attacker claims its own position, so a wave surrounds a building or enemy instead of queueing on one spot; anyone who makes no progress gives that target up for a few seconds and picks another, and soldiers on the move file around comrades who are standing and fighting.

## Controls

Select a research node to see its requirements and costs; choose Research to purchase. Drag/pinch or wheel to move and zoom the camera. Menu contains pause, speed, follow, pixel scale, sound and new match; Resume returns to the existing match. Keyboard research shortcuts and arrow-key camera movement remain available.

`npm test` checks deterministic rules. `npm run balance -- 32` plays 32 AI matches. `npm run test:fixture` (needs Playwright) replays short seeded combat fixtures in a real browser at desktop and phone sizes. Add `?seed=N` to the URL to replay one battlefield.

Bundled: [three.js](https://threejs.org) (MIT), Jacquard 12 and Jersey 10 fonts (OFL).
