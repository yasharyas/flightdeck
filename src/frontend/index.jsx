import React, { useEffect, useState, useCallback } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Heading, Text, Strong, Button, DynamicTable, Lozenge, SectionMessage,
  Tabs, TabList, Tab, TabPanel, Modal, ModalTransition, ModalHeader, ModalTitle, ModalBody, ModalFooter,
  Textfield, Label, Spinner, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const card = xcss({
  borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width',
  borderRadius: 'border.radius', padding: 'space.200', backgroundColor: 'elevation.surface',
});
const sevBox = xcss({ padding: 'space.100', borderRadius: 'border.radius', backgroundColor: 'color.background.neutral' });

const when = (iso) => { try { return new Date(iso).toLocaleString(); } catch { return String(iso || ''); } };
const show = (v) => (v === null || v === undefined || v === '' ? 'empty' : Array.isArray(v) ? (v.join(', ') || 'empty') : typeof v === 'object' ? JSON.stringify(v) : String(v));

// One call helper: always resolves to { ok, ... }
async function call(name, payload = {}) {
  try {
    const r = await invoke(name, payload);
    return r && typeof r === 'object' ? r : { ok: false, error: { code: 'EMPTY', message: 'No response from the app.' } };
  } catch (e) {
    return { ok: false, error: { code: 'CALL_FAILED', message: String((e && e.message) || e) } };
  }
}

const Err = ({ error, onDismiss }) =>
  error ? (
    <SectionMessage appearance="error" title={error.code || 'Error'}>
      <Text>{error.message}</Text>
      {onDismiss ? <Button appearance="subtle" onClick={onDismiss}>Dismiss</Button> : null}
    </SectionMessage>
  ) : null;

const Busy = ({ label }) => (
  <Inline space="space.100" alignBlock="center"><Spinner size="medium" /><Text>{label || 'Loading'}</Text></Inline>
);

const riskLevel = (score, threshold = 60) =>
  score > threshold ? { text: 'High', appearance: 'removed' } : score >= threshold / 2 ? { text: 'Medium', appearance: 'moved' } : { text: 'Low', appearance: 'success' };

const RiskLozenge = ({ score, threshold }) => {
  const l = riskLevel(score ?? 0, threshold);
  return <Lozenge appearance={l.appearance} isBold>{`${l.text} ${score ?? 0}`}</Lozenge>;
};

const STATUS = {
  planned: 'inprogress', committing: 'inprogress', reverting: 'inprogress', blocked: 'removed', approved: 'moved', committed: 'success',
  reverted: 'default', partial: 'moved', expired: 'default',
};
const StatusLozenge = ({ status }) => <Lozenge appearance={STATUS[status] || 'default'}>{status}</Lozenge>;

