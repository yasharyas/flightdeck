import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory KVS and Jira. Jira is a tiny fake that understands only the calls the backend makes.
const kv = new Map();
vi.mock('@forge/kvs', () => ({
  kvs: { get: async (k) => kv.get(k), set: async (k, v) => void kv.set(k, structuredClone(v)), delete: async (k) => void kv.delete(k) },
}));

let issues, tick, admin, writes;
const sprint = { id: 7, name: 'Sprint 7', state: 'active' };
vi.mock('@forge/api', () => {
  const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
  const requestJira = async (path, init = {}) => {
    const m = init.method || 'GET';
    const b = init.body ? JSON.parse(init.body) : {};
    const bump = (i) => { i.updated = `2026-01-01T00:00:${String(++tick).padStart(2, '0')}.000Z`; };
    let x;
    if (path.endsWith('/rest/api/3/field')) return res([{ id: 'cf_pts', name: 'Story point estimate' }, { id: 'cf_sp', name: 'Sprint', schema: { custom: 'x:gh-sprint' } }]);
    if (path.includes('/mypermissions')) return res({ permissions: { ADMINISTER: { havePermission: admin } } });
    if (path.includes('/filter/search')) return res({ values: [{ id: 1, name: 'In flight', jql: 'status = "In Progress"' }] });
    if (path.includes('/search/jql')) {
      let list = Object.values(issues);
      const keys = (b.jql.match(/key in \(([^)]*)\)/) || [])[1];
      if (keys) list = list.filter((i) => keys.split(',').includes(i.key));
      if (b.jql.startsWith('filter = 1')) list = list.filter((i) => i.status === 'In Progress');
      if (b.jql.startsWith('labels = ')) list = list.filter((i) => i.labels.includes(b.jql.split(' ')[2]));
      return res({ isLast: true, issues: list.map((i) => ({ key: i.key, id: i.key, fields: {
        updated: i.updated, project: { key: 'AUTH' }, status: { name: i.status, statusCategory: { key: i.status === 'Done' ? 'done' : 'indeterminate' } },
        assignee: i.assignee ? { accountId: i.assignee } : null, labels: i.labels, parent: null, priority: { name: 'Medium' }, issuelinks: [],
        cf_pts: 2, cf_sp: i.sprint ? [sprint] : [] } })) });
    }
    if ((x = path.match(/issue\/([A-Z]+-\d+)\/transitions/))) {
      if (m === 'GET') return res({ transitions: [{ id: '31', to: { name: 'Done' } }, { id: '11', to: { name: 'In Progress' } }] });
      const i = issues[x[1]];
      i.status = b.transition.id === '31' ? 'Done' : 'In Progress';
      bump(i);
      return res(null, 204);
    }
    if ((x = path.match(/issue\/([A-Z]+-\d+)$/)) && m === 'PUT') {
      const i = issues[x[1]];
      if ('labels' in b.fields) i.labels = b.fields.labels;
      if ('assignee' in b.fields) i.assignee = b.fields.assignee?.accountId ?? null;
      bump(i);
      writes.push(x[1]);
      return res(null, 204);
    }
    if (path.includes('/sprint/7') && m === 'GET') return res(sprint);
    if (path.includes('/sprint/7/issue')) { b.issues.forEach((k) => { issues[k].sprint = true; bump(issues[k]); }); return res(null, 204); }
    if (path.includes('/backlog/issue')) { b.issues.forEach((k) => { issues[k].sprint = false; bump(issues[k]); }); return res(null, 204); }
    return res({}, 404);
  };
  return {
    default: { asUser: () => ({ requestJira }) },
    route: (s, ...v) => s.reduce((a, p, i) => a + p + (v[i] ?? ''), ''),
  };
});

const { preflight, parseChange } = await import('../src/actions/preflight.js');
const { commit } = await import('../src/actions/commit.js');
const { revert } = await import('../src/actions/revert.js');
const { approve } = await import('../src/actions/approve.js');
const { listJournal } = await import('../src/actions/listJournal.js');
const { setGuardrails } = await import('../src/actions/guardrails.js');
const { handler } = await import('../src/resolvers.js');

const me = { accountId: 'u1', client: 'mcp' };
const other = { accountId: 'u2' };
const PF = { issueKeys: 'AUTH-1,AUTH-2,AUTH-3', transition: 'Done', labelsAdd: 'shipped' };

beforeEach(() => {
  kv.clear(); tick = 0; admin = false; writes = [];
  issues = Object.fromEntries([1, 2, 3].map((n) => [`AUTH-${n}`, { key: `AUTH-${n}`, status: 'In Progress', labels: ['a'], assignee: null, sprint: true, updated: '2026-01-01T00:00:00.000Z' }]));
});

describe('parseChange', () => {
  it('maps flat inputs', () => {
    expect(parseChange({ assignee: 'none', sprintId: 0, parent: 'none', labelsAdd: 'a, b' }).change)
      .toEqual({ assignee: null, sprintId: null, parent: null, labelsAdd: ['a', 'b'] });
  });
  it('rejects bad input', () => {
    expect(parseChange({}).error).toBeTruthy();
    expect(parseChange({ labelsAdd: 'has space,x y' }).error).toBeTruthy();
    expect(parseChange({ parent: 'nope' }).error).toBeTruthy();
  });
});

