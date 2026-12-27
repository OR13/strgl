---
okf_version: "0.3"
title: STRGL context map
description: A linked map of STRGL’s world, game systems, visual identity, and maintenance safeguards.
license: MIT
---

# The living game

STRGL is a living fantasy strategy simulation. The [README](../../README.md) explains how to play; this map explains why the game works the way it does.

**Reference release: 0.3.2**, [verified playable revision](https://github.com/OR13/strgl/tree/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15) (27 December 2026). The concepts below describe the released game, not a backlog or promise of future features. Development is paused at this snapshot. Read current source before making a change.

Start with [experience](experience.md) and [factions](factions.md) for design intent. For a code change, follow the relevant subsystem links and the [maintenance](maintenance.md) and [testing](experience-testing.md) contracts. Each concept points to specific source files.

## Contexts

* [The living battlefield](experience.md) - The player experience and shared gameplay contract.
* [Good and Evil](factions.md) - Cultural, mechanical and visual identities of the rival banks.
* [The river valley](geography.md) - Seeded geography, lanes, settlements, wilderness and coastline.
* [Settlement and economy](settlement-economy.md) - Real workers, paid construction, production, roads and growing defenses.
* [Combat, heroes and summons](combat-duels.md) - Ordinary warfare, sanctioned duels, feasts, magic and summoning boundaries.
* [Research, controls and HUD](research-ui.md) - The authoritative research graph and player-facing interaction boundaries.
* [Naval and coastal systems](naval.md) - The naval branch, fishing and connected shoreline gameplay.
* [Rendering, elevation and performance](rendering.md) - How procedural pixel art stays grounded, deterministic and fast.
* [Maintenance and release evidence](maintenance.md) - The narrow, evidence-led workflow for preserving the game universe.
* [Experience-led testing](experience-testing.md) - Shared game witnesses, focused feedback and exact-candidate release checks.

## Format

This directory is an [Open Knowledge Format v0.3](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md) bundle. Each concept has YAML frontmatter, Markdown links and source provenance. Relative links are internal; pinned GitHub source links refer outside the bundle.
