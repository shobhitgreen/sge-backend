import { Router } from 'express';
import { HttpError } from '../http/errors.js';

/**
 * @typedef {import('../team/team-members.js').TeamMember} TeamMember
 * @typedef {import('../publishing/website.js').WebsiteRefresh} WebsiteRefresh
 */

/**
 * The response for a change to one Team Member, saying whether the website refreshed when the change affects it.
 * @param {{ result: 'done', teamMember: TeamMember, website?: WebsiteRefresh }
 *   | { result: 'invalid', problems: Record<string, string> }
 *   | { result: 'not-found' }} outcome
 */
function teamMemberOrThrow(outcome) {
  switch (outcome.result) {
    case 'done': return outcome.website ? { teamMember: outcome.teamMember, website: outcome.website } : { teamMember: outcome.teamMember };
    case 'invalid': throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', outcome.problems);
    case 'not-found': throw new HttpError(404, 'not-found', 'There is no such Team Member.');
  }
}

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
    response.status(201).json(teamMemberOrThrow(await teamMembers.create(request.body)));
  });

  router.put('/order', async (request, response) => {
    const outcome = await teamMembers.reorder(request.body?.ids);
    if (outcome.result === 'invalid') throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', outcome.problems);
    response.json({ teamMembers: await teamMembers.list(), website: outcome.website });
  });

  router.put('/:id', async (request, response) => {
    response.json(teamMemberOrThrow(await teamMembers.update(request.params.id, request.body)));
  });

  router.post('/:id/publish', async (request, response) => {
    response.json(teamMemberOrThrow(await teamMembers.publish(request.params.id)));
  });

  router.post('/:id/unpublish', async (request, response) => {
    response.json(teamMemberOrThrow(await teamMembers.unpublish(request.params.id)));
  });

  router.delete('/:id', async (request, response) => {
    const { website } = teamMemberOrThrow(await teamMembers.remove(request.params.id));
    response.json(website ? { website } : {});
  });

  return router;
}
