const statuses = {
  draft: { label: 'Draft', className: 'bg-amber/20 text-ink' },
  published: { label: 'Published', className: 'bg-sage text-forest' },
  changed: { label: 'Unpublished changes', className: 'bg-amber/35 text-ink' },
};

/** Shows whether the website has this item, and whether it has the latest edits. */
export function StatusBadge({ status }) {
  const { label, className } = statuses[status];
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${className}`}>{label}</span>;
}

/**
 * Explains what a change means for the website, given how the backend's refresh request went.
 * @param {string} done what happened, such as "Published."
 * @param {'refreshed' | 'failed' | 'not-connected' | undefined} website
 * @returns {{ success?: string, warning?: string }}
 */
export function websiteMessage(done, website) {
  if (website === 'refreshed') return { success: `${done} The website will show it within a few seconds.` };
  if (website === 'failed') return { warning: `${done} The website could not be asked to refresh, so it will show this within the hour.` };
  if (website === 'not-connected') return { warning: `${done} No website is connected to this backend, so nothing on the website changes.` };
  return { success: done };
}
