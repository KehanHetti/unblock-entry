import { daysBetween, longDate } from './dates';
import type { View } from './rules';
import type { State } from './types';

const list = (entries: string[]) => (entries.length ? entries.join('; ') : 'none');

/** Plain text a manager can paste into an email or meeting notes. Every line comes from the register. */
export function weeklySummary(_state: Pick<State, 'commitments'>, view: View, project: string) {
  const { today } = view.settings;
  const own = view.items.filter((i) => i.project === project);
  const open = own.filter((i) => i.status === 'Open');
  const name = (id: string) => `${id} ${own.find((i) => i.id === id)!.title}`;
  const who = (id: string) => `${name(id)} (${own.find((i) => i.id === id)!.owedBy})`;
  const received = own.filter((i) => i.received && daysBetween(i.received, today) >= 0 && daysBetween(i.received, today) < 7);
  const next = open.filter((i) => i.due && i.due >= today && daysBetween(today, i.due) < 7);
  const held = view.milestones.filter((m) => m.project === project && m.open.length);
  return [
    `${project}, week to ${longDate(today)}`,
    '',
    `Overdue: ${open.filter((i) => i.overdue).length} of ${open.length} open items.`,
    ...held.map((m) => `${m.name}: waiting on ${m.open.map(who).join('; ')}.`),
    `Received in the last 7 days: ${list(received.map((i) => name(i.id)))}.`,
    `Due in the next 7 days: ${list(next.map((i) => name(i.id)))}.`,
    `Needs a person to check: ${list([...new Set(view.exceptions.flatMap((e) => (e.itemId && own.some((i) => i.id === e.itemId) ? [e.itemId] : [])))].map(name))}.`,
  ].join('\n');
}

/** A friendly note about open items that fall due within the heads-up window. Fixed wording, not AI. */
export function headsUpNote(view: View, contact: string) {
  const soon = view.items.filter((i) => i.owedBy === contact && i.reminder === 'not-due' && i.dueIn !== null && i.dueIn <= view.settings.headsUpDays);
  if (!soon.length) return null;
  return [
    `Hi ${contact.split(' ')[0]},`,
    '',
    'A quick heads-up about what is coming due:',
    ...soon.map((i) => `- ${i.title} (${i.project}): due ${longDate(i.due!)}.`),
    '',
    'No action needed if it is already on the way.',
    '',
    'Thanks,',
    soon[0].requestedBy.split(' ')[0],
  ].join('\n');
}

/** What to ask back when a reply leaves something open. Fixed wording over register names, not AI. */
export function clarifyNote(contact: string, suggestions: { itemId: string | null; action: string; quote: string; proposedDate: string | null }[], items: { id: string; title: string; project: string }[], sender: string) {
  const asks = suggestions.flatMap((s) => {
    if (!['needs_clarification', 'date_unclear', 'delayed'].includes(s.action) || s.proposedDate) return [];
    const item = items.find((i) => i.id === s.itemId);
    if (!item) return [`- You wrote “${s.quote}”. Which document do you mean?`];
    const name = `${item.title} (${item.project})`;
    return [s.action === 'needs_clarification' ? `- ${name}: has this been sent, and if not, when can we expect it?` : `- ${name}: what date can we expect it?`];
  });
  if (!asks.length) return null;
  return [`Hi ${contact.split(' ')[0]},`, '', 'Thanks for your reply. Could you confirm the following?', ...new Set(asks), '', 'Thanks,', sender.split(' ')[0]].join('\n');
}
