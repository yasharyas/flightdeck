// 30-issue fixture plus a route-based fake Jira that applies writes to it.
// FD-1..FD-20 are in active Sprint 1 (points 1..8); FD-21..FD-30 are in the backlog.
// FD-1..FD-8 carry label "legacy". FD-5 blocks FD-25 (FD-25 is in progress, in the backlog).
// Filter 10001 "Legacy work": labels = legacy. Filter 10002 "Sprint 1 open": sprint = 1 AND statusCategory != Done.
export const SPRINT = { id: 1, name: 'Sprint 1', state: 'active' };
export const ALICE = 'acc-alice';
export const BOB = 'acc-bob';
export const ADMIN = 'acc-admin';
const CATS = { 'To Do': 'new', 'In Progress': 'indeterminate', Done: 'done' };
const PTS = [1, 2, 3, 5, 8];

export function buildFixture() {
  const issues = {};
  for (let n = 1; n <= 30; n++) {
    issues[`FD-${n}`] = {
      id: String(9000 + n), key: `FD-${n}`, status: n === 25 ? 'In Progress' : 'To Do',
      assignee: null, labels: n <= 8 ? ['legacy'] : [], sprint: n <= 20 ? SPRINT : null,
      points: PTS[n % PTS.length], parent: null, priority: 'Medium',
      updated: `2026-11-01T10:00:${String(n).padStart(2, '0')}.000+0000`, linkedBlocks: n === 5 ? ['FD-25'] : [],
    };
  }
  const filters = [
    { id: '10001', name: 'Legacy work', jql: 'labels = legacy' },
    { id: '10002', name: 'Sprint 1 open', jql: 'sprint = 1 AND statusCategory != Done' },
  ];
  return { issues, filters, writes: [], clock: 0 };
}

function has(i, c) {
  let m;
  if ((m = c.match(/^labels\s*=\s*"?([\w-]+)"?$/i))) return i.labels.includes(m[1]);
  if ((m = c.match(/^sprint\s*=\s*(\d+)$/i))) return i.sprint?.id === Number(m[1]);
  if ((m = c.match(/^project\s*=\s*"?(\w+)"?$/i))) return i.key.startsWith(`${m[1]}-`);
  if ((m = c.match(/^status\s*=\s*"?([\w ]+?)"?$/i))) return i.status === m[1];
  if ((m = c.match(/^statusCategory\s*(!=|=)\s*"?([\w ]+?)"?$/i))) return (CATS[i.status] === m[2].toLowerCase()) === (m[1] === '=');
  if ((m = c.match(/^key\s+in\s*\(([^)]*)\)$/i))) return m[1].split(',').map((s) => s.trim()).includes(i.key);
  return true;
}

function match(db, jql, i) {
  const q = jql.replace(/ORDER BY.*$/i, '').trim();
  return q.split(/\s+AND\s+/i).every((c) => {
    const f = c.trim().match(/^filter\s*=\s*(\d+)$/i);
    return f ? match(db, db.filters.find((x) => x.id === f[1]).jql, i) : has(i, c.trim());
  });
}

const bump = (db, i) => { i.updated = `2026-11-02T10:00:${String(++db.clock).padStart(2, '0')}.000+0000`; };

const wire = (i) => ({
  id: i.id, key: i.key,
  fields: {
    updated: i.updated, project: { key: 'FD' },
    status: { name: i.status, statusCategory: { key: CATS[i.status] } },
    assignee: i.assignee ? { accountId: i.assignee } : null, labels: [...i.labels],
    customfield_10020: i.sprint ? [i.sprint] : [], customfield_10016: i.points,
    parent: i.parent ? { key: i.parent } : undefined, priority: { name: i.priority },
    issuelinks: i.linkedBlocks.map((k) => ({
      type: { outward: 'blocks', inward: 'is blocked by' },
      outwardIssue: { key: k, fields: { status: { statusCategory: { key: 'indeterminate' } } } },
    })),
  },
});

// Human edit helper: changes a field and bumps `updated`, like a person editing in the Jira UI.
export function humanEdit(db, key, patch) { Object.assign(db.issues[key], patch); bump(db, db.issues[key]); }

// Transition ids: the other statuses of the issue, numbered 11, 12 in CATS order.
const others = (i) => Object.keys(CATS).filter((s) => s !== i.status);

// Returns accountId -> { requestJira }. `admins` = extra admin accountIds.
export function makeJira(db, admins = []) {
  const ok = (body, status = 200) => ({ ok: true, status, json: async () => body, text: async () => JSON.stringify(body) });
  const bad = (status) => ({ ok: false, status, json: async () => ({}), text: async () => '' });
  return (accountId) => ({
    async requestJira(r, opts = {}) {
      const url = String(r);
      const method = opts.method || 'GET';
      const body = opts.body ? JSON.parse(opts.body) : {};
      let m;
      if (url.startsWith('/rest/api/3/field')) {
        return ok([
          { id: 'customfield_10016', name: 'Story point estimate' },
          { id: 'customfield_10020', name: 'Sprint', schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } },
        ]);
      }
      if (url.startsWith('/rest/api/3/search/jql')) {
        const list = Object.values(db.issues).filter((i) => match(db, body.jql, i)).slice(0, body.maxResults || 100);
        return ok({ issues: list.map(wire), isLast: true });
      }
      if ((m = url.match(/^\/rest\/api\/3\/issue\/([\w-]+)\/transitions$/))) {
        const i = db.issues[m[1]];
        if (!i) return bad(404);
        if (method === 'GET') return ok({ transitions: others(i).map((s, n) => ({ id: String(n + 11), to: { name: s } })) });
        const to = others(i)[Number(body.transition.id) - 11];
        if (!to) return bad(400);
        db.writes.push({ key: m[1], kind: 'transition', to });
        i.status = to; bump(db, i);
        return ok(null, 204);
      }
      if ((m = url.match(/^\/rest\/api\/3\/issue\/([\w-]+)$/)) && method === 'PUT') {
        const i = db.issues[m[1]];
        if (!i) return bad(404);
        const f = body.fields || {};
        db.writes.push({ key: m[1], kind: 'fields', fields: Object.keys(f) });
        if ('labels' in f) i.labels = [...f.labels];
        if ('assignee' in f) i.assignee = f.assignee?.accountId ?? null;
        if ('priority' in f) i.priority = f.priority?.name ?? null;
        if ('parent' in f) i.parent = f.parent?.key ?? null;
        if ('customfield_10016' in f) i.points = f.customfield_10016;
        bump(db, i);
        return ok(null, 204);
      }
      if ((m = url.match(/^\/rest\/agile\/1\.0\/sprint\/(\d+)$/))) return ok({ ...SPRINT, id: Number(m[1]) });
      if (/^\/rest\/agile\/1\.0\/sprint\/\d+\/issue$/.test(url)) {
        for (const k of body.issues) { db.issues[k].sprint = SPRINT; bump(db, db.issues[k]); db.writes.push({ key: k, kind: 'sprint' }); }
        return ok(null, 204);
      }
      if (url.startsWith('/rest/agile/1.0/backlog/issue')) {
        for (const k of body.issues) { db.issues[k].sprint = null; bump(db, db.issues[k]); db.writes.push({ key: k, kind: 'sprint' }); }
        return ok(null, 204);
      }
      if (url.startsWith('/rest/api/3/filter/search')) return ok({ values: db.filters });
      if (url.startsWith('/rest/api/3/mypermissions')) return ok({ permissions: { ADMINISTER: { havePermission: accountId === ADMIN || admins.includes(accountId) } } });
      return bad(404);
    },
  });
}
