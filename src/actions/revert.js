import { searchIssues, updateIssue, transitionIssue, getTransitions, moveToSprint } from '../lib/jira.js';
import { getPlan, savePlan } from '../lib/store.js';
import { ok, err, noAuth, canAct, claim, pool, csv, KEY, has, FIELD, same } from './util.js';

// Three-way restore: a field is put back only if it still holds the value the commit wrote.
export async function revert({ planId, issueKeys } = {}, ctx = {}) {
  const accountId = ctx.accountId;
  if (!accountId) return noAuth();
  const plan = await getPlan(planId);
  if (!plan) return err('NOT_FOUND', 'Plan not found or expired.');
  if (!(await canAct(plan, accountId))) return err('FORBIDDEN', 'Only the plan creator or a Jira admin can revert it.');
  if (!['committed', 'partial'].includes(plan.status) || !plan.after) return err('BAD_STATE', `Plan is ${plan.status}; only committed plans can be reverted.`);

  const applied = Object.keys(plan.after);
  const done = new Set(plan.revert?.restored || []);
  let want = applied;
  if (has(issueKeys)) {
    want = [...new Set(csv(issueKeys).map((k) => k.toUpperCase()))];
    if (want.length > 200 || !want.every((k) => KEY.test(k))) return err('BAD_INPUT', 'issueKeys must be valid issue keys.');
    const stray = want.filter((k) => !applied.includes(k));
    if (stray.length) return err('BAD_INPUT', `Not part of this plan: ${stray.slice(0, 5).join(', ')}`);
  }
  want = want.filter((k) => !done.has(k));
  if (!want.length) return err('BAD_STATE', 'Nothing left to revert.');

  const prevStatus = plan.status;
  if (!(await claim(plan, 'reverting'))) return err('BAD_STATE', 'Plan is already being reverted.');
  let now;
  try {
    now = await searchIssues(want, want.length);
  } catch (e) {
    plan.status = prevStatus;
    await savePlan(plan);
    return err('JIRA_ERROR', `Could not read current issues (HTTP ${e.status || '?'}).`);
  }
  const cur = Object.fromEntries(now.issues.map((s) => [s.key, s]));
  const skipped = [], restored = [], sprintMoves = new Map(); // sprintId|0 -> keys

  await pool(want, 5, async (k) => {
    const c = cur[k], b = plan.before[k];
    if (!c) { skipped.push({ key: k, field: '*', reason: 'Issue not found or not visible' }); return; }
    const direct = {}, names = [], mine = [];
    let status, sprint = false;
    for (const [f, written] of Object.entries(plan.after[k])) {
      if (same(written, FIELD[f](b))) continue; // nothing to undo
      if (!same(FIELD[f](c), written)) { skipped.push({ key: k, field: f, reason: 'Changed since the commit; left as is' }); continue; }
      if (f === 'assignee') direct.assignee = b.assignee ? { accountId: b.assignee } : null;
      else if (f === 'labels') direct.labels = b.labels;
      else if (f === 'priority') direct.priority = b.priority ? { name: b.priority } : null;
      else if (f === 'parent') direct.parent = b.parent ? { key: b.parent } : null;
      else if (f === 'status') status = b.status;
      else if (f === 'sprint') sprint = true;
      mine.push(f);
    }
    const fail = (f, e) => { skipped.push({ key: k, field: f, reason: `Restore failed (HTTP ${e?.status || '?'})` }); };
    const ok1 = (f) => mine.includes(f);
    if (Object.keys(direct).length) {
      try { await updateIssue(k, direct); } catch (e) { Object.keys(direct).forEach((f) => fail(f, e)); }
    }
    if (status) {
      try {
        const end = await walkBack(k, status, b.statusCategory);
        if (!end) skipped.push({ key: k, field: 'status', reason: `Workflow has no path back to ${status}` });
        else if (end.toLowerCase() !== status.toLowerCase()) skipped.push({ key: k, field: 'status', reason: `No path back to ${status}; moved to ${end}, the closest status of the same kind` });
      } catch (e) { fail('status', e); }
    }
    if (sprint && ok1('sprint')) {
      const id = b.activeSprintId || 0;
      sprintMoves.set(id, [...(sprintMoves.get(id) || []), k]);
    }
    if (!skipped.some((s) => s.key === k)) restored.push(k);
  });

  for (const [id, keys] of sprintMoves) {
    try { await moveToSprint(id, keys); } catch (e) {
      keys.forEach((k) => skipped.push({ key: k, field: 'sprint', reason: `Restore failed (HTTP ${e?.status || '?'})` }));
    }
  }

  const skippedKeys = new Set(skipped.map((s) => s.key));
  const fully = restored.filter((k) => !skippedKeys.has(k));
  const keep = (plan.revert?.skipped || []).filter((s) => !want.includes(s.key));
  plan.revert = { restored: [...done, ...fully], skipped: [...keep, ...skipped] };
  plan.status = applied.every((k) => plan.revert.restored.includes(k)) ? 'reverted' : 'partial';
  plan.revertedAt = new Date().toISOString();
  plan.revertedBy = accountId;
  await savePlan(plan);
  console.log('revert', plan.id, fully.length, skipped.length);
  return ok({
    planId: plan.id, status: plan.status, restored: fully, skipped,
    summary: `Reverted ${fully.length} of ${want.length} issues.` +
      (skipped.length ? ` Skipped ${skipped.length} fields a person changed since the commit or that could not be restored.` : ''),
  });
}

// Walk the workflow back to a status in up to 3 transitions, only through statuses of the same category
// (for example Done -> Reopened -> Open). Returns the status reached, or null if no such step exists.
async function walkBack(key, target, category) {
  const want = target.toLowerCase();
  const seen = new Set();
  let at = null;
  for (let hop = 0; hop < 3; hop++) {
    const ts = (await getTransitions(key)).filter((t) => t.to && !seen.has(t.to.toLowerCase()));
    const t = ts.find((x) => x.to.toLowerCase() === want) || ts.find((x) => x.category && x.category === category);
    if (!t) break;
    await transitionIssue(key, t.id);
    at = t.to;
    if (at.toLowerCase() === want) break;
    seen.add(at.toLowerCase());
  }
  return at;
}
