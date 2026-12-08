import { connect } from '../server/db/client.js';
import { migrate } from '../server/db/migrate.js';
import { requireDatabaseUrl } from './environment.js';

const database = connect(requireDatabaseUrl());
try {
  await migrate(database);
  console.log('The database is up to date.');
} finally {
  await database.close();
}
