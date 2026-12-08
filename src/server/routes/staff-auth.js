import { Router } from 'express';
import { lockoutMinutes, sessionMaxAgeSeconds } from '../staff/staff-auth.js';
import { readCookie, staffCookie } from '../http/cookies.js';
import { HttpError } from '../http/errors.js';

/**
 * @param {{ staffAuth: import('../staff/staff-auth.js').StaffAuth, signedIn: import('express').RequestHandler, secureCookies: boolean }} dependencies
 */
export function staffAuthRoutes({ staffAuth, signedIn, secureCookies }) {
  const router = Router();
  const cookieOptions = { httpOnly: true, sameSite: /** @type {const} */ ('strict'), secure: secureCookies, path: '/' };

  router.post('/login', async (request, response) => {
    const { email, password } = request.body ?? {};
    const fields = {};
    if (typeof email !== 'string' || !email.trim()) fields.email = 'Enter your email address.';
    if (typeof password !== 'string' || !password) fields.password = 'Enter your password.';
    if (Object.keys(fields).length) throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', fields);

    const session = await staffAuth.logIn({ email, password, address: request.ip ?? '' });
    if (session.result !== 'signed-in') {
      throw session.result === 'limited'
        ? new HttpError(429, 'too-many-attempts', `Too many failed attempts. Wait ${lockoutMinutes} minutes and try again.`)
        : new HttpError(401, 'invalid-credentials', 'The email or password is incorrect.');
    }
    response.cookie(staffCookie, session.token, { ...cookieOptions, maxAge: sessionMaxAgeSeconds * 1000 });
    response.json({ staff: session.staff });
  });

  router.post('/logout', async (request, response) => {
    await staffAuth.logOut(readCookie(request, staffCookie));
    response.clearCookie(staffCookie, cookieOptions);
    response.status(204).end();
  });

  router.get('/me', signedIn, (request, response) => {
    response.json({ staff: response.locals.staff });
  });

  return router;
}
