# STRGL release checks
Local preflight only, no automatic push/deploy. Run from a clean, committed candidate descended from the last verified main:
```
node tools/release/check.mjs preflight FULL_VERIFIED_BASE_SHA /tmp/strgl-release-evidence
node tools/release/check.mjs live /tmp/strgl-release-evidence/FULL_CANDIDATE_SHA/receipt.json https://or13.github.io/strgl/ FULL_CANDIDATE_SHA FULL_VERIFIED_BASE_SHA
node tools/release/smoke.mjs https://or13.github.io/strgl/ /tmp/strgl-live-smoke android EXPECTED_VERSION FULL_CANDIDATE_SHA
node --test tools/release/*.test.mjs
```

Keep evidence in a private directory controlled by the verifier. Live verification requires the original unit and per-suite/device check.json and output.log alongside the receipt. The verifier derives each job key from the candidate, base, runtime configuration and job identity, checks the log digest and reparses completion. A writer with access to the entire evidence directory can replace evidence.

For releases 0.2.12 and later, preflight requires the exact versioned asset list, including the reviewed 0.2.14 naval, habitat and music-selector modules. Update that list during integration if additional reviewed runtime assets are needed. CI compares the staged tree and generated marker against committed bytes before upload. MIT-declared candidates also require the root game LICENSE in the staged artifact; bundled Three.js and font notices remain separately required. Historical candidates without a game license declaration retain their previous manifest.

During the unit run, preflight also schedules browser-test, browser-townlife, drill-fixture, fixture-test, orb-hud-test, radial-test, music-test, economy-fixture, social-fixture, browser-wildlife, fishing-fixture and god-powers-test once each on desktop and Android emulation. Music previews run once separately. Loading and packed-hero fixtures are dedicated multi-viewport jobs, and the mage-summon fixture runs on both devices. Browser jobs run on two bounded workers using ephemeral loopback ports and record the build reported by the running browser. A candidate lock serializes preflight and successful jobs can be reused for the same verification inputs. Remove a stale lock only after confirming the owner has stopped.

Run all 29 browser jobs against the final combined candidate after research, menu options, pet and weather integration. Both device profiles must pass keep picking, radial purchase, pause, overview, resume and layout checks.

Preflight also checks every newly reachable outgoing commit tree, not only the tip and deployed artifact. This catches private files added and later deleted. Findings are classified without printing paths or contents.

The CPU-only rules run in four bounded, independent Node workers (set `STRGL_RULE_WORKERS=1` through `4` to limit CPU use) concurrently with at most two isolated browser workers. Each worker receives an exact test name, never a substring; tests use fresh processes and the queue assigns every discovered name exactly once. `npm test` uses the same strict runner. The exact frozen candidate supplies the test-name manifest; the receipt records its hash and live verification independently derives it again. Duplicate, missing, unexpected or failed results block publication, as does an interrupted or timed-out worker. The unchanged 600-second preflight deadline applies to the whole unit job, not each child. Independent evidence is retained even on a failed check.

## Short developer loop

Run `npm run check:local` against the active checkout. It checks the exact reviewed
runtime asset list, release hygiene, module syntax, and real Chrome startup,
spectator mode, pause and resume at desktop and Android sizes. Use
`npm run check:local -- desktop` for single-device debugging. It does not
write a release receipt, use the final receipt cache, or authorize a push.
Playwright must be discoverable on the existing local Node module path.
For gameplay jobs, run relevant rule-name filters using
`node tools/test.mjs "test name fragment"` and the focused fixture assigned to
the change. Run the unfiltered rule suite and full immutable preflight once,
after integration, not for every small visual adjustment. Final validation
still checks every device, full rule suite, every job receipt and every
deployed byte; never replace that validation with the developer smoke.

## Browser experience matrix (opt-in affected pilot)

`browser-experiences.json` is the canonical full gate job and named evidence
registry, including the Android-only radial pinch, four rendered score previews,
both instrument checks and the two-score comparison. Each frozen fixture emits
its completed scenario names; counts alone no longer qualify. The matrix and
its evidence contracts are hashed into the v9 job configuration. Live checks
load the registry from the exact candidate archive, derive changed paths from
Git (NUL-separated, including both rename endpoints), then reparse job logs
against exactly the required jobs. Older gate receipts cannot be reused.

```
node tools/release/check.mjs plan FULL_VERIFIED_BASE_SHA shadow
node tools/release/check.mjs plan FULL_VERIFIED_BASE_SHA nightly
node tools/release/check.mjs plan FULL_VERIFIED_BASE_SHA selective
```

Full and nightly retain **all 29 jobs**. Shadow records the proposed affected
set while running the full gate. Selective is explicit opt-in, always retains
real desktop and Android startup, Watch, input and research fixtures and
dedicated loading/hero layouts, and adds every mapped affected domain. Shared
renderer, map, simulation, data, unknown paths, test/gate/hygiene and manifest
changes widen to full. A strictly byte-for-byte version-only package update
and matching HTML cache query replacements are mechanical exceptions; exact
regular-file modes and both committed blobs must match. Real manifest or
HTML changes widen to full. A narrow shore change adds coastal/fishing/wildlife
fixtures; audio/HUD changes add complete affected audio/combat/input suites.

Selective preflight requires a distinct ancestor whose complete committed
runtime manifest (including release marker) matches the canonical public site
both before and after testing. A caller must independently name the same base,
candidate, and profile at live verification; required, skipped, changed and
mechanical IDs are rederived from frozen candidate code and actual Git diff.
A stale public base, mismatched profile or incomplete job evidence fails closed. The same exact delta also derives the named unit impact plan; both plans and hashes are bound into local and live receipts.

```
node tools/release/check.mjs preflight FULL_VERIFIED_BASE_SHA OUTSIDE_DIR selective
node tools/release/check.mjs live OUTSIDE_DIR/FULL_CANDIDATE_SHA/receipt.json https://or13.github.io/strgl/ FULL_CANDIDATE_SHA FULL_VERIFIED_BASE_SHA selective
```

For the hosted gate, the STRGL_IMPACT_PROFILE repository variable defaults to full when unset. Manual dispatch, unknown profiles and shared changes do not silently narrow coverage; set the variable to selective only after the pilot is proven.

This is an opt-in candidate pilot; **do not use selective publication until
paired full/shadow evidence establishes parity.** No profile confers permission
to publish. Stage checks, hosted exact rules and live byte verification remain
unchanged by browser selection. Standalone naval play, menu-shuffle, Watch
development/speed and natural summon tools still need explicit mapped
integration before claiming those separate experiences as browser coverage.
Retain dedicated adverse cases, real audio durations and device-specific
gestures; no speedup claim follows from the planner alone.
