# Flightdeck: plan

## Concept
A dry run, a flight recorder and an undo button for AI agents writing to Jira.
Before an agent (Claude, Cursor, Rovo) changes many issues, `preflight_change` computes what the change would do: issues leaving an active sprint and their points, saved filters that lose issues, blocker links that would break, transitions the workflow does not allow, and a 0 to 100 risk score built from named factors. `commit_plan` applies it with a drift check and journals a before-snapshot. `revert_plan` restores it with a three-way check that skips fields a human edited since.

Category: **Apps for Software Teams**. Bonus: **Best app with Atlassian MCP** (`rovo:mcp`).

Why this track: `rovo:mcp` went Preview in Oct 2026, so few entrants will ship it, and Flightdeck only makes sense as tools an agent calls mid-loop. The same actions also power a `rovo:agent` ("Flightdeck Pilot") so the app demos inside Jira without any external client.

Honest framing (rule for every claim): Flightdeck is a governed write path, not a gate. It cannot stop an agent using other write tools. The skill.md and copy say "route bulk writes through Flightdeck".

Arena record: 3 candidates (Blast Radius: incident risk scoring; Handoff Ledger: compliance audit across Jira and Confluence; Flightdeck). Judge scored 35 / 35 / 42 of 50; base Flightdeck. Grafted from Blast Radius: visible factor-by-factor risk score and a "load sample" seeder so a cold install is never empty. Rejected: Confluence-bound guardrails from Handoff Ledger (a day of work for little MCP value; stretch only). Notes in `.arena/`.

## Scope
Must ship (never cut):
1. `preflight_change` (GET): input `jql` or `issueKeys` (max 200) and a `change`; output plan + impact report.
2. `commit_plan` (UPDATE): drift check on `updated`, batched writes, snapshot journal.
3. `revert_plan` (UPDATE): three-way restore, reports skipped fields.
4. `list_journal` (GET).
5. Global page "Flightdeck": journal, plan detail with before/after diff, Revert button, "Run sample preflight" and "Create sample issues" for cold installs.
6. `rovo:mcp` exposing the tools; `rovo:agent` Flightdeck Pilot; `skill/SKILL.md` for third party agents.
7. Guardrails: max issues per plan, risk threshold above which commit is refused unless an admin approves in the page.

Cut list, in order, if behind: issue panel "touched by agents"; `explain_issue_history`; approvals (keep hard threshold refusal); board queries (sprints only); filter "gains" prediction (keep "loses", which is exact).

Out of scope: any paid LLM, Forge LLM, Forge SQL (KVS is enough), Confluence.

## Architecture
Forge app, Node 24 runtime, plain JavaScript ESM, UI Kit (`@forge/react`), KVS (`@forge/kvs`), Jira REST via `@forge/api` `asUser()` so every read and write carries the calling user's own permissions.

```
agent (Rovo / Claude via mcp.atlassian.com/forge/<appId>)
   -> action modules -> src/index.js handlers -> src/actions/*
                                        -> src/lib/jira.js   (REST, asUser)
                                        -> src/lib/impact.js (pure)
                                        -> src/lib/jql.js    (pure subset evaluator)
                                        -> src/lib/store.js  (KVS)
UI Kit page -> resolver (src/resolvers.js) -> same src/actions/*
```

## Contract

### Data shapes (JSDoc in `src/lib/types.js`, owner: lead)
```js
// Change requested by an agent. Every field optional, at least one present.
Change = { transition?: string /* target status name */, assignee?: string|null /* accountId */,
           labelsAdd?: string[], labelsRemove?: string[], sprintId?: number|null,
           parent?: string|null /* issue key */, priority?: string }

// Issue as loaded for analysis (normalised by jira.js)
IssueSnap = { key, id, updated /* ISO */, project, status, statusCategory /* new|indeterminate|done */,
              assignee: string|null, labels: string[], sprintIds: number[], activeSprintId: number|null,
              points: number|null, parent: string|null, priority: string|null,
              links: [{ type: 'blocks'|'is blocked by'|string, key, statusCategory }],
              transitions: [{ id, to /* status name */ }] }

Filter = { id, name, jql }
Sprint = { id, name, state }

Factor = { id: 'sprint'|'blockers'|'filters'|'invalid'|'size'|'protected', label: string, points: number, detail: string }

Impact = { total: number, sprint: { leaving: string[], points: number, sprintName: string|null },
           blockers: [{ key, dependent, reason }], filters: [{ id, name, losing: string[], gaining: string[]|null }],
           invalid: [{ key, reason }], risk: { score: 0..100, factors: Factor[] }, notes: string[] }

Plan = { id /* uuid */, createdAt, createdBy /* accountId */, client: 'rovo'|'mcp'|'ui', change: Change,
         keys: string[], before: { [key]: IssueSnap }, impact: Impact,
         status: 'planned'|'blocked'|'approved'|'committed'|'reverted'|'partial'|'expired',
         committedAt?, after?: { [key]: { [field]: any } }, revert?: { restored: string[], skipped: [{ key, field, reason }] } }

Guardrails = { maxIssues: 50, riskThreshold: 60, protectedProjects: string[] }
```

