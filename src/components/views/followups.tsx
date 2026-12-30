'use client';
import { AlertTriangle, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { shortDate } from '@/domain/dates';
import { STAGE_LABEL } from '@/domain/impact';
import type { Group } from '@/domain/rules';
import type { Stage } from '@/domain/types';
import { useApp, type Data } from '../context';
import { reason } from '../item-dialogs';
import { Button, cn, Panel, StageTag, Tag } from '../ui';

type DraftRow = Data['drafts'][number];

function status(d: DraftRow | undefined): [string, 'plain' | 'firm' | 'friendly' | 'escalate'] {
  if (!d) return ['Not drafted', 'plain'];
  if (d.status === 'expired') return ['Approval expired', 'escalate'];
  if (d.stale) return ['Out of date', 'firm'];
  if (d.status === 'approved') return ['Approved', 'friendly'];
  if (d.status === 'skipped') return ['Skipped', 'plain'];
  return d.findings.some((f) => f.level === 'error') ? ['Check failed', 'escalate'] : ['Needs review', 'firm'];
}

const WHY: Record<Stage, string> = { friendly: 'no reminder sent yet.', firm: 'reminded before, waiting period over.', escalate: 'reminder limit reached.' };

const unsaved = new Map<string, { subject: string; body: string }>();

function Editor({ group, draft, compact }: { group: Group; draft: DraftRow; compact?: boolean }) {
  const { data, run, busy, go } = useApp();
  const key = `${data.workspace}:${group.contact}:${draft.version}`;
  const [edit, setText] = useState(unsaved.get(key) ?? { subject: draft.subject, body: draft.body });
  // Kept outside the component, so switching recipient or screen does not lose typing.
  const setEdit = (next: typeof edit) => { unsaved.set(key, next); setText(next); };
  const [why, setWhy] = useState('');
  const [copied, setCopied] = useState<boolean | null>(null);
  const reviewed = (name: string) => data.drafts.some((d) => d.contact === name && !d.stale && (d.status === 'approved' || d.status === 'skipped'));
  const next = data.view.groups.find((g) => g.contact !== group.contact && !reviewed(g.contact))?.contact;
  const dirty = edit.subject !== draft.subject || edit.body !== draft.body;
  const errors = draft.findings.filter((f) => f.level === 'error');
  const needsSender = group.requesters.length > 1 && !draft.senderConfirmed;
  const approved = draft.status === 'approved' && !draft.stale && !dirty;
  const blocked = draft.stale ? 'Regenerate first' : dirty ? 'Save your edits first' : errors.length ? 'Fix the failed checks first' : needsSender ? 'Confirm the sender first' : group.escalationPending && !why.trim() ? 'Give a reason above' : null;
  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      {approved ? <>
        <Tag kind="friendly"><Check size={12} className="mr-1 inline" aria-hidden />Approved, not sent</Tag>
        <Button data-copy variant="primary" onClick={() => navigator.clipboard.writeText(`To: ${group.email}\n${group.cc ? `Cc: ${group.cc}\n` : ''}Subject: ${draft.subject}\n\n${draft.body}`).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Copied' : copied === false ? 'Copy failed: select the text' : 'Copy email'}</Button>
        <span role="status" className="sr-only">{copied ? 'Email copied' : copied === false ? 'Copy failed' : ''}</span>
        <a className="inline-flex min-h-10 items-center rounded-lg border border-field bg-surface px-4 py-2 text-[0.9375rem] font-semibold hover:bg-accent-soft active:scale-[0.97] pointer-coarse:min-h-11" href={`mailto:${group.email}?${[group.cc && `cc=${encodeURIComponent(group.cc)}`, `subject=${encodeURIComponent(draft.subject)}`, `body=${encodeURIComponent(draft.body)}`].filter(Boolean).join('&')}`}>Open in mail app</a>
        <Button disabled={!!busy} onClick={() => run({ type: 'markSent', contact: group.contact }, 'markSent')} title="Records today as the last reminder. Unblock sends nothing.">I sent it</Button>
      </> : (
        <Button data-approve variant="primary" disabled={!!blocked || !!busy} onClick={() => run({ type: 'approve', contact: group.contact, version: draft.version, factsHash: draft.factsHash, exceptionReason: why || undefined })}>
          {group.escalationPending ? 'Approve without CC' : 'Approve draft'}
        </Button>
      )}
      {(approved || draft.status === 'skipped') && !compact && next && <Button onClick={() => go('followups', next)}>Next: {next.split(' ')[0]}</Button>}
      {dirty && <Button onClick={() => run({ type: 'saveDraft', contact: group.contact, version: draft.version, ...edit })}>Save edits</Button>}
      {approved ? (
        <details className="relative"><summary className="flex min-h-10 cursor-pointer items-center rounded-lg px-3 text-[0.9375rem] font-semibold text-accent hover:bg-accent-soft">More</summary>
          <div className="mt-1 flex flex-wrap gap-2">
            <Button variant="quiet" disabled={!!busy} onClick={() => run({ type: 'generate', contacts: [group.contact], force: true })}>Regenerate</Button>
            <Button variant="quiet" onClick={() => run({ type: 'reopen', contact: group.contact })}>Withdraw approval</Button>
          </div>
        </details>
      ) : <>
        <Button variant="quiet" disabled={!!busy} onClick={() => run({ type: 'generate', contacts: [group.contact], force: true })}>Regenerate</Button>
        {draft.status === 'skipped' ? <Button variant="quiet" onClick={() => run({ type: 'reopen', contact: group.contact })}>Unskip</Button> : <Button variant="quiet" onClick={() => run({ type: 'skip', contact: group.contact })}>Skip for now</Button>}
      </>}
    </div>
  );
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[72px_minmax(0,1fr)] items-baseline gap-y-2 text-[0.9375rem] wrap-anywhere">
        <dt className="text-muted">From</dt>
        <dd className="flex flex-wrap items-center gap-2">
          {group.requesters.length > 1 ? (
            <>
              <select aria-label="Sender" value={draft.sender} onChange={(e) => run({ type: 'setSender', contact: group.contact, sender: e.target.value })}>
                {group.requesters.map((r) => <option key={r}>{r}</option>)}
              </select>
              {needsSender ? <Button size="sm" variant="primary" onClick={() => run({ type: 'setSender', contact: group.contact, sender: draft.sender })}>Confirm sender</Button> : <Tag kind="friendly">Sender confirmed</Tag>}
              {needsSender && <span className="basis-full text-sm text-muted">Several people asked for these. Suggested: who asked for the most urgent one.</span>}
            </>
          ) : <span>{draft.sender}</span>}
        </dd>
        <dt className="text-muted">To</dt><dd>{group.email}</dd>
        <dt className="text-muted">CC</dt>
        <dd>{group.cc ? <span className="font-semibold text-urgent">{group.ccName} &lt;{group.cc}&gt;</span> : group.escalationPending ? <span className="flex flex-wrap items-center gap-2"><Tag kind="escalate">No escalation contact</Tag><Button size="sm" onClick={() => { const field = document.querySelector<HTMLInputElement>('[data-supervisor]'); field?.scrollIntoView({ block: 'center' }); field?.focus(); }}>Add contact</Button></span> : <span className="text-muted">Nobody</span>}</dd>
      </dl>
      {draft.stale && <p role="alert" className="rounded-lg border border-warn px-3 py-2 font-semibold text-warn">The register changed. {draft.status === 'expired' && 'Approval expired. '}Regenerate and review.</p>}
      <label className="block text-sm font-semibold text-muted">Subject
        <input aria-label="Subject" className="mt-1 block w-full text-base font-normal text-ink" value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} />
      </label>
      <label className="block text-sm font-semibold text-muted">Message
        <textarea aria-label="Email body" className="mt-1 block max-h-[max(10rem,30vh)] min-h-40 w-full text-base leading-relaxed font-normal text-ink [field-sizing:content]" rows={8} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
      </label>
      <div aria-label="Checks" className={cn('rounded-lg px-4 py-3 text-[0.9375rem]', errors.length ? 'bg-urgent-soft' : 'bg-done')}>
        {errors.length ? <p className="font-semibold text-urgent"><AlertTriangle size={16} className="mr-1.5 inline" aria-hidden />Cannot be approved</p>
          : <p className="font-semibold text-success"><Check size={16} className="mr-1.5 inline" aria-hidden />Register checks passed <span className="font-normal text-muted">(facts only, so read it for tone)</span></p>}
        {draft.findings.length > 0 && <ul className="mt-1 list-disc pl-5">{draft.findings.map((f) => <li key={f.message} className={f.level === 'error' ? 'text-urgent' : 'text-warn'}>{f.message}</li>)}</ul>}
      </div>
      {group.escalationPending && <MissingContact group={group} why={why} setWhy={setWhy} />}
      <p className="text-xs text-muted">{draft.source === 'ai' ? (data.ai.demo ? 'Fixed demo wording, not AI' : `AI draft, ${draft.model}`) : draft.source === 'edited' ? 'Edited by hand' : 'Outline, not AI'}, version {draft.version}. Unblock sends nothing.</p>
      <div className={cn('border-t border-line bg-surface py-3', !compact && !group.escalationPending && '[@media(min-height:700px)_and_(min-width:768px)]:sticky [@media(min-height:700px)_and_(min-width:768px)]:bottom-0 z-10 shadow-[0_-8px_12px_-10px_rgb(20_35_51/.25)]')}>
        {actions}
        {blocked && !approved && <p data-blocked tabIndex={-1} className="mt-1 rounded-md text-sm text-muted focus:bg-plain focus:text-warn">{blocked}.</p>}
      </div>
      {approved && draft.exceptionReason && <p className="text-urgent">Escalation still pending. Approved for direct follow-up because: “{draft.exceptionReason}”</p>}
    </div>
  );
}

