# Codegeist 2026: rules as read on 21 Nov 2026

Sources: official rules https://codegeist2026.devpost.com/rules (read in a browser; Devpost refuses automated fetchers), Forge docs on developer.atlassian.com (pages listed at the end), 2024 gallery https://codegeistunleashed.devpost.com/project-gallery.

## Dates (Pacific Time)
- Submission period: 27 Oct 2026 09:00 to **22 Dec 2026 12:00 PT** (= 23 Dec 01:30 IST).
- Judging: 5 Jan to 3 Feb 2027. Winners on or around 15 Feb 2027.

## Eligibility
- Individuals of age of majority where they live; teams; organisations.
- Excluded: residents where US or local law forbids taking part, named list "Brazil, Quebec, Russia, Belarus, Crimea, Cuba, Iran, North Korea, Syria, Sudan, Myanmar" plus OFAC countries. **India is not excluded.** A solo individual in India is eligible.
- Excluded people: Atlassian/Devpost staff and family, judges and their employers, anyone with sponsor funding for the project.

## What must be built
- A Forge app integrating at least one of Jira, Confluence, JSM, Bitbucket, Teamwork Graph, Rovo, entered in one category:
  Apps for Software Teams / Apps for Business Teams / Apps for Specialized Industries.
- Must install in a judge's test environment via an **installation link**, run consistently, and work as shown in the video and text.
- New or existing: new and unpublished before 27 Oct 2026, or an older project rebuilt on Forge after 27 Oct with a manifest and at least one module. Ours is new.
- Original work, solely owned; open source allowed if licences are honoured and we build on top.

## Submission must include
- Demo video **under 5 minutes**, showing the app working, **public on YouTube**, no third party trademarks or copyrighted music without permission.
- Installation link (Developer console > Distribution > Sharing).
- Setup instructions for judges covering every configuration step.
- Text description of features; how it meets the tech requirement; category and bonus choice with a bonus write-up.
- English.

## Prizes (correction to the background)
- Main prizes are **per category**: $15,000, $8,000, $5,000 **in each of the 3 categories** (9 main prizes, $84k). Not a single overall top 3.
- Bonus, **6 winners each, $1,500**:
  - Best Agents: Forge app with `rovo:agent`, `rovo:agentConnector`, or reusable `rovo:skill`/`action` modules other agents can call.
  - **Best app with Atlassian MCP: Forge app that exposes tools via the Atlassian MCP server using the `rovo:mcp` module**; may add open-source skill.md files for third party agents.
  - Best Teamwork Graph integration: connects data into the graph and/or consumes the Teamwork Graph API.
  - Best Marketplace published app: listed or submitted for listing (needs link or review ticket).
- Participation swag to the first 300 eligible submissions.
- One submission can win **one main prize plus one bonus**. Multiple distinct submissions allowed.

## Judging
- Stage 1 pass/fail: fits theme, uses the required APIs.
- Stage 2, equal weight: Technological implementation ("not just a shallow wrapper or a single hardcoded demo path"), Design (complete product, not a proof of concept), Potential impact (specific real problem and audience), Innovation, Presentation (video shows it end to end; problem, audience, why it matters).
- Tie break in that criteria order (tech implementation first).

## Payment and tax
- Paid to the individual after a winner affidavit and forms, returned within 10 business days; prize delivered within 60 days of forms. Mailed or bank transfer.
- Winner pays wiring and FX fees and their own taxes. Non-US residents may have to file **W-8BEN**; sponsor may withhold part to meet US or other tax law. (India-US treaty claims go on the W-8BEN; Indian income tax on prize winnings is Yash's to check with a CA; not advice.)
- Identity and role verification before any award.

## Platform facts (Forge docs, Nov 2026)
- Node 22.23.4+ or 24.22.1+ (we have 24.16.0: **needs an upgrade to 24.22.1+**). CLI `npm i -g @forge/cli`; `forge login` needs an Atlassian API token (Yash's step).
- Forge is usage billed since 1 Jan 2026 with a free monthly allowance per app (200,000 GB-s compute, 0.1 GB KVS reads/writes, 1 GB logs, 1 hr SQL compute). A hackathon app stays well inside it. **Forge LLM has no free allowance**: we will not use it.
- Function timeouts: action and web trigger 55 s; async/scheduled up to 900 s. Memory 512 MB default. Payload 5 MB. KVS value 240 KiB, 4,000 reads and writes/min per install.
- `rovo:agent`: name max 30 chars, prompt, conversationStarters, actions. Actions: `action` module with function, actionVerb (GET/CREATE/UPDATE/DELETE/TRIGGER), typed inputs; read the user from `context.accountId`, never trust inputs for authorisation. Automation-triggered agents only run GET actions.
- `rovo:mcp` (**Preview**, Oct 2026): one per app, lists up to 50 action keys as tools; tools usable by Rovo Studio agents and, once a site admin enables it per install, by external MCP clients at `https://mcp.atlassian.com/forge/<appId>` with OAuth 2.1. Needs CLI 13.3.0+. Published only weeks before the contest opened, so likely the least entered bonus.
- Teamwork Graph: `graph:connector` module with `@forge/teamwork-graph`; status label not found; tutorial says must install into a Jira site.
- Rovo is included on the Forge **demo site** (`forge site provision`, 90 days, enterprise Jira/Confluence/JSM/Rovo, seeded data). Rovo on a plain dev site: not confirmed. Rovo credits are paid by the customer org, not the developer.
- Distribution: deploy to production, then Developer console > app > Distribution > Sharing > copy installation link.

## Past winners (2024, Codegeist Unleashed, AI theme)
138 projects in the gallery. Winners were mostly practical AI helpers in one product: Tably (Confluence pages as databases), Ada AI (code review in Bitbucket), Gomood (sentiment in Jira), Junebug (security scan in Bitbucket raising Jira issues), TLDR This Issue, AI Release Notes, Rock Your Sprint Review, Meeting Miner. Pattern: one clear job for a named team, working inside the product, visible result in seconds. Submission counts per bonus were not visible. Roughly 138 entries against thousands registered implies about 3 to 5 percent of registrants submit.

## Forge pages read
platform-limits, getting-started, limits-invocation, limits-kvs-ce, limits-sql, forge-platform-pricing, manifest-reference/modules/rovo-agent, rovo-action, rovo-mcp, build-a-hello-world-rovo-agent, build-a-hello-world-rovo-mcp, ai-development-toolkit/forge-mcp, build-a-teamwork-graph-connector, teamwork-graph-connector, distribute-your-apps, provision-a-demo-development-site, ui-kit/overview, ui-kit, whats-coming. All under https://developer.atlassian.com/platform/forge/.
