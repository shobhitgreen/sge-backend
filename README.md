# sge-backend

The API and admin panel behind the Shobhit Green Energy website. Express serves a JSON API under `/api` and the React admin panel at every other path, from one process. PostgreSQL stores the data, through Drizzle.

Planning lives in the `sge-website` repository: the domain glossary (`GLOSSARY.md`), the decision record for this stack (`docs/adr/0001-separate-express-backend.md`) and the spec and tickets in its GitHub Issues.

## Run it locally (Windows, macOS or Linux)

Prerequisites: Node.js 24 and npm.

1. Install dependencies: `npm ci`
2. Create your configuration: copy `.env.example` to `.env`. The defaults match the local database below.
3. Start PostgreSQL: `npm run db:local`, and leave that terminal open. It runs PostgreSQL on `127.0.0.1:54330`, with its data in the ignored `.local` folder. To use your own PostgreSQL instead, put its connection string in `DATABASE_URL`.
4. In a second terminal, create the tables: `npm run db:migrate`
5. Create the Super Admin: `npm run super-admin:create`. It asks for an email and a password (12–128 characters). There is no default password, and there can only be one Super Admin.
6. Load the existing Team Members, Products, Meerut Project, FAQs, construction-photo Album, and Blog Posts as Published: `npm run content:import`. Running it again adds nothing and leaves your edits alone.
7. Start the app: `npm run dev`, then open the address in `APP_ORIGIN` (by default http://127.0.0.1:3200) and log in.

Use exactly the host in `APP_ORIGIN` when you open the admin panel: requests that change data from any other origin are refused, and `localhost` and `127.0.0.1` count as different origins.

### Forgotten Super Admin password

Someone with access to the server runs `npm run super-admin:reset` in a terminal. It asks for the Super Admin's email and a new password, then signs the Super Admin out everywhere.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the API and the admin panel with hot reload |
| `npm run build` | Builds the admin panel into `dist/admin` |
| `npm start` | Runs the built app; set `NODE_ENV=production` so it serves `dist/admin` |
| `npm test` | Runs the API tests (needs PostgreSQL running) |
| `npm run typecheck` | Type-checks the server code |
| `npm run db:generate` | Creates a new migration after changing the database schema |
| `npm run db:migrate` | Applies pending migrations |
| `npm run content:import` | Loads the website's original content as Published; safe to run again |

## Publishing and the website

Content is saved as a Draft; the website only shows what has been published. The website reads published content from `/api/public/*` and caches its pages. When a Staff member publishes, hides, reorders or removes something, the backend asks the website to rebuild the affected pages by calling its `/api/revalidate` endpoint with the shared secret, so changes appear within seconds. Set `WEBSITE_URL` and `WEBSITE_REVALIDATE_SECRET` to connect the two; the website needs the same secret in `REVALIDATE_SECRET` and this backend's address in `BACKEND_URL`. If the website can't be reached, publishing still succeeds and the admin panel says the website will catch up within the hour.

`GET /api/public/albums` returns Albums for Published Projects in Project order, followed by Published custom Albums in Gallery order. Each photo contains its caption, alt text on the image, and the image sizes and URLs. Use the Gallery area in the admin panel to manage custom Albums.

## Customer API

All paths below are under `/api/customer`. Write requests use the application's configured origin. Login sets an HTTP-only Customer cookie scoped to these routes. Use `keepLoggedIn: true` for a 30-day session. The default is one day.

| Method and path | Request or purpose |
| --- | --- |
| `POST /auth/signup` | `name`, `email`, `phone`, `password` |
| `POST /auth/login` | `email`, `password`, optional `keepLoggedIn` |
| `GET /auth/me`, `POST /auth/logout` | Read or end the current Customer session |
| `PUT /profile` | `name`, `phone` |
| `PUT /profile/password` | `currentPassword`, `newPassword` |
| `GET /addresses`, `POST /addresses` | List or save a delivery address |
| `PUT /addresses/:id`, `DELETE /addresses/:id` | Edit or delete a saved delivery address |

Delivery addresses use `recipientName`, `line1`, optional `line2`, `city`, `state`, and `pinCode`. Send phone numbers and PIN codes as strings.

### Cart API

These endpoints require a Customer session and return the Customer's saved Cart.

| Method and path | Request or purpose |
| --- | --- |
| `GET /api/customer/cart` | Read the saved Cart |
| `POST /api/customer/cart/items` | Add `quantity` for a `productId` and `packSizeId` |
| `PUT /api/customer/cart/items/:productId/:packSizeId` | Set a line to `quantity` |
| `DELETE /api/customer/cart/items/:productId/:packSizeId` | Remove a line |
| `POST /api/customer/cart/merge` | Send a `mergeId` UUID and a guest `items` list after login |

After a merge, keep any `rejected` lines in the guest Cart. Retry a request with the same merge ID and items to avoid adding quantities twice. Use a new ID if the items change or the Customer retries rejected lines after resolving them. Carts support up to 100 distinct lines and 999 units per Pack size.

Totals use whole paise and carry the label “Inclusive of GST”. The Cart keeps each line's saved unit price so Checkout can detect price changes. Each line also reports its current availability and the Pack size's current published price, when one exists.

### Checkout and Orders API

These endpoints require a Customer session. Checkout accepts either a saved address ID, `addressId`, or a new `address` with the delivery fields listed above. Payment is cash on delivery.

| Method and path | Request or purpose |
| --- | --- |
| `GET /api/customer/checkout` | Read the saved Cart, its `cartVersion`, delivery addresses with their versions, and payment method |
| `POST /api/customer/checkout` | Place an Order with a `requestId` UUID, the reviewed `cartVersion`, and either a new address or `addressId` and `addressVersion` |
| `GET /api/customer/orders` | List the Customer's Order history |
| `GET /api/customer/orders/:orderNumber` | Read one Order and its snapshots |
| `POST /api/customer/orders/:orderNumber/cancel` | Cancel a Placed or Confirmed Order with an optional `reason` |

Retry an uncertain placement with the same request body. A successful retry returns the existing Order. If the reviewed Cart or saved address changed, fetch Checkout again for the Customer to review. If the published catalog changed, Checkout returns HTTP 409 with `error.details.changes` and keeps the Cart. Customers can remove and re-add a line to accept the current Product details and price.

### Staff Orders API

| Method and path | Request or purpose |
| --- | --- |
| `GET /api/admin/orders` | Optional filters `status`, `q` (Order number or Customer), and `page` |
| `GET /api/admin/orders/:orderNumber` | Read Order details, status history, and internal notes |
| `PUT /api/admin/orders/:orderNumber/status` | Set `status`; supply `reason` when cancelling |
| `POST /api/admin/orders/:orderNumber/notes` | Add an internal note with `text` |

Reads require Orders view Permission and changes require Orders edit Permission. Staff can advance Placed to Confirmed, then Shipped, then Delivered. Cancellation requires a Customer-visible reason and is available from Placed, Confirmed, or Shipped.

When upgrading from a release before Staff Orders, stop the previous backend and let in-flight requests finish before running `npm run db:migrate`. Start the new backend after it completes. The migration adds status history for existing Orders and their recorded cancellations.

### Draft invoice downloads

- Staff with Orders view Permission can download a PDF from `GET /api/admin/orders/:orderNumber/invoice`.
- Customers can download their own PDF from `GET /api/customer/orders/:orderNumber/invoice` using a Customer session.
- Configure GST and optional HSN on each Pack size in Products, then publish. The API accepts `gstRateBps` (for example, 1800 is 18%) and `hsnCode`. New Orders snapshot those values. Draft PDFs use 18% for lines without a saved rate, including older Orders.
- These drafts show the GST portion of the existing inclusive prices. They leave the supplier's registered details and the CGST/SGST/IGST split pending.

## Tests

Tests check behavior through the HTTP API and CLI. Test fixtures can set states like an expired session in a temporary database. The harness creates temporary PostgreSQL databases, runs migrations, starts the app on a random port, and drops the databases afterwards. Tests need the server in `DATABASE_URL` (or `TEST_DATABASE_URL`) to be running and to allow creating databases.

## Production

Set `NODE_ENV=production`, an `https://` `APP_ORIGIN` (cookies are then marked secure), a production `DATABASE_URL` with TLS, and `PORT`. Behind a reverse proxy or load balancer, set `TRUST_PROXY` to the number of proxies in front of the app (usually `1`) so login limits apply to each visitor's real address rather than the proxy's; leave it `0` when the app is reached directly. Run `npm ci`, `npm run build` and `npm run db:migrate`, create the Super Admin once, then `npm start`. Hosting has not been chosen yet; the app only needs Node.js 24 and PostgreSQL.

Uploaded images go to the folder in `UPLOADS_DIR` by default, which only suits a single server with a persistent disk. On hosts without one, or with several servers, set `IMAGE_STORAGE=s3` and the `S3_*` settings in `.env.example` to use AWS S3, Cloudflare R2 or another S3-compatible bucket; no code changes are needed. Switching storage does not move images already uploaded: copy the `images/` folder into the bucket with the same paths first.
