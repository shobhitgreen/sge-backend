import { Router } from 'express';

/** @param {ReturnType<typeof import('../dashboard/dashboard.js').createDashboard>} dashboard */
export function dashboardRoutes(dashboard) {
  const router = Router();
  router.get('/', async (request, response) => {
    response.set('cache-control', 'no-store');
    response.json({ counts: await dashboard.counts(response.locals.staff) });
  });
  return router;
}
