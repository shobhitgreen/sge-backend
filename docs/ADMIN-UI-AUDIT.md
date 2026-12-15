# Shobhit Green Energy admin UI audit

Scope: the admin UI and its Express APIs in the current sge-backend checkout. This is a design and engineering audit.

**Coverage.** I rendered 53 concrete URLs at 1280 × 850 and 375 × 850, including representative record IDs, creation flows, moderation queues, Grid and List views, permission-required and not-found screens, and the development component gallery. The browser used the current Vite bundle, synthetic responses, and a fixture staff session. I captured and inspected mobile screenshots of the product editor, blog editor, and order detail in memory. The local Express health endpoint responded separately. Interactive permissions, mutations, error states, and the limits of this verification are described below.

## 1. Stack and route inventory

- **Application.** React 19, Vite 8, Tailwind CSS 4, lucide-react and class-variance-authority. The admin has a custom History API router, route guards, and URL-backed list controls. The main sources are [App.jsx](../src/admin/App.jsx), [route.jsx](../src/admin/lib/route.jsx), [navigation.js](../src/admin/lib/navigation.js), and [styles.css](../src/admin/styles.css).
- **Forms and tables.** Native inputs, FormData and React state through Field, EditorForm, EditorWorkspace and RowsEditor. DataTable in [admin-primitives.jsx](../src/admin/components/ui/admin-primitives.jsx) and [CollectionView.jsx](../src/admin/components/CollectionView.jsx) supply the table, Grid, filters, selection, and pagination UI. [editor-draft.js](../src/admin/lib/editor-draft.js) supplies dirty-state support.
- **Editors.** Product full descriptions use Tiptap 3. BlogEditor uses the project's structured BlogContent block editor. Projects use a separate ProjectProseEditor for supported text fields. Keep each storage contract.
- **Data and auth.** React hooks and [api.js](../src/admin/lib/api.js) call Express 5 APIs. [admin-records.js](../src/admin/lib/admin-records.js) handles publishable collections. Staff cookie sessions, area permissions, and services are mounted in [app.js](../src/server/app.js). Data is stored in PostgreSQL through Drizzle.

Every path below uses the /admin prefix unless shown as an absolute path. Braces show accepted alternatives. API paths are relative to /api/admin. L = loading, E = empty or missing, X = error. These states are code findings unless otherwise specified. A dash indicates a state that does not apply to the screen.

