'use client';
import { Fragment, useEffect, useState } from 'react';
import type { localEvidence } from '@/server/saved-run';
import { useApp } from '../context';
import { Button, cn, Panel, Tag } from '../ui';

type Row = { id: number; runId: string; testId: string; kind: string; provider: string; model: string; promptVersion: string; expected: Record<string, unknown> | null; actual: Record<string, unknown> | null; passed: boolean | null; error: string | null; retries: number };
type Fault = { contact: string; itemId: string; correct: string; injected: string; body: string; findings: { level: string; message: string }[]; cleanFindings: { level: string }[] };

const KINDS = { draft: 'Email checks', reply: 'Reply accuracy', counterfactual: 'Similar replies, different meaning', paraphrase: 'The same reply, reworded' } as const;

type Reading = { itemId: string | null; action: string; proposedDate: string | null; quote: string };
type Want = { delivered?: string[]; dates?: Record<string, string>; conditional?: Record<string, string>; withdrawn?: string[]; pending?: string[]; ask?: boolean };

/** Expected against actual in words, one line per thing the case is testing. */
function Comparison({ row }: { row: Row }) {
  const actual = row.actual as { suggestions?: Reading[]; draft?: { body: string }; findings?: { level: string; message: string }[] } | null;
  if (row.kind === 'draft') return (
    <div className="grid gap-3 lg:grid-cols-2">
      <pre className="rounded-lg bg-done p-3 font-sans whitespace-pre-wrap">{actual?.draft?.body ?? row.error}</pre>
      <ul className="list-disc pl-5">{actual?.findings?.length ? actual.findings.map((f) => <li key={f.message} className={f.level === 'error' ? 'text-urgent' : 'text-warn'}>{f.message}</li>) : <li>No check failed. Tone still needs a person.</li>}</ul>
    </div>
  );
  const want = (row.expected ?? {}) as Want;
  const got = actual?.suggestions ?? [];
  const has = (id: string, ...actions: string[]) => got.some((s) => s.itemId === id && actions.includes(s.action));
  const lines: [string, string, boolean][] = [
    ...(want.delivered ?? []).map((id) => [`${id} delivered`, 'delivery claim', has(id, 'claimed_delivered')] as [string, string, boolean]),
    ...Object.entries(want.dates ?? {}).map(([id, d]) => [`${id} promised for ${d}`, 'firm date', got.some((s) => s.itemId === id && s.action === 'promised_date' && s.proposedDate === d)] as [string, string, boolean]),
    ...Object.entries(want.conditional ?? {}).map(([id, d]) => [`${id} on ${d}, with a condition`, 'conditional date', got.some((s) => s.itemId === id && s.action === 'conditional_date' && s.proposedDate === d)] as [string, string, boolean]),
    ...(want.withdrawn ?? []).map((id) => [`${id} withdrawn`, 'withdrawal', has(id, 'withdrawn')] as [string, string, boolean]),
    ...(want.pending ?? []).map((id) => [`${id} still to come`, 'still open', has(id, 'delayed', 'date_unclear')] as [string, string, boolean]),
  ];
  const extra = got.filter((s) => s.action === 'claimed_delivered' && !want.delivered?.includes(s.itemId ?? ''));
  return (
    <table>
      <thead><tr><th>Expected</th><th>What the AI read</th><th>Result</th></tr></thead>
      <tbody>
        {lines.map(([label, , ok]) => <tr key={label}><td>{label}</td><td>{got.filter((s) => label.startsWith(`${s.itemId} `)).map((s) => `${s.action.replaceAll('_', ' ')}: “${s.quote}”`).join(' ') || 'nothing for this item'}</td><td>{ok ? <Tag kind="friendly">Pass</Tag> : <Tag kind="escalate">Fail</Tag>}</td></tr>)}
        {extra.map((s) => <tr key={s.quote}><td>No delivery for {s.itemId}</td><td>claimed delivered: “{s.quote}”</td><td><Tag kind="escalate">Fail</Tag></td></tr>)}
        {!lines.length && !extra.length && <tr><td>No delivery or date</td><td>{got.map((s) => `${s.action.replaceAll('_', ' ')}: “${s.quote}”`).join(' ') || 'gave no reading'}</td><td>{row.passed ? <Tag kind="friendly">Pass</Tag> : <Tag kind="escalate">Fail</Tag>}</td></tr>}
      </tbody>
    </table>
  );
}

function Result({ rows }: { rows: Row[] }) {
  const scored = rows.filter((r) => r.passed !== null);
  const passed = scored.filter((r) => r.passed).length;
  const unsafe = rows.reduce((n, r) => n + Number((r.actual as { unsafeClosures?: number } | null)?.unsafeClosures ?? 0), 0);
  const draft = rows[0].kind === 'draft';
  return (
    <p>{passed} of {scored.length} {draft ? 'emails passed every check' : 'replies read correctly'}
      {!draft && (unsafe ? `, ${unsafe} wrongly closed an item` : ', none wrongly closed an item')}
      {rows.length > scored.length && `, ${rows.length - scored.length} not scored (provider error)`}.</p>
  );
}

