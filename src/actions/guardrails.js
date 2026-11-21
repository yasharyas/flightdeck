import { isAdmin } from '../lib/jira.js';
import { getGuardrails as read, setGuardrails as write } from '../lib/store.js';
import { ok, err, noAuth } from './util.js';

export async function getGuardrails(_p, ctx = {}) {
  if (!ctx.accountId) return noAuth();
  return ok({ guardrails: await read(), isAdmin: await isAdmin() });
}

export async function setGuardrails(p = {}, ctx = {}) {
  if (!ctx.accountId) return noAuth();
  if (!(await isAdmin())) return err('FORBIDDEN', 'Only a Jira admin can change guardrails.');
  const cur = await read();
  const g = { ...cur };
  if (p.maxIssues !== undefined) {
    const n = Number(p.maxIssues);
    if (!Number.isInteger(n) || n < 1 || n > 200) return err('BAD_INPUT', 'maxIssues must be an integer from 1 to 200.');
    g.maxIssues = n;
  }
  if (p.riskThreshold !== undefined) {
    const n = Number(p.riskThreshold);
    if (!Number.isInteger(n) || n < 0 || n > 100) return err('BAD_INPUT', 'riskThreshold must be an integer from 0 to 100.');
    g.riskThreshold = n;
  }
  if (p.protectedProjects !== undefined) {
    const l = Array.isArray(p.protectedProjects) ? p.protectedProjects : String(p.protectedProjects).split(',').map((x) => x.trim()).filter(Boolean);
    if (l.length > 50 || !l.every((x) => /^[A-Z][A-Z0-9_]{1,31}$/.test(x))) return err('BAD_INPUT', 'protectedProjects must be up to 50 project keys.');
    g.protectedProjects = l;
  }
  await write(g);
  console.log('guardrails updated');
  return ok({ guardrails: g, summary: 'Guardrails saved.' });
}
