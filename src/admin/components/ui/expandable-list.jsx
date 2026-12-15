import { useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { Button } from './button.jsx';
import { controlClass } from './field.jsx';

export function ExpandableList({
  items, renderRow, defaultVisibleCount = 5, mobileVisibleCount = 3, totalLabel = 'records',
  emptyState = 'Nothing to show.', searchable, maxExpandedHeight = 360, storageKey,
}) {
  const id = useId();
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 40rem)').matches);
  const [expanded, setExpanded] = useState(() => {
    if (!storageKey) return false;
    try { return localStorage.getItem(storageKey) === 'true'; }
    catch { return false; }
  });
  const [search, setSearch] = useState('');
  useEffect(() => {
    const media = window.matchMedia('(max-width: 40rem)');
    const update = () => setMobile(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const limit = mobile ? mobileVisibleCount : defaultVisibleCount;
  const matches = expanded && searchable && search.trim()
    ? items.filter((item) => searchable(item).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    : items;
  const visible = expanded ? matches : matches.slice(0, limit);
  const canExpand = items.length > limit;
  function toggle() {
    const next = !expanded;
    setExpanded(next);
    if (!next) setSearch('');
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, String(next)); }
    catch { /* The widget still works for this visit. */ }
  }

  return <div className="min-w-0">
    <div id={id} className={expanded ? 'overflow-y-auto overscroll-contain' : undefined}
      style={expanded ? { maxHeight: maxExpandedHeight } : undefined}
      tabIndex={expanded ? 0 : undefined} role={expanded ? 'region' : undefined} aria-label={expanded ? totalLabel : undefined}>
      {expanded && searchable && <label className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-panel p-3">
        <Search size={16} className="shrink-0 text-muted" aria-hidden="true" />
        <span className="sr-only">Search {totalLabel}</span>
        <input type="search" className={controlClass + ' w-full text-sm'} value={search}
          onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${totalLabel}`} />
      </label>}
      {visible.length > 0 ? <ul className="divide-y divide-border">{visible.map(renderRow)}</ul>
        : <p className="px-4 py-3 text-sm text-muted">{matches === items ? emptyState : 'No matches found.'}</p>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2">
      <p className="text-xs text-muted" role="status" aria-live="polite">Showing {visible.length} of {items.length} {totalLabel}</p>
      {(canExpand || expanded) && <Button type="button" size="sm" variant="ghost" aria-expanded={expanded} aria-controls={id} onClick={toggle}>
        {expanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
        {expanded ? 'Show less' : `Show all (${items.length})`}
      </Button>}
    </div>
  </div>;
}
