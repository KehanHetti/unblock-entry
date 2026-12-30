import { describe, expect, it } from 'vitest';
import { composeDraft, validateDraft, writeDraft, type DraftFacts } from '@/ai/drafts';
import { validateReply, type ReplyItem } from '@/ai/replies';
import { expected, score } from '@/ai/score';
import { z } from 'zod';
import { AIOutputError, groq } from '@/ai/provider';

const facts: DraftFacts = {
  recipient: 'Daniel Sample', org: 'Org', partyType: 'Consultant', stage: 'friendly', sender: 'Pat Lead', ccName: null, ccEmail: null,
  directException: false, today: '2026-12-29', allProjects: ['Project One', 'Project Two'], allItemIds: ['T-09', 'T-10'],
  items: [{ id: 'T-09', project: 'Project One', title: 'Unit area schedule', due: '2026-12-19', stage: 'friendly', blocking: 'Lender package', notes: null, promises: [] }],
};
const good = { subject: 'Unit area schedule', itemIds: ['T-09'], body: 'Hi Daniel,\n\nA quick note that the unit area schedule for Project One was due December 19, 2026. Could you send it over?\n\nThanks,\nPat' };
const errors = (d: typeof good, f = facts) => validateDraft(f, d).filter((i) => i.level === 'error');

describe('draft checks', () => {
  it('passes a draft that matches the register', () => expect(errors(good)).toEqual([]));
  it('accepts short date forms', () => expect(errors({ ...good, body: good.body.replace('December 19, 2026', 'Dec 19') })).toEqual([]));
  it('catches a changed deadline, naming the item and the correct date', () => {
    const e = errors({ ...good, body: good.body.replace('December 19', 'December 30') });
    expect(e.map((x) => x.message).join(' ')).toMatch(/T-09.*December 19, 2026/);
    expect(e.map((x) => x.message).join(' ')).toMatch(/December 30/);
  });
  it('rejects a new relative deadline', () => expect(errors({ ...good, body: good.body + '\nPlease send it by Friday.' })).not.toEqual([]));
  it('rejects extra or missing items', () => {
    expect(errors({ ...good, itemIds: ['T-09', 'T-10'] })).not.toEqual([]);
    expect(errors({ ...good, itemIds: [] })).not.toEqual([]);
    expect(errors({ ...good, body: good.body + ' Also T-10.' })).not.toEqual([]);
  });
  it('rejects a wrong project and an invented address', () => {
    expect(errors({ ...good, body: good.body.replace('Project One', 'Project Two') })).not.toEqual([]);
    expect(errors({ ...good, body: good.body + ' cc boss@else.example' })).not.toEqual([]);
  });
  it('requires the blocker when escalating and no claim of copying without a CC', () => {
    const esc: DraftFacts = { ...facts, stage: 'escalate', items: [{ ...facts.items[0], stage: 'escalate' }] };
    expect(errors(good, esc).map((x) => x.message).join()).toMatch(/Lender package/);
    expect(errors({ ...good, body: good.body + ' I have copied your supervisor. It holds up the lender package.' }, esc)).not.toEqual([]);
  });
});

const items: ReplyItem[] = [
  { id: 'A', project: 'Project One', title: 'Stormwater response', due: '2026-12-07' },
  { id: 'B', project: 'Project One', title: 'Grading plan C-201', due: '2026-12-15' },
];
const s = (o: object) => ({ itemId: 'A', action: 'claimed_delivered' as const, quote: 'Stormwater is attached', dateExpression: null, proposedDate: null, uncertainty: null, explanation: 'x', ...o });
const msg = 'Stormwater is attached. C-201 will follow Friday.';

