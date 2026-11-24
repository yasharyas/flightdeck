import { preflight as p } from './actions/preflight.js';
import { commit as c } from './actions/commit.js';
import { revert as r } from './actions/revert.js';
import { listJournal as l } from './actions/listJournal.js';
export { handler } from './resolvers.js';

// Forge passes the user to action functions as context.principal.accountId (resolvers get context.accountId).
// The Rovo and MCP runtimes do not say which of the two called, so the client is recorded as 'agent'.
const wrap = (fn) => (payload, context) =>
  fn(payload || {}, { accountId: context?.principal?.accountId ?? context?.accountId, client: 'agent' });
export const preflight = wrap(p);
export const commit = wrap(c);
export const revert = wrap(r);
export const listJournal = wrap(l);
