import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { createApp } from '../src/server/app.js';
import { connect } from '../src/server/db/client.js';
import { migrate } from '../src/server/db/migrate.js';

const serverUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!serverUrl) throw new Error('Set DATABASE_URL (or TEST_DATABASE_URL) and start PostgreSQL with `npm run db:local`.');

export const origin = 'http://admin.test';
const projectRoot = fileURLToPath(new URL('..', import.meta.url));

/**
 * Starts the app against a fresh, migrated PostgreSQL database that is dropped when the test file ends.
 * @param {{ config?: object, mailer?: import('../src/server/email/mailer.js').Mailer }} [options]
 */
export async function startApp(options = {}) {
  const name = `sge_test_${randomBytes(6).toString('hex')}`;
  const databaseUrl = Object.assign(new URL(serverUrl), { pathname: `/${name}` }).toString();
  const cleanup = [];
  after(async () => {
    for (const step of cleanup.reverse()) await step();
  });

  const maintenance = new pg.Client({ connectionString: serverUrl });
  await maintenance.connect();
  cleanup.push(() => maintenance.end());
  await maintenance.query(`CREATE DATABASE ${name}`);
  cleanup.push(() => maintenance.query(`DROP DATABASE ${name} WITH (FORCE)`));

  const database = connect(databaseUrl);
  cleanup.push(() => database.close());
  await migrate(database);

  const uploadsDirectory = await mkdtemp(join(tmpdir(), 'sge-uploads-'));
  cleanup.push(() => rm(uploadsDirectory, { recursive: true, force: true }));

  const app = createApp({
    database,
    config: {
      appOrigin: origin,
      images: { storage: 'local', directory: uploadsDirectory, publicUrl: `${origin}/uploads` },
      ...options.config,
    },
    ...(options.mailer && { mailer: options.mailer }),
  });
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  cleanup.push(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  /** @returns {Client} */
  const newClient = () => new Client(baseUrl);
  const superAdmin = (command, answers) => runCommand(['src/cli/super-admin.js', command], answers, { DATABASE_URL: databaseUrl });
  return {
    client: newClient(),
    newClient,
    /** Runs `src/cli/super-admin.js` against this test's database, typing each answer on its own line. */
    superAdmin,
    /** Runs the content import command against this test's database and uploads folder. */
    importContent: () => runCommand(['src/cli/import-content.js'], [], {
      DATABASE_URL: databaseUrl,
      APP_ORIGIN: origin,
      IMAGE_STORAGE: 'local',
      UPLOADS_DIR: uploadsDirectory,
      UPLOADS_PUBLIC_URL: `${origin}/uploads`,
      WEBSITE_URL: '',
      WEBSITE_REVALIDATE_SECRET: '',
    }),
    /** Sets up deactivation before the Staff management feature exists. Assertions still use HTTP. */
    deactivateCustomer: (id) => database.db.execute(sql`update customers set deactivated_at = now() where id = ${id}`),
    /** Advances an existing session past its expiry without waiting a day. */
    expireCustomerSessions: (id) => database.db.execute(sql`update customer_sessions set expires_at = now() - interval '1 day' where customer_id = ${id}`),
    /** Sets up fulfilment states before Staff Order management exists. Assertions still use HTTP. */
    setOrderStatus: (number, status) => database.db.execute(sql`update orders set status = ${status} where order_number = ${number}`),
    /** Creates the Super Admin with the setup command and returns a client logged in as them. */
    signedInSuperAdmin,
    /** Has the Super Admin create `priya`, then returns clients logged in as each of them. */
    async withStaffMember() {
      const superAdmin = await signedInSuperAdmin();
      const created = await superAdmin.post('/api/admin/staff', priya);
      if (created.status !== 201) throw new Error(JSON.stringify(created.body));
      const staff = newClient();
      await staff.logIn(priya);
      return { superAdmin, staff, id: created.body.staff.id };
    },
  };

  async function signedInSuperAdmin() {
    const setup = await superAdmin('create', [superAdminLogin.email, superAdminLogin.password, superAdminLogin.password]);
    if (setup.code !== 0) throw new Error(setup.output);
    const client = newClient();
    await client.logIn(superAdminLogin);
    return client;
  }
}

/**
 * A stand-in for the website's revalidation endpoint that records every refresh request it receives. Pass
 * `website.config` to `startApp`.
 * @param {{ status?: number }} [options] what the endpoint answers
 */
export async function startFakeWebsite({ status = 200 } = {}) {
  const revalidateSecret = randomBytes(24).toString('hex');
  /** @type {{ path: string, authorization: string | undefined, body: any }[]} */
  const requests = [];
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => { text += chunk; });
    request.on('end', () => {
      requests.push({ path: request.url ?? '', authorization: request.headers.authorization, body: text ? JSON.parse(text) : null });
      response.writeHead(status, { 'content-type': 'application/json' }).end('{}');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  after(() => new Promise((resolve) => server.close(resolve)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  return { requests, revalidateSecret, config: { url: `http://127.0.0.1:${address.port}`, revalidateSecret } };
}

export const superAdminLogin = { email: 'superadmin@shobhitgreenenergy.com', password: 'a long and unique passphrase' };
export const priya = { name: 'Priya Shah', email: 'priya@shobhitgreenenergy.com', password: 'priya initial passphrase' };

/**
 * @param {string[]} args
 * @param {string[]} answers
 * @param {Record<string, string>} env
 * @returns {Promise<{ code: number, output: string }>}
 */
function runCommand(args, answers, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: projectRoot, env: { ...process.env, ...env } });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
    child.stdin.end(answers.map((answer) => `${answer}\n`).join(''));
  });
}

