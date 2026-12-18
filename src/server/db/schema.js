import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgSequence, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { commentStatuses } from '../blog/comment-statuses.js';
import { orderStatuses } from '../orders/status.js';

export const staff = pgTable('staff', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  isSuperAdmin: boolean('is_super_admin').notNull().default(false),
  /** Area to 'view' or 'edit'; an area that is missing has no Permission. Unused for the Super Admin. */
  permissions: jsonb('permissions').notNull().default({}),
  deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('staff_email_unique').on(table.email),
  // There is exactly one Super Admin; the database refuses a second even if two setups race.
  uniqueIndex('staff_single_super_admin').on(table.isSuperAdmin).where(sql`${table.isSuperAdmin}`),
]);

export const images = pgTable('images', {
  id: uuid('id').primaryKey(),
  alt: text('alt').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  /** Size name to `{ key, width, height }`; the key locates the WebP file in image storage. */
  sizes: jsonb('sizes').notNull(),
  uploadedBy: uuid('uploaded_by').references(() => staff.id, { onDelete: 'set null' }),
  /** Set when a Customer uploaded the image for a review. Staff library uploads leave this empty. */
  uploadedByCustomer: uuid('uploaded_by_customer').references(() => customers.id, { onDelete: 'cascade' }),
  importKey: text('import_key'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('images_created_at_index').on(table.createdAt),
  uniqueIndex('images_import_key_unique').on(table.importKey),
]);

/**
 * Columns every publishable content type shares. `draft` is the working copy Staff members edit; `published` is
 * the copy the website shows, or null while the item is a Draft or hidden.
 */
const publishable = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  position: integer('position').notNull(),
  draft: jsonb('draft').notNull(),
  published: jsonb('published'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  /** Set for items brought in by the content import, so running it again finds them instead of adding copies. */
  importKey: text('import_key'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every content import key ever loaded. The import skips keys listed here, so items Staff members removed after an
 * import stay removed when it runs again.
 */
export const importedContent = pgTable('imported_content', {
  key: text('key').primaryKey(),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
});

export const siteSeo = pgTable('site_seo', {
  key: text('key').primaryKey(),
  draft: jsonb('draft').notNull(),
  published: jsonb('published'),
});

export const teamMembers = pgTable('team_members', publishable(), (table) => [
  uniqueIndex('team_members_import_key_unique').on(table.importKey),
  index('team_members_position_index').on(table.position),
]);

export const products = pgTable('products', {
  ...publishable(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
}, (table) => [
  uniqueIndex('products_import_key_unique').on(table.importKey),
  index('products_position_index').on(table.position),
  index('products_published_slug_index').on(sql`(${table.published}->>'slug')`),
  index('products_draft_sku_index').on(sql`(lower(${table.draft}->>'sku'))`),
  index('products_published_category_index').on(sql`(${table.published}->>'category')`),
  index('products_archived_at_index').on(table.archivedAt),
]);

/** Ordered homepage selection. A Product may be selected before publishing; the public API omits non-live rows. */
export const featuredProducts = pgTable('featured_products', {
  productId: uuid('product_id').primaryKey().references(() => products.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
}, (table) => [
  uniqueIndex('featured_products_position_unique').on(table.position),
]);

export const productPackInventory = pgTable('product_pack_inventory', {
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  packSizeId: uuid('pack_size_id').notNull(),
  quantity: integer('quantity').notNull(),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(0),
  backorder: boolean('backorder').notNull().default(false),
}, (table) => [
  primaryKey({ columns: [table.productId, table.packSizeId] }),
  check('product_pack_inventory_threshold_valid', sql`${table.lowStockThreshold} >= 0`),
]);

export const productIdentifiers = pgTable('product_identifiers', {
  kind: text('kind').notNull(),
  value: text('value').notNull(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
}, (table) => [
  primaryKey({ name: 'product_identifiers_unique', columns: [table.kind, table.value] }),
  index('product_identifiers_owner_index').on(table.productId),
]);

export const productImportJobs = pgTable('product_import_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['ready', 'invalid', 'processing', 'completed'] }).notNull(),
  payload: jsonb('payload').notNull(),
  report: jsonb('report').notNull(),
  createdProductIds: jsonb('created_product_ids').notNull().default([]),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('product_import_jobs_staff_created_index').on(table.staffId, table.createdAt),
  index('product_import_jobs_expires_index').on(table.expiresAt),
  check('product_import_jobs_status_valid', sql`${table.status} in ('ready', 'invalid', 'processing', 'completed')`),
]);

export const reviewStatuses = /** @type {const} */ (['pending', 'approved', 'rejected']);
export const productReviewStatus = pgEnum('product_review_status', reviewStatuses);

export const productReviews = pgTable('product_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(),
  title: text('title').notNull(),
  comment: text('comment').notNull(),
  imageIds: jsonb('image_ids').notNull().default([]),
  verifiedPurchase: boolean('verified_purchase').notNull().default(false),
  status: productReviewStatus('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('product_reviews_one_per_customer').on(table.customerId, table.productId),
  index('product_reviews_public_index').on(table.productId, table.status, table.createdAt, table.id),
  index('product_reviews_moderation_index').on(table.status, table.createdAt, table.id),
  check('product_reviews_rating_range', sql`${table.rating} between 1 and 5`),
]);

export const productReviewVotes = pgTable('product_review_votes', {
  reviewId: uuid('review_id').notNull().references(() => productReviews.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.reviewId, table.customerId] }),
]);

export const projects = pgTable('projects', publishable(), (table) => [
  uniqueIndex('projects_import_key_unique').on(table.importKey),
  index('projects_position_index').on(table.position),
]);

export const albums = pgTable('albums', publishable(), (table) => [
  uniqueIndex('albums_import_key_unique').on(table.importKey),
  index('albums_position_index').on(table.position),
]);

export const blogCategories = pgTable('blog_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
}, (table) => [
  uniqueIndex('blog_categories_slug_unique').on(table.slug),
  uniqueIndex('blog_categories_name_unique').on(sql`lower(${table.name})`),
]);

export const blogPosts = pgTable('blog_posts', {
  ...publishable(),
  draftCategoryId: uuid('draft_category_id').generatedAlwaysAs(sql`("draft"->>'categoryId')::uuid`)
    .references(() => blogCategories.id, { onDelete: 'restrict' }),
  publishedCategoryId: uuid('published_category_id').generatedAlwaysAs(sql`("published"->>'categoryId')::uuid`)
    .references(() => blogCategories.id, { onDelete: 'restrict' }),
}, (table) => [
  uniqueIndex('blog_posts_import_key_unique').on(table.importKey),
  uniqueIndex('blog_posts_draft_slug_unique').on(sql`(${table.draft}->>'slug')`),
  uniqueIndex('blog_posts_published_slug_unique').on(sql`(${table.published}->>'slug')`),
  index('blog_posts_draft_category_index').on(table.draftCategoryId),
  index('blog_posts_published_category_index').on(table.publishedCategoryId),
]);

export const faqs = pgTable('faqs', {
  ...publishable(),
  /** Where the FAQ is shown: `products`, `general`, `product:<id>` or `project:<id>`; each place has its own order. */
  place: text('place').notNull(),
}, (table) => [
  uniqueIndex('faqs_import_key_unique').on(table.importKey),
  index('faqs_place_position_index').on(table.place, table.position),
]);

export const staffSessions = pgTable('staff_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (table) => [
  uniqueIndex('staff_sessions_token_hash_unique').on(table.tokenHash),
  index('staff_sessions_staff_id_index').on(table.staffId),
]);

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  passwordHash: text('password_hash').notNull(),
  deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('customers_email_unique').on(table.email),
  index('customers_created_at_index').on(table.createdAt),
]);