function Confirm({ title, body, confirmLabel, appearance = 'primary', busy, onConfirm, onCancel }) {
  return (
    <ModalTransition>
      <Modal onClose={onCancel}>
        <ModalHeader><ModalTitle>{title}</ModalTitle></ModalHeader>
        <ModalBody><Text>{body}</Text></ModalBody>
        <ModalFooter>
          <Button appearance="subtle" isDisabled={busy} onClick={onCancel}>Cancel</Button>
          <Button appearance={appearance} isLoading={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
}

function Section({ title, count, children }) {
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center"><Heading size="small">{title}</Heading>{count !== undefined ? <Lozenge appearance={count ? 'moved' : 'success'}>{String(count)}</Lozenge> : null}</Inline>
        {children}
      </Stack>
    </Box>
  );
}

function diffRows(plan) {
  const rows = [];
  const after = plan.after || {};
  for (const key of plan.keys || []) {
    const b = (plan.before || {})[key] || {};
    for (const [field, val] of Object.entries(after[key] || {})) {
      rows.push({ key, field, from: show(b[field]), to: show(val) });
    }
  }
  return rows;
}

function changeLines(c = {}) {
  const l = [];
  if (c.transition) l.push(`Move to status: ${c.transition}`);
  if (c.assignee !== undefined) l.push(`Assignee: ${c.assignee === null ? 'unassign' : c.assignee}`);
  if (c.labelsAdd?.length) l.push(`Add labels: ${c.labelsAdd.join(', ')}`);
  if (c.labelsRemove?.length) l.push(`Remove labels: ${c.labelsRemove.join(', ')}`);
  if (c.sprintId !== undefined) l.push(c.sprintId === null ? 'Remove from sprint' : `Move to sprint ${c.sprintId}`);
  if (c.parent !== undefined) l.push(`Parent: ${c.parent === null ? 'none' : c.parent}`);
  if (c.priority) l.push(`Priority: ${c.priority}`);
  return l;
}

function PlanDetail({ planId, guardrails, isAdmin, names, onBack, onChanged }) {
  const [plan, setPlan] = useState(null);
  const [err, setErr] = useState(null);
  const [note, setNote] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'commit' | 'revert' | 'approve'
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await call('getPlan', { planId });
    if (r.ok) setPlan(r.plan); else setErr(r.error);
  }, [planId]);
  useEffect(() => { load(); }, [load]);

  const run = async () => {
    const name = confirm;
    setBusy(true); setErr(null); setNote(null);
    const r = await call(name, { planId });
    setBusy(false); setConfirm(null);
    if (!r.ok) setErr(r.error);
    else {
      setNote(r.summary || `${name} done.`);
      if (r.plan) setPlan(r.plan); else await load();
      onChanged();
    }
  };

  if (!plan) return <Stack space="space.200"><Button onClick={onBack}>Back to journal</Button>{err ? <Err error={err} /> : <Busy label="Loading plan" />}</Stack>;

  const { impact = {}, status } = plan;
  const risk = impact.risk || { score: 0, factors: [] };
  const threshold = guardrails?.riskThreshold ?? 60;
  const overThreshold = risk.score > threshold;
  const canCommit = status === 'planned' || status === 'approved';
  const canRevert = status === 'committed' || status === 'partial';
  const canApprove = status === 'blocked' && isAdmin === true;
  const diff = diffRows(plan);
  const sprint = impact.sprint || { leaving: [], points: 0, sprintName: null };

  const confirms = {
    commit: { title: 'Commit this plan?', body: `This writes ${plan.keys.length} issue(s) in Jira as you. A snapshot is saved so you can revert.`, label: 'Commit', appearance: 'primary' },
    revert: { title: 'Revert this plan?', body: 'Restores each touched field to its value before the commit. Fields a person edited since are skipped and listed.', label: 'Revert', appearance: 'warning' },
    approve: { title: 'Approve this high-risk plan?', body: `Risk ${risk.score} is above the threshold of ${threshold}. Approving lets the plan be committed. You are accepting that risk.`, label: 'Approve', appearance: 'danger' },
  };

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Button onClick={onBack}>Back to journal</Button>
        <Inline space="space.100">
          {canApprove ? <Button appearance="danger" onClick={() => setConfirm('approve')}>Approve</Button> : null}
          {canCommit ? <Button appearance="primary" onClick={() => setConfirm('commit')}>Commit</Button> : null}
          {canRevert ? <Button appearance="warning" onClick={() => setConfirm('revert')}>Revert</Button> : null}
        </Inline>
      </Inline>
      <Err error={err} onDismiss={() => setErr(null)} />
      {note ? <SectionMessage appearance="success"><Text>{note}</Text></SectionMessage> : null}
      {status === 'blocked' ? (
        <SectionMessage appearance="warning" title="Commit is blocked">
          <Text>{isAdmin === false ? 'This plan breaks a guardrail. A Jira admin has to approve it before it can be committed.' : 'This plan breaks a guardrail. Approve it to allow the commit.'}</Text>
        </SectionMessage>
      ) : null}
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium">{`Plan for ${plan.keys.length} issue(s)`}</Heading>
        <StatusLozenge status={status} />
        <RiskLozenge score={risk.score} threshold={threshold} />
      </Inline>
      <Text>{`By ${names[plan.createdBy] || 'Unknown user'} via ${plan.client} on ${when(plan.createdAt)}`}</Text>
      <Text>{changeLines(plan.change).join('. ') || 'No change summary.'}</Text>

      <Section title={`Risk score ${risk.score} of 100`}>
        <Text>{overThreshold ? `Above the commit threshold of ${threshold}.` : `Below the commit threshold of ${threshold}.`}</Text>
        {risk.factors.length ? (
          <DynamicTable
            head={{ cells: [{ key: 'f', content: 'Factor' }, { key: 'p', content: 'Points' }, { key: 'd', content: 'Why' }] }}
            rows={risk.factors.map((f) => ({ key: f.id, cells: [{ key: 'f', content: f.label }, { key: 'p', content: `+${f.points}` }, { key: 'd', content: f.detail }] }))}
          />
        ) : <Text>No risk factors.</Text>}
      </Section>

      <Section title="Sprint leaving" count={sprint.leaving.length}>
        <Text>{sprint.leaving.length ? `${sprint.leaving.length} issue(s), ${sprint.points} story points leave ${sprint.sprintName || 'the active sprint'}: ${sprint.leaving.join(', ')}` : 'No issues leave an active sprint.'}</Text>
      </Section>

      <Section title="Filters losing issues" count={(impact.filters || []).filter((f) => f.losing?.length).length}>
        {(impact.filters || []).filter((f) => f.losing?.length).length
          ? (impact.filters || []).filter((f) => f.losing?.length).map((f) => <Text key={f.id}>{`${f.name}: loses ${f.losing.join(', ')}`}</Text>)
          : <Text>No saved filter loses an issue.</Text>}
      </Section>

      <Section title="Broken blockers" count={(impact.blockers || []).length}>
        {(impact.blockers || []).length
          ? impact.blockers.map((b, i) => <Text key={i}>{`${b.key} blocks ${b.dependent}: ${b.reason}`}</Text>)
          : <Text>No blocker links break.</Text>}
      </Section>

      <Section title="Invalid transitions" count={(impact.invalid || []).length}>
        {(impact.invalid || []).length
          ? impact.invalid.map((x, i) => <Text key={i}>{`${x.key}: ${x.reason}`}</Text>)
          : <Text>Every issue can make this transition.</Text>}
      </Section>

      <Section title={plan.after ? 'Before and after' : 'What will change'}>
        {plan.after ? (
          diff.length ? (
            <DynamicTable
              head={{ cells: [{ key: 'i', content: 'Issue' }, { key: 'f', content: 'Field' }, { key: 'b', content: 'Before' }, { key: 'a', content: 'After' }] }}
              rows={diff.map((d, i) => ({ key: String(i), cells: [{ key: 'i', content: d.key }, { key: 'f', content: d.field }, { key: 'b', content: d.from }, { key: 'a', content: d.to }] }))}
              rowsPerPage={10}
            />
          ) : <Text>No fields were written.</Text>
        ) : (
          <Stack space="space.050">
            {changeLines(plan.change).map((l, i) => <Text key={i}>{l}</Text>)}
            <Text>{`Applies to: ${plan.keys.join(', ')}`}</Text>
          </Stack>
        )}
      </Section>

      {plan.revert ? (
        <Section title="Revert result" count={plan.revert.skipped.length}>
          <Text>{`Restored: ${plan.revert.restored.join(', ') || 'none'}`}</Text>
          {plan.revert.skipped.map((s, i) => <Text key={i}>{`Skipped ${s.key} ${s.field}: ${s.reason}`}</Text>)}
        </Section>
      ) : null}

      {confirm ? (
        <Confirm title={confirms[confirm].title} body={confirms[confirm].body} confirmLabel={confirms[confirm].label}
          appearance={confirms[confirm].appearance} busy={busy} onConfirm={run} onCancel={() => setConfirm(null)} />
      ) : null}
    </Stack>
  );
}

