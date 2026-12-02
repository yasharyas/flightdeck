# Flightdeck: Devpost text (paste into the form)

Every line below must stay true of the deployed app. Verified live on 24 Nov 2026 (Rovo agent, and Claude Code over MCP).

## Tagline
A dry run, a flight recorder and an undo button for AI agents that write to Jira.

## Inspiration
Teams are switching on the Atlassian MCP server and letting Claude, Cursor and Rovo tidy backlogs. Plain write tools do exactly what they are told. Nobody sees, before it happens, that a bulk change pulls a dozen issues out of the active sprint, empties a saved filter or closes an issue while its blocker is still open. Afterwards there is no single answer to "what did the agent change, and can we undo it?".

## What it does
Flightdeck gives agents a governed write path for bulk Jira changes, in three steps.
- **Preflight** (`preflight_change`) writes nothing. For a JQL or up to 200 issue keys and a change (status, assignee, labels, sprint, parent, priority) it reports issues and story points leaving the active sprint, saved filters that would lose issues, blocker links that would break, transitions the workflow does not allow, and a 0 to 100 risk score built from named factors, each with its points.
- **Commit** (`commit_plan`) applies the plan only if no issue changed since the preflight, the plan is under 24 hours old, and its risk is under the site threshold or an admin approved it. It snapshots every touched field.
- **Revert** (`revert_plan`) restores those fields with a three-way check: any field a person edited after the commit is skipped and reported, never overwritten.

A Jira page shows the journal of every plan, a before and after diff, approval and revert. A Rovo agent, Flightdeck Pilot, uses the same tools inside Jira. `skill/SKILL.md` teaches third party agents to route bulk writes through Flightdeck.

Flightdeck is honest about its limits: it is a governed path, not a gate, and cannot stop an agent that uses other write tools.

## How we built it
Forge, Node 24 runtime, UI Kit, Forge KVS. Four `action` modules are exposed twice: to the `rovo:agent` and to external agents through the `rovo:mcp` module on the Atlassian MCP server. All Jira calls run `asUser`, so an agent never exceeds the permissions of the person behind it. The impact engine is pure JavaScript: a JQL subset evaluator (returns "unknown" rather than guessing outside its subset), an in-memory change simulator, set diffs over sprints, filters and the link graph, and an explainable risk score. Filter losses are checked against live Jira; predicted gains are best effort. No LLM calls of our own: the reasoning stays with the agent, Flightdeck supplies facts.

## How it meets the technology requirement
Forge app with `rovo:mcp` (tools: preflight_change, commit_plan, revert_plan, list_journal), `rovo:agent`, `action`, `jira:globalPage` and `function` modules; integrates Jira and Rovo.

## Bonus write-up: Best app with Atlassian MCP
The product only makes sense as MCP tools an agent calls mid-loop: preflight, read the factors, narrow the set, preflight again, commit, revert if needed. Once a site admin enables Flightdeck for MCP clients, any MCP client connects at `https://mcp.atlassian.com/forge/48073e09-1cc5-493e-b489-aaaf723b9712` with OAuth and runs as the signed-in user. The open source `SKILL.md` gives third party agents the operating rule.

## Challenges
Rovo action inputs are flat scalars, so the change is passed as flat fields and parsed server side. KVS has no compare-and-set; commit and revert re-check the stored status before claiming a plan, which leaves only a millisecond window. Story points and sprint are custom fields discovered by name at runtime. Undo depends on the workflow: some workflows have no transition back from Done, so revert walks back up to three steps through statuses of the same kind and, if it cannot reach the exact status, stops at the closest one and says so. The sample issues therefore go into a software project, whose default workflow can go back.

## What's next
Issue panel of agent history, Confluence-bound guardrail policies, board-level impact.

## Installation link
https://developer.atlassian.com/console/install/48073e09-1cc5-493e-b489-aaaf723b9712?signature=AYABeEsHW3EzrwdW2iMuGk6ZeCkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB4aigJQExeSbDNAdV8l%2BafAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDP7JYM%2BQSUVXAmfZSAIBEIA7oFgGp%2Fbo3ubtNVpeq8i12oPzO7bggUsQyPYjrtm43fEmMcjtnJdhIr06jh25uLAyH9%2FVyCY8QXFAaqQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF570meXMYmTZeqTwmgpp6cAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMmsy3a9ZB6PY7kuarAgEQgDuyiFEbQkt%2BJ4EMACK4lTVyC4BXeyvL%2BXn8j3bQXp4N5P1Am2%2BjlAC8gdMvM9ECOhEz7QfAqEIOU1h7AQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAR6F0ma0Xfh%2BnbHxOsih%2BfMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx%2Bg4WWKk86Q%2B6GWEkCARCAO1Rizi9kKLxuO%2FZOTm4fd5fBFYQhBXk%2BeY6ixA192vZYGMNUkOaOIaoFzDGasIaUWjCAPJ5pp6eCCh4tAgAAAAAMAAAQAAAAAAAAAAAAAAAAADqXf8L9I82kqBXCl5dBm23%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLsPb5iwpqUPBNilAeXRZ3FCv2QxIrHj%2BWxyON5%2B96b7goeByn%2Bl2FUNqaboIYeKPlso3y0JO%2FbXuaiL2Dx4SSuVZA%3D&product=jira

## Testing instructions (for judges)
See README "Judge quick start": create sample issues (Flightdeck picks a software project, with an active sprint if there is one), run the sample preflight, commit, edit one field by hand, revert. About two minutes, no MCP client needed.
