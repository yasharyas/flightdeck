---
name: flightdeck
description: Use before changing more than one Jira issue. Routes bulk Jira writes through the Flightdeck app (preflight_change, then commit_plan) so the change is dry-run, risk scored, journaled and revertable. Also use to undo an earlier agent change (revert_plan) or to see what agents changed (list_journal).
---

# Flightdeck: governed bulk writes to Jira

Flightdeck is a Forge app that gives agents a dry run, a flight recorder and an undo button for Jira. It is reached through the Atlassian MCP server as four tools.

## What this is, and what it is not

This is a governed path, not enforcement. Flightdeck cannot stop an agent from using other Jira write tools. It only protects changes that go through it. If you have another way to write to Jira, you are expected to choose Flightdeck for bulk changes anyway. That choice is the whole control.

Every call runs with the permissions of the person who connected the client. Flightdeck never does more than that person could do in Jira.

## The rule

Route bulk Jira writes through `preflight_change`, then `commit_plan`. Do this whenever a change touches more than one issue, or any issue you cannot easily put back by hand.

Never call `commit_plan` without a `planId` from a `preflight_change` you ran for this exact change.

## Workflow

1. Call `preflight_change` with `jql` or `issueKeys` (max 200 issues) and one or more change fields: `transition`, `assignee`, `labelsAdd`, `labelsRemove`, `sprintId`, `parent`, `priority`. Nothing is written. You get a `planId`, an impact report and a risk score.
2. Read the impact and the risk factors (below). Tell the user what the change would do in plain words and quote the `summary` string.
3. If the risk is high or the report shows broken things, do not commit. Narrow the selection or change the request, then preflight again.
4. Call `commit_plan` with the `planId` only when the user has seen the report and agreed.
5. To undo, call `revert_plan` with the `planId`. Pass `issueKeys` to undo a subset.
6. Call `list_journal` to see recent plans: who made them, which client, how many issues, risk and status.

Every response is either `ok: true` with data and a `summary`, or `ok: false` with an `error` code and message. Report errors to the user as they are. Do not retry around them.

## Reading the risk factors

The risk score is 0 to 100 and is the sum of named factors, each with its own points and a detail line. Show the user the factors, not only the total.

| Factor | Meaning |
|---|---|
| `sprint` | Issues, and their story points, that would leave an active sprint |
| `blockers` | Blocker links that would break, with the dependent issue |
| `filters` | Saved filters that would lose issues (exact). Gaining issues is a prediction and may be absent |
| `invalid` | Issues where the requested transition or field change is not allowed by the workflow |
| `size` | How many issues the plan touches |
| `protected` | The plan touches a project the site marked as protected |

The score is capped at 100. Notes in the report mention anything Flightdeck could not evaluate, for example a saved filter using JQL outside the subset it understands. Treat an unevaluated filter as unknown, not as safe.

## Guardrails you will hit

- Plans above the site's maximum issue count (default 50) are refused.
- A plan whose risk is above the site threshold (default 60) is refused by `commit_plan` unless a site admin approved it in the Flightdeck page in Jira. You cannot approve it yourself. Tell the user to ask an admin.
- `commit_plan` refuses if any issue changed since the preflight (drift). Run `preflight_change` again.
- A plan expires 24 hours after preflight. It can be committed once, and only by its creator or an admin.
- Preflights are rate limited per user.

## Reverting

`revert_plan` restores each touched field to its value from before the commit. It checks three things: the before snapshot, what the commit wrote, and what the issue holds now. If a person edited a field after the commit, that field is skipped and listed in `revert.skipped` with a reason. Always tell the user which fields were skipped. A plan with skipped fields ends as `partial`, not `reverted`.

Flightdeck stores only the touched fields' values. It does not store descriptions, comments or attachments, so it cannot restore those.

## Limits to be honest about

- Only the change fields listed above are supported. Other edits are not covered.
- Journal entries are kept for 90 days.
- The filter and JQL checks cover a subset of JQL. Anything outside it is reported as unknown.
- External clients can use the tools only after a site admin enables the app for MCP clients in Atlassian Administration.
