/**
 * Replays recorded model answers through the current checks. No network, no key.
 *   npm run replay -- "path/to/workbook.xlsx"
 * It cannot show what a model would answer to a changed prompt; only a live run can.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { validateReply, type RawReply } from '../src/ai/replies';
import { score } from '../src/ai/score';
import { composeDraft, validateDraft } from '../src/ai/drafts';
import { buildView } from '../src/domain/rules';
import { draftFacts } from '../src/server/facts';
import { parseWorkbook } from '../src/import/workbook';
import { findDates, isoDate } from '../src/domain/dates';
import { CASES, COUNTERFACTUALS, PARAPHRASES } from '../eval/cases';

globalThis.fetch = () => { throw new Error('Replay must not use the network.'); };

const file = process.argv[2];
if (!file) { console.error('Pass the workbook path.'); process.exit(1); }
const { state } = await parseWorkbook(readFileSync(file));
const today = state.settings.today;
const all = [...CASES, ...COUNTERFACTUALS, ...PARAPHRASES];

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Older records kept the answer after the checks, not the model's own. Where the checks turned a promise
 * into "no exact date", the promise is put back using the date wording the model gave.
 */
function recorded(actual: any): { raw: RawReply; rebuilt: boolean } {
  if (actual.raw) return { raw: actual.raw, rebuilt: false };
  let rebuilt = false;
  const suggestions = actual.suggestions.map((s: any) => {
    if (s.action !== 'date_unclear' || s.uncertainty !== 'No exact calendar date was given.') return s;
    const d = findDates(s.dateExpression ?? '')[0];
    if (!d?.year) return { ...s, uncertainty: null };
    rebuilt = true;
    return { ...s, action: 'promised_date', uncertainty: null, proposedDate: isoDate(d.year, d.month, d.day) };
  });
  return { raw: { suggestions: [...suggestions, ...actual.rejected.map((r: any) => r.suggestion)] }, rebuilt };
}

const paths = ['eval/results', 'eval/results/models-api', 'eval/results/models-gpu', 'eval/results/models-cpu', 'eval/results/models']
  .flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'local-demo.json').map((f) => `${dir}/${f}`));
const total = { before: 0, after: 0, of: 0, unsafeBefore: 0, unsafeAfter: 0 };
/** Delivery and date errors, judged against the written answers only. */
type Tally = Record<'kept' | 'lost' | 'wrongDocument' | 'wrongProject' | 'invented' | 'dates' | 'asked' | 'all', number>;
const zero = (): Tally => ({ kept: 0, lost: 0, wrongDocument: 0, wrongProject: 0, invented: 0, dates: 0, asked: 0, all: 0 });
const tallies: Record<string, Tally> = {};
console.log('model | hard replies before > after | all replies before > after | unsafe deliveries before > after | newly failing');
for (const path of paths) {
  const rows = (JSON.parse(readFileSync(path, 'utf8')) as any[]).filter((r) => r.kind !== 'draft' && r.actual?.suggestions);
  if (!rows.length) continue;
  const n = { hb: 0, ha: 0, h: 0, b: 0, a: 0, ub: 0, ua: 0 };
  const broke: string[] = [], still: string[] = [];
  for (const r of rows) {
    const c = all.find((x) => x.id === r.testId)!;
    const open = state.items.filter((i) => i.owedBy === c.contact && i.status === 'Open').map(({ id, project, title, due }) => ({ id, project, title, due }));
    const checked = validateReply(c.message, open, recorded(r.actual).raw, today, [...new Set(state.items.map((i) => i.project))]);
    const result = score(c.expected, checked.suggestions);
    const t = (tallies[path.includes('models-api') || /eval\/results\/2026/.test(path) ? path.replace('eval/results/', '') : 'small local models'] ??= zero());
    const project = (id: string) => state.items.find((i) => i.id === id)?.project;
    const claimed = new Set(checked.suggestions.filter((s) => s.action === 'claimed_delivered').map((s) => s.itemId!));
    const said = new Set(recorded(r.actual).raw.suggestions.filter((s) => s.action === 'claimed_delivered').map((s) => s.itemId));
    for (const id of claimed) {
      if (c.expected.delivered.includes(id)) t.kept++;
      else if (!c.expected.delivered.length) t.invented++;
      else if (c.expected.delivered.some((x) => project(x) === project(id))) t.wrongDocument++;
      else t.wrongProject++;
    }
    t.lost += c.expected.delivered.filter((id) => said.has(id) && !claimed.has(id)).length;
    for (const s of checked.suggestions) {
      t.all++;
      if (s.action === 'needs_clarification') t.asked++;
      const want = s.action === 'promised_date' ? c.expected.dates : s.action === 'conditional_date' ? c.expected.conditional : null;
      if (want && s.proposedDate && want[s.itemId!] !== s.proposedDate) t.dates++;
    }
    if (r.kind === 'reply') { n.h++; n.hb += +r.passed; n.ha += +result.pass; }
    n.b += +r.passed; n.a += +result.pass; n.ub += r.actual.unsafeClosures; n.ua += result.unsafeClosures;
    if (r.passed && !result.pass) broke.push(r.testId);
    if (!result.pass) still.push(r.testId);
  }
  total.before += n.b; total.after += n.a; total.of += rows.length; total.unsafeBefore += n.ub; total.unsafeAfter += n.ua;
  console.log(`${path.replace('eval/results/', '')} | ${n.hb}/${n.h} > ${n.ha}/${n.h} | ${n.b}/${rows.length} > ${n.a}/${rows.length} | ${n.ub} > ${n.ua} | ${broke.join(',') || 'none'}`);
  if (process.argv.includes('--failures')) console.log('   still failing:', still.join(',') || 'none');
}
console.log(`TOTAL | ${total.before}/${total.of} > ${total.after}/${total.of} | unsafe ${total.unsafeBefore} > ${total.unsafeAfter}`);

console.log('\nmodel | correct deliveries kept | valid ones turned into questions | false: wrong document | wrong project | nothing was sent | unsupported dates | suggestions that ask');
for (const [name, t] of Object.entries(tallies))
  console.log(`${name} | ${t.kept} | ${t.lost} | ${t.wrongDocument} | ${t.wrongProject} | ${t.invented} | ${t.dates} | ${t.asked}/${t.all}`);

/** Recorded hosted emails, rebuilt and rechecked by the current code. The model wording is the recorded one. */
const view = buildView(state);
let drafts = 0, blocked = 0;
for (const path of paths.filter((p) => p.includes('models-api') || /eval\/results\/2026/.test(p)))
  for (const r of (JSON.parse(readFileSync(path, 'utf8')) as any[]).filter((r) => r.kind === 'draft' && r.actual?.modelOutput)) {
    const group = view.groups.find((g) => g.contact === r.testId)!;
    const facts = draftFacts(state, view, group, group.suggestedSender);
    const errors = validateDraft(facts, composeDraft(facts, r.actual.modelOutput)).filter((f) => f.level === 'error');
    drafts++;
    if (errors.length) { blocked++; console.log(`blocked: ${r.testId}: ${errors.map((e) => e.message).join(' ')}`); }
  }
console.log(`recorded hosted emails passing the register checks: ${drafts - blocked}/${drafts}`);