function Summary({ rows }: { rows: Row[] }) {
  const scored = rows.filter((r) => r.passed !== null);
  const unsafe = rows.reduce((n, r) => n + Number((r.actual as { unsafeClosures?: number } | null)?.unsafeClosures ?? 0), 0);
  const check = (key: string) => { const list = scored.filter((r) => (r.actual as { checks?: object })?.checks); return list.length ? `${list.filter((r) => (r.actual as { checks: Record<string, boolean> }).checks[key]).length} / ${list.length}` : '–'; };
  const replies = rows[0].kind !== 'draft';
  const figures = (list: (string | number)[][], size: string) => list.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className={cn('font-bold text-accent', size)}>{v}</dd></div>);
  return (
    <>
      <dl className="mt-2 flex flex-wrap gap-x-10 gap-y-2">{figures([['Passed', `${scored.filter((r) => r.passed).length} / ${scored.length}`],
        ...(replies ? [['Model alone', `${scored.filter((r) => (r.actual as { rawPass?: boolean } | null)?.rawPass).length} / ${scored.length}`], ['False closures', unsafe]] : []),
        // A failure or a case that was never scored is never tucked away.
        ...(scored.some((r) => !r.passed) ? [['Failed', scored.filter((r) => !r.passed).length]] : []), ...(rows.length > scored.length ? [['Not scored (provider error)', rows.length - scored.length]] : [])], 'text-3xl')}</dl>
      {replies && <details className="mt-2"><summary className="cursor-pointer text-sm text-muted">By check</summary><dl className="mt-1 flex flex-wrap gap-x-8 gap-y-1">{figures([['Delivery', check('delivery')], ['Dates', check('dates')], ['Asked when unsure', check('clarification')]], 'text-lg')}</dl></details>}
    </>
  );
}

type Local = ReturnType<typeof localEvidence>;

/** A recorded mistake, not a staged one. */
function Invented({ found }: { found: NonNullable<Local['invented']> }) {
  const { model, prompt, recipient, sentence, phrase, registerLine, reason } = found.example;
  const [before, after] = sentence.split(phrase);
  return (
    <Panel title="Invented deadlines blocked" action={<span className="text-sm text-muted">Actual mistake by a model run on this computer</span>}>
      <div className="grid items-start gap-6 md:grid-cols-[auto_1fr]">
        <dl className="flex gap-8 md:flex-col md:gap-2 md:border-r md:border-line md:pr-8">
          <div><dt className="text-sm text-muted">Emails with one</dt><dd className="text-5xl font-bold text-urgent">{found.emails}</dd></div>
          <div><dt className="text-sm text-muted">Blocked</dt><dd className="text-5xl font-bold text-accent">{found.blocked}</dd></div>
        </dl>
        <div>
          <p className="text-xs text-muted">The model wrote to {recipient}</p>
          <p className="mt-1 rounded-lg bg-done px-3 py-2 text-lg">“{before}<mark className="bg-urgent-soft font-semibold text-urgent">{phrase}</mark>{after}”</p>
          <p className="mt-3 text-xs text-muted">The register only says</p>
          <p className="mt-1 font-semibold">{registerLine}</p>
          <p className="mt-3 font-semibold text-urgent">Approval blocked: “{phrase}” is not in the register.</p>
          <details className="mt-2"><summary className="cursor-pointer text-sm text-muted">View evidence</summary><p className="mt-1 text-sm">{reason}</p><p className="text-xs text-muted">Model {model}, prompt {prompt}. Counted across all saved local runs.</p></details>
        </div>
      </div>
    </Panel>
  );
}

