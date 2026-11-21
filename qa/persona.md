# Persona QA (cold judge, read only)

Not run: npm test (node_modules/vitest missing, run npm install first). Visual rules: no purple/violet/indigo, no emoji, no em/en dashes found in README, manifest, skill, src.

## Blockers
1. Create sample issues always fails. src/frontend/index.jsx:322-324,348 calls createSample with no payload; src/actions/sample.js:9 rejects a missing projectKey with BAD_INPUT. Fix: add a project key Textfield in the empty state (index.jsx:240-249) and pass it, or have createSample pick the first project from /rest/api/3/project/search?action=create.
2. Rovo and MCP calls likely return UNAUTHENTICATED. preflight.js:81, commit.js:7, revert.js:7, listJournal.js:13 read ctx.accountId, but Forge passes action functions context.principal.accountId (only the resolver gets context.accountId, resolvers.js:12). src/index.js:1-4 exports the raw actions. Fix: wrap each export: (payload, c) => fn(payload, { accountId: c?.principal?.accountId ?? c?.accountId, client: 'rovo' }). Verify on a tunnel.
3. Confirm dialog may crash the page. index.jsx:57 uses ModalDialog; @forge/react exports Modal, ModalHeader, ModalTitle, ModalBody, ModalFooter, ModalTransition, not ModalDialog. Commit, Revert, Approve all go through it. Fix: drop ModalDialog, put header/body/footer directly in Modal, wrap in ModalTransition. Verify.

## Major
4. Journal shows 0 issues for every row. index.jsx:262 reads p.keys?.length ?? p.count, but listJournal.js:6 returns issueCount. Fix: p.issueCount ?? p.keys?.length ?? 0.
5. README and UI claim "Nothing in your real projects changes" (index.jsx:248) but jira.js:134-167 creates 12 real issues and moves 8 into the project's active sprint (jira.js:164), changing real sprint scope. Fix: reword, name the project, warn about sprint, or drop the sprint move.
6. Sample buttons vanish after the first plan exists (index.jsx:238 only renders them when journal is empty), and the journal only lists 7 days (listJournal.js:14). Quick start cannot be repeated. Fix: keep a small "Samples" row above the table.
7. Risk threshold semantics disagree. preflight.js:125 and commit.js:20 use risk > threshold; UI index.jsx:41,135,174 uses >=, label at index.jsx:299 says "at or above", README says "above". At exactly 60 the UI says High and "at or above" while the plan is not blocked. Fix: use > everywhere and reword the label.
8. Install path has placeholders: manifest.yml app.id is REPLACE-WITH-forge-register (forge lint fails until forge register), README has <INSTALL_LINK>, qa/ and submission/ are empty, README says license "Not yet chosen" while package.json says MIT. Fix: register, fill the link, add a LICENSE file and align the README.

## Minor
9. README quick start step 6: Revert only skips a field you edited if it is a field the plan touched (revert.js:42). Say "edit the status or labels the plan changed".
10. Revert of sprint puts issues back to the active sprint or backlog only (revert.js:64, util.js:28); a prior future-sprint membership is lost. README "restores everything except..." overstates; add to Limits.
11. Agent prompt: "Undo the last plan" starter has no rule saying to call list_journal to find the planId (prompt.md rule 6). Add it. Rule 8 forbids guessing accountId but no action resolves a name to an accountId, so assignee changes by name are impractical.
12. list_journal returns only the caller's plans unless they are a Jira admin (listJournal.js:10,20); README line 16 does not say so.
13. client label is always rovo for MCP calls (preflight.js:123), so the Client column cannot tell Claude from Rovo. README promises "which client".
14. Approve button shows to everyone until getGuardrails returns (index.jsx:138, isAdmin undefined). Use isAdmin === true.
15. Sample preflight JQL (sample.js:25) matches other users' sample issues and hardcodes Done; if the workflow lacks Done the plan shows invalid transitions. Scope to reporter = currentUser().
16. Dependencies are "latest" in package.json; pin versions. defaultSortKey="0" (index.jsx:269) does nothing without sortable cells.
17. rovo:mcp module shape is Preview; cannot be verified offline. Run forge lint before submitting.

## Checked and fine
Manifest module refs resolve (actions, functions, resources, prompt resource path). Scopes cover the REST calls used. Prompt orders preflight, ask yes/no, then commit and blocks same-turn commit. README claims on drift check, 24h expiry, creator-or-admin, 20/min rate limit, 200-plan index, 90-day retention, no egress match the code.
