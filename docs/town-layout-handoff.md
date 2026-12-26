# Town layout handoff

State of the seeded town work and how to bring in the next buildings. Map scale is unchanged: `W = 64, H = 37`.

## How a town is laid out (`src/map.js`)

- `makeLayout(seed)` draws each town on its own, both in Good's frame. Evil's town comes from its own dice
  (`sideSeed(seed, 1)`), with doors drawn toward -y, and is then turned half a circle onto the east bank.
- Fairness: both towns meet the same rules, and Evil is redrawn (up to 80 tries) until its keep-to-mine walk is
  within one cell of Good's. `layout.walk` records both.
- Clearing: `townShape` is wider than before (x radius 15.5, y radius 15.4 to 16.4, centre jittered per town),
  clipped at `TOWN.edge` = 25 (buildings stay at `x + w <= 25` in Good's frame). Camps are at x = 25.5, the river's
  nearest bank is about x = 26.4, so there is no room to push further east without moving camps.
- Order: keep and forecourt, mine, soldiers' halls (`barracks` x2, `stable`, `pikehall`), the `range` toward the
  front flank, civic (`tavern`, `mill`, `temple`, `academy`, `forge`, `armory`, `guild`), reserved ground,
  towers, farms, then copses in whatever ground is left.
- Doorsteps: every building wider than one cell keeps `TOWN.apron` = 2 cells clear straight out from the middle
  of its south wall (both middle columns for even widths). No footprint or copse may cover one.
- Check at generation: every open cell reachable from the forecourt with every site (reserved included) built,
  both faces of every site reachable, mine walk 5 to 12 cells.

## Reserved plot keys

`RESERVED = { lodge: {w:3,h:2}, musichall: {w:3,h:2} }`. Each town's `layout.plots[s].lodge[0]` and
`.musichall[0]` hold a sited, reachable, tree-free, doorstep-clear footprint in that side's own frame.

- `lodge`: out toward the forest edge, 9 to 18 cells from the keep.
- `musichall`: 3 to 7 cells from the tavern.

They are not in `PLOTS`, so the AI, `plotMask` and the plot tests ignore them. To bring one in:

1. Add a `BUILDINGS` entry with the same `w`/`h` (or change `RESERVED` and re-run the layout tests).
2. Move the key from `RESERVED` into `SLOTS` in `map.js` (count 1); `PLOTS` then picks it up.
3. Add names in `buildingNames`, a model case in `drawBuilding`, an AI `want` rule and a tech link if needed.
4. Run `ONLY="lays out" node tools/test.mjs` and `ONLY=river node tools/test.mjs`.

## Traffic, wear and cobbles (`src/sim.js`)

- `WEAR`: wear grid at 2 x 2 per cell, raised only by distance actually walked. `tread` is re-read every 4 s
  (0 grass, 1 path, 2 road). Workers, errands and meals route on a field where trodden cells cost a little less.
  Marching and fighting use the plain field.
- Cobbles: a cell whose net road-level time reaches `WEAR.pave` = 90 s is set in `sim.paved` for good and stays
  `tread = 2`. Open ground only. The view draws cobbles where the wear texture reads full (paved cells are uploaded
  as 255, worn earth tops out at 246).
- Every value is deterministic per seed and has its own dice, so the battle does not change.

## Cosmetic only

- `streetProps` in `models.js`: low props beside the side walls of finished halls, never in front of a door,
  under knee height. Not seen in a browser this pass.
- New 3 x 2 models for `range` and `tavern`. Not seen in a browser this pass.

## Not done

- Weather (Grok item 5) and grayscale faction silhouettes (item 4) are out of scope here.
- Wear texture upload is the whole 128 x 74 grid every 0.5 s of sim time, not dirty patches only. It is small.
- No browser, phone or pixel-scale check of the new models, props, cobbles or wider clearing.