describe('preflight', () => {
  it('validates keys and target', async () => {
    expect((await preflight({ issueKeys: 'bad key', transition: 'Done' }, me)).error.code).toBe('BAD_INPUT');
    expect((await preflight({ jql: 'x', issueKeys: 'AUTH-1', transition: 'Done' }, me)).error.code).toBe('BAD_INPUT');
    expect((await preflight({ ...PF }, {})).error.code).toBe('UNAUTHENTICATED');
  });
  it('returns an impact with a planId and saves nothing to Jira', async () => {
    const r = await preflight({ issueKeys: 'AUTH-1,AUTH-2,AUTH-3', sprintId: 0 }, me);
    expect(r.ok).toBe(true);
    expect(r.impact.sprint.leaving).toHaveLength(3);
    expect(r.status).toBe('planned');
    expect(writes).toHaveLength(0);
  });
  it('rate limits at 20 per minute', async () => {
    for (let i = 0; i < 20; i++) expect((await preflight(PF, me)).ok).toBe(true);
    expect((await preflight(PF, me)).error.code).toBe('RATE_LIMITED');
  });
});

describe('commit and revert', () => {
  it('full path with a human edit skipped on revert', async () => {
    const { planId } = await preflight(PF, me);
    const c = await commit({ planId }, me);
    expect(c.ok).toBe(true);
    expect(c.status).toBe('committed');
    expect(Object.values(issues).map((i) => i.status)).toEqual(['Done', 'Done', 'Done']);
    expect(issues['AUTH-1'].labels).toEqual(['a', 'shipped']);

    issues['AUTH-2'].status = 'In Progress'; // a person reopens AUTH-2
    const r = await revert({ planId }, me);
    expect(r.ok).toBe(true);
    expect(r.skipped).toEqual([expect.objectContaining({ key: 'AUTH-2', field: 'status' })]);
    expect(issues['AUTH-1'].status).toBe('In Progress');
    expect(issues['AUTH-1'].labels).toEqual(['a']);
    expect(issues['AUTH-2'].labels).toEqual(['a']); // untouched field still restored
    expect(r.status).toBe('partial');
    expect((await commit({ planId }, me)).error.code).toBe('BAD_STATE');
  });
  it('reverts a sprint move to the backlog and back', async () => {
    issues['AUTH-1'].sprint = false;
    const { planId } = await preflight({ issueKeys: 'AUTH-1', sprintId: 7 }, me);
    await commit({ planId }, me);
    expect(issues['AUTH-1'].sprint).toBe(true);
    await revert({ planId }, me);
    expect(issues['AUTH-1'].sprint).toBe(false);
  });
  it('refuses on drift and writes nothing', async () => {
    const { planId } = await preflight(PF, me);
    issues['AUTH-3'].updated = '2026-02-02T00:00:00.000Z';
    const c = await commit({ planId }, me);
    expect(c.error.code).toBe('DRIFT');
    expect(c.drifted).toEqual(['AUTH-3']);
    expect(Object.values(issues).every((i) => i.status === 'In Progress')).toBe(true);
  });
  it('refuses a plan older than 24 hours', async () => {
    const { planId } = await preflight(PF, me);
    const p = kv.get(`plan:${planId}`);
    p.createdAt = new Date(Date.now() - 25 * 36e5).toISOString();
    kv.set(`plan:${planId}`, p);
    expect((await commit({ planId }, me)).error.code).toBe('EXPIRED');
  });
  it('only creator or admin may commit or revert', async () => {
    const { planId } = await preflight(PF, me);
    expect((await commit({ planId }, other)).error.code).toBe('FORBIDDEN');
    admin = true;
    expect((await commit({ planId }, other)).ok).toBe(true);
    admin = false;
    expect((await revert({ planId }, other)).error.code).toBe('FORBIDDEN');
  });
  it('refuses revert of an uncommitted plan', async () => {
    const { planId } = await preflight(PF, me);
    expect((await revert({ planId }, me)).error.code).toBe('BAD_STATE');
  });
});

describe('guardrails and approval', () => {
  it('blocks above the risk threshold until an admin approves', async () => {
    admin = true;
    expect((await setGuardrails({ riskThreshold: 0 }, me)).ok).toBe(true);
    admin = false;
    const r = await preflight(PF, me);
    expect(r.status).toBe('blocked');
    expect((await commit({ planId: r.planId }, me)).error.code).toBe('APPROVAL_REQUIRED');
    expect((await approve({ planId: r.planId }, me)).error.code).toBe('FORBIDDEN');
    admin = true;
    expect((await approve({ planId: r.planId }, other)).ok).toBe(true);
    admin = false;
    expect((await commit({ planId: r.planId }, me)).ok).toBe(true);
  });
  it('never waives the issue limit', async () => {
    admin = true;
    await setGuardrails({ maxIssues: 2 }, me);
    const r = await preflight(PF, me);
    expect(r.status).toBe('blocked');
    expect((await approve({ planId: r.planId }, me)).error.code).toBe('TOO_MANY');
    expect((await commit({ planId: r.planId }, me)).error.code).toBe('TOO_MANY');
  });
  it('setGuardrails is admin only and validated', async () => {
    expect((await setGuardrails({ maxIssues: 5 }, me)).error.code).toBe('FORBIDDEN');
    admin = true;
    expect((await setGuardrails({ maxIssues: 0 }, me)).error.code).toBe('BAD_INPUT');
  });
});

describe('journal and resolvers', () => {
  it('lists own plans only unless admin', async () => {
    await preflight(PF, me);
    expect((await listJournal({}, me)).plans).toHaveLength(1);
    expect((await listJournal({}, other)).plans).toHaveLength(0);
    admin = true;
    expect((await listJournal({}, other)).plans).toHaveLength(1);
  });
  it('exports a resolver handler', () => expect(typeof handler).toBe('function'));
});
