import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as tables from './schema.js';

/** @param {string} connectionString */
export function connect(connectionString) {
  const pool = new pg.Pool({ connectionString });
  const db = drizzle(pool, { schema: tables });
  return {
    db,
    async isReady() {
      try {
        await pool.query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },
    close: () => pool.end(),
  };
}

/** @typedef {ReturnType<typeof connect>} Database */
