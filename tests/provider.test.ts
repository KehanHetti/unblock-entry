import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { groq } from '@/ai/provider';
import { provider } from '@/ai/select';

const real = global.fetch;
afterEach(() => { global.fetch = real; });

describe('a local model server', () => {
  it('needs no key, is not labelled Groq and reports token use', async () => {
    let asked = '';
    global.fetch = async (url) => { asked = String(url); return Response.json({ model: 'tiny', choices: [{ message: { content: '{}' } }], usage: { prompt_tokens: 40, completion_tokens: 2 } }); };
    const ai = groq({ AI_BASE_URL: 'http://127.0.0.1:8099/v1', GROQ_MODEL: 'tiny' });
    const r = await ai.complete({ system: '', user: '', name: 'n', schema: z.object({}) });
    expect(asked).toBe('http://127.0.0.1:8099/v1/chat/completions');
    expect(r).toMatchObject({ provider: 'local-server', model: 'tiny', usage: { promptTokens: 40, completionTokens: 2 } });
  });
  it('still needs a key for Groq itself', async () => {
    await expect(groq({}).complete({ system: '', user: '', name: 'n', schema: z.object({}) })).rejects.toThrow(/GROQ_API_KEY/);
  });
});

describe('rate limits', () => {
  const ask = () => groq({ GROQ_API_KEY: 'k' }).complete({ system: '', user: '', name: 'n', schema: z.object({}) });
  it('does not retry when the wait asked for is long, and says how long', async () => {
    let calls = 0;
    global.fetch = async () => { calls++; return new Response('{"error":"Rate limit for organization `org_abc123` reached"}', { status: 429, headers: { 'retry-after': '600' } }); };
    const error = await ask().then(() => null, (e: Error) => e.message);
    expect(calls).toBe(1);
    expect(error).toMatch(/10 minutes/);
    expect(error).not.toMatch(/org_abc123/);
  });
});

it('names a hosted service reached through AI_BASE_URL, not a local server', async () => {
  global.fetch = async () => Response.json({ choices: [{ message: { content: '{}' } }] });
  const r = await groq({ AI_BASE_URL: 'https://example.invalid/v1', GROQ_API_KEY: 'k' }).complete({ system: '', user: '', name: 'n', schema: z.object({}) });
  expect(r.provider).toBe('example.invalid');
});

it('makes exactly one request per call when retries are off', async () => {
  let calls = 0;
  global.fetch = async () => { calls++; return new Response('busy', { status: 429, headers: { 'retry-after': '1' } }); };
  await expect(groq({ GROQ_API_KEY: 'k', AI_RETRIES: '0' }).complete({ system: '', user: '', name: 'n', schema: z.object({}) })).rejects.toThrow(/429/);
  expect(calls).toBe(1);
});

describe('local inference with Ollama', () => {
  const ask = (env: Record<string, string | undefined> = {}) => provider({ AI_PROVIDER: 'ollama', GROQ_API_KEY: 'must-not-be-used', ...env }).complete({ system: 's', user: 'u', name: 'n', schema: z.object({ a: z.string() }) });
  const answer = (content: string) => Response.json({ model: 'qwen3.5:4b', message: { content }, prompt_eval_count: 40, eval_count: 2 });
  it('asks this computer only, with a schema, no thinking and capped resources', async () => {
    let url = '', body: Record<string, unknown> = {}, auth: unknown;
    global.fetch = async (u, init) => { url = String(u); body = JSON.parse(String(init?.body)); auth = (init?.headers as Record<string, string>).authorization; return answer('{"a":"b"}'); };
    const r = await ask();
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    expect(auth).toBeUndefined();
    expect(body).toMatchObject({ model: 'qwen3.5:4b', stream: false, think: false, format: { type: 'object' }, options: { num_thread: 4, num_ctx: 4096, num_predict: 1200 } });
    expect(r).toMatchObject({ provider: 'ollama', model: 'qwen3.5:4b', data: { a: 'b' }, usage: { promptTokens: 40, completionTokens: 2 } });
  });
  it('fails without trying anywhere else', async () => {
    const asked: string[] = [];
    global.fetch = async (u) => { asked.push(String(u)); throw new Error('refused'); };
    await expect(ask()).rejects.toThrow(/Ollama .*not reachable/);
    expect(asked).toEqual(['http://127.0.0.1:11434/api/chat']);
  });
  it('rejects unusable output', async () => {
    global.fetch = async () => answer('not json');
    await expect(ask()).rejects.toThrow(/not valid JSON/);
  });
  it.each([{ OLLAMA_MODEL: 'qwen3.5:cloud' }, { OLLAMA_MODEL: 'gpt-oss:120b-cloud' }, { OLLAMA_BASE_URL: 'https://ollama.com' }])('refuses anything that leaves this computer: %j', async (env) => {
    let calls = 0;
    global.fetch = async () => { calls++; return answer('{"a":"b"}'); };
    await expect(ask(env)).rejects.toThrow(/this computer/);
    expect(calls).toBe(0);
  });
  it('is chosen only when asked for', () => {
    expect(provider({}).name).toBe('groq');
    expect(provider({ AI_PROVIDER: 'classifier' }).name).toBe('local-demo');
    expect(() => provider({ AI_PROVIDER: 'olama' })).toThrow(/AI_PROVIDER/);
  });
});