function MissingContact({ group, why, setWhy }: { group: Group; why: string; setWhy: (s: string) => void }) {
  const { run, item } = useApp();
  const [boss, setBoss] = useState({ name: '', email: '' });
  const holding = [...new Set(group.itemIds.map((id) => item(id).blocking).filter(Boolean))];
  return (
    <div className="space-y-3 rounded-lg bg-urgent-soft px-4 py-3">
      <p className="font-semibold text-urgent">No escalation contact for {group.contact}. Written as firm.</p>
      {holding.length > 0 && <p>Holding up: {holding.join(', ')}.</p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run({ type: 'setContact', name: group.contact, escName: boss.name, escEmail: boss.email }).then((r) => r && run({ type: 'generate', contacts: [group.contact] })); }}>
        <label className="text-sm">Supervisor name<input data-supervisor required className="block" value={boss.name} onChange={(e) => setBoss({ ...boss, name: e.target.value })} /></label>
        <label className="text-sm">Verified email<input required type="email" className="block" value={boss.email} onChange={(e) => setBoss({ ...boss, email: e.target.value })} /></label>
        <Button type="submit" size="md">Add supervisor</Button>
      </form>
      <label className="block">Or send without CC. Why?
        <input className="mt-1 block w-full" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="For example: deadline is close, contact to be confirmed" />
      </label>
    </div>
  );
}

