import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  append,
  createRun,
  replay,
} from "../../skills/pr-review-repair/references/lifecycle.mjs";
import {
  COMMENT_LIMIT,
  evaluatePublication,
} from "../../skills/pr-review-repair/references/publication.mjs";

const pr = "https://github.com/example/project/pull/12";
const head = "abc1234";
const delivered = "def5678";
const summary = {
  actor: "octocat",
  summary: "No actionable findings.",
  findings: {},
  validation: "Tests passed fresh.",
  limitations: null,
};
const contract = { pr, runId: head, head, base: "aaa1111" };
const finding = (id, status) => ({ id, status, evidence: `/private/${id}` });
const comment = { type: "start", stage: "deliver", effect: "comment" };

// Use actual replayable snapshots, including the charged publication attempt.
function events(journal, ...steps) {
  for (const step of steps) {
    const state = replay(journal);
    journal = append(journal, {
      revision: journal.events.length,
      observed: {
        base: state.base,
        head: step.commitHead ?? state.head,
        remoteHead: step.remoteHead ?? state.remoteHead,
      },
      ...step,
    });
  }
  return journal;
}
function stage(stage, fields = {}, effect) {
  return [
    { type: "start", stage, effect },
    { type: "result", complete: true, record: "/private/manifest", ...fields },
  ];
}
function judged(findings = [], checks = "pass") {
  return events(
    createRun(contract),
    ...stage("prepare"),
    ...stage("review", { evidence: { head, standards: true, spec: true } }),
    ...stage("judge", { findings, checks }),
  );
}
const snapshot = events(judged(), comment);
const plan = (journal = snapshot, input = summary) =>
  evaluatePublication("plan", journal, input);
const observation = {
  id: 42,
  html_url: `${pr}#issuecomment-42`,
  user: { login: summary.actor },
  body: plan().body,
};

function rejected(result) {
  assert.equal(result.ok, false);
  assert.equal(result.published, false);
  assert.equal(result.receipt, null);
  assert.equal(result.body, undefined);
}

test("clean summary derives identity and counts from the charged attempt, not private evidence", () => {
  const result = plan(snapshot, {
    ...summary,
    journal: "secret",
    ledger: "secret",
    reports: "secret",
    rounds: 99,
  });
  assert.equal(result.ok, true);
  assert.equal(result.published, false);
  assert.equal(result.receipt, null);
  assert.match(
    result.body,
    /^<!-- pr-review-repair run=abc1234 round=1 kind=summary op=summary:1:0 -->\n## Review complete — verified/,
  );
  assert.match(
    result.body,
    /\*\*Reviewed:\*\* `abc1234` · \*\*Rounds:\*\* 1\/3 · \*\*Repair cycles:\*\* 0/,
  );
  assert.doesNotMatch(result.body, /secret|private|<details>|audit|99/);
  assert.equal(result.length, result.body.length);
  rejected(plan(judged()));
  rejected(
    plan({ ...snapshot, contract: { ...snapshot.contract, pr: "not a PR" } }),
  );
  rejected(
    plan({ ...snapshot, contract: { ...snapshot.contract, runId: "fffffff" } }),
  );
  rejected(plan({ ...snapshot, events: snapshot.events.slice(1) }));
});

test("the complete Markdown body fits exactly at 60,000; one extra unit fails without truncation", () => {
  assert.equal(COMMENT_LIMIT, 60000);
  const text = "🧪".repeat(100);
  const input = { ...summary, summary: text };
  input.summary += "x".repeat(COMMENT_LIMIT - plan(snapshot, input).length);
  const exact = plan(snapshot, input);
  assert.equal(exact.body.length, COMMENT_LIMIT);
  assert.ok(exact.body.includes(input.summary));
  const oversized = plan(snapshot, { ...input, summary: `${input.summary}!` });
  rejected(oversized);
  assert.match(oversized.error, /60001.*60000/);
});

