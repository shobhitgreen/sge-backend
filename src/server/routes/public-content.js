import { Router } from 'express';

/**
 * Published content for the website. Anyone can read it, so it must never include Drafts.
 * @param {{ teamMembers: import('../team/team-members.js').TeamMembers }} dependencies
 */
export function publicContentRoutes({ teamMembers }) {
  const router = Router();

  router.get('/team-members', async (request, response) => {
    response.set('cache-control', 'no-store').json({ teamMembers: await teamMembers.listPublished() });
  });

  return router;
}
