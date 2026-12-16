import { sql } from 'drizzle-orm';
import { orderStatuses } from '../orders/status.js';

/** Cards per column; the column total still counts every Order in it. */
export const boardColumnSize = 20;
/** Delivered and Cancelled Orders leave the board this long after their last change. */
const finishedDays = 7;

/** @param {import('../db/client.js').Database} database */
export function createOrderBoard({ db }) {
  return {
    /**
     * Open Orders oldest first, so the longest-waiting work is on top, then recently finished Orders newest first.
     * @returns {Promise<{ columns: Record<import('../orders/status.js').OrderStatus, { total: number, orders: object[] }> }>}
     */
    async columns() {
      const { rows } = await db.execute(sql`with board as (
          select o.id, o.order_number, o.status, o.total_paise::float8 as total_paise, o.placed_at, c.name as customer_name,
            row_number() over (partition by o.status order by
              case when o.status in ('delivered', 'cancelled') then null else o.placed_at end asc,
              o.updated_at desc, o.id) as position,
            count(*) over (partition by o.status)::int as total
          from orders o
          join customers c on c.id = o.customer_id
          where o.status in ('placed', 'confirmed', 'shipped')
            or o.updated_at >= now() - interval ${sql.raw(`'${finishedDays} days'`)}
        )
        select board.order_number, board.status, board.total_paise, board.placed_at, board.customer_name, board.total,
          (select coalesce(sum((line->>'quantity')::int), 0)::int from orders o, jsonb_array_elements(o.lines) as line where o.id = board.id) as items,
          (select max(h.changed_at) from order_status_history h where h.order_id = board.id) as status_since
        from board where position <= ${boardColumnSize}
        order by board.status, position`);
      const columns = /** @type {Record<import('../orders/status.js').OrderStatus, { total: number, orders: object[] }>} */ (
        Object.fromEntries(orderStatuses.map((status) => [status, { total: 0, orders: [] }])));
      for (const row of /** @type {any[]} */ (rows)) {
        const column = columns[row.status];
        column.total = row.total;
        column.orders.push({
          orderNumber: row.order_number, status: row.status, totalPaise: row.total_paise, placedAt: row.placed_at,
          customerName: row.customer_name, items: row.items, statusSince: row.status_since ?? row.placed_at,
        });
      }
      return { columns };
    },
  };
}
