# Email Warmup Planner

Open [index.html](index.html) in Chrome, Edge, or Firefox. The planner runs in the browser without installation or a build step. Use **Load sample data**, open **Audience and creatives**, and select **Generate plan** to try the Mailscoring example.

## Build a plan

1. On **Account details**, enter the account, sending domain, and domain status.
2. On **Audience and creatives**, select an industry and indicate whether audience segments are available. For available segments, enter the cumulative counts and choose the number of creatives. For CE without segments, enter the available Mailscoring counts and choose the number of creatives. For CPaaS without segments, enter the active database size as the final daily volume and select 5, 6, or 7 creatives. The CPaaS plan follows the volume ramp and stops on the first day that reaches the requested volume, capping that day's send at the target. It rotates the chosen number of creatives.
3. On **Generated plan**, review the plan, save a snapshot, or export to Excel or PDF. The generic CPaaS plan shows Day, Volume, and Creative. Audience-based plans include Segment and add Suppression when exclusions apply.

## Volume ramp

The warm-up runs over 22 days: 100, 140, 200, 280, 400, 550, 700, 1,200, 2,400, 4,800, 9,600, 12,000, 19,000, 38,000, 50,000, 75,000, 100,000, 150,000, 250,000, 350,000, 600,000, 1,000,000. A **Start volume** becomes Day 1; the schedule then continues with its higher steps. For a start below 700, the first of those steps is skipped: 500 gives 500, 700, 1,200, while 1,000 gives 1,000, 1,200, 2,400. Audience caps round down. Domain status is recorded on the plan but does not change volumes.

- **Available segments** require 5–7 creatives and rotate from Day 1 without suppression. We can help clients create them.
- **Mailscoring with 3–4 creatives** uses Creative 1 and excludes its earlier recipients while cumulative volume fits within P0. When the next send would exceed P0, regular rotation starts and suppression ends. A zero P0 count starts regular rotation immediately.
- **Mailscoring with 5–7 creatives** rotates from Day 1 without suppression.

Industry plans prioritize Journey Clickers, Promotional Clickers, Journey Openers, and Promotional Openers in that order. Plans label recency as L30, L60 and L90. Other segments follow. Use **Segment library** to change segment names or reorder segments within the same priority. Settings are saved in the current browser.

The planner adds eligible segments in priority order as volume grows. Each introduced segment contributes on subsequent days. Contacts can be reused across days when eligible under the template rule. The final daily volume is capped at the eligible audience size, rounded down. If suppression prevents keeping an introduced segment in the plan, the plan ends at the preceding feasible day.

Mailscoring plans include the ticked segments from P0 to P4 (P0 and P1 are ticked by default). Ticked segments without a count are left out, and the results page says which.

## Tests

Open [tests/index.html](tests/index.html) through a static HTTP server, or open it in an isolated Chrome profile with `--allow-file-access-from-files`. The tests cover the volume ramp, cumulative segment introduction, suppression, the audience cap, exports, and the wizard.