| Route | Purpose and main components | API | State coverage |
| --- | --- | --- | --- |
| /admin, /admin/dashboard | Home and publish/stock work, Dashboard | /products, /projects, /team. The separate /dashboard counts endpoint is unused by this page. | L pending collection sections, E no work/visible station, X collection alerts |
| /products, including ?layout=grid | Catalogue, ProductsPage, PublishableView, CollectionView, ProductCsvImport | /products, record publishing/archive/duplicate workflow, pack stock/price/inventory, import | L collection pending, E empty/no match, X fetch/action alerts |
| /products/new, /products/new?copy=:id, /products/:id | Create, edit, prefill a duplicate, ProductForm, ProductFields, ProductDescriptionEditor, ProductFaqFields | /products collection lookup and writes, /images, /faqs/product:<id> | L waits for collection, E invalid ID/copy uses route state, X load/save/FAQ alerts |
| /products/reviews, /products/reviews/{pending,approved,rejected} | Product review moderation, ProductReviewsPage | /products/reviews, review moderation writes and /products name lookup | L moderation load, E per queue, X load/action alerts |
| /blogs, /blog alias | Blog catalogue, BlogPage, CollectionView | /blog/posts, /blog/categories | L records and category fetch, E empty/no match, X fetch/action alerts |
| /blogs/new, /blogs/new?copy=:id, /blogs/:id | Edit content, metadata and publish state, BlogEditor, BlogContent, SeoFields | /blog/posts, /blog/categories, /images | L waits for record data, E invalid ID/copy route state, X save/publish/field alerts |
| /blogs/categories | Manage categories, BlogPage category panel | /blog/categories | L categories pending, E no categories, X mutation errors |
| /blogs/comments, /blogs/comments/{pending,approved,rejected} | Moderate comments, BlogCommentsPage | /blog/comments | L queue load, E per queue, X load/action alerts |
| /orders, including ?layout=grid | Order queue, OrdersPage, CollectionView | /orders with q, status and page | L collection pending, E no matching orders, X retry/error state |
| /orders/:number | Order detail and operations, OrdersPage, OrderStatusDialog | /orders/:number, invoice, notes, status | L detail pending, E missing record/no notes, X load, note and status alerts |
| /projects | Project publishing catalogue, ProjectsPage, PublishableView | /projects | L pending, E empty/no match, X collection/action alerts |
| /projects/new, /projects/new?copy=:id, /projects/:id | Project stories, technical data and media, ProjectProseEditor, RowsEditor | /projects, /images, project FAQ link | L collection pending, E invalid ID/copy, X load/save alerts |
| /gallery, /gallery?record=new, /gallery?record=:id, with optional copy | Album catalogue and editor, GalleryPage, ImagePicker | /gallery, /images | L pending, E no albums/image selections or missing record, X collection/form alerts |
| /team, /team?record=new, /team?record=:id, with optional copy | Staff profiles shown on the website, TeamPage, ImagePicker | /team, /images | L pending, E no members or missing record, X collection/form alerts |
| /faqs, ?scope={general,product,project}, ?place=:place, ?record=new or :id, legacy /faqs/:place | FAQ place, list and editor, FaqsPage | /faqs/places, /faqs/:place | L list pending, first place fetch has little visible feedback, E no place/records, X load/form alerts |
| /pages, /pages/:key | Website page metadata, SeoPage in Pages mode | /seo, /seo/:key | L pending, E missing page, X load/save alerts |
| /seo, /seo?record=:key (including defaults) | Browse SEO records, edit defaults or one record, SeoPage, SeoFields | /seo, /seo/:key, /images | L pending, E empty/missing, X load/save alerts |
| /images, /images?record=:id | Media library and alt text details, ImagesPage, ImageLibrary, ImageUploader | /images GET and POST, /images/:id PATCH | L pending, E library/selection states, X upload/fetch/edit alerts |
| /customers, /customers/:id | Customer search, addresses, order history and access, CustomersPage | /customers with q/page, /customers/:id and account actions | L pending, E no results or missing customer, X load/action alerts |
| /enquiries, /enquiries/:id | Inbox, mark read, handle and record notes, EnquiriesPage | /enquiries, detail and read/handle/notes actions | L pending, E no results/notes or missing record, X load/action alerts |
| /staff, /staff?record=new, /staff?record=:id | Super-only accounts and per-area permissions, StaffPage | /staff and record actions | L pending, E no matching records/missing staff, X load/form alerts |
| /roles | Role reference, RolesPage in App.jsx | Session and static text | L session only, E —, X session fallback |
| /settings | Account and password, SettingsPage | /settings password action | L session and save pending, E —, X validation/save alerts |
| /activity | Activity placeholder with link to orders, ActivityPage in App.jsx | None beyond session | L session only, E explicit unavailable state, X session fallback |
| /admin/login in signed-out state, or any protected URL while signed out | Staff sign-in fallback, LoginPage | /auth/me and login | L session check/sign-in, E —, X login alert. Session probe errors all fall back to login. |
| /admin/no-permission, unknown or invalid admin path while signed in | Permission-required and not-found states, RouteState | Session and route guard | L session only, E dedicated state, X session fallback |
| /admin-ui (development) | Component gallery, AdminUI | Static examples | L Suspense skeleton, E/X illustrative examples |

The router also accepts legacy bare paths and rewrites older hash-style addresses on boot. The render pass used representative canonical URLs for route families, with source review covering aliases, query combinations, and alternate record IDs. AreaPage.jsx is present in source and has no registered screen.

## 2. Executive summary

