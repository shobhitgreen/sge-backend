import { Router } from 'express';
import { dashboardRanges } from '../dashboard/metrics.js';
import { areaPermission } from '../http/admin-guards.js';
import { HttpError } from '../http/errors.js';

/** @param {ReturnType<typeof import('../dashboard/dashboard.js').createDashboard>} dashboard */
export function dashboardRoutes(dashboard) {
  const router = Router();
  router.use((request, response, next) => { response.set('cache-control', 'no-store'); next(); });
  router.get('/', async (request, response) => {
    response.json({ counts: await dashboard.counts(response.locals.staff) });
  });

  router.get('/overview', async (request, response) => {
    const { range = '7d' } = request.query;
    if (typeof range !== 'string' || !Object.hasOwn(dashboardRanges, range)) {
      throw new HttpError(400, 'invalid-input', 'Choose today, 7d or 30d.');
    }
    response.json(await dashboard.overview(response.locals.staff, /** @type {import('../dashboard/metrics.js').DashboardRange} */ (range)));
  });

  router.get('/board', areaPermission('orders', 'view'), async (request, response) => {
    response.json(await dashboard.board());
  });

  router.get('/activity', async (request, response) => {
    response.json({ events: await dashboard.activity(response.locals.staff) });
  });
  return router;
}
