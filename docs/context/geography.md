---
type: "World concept"
title: "The river valley"
description: "Seeded geography, lanes, settlements, wilderness and coastline."
tags: [world, terrain, layout]
sources:
  - id: map
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/map.js
    title: "Map and layout generator"
  - id: ordered-path
    resource: https://github.com/OR13/strgl/blob/78773bf956efd91f0958908fd0af21871d153e9e/src/map.js
    title: "Shared ordered first-hit path search"
  - id: habitat
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/habitat.js
    title: "Habitat placement"
  - id: shore
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/shore.js
    title: "Shore geometry"
  - id: ocean
    resource: https://github.com/OR13/strgl/blob/71a0a73df9511fd0e41bd216f85a864d062cdf97/src/view.js
    title: "Ocean breaker packets and tidal shading"
  - id: dress
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/dress.js
    title: "Dressing and clearance"
  - id: layout
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/mining-layout-test.mjs
    title: "Mining layout regression"
---

# Geographic reading

The valley runs from a northern alpine source and rocky drops past mountains and side-range mines, through a winding river dividing the independently seeded towns, to the southern estuary and sea. Its central island contains the sanctioned duel arena, spectator terraces, grazing ground and a backwater. Roads and bridges mediate crossings; the ruined low-road bridge is an intentional permanent break, not a repairable crossing.[^map]

Good and Evil are opposite banks of the same world. Their identities follow real river divides and habitats. Use signed shore distance and actual map masks for beaches, water, marshes, woods and shoreline life. Don't draw a decorative land panel over navigable water.[^shore][^habitat] In the sea, one shoreline-aligned irregular crest should travel from deep water through shallows, wash over wet sand or mud, and retreat. Keep Good surf blue-teal and golden sand, Evil sickly green and muddy, and rock contacts distinct. This is visual run-up, not a change to physical navigation.[^ocean]

## Layout invariants

- A seed determines the map and each independently generated town. Equivalent rules and comparable resource walks preserve fairness without making the towns identical.
- Lots, farms, pasture, doors and approaches are real spatial constraints. Preserve entrances and the forecourt when improving structures or dressing.
- Mountain mines and quarries must have accessible physical mouths. Crags and trees cannot block approaches. Forest and rural details should form contiguous habitats, not isolated decoration.[^layout][^dress]
- Ports, boardwalks and piers belong to real shoreline and water access. Arena and bridge decks retain their own support planes.
- Unweighted first-hit cardinal searches share one helper; callers own their original source order, legal steps, goal/depth rules and neighbor order (including seeded rotation). Do not substitute it for weighted or eight-way navigation, scored wildlife searches, or other distinct algorithms.[^ordered-path]

See [settlement growth](settlement-economy.md), [naval systems](naval.md), and [rendering](rendering.md).

[^map]: Map and layout generator.
[^ordered-path]: Shared ordered first-hit path search.
[^habitat]: Habitat placement.
[^shore]: Shore geometry.
[^ocean]: Ocean breaker packets and tidal shading.
[^dress]: Dressing and clearance.
[^layout]: Mining layout regression.
