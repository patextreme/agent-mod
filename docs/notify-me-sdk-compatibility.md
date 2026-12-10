# Notify-me: locked Pi SDK compatibility

## Source identity and minimum version

The notification contract requires Pi **1.9.0 or newer within major version 1**.
The contract itself dates from 1.1.0: the previous locks selected 1.0.4, whose
`AgentSettledEvent` declared only `type`, and `AgentSession._emitAgentSettled()`
emitted `{ type: "agent_settled" }`. That API cannot distinguish an abort during
retry/compaction or the actionable boundary from ordinary settlement. Do not
substitute `agent_end`. The 1.9.0 lock was adopted to match the Pi host this
package is developed and run against; the semantics below are unchanged from
1.8.0, but the run entry point is now `_startRun(trigger, onStarted)` where 1.1.0 had
`_runAgentPrompt(messages)`, and prompt preflight moved out of `prompt()` into
the `_preparePrompt` and `_validateModelAndAuth` helpers it calls.

Evidence below is from the installed **locked npm package**, not the Pi host
running the coding assistant:

- Package: `@earendil-works/pi-coding-agent@1.9.0`.
- Tarball: <https://registry.npmjs.org/@earendil-works/pi-coding-agent/-/pi-coding-agent-1.9.0.tgz>.
- Lock/registry SRI: `sha512-ktE3RzkYPjKoxJAOU6cthRjE9BtRmEvhEB9LCPCyQBjZfQgflcBLCHV6bf+d+Ng2Rxm5rg+bkYuRkmDcgBH4oA==`.
- Source paths below are relative to that package in `node_modules`.

| File | SHA-256 |
|------|---------|
| `dist/core/extensions/types.d.ts` | `185e78eed1b19d4678376b5aa13b56a0708e8ce7595e3cd2c27e77285959ca0f` |
| `dist/core/agent-session.js` | `1330a11917ee8bcdd1d7af67d42035426259baf9c0988896c4f85da026789960` |
| `dist/core/agent-session-runtime.js` | `d80e3db0cb1b9d51f49ea1a0e6409c2608082c2c1973fc5bd8834ff660732107` |

## Event signatures and ordering

- **Final settlement:** `extensions/types.d.ts:825–834` declares
  `agent_before_settle` with `BoundaryState.outcome` (`BoundaryState` itself at
  lines 815–820) and `agent_settled` with required boolean `aborted` (line 833).
  The outcome union (`AgentActivityOutcome`) at line 781 is
  `"completed" | "aborted" | "error"`;
  registrations are declared at lines 1261–1262. `agent_settled` is
  notification-only, not a request to continue. A prompt submitted while
  settlement handlers run is deferred instead of starting a second run
  (`agent-session.js:1720–1722` queues it onto `_deferredSettledActions`, drained
  in `_emitAgentSettled` at lines 767–776).
- **Automatic continuation:** `agent-session.js:1510–1560` (`_startRun`) awaits
  the agent, loops through `_handlePostAgentRun` (lines 1618–1652) and
  `_runBeforeSettleBoundary` (lines 1653–1676), and emits settlement only in
  `finally` after the loop (lines 1551–1559). `_handlePostAgentRun` handles
  retry, compaction/recovery, and queued messages; `_runBeforeSettleBoundary`
  allows boundary-requested continuation. The `agent_end` emission at line 980
  (declared at `extensions/types.d.ts:777–780`) is therefore not the final handback.
- **Terminal outcome and reason:** `agent-session.js:559–562`
  (`_dispatchTurnEndBoundary`) derives `_lastActivityOutcome` from the assistant
  `stopReason`, not tool failures. Lines 1011–1029 forward finalized messages to
  extension `message_end` handlers; `extensions/types.d.ts:877–880` exposes the
  message, and lines 1150–1153 allow a role-preserving replacement (registration
  at line 1269). Assistant messages expose `stopReason` and optional
  `errorMessage`. Observe these without
  returning replacements, and reset observations on new work/session boundaries
  so recovery cannot leave an old reason attached to later completion.
- **Abort precedence:** `agent-session.js:2113–2124` (`abort`) sets
  `_agentRunAbortRequested` when a run is active, aborts retry/compaction/branch
  summary, marks an interrupted pre-settle boundary, then awaits idle.
  `_startRun` tests this flag before boundary emission/continuation and still
  reaches its `finally` on abort. `_emitAgentSettled` at lines 755–779 snapshots
  the flag (line 760) and emits `{ type: "agent_settled", aborted }`.
  Thus the final flag remains authoritative even when `agent_before_settle`
  is skipped, or when its observed outcome predates a deliberate abort.
