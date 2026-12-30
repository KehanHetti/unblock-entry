import { z } from 'zod';
import { daysBetween, findDates, longDate } from '@/domain/dates';
import type { Stage } from '@/domain/types';
import type { Provider } from './provider';

export const DRAFT_PROMPT_VERSION = 'draft-6';

export type DraftFacts = {
  recipient: string; org: string; partyType: string; stage: Stage; sender: string; ccName: string | null; ccEmail: string | null;
  directException: boolean; today: string; allProjects: string[]; allItemIds: string[];
  items: { id: string; project: string; title: string; due: string; stage: Stage; blocking: string | null; notes: string | null; promises: string[] }[];
};
/** What the model writes. The application adds the item lines, so it cannot move a date to the wrong document. */
export const AiDraftSchema = z.object({
  opening: z.string(), closing: z.string(),
  notes: z.array(z.object({ itemId: z.string(), note: z.string() })),
});
export type AiDraft = z.infer<typeof AiDraftSchema>;
export type Draft = { subject: string; body: string; itemIds: string[] };
export type Finding = { level: 'error' | 'warning'; message: string; itemId?: string };

const SYSTEM = `You write the wording of one reminder email for a construction project manager to review. Nothing is sent automatically.
Between your "opening" and your "closing" the application inserts a heading and the list of items, with due dates, days overdue, missed promises and what they hold up. It also says who is copied, and adds the subject line and sign-off.
Use only the facts in the JSON you are given. Never add a consequence, meeting, call or earlier conversation that is not there.
Rules:
- "opening": one or two sentences of context for this person, with no greeting (the application adds it) and no request. Where an item has "workThatCannotStartUntilThisArrives", you may say that the item is holding up that work, using only that value. The document holds up the work, never the reverse. Speak as the team waiting ("we are waiting on...", "this is holding up..."), never as blame ("waiting on you", "your overdue...").
- "closing": the one request, as a whole polite sentence, asked once ("please ..." or "could you ..."), never a bare command. Ask for what suits the stage and the kind of work owed: a delivery date, a status, or what they need from us. No sign-off and no names after it.
- Sound like a construction project manager writing to someone they will keep working with. Plain spoken words, no jargon such as "feeds into" or "so we can proceed", and nothing about how fast it must happen: the register gives due dates and nothing else.
- "notes": only where an item's "notes" field gives useful context, one short sentence about that item with no dates or numbers. Notes are the manager's private remarks: never repeat one about replies, reminders or chasing. Otherwise an empty list.
- Write at "stage", and make the three sound clearly different:
  friendly: warm and conversational, assuming good faith. No mention of lateness.
  firm: polite and direct. Say these are past due and that you need a date for each.
  escalate: professional and specific. Say what is held up and offer to help clear it, without blame.
- Never say who is copied, and never repeat the list.
- partyType "Consultant": collegial and direct. "Internal": shorter and informal. "Municipality" or "Agency": courteous and formal, asking rather than telling. "Legal": precise and formal. Anything else: plain and polite.
- Plain sentences a busy person would write. No marketing language, no "I hope this email finds you well", no em dashes.`;

export function writeDraft(provider: Provider, facts: DraftFacts) {
  const { allProjects: _, allItemIds: __, items, ...visible } = facts;
  // "blocking" alone does not say which side is waiting, and small models turn it around.
  const named = items.map(({ blocking, ...item }) => ({ ...item, workThatCannotStartUntilThisArrives: blocking }));
  return provider.complete({ system: SYSTEM, name: 'reminder_email', schema: AiDraftSchema, user: JSON.stringify({ ...visible, items: named }) });
}

/** The register's notes are for the manager. Ones about the recipient's silence are never sent to them. */
const PRIVATE_NOTE = /\b(no (reply|response|answer)|reminders?|chas(ed|ing)|voicemail)\b/i;

const SUBJECT = { friendly: 'Quick follow-up', firm: 'Date needed', escalate: 'Escalation' };
const overdueBy = (facts: DraftFacts, due: string) => Math.max(0, daysBetween(due, facts.today));

/**
 * The application writes what makes the stages differ (subject, heading, lateness, missed promises, who is copied),
 * so the difference holds whichever model wrote the wording around it.
 */
