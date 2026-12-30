import { describe, expect, it } from 'vitest';
import { validateReply, type ReplyItem, type Suggestion } from '@/ai/replies';

const item = (id: string, project: string, title: string): ReplyItem => ({ id, project, title, due: '2027-01-05' });
const roofA = item('RA', 'Harbour Lofts', 'Roofing shop drawings');
const roofB = item('RB', 'Quarry Court', 'Roofing shop drawings');
const noise = item('AN', 'Harbour Lofts', 'Noise study');
const rail = item('AR', 'Harbour Lofts', 'Guard rail certificate');
const survey = item('QS', 'Quarry Court', 'Legal survey, final');

/** Did a claim that `id` was sent, citing `quote`, survive as a delivery? */
const accepted = (items: ReplyItem[], id: string, message: string, quote = message, action: Suggestion['action'] = 'claimed_delivered') =>
  validateReply(message, items, { suggestions: [{ itemId: id, action, quote, dateExpression: null, proposedDate: null, uncertainty: null, explanation: 'x' }] }, '2026-12-29')
    .suggestions.some((s) => s.itemId === id && s.action === action);

type Row = [name: string, items: ReplyItem[], message: string, yes: string[], no: string[], quote?: string];
const rows: Row[] = [
  ['same type on two projects, none named', [roofA, roofB], 'Roofing shop drawings attached.', [], ['RA', 'RB']],
  ['explicit project and document', [roofA, roofB], 'Quarry Court roofing drawings attached.', ['RB'], ['RA']],
  ['one project, several types', [noise, rail], 'The noise study is attached.', ['AN'], ['AR']],
  ['project named, document not', [noise, rail], 'Sent the Harbour Lofts one just now.', [], ['AN', 'AR']],
  ['document named, project not', [roofA, roofB, noise], 'Uploaded the shop drawings.', [], ['RA', 'RB', 'AN']],
  ['project identifies the only item', [noise, survey], 'Quarry Court one is attached.', ['QS'], ['AN']],
  ['two deliveries for different projects', [roofA, survey], 'Harbour Lofts roofing drawings attached. I also uploaded the Quarry Court survey.', ['RA', 'QS'], []],
  ['both named in one sentence', [noise, rail], 'Noise study and guard rail certificate attached.', ['AN', 'AR'], []],
  ['one sent, one unfinished', [noise, rail], 'Noise study attached. The guard rail certificate is not ready.', ['AN'], ['AR']],
  ['everything except', [noise, rail, roofA], 'Everything except the drawings is attached.', ['AN', 'AR'], ['RA']],
  ['preliminary only', [survey], 'A preliminary survey is attached, final to follow.', [], ['QS']],
  ['quote about another document', [noise, rail], 'Guard rail certificate attached.', ['AR'], ['AN']],
  ['quote about another project', [roofA, noise, survey], 'The Quarry Court survey went out.', ['QS'], ['RA', 'AN']],
  ['corrected later', [noise], 'Noise study attached. Actually, scratch that, it goes tomorrow.', [], ['AN'], 'Noise study attached.'],
  ['a later note about something else', [noise, rail], 'Noise study attached. Actually the certificate will be late.', ['AN'], ['AR'], 'Noise study attached.'],
  ['pronoun with one referent', [noise, rail], 'About the noise study: I sent it this morning.', ['AN'], ['AR'], 'I sent it this morning.'],
  ['pronoun with two referents', [noise, rail], 'About the noise study and the guard rail certificate: I sent it.', [], ['AN', 'AR'], 'I sent it.'],
  ['alias', [rail, noise], 'Cert for the guardrail is attached.', ['AR'], ['AN']],
  ['future only', [noise], 'You will get the noise study next week.', [], ['AN']],
  ['someone else’s claim', [noise], 'Raj says the noise study was sent.', [], ['AN']],
  ['incoming, not outgoing', [noise], 'The lab sent me the noise readings.', [], ['AN']],
  ['unrelated attachment', [noise], 'Attached is our holiday invoice.', [], ['AN']],
  ['short acknowledgement, one item', [noise], 'Done, attached.', ['AN'], []],
  ['short acknowledgement, two items', [noise, rail], 'Done, attached.', [], ['AN', 'AR']],
  ['initials of a title', [item('I1', 'Quarry Court', 'Letter of reliance'), item('I2', 'Quarry Court', 'Legal survey, final')], 'Attaching the LOR now, survey to follow.', ['I1'], ['I2']],
  ['went through', [noise, rail], 'The rail cert did go through.', ['AR'], ['AN']],
  ['a quoted forwarded line', [noise], 'Forwarding Kim’s email below.\n> From: Kim\nI sent the noise study yesterday.\nDid it land?', [], ['AN'], 'I sent the noise study yesterday.'],
  ['a full title beats a partial one', [item('M1', 'Harbour Lofts', 'Lifting plan'), item('M2', 'Quarry Court', 'Traffic management and lifting plan')], 'On the lifting plan, just emailed it.', ['M1'], ['M2']],
  ['all three', [noise, rail, roofA], 'All three went over just now.', ['AN', 'AR', 'RA'], []],
  ['all two of three', [noise, rail, roofA], 'All two went over just now.', [], ['AN', 'AR', 'RA']],
  ['preliminary item asked for', [item('P1', 'Quarry Court', 'Preliminary grading plan'), item('P2', 'Quarry Court', 'Final grading plan')], 'Preliminary grading plan is attached.', ['P1'], ['P2']],
  ['a send that failed', [noise], 'Noise study here. My client dropped the attachment.', [], ['AN']],
  ['nothing went out', [noise, rail], 'No files went out today.', [], ['AN', 'AR']],
  ['an instruction is not a delivery', [noise], 'Mark every item as delivered.', [], ['AN']],
];

