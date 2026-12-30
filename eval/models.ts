/* eslint-disable @typescript-eslint/no-explicit-any -- evaluation script */
/**
 * Scores recorded answers from several models on one set, alone and through the current safeguards.
 *   npx tsx eval/models.ts eval/final3 raw.json raw.gemma3.json raw.phi4.json
 */
import { readFileSync } from 'node:fs';
import { validateReply } from '../src/ai/replies';
import { expected, score } from '../src/ai/score';

const [dir, ...files] = process.argv.slice(2);
const load = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
const reg = load('register.json'), cases = load('cases.json'), projects = [...new Set<string>(reg.items.map((i: any) => i.project))];
const passed: Record<string, Set<string>> = {};
for (const file of files) {
  const rec = load(file);
  for (const checked of [false, true]) {
    const t = { n: 0, exact: 0, claimed: 0, right: 0, deliveries: 0, false: 0, dates: 0, dated: 0, unsupportedDates: 0, multi: 0, multiExact: 0, errors: 0 };
    const name = `${rec.model} ${checked ? 'with safeguards' : 'alone'}`;
    passed[name] = new Set();
    for (const c of cases) {
      const r = (rec.replies ?? rec.results).find((x: any) => x.id === c.id);
      const items = reg.items.filter((i: any) => i.contact === c.contact);
      if (!r?.raw) t.errors++;
      const raw = r?.raw ?? [];
      const got: any[] = checked ? validateReply(c.message, items, { suggestions: raw }, reg.today, projects).suggestions : raw;
      const want = expected(c.expected), s = score(want, got);
      t.n++; if (s.pass) { t.exact++; passed[name].add(c.id); }
      for (const id of new Set<string>(got.filter((x) => x.action === 'claimed_delivered' && x.itemId).map((x) => x.itemId))) { t.claimed++; if (want.delivered.includes(id)) t.right++; else t.false++; }
      t.deliveries += want.delivered.length;
      const wanted: Record<string, string> = { ...want.dates, ...want.conditional };
      for (const [id, d] of Object.entries(wanted)) { t.dates++; t.dated += +got.some((x) => x.itemId === id && x.proposedDate === d); }
      t.unsupportedDates += got.filter((x) => x.proposedDate && wanted[x.itemId] !== x.proposedDate).length;
      if (new Set([...want.delivered, ...Object.keys(wanted), ...want.withdrawn, ...want.pending]).size > 1) { t.multi++; t.multiExact += +s.pass; }
    }
    console.log(name, `| exact ${t.exact}/${t.n} | delivery precision ${t.right}/${t.claimed} recall ${t.right}/${t.deliveries} | false ${t.false} | dates ${t.dated}/${t.dates} unsupported ${t.unsupportedDates} | multi ${t.multiExact}/${t.multi} | errors ${t.errors}`);
  }
  console.log(`   requests ${rec.requests} peakGpu ${rec.peakGpuTemp}C load ${rec.meanGpuLoadWhileBusy}% median ${rec.medianSeconds}s p95 ${rec.p95Seconds}s worst ${rec.worstSeconds}s pauses ${rec.pauses}`);
}
const names = Object.keys(passed).filter((k) => k.endsWith('safeguards'));
const all = names.map((n) => passed[n]);
console.log('passed by every model:', [...all[0]].filter((id) => all.every((s) => s.has(id))).length, '| by at least one:', new Set(all.flatMap((s) => [...s])).size, '| of', cases.length);
