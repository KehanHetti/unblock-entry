/* eslint-disable @typescript-eslint/no-explicit-any -- evaluation script */
/**
 * The local model's own answers to a set of replies, with a GPU temperature guard. Localhost only.
 *   npx tsx eval/infer.ts eval/blind2 raw.json
 */
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { readReply } from '../src/ai/replies';
import { ollama } from '../src/ai/provider';

const [dir, out] = process.argv.slice(2);
const temps: number[] = [], loads: number[] = [];
let pauses = 0, stopped = false, busy = false, abort = new AbortController();
const read = () => new Promise<number[]>((done) => execFile('nvidia-smi', ['--query-gpu=temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits'], (e, o) => done(e ? [NaN, NaN] : String(o).split(',').map(Number))));
const watch = setInterval(async () => {
  const [t, u] = await read();
  if (!Number.isFinite(t)) { stopped = true; abort.abort(); return; } // no reading, no GPU inference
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
const load = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
const reg = load('register.json'), provider = ollama(), replies: any[] = [];
let requests = 0;
for (const c of load('cases.json')) {
  if (requests && requests % 3 === 0) await sleep(30_000);
  if (!Number.isFinite((await read())[0])) break; // no reading, no GPU inference
  if ((await read())[0] >= 65) { pauses++; while ((await read())[0] >= 55) await sleep(10_000); }
  if (stopped) break;
  const items = reg.items.filter((i: any) => i.contact === c.contact).map(({ contact: _, ...i }: any) => i);
  abort = new AbortController(); requests++; busy = true;
  const t0 = Date.now(); // the cooldown is before this, so latency is model time
  try { replies.push({ id: c.id, raw: ((await readReply(provider, c.message, items, reg.today)).data as any).suggestions, seconds: (Date.now() - t0) / 1000 }); }
  catch (e) { replies.push({ id: c.id, error: (e as Error).message, seconds: (Date.now() - t0) / 1000 }); }
  busy = false;
  const seconds = replies.map((r) => r.seconds).sort((a, b) => a - b);
  writeFileSync(`${dir}/${out}`, JSON.stringify({ model: provider.model, requests, pauses, hostedCalls: 0, peakGpuTemp: Math.max(...temps, 0), meanGpuLoadWhileBusy: Math.round(loads.reduce((a, b) => a + b, 0) / (loads.length || 1)), medianSeconds: seconds[Math.floor(seconds.length / 2)], p95Seconds: seconds[Math.floor(seconds.length * 0.95)], worstSeconds: seconds.at(-1), replies }, null, 1));
}
clearInterval(watch);
console.log(dir, out, requests, 'requests, peak', Math.max(...temps, 0), 'C, pauses', pauses, 'errors', replies.filter((r) => r.error).length);
