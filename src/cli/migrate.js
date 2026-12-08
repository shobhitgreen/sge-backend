import { connect } from '../server/db/client.js';
import { migrate } from '../server/db/migrate.js';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env or set it in the environment.');
  process.exit(2);
}

const database = connect(process.env.DATABASE_URL);
try {
  await migrate(database);
  console.log('The database is up to date.');
} finally {
  await database.close();
}
