import { count, eq, isNull } from 'drizzle-orm';
import { blogComments, enquiries, orders } from '../db/schema.js';
import { hasPermission } from '../staff/permissions.js';
import { createActivityFeed } from './activity.js';
import { createOrderBoard } from './board.js';
import { createDashboardMetrics } from './metrics.js';

/** @param {import('../db/client.js').Database} database */
export function createDashboard(database) {
  const { db } = database;
  /** Each count needs view Permission in the area it comes from. */
  const counters = {
    placedOrders: { area: 'orders', table: orders, where: eq(orders.status, 'placed') },
    unreadEnquiries: { area: 'enquiries', table: enquiries, where: isNull(enquiries.readAt) },
    pendingComments: { area: 'blog', table: blogComments, where: eq(blogComments.status, 'pending') },
  };
  const metrics = createDashboardMetrics(database);
  const board = createOrderBoard(database);
  const activity = createActivityFeed(database);

  return {
    /**
     * Work waiting for this Staff member, limited to the areas they can view.
     * @param {import('../staff/staff-member.js').StaffMember} staff
     * @returns {Promise<Partial<Record<keyof typeof counters, number>>>}
     */
    async counts(staff) {
      const visible = Object.entries(counters).filter(([, { area }]) => hasPermission(staff, /** @type {import('../staff/permissions.js').Area} */ (area), 'view'));
      const totals = await Promise.all(visible.map(async ([, { table, where }]) => {
        const [row] = await db.select({ total: count() }).from(table).where(where);
        return row?.total ?? 0;
      }));
      return Object.fromEntries(visible.map(([name], index) => [name, totals[index]]));
    },
    overview: metrics.overview,
    board: board.columns,
    activity: activity.latest,
  };
}