function Samples({ onSample, onCreate, busy, note }) {
  const [project, setProject] = useState('');
  const key = project.trim().toUpperCase();
  return (
    <Box xcss={card}>
      <Stack space="space.150">
        <Heading size="small">Samples</Heading>
        <Text>Create 12 labelled sample issues in a project, then dry-run closing them. Creating them adds real issues and links, and if the project has an active sprint it puts 8 of them in that sprint. Delete them or take them out of the sprint when you are done. The preflight itself writes nothing.</Text>
        <Stack space="space.050">
          <Label labelFor="s-proj">Project key (leave empty to use a software project, with an active sprint if there is one)</Label>
          <Textfield id="s-proj" value={project} onChange={(e) => setProject(e.target.value)} />
        </Stack>
        {note ? <SectionMessage appearance="success"><Text>{note}</Text></SectionMessage> : null}
        <Inline space="space.150">
          <Button appearance="primary" isLoading={busy === 'sample'} onClick={() => onCreate(key)}>Create sample issues</Button>
          <Button isLoading={busy === 'preflight'} onClick={() => onSample(key)}>Run sample preflight</Button>
        </Inline>
      </Stack>
    </Box>
  );
}

function Journal({ plans, names, threshold, onOpen, onSample, onCreate, busy, note }) {
  const samples = <Samples onSample={onSample} onCreate={onCreate} busy={busy} note={note} />;
  if (!plans.length) {
    return (
      <Stack space="space.200">
        <Box xcss={card}>
          <Stack space="space.100">
            <Heading size="medium">No agent changes yet</Heading>
            <Text>When an agent plans a bulk change, it shows up here with its risk and an undo. To see how it works now, try the samples below.</Text>
          </Stack>
        </Box>
        {samples}
      </Stack>
    );
  }
  return (
    <Stack space="space.200">
    <DynamicTable
      head={{ cells: ['Time', 'Who', 'Client', 'Issues', 'Risk', 'Status', ''].map((c, i) => ({ key: String(i), content: c })) }}
      rows={plans.map((p) => ({
        key: p.id,
        cells: [
          { key: 't', content: when(p.createdAt) },
          { key: 'w', content: names[p.createdBy] || 'Unknown user' },
          { key: 'c', content: p.client },
          { key: 'n', content: String(p.issueCount ?? p.keys?.length ?? 0) },
          { key: 'r', content: <RiskLozenge score={p.risk ?? p.impact?.risk?.score} threshold={threshold} /> },
          { key: 's', content: <StatusLozenge status={p.status} /> },
          { key: 'o', content: <Button appearance="subtle" onClick={() => onOpen(p.id)}>Open</Button> },
        ],
      }))}
      rowsPerPage={10}
    />
    {samples}
    </Stack>
  );
}

