---
type: "Game system"
title: "Naval and coastal systems"
description: "The naval branch, fishing and connected shoreline gameplay."
tags: [naval, coast, economy]
sources:
  - id: data
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/data.js
    title: "Naval research prerequisites"
  - id: naval
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/naval.js
    title: "Fleet simulation"
  - id: map
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/map.js
    title: "Ports and water masks"
  - id: coast
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/coastal-view.js
    title: "Coastal scene renderer"
  - id: test
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/naval-core-test.mjs
    title: "Naval rules fixture"
---

# Sea is part of the valley

Fishing and transport connect the economy to river and estuary. Bank fishers gather real catch; fishing research unlocks the dock, shipyard, naval academy and warship research. Finished facilities, fleet/cost limits and prerequisites determine which craft may build and operate.[^data]

Naval state owns fishing boats, trading boats and warships, queues, water movement, trade, damage and target selection. Water offers a combat front and bridge-approach control; it should not trivialize land warfare or become disconnected decoration.[^naval]

Each bank has real coastal plots. Docks, shipyards, piers and boardwalks must match actual shore access, support and movement/launch paths. Boats are distinctive faction-specific vessels mounted to water, not terrestrial actors. Preserve harbor navigability when dressing swamps or coastal habitat; do not solve art issues by changing water/bridge masks.[^map][^coast]

Verify actual fleet queues, fishing/trade delivery, warship availability, shore/bridge interactions and visible mounting. See [geography](geography.md), [economy](settlement-economy.md), [rendering](rendering.md) and [combat](combat-duels.md).

[^data]: Naval research prerequisites.
[^naval]: Fleet simulation.
[^map]: Ports and water masks.
[^coast]: Coastal scene renderer.
