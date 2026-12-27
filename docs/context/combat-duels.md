---
type: "Game system"
title: "Combat, heroes and summons"
description: "Ordinary warfare, sanctioned duels, feasts, magic and summoning boundaries."
tags: [combat, heroes, magic]
sources:
  - id: data
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/data.js
    title: "Troops, heroes and god powers"
  - id: sim
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/sim.js
    title: "Combat, duel and summoning implementation"
  - id: feast
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/mandatory-duel-feast-test.mjs
    title: "Mandatory duel-feast fixture"
  - id: summon
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/mage-summon-test.mjs
    title: "Mage summon fixture"
  - id: truce
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/permanent-summon-truce-probe.mjs
    title: "Permanent summon truce probe"
---

# Shared warfare

Ordinary troops recruit through appropriate finished facilities, subject to workforce and army/class constraints. Research can exclude alternate roles. Heroes have distinct roles, training conditions, experience levels, signature abilities and faction names. Neutral creatures/camps are actual world entities. The simulation defines damage, cooldowns and progression; the Guide displays rule data.[^data]

## The island ritual

The island hosts sanctioned one-versus-one hero duels. Challenge, preparation, hunt, cooked feast, seating/ceremony and fight are separate phases. Both sides must obtain and cook their own fresh hunted food; ordinary rations are not a substitute. Spectators and feast workers return to regular duties when their role ends. The truce protects the duel from ordinary warfare and siege.[^feast][^sim] A sanctioned victory unlocks faction-specific god powers; AI and player cast through the same validated target/power path. Only a successful valid cast starts cooldown; respect protected-area and civilian/animal restrictions.[^data]

## Summons are two different systems

- God-power conjurations (elven archers, goblin archers and raised skeletons) take available army space and persist until killed. Their deaths do not create ordinary loss/XP accounting. During truce, advance only to safe own-side real-land waypoints, not onto the island or through the truce.[^truce]
- Ordinary mage conjurations are temporary Good firebirds and Evil slimes. A valid summon replaces an occasional wizard/warlock attack; other attacks remain actual fireballs/hexes. Temporary creatures expire through finite lifetime/hit rules, not ordinary kills.[^summon]

Show actual projectiles, magic, summons and movement; test real ordinary mage fireballs after conjuring and real attack upgrades against the actual combat path. See [cultures](factions.md), [research](research-ui.md), [naval battles](naval.md) and [rendering](rendering.md).

[^data]: Troops, heroes and god powers.
[^sim]: Combat, duel and summoning implementation.
[^feast]: Mandatory duel-feast fixture.
[^summon]: Mage summon fixture.
[^truce]: Permanent summon truce probe.