| Rank | Issue and impact | First action |
| --- | --- | --- |
| 1 | Product stock looks different depending on where staff check it. The list filter considers inventory and backorders while the stock badge and Home controls emphasize the manual pack flag. | Display the same per-pack quantity, availability, threshold and manual override semantics in list, Grid, editor and Home. |
| 2 | Product work is split across a long draft form, separately saved FAQs, and list-only publishing. On mobile, the permanent delete action appeared above the record title. | Give each product a record workspace with accessible section links, a publishing area and clearly separated destructive actions. |
| 3 | The catalogue hides price and stock behind expansion and spends a default column on description. Staff cannot scan for a low-stock pack or see when a record changed. | Default to name/image, SKU, category, price/range, stock, publishing status, updated date and an action menu. |
| 4 | Publishing communicates draft/live state differently across product, blog and project screens. Product changes and immediate pack updates have different effects on the website. | Reuse a draft/live summary and label actions that apply immediately. Preserve the existing publishing behavior. |
| 5 | The order list leaves out item counts and distinct payment and fulfillment information. Date and payment filters are missing. | Improve the List and Grid views with clear fulfillment, actual payment data when supported, date filtering and explicit CSV scope. |
| 6 | Order detail combines line items, money and address in one block. Shipping, refunds and collection of COD payment lack dedicated workflows. | Organize detail into items, customer/shipping, totals/payment, timeline and notes. Keep only supported actions visible. |
| 7 | Blog publishing is immediate. A publish date can look like a schedule, and saved draft/live versions do not provide revision history. | Clarify date semantics, improve preview, and scope scheduling separately if editors need it. |
| 8 | Home and notifications fetch overlapping collections and miss useful operations counts already served by the dashboard API. | Use permission-scoped counts and link directly to the relevant work queues. |
| 9 | Whole-collection loads and sorting or exports scoped to a single server page can surprise staff and degrade as records grow. | Make the scope visible, then move large lists to server-side queries and lightweight rows. |
| 10 | Responsive and accessibility patterns vary between screens. Wide tables scroll, form density varies, and session errors can resemble sign-outs. | Establish shared table, form, feedback and focus patterns. Distinguish authentication failures from service failures. |


## 3. Products

### Catalogue

[ProductsPage.jsx](../src/admin/pages/ProductsPage.jsx) and [PublishableView.jsx](../src/admin/components/PublishableView.jsx) already provide thumbnail/name, publishing badge, type, SKU, brand, category, description, pack count, and a stock disclosure. CollectionView provides List and Grid, search, sorting on supported columns, page controls, column visibility, saved views, and selection and bulk actions. Category, publishing and availability filters are already useful. Retain the existing publishing, duplicate, archive and CSV import flows.

- **Fix the commercial scan.** Move the truncated description and brand to optional columns. The description cell falls back to the stored long description when short text is blank, and can show tag-like text. Use plain short copy only wherever a summary is useful. Show a single price or pack price range, with currency and tax treatment kept consistent with the current pack contract. Stock should say which pack needs attention. Sale price and last-updated sorting need a verified field and clear semantics before their columns ship. Distinguish display-only products from orderable products with no stock.
- **Unify stock signals.** Availability filtering already reads quantity and backorder. PackStock displays a raw out-of-stock flag and nests QuickPackEdit with price, quantity, threshold and backorder. Surface a compact stock summary and put price/stock editing one action away. Derive labels such as Out of stock, Low stock, Backorder and Out of stock override from the same logic. Specify what to show when an existing pack has no inventory row or no threshold. Guard permission and preserve immediate storefront changes and cancellation restocking.
- **Make export honest.** ProductCsvImport already exists. CollectionView's export reflects the loaded selection and display columns. Identify exactly what is selected, edited or exported before offering full filtered export. A display-table CSV and a catalogue import template have different field requirements, including pack, media and rich-text data. Keep checkboxes, bulk operation eligibility, retry feedback, and an empty-state action to add a product or clear filters.

### Create and edit

[ProductsPage.jsx](../src/admin/pages/ProductsPage.jsx) builds the form, pack rows and save workflow. [ProductFields.jsx](../src/admin/components/ProductFields.jsx) groups catalogue, shipping and technical specifications. [editor-workspace.jsx](../src/admin/components/ui/editor-workspace.jsx) has a desktop side column and sticky actions. Existing features include pack GST, HSN and quantity rules, media, key/value specifications, draft saving, duplicate prefill, live slug generation until manually edited, validation, and dirty-state handling. [ProductFaqFields.jsx](../src/admin/components/ProductFaqFields.jsx) provides structured question/answer editing with a separate save path.

