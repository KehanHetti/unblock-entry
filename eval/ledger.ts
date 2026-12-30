/* eslint-disable @typescript-eslint/no-explicit-any -- evaluation script */
/**
 * Case-by-case regression ledger over recorded model answers. No inference, no network.
 *   npx tsx eval/ledger.ts save      writes the current results as the accepted ones
 *   npx tsx eval/ledger.ts           compares the current code with the accepted ones
 * A candidate is refused if any case stops passing, any correct reading of any document is lost, or any false one is added.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { validateReply, type Suggestion } from '../src/ai/replies';
import { expected, score, type Expected } from '../src/ai/score';
import { CASES, COUNTERFACTUALS, PARAPHRASES } from './cases';

globalThis.fetch = () => { throw new Error('The ledger must not use the network.'); };
const load = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

/** Right and wrong readings, one per document and kind. */
function readings(want: Expected, got: Suggestion[]) {
  const truth = new Set([...want.delivered.map((i) => `${i} delivered`), ...Object.entries(want.dates).map(([i, d]) => `${i} date ${d}`),
    ...Object.entries(want.conditional).map(([i, d]) => `${i} conditional ${d}`), ...want.withdrawn.map((i) => `${i} withdrawn`), ...want.pending.map((i) => `${i} pending`)]);
  const kind: Partial<Record<Suggestion['action'], string>> = { claimed_delivered: 'delivered', promised_date: 'date', conditional_date: 'conditional', withdrawn: 'withdrawn', delayed: 'pending', date_unclear: 'pending' };
  const said = got.flatMap((s) => (s.itemId && kind[s.action] ? [`${s.itemId} ${kind[s.action]}${/date|conditional/.test(kind[s.action]!) ? ` ${s.proposedDate}` : ''}`] : []));
  const ok = [...new Set(said.filter((s) => truth.has(s)))];
  // "Still to come" for a document that has a date is weak but harmless; every other unexpected reading is wrong.
  // "Still to come" is forgiven only for a document that is owed a date.
  const dated = new Set([...Object.keys(want.dates), ...Object.keys(want.conditional)]);
  const bad = [...new Set(said.filter((s) => !truth.has(s) && !(s.endsWith(' pending') && dated.has(s.split(' ')[0]))))];
  return { ok, bad, wanted: truth.size };
}

type Entry = { pass: boolean; ok: string[]; bad: string[]; asked: boolean };
const rows: Record<string, Entry> = {};
const totals = { cases: 0, exact: 0, wanted: 0, right: 0, wrong: 0, deliveries: 0, delivered: 0, falseDeliveries: 0, dates: 0, dated: 0, multi: 0, multiExact: 0, askWanted: 0, asked: 0 };
const add = (key: string, want: Expected, got: Suggestion[]) => {
  const s = score(want, got), r = readings(want, got);
  rows[key] = { pass: s.pass, ok: r.ok, bad: r.bad, asked: want.ask && s.checks.clarification };
  totals.cases++; totals.exact += +s.pass; totals.wanted += r.wanted; totals.right += r.ok.length; totals.wrong += r.bad.length;
  totals.deliveries += want.delivered.length; totals.delivered += r.ok.filter((x) => x.endsWith(' delivered')).length;
  totals.falseDeliveries += r.bad.filter((x) => x.endsWith(' delivered')).length;
  totals.dates += Object.keys({ ...want.dates, ...want.conditional }).length; totals.dated += r.ok.filter((x) => / (date|conditional) /.test(x)).length;
  if (r.wanted > 1) { totals.multi++; totals.multiExact += +s.pass; }
  if (want.ask) { totals.askWanted++; totals.asked += +s.checks.clarification; }
};

/** Unfamiliar sets recorded from the local model. A raw file may be named on the command line to try other answers. */
for (const [set, file] of [['unseen', process.env.UNSEEN ?? 'results.json'], ['blind2', process.env.BLIND2 ?? 'raw.json'], ['final3', process.env.FINAL3 ?? 'raw.json']]) {
  const [reg, cases, rec] = [load(`eval/${set}/register.json`), load(`eval/${set}/cases.json`), load(`eval/${set}/${file}`)];
  const projects = [...new Set<string>(reg.items.map((i: any) => i.project))];
  for (const c of cases) {
    const r = (rec.results ?? rec.replies).find((x: any) => x.id === c.id);
    const items = reg.items.filter((i: any) => i.contact === c.contact);
    if (!r.raw) { add(`${set}/${c.id}`, expected(c.expected), []); continue; }
    add(`${set}/${c.id}`, expected(c.expected), validateReply(c.message, items, { suggestions: r.raw }, reg.today, projects).suggestions);
  }
}

/** Every recorded answer to the development cases, hosted and local. */
const book = process.env.WORKBOOK ?? 'references/Project 1/Project 1 sample data.xlsx';
if (existsSync(book)) {
  const { parseWorkbook } = await import('../src/import/workbook');
  const { state } = await parseWorkbook(readFileSync(book));
  const all = [...CASES, ...COUNTERFACTUALS, ...PARAPHRASES];
  const projects = [...new Set(state.items.map((i) => i.project))];
  const dirs = ['eval/results', ...readdirSync('eval/results', { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `eval/results/${e.name}`)];
  for (const path of dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => `${d}/${f}`)))
    for (const r of (load(path) as any[]).filter?.((r) => r.kind !== 'draft' && r.actual?.raw) ?? []) {
      const c = all.find((x) => x.id === r.testId);
      if (!c) continue;
      const items = state.items.filter((i) => i.owedBy === c.contact && i.status === 'Open').map((i) => ({ id: i.id, project: i.project, title: i.title, due: i.due }));
      add(`${path.slice(13)}/${c.id}`, c.expected, validateReply(c.message, items, r.actual.raw, state.settings.today, projects).suggestions);
    }
}

console.log(JSON.stringify(totals));
const LEDGER = 'eval/ledger.json';
if (process.argv.includes('save') || !existsSync(LEDGER)) writeFileSync(LEDGER, JSON.stringify({ totals, rows }, null, 1));
else {
  const before = load(LEDGER).rows as Record<string, Entry>;
  let regressions = 0, gains = 0;
  for (const [key, was] of Object.entries(before)) {
    const now = rows[key];
    if (!now) { regressions++; console.log('REGRESSION', key, 'no longer scored'); continue; }
    const lost = [was.pass && !now.pass && 'stopped passing', ...was.ok.filter((x) => !now.ok.includes(x)).map((x) => `lost ${x}`), ...now.bad.filter((x) => !was.bad.includes(x)).map((x) => `new wrong ${x}`), was.asked && !now.asked && 'stopped asking'].filter(Boolean);
    if (lost.length) { regressions++; console.log('REGRESSION', key, lost.join('; ')); }
    else if ((!was.pass && now.pass) || now.ok.length > was.ok.length || now.bad.length < was.bad.length) gains++;
  }
  console.log(`cases improved: ${gains}, cases regressed: ${regressions}`);
  if (regressions) process.exitCode = 1;
}
