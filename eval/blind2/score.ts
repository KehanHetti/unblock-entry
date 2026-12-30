/* eslint-disable @typescript-eslint/no-explicit-any -- one-off evaluation script */
/** Scores the same recorded answers three ways: model alone, stable safeguards, current safeguards. */
import { readFileSync, writeFileSync } from 'node:fs';
import { validateReply } from '../../src/ai/replies';
import { expected, score } from '../../src/ai/score';

const [reg, cases, raw] = ['register', 'cases', 'raw'].map((f) => JSON.parse(readFileSync(`eval/blind2/${f}.json`, 'utf8')));
let stable: typeof validateReply | null = null;
try { stable = (await import(/* the copy exists only while scoring */ './old/replies' as string)).validateReply; } catch { /* current only */ }
const projects = [...new Set<string>(reg.items.map((i: any) => i.project))];
const project = (id: string) => reg.items.find((i: any) => i.id === id)?.project;
const readers: [string, (c: any, items: any[], s: any[]) => any[]][] = [
  ['model alone', (_c, _i, s) => s.map((x) => ({ ...x, requiresHumanConfirmation: true }))],
  ...(stable ? [['stable safeguards', (c: any, i: any[], s: any[]) => stable!(c.message, i, { suggestions: s }, reg.today, projects).suggestions] as [string, any]] : []),
  ['current safeguards', (c, i, s) => validateReply(c.message, i, { suggestions: s }, reg.today, projects).suggestions],
];
const summary: Record<string, any> = {};
for (const [name, apply] of readers) {
  const t = { scored: 0, exact: 0, claimed: 0, claimedRight: 0, deliveries: 0, kept: 0, falseDeliveries: 0, wrongProject: 0, datesWanted: 0, datesRight: 0, datesUnsupported: 0, multi: 0, multiExact: 0, askWanted: 0, askDone: 0, asked: 0, failed: [] as string[] };
  for (const c of cases) {
    const r = raw.replies.find((x: any) => x.id === c.id);
    if (!r?.raw) continue;
    const items = reg.items.filter((i: any) => i.contact === c.contact).map(({ contact, ...i }: any) => i);
    const got = apply(c, items, r.raw), want = expected(c.expected), s = score(want, got);
    t.scored++; t.exact += +s.pass; if (!s.pass) t.failed.push(c.id);
    for (const id of new Set<string>(got.filter((x) => x.action === 'claimed_delivered' && x.itemId).map((x) => x.itemId))) {
      t.claimed++;
      if (want.delivered.includes(id)) { t.claimedRight++; t.kept++; }
      else { t.falseDeliveries++; if (want.delivered.length && !want.delivered.some((d) => project(d) === project(id))) t.wrongProject++; }
    }
    t.deliveries += want.delivered.length;
    const wanted = { ...want.dates, ...want.conditional };
    for (const [id, d] of Object.entries(wanted)) { t.datesWanted++; t.datesRight += +got.some((x) => x.itemId === id && x.proposedDate === d); }
    t.datesUnsupported += got.filter((x) => x.proposedDate && wanted[x.itemId] !== x.proposedDate).length;
    if (new Set([...want.delivered, ...Object.keys(wanted), ...want.withdrawn, ...want.pending]).size > 1) { t.multi++; t.multiExact += +s.pass; }
    const asks = got.some((x) => x.action === 'needs_clarification');
    if (want.ask) { t.askWanted++; t.askDone += +s.checks.clarification; }
    t.asked += +asks;
  }
  summary[name] = t;
  const { failed, ...numbers } = t;
  console.log(name, JSON.stringify(numbers));
}
writeFileSync('eval/blind2/scores.json', JSON.stringify(summary, null, 1));
const { replies, drafts, ...meta } = raw;
console.log(JSON.stringify(meta), 'errors', replies.filter((r: any) => r.error).length, 'avg s', (replies.reduce((n: number, r: any) => n + (r.seconds ?? 0), 0) / replies.length).toFixed(1));
for (const d of drafts) console.log(`DRAFT ${d.contact} ${d.stage} items=${d.items} errors=${d.findings?.filter((f: any) => f.level === 'error').length ?? d.error} ${(d.findings ?? []).map((f: any) => f.message).join(' ')}`);
