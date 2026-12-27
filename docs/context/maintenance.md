---
type: "Playbook"
title: "Maintenance and release evidence"
description: "The narrow, evidence-led workflow for preserving the game universe."
tags: [maintenance, verification, release]
sources:
  - id: release
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/tools/release/README.md
    title: "Release preflight and live verification"
  - id: orchestration
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/orchestration/README.md
    title: "Parallel Ahu coordination"
  - id: pkg
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/package.json
    title: "Local checks"
  - id: baseline
    resource: https://github.com/OR13/strgl/blob/181d21bed0f2e04c760bec2ba431ea055d9dabc2/README.md
    title: "Project overview"
---

# Use this context map

Start from [experience](experience.md), then read the linked subsystem. This is a durable semantic map, not a changelog, full source dump, balance table or task journal. Pinned sources record the reference revision. Read current source before relying on any behavior or quantity; update affected concepts when semantics change, not for every tuning commit.

## Maintenance loop

1. Scope work to an isolated candidate and disjoint source areas. A plan or model review is not a completed patch. Keep evidence for actual changes and independent checks; never manufacture receipts.[^orchestration]
2. Preserve [cultures](factions.md), [rendering contracts](rendering.md) and [gameplay boundaries](experience.md). Keep documentation and implementation synchronized.
3. Run focused deterministic fixtures and quick real-browser checks using [experience-led testing](experience-testing.md). Integrate once, then validate the exact immutable release candidate through the full approved preflight. The quick smoke check does not authorize publication.[^release]
4. Verify desktop and Android layout, actual interactions, performance, runtime asset mapping/version and deployed bytes/visible version from that same approved candidate. Keep only reusable docs, tests and source in the public repo; no private prompts, model transcripts, credentials, personal paths or raw evidence.[^release][^orchestration]

## Scope

Derived from the 0.2.28 baseline during maintenance planning following separate 0.2.29 art work. Intended for the next maintenance release; it does not claim the in-flight art was published or that game tests were rerun solely for these notes. Keep future design intentions distinct from baseline behavior.

The playable site is [STRGL](https://or13.github.io/strgl/). Use the current release-check documentation for commands rather than duplicating them here.

[^release]: Release preflight and live verification.
[^orchestration]: Parallel Ahu coordination.
