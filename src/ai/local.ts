import { findDates, isoDate } from '@/domain/dates';
import type { Provider } from './provider';
import type { ReplyItem, Suggestion } from './replies';

/**
 * The zero-setup demo "model": a naive Bayes intent classifier for replies and fixed wording for emails.
 * It is not a language model and is far weaker than one. Use Groq for real work.
 */
const TRAINING: Record<string, string[]> = {
  claimed_delivered: ['i have attached the file', 'please find attached', 'sent it yesterday', 'emailed you the report', 'uploaded this morning', 'it is in your inbox', 'delivered the drawings', 'enclosed is the document', 'went out today'],
  promised_date: ['you will have it on monday', 'we will send it by', 'expect it on', 'will follow on', 'will deliver by', 'ready for you on', 'should reach you by'],
  conditional_date: ['if the client approves', 'provided we get the survey', 'as long as the permit arrives', 'assuming the board signs', 'depending on the results', 'unless something changes'],
  delayed: ['not ready yet', 'still working on it', 'we are delayed', 'have not finished', 'is not written', 'waiting on a stamp', 'preliminary only final to come', 'behind schedule', 'no progress', 'not attached'],
  withdrawn: ['please ignore that', 'that was the wrong version', 'attachment was dropped', 'it failed to send', 'i will resend', 'disregard my last note', 'superseded revision'],
  no_change: ['thanks for your note', 'nothing has changed', 'no update', 'no files were sent', 'please close everything', 'copy my manager', 'have a good holiday'],
};

const tokens = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
const counts = Object.entries(TRAINING).map(([label, phrases]) => {
  const words = new Map<string, number>();
  for (const w of phrases.flatMap(tokens)) words.set(w, (words.get(w) ?? 0) + 1);
  return { label, words, total: [...words.values()].reduce((a, b) => a + b, 0) };
});
const vocabulary = new Set(counts.flatMap((c) => [...c.words.keys()])).size;

export function classify(clause: string) {
  const words = tokens(clause);
  const rank = counts.map((c) => ({ label: c.label, score: words.reduce((n, w) => n + Math.log(((c.words.get(w) ?? 0) + 1) / (c.total + vocabulary)), 0) }));
  return rank.sort((a, b) => b.score - a.score)[0].label as Suggestion['action'];
}

const stem = (s: string) => (s.toLowerCase().match(/[a-z0-9-]{4,}/g) ?? []).map((w) => w.replace(/s$/, ''));
function named(clause: string, items: ReplyItem[]) {
  const said = new Set(stem(clause));
  const hits = items.map((i) => {
    const others = new Set(items.filter((o) => o !== i).flatMap((o) => stem(o.title + ' ' + o.project)));
    return { id: i.id, n: stem(i.title + ' ' + i.project).filter((w) => w !== 'project' && !others.has(w) && said.has(w)).length };
  }).filter((h) => h.n);
  return hits.sort((a, b) => b.n - a.n)[0]?.id ?? null;
}

function read({ message, openItems, today }: { message: string; openItems: ReplyItem[]; today: string }) {
  const clauses = message.split(/(?<=[.!?;])\s+(?=\S)|,\s+but\s+/).map((c) => c.trim()).filter(Boolean);
  // A later sentence that takes something back, or says it is not done, casts doubt on earlier claims.
  const retracted = /\b(not done|not finished|dropped|resend|wrong|ignore|disregard|preliminary|failed)\b/i.test(message);
  const found = clauses.flatMap((quote) => {
    const itemId = named(quote, openItems);
    let action = classify(quote);
    const negated = /\b(not|never|haven['’]?t|hasn['’]?t|isn['’]?t|no)\b/i.test(quote);
    if (action === 'claimed_delivered' && (negated || /\bwill\b/i.test(quote))) action = negated ? 'delayed' : 'date_unclear';
    const date = findDates(quote)[0];
    const proposedDate = date ? isoDate(date.year ?? +today.slice(0, 4) + (`${date.month}`.padStart(2, '0') + `-${`${date.day}`.padStart(2, '0')}` < today.slice(5) ? 1 : 0), date.month, date.day) : null;
    // Deliveries need the sender to say they sent it, in so many words. Anything less is a question.
    if (action === 'claimed_delivered' && (retracted || !/\b(attached|attaching|sent|emailed|uploaded|enclosed)\b/i.test(quote))) action = 'needs_clarification';
    if (action === 'promised_date' && !proposedDate) action = 'date_unclear';
    if (action === 'no_change' || (!itemId && action === 'delayed')) return [];
    return [{ itemId, action: itemId ? action : ('needs_clarification' as const), quote, dateExpression: date?.match ?? null,
      proposedDate: action === 'promised_date' || action === 'conditional_date' ? proposedDate : null, uncertainty: null, explanation: 'Read by the local demo classifier.' }];
  });
  return { suggestions: found.length ? found : [{ itemId: null, action: 'no_change' as const, quote: clauses[0], dateExpression: null, proposedDate: null, uncertainty: null, explanation: 'No change found.' }] };
}

function write(f: { recipient: string; partyType: string; stage: string; directException: boolean }) {
  const first = f.recipient.split(' ')[0];
  const formal = f.partyType === 'Municipality' || f.partyType === 'Agency' || f.partyType === 'Legal';
  const lead = f.stage === 'friendly' && !f.directException ? 'Hope your week is going well. A quick note from me.' : f.stage === 'escalate' ? 'I need your help getting these moving.' : 'I am following up on work that is past due.';
  const ask = f.stage === 'friendly' && !f.directException ? (formal ? 'We would be grateful if you could send these when you are able.' : 'Could you send these over when you can?')
    : formal ? 'Please confirm an expected delivery date for each.' : 'Can you give me a delivery date for each?';
  return { opening: `${formal ? 'Dear' : 'Hi'} ${first},\n\n${lead}`, closing: ask, notes: [] };
}

export function local(): Provider {
  return {
    name: 'local-demo', model: 'local demo (classifier and templates)',
    async complete({ name, user, schema }) {
      const input = JSON.parse(user);
      return { data: schema.parse(name === 'reminder_email' ? write(input) : read(input)), model: this.model, provider: this.name, retries: 0 };
    },
  };
}