- **Observed.** At desktop width the fixture product editor measured about 2,968 px of document height. At mobile it measured 4,054 px. The breadcrumb exposed the ID, the header said Products, and permanent delete came before the edit title. Cancel and Save Draft stayed visible at the bottom. After draft save the copy instructs staff to publish via the list. Bring product name and publishing state into the header, add a section index and direct publishing for eligible records, and move deletion underneath lifecycle actions with confirmation and permission. Make the sticky action area and section anchors account for the top bar and mobile bottom inset.
- **Group existing fields by job.** Basic info includes title, slug, SKU, type, category, brand and plain short description. Full description and media need space. Pricing & tax, Variants, Inventory and Shipping should clarify the per-pack model and the difference between a draft price and an immediate stock update. Specifications and FAQs retain structured rows. Keep a FAQ save boundary visible or deliberately coordinate independent saves. Product-specific SEO already exists in the SeoDetails disclosure. Promote it to the section index. Related-product editing is a gap. Define its data ownership and storefront use before adding controls. The optional learn-more link already serves a different purpose.
- **Retain careful content handling.** [ProductDescriptionEditor.jsx](../src/admin/components/ProductDescriptionEditor.jsx) restricts rich controls and cleans HTML paste. [description.js](../src/server/products/description.js) applies server allowlisting. Keep short description in a plain textarea, preserve legacy text, and continue sanitizing rich content at display boundaries. [ImagePicker.jsx](../src/admin/components/images/ImagePicker.jsx) supports product drag reorder and up/down buttons. [ImageUploader.jsx](../src/admin/components/images/ImageUploader.jsx) uses a file picker and [images.js](../src/server/images/images.js) processes uploads with Sharp. Add a drop target alongside the file picker if useful, and surface missing alt text, upload progress, order and cover image in one place.
- **Tighten validation.** Preserve server rules. Summarize save or publish blockers with links to field IDs and put errors next to the affected pack or row. Keep manual slug editing and stable URLs for existing records, and share dirty-state behavior with the blog editor. Test draft preview, empty grids, older descriptions, archived records, unsaved media, and each pack stock mode.

**Product list wireframe**

~~~
Products                                              [Add product]
[Search name or SKU] [Category] [Status] [Stock]  [List | Grid] [More]
[0 selected]                                      [Columns] [Export]
□ Product + image  SKU    Category     Price      Stock      Status    Updated  ⋯
  Dry fertilizer   F-25   Fertilizer   ₹450–900   1 low      Published 10 Dec   ⋯
                                    [Previous] 1–25 of 120 [Next]
Mobile: Product + status → SKU/category → price and stock → named actions
~~~

**Product form wireframe**

~~~
Products / Dry fertilizer                     [Published · draft changes]
Basic | Description | Media | Pricing & tax | Variants | Inventory
Shipping | Specifications | FAQs | SEO
[Active section and its fields]               [Live/draft summary]
[Section-specific validation and repeaters]  [Preview] [Publish checklist]
                                              [Archive / permanent delete]
[Unsaved changes or save result]              [Cancel] [Save draft] [Publish]
Mobile: name and status → section picker → fields → sticky actions
~~~

## 4. Blogs

[BlogPage.jsx](../src/admin/pages/BlogPage.jsx) already exposes title and cover thumbnail, author, category, status and publish date, plus filters, search, bulk controls and duplicate. The separate category and comment moderation routes are working UI surfaces. [BlogEditor.jsx](../src/admin/components/BlogEditor.jsx), [BlogContent.jsx](../src/admin/components/BlogContent.jsx), [SeoFields.jsx](../src/admin/components/SeoFields.jsx) and [editor-draft.js](../src/admin/lib/editor-draft.js) cover title/slug, excerpt, structured rich blocks, featured image, category, author, tags, publish date, SEO, local preview, saved draft/live state, and session draft recovery. Keep the structured document and existing valid content.

- **Improve how editors find work.** Default to an editorial List organized by title, category, author, publishing state and time. Offer author and date filters if editors need them. Surface pending comments as a queue count, maintain its current explicit permission gate, and make category and comment destinations easier to find from Blogs. Clarify selection and bulk publishing scope. No dedicated reusable tags management flow was found.
- **Improve the writing surface.** Desktop fixture editor height was 1,646 px. On mobile, it reached 2,578 px with separate input cards, a compact insert toolbar, and a sticky Discard/Preview/Save draft/Publish strip. Use a reading-width body, keep insertion/reordering controls close to blocks, and consolidate metadata, SEO and publishing checks in a desktop rail and collapsed mobile sections. Preserve keyboard-accessible commands and Recovery through session state.
- **Make go-live semantics explicit.** The date is post metadata and the UI publishes on action. Set an unambiguous label and show the applicable date in preview. Scheduling needs a timezone-aware timestamp, a reliable publish worker or job runner, idempotent handling and visible failures before staff can trust a Schedule action. Saved versions show draft/live state. Approval gates, revision diffs, rollback and shareable private preview are future workflow features, with separate decisions about permission, retention and access.
- **Confirm quality before publishing.** Keep preview focused on the rendered post. Show missing title/body and optional SEO prompts separately. Preserve the current moderation queue and published/draft data. If categories or metadata changed, a preview should use those draft values.

