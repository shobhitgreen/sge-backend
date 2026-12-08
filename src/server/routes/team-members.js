import { Router } from 'express';
import { HttpError } from '../http/errors.js';

/**
 * @template T
 * @param {T} outcome
 * @returns {Exclude<T, { result: 'invalid' | 'not-found' }>}
 */
function doneOrThrow(outcome) {
  const { result } = /** @type {{ result: string, problems?: Record<string, string> }} */ (outcome);
  if (result === 'invalid') {
    throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', /** @type {any} */ (outcome).problems);
  }
  if (result === 'not-found') throw new HttpError(404, 'not-found', 'There is no such Team Member.');
  return /** @type {any} */ (outcome);
}

/**
 * Responds with the Team Member and, when the change affects the website, whether the website refreshed.
 * @param {{ teamMember: object, website?: string }} outcome
 */
const body = ({ teamMember, website }) => (website ? { teamMember, website } : { teamMember });

/**
 * Team Members management; use after `signedInStaff` and `areaPermission('team')`.
 * @param {{ teamMembers: import('../team/team-members.js').TeamMembers }} dependencies
 */
export function teamMemberRoutes({ teamMembers }) {
  const router = Router();

  router.get('/', async (request, response) => {
    response.json({ teamMembers: await teamMembers.list() });
  });

  router.post('/', async (request, response) => {
    response.status(201).json(body(doneOrThrow(await teamMembers.create(request.body))));
  });

  router.put('/order', async (request, response) => {
    const { website } = doneOrThrow(await teamMembers.reorder(request.body?.ids));
    response.json({ teamMembers: await teamMembers.list(), website });
  });

  router.put('/:id', async (request, response) => {
    response.json(body(doneOrThrow(await teamMembers.update(request.params.id, request.body))));
  });

  router.post('/:id/publish', async (request, response) => {
    response.json(body(doneOrThrow(await teamMembers.publish(request.params.id))));
  });

  router.post('/:id/unpublish', async (request, response) => {
    response.json(body(doneOrThrow(await teamMembers.unpublish(request.params.id))));
  });

  router.delete('/:id', async (request, response) => {
    const { website } = doneOrThrow(await teamMembers.remove(request.params.id));
    response.json(website ? { website } : {});
  });

  return router;
}
