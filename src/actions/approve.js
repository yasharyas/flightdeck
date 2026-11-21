import { isAdmin } from '../lib/jira.js';
import { getPlan, savePlan, getGuardrails } from '../lib/store.js';
import { ok, err, noAuth, DAY } from './util.js';

// Admin approval for a plan blocked by the risk threshold. The issue-count limit is never waived.
export async function approve({ planId } = {}, ctx = {}) {
  if (!ctx.accountId) return noAuth();
  if (!(await isAdmin())) return err('FORBIDDEN', 'Only a Jira admin can approve a plan.');
  const plan = await getPlan(planId);
  if (!plan) return err('NOT_FOUND', 'Plan not found or expired.');
  if (plan.status !== 'blocked') return err('BAD_STATE', `Plan is ${plan.status}; only blocked plans need approval.`);
  if (Date.now() - Date.parse(plan.createdAt) > DAY) return err('EXPIRED', 'Plan is older than 24 hours.');
  const g = await getGuardrails();
  if (plan.keys.length > g.maxIssues) return err('TOO_MANY', `Plan has ${plan.keys.length} issues; the site limit is ${g.maxIssues}. Narrow the plan.`);
  plan.status = 'approved';
  plan.approvedBy = ctx.accountId;
  plan.approvedAt = new Date().toISOString();
  await savePlan(plan);
  console.log('approve', plan.id);
  return ok({ planId: plan.id, status: plan.status, summary: `Plan ${plan.id} approved. The creator can now commit it.` });
}
