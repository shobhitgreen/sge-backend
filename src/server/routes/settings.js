import { Router } from 'express';
import { HttpError } from '../http/errors.js';
import { lockoutMinutes } from '../staff/staff-auth.js';

/**
 * The signed-in Staff member's own account settings; use after `signedInStaff`.
 * @param {{ staffAuth: import('../staff/staff-auth.js').StaffAuth }} dependencies
 */
export function settingsRoutes({ staffAuth }) {
  const router = Router();

  router.post('/password', async (request, response) => {
    const { currentPassword, newPassword } = request.body ?? {};
    const change = await staffAuth.changePassword({
      staffId: response.locals.staff.id,
      token: response.locals.sessionToken,
      currentPassword,
      newPassword,
    });
    if (change.result === 'limited') {
      throw new HttpError(429, 'too-many-attempts', `Too many wrong passwords. Wait ${lockoutMinutes} minutes and try again.`);
    }
    if (change.result === 'invalid') throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', change.problems);
    response.status(204).end();
  });

  return router;
}
