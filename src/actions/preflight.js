import { randomUUID } from 'node:crypto';
import { searchIssues, getTransitions, getFilters, filterMembers, getSprint } from '../lib/jira.js';
import { applyChange, computeImpact } from '../lib/impact.js';
import { savePlan, getGuardrails, allowPreflight } from '../lib/store.js';
import { ok, err, KEY, has, csv, noAuth, pool } from './util.js';

const LABEL = /^\S{1,255}$/;

// Flat action inputs -> Change. Returns { change } or { error }.
export function parseChange(p = {}) {
  const c = {};
  const bad = (m) => ({ error: m });
  if (has(p.transition)) {
    if (typeof p.transition !== 'string' || p.transition.length > 255) return bad('transition must be a status name up to 255 characters');
    c.transition = p.transition.trim();
  }
  if (has(p.assignee)) {
    const a = String(p.assignee).trim();
    if (a.toLowerCase() === 'none') c.assignee = null;
    else if (/^[A-Za-z0-9:_-]{1,128}$/.test(a)) c.assignee = a;
    else return bad('assignee must be an Atlassian accountId or "none"');
  }
  for (const f of ['labelsAdd', 'labelsRemove']) {
    if (!has(p[f])) continue;
    const l = csv(p[f]);
    if (l.length > 50 || !l.every((x) => LABEL.test(x))) return bad(`${f}: labels must have no spaces, max 255 chars, max 50 labels`);
    if (l.length) c[f] = l;
  }
  if (has(p.sprintId)) {
    const n = Number(p.sprintId);
    if (!Number.isInteger(n) || n < 0) return bad('sprintId must be a non-negative integer (0 removes from sprint)');
    c.sprintId = n === 0 ? null : n;
  }
  if (has(p.parent)) {
    const k = String(p.parent).trim();
    if (k.toLowerCase() === 'none') c.parent = null;
    else if (KEY.test(k)) c.parent = k;
    else return bad('parent must be an issue key or "none"');
  }
  if (has(p.priority)) {
    if (typeof p.priority !== 'string' || p.priority.length > 255) return bad('priority must be a name up to 255 characters');
    c.priority = p.priority.trim();
  }
  if (!Object.keys(c).length) return bad('Specify at least one change (transition, assignee, labelsAdd, labelsRemove, sprintId, parent, priority).');
  return { change: c };
}

export function parseTarget(p = {}) {
  const hasJql = has(p.jql), hasKeys = has(p.issueKeys);
  if (hasJql === hasKeys) return { error: 'Provide exactly one of jql or issueKeys.' };
  if (hasJql) {
    if (typeof p.jql !== 'string' || p.jql.length > 2000) return { error: 'jql must be a string up to 2000 characters.' };
    return { jql: p.jql };
  }
  const keys = [...new Set(csv(p.issueKeys).map((k) => k.toUpperCase()))];
  if (!keys.length || keys.length > 200) return { error: 'issueKeys must hold 1 to 200 keys.' };
  const badKey = keys.find((k) => !KEY.test(k));
  if (badKey) return { error: `Invalid issue key: ${badKey.slice(0, 40)}` };
  return { keys };
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function summarise(plan, g) {
  const i = plan.impact;
  const parts = [`Plan ${plan.id}: ${plural(plan.keys.length, 'issue')}, risk ${i.risk.score}/100`];
  if (i.sprint.leaving.length) parts.push(`${plural(i.sprint.leaving.length, 'issue')} (${i.sprint.points} points) leave the active sprint`);
  if (i.blockers.length) parts.push(`${plural(i.blockers.length, 'blocker link')} break`);
  const lose = i.filters.filter((f) => f.losing.length).length;
  if (lose) parts.push(`${plural(lose, 'saved filter')} lose issues`);
  if (i.invalid.length) parts.push(`${plural(i.invalid.length, 'change')} not allowed`);
  let s = parts.join('; ') + '.';
  if (plan.keys.length > g.maxIssues) s += ` Blocked: over the ${g.maxIssues} issue limit.`;
  else if (plan.status === 'blocked') s += ` Blocked: risk is above ${g.riskThreshold}, a Jira admin must approve it in the Flightdeck page.`;
  else if (plan.client !== 'ui') s += ' Ask the user to confirm before commit_plan.';
  return s;
}

export async function preflight(payload = {}, ctx = {}) {
  const accountId = ctx.accountId;
  if (!accountId) return noAuth();
  if (!(await allowPreflight(accountId))) return err('RATE_LIMITED', 'Max 20 preflights per minute. Wait and retry.');
  const t = parseTarget(payload);
  if (t.error) return err('BAD_INPUT', t.error);
  const c = parseChange(payload);
  if (c.error) return err('BAD_INPUT', c.error);
  const change = c.change;

  let found;
  try {
    found = await searchIssues(t.keys || t.jql, 200);
  } catch (e) {
    return err('JIRA_ERROR', `Search failed (HTTP ${e.status || '?'}). Check the JQL and your permissions.`);
  }
  if (found.truncated) return err('TOO_MANY', 'More than 200 issues match. Narrow the JQL.');
  if (!found.issues.length) return err('NO_ISSUES', 'No issues matched, or you cannot see them.');

  const keys = found.issues.map((s) => s.key);
  const before = Object.fromEntries(found.issues.map((s) => [s.key, s]));
  try {
    if (change.transition) {
      await pool(keys, 10, async (k) => { before[k].transitions = await getTransitions(k); });
    }
    const sprints = found.sprints;
    if (change.sprintId && !sprints.some((s) => s.id === change.sprintId)) {
      try { sprints.push(await getSprint(change.sprintId)); } catch { return err('BAD_INPUT', `Sprint ${change.sprintId} not found or not visible to you.`); }
    }
    const guardrails = await getGuardrails();
    let filters = [];
    try { filters = await getFilters(); } catch { /* filters are optional */ }
    const members = {};
    await pool(filters, 5, async (f) => {
      const m = await filterMembers(f.id, keys);
      if (m) members[f.id] = m;
    });
    filters = filters.filter((f) => f.id in members);
    const after = Object.fromEntries(keys.map((k) => [k, applyChange(before[k], change, { sprints })]));
    const impact = computeImpact({ before, after, filters, filterMembers: members, sprints, guardrails, accountId });
    if (t.keys) {
      for (const k of t.keys.filter((x) => !(x in before))) impact.invalid.push({ key: k, reason: 'Not found or not visible to you; excluded from the plan' });
    }
    const plan = {
      id: randomUUID(), createdAt: new Date().toISOString(), createdBy: accountId, client: ctx.client || 'agent',
      change, keys, before, impact,
      status: impact.risk.score > guardrails.riskThreshold || keys.length > guardrails.maxIssues ? 'blocked' : 'planned',
    };
    await savePlan(plan);
    console.log('preflight', plan.id, keys.length, impact.risk.score);
    return ok({
      planId: plan.id, status: plan.status, issueCount: keys.length, risk: impact.risk, impact,
      requiresApproval: plan.status === 'blocked', summary: summarise(plan, guardrails),
    });
  } catch (e) {
    return err('JIRA_ERROR', `Preflight failed (HTTP ${e.status || '?'}).`);
  }
}
