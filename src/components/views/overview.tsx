'use client';
import { useState } from 'react';
import { useApp } from '../context';
import { shortDate } from '@/domain/dates';
import { headsUpNote } from '@/domain/reports';
import { Button, cn, CopyDialog, Figure, Panel } from '../ui';

export function Overview() {
  const { data, go, openItem, item } = useApp();
  const { counts: c, byProject, byPerson, milestones, groups, exceptions } = data.view;
  const [by, setBy] = useState<'project' | 'person'>('project');
  const [open, setOpen] = useState<string | null>(null);
  const [headsUp, setHeadsUp] = useState<string | null>(null);
  const pending = groups.filter((g) => !data.drafts.some((d) => d.contact === g.contact && !d.stale && (d.status === 'approved' || d.status === 'skipped')));
  const noBoss = groups.filter((g) => g.escalationPending);
  const top = milestones.find((m) => m.open.some((id) => item(id).overdue));
  const most = top && milestones.every((m) => m.open.length <= top.open.length);
  const owners = [...new Set((top?.open ?? []).map((id) => item(id).owedBy))];
  const upcoming = data.view.items.filter((i) => i.reminder === 'not-due' && i.dueIn !== null && i.dueIn <= data.view.settings.headsUpDays).sort((a, b) => a.due!.localeCompare(b.due!));
  const max = Math.max(1, ...byProject.map((p) => p.overdue));
  const missed = data.commitments.filter((p) => p.kind === 'confirmed' && p.date && p.date < data.view.settings.today && top?.open.includes(p.itemId)).length;
  const show = (next: 'project' | 'person') => { setBy(next); document.getElementById('overdue')?.scrollIntoView({ block: 'start' }); };
  const stats: [string, number, () => void][] = [
    ['Overdue', c.overdue, () => show('project')],
    ['To review', pending.length, () => go('followups')],
    ['Escalations', c.escalations, () => go('followups')],
    ['Waiting', c.waiting, () => go('projects')],
    ['Exceptions', exceptions.length, () => go('exceptions')],
  ];
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-5">
        {stats.map(([label, value, act]) => (
          <div key={label} className="relative flex flex-col-reverse gap-1 bg-surface has-[:focus-visible]:outline-3 has-[:focus-visible]:-outline-offset-3 has-[:focus-visible]:outline-bright px-5 py-4 transition-colors duration-150 hover:bg-accent-soft max-sm:px-3 max-sm:py-3 max-sm:last:col-span-2">
            <dt className="text-sm text-muted"><button type="button" onClick={act} className="after:absolute after:inset-0 focus-visible:outline-none">{label}</button></dt>
            <dd className={cn('text-4xl leading-none font-bold max-sm:text-2xl', label === 'Overdue' || label === 'Escalations' ? 'text-urgent' : 'text-accent')} data-testid={`stat-${label}`}><Figure value={value} /></dd>
          </div>
        ))}
      </dl>
      {top && (
        <section aria-label="Priority" className="flex flex-wrap items-center justify-between gap-5 rounded-xl border border-line bg-surface px-6 py-5 max-sm:px-4">
          <div>
            <p className="text-sm text-muted">{most ? 'Most open items' : 'Needs attention'}, {top.project}</p>
            <h2 className="!text-2xl">{top.name}</h2>
            <p><strong>{top.open.length} open</strong>, waiting on {owners.join(', ')}.{missed ? ` ${missed} promise${missed > 1 ? 's' : ''} passed.` : ''}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {noBoss.length > 0 && <button type="button" onClick={() => go('followups', noBoss[0].contact)} className="min-h-10 rounded-lg px-3 text-accent underline underline-offset-4 hover:bg-accent-soft">{noBoss.map((g) => g.contact.split(' ')[0]).join(' and ')}: no escalation contact</button>}
            <Button variant="primary" className="!min-h-12 !px-6 !text-base" onClick={() => go('followups', owners.find((o) => groups.some((g) => g.contact === o)))}>Review reminders</Button>
          </div>
        </section>
      )}
      <Panel title="Blocked milestones, most open first" action={<Button variant="quiet" size="sm" onClick={() => go('projects')}>All projects</Button>}>
        <table className="stack">
          <thead><tr><th>Milestone</th><th>Project</th><th>Waiting on</th><th aria-sort="descending">Open</th><th>Oldest item</th></tr></thead>
          <tbody>{milestones.filter((m) => m.open.length).sort((a, b) => b.open.length - a.open.length || Math.max(...b.open.map((id) => item(id).daysOverdue)) - Math.max(...a.open.map((id) => item(id).daysOverdue))).slice(0, 5).map((m) => {
            const own = m.open.map((id) => item(id));
            const late = Math.max(0, ...own.map((i) => i.daysOverdue));
            return (
              <tr key={m.project + m.name}><td className="font-semibold">{m.name}</td><td data-label="Project">{m.project.replace(/^Project /, '')}</td><td data-label="Waiting on">{[...new Set(own.map((i) => i.owedBy))].join(', ')}</td>
                <td data-label="Open"><Figure value={m.open.length} /></td><td data-label="Oldest" className={late ? 'font-semibold whitespace-nowrap text-urgent' : 'text-muted'}>{late ? `${late} days` : 'not late'}</td></tr>
            );
          })}</tbody>
        </table>
      </Panel>
      <div className="grid items-start gap-6 *:min-w-0 xl:grid-cols-2">
        <div id="overdue" className="scroll-mt-4"><Panel title="Overdue documents" action={
          <div role="group" aria-label="Group overdue items" className="flex gap-1 rounded-lg bg-plain p-1">
            {(['project', 'person'] as const).map((k) => <Button key={k} size="sm" variant="quiet" className={by === k ? '!border-line !bg-surface' : '!border-transparent !bg-transparent !text-muted'} aria-pressed={by === k} onClick={() => setBy(k)}>By {k}</Button>)}
          </div>}>
          {by === 'project' ? (
            <ul className="space-y-2.5">{byProject.map((p) => (
              <li key={p.name}>
                <button type="button" aria-expanded={open === p.name} onClick={() => setOpen(open === p.name ? null : p.name)} className="grid w-full grid-cols-[minmax(0,9rem)_minmax(0,1fr)_2.5rem] items-center gap-3 rounded-[3px] py-1 text-left hover:bg-accent-soft">
                  <span className="font-semibold underline-offset-4 hover:underline">{p.name}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-track"><span className="block h-2.5 origin-left bg-accent transition-transform duration-200 ease-out" style={{ transform: `scaleX(${p.overdue / max})` }} /></span>
                  <Figure value={p.overdue} className="text-right font-semibold" />
                </button>
                {open === p.name && <ul className="mt-1 mb-2 animate-rise divide-y divide-line pl-3">{data.view.items.filter((i) => i.project === p.name && i.overdue).sort((a, b) => b.daysOverdue - a.daysOverdue).map((i) => (
                  <li key={i.id}><button type="button" onClick={() => openItem(i.id)} className="flex w-full justify-between gap-3 py-1 text-left text-sm hover:text-bright"><span>{i.id}, {i.title} <span className="text-muted">({i.owedBy})</span></span><span className="shrink-0">{i.daysOverdue} days</span></button></li>
                ))}</ul>}
              </li>
            ))}</ul>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <table className="stack">
                <thead><tr><th>Person</th><th>Overdue</th><th>Waiting</th><th>Held</th></tr></thead>
                <tbody>{byPerson.map((p) => (
                  <tr key={p.name}>
                    <td>{groups.some((g) => g.contact === p.name) ? <button type="button" className="min-h-6 text-accent underline underline-offset-4" onClick={() => go('followups', p.name)}>{p.name}</button> : p.name}</td>
                    <td data-label="Overdue" className="font-semibold"><Figure value={p.overdue} /></td><td data-label="Waiting">{p.waiting || '–'}</td><td data-label="Held">{p.held || '–'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Panel></div>
        <Panel title={`Due in ${data.view.settings.headsUpDays} days`}>
          {upcoming.length ? (
            <table className="stack">
              <thead><tr><th>Due</th><th>Item</th><th>Owed by</th><th><span className="sr-only">Heads-up</span></th></tr></thead>
              <tbody>{upcoming.map((i) => (
                <tr key={i.id}><td data-label="Due" className="whitespace-nowrap">{shortDate(i.due!)}</td><td><button type="button" className="text-left min-h-6 text-accent underline underline-offset-4" onClick={() => openItem(i.id)}>{i.id}, {i.title}</button></td><td data-label="Owed by">{i.owedBy}</td><td><Button size="sm" onClick={() => setHeadsUp(i.owedBy)} aria-label={`Draft heads-up for ${i.owedBy}`}>Draft heads-up</Button></td></tr>
              ))}</tbody>
            </table>
          ) : <p className="text-muted">Nothing due.</p>}
        </Panel>
      </div>
      {headsUp && <CopyDialog title={`Heads-up for ${headsUp}`} text={headsUpNote(data.view, headsUp) ?? ''} note="Fixed wording, not AI. Unblock sends nothing." onClose={() => setHeadsUp(null)} />}
    </div>
  );
}