test("required public content, limitations and dispositions cannot be silently omitted or hidden", () => {
  for (const changes of [
    { summary: " " },
    { validation: null },
    { validation: "ok\nsecret" },
    { summary: "<details>hidden" },
    { summary: "<!--hidden-->" },
    { findings: null },
    { actor: "" },
    { limitations: undefined },
  ])
    rejected(plan(snapshot, { ...summary, ...changes }));
  const limited = events(
    judged([
      finding("F1", "deferred"),
      finding("F2", "report-only"),
      finding("F3", "resolved"),
    ]),
    comment,
  );
  const input = {
    ...summary,
    limitations: "Follow-up outside scope.",
    findings: { F1: "Old bug; blocked on ticket 1.", F3: "Verified def5678." },
  };
  const result = plan(limited, input);
  assert.match(result.body, /limited coverage/);
  assert.match(result.body, /- F1 Old bug/);
  assert.match(result.body, /- F3 Verified/);
  assert.match(result.body, /Report-only:\*\* 1/);
  assert.doesNotMatch(result.body, /F2|private/);
  for (const findings of [
    { F1: "Deferred" },
    { F3: "Verified" },
    { ...input.findings, F2: "Minor" },
    { ...input.findings, F4: "Unknown" },
  ])
    rejected(plan(limited, { ...input, findings }));
  rejected(plan(limited, { ...input, limitations: null }));
  rejected(plan(events(judged([], "unrelated"), comment)));
});

function repairAttempt(findings) {
  return events(
    judged(findings),
    ...stage("repair", { files: ["private.js"] }),
    ...stage("validate", {
      evidence: { head, checks: "pass" },
      inspected: true,
    }),
    ...stage(
      "deliver",
      {
        commitHead: delivered,
        signed: true,
        outgoingVerified: true,
        receipt: "signed",
      },
      "commit",
    ),
    ...stage("deliver", { remoteHead: delivered, receipt: "push" }, "push"),
    comment,
  );
}

