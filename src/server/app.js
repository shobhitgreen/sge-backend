import express from 'express';
import { createCart } from './cart/cart.js';
import { createCustomers } from './customers/customers.js';
import { createDeliveryAddresses } from './customers/delivery-addresses.js';
import { createStaffCustomers } from './customers/staff-customers.js';
import { createDashboard } from './dashboard/dashboard.js';
import { enquiryAlert } from './email/enquiry-alert.js';
import { createMailer } from './email/mailer.js';
import { createEnquiries } from './enquiries/enquiries.js';
import { browserCors, withLoopbackTwins } from './http/cors.js';
import { errorHandler, HttpError } from './http/errors.js';
import { originCheck } from './http/origin-check.js';
import { anyAreaPermission, areaPermission, signedInStaff, superAdminOnly } from './http/admin-guards.js';
import { createImages } from './images/images.js';
import { storageFromConfig } from './images/storage.js';
import { createWebsiteNotifier } from './publishing/website.js';
import { createContent } from './content.js';
import { createBlogComments } from './blog/comments.js';
import { blogRoutes } from './routes/blog.js';
import { staffBlogCommentRoutes } from './routes/blog-comments.js';
import { createCustomerOrders } from './orders/customer-orders.js';
import { createStaffOrders } from './orders/staff-orders.js';
import { createOrderNotifier } from './orders/order-notifications.js';
import { customerRoutes } from './routes/customers.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { publicEnquiryRoutes, staffEnquiryRoutes } from './routes/enquiries.js';
import { imageRoutes } from './routes/images.js';
import { faqRoutes } from './routes/faqs.js';
import { productRoutes } from './routes/products.js';
import { publishableRoutes } from './routes/publishable.js';
import { publicContentRoutes } from './routes/public-content.js';
import { createProductReviews } from './products/reviews.js';
import { createProductImports } from './products/imports.js';
import { publicSeoRoutes, staffSeoRoutes } from './routes/seo.js';
import { settingsRoutes } from './routes/settings.js';
import { staffAuthRoutes } from './routes/staff-auth.js';
import { staffCustomerRoutes } from './routes/staff-customers.js';
import { staffMemberRoutes } from './routes/staff-members.js';
import { staffOrderRoutes } from './routes/staff-orders.js';
import { createStaffAuth } from './staff/staff-auth.js';
import { createSeo } from './seo/seo.js';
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
 *     browserOrigins?: string[],
 *     email?: import('./config.js').EmailConfig | null,
 *     whatsapp?: import('./orders/order-notifications.js').WhatsAppConfig | null,
 *   },
 *   mailer?: import('./email/mailer.js').Mailer,
 * }} dependencies `mailer` replaces the one built from `config.email`, for tests.
 */
export function createApp({ database, config, mailer = createMailer(config.email) }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ?? false);
  if (config.images.storage === 'local') {
    app.use('/uploads', express.static(config.images.directory, { maxAge: '1y', immutable: true, index: false, fallthrough: false }));
  }
  const browserOrigins = withLoopbackTwins([config.appOrigin, ...(config.browserOrigins ?? [])]);
  app.use('/api', browserCors(browserOrigins));
  app.use('/api', originCheck(browserOrigins));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (request, response) => {
    const ready = await database.isReady();
    response.status(ready ? 200 : 503).json(ready ? { ok: true, database: 'ready' } : { ok: false });
  });

  const staffAuth = createStaffAuth(database);
  const signedIn = signedInStaff(staffAuth);
  const images = createImages({ database, storage: storageFromConfig(config.images) });
  const addresses = createDeliveryAddresses(database);
  const orders = createCustomerOrders(database);
  const blogComments = createBlogComments(database);
  const reviews = createProductReviews({ database, images });
  const enquiries = createEnquiries(database, async (enquiry) => {
    if (mailer.enabled) await mailer.send(enquiryAlert(enquiry, mailer.staffTo, `${config.appOrigin}/admin/enquiries/${enquiry.id}`));
  });
  app.use('/api/customer', customerRoutes({
    customers: createCustomers(database),
    addresses,
    cart: createCart(database),
    orders,
    notifyOrder: createOrderNotifier({ mailer, appOrigin: config.appOrigin, whatsapp: config.whatsapp }),
    blogComments,
    reviews,
    images,
    secureCookies: config.appOrigin.startsWith('https:'),
  }));
  app.use('/api/admin/auth', staffAuthRoutes({ staffAuth, signedIn, secureCookies: config.appOrigin.startsWith('https:') }));
  app.use('/api/admin/settings', signedIn, settingsRoutes({ staffAuth }));
  app.use('/api/admin/staff', signedIn, superAdminOnly, staffMemberRoutes({ staffMembers: createStaffMembers(database) }));
  app.use('/api/admin/images', signedIn, anyAreaPermission, imageRoutes({ images }));
  app.use('/api/admin/dashboard', signedIn, dashboardRoutes(createDashboard(database)));
  // Opening an Enquiry records its read status and still only requires view permission.
  for (const area of areas.filter((area) => area !== 'enquiries')) app.use(`/api/admin/${area}`, signedIn, areaPermission(area));
  app.use('/api/admin/enquiries', signedIn, staffEnquiryRoutes(enquiries));
  app.use('/api/admin/customers', staffCustomerRoutes({ customers: createStaffCustomers(database), addresses, orders }));
  app.use('/api/admin/orders', staffOrderRoutes(createStaffOrders(database)));
  const website = createWebsiteNotifier(config.website ?? null);
  const content = createContent({ database, images, website });
  const seo = createSeo(database, images, website);
  app.use('/api/admin/seo', staffSeoRoutes(seo));
  app.use('/api/admin/blog/comments', staffBlogCommentRoutes(blogComments));
  app.use('/api/admin/blog', blogRoutes(content.blog));
  // Hiding a Team Member needs edit Permission. Deleting one is permanent, so only the Super Admin can do it.
  app.use('/api/admin/team', (request, response, next) => {
    if (request.method === 'DELETE' && !response.locals.staff.isSuperAdmin) {
      throw new HttpError(403, 'super-admin-only', 'Only the Super Admin can delete a Team Member. Hide them from the website instead.');
    }
    next();
  });
  app.use('/api/admin/team', publishableRoutes({
    listFor: () => content.teamMembers,
    itemName: 'teamMember',
    listName: 'teamMembers',
    notFound: 'There is no such Team Member.',
  }));
  app.use('/api/admin/faqs', faqRoutes({ faqs: content.faqs }));
  app.use('/api/admin/products', productRoutes({
    products: content.products,
    imports: createProductImports({ database, products: content.products, images }),
    reviews,
  }));
  app.use('/api/admin/projects', publishableRoutes({
    listFor: () => content.projects,
    itemName: 'project',
    listName: 'projects',
    notFound: 'There is no such Project.',
  }));
  app.use('/api/admin/gallery', publishableRoutes({
    listFor: () => content.albums,
    itemName: 'album',
    listName: 'albums',
    notFound: 'There is no such custom Album.',
  }));
  app.use('/api/public/enquiries', publicEnquiryRoutes(enquiries));
  app.use('/api/public', publicSeoRoutes(seo));
  app.use('/api/public', publicContentRoutes(content, blogComments, reviews));
  app.use('/api', () => {
    throw new HttpError(404, 'not-found', 'There is nothing at this address.');
  });
  app.use('/api', errorHandler);
  return app;
}
