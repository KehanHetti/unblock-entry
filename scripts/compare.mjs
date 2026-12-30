// Turns eval/results/models/*.json into MODEL_COMPARISON.md. Every model is measured on the same cases.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const INFO = {
  'smollm2-360M': ['SmolLM2 360M', 271, 'Apache-2.0'], 'qwen3-0.6B-Q4_K_M': ['Qwen3 0.6B', 484, 'Apache-2.0'],
  'llama3.2-1B-Q4_0': ['Llama 3.2 1B', 771, 'Llama 3.2 Community'], 'gemma3-1b-q4_K_M': ['Gemma 3 1B', 806, 'Gemma Terms'],
  'qwen3-1.7b-q4_K_M': ['Qwen3 1.7B', 1107, 'Apache-2.0'], 'llama3.2-3B-Q4_K_M': ['Llama 3.2 3B', 2019, 'Llama 3.2 Community'],
  'granite-4.0-h-micro-3B-Q4_K_M': ['Granite 4.0 H Micro 3B', 1943, 'Apache-2.0'], 'smollm3-Q4_K_M': ['SmolLM3 3B', 1915, 'Apache-2.0'],
  'gemma3-4B-Q4_K_M': ['Gemma 3 4B', 2490, 'Gemma Terms'], 'qwen3-4b-instruct-2507-q4_K_M': ['Qwen3 4B Instruct', 2498, 'Apache-2.0'],
  'mistral-7B-Q4_K_M': ['Mistral 7B', 4373, 'Apache-2.0'], 'smollm2-1.7b-q4_K_M': ['SmolLM2 1.7B', 1056, 'Apache-2.0'],
};
const dir = process.argv[2] ?? 'eval/results/models';
const output = process.argv[3] ?? 'MODEL_COMPARISON.md';
const hardware = process.argv[4] ?? 'a 4-core CPU (Intel Xeon 2.1 GHz, no GPU)';
const median = (a) => (a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const secs = (ms) => (ms === null ? '–' : (ms / 1000).toFixed(1));
const frac = (list, ok) => `${list.filter(ok).length}/${list.length}`;

const all = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
  const id = f.slice(0, -5);
  return { id, rows: JSON.parse(readFileSync(`${dir}/${f}`)), meta: (() => { try { return JSON.parse(readFileSync(`${dir}/${id}.meta`)); } catch { return {}; } })() };
});
// Compare only the cases every finished model ran.
const key = (r) => `${r.kind}:${r.testId}`;
const shared = all.map((m) => new Set(m.rows.map(key))).reduce((a, b) => new Set([...a].filter((k) => b.has(k))));

const table = all.map(({ id, rows, meta }) => {
  const mine = rows.filter((r) => shared.has(key(r)));
  const drafts = mine.filter((r) => r.kind === 'draft');
  const replies = mine.filter((r) => r.kind !== 'draft');
  const timed = mine.map((r) => r.actual?.timing).filter((t) => t?.completionTokens);
  const check = (name) => frac(replies, (r) => r.actual?.checks?.[name]);
  const [label, mb, licence] = INFO[id] ?? [meta.name ?? id, meta.download_mb ?? '–', 'see model card'];
  return {
    label, mb, licence,
    replyPass: replies.filter((r) => r.passed).length, replyTotal: replies.length,
    unsafe: replies.reduce((n, r) => n + (r.actual?.unsafeClosures ?? 0), 0),
    drafts: frac(drafts, (r) => r.passed), json: frac(mine, (r) => !r.error),
    delivery: check('delivery'), dates: check('dates'), ask: check('clarification'), withdrawal: check('withdrawal'),
    replyMs: median(replies.map((r) => r.actual?.timing?.ms).filter(Boolean)), draftMs: median(drafts.map((r) => r.actual?.timing?.ms).filter(Boolean)),
    tps: timed.length ? (timed.reduce((n, t) => n + t.completionTokens, 0) / (timed.reduce((n, t) => n + t.ms, 0) / 1000)).toFixed(1) : '–',
    tokens: timed.length ? Math.round(timed.reduce((n, t) => n + t.promptTokens + t.completionTokens, 0) / timed.length) : '–',
    load: meta.load_seconds ?? '–', memory: meta.peak_memory_mb ?? '–',
  };
}).sort((a, b) => b.replyPass - a.replyPass || a.unsafe - b.unsafe || a.replyMs - b.replyMs);

const md = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const n = table[0];
writeFileSync(output, `# Free models compared

Open-weight models run on ${hardware}, with no API key and no per-use fee. Each was given the same prompts and checked by the same code as the app. ${n.replyTotal} reply cases and ${n.drafts.split('/')[1]} reminder emails each, one run per case.

## Accuracy

"Unsafe" counts documents the model said were delivered when they were not. The app never saves one without the manager ticking it.

${md(['Model', 'Reply cases passed', 'Unsafe', 'Delivery', 'Dates', 'Asks when unsure', 'Withdrawals', 'Emails passing fact checks', 'Valid structure'],
    table.map((r) => [r.label, `${r.replyPass}/${r.replyTotal}`, r.unsafe, r.delivery, r.dates, r.ask, r.withdrawal, r.drafts, r.json]))}

## Speed and footprint

${md(['Model', 'Seconds per reply (median)', 'Seconds per email (median)', 'Output tokens/s', 'Tokens per call', 'Load (s)', 'Peak memory (MB)', 'Download (MB)', 'Licence'],
    table.map((r) => [r.label, secs(r.replyMs), secs(r.draftMs), r.tps, r.tokens, r.load, r.memory, r.mb, r.licence]))}

## Reading these figures

- The application writes every item line, date and blocker itself, so email fact checks mostly show that the model did not add a date or claim of its own. They do not measure how well it writes.
- Tokens per second includes the time to read the prompt, so it is lower than a generation-only figure.
- These are development cases seen while building the app, run once. Treat small differences as noise.
- Hosted services such as Groq were not measured: no key was available.

Reproduce: \`pip install llama-cpp-python\`, then \`python scripts/model-server.py model.gguf\` and, in another terminal, \`AI_BASE_URL=http://127.0.0.1:8099/v1 npm run eval -- --quick --out NAME "path/to/workbook.xlsx"\`, then \`node scripts/compare.mjs\`.
`);
console.log(`${table.length} models, ${shared.size} shared cases`);
