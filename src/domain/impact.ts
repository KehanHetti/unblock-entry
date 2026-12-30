import { buildView, type View } from './rules';
import type { Commitment, Settings, Stage, State } from './types';

export type Change =
  | { type: 'receive'; itemId: string }
  | { type: 'unreceive'; itemId: string }
  /** The manager says the approved email went out. Nothing here sends it. */
  | { type: 'reminded'; itemId: string }
  | ({ type: 'commit' } & Omit<Commitment, 'source'>)
  | { type: 'setDue'; itemId: string; date: string }
  | { type: 'setSent'; itemId: string; sent: number }
  | { type: 'setContact'; name: string; email?: string; escName?: string; escEmail?: string }
  | { type: 'settings'; settings: Settings };

/** Returns a changed copy. The input is never modified, so this serves both preview and save. */
export function applyChanges(state: State, changes: Change[]): State {
  const next = structuredClone(state);
  for (const c of changes) {
    if (c.type === 'settings') next.settings = c.settings;
    else if (c.type === 'setContact') {
      const contact = next.contacts.find((x) => x.name === c.name);
      if (!contact) throw new Error(`Unknown contact ${c.name}`);
      if (c.email) contact.email = c.email;
      if (c.escEmail) { contact.escEmail = c.escEmail; contact.escName = c.escName ?? c.escEmail; }
    } else {
      const item = next.items.find((x) => x.id === c.itemId);
      if (!item) throw new Error(`Unknown item ${c.itemId}`);
      if (c.type === 'receive') { item.status = 'Received'; item.received = next.settings.today; }
      else if (c.type === 'unreceive') { item.status = 'Open'; item.received = null; }
      else if (c.type === 'reminded') { item.sent += 1; item.lastReminder = next.settings.today; }
      else if (c.type === 'setDue') item.due = c.date;
      else if (c.type === 'setSent') { item.sent = c.sent; item.problem = null; }
      else {
        const { type: _, ...commitment } = c;
        next.commitments.push({ ...commitment, source: 'reply' });
      }
    }
  }
  return next;
}

export type ImpactRow = { label: string; before: string; after: string; changed: boolean };
export const STAGE_LABEL: Record<Stage, string> = { friendly: 'Friendly', firm: 'Firm', escalate: 'Escalate' };

export function impact(before: State, after: State, contact: string | null, itemIds: string[]): ImpactRow[] {
  const a = buildView(before), b = buildView(after);
  const rows: ImpactRow[] = [];
  const add = (label: string, f: (v: View) => string) => {
    const x = f(a), y = f(b);
    rows.push({ label, before: x, after: y, changed: x !== y });
  };
  add('Open items', (v) => String(v.counts.open));
  add('Overdue items', (v) => String(v.counts.overdue));
  add('Draft groups', (v) => String(v.counts.drafts));
  add('Waiting items', (v) => String(v.counts.waiting));
  const touched = a.items.filter((i) => itemIds.includes(i.id));
  for (const project of new Set(touched.map((i) => i.project)))
    add(`${project}: overdue`, (v) => String(v.byProject.find((p) => p.name === project)?.overdue ?? 0));
  for (const i of touched) add(`${i.id}: status`, (v) => v.items.find((x) => x.id === i.id)!.status);
  for (const key of new Set(touched.filter((i) => i.blocking).map((i) => `${i.project}\u0000${i.blocking}`))) {
    const [project, name] = key.split('\u0000');
    add(`${project}: ${name}`, (v) => `${v.milestones.find((m) => m.project === project && m.name === name)?.open.length ?? 0} open`);
  }
  if (contact) {
    const g = (v: View) => v.groups.find((x) => x.contact === contact);
    add(`${contact}: outstanding`, (v) => String(v.items.filter((i) => i.owedBy === contact && i.status === 'Open').length));
    add(`${contact}: in next reminder`, (v) => String(g(v)?.itemIds.length ?? 0));
    add(`${contact}: stage`, (v) => (g(v) ? STAGE_LABEL[g(v)!.stage] : 'No reminder'));
    add(`${contact}: copied`, (v) => g(v)?.cc ?? 'Nobody');
    add(`${contact}: promises recorded`, (v) => {
      const ids = new Set(v.items.filter((i) => i.owedBy === contact).map((i) => i.id));
      return String((v === a ? before : after).commitments.filter((c) => ids.has(c.itemId)).length);
    });
  }
  return rows;
}