- **Preflight failures (user-selected retention policy):**
  `agent-session.js:1719–1766` (`prompt`) runs input hooks and template
  expansion through `_preparePrompt` (lines 1771–1788), then rejects missing
  model/auth in `_validateModelAndAuth` (lines 1790–1805) before the `_startRun`
  call at line 1765. Neither failure emits a run settlement. They send nothing
  and leave the notification armed for later actual settlement; do not turn
  arbitrary UI errors into handback events.
- **Session reset and cleanup:** `extensions/types.d.ts:600–607` declares
  `session_start` reasons `startup`, `reload`, `new`, `resume`, and `fork`.
  `agent-session.js:243` defaults `_sessionStartEvent` from the configured
  value, line 2817 emits it, and line 3148 emits `session_shutdown` with reason
  `reload` while line 3172 emits the matching `session_start`.
  `agent-session-runtime.js:121–134` (`teardownCurrent`) aborts the outgoing
  run, emits `session_shutdown`, and disposes it before replacement. New/resume/fork
  replacement paths supply new `session_start` events at lines 160, 184, 230,
  249, 266, and 319. Clear session-local pending state on session start.
  `SessionShutdownEvent` at `extensions/types.d.ts:662–668` distinguishes
  `quit`/`reload` from `new`/`resume`/`fork`: session replacement is not process
  exit. Delivery implementation must preserve already dispatched jobs across
  session changes while releasing requests/timers on actual shutdown; pending
  state and dispatched jobs have different ownership.

## Reproducible checks

`extensions/notify-me/sdk-contract.test.ts` is a registration probe (not the
adapter or a live-model test). It registers typed `agent_start`, `message_end`,
`agent_before_settle`, `agent_settled`, `session_start`, and `session_shutdown`
handlers, reads terminal outcome/reason and the required abort boolean, and
checks observations with synthetic events. `npm run typecheck` verifies the
actual overloads against the locked SDK. It would reject `event.aborted` against
1.0.4. Runtime behavior/sequence tests belong to the lifecycle implementation;
`extensions/notify-me/runtime-sequences.test.ts` executes the locked
`_startRun`/post-run/boundary/settlement methods directly, so a rename or
reordering of that outer loop fails the suite instead of silently passing.
`extensions/notify-me/adapter.test.ts` drives the locked `prompt()` preflight
through the same prototype methods (`_preparePrompt`, `_validateModelAndAuth`),
so a preflight split or reorder surfaces as a suite failure rather than a
synthetic UI error.

Dependency checks performed for this adjustment:

1. `npm install`, then `npm ci` install the locked 1.9.0 SDK family with no
   dependency errors. `npm audit` reports two moderate advisories against
   `@stablelib/ed25519` (GHSA-x3ff-w252-2g7j), reached through `@earendil-works/pi-ai`
   → `@anthropic-ai/sdk` → `standardwebhooks`, and two low advisories against
   `minimatch` (GHSA-3924-r96c-gp9w) reached through
   `@earendil-works/pi-coding-agent`; the earlier `undici` advisories
   are gone because 1.9.0 still pins `undici@8.12.4`. Only the intermediate
   `standardwebhooks` range pins the `@stablelib/ed25519` version, so that
   finding is upstream and tracked rather than patched here.
2. Compare all eight locked `@earendil-works/*` SRI values with the registry's
   version-specific `dist.integrity`; every value matches. `pi-schema` joined the
   family in 1.5.0. The generated lock carried an integrity value for every
   entry, so no manual backfill was necessary.
3. Refresh `npmDepsHash` using `pkgs.lib.fakeHash` and the reported fixed-output
   hash, then rebuild `checks.x86_64-linux.tsc-check` successfully. The resulting
   hash is `sha256-1r5dC+iOeJlO9H6aByxt2YlsVXexSBNJ5HozBxnwKTs=`.

The permission extension kept its then-existing `agent_end` bell behavior for
this notification compatibility adjustment; that bell was later removed in
[#84](https://github.com/patextreme/agent-mod/issues/84). This notification
compatibility adjustment changes no permission policy or event registration.
