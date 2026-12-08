import express from 'express';
import { errorHandler, HttpError } from './http/errors.js';
import { originCheck } from './http/origin-check.js';
import { staffAuthRoutes } from './routes/staff-auth.js';
import { createStaffAuth } from './staff/staff-auth.js';

/**
 * @param {{ database: import('./db/client.js').Database, config: { appOrigin: string, trustProxy?: number } }} dependencies
 */
export function createApp({ database, config }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ?? false);
  app.use('/api', originCheck([config.appOrigin]));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (request, response) => {
    const ready = await database.isReady();
    response.status(ready ? 200 : 503).json(ready ? { ok: true, database: 'ready' } : { ok: false });
  });

  const staffAuth = createStaffAuth(database);
  app.use('/api/admin/auth', staffAuthRoutes({ staffAuth, secureCookies: config.appOrigin.startsWith('https:') }));
  app.use('/api', () => {
    throw new HttpError(404, 'not-found', 'There is nothing at this address.');
  });
  app.use('/api', errorHandler);
  return app;
}
