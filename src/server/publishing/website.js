/**
 * What happened when the website was asked to refresh pages: `not-connected` when no website is configured.
 * @typedef {'refreshed' | 'failed' | 'not-connected'} WebsiteRefresh
 */

/**
 * Tells the website which pages to rebuild after content changes, through its revalidation endpoint.
 * @param {{ url: string, revalidateSecret: string } | null} website
 */
export function createWebsiteNotifier(website) {
  return {
    /**
     * Never throws: a website that is down must not stop Staff members from publishing.
     * @param {string[]} paths
     * @returns {Promise<WebsiteRefresh>}
     */
    async refresh(paths) {
      if (!website) return 'not-connected';
      try {
        const response = await fetch(new URL('/api/revalidate', website.url), {
          method: 'POST',
          headers: { authorization: `Bearer ${website.revalidateSecret}`, 'content-type': 'application/json' },
          body: JSON.stringify({ paths }),
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok) return 'refreshed';
        console.error(`The website refused to refresh ${paths.join(', ')}: HTTP ${response.status}.`);
      } catch (error) {
        console.error(`Could not reach the website to refresh ${paths.join(', ')}: ${error.message}`);
      }
      return 'failed';
    },
  };
}

/** @typedef {ReturnType<typeof createWebsiteNotifier>} WebsiteNotifier */
