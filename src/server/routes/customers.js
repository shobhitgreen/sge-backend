import { Router } from 'express';
import { customerPasswordProblem, customerProfile, customerSignup, deliveryAddress, hasCustomerPassword, validateCustomerFields } from '../customers/customer-input.js';
import { customerRetryMessage } from '../customers/customers.js';
import { customerCookie, readCookie } from '../http/cookies.js';
import { HttpError } from '../http/errors.js';
import { cartRoutes } from './cart.js';
import { customerBlogCommentRoutes } from './blog-comments.js';
import { checkoutRoutes, customerOrderRoutes } from './customer-orders.js';
import { customerReviewRoutes } from './product-reviews.js';

const notSignedIn = () => new HttpError(401, 'not-signed-in', 'Log in to continue.');
const limited = () => new HttpError(429, 'too-many-attempts', customerRetryMessage);
const addressNotFound = () => new HttpError(404, 'not-found', 'There is no such delivery address.');

/** @param {{
 *   customers: ReturnType<typeof import('../customers/customers.js').createCustomers>,
 *   addresses: ReturnType<typeof import('../customers/delivery-addresses.js').createDeliveryAddresses>,
 *   cart: ReturnType<typeof import('../cart/cart.js').createCart>,
 *   orders: ReturnType<typeof import('../orders/customer-orders.js').createCustomerOrders>,
 *   notifyOrder: ReturnType<typeof import('../orders/order-notifications.js').createOrderNotifier>,
 *   blogComments: import('../blog/comments.js').BlogComments,
 *   reviews: import('../products/reviews.js').ProductReviews,
 *   images: import('../images/images.js').Images,
 *   secureCookies: boolean,
 * }} dependencies */
export function customerRoutes({ customers, addresses, cart, orders, notifyOrder, blogComments, reviews, images, secureCookies }) {
  const router = Router();
  const cookieOptions = { httpOnly: true, sameSite: /** @type {const} */ ('strict'), secure: secureCookies, path: '/api/customer' };
  router.use((request, response, next) => {
    response.set('cache-control', 'no-store');
    next();
  });

  router.post('/auth/signup', async (request, response) => {
    const customer = await customers.signup(customerSignup(request.body ?? {}));
    if (!customer) throw new HttpError(409, 'email-in-use', 'This email address is already registered.', {
      email: 'This email address is already registered.',
    });
    response.status(201).json({ customer });
  });

  router.post('/auth/login', async (request, response) => {
    const { email, password, keepLoggedIn } = request.body ?? {};
    validateCustomerFields({
      email: typeof email !== 'string' || !email.trim() || email.trim().length > 254 ? 'Enter your email address.' : null,
      password: hasCustomerPassword(password) ? null : 'Enter your password.',
      keepLoggedIn: keepLoggedIn === undefined || typeof keepLoggedIn === 'boolean' ? null : 'Choose whether to stay logged in.',
    });
    const session = await customers.logIn({ email, password, keepLoggedIn: keepLoggedIn === true, address: request.ip ?? '' });
    if (session.result === 'limited') throw limited();
    if (session.result === 'deactivated') throw new HttpError(403, 'customer-deactivated', 'Your access has been deactivated. Contact Shobhit Green Energy for help.');
    if (session.result !== 'signed-in') throw new HttpError(401, 'invalid-credentials', 'The email or password is incorrect.');
    response.cookie(customerCookie, session.token, { ...cookieOptions, maxAge: session.maxAgeSeconds * 1000 });
    response.json({ customer: session.customer });
  });

  router.post('/auth/logout', async (request, response) => {
    await customers.logOut(readCookie(request, customerCookie));
    response.clearCookie(customerCookie, cookieOptions);
    response.status(204).end();
  });

  /** @type {import('express').RequestHandler} */
  const signedIn = async (request, response, next) => {
    const token = readCookie(request, customerCookie);
    const customer = await customers.forSession(token);
    if (!customer) throw notSignedIn();
    response.locals.customer = customer;
    response.locals.customerToken = token;
    next();
  };

  router.get('/auth/me', signedIn, (request, response) => response.json({ customer: response.locals.customer }));
  router.use('/cart', signedIn, cartRoutes(cart));
  router.use('/checkout', signedIn, checkoutRoutes({ orders, addresses, cart, notifyOrder }));
  router.use('/orders', signedIn, customerOrderRoutes(orders));
  router.use('/blog', signedIn, customerBlogCommentRoutes(blogComments));
  router.use(signedIn, customerReviewRoutes({ reviews, images }));

  router.put('/profile', signedIn, async (request, response) => {
    const profile = customerProfile(request.body ?? {});
    validateCustomerFields(profile.problems);
    const customer = await customers.updateProfile(response.locals.customer.id, profile.value);
    if (!customer) throw notSignedIn();
    response.json({ customer });
  });

  router.put('/profile/password', signedIn, async (request, response) => {
    const { currentPassword, newPassword } = request.body ?? {};
    validateCustomerFields({
      currentPassword: hasCustomerPassword(currentPassword) ? null : 'Enter your current password.',
      newPassword: customerPasswordProblem(newPassword),
    });
    const result = await customers.changePassword({
      id: response.locals.customer.id, token: response.locals.customerToken, currentPassword, newPassword,
    });
    if (result === 'limited') throw limited();
    if (result === 'signed-out') throw notSignedIn();
    if (result === 'changed-elsewhere') throw new HttpError(409, 'account-changed', 'Your sign-in details changed. Log in again to update your password.');
    if (result === 'incorrect') validateCustomerFields({ currentPassword: 'Your current password is incorrect.' });
    response.status(204).end();
  });

  router.get('/addresses', signedIn, async (request, response) => {
    response.json({ addresses: await addresses.list(response.locals.customer.id) });
  });

  router.post('/addresses', signedIn, async (request, response) => {
    const address = await addresses.create(response.locals.customer.id, deliveryAddress(request.body ?? {}));
    response.status(201).json({ address });
  });

  router.put('/addresses/:id', signedIn, async (request, response) => {
    const address = await addresses.update(response.locals.customer.id, String(request.params.id), deliveryAddress(request.body ?? {}));
    if (!address) throw addressNotFound();
    response.json({ address });
  });

  router.delete('/addresses/:id', signedIn, async (request, response) => {
    if (!await addresses.remove(response.locals.customer.id, String(request.params.id))) throw addressNotFound();
    response.status(204).end();
  });

  return router;
}