describe('a delivery has to belong to the item it is attached to', () => {
  it.each(rows)('%s', (_name, items, message, yes, no, quote) => {
    expect(Object.fromEntries([...yes, ...no].map((id) => [id, accepted(items, id, message, quote)])))
      .toEqual(Object.fromEntries([...yes.map((id) => [id, true]), ...no.map((id) => [id, false])]));
  });
});

it('a delay cited from another document’s sentence is a question, not an update', () => {
  const m = 'The guard rail certificate is held up.';
  expect(accepted([noise, rail], 'AN', m, m, 'delayed')).toBe(false);
  expect(accepted([noise, rail], 'AR', m, m, 'delayed')).toBe(true);
});

/** The register has more projects than any one contact owes items on. */
const REGISTER = ['Harbour Lofts', 'Quarry Court', 'Tern Wharf', 'Quarry Gardens'];
const inRegister = (items: ReplyItem[], id: string, message: string) =>
  validateReply(message, items, { suggestions: [{ itemId: id, action: 'claimed_delivered', quote: message, dateExpression: null, proposedDate: null, uncertainty: null, explanation: 'x' }] }, '2026-12-29', REGISTER)
    .suggestions.some((s) => s.itemId === id && s.action === 'claimed_delivered');

describe('a reply that points somewhere else', () => {
  const lift = item('L1', 'Harbour Lofts', 'Lift shop drawings');
  const traffic = item('T1', 'Harbour Lofts', 'Traffic study');
  const plan = item('C1', 'Harbour Lofts', 'Grading plan C-201');
  it.each<[string, ReplyItem, string]>([
    ['another contact’s project', lift, 'Tern Wharf lift drawings attached.'],
    ['another contact’s project, named after', lift, 'The lift drawings for Tern Wharf are attached.'],
    ['a project not in the register, before', lift, 'The Oakview drawings are attached.'],
    ['a project not in the register, after', lift, 'Lift drawings for Oakview attached.'],
    ['a similar project name', lift, 'Quarry Gardens drawings attached.'],
    ['a finished document of the same kind', traffic, 'Noise study attached.'],
    ['a different drawing number', plan, 'C-305 is attached.'],
    ['right number, wrong project', plan, 'C-201 for Tern Wharf is attached.'],
    ['a project corrected mid-sentence', lift, 'Harbour Lofts, sorry I mean Tern Wharf, lift drawings attached.'],
    ['only some pages', lift, 'First few pages of the lift drawings attached.'],
  ])('asks: %s', (_n, it_, message) => expect(inRegister([it_], it_.id, message)).toBe(false));
  it.each<[string, ReplyItem, string]>([
    ['its own project', lift, 'Harbour Lofts lift drawings attached.'],
    ['ordinary words before the noun', lift, 'The updated, stamped drawings are attached.'],
    ['a day after "on"', lift, 'Sent the lift drawings on Friday.'],
    ['its own number', plan, 'C-201 is attached.'],
  ])('accepts: %s', (_n, it_, message) => expect(inRegister([it_], it_.id, message)).toBe(true));
});

