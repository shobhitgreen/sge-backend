import { Router } from 'express';
import { HttpError } from '../http/errors.js';

/**
 * @param {import('../staff/staff-members.js').Outcome} outcome
 * @returns {import('../staff/staff-member.js').StaffMember}
 */
function staffOrThrow(outcome) {
  switch (outcome.result) {
    case 'done': return outcome.staff;
    case 'invalid': throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', outcome.problems);
    case 'not-found': throw new HttpError(404, 'not-found', 'There is no such Staff member.');
    case 'super-admin': throw new HttpError(409, 'super-admin', 'The Super Admin account is managed in Settings and with the setup commands.');
  }
}

/**
 * Staff member management, for the Super Admin only.
 * @param {{ staffMembers: import('../staff/staff-members.js').StaffMembers }} dependencies
 */
export function staffMemberRoutes({ staffMembers }) {
  const router = Router();

  router.get('/', async (request, response) => {
    response.json({ staff: await staffMembers.list() });
  });

  router.post('/', async (request, response) => {
    response.status(201).json({ staff: staffOrThrow(await staffMembers.create(request.body ?? {})) });
  });

  router.put('/:id/permissions', async (request, response) => {
    response.json({ staff: staffOrThrow(await staffMembers.setPermissions(request.params.id, request.body?.permissions)) });
  });

  router.post('/:id/deactivate', async (request, response) => {
    response.json({ staff: staffOrThrow(await staffMembers.deactivate(request.params.id)) });
  });

  router.post('/:id/reactivate', async (request, response) => {
    response.json({ staff: staffOrThrow(await staffMembers.reactivate(request.params.id)) });
  });

  router.post('/:id/password', async (request, response) => {
    response.json({ staff: staffOrThrow(await staffMembers.resetPassword(request.params.id, request.body?.password)) });
  });

  return router;
}