**Blog form wireframe**

~~~
Blogs / Managing organic soil                         [Draft]
[Title]    [Slug]                           [Publishing summary]
[Excerpt]                                   [Author / Category]
[Insert block]                              [Featured image + alt]
[Article body with named move actions]      [Publish date / SEO]
[Block-level errors]                        [Versions / danger zone]
[Saved or edits pending]                [Discard] [Preview] [Save draft] [Publish]
Mobile: writing first, collapsible metadata and SEO, sticky action strip
~~~

## 5. Orders

[OrdersPage.jsx](../src/admin/pages/OrdersPage.jsx) already supports List and Grid, status search/filter, server pagination, CSV via CollectionView, and an order detail with items, customer details, totals, delivery address, status history, notes and Draft Invoice download. [staff-orders.js](../src/server/orders/staff-orders.js) backs the detail, list and fulfilment changes. [status.js](../src/server/orders/status.js) defines placed, confirmed, shipped, delivered and cancelled.

- **Queue.** Current columns are Order, Customer, Status, Placed and Total. Show line count or unit count with a semantic label, use a Fulfillment heading for the existing status, and add date range with clear timezone and incl/excl bounds. The current order detail shows Cash on delivery. That label identifies the payment method. Add a payment status or filter when there is a reliable payment field and a workflow for updating it. Provide sortable dates and totals across the complete filtered set when supported. Label current-page export or enable explicit whole-filter export separately.
- **Detail.** The fixture mobile screen stacked details, history and notes with no page-level horizontal overflow. The customer contact, line item, GST total and delivery address were text inside one panel, so staff had to parse each line to identify it. Give items, totals/payment, delivery/contact and timeline their own headings. Keep Draft Invoice visibly labeled. A dedicated printer-friendly view and shipping references or tracking need separate workflow decisions. Courier integration remains deferred as previously agreed. Refunds require payment data and policy; keep the current COD behavior and cancellation flow.
- **Status actions.** [OrderStatusDialog.jsx](../src/admin/components/OrderStatusDialog.jsx) already prompts for a reason on cancellation and offers an optional private note. Status and note save separately, with partial-success messaging and note retry. Preserve that behavior and the backend's stock restoration on eligible cancellation. Improve the dialog by previewing the transition, showing which text the customer will see, reporting success or failure once per action, and keeping focus predictable. Labels are especially important because confirmed, shipped and delivered share a positive tone.
- **Home operations.** [Dashboard.jsx](../src/admin/pages/Dashboard.jsx) focuses on published content and stock flags. [dashboard.js](../src/server/dashboard/dashboard.js) already aggregates placed orders, unread enquiries and pending blog comments by permission. Use that data in Home. A pending queue needs an explicit definition. Revenue needs a date window and COD collection rules, and low-stock needs per-pack inventory thresholds. Publish those metrics only after validating their data and definitions.

**Order detail wireframe**

~~~
Orders / SGE-100                                      [Fulfillment: Placed]
Customer · Placed date/time              [Draft invoice] [Update status]
[Items: product / pack / quantity / amount]       [Customer and delivery]
[Subtotal / GST / order total]                    [Payment method / state]
[Status history: time / actor / reason]            [Shipping reference if captured]
[Internal notes and add note]                     [Permitted cancellation]
Mobile: order and status → actions → items and money → address → history → notes
~~~


## 6. Other pages

