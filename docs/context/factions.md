---
type: "World concept"
title: "Good and Evil"
description: "Cultural, mechanical and visual identities of the rival banks."
tags: [factions, art, magic]
sources:
  - id: rules
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/data.js
    title: "Faction descriptions and research"
  - id: models
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/models.js
    title: "Procedural building and actor art"
  - id: dress
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/dress.js
    title: "Terrain dressing"
  - id: habitat
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/habitat.js
    title: "Habitat logic"
  - id: social
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/src/social.js
    title: "Social behavior"
---

# Two cultures

Good is a habitable medieval realm: limestone, timber, heraldic blue, restrained slate and brown shingles, ivy, flowers, cobbled approaches and civil activity. Evil is a tribal dark-fantasy realm: basalt, bone, tusks, oxblood/crimson hides, stakes, hearths, fungal woodland and swamp. Distinguish material, silhouette, vegetation and everyday life, not a global tint.[^rules][^models]

| Good | Evil |
| --- | --- |
| Castle, cottage, stone curtain wall | Fortress, hide hut, timber palisade |
| Peasant, cleric, wizard, bard | Thrall, necromancer, warlock, drummer |
| Orchard, forester’s hut, bakehouse, inn | Fungus cellar, mushroom laboratory, black oven, mead hall |
| Fishing dock, shipyard, naval academy | Mudflat jetty, hulk yard, corsair academy |
| Radiance, wards, elven archers | Shadow, curse/life drain, goblin archers and risen skeletons |

Good's social fabric and Evil's off-duty nonlethal brawls are separate from sanctioned hero duels. Music and support roles are not simply renamed weapons.[^social][^rules]

## Art direction

Keep faction identifiers recognizable at game scale and zoom. A functional building should communicate its purpose through doors, equipment, silhouette and activity. Avoid generic repeated huts with recoloring. Preserve recognizable blue civic roofs and Good armory’s blue X, oxblood hides, dark fungal and willow scenery on Evil land, and local habitat changes that do not turn the harbor into land.[^models][^dress][^habitat] These are baseline visual cues, not a requirement to freeze every model.

See [geography](geography.md), [economy](settlement-economy.md), [duel and magic](combat-duels.md) and [rendering](rendering.md).

[^rules]: Faction descriptions and research.
[^models]: Procedural building and actor art.
[^dress]: Terrain dressing.
[^habitat]: Habitat logic.
[^social]: Social behavior.
