import { isAdmin } from '../lib/jira.js';
import { listPlans, getPlan } from '../lib/store.js';
import { ok, err, noAuth, canAct, has, DAY } from './util.js';

const row = (p) => ({
  id: p.id, createdAt: p.createdAt, createdBy: p.createdBy, client: p.client, issueCount: p.keys.length,
  change: p.change, risk: p.impact.risk.score, status: p.status, committedAt: p.committedAt || null,
});

// Admins see every plan; everyone else sees their own (plans hold issue values they may not be allowed to read).
export async function listJournal(payload = {}, ctx = {}) {
  const accountId = ctx.accountId;
  if (!accountId) return noAuth();
  let since = new Date(Date.now() - 7 * DAY).toISOString();
  if (has(payload.since)) {
    if (Number.isNaN(Date.parse(payload.since))) return err('BAD_INPUT', 'since must be an ISO date.');
    since = new Date(payload.since).toISOString();
  }
  const limit = has(payload.limit) ? Math.min(100, Math.max(1, Math.trunc(Number(payload.limit)) || 20)) : 20;
  const plans = await listPlans({ since, limit, by: (await isAdmin()) ? undefined : accountId });
  return ok({ plans: plans.map(row), summary: `${plans.length} plans since ${since.slice(0, 10)}.` });
}

// Full plan with before/after, for the UI detail view.
export async function getPlanById({ planId } = {}, ctx = {}) {
  if (!ctx.accountId) return noAuth();
  const plan = await getPlan(planId);
  if (!plan) return err('NOT_FOUND', 'Plan not found or expired.');
  if (!(await canAct(plan, ctx.accountId))) return err('FORBIDDEN', 'Only the plan creator or a Jira admin can view it.');
  return ok({ plan });
}
