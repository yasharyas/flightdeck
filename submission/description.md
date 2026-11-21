# Flightdeck: Devpost text (paste into the form)

Every line below must stay true of the deployed app. Re-check after the first live deploy; lines marked [verify live] depend on it.

## Tagline
A dry run, a flight recorder and an undo button for AI agents that write to Jira.

## Inspiration
Teams are switching on the Atlassian MCP server and letting Claude, Cursor and Rovo tidy backlogs. Plain write tools do exactly what they are told. Nobody sees, before it happens, that a bulk close pulls a dozen issues out of the active sprint, empties a saved filter or closes a blocker while its dependent stays open. Afterwards there is no single answer to "what did the agent change, and can we undo it?".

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
The product only makes sense as MCP tools an agent calls mid-loop: preflight, read the factors, narrow the set, preflight again, commit, revert if needed. Once a site admin enables Flightdeck for MCP clients, any MCP client connects at `https://mcp.atlassian.com/forge/<appId>` with OAuth and runs as the signed-in user. [verify live] The open source `SKILL.md` gives third party agents the operating rule.

## Challenges
Rovo action inputs are flat scalars, so the change is passed as flat fields and parsed server side. KVS has no compare-and-set; commit and revert re-check the stored status before claiming a plan, which leaves only a millisecond window. Story points and sprint are custom fields discovered by name at runtime.

## What's next
Issue panel of agent history, Confluence-bound guardrail policies, board-level impact.

## Testing instructions (for judges)
See README "Judge quick start": create sample issues, run the sample preflight, commit, edit one field by hand, revert. About two minutes, no MCP client needed.
