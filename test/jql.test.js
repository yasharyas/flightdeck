import { describe, it, expect } from 'vitest';
import { evaluate } from '../src/lib/jql.js';

const s = {
  key: 'AUTH-1', project: 'AUTH', status: 'In Progress', statusCategory: 'indeterminate',
  assignee: 'acc1', labels: ['legacy-auth', 'Web'], sprintIds: [7], activeSprintId: 7, priority: 'High', parent: null,
};
const t = (q, v, acct) => expect(evaluate(q, s, acct)).toBe(v);

describe('jql subset', () => {
  it('equality and inequality', () => {
    t('project = AUTH', true);
    t('project = "auth"', true);
    t('project != AUTH', false);
    t('status = "In Progress"', true);
    t('priority = Low', false);
  });
  it('IN / NOT IN', () => {
    t('status IN ("To Do", "In Progress")', true);
    t('status NOT IN (Done, "To Do")', true);
    t('project in (A, B)', false);
  });
  it('labels, sprint, statusCategory', () => {
    t('labels = legacy-auth', true);
    t('labels = web', true);
    t('labels != legacy-auth', false);
    t('sprint = 7', true);
    t('sprint in (1, 7)', true);
    t('statusCategory = "In Progress"', true);
    t('statusCategory != Done', true);
  });
  it('EMPTY', () => {
    t('parent IS EMPTY', true);
    t('assignee IS NOT EMPTY', true);
    t('assignee is empty', false);
    t('parent = EMPTY', true);
  });
  it('AND / OR / parentheses', () => {
    t('project = AUTH AND status = Done', false);
    t('project = AUTH OR status = Done', true);
    t('project = X AND (status = "In Progress" OR labels = web)', false);
    t('(project = AUTH AND (status = Done OR labels = web))', true);
  });
  it('currentUser needs an accountId', () => {
    t('assignee = currentUser()', true, 'acc1');
    t('assignee = currentUser()', false, 'other');
    t('assignee = currentUser()', null);
  });
  it('ORDER BY is ignored', () => t('project = AUTH ORDER BY created DESC', true));
  it('unsupported returns null and never throws', () => {
    for (const q of ['summary ~ foo', 'created > -7d', 'project = AUTH AND foo = 1', 'sprint in openSprints()',
      'sprint = "Sprint 5"', 'project =', '(project = AUTH', 'project = "x', '', '   ', 'AND', 'status IS', 'project = AUTH garbage', '!!!'])
      t(q, null);
    expect(evaluate(null, s)).toBe(null);
    expect(evaluate('project = A', null)).toBe(null);
  });
  it('an unsupported clause poisons the whole expression despite short-circuit', () => {
    t('project = X AND sprint = "Sprint 5"', null);
    t('project = AUTH OR sprint = "Sprint 5"', null);
  });
});