function Guardrails({ guardrails, onSaved }) {
  const [maxIssues, setMax] = useState(String(guardrails?.maxIssues ?? 50));
  const [riskThreshold, setRisk] = useState(String(guardrails?.riskThreshold ?? 60));
  const [protectedProjects, setProt] = useState((guardrails?.protectedProjects || []).join(', '));
  const [err, setErr] = useState(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setErr(null); setOk(false);
    const m = Number(maxIssues), t = Number(riskThreshold);
    if (!Number.isInteger(m) || m < 1 || m > 200) return setErr({ code: 'INVALID', message: 'Max issues must be a whole number from 1 to 200.' });
    if (!Number.isInteger(t) || t < 0 || t > 100) return setErr({ code: 'INVALID', message: 'Risk threshold must be a whole number from 0 to 100.' });
    setBusy(true);
    const r = await call('setGuardrails', { maxIssues: m, riskThreshold: t, protectedProjects: protectedProjects.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) });
    setBusy(false);
    if (r.ok) { setOk(true); onSaved(r.guardrails); } else setErr(r.error);
  };

  return (
    <Stack space="space.200">
      <Text>These limits apply to every agent plan on this site. Only Jira admins can change them.</Text>
      <Err error={err} onDismiss={() => setErr(null)} />
      {ok ? <SectionMessage appearance="success"><Text>Guardrails saved.</Text></SectionMessage> : null}
      <Stack space="space.050"><Label labelFor="g-max">Max issues per plan</Label><Textfield id="g-max" value={maxIssues} onChange={(e) => setMax(e.target.value)} /></Stack>
      <Stack space="space.050"><Label labelFor="g-risk">Risk threshold (commit needs admin approval above this score)</Label><Textfield id="g-risk" value={riskThreshold} onChange={(e) => setRisk(e.target.value)} /></Stack>
      <Stack space="space.050"><Label labelFor="g-prot">Protected project keys (comma separated)</Label><Textfield id="g-prot" value={protectedProjects} onChange={(e) => setProt(e.target.value)} /></Stack>
      <Inline><Button appearance="primary" isLoading={busy} onClick={save}>Save guardrails</Button></Inline>
    </Stack>
  );
}