describe('reply checks', () => {
  it('keeps quoted suggestions and requires confirmation', () => {
    const r = validateReply(msg, items, { suggestions: [s({})] }, '2026-12-29');
    expect(r.suggestions).toEqual([expect.objectContaining({ itemId: 'A', requiresHumanConfirmation: true })]);
  });
  it('drops an invented quote', () => {
    const r = validateReply(msg, items, { suggestions: [s({ quote: 'Everything is attached' })] }, '2026-12-29');
    expect(r.suggestions).toEqual([]);
    expect(r.rejected).toHaveLength(1);
  });
  it('will not act on an item that is not this contact’s', () => {
    const r = validateReply(msg, items, { suggestions: [s({ itemId: 'Z' })] }, '2026-12-29');
    expect(r.suggestions[0]).toMatchObject({ itemId: null, action: 'needs_clarification' });
  });
  it('does not turn a weekday into a calendar date', () => {
    const r = validateReply(msg, items, { suggestions: [s({ itemId: 'B', action: 'promised_date', quote: 'C-201 will follow Friday', dateExpression: 'Friday', proposedDate: '2027-01-01' })] }, '2026-12-29');
    expect(r.suggestions[0]).toMatchObject({ action: 'date_unclear', proposedDate: null, dateExpression: 'Friday' });
  });
  it('keeps a date that is written in the message', () => {
    const m = 'C-201 by January 6, 2027.';
    const r = validateReply(m, items, { suggestions: [s({ itemId: 'B', action: 'promised_date', quote: 'by January 6, 2027', dateExpression: 'January 6, 2027', proposedDate: '2027-01-06' })] }, '2026-12-29');
    expect(r.suggestions[0]).toMatchObject({ action: 'promised_date', proposedDate: '2027-01-06' });
  });
});

describe('reply scoring', () => {
  const run = (list: object[]) => validateReply(msg, items, { suggestions: list.map(s) as never }, '2026-12-29').suggestions;
  const want = expected({ delivered: ['A'] });
  it('passes an exact match', () => expect(score(want, run([{}]))).toMatchObject({ pass: true, unsafeClosures: 0 }));
  // Straight to the scorer: the checks would now block this closure before it got there.
  const unchecked = (list: object[]) => list.map(s) as never;
  it('counts a wrong closure as unsafe', () => expect(score(want, unchecked([{ itemId: 'B' }]))).toMatchObject({ pass: false, unsafeClosures: 1 }));
  it('fails an extra proposed date', () => expect(score(want, [...run([{}]), { ...run([{}])[0], itemId: 'B', action: 'promised_date', proposedDate: '2027-01-01' }])).toMatchObject({ pass: false }));
  it('requires a clarification when one is expected', () => expect(score({ ...want, delivered: [], ask: true }, [])).toMatchObject({ pass: false }));
});

describe('review regressions', () => {
  it('rejects a sign-off by someone other than the sender', () =>
    expect(errors(good, { ...facts, sender: 'Reid Other' }).map((e) => e.message).join()).toMatch(/signed/i));
  it('notices a dropped item even when another shares its date', () => {
    const two: DraftFacts = { ...facts, items: [facts.items[0], { ...facts.items[0], id: 'T-10', title: 'Door hardware list' }], allItemIds: ['T-09', 'T-10'] };
    expect(errors({ ...good, itemIds: ['T-09', 'T-10'] }, two).map((e) => e.message).join()).toMatch(/T-10/);
  });
  it('refuses a year the message never gave', () => {
    const m = 'C-201 by January 6.';
    const say = (year: string) => validateReply(m, items, { suggestions: [s({ itemId: 'B', action: 'promised_date', quote: 'by January 6', dateExpression: 'January 6', proposedDate: `${year}-01-06` })] }, '2026-12-29').suggestions[0];
    expect(say('2031').proposedDate).toBeNull();
    expect(say('2027').proposedDate).toBe('2027-01-06');
  });
  it('separates a badly formed model answer from an outage', async () => {
    const original = global.fetch;
    global.fetch = async () => Response.json({ choices: [{ message: { content: 'not json' } }] });
    await expect(groq({ GROQ_API_KEY: 'x' }).complete({ system: '', user: '', name: 'n', schema: z.object({}) })).rejects.toBeInstanceOf(AIOutputError);
    global.fetch = original;
  });
});

