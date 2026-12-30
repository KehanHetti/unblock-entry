import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { connect } from '@/db/client';
import { createStore } from '@/server/store';
import { parseWorkbook } from '@/import/workbook';
import { buildView } from '@/domain/rules';
import { exportWorkbook } from '@/import/export';
import { local } from '@/ai/local';
import { fixtureWorkbook } from './fixture';

const { db, pool } = connect(process.env.TEST_DATABASE_URL ?? 'postgres://unblock:unblock@localhost:5432/unblock_test');
const store = createStore(db, () => local());
beforeAll(() => migrate(db, { migrationsFolder: 'drizzle' }));
afterAll(() => pool.end());

const register = (n: number) => fixtureWorkbook((wb) => {
  const reg = wb.getWorksheet('Register')!;
  const base = (reg.getRow(2).values as unknown[]).slice(1);
  const have = reg.rowCount - 1;
  for (let i = 0; i < n - have; i++) reg.addRow(base.map((v, c) => (c === 0 ? `X-${i}` : c === 1 ? `Project ${i % 40}` : v)) as never);
});

describe('large registers', () => {
  // Above about 3,000 rows a single insert passes PostgreSQL's limit of 65,535 parameters.
  it.each([20, 100, 1000, 5000, 10000])('imports, reads and exports %i items', async (n) => {
    const file = await register(n);
    const time = async <T,>(work: () => Promise<T> | T) => { const t = performance.now(); const value = await work(); return { value, ms: Math.round(performance.now() - t) }; };
    const parse = await time(() => parseWorkbook(file));
    const rules = await time(() => buildView(parse.value.state));
    const imported = await time(() => store.importWorkbook(file, 'scale.xlsx'));
    const snap = await time(() => store.snapshot(imported.value));
    const exported = await time(() => exportWorkbook(parse.value.state));
    expect(snap.value.view.items).toHaveLength(n);
    console.log(`SCALE items=${n} fileKB=${Math.round(file.length / 1024)} parse=${parse.ms} rules=${rules.ms} import=${imported.ms} snapshot=${snap.ms} export=${exported.ms} snapshotKB=${Math.round(JSON.stringify(snap.value).length / 1024)} heapMB=${Math.round(process.memoryUsage().heapUsed / 1e6)}`);
  }, 120_000);
});
