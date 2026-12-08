import { fileURLToPath } from 'node:url';
import { migrate as runMigrations } from 'drizzle-orm/node-postgres/migrator';

const migrationsFolder = fileURLToPath(new URL('../../../drizzle', import.meta.url));

/** @param {import('./client.js').Database} database */
export async function migrate(database) {
  await runMigrations(database.db, { migrationsFolder });
}
