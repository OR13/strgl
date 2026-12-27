---
type: "Design direction"
title: "The living battlefield"
description: "The player experience and shared gameplay contract."
tags: [experience, gameplay]
sources:
  - id: readme
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/README.md
    title: "Project overview"
  - id: main
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/main.js
    title: "Match and input orchestration"
  - id: rules
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/data.js
    title: "Shared rules"
---

# A battle worth watching

STRGL is a pixel-art fantasy strategy game about two autonomous rivals in a living river valley. Good and Evil grow settlements, gather resources, recruit waves and contest the battlefield. Players can guide either faction or watch without issuing orders.[^readme]

- Watching and choosing a faction are modes of one ongoing match, not different games. Switching perspective does not restart the valley.
- The settlement, workers, wildlife and army tell the story. The player learns the technology graph through buildings and affects progression through choices, not routine micromanagement.
- The main menu owns the real pause boundary. An open building action ring does not pause; the Guide is read-only.[^main]
- Both cultures use shared rules and meaningful exclusive choices. Differences should read through culture, requirements, tactics, buildings and special abilities rather than hidden rule advantages.[^rules]

## How changes fit

A feature should make the valley more interesting without requiring the spectator to babysit it. Prefer understandable local behavior over invisible bonuses. Art depicts actual state: a production event, a working or ruined building, a real animal or emitted projectile. See [cultures](factions.md), [rendering](rendering.md), [economy](settlement-economy.md), [combat](combat-duels.md), [research and interaction](research-ui.md) and the [maintenance process](maintenance.md).

[^readme]: Project overview.
[^main]: Match and input orchestration.
[^rules]: Shared rules.
