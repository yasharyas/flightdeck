# Flightdeck

A dry run, a flight recorder and an undo button for AI agents that write to Jira.

Before an agent (Claude, Cursor, Rovo) changes many issues, Flightdeck computes what the change would do: issues and story points leaving an active sprint, saved filters that lose issues, blocker links that would break, transitions the workflow does not allow, and a 0 to 100 risk score built from named factors. It then applies the change with a drift check, journals a before-snapshot, and can restore it later while skipping any field a person edited in the meantime.

Flightdeck is a governed write path, not a gate. It cannot stop an agent from using other Jira write tools. It protects the changes that are routed through it.

Category: Apps for Software Teams. Bonus: Best app with Atlassian MCP (`rovo:mcp`).

## What is included

- Four tools, usable by Rovo agents and through the Atlassian MCP server:
  - `preflight_change`: dry run for a bulk change (JQL or up to 200 issue keys). Writes nothing. Returns a plan id and the impact report.
  - `commit_plan`: applies a plan. Refuses on drift, on plans older than 24 hours, and on risk above the site threshold unless an admin approved.
  - `revert_plan`: three-way restore. Reports fields it skipped because a person edited them after the commit.
  - `list_journal`: recent plans, newest first.
- A Jira global page, "Flightdeck": the journal, plan detail with a before and after diff, a Revert button, an admin approval for plans above the risk threshold, and sample buttons for a cold install.
- A Rovo agent, "Flightdeck Pilot", so the app can be used inside Jira without any external client.
- `skill/SKILL.md`, an open source skill file telling third party agents to route bulk Jira writes through Flightdeck.
- Guardrails: max issues per plan (default 50) and a risk threshold (default 60) above which commit is refused unless an admin approves it in the page.

Not included: Confluence features, any LLM (paid or Forge LLM), issue panel of "touched by agents", issue history explanation. Filter impact reports issues a filter would lose exactly; predicting issues it would gain is best effort and may be absent.

## Install

Open the installation link and pick your Jira site:

[Install Flightdeck on Jira](https://developer.atlassian.com/console/install/48073e09-1cc5-493e-b489-aaaf723b9712?signature=AYABeEsHW3EzrwdW2iMuGk6ZeCkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB4aigJQExeSbDNAdV8l%2BafAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDP7JYM%2BQSUVXAmfZSAIBEIA7oFgGp%2Fbo3ubtNVpeq8i12oPzO7bggUsQyPYjrtm43fEmMcjtnJdhIr06jh25uLAyH9%2FVyCY8QXFAaqQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF570meXMYmTZeqTwmgpp6cAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMmsy3a9ZB6PY7kuarAgEQgDuyiFEbQkt%2BJ4EMACK4lTVyC4BXeyvL%2BXn8j3bQXp4N5P1Am2%2BjlAC8gdMvM9ECOhEz7QfAqEIOU1h7AQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAR6F0ma0Xfh%2BnbHxOsih%2BfMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx%2Bg4WWKk86Q%2B6GWEkCARCAO1Rizi9kKLxuO%2FZOTm4fd5fBFYQhBXk%2BeY6ixA192vZYGMNUkOaOIaoFzDGasIaUWjCAPJ5pp6eCCh4tAgAAAAAMAAAQAAAAAAAAAAAAAAAAADqXf8L9I82kqBXCl5dBm23%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLsPb5iwpqUPBNilAeXRZ3FCv2QxIrHj%2BWxyON5%2B96b7goeByn%2Bl2FUNqaboIYeKPlso3y0JO%2FbXuaiL2Dx4SSuVZA%3D&product=jira)

You need to be able to install apps on the site. After install, Flightdeck appears in the Jira left navigation under Apps.

## Judge quick start (under 2 minutes)

1. Open Jira, then Apps, then Flightdeck.
2. In the Samples card, leave the project key empty (Flightdeck picks a software project, with an active sprint if there is one) and click **Create sample issues**. This creates 12 labelled issues there, links five of them as blockers, and, if the project has an active sprint, adds 8 of them to it. Delete them or take them out of the sprint afterwards. The sample preflight only looks at sample issues you reported.
3. Click **Run sample preflight**. Read the impact report: the risk factors show how each part of the risk score was built, with points and detail lines.
4. Open the plan from the journal. Review the before and after diff.
5. Commit the plan. If its risk is above the threshold, the commit is refused until an admin approves it in the same page (risk strictly above the threshold). This is the guardrail working, not a fault.
6. Edit the status, labels or other field the plan changed on one issue by hand in Jira, then click **Revert**. Flightdeck restores everything except that field and lists it as skipped.

Optional: open the Rovo chat, pick Flightdeck Pilot, and try "Preflight closing every issue labelled legacy-auth".

## Connect an external MCP client

`rovo:mcp` is in Preview at the time of writing, so details can change.

1. A site admin opens Atlassian Administration, then Connected apps, finds Flightdeck, and enables it for MCP clients.
2. In your MCP client (for example Claude), add a remote MCP server at:

   `https://mcp.atlassian.com/forge/<appId>`

   Replace `<appId>` with the Flightdeck app id (the UUID part of the app ARI shown in the Developer console).
3. Sign in with OAuth when the client asks. Calls run as you, with your Jira permissions.
4. Give the agent `skill/SKILL.md` so it knows to preflight before any bulk write.

## Developer setup

Requirements: Node 24.22.1 or newer (or 22.23.4 or newer), Forge CLI 13.3.0 or newer, an Atlassian account and API token.

```
npm install -g @forge/cli
forge login
npm install --no-audit --no-fund
npm test
forge register          # once; writes the app id into manifest.yml
forge lint
forge deploy
forge install           # choose Jira and your site
forge tunnel            # optional, for live development
```

Tests mock `@forge/api` and `@forge/kvs`, so `npm test` needs no login or network.

## Permissions and why

All Jira calls run as the calling user (`asUser`). Flightdeck never writes as the app, so an agent can never do more than the person behind it.

| Scope | Why |
|---|---|
| `read:jira-work` | Search issues, read fields, transitions, links and saved filters for the impact report |
| `write:jira-work` | Update fields and transition issues on commit and revert; create sample issues |
| `read:jira-user` | Resolve assignee account ids |
| `read:board-scope:jira-software` | Find boards for sprint lookup |
| `write:board-scope:jira-software` | Move issues to the backlog when a plan takes them out of a sprint |
| `read:project:jira` | List the boards of a project (required by the board API) |
| `read:sprint:jira-software` | Read sprint name and state to detect issues leaving an active sprint |
| `write:sprint:jira-software` | Move issues between sprints when a plan changes the sprint |
| `storage:app` | Store plans, the journal and guardrail settings in Forge storage |

The manifest declares no external egress. No data leaves Atlassian, and there are no secrets.

## Data stored and retention

- Stored in Forge KVS, per installation: plans, a journal index (latest 200 plan ids), the guardrail settings and a per-user rate-limit counter.
- A plan holds the issue keys, the change request, a snapshot of only the fields the plan touches (before and after), the impact report, who created it, and timestamps.
- Not stored: descriptions, comments, attachments, or any field the plan does not touch.
- Retention: plans are treated as expired and dropped after 90 days. The journal keeps the latest 200.
- Logs carry plan ids and counts only, never issue content.
- Uninstalling the app removes its storage.

## Limits

- Up to 200 issues per request; plans above the site maximum (default 50) are refused.
- Supported change fields: status transition, assignee, labels add and remove, sprint, parent, priority.
- A plan expires 24 hours after preflight, is committed once, and only by its creator or an admin.
- 20 preflights per user per minute.
- Saved filter checks cover a JQL subset (equality, IN, IS EMPTY, AND, OR and parentheses over project, status, status category, assignee, labels, sprint, priority and parent). Filters outside it are reported as unknown, not safe.
- Revert restores touched fields only and skips fields a person changed after the commit. Revert is allowed until a plan drops out of storage at 90 days. A revert puts sprint membership back to the issue's previous active sprint or the backlog; membership of future sprints is not journalled.
- The journal shows every plan to Jira admins and only your own plans to everyone else. The client column reads "rovo" for both Rovo and MCP calls, because the platform does not say which one called.
- Agent chats cannot look a person up by name; assignee changes need an Atlassian accountId.
- Forge limits apply: 55 second action timeout, KVS rate limits per install.
- `rovo:mcp` is Preview. External clients need an admin to enable the app first.
- Governed path, not enforcement: agents with other Jira write tools can bypass Flightdeck.

## License

MIT, see `LICENSE`.