| Page and owning file | Main issue, quick win, and remaining gap |
| --- | --- |
| [Dashboard.jsx](../src/admin/pages/Dashboard.jsx) | Publishing and manual stock dominate Home. The station pending count includes everything other than published, so archived records can count as waiting. Align it with the draft/changed queue. Add permission-scoped order, comment and enquiry shortcuts. Low-stock and revenue need the definitions in section 5. |
| [ProjectsPage.jsx](../src/admin/pages/ProjectsPage.jsx) | The fixture mobile editor reached about 2,759 px. Project story, figures, process lists, images and structured data compete for attention. Use the product section pattern and a record title. A complete preview or revision workflow would require product decisions about publishing. |
| [GalleryPage.jsx](../src/admin/pages/GalleryPage.jsx) | Custom albums and automatically derived project albums are distinct concepts. Label which are editable here. Elevate cover, captions and order. Multi-image upload and asset reuse visibility would save repeated work; give them separate scope from the initial UI pass. |
| [TeamPage.jsx](../src/admin/pages/TeamPage.jsx) | Website team profiles and staff login accounts are different data. Name them distinctly in navigation and preserve the current publish/reorder controls. Longer biographies, contact fields and a public placement preview would require website scope. |
| [FaqsPage.jsx](../src/admin/pages/FaqsPage.jsx) | Scope and place drive the list, but the first picker fetch has little loading feedback. Make the selected page or record explicit, show the place loading/empty/error state, and link back to its owner. Cross-place search or reusable FAQ entries need a clear ownership model. |
| [SeoPage.jsx](../src/admin/pages/SeoPage.jsx), Pages and SEO | Both navigation entries surface metadata. Label Pages with what staff can edit, distinguish inherited defaults from page overrides, and show a clear page target. Full page-body CMS editing is a separate capability. |
| [ImagesPage.jsx](../src/admin/pages/ImagesPage.jsx) | The library and alt text details are present. Make file type, dimensions, alt completeness and upload results visible. Usage locations, safe replacement and deletion require a reference check. |
| [CustomersPage.jsx](../src/admin/pages/CustomersPage.jsx) | Separate read-only contact/address/order information from deactivation and reactivation. Provide an explicit confirmation and latest order link. Full support notes and independent pagination of order history remain potential extensions. |
| [EnquiriesPage.jsx](../src/admin/pages/EnquiriesPage.jsx) | Search filters only the loaded page and opening a record marks it read. Label the current search scope and document the automatic transition in the UI. Add server-side inbox search and status filtering before considering assignment or service deadlines. |
| [StaffPage.jsx](../src/admin/pages/StaffPage.jsx) and RolesPage | Staff supports creation, password reset, deactivation and per-area permissions. Give permissions a consistent matrix with accessible headings and explain how roles differ. Roles is a reference page. Invitations, reusable role templates and sign-in history need a separate design. |
| [SettingsPage.jsx](../src/admin/pages/SettingsPage.jsx) | The screen is principally account and password management. Label it Account settings and preserve explicit password feedback. Any global site or store preferences need their own permissions and ownership. |
| ActivityPage in [App.jsx](../src/admin/App.jsx) | It explicitly says site-wide activity is unavailable. Keep that status and the order history shortcut accurate. A full log needs an event model, who can view what, pagination and retention. |
| [ProductReviewsPage.jsx](../src/admin/pages/ProductReviewsPage.jsx) and [BlogCommentsPage.jsx](../src/admin/pages/BlogCommentsPage.jsx) | Both use moderation queues and separate action rules. Align their queue headers, paging, empty states, and action feedback. Retain product View access versus the stricter blog moderation guard. Audit history and cross-queue triage would require explicit policy. |
| [BlogPage.jsx](../src/admin/pages/BlogPage.jsx), categories | Provide usage context and a route back to posts within the category flow. Explain what category deletion means when posts reference it. |
| [LoginPage.jsx](../src/admin/pages/LoginPage.jsx), [RouteState.jsx](../src/admin/pages/RouteState.jsx), [AdminUI.jsx](../src/admin/pages/AdminUI.jsx) | The fixture login displayed a short module list that omits current operations areas. Tighten the help text and offer actionable retry when session probing fails. Use a consistent accessible recovery layout for 403/404. Use the dev gallery to demonstrate both themes and disabled/loading/error examples. |

## 7. Cross-cutting issues

