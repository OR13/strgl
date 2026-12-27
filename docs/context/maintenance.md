---
type: "Playbook"
title: "Maintenance and release evidence"
description: "The narrow, evidence-led workflow for preserving the game universe."
tags: [maintenance, verification, release]
sources:
  - id: release
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/tools/release/README.md
    title: "Release preflight and live verification"
  - id: orchestration
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/orchestration/README.md
    title: "Parallel Ahu coordination"
  - id: pkg
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/package.json
    title: "Local checks"
  - id: baseline
    resource: https://github.com/OR13/strgl/blob/91a2bd23aed12d26bfbc30c3352e6cfabc6c7f15/README.md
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

Version 0.3.2 is the paused, verified playable snapshot. [Its deployment](https://github.com/OR13/strgl/actions/runs/52131574903) passed four hosted rule shards and the build/deploy gate; exact local verification passed 192 deterministic rules, 29 browser checks and all 50 live assets, with a live Android-emulated playtest. Separate historical measurement notes retain their original provenance. No automated experimentation or nightly test loop runs while the project is paused.

Resume only for an explicit new change. Retain the full gate for shared renderer, simulation or unknown-scope changes; use the repository's affected-scope checks for narrowly mapped work. Documentation-only updates do not change the playable release.

The playable site is [STRGL](https://or13.github.io/strgl/). Use the current release-check documentation for commands rather than duplicating them here.

[^release]: Release preflight and live verification.
[^orchestration]: Parallel Ahu coordination.
