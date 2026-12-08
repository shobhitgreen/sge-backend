/**
 * @typedef {{ storage: 'local', directory: string, publicUrl: string }
 *   | { storage: 's3', bucket: string, region: string, endpoint?: string, accessKeyId: string, secretAccessKey: string, publicUrl: string }} ImageConfig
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

  if (problems.length) throw new Error(`Configuration problems:\n- ${problems.join('\n- ')}\nSee .env.example.`);
  return { databaseUrl, appOrigin, port, trustProxy, images, production: env.NODE_ENV === 'production' };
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
