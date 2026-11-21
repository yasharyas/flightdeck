import { randomUUID } from 'node:crypto';
import { isAdmin } from '../lib/jira.js';
import { getPlan, savePlan } from '../lib/store.js';

export const ok = (o) => ({ ok: true, ...o });
export const err = (code, message, extra) => ({ ok: false, error: { code, message }, ...extra });
export const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
export const DAY = 864e5;
export const has = (v) => v !== undefined && v !== null && v !== '';
export const csv = (s) => String(s).split(',').map((x) => x.trim()).filter(Boolean);
export const noAuth = () => err('UNAUTHENTICATED', 'No signed-in user in the request context.');

// creator or Jira admin
export async function canAct(plan, accountId) {
  return plan.createdBy === accountId || (await isAdmin());
}

// run fn over items, n at a time
export async function pool(items, n, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += n) out.push(...(await Promise.all(items.slice(i, i + n).map(fn))));
  return out;
}

// value of a journalled field on an IssueSnap
export const FIELD = {
  status: (s) => s.status,
  assignee: (s) => s.assignee ?? null,
  labels: (s) => [...(s.labels || [])].sort(),
  sprint: (s) => s.activeSprintId ?? null, // ponytail: future-sprint membership is not journalled
  parent: (s) => s.parent ?? null,
  priority: (s) => s.priority ?? null,
};
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// journalled fields a Change touches
export function touched(change) {
  const t = [];
  if (change.transition) t.push('status');
  if ('assignee' in change) t.push('assignee');
  if (change.labelsAdd?.length || change.labelsRemove?.length) t.push('labels');
  if ('sprintId' in change) t.push('sprint');
  if ('parent' in change) t.push('parent');
  if (change.priority) t.push('priority');
  return t;
}

// Single-use claim: mark the plan `status` and a token, re-read, and proceed only if our token won.
// ponytail: KVS has no compare-and-set, so a race inside one read-write gap can still slip through.
export async function claim(plan, status) {
  const prev = plan.status;
  const stored = await getPlan(plan.id);
  if (!stored || stored.status !== prev) return false;
  plan.lock = randomUUID();
  plan.status = status;
  await savePlan(plan);
  const again = await getPlan(plan.id);
  if (again?.lock === plan.lock) return true;
  plan.status = prev;
  return false;
}
