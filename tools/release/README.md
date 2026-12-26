# STRGL release checks
Local preflight only, no automatic push/deploy. Run from a clean, committed candidate descended from the last verified main:
```
node tools/release/check.mjs preflight FULL_VERIFIED_BASE_SHA /tmp/strgl-release-evidence
node tools/release/check.mjs live /tmp/strgl-release-evidence/FULL_CANDIDATE_SHA/receipt.json https://or13.github.io/strgl/ FULL_CANDIDATE_SHA FULL_VERIFIED_BASE_SHA
node tools/release/smoke.mjs https://or13.github.io/strgl/ /tmp/strgl-live-smoke android EXPECTED_VERSION FULL_CANDIDATE_SHA
node --test tools/release/gate.test.mjs tools/release/security.test.mjs
```

Keep evidence in a private directory controlled by the verifier. Live verification requires the original unit and per-suite/device check.json and output.log alongside the receipt. The verifier derives each job key from the candidate, base, runtime configuration and job identity, checks the log digest and reparses completion. A writer with access to the entire evidence directory can replace evidence.

For releases 0.2.12 and later, preflight requires the exact versioned asset list, including the reviewed 0.2.14 naval, habitat and music-selector modules. Update that list during integration if additional reviewed runtime assets are needed. CI compares the staged tree and generated marker against committed bytes before upload.

During the unit run, preflight also schedules browser-test, browser-townlife, drill-fixture, fixture-test, orb-hud-test, radial-test, music-test, economy-fixture, social-fixture, browser-wildlife, fishing-fixture and god-powers-test once each on desktop and Android emulation. Music previews run once separately. Browser jobs run on two bounded workers using ephemeral loopback ports and record the build reported by the running browser. A candidate lock serializes preflight and successful jobs can be reused for the same verification inputs. Remove a stale lock only after confirming the owner has stopped.

Run all 25 browser jobs against the final combined candidate after research, menu options, pet and weather integration. Both device profiles must pass keep picking, radial purchase, pause, overview, resume and layout checks.

Preflight also checks every newly reachable outgoing commit tree, not only the tip and deployed artifact. This catches private files added and later deleted. Findings are classified without printing paths or contents.

The CPU-only deterministic unit suite runs concurrently with at most two isolated browser workers. Every required result must pass before publication; independent evidence is retained even on a failed check.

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
