import { Router } from 'express';
import { readCookie } from '../http/cookies.js';
import { HttpError } from '../http/errors.js';
import { staffCookie } from './staff-auth.js';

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
      token: readCookie(request, staffCookie),
      currentPassword,
      newPassword,
    });
    if (change.result === 'invalid') throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', change.problems);
    response.status(204).end();
  });

  return router;
}
