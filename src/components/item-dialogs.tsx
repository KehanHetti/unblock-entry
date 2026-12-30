'use client';
import { useEffect, useState } from 'react';
import { daysBetween, longDate } from '@/domain/dates';
import type { ImpactRow } from '@/domain/impact';
import type { ItemView } from '@/domain/rules';
import { useApp, type Ctx } from './context';
import { Button, Dialog, ImpactTable, StageTag } from './ui';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Why an item is at its stage, in the manager's words. */
export function reason(i: ItemView, today: string) {
  if (i.status !== 'Open') return `${i.status}.`;
  if (!i.due) return 'No due date, so it cannot be chased.';
  if (!i.overdue) return i.due === today ? 'Due today, not overdue yet.' : `Due ${longDate(i.due)}, not overdue yet.`;
  const sent = i.sent === 0 ? 'No reminder sent yet' : `${i.sent} reminder${i.sent > 1 ? 's' : ''} sent${i.lastReminder ? `, the last ${plural(daysBetween(i.lastReminder, today), 'day')} ago` : ''}`;
  if (i.reminder === 'waiting') return `${sent}. Waiting before asking again.`;
  if (i.reminder === 'held') return `${i.holdReason}.`;
  return `${plural(i.daysOverdue, 'day')} overdue. ${sent}.`;
}

export function ItemDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, go, receive, run, item } = useApp();
  const [newDue, setNewDue] = useState('');
  const i = item(id);
  const today = data.view.settings.today;
  const promises = data.commitments.filter((c) => c.itemId === id);
  const events = [
    ...(i.requested ? [{ date: i.requested, text: `Requested by ${i.requestedBy}` }] : []),
    ...(i.due ? [{ date: i.due, text: 'Original due date' }] : []),
    ...(i.lastReminder ? [{ date: i.lastReminder, text: `Last reminder (${i.sent} sent)` }] : []),
    ...(i.received ? [{ date: i.received, text: 'Marked received' }] : []),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Dialog title={`${i.id}, ${i.title}`} onClose={onClose}>
      <p className="mb-3 flex items-center gap-2">{i.stage && <StageTag stage={i.stage} />}<span>{reason(i, today)}</span></p>
      <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1">
        {([['Project', i.project], ['Owed by', `${i.owedBy}, ${i.org}`], ['Requested by', i.requestedBy], ['Holding up', i.blocking ?? 'Not recorded'], ['Priority', i.priority], ['Status', i.status], ['Notes', i.notes ?? 'None']] as const).map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      <h2 className="mt-4 mb-1">Timeline</h2>
      <ol className="border-l-2 border-line pl-3">{events.map((e) => <li key={e.text}><span className="inline-block w-36 text-muted">{longDate(e.date)}</span>{e.text}</li>)}</ol>
      {promises.length > 0 && (
        <>
          <h2 className="mt-4 mb-1">Promises</h2>
          <ul className="space-y-1">{promises.map((c, n) => (
            <li key={n}>
              <strong>{c.date ? longDate(c.date) : c.expression}</strong>, {c.kind}{c.date && c.date < today && i.status === 'Open' && c.kind === 'confirmed' ? <span className="text-urgent">, passed</span> : null}
              <span className="block text-muted">{c.source === 'note' ? 'Register note' : 'Reply'}: “{c.quote}”</span>
            </li>
          ))}</ul>
          <p className="mt-1 text-xs text-muted">A promise never replaces the original due date.</p>
        </>
      )}
      {i.status === 'Open' && (
        <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); run({ type: 'setDue', itemId: i.id, date: newDue }).then((r) => r && setNewDue('')); }}>
          <label className="text-xs text-muted">Correct the due date<input type="date" required className="block text-sm text-ink" value={newDue} onChange={(e) => setNewDue(e.target.value)} /></label>
          <Button type="submit">Save date</Button>
        </form>
      )}
      {i.status === 'Received' && <Button className="mt-4" onClick={() => run({ type: 'unreceive', itemId: i.id })}>Reopen item</Button>}
      <p className="mt-4 text-xs text-muted">Source: Register sheet, row {i.row} of {data.filename}.</p>
      {i.status === 'Open' && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => receive(i.id)}>Mark received</Button>
          {data.view.groups.some((g) => g.contact === i.owedBy) && <Button onClick={() => { onClose(); go('followups', i.owedBy); }}>Open {i.owedBy.split(' ')[0]}’s reminder</Button>}
        </div>
      )}
    </Dialog>
  );
}

export function ReceiveDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (c: Ctx['lastChange']) => void }) {
  const { data, preview, run, item } = useApp();
  const [rows, setRows] = useState<ImpactRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const i = item(id);
  useEffect(() => { preview({ type: 'receive', itemId: id }).then(setRows, (e: Error) => setError(e.message)); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const confirm = async () => {
    const draft = data.drafts.find((d) => d.contact === i.owedBy);
    onClose();
    const result = await run({ type: 'receive', itemId: id }, 'receive');
    if (!result?.impact) return;
    onDone({ title: `${i.id} marked received`, rows: result.impact, undo: i.id });
    // Rewrite the affected email if there was one and it still has something to say.
    const stillDue = result.impact.find((r) => r.label === `${i.owedBy}: in next reminder`)?.after !== '0';
    if (draft && stillDue && data.ai.available) await run({ type: 'generate', contacts: [i.owedBy] });
  };
  return (
    <Dialog title={`Mark ${i.id} received?`} onClose={onClose}>
      <p className="mb-3 font-semibold">{i.title}, {i.owedBy}</p>
      {error ? <p role="alert" className="text-urgent">{error}</p> : rows ? <ImpactTable rows={rows} /> : <p className="text-muted" aria-busy="true">Working out the effect…</p>}
      {/* Stays in view while a long list of effects scrolls above it. */}
      <div className="sticky -bottom-4 -mx-5 mt-3 border-t border-line bg-surface px-5 py-3">
        <label className="flex items-center gap-2"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> I have checked the document</label>
        <div className="mt-2 flex gap-2"><Button variant="primary" disabled={!checked || !rows} onClick={confirm}>Mark received</Button><Button onClick={onClose}>Cancel</Button></div>
      </div>
    </Dialog>
  );
}