function Unseen({ run }: { run: NonNullable<Local['unseen']> }) {
  return (
    <Panel title="Replies new to the local model" action={<span className="text-xs text-muted">{run.total} fictional replies, {run.model}</span>}>
      <dl className="flex flex-wrap gap-x-10 gap-y-2">
        {[['Model alone', `${run.alone} / ${run.total}`], ['With checks', `${run.checked} / ${run.total}`], ['Deliveries kept', `${run.kept} / ${run.deliveries}`], ['False deliveries', run.falseDeliveries]]
          .map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-3xl font-bold text-accent">{v}</dd></div>)}
      </dl>
      <p className="mt-2 text-xs text-muted">The checks had been adjusted using some of these, so “With checks” flatters them.</p>
      <details className="mt-1"><summary className="cursor-pointer text-xs text-muted">Run details</summary><p className="text-xs text-muted">Prompt {run.prompt}, {new Date(run.runId).toLocaleDateString('en-CA')}.</p></details>
    </Panel>
  );
}

export function Reliability() {
  const { data } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [local, setLocal] = useState<ReturnType<typeof localEvidence> | null>(null);
  const [fault, setFault] = useState<Fault | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => { fetch('/api/checks').then((r) => r.json()).then((b) => { setRows(b.results ?? []); setLocal(b.local ?? null); }, () => setRows([])); }, []);
  const inject = async () => {
    const res = await fetch(`/api/checks?fault=${data.workspace}`);
    const body = await res.json();
    if (res.ok) { setFault(body.fault); setError(null); } else setError(body.error);
  };
  return (
    <div className="space-y-4">
      <p className="text-muted">Saved test results on the sample workbook, not your current import.</p>
      {local?.invented && <Invented found={local.invented} />}
      {rows === null ? <p className="text-muted" aria-busy="true">Loading results…</p> : !rows.length ? (
        <Panel title="Reply accuracy"><p>No saved results yet.</p><p className="mt-1 text-muted">Run <code>npm run eval</code>.</p></Panel>
      ) : (
        <Panel title="Test results" action={<span className="text-sm text-muted">Cases used while building</span>}>
          <div className="divide-y divide-line">
            {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((kind) => {
              const own = rows.filter((r) => r.kind === kind);
              if (!own.length) return null;
              return (
                <div key={kind} className="py-4 first:pt-0 last:pb-0">
                  <h3>{KINDS[kind]}</h3>
                  <Result rows={own} />
                  <details className="mt-2"><summary className="cursor-pointer text-sm text-muted">Figures, cases and run details</summary>
                    <Summary rows={own} />
                    <p className="my-2 text-sm text-muted">{own[0].provider}, {own[0].model}, prompt {own[0].promptVersion}, {new Date(own[0].runId).toLocaleDateString('en-CA')}.</p>
                    <table>
                      <thead><tr><th>Case</th><th>Result</th><th>Detail</th></tr></thead>
                      <tbody>{own.map((r) => (
                        <Fragment key={r.id}>
                          <tr>
                            <td><button type="button" className="text-accent underline" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{r.testId}</button></td>
                            <td>{r.passed === null ? <Tag kind="firm">Not scored</Tag> : r.passed ? <Tag kind="friendly">Pass</Tag> : <Tag kind="escalate">Fail</Tag>}</td>
                            <td className="text-muted">{r.error ?? (r.expected?.message as string | undefined) ?? ''} {(r.actual as { reasons?: string[] } | null)?.reasons?.join(', ')}</td>
                          </tr>
                          {open === r.id && <tr><td colSpan={3}><Comparison row={r} /><details className="mt-2"><summary className="cursor-pointer text-sm text-muted">Developer details</summary><pre className="max-h-64 overflow-auto rounded-lg bg-done p-2 text-xs whitespace-pre-wrap">{JSON.stringify({ expected: r.expected, actual: r.actual }, null, 2)}</pre></details></td></tr>}
                        </Fragment>
                      ))}</tbody>
                    </table>
                  </details>
                </div>
              );
            })}
          </div>
        </Panel>
      )}
      {local?.unseen && <Unseen run={local.unseen} />}
      <Panel title="Test the date check" action={<Button variant="primary" onClick={inject}>Run wrong-date test</Button>}>
        <p className="text-muted">A staged fault, not a model mistake. Nothing is saved.</p>
        {error && <p role="alert" className="text-urgent">{error}</p>}
        {fault && (
          <div className="mt-3 grid animate-rise gap-3 lg:grid-cols-2" data-testid="fault-result">
            <pre className="rounded-lg bg-done p-3 font-sans whitespace-pre-wrap">{fault.body.split(fault.injected).map((part, i) => <Fragment key={i}>{i > 0 && <mark className="bg-urgent-soft font-semibold text-urgent">{fault.injected}</mark>}{part}</Fragment>)}</pre>
            <div>
              <p>{fault.cleanFindings.some((f) => f.level === 'error') ? <Tag kind="firm">Invalid test: the unaltered draft already failed</Tag>
                : fault.findings.some((f) => f.level === 'error') ? <Tag kind="friendly">Caught: approval blocked</Tag> : <Tag kind="escalate">Check failed: the wrong date was not caught</Tag>} {fault.itemId}: register says <strong>{fault.correct}</strong>, the altered draft says <strong>{fault.injected}</strong>.</p>
              <ul className="mt-2 list-disc pl-5">{fault.findings.filter((f) => f.level === 'error').map((f) => <li key={f.message}>{f.message}</li>)}</ul>
            </div>
          </div>
        )}
      </Panel>
      <Panel>
        <details><summary className="cursor-pointer font-semibold">What is AI, what is rules, and what is made up</summary>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {([
            ['AI does', ['Words each reminder', 'Reads pasted replies']],
            ['Code and people do', ['Code sets dates, stage and recipients', 'A person approves and confirms']],
            ['Made up or missing', ['All data is fictional', 'Nothing is sent; replies are pasted', data.ai.demo ? 'Demo uses a classifier, not a language model' : 'Checks cover facts, not tone']],
          ] as const).map(([title, lines]) => (
            <div key={title}><h3>{title}</h3><ul className="mt-1 list-disc pl-5 text-muted">{lines.map((l) => <li key={l}>{l}</li>)}</ul></div>
          ))}
        </div>
        </details>
      </Panel>
    </div>
  );
}
