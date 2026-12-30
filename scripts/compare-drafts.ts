/**
 * Writes eval/ai-vs-template.md: the same register facts as a fill-in template and with the model's wording.
 * Uses emails a saved run already holds, so it makes no model call.
 *   npx tsx scripts/compare-drafts.ts "path/to/workbook.xlsx" [eval/results/<run>.json]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { composeDraft, outlineDraft, validateDraft, type AiDraft, type Draft, type DraftFacts } from '../src/ai/drafts';
import { buildView } from '../src/domain/rules';
import { parseWorkbook } from '../src/import/workbook';
import { draftFacts } from '../src/server/facts';

const [file, given] = process.argv.slice(2);
if (!file) { console.error('Pass the workbook path.'); process.exit(1); }
const run = given ?? `eval/results/${readdirSync('eval/results').filter((f) => /^\d{4}-.*\.json$/.test(f)).sort().at(-1)}`;
type Row = { kind: string; testId: string; model: string; promptVersion: string; actual?: { modelOutput?: AiDraft } };
const rows = (JSON.parse(readFileSync(run, 'utf8')) as Row[]).filter((r) => r.kind === 'draft' && r.actual?.modelOutput);
const { state } = await parseWorkbook(readFileSync(file));
const view = buildView(state);

const block = (title: string, facts: DraftFacts, d: Draft) => {
  const errors = validateDraft(facts, d).filter((f) => f.level === 'error');
  return `**${title}** (register checks: ${errors.length ? errors.map((e) => e.message).join(' ') : 'pass'})\n\n\`\`\`text\nSubject: ${d.subject}\n\n${d.body}\n\`\`\`\n`;
};
const stages = new Set<string>();
const out = [`# AI wording against a fill-in template\n\nSame register facts, same application-written lines. Only the lead-in, request and notes differ.\n**Recorded model wording, recomposed by the current application code. Not a fresh generation.**\nModel wording: \`${rows[0].model}\`, prompt \`${rows[0].promptVersion}\`, from \`${run}\`.\n`];
for (const r of rows) {
  const group = view.groups.find((g) => g.contact === r.testId);
  // A quick run holds exactly the four cases to compare. Only a full run is thinned to one per stage and recipient type.
  if (!group || (rows.length > 4 && stages.has(group.stage + group.type))) continue;
  stages.add(group.stage + group.type);
  if (rows.length > 4 && stages.size > 4) break;
  const facts = draftFacts(state, view, group, group.suggestedSender);
  out.push(`## ${group.contact}: ${facts.stage}, ${group.type}\n`, block('Template', facts, outlineDraft(facts)), block('With the model', facts, composeDraft(facts, r.actual!.modelOutput!)));
}
writeFileSync('eval/ai-vs-template.md', out.join('\n'));
console.log(`eval/ai-vs-template.md written from ${run}`);
