/* eslint-disable @typescript-eslint/no-explicit-any -- one-off evaluation script */
/** Replies, then reminder drafts, on the local model with a GPU temperature guard. Saves the model's own answers. */
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { readReply } from '../../src/ai/replies';
import { composeDraft, outlineDraft, validateDraft, writeDraft, type AiDraft } from '../../src/ai/drafts';
import { ollama } from '../../src/ai/provider';
import { buildView } from '../../src/domain/rules';
import { draftFacts } from '../../src/server/facts';

const temps: number[] = [], loads: number[] = [];
let pauses = 0, stopped = false, abort = new AbortController(), busy = false;
const read = () => new Promise<[number, number]>((done) => execFile('nvidia-smi', ['--query-gpu=temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits'], (e, out) => done(e ? [NaN, NaN] : (String(out).split(',').map(Number) as [number, number]))));
const watch = setInterval(async () => {
  const [t, u] = await read();
  // No reading means no GPU inference.
  if (!Number.isFinite(t)) { stopped = true; abort.abort(); return; }
  temps.push(t); if (busy) loads.push(u);
  if (t >= 68) abort.abort();
  if (t >= 70) stopped = true;
}, 1000);
const real = globalThis.fetch;
globalThis.fetch = (url, init) => {
  if (new URL(String(url)).hostname !== '127.0.0.1') throw new Error('Only the local model may be called.');
  return real(url, { ...init, signal: AbortSignal.any([abort.signal, init!.signal!]) });
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let requests = 0;
async function guarded<T>(work: () => Promise<T>) {
  if (requests && requests % 3 === 0) await sleep(30_000);
  if ((await read())[0] >= 65) { pauses++; while ((await read())[0] >= 55) await sleep(10_000); }
  if (stopped) throw new Error('stopped by the temperature guard');
  abort = new AbortController(); requests++; busy = true;
  const t0 = Date.now();
  try { return { value: await work(), seconds: (Date.now() - t0) / 1000 }; } finally { busy = false; }
}

const reg = JSON.parse(readFileSync('eval/blind2/register.json', 'utf8'));
const cases = JSON.parse(readFileSync('eval/blind2/cases.json', 'utf8'));
const provider = ollama();
const replies: any[] = [], drafts: any[] = [];
const save = () => writeFileSync('eval/blind2/raw.json', JSON.stringify({ model: provider.model, device: 'gpu, 4 CPU threads', requests, pauses, hostedCalls: 0, peakGpuTemp: Math.max(...temps), peakGpuLoad: Math.max(0, ...loads), meanGpuLoadWhileBusy: Math.round(loads.reduce((a, b) => a + b, 0) / (loads.length || 1)), replies, drafts }, null, 1));

for (const c of cases) {
  if (stopped) break;
  const items = reg.items.filter((i: any) => i.contact === c.contact).map(({ contact, ...i }: any) => i);
  try {
    const r = await guarded(() => readReply(provider, c.message, items, reg.today));
    replies.push({ id: c.id, seconds: r.seconds, raw: (r.value.data as any).suggestions });
  } catch (e) { replies.push({ id: c.id, error: (e as Error).message }); }
  console.log(c.id, replies.at(-1).seconds ?? replies.at(-1).error, `gpu ${temps.at(-1)}C`);
  save();
}

// Reminder emails for the same invented people, at different stages.
const contacts = [...new Set<string>(reg.items.map((i: any) => i.contact))];
const state = {
  settings: { today: reg.today, gapDays: 7, escalateAfter: 2, headsUpDays: 3 },
  contacts: contacts.map((name, n) => ({ name, org: 'Consultancy', type: n % 4 === 3 ? 'Municipality' : 'Consultant', email: `c${n}@x.example`, escName: n === 1 ? null : 'Morgan Ferris', escEmail: n === 1 ? null : 'm.ferris@x.example' })),
  items: reg.items.map((i: any, n: number) => {
    const sent = contacts.indexOf(i.contact) % 3;
    return { id: i.id, row: n + 2, project: i.project, title: i.title, type: 'Report', owedBy: i.contact, org: 'Consultancy', partyType: 'Consultant', email: `c${contacts.indexOf(i.contact)}@x.example`, requestedBy: 'Sam Okafor', requested: '2027-01-05', due: i.due, status: 'Open', received: null, sent, problem: null, lastReminder: sent ? '2027-03-01' : null, priority: 'High', blocking: n % 2 ? `${i.project} permit` : null, notes: null };
  }),
  commitments: [],
};
const view = buildView(state as any);
for (const group of view.groups.slice(0, 8)) {
  if (stopped) break;
  const facts = draftFacts(state as any, view, group, group.suggestedSender);
  try {
    const r = await guarded(() => writeDraft(provider, facts));
    const draft = composeDraft(facts, r.value.data as AiDraft);
    drafts.push({ contact: group.contact, stage: group.stage, items: group.itemIds.length, seconds: r.seconds, subject: draft.subject, body: draft.body, findings: validateDraft(facts, draft), template: outlineDraft(facts).body });
  } catch (e) { drafts.push({ contact: group.contact, error: (e as Error).message }); }
  console.log('draft', group.contact, drafts.at(-1).seconds ?? drafts.at(-1).error, `gpu ${temps.at(-1)}C`);
  save();
}
clearInterval(watch);
save();
