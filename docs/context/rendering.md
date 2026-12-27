---
type: "Engineering contract"
title: "Rendering, elevation and performance"
description: "How procedural pixel art stays grounded, deterministic and fast."
tags: [rendering, art, performance, elevation]
sources:
  - id: view
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/view.js
    title: "Scene renderer and batch budgets"
  - id: rock-cache
    resource: https://github.com/OR13/strgl/blob/f462e36553c94b31bab40603835c145ba0d6c48a/src/view.js
    title: "Bounded immutable scenery reuse"
  - id: models
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/models.js
    title: "Procedural models and footings"
  - id: post
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/post.js
    title: "Pixelizer"
  - id: ground
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/ground.js
    title: "Shared support and picking heights"
  - id: map
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/map.js
    title: "Logical map geometry"
  - id: perf
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/art-performance.mjs
    title: "Art performance fixture"
  - id: relief
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/meadow-relief.js
    title: "Meadow relief field"
---

# Spatial truth before ornament

The scene is rendered procedurally in Three.js and pixelized as a final image. Prefer readable silhouettes, coherent materials, restrained lighting and local texture over arbitrary noise, generic gloss or oversized repeat props.[^view][^post] Preserve [Good/Evil](factions.md), actual [geography](geography.md) and game-state-driven activity.

- The logical map defines traversal, structures, shores and topology. Render-only art cannot silently change simulation paths, costs, rules or the gameplay random sequence.
- Ground support is analytic and independent of mesh. Visual relief may lift terrain; bridge/arena decks retain explicit support planes. Actors, props, footings and picking must agree with physical ground/deck. Buildings use a flat body datum and separate real door support, not an inferred roof point.[^ground][^relief]
- Maintain occlusion and scale through pan/zoom and mobile. Anchored scenery belongs on its actual surface; never place a crag at a mine portal, a hut floating off slope or foliage in navigable harbor water.[^models][^map]
- Draw actual weather, wildlife, smoke, fire, magic and world-event effects, honoring pause. Cosmetic seeded parameters remain independent of gameplay randomness.

## Performance

Use shared primitives/instancing, bounded fixed/dynamic batches and the low-resolution pixel pipeline. Prefer cached scenery, material reuse and explicit batch capacities over per-frame allocation or unbounded detail. Verify actual browser renders and performance, including desktop and phone zoom, seeded parity, root/door support, raised terrain, live effects and budget saturation.[^perf] See [maintenance](maintenance.md).

The dynamic lit-box pool reserves 14,000 instances once (8,987 requested in a naturally grown 35-minute Watch match); other shapes retain their 7,000-based limits. A saturation episode warns instead of hiding dropped parts. The maintained browser drill fixture advances seed 19 to 850 seconds in natural Watch mode and asserts that every dynamic primitive submits all requested instances. Keep both faction actors intact under late-town load; do not spend the box budget on invisible detail.

Cache only proven immutable consecutive model streams. Preserve original batch order and raw geometry/color; invalidate on map, terrain, support or relevant cell changes, and redraw normally if a capacity limit would truncate the stream. Dynamic forest, shore and civic dressing still follow their real state. Measure large frame gaps as well as average frame rate; desktop touch emulation does not establish physical handset performance.[^rock-cache]

[^view]: Scene renderer and batch budgets.
[^rock-cache]: Bounded immutable scenery reuse.
[^models]: Procedural models and footings.
[^post]: Pixelizer.
[^ground]: Shared support and picking heights.
[^map]: Logical map geometry.
[^perf]: Art performance fixture.
[^relief]: Meadow relief field.
