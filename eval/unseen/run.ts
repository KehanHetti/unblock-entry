/* eslint-disable @typescript-eslint/no-explicit-any -- one-off evaluation script */
/** Unfamiliar replies on the local model, CPU only, with a GPU temperature guard. Localhost only. */
import { execFileSync, execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { readReply, validateReply } from '../../src/ai/replies';
import { expected, score } from '../../src/ai/score';
import { ollama } from '../../src/ai/provider';

const gpu = () => execFileSync('nvidia-smi', ['--query-gpu=temperature.gpu,utilization.gpu,memory.used', '--format=csv,noheader,nounits']).toString().split(',').map(Number);
let peakT = 0, peakU = 0, pauses = 0, stop = false;
let abort = new AbortController();
const watch = setInterval(() => execFile('nvidia-smi', ['--query-gpu=temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits'], (e, out) => {
  const [t, u] = String(out).split(',').map(Number);
  if (e || !Number.isFinite(t)) return;
  peakT = Math.max(peakT, t); peakU = Math.max(peakU, u);
  if (t >= 65) stop = true;
  if (t >= 63) abort.abort();
}), 1000);
const real = globalThis.fetch;
globalThis.fetch = (url, init) => {
  if (new URL(String(url)).hostname !== '127.0.0.1') throw new Error('Only the local model may be called.');
  return real(url, { ...init, signal: AbortSignal.any([abort.signal, init!.signal!]) });
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const reg = JSON.parse(readFileSync('eval/unseen/register.json', 'utf8'));
const cases = JSON.parse(readFileSync('eval/unseen/cases.json', 'utf8'));
const projects = [...new Set<string>(reg.items.map((i: any) => i.project))];
const provider = ollama();
const out: any[] = [];
const save = () => writeFileSync('eval/unseen/results.json', JSON.stringify({ model: provider.model, device: 'cpu', threads: 4, peakGpuTemp: peakT, peakGpuUtil: peakU, pauses, hostedCalls: 0, results: out }, null, 1));
for (const [n, c] of cases.entries()) {
  if (stop) break;
  if (n && n % 5 === 0) await sleep(30_000);
  if (gpu()[0] >= 60) { pauses++; while (gpu()[0] >= 55) await sleep(5000); }
  abort = new AbortController();
  const items = reg.items.filter((i: any) => i.contact === c.contact).map(({ contact, ...i }: any) => i);
  const t0 = Date.now();
  try {
    const raw = (await readReply(provider, c.message, items, reg.today)).data as any;
    const checked = validateReply(c.message, items, raw, reg.today, projects).suggestions;
    const bare = raw.suggestions.map((s: any) => ({ ...s, requiresHumanConfirmation: true }));
    const want = expected(c.expected);
    const a = score(want, checked), b = score(want, bare);
    out.push({ id: c.id, seconds: (Date.now() - t0) / 1000, pass: a.pass, rawPass: b.pass, unsafe: a.unsafeClosures, rawUnsafe: b.unsafeClosures, reasons: a.reasons, expected: c.expected, raw: raw.suggestions, checked });
  } catch (e) { out.push({ id: c.id, seconds: (Date.now() - t0) / 1000, error: (e as Error).message }); }
  const r = out.at(-1);
  console.log(r.id, r.seconds, r.error ?? `${r.pass ? 'pass' : 'FAIL'} raw=${r.rawPass} unsafe=${r.unsafe} ${r.reasons.join('; ')}`, `gpu ${peakT}C ${peakU}%`);
  save();
}
clearInterval(watch);
save();
