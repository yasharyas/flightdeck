// KVS persistence. Plans hold only touched-field values, never issue content.
import { kvs } from '@forge/kvs';

const DAY = 864e5;
const IDX = 'plans:index';
export const DEFAULT_GUARDRAILS = { maxIssues: 50, riskThreshold: 60, protectedProjects: [] };

export async function savePlan(plan) {
  await kvs.set(`plan:${plan.id}`, plan);
  const idx = (await kvs.get(IDX)) || [];
  if (!idx.includes(plan.id)) await kvs.set(IDX, [plan.id, ...idx].slice(0, 200)); // ponytail: no lock; a lost index entry only hides a journal row
}

export async function getPlan(id) {
  if (!/^[0-9a-f-]{36}$/.test(String(id))) return null;
  const p = await kvs.get(`plan:${id}`);
  if (!p) return null;
  if (Date.now() - Date.parse(p.createdAt) > 90 * DAY) {
    await kvs.delete(`plan:${id}`);
    return null;
  }
  return p;
}

// newest first; `by` limits to one creator
export async function listPlans({ since, limit = 20, by } = {}) {
  const idx = (await kvs.get(IDX)) || [];
  const out = [];
  for (const id of idx) {
    if (out.length >= limit) break;
    const p = await getPlan(id);
    if (!p) continue;
    if (since && Date.parse(p.createdAt) < Date.parse(since)) break;
    if (!by || p.createdBy === by) out.push(p);
  }
  return out;
}

export async function getGuardrails() {
  return { ...DEFAULT_GUARDRAILS, ...((await kvs.get('guardrails')) || {}) };
}

export async function setGuardrails(g) {
  await kvs.set('guardrails', g);
  return g;
}

// true while the user is under `max` preflights in the current minute
export async function allowPreflight(accountId, max = 20) {
  const k = `rl:${accountId}`;
  const now = Date.now();
  let r = await kvs.get(k);
  if (!r || now - r.t >= 60000) r = { t: now, n: 0 };
  r.n += 1;
  await kvs.set(k, r);
  return r.n <= max;
}

// dependent keys of the user's latest sample batch
export const setLastSample = (accountId, keys) => kvs.set(`sample:${accountId}`, keys);
export const getLastSample = async (accountId) => (await kvs.get(`sample:${accountId}`)) || null;
