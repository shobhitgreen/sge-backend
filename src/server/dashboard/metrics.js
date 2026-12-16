import { sql } from 'drizzle-orm';
import { hasPermission } from '../staff/permissions.js';

/**
 * Each range ends now and starts at midnight India time, `days - 1` days ago. The previous period covers the same
 * elapsed time one span earlier, so "today so far" compares with "yesterday up to the same time".
 */
export const dashboardRanges = /** @type {const} */ ({
  today: { days: 1, unit: 'hour' },
  '7d': { days: 7, unit: 'day' },
  '30d': { days: 30, unit: 'day' },
});

/** @typedef {keyof typeof dashboardRanges} DashboardRange */
/** @typedef {import('../staff/staff-member.js').StaffMember} StaffMember */
/** @typedef {{ current: number, previous: number }} Comparison */

const zone = sql.raw(`'Asia/Kolkata'`);
const stockOrder = ['out', 'marked-out', 'backorder', 'low'];

/** @param {DashboardRange} range */
function period(range) {
  const { days, unit } = dashboardRanges[range];
  const bounds = sql`(select
    (date_trunc('day', now() at time zone ${zone}) - interval ${sql.raw(`'${days - 1} days'`)}) at time zone ${zone} as start,
    now() as finish,
    interval ${sql.raw(`'${days} days'`)} as span) as b`;
  return { bounds, unit: sql.raw(`'${unit}'`), step: sql.raw(`interval '1 ${unit}'`) };
}

/** Rows whose timestamp falls in the current period or the matching stretch of the previous one. */
const inEitherPeriod = (column) => sql`${column} >= b.start - b.span and (${column} >= b.start or ${column} <= b.finish - b.span)`;

/** @param {{ current: number, previous: number }} row */
const compare = ({ current, previous }) => ({ current: Number(current), previous: Number(previous) });

