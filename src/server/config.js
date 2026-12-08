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

  if (problems.length) throw new Error(`Configuration problems:\n- ${problems.join('\n- ')}\nSee .env.example.`);
  return { databaseUrl, appOrigin, port, production: env.NODE_ENV === 'production' };
}
