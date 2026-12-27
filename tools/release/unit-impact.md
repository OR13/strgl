# Unit-rule impact pilot

The exact named unit-rule manifest is independently recovered from the candidate.
The audited 192-name catalogs (including the reviewed two-name map-fixture
consolidation) are pinned in `unit-impact.mjs`. A new, removed, reordered or
renamed rule outside those pins broadens the unit plan to full; review and update
the catalog only after understanding the new rule and its dependencies.

| Exact changed source family | Proposed unit rules (current catalog) |
| --- | ---: |
| Audio / reviewed music modules | 15 (12 essential + 3 music/game contracts) |
| Menu, HUD, guide, icons, radial, CSS | 27 (essential + research/HUD contracts) |
| Models, view, terrain-art support, shore/dress, weather, visual wildlife | 45 (essential + visual/terrain/FX contracts) |
| Reviewed documentation or byte-proven mechanical release metadata only | 12 essential |
| Shared sim, map, data, main, habitat, naval, wildlife/social systems; unknown/unmapped files; changed test/gate/workflow | All 192 |

Changes union their named domains. Shared/unknown changes dominate and select all.
The explicit named groups, including actual gameplay/economy essentials, live
in `unit-impact.mjs`. Audio additionally depends on the separate audio browser
experience for actual playback. Art checks include actual model geometry and
scene batches, not just image snapshots. A narrow unit selection does not weaken
the independently determined browser matrix or any hygiene/asset verification.

Default `full` runs all; `nightly` runs all; `shadow` runs all and records the
proposed impacted manifest for comparison; `selective` is opt-in, not the pilot
default. The local gate must use the exact Git delta and verify a distinct true
previous public base before an affected release. Mechanical exemptions are only
those with an exact Git byte/mode proof from `exactDelta`—never blanket HTML or
package exemptions. Test or gate source changes are not exempt.

In the hosted workflow each of the four rule shard jobs independently reads the
trusted push event's before/after SHAs and exact Git checkout, derives the same
plan and canonical partition, and binds its evidence to the run ID, run attempt,
candidate, shard and plan digest. Manual dispatch is always full. A selective
push must independently verify *every* prior public artifact byte and release
marker against the event's exact prior commit; a canceled/failed prior publish,
missing ancestry or disallowed scope expands to full. The build job independently
repeats this derivation, verifies identity and exact starts/results/summaries
for all four logs, and fails on missing/extra/duplicate or mismatched evidence.
The workflow defaults to full while shadow parity evidence is gathered. After validation, the repository variable `STRGL_IMPACT_PROFILE` may be set to `selective`; fallback remains full for broad or unverifiable changes. Manual runs remain full. No automatic publication authority is added.
