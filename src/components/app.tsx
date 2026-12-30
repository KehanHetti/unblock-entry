'use client';
import { useCallback, useEffect, useState } from 'react';
import { rescueFocus } from './ui';
import { longDate } from '@/domain/dates';
import type { ImpactRow } from '@/domain/impact';
import type { Action, ActResult } from '@/server/store';
import { AppContext, type Ctx, type Data, type ViewName } from './context';
import { ItemDialog, ReceiveDialog } from './item-dialogs';
import { Button, cn, Dialog } from './ui';
import { Exceptions } from './views/exceptions';
import { Followups } from './views/followups';
import { Overview } from './views/overview';
import { Projects } from './views/projects';
import { Reliability } from './views/reliability';
import { Replies } from './views/replies';
import { SettingsView } from './views/settings';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({ error: 'The server did not answer.' }));
  if (!res.ok) throw Object.assign(new Error(body.error ?? `Request failed (${res.status}).`), { status: res.status });
  return body;
}
const post = <T,>(url: string, body: unknown) => api<T>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// Five places to work; checks and settings sit apart as utilities.
const NAV: { id: ViewName; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'projects', label: 'Projects' }, { id: 'followups', label: 'Follow-ups' }, { id: 'replies', label: 'Replies' },
  { id: 'exceptions', label: 'Exceptions' },
];
const UTILITIES: { id: ViewName; label: string }[] = [{ id: 'reliability', label: 'AI checks' }, { id: 'settings', label: 'Settings' }];
const ALL = [...NAV, ...UTILITIES];
const TITLE: Record<ViewName, string> = { overview: 'Overview', projects: 'Projects', followups: 'Follow-ups', replies: 'Replies', exceptions: 'Exceptions', reliability: 'AI checks', settings: 'Settings' };

/** Navy block with a gold course, a plain nod to a building going up. */
const Brand = () => (
  <p className="flex items-center gap-2.5 text-xl font-bold text-accent">
    <span aria-hidden className="flex size-7 flex-col justify-end gap-0.5 rounded-md bg-accent p-1.5"><span className="h-1.5 w-2 bg-surface" /><span className="h-1.5 bg-gold" /></span>
    Unblock
  </p>
);

