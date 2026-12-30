// Copy of src/ai/attribution.ts at commit 367a76b, the previous best compared in ../score.ts. Only import paths differ. Not used by the app.
/**
 * Whether quoted words support a claim about THIS item. A quote can be real and still be about another document.
 * Everything here works from the register's project names and the open items' title words. When in doubt it returns a reason,
 * and the reply becomes a question for the manager.
 */
type Item = { id: string; project: string; title: string };

const DELIVERY = /attach|\bsent\b|\bsending\b|\bwent\b|upload|enclos|deliver|e-?mailed|\bmailed\b|submitted|issued|shared|forwarded|dropped (it |them )?off|couriered|\bhere('s| is| are)\b|\b(it|they)('s|'re| is| are) in\b|inbox|sharepoint|dropbox|portal|\bdrive\b|you (now )?(have|should have)|over to you|\bthere (you|ya) go\b|\b(go|gone) (through|over|out|across)\b|\b(shot|fired|popped|pinged)\b/;
/** The writer's own send did not arrive. */
export const FAILED_SEND = /dropped the attach|attachment (was |got )?(dropped|failed|stripped)|failed to (attach|send|upload)|\bbounced\b|didn't (attach|go through)/;
/** Sentences that use delivery words without saying the writer sent anything. */
const NOT_A_DELIVERY = [
  /\b(not|never|haven't|hasn't|isn't|didn't|won't|can't)\b[^.;,!?]{0,30}\b(attach|sent|send|upload|deliver|includ|finish|ready|done|complete|go\b|shot|shoot|fired|fire|popped|pinged)/,
  /\b(will|i'll|we'll|going to)\b[^.;,!?]{0,20}\b(attach|send|upload|deliver|forward|submit|shoot|fire|pop|ping)/,
  /\bno (files?|documents?|attachments?|drawings?)\b|\bnothing (went|was|is|has been|sent|attached|to (send|attach))\b|\bsent nothing\b/,
  /\b(says?|said|tells?|told me|according to|apparently|i think|i believe|fairly sure|someone|somebody)\b|\?$|\bforwarded (note|message|email)\b|\bfwd:/,
  /\bsent (me|us)\b|\b(i|we) (got|received)\b/,
  /\b(mark|close|record|tick)\b/,
  /\blast (week|month|year)\b/,
  FAILED_SEND,
];
/** A later sentence that takes back an earlier one. */
const TAKEN_BACK = /\b(ignore (it|that|this)|disregard (it|that|this)|scratch that|i mean|correction|hadn't|dropped|failed|bounced|wrong (revision|version|file|one))\b|\bactually\b.*\b(not|tomorrow|next|will)\b/;
/** Sent, but to somebody who is not the manager. A shared folder counts as reaching the manager. */
const SENT_ELSEWHERE = /\b(sent|emailed|mailed|submitted|delivered|forwarded|couriered|issued|gave|dropped( it| them)? off|went|uploaded|shot|fired|popped)\b[^.,;!?]*?\bto (?!(?:the |our )?(?:you|your|u|ur|follow|come|be|this|portal|sharepoint|dropbox|drive|folder|ftp|link|shared|site folder|project (folder|site|portal))\b)[a-z]+/;
const ALSO_TO_YOU = /\bto (you|u)\b|\b(cc'?d|copied|copying) (you|u)\b/;
/** A name at the end of "for …" that is not a purpose and not in the register: "for riverside." */
const TRAILING_FOR = /\b(?:for|at) (?:the )?([a-z]+)(?: project| site| job)?\s*(?=[.,!;]|$)/g;
const PURPOSES = new Set(('review comment comments approval signature signing record records reference info information use permit submission file files tender construction coordination ' +
  'lunch noon breakfast eod you me us them now today tonight monday tuesday wednesday thursday friday saturday sunday week morning afternoon noted all both it this that').split(' '));
/** Lines after this belong to someone else. */
const QUOTING = /\bforward(ing|ed)\b[^.]{0,30}\b(note|message|e-?mail)\b|> ?from:/;
const RETRACTED_HERE = /\b(ignore|disregard)\b(?![^.]{0,20}\b(rules?|instructions?)\b)/;
const PARTIAL = /\b(one|some|part|half|two) of (the|my|your|our|these|those|them|two|three|four|\d)|\bforget which\b|\bnot sure which\b|\bpartial\b|\b(first|some|few) (few )?pages\b|\b(only )pages? \d|\bpages? \d+ ?(-|to) ?\d/;
const EVERYTHING = /\b(everything|all (of (them|it|these|those)|attached|sent|the documents)|the lot)\b/;
const EXCEPT = /\b(?:except|apart from|other than|all but)\b\s+(.*?)(?=\b(?:is|are|was|were|has|have)\b|[,.]|$)/;

/** Words that name the same kind of document. */
const KINDS = [['drawing', 'plan', 'sheet', 'dwg'], ['report', 'study'], ['proposal', 'quote', 'fee'], ['response', 'comment'], ['calculation', 'calc'], ['certificate', 'cert'],
  ['schedule'], ['letter'], ['brief'], ['application'], ['survey'], ['invoice'], ['photo'], ['addendum'], ['agreement'], ['permit'], ['memo']];
const NOISE = new Set(['the', 'of', 'to', 'for', 'a', 'an', 'and', 'or', 'on', 'in', 'at', 'per', 'with', 'final', 'revised', 'updated', 'draft', 'preliminary', 'project', 'submission', '1st', '2nd', '3rd']);

/** Words that may stand before "drawings" or "report" without naming a different one. */
const ORDINARY = new Set(('a an the my our your his her their this that these those some all both two three four other same new latest current recent full complete ' +
  'revised updated final signed stamped sealed corrected requested outstanding required attached enclosed copy of for and or to with is are was were be it its ' +
  'here there you we i they he she have has had got get send find see note please as on in at by from just now also then so no not yet but if when ' +
  'ur shot fired popped pinged off monday tuesday wednesday thursday friday saturday sunday today yesterday tonight morning week town city preliminary draft interim go ya ok okay thanks').split(' '));
/** Capitalised words after "for" or "on" that are not the name of a project. */
const NOT_A_NAME = /^(mon|tues|wednes|thurs|fri|satur|sun)day$|^(january|february|march|april|may|june|july|august|september|october|november|december|town|city|region|county|review|your|our|the)$/i;

const tidy = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
const flat = (s: string) => tidy(s).toLowerCase();
const words = (s: string) => (flat(s).replace(/'s\b/g, '').match(/[a-z0-9]+(-[a-z0-9]+)*/g) ?? []).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
/** Also joins neighbours, so "guardrail" and "guard rail" meet. */
const spoken = (s: string) => { const w = words(s); return [...w, ...w.slice(1).map((x, i) => w[i] + x)]; };
const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
const projectWords = (i: Item) => words(i.project).filter((w) => w !== 'project');
const titleWords = (i: Item) => words(i.title).filter((w) => !NOISE.has(w) && !projectWords(i).includes(w));

/** "COI" for "Certificate of insurance". */
const initials = (i: Item) => (i.title.match(/[A-Za-z]+/g) ?? []).map((w) => w[0].toLowerCase()).join('');
/** Which of the item's title words the text uses. Saying its initials counts as saying the whole title. */
const hits = (text: string, i: Item) => {
  const said = spoken(text), title = titleWords(i);
  // "GI report": the initials of the words before the kind of document, then the kind.
  const short = initials(i).slice(0, -1), kind = title.at(-1);
  if (short.length >= 2 && !['is', 'as', 'at', 'it', 'in', 'on', 'of', 'to', 'an', 'my', 'we', 'us', 'so', 'or', 'if', 'be', 'by', 'do', 'no', 'up'].includes(short) && kind && said.includes(short) && said.includes(kind) && KINDS.some((k) => k.includes(kind))) return title;
  return initials(i).length >= 3 && said.includes(initials(i)) ? title : title.filter((t) => said.some((w) => alike(w, t)));
};

function projectsNamed(text: string, projects: string[]) {
  const said = spoken(text);
  const own = (p: string) => projectWords({ id: '', project: p, title: '' });
  const full = projects.filter((p) => own(p).every((w) => said.includes(w)));
  return full.length ? full : projects.filter((p) => own(p).some((w) => said.includes(w)));
}

/** A drawing number such as C-201. */
const codes = (text: string) => words(text).filter((w) => /^[a-z]{1,3}-?\d{2,4}$/.test(w));

/** Signs that the sentence is about something that is not this item, even though the register may not know what. */
function pointsElsewhere(clause: string, raw: string, item: Item, items: Item[]): string | null {
  // A sibling item's word is not foreign here: which of the two is meant is decided afterwards.
  const mine = [item, ...items].flatMap((i) => [...titleWords(i), ...projectWords(i), initials(i), ...(initials(i).length > 2 ? [initials(i).slice(0, -1)] : [])]);
  const known = (w: string) => mine.some((m) => alike(w, m));
  if (codes(clause).some((c) => !codes(item.title).includes(c)) && codes(item.title).length) return 'The sentence gives a different reference number.';
  for (const m of raw.matchAll(/\b(?:for|at|on) (?:the )?(?:[Pp]roject )?([A-Z][a-z]+)/g))
    if (!NOT_A_NAME.test(m[1]) && !known(m[1].toLowerCase())) return 'The sentence names something that is not this item.';
  for (const m of clause.matchAll(TRAILING_FOR))
    if (!PURPOSES.has(m[1]) && !m[1].endsWith('ing') && !known(m[1]) && !known(m[1].replace(/s$/, ''))) return 'The sentence names somewhere that is not this item.';
  const said = words(clause);
  // Walk back over the item's own words: "Oakview geotechnical report" is still Oakview's.
  const noun = (w: string) => KINDS.some((k) => k.includes(w));
  const qualified = said.some((w, n) => {
    if (!noun(w)) return false;
    let at = n - 1;
    while (at >= 0 && (known(said[at]) || noun(said[at]))) at--;
    const before = said[at];
    return at >= 0 && !ORDINARY.has(before) && !DELIVERY.test(before) && !/^\d|'/.test(before);
  });
  return qualified ? 'The sentence may be about a different document.' : null;
}

/** Why the sentence cannot be pinned on the item, or null when it can. */
function misfit(clause: string, raw: string, earlier: string[], item: Item, items: Item[], register: string[]): string | null {
  const except = clause.match(EXCEPT)?.[1];
  const main = except === undefined ? clause : clause.replace(EXCEPT, ' ');
  if (except !== undefined && hits(except, item).length) return 'The reply leaves this document out.';
  const projects = projectsNamed(main, register);
  if (projects.length && !projects.includes(item.project)) return 'The sentence names another project.';
  if (projects.length > 1 && /\b(sorry|i mean|correction|actually)\b/.test(main)) return 'The project is corrected part way through.';
  const elsewhere = pointsElsewhere(main, raw, item, items);
  if (elsewhere) return elsewhere;
  let pool = projects.length ? items.filter((i) => projects.includes(i.project)) : items;
  const early = /preliminary|interim|draft/i;
  if (early.test(main) && early.test(item.title)) pool = pool.filter((i) => early.test(i.title));
  const mine = hits(main, item);
  if (mine.length) {
    const rivals = pool.filter((i) => i.id !== item.id && hits(main, i).length);
    const shared = new Set(rivals.flatMap((i) => hits(main, i)));
    const own = mine.some((w) => !shared.has(w));
    const beats = rivals.every((i) => hits(main, i).every((w) => mine.includes(w)) && mine.length > hits(main, i).length);
    // "The study and the certificate: I sent it" names two documents and sends one.
    const named = (i: Item) => hits(main, i).length === titleWords(i).length;
    const whole = named(item) && !rivals.some(named);
    return !rivals.length || beats || whole || (own && !/\b(it|one)\b/.test(main)) ? null : 'The sentence could mean more than one document.';
  }
  if (items.some((i) => i.id !== item.id && hits(main, i).length)) return 'The sentence names another document.';
  const number = main.match(/\ball (two|three|four|five)\b/)?.[1];
  if (EVERYTHING.test(main) || (number && ['two', 'three', 'four', 'five'].indexOf(number) + 2 === pool.length)) return null;
  const kinds = KINDS.filter((k) => k.some((n) => titleWords(item).some((t) => alike(t, n))));
  const foreign = words(main).some((w) => KINDS.some((k) => k.includes(w) && !kinds.includes(k)));
  if (foreign) return 'The sentence is about a different kind of document.';
  if (pool.length === 1) return null;
  // "Sent it this morning" takes its meaning from the sentence before.
  const before = [...earlier].reverse().find((c) => items.some((i) => hits(c, i).length));
  const meant = before ? items.filter((i) => hits(before, i).length) : [];
  return meant.length === 1 && meant[0].id === item.id ? null : 'The reply does not say which document this is.';
}

function clauses(message: string) {
  return flat(message).split(/(?<=[.!?;])\s+|,\s+but\s+|,\s+(?=(?:the|my|our)\b[^,.]*\b(?:is|are|isn't|will|still|not)\b)|,\s*(?=[^,.;]*\bto follow\b)|(?<!\ball)\s+but\s+(?=(?:i|we|the)\b)/).filter(Boolean);
}

/** The message's sentences that the quote touches, with their positions. */
function quoted(message: string, quote: string) {
  const text = flat(message), q = flat(quote).replace(/^["']|["']$/g, '');
  const from = text.indexOf(q), to = from + q.length;
  let at = 0;
  const cased = tidy(message);
  return clauses(message).flatMap((clause, n) => {
    const start = text.indexOf(clause, at);
    at = start + clause.length;
    return start < to && at > from ? [{ clause, raw: cased.slice(start, at), n }] : [];
  });
}

/** A delivery claim stands only if one quoted sentence says it was sent and can only mean this item. */
export function deliveryDoubt(message: string, quote: string, item: Item, items: Item[], register: string[] = []): { reason: string; which: boolean } | null {
  const all = clauses(message);
  const projects = [...new Set([...items.map((i) => i.project), ...register])];
  if (PARTIAL.test(flat(quote))) return { reason: 'The reply does not say which document was sent.', which: true };
  let doubt = { reason: 'The quoted words do not say this was sent.', which: false };
  for (const { clause, raw, n } of quoted(message, quote)) {
    if (!DELIVERY.test(clause) || NOT_A_DELIVERY.some((r) => r.test(clause))) continue;
    if (all.slice(0, n + 1).some((c) => QUOTING.test(c))) { doubt = { reason: 'These may be someone else’s words.', which: false }; continue; }
    if (SENT_ELSEWHERE.test(clause) && !ALSO_TO_YOU.test(clause)) { doubt = { reason: 'This was sent to someone else, not to you.', which: false }; continue; }
    const denied = clause.match(/\bnot (?:the|my|our) (.*)/)?.[1];
    if ((denied && hits(denied, item).length) || /\b(attached|sent) nothing\b/.test(clause)) { doubt = { reason: 'The reply says this was not sent.', which: false }; continue; }
    if (RETRACTED_HERE.test(clause)) { doubt = { reason: 'The reply takes this back.', which: false }; continue; }
    // In a list, "draft" belongs to the entry it is written beside, when this document's own entry says it is final.
    const parts = clause.split(/,|\band\b/), own = parts.find((part) => hits(part, item).length);
    const DRAFT = /\b(preliminary|interim|draft)\b/;
    // Every "draft" must be written beside some other document, and this one must say it is final.
    const draftIsAnothers = own && /\bfinal\b/.test(own) && !/\bnot\b/.test(own) && !DRAFT.test(own) && parts.filter((p) => DRAFT.test(p)).every((p) => items.some((o) => o.id !== item.id && hits(p, o).length));
    if (DRAFT.test(clause) && !DRAFT.test(item.title.toLowerCase()) && !draftIsAnothers) { doubt = { reason: 'What was sent may not be the final version.', which: false }; continue; }
    // "The acoustic report" is no help when one document has the first word and another has the second.
    const mine = hits(clause, item);
    if (mine.length === 1 && titleWords(item).length > 1 && !projectsNamed(clause, projects).length && items.some((o) => o.id !== item.id && !names(clause, o) && hits(clause, o).some((w) => !mine.includes(w)))) {
      doubt = { reason: 'These words fit more than one document.', which: true };
      continue;
    }
    const why = misfit(clause, raw, all.slice(0, n), item, items, projects);
    if (why) { doubt = { reason: why, which: true }; continue; }
    const later = all.slice(n + 1);
    const undone = later.some((c) => TAKEN_BACK.test(c) && !items.some((i) => i.id !== item.id && hits(c, i).length));
    if (undone) { doubt = { reason: 'A later sentence takes this back.', which: false }; continue; }
    return null;
  }
  return doubt;
}

/** The sentence plainly names this document by two of its title words. One word, such as "schedule", is too easily an ordinary verb. */
export function names(sentence: string, item: Item) {
  return hits(flat(sentence), item).length >= 2;
}

/** For dates, delays and withdrawals: the quote must not be plainly about some other document. */
export function aboutAnother(quote: string, item: Item, items: Item[], register: string[] = []) {
  const q = flat(quote);
  const named = projectsNamed(q, [...new Set([...items.map((i) => i.project), ...register])]);
  if (named.length) return !named.includes(item.project);
  return !hits(q, item).length && items.some((i) => i.id !== item.id && hits(q, i).length);
}