function Missing({ group }: { group: Group }) {
  const { data, run, busy } = useApp();
  return (
    <div className="rounded-xl bg-done px-6 py-16 text-center">
      <p className="mb-4 text-muted">No email written for {group.contact} yet.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="primary" disabled={!data.ai.available || !!busy} onClick={() => run({ type: 'generate', contacts: [group.contact] })}>Draft email</Button>
        <Button variant="quiet" disabled={!!busy} onClick={() => run({ type: 'generate', contacts: [group.contact], manual: true })}>Start without AI</Button>
      </div>
      {!data.ai.available && <p className="mt-3 text-sm text-warn">AI is unavailable: add GROQ_API_KEY to .env.local and restart.</p>}
    </div>
  );
}

function Draft({ group, compact }: { group: Group; compact?: boolean }) {
  const { data } = useApp();
  const d = data.drafts.find((x) => x.contact === group.contact);
  return d ? <Editor key={`${d.contact}-${d.version}`} group={group} draft={d} compact={compact} /> : <Missing group={group} />;
}

function Compare() {
  const { data, item } = useApp();
  const { groups } = data.view;
  const [left, setLeft] = useState((groups.find((g) => g.stage === 'friendly') ?? groups[0]).contact);
  const [right, setRight] = useState((groups.find((g) => g.stage === 'firm') ?? groups.at(-1)!).contact);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {[[left, setLeft], [right, setRight]].map(([value, set], n) => {
        const g = groups.find((x) => x.contact === value) ?? groups[0];
        return (
          <Panel key={n} className="min-w-0">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="flex min-w-0 items-center gap-2 text-sm font-semibold text-muted">Person<select className="min-w-0 font-normal text-ink" aria-label={`Compare ${n === 0 ? 'left' : 'right'}`} value={g.contact} onChange={(e) => (set as (v: string) => void)(e.target.value)}>
                {groups.map((x) => <option key={x.contact} value={x.contact}>{x.contact} ({STAGE_LABEL[x.stage]})</option>)}
              </select></label>
              <StageTag stage={g.stage} />
            </div>
            <p className="mb-4 text-[0.9375rem] text-muted"><strong>Why {STAGE_LABEL[g.stage].toLowerCase()}:</strong> {WHY[g.stage]} {g.itemIds.length} item{g.itemIds.length > 1 ? 's' : ''}, oldest {Math.max(...g.itemIds.map((id) => item(id).daysOverdue))} days overdue.</p>
            <Draft group={g} compact />
          </Panel>
        );
      })}
    </div>
  );
}

