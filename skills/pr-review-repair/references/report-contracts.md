# Report contracts

[Control flow](./pseudocode.md) owns timing. Keep one append-only, human-facing PR comment per summary or escalation. Never edit an earlier comment. Use the [publication gate](./publication.md) before every post and to verify every receipt, including after interruption. If posting fails, report the unrecorded state directly to the user; never invent a receipt or link.

## Private evidence

Keep the complete record in the [private local run directory](./lifecycle.md#persist-before-spending), not in PR comments. Preserve original Standards, Spec and verification reports, coverage inputs, saved outputs and evaluations, check commands/results and reuse justifications, the full finding ledger, journal and replayed state, repair ownership, delivery state and receipts. Keep prior versions and incomplete attempts. Never attach internal handoffs, logs, local paths or serialized state to the summary, even in hidden or collapsed sections.

For judgment and verification, retain each stable ID with axis provenance, severity, consequence, evidence, scope/threshold reasoning, disposition, fixing commits, resolution evidence and any unblocking input. Judge records a disposition for every finding, but only candidate repair-worthy findings and uncertain classifications receive independent validation; report-only entries keep their axis-report evidence and threshold rationale. Reconcile every prior repair ID (open or resolved), even when omitted by a fresh review; deferred and report-only entries carry forward unchanged unless fresh evidence changes their disposition. Compare with the previous verified summary's local snapshot to select new or changed work for publication.

## Visible summary contract

- State the outcome first: `verified`, `limited coverage`, `escalated`, or `In progress` for a repair delivery. Give finding counts, including unresolved investigations, and the next step. Put blockers, required decisions and recovery actions ahead of routine details.
- Show open and deferred findings and new or changed resolutions. Give one line per ID with consequence, disposition, fixing commit(s) and validation attribution as applicable. Summarize unchanged repairs by count rather than repeating the ledger. Never claim delivery for unpushed work or verification for an unverified repair.
- Report concise validation results, including skips, pending/unknown/unavailable checks, failures and material coverage limitations. Distinguish fresh and cached evidence; never label unknown or unavailable checks as green. An unrelated or environmental failure is a material limitation, never a deferral. State the closed-window limitation when verification replaced further discovery.
- Show the last completed full review SHA (or none), delivered SHA when applicable, `Rounds: n/L`, `Repair cycles: n`, deferred and report-only counts. L is the effective accepted limit; n is consumed rounds, never reset or clamped. Show zero remaining and the shortening explicitly if n exceeds L.
- Aim for 150 words for a clean round: a readability target, not a hard cap. Keep the separate [reviewer and verifier budgets](./review-scope.md) for private reports.

## Deferred findings

Deferred findings are repair-worthy *and* outside this PR's intended scope under [Repair policy](./policy.md). Give each a stable ID, consequence, file or area, why it was not repaired, and the ticket, decision or measurement that unblocks it. Publish the full deferred list, including at finish. Deferral adds no round and never blocks a `limited coverage` finish.

Report-only findings stay in the private ledger with evidence and disposition; publish only their count. Never enumerate report-only findings in the visible summary or describe them as deferred.

### Example: clean round

```markdown
<!-- pr-review-repair run=f0df981 round=1 kind=summary op=summary:1:0 -->
## Review complete — verified

**No findings or unresolved investigations.** Discovery converged in round one; no further rounds run.

**Validation:** 525 tests passed, 1 skipped; format, lint, and typecheck passed. Nix acceptance used cached results matched to the reviewed source—not a fresh run.

**Scope:** Migration distribution validation only; live workflows and cleanup were not exercised.

**Reviewed:** `f0df981` · **Rounds:** 1/3 · **Repair cycles:** 0 · **Deferred:** 0 · **Report-only:** 0
```

### Example: repaired round

```markdown
<!-- pr-review-repair run=abc1234 round=1 kind=summary op=repair:1 -->
## In progress

Two repairs delivered; round 2 review is pending. No unresolved investigations.

**Findings and repairs:**
- F-001 Reject empty credentials (`def5678`, new validation test).
- F-002 Enforce the retry cap (`def5678`, regression test).

**Validation:** Full suite passed at `def5678`; lint and typecheck from `abc1234` were accepted as cached evidence for unchanged sources. One optional check remained unavailable and is not counted as passing.

**Reviewed:** `abc1234` · **Delivered:** `def5678` · **Rounds:** 1/3 · **Repair cycles:** 1 · **Deferred:** 0 · **Report-only:** 0
```

### Example: capped round

```markdown
<!-- pr-review-repair run=abc1234 round=2 kind=summary op=summary:2:1 -->
## Review complete — limited coverage

Discovery closed at the selected two-round window. All four repairs verified; one follow-up and no unresolved investigations.

**Deferred (repair-worthy, outside this PR's scope):**
- F-005 `extensions/permission/rules.ts`: an `allow` rule shadows a later `deny` rule. Pre-existing and outside this diff; follow-up tracked in `PERM-12`.

**Findings and repairs:**
- F-004 Verified removal of the stale help text (`def5678`, help-output test).

**Validation:** Full suite, lint, typecheck and format passed fresh. Nix acceptance was unavailable and is not counted as passing.

**Scope:** No further discovery: no review beyond the accepted window ran. Verification covered recorded repair IDs and affected contracts only.

**Reviewed:** `abc5678` · **Delivered:** `def5678` · **Rounds:** 2/2 · **Repair cycles:** 2 · **Deferred:** 1 · **Report-only:** 1
```

### Example: escalated round

```markdown
<!-- pr-review-repair run=abc1234 round=3 kind=escalation op=escalation:31 -->
## Escalated

One blocker needs a product decision.

**Needs decision:** Should a canceled retry consume the retry budget?

**Recovery action:** Confirm the behavior, then resume this repair without a new review round.

**Findings and repairs:**
- F-002 Retry counting is ambiguous in `extensions/permission/README.md`; repair paused.

**Validation:** The new regression test fails pending this decision; remaining checks passed.

**Reviewed:** `def5678` · **Delivered:** `def5678` · **Rounds:** 3/3 · **Repair cycles:** 2 · **Deferred:** 0 · **Report-only:** 0
```

## Final response to the user

Return only the outcome, material limitations, deferred findings, required input and verified record link:

```markdown
PR review/repair on <PR URL>: <verified | limited coverage | escalated>.
<Material limitations and deferred findings, if any.>
<Required human decision or recovery action, if any.>
Record: <verified PR comment link>
```

If publication failed, disclose the missing record, exact operation state and recovery action instead of a link.

- **Verified:** a review round converged with no repair-worthy findings, required checks pass, and that round repaired and deferred nothing.
- **Limited coverage:** discovery ended with repairs, deferred findings, or a required check that did not pass; every open ID is resolved and verified, any deferred findings are repair-worthy and outside this PR's scope, and no review beyond the accepted window ran.
- **Escalated:** a fix stalled or is blocked, human input is needed, or evidence/receipts are incomplete.