- **Shell and page hierarchy.** [AdminLayout.jsx](../src/admin/components/AdminLayout.jsx) has grouped and pinnable navigation, desktop collapse, mobile dialog, a sticky top bar, breadcrumbs, command palette, notifications, theme and account controls. At 375 px the top bar reduced to icons and breadcrumbs. Record breadcrumbs use route IDs and query-based details lack the same record context. Feed resolved labels into the shell. Clearly label the [CommandPalette.jsx](../src/admin/components/CommandPalette.jsx) search scope. Coordinate Home and notification counts through a shared permission-aware request so the same queue total appears in both places.
- **Density and feedback.** In [styles.css](../src/admin/styles.css), .admin-main scales from 1rem to 2rem of padding. Admin primitives use a header with mb-6 and field controls default to min-h-11 text-base. The current balance works for form touch targets, but repeated sections, long labels and wide default tables slow scanning. Use a compact table density and keep comfortable edit controls. Share one header hierarchy, filter placement, card headings, badge tone vocabulary and dialog footer. Standardize how inline FormAlert messages, save status and any toast are used. Keep errors and recovery at the affected section.
- **Accessibility and mobile.** A skip link, focus-visible token, named icon buttons, keyboard-aware ActionMenu and native dialog-based Overlay already exist. DataTable uses a focusable overflow-x-auto wrapper with a min-w-max table. No document-wide horizontal overflow appeared at the tested widths; this leaves room for scroll inside tables. Make the primary record/action discoverable without lateral scrolling, use field IDs for focusable errors, announce selection and save results, keep button names in compact layouts, and retain keyboard reorder actions where drag is available. Test focus restoration after closing overlays, route navigation, sticky bars, contrast in both themes, zoom and keyboard use on touch devices. Check status words independently of color.
- **Performance.** Collections such as Products and Blog supply all records to the client even when the table shows a page or needs one detail. The product-review page fetches the product collection for names. Orders, Customers and Enquiries already have server paging. CollectionView sorts the loaded slice for server-paged collections. Implement sortable lightweight list responses and selected-detail fetches only where volume warrants it. [App.jsx](../src/admin/App.jsx) imports product and blog screens eagerly; measure the editor bundle cost and defer heavy editors if justified. Reuse generated small media variants for thumbnails and avoid expanding originals in lists. Query timings, asset transfer and production scale were not measured.
- **CMS security.** The server mounts staff auth and area permission middleware in [app.js](../src/server/app.js), uses explicit super-admin guards for staff, and treats UI permissions as navigation and visibility. Preserve server enforcement on writes and read routes, login throttling, cookie/origin settings, and sensitive order no-store headers. [description.js](../src/server/products/description.js) sanitizes product HTML and the rich-text field also sanitizes editor input. Blog blocks are validated structurally. [images.js](../src/server/images/images.js) and [routes/images.js](../src/server/routes/images.js) govern upload validation and processing. New workflows should reuse those paths, cap requests, validate library references, and prevent permission leakage in counts, export, preview and audit history. This audit did not test security against a live service.

## 8. Proposed design direction and shared components

Use a compact operational dashboard in the existing Archivo typography and green/steel palette. The UI/UX design-system search returned editorial patterns as its broad match. Its style search returned a data-dense dashboard, and the UX, React and Tailwind results supported keyboard-aware tables, responsive forms and shared visual tokens. Those patterns fit this CMS's repeated record-management work.

- **Shell and palette.** Target a 240 px desktop sidebar and 56 px top bar, with the existing rail and drawer behavior. Keep steel #f3f5f4, white surfaces, graphite #22292b and cylinder green #1f5c46 for primary actions. Use restrained borders and existing dark tokens.
- **Hierarchy.** Use about 24 px for page titles, 16–18 px for section titles, 14 px for controls and 12–13 px for supporting labels. Base spacing on 4/8/12/16/24 px. Use roughly 36–40 px desktop rows with a comfortable touch mode and readable mobile cards. Align numeric columns and use tabular figures for prices and quantities.
- **Badges.** Use green for live or completed, ochre for attention or pending, gray for archived/idle, red for failure or out of stock, and a distinguishable progress tone for intermediate fulfillment. Put stock, publishing, fulfillment and payment in their own labeled fields. Include status text. Verify contrast and focus across themes before rollout.
- **Build on what is present.** Extend DataTable and CollectionView into a common list toolbar, column model, selection, pagination, mobile Grid, EmptyState, Skeleton and load-error/retry pattern. Extend PageHeader and EditorWorkspace with record titles, section navigation, sticky actions, SaveStatus and FormSection. Consolidate StatusBadge, ConfirmDialog, FormAlert, ActionMenu and focus restoration. Reuse ImagePicker, ImageUploader and RowsEditor as shared image and repeater fields. Use a RichTextField presentation wrapper for labels, help and validation while preserving Tiptap HTML and blog block storage. Demonstrate these in AdminUI. No new library is required for this plan.

