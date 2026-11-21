// JSDoc typedefs copied from PLAN.md. No runtime code.

/**
 * Change requested by an agent. Every field optional, at least one present.
 * @typedef {{ transition?: string, assignee?: string|null, labelsAdd?: string[], labelsRemove?: string[],
 *   sprintId?: number|null, parent?: string|null, priority?: string }} Change
 */

/**
 * Issue as loaded for analysis (normalised by jira.js).
 * @typedef {{ key: string, id: string, updated: string, project: string, status: string,
 *   statusCategory: 'new'|'indeterminate'|'done', assignee: string|null, labels: string[],
 *   sprintIds: number[], activeSprintId: number|null, points: number|null, parent: string|null,
 *   priority: string|null,
 *   links: { type: string, key: string, statusCategory: string }[],
 *   transitions: { id: string, to: string }[] }} IssueSnap
 */

/** @typedef {{ id: string, name: string, jql: string }} Filter */
/** @typedef {{ id: number, name: string, state: string }} Sprint */

/** @typedef {{ id: 'sprint'|'blockers'|'filters'|'invalid'|'size'|'protected', label: string, points: number, detail: string }} Factor */

/**
 * @typedef {{ total: number,
 *   sprint: { leaving: string[], points: number, sprintName: string|null },
 *   blockers: { key: string, dependent: string, reason: string }[],
 *   filters: { id: string, name: string, losing: string[], gaining: string[]|null }[],
 *   invalid: { key: string, reason: string }[],
 *   risk: { score: number, factors: Factor[] }, notes: string[] }} Impact
 */

/**
 * @typedef {{ id: string, createdAt: string, createdBy: string, client: 'rovo'|'mcp'|'ui', change: Change,
 *   keys: string[], before: Object<string, IssueSnap>, impact: Impact,
 *   status: 'planned'|'blocked'|'approved'|'committed'|'reverted'|'partial'|'expired',
 *   committedAt?: string, after?: Object<string, Object<string, any>>,
 *   revert?: { restored: string[], skipped: { key: string, field: string, reason: string }[] } }} Plan
 */

/** @typedef {{ maxIssues: number, riskThreshold: number, protectedProjects: string[] }} Guardrails */

export {};
