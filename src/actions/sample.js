import { createSampleIssues, defaultProject, SAMPLE_LABEL } from '../lib/jira.js';
import { preflight } from './preflight.js';
import { allowPreflight, setLastSample, getLastSample } from '../lib/store.js';
import { ok, err, noAuth } from './util.js';

const PROJECT = /^[A-Z][A-Z0-9_]{1,31}$/;

export async function createSample({ projectKey } = {}, ctx = {}) {
  if (!ctx.accountId) return noAuth();
  if (!(await allowPreflight(`${ctx.accountId}:sample`, 5))) return err('RATE_LIMITED', 'Too many sample requests. Wait a minute.');
  if (projectKey && !PROJECT.test(String(projectKey))) return err('BAD_INPUT', 'projectKey must be a Jira project key such as DEMO.');
  try {
    projectKey ||= await defaultProject();
    if (!projectKey) return err('BAD_INPUT', 'No project found where you can create issues. Enter a project key.');
    const r = await createSampleIssues(projectKey);
    console.log('sample', r.keys.length);
    if (r.dependents?.length) await setLastSample(ctx.accountId, r.dependents);
    return ok({
      ...r,
      summary: `Created ${r.keys.length} sample issues in ${projectKey} labelled ${SAMPLE_LABEL}, ${r.linked} blocker links` + (r.sprint ? `. 8 were added to the active sprint ${r.sprint}; remove them from the sprint when you are done.` : '.'),
    });
  } catch (e) {
    return err('JIRA_ERROR', `Could not create sample issues (HTTP ${e.status || '?'}). Check the project key and your create permission.`);
  }
}

// Dry-run closing the dependent sample issues while their blockers stay open: shows sprint, blocker and filter factors on a cold install.
export async function runSamplePreflight({ projectKey } = {}, ctx = {}) {
  if (projectKey && !PROJECT.test(String(projectKey))) return err('BAD_INPUT', 'projectKey must be a Jira project key such as DEMO.');
  const last = !projectKey && ctx.accountId ? await getLastSample(ctx.accountId) : null;
  if (last?.length) return preflight({ issueKeys: last.join(','), transition: 'Done' }, { ...ctx, client: 'ui' });
  const jql = `labels = ${SAMPLE_LABEL}-dependent AND reporter = currentUser()` + (projectKey ? ` AND project = ${projectKey}` : '');
  return preflight({ jql, transition: 'Done' }, { ...ctx, client: 'ui' });
}