/** Before and after of what a manager acts on, in their words. Every value comes from the saved change. */
function ChangeStrip({ change, contacts, onClose, onUndo }: { change: NonNullable<Ctx['lastChange']>; contacts: Data['contacts']; onClose: () => void; onUndo: (id: string) => void }) {
  const milestone = change.rows.find((r) => r.changed && / open$/.test(r.after));
  const first = ['Overdue items', ': outstanding', ': stage', ': copied', ': approval'];
  const order = (label: string) => {
    const at = first.findIndex((end) => label.endsWith(end));
    return at >= 0 ? at : label === milestone?.label ? 4.5 : 9;
  };
  const changed = change.rows.filter((r) => r.changed).sort((a, b) => order(a.label) - order(b.label));
  const person = (address: string) => contacts.find((c) => c.escEmail === address)?.escName ?? address;
  const shown = (r: ImpactRow) => {
    const who = r.label.split(': ')[0].split(' ')[0];
    if (r.label === 'Overdue items') return { label: 'Overdue', before: r.before, after: r.after };
    if (r.label.endsWith(': outstanding')) return { label: `${who}’s items`, before: r.before, after: r.after };
    if (r.label.endsWith(': stage')) return { label: 'Reminder stage', before: r.before, after: r.after };
    if (r.label.endsWith(': copied')) return { label: 'Supervisor copied', before: person(r.before), after: r.after === 'Nobody' ? 'Removed' : person(r.after) };
    if (r.label.endsWith(': approval')) return { label: 'Approval', before: r.before, after: 'Review required' };
    if (r.label === milestone?.label) return { label: `${r.label.split(': ')[1]} blockers`, before: r.before.replace(' open', ''), after: r.after.replace(' open', '') };
    return { label: r.label, before: r.before, after: r.after };
  };
  const copied = changed.find((r) => r.label.endsWith(': copied'));
  return (
    <aside aria-label="What changed" className="mb-6 animate-rise overflow-hidden rounded-xl border border-accent bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-accent px-6 py-3 text-white max-sm:px-4">
        <h2 className="!text-white">{change.title}{copied?.after === 'Nobody' && <span className="ml-3 text-base font-medium">Escalation no longer required</span>}</h2>
        <span className="flex gap-1">{change.undo && <Button variant="quiet" size="sm" className="!border-white/50 !bg-transparent !text-white hover:!bg-white/15" onClick={() => onUndo(change.undo!)}>Undo receipt</Button>}<Button variant="quiet" size="sm" className="!border-white/50 !bg-transparent !text-white hover:!bg-white/15" onClick={onClose}>Dismiss</Button></span>
      </div>
      <ul className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">{changed.slice(0, 6).map((r) => {
        const v = shown(r);
        return (
          <li key={r.label} className="bg-surface px-6 py-4 wrap-anywhere max-sm:px-4">
            <span className="block text-sm font-semibold text-muted">{v.label}</span>{' '}
            <span className="flex flex-wrap items-baseline gap-x-2 font-display">
              <span className={cn('text-muted', /^\d+$/.test(v.after) ? 'text-2xl' : 'text-base')}>{v.before}</span> <span aria-label="now" className="text-muted">→</span>{' '}
              <strong className={cn('animate-flash text-accent tabular-nums', /^\d+$/.test(v.after) ? 'text-4xl' : 'text-xl')}>{v.after}</strong>
            </span>
          </li>
        );
      })}</ul>
      {changed.length > 6 && <details className="px-4 py-2"><summary className="cursor-pointer text-sm text-muted">{changed.length - 6} more changes</summary><ul className="mt-1.5">{changed.slice(6).map((r) => <li key={r.label} className="text-sm">{r.label}: {r.before} → <strong>{r.after}</strong></li>)}</ul></details>}
    </aside>
  );
}

function ImportScreen({ onImported }: { onImported: (workspace: string) => void }) {
  const [over, setOver] = useState(false);
  const [status, setStatus] = useState<'idle' | 'reading'>('idle');
  const [error, setError] = useState<string | null>(null);
  const load = async (file?: File) => {
    if (!file) return;
    setError(null); setStatus('reading');
    const form = new FormData();
    form.set('file', file);
    try { onImported((await api<{ workspace: string }>('/api/import', { method: 'POST', body: form })).workspace); }
    catch (e) { setError((e as Error).message); setStatus('idle'); }
  };
  return (
    <main className="grid min-h-screen bg-surface md:grid-cols-[1.1fr_1fr]">
      <div role="img" aria-label="A building going up beside a tower crane" className="bg-nav bg-cover bg-bottom max-md:h-44" style={{ backgroundImage: 'url(/site.svg)' }} />
      <div className="flex w-full max-w-xl flex-col justify-center gap-8 px-12 py-10 max-sm:px-4">
        <div>
          <div className="mb-8"><Brand /></div>
          <h1 className="!text-[2.5rem] max-sm:!text-[2rem]">Stay ahead of overdue work.</h1>
          <p className="mt-4 max-w-md text-muted">Import your register, then approve each reminder. Nothing is sent.</p>
        </div>
        <div>
          <label
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); load(e.dataTransfer.files[0]); }}
            className={cn('flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-bright', over ? 'border-accent bg-accent-soft' : 'border-field')}
          >
            <span className="rounded-lg bg-accent px-8 py-3 text-base font-semibold text-white">{status === 'reading' ? 'Reading the workbook…' : 'Upload workbook'}</span>
            <span className="text-sm text-muted">or drop the .xlsx file here</span>
            <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { load(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <p className="mt-3 text-sm text-muted">The file needs Register, Contacts and Settings sheets.</p>
          {error && <p role="alert" className="mt-3 rounded-lg bg-urgent-soft px-3 py-2 text-urgent">{error} Check the file, then upload it again.</p>}
        </div>
      </div>
    </main>
  );
}

