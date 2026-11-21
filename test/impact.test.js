import { describe, it, expect } from 'vitest';
import { applyChange, computeImpact, scoreRisk } from '../src/lib/impact.js';

const snap = (key, o = {}) => ({
  key, id: key, updated: '2026-01-01T00:00:00Z', project: 'AUTH', status: 'In Progress', statusCategory: 'indeterminate',
  assignee: 'a1', labels: [], sprintIds: [7], activeSprintId: 7, points: 3, parent: null, priority: 'High', links: [],
  transitions: [{ id: '31', to: 'Done' }, { id: '11', to: 'To Do' }], ...o,
});
const sprints = [{ id: 7, name: 'Sprint 7', state: 'active' }, { id: 8, name: 'Sprint 8', state: 'future' }];

describe('applyChange', () => {
  it('does not mutate and applies each field', () => {
    const s = snap('A-1', { labels: ['x'] });
    const frozen = JSON.stringify(s);
    expect(applyChange(s, { transition: 'Done' }).statusCategory).toBe('done');
    expect(applyChange(s, { transition: 'Done' }, { statusCategories: { Done: 'new' } }).statusCategory).toBe('new');
    expect(applyChange(s, { assignee: 'none' }).assignee).toBe(null);
    expect(applyChange(s, { assignee: 'b2' }).assignee).toBe('b2');
    expect(applyChange(s, { labelsAdd: ['y', 'x'], labelsRemove: ['x'] }).labels).toEqual(['y']);
    expect(applyChange(s, { sprintId: 0 })).toMatchObject({ sprintIds: [], activeSprintId: null });
    expect(applyChange(s, { sprintId: 8 }, { sprints })).toMatchObject({ sprintIds: [8], activeSprintId: null });
    expect(applyChange(s, { sprintId: 7 }, { sprints }).activeSprintId).toBe(7);
    expect(applyChange(s, { parent: 'A-9' }).parent).toBe('A-9');
    expect(applyChange(s, { parent: 'none' }).parent).toBe(null);
    expect(applyChange(s, { priority: 'Low' }).priority).toBe('Low');
    expect(JSON.stringify(s)).toBe(frozen);
  });
});

describe('computeImpact', () => {
  const run = (before, change, extra = {}) => {
    const after = Object.fromEntries(Object.entries(before).map(([k, v]) => [k, applyChange(v, change, { sprints })]));
    return computeImpact({ before, after, sprints, ...extra });
  };

  it('sprint leaving and points', () => {
    const b = { 'A-1': snap('A-1', { points: 5 }), 'A-2': snap('A-2', { points: null }), 'A-3': snap('A-3', { activeSprintId: null, sprintIds: [], points: 8 }) };
    const i = run(b, { sprintId: 0 });
    expect(i.sprint).toEqual({ leaving: ['A-1', 'A-2'], points: 5, sprintName: 'Sprint 7' });
    expect(i.notes.join(' ')).toMatch(/no story points/);
    expect(i.risk.factors.find((f) => f.id === 'sprint').points).toBe(2 * 2 + 5);
  });

  it('blocker break on close and on leaving sprint', () => {
    const b = {
      'A-1': snap('A-1', { links: [{ type: 'is blocked by', key: 'A-9', statusCategory: 'new' }] }),
      'A-2': snap('A-2', { links: [{ type: 'blocks', key: 'A-8', statusCategory: 'indeterminate' }] }),
    };
    const c = run(b, { transition: 'Done' }).blockers;
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ key: 'A-9', dependent: 'A-1' });
    const l = run(b, { sprintId: 0 }).blockers;
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ key: 'A-2', dependent: 'A-8' });
  });

  it('no blocker break when the blocker is closed in the same plan', () => {
    const b = {
      'A-1': snap('A-1', { links: [{ type: 'is blocked by', key: 'A-2', statusCategory: 'indeterminate' }] }),
      'A-2': snap('A-2'),
    };
    expect(run(b, { transition: 'Done' }).blockers).toEqual([]);
  });

  it('invalid transition and self parent', () => {
    const b = { 'A-1': snap('A-1'), 'A-2': snap('A-2', { transitions: [] }) };
    const i = run(b, { transition: 'Done' });
    expect(i.invalid).toHaveLength(1);
    expect(i.invalid[0].key).toBe('A-2');
    expect(i.invalid[0].reason).toContain('"In Progress" to "Done"');
    expect(run({ 'A-1': snap('A-1') }, { parent: 'A-1' }).invalid[0].key).toBe('A-1');
    expect(run({ 'A-1': snap('A-1') }, { transition: 'In Progress' }).invalid).toEqual([]);
  });

  it('filters losing (exact) and gaining (predicted)', () => {
    const b = { 'A-1': snap('A-1', { labels: ['legacy'] }), 'A-2': snap('A-2') };
    const filters = [
      { id: '1', name: 'Legacy', jql: 'labels = legacy' },
      { id: '2', name: 'Unlabelled', jql: 'labels IS EMPTY' },
      { id: '3', name: 'Odd', jql: 'summary ~ x' },
    ];
    const i = run(b, { labelsRemove: ['legacy'] }, { filters, filterMembers: { 1: ['A-1'], 2: ['A-2'], 3: [] } });
    expect(i.filters).toEqual([
      { id: '1', name: 'Legacy', losing: ['A-1'], gaining: [] },
      { id: '2', name: 'Unlabelled', losing: [], gaining: ['A-1'] },
    ]);
    expect(i.notes.join(' ')).toContain('"Odd"');
    expect(i.risk.factors.find((f) => f.id === 'filters').points).toBe(5);
  });

  it('protected project and size factors', () => {
    const b = Object.fromEntries(Array.from({ length: 25 }, (_, n) => [`A-${n}`, snap(`A-${n}`)]));
    const i = run(b, { priority: 'Low' }, { guardrails: { maxIssues: 50, riskThreshold: 60, protectedProjects: ['AUTH'] } });
    expect(i.total).toBe(25);
    expect(i.risk.factors.map((f) => [f.id, f.points])).toEqual([['size', 10], ['protected', 25]]);
    expect(i.risk.score).toBe(35);
  });
});

describe('scoreRisk', () => {
  const zero = { total: 0, sprintLeaving: 0, sprintPoints: 0, blockers: 0, filtersLosing: 0, invalid: 0, protectedKeys: 0 };
  it('empty is zero with no factors', () => expect(scoreRisk(zero)).toEqual({ score: 0, factors: [] }));
  it('factors are named and sum to the score', () => {
    const r = scoreRisk({ ...zero, total: 10, sprintLeaving: 3, sprintPoints: 8, blockers: 1 }, { maxIssues: 50 });
    expect(r.factors.map((f) => f.id)).toEqual(['sprint', 'blockers', 'size']);
    expect(r.score).toBe(r.factors.reduce((n, f) => n + f.points, 0));
    expect(r.score).toBe(14 + 8 + 4);
    expect(r.factors.every((f) => f.label && f.detail)).toBe(true);
  });
  it('each factor is capped and the total caps at 100', () => {
    const r = scoreRisk({ total: 500, sprintLeaving: 99, sprintPoints: 99, blockers: 99, filtersLosing: 99, invalid: 99, protectedKeys: 5 });
    expect(r.factors.map((f) => f.points)).toEqual([30, 25, 15, 25, 20, 25]);
    expect(r.score).toBe(100);
  });
});
