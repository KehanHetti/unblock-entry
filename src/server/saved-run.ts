import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { evaluations } from '@/db/schema';

/** The newest run that `npm run eval` wrote to disk, so measured results can be shown without spending a model call. */
export function savedRun(dir = 'eval/results'): (typeof evaluations.$inferSelect)[] {
  try {
    const latest = readdirSync(dir).filter((f) => /^\d{4}-.*\.json$/.test(f)).sort().at(-1);
    return latest ? (JSON.parse(readFileSync(join(dir, latest), 'utf8')) as (typeof evaluations.$inferSelect)[]).map((row, id) => ({ ...row, id })) : [];
  } catch { return []; }
}

type Saved = {
  kind: string; testId: string; model: string; promptVersion: string; runId: string; passed: boolean | null;
  expected?: { delivered?: string[] };
  actual?: { rawPass?: boolean; suggestions?: { action: string; itemId: string | null }[]; draft?: { body: string }; findings?: { level: string; message: string }[] };
};
const INVENTED = /^"(.+?)" (?:is a time limit|sets a deadline|is a deadline)/;

/** What models on this computer really got wrong or right, counted from their saved runs. Nothing here is typed in. */
export function localEvidence(dir = 'eval/results/models-local') {
  let rows: Saved[][] = [];
  try {
    rows = readdirSync(dir).filter((f) => /\d{4}-.*\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Saved[]);
  } catch { /* no runs saved */ }

  const flagged = rows.flat().flatMap((r) => {
    const found = r.kind === 'draft' ? (r.actual?.findings ?? []).filter((f) => f.level === 'error' && INVENTED.test(f.message)) : [];
    // The longest phrase is the clearest one: "by tomorrow" rather than "tomorrow".
    const best = found.map((f) => ({ phrase: f.message.match(INVENTED)![1], reason: f.message })).sort((a, b) => b.phrase.length - a.phrase.length)[0];
    return best ? [{ ...best, row: r }] : [];
  });
  // The example comes from the model that did it most often.
  const times = (model: string) => flagged.filter((f) => f.row.model === model).length;
  const shown = flagged.filter((f) => f.row.actual!.draft!.body.includes(f.phrase)).sort((a, b) => times(b.row.model) - times(a.row.model))[0];
  const lines = shown?.row.actual!.draft!.body.split('\n') ?? [];
  const invented = shown ? {
    emails: flagged.length,
    blocked: flagged.filter((f) => f.row.passed === false).length,
    example: {
      model: shown.row.model, prompt: shown.row.promptVersion, recipient: shown.row.testId, phrase: shown.phrase, reason: shown.reason,
      sentence: lines.find((l) => l.includes(shown.phrase))!.split(/(?<=[.!?])\s+/).find((s) => s.includes(shown.phrase))!,
      // The application's part of the line ends at the due date; a model note may follow it.
      registerLine: lines.find((l) => l.startsWith('- '))!.slice(2).match(/^.*?due [A-Z][a-z]+ \d+, \d{4}\./)![0],
    },
  } : null;

  const run = rows.filter((r) => r.some((x) => x.kind === 'holdout')).at(-1)?.filter((r) => r.kind === 'holdout' && r.actual);
  const claimed = (r: Saved) => r.actual!.suggestions!.filter((s) => s.action === 'claimed_delivered').map((s) => s.itemId!);
  const unseen = run ? {
    model: run[0].model, prompt: run[0].promptVersion, runId: run[0].runId, total: run.length,
    alone: run.filter((r) => r.actual!.rawPass).length, checked: run.filter((r) => r.passed).length,
    deliveries: run.reduce((n, r) => n + r.expected!.delivered!.length, 0),
    kept: run.reduce((n, r) => n + r.expected!.delivered!.filter((id) => claimed(r).includes(id)).length, 0),
    falseDeliveries: run.reduce((n, r) => n + claimed(r).filter((id) => !r.expected!.delivered!.includes(id)).length, 0),
  } : null;
  return { invented, unseen };
}