export function App() {
  const [workspace, setWorkspace] = useState<string | null | undefined>(undefined);
  const [data, setData] = useState<Data | null>(null);
  const [view, setView] = useState<ViewName>('overview');
  const [contact, setContact] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean; quiet?: boolean } | null>(null);
  const [item, setItem] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [receiving, setReceiving] = useState<string | null>(null);
  const [lastChange, setLastChange] = useState<Ctx['lastChange']>(null);

  const select = useCallback((id: string | null) => {
    setWorkspace(id); setData(null); setLastChange(null); setContact(null); setView('overview');
    window.history.replaceState(null, '', id ? `?w=${id}` : '/');
    if (!id) setView('overview');
    if (id) localStorage.setItem('unblock.workspace', id); else localStorage.removeItem('unblock.workspace');
  }, []);
  useEffect(() => {
    const read = () => {
      const q = new URLSearchParams(window.location.search);
      const next = q.get('view') as ViewName | null;
      setView(ALL.some((n) => n.id === next) ? next! : 'overview');
      setContact(q.get('who'));
      setLastChange(null); setItem(null); setReceiving(null);
      setWorkspace(q.get('w') ?? localStorage.getItem('unblock.workspace'));
    };
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);

  const refresh = useCallback(async (id: string) => setData(await api<Data>(`/api/state?w=${id}`)), []);
  useEffect(() => {
    if (!workspace) return;
    api<Data>(`/api/state?w=${workspace}`).then(setData, (e: Error & { status?: number }) => {
      // Only a workspace that is really gone is forgotten. A database hiccup keeps it for a retry.
      if (e.status === 404) select(null);
      setMessage({ text: e.message, error: true });
    });
  }, [workspace, select]);
  useEffect(() => {
    if (!message || message.error) return;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);

  const run = useCallback(async (action: Action, label?: string) => {
    if (!workspace) return null;
    setBusy(label ?? action.type); setMessage(null);
    try {
      const result = await post<ActResult>('/api/action', { workspace, actionId: crypto.randomUUID(), action });
      await refresh(workspace);
      const done = action.type === 'approve' ? 'Approved, not sent.' : action.type === 'generate' ? `${action.contacts.length === 1 ? 'Draft' : `${action.contacts.length} drafts`} written.` : action.type === 'interpret' ? 'Reply read. Check the suggestions.'
        : action.type === 'skip' ? `Skipped ${action.contact}.` : action.type === 'reopen' ? `${action.contact} is back for review.` : action.type === 'unreceive' ? `${action.itemId} is open again.`
        : action.type === 'receive' ? `${action.itemId} marked received.` : action.type === 'saveDraft' ? 'Edits saved. Approve it when ready.' : action.type === 'markSent' ? `Recorded as sent. ${action.contact} is not asked again until the waiting period ends.` : action.type === 'reset' ? 'Demo data reset.' : 'Saved.';
      // A draft, an approval, a receipt or a read reply already changes the screen, so those are only announced.
      const quiet = action.type === 'approve' || action.type === 'receive' || action.type === 'interpret' || (action.type === 'generate' && action.contacts.length === 1);
      setMessage(result.errors?.length ? { text: result.errors.join(' '), error: true } : { text: done, error: false, quiet });
      return result;
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
      await refresh(workspace).catch(() => {});
      return null;
    } finally { setBusy(null); rescueFocus(); }
  }, [workspace, refresh]);

  useEffect(() => { document.title = data ? `${ALL.find((n) => n.id === view)!.label} | Unblock` : 'Unblock'; }, [view, data]);

  if (workspace === undefined) return <header className="border-b border-line bg-surface px-8 py-4 text-xl font-bold text-accent">Unblock</header>;
  if (!workspace) return <><ImportScreen onImported={select} />{message && <p role="alert" className="fixed inset-x-0 bottom-4 mx-auto w-fit rounded-md bg-urgent-soft px-4 py-2 text-urgent">{message.text}</p>}</>;
  if (!data) return (
    <main className="grid min-h-screen place-content-center gap-3 text-center text-muted">
      {message?.error ? <><p role="alert" className="text-urgent">{message.text}</p><Button onClick={() => window.location.reload()}>Try again</Button></> : <p aria-busy="true">Loading the register…</p>}
    </main>
  );

  const byId = new Map(data.view.items.map((i) => [i.id, i]));
  const ctx: Ctx = {
    data, item: (id) => byId.get(id)!, busy, run, contact, lastChange,
    preview: async (input) => (await post<{ rows: ImpactRow[] }>('/api/preview', { workspace, input })).rows,
    go: (next, who) => {
      const person = next === 'followups' || next === 'replies' ? (who ?? contact) : null;
      const q = new URLSearchParams({ w: workspace, view: next, ...(person ? { who: person } : {}) });
      if (next !== view) { window.history.pushState(null, '', `?${q}`); setLastChange(null); setMessage(null); setView(next); window.scrollTo(0, 0); rescueFocus(true); }
      else window.history.replaceState(null, '', `?${q}`);
      if (who) setContact(who);
    },
    undo: (itemId) => { run({ type: 'unreceive', itemId }, 'receive').then((r) => r && setLastChange(r.impact ? { title: `${itemId} is open again`, rows: r.impact } : null)); },
    openItem: setItem, receive: (id) => { setItem(null); setReceiving(id); },
    dismissChange: () => setLastChange(null),
  };
  const toReview = data.view.groups.filter((g) => !data.drafts.some((d) => d.contact === g.contact && !d.stale && (d.status === 'approved' || d.status === 'skipped'))).length;
  const badge: Partial<Record<ViewName, number>> = { followups: toReview, exceptions: data.view.exceptions.length };
  const Current = { overview: Overview, projects: Projects, followups: Followups, replies: Replies, exceptions: Exceptions, reliability: Reliability, settings: SettingsView }[view];

  const link = ({ id, label }: { id: ViewName; label: string }, quiet?: boolean) => (
    <button key={id} type="button" onClick={() => { setMenu(false); ctx.go(id); }} aria-current={view === id ? 'page' : undefined}
      className={cn('relative flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors duration-150 hover:bg-accent-soft max-sm:justify-between max-sm:text-base', view === id ? 'bg-accent-soft text-accent' : 'text-ink', quiet && 'font-medium')}>
      {label}
      {!!badge[id] && <span className="rounded-md bg-plain px-1.5 text-xs text-muted tabular-nums">{badge[id]}</span>}
      {view === id && <span aria-hidden className="absolute inset-x-3 -bottom-2.5 h-0.5 bg-gold max-lg:hidden" />}
    </button>
  );
  const utility = 'h-11 shrink-0 rounded-lg px-3 text-[0.9375rem] text-ink transition-colors duration-150 hover:bg-accent-soft max-sm:px-2 max-sm:text-sm';

  return (
    <AppContext.Provider value={ctx}>
      <div className="min-h-screen">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-8 px-10 py-2 max-lg:px-6 max-sm:gap-x-2 max-sm:px-3">
            <Brand />
            <div id="places" className={cn('flex min-w-0 flex-1 flex-wrap gap-x-4 max-lg:order-3 max-lg:basis-full max-lg:py-1 max-sm:flex-col max-sm:gap-1', !menu && 'max-sm:hidden')}>
              <nav aria-label="Main" className="flex flex-wrap gap-1 max-sm:flex-col">{NAV.map((n) => link(n))}</nav>
              <nav aria-label="Utilities" className="ml-auto flex gap-1 max-sm:ml-0 max-sm:flex-col max-sm:border-t max-sm:border-line max-sm:pt-1">{UTILITIES.map((n) => link(n, true))}</nav>
            </div>
            <div className="ml-auto flex items-center gap-1">
              <button type="button" aria-expanded={menu} aria-controls="places" onClick={() => setMenu(!menu)} className={cn(utility, 'font-semibold sm:hidden')}>Menu</button>
              <button type="button" onClick={() => setHelp(true)} className={utility}>Help</button>
              <button type="button" onClick={() => window.confirm('Leave this workbook? It stays saved, but you will need its link to return.') && select(null)} className={utility}>New import</button>
            </div>
          </div>
        </header>
        <main tabIndex={-1} className="mx-auto max-w-[1360px] px-10 pt-5 pb-24 max-lg:px-6 max-sm:px-3 max-sm:pt-3">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 max-sm:mb-3">
            <h1>{TITLE[view]}</h1>
            <p className="flex flex-wrap items-center gap-x-4 text-sm text-muted">
              <span>As of <strong className="font-semibold text-ink">{longDate(data.view.settings.today)}</strong></span>
              {data.ai.demo ? <strong className="text-warn">Demo: stand-in AI, nothing is kept</strong>
                : <button type="button" title={data.ai.available ? `${data.ai.provider}, ${data.ai.model}` : 'No API key'} onClick={() => ctx.go('settings')} className={cn('min-h-8 rounded-md px-2.5 font-semibold transition-colors duration-150', data.ai.available ? 'bg-success-soft text-success' : 'bg-urgent-soft text-urgent')}>{data.ai.available ? 'AI ready' : 'AI unavailable'}</button>}
            </p>
          </div>
          {lastChange && <ChangeStrip change={lastChange} contacts={data.contacts} onClose={ctx.dismissChange} onUndo={ctx.undo} />}
          <Current />
        </main>
      </div>
      {help && (
        <Dialog title="How it works" onClose={() => setHelp(false)}>
          <dl className="space-y-2">
            {([['Overdue', 'Open and due before the workbook’s “today”.'],
              ['Friendly, firm, escalate', `No reminder yet is friendly. After ${data.view.settings.gapDays} days with one sent it is firm. After ${data.view.settings.escalateAfter} sent it escalates and copies the supervisor.`],
              ['Waiting', 'Reminded too recently to ask again.'], ['Held', 'Something is missing or contradictory, so a person has to check it.'],
              ['AI and rules', 'Rules decide who, when and the stage. AI only words the emails and reads pasted replies.'],
              ['Nothing is sent', 'Approve, then copy the email or open it in your own mail app.'],
              ['Keys on Follow-ups', 'J and K move through people. Ctrl with Enter approves.']] as const).map(([k, v]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-muted">{v}</dd></div>)}
          </dl>
        </Dialog>
      )}
      {item && <ItemDialog id={item} onClose={() => setItem(null)} />}
      {receiving && <ReceiveDialog id={receiving} onClose={() => setReceiving(null)} onDone={setLastChange} />}
      <div role="status" aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 max-w-[min(28rem,calc(100vw-2rem))] *:pointer-events-auto">
        {busy && <p className="rounded-md bg-ink px-4 py-2 text-white shadow-lg">{busy === 'generate' ? 'Writing drafts…' : busy === 'interpret' ? 'Reading the reply…' : 'Saving…'}</p>}
        {!busy && message?.quiet && <p className="sr-only">{message.text}</p>}
        {!busy && message && !message.quiet && (
          <div role={message.error ? 'alert' : undefined} className={cn('flex animate-rise items-start gap-3 rounded-md border px-4 py-2 shadow-lg', message.error ? 'border-urgent bg-urgent-soft text-urgent' : 'border-accent bg-accent-soft')}>
            <p>{message.text}</p><button type="button" className="font-semibold" onClick={() => setMessage(null)}>Close</button>
          </div>
        )}
      </div>
    </AppContext.Provider>
  );
}
