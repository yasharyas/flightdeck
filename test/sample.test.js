import { describe, it, expect, vi } from 'vitest';

let soft;
vi.mock('@forge/api', () => {
  const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
  const requestJira = async (path) => {
    if (path.includes('typeKey=software')) return res({ values: soft.map((key) => ({ key })) });
    if (path.includes('/project/search')) return res({ values: [{ key: 'DESK' }] });
    const m = path.match(/projectKeyOrId=([A-Z]+)/);
    if (m) return m[1] === 'ERR' ? res({}, 403) : res({ values: [{ id: 1 }, { id: m[1] === 'SPR' ? 2 : 1 }] });
    if (path.includes('/board/2/')) return res({ values: [{ id: 9, name: 'Sprint 9' }] });
    return res({}, 400); // kanban board
  };
  return { default: { asUser: () => ({ requestJira }) }, route: (s, ...v) => s.reduce((a, p, i) => a + p + (v[i] ?? ''), '') };
});
const { defaultProject } = await import('../src/lib/jira.js');

describe('defaultProject', () => {
  it('prefers a software project with an active sprint, skipping kanban boards', async () => {
    soft = ['ERR', 'KAN', 'SPR'];
    expect(await defaultProject()).toBe('SPR');
  });
  it('falls back to any software project, then to any project', async () => {
    soft = ['KAN'];
    expect(await defaultProject()).toBe('KAN');
    soft = [];
    expect(await defaultProject()).toBe('DESK');
  });
});
