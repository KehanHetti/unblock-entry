import { connect } from '@/db/client';
import { local } from '@/ai/local';
import { providerName } from '@/ai/provider';
import { provider } from '@/ai/select';
import { createStore, type Store } from './store';

export const isDemo = () => process.env.UNBLOCK_DEMO === '1';

async function create(): Promise<Store> {
  // With no database configured the register lives in memory: the model is still real, but nothing is kept.
  if (!isDemo() && process.env.DATABASE_URL) return createStore(connect().db, () => provider());
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const db = drizzle(new PGlite());
  await migrate(db, { migrationsFolder: 'drizzle' });
  // Both drivers expose the same query builder; only the result types differ.
  return createStore(db as unknown as ReturnType<typeof connect>['db'], isDemo() ? local : () => provider());
}

const globals = globalThis as { unblockStore?: Promise<Store> };
export const getStore = () => (globals.unblockStore ??= create());
export const aiStatus = () => isDemo() || process.env.AI_PROVIDER === 'classifier'
  ? { available: true, demo: true, provider: 'Local demo', model: local().model }
  : process.env.AI_PROVIDER === 'ollama' ? { available: true, demo: false, provider: 'Ollama on this computer', model: provider().model }
  : { available: !!(process.env.GROQ_API_KEY || process.env.AI_BASE_URL), demo: false, provider: { groq: 'Groq', 'local-server': 'Local model server' }[providerName()] ?? providerName(), model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b' };
