# Security review, pass 2 (21 Nov, offline)

Verdict: no critical or high issues remain. One medium issue is still open: M1, the single-use commit and revert, is not fixed in practice (see below). Everything else at medium is either fixed or closed by a documented decision.

## Fix verification
- H1 (actions never see the user). FIXED. src/index.js wraps all four actions and reads `context.principal.accountId`, falling back to `context.accountId`. The account is never read from the payload. This still has to be confirmed on the first live deploy.
- M1 (commit/revert single use). NOT EFFECTIVE, still Medium. `claim()` (src/actions/util.js) writes the lock without re-reading the stored status first. commit.js checks the status at line 12 from a read made at the start of the call, then runs the drift search (a Jira network round trip), and only then calls claim. Sequence: call A and call B both read the plan as `planned`. A claims, re-reads its own lock and starts writing. B finishes its drift search, then claims and overwrites the lock with its own token. B's re-read sees its own lock, so B writes too. The window is the whole drift-check round trip, not a same-instant race, so a double click or an agent retry can hit it. revert.js has the same flaw (status check at line 12, claim at line 29). Fix: inside `claim`, `getPlan(plan.id)` first and refuse unless the stored status is still one of the allowed ones (and has no other lock), then write and re-read as now. This shrinks the window to milliseconds. Also disable the UI button while a call is in flight. A plan stuck in `committing` after a crash has no recovery path; this is acceptable for now but should be documented.
- M2 (revert has no 24h window). CLOSED BY DECISION. Revert is allowed until the 90-day expiry and README documents it. PLAN.md rule 4 still needs its wording changed to "commit only".
- M3 (floating dependency versions). FIXED. package.json pins exact @forge versions and package-lock.json is present. Run `npm audit` before deploy.
- M4 (prompt injection through names). FIXED. `clean()` (src/lib/jira.js:6) is used for filter and sprint names. I tested it: it strips the C0 controls and DEL and caps names at 80 characters. Prompt rule 9 treats names as data, and rule 3 requires an explicit yes before commit_plan. Residual: status and transition names (jira.js:38, 81) are not cleaned, but only admins can edit workflows, so this is Low. The regex in clean() is written with raw NUL/0x1F/0x7F bytes, which makes grep and git treat jira.js as binary. Rewrite it as `/[\x00-\x1F\x7F]/g` (same behaviour).
- L2. PARTLY FIXED. createSample now has its own rate limit (`<id>:sample`, 5). runSamplePreflight goes through preflight's limit.
- L1, L3, L4, L5, L6. Unchanged, still Low. L4 still needs `forge lint`.

## New findings
- N1 (Low). The default project picked in createSample (jira.js:138) comes from `project/search?action=create` run asUser, so it cannot reach a project the user cannot create in. Clean.
- N2 (Low). The sample JQL adds `reporter = currentUser()` and a regex-checked projectKey, so there is no injection. Clean.
- No `asApp`, no `dangerouslySetInnerHTML`, and no new egress or scopes in manifest.yml.

## Status
- Critical: clean.
- High: clean (H1 still needs a live check).
- Medium: NOT clean. M1 is open until `claim()` re-checks the stored status before it writes.