function App() {
  const [plans, setPlans] = useState(null);
  const [guardrails, setG] = useState(null);
  const [isAdmin, setAdmin] = useState(undefined);
  const [err, setErr] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [names, setNames] = useState({});

  const refresh = useCallback(async () => {
    const [j, g] = await Promise.all([call('getJournal'), call('getGuardrails')]);
    const list = j.ok ? (j.plans || j.journal || []) : [];
    setPlans(list); if (!j.ok) setErr(j.error);
    const ids = [...new Set(list.map((p) => p.createdBy).filter(Boolean))];
    if (ids.length) { const n = await call('getNames', { accountIds: ids }); if (n.ok) setNames(n.names || {}); }
    if (g.ok) { setG(g.guardrails || g); if (typeof g.isAdmin === 'boolean') setAdmin(g.isAdmin); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const sample = async (name, tag, projectKey) => {
    setBusy(tag); setErr(null); setNote(null);
    const r = await call(name, projectKey ? { projectKey } : {});
    setBusy(null);
    if (!r.ok) return setErr(r.error);
    setNote(r.summary || 'Done.');
    if (r.plan?.id || r.planId) setOpenId(r.plan?.id || r.planId);
    refresh();
  };

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="large">Flightdeck</Heading>
        <Text>A dry run, a flight recorder and an undo button for AI agents that write to Jira.</Text>
      </Stack>
      <Err error={err} onDismiss={() => setErr(null)} />
      {note && openId ? <SectionMessage appearance="success"><Text>{note}</Text></SectionMessage> : null}
      {plans === null ? <Busy /> : openId ? (
        <PlanDetail planId={openId} guardrails={guardrails} isAdmin={isAdmin} names={names} onBack={() => { setOpenId(null); setNote(null); }} onChanged={refresh} />
      ) : (
        <Tabs id="main-tabs">
          <TabList><Tab>Journal</Tab><Tab>Guardrails</Tab></TabList>
          <TabPanel>
            <Box paddingBlock="space.200">
              <Journal plans={plans} names={names} note={note} threshold={guardrails?.riskThreshold} busy={busy} onOpen={setOpenId}
                onCreate={(k) => sample('createSample', 'sample', k)} onSample={(k) => sample('runSamplePreflight', 'preflight', k)} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlock="space.200">
              {guardrails ? <Guardrails guardrails={guardrails} onSaved={setG} /> : <Busy />}
            </Box>
          </TabPanel>
        </Tabs>
      )}
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
