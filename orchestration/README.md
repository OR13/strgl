# Ahu coordination

The game is a public static project. Keep local Ahu/Maya journals, model session transcripts, private prompts, tool credentials and screenshots out of this repository. Commit only reusable task specifications, public documentation, deterministic tests and source changes. Keep working checkouts separate from the release branch.

The example `review-plan.json` is a read-only two-stage review with a producer and an independent consumer. Ahu should pass an exact revision/attempt/result digest between them. A consumer cannot treat a timed-out, rejected or invalid producer result as evidence. A completed review is not publication approval.

From a clean **local checkout** with Ahu and the named ACP harnesses configured:

```sh
ahu maya iterate orchestration/review-plan.json /tmp/strgl-review-001
```

Use a new run directory for each invocation, outside the repository. Choose available models from the authenticated local harness. No credentials, personal paths, live account IDs or per-user tool settings belong in these files.

For implementation, give each feature worker a separate branch/worktree with bounded scope, actual source commits and targeted test evidence. Integrate only after reviewing real changes; if a worker returns a malformed result, inspect the actual diff and use an explicit recovery task rather than forging a receipt. Run the release-hygiene check, rule suite and the appropriate desktop/mobile browser fixtures against one immutable candidate before publishing.

## Fast parallel development

1. Split a batch into independent features with disjoint source ownership and a concrete, testable acceptance criterion. Use Ahu to coordinate dependencies; dispatch ready tasks together across available, authenticated harnesses. Verify the advertised model and execution mode before spending a task's time budget.
2. For a feature requiring a design decision, ask the harness for a narrow plan or proposed patch with a bounded deadline. A plan is not an implementation. Keep validated plan receipts separate from actual committed source and test evidence. Never widen permissions to recover a failed task.
3. Reassign or retry only the failed task, using the completed peer results and the exact current base. Do not restart a successful parallel batch or run conflicting writers on the same files. Retain reusable context, not private transcripts or credentials.
4. Run the feature's focused deterministic fixture before integration. Check the reviewed runtime asset list early, then run `npm run check:local` for a quick real desktop/Android startup and interaction check. This typically takes tens of seconds, not the several minutes needed for all release jobs.
5. Integrate reviewed commits into the candidate, resolve semantic interactions, and run the full exact release preflight once on the immutable combined candidate. Never replace the final gate with the short smoke check. A failed assertion must be understood as either a genuine regression or an intentionally superseded requirement before correcting it.

In retrospectives, compare completed versus failed tasks, time to accepted output, overlap between independent jobs, and time spent in integration, repeated checks, and publishing. Prioritize removing duplicated work and invalid dispatches rather than relaxing correctness or increasing model spend indiscriminately.