/** Lines that could be in any email to anyone. */
const STOCK = /thank you for (your )?(collaboration|cooperation|continued|time)|\bi hope (you|this|your)|\bi('m| am) writing to|\bi (just )?wanted to (follow up|check in|reach out)/i;
const REQUEST = /^(please|could you|can you|would you|kindly)\b|\bplease (provide|reply|send|confirm|let|give|share|advise)\b/i;
const URGENCY = { escalate: 2, firm: 1, friendly: 0 };

/** A request that opens with a bare verb reads as an order. */
const polite = (closing: string) => closing.trim().replace(/^(provide|confirm|send|advise|share|let|reply|give|submit)\b/i, (verb) => `Please ${verb.toLowerCase()}`);

/** The greeting on its own line, then the model's context without stock phrases or a second copy of the request. */
function opening(facts: DraftFacts, written: string, closing: string) {
  const first = facts.recipient.split(' ')[0];
  const formal = ['Municipality', 'Agency', 'Legal'].includes(facts.partyType);
  const rest = written.trim().replace(new RegExp(`^((hi|hello|dear)\\s+${escape(first)}|${escape(first)}(?=\\s*[,:]))\\s*[,:.!]?\\s*`, 'i'), '');
  const asked = /\?|please|kindly/i.test(closing);
  const context = rest.split(/(?<=[.!?])\s+/).filter((s) => s && !STOCK.test(s) && !(asked && REQUEST.test(s))).join(' ');
  return [`${formal ? 'Dear' : 'Hi'} ${first},`, context.charAt(0).toUpperCase() + context.slice(1)].filter(Boolean).join('\n\n');
}

export function composeDraft(facts: DraftFacts, ai: AiDraft): Draft {
  const gentle = facts.stage === 'friendly';
  // Most pressing first: the higher stage, then work that is held up, then the longest overdue.
  const ranked = [...facts.items].sort((a, b) => URGENCY[b.stage] - URGENCY[a.stage] || Number(!!b.blocking) - Number(!!a.blocking) || a.due.localeCompare(b.due));
  const lines = ranked.map((i) => {
    const promised = [...i.promises].sort().at(-1);
    const holding = (facts.stage === 'escalate' || facts.directException) && i.stage === 'escalate' && i.blocking;
    const said = ai.notes.find((n) => n.itemId === i.id)?.note.replace(/\s+/g, ' ').trim();
    // A missed promise is already stated on the line.
    const note = said && !PRIVATE_NOTE.test(said) && !(i.promises.length && /promis/i.test(said)) && said;
    const late = overdueBy(facts, i.due);
    const missed = !gentle && promised && promised < facts.today;
    return [`- ${i.title} (${i.project}): due ${longDate(i.due)}.`, !gentle && late > 0 && `${late} ${late === 1 ? 'day' : 'days'} overdue.`,
      promised && `Promised for ${longDate(promised)}${missed ? ', not yet received' : ''}.`, holding && `Holding up: ${i.blocking}.`, note].filter(Boolean).join(' ');
  });
  const heading = gentle ? 'Still to come:' : facts.stage === 'firm' ? 'Now overdue:'
    : facts.items.some((i) => i.blocking) ? 'Overdue and holding up work:' : 'Overdue and now escalated:';
  const said = `${ai.opening} ${ai.closing}`;
  const copied = facts.ccName && !(said.includes(facts.ccName) && /\b(cop(y|ied|ying)|cc)\b/i.test(said)) ? `I have copied ${facts.ccName}.\n\n` : '';
  const what = facts.items.length === 1 ? `${facts.items[0].title} (${facts.items[0].project})` : `${facts.items.length} items, ${[...new Set(facts.items.map((i) => i.project))].join(', ')}`;
  return {
    subject: `${SUBJECT[facts.stage]}: ${what}`,
    body: `${opening(facts, ai.opening, ai.closing)}\n\n${heading}\n${lines.join('\n')}\n\n${copied}${polite(ai.closing)}\n\nThanks,\n${facts.sender.split(' ')[0]}`,
    itemIds: facts.items.map((i) => i.id),
  };
}

/** A fill-in-the-blanks outline for when AI is unavailable. It is always labelled as not AI written. */
export function outlineDraft(facts: DraftFacts): Draft {
  return composeDraft(facts, {
    opening: '',
    closing: facts.stage === 'friendly' && !facts.directException ? 'Could you send these over when you can?' : 'Please reply with an expected delivery date for each.',
    notes: [],
  });
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SIGN_OFF_LINES = 3;
const closingLines = (body: string) => body.split('\n').filter((l) => l.trim()).slice(-SIGN_OFF_LINES).join(' ');

/** Changes the name in the sign-off only, so a greeting or item text that shares it is left alone. */
export function resign(body: string, from: string, to: string) {
  const lines = body.split('\n');
  for (let i = lines.length - 1, seen = 0; i >= 0 && seen < SIGN_OFF_LINES; i--) {
    if (!lines[i].trim()) continue;
    seen++;
    lines[i] = lines[i].replaceAll(from, to).replace(new RegExp(`\\b${escape(from.split(' ')[0])}\\b`, 'g'), to.split(' ')[0]);
  }
  return lines.join('\n');
}

/** Deterministic checks of the wording against the register. They cover facts, not tone. */
export function validateDraft(facts: DraftFacts, draft: Draft): Finding[] {
  const out: Finding[] = [];
  const error = (message: string, itemId?: string) => out.push({ level: 'error', message, itemId });
  const warn = (message: string) => out.push({ level: 'warning', message });
  const text = `${draft.subject}\n${draft.body}`;
  const lower = text.toLowerCase();

  if (!facts.items.some((i) => i.blocking) && /\b(before (we|work) can|waiting\b[^.\n]{0,60}\bto|so (that )?we can) (start|begin|proceed|commence)\b|holding (up|back)/.test(lower))
    warn('The email says work is waiting on this, but the register records nothing waiting on it.');

  const wanted = facts.items.map((i) => i.id);
  for (const id of wanted) if (!draft.itemIds.includes(id)) error(`${id} is due for a reminder but is not covered.`, id);
  for (const id of draft.itemIds) if (!wanted.includes(id)) error(`${id} should not be in this email.`, id);
  for (const id of facts.allItemIds) if (!wanted.includes(id) && new RegExp(`\\b${escape(id)}\\b`).test(text)) error(`${id} is mentioned but should not be in this email.`, id);

  const written = findDates(text);
  const same = (d: (typeof written)[number], iso: string) => d.month === +iso.slice(5, 7) && d.day === +iso.slice(8, 10) && (d.year === null || d.year === +iso.slice(0, 4));

  // Each date must sit on the same line as the item it belongs to, so two deadlines cannot be swapped unnoticed.
  const words = (s: string) => (s.toLowerCase().match(/[a-z0-9-]{4,}/g) ?? []).map((w) => w.replace(/s$/, ''));
  const mentioned = (line: string) => {
    let l = line.toLowerCase();
    for (const i of facts.items) if (i.blocking) l = l.replaceAll(`holding up: ${i.blocking.toLowerCase()}`, ' ');
    const full = facts.items.filter((i) => l.includes(i.title.toLowerCase()));
    // Two documents with the same name are told apart by the project written beside them.
    if (full.length > 1) { const here = full.filter((i) => line.toLowerCase().includes(i.project.toLowerCase())); return here.length ? here : full; }
    if (full.length) return full;
    return facts.items.filter((item) => {
      const others = new Set(facts.items.filter((i) => i !== item).flatMap((i) => words(i.title)));
      return words(item.title).some((w) => !others.has(w) && l.includes(w));
    });
  };
  const dated = new Set<string>();
  for (const line of text.split('\n')) {
    const dates = findDates(line).filter((d) => !same(d, facts.today));
    if (!dates.length) continue;
    const named = mentioned(line);
    if (named.length !== 1) {
      error(`Put each item and its date on the same line: "${dates[0].match}" is on a line with ${named.length ? 'more than one item' : 'no item'}.`);
      continue;
    }
    const [item] = named;
    let from = 0;
    for (const d of dates) {
      const at = line.indexOf(d.match, from);
      from = at + d.match.length;
      // The nearest "due" or "promised" before a date says what the sentence claims it is.
      const claim = line.slice(0, at).match(/\b(due|promis\w*)\b(?!.*\b(?:due|promis\w*)\b)/i)?.[1].toLowerCase();
      const isDue = same(d, item.due), isPromise = item.promises.some((p) => same(d, p));
      if (claim === 'due' ? !isDue : claim ? !isPromise : !isDue && !isPromise)
        error(`${item.id}, ${item.title}: "${d.match}" is not ${claim === 'due' ? 'its due date' : claim ? 'a date it was promised for' : 'its date'}. The register says due ${longDate(item.due)}.`, item.id);
      else if (isDue) dated.add(item.id);
    }
  }
  for (const item of facts.items)
    if (!dated.has(item.id)) error(`${item.id}: "${item.title}" needs its original due date, ${longDate(item.due)}, on the same line.`, item.id);

  if (!closingLines(draft.body).includes(facts.sender.split(' ')[0])) error(`The email is not signed by ${facts.sender}.`);

  // Outside the register's own wording, any new time limit or threat is something the email made up.
  let prose = draft.subject + '\n' + draft.body;
  for (const i of facts.items) for (const own of [i.title, i.blocking]) if (own) prose = prose.replaceAll(own, ' ');
  const invented = prose.match(/\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|tonight|noon|midnight|holidays|(?:within|in) (?:the next )?(?:\d+|one|two|three|four|five|six|seven|ten|a few) (?:business |working )?(?:hours?|days?|weeks?)|\d{1,2}\/\d{1,2}|terminat\w*|penalt\w*|legal action|withh[eo]ld\w*|back ?charge\w*)\b/i);
  if (invented) error(`"${invented[0]}" is a time limit or consequence the register does not give.`);

  const recalled = prose.match(/\b(as (we )?(discussed|agreed|mentioned)|we (discussed|spoke|agreed|talked)|(our|the) (last |recent )?(call|meeting|conversation))\b/i);
  if (recalled) error(`"${recalled[0]}" refers to a conversation the register does not record.`);

  // A demand about timing is a deadline nobody set. Words that only press are left for the manager to judge.
  const demanded = prose.match(/\b(immediately|right away|without (further |any )?delay|(by|before) (the )?(close of business|end of (the |today|the day|business))|by (cob|eod|today)\b|by the end of today|first thing( tomorrow| in the morning)?|no later than \w+)/i);
  if (demanded) error(`"${demanded[0]}" is a deadline the register does not give.`);
  const pressed = prose.match(/\b(as soon as possible|asap|urgent(ly)?|as a (matter of )?priority|top priority)\b/i);
  if (pressed) warn(`"${pressed[0]}" adds pressure the register does not state. Keep it only if you mean it.`);

  const projects = new Set(facts.items.map((i) => i.project));
  for (const p of facts.allProjects) if (!projects.has(p) && lower.includes(p.toLowerCase())) error(`${p} has nothing outstanding in this email.`);
  for (const p of projects) if (!lower.includes(p.toLowerCase())) warn(`${p} is not named.`);

  const relative = text.match(/\b(?:by|before|no later than)\s+(?:(?:this|next)\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|week|month|(?:the )?end of (?:the )?(?:day|week|month|year))\b|\b(?:eod|eow|within \d+ (?:hours|days|weeks))\b/i);
  if (relative) error(`"${relative[0]}" sets a deadline the register does not give.`);

  if (facts.stage === 'escalate' || facts.directException)
    for (const i of facts.items)
      if (i.stage === 'escalate' && i.blocking && !lower.includes(i.blocking.toLowerCase())) error(`${i.id}: say that it is holding up "${i.blocking}".`, i.id);

  for (const address of text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [])
    if (address !== facts.ccEmail) error(`${address} is an address the email should not contain.`);
  if (!facts.ccEmail && /\b(cc['’]?(?:d|ed|ing)?|copying|copied|looping in)\b/i.test(draft.body)) error('The email says someone is copied, but nobody is.');
  if (!draft.body.includes(facts.recipient.split(' ')[0])) warn('The recipient is not greeted by name.');

  let rest = text;
  for (const d of written) rest = rest.replace(d.match, ' ');
  const source = facts.items.map((i) => `${i.title} ${i.notes ?? ''} ${i.blocking ?? ''} ${i.id} ${i.project} ${overdueBy(facts, i.due)}`).join(' ') + ` ${facts.items.length}`;
  for (const n of new Set(rest.match(/\d+(?:[.,]\d+)*/g) ?? [])) if (!source.includes(n)) warn(`The number ${n} does not come from the register.`);
  return out;
}
