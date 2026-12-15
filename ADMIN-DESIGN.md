# Shobhit Green Energy admin design

The admin is a compact workspace for managing the website, catalogue and orders. It uses React, Tailwind CSS, Lucide icons and the existing publishing controls.

## Foundations

| Token | Light | Dark |
| --- | --- | --- |
| App background | `#f3f5f4` | `#151c19` |
| Surface | `#ffffff` | `#1e2823` |
| Text | `#22292b` | `#edf4ee` |
| Secondary text | `#5b6669` | `#aabbb1` |
| Border | `#dbe2de` | `#34463d` |
| Primary action | `#1f5c46` | `#24664e` |
| Attention | `#d9a21b` | `#d9a21b` |
| Error text | `#b83a2e` | `#ff9e94` |
| Focus ring | `#1f5c46` | `#8edcba` |

Use Archivo for UI text and the system monospace stack for identifiers and numeric columns. Use an 8px radius, 1px borders, 4px spacing increments, and 36px desktop navigation rows. Use 44px touch targets for navigation and key mobile controls. Reserve amber for items that need attention. Pair semantic colour with a label, including Draft, Published and Changes waiting. Maintain WCAG AA text contrast and visible focus in both themes, and respect reduced-motion preferences.

## Components

| Component | Use |
| --- | --- |
| PageHeader | Page title, optional context, and the actions that affect the page. |
| DataTable | Captioned table with column headers, a horizontal scroll region, and monospace numeric cells. |
| LayoutSwitcher | Switch between List and Grid, with Calendar for Blogs and Orders. |
| FilterBar | Labelled search and filter controls aligned with their submit action. |
| StatusBadge | Publishing status with a text label and semantic colour. |
| EmptyState | A clear explanation and a next action where one exists. |
| ConfirmDialog, Drawer, Modal | Native modal focus management, Escape dismissal and a named close control. |
| Tabs | Addressable navigation between related views with a current-page indicator. |
| FormSection, FormField | Group labelled fields with instructions and inline validation. |
| ImageUploader | Upload a supported image with alt text. |
| RichTextEditor | Edit structured content through the existing blog blocks. |
| SidePanel | Record information and secondary actions. |
| Toast, Skeleton | Announce results and loading state through a live region. |
| StatCard | An operational total with a short label. |
| CommandPalette | Find permitted destinations and records with Ctrl/Cmd+K, arrows and Enter. |
| ExpandableList | Shows the highest-priority rows first and expands within a bounded, searchable region. |

Run Vite in development and open `/admin-ui` to preview the components with sample data. The showcase is excluded from the production build.

## Long lists on the dashboard

Dashboard widgets never print every record. A widget shows the rows that need attention first and a clear count of what is hidden.

- Live stock shows 5 products by default, ordered by the most urgent pack status, then lowest tracked quantity. Manual overrides and inventory thresholds come from the same calculation as Products. Packs without an inventory number surface as Unknown.
- The control reads "Show all (42)" and changes to "Show less". It uses a real button with aria-expanded and aria-controls, and the change in row count is announced through a live region.
- When expanded, the list scrolls inside a fixed maximum height (about 360px), has a search field, and keeps the header visible. A "View in Products" link opens the full Products list with the matching stock filter.
- The same pattern applies to any widget that can grow: recent orders, activity feed, SEO issues, drafts waiting. The default row count is 5, and 3 on mobile.
- Expanded or collapsed state is remembered per staff account in this browser. Motion respects reduced-motion preferences.

Home keeps its existing request set. The operational totals come from the dashboard response. Publishing progress comes from the loaded collections. Recent orders and SEO issues are shown when their existing lists are cached. The response does not supply time series, revenue deltas, top products, site-wide activity or a combined unshipped-order total.
## Navigation

The desktop sidebar collapses to icons. On narrow screens the same groups open in a drawer. Pin preferences are stored per staff account in this browser. The breadcrumb, notifications and account controls remain in the top bar. The notification panel uses accessible order and draft counts from the existing admin endpoints.

The shell has a permission-aware Create menu, an account footer and a per-staff table density setting. The compiled frontend can display a deployment label from `VITE_ADMIN_ENVIRONMENT` and a View live site link from `VITE_PUBLIC_SITE_URL`.

## Request measurement

The development request log reports the endpoint, method, owner and count per navigation. It omits query values. Compare it with the production Network panel, where the logger is absent.

The baseline browser sweep used synthetic API fixtures across 56 development and 55 production route/view visits. Development made 275 requests and production made 235. The shell called the dashboard endpoint on 40 production visits. Home made nine production requests, including duplicate product and project reads. Blog list made seven requests, Orders made six, and Roles and Settings each made five despite their lack of data dependencies beyond the established session.

### Shared request cache

The matching production sweep dropped from 235 to 28 requests across 55 visits. The development sweep recorded 52 network requests and includes Strict Mode cancellation and restart. Both development dashboard starts were logged on Home and production sent exactly one dashboard request there. Fixture measurements cover route entry, not mutation or command-palette traffic.

