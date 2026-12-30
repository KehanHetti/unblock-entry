import { daysBetween, longDate } from './dates';
import type { Contact, Item, Settings, Stage, State } from './types';

export type ReminderState = 'eligible' | 'waiting' | 'held' | 'not-due' | 'closed';
export type ItemView = Item & { overdue: boolean; daysOverdue: number; reminder: ReminderState; stage: Stage | null; holdReason: string | null; dueIn: number | null };
export type Group = {
  contact: string; org: string; type: string; email: string; stage: Stage; itemIds: string[];
  cc: string | null; ccName: string | null; escalationPending: boolean; suggestedSender: string; requesters: string[];
};
export type ExceptionKind = 'no-email' | 'no-due-date' | 'date-order' | 'no-last-reminder' | 'bad-value' | 'no-escalation' | 'no-contact' | 'bad-status';
export type Exception = { kind: ExceptionKind; itemId: string | null; contact: string; message: string };
export type Milestone = { project: string; name: string; open: string[]; received: string[] };

const RANK: Record<Stage, number> = { friendly: 0, firm: 1, escalate: 2 };

const EMAIL = /^[^\s@<>,;.]+(\.[^\s@<>,;.]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;
export const validEmail = (s: string | null | undefined) => (s && EMAIL.test(s) ? s : null);

/** Reminder history that contradicts itself. Nothing is chased from it until a person checks. */
export function historyProblem(item: Item, today: string) {
  if (item.problem) return item.problem;
  if (item.lastReminder && item.sent === 0) return 'A last reminder date is recorded but the count of reminders sent is 0.';
  if (item.lastReminder && item.lastReminder > today) return `The last reminder is dated ${longDate(item.lastReminder)}, after today.`;
  return null;
}
/** A malformed address on the Contacts sheet is not silently replaced by another one. */
export const emailFor = (item: Item, contact: Contact | undefined) => validEmail(contact?.email ?? item.email);

function assess(item: Item, settings: Settings, contact: Contact | undefined): ItemView {
  const open = item.status === 'Open';
  const overdue = open && item.due !== null && item.due < settings.today;
  const base = { ...item, overdue, daysOverdue: overdue ? daysBetween(item.due!, settings.today) : 0, stage: null as Stage | null, holdReason: null as string | null,
    dueIn: open && item.due ? daysBetween(settings.today, item.due) : null };
  if (!open) return { ...base, reminder: 'closed' };
  if (item.due === null) return { ...base, reminder: 'held', holdReason: 'No due date' };
  if (!overdue) return { ...base, reminder: 'not-due' };
  if (historyProblem(item, settings.today)) return { ...base, reminder: 'held', holdReason: 'Needs verification: the reminder history does not add up' };
  const stage: Stage = item.sent >= settings.escalateAfter && item.sent > 0 ? 'escalate' : item.sent > 0 ? 'firm' : 'friendly';
  const held = (holdReason: string) => ({ ...base, stage, reminder: 'held' as const, holdReason });
  if (item.requested && item.due < item.requested) return held('Due date is before the request date');
  if (item.sent > 0 && !item.lastReminder) return held('Reminders were sent but the last reminder date is missing');
  if (item.sent > 0 && item.lastReminder && daysBetween(item.lastReminder, settings.today) < settings.gapDays) return { ...base, stage, reminder: 'waiting' };
  if (!emailFor(item, contact)) return held('No email address');
  return { ...base, stage, reminder: 'eligible' };
}

export function buildView(state: State) {
  const { settings } = state;
  const contacts = new Map(state.contacts.map((c) => [c.name, c]));
  const items = state.items.map((i) => assess(i, settings, contacts.get(i.owedBy)));

  const byPerson = new Map<string, ItemView[]>();
  for (const i of items) if (i.reminder === 'eligible') byPerson.set(i.owedBy, [...(byPerson.get(i.owedBy) ?? []), i]);
  const groups: Group[] = [...byPerson].map(([name, list]) => {
    list.sort((a, b) => RANK[b.stage!] - RANK[a.stage!] || a.due!.localeCompare(b.due!) || a.id.localeCompare(b.id));
    const c = contacts.get(name);
    const stage = list[0].stage!;
    const escalate = stage === 'escalate';
    return {
      contact: name, org: c?.org ?? list[0].org, type: c?.type ?? list[0].partyType, email: emailFor(list[0], c)!, stage,
      itemIds: list.map((i) => i.id), cc: escalate ? validEmail(c?.escEmail) : null, ccName: escalate && validEmail(c?.escEmail) ? c!.escName : null,
      escalationPending: escalate && !validEmail(c?.escEmail), suggestedSender: list[0].requestedBy, requesters: [...new Set(list.map((i) => i.requestedBy))],
    };
  }).sort((a, b) => RANK[b.stage] - RANK[a.stage] || a.contact.localeCompare(b.contact));

  const exceptions: Exception[] = [];
  const flag = (kind: ExceptionKind, i: ItemView, message: string) => exceptions.push({ kind, itemId: i.id, contact: i.owedBy, message });
  for (const i of items) {
    if (!['Open', 'Received', 'Cancelled'].includes(i.status)) flag('bad-status', i, `Status "${i.status}" is not recognised`);
    if (i.status !== 'Open') continue;
    if (!contacts.has(i.owedBy)) flag('no-contact', i, `${i.owedBy} is not on the Contacts sheet`);
    if (i.due === null) flag('no-due-date', i, 'No due date. Add one before this can be chased.');
    else if (i.requested && i.due < i.requested) flag('date-order', i, `Due ${longDate(i.due)} is before the request date of ${longDate(i.requested)}. Confirm the date.`);
    if (i.overdue && i.sent > 0 && !i.lastReminder) flag('no-last-reminder', i, 'Reminders were sent but there is no last reminder date. Correct the workbook and import again.');
    const history = historyProblem(i, settings.today);
    // Only a count problem can be fixed on screen. A bad date has to be corrected in the workbook.
    if (history && i.lastReminder && i.lastReminder > settings.today) flag('no-last-reminder', i, `${history} Correct the workbook and import again.`);
    else if (history) flag('bad-value', i, `${history} Enter the number of reminders actually sent.`);
    const address = contacts.get(i.owedBy)?.email ?? i.email;
    if (!emailFor(i, contacts.get(i.owedBy))) flag('no-email', i, address ? `"${address}" is not a usable address for ${i.owedBy}. Add a verified one.` : `No email address for ${i.owedBy}. Phone them or add a verified address.`);
  }
  for (const g of groups) if (g.escalationPending)
    exceptions.push({ kind: 'no-escalation', itemId: null, contact: g.contact, message: `${g.contact} is due for escalation but has no usable escalation contact${contacts.get(g.contact)?.escEmail ? ` ("${contacts.get(g.contact)!.escEmail}" is not an address)` : ''}.` });

  const projects = [...new Set(items.map((i) => i.project))];
  const byProject = projects.map((name) => {
    const own = items.filter((i) => i.project === name);
    return { name, overdue: own.filter((i) => i.overdue).length, open: own.filter((i) => i.status === 'Open').length };
  }).sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name));
  const byPersonCounts = [...new Set(items.filter((i) => i.overdue).map((i) => i.owedBy))].map((name) => {
    const own = items.filter((i) => i.overdue && i.owedBy === name);
    return { name, overdue: own.length, waiting: own.filter((i) => i.reminder === 'waiting').length, held: own.filter((i) => i.reminder === 'held').length };
  }).sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name));

  const milestones = new Map<string, Milestone>();
  for (const i of items) {
    if (!i.blocking || i.status === 'Cancelled') continue;
    const key = `${i.project}\u0000${i.blocking}`;
    const m = milestones.get(key) ?? { project: i.project, name: i.blocking, open: [], received: [] };
    (i.status === 'Open' ? m.open : m.received).push(i.id);
    milestones.set(key, m);
  }

  const n = (f: (i: ItemView) => boolean) => items.filter(f).length;
  return {
    settings, items, groups, exceptions, byProject, byPerson: byPersonCounts,
    milestones: [...milestones.values()].filter((m) => m.open.length || m.received.length)
      .sort((a, b) => b.open.length - a.open.length || a.project.localeCompare(b.project)),
    counts: {
      total: items.length, projects: projects.length, contacts: contacts.size,
      open: n((i) => i.status === 'Open'), received: n((i) => i.status === 'Received'), cancelled: n((i) => i.status === 'Cancelled'),
      overdue: n((i) => i.overdue), waiting: n((i) => i.reminder === 'waiting'), noDueDate: n((i) => i.status === 'Open' && !i.due),
      eligible: n((i) => i.reminder === 'eligible'), drafts: groups.length, escalations: groups.filter((g) => g.stage === 'escalate').length,
      headsUp: n((i) => i.reminder === 'not-due' && i.dueIn !== null && i.dueIn <= settings.headsUpDays),
    },
  };
}
export type View = ReturnType<typeof buildView>;
