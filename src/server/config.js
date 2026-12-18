/**
 * @typedef {{ storage: 'local', directory: string, publicUrl: string }
 *   | { storage: 's3', bucket: string, region: string, endpoint?: string, accessKeyId: string, secretAccessKey: string, publicUrl: string }} ImageConfig
 * @typedef {{ url: string, revalidateSecret: string }} WebsiteConfig
 * @typedef {{ host: string, port: number, user: string, password: string, from: string, staffTo: string[] }} EmailConfig
 */

/**
 * @param {NodeJS.ProcessEnv} env
 */
export function loadConfig(env) {
  const problems = [];
  const databaseUrl = env.DATABASE_URL ?? '';
  if (!databaseUrl) problems.push('DATABASE_URL is required.');

  let appOrigin = '';
  try {
    appOrigin = new URL(env.APP_ORIGIN ?? '').origin;
    if (appOrigin !== env.APP_ORIGIN) problems.push(`APP_ORIGIN must be an origin only, such as ${appOrigin}, with no path or trailing slash.`);
  } catch {
    problems.push('APP_ORIGIN is required, for example http://127.0.0.1:3200.');
  }

  const port = Number(env.PORT ?? 3200);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT must be a whole number between 1 and 65535.');

  const trustProxy = Number(env.TRUST_PROXY ?? 0);
  if (!Number.isInteger(trustProxy) || trustProxy < 0) problems.push('TRUST_PROXY must be the number of proxies in front of the app, or 0.');

  const images = loadImageConfig(env, appOrigin, problems);
  const website = loadWebsiteConfig(env, problems);
  const browserOrigins = loadBrowserOrigins(env, problems);
  const email = loadEmailConfig(env, problems);
  const whatsapp = loadWhatsAppConfig(env, problems);

  if (problems.length) throw new Error(`Configuration problems:\n- ${problems.join('\n- ')}\nSee .env.example.`);
  return { databaseUrl, appOrigin, port, trustProxy, images, website, browserOrigins, email, whatsapp, production: env.NODE_ENV === 'production' };
}

/** @param {NodeJS.ProcessEnv} env @param {string[]} problems */
function loadWhatsAppConfig(env, problems) {
  const { WHATSAPP_PHONE_NUMBER_ID: phoneId, WHATSAPP_ACCESS_TOKEN: token, WHATSAPP_ORDER_TEMPLATE: template } = env;
  if (!phoneId && !token && !template) return null;
  const version = env.WHATSAPP_GRAPH_VERSION || 'v27.0';
  const language = env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US';
  if (!phoneId || !/^\d+$/.test(phoneId)) problems.push('WHATSAPP_PHONE_NUMBER_ID must be the business sending number ID from Meta.');
  if (!token?.trim()) problems.push('WHATSAPP_ACCESS_TOKEN is required for WhatsApp order alerts.');
  if (!template || !/^[a-z0-9_]+$/.test(template)) problems.push('WHATSAPP_ORDER_TEMPLATE must be an approved Meta template name.');
  if (!/^v\d+\.\d+$/.test(version)) problems.push('WHATSAPP_GRAPH_VERSION must be a Graph API version such as v27.0.');
  return { phoneId: phoneId ?? '', token: token ?? '', template: template ?? '', version, language };
}

const emailSettings = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'MAIL_STAFF_TO'];

/**
 * The SMTP server for staff alerts, or null when none of its settings are given and email is off.
 * @param {NodeJS.ProcessEnv} env
 * @param {string[]} problems
 * @returns {EmailConfig | null}
 */
function loadEmailConfig(env, problems) {
  if (emailSettings.every((name) => !env[name]) && !env.SMTP_PORT) return null;
  for (const name of emailSettings.filter((name) => !env[name])) problems.push(`${name} is required when email is configured.`);
  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('SMTP_PORT must be a whole number, usually 587.');
  const from = (env.MAIL_FROM ?? '').trim();
  if (from && !from.includes('@')) problems.push('MAIL_FROM must be an email address, optionally as "Name <address>".');
  const staffTo = (env.MAIL_STAFF_TO ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  for (const address of staffTo.filter((address) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))) {
    problems.push(`MAIL_STAFF_TO has an invalid address: ${address}.`);
  }
  return { host: env.SMTP_HOST ?? '', port, user: env.SMTP_USER ?? '', password: env.SMTP_PASS ?? '', from, staffTo };
}

/**
 * Origins of the public website, besides the admin panel, that may sign in and change data.
 * @param {NodeJS.ProcessEnv} env
 * @param {string[]} problems
 * @returns {string[]}
 */
function loadBrowserOrigins(env, problems) {
  const origins = [];
  for (const value of (env.WEBSITE_ORIGINS ?? '').split(',').map((part) => part.trim()).filter(Boolean)) {
    try {
      const origin = new URL(value).origin;
      if (origin !== value) problems.push(`WEBSITE_ORIGINS entries must be origins only, such as ${origin}, with no path or trailing slash.`);
      else origins.push(origin);
    } catch {
      problems.push(`WEBSITE_ORIGINS has an invalid origin: ${value}.`);
    }
  }
  return [...new Set(origins)];
}

/** Shortest revalidation secret accepted, so it can't be guessed. */
const minSecretLength = 32;

/**
 * The website to refresh after Publish, or null when no website is connected.
 * @param {NodeJS.ProcessEnv} env
 * @param {string[]} problems
 * @returns {WebsiteConfig | null}
 */
function loadWebsiteConfig(env, problems) {
  const url = env.WEBSITE_URL ?? '';
  const revalidateSecret = env.WEBSITE_REVALIDATE_SECRET ?? '';
  if (!url && !revalidateSecret) return null;
  try {
    new URL(url);
  } catch {
    problems.push('WEBSITE_URL must be the website address, for example http://127.0.0.1:3000.');
  }
  if (revalidateSecret.length < minSecretLength) {
    problems.push(`WEBSITE_REVALIDATE_SECRET must be at least ${minSecretLength} characters and match the website's REVALIDATE_SECRET.`);
  }
  return { url, revalidateSecret };
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} appOrigin
 * @param {string[]} problems
 * @returns {ImageConfig}
 */
function loadImageConfig(env, appOrigin, problems) {
  const storage = env.IMAGE_STORAGE ?? 'local';
  if (storage === 'local') {
    return { storage, directory: env.UPLOADS_DIR || '.local/uploads', publicUrl: env.UPLOADS_PUBLIC_URL || `${appOrigin}/uploads` };
  }
  if (storage !== 's3') {
    problems.push('IMAGE_STORAGE must be "local" or "s3".');
    return { storage: 'local', directory: '', publicUrl: '' };
  }
  const required = ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_PUBLIC_URL'];
  for (const name of required.filter((name) => !env[name])) problems.push(`${name} is required when IMAGE_STORAGE is "s3".`);
  return {
    storage,
    bucket: env.S3_BUCKET ?? '',
    region: env.S3_REGION || 'auto',
    endpoint: env.S3_ENDPOINT || undefined,
    accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
    publicUrl: env.S3_PUBLIC_URL ?? '',
  };
}
