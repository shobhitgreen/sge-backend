import { mountAdminPanel } from './admin-panel.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connect } from './db/client.js';

const config = loadConfig(process.env);
const database = connect(config.databaseUrl);
const app = createApp({ database, config });
await mountAdminPanel(app, { production: config.production });

const server = app.listen(config.port, (error) => {
  if (error) {
    console.error(`sge-backend could not start on port ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`sge-backend is listening on port ${config.port}. Admin panel: ${config.appOrigin}`);
});

async function shutDown() {
  server.close();
  await database.close();
}
process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
