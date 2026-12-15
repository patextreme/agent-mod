// Offline only. Render from a private snapshot taken at the charged start.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { replay } from "./lifecycle.mjs";

export const COMMENT_LIMIT = 60_000;

function line(value, field) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    /[\r\n]|<!--|<\/?details\b/i.test(value)
  )
    throw new Error(`Expected one visible line: ${field}`);
  return value.trim();
}

function sha(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{7,64}$/.test(value))
    throw new Error("Invalid commit identity");
  return value;
}

function render(journal, summary) {
  const state = replay(journal);
  const { pr, runId, rounds, limit, repairCycles, findings } = state;
  const start = journal.events.at(-1);
  const notice = start?.type === "notice-start";
  if (
    !notice &&
    !(
      start?.type === "start" &&
      start.stage === "deliver" &&
      start.effect === "comment"
    )
  )
    throw new Error("Expected a charged comment or notice start");
  if (
    !/^https:\/\/[\w.-]+(?::\d+)?\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(
      pr,
    ) ||
    runId !== journal.contract.head
  )
    throw new Error("Invalid PR or run identity");
  const actor = line(summary.actor, "actor");
  const operation = notice ? state.notice : state.pending;
  const kind = notice ? "escalation" : "summary";
  const marker = `<!-- pr-review-repair run=${sha(runId)} round=${rounds} kind=${kind} op=${operation.id.slice(runId.length + 1)} -->`;
  const outcome = notice
    ? "Escalated"
    : operation.outcome
      ? `Review complete — ${operation.outcome}`
      : "In progress";
  const sections = [
    `${marker}\n## ${outcome}`,
    line(summary.summary, "summary"),
  ];
  if (notice) {
    sections.push(
      `**Needs decision:** ${line(summary.decision, "decision")}`,
      `**Recovery action:** ${line(summary.recovery, "recovery")}`,
    );
  }

  // Only public dispositions are eligible; never serialize evidence locators.
  const notes = summary.findings;
  if (!notes || typeof notes !== "object" || Array.isArray(notes))
    throw new Error("Expected public findings by ID");
  for (const id of Object.keys(notes)) {
    if (!Object.hasOwn(findings, id) || findings[id].status === "report-only")
      throw new Error(`Not a public finding: ${id}`);
  }
  // A resolved ID can be omitted only if it was already resolved before
  // the latest accepted judgment/verification. Regressions become open again.
  const previous = journal.events
    .filter(
      (event) =>
        event.type === "result" &&
        event.complete &&
        Array.isArray(event.findings),
    )
    .at(-2);
  const alreadyResolved = new Set(
    previous?.findings
      .filter((finding) => finding.status === "resolved")
      .map((finding) => finding.id),
  );
  const actions = [];
  const deferred = [];
  let reportOnly = 0;
  for (const { id, status } of Object.values(findings)) {
    if (status === "report-only") {
      reportOnly++;
      continue;
    }
    if (
      status === "resolved" &&
      alreadyResolved.has(id) &&
      !Object.hasOwn(notes, id)
    )
      continue;
    const entry = `- ${line(id, "finding ID")} ${line(notes[id], id)}`;
    if (status === "deferred") deferred.push(entry);
    else actions.push(entry);
  }
  if (deferred.length)
    sections.push(
      `**Deferred (repair-worthy, outside this PR's scope):**\n${deferred.join("\n")}`,
    );
  if (actions.length)
    sections.push(`**Findings and repairs:**\n${actions.join("\n")}`);
  sections.push(`**Validation:** ${line(summary.validation, "validation")}`);
  if (
    summary.limitations !== null ||
    state.evidence?.checks === "unrelated" ||
    operation.outcome === "limited coverage"
  )
    sections.push(`**Scope:** ${line(summary.limitations, "limitations")}`);

  const review = journal.events.findLast(
    (event) =>
      event.type === "result" &&
      event.complete &&
      event.evidence?.standards === true &&
      event.evidence.spec === true,
  );
  const heads = [
    `**Reviewed:** ${review ? `\`${sha(review.evidence.head)}\`` : "none completed"}`,
  ];
  const pushed = journal.events.some(
    (event) =>
      event.type === "result" &&
      event.complete &&
      event.remoteHead === state.remoteHead,
  );
  if (pushed || state.remoteHead !== review?.evidence.head) {
    heads.push(
      `**${pushed ? "Delivered" : "PR head"}:** \`${sha(state.remoteHead)}\``,
    );
  }
  const shortened = rounds > limit ? " (limit shortened; zero remaining)" : "";
  sections.push(
    [
      ...heads,
      `**Rounds:** ${rounds}/${limit}${shortened}`,
      `**Repair cycles:** ${repairCycles}`,
      `**Deferred:** ${deferred.length}`,
      `**Report-only:** ${reportOnly}`,
    ].join(" · "),
  );
  const body = sections.join("\n\n");
  if (body.length > COMMENT_LIMIT)
    throw new Error(`Comment length ${body.length} exceeds ${COMMENT_LIMIT}`);
  return { pr, actor, marker, body, length: body.length };
}

export function evaluatePublication(
  phase,
  journal,
  summary,
  observation,
  knownId,
) {
  try {
    const plan = render(journal, summary);
    if (phase === "plan")
      return { ok: true, published: false, ...plan, receipt: null };
    if (phase !== "recover") throw new Error("Expected plan or recover");
    const { id, html_url: url, user, body } = observation;
    const urls = [plan.pr, plan.pr.replace(/\/pull\/(\d+)$/, "/issues/$1")].map(
      (base) => `${base}#issuecomment-${id}`,
    );
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      String(id) !== String(knownId) ||
      !urls.includes(url) ||
      user?.login !== plan.actor ||
      body !== plan.body
    )
      throw new Error("Comment ID, PR, actor or exact body mismatch");
    return {
      ok: true,
      published: true,
      receipt: { url, id, actor: plan.actor, marker: plan.marker },
    };
  } catch (error) {
    return { ok: false, published: false, receipt: null, error: error.message };
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , phase, snapshot, summary, observation, knownId] = process.argv;
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  const result = evaluatePublication(
    phase,
    read(snapshot),
    read(summary),
    observation && read(observation),
    knownId,
  );
  console.log(JSON.stringify(result));
  process.exitCode = result.ok ? 0 : 1;
}
