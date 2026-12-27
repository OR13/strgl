---
type: "Game system"
title: "Settlement and economy"
description: "Real workers, paid construction, production, roads and growing defenses."
tags: [economy, settlement, workers]
sources:
  - id: data
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/data.js
    title: "Resources, buildings and costs"
  - id: sim
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/sim.js
    title: "Simulation jobs, transactions and construction"
  - id: civilians
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/civilians.js
    title: "Civilian roles"
  - id: walls
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/tools/wall-expansion-test.mjs
    title: "Wall expansion fixture"
  - id: eco
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/tools/economy-fixture.mjs
    title: "Economy fixture"
---

# Growth is a worker story

The shared resources are gold, wood, food (stored as grain), gems and stone. Bills of materials and current balance numbers live in the rules, not this context map. Workers move through town to mine, harvest, hunt, fish, trade, construct, repair and perform paid civic jobs.[^data][^sim]

Research enables facilities; purchase does not mean construction has finished. The AI and player use the same paid construction path. Workers claim real lots appropriate to footprints; preserve doors, paths and clearance. Repairs consume materials and labor. Homes/farms affect capacity; workers, ordinary troops and heroes have distinct recruitment constraints. AI reserves a viable workforce instead of spending every available place on soldiers.

## Living details and defenses

Traffic creates wear on actual ground. Workers route through worn paths; street crews lay paid civic street tiles using stone. Good's curtain walls and Evil's palisades are paid construction with gates/passages; growing towns dismantle obsolete inner defenses and build farther out.[^walls]

Food, markets, orchard/fungus cellar, tavern, bakery/black oven, hunting, fishing, forestry and pets should exhibit grounded activity and deliveries, not invisible economics or decorative props misrepresenting work.[^civilians]

For economy edits, verify transaction costs, job completion, blocked routes, finite harvest, reserves, repair/rebuild and AI progression against the [economy fixture](https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/tools/economy-fixture.mjs). See [geography](geography.md), [research](research-ui.md) and [naval trade](naval.md).

[^data]: Resources, buildings and costs.
[^sim]: Simulation jobs, transactions and construction.
[^civilians]: Civilian roles.
[^walls]: Wall expansion fixture.
