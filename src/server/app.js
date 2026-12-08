import express from 'express';
import { errorHandler, HttpError } from './http/errors.js';
import { originCheck } from './http/origin-check.js';
import { anyAreaPermission, areaPermission, signedInStaff, superAdminOnly } from './http/admin-guards.js';
import { createImages } from './images/images.js';
import { storageFromConfig } from './images/storage.js';
import { createWebsiteNotifier } from './publishing/website.js';
import { imageRoutes } from './routes/images.js';
import { createFaqs } from './faqs/faqs.js';
import { faqRoutes } from './routes/faqs.js';
import { createProducts } from './products/products.js';
import { productRoutes } from './routes/products.js';
import { publishableRoutes } from './routes/publishable.js';
import { publicContentRoutes } from './routes/public-content.js';
import { createTeamMembers } from './team/team-members.js';
import { settingsRoutes } from './routes/settings.js';
import { staffAuthRoutes } from './routes/staff-auth.js';
import { staffMemberRoutes } from './routes/staff-members.js';
import { createStaffAuth } from './staff/staff-auth.js';
import { createStaffMembers } from './staff/staff-members.js';
import { areas } from './staff/permissions.js';

/**
 * @param {{
 *   database: import('./db/client.js').Database,
 *   config: {
 *     appOrigin: string,
 *     trustProxy?: number,
 *     images: import('./config.js').ImageConfig,
 *     website?: import('./config.js').WebsiteConfig | null,
 *   },
 * }} dependencies
 */
export function createApp({ database, config }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ?? false);
  if (config.images.storage === 'local') {
    app.use('/uploads', express.static(config.images.directory, { maxAge: '1y', immutable: true, index: false, fallthrough: false }));
  }
  app.use('/api', originCheck([config.appOrigin]));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (request, response) => {
    const ready = await database.isReady();
    response.status(ready ? 200 : 503).json(ready ? { ok: true, database: 'ready' } : { ok: false });
  });

  const staffAuth = createStaffAuth(database);
  const signedIn = signedInStaff(staffAuth);
  const images = createImages({ database, storage: storageFromConfig(config.images) });
  app.use('/api/admin/auth', staffAuthRoutes({ staffAuth, signedIn, secureCookies: config.appOrigin.startsWith('https:') }));
  app.use('/api/admin/settings', signedIn, settingsRoutes({ staffAuth }));
  app.use('/api/admin/staff', signedIn, superAdminOnly, staffMemberRoutes({ staffMembers: createStaffMembers(database) }));
  app.use('/api/admin/images', signedIn, anyAreaPermission, imageRoutes({ images }));
  for (const area of areas) app.use(`/api/admin/${area}`, signedIn, areaPermission(area));
  const website = createWebsiteNotifier(config.website ?? null);
  const teamMembers = createTeamMembers({ database, images, website });
  const faqs = createFaqs({ database, website });
  const products = createProducts({ database, images, website });
  app.use('/api/admin/team', publishableRoutes({
    listFor: () => teamMembers,
    itemName: 'teamMember',
    listName: 'teamMembers',
    notFound: 'There is no such Team Member.',
  }));
  app.use('/api/admin/faqs', faqRoutes({ faqs }));
  app.use('/api/admin/products', productRoutes({ products }));
  app.use('/api/public', publicContentRoutes({ teamMembers, faqs, products }));
  app.use('/api', () => {
    throw new HttpError(404, 'not-found', 'There is nothing at this address.');
  });
  app.use('/api', errorHandler);
  return app;
}
