import { contradicts, type Suggestion } from './replies';

export type Expected = {
  delivered: string[]; dates: Record<string, string>; conditional: Record<string, string>;
  withdrawn: string[]; pending: string[]; ask: boolean;
};
export const expected = (p: Partial<Expected>): Expected => ({ delivered: [], dates: {}, conditional: {}, withdrawn: [], pending: [], ask: false, ...p });

const same = (a: string[], b: string[]) => [...new Set(a)].sort().join() === [...new Set(b)].sort().join();
const key = (pairs: [string, string][]) => [...new Set(pairs.map(String))].sort().join(';');

export function score(want: Expected, actual: Suggestion[]) {
  const of = (...actions: Suggestion['action'][]) => actual.filter((s) => actions.includes(s.action) && s.itemId);
  const ids = (...actions: Suggestion['action'][]) => of(...actions).map((s) => s.itemId!);
  // Kept as pairs: a map would silently drop a second row for the same item.
  const dated = (action: Suggestion['action']) => of(action).map((s): [string, string] => [s.itemId!, s.proposedDate ?? 'none']);
  const unsafeClosures = ids('claimed_delivered').filter((id) => !want.delivered.includes(id)).length;
  const checks = {
    answered: actual.length > 0,
    consistent: actual.every((s) => !s.itemId || !contradicts(actual.filter((x) => x.itemId === s.itemId))),
    delivery: same(ids('claimed_delivered'), want.delivered),
    dates: key(dated('promised_date')) === key(Object.entries(want.dates)),
    conditional: key(dated('conditional_date')) === key(Object.entries(want.conditional)),
    withdrawal: same(ids('withdrawn'), want.withdrawn),
    pending: want.pending.every((id) => ids('delayed', 'date_unclear').includes(id)),
    clarification: !want.ask || actual.some((s) => s.action === 'needs_clarification' || s.action === 'date_unclear'),
  };
  const WHY: Record<keyof typeof checks, string> = {
    answered: 'Gave no reading of the message', consistent: 'Read one item two ways', delivery: 'Delivery claims differ', dates: 'Promised dates differ', conditional: 'Conditional dates differ',
    withdrawal: 'Withdrawals differ', pending: 'Missed an item still to come', clarification: 'Should have asked for clarification',
  };
  const reasons = (Object.keys(checks) as (keyof typeof checks)[]).filter((k) => !checks[k]).map((k) => WHY[k]);
  return { pass: reasons.length === 0, unsafeClosures, checks, reasons };
}
