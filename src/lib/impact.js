// Pure impact engine: applyChange, computeImpact, scoreRisk. No I/O.
import { evaluate } from './jql.js';

const DEFAULT_GUARDRAILS = { maxIssues: 50, riskThreshold: 60, protectedProjects: [] };
const isNone = (v) => v === null || v === undefined || v === 0 || (typeof v === 'string' && v.toLowerCase() === 'none');
const eqi = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// Fallback when ctx.statusCategories does not know a status name.
function guessCategory(name, current) {
  const n = String(name).toLowerCase();
  if (/^(done|closed|resolved|complete|completed|released)$/.test(n)) return 'done';
  if (/^(to ?do|open|backlog|new|reopened)$/.test(n)) return 'new';
  if (/progress|review|testing|doing/.test(n)) return 'indeterminate';
  return current;
}

/**
 * Returns a new snap with the change applied. A transition the workflow does not
 * offer is still applied here; computeImpact flags it as invalid by comparing with
 * before.transitions.
 * @param {import('./types.js').IssueSnap} snap
 * @param {import('./types.js').Change} change
 * @param {{ sprints?: import('./types.js').Sprint[], statusCategories?: Object<string,string> }} [ctx]
 */
export function applyChange(snap, change = {}, ctx = {}) {
  const s = { ...snap, labels: [...(snap.labels || [])], sprintIds: [...(snap.sprintIds || [])] };
  if (change.transition) {
    s.status = change.transition;
    s.statusCategory = ctx.statusCategories?.[change.transition]
      ?? (eqi(change.transition, snap.status) ? snap.statusCategory : guessCategory(change.transition, snap.statusCategory));
  }
  if ('assignee' in change) s.assignee = isNone(change.assignee) ? null : change.assignee;
  if (change.labelsAdd) for (const l of change.labelsAdd) if (!s.labels.includes(l)) s.labels.push(l);
  if (change.labelsRemove) s.labels = s.labels.filter((l) => !change.labelsRemove.includes(l));
  if ('sprintId' in change) {
    if (isNone(change.sprintId)) { s.sprintIds = []; s.activeSprintId = null; }
    else {
      s.sprintIds = [change.sprintId];
      const sp = (ctx.sprints || []).find((x) => x.id === change.sprintId);
      s.activeSprintId = sp && sp.state === 'active' ? sp.id : null;
    }
  }
  if ('parent' in change) s.parent = isNone(change.parent) ? null : change.parent;
  if (change.priority) s.priority = change.priority;
  return s;
}

/**
 * Risk weights (points added to the 0..100 score, each factor capped on its own):
 *   sprint     2 per issue leaving the active sprint + 1 per story point, max 30
 *   blockers   8 per broken blocker link, max 25
 *   filters    5 per saved filter that loses issues, max 15
 *   invalid    10 per disallowed change, max 25
 *   size       20 * issues / guardrails.maxIssues, max 20
 *   protected  flat 25 when any issue is in a protected project
 * Only factors with points > 0 are listed. The total is the sum, capped at 100.
 * @param {{ total: number, sprintLeaving: number, sprintPoints: number, blockers: number,
 *   filtersLosing: number, invalid: number, protectedKeys: number }} parts
 * @param {import('./types.js').Guardrails} [guardrails]
 */
export function scoreRisk(parts, guardrails) {
  const g = { ...DEFAULT_GUARDRAILS, ...guardrails };
  const p = (k) => Math.max(0, Number(parts?.[k]) || 0);
  const all = [
    ['sprint', 'Leaves active sprint', Math.min(30, 2 * p('sprintLeaving') + p('sprintPoints')),
      `${p('sprintLeaving')} issues, ${p('sprintPoints')} points leave the active sprint`],
    ['blockers', 'Breaks blocker links', Math.min(25, 8 * p('blockers')), `${p('blockers')} blocker links break`],
    ['filters', 'Saved filters lose issues', Math.min(15, 5 * p('filtersLosing')), `${p('filtersLosing')} filters lose issues`],
    ['invalid', 'Disallowed changes', Math.min(25, 10 * p('invalid')), `${p('invalid')} changes the workflow or rules do not allow`],
    ['size', 'Number of issues', Math.min(20, Math.floor((20 * p('total')) / (g.maxIssues || 50))), `${p('total')} issues in one plan (limit ${g.maxIssues})`],
    ['protected', 'Protected project', p('protectedKeys') > 0 ? 25 : 0, `${p('protectedKeys')} issues in a protected project`],
  ];
  const factors = all.filter((f) => f[2] > 0).map(([id, label, points, detail]) => ({ id, label, points, detail }));
  return { score: Math.min(100, factors.reduce((n, f) => n + f.points, 0)), factors };
}

