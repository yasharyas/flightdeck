import { searchIssues, updateIssue, transitionIssue, moveToSprint } from '../lib/jira.js';
import { applyChange } from '../lib/impact.js';
import { getPlan, savePlan, getGuardrails } from '../lib/store.js';
import { ok, err, noAuth, canAct, claim, pool, DAY, FIELD, touched } from './util.js';

export async function commit({ planId } = {}, ctx = {}) {
  const accountId = ctx.accountId;
  if (!accountId) return noAuth();
  const plan = await getPlan(planId);
  if (!plan) return err('NOT_FOUND', 'Plan not found or expired.');
  if (!(await canAct(plan, accountId))) return err('FORBIDDEN', 'Only the plan creator or a Jira admin can commit it.');
  if (!['planned', 'blocked', 'approved'].includes(plan.status)) return err('BAD_STATE', `Plan is ${plan.status}; it can only be committed once.`);
  if (Date.now() - Date.parse(plan.createdAt) > DAY) {
    plan.status = 'expired';
    await savePlan(plan);
    return err('EXPIRED', 'Plan is older than 24 hours. Run preflight_change again.');
  }
  const g = await getGuardrails();
  if (plan.keys.length > g.maxIssues) return err('TOO_MANY', `Plan has ${plan.keys.length} issues; the site limit is ${g.maxIssues}.`);
  if (plan.impact.risk.score > g.riskThreshold && plan.status !== 'approved') {
    return err('APPROVAL_REQUIRED', `Risk ${plan.impact.risk.score} is above the threshold ${g.riskThreshold}. A Jira admin must approve this plan in the Flightdeck page.`);
  }
  const bad = plan.impact.invalid.filter((i) => plan.keys.includes(i.key));
  if (bad.length) return err('INVALID_CHANGE', `${bad.length} issues cannot take this change (${bad.slice(0, 5).map((i) => i.key).join(', ')}). Run preflight_change again without them.`);

  // drift check: nothing may have been edited since preflight
  let now;
  try {
    now = await searchIssues(plan.keys, plan.keys.length);
  } catch (e) {
    return err('JIRA_ERROR', `Drift check failed (HTTP ${e.status || '?'}).`);
  }
  const cur = Object.fromEntries(now.issues.map((s) => [s.key, s]));
  const drifted = plan.keys.filter((k) => cur[k]?.updated !== plan.before[k].updated);
  if (drifted.length) {
    return err('DRIFT', `${drifted.length} issues changed since the preflight (${drifted.slice(0, 5).join(', ')}). Run preflight_change again.`, { drifted });
  }

  if (!(await claim(plan, 'committing'))) return err('BAD_STATE', 'Plan is already being committed.');
  const fields = touched(plan.change);
  const ch = plan.change;
  const after = {}, failed = [];
  const target = (k) => applyChange(plan.before[k], ch, {});
  const done = (k, f, v) => { (after[k] ||= {})[f] = v; };
  const fail = (k, f, e) => failed.push({ key: k, field: f, reason: `Jira rejected the write (HTTP ${e?.status || '?'})` });

  await pool(plan.keys, 5, async (k) => {
    const a = target(k), b = plan.before[k];
    const direct = {}, names = [];
    if (fields.includes('assignee')) { direct.assignee = a.assignee ? { accountId: a.assignee } : null; names.push('assignee'); }
    if (fields.includes('labels')) { direct.labels = a.labels; names.push('labels'); }
    if (fields.includes('priority')) { direct.priority = { name: a.priority }; names.push('priority'); }
    if (fields.includes('parent')) { direct.parent = a.parent ? { key: a.parent } : null; names.push('parent'); }
    if (names.length) {
      try {
        await updateIssue(k, direct);
        for (const f of names) done(k, f, FIELD[f](a));
      } catch (e) { names.forEach((f) => fail(k, f, e)); }
    }
    if (fields.includes('status')) {
      if (b.status === a.status) done(k, 'status', a.status);
      else {
        const t = b.transitions.find((x) => String(x.to).toLowerCase() === a.status.toLowerCase());
        try {
          await transitionIssue(k, t.id);
          done(k, 'status', t.to);
        } catch (e) { fail(k, 'status', e); }
      }
    }
  });

  if (fields.includes('sprint')) {
    const keys = plan.keys.filter((k) => FIELD.sprint(plan.before[k]) !== (ch.sprintId ?? null));
    plan.keys.filter((k) => !keys.includes(k)).forEach((k) => done(k, 'sprint', ch.sprintId ?? null));
    try {
      await moveToSprint(ch.sprintId, keys);
      keys.forEach((k) => done(k, 'sprint', ch.sprintId ?? null));
    } catch (e) { keys.forEach((k) => fail(k, 'sprint', e)); }
  }

  plan.after = after;
  plan.failed = failed;
  plan.status = failed.length ? 'partial' : 'committed';
  plan.committedAt = new Date().toISOString();
  plan.committedBy = accountId;
  await savePlan(plan);
  console.log('commit', plan.id, plan.keys.length, failed.length);
  return ok({
    planId: plan.id, status: plan.status, applied: plan.keys.length - new Set(failed.map((f) => f.key)).size, failed,
    summary: failed.length
      ? `Plan ${plan.id} partly applied: ${failed.length} writes failed. Use revert_plan to undo what was applied.`
      : `Plan ${plan.id} applied to ${plan.keys.length} issues. revert_plan ${plan.id} undoes it.`,
  });
}