export const commentStatus = pgEnum('blog_comment_status', commentStatuses);

export const blogComments = pgTable('blog_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').notNull().references(() => blogPosts.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  status: commentStatus('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('blog_comments_post_status_index').on(table.postId, table.status, table.createdAt, table.id),
  index('blog_comments_customer_post_index').on(table.customerId, table.postId),
  index('blog_comments_moderation_index').on(table.status, table.createdAt, table.id),
]);

export const blogCommentReplies = pgTable('blog_comment_replies', {
  id: uuid('id').primaryKey().defaultRandom(),
  commentId: uuid('comment_id').notNull().references(() => blogComments.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('blog_comment_replies_comment_index').on(table.commentId, table.createdAt, table.id),
]);

export const enquiries = pgTable('enquiries', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp('read_at', { withTimezone: true }),
  handledAt: timestamp('handled_at', { withTimezone: true }),
}, (table) => [
  index('enquiries_created_at_index').on(table.createdAt, table.id),
]);

export const enquiryNotes = pgTable('enquiry_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  enquiryId: uuid('enquiry_id').notNull().references(() => enquiries.id, { onDelete: 'cascade' }),
  staffId: uuid('staff_id').references(() => staff.id, { onDelete: 'set null' }),
  staffName: text('staff_name').notNull(),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('enquiry_notes_enquiry_id_index').on(table.enquiryId, table.createdAt, table.id),
]);

