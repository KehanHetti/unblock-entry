'use client';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { shortDate } from '@/domain/dates';
import type { ItemView } from '@/domain/rules';
import { useApp } from '../context';
import { weeklySummary } from '@/domain/reports';
import { reason } from '../item-dialogs';
import { Button, cn, CopyDialog, Figure, Panel, StageTag, Tag } from '../ui';

export function Projects() {
  const { data, openItem, receive, go } = useApp();
  const { byProject, milestones, items, settings } = data.view;
  const [project, setProject] = useState(byProject[0]?.name);
  const [summary, setSummary] = useState(false);
  const byId = new Map(items.map((i) => [i.id, i]));
  const own = items.filter((i) => i.project === project);
  const other = own.filter((i) => i.status === 'Open' && !i.blocking);
  const mine = milestones.filter((m) => m.project === project);
  // The one thing to do here: chase whoever owes the most urgent document on this project.
  const next = own.filter((i) => i.status === 'Open' && i.reminder === 'eligible').sort((a, b) => b.daysOverdue - a.daysOverdue)[0];
  const late = (i: ItemView) => (i.overdue ? `${i.daysOverdue} days overdue` : i.due ? `due ${shortDate(i.due)}` : 'no due date');
  const row = (i: ItemView) => (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3', i.status !== 'Open' && 'text-muted')}>
      <button type="button" className="min-w-0 basis-56 grow rounded-md text-left wrap-anywhere hover:bg-accent-soft" title={`${i.id}. ${reason(i, settings.today)}`} onClick={() => openItem(i.id)}>
        <span className="block font-semibold underline decoration-field underline-offset-4">{i.title}</span>
        <span className="block text-sm text-muted">{i.owedBy}, <span className={cn(i.status === 'Open' && i.overdue && 'font-semibold text-urgent')}>{late(i)}</span></span>
      </button>
      <span className="flex items-center gap-2">
        {i.status !== 'Open' ? <Tag><Check size={12} className="mr-1 inline" aria-hidden />{i.status}</Tag> : i.reminder === 'waiting' ? <Tag>Waiting</Tag> : i.reminder === 'held' ? <Tag kind="firm">Held</Tag> : i.stage ? <StageTag stage={i.stage} /> : <Tag>Not due</Tag>}
        {i.status === 'Open' && <Button size="sm" variant="quiet" onClick={() => receive(i.id)} aria-label={`Mark received: ${i.id}`}>Mark received</Button>}
      </span>
    </div>
  );
  return (
    <div className="space-y-4">
      {summary && <CopyDialog title={`Weekly summary, ${project}`} text={weeklySummary(data, data.view, project)} note="Built from the register by rules, not written by AI." onClose={() => setSummary(false)} />}
      <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-[240px_minmax(0,1fr)]">
        <label className="block text-sm font-semibold text-muted sm:hidden">Project<select aria-label="Project" className="mt-1 block w-full font-normal text-ink" value={project} onChange={(e) => setProject(e.target.value)}>{byProject.map((p) => <option key={p.name} value={p.name}>{p.name}, {p.overdue} overdue</option>)}</select></label>
        <ul aria-label="Projects" className="space-y-1 max-sm:hidden max-lg:flex max-lg:flex-wrap max-lg:gap-1 max-lg:space-y-0">{byProject.map((p) => (
          <li key={p.name}><button type="button" aria-pressed={p.name === project} onClick={() => setProject(p.name)}
            className={cn('flex w-full items-baseline justify-between gap-2 rounded-lg px-3 py-3 text-left transition-colors duration-150', p.name === project ? 'bg-accent-soft text-accent' : 'hover:bg-accent-soft')}>
            <span className="font-semibold whitespace-nowrap">{p.name}</span><span className="text-sm whitespace-nowrap"><Figure value={p.overdue} /> overdue</span>
          </button></li>
        ))}</ul>
        <div className="space-y-4">
          <Panel className="!pb-2" title={project} action={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="quiet" onClick={() => setSummary(true)}>Weekly summary</Button>
              {next && <Button variant="primary" className="max-sm:w-full max-sm:whitespace-normal" onClick={() => go('followups', next.owedBy)}>Follow up with {next.owedBy.split(' ')[0]}, {next.daysOverdue} days overdue</Button>}
            </div>}>
            <div className="divide-y divide-line">
              {mine.map((m) => (
                <div key={m.name} className="py-4 first:pt-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3>{m.name}</h3>
                    <p className={cn('text-sm', m.open.length ? 'text-muted' : 'text-success')}>{!m.open.length ? 'Ready for review' : m.open.length + m.received.length > 1 && <><Figure value={m.open.length} /> of {m.open.length + m.received.length} open</>}</p>
                  </div>
                  <ul className="mt-1">{m.open.map((id) => <li key={id}>{row(byId.get(id)!)}</li>)}</ul>
                  {m.received.length > 0 && <details className="pt-1"><summary className="cursor-pointer text-sm text-muted">Received ({m.received.length})</summary><ul>{m.received.map((id) => <li key={id}>{row(byId.get(id)!)}</li>)}</ul></details>}
                </div>
              ))}
              {other.length > 0 && <div className="py-4"><h3>Not blocking a milestone</h3><ul className="mt-1">{other.map((i) => <li key={i.id}>{row(i)}</li>)}</ul></div>}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
