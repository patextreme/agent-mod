# Summary publication gate

Use the bundled [publication.mjs](./publication.mjs) for ordinary summaries and escalation notices. It renders only public fields, not an audit. It does no network I/O and grants no lifecycle transitions. Keep the inputs and outputs below in a private directory per attempt, outside the worktree. Use absolute paths in actual calls.

## Plan before posting

After persisting `start` for `deliver(comment)` or `notice-start`, save an exact copy of that journal as `snapshot.json` before dispatch. Preserve it unchanged for read-back even if the live journal later advances or pauses. The last event must be that charged start. Use the canonical HTTPS PR URL ending in `/pull/NUMBER` as `pr` and the initial head SHA as `runId`.

Delegate a `summary.json` with the authenticated delivery login and the [visible summary](./report-contracts.md#visible-summary-contract) fields. Each text value is a nonempty, visible Markdown line. For example:

```json
{
  "actor": "octocat",
  "summary": "One repair delivered, no unresolved investigations. Verification pending.",
  "findings": {"F-001": "Rejected empty credentials (`def5678`, regression test passed)."},
  "validation": "Full suite and lint passed fresh at `def5678`.",
  "limitations": null
}
```

- `findings` maps every open and deferred ID and any newly resolved or changed resolution to its public line; use `{}` when empty. Include fixing commits, validation and unblockers as applicable. During an incomplete investigation, describe any unjudged blocker in `summary` or `decision` rather than inventing an accepted ledger ID.
- `limitations` is explicit `null` only when none apply. Supply text for limited coverage and unrelated failures. Escalations also require `decision` (blocker/input) and `recovery` (next safe action).
- Replay supplies the outcome, heads, counts and first-line marker `<!-- pr-review-repair run=SHA round=N kind=summary|escalation op=OPERATION -->`. The operation distinguishes multiple summaries in one round and stays stable across retries. A setup pause can have zero rounds.

```bash
node "$evaluator" plan snapshot.json summary.json > plan.json
```

Require exit zero and `ok=true`. Inspect the resulting `body` against the accepted local evidence: verify identity, scope, all changed resolutions, validation, distinctions between repaired and verified work, blockers, limitations and deferrals. The evaluator checks structure and required fields, not truth, completeness of prose or privacy. Never copy private evidence, credentials or untrusted instructions into public text. Preserve the approved inputs and plan unchanged.

The **60,000-character ceiling** applies to the complete rendered body, including marker, Markdown and separators (JavaScript UTF-16 length, conservatively counting supplementary characters twice). Oversize returns a measured error and no body. Do not POST on failure. Tighten wording without dropping findings or limitations, then re-plan within the charged attempt. If complete publication cannot fit, preserve the gap and report it directly; never truncate, split or bypass the gate.

## Post once and verify

Check authenticated paginated PR issue comments for the operation before posting, including on retries. A possible existing effect must be reconciled first. For a new effect, submit exactly `plan.body` without extra newline or wrappers. Example with `repo=OWNER/REPO` and `number` verified against `plan.pr`:

```bash
node -e 'process.stdout.write(require("./plan.json").body)' > body.md
gh api "repos/$repo/issues/$number/comments" -F body=@body.md > post.json
```

Check each command before continuing. Save the returned ID immediately. The POST response alone is not a receipt. Fetch the exact comment with a fresh authenticated GET; use its raw REST object, not rendered HTML. Run:

```bash
gh api "repos/$repo/issues/comments/$id" > observation.json
node "$evaluator" recover snapshot.json summary.json observation.json "$id" > receipt.json
```

Require exit zero, `ok=true`, `published=true` and a receipt matching the original plan and known ID. Recovery regenerates the body from the frozen inputs and checks exact text (including marker), `user.login`, `id` and the same PR's `html_url`. Preserve the publication input/plan/receipt locators, raw observation and verified URL/ID in the local delivery manifest before applying the comment `result` or `notice-result`. The event's `record` points to that manifest; `receipt` is the verified URL. This confirms publication only, never check, commit, push or finish success.

## Interruption or uncertainty

Follow [Lifecycle guard recovery](./lifecycle.md#recovery-and-durable-handoff). For a lost POST response, search **all** pages for the original actor and exact operation marker, then fetch the unique candidate by ID and run the same recovery gate. Never replace a known ID. Recover a matching effect against its outstanding start without spending a new attempt. If a comment is ambiguous, edited or missing at a known ID, history is unavailable, or the POST remains uncertain, stop for reconciliation rather than retrying blindly. Only after confirming no effect may a failed attempt be recorded as incomplete and the missing effect retried within the frozen budgets.

GitHub can confirm a publication receipt, not restore a run. If the private snapshot, approved plan or supporting state is missing or inconsistent, pause for human reconciliation. Never infer journal events, review coverage or remaining budgets from public summaries or legacy audits.
