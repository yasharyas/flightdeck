# Flightdeck demo film: script and shot list (target 3:45, hard cap 4:50)

Launch-film energy: moving end card, no blank holds, music bed never stops (cleared or own music only; no third party trademarks beyond the Atlassian products the app runs in). Every shot is a real screen recording of the working app on Yash's demo site. Nothing mocked. Record at 1920x1080, browser zoom 110 percent, Jira light theme.

| # | Time | Shot (screen) | Voice / on-screen line |
|---|---|---|---|
| 1 | 0:00-0:12 | Black, then one line of type: "Your agent just closed 40 Jira issues." Cut to a sprint board losing cards (recorded by running a real bulk change on sample issues on a throwaway project). | "Teams now let AI agents write to Jira. They do exactly what they are told." |
| 2 | 0:12-0:30 | Same board, a saved filter now empty, a blocker closed with its dependent open. | "Nobody saw that the sprint lost 31 points, a filter went empty and a blocker closed early. And there is no undo." |
| 3 | 0:30-0:40 | Title: Flightdeck. Subline: dry run, flight recorder, undo. | "Flightdeck is a dry run, a flight recorder and an undo button for agents in Jira." |
| 4 | 0:40-1:25 | Claude (external MCP client) with Flightdeck connected via mcp.atlassian.com. Prompt: "Close every issue labelled legacy-auth." Claude calls preflight_change. Show the returned risk score and factors. | "Before writing, the agent preflights. Flightdeck simulates the change and returns facts: issues leaving the sprint, filters losing issues, broken blockers, and a risk score built from named factors." |
| 5 | 1:25-1:55 | Claude narrows the set itself, preflights again, lower score, asks the user, commits. | "The agent reads the factors, narrows the change and tries again. Then it asks before it commits." |
| 6 | 1:55-2:25 | A broader attempt above the threshold: commit refused. Jira page shows the plan, admin clicks Approve (or Reject). | "Above the site's risk threshold, commit is refused until an admin approves it." |
| 7 | 2:25-3:05 | A person edits one issue by hand. Revert from the page. Result lists restored issues and the one skipped field. | "Revert restores every field, except the one a person changed after the commit. Human work is never overwritten." |
| 8 | 3:05-3:30 | Rovo chat, Flightdeck Pilot: "What did agents change this week?" Journal answer. | "Inside Jira, the Rovo agent uses the same tools." |
| 9 | 3:30-3:45 | Journal page, then a simple architecture card: agent > rovo:mcp / rovo:agent > actions > asUser Jira + KVS. | "Built on Forge with rovo:mcp. Every call runs as the user. No extra AI cost." |
| 10 | 3:45-3:55 | Moving end card: Flightdeck, "Let agents touch Jira. Keep the undo." | (music resolves) |

Truth checks before recording: shot 4 needs the external MCP connection to work on the site (if Preview blocks it, replace shots 4-5 with the Rovo agent and drop the Claude line). Shot 1's numbers must be the real numbers from the recorded run; update the voice line to match. Bonus line in shot 9 only if true on the day.

Fonts for cards: Satoshi. Palette: Atlassian blue and neutral greys, no purple. No captions overlaid as badges; no watermarks.
