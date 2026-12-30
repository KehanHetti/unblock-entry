'use client';
import { useState } from 'react';
import type { ImpactRow } from '@/domain/impact';
import { useApp } from '../context';
import { Button, Dialog, ImpactTable, Panel } from '../ui';

const FIELDS = [['today', 'Today (reference date)', 'date'], ['gapDays', 'Days between reminders', 'number'], ['escalateAfter', 'Reminders before escalation', 'number'], ['headsUpDays', 'Heads-up window (days)', 'number']] as const;

export function SettingsView() {
  const { data, run, preview } = useApp();
  const [form, setForm] = useState({ ...data.view.settings });
  const [rows, setRows] = useState<ImpactRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const input = { type: 'settings' as const, ...form };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title="Reminder rules">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); preview(input).then((r) => { setRows(r); setError(null); }, (x: Error) => setError(x.message)); }}>
          {FIELDS.map(([key, label, type]) => (
            <label key={key} className="flex flex-wrap items-center justify-between gap-3">{label}
              <input type={type} min={key === 'escalateAfter' ? 1 : 0} required className="w-48" value={form[key]}
                onChange={(e) => { setForm({ ...form, [key]: type === 'number' ? Number(e.target.value) : e.target.value }); setRows(null); }} />
            </label>
          ))}
          <Button type="submit" variant={rows ? 'secondary' : 'primary'} disabled={FIELDS.every(([key]) => form[key] === data.view.settings[key])}>Preview change</Button>
        </form>
        {error && <p role="alert" className="mt-3 text-urgent">{error}</p>}
        {rows && <div className="mt-4 animate-rise"><ImpactTable rows={rows} />
          <Button variant="primary" className="mt-3" onClick={() => run(input).then((r) => r && setRows(null))}>Save settings</Button></div>}
      </Panel>
      <div className="space-y-6">
      <Panel title="AI provider">
        <p>{data.ai.demo ? 'Demo: a small classifier and fixed wording, not a language model.' : data.ai.available ? `${data.ai.provider}, ${data.ai.model}` : 'No key. Rules, approvals and receipts work; AI writing and reply reading do not.'}</p>
      </Panel>
      <Panel title="Export" action={<a className="inline-flex min-h-10 items-center rounded-lg border border-field bg-surface px-4 py-2 text-[0.9375rem] font-semibold hover:bg-accent-soft active:scale-[0.97] pointer-coarse:min-h-11" href={`/api/export?w=${data.workspace}`} download>Download Excel</a>}>
        <p className="text-muted">The same three sheets, with your changes. To load another workbook, use New import.</p>
      </Panel>
      <Panel title="Activity">
        <ul className="max-h-72 space-y-2 overflow-y-auto">{data.activity.map((a) => <li key={a.id}><span className="text-muted">{new Date(a.at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}</span> <span className="inline-block first-letter:uppercase">{a.event}</span>{a.entity ? `, ${a.entity}` : ''}{a.reason ? `, ${a.reason}` : ''}</li>)}</ul>
      </Panel>
      <Panel title="Reset workspace" action={<Button variant="danger" onClick={() => setResetting(true)}>Reset demo data</Button>}>
        <p className="text-muted">Returns the workbook to how it was imported.</p>
      </Panel>
      </div>
      {resetting && (
        <Dialog title="Reset this workspace?" onClose={() => setResetting(false)}>
          <p>Receipts, drafts, approvals, replies, corrections and settings changes in this import will be discarded.</p>
          <div className="mt-3 flex gap-2">
            <Button variant="danger" onClick={() => { setResetting(false); run({ type: 'reset' }).then((r) => { if (r) (window.location.search = `w=${data.workspace}`); }); }}>Reset</Button>
            <Button onClick={() => setResetting(false)}>Cancel</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
