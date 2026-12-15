import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Procedure-contract checks only; no live model adherence or GitHub rendering.
const reference = (name) =>
  readFileSync(
    new URL(
      `../../skills/pr-review-repair/references/${name}`,
      import.meta.url,
    ),
    "utf8",
  );

test("policy, scope and publication use the accepted discovery limit, including shorter-window examples", () => {
  assert.match(
    reference("policy.md"),
    /Discovery closes at the effective accepted limit/,
  );
  assert.match(
    reference("review-scope.md"),
    /no review beyond the effective accepted limit/,
  );
  const reports = reference("report-contracts.md");
  assert.match(reports, /`Rounds: n\/L`/);
  assert.match(reports, /L is the effective accepted limit/);
  const capped = reports
    .split("### Example: capped round")[1]
    .split("### Example:")[0];
  assert.match(capped, /selected two-round window/);
  assert.match(capped, /\*\*Rounds:\*\* 2\/2/);
  assert.match(
    capped,
    /\*\*Reviewed:\*\* `abc5678` · \*\*Delivered:\*\* `def5678`/,
  );
});

test("review and verify lifecycle acceptance require evaluated coverage locators, not boolean-only declarations", () => {
  const lifecycle = reference("lifecycle.md");
  assert.match(
    lifecycle,
    /For review and verify, `record` locates the accepted stage manifest/,
  );
  assert.match(lifecycle, /coverage\.json.*coverage-evaluation\.json/);
  assert.match(lifecycle, /both independent axes/);
  const flow = reference("pseudocode.md");
  const evaluate = flow.indexOf(
    "EVALUATE coverage under Review scope BEFORE a complete review/verify result",
  );
  const accept = flow.indexOf("APPLY result to journal");
  assert.ok(evaluate !== -1 && evaluate < accept);
  assert.match(
    flow,
    /actual absolute report, coverage input\/output and stage-manifest paths/,
  );
  assert.match(
    flow,
    /lifecycle guard does not read or evaluate coverage artifacts/,
  );
});

test("replay stays private; publication accepts exact read-back before delivery", () => {
  const publication = reference("publication.md");
  assert.match(publication, /snapshot\.json.*before dispatch/);
  assert.match(publication, /plan snapshot\.json summary\.json/);
  assert.match(
    publication,
    /recover snapshot\.json summary\.json observation\.json/,
  );
  assert.match(
    publication,
    /publication input\/plan\/receipt locators.*before applying the comment `result` or `notice-result`/,
  );
  assert.match(publication, /not restore a run/);
  const flow = reference("pseudocode.md");
  assert.match(flow, /never reconstruct state from comments/);
  assert.match(
    flow,
    /local state missing or inconsistent: STOP for human reconciliation/,
  );
  assert.equal(flow.match(/PLAN summary under Report contracts/g)?.length, 2);
  assert.equal(
    flow.match(/RECOVER receipt by authenticated read-back/g)?.length,
    2,
  );
});
