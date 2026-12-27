---
type: "Game system"
title: "Research, controls and HUD"
description: "The authoritative research graph and player-facing interaction boundaries."
tags: [research, ui, player]
sources:
  - id: data
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/data.js
    title: "Faction graph and upgrade data"
  - id: sim
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/sim.js
    title: "Research, offers, host validation and purchases"
  - id: guide
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/guide.js
    title: "Read-only Guide"
  - id: radial
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/radial.js
    title: "Building radial interaction"
  - id: hud
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/hud.js
    title: "Health statues and hero HUD"
  - id: main
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/src/main.js
    title: "Input and pause state"
---

# Learned through the world

The data graph defines prerequisites, faction names/descriptions, exclusive choices, costs and upgrade hosts. Faction dependency overrides are real graph differences, not a separate UI-only tree. Use current data rather than duplicating exact costs, tiers or caps.[^data]

The simulation validates an owned, standing, completed host, prerequisite state, availability, cost and exclusive-choice eligibility before buying. Once a choice forfeits its rival, AI and UI respect that. Purchased research and currently active effects can differ (effects may depend on a building remaining finished).[^sim]

## Interaction contract

- Guide cards explain choices and data; they operate from the main menu and do not buy.
- Tap or click a building for its local action ring. Select and confirm/purchase, not an accidental tap; the ring doesn't pause.
- Health statues, resource/research and hero icons communicate status; power icons arm an eligible battlefield target. Mode switches, camera controls, drag, pinch and wheel should not accidentally buy or cast.
- Menu or Escape owns actual pause. Load, Guide, restart and resume retain this boundary on desktop and touch.[^main][^radial][^hud]

Verify actual selected building and action, missing prerequisites, insufficient resources, faction ownership, pause/resume and narrow mobile framing. See [experience](experience.md), [economy](settlement-economy.md), [combat](combat-duels.md) and [maintenance](maintenance.md).

[^data]: Faction graph and upgrade data.
[^sim]: Research, offers, host validation and purchases.
[^radial]: Building radial interaction.
[^hud]: Health statues and hero HUD.
[^main]: Input and pause state.
