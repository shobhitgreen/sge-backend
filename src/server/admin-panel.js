import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';

const projectRoot = fileURLToPath(new URL('../..', import.meta.url));
const builtPanel = `${projectRoot}dist/admin`;

/**
 * Serves the React admin panel: through Vite with hot reload in development, from the build in production.
 * @param {import('express').Express} app
 * @param {{ production: boolean }} options
 */
export async function mountAdminPanel(app, { production }) {
  if (!production) {
    const { createServer } = await import('vite');
    const vite = await createServer({ configFile: `${projectRoot}vite.config.js`, server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
    return;
  }
  if (!existsSync(`${builtPanel}/index.html`)) throw new Error('The admin panel is not built. Run `npm run build` first.');
  app.use(express.static(builtPanel, { index: false, maxAge: '1y', immutable: true }));
  app.get(/^(?!\/api\/).*/, (request, response) => {
    response.setHeader('Cache-Control', 'no-cache');
    response.sendFile(`${builtPanel}/index.html`);
  });
}
