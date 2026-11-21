import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, ALICE, BOB, buildFixture, humanEdit, makeJira } from './fixtures/jira-fixture.js';

// Mocks are hoisted; per-test state lives on globalThis.
vi.mock('@forge/api', () => {
  const route = (s, ...v) => s.reduce((a, p, i) => a + String(v[i - 1] ?? '') + p);
  const api = { asUser: () => globalThis.__jira(globalThis.__acct), asApp: () => { throw new Error('asApp must not be used'); } };
  return { default: api, route, ...api };
});
vi.mock('@forge/kvs', () => {
  const kvs = {
    get: async (k) => (globalThis.__kvs.has(k) ? structuredClone(globalThis.__kvs.get(k)) : undefined),
    set: async (k, v) => { globalThis.__kvs.set(k, structuredClone(v)); },
    delete: async (k) => { globalThis.__kvs.delete(k); },
  };
  return { kvs, default: kvs, storage: kvs };
});

let db;
let A;

beforeEach(async () => {
  db = buildFixture();
  globalThis.__kvs = new Map();
  globalThis.__jira = makeJira(db);
  globalThis.__acct = ALICE;
  vi.resetModules();
  A = {
    preflight: (await import('../src/actions/preflight.js')).preflight,
    commit: (await import('../src/actions/commit.js')).commit,
    revert: (await import('../src/actions/revert.js')).revert,
    listJournal: (await import('../src/actions/listJournal.js')).listJournal,
  };
});

const as = (acct, fn, payload) => { globalThis.__acct = acct; return fn(payload, { accountId: acct }); };
const planId = (r) => r.planId ?? r.plan?.id;
const impactOf = (r) => r.plan?.impact ?? r.impact;
const revertOf = (r) => r.plan?.revert ?? r.revert ?? r;
const markDone = { jql: 'labels = legacy', transition: 'Done', labelsAdd: 'reviewed' };
const setGuard = (g) => globalThis.__kvs.set('guardrails', { maxIssues: 50, riskThreshold: 60, protectedProjects: [], ...g });
const msg = (r) => `${r.error?.code} ${r.error?.message}`;

describe('preflight', () => {
  it('reports impact without writing anything', async () => {
    const r = await as(ALICE, A.preflight, markDone);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(planId(r)).toBeTruthy();
    expect(db.writes).toHaveLength(0);
    const imp = impactOf(r);
    expect(imp.total).toBe(8);
    expect(imp.filters.find((x) => x.id === '10002').losing).toHaveLength(8); // Done leaves "Sprint 1 open"
    expect(imp.risk.score).toBeGreaterThanOrEqual(0);
    expect(typeof r.summary).toBe('string');
  });

  it('flags sprint removal, points and the broken blocker', async () => {
    const r = await as(ALICE, A.preflight, { issueKeys: 'FD-5,FD-6', sprintId: 0 });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const imp = impactOf(r);
    expect([...imp.sprint.leaving].sort()).toEqual(['FD-5', 'FD-6']);
    expect(imp.sprint.points).toBe(db.issues['FD-5'].points + db.issues['FD-6'].points);
    expect(imp.blockers.some((b) => b.key === 'FD-5')).toBe(true);
  });

  it('rejects bad input', async () => {
    expect((await as(ALICE, A.preflight, { issueKeys: 'drop table', labelsAdd: 'x' })).ok).toBe(false);
    expect((await as(ALICE, A.preflight, { jql: 'labels = legacy' })).ok).toBe(false); // no change given
  });
});

describe('commit and revert', () => {
  it('commits, survives a human edit, and reverts with restored vs skipped', async () => {
    setGuard({ riskThreshold: 100 });
    const before = structuredClone(db.issues);
    const id = planId(await as(ALICE, A.preflight, markDone));
    const c = await as(ALICE, A.commit, { planId: id });
    expect(c.ok, JSON.stringify(c)).toBe(true);
    for (let n = 1; n <= 8; n++) {
      expect(db.issues[`FD-${n}`].status).toBe('Done');
      expect(db.issues[`FD-${n}`].labels).toContain('reviewed');
    }
    expect(db.issues['FD-9'].status).toBe('To Do'); // untouched issue stays untouched

    humanEdit(db, 'FD-2', { status: 'In Progress' }); // a person reopens FD-2 after the commit
    const r = await as(ALICE, A.revert, { planId: id });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const rv = revertOf(r);
    expect(rv.skipped.some((s) => s.key === 'FD-2' && s.field)).toBe(true);
    expect(rv.restored).not.toContain('FD-2');
    expect(rv.restored).toEqual(expect.arrayContaining(['FD-1', 'FD-3', 'FD-8']));
    expect(db.issues['FD-2'].status).toBe('In Progress'); // human edit kept
    expect(db.issues['FD-1'].status).toBe(before['FD-1'].status);
    expect(db.issues['FD-1'].labels).toEqual(before['FD-1'].labels);
    expect(db.issues['FD-8'].status).toBe('To Do');

    const j = await as(ALICE, A.listJournal, {});
    expect(j.ok).toBe(true);
    expect(JSON.stringify(j)).toContain(id);
  });

  it('refuses a second commit of the same plan', async () => {
    setGuard({ riskThreshold: 100 });
    const id = planId(await as(ALICE, A.preflight, markDone));
    expect((await as(ALICE, A.commit, { planId: id })).ok).toBe(true);
    const n = db.writes.length;
    expect((await as(ALICE, A.commit, { planId: id })).ok).toBe(false);
    expect(db.writes.length).toBe(n);
  });

  it('refuses on drift and writes nothing', async () => {
    setGuard({ riskThreshold: 100 });
    const id = planId(await as(ALICE, A.preflight, markDone));
    humanEdit(db, 'FD-3', { priority: 'High' });
    const c = await as(ALICE, A.commit, { planId: id });
    expect(c.ok).toBe(false);
    expect(msg(c)).toMatch(/drift|changed|stale/i);
    expect(db.writes).toHaveLength(0);
  });

  it('refuses when risk is above the threshold', async () => {
    setGuard({ riskThreshold: 1 });
    const id = planId(await as(ALICE, A.preflight, { issueKeys: 'FD-5,FD-6,FD-7', sprintId: 0 }));
    const c = await as(ALICE, A.commit, { planId: id });
    expect(c.ok).toBe(false);
    expect(msg(c)).toMatch(/risk|threshold|approv/i);
    expect(db.writes).toHaveLength(0);
  });

  it('refuses another user committing or reverting a plan, allows an admin', async () => {
    setGuard({ riskThreshold: 100 });
    const id = planId(await as(ALICE, A.preflight, markDone));
    expect((await as(BOB, A.commit, { planId: id })).ok).toBe(false);
    expect(db.writes).toHaveLength(0);
    expect((await as(ALICE, A.commit, { planId: id })).ok).toBe(true);
    expect((await as(BOB, A.revert, { planId: id })).ok).toBe(false);
    expect(db.issues['FD-1'].status).toBe('Done');
    expect((await as(ADMIN, A.revert, { planId: id })).ok).toBe(true);
    expect(db.issues['FD-1'].status).toBe('To Do');
  });

  it('refuses an unknown plan id', async () => {
    expect((await as(ALICE, A.commit, { planId: '00000000-0000-4000-8000-000000000000' })).ok).toBe(false);
  });
});
