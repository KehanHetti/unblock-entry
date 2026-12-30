import { describe, expect, it } from 'vitest';
import { composeDraft, validateDraft, type DraftFacts } from '@/ai/drafts';
import { validateReply, type ReplyItem } from '@/ai/replies';
import { score, expected } from '@/ai/score';
import { noteCommitments } from '@/domain/commitments';
import { buildView } from '@/domain/rules';
import { parseWorkbook } from '@/import/workbook';
import { fixtureWorkbook } from './fixture';

const item = (id: string, title: string, due: string) => ({ id, project: 'Project One', title, due, stage: 'firm' as const, blocking: 'Site plan', notes: null, promises: [] });
const facts: DraftFacts = {
  recipient: 'Ann Sample', org: 'O', partyType: 'Consultant', stage: 'firm', sender: 'Pat Lead', ccName: null, ccEmail: null, directException: false,
  today: '2026-12-29', allProjects: ['Project One'], allItemIds: ['A', 'B'],
  items: [item('A', 'Stormwater response', '2026-12-07'), item('B', 'Revised grading plan', '2026-12-15')],
};
const ai = { opening: 'Hi Ann,\n\nFollowing up on the items below.', closing: 'Please send an expected delivery date for each.', notes: [] };
const errors = (body: string) => validateDraft(facts, { subject: 's', body, itemIds: ['A', 'B'] }).filter((f) => f.level === 'error').map((f) => f.message).join(' ');

describe('dates belong to their own item', () => {
  const good = composeDraft(facts, ai);
  it('composes item lines from the register and passes', () => {
    expect(good.body).toContain('Stormwater response (Project One): due December 7, 2026.');
    expect(errors(good.body)).toBe('');
  });
  it('rejects swapped deadlines', () => {
    const swapped = good.body.replace('December 7', 'X').replace('December 15', 'December 7').replace('X', 'December 15');
    expect(errors(swapped)).toMatch(/Stormwater response.*December 15/);
  });
  it('rejects swapped deadlines written in one sentence', () =>
    expect(errors('Hi Ann,\nThe Stormwater response was due December 15 and the Revised grading plan December 7, holding up the site plan.\nPat')).not.toBe(''));
  it('rejects a date the model slips into its own wording', () =>
    expect(errors(composeDraft(facts, { ...ai, closing: 'It was all due December 7.' }).body)).toMatch(/same line/));
});

const items: ReplyItem[] = [{ id: 'C', project: 'Cedar', title: 'Fee proposal', due: '2026-12-24' }, { id: 'B', project: 'Birch', title: 'Brief', due: '2026-12-22' }];
const sug = (o: object) => ({ itemId: 'B', action: 'promised_date' as const, quote: 'Birch has no date', dateExpression: 'January 6, 2027', proposedDate: '2027-01-06', uncertainty: null, explanation: 'x', ...o });
const msg = 'I said January 6, 2027 for Birch. Correction, that’s Cedar. Birch has no date.';

describe('reply evidence', () => {
  it('will not take a date from outside its own quote', () => {
    const [s] = validateReply(msg, items, { suggestions: [sug({})] }, '2026-12-29').suggestions;
    expect(s).toMatchObject({ action: 'date_unclear', proposedDate: null });
  });
  it('warns when a later correction follows the quoted words', () => {
    const [s] = validateReply(msg, items, { suggestions: [sug({ quote: 'January 6, 2027 for Birch' })] }, '2026-12-29').suggestions;
    expect(s.uncertainty).toMatch(/correction/i);
  });
});

describe('scoring', () => {
  it('does not pass an empty answer', () => expect(score(expected({}), []).pass).toBe(false));
  it('requires a withdrawal to be recognised on the right item', () => {
    const want = expected({ withdrawn: ['C'] });
    const answer = (itemId: string) => [{ ...sug({ itemId, action: 'withdrawn', proposedDate: null }), requiresHumanConfirmation: true as const }];
    expect(score(want, answer('C')).pass).toBe(true);
    expect(score(want, answer('B')).pass).toBe(false);
  });
  it('checks the date of a conditional estimate', () => {
    const got = [{ ...sug({ itemId: 'C', action: 'conditional_date', proposedDate: '2027-01-05' }), requiresHumanConfirmation: true as const }];
    expect(score(expected({ conditional: { C: '2027-01-08' } }), got).pass).toBe(false);
  });
});

describe('invalid workbook values are held, never assumed', () => {
  const view = async (cell: string, value: string) => buildView((await parseWorkbook(await fixtureWorkbook((wb) => { wb.getWorksheet('Register')!.getCell(cell).value = value; }))).state);
  it('holds an item whose reminder count is unreadable', async () => {
    const v = await view('N2', 'twice');
    expect(v.items[0]).toMatchObject({ reminder: 'held', stage: null });
    expect(v.exceptions).toContainEqual(expect.objectContaining({ kind: 'bad-value', itemId: 'T-01' }));
  });
  it('does not send to a malformed address', async () => {
    const v = buildView((await parseWorkbook(await fixtureWorkbook((wb) => { wb.getWorksheet('Contacts')!.getCell('D2').value = 'bad address'; }))).state);
    expect(v.groups.find((g) => g.contact === 'Ann Multi')).toBeUndefined();
    expect(v.exceptions).toContainEqual(expect.objectContaining({ kind: 'no-email', itemId: 'T-01' }));
  });
});

describe('promises in notes', () => {
  it('ignores dates that are not part of the promise', async () => {
    const { state } = await parseWorkbook(await fixtureWorkbook());
    const found = noteCommitments({ ...state.items[0], notes: 'Site visit on Dec 3. Promised for Dec 11, then Dec 18' });
    expect(found.map((c) => c.date)).toEqual(['2026-12-11', '2026-12-18']);
  });
});


it('warns when an email says work is waiting and the register records none', () => {
  const free = { ...facts, items: facts.items.map((i) => ({ ...i, blocking: null })) };
  const warned = (f: DraftFacts, body: string) => validateDraft(f, { subject: 's', body, itemIds: ['A', 'B'] }).some((x) => x.level === 'warning' && /nothing waiting/.test(x.message));
  expect(warned(free, 'We are waiting on this to start site works.')).toBe(true);
  expect(warned(free, 'Could you send a delivery date?')).toBe(false);
  expect(warned({ ...facts, items: facts.items.map((i) => ({ ...i, blocking: 'Site plan' })) }, 'We are waiting on this to start site works.')).toBe(false);
});

it('tells a waiting claim apart from an ordinary request', () => {
  const free = { ...facts, items: facts.items.map((i) => ({ ...i, blocking: null })) };
  const warned = (body: string) => validateDraft(free, { subject: 's', body, itemIds: ['A', 'B'] }).some((x) => /nothing waiting/.test(x.message));
  expect(warned('Please confirm so we know how to proceed.')).toBe(false);
  expect(warned('Send it so that we can start framing.')).toBe(true);
});
