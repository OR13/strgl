# Ahu coordination

The game is a public static project. Keep local Ahu/Maya journals, model session transcripts, private prompts, tool credentials and screenshots out of this repository. Commit only reusable task specifications, public documentation, deterministic tests and source changes. Keep working checkouts separate from the release branch.

The example `review-plan.json` is a read-only two-stage review with a producer and an independent consumer. Ahu should pass an exact revision/attempt/result digest between them. A consumer cannot treat a timed-out, rejected or invalid producer result as evidence. A completed review is not publication approval.

From a clean **local checkout** with Ahu and the named ACP harnesses configured:

```sh
ahu maya iterate orchestration/review-plan.json /tmp/strgl-review-001
```

Use a new run directory for each invocation, outside the repository. Choose available models from the authenticated local harness. No credentials, personal paths, live account IDs or per-user tool settings belong in these files.

For implementation, give each feature worker a separate branch/worktree with bounded scope, actual source commits and targeted test evidence. Integrate only after reviewing real changes; if a worker returns a malformed result, inspect the actual diff and use an explicit recovery task rather than forging a receipt. Run the release-hygiene check, rule suite and the appropriate desktop/mobile browser fixtures against one immutable candidate before publishing.
