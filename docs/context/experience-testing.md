---
type: "Playbook"
title: "Experience-led testing"
description: "Verify player journeys with reusable deterministic witnesses, then prove the exact release."
tags: [maintenance, verification, experience, performance]
sources:
  - id: prior-rules
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/tools/test.mjs
    title: "Prior deterministic rule suite"
  - id: release
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/release/README.md
    title: "Exact candidate release verification"
---

# Test the game people experience

Start with [the living battlefield](experience.md). A test should witness a meaningful player journey, observable game behavior or necessary safety invariant, not repeat an expensive setup merely because two features have separate names.

| Experience | Representative evidence |
| --- | --- |
| Start, choose a faction, watch, resume and restart | Actual menu actions, storage and speed, pause boundary, camera and input; desktop and touch layouts, independent music/effect controls. |
| Explore a varied valley and growing town | Seeded geography, readable faction art, reachable plots, mines and camps; real paid roads, homes and construction, actual resource deliveries and no free stock. |
| Learn and guide progression | Building selection, radial interaction, paid research, exclusive branches, upgrades and visible production; ordinary and Watch modes follow their own real rules. |
| Watch warfare, social life and magic | Real matches move and end, armies obey caps, paid recruitment and replacement; both feasts precede a sanctioned duel, heroes gain earned powers, permanent summons survive until killed and mages interact correctly. |
| Explore shore and wilderness | Actual paid pier and channel, ships, fishing and trade; routes remain navigable and animals respond to their world. |
| Look and feel | Matched in-game seeded desktop/mobile views, picking, terrain and faction readability, real event effects; frame-time and long-run performance without assuming emulation proves physical handset speed. |

## Fast feedback without lost coverage

- Share pristine seeded maps where configuration and initial state are identical. Do read-only assertions first, then branch into paid, occupied, damaged or otherwise mutated fixtures. Do not share across incompatible constructor options.
- A natural match can serve several observation-only witnesses if its seed, mode, tick duration, event order, sample cadence and stopping conditions are preserved. Keep mutations and fixtures requiring distinct starting conditions independent. Check rare events, absence conditions and terminal outcomes, not just snapshots.
- Exercise real interactive browser journeys; share setup only when storage, permissions, controls and state don't leak from one scenario to another. Keep genuine long-duration audio, growth, combat and performance evidence in the full or applicable gate.
- Use focused change-aware feedback locally; unknown scope falls back to full validation. Keep representative natural Watch, ordinary, naval, permanent-summon and desktop/touch evidence. The exact candidate preflight is still required; no prior commit's receipt can authorize publication.[^release]

## Evidence and measurement

The first consolidation pilot kept the 150-seed valley, camp and lodge-door checks, including the first 12 occupied-town checks, while replacing 450 compatible pristine constructors with 150. The separate 150-seed tower fixture retained its different wildlife configuration; paid hunt and lodge lifecycle checks stayed independent.

In a same-host, single-process targeted comparison, four original rules and their candidate equivalents passed. Wall time fell from **214 to 132 seconds (38% less)**, and process CPU time fell about 40%. Both versions rejected injected inaccessible camps and obstructed lodge doors. Three previously commented-out recruitment assertions, including price escalation, wave workers and replacement hiring, were restored and passed at their original thresholds. This is tested subset evidence, not proof of faster full publication or a newer deployed build.

The broader normal-release target is **3–4 minutes** and focused-feedback target **30–45 seconds**; these remain goals, not measured results. Compare paired cold runs on the same host, tool versions, seeds, worker limits and browser configuration. Compare full wall time, actual assertions and event witnesses, failure discrimination and exact-candidate receipts before changing a release obligation. Keep the complete approved coverage available for future broader validation. Scheduled nightly checks are paused with development.

Consult [the current rules](../../tools/test.mjs), [rule runner](../../tools/rule-runner.mjs), and [maintenance safeguards](maintenance.md) before changing tests.

[^release]: Exact candidate release verification.
