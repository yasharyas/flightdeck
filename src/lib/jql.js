// JQL subset evaluator. Pure. evaluate(jql, snap, accountId?) -> true | false | null.
// Supported: = != IN NOT IN IS [NOT] EMPTY, AND, OR, parentheses, over
// project, status, statusCategory, assignee, labels, sprint, priority, parent.
// A trailing ORDER BY is ignored. Anything else (other fields, ~ > <, functions,
// sprint names, bad syntax) -> null. Never throws.

const FIELDS = new Set(['project', 'status', 'statuscategory', 'assignee', 'labels', 'sprint', 'priority', 'parent']);
const CATS = { 'to do': 'new', new: 'new', 'in progress': 'indeterminate', indeterminate: 'indeterminate', done: 'done' };
const norm = (x) => String(x).toLowerCase();

function tokenize(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if ('(),='.includes(c)) { out.push({ t: c }); i++; continue; }
    if (c === '!' && s[i + 1] === '=') { out.push({ t: '!=' }); i += 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, v = '';
      while (j < s.length && s[j] !== c) { if (s[j] === '\\') j++; v += s[j] ?? ''; j++; }
      if (j >= s.length) throw new Error('unterminated');
      out.push({ t: 'str', v }); i = j + 1; continue;
    }
    let j = i;
    while (j < s.length && !/[\s(),=!"']/.test(s[j])) j++;
    if (j === i) throw new Error('bad char');
    out.push({ t: 'word', v: s.slice(i, j) }); i = j;
  }
  return out;
}

function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const kw = (t, w) => t && t.t === 'word' && norm(t.v) === w;
  const need = (ok) => { if (!ok) throw new Error('syntax'); };

  function value() {
    const t = tokens[p++];
    need(t && (t.t === 'str' || t.t === 'word'));
    if (t.t === 'word' && norm(t.v) === 'currentuser') {
      need(tokens[p]?.t === '(' && tokens[p + 1]?.t === ')');
      p += 2;
      return { me: true };
    }
    need(tokens[p]?.t !== '('); // any other function call is unsupported
    return t.t === 'word' && norm(t.v) === 'empty' ? { empty: true } : t.v;
  }

  function clause() {
    const f = tokens[p++];
    need(f && f.t === 'word' && FIELDS.has(norm(f.v)));
    const field = norm(f.v);
    const o = tokens[p++];
    need(o);
    if (o.t === '=' || o.t === '!=') return { field, op: o.t, vals: [value()] };
    need(o.t === 'word');
    let op = norm(o.v);
    if (op === 'not') { need(kw(tokens[p++], 'in')); op = 'not in'; }
    if (op === 'in' || op === 'not in') {
      need(tokens[p++]?.t === '(');
      const vals = [value()];
      while (peek()?.t === ',') { p++; vals.push(value()); }
      need(tokens[p++]?.t === ')');
      return { field, op, vals };
    }
    need(op === 'is');
    let neg = false;
    if (kw(peek(), 'not')) { p++; neg = true; }
    const e = tokens[p++];
    need(e && e.t === 'word' && ['empty', 'null'].includes(norm(e.v)));
    return { field, op: neg ? 'notempty' : 'empty', vals: [] };
  }

  function primary() {
    if (peek()?.t === '(') {
      p++;
      const e = or();
      need(tokens[p++]?.t === ')');
      return e;
    }
    return clause();
  }
  function and() {
    let l = primary();
    while (kw(peek(), 'and')) { p++; l = { and: [l, primary()] }; }
    return l;
  }
  function or() {
    let l = and();
    while (kw(peek(), 'or')) { p++; l = { or: [l, and()] }; }
    return l;
  }

  const ast = or();
  if (p < tokens.length) need(kw(tokens[p], 'order') && kw(tokens[p + 1], 'by'));
  return ast;
}

// Field values on the snap as comparable strings; [] means empty.
function fieldValues(field, s) {
  switch (field) {
    case 'project': return s.project ? [norm(s.project)] : [];
    case 'status': return s.status ? [norm(s.status)] : [];
    case 'statuscategory': return s.statusCategory ? [norm(s.statusCategory)] : [];
    case 'assignee': return s.assignee ? [String(s.assignee)] : [];
    case 'labels': return (s.labels || []).map(norm);
    case 'sprint': return (s.sprintIds || []).map(String);
    case 'priority': return s.priority ? [norm(s.priority)] : [];
    default: return s.parent ? [norm(s.parent)] : [];
  }
}

function wanted(field, v, acct) {
  if (v.me) {
    if (field !== 'assignee' || !acct) throw new Error('currentUser');
    return String(acct);
  }
  if (field === 'sprint') { if (!/^\d+$/.test(v)) throw new Error('sprint name'); return v; }
  if (field === 'assignee') return v;
  if (field === 'statuscategory') return CATS[norm(v)] ?? norm(v);
  return norm(v);
}

function run(n, s, acct) {
  if (n.and) return n.and.map((x) => run(x, s, acct)).every(Boolean); // no short-circuit: unsupported values must throw
  if (n.or) return n.or.map((x) => run(x, s, acct)).some(Boolean);
  const have = fieldValues(n.field, s);
  if (n.op === 'empty') return have.length === 0;
  if (n.op === 'notempty') return have.length > 0;
  // evaluate every value so an unsupported one always yields null
  const hits = n.vals.map((v) => (v.empty ? have.length === 0 : have.includes(wanted(n.field, v, acct))));
  const hit = hits.some(Boolean);
  return n.op === '=' || n.op === 'in' ? hit : !hit;
}

/**
 * @param {string} jql
 * @param {import('./types.js').IssueSnap} snap
 * @param {string} [accountId] resolves currentUser()
 * @returns {boolean|null} null = outside the supported subset
 */
export function evaluate(jql, snap, accountId) {
  try {
    if (typeof jql !== 'string' || !jql.trim() || !snap) return null;
    return run(parse(tokenize(jql)), snap, accountId);
  } catch {
    return null;
  }
}
