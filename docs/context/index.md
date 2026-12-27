---
okf_version: "0.3"
title: STRGL context map
description: A linked map of STRGL’s world, game systems, visual identity, and maintenance safeguards.
license: MIT
---

# The living game

Use this bundle to understand how STRGL’s systems and art fit together before proposing or reviewing changes. The notes are compact and derived from baseline revision 181d21bed0f2e04c760bec2ba431ea055d9dabc2; consult current implementation for changing details. See [maintenance](maintenance.md) for update guidance.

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
