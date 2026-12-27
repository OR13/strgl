# STRGL

**Two living towns. One river. Endless rivalry.**

STRGL is a pixel-art fantasy strategy game you can play or simply watch. Good and Evil build their own villages, gather resources, recruit armies and clash across a procedurally generated river valley. Guide either faction's development, or let both towns tell their own story.

**[Play STRGL in your browser](https://or13.github.io/strgl/?v=0.3.2)** · [Project context](docs/context/index.md) · [MIT license](LICENSE)

**Latest playable version: 0.3.2.** Development is paused on this verified snapshot. No installation or account is required. Play on desktop or mobile, or choose **Just watch** to see both towns develop independently.

[![STRGL 0.3.2: the mountain valley, Good and Evil settlements, central duel island and sea](docs/strgl-preview.png)](https://or13.github.io/strgl/?v=0.3.2)

## The living battlefield

- **Two distinct cultures:** Good's cobbled streets, gardens, friendships and radiant magic contrast with Evil's tribal huts, fungal woods, fighting pits and shadow magic.
- **A working economy:** villagers mine, harvest, hunt, fish, trade, construct and repair. Research unlocks buildings, military specialties and upgrades; the towns grow along routes their own workers make.
- **Growing defenses:** workers spend resources to build, repair and rebuild Good’s stone curtain walls and Evil’s wooden palisades, leaving gated routes through the expanding settlements. As the town grows, workers dismantle obsolete inner sections and construct new paid defenses farther out.
- **Heroic rivalries:** heroes gain experience, hunt neutral camps and challenge one another on the central island. Before each duel, both sides hunt, cook fresh food and share a feast. Victories unlock faction-specific god powers. Summoned archers and raised skeletons march into battle and stay alive until killed.
- **Life between battles:** horses and war boars roam beside their stables, troops practise drills, villagers socialise, animals roam and hide, and meals, storms and changing landscapes give each match its own character.
- **Land and sea:** armies cross bridges while coastal towns develop fishing docks, shipyards and naval forces.

### River valley & living towns

The evolving valley brings together mountain mining, coastal trade, hero feasts, winding streets and inhabited woodland. Art iterations focus on grounded, varied buildings and characters, natural coastlines and convincing terrain transitions. A shuffled, original faction-themed soundtrack accompanies the action.

## Play

Choose **Good**, **Evil**, or **Just watch** from the main menu. Switch sides or return to watching at any time without restarting the battle.

| Control | Action |
| --- | --- |
| Tap or click a building | Inspect its upgrades, prerequisites and costs. |
| Select an upgrade, then tap again or Confirm | Purchase it for your faction. |
| Drag, pinch, scroll wheel or arrow keys | Move and zoom around the battlefield. |
| God-power icons beneath the health statues | Select an unlocked power, then target the battlefield. |
| Menu or Escape | Pause, change speed or settings, resume or restart. |

The in-game **Guide** explains research, recruiting and heroes. Append `?seed=N` to the game URL to revisit a specific battlefield.

## Run locally

With Node.js installed (the hosted game needs no setup):

```sh
npm start
```

Open [http://localhost:8080](http://localhost:8080). No dependencies need to be installed to play, and there is no build step. The game uses bundled Three.js, WebGL and Web Audio.

## Development

Start with the [STRGL context map](docs/context/index.md), an Open Knowledge Format (OKF) bundle of game experience, faction identity, system contracts and maintenance guidance. The reference snapshot is [0.3.2](https://github.com/OR13/strgl/tree/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15).

```sh
npm test                          # deterministic game rules
npm run check:local               # local asset, syntax and browser checks
npm run test:browser              # desktop and mobile browser tests
npm run balance -- 32             # simulate AI matches
```

Browser checks require Playwright on the local Node module path. See the [release checks](tools/release/README.md) and [Ahu coordination](orchestration/README.md) for the integration workflow. Simulation and terrain generation live in `src/sim.js` and `src/map.js`; rendering and procedural models in `src/view.js` and `src/models.js`.

## License and credits

Original STRGL game source, procedural artwork and soundtrack definitions, and project documentation are available under the [MIT License](LICENSE). The [license notice is also included with the playable distribution](https://or13.github.io/strgl/LICENSE).

Terrain, characters and soundtracks are generated in the browser. Bundled third-party materials retain their own licenses: Three.js under the [MIT License](vendor/THREE-LICENSE), and the Jacquard 12 and Jersey 10 fonts under the [SIL Open Font License 1.1](fonts/jacquard-12-LICENSE) ([Jersey 10 notice](fonts/jersey-10-LICENSE)).
