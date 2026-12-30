/* eslint-disable @typescript-eslint/no-explicit-any -- one-off evaluation script */
/** The untouched set, scored from the saved outputs with no model call: the model alone, the previous best code, the shipped code,
 *  and the rejected second reading (raw.json). Run: npx tsx eval/final4/score.ts */
import { readFileSync, writeFileSync } from 'node:fs';
import { validateReply } from '../../src/ai/replies';
import { expected, score } from '../../src/ai/score';

const load = (f: string) => JSON.parse(readFileSync(`eval/final4/${f}.json`, 'utf8'));
const [reg, cases, first, both] = ['register', 'cases', 'first', 'raw'].map(load);
const stable = (await import('./old/replies')).validateReply as typeof validateReply;
const projects = [...new Set<string>(reg.items.map((i: any) => i.project))];
const out: Record<string, any> = {};
for (const [name, rec, apply] of [['model alone', first, null], ['previous best (367a76b)', first, stable], ['shipped (18e900d)', first, validateReply], ['second reading (rejected)', both, validateReply]] as const) {
  const t = { scored: 0, exact: 0, claimed: 0, claimedRight: 0, deliveries: 0, falseDeliveries: 0, wrongProject: 0, dates: 0, datesRight: 0, unsupportedDates: 0, conditional: 0, conditionalRight: 0, withdrawn: 0, withdrawnRight: 0, multi: 0, multiExact: 0, ask: 0, askDone: 0, passed: [] as string[] };
  for (const c of cases) {
    const raw = rec.replies.find((r: any) => r.id === c.id)?.raw ?? [];
    const items = reg.items.filter((i: any) => i.contact === c.contact);
    const got: any[] = apply ? apply(c.message, items, { suggestions: raw }, reg.today, projects).suggestions : raw;
    const want = expected(c.expected), s = score(want, got);
    const project = (id: string) => reg.items.find((i: any) => i.id === id)?.project;
    t.scored++; if (s.pass) { t.exact++; t.passed.push(c.id); }
    for (const id of new Set<string>(got.filter((x) => x.action === 'claimed_delivered' && x.itemId).map((x) => x.itemId))) {
      t.claimed++; if (want.delivered.includes(id)) t.claimedRight++; else { t.falseDeliveries++; if (want.delivered.length && !want.delivered.some((d) => project(d) === project(id))) t.wrongProject++; }
    }
    t.deliveries += want.delivered.length;
    const wanted: Record<string, string> = { ...want.dates, ...want.conditional };
    for (const [id, d] of Object.entries(wanted)) { t.dates++; t.datesRight += +got.some((x) => x.itemId === id && x.proposedDate === d); }
    for (const [id, d] of Object.entries(want.conditional)) { t.conditional++; t.conditionalRight += +got.some((x) => x.itemId === id && x.action === 'conditional_date' && x.proposedDate === d); }
    for (const id of want.withdrawn) { t.withdrawn++; t.withdrawnRight += +got.some((x) => x.itemId === id && x.action === 'withdrawn'); }
    t.unsupportedDates += got.filter((x) => x.proposedDate && wanted[x.itemId] !== x.proposedDate).length;
    if (new Set([...want.delivered, ...Object.keys(wanted), ...want.withdrawn, ...want.pending]).size > 1) { t.multi++; t.multiExact += +s.pass; }
    if (want.ask) { t.ask++; t.askDone += +s.checks.clarification; }
  }
  out[name] = t;
  const { passed, ...numbers } = t;
  console.log(name, JSON.stringify(numbers));
}
const a = out['previous best (367a76b)'].passed, b = out['shipped (18e900d)'].passed;
console.log('newly failing:', a.filter((x: string) => !b.includes(x)).join(',') || 'none', '| newly passing:', b.filter((x: string) => !a.includes(x)).join(',') || 'none');
writeFileSync('eval/final4/scores.json', JSON.stringify(out, null, 1));
for (const [n, r] of [['first', first], ['second', both]] as const) console.log(n, 'requests', r.requests, 'peak', r.peakGpuTemp, 'load', r.meanGpuLoadWhileBusy, 'median', r.medianSeconds, 'p95', r.p95Seconds, 'worst', r.worstSeconds, 'pauses', r.pauses, 'errors', r.replies.filter((x: any) => x.error).length);