/** A browser-like client that keeps cookies between requests and sends the admin origin. */
export class Client {
  /** @param {string} baseUrl */
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  /**
   * @param {string} method
   * @param {string} path
   * @param {{ body?: unknown, origin?: string | null, cookie?: string, rawBody?: string, form?: FormData, headers?: Record<string, string> }} [options]
   *   `cookie` replaces the stored cookies for this request; `rawBody` sends text as JSON without encoding it;
   *   `form` sends a multipart form.
   */
  async request(method, path, { body, origin: requestOrigin = origin, cookie, rawBody, form, headers: extraHeaders } = {}) {
    const headers = { ...extraHeaders };
    if (body !== undefined || rawBody !== undefined) headers['content-type'] ??= 'application/json';
    if (requestOrigin) headers.origin = requestOrigin;
    const stored = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    if (cookie ?? stored) headers.cookie = cookie ?? stored;
    const response = await fetch(this.baseUrl + path, {
      method,
      headers,
      body: form ?? rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(';');
      const [name, value] = pair.split('=');
      const expired = !value || attributes.some((attribute) => /^\s*expires=thu, 01 jan 1970/i.test(attribute));
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }

  get(path, options) { return this.request('GET', path, options); }
  delete(path, options) { return this.request('DELETE', path, options); }
  post(path, body, options) { return this.request('POST', path, { ...options, body }); }
  put(path, body, options) { return this.request('PUT', path, { ...options, body }); }
  patch(path, body, options) { return this.request('PATCH', path, { ...options, body }); }

  /** Downloads a binary response while keeping the current session. @param {string} path */
  async binary(path) {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await fetch(this.baseUrl + path, { headers: { origin, ...(cookie && { cookie }) } });
    return { status: response.status, headers: response.headers, data: Buffer.from(await response.arrayBuffer()) };
  }

  /**
   * Uploads an image the way the admin panel's form does.
   * @param {{ data?: Buffer, filename?: string, type?: string, alt?: string }} upload
   */
  uploadImage({ data, filename = 'photo.png', type = 'image/png', alt }) {
    const form = new FormData();
    if (alt !== undefined) form.set('alt', alt);
    if (data) form.set('file', new Blob([new Uint8Array(data)], { type }), filename);
    return this.request('POST', '/api/admin/images', { form });
  }

  /** Fetches a public URL from this app, whatever origin the URL names. @param {string} url */
  async fetchPublic(url) {
    const response = await fetch(this.baseUrl + new URL(url).pathname);
    return { status: response.status, type: response.headers.get('content-type'), data: Buffer.from(await response.arrayBuffer()) };
  }

  /** @param {{ email: string, password: string }} login */
  async logIn(login) {
    const response = await this.post('/api/admin/auth/login', login);
    if (response.status !== 200) throw new Error(`Login failed with ${response.status}: ${JSON.stringify(response.body)}`);
    return response.body.staff;
  }
}

/**
 * A mailer that records what would be sent instead of sending it. With `failing`, every send rejects.
 * @param {{ failing?: boolean }} [options]
 */
export function fakeMailer({ failing = false } = {}) {
  /** @type {import('../src/server/email/mailer.js').Email[]} */
  const sent = [];
  return {
    sent,
    enabled: true,
    staffTo: ['sales@example.com', 'owner@example.com'],
    async send(email) {
      if (failing) throw new Error('SMTP is unavailable');
      sent.push(email);
    },
  };
}