export function Followups() {
  const { data, contact, go, run, busy, openItem, receive, item } = useApp();
  const { groups, items, settings } = data.view;
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const [search, setSearch] = useState('');
  const [compare, setCompare] = useState(false);
  const [evidence, setEvidence] = useState(true);
  const shown = groups.filter((g) => (stage === 'all' || g.stage === stage) && `${g.contact} ${g.org} ${g.itemIds.map((id) => item(id).project).join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  const group = shown.find((g) => g.contact === contact) ?? shown[0];
  const unwritten = groups.filter((g) => { const d = data.drafts.find((x) => x.contact === g.contact); return !d || (d.stale && d.source !== 'edited'); }).map((g) => g.contact);
  useEffect(() => { if (!contact && group) go('followups', group.contact); }, [contact, group, go]);
  // J and K move through the list, Ctrl or Cmd with Enter approves. Never while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        const approve = document.querySelector<HTMLButtonElement>('[data-approve]');
        if (approve?.disabled) document.querySelector<HTMLElement>('[data-blocked]')?.focus();
        else approve?.click();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches('input, textarea, select')) return;
      const step = e.key === 'j' ? 1 : e.key === 'k' ? -1 : 0;
      const next = step && shown[shown.findIndex((g) => g.contact === group?.contact) + step];
      if (next) go('followups', next.contact);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!groups.length) return <p className="text-muted">No reminders are due. Waiting and held items are listed under Projects and Exceptions.</p>;
  const reviewed = groups.filter((g) => data.drafts.some((d) => d.contact === g.contact && !d.stale && (d.status === 'approved' || d.status === 'skipped'))).length;
  // Every draft is a paid AI call, so writing them all at once is asked about first.
  const draftAll = () => window.confirm(`Draft ${unwritten.length} emails? This makes ${unwritten.length} AI calls.`) && run({ type: 'generate', contacts: unwritten });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><p className="font-semibold">{reviewed} of {groups.length} reviewed</p><span aria-hidden className="h-2 w-32 overflow-hidden rounded-full bg-track"><span className="block h-2 origin-left bg-gold transition-transform duration-200 ease-out" style={{ transform: `scaleX(${reviewed / groups.length})` }} /></span></div>
        <div className="flex flex-wrap gap-2 max-sm:*:text-sm">
          {unwritten.length > 0 && <Button variant="quiet" disabled={!data.ai.available || !!busy} onClick={draftAll}>Draft all ({unwritten.length})</Button>}
          <Button variant="quiet" onClick={() => setCompare(!compare)} aria-pressed={compare}>{compare ? 'Back to review' : 'Compare friendly and firm'}</Button>
        </div>
      </div>
      {compare ? <Compare /> : (
        <div className={cn('grid items-start gap-4 *:min-w-0 lg:grid-cols-[260px_minmax(0,1fr)]', evidence && 'xl:grid-cols-[260px_minmax(0,1fr)_300px]')}>
          <Panel className="!p-3">
            <div className="mb-3 space-y-2">
              <label className="block text-sm font-semibold text-muted">Find a person<input aria-label="Search recipients" placeholder="Name, company or project" className="mt-1 block w-full min-w-0 font-normal text-ink" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
              <label className="block text-sm font-semibold text-muted">Stage<select aria-label="Filter by stage" className="mt-1 block w-full font-normal text-ink" value={stage} onChange={(e) => setStage(e.target.value as Stage | 'all')}><option value="all">All stages</option>{(['escalate', 'firm', 'friendly'] as const).map((s) => <option key={s} value={s}>{STAGE_LABEL[s]} only</option>)}</select></label>
            </div>
            <label className="block text-sm font-semibold text-muted lg:hidden">Person<select aria-label="Person" className="mt-1 block w-full font-normal text-ink" value={group?.contact ?? ''} onChange={(e) => go('followups', e.target.value)}>{shown.map((g) => <option key={g.contact} value={g.contact}>{g.contact} ({STAGE_LABEL[g.stage]})</option>)}</select></label>
            <ul className="space-y-0.5 max-lg:hidden">{shown.map((g) => {
              const draft = data.drafts.find((d) => d.contact === g.contact);
              const [label, tone] = status(draft);
              return (
                <li key={g.contact}><button type="button" aria-current={g === group} onClick={() => { go('followups', g.contact); }} className={cn('w-full rounded-lg px-3 py-2.5 text-left transition-colors duration-150 active:bg-accent-soft', g === group ? 'bg-accent-soft' : 'hover:bg-done')}>
                  <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold">{g.contact}</span><StageTag stage={g.stage} /></span>
                  <span className="block text-sm text-muted">{g.itemIds.length} item{g.itemIds.length > 1 ? 's' : ''}{draft && <span className={cn('font-semibold', tone === 'friendly' ? 'text-success' : tone === 'escalate' ? 'text-urgent' : tone === 'firm' && 'text-warn')}>, {label.toLowerCase()}</span>}</span>
                </button></li>
              );
            })}</ul>
          </Panel>
          {!group ? <Panel className="lg:col-span-2"><p className="text-muted">Nobody matches that search or filter.</p></Panel> : <>
          <div id="draft" className="scroll-mt-2"><Panel title={<span className="flex items-center gap-2">{group.contact} <StageTag stage={group.stage} /></span>}
            action={<Button size="sm" variant="quiet" aria-expanded={evidence} onClick={() => setEvidence(!evidence)}>{evidence ? 'Hide evidence' : 'Show evidence'}</Button>}>
            <p className="-mt-2 mb-4 text-sm text-muted">{group.org}. {STAGE_LABEL[group.stage]} because {WHY[group.stage]}</p>
            <Draft group={group} />
          </Panel></div>
          {evidence && <Panel title="Evidence" className="max-xl:lg:col-start-2">
            <ul className="divide-y divide-line">{group.itemIds.map((id) => {
              const i = item(id);
              return (
                <li key={id} className="py-3 first:pt-0">
                  <p className="font-semibold">{i.title}</p>
                  <p className="text-sm text-muted">{id}, {i.project}</p>
                  <p className="text-sm"><strong className="text-urgent">{i.daysOverdue} days overdue</strong>, due {shortDate(i.due!)}</p>
                  {i.blocking && <p className="text-sm">Holding up: {i.blocking}</p>}
                  <p className="mt-2 flex flex-wrap gap-1"><Button size="sm" variant="quiet" onClick={() => receive(id)} aria-label={`Mark received: ${id}`}>Mark received</Button><Button size="sm" variant="quiet" onClick={() => openItem(id)} aria-label={`Details: ${id}`}>Details</Button></p>
                </li>
              );
            })}</ul>
            {items.filter((i) => i.owedBy === group.contact && i.status === 'Open' && !group.itemIds.includes(i.id)).map((i) => (
              <p key={i.id} className="mt-3 text-sm text-muted">Not in this email: <button type="button" className="underline" onClick={() => openItem(i.id)}>{i.id}</button>. {reason(i, settings.today)}</p>
            ))}
          </Panel>}
          </>}
        </div>
      )}
    </div>
  );
}
