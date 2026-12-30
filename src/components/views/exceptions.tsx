'use client';
import { useState } from 'react';
import type { Exception } from '@/domain/rules';
import { useApp } from '../context';
import { Button, Panel } from '../ui';

const TITLE: Record<Exception['kind'], string> = {
  'no-email': 'No email address', 'no-due-date': 'No due date', 'date-order': 'Dates do not add up', 'no-last-reminder': 'Last reminder date', 'bad-value': 'Needs verification',
  'no-escalation': 'Nobody to escalate to', 'no-contact': 'Unknown contact', 'bad-status': 'Unknown status',
};

// What goes wrong if it is left alone.
const EFFECT: Partial<Record<Exception['kind'], string>> = { 'no-email': 'cannot be emailed', 'no-due-date': 'cannot be chased', 'date-order': 'held until fixed', 'no-escalation': 'nobody gets copied' };

function Fix({ e }: { e: Exception }) {
  const { data, run, go } = useApp();
  const [value, setValue] = useState('');
  if (e.kind === 'no-due-date' || e.kind === 'date-order')
    return (
      <form className="flex flex-wrap items-end gap-2" onSubmit={(ev) => { ev.preventDefault(); run({ type: 'setDue', itemId: e.itemId!, date: value }); }}>
        <label className="text-sm">Correct due date<input type="date" required aria-label={`Correct due date for ${e.itemId}`} className="block" value={value} onChange={(x) => setValue(x.target.value)} /></label>
        <Button type="submit" variant="primary">Save date</Button>
      </form>
    );
  if (e.kind === 'bad-value')
    return (
      <form className="flex flex-wrap items-end gap-2" onSubmit={(ev) => { ev.preventDefault(); run({ type: 'setSent', itemId: e.itemId!, sent: Number(value) }); }}>
        <label className="text-sm">Reminders sent<input type="number" min={0} max={50} required aria-label={`Reminders actually sent for ${e.itemId}`} className="block w-28" value={value} onChange={(x) => setValue(x.target.value)} /></label>
        <Button type="submit" variant="primary">Save count</Button>
      </form>
    );
  const first = data.view.exceptions.find((x) => x.kind === e.kind && x.contact === e.contact);
  if (e.kind === 'no-email' && first && first.itemId !== e.itemId) return <span className="text-muted">Fixed by the address for {first.itemId}.</span>;
  if (e.kind === 'no-email' && data.contacts.some((c) => c.name === e.contact))
    return (
      <form className="flex flex-wrap items-end gap-2" onSubmit={(ev) => { ev.preventDefault(); run({ type: 'setContact', name: e.contact, email: value }); }}>
        <label className="text-sm">Verified email<input type="email" required aria-label={`Verified email for ${e.contact}`} className="block w-80 max-w-full" value={value} onChange={(x) => setValue(x.target.value)} /></label>
        <Button type="submit" variant="primary">Save address</Button>
      </form>
    );
  if (e.kind === 'no-escalation') return <Button onClick={() => go('followups', e.contact)}>Decide in Follow-ups</Button>;
  return null;
}

function Row({ title, who, message, children }: { title: string; who: string; message: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p><strong className="block">{title}</strong><span className="text-muted">{who}</span></p>
        <Button variant={open ? 'quiet' : 'secondary'} aria-expanded={open} aria-label={`${open ? 'Close' : 'Resolve'}: ${title}, ${who}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Resolve'}</Button>
      </div>
      {open && <div className="mt-3 animate-rise space-y-3 rounded-lg bg-done px-4 py-3"><p>{message}</p>{children}</div>}
    </li>
  );
}

export function Exceptions() {
  const { data, openItem, go, item } = useApp();
  const failed = data.drafts.filter((d) => d.findings.some((f) => f.level === 'error'));
  const who = (e: Exception) => (e.itemId ? `${item(e.itemId).title} (${e.itemId}), ${item(e.itemId).owedBy}` : e.contact);
  const count = data.view.exceptions.length + failed.length + data.issues.length;
  if (!count) return <Panel><p>No open problems.</p></Panel>;
  return (
    <div className="space-y-4">
      <p className="text-muted">{count} to resolve. Unblock flags these and never guesses.</p>
      <Panel>
        <ul className="divide-y divide-line">
          {data.view.exceptions.map((e) => (
            <Row key={`${e.kind}-${e.itemId ?? e.contact}`} title={TITLE[e.kind]} who={EFFECT[e.kind] ? `${who(e)}: ${EFFECT[e.kind]}` : who(e)} message={e.message}>
              <div className="flex flex-wrap items-end gap-2"><Fix e={e} />{e.itemId && <Button variant="quiet" onClick={() => openItem(e.itemId!)}>Source row</Button>}</div>
            </Row>
          ))}
          {failed.map((d) => (
            <Row key={d.contact} title="Draft failed a check" who={d.contact} message={d.findings.filter((f) => f.level === 'error').map((f) => f.message).join(' ')}>
              <Button onClick={() => go('followups', d.contact)}>Fix in Follow-ups</Button>
            </Row>
          ))}
          {data.issues.map((i, n) => (
            <Row key={n} title="Import note" who={`${i.sheet} sheet, row ${i.row}`} message={i.message}><p className="text-sm text-muted">Correct the workbook and import it again.</p></Row>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