test("repair delivery names both heads and requires each open ID; the next review can omit unchanged resolutions", () => {
  const repair = repairAttempt([
    finding("F1", "open"),
    finding("F2", "resolved"),
  ]);
  const input = {
    ...summary,
    summary: "Repair delivered.",
    findings: { F1: "Fixed in def5678.", F2: "Verified abc1234." },
  };
  const result = plan(repair, input);
  assert.match(result.body, /op=repair:1 -->\n## In progress/);
  assert.match(
    result.body,
    /Reviewed:\*\* `abc1234` · \*\*Delivered:\*\* `def5678`/,
  );
  assert.match(result.body, /Repair cycles:\*\* 1/);
  rejected(plan(repair, { ...input, findings: { F2: "Verified" } }));
  const second = events(
    repair,
    {
      type: "result",
      complete: true,
      receipt: observation.html_url,
      record: "receipt",
    },
    ...stage("review", {
      evidence: { head: delivered, standards: true, spec: true },
    }),
    ...stage("judge", {
      checks: "pass",
      findings: [finding("F1", "resolved"), finding("F2", "resolved")],
    }),
    comment,
  );
  rejected(plan(second));
  const final = plan(second, {
    ...summary,
    findings: { F1: "Verified def5678." },
  });
  assert.match(final.body, /round=2 kind=summary/);
  assert.doesNotMatch(final.body, /F2/);
});

test("a shortened limit never clamps consumed rounds or opens a new publication window", () => {
  const journal = events(
    repairAttempt([finding("F1", "open")]),
    {
      type: "result",
      complete: true,
      receipt: observation.html_url,
      record: "receipt",
    },
    { type: "start", stage: "review" },
    { type: "limit", limit: 1, authorization: "shorten" },
    { type: "pause", reason: "interrupted" },
    { type: "notice-start" },
  );
  const notice = plan(journal, {
    ...summary,
    summary: "Interrupted.",
    decision: "Resume?",
    recovery: "Continue.",
    findings: { F1: "Delivered, pending verification." },
  });
  assert.match(
    notice.body,
    /Rounds:\*\* 2\/1 \(limit shortened; zero remaining\)/,
  );
});

test("setup notice requires decision and recovery without publishing pause reasons or fabricating coverage", () => {
  const notice = events(
    createRun(contract),
    { type: "pause", reason: "private blocker" },
    { type: "notice-start" },
  );
  const input = {
    ...summary,
    summary: "Setup blocked.",
    decision: "Which spec?",
    recovery: "Provide a link.",
    validation: "Not run.",
  };
  const result = plan(notice, input);
  assert.match(result.body, /round=0 kind=escalation op=escalation:1/);
  assert.match(result.body, /Reviewed:\*\* none completed/);
  assert.doesNotMatch(result.body, /private/);
  rejected(plan(notice, { ...input, decision: "" }));
  rejected(plan(notice, { ...input, recovery: "" }));
  const retry = events(
    notice,
    { type: "notice-result", complete: false, record: "confirmed no effect" },
    { type: "notice-start" },
  );
  assert.equal(plan(retry, input).marker, result.marker);
});

test("exact, same-actor read-back binds the known ID, PR and frozen body even after a pause", () => {
  const recover = (readback, id) =>
    evaluatePublication("recover", snapshot, summary, readback, id);
  const paused = events(snapshot, { type: "pause", reason: "lost response" });
  rejected(plan(paused));
  const result = recover(observation, "42");
  assert.equal(result.published, true);
  assert.deepEqual(result.receipt, {
    id: 42,
    url: observation.html_url,
    actor: summary.actor,
    marker: plan().marker,
  });
  const acknowledged = events(paused, {
    type: "result",
    complete: true,
    receipt: result.receipt.url,
    record: "receipt",
  });
  assert.equal(replay(acknowledged).counts.deliver, 1);
  assert.equal(replay(acknowledged).stage, "finish");
  assert.equal(
    recover(
      {
        ...observation,
        html_url: observation.html_url.replace("/pull/", "/issues/"),
      },
      42,
    ).ok,
    true,
  );
  rejected(recover(observation, 43));
  rejected(recover(observation));
  rejected(recover(null, 42));
  for (const change of [
    { id: 43 },
    { html_url: `${pr}#issuecomment-99` },
    { html_url: observation.html_url.replace("pull/12", "pull/13") },
    { user: { login: "other" } },
    { body: `${observation.body}\n` },
    { body: observation.body.replace("verified", "limited coverage") },
    { body: observation.body.replace("round=1", "round=2") },
  ])
    rejected(recover({ ...observation, ...change }, 42));
});

test("CLI gates submission and receipt acceptance with exit status", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pr-summary-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(
    new URL(
      "../../skills/pr-review-repair/references/publication.mjs",
      import.meta.url,
    ),
  );
  for (const [name, content] of Object.entries({
    snapshot,
    summary,
    observation,
  }))
    writeFileSync(join(dir, name), JSON.stringify(content));
  const run = (phase, ...args) =>
    spawnSync(process.execPath, [cli, phase, "snapshot", "summary", ...args], {
      cwd: dir,
      encoding: "utf8",
    });
  const before = run("plan");
  assert.equal(before.status, 0);
  assert.equal(JSON.parse(before.stdout).body, observation.body);
  const after = run("recover", "observation", "42");
  assert.equal(after.status, 0);
  assert.equal(JSON.parse(after.stdout).receipt.id, 42);
  assert.equal(run("recover", "observation", "43").status, 1);
  writeFileSync(
    join(dir, "summary"),
    JSON.stringify({ ...summary, summary: "x".repeat(60001) }),
  );
  const oversized = run("plan");
  assert.equal(oversized.status, 1);
  rejected(JSON.parse(oversized.stdout));
});
