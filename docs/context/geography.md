---
type: "World concept"
title: "The river valley"
description: "Seeded geography, lanes, settlements, wilderness and coastline."
tags: [world, terrain, layout]
sources:
  - id: map
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/map.js
    title: "Map and layout generator"
  - id: habitat
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/habitat.js
    title: "Habitat placement"
  - id: shore
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/shore.js
    title: "Shore geometry"
  - id: dress
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/dress.js
    title: "Dressing and clearance"
  - id: layout
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/tools/mining-layout-test.mjs
    title: "Mining layout regression"
---

# Geographic reading

The valley runs from a northern alpine source and rocky drops past mountains and side-range mines, through a winding river dividing the independently seeded towns, to the southern estuary and sea. Its central island contains the sanctioned duel arena, spectator terraces, grazing ground and a backwater. Roads and bridges mediate crossings; the ruined low-road bridge is an intentional permanent break, not a repairable crossing.[^map]

Good and Evil are opposite banks of the same world. Their identities follow real river divides and habitats. Use signed shore distance and actual map masks for beaches, water, marshes, woods and shoreline life. Don't draw a decorative land panel over navigable water.[^shore][^habitat]

## Layout invariants

- A seed determines the map and each independently generated town. Equivalent rules and comparable resource walks preserve fairness without making the towns identical.
- Lots, farms, pasture, doors and approaches are real spatial constraints. Preserve entrances and the forecourt when improving structures or dressing.
- Mountain mines and quarries must have accessible physical mouths. Crags and trees cannot block approaches. Forest and rural details should form contiguous habitats, not isolated decoration.[^layout][^dress]
- Ports, boardwalks and piers belong to real shoreline and water access. Arena and bridge decks retain their own support planes.

See [settlement growth](settlement-economy.md), [naval systems](naval.md), and [rendering](rendering.md).

[^map]: Map and layout generator.
[^habitat]: Habitat placement.
[^shore]: Shore geometry.
[^dress]: Dressing and clearance.
[^layout]: Mining layout regression.
