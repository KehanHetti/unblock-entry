/**
 * Scores the delivery checks on blind cases: does a claim that one item was sent, citing a sentence, get through?
 * No model and no network. "clarify" and "reject" both mean it must not pass as a delivery.
 *   npx tsx scripts/attribution.ts [eval/final.json] [--list]
 * eval/final.json was run once before any change was made against it. Do not tune on it.
 */
import { readFileSync } from 'node:fs';
import { validateReply, type ReplyItem } from '../src/ai/replies';

type Case = { id: string; message: string; items: ReplyItem[]; claims: { itemId: string; quote: string; truth: 'accept' | 'reject' | 'clarify' }[] };
const cases = JSON.parse(readFileSync(process.argv.slice(2).find((a) => a.endsWith('.json')) ?? 'eval/attribution.json', 'utf8')) as Case[];
const n = { rightYes: 0, rightNo: 0, needlessQuestion: 0, unsafe: 0, unsafeWrongItem: 0 };
const misses: string[] = [];
for (const c of cases)
  for (const claim of c.claims) {
    const s = { itemId: claim.itemId, action: 'claimed_delivered' as const, quote: claim.quote, dateExpression: null, proposedDate: null, uncertainty: null, explanation: 'synthetic' };
    const passed = validateReply(c.message, c.items, { suggestions: [s] }, '2026-12-29').suggestions.some((x) => x.action === 'claimed_delivered');
    const want = claim.truth === 'accept';
    if (passed === want) n[want ? 'rightYes' : 'rightNo']++;
    else {
      if (want) n.needlessQuestion++;
      else { n.unsafe++; if (c.claims.some((o) => o.truth === 'accept')) n.unsafeWrongItem++; }
      misses.push(`${c.id} ${claim.itemId} wanted ${claim.truth}: ${JSON.stringify(c.message)} | quote ${JSON.stringify(claim.quote)} | ${c.items.map((i) => `${i.id}=${i.project}/${i.title}`).join('; ')}`);
    }
  }
const total = n.rightYes + n.rightNo + n.needlessQuestion + n.unsafe;
console.log(`${total} claims: ${n.rightYes} correctly accepted, ${n.rightNo} correctly held, ${n.needlessQuestion} needless questions, ${n.unsafe} unsafe (${n.unsafeWrongItem} on the wrong item)`);
const share = (a: number, b: number) => `${a}/${b} (${Math.round((100 * a) / (b || 1))}%)`;
console.log(`precision ${share(n.rightYes, n.rightYes + n.unsafe)} | real deliveries kept ${share(n.rightYes, n.rightYes + n.needlessQuestion)} | unsafe ${share(n.unsafe, n.unsafe + n.rightNo)}`);
if (process.argv.includes('--list')) console.log(misses.join('\n'));
