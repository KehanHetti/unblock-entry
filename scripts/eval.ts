import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { AIOutputError } from '../src/ai/provider';
import { provider } from '../src/ai/select';
import { local } from '../src/ai/local';
import { DRAFT_PROMPT_VERSION, composeDraft, validateDraft, writeDraft, type AiDraft } from '../src/ai/drafts';
import { readReply, REPLY_PROMPT_VERSION, validateReply, type Suggestion } from '../src/ai/replies';
import { score } from '../src/ai/score';
import { buildView } from '../src/domain/rules';
import { parseWorkbook } from '../src/import/workbook';
import { draftFacts } from '../src/server/facts';
import { connect } from '../src/db/client';
import { evaluations } from '../src/db/schema';
import { CASES, COUNTERFACTUALS, PARAPHRASES, type Case } from '../eval/cases';

const useLocal = process.argv.includes('--local');
// --out NAME writes eval/results/models/NAME.json and leaves the database alone (used to compare models).
const outAt = process.argv.indexOf('--out');
const out = outAt > 0 ? process.argv[outAt + 1] : null;
const file = process.argv.slice(2).find((a, i, all) => !a.startsWith('--') && !['--out', '--max-calls'].includes(all[i - 1])) ?? 'references/Project 1/Project 1 sample data.xlsx';
if (!existsSync(file)) { console.error('Not run: pass the workbook path, for example  npm run eval -- "path/to/workbook.xlsx"'); process.exit(1); }
const { state } = await parseWorkbook(readFileSync(file));
const view = buildView(state);
const projects = [...new Set(state.items.map((i) => i.project))];
const ai = useLocal ? local() : provider();
if (ai.name === 'groq' && !process.env.GROQ_API_KEY) { console.error('Not run: GROQ_API_KEY is not set.'); process.exit(1); }
// EVAL_DELAY_MS spaces out calls so free API tiers are not tripped. Not counted in the timing.
const pause = () => new Promise((r) => setTimeout(r, Number(process.env.EVAL_DELAY_MS) || 0));
const runId = new Date().toISOString();
// A recorded result is evidence: never write over one.
if (out && existsSync(`eval/results/models/${out}.json`)) { console.error(`Not run: eval/results/models/${out}.json exists. Choose another --out name.`); process.exit(1); }
type Row = typeof evaluations.$inferInsert;
const rows: Row[] = [];
const base = (testId: string, kind: string, promptVersion: string) => ({ runId, testId, kind, provider: ai.name, model: ai.model, promptVersion });
// First attempt only. A provider failure is recorded as an error, never as a pass or a model failure.
const failed = (e: unknown) => ({ passed: e instanceof AIOutputError ? false : null, error: e instanceof Error ? e.message : String(e) });

// --quick keeps every hard reply but only one email of each kind, for comparing many slow local models.
const quick = process.argv.includes('--quick');
const oneOfEach = ['friendly', 'firm', 'escalate'].map((stage) => view.groups.find((g) => g.stage === stage && !g.escalationPending)!)
  .concat(view.groups.find((g) => g.escalationPending)!).filter(Boolean);
const drafted = process.argv.includes('--no-drafts') ? [] : quick ? oneOfEach : view.groups;
// --holdout adds the 32 blind cases, scored apart from the development ones.
const holdout: Case[] = process.argv.includes('--holdout') ? JSON.parse(readFileSync('eval/holdout.json', 'utf8')) : [];
// --drafts-only checks email wording without spending calls on replies.
const all = [['reply', CASES], ['counterfactual', COUNTERFACTUALS], ['paraphrase', quick ? [] : PARAPHRASES], ['holdout', holdout]] as const;
const sets = process.argv.includes('--drafts-only') ? [] : all;
const planned = drafted.length + sets.reduce((n, [, cases]) => n + cases.length, 0);
console.log(`${planned} model calls planned, at most ${planned * (1 + Number(process.env.AI_RETRIES ?? 3))} requests with retries.`);
if (process.argv.includes('--plan')) process.exit(0);
// --max-calls N refuses to start a run that would not fit.
const capAt = process.argv.indexOf('--max-calls');
if (capAt > 0 && planned > Number(process.argv[capAt + 1])) { console.error(`Not run: ${planned} calls planned, limit ${process.argv[capAt + 1]}.`); process.exit(1); }
for (const group of drafted) {
  const facts = draftFacts(state, view, group, group.suggestedSender);
  await pause();
  const started = Date.now();
  try {
    const r = await writeDraft(ai, facts);
    const timing = { ms: Date.now() - started, ...r.usage };
    const draft = composeDraft(facts, r.data as AiDraft);
    const findings = validateDraft(facts, draft);
    const passed = !findings.some((f) => f.level === 'error');
    rows.push({ ...base(group.contact, 'draft', DRAFT_PROMPT_VERSION), model: r.model, expected: { items: group.itemIds, stage: group.stage }, actual: { draft, modelOutput: r.data, findings, timing }, passed, retries: r.retries, humanReview: 'not reviewed' });
  } catch (e) { rows.push({ ...base(group.contact, 'draft', DRAFT_PROMPT_VERSION), expected: { items: group.itemIds }, ...failed(e) }); }
  console.log('draft', group.contact, rows.at(-1)!.passed ?? rows.at(-1)!.error);
}

for (const [kind, cases] of sets) {
  for (const c of cases) {
    const open = c.items ?? state.items.filter((i) => i.owedBy === c.contact && i.status === 'Open').map(({ id, project, title, due }) => ({ id, project, title, due }));
    const today = c.today ?? state.settings.today;
    const meta = base(c.id, kind, REPLY_PROMPT_VERSION);
    const expected = { ...c.expected, message: c.message, contact: c.contact, why: c.why };
    await pause();
    const started = Date.now();
    try {
      const r = await readReply(ai, c.message, open, today);
      const timing = { ms: Date.now() - started, ...r.usage };
      const checked = validateReply(c.message, open, r.data as { suggestions: Suggestion[] }, today, c.items ? [] : projects);
      const result = score(c.expected, checked.suggestions);
      // Raw: the model's answer before the safeguards. A rejected suggestion counts against it.
      const rawPass = score(c.expected, (r.data as { suggestions: Suggestion[] }).suggestions).pass && checked.rejected.length === 0;
      rows.push({ ...meta, model: r.model, expected, actual: { raw: r.data, ...checked, ...result, rawPass, timing }, passed: result.pass, retries: r.retries });
    } catch (e) { rows.push({ ...meta, expected, ...failed(e) }); }
    console.log(kind, c.id, rows.at(-1)!.passed ?? rows.at(-1)!.error);
  }
}

// Only hosted Groq runs are dated at the top level, where AI reliability looks. Other providers are kept apart.
const stamp = runId.replace(/[:.]/g, '-');
const target = out ? `eval/results/models/${out}.json` : ai.name === 'groq' ? `eval/results/${stamp}.json` : `eval/results/models-local/${ai.model.replace(/[^\w.-]/g, '-')}-${stamp}.json`;
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(rows, null, 2));
if (process.env.DATABASE_URL && !out) {
  const { db, pool } = connect();
  await db.insert(evaluations).values(rows);
  await pool.end();
}
for (const kind of ['draft', 'reply', 'counterfactual', 'paraphrase', 'holdout']) {
  const own = rows.filter((r) => r.kind === kind);
  console.log(`${kind}: ${own.filter((r) => r.passed === true).length} passed, ${own.filter((r) => r.passed === false).length} failed, ${own.filter((r) => r.passed === null).length} not scored, of ${own.length}`);
}
