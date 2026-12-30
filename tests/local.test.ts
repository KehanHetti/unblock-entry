import { describe, expect, it } from 'vitest';
import { local } from '@/ai/local';
import { ReplySchema, validateReply, type ReplyItem } from '@/ai/replies';
import { composeDraft, validateDraft, writeDraft, type AiDraft, type DraftFacts } from '@/ai/drafts';

const items: ReplyItem[] = [
  { id: 'A', project: 'Project Alder', title: 'Window schedule', due: '2026-12-07' },
  { id: 'B', project: 'Project Birch', title: 'Drainage memo', due: '2026-12-15' },
];
const read = async (message: string) => {
  const r = await local().complete({ system: '', user: JSON.stringify({ today: '2026-12-29', openItems: items, message }), name: 'reply_updates', schema: ReplySchema });
  return validateReply(message, items, r.data as never, '2026-12-29').suggestions.map((s) => [s.itemId, s.action, s.proposedDate]);
};

describe('local demo reader', () => {
  it('reads a delivery and a dated promise for different items', async () =>
    expect(await read('I have attached the window schedule. The drainage memo will follow on January 8, 2027.')).toEqual([['A', 'claimed_delivered', null], ['B', 'promised_date', '2027-01-08']]));
  it('asks which item when none is named', async () => expect(await read('I sent it over this morning.')).toEqual([[null, 'needs_clarification', null]]));
  it('does not treat a negated attachment as delivery', async () => expect((await read('The window schedule is not attached yet.'))[0][1]).not.toBe('claimed_delivered'));
  it('writes template wording that passes the draft checks', async () => {
    const facts: DraftFacts = { recipient: 'Ann Sample', org: 'O', partyType: 'Municipality', stage: 'firm', sender: 'Pat Lead', ccName: null, ccEmail: null, directException: false, today: '2026-12-29',
      allProjects: ['Project Alder'], allItemIds: ['A'], items: [{ id: 'A', project: 'Project Alder', title: 'Window schedule', due: '2026-12-07', stage: 'firm', blocking: null, notes: null, promises: [] }] };
    const r = await writeDraft(local(), facts);
    expect(validateDraft(facts, composeDraft(facts, r.data as AiDraft)).filter((f) => f.level === 'error')).toEqual([]);
  });
});