/**
 * @param {{ before: Object<string, import('./types.js').IssueSnap>, after: Object<string, import('./types.js').IssueSnap>,
 *   filters?: import('./types.js').Filter[], filterMembers?: Object<string, string[]>,
 *   sprints?: import('./types.js').Sprint[], guardrails?: import('./types.js').Guardrails, accountId?: string }} a
 *   filterMembers[filterId] = plan keys currently matched by that filter (live).
 * @returns {import('./types.js').Impact}
 */
export function computeImpact({ before, after, filters = [], filterMembers = {}, sprints = [], guardrails, accountId }) {
  const g = { ...DEFAULT_GUARDRAILS, ...guardrails };
  const keys = Object.keys(before);
  const notes = [];
  const done = (s) => s?.statusCategory === 'done';

  // Sprint: issues whose active sprint changes (leave or move elsewhere).
  const leaving = keys.filter((k) => before[k].activeSprintId != null && after[k]?.activeSprintId !== before[k].activeSprintId);
  const points = leaving.reduce((n, k) => n + (before[k].points || 0), 0);
  const first = leaving.length ? sprints.find((s) => s.id === before[leaving[0]].activeSprintId) : null;
  const unestimated = leaving.filter((k) => before[k].points == null).length;
  if (unestimated) notes.push(`${unestimated} issues leaving the sprint have no story points, so the point total is a lower bound.`);

  // Blockers: closing an issue that still has an open blocker, or a blocker leaving the sprint while it blocks open work.
  const blockers = [];
  for (const k of keys) {
    const b = before[k], a = after[k];
    if (done(a) && !done(b)) {
      for (const l of b.links || []) {
        if (l.type === 'is blocked by' && l.statusCategory !== 'done' && !(l.key in after && done(after[l.key]))) {
          blockers.push({ key: l.key, dependent: k, reason: `${k} would be closed while its blocker ${l.key} is still open` });
        }
      }
    }
    if (leaving.includes(k)) {
      for (const l of b.links || []) {
        if (l.type === 'blocks' && l.statusCategory !== 'done' && !(l.key in after && done(after[l.key]))) {
          blockers.push({ key: k, dependent: l.key, reason: `${k} leaves the active sprint but still blocks open ${l.key}` });
        }
      }
    }
  }

  // Invalid: transition not offered by the workflow, self-parenting.
  const invalid = [];
  for (const k of keys) {
    const b = before[k], a = after[k];
    if (a.status !== b.status && !(b.transitions || []).some((t) => eqi(t.to, a.status))) {
      invalid.push({ key: k, reason: `No workflow transition from "${b.status}" to "${a.status}"` });
    }
    if (a.parent && a.parent === k) invalid.push({ key: k, reason: 'An issue cannot be its own parent' });
  }

  // Filters: "losing" is exact (live members that stop matching); "gaining" is a prediction, null if unevaluable.
  const impacted = [];
  let filtersLosing = 0;
  for (const f of filters) {
    const members = new Set(filterMembers[f.id] || []);
    const losing = [], gaining = [];
    let unknown = false;
    for (const k of keys) {
      const r = evaluate(f.jql, after[k], accountId);
      if (r === null) { unknown = true; continue; }
      if (members.has(k) && r === false) losing.push(k);
      if (!members.has(k) && r === true) gaining.push(k);
    }
    if (unknown) notes.push(`Filter "${f.name}" uses JQL outside the supported subset; issues it gains cannot be predicted.`);
    if (losing.length || gaining.length) impacted.push({ id: f.id, name: f.name, losing, gaining: unknown ? null : gaining });
    if (losing.length) filtersLosing++;
  }

  const protectedKeys = keys.filter((k) => (g.protectedProjects || []).includes(before[k].project)).length;
  const risk = scoreRisk(
    { total: keys.length, sprintLeaving: leaving.length, sprintPoints: points, blockers: blockers.length, filtersLosing, invalid: invalid.length, protectedKeys },
    g,
  );
  if (keys.length > g.maxIssues) notes.push(`Plan has ${keys.length} issues; the site limit is ${g.maxIssues}.`);

  return {
    total: keys.length,
    sprint: { leaving, points, sprintName: first?.name ?? null },
    blockers,
    filters: impacted,
    invalid,
    risk,
    notes,
  };
}
