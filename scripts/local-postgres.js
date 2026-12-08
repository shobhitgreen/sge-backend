import { access, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const root = join(process.cwd(), '.local');
const databaseDir = join(root, 'postgres');
const name = 'sge_backend';
const port = 54330;
const postgres = new EmbeddedPostgres({
  databaseDir,
  user: 'sge',
  password: 'sge_local_only',
  port,
  persistent: true,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--locale=C', '--encoding=UTF8'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
});

await mkdir(root, { recursive: true });
const initialised = await access(join(databaseDir, 'PG_VERSION')).then(() => true, () => false);
if (!initialised) await postgres.initialise();
await postgres.start();
try {
  const client = postgres.getPgClient();
  await client.connect();
  try {
    const present = (await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount > 0;
    if (!present) await postgres.createDatabase(name);
  } finally {
    await client.end();
  }
} catch (error) {
  await postgres.stop();
  throw error;
}
console.log(`Local PostgreSQL is ready on 127.0.0.1:${port} (${name}). Keep this terminal open.`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  try { await postgres.stop(); }
  catch { process.exitCode = 1; }
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
