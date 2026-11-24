# Flightdeck privacy policy

Last updated: 24 November 2026. Contact: yasharya2601@gmail.com

Flightdeck is a Forge app that runs on Atlassian infrastructure. It has no servers of its own and sends no data outside Atlassian.

## What it stores
For each plan an agent or user creates, Flightdeck stores in Forge storage on your site:
- the Atlassian account ID of the person who created the plan,
- the issue keys in the plan and the values of the fields the plan changes (status, assignee account ID, labels, sprint, parent, priority), before and after,
- the impact report and risk score, and timestamps.

It never stores issue descriptions, comments or attachments. It also keeps a per-user counter for rate limiting, and the issue keys of your latest sample batch.

## How long
Plans expire after 90 days. Uninstalling the app removes its Forge storage.

## How it is used
Only to show the journal, compute impact, commit and revert plans. All Jira reads and writes run as the calling user, with that user's permissions. No analytics, no advertising, no sharing with third parties.

## Your choices
A site admin can uninstall the app at any time. Questions or deletion requests: yasharya2601@gmail.com.
