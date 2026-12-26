# Town layout handoff

State of the seeded town work and how to bring in the next buildings. Map scale is unchanged: `W = 64, H = 37`.

## How a town is laid out (`src/map.js`)

- `makeLayout(seed)` draws each town on its own, both in Good's frame. Evil's town comes from its own dice
  (`sideSeed(seed, 1)`), with doors drawn toward -y, and is then turned half a circle onto the east bank.
- Fairness: both towns meet the same rules, and Evil is redrawn (up to 80 tries) until its keep-to-mine walk is
  within one cell of Good's. `layout.walk` records both.
- Clearing: `townShape` is wider than before (x radius 17.5, y radius 18.8 to 19.8, centre jittered per town),
  clipped at `TOWN.edge` = 25 (buildings stay at `x + w <= 25` in Good's frame). Camps are at x = 25.5, the river's
  nearest bank is about x = 26.4, so there is no room to push further east without moving camps.
- Order: keep and forecourt, mine, soldiers' halls (`barracks`, `stable`, `pikehall`), the `range` toward the
  front flank, civic (`tavern`, `mill`, `temple`, `academy`, `forge`, `armory`, `guild`), staffed buildings,
  towers, farms, then copses in whatever ground is left.
- Doorsteps: every building wider than one cell keeps `TOWN.apron` = 2 cells clear straight out from the middle
  of its south wall (both middle columns for even widths). No footprint or copse may cover one.
- Check at generation: every open cell reachable from the forecourt with every site built,
  both faces of every site reachable, mine walk 5 to 12 cells.

## Growth order (0.2.14)

- Town lots (`TOWN_LOTS` in `src/sim.js`: every hall and trade except farms, the lodge and towers) are laid out
  nearest first by street steps from the drill square, with a little per-town dice, so the reserved lots cluster
  round the forecourt (Good) or fighting pit (Evil) and the outskirts stay countryside.
- `Sim.build` (the only paid path, used by both the AI and the player's research) calls `claimLot`: the purchased type
  takes the free lot of its own footprint (2x2 or 3x2) nearest the square along the planned street tree
  (`streetSteps`), swapping nominal lots with the type that held it. Lots never move, so footprints, doorsteps and
  street frontage stay as validated at generation. Streets are still only laid tile by tile by worker crews.
- Watchtower plots are no longer in town: `placeTowers` (`src/map.js`) puts three near posts and three posts toward
  the bridge approaches beside the three roads, clear of camps and trails, duel stands, the riverside, every mine and
  rock pocket, on cleared ground with a cleared path to the road. The view pegs each plot. Towers are only ever paid
  for and raised by workers.
- Fishing spots use `bankHalf(y)`, so the broad reaches are fished from their real bank.

## Buildable sites

Both banks have one lodge, musicians’ hall, bakery, orchard and market plot apiece. The range hosts its workshop. The layout uses the dimensions in `BUILDINGS` for placement and doorstep clearance.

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

- Wear texture upload is the whole 128 x 74 grid every 0.5 s of sim time, not dirty patches only. It is small.
- No browser, phone or pixel-scale check of the new models, props, cobbles or wider clearing.
