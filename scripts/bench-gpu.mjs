// Compare free models on your own computer with Ollama (https://ollama.com).
// Usage: npm run bench -- "path/to/workbook.xlsx" [model ...]
// Runs every model on the graphics card, then the smaller ones again on the processor alone.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';

const [workbook, ...chosen] = process.argv.slice(2);
if (!workbook || !existsSync(workbook)) { console.error('Give the workbook path:  npm run bench -- "path/to/workbook.xlsx"'); process.exit(1); }
// Sizes that fit, or mostly fit, in 12 GB of graphics memory.
const models = chosen.length ? chosen : ['llama3.2:1b', 'gemma3:1b', 'llama3.2:3b', 'qwen3:4b', 'gemma3:4b', 'mistral:7b', 'qwen3:8b', 'gemma3:12b', 'qwen3:14b'];
// The processor pass is limited to models small enough to finish quickly.
const onCpu = models.filter((m) => /:(1b|3b|4b|7b)$/.test(m));
const host = 'http://127.0.0.1:11434';
let gpu = 'the graphics card';
try { gpu = execFileSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader']).toString().trim().split('\n')[0]; } catch { /* no NVIDIA tool */ }
const passes = [
  { dir: 'eval/results/models-gpu', report: 'MODEL_COMPARISON_GPU.md', hardware: gpu, list: models, cpuOnly: false },
  { dir: 'eval/results/models-cpu', report: 'MODEL_COMPARISON_CPU.md', hardware: `${cpus()[0].model.trim()} (graphics card off)`, list: onCpu, cpuOnly: true },
];

const api = async (path) => (await fetch(host + path)).json();
await api('/api/tags').catch(() => { console.error('Ollama is not running. Install it from https://ollama.com and start it.'); process.exit(1); });

for (const pass of passes) {
  const { dir, cpuOnly } = pass;
  mkdirSync(dir, { recursive: true });
  for (const model of pass.list) {
    const id = model.replace(/[:/]/g, '-');
    if (existsSync(`${dir}/${id}.json`)) { console.log(`${model}: already measured, skipping`); continue; }
    try { execFileSync('ollama', ['pull', model], { stdio: 'inherit' }); } catch { console.error(`${model}: could not be downloaded`); continue; }
    let served = model;
    if (cpuOnly) {
      // A copy of the model that keeps every layer on the processor. It shares the downloaded weights.
      served = `${id}-cpu`;
      const file = join(tmpdir(), `${served}.Modelfile`);
      writeFileSync(file, `FROM ${model}\nPARAMETER num_gpu 0\n`);
      execFileSync('ollama', ['create', served, '-f', file], { stdio: 'inherit' });
    }
    const started = Date.now();
    const run = spawnSync('npx', ['tsx', 'scripts/eval.ts', process.platform === 'win32' ? `"${workbook}"` : workbook, '--out', `../${dir.split('/').pop()}/${id}`], {
      stdio: 'inherit', shell: process.platform === 'win32',
      env: { ...process.env, AI_BASE_URL: `${host}/v1`, GROQ_MODEL: served, DATABASE_URL: '' },
    });
    if (run.status !== 0) { console.error(`${model}: evaluation failed`); continue; }
    const loaded = (await api('/api/ps')).models?.find((m) => m.name.startsWith(served));
    const size = (await api('/api/tags')).models?.find((m) => m.name === model)?.size;
    writeFileSync(`${dir}/${id}.meta`, JSON.stringify({
      name: model, download_mb: size ? Math.round(size / 1e6) : '–',
      peak_memory_mb: loaded ? Math.round(loaded.size / 1e6) : '–', load_seconds: '–',
    }));
    console.log(`${model}: done in ${Math.round((Date.now() - started) / 1000)}s`);
    spawnSync('ollama', ['stop', served]);
    spawnSync(process.execPath, ['scripts/compare.mjs', dir, pass.report, pass.hardware], { stdio: 'inherit' });
  }
}
