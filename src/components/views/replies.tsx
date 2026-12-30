'use client';
import { useEffect, useState } from 'react';
import { longDate } from '@/domain/dates';
import { clarifyNote } from '@/domain/reports';
import type { ImpactRow } from '@/domain/impact';
import type { Suggestion } from '@/ai/replies';
import { useApp, type Data } from '../context';
import { Button, cn, CopyDialog, ImpactTable, Panel, Tag } from '../ui';

const LABEL: Record<Suggestion['action'], string> = {
  claimed_delivered: 'Says it was delivered', promised_date: 'New promised date', conditional_date: 'Conditional date',
  date_unclear: 'No exact date', delayed: 'Delayed', withdrawn: 'Withdrawn', needs_clarification: 'Ask for clarification', no_change: 'Nothing to change',
};

function Highlighted({ message, quotes }: { message: string; quotes: string[] }) {
  const pattern = quotes.filter(Boolean).map((q) => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  if (!pattern) return <>{message}</>;
  return <>{message.split(new RegExp(`(${pattern})`, 'gi')).map((part, i) => (i % 2 ? <mark key={i} className="rounded bg-mark">{part}</mark> : part))}</>;
}

function Review({ reply }: { reply: Data['replies'][number] }) {
  const { data, run, preview } = useApp();
  const open = data.view.items.filter((i) => i.owedBy === reply.contact && i.status === 'Open');
  const [picks, setPicks] = useState<Record<number, { on: boolean; itemId?: string; date?: string }>>({});
  const [shown, setShown] = useState<{ key: string; rows: ImpactRow[] }>({ key: '', rows: [] });
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const question = open.length ? clarifyNote(reply.contact, reply.suggestions, data.view.items, open[0].requestedBy) : null;
  const receiving = new Set(reply.suggestions.flatMap((s, n) => (s.action === 'claimed_delivered' && picks[n]?.on ? [picks[n].itemId || s.itemId] : [])));
  const stillOpen = open.filter((i) => !receiving.has(i.id));
  const accepted = Object.entries(picks).filter(([, p]) => p.on).map(([index, p]) => ({ index: +index, itemId: p.itemId || undefined, date: p.date || undefined }));
  const key = JSON.stringify(accepted);
  const ready = shown.key === key;
  useEffect(() => {
    if (!accepted.length || reply.status !== 'pending') return;
    let live = true;
    preview({ replyId: reply.id, accepted }).then((rows) => { if (live) { setShown({ key, rows }); setError(null); } }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Same follow-through as a manual receipt: rewrite the email a delivery made out of date.
  const apply = async () => {
    const draft = data.drafts.find((d) => d.contact === reply.contact);
    const result = await run({ type: 'applyReply', replyId: reply.id, accepted }, 'receive');
    const next = result?.impact?.find((r) => r.label === `${reply.contact}: in next reminder`);
    if (draft && next?.changed && next.after !== '0' && data.ai.available) await run({ type: 'generate', contacts: [reply.contact] });
  };
  const set = (n: number, patch: Partial<{ on: boolean; itemId: string; date: string }>) => setPicks((p) => ({ ...p, [n]: { ...(p[n] ?? { on: false }), ...patch } }));
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title={data.ai.demo ? 'What the demo reader found' : `What ${reply.model} read`} action={reply.status === 'applied' && <Tag kind="friendly">Applied</Tag>}>
        <blockquote className="mb-3 rounded-lg bg-done px-4 py-3 whitespace-pre-wrap"><Highlighted message={reply.message} quotes={reply.suggestions.map((s) => s.quote)} /></blockquote>
        {!reply.suggestions.length && <p>Nothing in this message changes the register.</p>}
        <ul className="space-y-2">{reply.suggestions.map((s, n) => {
          const item = data.view.items.find((i) => i.id === (picks[n]?.itemId || s.itemId));
          const delivery = s.action === 'claimed_delivered';
          return (
            <li key={n} className="rounded-lg border border-line p-4">
              <p className="flex flex-wrap items-center gap-2"><Tag kind={delivery ? 'firm' : s.action === 'needs_clarification' ? 'escalate' : 'plain'}>{LABEL[s.action]}</Tag>
                <strong>{item ? `${item.id}, ${item.title}` : 'Item not identified'}</strong></p>
              <p className="mt-1">“{s.quote}”</p>
              <p className="text-muted">{s.explanation}{s.uncertainty ? ` ${s.uncertainty}` : ''}</p>
              {s.proposedDate && <p>Date: <strong>{longDate(s.proposedDate)}</strong></p>}
              {reply.status === 'pending' && s.action !== 'no_change' && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {!s.itemId && <select aria-label="Choose the item" value={picks[n]?.itemId ?? ''} onChange={(e) => set(n, { itemId: e.target.value })}><option value="">Choose an item…</option>{open.map((i) => <option key={i.id} value={i.id}>{i.id}, {i.title}</option>)}</select>}
                  {s.action === 'date_unclear' && <label className="text-xs">Confirmed date <input type="date" aria-label={`Confirmed date for ${s.itemId}`} value={picks[n]?.date ?? ''} onChange={(e) => set(n, { date: e.target.value })} /></label>}
                  <label className="flex min-h-11 items-center gap-2 font-semibold">
                    <input type="checkbox" disabled={!(s.itemId || picks[n]?.itemId)} checked={picks[n]?.on ?? false} onChange={(e) => set(n, { on: e.target.checked })} />
                    {delivery ? 'I checked the document: mark received' : 'Record this'}
                  </label>
                </div>
              )}
            </li>
          );
        })}</ul>
        {reply.rejected.length > 0 && <p className="mt-3 rounded-md bg-warn-soft px-3 py-2 text-warn">{reply.rejected.length} suggestion{reply.rejected.length > 1 ? 's were' : ' was'} discarded by the checks: {reply.rejected.map((r) => r.reason).join(' ')}</p>}
      </Panel>
      {reply.status === 'pending' && (
        <Panel title="Confirm before applying">
          {error && accepted.length ? <p role="alert" className="text-urgent">{error}</p> : accepted.length ? (ready ? <ImpactTable rows={shown.rows} /> : <p className="text-muted" aria-busy="true">Working out the effect…</p>) : <p className="text-muted">Tick a suggestion to see what it would change. Nothing is saved yet.</p>}
          <p className="mt-3"><strong>Still open{accepted.length ? ' after this' : ''}:</strong> {stillOpen.length ? stillOpen.map((i) => `${i.id} ${i.title}`).join('; ') : 'nothing'}.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" disabled={!accepted.length || !!error || !ready} onClick={apply}>Apply {accepted.length || ''} update{accepted.length === 1 ? '' : 's'}</Button>
            {question && <Button onClick={() => setAsking(true)}>Question to send back</Button>}
          </div>
          {asking && question && <CopyDialog title={`Ask ${reply.contact}`} text={question} note="Fixed wording, not written by AI. Nothing is sent from here." onClose={() => setAsking(false)} />}
        </Panel>
      )}
    </div>
  );
}

/** Invented wording about this person's own items, so a first-time user can see what the reader picks up. */
const SAMPLE = (open: { title: string }[]) =>
  `I have attached the ${open[0]?.title.toLowerCase()}.${open[1] ? ` The ${open[1].title.toLowerCase()} is not ready yet, you will have it on January 8, 2027.` : ''}`;

export function Replies() {
  const { data, run, busy, contact } = useApp();
  const people = [...new Set(data.view.items.filter((i) => i.status === 'Open').map((i) => i.owedBy))].sort();
  const [who, setWho] = useState(contact && people.includes(contact) ? contact : people[0]);
  const [text, setText] = useState('');
  const reply = data.replies.find((r) => r.contact === who);
  const open = data.view.items.filter((i) => i.owedBy === who && i.status === 'Open');
  return (
    <div className="space-y-6">
      <div className={cn('grid items-start gap-6', !reply && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}>
      <Panel>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run({ type: 'interpret', contact: who, message: text }); }}>
          <label className="block text-sm font-semibold text-muted">From<select aria-label="From" className="mt-1 block text-base font-normal text-ink" value={who} onChange={(e) => setWho(e.target.value)}>{people.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label className="block text-sm font-semibold text-muted">Their reply<textarea aria-label="Reply text" className="mt-1 block w-full text-base font-normal text-ink" rows={reply ? 4 : 9} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the email here" /></label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">AI suggests. Nothing changes until you confirm.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="quiet" onClick={() => setText(SAMPLE(open))}>Use an example</Button>
              <Button type="submit" variant={reply?.status === 'pending' ? 'secondary' : 'primary'} disabled={!text.trim() || !data.ai.available || !!busy}>Read reply</Button>
            </div>
          </div>
        </form>
        {!data.ai.available && <p className="mt-3 text-warn">AI is unavailable, so replies cannot be read. Mark items received from Projects or Follow-ups instead.</p>}
      </Panel>
      {!reply && (
        <Panel title="What happens next">
          <ol className="list-decimal space-y-2 pl-5">
            <li>AI quotes what the reply says about each document.</li>
            <li>You tick what you have checked.</li>
            <li>You see the effect, then apply it.</li>
          </ol>
        </Panel>
      )}
      </div>
      {reply && <Review key={reply.id} reply={reply} />}
    </div>
  );
}
