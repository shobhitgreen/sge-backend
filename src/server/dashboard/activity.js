import { sql } from 'drizzle-orm';
import { hasPermission } from '../staff/permissions.js';

export const activityLimit = 20;

/**
 * Each source reads its own newest rows; the feed keeps the newest across all of them.
 * @type {{ kind: string, area: import('../staff/permissions.js').Area, query: import('drizzle-orm').SQL }[]}
 */
const sources = [
  { kind: 'order', area: 'orders', query: sql`select 'order:' || h.id as id, h.changed_at as at,
      json_build_object('status', h.status, 'actorType', h.actor_type, 'actorName', h.actor_name, 'reason', h.reason,
        'orderNumber', o.order_number, 'totalPaise', o.total_paise) as detail
    from order_status_history h join orders o on o.id = h.order_id
    order by h.changed_at desc, h.id desc limit ${activityLimit}` },
  { kind: 'enquiry', area: 'enquiries', query: sql`select 'enquiry:' || e.id as id, e.created_at as at,
      json_build_object('enquiryId', e.id, 'name', e.name) as detail
    from enquiries e order by e.created_at desc, e.id desc limit ${activityLimit}` },
  { kind: 'customer', area: 'customers', query: sql`select 'customer:' || c.id as id, c.created_at as at,
      json_build_object('customerId', c.id, 'name', c.name) as detail
    from customers c order by c.created_at desc, c.id desc limit ${activityLimit}` },
  { kind: 'review', area: 'products', query: sql`select 'review:' || r.id as id, r.created_at as at,
      json_build_object('status', r.status, 'rating', r.rating, 'name', c.name, 'productName', p.draft->>'name') as detail
    from product_reviews r join customers c on c.id = r.customer_id join products p on p.id = r.product_id
    order by r.created_at desc, r.id desc limit ${activityLimit}` },
  { kind: 'comment', area: 'blog', query: sql`select 'comment:' || m.id as id, m.created_at as at,
      json_build_object('status', m.status, 'name', c.name, 'postTitle', coalesce(p.published->>'title', p.draft->>'title')) as detail
    from blog_comments m join customers c on c.id = m.customer_id join blog_posts p on p.id = m.post_id
    order by m.created_at desc, m.id desc limit ${activityLimit}` },
];

/** @param {import('../db/client.js').Database} database */
export function createActivityFeed({ db }) {
  return {
    /** @param {import('../staff/staff-member.js').StaffMember} staff */
    async latest(staff) {
      const visible = sources.filter(({ area }) => hasPermission(staff, area, 'view'));
      const results = await Promise.all(visible.map(async ({ kind, query }) => (await db.execute(query)).rows
        .map((/** @type {any} */ row) => ({ id: row.id, kind, at: new Date(row.at).toISOString(), ...row.detail }))));
      return results.flat().sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, activityLimit);
    },
  };
}
