export function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env or set it in the environment.');
    process.exit(2);
  }
  return url;
}