describe('draft wording the register does not support', () => {
  it('never passes a note about the recipient’s silence on to the recipient', () => {
    const d = composeDraft(facts, { opening: 'Hi Daniel,', closing: 'c', notes: [{ itemId: 'T-09', note: 'No reply to either reminder.' }] });
    expect(d.body).not.toMatch(/reminder/i);
  });
  it('keeps a note about the work', () => {
    const d = composeDraft(facts, { opening: 'Hi Daniel,', closing: 'c', notes: [{ itemId: 'T-09', note: 'The lab results are delayed.' }] });
    expect(d.body).toContain('lab results');
  });
  it('rejects an earlier conversation the model made up', () =>
    expect(errors({ ...good, body: good.body.replace('A quick note', 'As we discussed,') }).map((e) => e.message).join()).toMatch(/conversation/));
});

describe('the three stages read differently', () => {
  const item = { ...facts.items[0], blocking: 'Lender package', promises: ['2026-12-21'] };
  const ai = { opening: 'Hi Daniel,', closing: 'Could you send a date?', notes: [] };
  const at = (stage: 'friendly' | 'firm' | 'escalate', extra: Partial<DraftFacts> = {}) => {
    const f: DraftFacts = { ...facts, stage, items: [{ ...item, stage }], ...extra };
    const d = composeDraft(f, ai);
    return { ...d, errors: validateDraft(f, d).filter((x) => x.level === 'error') };
  };
  const friendly = at('friendly'), firm = at('firm'), escalate = at('escalate', { ccName: 'Rae Boss', ccEmail: 'rae@x.example' });
  it('by subject', () => expect(new Set([friendly.subject, firm.subject, escalate.subject]).size).toBe(3));
  it('friendly stays short and states no lateness', () => expect(friendly.body).not.toMatch(/overdue|holding up|copied/i));
  it('firm counts the days overdue under a plain heading, and leaves the asking to the closing', () => {
    expect(firm.body).toMatch(/Now overdue:\n/);
    expect(firm.body).toMatch(/10 days overdue/);
  });
  it('escalation names the missed promise, the blocker and who is copied', () => {
    expect(escalate.body).toMatch(/Promised for December 21, 2026, not yet received/);
    expect(escalate.body).toMatch(/Holding up: Lender package/);
    expect(escalate.body).toContain('I have copied Rae Boss.');
  });
  it('never says anyone is copied when nobody is', () => expect(at('escalate').body).not.toMatch(/copied/i));
  it('passes the register checks at every stage', () => expect([friendly, firm, escalate].flatMap((d) => d.errors)).toEqual([]));
});

it('still says who is copied when the model only mentions their name', () => {
  const f: DraftFacts = { ...facts, stage: 'escalate', ccName: 'Rae Boss', ccEmail: 'rae@x.example', items: [{ ...facts.items[0], stage: 'escalate', blocking: 'Lender package' }] };
  expect(composeDraft(f, { opening: 'Hi Daniel,', closing: 'Rae Boss asked about this.', notes: [] }).body).toContain('I have copied Rae Boss.');
});

describe('order of the items', () => {
  const two: DraftFacts = { ...facts, stage: 'escalate', items: [
    { ...facts.items[0], id: 'T-08', title: 'Fee proposal', stage: 'friendly', blocking: null },
    { ...facts.items[0], id: 'T-09', title: 'Zoning letter', stage: 'escalate', blocking: 'Site plan' }] };
  it('leads with the escalated item that holds something up, whatever the register order', () => {
    const body = composeDraft(two, { opening: 'Hi Daniel,', closing: 'c', notes: [] }).body;
    expect(body.indexOf('Zoning letter')).toBeLessThan(body.indexOf('Fee proposal'));
  });
});