export const customerSessions = pgTable('customer_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('customer_sessions_token_hash_unique').on(table.tokenHash),
  index('customer_sessions_customer_id_index').on(table.customerId),
]);

export const deliveryAddresses = pgTable('delivery_addresses', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  recipientName: text('recipient_name').notNull(),
  line1: text('line_1').notNull(),
  line2: text('line_2').notNull().default(''),
  city: text('city').notNull(),
  state: text('state').notNull(),
  pinCode: text('pin_code').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('delivery_addresses_customer_id_index').on(table.customerId),
]);

export const cartItems = pgTable('cart_items', {
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  // Keep the line visible even if the Product or Pack size disappears from the catalog.
  productId: uuid('product_id').notNull(),
  packSizeId: uuid('pack_size_id').notNull(),
  productName: text('product_name').notNull(),
  packSizeLabel: text('pack_size_label').notNull(),
  unitPricePaise: integer('unit_price_paise').notNull(),
  quantity: integer('quantity').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.customerId, table.productId, table.packSizeId] }),
  check('cart_items_positive_quantity', sql`${table.quantity} > 0`),
  check('cart_items_positive_price', sql`${table.unitPricePaise} > 0`),
]);

export const cartMerges = pgTable('cart_merges', {
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  mergeId: uuid('merge_id').notNull(),
  itemHash: text('item_hash').notNull(),
  rejected: jsonb('rejected').notNull(),
}, (table) => [
  primaryKey({ columns: [table.customerId, table.mergeId] }),
]);

export const orderStatus = pgEnum('order_status', orderStatuses);
export const orderNumberSequence = pgSequence('order_number_seq');

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'restrict' }),
  orderNumber: text('order_number').notNull().default(sql`'SGE-' || nextval('order_number_seq'::regclass)::text`),
  checkoutRequestId: uuid('checkout_request_id').notNull(),
  checkoutRequestHash: text('checkout_request_hash').notNull(),
  status: orderStatus('status').notNull().default('placed'),
  paymentMethod: text('payment_method').notNull(),
  /** Order line and delivery address snapshots, independent of live Products and saved addresses. */
  lines: jsonb('lines').notNull(),
  stockDebits: jsonb('stock_debits').notNull().default([]),
  deliveryAddress: jsonb('delivery_address').notNull(),
  totalPaise: bigint('total_paise', { mode: 'number' }).notNull(),
  cancellationReason: text('cancellation_reason'),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  placedAt: timestamp('placed_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('orders_number_unique').on(table.orderNumber),
  uniqueIndex('orders_customer_checkout_request_unique').on(table.customerId, table.checkoutRequestId),
  index('orders_customer_placed_at_index').on(table.customerId, table.placedAt),
  index('orders_placed_at_index').on(table.placedAt),
  index('orders_status_placed_at_index').on(table.status, table.placedAt),
  check('orders_positive_total', sql`${table.totalPaise} > 0`),
]);

export const orderStatusHistory = pgTable('order_status_history', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  status: orderStatus('status').notNull(),
  actorType: text('actor_type', { enum: ['customer', 'staff'] }).notNull(),
  actorId: uuid('actor_id').notNull(),
  actorName: text('actor_name').notNull(),
  reason: text('reason'),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('order_status_history_order_id_index').on(table.orderId, table.id),
  index('order_status_history_changed_at_index').on(table.changedAt),
  index('order_status_history_status_changed_at_index').on(table.status, table.changedAt),
  check('order_status_history_actor_type', sql`${table.actorType} in ('customer', 'staff')`),
]);

export const orderNotes = pgTable('order_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'restrict' }),
  staffName: text('staff_name').notNull(),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('order_notes_order_id_index').on(table.orderId, table.createdAt),
]);