## 9. Phased implementation plan

The phases below are proposed follow-up work. Start with the shared rules that make Products easier to implement. Files are candidate touchpoints. Isolate changes to existing API shapes, persistence and public consumers behind a separate decision if a phase needs them.

| Phase | Scope and acceptance | Candidate files |
| --- | --- | --- |
| 1. Quick wins | Improve headers and record breadcrumbs, make notices and auth failures clear, define table/form spacing and accessible status labels. Fix Home pending counts. Verify at desktop/mobile with keyboard and both themes. | src/admin/App.jsx, styles.css, components/AdminLayout.jsx, CommandPalette.jsx, CollectionView.jsx, ui/admin-primitives.jsx, ui/state.jsx, pages/Dashboard.jsx and AdminUI.jsx |
| 2. Products | Expose price/stock summaries and quick edit, reorganize the form, improve media and FAQs, surface SEO and support explicit publish. Validate legacy plain descriptions, archived and duplicated records, bulk status, upload/alt and every pack stock mode. Ship API/search/CSV changes only with scoped acceptance. | src/admin/pages/ProductsPage.jsx, ProductReviewsPage.jsx, components/ProductFields.jsx, ProductDescriptionEditor.jsx, ProductFaqFields.jsx, ProductCsvImport.jsx, PublishableView.jsx, images/ImagePicker.jsx, images/ImageUploader.jsx, ui/editor-workspace.jsx. If needed, src/server/routes/products.js, src/server/products/, tests/products.test.js and tests/product-reviews.test.js |
| 3. Blogs | Improve writing/layout, category moderation links, preview and draft/publish signals. Verify structured blocks, metadata, cover, tags, dirty recovery and existing published routes. Scope scheduling and revisions separately before adding persistence or automation. | src/admin/pages/BlogPage.jsx, BlogCommentsPage.jsx, components/BlogEditor.jsx, BlogContent.jsx, SeoFields.jsx, lib/editor-draft.js. For approved workflow changes, src/server/routes/blog.js, src/server/blog/posts.js, tests/blog.test.js and tests/blog-comments.test.js |
| 4. Orders | Improve List/Grid, detail sections, timeline, CSV scope and dashboard counts. Retain existing COD, invoice, notes, cancellation and stock restoration. Verify status transitions, failed note retries, list scopes and role checks. Add date/order item fields only with a documented data contract. | src/admin/pages/OrdersPage.jsx, Dashboard.jsx, components/OrderStatusDialog.jsx, CollectionView.jsx. If needed, src/server/routes/staff-orders.js, src/server/orders/staff-orders.js, src/server/dashboard/dashboard.js, tests/staff-orders.test.js, tests/invoices.test.js and tests/dashboard.test.js |
| 5. Remaining admin | Apply shared patterns to Projects, Gallery, Team, FAQs, Pages/SEO, Images, Customers, Enquiries, Staff, Roles, Settings, Activity and login. Prioritize metadata clarity, list scope and accessible status feedback. Verify all routes and permissions after application. | Corresponding src/admin/pages/*Page.jsx, src/admin/pages/RouteState.jsx, src/admin/App.jsx, src/admin/lib/navigation.js, src/admin/components/images/* and components/ui/* |

## 10. What could not verify

- The browser review used a synthetic staff session and synthetic API responses. Production sign-in, role combinations, database-backed display, existing data volumes, website publishing, CSV effects, concurrent sessions, mutations, and automatic cancellation restocking were outside the render check.
- The browser pass inspected initial rendered pages and representative deep links. Complete keyboard and assistive technology traversal, zoom, real touch hardware, dark-theme contrast ratios, drag-and-drop, paste from Word/Google Docs, image upload compression, draft recovery after interruption, and browser compatibility need interaction tests.
- Measurements describe the fixture screens at the two widths listed above. They are not estimates of production speed or maximum form length. No database timings, bundle profiling, invoice printing, real COD collection, shipping tracking, or transactional scheduling were verified.
- Selected screenshots were inspected in memory. The only written project file from this audit is this report.

