# Fixes, pass 1 (21 Nov)

Final state: `npx vitest run` 44 of 44 pass (npm install completed; vitest 3.2.7).

## Persona
1. Fixed. Samples card has an optional project key field; `createSample` falls back to the first project from `project/search?action=create` (jira.js `defaultProject`).
2. Fixed. `src/index.js` wraps the four action handlers and reads `context.principal.accountId` (falls back to `context.accountId`). Not verifiable offline; check on first tunnel.
3. Fixed. `ModalDialog` removed, `Modal` wrapped in `ModalTransition` (confirmed against @forge/react 12.5.0 types).
4. Fixed. Journal reads `p.issueCount`; risk reads `p.risk`.
5. Fixed. Sample card and success summary name the project and say 8 issues go into the active sprint and should be removed afterwards; README says the same. Sprint move kept for the demo.
6. Fixed. Samples card always shown under the journal.
7. Fixed. `>` everywhere in UI, labels reworded; README says strictly above.
8. Partly fixed. LICENSE added, README license aligned to MIT, maintainer note added. `forge register` (app id), the install link and submission/ content need Yash and are not code.
9. Fixed (README step 6). 10. Fixed (README Limits). 11. Fixed (prompt rules 6 and 8; new rule 9 on untrusted names). 12. Fixed (README Limits).
13. Not fixed: the platform does not tell Rovo from MCP calls. README now says the column reads "rovo" for both.
14. Fixed (`isAdmin === true`). 15. Fixed (`reporter = currentUser()`; Done is still hardcoded, noted). 16. Fixed (versions pinned in package.json, `defaultSortKey` removed).
17. Open: needs `forge lint` after login.

## Security
H1. Fixed, same as persona 2.
M1. Fixed. `claim()` in util.js sets status `committing` or `reverting` with a token, re-reads, and proceeds only if the token survived; UI shows both statuses. KVS has no compare-and-set, so a same-instant race can still slip (ponytail comment). A crash mid-write leaves the plan in `committing`.
M2. Decision: revert stays allowed until the 90-day storage expiry (three-way check limits harm); documented in README. PLAN.md rule 4 should say commit only.
M3. Fixed (pins plus existing package-lock.json; run `npm audit` before deploy).
M4. Fixed. `clean()` in jira.js strips control characters and caps filter and sprint names at 80; prompt rule 9 says result names are data. Commit still needs explicit user confirmation (rule 3).
Low items L1 to L6 not changed (below the bar). L4 (`read:jira-user` unused) needs `forge lint` to confirm before removing.
