import { z } from 'zod';

export class AIUnavailable extends Error {}
/** The service answered but the model's output was unusable. That counts against the model, not the service. */
export class AIOutputError extends AIUnavailable {}
export type Completion = { data: unknown; model: string; provider: string; retries: number; usage?: { promptTokens: number; completionTokens: number } };
export type Request = { system: string; user: string; name: string; schema: z.ZodType };

export interface Provider {
  name: string;
  model: string;
  complete(request: Request): Promise<Completion>;
}

const RETRIES = 3;
/** A longer wait than this is reported, not slept through: retrying early only spends more of a free allowance. */
const MAX_WAIT_MS = 30_000;

/** "local-server" for this computer, otherwise the host that answered. */
export function providerName(env: Record<string, string | undefined> = process.env) {
  if (!env.AI_BASE_URL) return 'groq';
  const host = new URL(env.AI_BASE_URL).hostname;
  return ['localhost', '127.0.0.1', '[::1]'].includes(host) ? 'local-server' : host;
}

/** Groq by default. AI_BASE_URL points it at any OpenAI-compatible server, such as a free model on this computer. */
export function groq(env: Record<string, string | undefined> = process.env): Provider {
  const model = env.GROQ_MODEL || 'openai/gpt-oss-120b';
  const local = env.AI_BASE_URL || env.GROQ_BASE_URL;
  const url = `${local || 'https://api.groq.com/openai/v1'}/chat/completions`;
  const name_ = providerName(env);
  return {
    name: name_,
    model,
    async complete({ system, user, name, schema }) {
      if (!env.GROQ_API_KEY && !env.AI_BASE_URL) throw new AIUnavailable('GROQ_API_KEY is not set, so live AI is unavailable.');
      const body = JSON.stringify({
        model, temperature: 0.2,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        response_format: { type: 'json_schema', json_schema: { name, strict: true, schema: z.toJSONSchema(schema) } },
      });
      for (let attempt = 0; ; attempt++) {
        let res: Response | null = null;
        try {
          res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY || 'local'}` }, body, signal: AbortSignal.timeout(Number(env.AI_TIMEOUT_MS) || (env.AI_BASE_URL ? 300_000 : 45_000)) });
        } catch { /* network error or timeout: retried below */ }
        if (res?.ok) {
          const json = await res.json().catch(() => null) as { choices?: { message?: { content?: string } }[]; model?: string; usage?: { prompt_tokens: number; completion_tokens: number } } | null;
          let data: unknown;
          try { data = JSON.parse(json?.choices?.[0]?.message?.content ?? ''); } catch { throw new AIOutputError('The AI reply was not valid JSON.'); }
          const parsed = schema.safeParse(data);
          if (!parsed.success) throw new AIOutputError('The AI reply did not match the expected structure.');
          const usage = json?.usage && { promptTokens: json.usage.prompt_tokens, completionTokens: json.usage.completion_tokens };
          return { data: parsed.data, model: json?.model ?? model, provider: name_, retries: attempt, usage };
        }
        const retryable = !res || res.status === 429 || res.status >= 500;
        const wait = Number(res?.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt;
        if (!retryable || wait > MAX_WAIT_MS || attempt >= Number(env.AI_RETRIES ?? RETRIES)) {
          const who = env.AI_BASE_URL ? new URL(url).host : 'Groq';
          // Account ids in the service's message would otherwise appear on screen.
          const why = res ? (await res.text().catch(() => '')).replace(/\s+/g, ' ').replace(/\b(org|proj|user|key)[_-][\w-]+/g, '$1_…').slice(0, 300) : '';
          const later = wait > MAX_WAIT_MS ? `Try again in about ${Math.ceil(wait / 60_000)} minutes.` : '';
          throw new AIUnavailable(res ? `${who} returned HTTP ${res.status}. ${later} ${why}`.replace(/\s+/g, ' ').trim() : `${who} could not be reached.`);
        }
        await new Promise((r) => setTimeout(r, wait));
      }
    },
  };
}

/**
 * A model served by Ollama on this computer, so development costs no hosted calls. It never falls back to a
 * hosted service: cloud model names and other hosts are refused before anything is sent.
 */
export function ollama(env: Record<string, string | undefined> = process.env): Provider {
  const model = env.OLLAMA_MODEL || 'qwen3.5:4b';
  const base = (env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  return {
    name: 'ollama',
    model,
    async complete({ system, user, schema }) {
      if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname) || /cloud$/i.test(model))
        throw new AIUnavailable(`Local mode only runs models on this computer. Check OLLAMA_BASE_URL and OLLAMA_MODEL (${model}).`);
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(Number(env.AI_TIMEOUT_MS) || 120_000),
        body: JSON.stringify({
          model, stream: false, think: false, format: z.toJSONSchema(schema),
          // Half the cores of an 8-core laptop, a small context and a bounded answer.
          options: { temperature: 0.2, ...(env.OLLAMA_NUM_GPU ? { num_gpu: Number(env.OLLAMA_NUM_GPU) } : {}), num_thread: Number(env.OLLAMA_THREADS) || 4, num_ctx: 4096, num_predict: 1200 },
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      }).catch(() => { throw new AIUnavailable(`Ollama at ${base} is not reachable or took too long. Start it, then try again.`); });
      if (!res.ok) throw new AIUnavailable(`Ollama returned HTTP ${res.status}. ${(await res.text().catch(() => '')).slice(0, 200)}`.trim());
      const json = await res.json().catch(() => null) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number } | null;
      let data: unknown;
      try { data = JSON.parse(json?.message?.content ?? ''); } catch { throw new AIOutputError('The AI reply was not valid JSON.'); }
      const parsed = schema.safeParse(data);
      if (!parsed.success) throw new AIOutputError('The AI reply did not match the expected structure.');
      return { data: parsed.data, model, provider: 'ollama', retries: 0, usage: { promptTokens: json?.prompt_eval_count ?? 0, completionTokens: json?.eval_count ?? 0 } };
    },
  };
}
