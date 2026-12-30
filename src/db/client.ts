import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

export function connect(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.');
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  return { pool, db: drizzle(pool, { schema }) };
}
export type Db = ReturnType<typeof connect>['db'];