Rovo action inputs may only be string, integer, number or boolean, so `manifest.yml` declares flat inputs (`jql`, `issueKeys` comma string, `transition`, `assignee` with "none", `labelsAdd`/`labelsRemove` comma strings, `sprintId` with 0 = remove, `parent` with "none", `priority`). `src/actions/preflight.js` parses them into a `Change`. The manifest is the source of truth for action keys and input names.

### Function signatures
- `src/lib/jql.js`: `evaluate(jql, issueSnap) -> true|false|null` (null = clause outside the subset: `=, !=, IN, NOT IN, IS EMPTY, IS NOT EMPTY, AND, OR, parentheses` over project, status, statusCategory, assignee, labels, sprint, priority, parent; `currentUser()` resolved via a passed accountId).
- `src/lib/impact.js`: `applyChange(snap, change, ctx) -> snap'`; `computeImpact({ before, after, filters, filterMembers, sprints, guardrails }) -> Impact`; `scoreRisk(parts, guardrails) -> { score, factors }` (each factor's points are shown; total capped at 100). Pure, no I/O.
- `src/lib/jira.js`: `searchIssues(jql|keys, max)`, `getTransitions(key)`, `getFilters()` (favourite + owned, max 20), `filterMembers(filterId, keys)` (live `filter = id AND key in (...)`), `getSprint(id)`, `updateIssue(key, fields)`, `transitionIssue(key, transitionId)`, `createSampleIssues()`. All use `api.asUser()`. Never logs field values.
- `src/lib/store.js`: `savePlan`, `getPlan`, `listPlans({ since, limit })`, `getGuardrails`, `setGuardrails`. Keys `plan:<id>`, index `plans:index` (latest 200 ids). 90 day expiry on read.
- `src/actions/*.js`: `preflight(payload, ctx)`, `commit`, `revert`, `listJournal`, `setGuardrails`, `approve`. Each returns `{ ok: true, ... }` or `{ ok: false, error: { code, message } }` and a short human `summary` string the agent can quote.

### File ownership (parallel agents)
| Owner | Files |
|---|---|
| lead (Opus) | `manifest.yml`, `package.json`, `src/index.js`, `src/lib/types.js`, `PLAN.md`, `RULES.md` |
| engine agent | `src/lib/jql.js`, `src/lib/impact.js`, `test/jql.test.js`, `test/impact.test.js` |
| backend agent | `src/lib/jira.js`, `src/lib/store.js`, `src/actions/*`, `src/resolvers.js`, `test/actions.test.js` (with mocked `@forge/api` and `@forge/kvs`) |
| UI agent | `src/frontend/*` |
| docs agent | `skill/SKILL.md`, `README.md`, `submission/*` |
| test agent | `test/e2e-*.test.js`, `test/fixtures/*` (reads all, writes only these) |
| QA persona, security | read only, write reports to `qa/` |

## Security rules (up front)
1. Authorise from `context.accountId` only; never from inputs. Admin-only actions check Jira global permission `ADMINISTER` via `asUser` `mypermissions`.
2. All Jira calls `asUser()`; never `asApp()` for writes, so an agent can never do more than its user.
3. Validate every input: issue keys `^[A-Z][A-Z0-9_]+-\d+$`, max 200 keys, JQL length max 2000, transition and label strings max 255, labels no spaces.
4. A plan can be committed or reverted only by its creator or an admin, once; commit only within 24 h of preflight (revert until the 90 day expiry); commit refuses if any issue's `updated` changed (drift).
5. Store only the touched fields' values, never descriptions, comments or attachments. No egress (no `external.fetch` in manifest). No secrets anywhere.
6. Never log issue content; logs carry plan ids and counts only.
7. UI Kit renders text only; no HTML injection paths.
8. Rate limit: max 20 preflights per user per minute (KVS counter).

## Test plan
- Unit (vitest): JQL evaluator truth table incl. unsupported -> null; applyChange per field; impact on fixtures (sprint leaving and points, blocker break, filter losing, invalid transition); risk factors sum and cap; store with in-memory KVS mock; actions with mocked Jira for drift refusal, threshold refusal, revert three-way skip, auth checks.
- E2E (mocked platform): preflight -> commit -> human edit -> revert path on a 30-issue fixture.
- Manifest lint: `forge lint` (needs the CLI, offline).
- Live (Yash's site, after login): `forge deploy`, `forge install`, sample seeder, Rovo agent prompt, external MCP client.
- Persona QA: a judge with a fresh demo site follows README only.
- Security review (Opus) against the rules above.

## Schedule
- 21 Nov: rules, plan, scaffold, engine, backend, UI, tests, QA, security pass 1 (offline, mocked).
- by 26 Nov (Yash): developer account, API token, `forge login`, demo site; first `forge deploy` and install; rovo:mcp spike with an external client.
- 27 Nov to 4 Dec: fix live issues, real filters and sprints, Rovo agent tuning.
- 5 to 11 Dec: polish UI, persona QA on a fresh site, security pass 2.
- 12 to 17 Dec: record and edit the video (Yash films; script ready).
- 18 Dec: feature freeze. 19 Dec: production deploy, install link, README final.
- **20 Dec: working submission saved on Devpost (Yash submits).** 22 Dec 12:00 PT hard deadline.