/** @param {import('../db/client.js').Database} database */
export function createDashboardMetrics({ db }) {
  /** @template T @param {import('drizzle-orm').SQL} query @returns {Promise<T[]>} */
  const rows = async (query) => /** @type {T[]} */ ((await db.execute(query)).rows);

  /** @param {DashboardRange} range @param {boolean} withStaff */
  async function orderMetrics(range, withStaff) {
    const { bounds, unit, step } = period(range);
    const [totals, delivered, series, statuses, topProducts, staffHandling] = await Promise.all([
      rows(sql`select
          count(*) filter (where o.placed_at >= b.start)::int as orders,
          count(*) filter (where o.placed_at < b.start)::int as previous_orders,
          coalesce(sum(o.total_paise) filter (where o.placed_at >= b.start and o.status <> 'cancelled'), 0)::float8 as value_paise,
          coalesce(sum(o.total_paise) filter (where o.placed_at < b.start and o.status <> 'cancelled'), 0)::float8 as previous_value_paise,
          count(*) filter (where o.placed_at >= b.start and o.status = 'cancelled')::int as cancelled,
          count(*) filter (where o.placed_at < b.start and o.status = 'cancelled')::int as previous_cancelled
        from ${bounds} join orders o on ${inEitherPeriod(sql`o.placed_at`)}`),
      rows(sql`select
          coalesce(sum(o.total_paise) filter (where h.changed_at >= b.start), 0)::float8 as current,
          coalesce(sum(o.total_paise) filter (where h.changed_at < b.start), 0)::float8 as previous
        from ${bounds}
        join order_status_history h on h.status = 'delivered' and ${inEitherPeriod(sql`h.changed_at`)}
        join orders o on o.id = h.order_id`),
      rows(sql`with buckets as (
          select generate_series(date_trunc(${unit}, b.start at time zone ${zone}), date_trunc(${unit}, b.finish at time zone ${zone}), ${step}) as bucket
          from ${bounds}
        ), placed as (
          select date_trunc(${unit}, o.placed_at at time zone ${zone}) as bucket, count(*)::int as orders,
            coalesce(sum(o.total_paise) filter (where o.status <> 'cancelled'), 0)::float8 as value_paise
          from ${bounds} join orders o on o.placed_at >= b.start
          group by 1
        )
        select to_char(buckets.bucket, 'YYYY-MM-DD"T"HH24:MI') as bucket, coalesce(placed.orders, 0)::int as orders,
          coalesce(placed.value_paise, 0)::float8 as value_paise
        from buckets left join placed using (bucket) order by buckets.bucket`),
      rows(sql`select o.status, count(*)::int as count from ${bounds} join orders o on o.placed_at >= b.start group by o.status`),
      rows(sql`select line->>'productId' as product_id,
          (array_agg(line->>'productName' order by o.placed_at desc))[1] as name,
          sum((line->>'quantity')::int)::int as quantity,
          sum((line->>'lineTotalPaise')::bigint)::float8 as value_paise
        from ${bounds}
        join orders o on o.placed_at >= b.start and o.status <> 'cancelled'
        cross join lateral jsonb_array_elements(o.lines) as line
        group by 1 order by quantity desc, value_paise desc limit 5`),
      withStaff ? rows(sql`select h.actor_id as id, max(h.actor_name) as name, count(*)::int as changes
        from ${bounds} join order_status_history h on h.changed_at >= b.start and h.actor_type = 'staff'
        group by h.actor_id order by changes desc, name limit 8`) : null,
    ]);
    const [row] = /** @type {any[]} */ (totals);
    const kept = row.orders - row.cancelled, keptBefore = row.previous_orders - row.previous_cancelled;
    return {
      orders: compare({ current: row.orders, previous: row.previous_orders }),
      valuePaise: compare({ current: row.value_paise, previous: row.previous_value_paise }),
      averageValuePaise: compare({
        current: kept ? Math.round(row.value_paise / kept) : 0,
        previous: keptBefore ? Math.round(row.previous_value_paise / keptBefore) : 0,
      }),
      cancelled: compare({ current: row.cancelled, previous: row.previous_cancelled }),
      deliveredValuePaise: compare(/** @type {any} */ (delivered[0])),
      series: series.map((/** @type {any} */ point) => ({ bucket: point.bucket, orders: point.orders, valuePaise: point.value_paise })),
      statuses: Object.fromEntries(statuses.map((/** @type {any} */ { status, count }) => [status, count])),
      topProducts: topProducts.map((/** @type {any} */ product) => ({
        productId: product.product_id, name: product.name, quantity: product.quantity, valuePaise: product.value_paise,
      })),
      ...(staffHandling && { staffHandling }),
    };
  }

  /** @param {DashboardRange} range */
  async function enquiryMetrics(range) {
    const { bounds, unit, step } = period(range);
    const [[row], series] = await Promise.all([
      rows(sql`select
          (select count(*) from enquiries where handled_at is null)::int as open,
          (select count(*) from enquiries where read_at is null)::int as unread,
          count(e.id) filter (where e.created_at >= b.start)::int as current,
          count(e.id) filter (where e.created_at < b.start)::int as previous,
          percentile_cont(0.5) within group (order by extract(epoch from e.read_at - e.created_at))
            filter (where e.created_at >= b.start and e.read_at is not null) / 60 as median_read_minutes,
          percentile_cont(0.5) within group (order by extract(epoch from e.handled_at - e.created_at))
            filter (where e.created_at >= b.start and e.handled_at is not null) / 60 as median_handle_minutes
        from ${bounds} left join enquiries e on ${inEitherPeriod(sql`e.created_at`)}`),
      rows(sql`with buckets as (
          select generate_series(date_trunc(${unit}, b.start at time zone ${zone}), date_trunc(${unit}, b.finish at time zone ${zone}), ${step}) as bucket
          from ${bounds}
        ), received as (
          select date_trunc(${unit}, e.created_at at time zone ${zone}) as bucket, count(*)::int as count
          from ${bounds} join enquiries e on e.created_at >= b.start group by 1
        )
        select to_char(buckets.bucket, 'YYYY-MM-DD"T"HH24:MI') as bucket, coalesce(received.count, 0)::int as count
        from buckets left join received using (bucket) order by buckets.bucket`),
    ]);
    const minutes = (value) => value == null ? null : Math.round(Number(value));
    const totals = /** @type {any} */ (row);
    return {
      received: compare(totals), open: totals.open, unread: totals.unread,
      medianReadMinutes: minutes(totals.median_read_minutes), medianHandleMinutes: minutes(totals.median_handle_minutes),
      series,
    };
  }

  /** @param {DashboardRange} range */
  async function customerMetrics(range) {
    const { bounds } = period(range);
    const [row] = await rows(sql`select
        count(c.id) filter (where c.created_at >= b.start)::int as current,
        count(c.id) filter (where c.created_at < b.start)::int as previous
      from ${bounds} left join customers c on ${inEitherPeriod(sql`c.created_at`)}`);
    return { newCustomers: compare(/** @type {any} */ (row)) };
  }

  async function stockMetrics() {
    const graded = sql`with packs as (
        select p.id as product_id, p.draft->>'name' as product_name, pack->>'id' as pack_id, pack->>'label' as pack_label,
          coalesce((pack->>'outOfStock')::boolean, false) as marked_out, i.quantity, i.low_stock_threshold, i.backorder
        from products p
        cross join lateral jsonb_array_elements(coalesce(p.draft->'packSizes', '[]'::jsonb)) as pack
        left join product_pack_inventory i on i.product_id = p.id and i.pack_size_id::text = lower(pack->>'id')
        where p.archived_at is null
      ), graded as (
        select *, case
          when marked_out then 'marked-out'
          when quantity is null then 'untracked'
          when quantity <= 0 and backorder then 'backorder'
          when quantity <= 0 then 'out'
          when quantity <= low_stock_threshold then 'low'
          else 'in-stock' end as state
        from packs
      )`;
    const [counts, urgent] = await Promise.all([
      rows(sql`${graded} select state, count(*)::int as count from graded group by state`),
      rows(sql`${graded} select product_id, product_name, pack_id, pack_label, state, quantity, low_stock_threshold
        from graded where state in ('out', 'marked-out', 'backorder', 'low')
        order by array_position(array['out', 'marked-out', 'backorder', 'low'], state), quantity - low_stock_threshold nulls last, product_name
        limit 8`),
    ]);
    return {
      packs: Object.fromEntries(['in-stock', 'untracked', ...stockOrder].map((state) => [
        state, /** @type {any} */ (counts.find((/** @type {any} */ row) => row.state === state))?.count ?? 0,
      ])),
      urgent: urgent.map((/** @type {any} */ pack) => ({
        productId: pack.product_id, productName: pack.product_name, packSizeId: pack.pack_id, packLabel: pack.pack_label,
        state: pack.state, quantity: pack.quantity, lowStockThreshold: pack.low_stock_threshold,
      })),
    };
  }

  const publishable = /** @type {const} */ ([
    ['products', sql`products`, sql`archived_at is null and`],
    ['projects', sql`projects`, sql``],
    ['team', sql`team_members`, sql``],
    ['blog', sql`blog_posts`, sql``],
    ['faqs', sql`faqs`, sql``],
    ['gallery', sql`albums`, sql``],
  ]);

  /** @param {StaffMember} staff */
  async function waitingToPublish(staff) {
    const visible = publishable.filter(([area]) => hasPermission(staff, area, 'view'));
    if (!visible.length) return null;
    const [row] = await rows(sql`select ${sql.join(visible.map(([area, table, extra]) =>
      sql`(select count(*) from ${table} where ${extra} (published is null or published <> draft))::int as ${sql.identifier(area)}`), sql`, `)}`);
    return /** @type {Record<string, number>} */ (row);
  }

  /** @param {StaffMember} staff */
  async function moderation(staff) {
    const comments = hasPermission(staff, 'blog', 'view'), reviews = hasPermission(staff, 'products', 'view');
    if (!comments && !reviews) return null;
    const [row] = await rows(sql`select
      ${comments ? sql`(select count(*) from blog_comments where status = 'pending')::int` : sql`null::int`} as pending_comments,
      ${reviews ? sql`(select count(*) from product_reviews where status = 'pending')::int` : sql`null::int`} as pending_reviews,
      ${reviews ? sql`(select round(avg(rating), 2)::float8 from product_reviews where status = 'approved')` : sql`null::float8`} as average_rating,
      ${reviews ? sql`(select count(*) from product_reviews where status = 'approved')::int` : sql`null::int`} as approved_reviews`);
    const totals = /** @type {any} */ (row);
    return {
      ...(comments && { pendingComments: totals.pending_comments }),
      ...(reviews && { pendingReviews: totals.pending_reviews, averageRating: totals.average_rating, approvedReviews: totals.approved_reviews }),
    };
  }

  return {
    /**
     * Totals for the range, with each section present only when this Staff member may view its area.
     * @param {StaffMember} staff @param {DashboardRange} range
     */
    async overview(staff, range) {
      const can = (/** @type {import('../staff/permissions.js').Area} */ area) => hasPermission(staff, area, 'view');
      const [orders, enquiries, customers, stock, waiting, moderated] = await Promise.all([
        can('orders') ? orderMetrics(range, staff.isSuperAdmin) : null,
        can('enquiries') ? enquiryMetrics(range) : null,
        can('customers') ? customerMetrics(range) : null,
        can('products') ? stockMetrics() : null,
        waitingToPublish(staff),
        moderation(staff),
      ]);
      return {
        range, generatedAt: new Date().toISOString(),
        ...(orders && { orders }), ...(enquiries && { enquiries }), ...(customers && { customers }),
        ...(stock && { stock }), ...(waiting && { waiting }), ...(moderated && { moderation: moderated }),
      };
    },
  };
}
