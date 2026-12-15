Use the ui-ux-pro-max skill.

GOAL
The Shobhit Green Energy admin panel was AI-generated and looks like a set of plain pages. Rebuild its front-end so it looks and behaves like a real CMS, modelled on Strapi (list view + edit view + side panel + bulk actions + draft/publish), Directus (layout switcher: Table, Cards, Kanban, Calendar), Sanity (list to editor panes, URL-addressable) and Shopify admin (clean sidebar, global search, urgent-actions home, order workflow, staff permissions).
DO NOT change backend, API, auth or database logic. Reuse existing UI library and data hooks. Do not add libraries except a drag-and-drop one if none exists.

STEP 0: Inspect the code (framework, router, styling, UI library, data hooks, role handling). Plan in 10 lines, then proceed. Keep chat replies to 3 lines per step and never paste code in chat.

STEP 1: DESIGN SYSTEM (write ADMIN-DESIGN.md)
Neutral app background, white surfaces, brand deep green primary, amber only for key actions, semantic colors, 8px radius, subtle borders, compact density, light+dark. UI sans + mono for IDs/numbers. Shared components: PageHeader, DataTable, LayoutSwitcher, FilterBar, StatusBadge, EmptyState, ConfirmDialog, Drawer, Modal, Tabs, FormSection, FormField, ImageUploader, RichTextEditor, SidePanel, KanbanBoard, KanbanCard, Toast, Skeleton, StatCard, CommandPalette. Dev-only /admin-ui page showing all.

STEP 2: SHELL AND ROUTES
Layout: collapsible left sidebar (state remembered), top bar with breadcrumbs, global search (Ctrl/Cmd+K command palette searching pages, blogs, products, projects, orders, customers), notifications, theme toggle, user menu. Mobile: drawer. Hide items by role. Pin/favourite items. Badges (new orders, drafts).
Sidebar groups:
- Overview: Home
- Content: Blogs, FAQs, Gallery, Team, Pages
- Catalog: Products, Projects
- Sales: Orders, Customers
- Marketing: SEO
- Settings: Staff and roles, Site settings, Activity log
 Add 404 and no-permission pages.

STEP 3: LIST VIEW PATTERN (Strapi style), used by every module
DataTable with search, filters, sort, pagination, column picker ("Configure view") saved per user, status column (Draft, Published, Scheduled), thumbnail where relevant, row action menu (edit, duplicate, delete), select rows with bulk bar (publish, unpublish, delete, export), saved views, skeletons, designed empty states. LayoutSwitcher in the header (Directus style): Table / Cards / Kanban (where a status field exists) / Calendar (Blogs by publish date, Orders by date). Layout choice stored in the URL.

STEP 4: EDIT VIEW PATTERN (Strapi + Sanity style)
Two columns: main form left, SidePanel right (status, publish date, author, category/tags, featured image, SEO score, revision history, linked records, danger zone). Sticky action bar: Save draft, Publish, Preview, Discard, with unsaved-changes guard and autosave indicator. Embedded SEO panel on every public content type (meta title and description with counters, Google search preview, Open Graph image, canonical, noindex, schema type, content checklist). Build this on Blogs first, then reuse it for Products, Projects, Pages, FAQs and Team.

STEP 5: KANBAN BOARDS (drag and drop, keyboard accessible)
- Orders: columns New, Confirmed, Packed, Shipped, Delivered, Cancelled. Card shows order no., customer, items count, total, age. Dropping into a column asks for a confirmation and optional note, updates status via the existing endpoint, and rolls back with a toast if it fails. Cancelled and Delivered need extra confirmation.
- Projects: Planned, Under construction, Feeding in progress, Operating.
- Blogs: Draft, In review, Scheduled, Published.
- Enquiries or leads (if that module exists): New, Contacted, Quoted, Closed.
Columns show counts, support filters, collapse, "show ungrouped", and card avatar of assignee. Mobile falls back to a column-by-column tab view.

STEP 6: MODULE SPECIFICS
- Home: urgent actions first (new orders, unpaid or unshipped orders, drafts waiting, low stock, missing SEO), StatCards, recent orders, activity feed, quick actions.
- Orders: status tabs with counts, detail page with timeline, customer and address cards, items table, status change with note, print invoice and packing slip.
- Customers: profile with orders, addresses, notes.
- Products: specs, image gallery, price, stock, linked FAQs and SEO.
- Gallery: drag-and-drop multi-upload, albums/tags, bulk select, inline caption and alt text, drag to reorder.
- FAQs: scope tabs (general, product, project), drag ordering, inline edit, assign to a product or project.
- SEO: one central table of all pages, blogs, products and projects with title, description, score and issues; filter by issue; edit in a drawer; sitemap and robots; site defaults.
- Staff: roles and permission matrix (view/create/edit/delete per module), invite flow, enable/disable, activity log.
- Team: card grid with drag ordering.
- Settings: site info, contact, socials, WhatsApp number, SEO defaults.

STEP 7: QUALITY PASS
Same page skeleton everywhere (PageHeader, FilterBar, content). Inline validation, confirm before delete, undo where possible, keyboard access, visible focus, WCAG AA in light and dark, responsive at 360, 768 and 1280px. List any page still not matching and fix it. Run build and lint.

Work in this order and stop after each step with a 3-line summary: 1, 2, 3 and 4 (Blogs as template), 5 (Orders board), then the rest of step 6, then 7.