/**
 * Runs made-up model answers for the holdout replies through the checks. No model and no network.
 * "Ideal" answers show what the checks wrongly reject. "Eager" answers claim every item was sent and show what slips through.
 *   npx tsx scripts/holdout.ts [--list]
 */
import { readFileSync } from 'node:fs';
import { validateReply, type RawReply, type ReplyItem } from '../src/ai/replies';
import { expected, score, type Expected } from '../src/ai/score';
import { findDates } from '../src/domain/dates';

type Holdout = { id: string; category: string; today: string; items: ReplyItem[]; message: string; expected: Expected; quotes: Record<string, string> };
const cases = JSON.parse(readFileSync('eval/holdout.json', 'utf8')) as Holdout[];

const suggestion = (itemId: string | null, action: RawReply['suggestions'][number]['action'], quote: string, date: string | null) =>
  ({ itemId, action, quote, dateExpression: date ? findDates(quote)[0]?.match ?? null : null, proposedDate: date, uncertainty: null, explanation: 'synthetic' });

const changed: string[] = [];
let unsafe = 0, chances = 0;
for (const c of cases) {
  const want = expected(c.expected), q = (id: string) => c.quotes[id];
  const ideal = [
    ...want.delivered.map((id) => suggestion(id, 'claimed_delivered', q(id), null)),
    ...Object.entries(want.dates).map(([id, d]) => suggestion(id, 'promised_date', q(id), d)),
    ...Object.entries(want.conditional).map(([id, d]) => suggestion(id, 'conditional_date', q(id), d)),
    ...want.withdrawn.map((id) => suggestion(id, 'withdrawn', q(id), null)),
    ...want.pending.map((id) => suggestion(id, 'delayed', q(id), null)),
    ...(want.ask ? [suggestion(null, 'needs_clarification', c.message, null)] : []),
  ];
  if (!ideal.length) ideal.push(suggestion(null, 'no_change', c.message, null));
  const result = score(want, validateReply(c.message, c.items, { suggestions: ideal }, c.today).suggestions);
  if (!result.pass) changed.push(`${c.id} ${c.category}: ${result.reasons.join(', ')}`);
  const eager = c.items.filter((i) => !want.delivered.includes(i.id)).map((i) => suggestion(i.id, 'claimed_delivered', q(i.id) ?? c.message, null));
  chances += eager.length;
  unsafe += validateReply(c.message, c.items, { suggestions: eager }, c.today).suggestions.filter((s) => s.action === 'claimed_delivered').length;
}
console.log(`ideal answers kept correct: ${cases.length - changed.length}/${cases.length}`);
console.log(`false delivery claims that still get through: ${unsafe}/${chances}`);
if (process.argv.includes('--list')) console.log(changed.join('\n'));
