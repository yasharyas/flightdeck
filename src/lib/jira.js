// Jira REST access. Every call runs as the calling user (asUser), never as the app.
// Never logs field values; errors carry only the HTTP status.
import * as F from '@forge/api';
const api = F.default?.asUser ? F.default : F;
const { route } = F;

// Names are written by any Jira user and reach agents: strip control characters, cap length.
export const clean = (n) => String(n ?? "").replace(/[\x00-\x1F\x7F]/g, " ").slice(0, 80);

const H = { Accept: 'application/json', 'Content-Type': 'application/json' };

async function go(r, method = 'GET', body) {
  const res = await api.asUser().requestJira(r, { method, headers: H, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!res.ok) throw Object.assign(new Error(`Jira ${res.status}`), { status: res.status });
  if (res.status === 204) return null;
  if (!res.text) return res.json();
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

let fieldIds; // ponytail: module cache per warm container; custom field ids differ per site but not per user
export async function getFieldIds() {
  if (fieldIds) return fieldIds;
  const all = await go(route`/rest/api/3/field`);
  const by = (re, pick = () => false) => (all.filter((f) => re.test(f.name)).find(pick) || all.find((f) => re.test(f.name)))?.id;
  fieldIds = {
    points: by(/^(story point estimate|story points)$/i),
    sprint: by(/^sprint$/i, (f) => /gh-sprint/.test(f.schema?.custom || '')),
  };
  return fieldIds;
}

const FIELDS = ['updated', 'project', 'status', 'assignee', 'labels', 'parent', 'priority', 'issuelinks'];

function snap(i, F) {
  const f = i.fields;
  const sprints = (F.sprint && f[F.sprint]) || [];
  return {
    key: i.key,
    id: i.id,
    updated: f.updated,
    project: f.project?.key,
    status: f.status?.name,
    statusCategory: f.status?.statusCategory?.key,
    assignee: f.assignee?.accountId ?? null,
    labels: f.labels || [],
    sprintIds: sprints.map((s) => s.id),
    activeSprintId: sprints.find((s) => s.state === 'active')?.id ?? null,
    points: (F.points && f[F.points]) ?? null,
    parent: f.parent?.key ?? null,
    priority: f.priority?.name ?? null,
    links: (f.issuelinks || []).slice(0, 25).map((l) =>
      l.outwardIssue
        ? { type: l.type.outward.toLowerCase(), key: l.outwardIssue.key, statusCategory: l.outwardIssue.fields?.status?.statusCategory?.key }
        : { type: l.type.inward.toLowerCase(), key: l.inwardIssue.key, statusCategory: l.inwardIssue.fields?.status?.statusCategory?.key },
    ),
    transitions: [],
  };
}

// target: JQL string or array of issue keys. Returns { issues: IssueSnap[], sprints: Sprint[], truncated }.
// Fetches up to max issues; truncated=true when more matched.
export async function searchIssues(target, max = 200) {
  const F = await getFieldIds();
  const jql = Array.isArray(target) ? `key in (${target.join(',')})` : target;
  const fields = [...FIELDS, F.points, F.sprint].filter(Boolean);
  const out = [];
  const sprints = new Map();
  let token;
  while (out.length <= max) {
    const r = await go(route`/rest/api/3/search/jql`, 'POST', {
      jql, fields, maxResults: Math.min(100, max + 1 - out.length), ...(token ? { nextPageToken: token } : {}),
    });
    for (const i of r.issues || []) {
      out.push(snap(i, F));
      for (const s of (F.sprint && i.fields[F.sprint]) || []) sprints.set(s.id, { id: s.id, name: clean(s.name), state: s.state });
    }
    token = r.nextPageToken;
    if (!token || r.isLast) break;
  }
  return { issues: out.slice(0, max), sprints: [...sprints.values()], truncated: out.length > max };
}

export async function getTransitions(key) {
  const r = await go(route`/rest/api/3/issue/${key}/transitions`);
  return (r.transitions || []).map((t) => ({ id: t.id, to: t.to?.name, category: t.to?.statusCategory?.key }));
}

export async function getFilters() {
  const r = await go(route`/rest/api/3/filter/search?expand=jql&maxResults=20&orderBy=-favourite_count`);
  return (r.values || []).slice(0, 20).map((f) => ({ id: String(f.id), name: clean(f.name), jql: f.jql }));
}

// keys that are in the filter right now (live). Returns null when the filter cannot be evaluated.
export async function filterMembers(filterId, keys) {
  if (!/^\d+$/.test(String(filterId))) return null;
  try {
    const r = await go(route`/rest/api/3/search/jql`, 'POST', {
      jql: `filter = ${filterId} AND key in (${keys.join(',')})`, fields: ['key'], maxResults: 100,
    });
    return (r.issues || []).map((i) => i.key);
  } catch {
    return null;
  }
}

export async function getSprint(id) {
  const s = await go(route`/rest/agile/1.0/sprint/${id}`);
  return { id: s.id, name: clean(s.name), state: s.state };
}

export const updateIssue = (key, fields) => go(route`/rest/api/3/issue/${key}`, 'PUT', { fields });
export const transitionIssue = (key, id) => go(route`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: String(id) } });

// sprintId null/0 moves to the backlog. Agile API accepts max 50 keys per call.
export async function moveToSprint(sprintId, keys) {
  for (let i = 0; i < keys.length; i += 50) {
    const issues = keys.slice(i, i + 50);
    if (sprintId) await go(route`/rest/agile/1.0/sprint/${sprintId}/issue`, 'POST', { issues });
    else await go(route`/rest/agile/1.0/backlog/issue`, 'POST', { issues });
  }
}

// display names for account ids (unknown ids map to null)
export async function getUserNames(ids) {
  const out = {};
  await Promise.all(ids.map(async (id) => {
    try { out[id] = (await go(route`/rest/api/3/user?accountId=${id}`)).displayName || null; } catch { out[id] = null; }
  }));
  return out;
}

export async function isAdmin() {
  try {
    const r = await go(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    return !!r.permissions?.ADMINISTER?.havePermission;
  } catch {
    return false;
  }
}

export const SAMPLE_LABEL = 'flightdeck-sample';
// [summary, points]; LINKS are [blockerIndex, blockedIndex]
const SAMPLE = [
  ['Rotate signing keys', 3], ['Ship token refresh', 5], ['Remove legacy session store', 8], ['Redesign login page', 5],
  ['Add passkey support', 8], ['Update SSO docs', 2], ['Audit admin roles', 3], ['Migrate user table', 8],
  ['Backfill audit log', 5], ['Fix flaky auth test', 2], ['Rate limit login endpoint', 3], ['Clean up unused scopes', 1],
];
const LINKS = [[0, 1], [1, 2], [3, 4], [7, 8], [6, 11]];

// Best project for the samples: a software project with an active sprint, else any software project, else the first
// one the user can create issues in. Service desk workflows often cannot go back from Done, so they come last.
export async function defaultProject() {
  const soft = (await go(route`/rest/api/3/project/search?action=create&typeKey=software&maxResults=10`)).values || [];
  const active = await Promise.all(soft.map(async (p) => {
    try {
      return await activeSprint(p.key);
    } catch {
      return null;
    }
  }));
  const pick = soft[active.findIndex(Boolean)] || soft[0];
  if (pick) return pick.key;
  const r = await go(route`/rest/api/3/project/search?action=create&maxResults=1`);
  return r.values?.[0]?.key;
}

async function activeSprint(projectKey) {
  const boards = await go(route`/rest/agile/1.0/board?projectKeyOrId=${projectKey}&maxResults=5`);
  for (const b of boards.values || []) {
    try {
      const sp = await go(route`/rest/agile/1.0/board/${b.id}/sprint?state=active&maxResults=1`);
      if (sp.values?.[0]) return sp.values[0];
    } catch { /* kanban boards have no sprints: try the next board */ }
  }
  return null;
}

export async function createSampleIssues(projectKey) {
  const proj = await go(route`/rest/api/3/project/${projectKey}`);
  const types = (proj.issueTypes || []).filter((t) => !t.subtask && !/epic/i.test(t.name));
  const type = types.find((t) => /^task$/i.test(t.name)) || types[0];
  if (!type) throw Object.assign(new Error('No usable issue type'), { status: 400 });
  const r = await go(route`/rest/api/3/issue/bulk`, 'POST', {
    issueUpdates: SAMPLE.map(([summary], i) => ({
      fields: { project: { key: projectKey }, summary: `Flightdeck sample: ${summary}`, issuetype: { id: type.id }, labels: LINKS.some(([, b]) => b === i) ? [SAMPLE_LABEL, `${SAMPLE_LABEL}-dependent`] : [SAMPLE_LABEL] },
    })),
  });
  const keys = (r.issues || []).map((i) => i.key);
  const F = await getFieldIds();
  let linked = 0;
  for (const [a, b] of LINKS) {
    if (!keys[a] || !keys[b]) continue;
    try {
      await go(route`/rest/api/3/issueLink`, 'POST', { type: { name: 'Blocks' }, inwardIssue: { key: keys[a] }, outwardIssue: { key: keys[b] } });
      linked++;
    } catch { /* link type missing on this site: skip */ }
  }
  if (F.points) {
    for (let i = 0; i < keys.length; i++) {
      try { await go(route`/rest/api/3/issue/${keys[i]}`, 'PUT', { fields: { [F.points]: SAMPLE[i][1] } }); } catch { /* field not on screen */ }
    }
  }
  let sprint = null;
  try { // best effort: put the first 8 into the project's active sprint so the sprint factor lights up
    const sp = await activeSprint(projectKey);
    if (sp) { await moveToSprint(sp.id, keys.slice(0, 8)); sprint = sp.name; }
  } catch { /* kanban or no scope */ }
  const dependents = keys.filter((_, i) => LINKS.some(([, b]) => b === i));
  return { keys, dependents, linked, sprint };
}
