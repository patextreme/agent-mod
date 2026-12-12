# OpenCode Usage Extension

Part of [Agent Mod](../../README.md).

Shows OpenCode Go allowance usage in the pi footer status slot as `oc-go: 3.0% / 1.0% / 0.0%` (rolling five-hour / weekly / monthly consumed). While the selected model has a recurring time-of-day price multiplier and peak pricing is active, the slot adds one word:

```text
oc-go: 3.0% / 1.0% / 0.0% · peak
```

Off-peak renders the meters with no tag; the footer never shows `off-peak`. The peak tag uses the theme's warning colour. The countdown to the next boundary and the absolute clock window live in `/opencode-usage-refresh`, not in the footer.

## Data sources

- **Usage:** undocumented `GET https://opencode.ai/inference/go/v1/usage` on the inference gateway, parsed by [`parse.ts`](./parse.ts).
- **Peak schedule:** undocumented `GET https://opencode.ai/inference/go/v1/models`, parsed by [`peak.ts`](./peak.ts). Its `cost.multipliers` rules are the only schedule source; there is no hardcoded fallback.
- Both requests reuse pi's resolved `opencode-go` provider key, so no separate configuration is needed.

The catalog is fetched at most once per process and cached only on success. A failed catalog read is retried on the next trigger; there is no polling loop and no fetch from the repaint timer. A non-empty catalog whose entries yield no usable model id is treated as malformed and retried; a valid catalog whose models have no recurring multipliers is a successful, tagless read.

## Eligibility and peak state

A model gets a tag only when the catalog lists a **recurring weekday/hour** multiplier for it (`utc_days.in` and/or `utc_hours.gte|lt`, composed under `any`/`all`). Date-only promo multipliers (such as a `date` comparison for a promo expiry) and models absent from the catalog never get a tag, so an expired promo cannot leave the label wrong.

The effective multiplier is the product of every matching recurring rule. A factor greater than `1` renders `peak`; otherwise the footer shows no tag. The tag is never `off-peak`. Because a failed catalog read also renders no tag, the footer alone cannot distinguish off-peak from an unavailable catalog; `/opencode-usage-refresh` adds the catalog warning and the absolute window.

One self-rescheduling timer repaints at the next schedule transition, so the peak tag appears and disappears while the session sits idle. It only redraws cached state and never fetches. It is cleared on session shutdown, when the slot is cleared, and when switching to a model without a tag.

## Refresh behaviour

- Automatic triggers refresh on `session_start` when the current model is already `opencode-go` and on `model_select` for `opencode-go`; switching to another provider clears the slot, cancels the timer, and discards in-flight results.
- `/opencode-usage-refresh` always fetches and paints usage for the selected model, even when it is not `opencode-go`. The peak state, countdown, and absolute window appear only when that model is eligible.
- Automatic refreshes are silent. The explicit command reports usage once (using `?` meters when the used windows are unknown) and adds at most one warning when the catalog is unavailable.
- The explicit report shows the countdown and the absolute window, for example `oc-go: 3.0% / 1.0% / 0.0% · 46m left · peak until 10:00 UTC (17:00 +07)`. A boundary that is not on today's UTC or local date carries its weekday, as does a local date that differs from its UTC date, so a Friday-to-Monday gap reads `off-peak until Mon 01:00 UTC (Mon 08:00 +07)`.

### Countdown ladder

The explicit report's countdown reads to the next state boundary using this ladder:

| Remaining | Text |
|-----------|------|
| at least 1 day | `2d15h left` (a zero secondary unit is elided: `1d left`) |
| 1 hour to 1 day | `3h01m left` |
| under 1 hour | `47m left` |
| under 1 minute | `under a minute left` |

## Failure matrix

| Usage read | Catalog read | Status slot |
|------------|--------------|-------------|
| succeeds | succeeds | meters, plus ` · peak` only while peak pricing applies |
| succeeds | fails | meters with no tag (indistinguishable from off-peak) |
| fails | succeeds | `oc-go: ? / ? / ?`, plus ` · peak` only while peak pricing applies |
| fails | fails | `oc-go: ? / ? / ?` with no tag |
| no provider key | no provider key | slot cleared silently |

Every failure path is non-throwing. A failed or partial usage response renders `?` for the affected meter; a malformed catalog is treated as unavailable.

## Non-goals

- Notifying when a boundary crosses mid-session.
- Rendering an explicit `off-peak` label in the footer.
- Distinguishing an off-peak footer from an unavailable catalog in the slot.
- Displaying the doubled burn rate.
- Absolute clock times in the footer; those belong to the explicit refresh output.
- Timezone configuration; UTC windows are interpreted with the process clock.
- Polling, or any hardcoded fallback schedule when the catalog is unreachable.
