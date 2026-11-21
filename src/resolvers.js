import * as R from '@forge/resolver';
const Resolver = R.default?.default ?? R.default;
import { preflight } from './actions/preflight.js';
import { commit } from './actions/commit.js';
import { revert } from './actions/revert.js';
import { listJournal, getPlanById } from './actions/listJournal.js';
import { getGuardrails, setGuardrails } from './actions/guardrails.js';
import { approve } from './actions/approve.js';
import { createSample, runSamplePreflight } from './actions/sample.js';

const resolver = new Resolver();
// The user always comes from the platform context, never from the payload.
const def = (name, fn) => resolver.define(name, ({ payload, context }) => fn(payload || {}, { accountId: context?.accountId, client: 'ui' }));

def('getJournal', listJournal);
def('getPlan', getPlanById);
def('preflight', preflight);
def('commit', commit);
def('revert', revert);
def('approve', approve);
def('getGuardrails', getGuardrails);
def('setGuardrails', setGuardrails);
def('createSample', createSample);
def('runSamplePreflight', runSamplePreflight);

export const handler = resolver.getDefinitions();