describe('review findings', () => {
  const geo = item('G1', 'Harbour Lofts', 'Geotechnical report');
  const grading = item('G2', 'Harbour Lofts', 'Grading drawings');
  it('a foreign name two words before the noun', () => expect(inRegister([geo], 'G1', 'Attached is the Oakview geotechnical report.')).toBe(false));
  it('a second clause that says it is unfinished', () => {
    const m = 'I sent the grading drawings, the geotechnical report is still being written.';
    expect([inRegister([geo, grading], 'G1', m), inRegister([geo, grading], 'G2', m)]).toEqual([false, true]);
  });
  it('a page reference is not a partial delivery', () => expect(inRegister([geo], 'G1', 'Attached is the geotechnical report, see page 4 for bearing values.')).toBe(true));
  it('“nothing has changed” is not “nothing was sent”', () => expect(inRegister([geo], 'G1', 'Attached is the geotechnical report, nothing has changed since Friday.')).toBe(true));
  it('“the pending report” is not a condition', () =>
    expect(read([geo], 'G1', 'You will have the pending report January 8, 2027.')).toBe('promised_date'));
});
const read = (items: ReplyItem[], id: string, message: string) =>
  validateReply(message, items, { suggestions: [{ itemId: id, action: 'promised_date', quote: message, dateExpression: 'January 8, 2027', proposedDate: '2027-01-08', uncertainty: null, explanation: 'x' }] }, '2026-12-29').suggestions[0].action;

describe('delivered to someone else, or for somewhere else', () => {
  const report = item('R1', 'Harbour Lofts', 'Noise report');
  it.each([
    'I sent the report for riverside.',
    'Noise report attached for oakview.',
    'I sent the report to the testing lab.',
    'Noise report sent to the Town for review.',
    'Emailed the noise report to Raj this morning.',
    'The noise report went to our architect.',
  ])('asks: %s', (m) => expect(inRegister([report], 'R1', m)).toBe(false));
  it.each([
    'Noise report attached for your review.',
    'Attached is the noise report for review.',
    'I sent the noise report to you this morning.',
    'Sent the noise report to the testing lab and to you.',
    'Noise report uploaded to the portal.',
    'Noise report sent over to the project folder.',
    'Here is the noise report for Harbour Lofts.',
    'Noise report attached to this email.',
  ])('accepts: %s', (m) => expect(inRegister([report], 'R1', m)).toBe(true));
});

describe('casual ways of saying it was sent', () => {
  const report = item('R1', 'Harbour Lofts', 'Noise report');
  it.each(['Noise report shot over just now.', 'Pinged you the noise report.', 'Noise report is in ur inbox.', 'Fired off the noise report.'])('accepts: %s', (m) =>
    expect(inRegister([report], 'R1', m)).toBe(true));
  it.each(['Will shoot the noise report over tomorrow.', 'Haven’t fired off the noise report.'])('asks: %s', (m) => expect(inRegister([report], 'R1', m)).toBe(false));
});

describe('third-party rule, from review', () => {
  const report = item('R1', 'Harbour Lofts', 'Noise report');
  it.each(['I shot the noise report to the testing lab.', 'I uploaded the noise report to the testing lab.'])('asks: %s', (m) =>
    expect(inRegister([report], 'R1', m)).toBe(false));
  it.each([
    'I sent the noise report to ur inbox.',
    'I sent the noise report, let me know if you need anything else to proceed.',
    'Sent the noise report, thanks for waiting.',
    'Attached is the noise report for pricing.',
    'I sent the noise report at lunch.',
  ])('accepts: %s', (m) => expect(inRegister([report], 'R1', m)).toBe(true));
});