| Endpoint | Max calls per navigation, before → after | Total calls across sweep, before → after | Caller | Needed |
| --- | ---: | ---: | --- | --- |
| `/api/admin/auth/me` | 1 → 1 | 2 → 2 | Staff session | Yes, session establishment |
| `/api/admin/products` | 2 → 1 | 45 → 1 | Home publishing and stock | Yes, products, stock, reviews and search |
| `/api/admin/projects` | 2 → 1 | 42 → 1 | Home publishing and stock | Yes, projects and publishing |
| `/api/admin/team` | 1 → 1 | 2 → 1 | Home publishing and stock | Yes, Home and Team |
| `/api/admin/dashboard` | 1 → 1 | 40 → 1 | Home work queues | Yes, Home only |
| `/api/admin/blog/posts` | 2 → 1 | 41 → 1 | Publishing badges | Yes, blog catalogue and publishing |
| `/api/admin/seo` | 2 → 1 | 41 → 1 | Publishing badges | Yes, Pages, SEO and metadata attention |
| `/api/admin/faqs/product:p1` | 1 → 1 | 2 → 1 | usePublishableList | Yes, product FAQs |
| `/api/admin/products/reviews` | 1 → 1 | 3 → 3 | Review moderation | Yes, selected moderation queue |
| `/api/admin/blog/categories` | 1 → 1 | 1 → 1 | Blog categories | Yes, blog records and category management |
| `/api/admin/blog/comments` | 1 → 1 | 3 → 3 | Comment moderation | Yes, selected moderation queue |
| `/api/admin/orders` | 1 → 1 | 1 → 1 | Order queue | Yes, order queue |
| `/api/admin/orders/SGE-100` | 1 → 1 | 1 → 1 | Order details | Yes, open order |
| `/api/admin/gallery` | 1 → 1 | 1 → 1 | usePublishableList | Yes, Gallery |
| `/api/admin/faqs/places` | 1 → 1 | 1 → 1 | FAQ places | Yes, FAQ location selector |
| `/api/admin/faqs/general` | 1 → 1 | 2 → 1 | usePublishableList | Yes, general FAQs |
| `/api/admin/faqs/project:j1` | 1 → 1 | 1 → 1 | usePublishableList | Yes, project FAQs |
| `/api/admin/images` | 1 → 1 | 1 → 1 | Image library | Yes, library |
| `/api/admin/customers` | 1 → 1 | 1 → 1 | Customer directory | Yes, customer directory |
| `/api/admin/customers/u1` | 1 → 1 | 1 → 1 | Customer details | Yes, open customer |
| `/api/admin/enquiries` | 1 → 1 | 1 → 1 | Enquiry inbox | Yes, enquiry inbox |
| `/api/admin/enquiries/e1/read` | 1 → 1 | 1 → 1 | Enquiry detail | Yes, open enquiry and mark read |
| `/api/admin/staff` | 1 → 1 | 1 → 1 | Staff directory | Yes, Staff |

TanStack Query shares endpoint keys, keeps lists fresh for 30 seconds, publishing badges and Home totals for 60 seconds, and session lookups for 20 minutes. Pages supply cancellation signals, while shared requests may continue for another subscriber. Writes invalidate matching lists and details. Orders and Customers open with cached summaries when available, then load their full record. The shell reads cached Home totals. On a direct visit before Home has loaded, or when a mutation leaves a total uncertain, Notifications links to Home for the authoritative total. An enquiry open still marks it read through the existing POST.

Use `/admin` and named module URLs. Store Orders and Customers search and pagination, FAQ scope and place, and the Pages layout in query parameters. Older bare paths and hash links continue to resolve. Global search and route access follow existing staff permissions.

Pages displays metadata for the public pages served by the existing SEO API. Roles describes the current access model, with permission changes on Staff. Settings uses the existing account settings. The Activity Log route has an unavailable state until a site-wide audit feed exists.

## Collection views and editors

A collection keeps its layout, filters, sorting and page in the URL. Active filter chips remove individual filters. Column visibility and named views are saved per staff account in this browser. Select records to export CSV or run the actions that the module supports. Blogs and Orders offer a URL-backed Calendar. Orders and Customers use their existing paginated endpoints, so order Calendar and table sorting operate on the current results page. Enquiries search and status filters also apply to the current page.

Update order status from List, Grid or order details. Delivery and cancellation have an additional confirmation. Internal notes use the existing notes endpoint and cancellation reasons are shown to the customer.

The Blog toolbar inserts formatted content blocks. Project prose editors preserve the existing text format with paragraph breaks, list markers, and quotations.

The Blog editor is the reference for the two-column layout, draft preview, sticky actions and the leave confirmation. Unsaved input is backed up in the current browser tab. Choose Save draft to write it to the CMS. The editor can preview the current saved draft and published copy. The Blog publish date describes the post. Selecting Publish applies the update immediately.

Products, Projects, Pages, FAQs and Team use the shared editor layout and keep their existing save and publish paths. The shared leave warning covers unsaved fields on Projects, Pages, FAQs and Team, in addition to the existing Product and Blog safeguards.

SEO fields supported by the API include the title, description and sharing image. The preview and checklist use those fields. Canonical overrides, indexing directives, schema edits, scheduled publishing and historical revisions require capabilities beyond the current API. FAQs and Team Members use the metadata of the page that contains them.

## Remaining after Step 3

Step 4 has not started. It covers dedicated module passes for Products/Projects, Orders/Customers, Gallery/FAQs/Team, the SEO table and drawer, Staff and permissions, and the final accessibility and responsive review. The existing APIs stay authoritative.

## Suggested backend changes

- Provide one lightweight, permission-scoped badge endpoint, or equivalent mutation counts, for exact cold-load shell totals outside Home.
- Extend order list responses and filters with aggregate totals, a server date range, and item counts if calendar and CSV need to cover the full queue.
- Define the reporting period, payment semantics and permissions before adding revenue deltas, trends, top products or an aggregate unshipped count. An activity feed would also need an existing event source and retention policy.