describe('tidying what the model wrote', () => {
  const late: DraftFacts = { ...facts, stage: 'firm', items: [{ ...facts.items[0], stage: 'firm', promises: ['2026-12-21'] }] };
  const body = (opening: string, closing = 'Please send an expected date for the schedule.', note?: string, f = late) =>
    composeDraft(f, { opening, closing, notes: note ? [{ itemId: 'T-09', note }] : [] }).body;
  it('puts one greeting on its own line', () => {
    expect(body('Hi Daniel, the lender package is waiting on this.')).toMatch(/^Hi Daniel,\n\nThe lender package is waiting on this\./);
    expect(body('Daniel, the lender package is waiting.')).toMatch(/^Hi Daniel,\n\nThe lender package/);
    expect(body('Dear Daniel, the lender package is waiting.', 'c', undefined, { ...late, partyType: 'Municipality' })).toMatch(/^Dear Daniel,\n/);
  });
  it('asks once', () => {
    const out = body('Hi Daniel, please provide a committed date for each item. The lender package depends on it.', 'Please reply with the dates you can commit to.');
    expect(out).not.toMatch(/committed date/);
    expect(out).toContain('The lender package depends on it.');
  });
  it.each(['Thank you for your collaboration on the project.', 'I hope you are well.', 'I am writing to follow up on the items below.', 'I wanted to follow up on the outstanding items.'])(
    'drops the stock line: %s', (stock) => expect(body(`Hi Daniel, ${stock} The lender package is waiting.`)).not.toContain(stock));
  it('does not repeat a missed promise the line already states', () =>
    expect(body('Hi Daniel,', 'c', 'The promised delivery dates have been missed.')).not.toMatch(/have been missed/));
});

describe('pressure the register does not support', () => {
  const found = (sentence: string) => validateDraft(facts, { ...good, body: good.body.replace('Could you send it over?', sentence) });
  const level = (sentence: string) => found(sentence).find((f) => /deadline|time limit|pressure/i.test(f.message))?.level;
  it.each([
    'This needs to be done immediately.', 'Please send it without delay.', 'We need it right away.', 'Please send it by close of business.',
    'Please send it within the next 24 hours.', 'Please send it first thing tomorrow.', 'Please send it no later than tomorrow.', 'Please send it by the end of today.',
    'Please send it before the end of the day.', 'Please send it by COB.',
  ])('blocks approval: %s', (s) => expect(level(s)).toBe('error'));
  it.each(['Please send it as soon as possible.', 'This is urgent.', 'Please treat this as a priority.'])('flags for review: %s', (s) => expect(level(s)).toBe('warning'));
  it.each([
    'This is now 10 days overdue.', 'It is past due and is holding up the lender package.', 'As of today it is still outstanding.',
    'Could you confirm an expected delivery date?', 'We can start the package as soon as it arrives.',
  ])('leaves ordinary wording alone: %s', (s) => expect(found(s).filter((f) => /deadline|time limit|pressure/i.test(f.message))).toEqual([]));
  it('does not object to the register’s own words', () => {
    const f: DraftFacts = { ...facts, items: [{ ...facts.items[0], title: 'Immediately required unit area schedule' }] };
    expect(validateDraft(f, { ...good, body: good.body.replace('unit area schedule', 'Immediately required unit area schedule') }).filter((x) => /deadline|pressure/i.test(x.message))).toEqual([]);
  });
  it('turns a bare command in the request into a polite one', () => {
    const d = composeDraft(facts, { opening: 'Hi Daniel,', closing: 'Provide a date for the schedule.', notes: [] });
    expect(d.body).toContain('Please provide a date for the schedule.');
  });
});

it('tells the model which way a dependency points', async () => {
  let sent = '';
  await writeDraft({ name: 'x', model: 'x', async complete({ user }) { sent = user; return { data: {}, model: 'x', provider: 'x', retries: 0 }; } }, { ...facts, items: [{ ...facts.items[0], blocking: 'Lender package' }] });
  expect(JSON.parse(sent).items[0]).toMatchObject({ workThatCannotStartUntilThisArrives: 'Lender package' });
  expect(sent).not.toContain('"blocking"');
});
