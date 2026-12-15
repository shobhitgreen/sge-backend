import { useRef, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { Modal } from '@/components/ui/overlay.jsx';
import { useAdminSearch } from '@/lib/admin-records.js';
import { Link } from '@/lib/route.jsx';

export function CommandPalette({ staff, destinations, onClose }) {
  const [value, setValue] = useState('');
  const query = value.trim();
  const { results, pending, partial } = useAdminSearch(staff, query);
  const options = query
    ? [...destinations.filter(({ label }) => label.toLowerCase().includes(query.toLowerCase())), ...results]
    : destinations;
  const list = useRef(null);
  const input = useRef(null);

  function move(event) {
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key) || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const links = [...(list.current?.querySelectorAll('a') ?? [])];
    const index = links.indexOf(document.activeElement);
    if (event.key === 'Enter' && event.target === input.current && links.length) {
      event.preventDefault();
      links[0].click();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
      (index < 0 && event.key === 'ArrowUp' ? links.at(-1) : links[next] ?? input.current)?.focus();
    }
  }

  return (
    <Modal title="Search admin" onClose={onClose} initialFocus={input} wide>
      <div onKeyDown={move}>
        <label className="flex items-center gap-3 border-b border-border px-4">
          <Search size={18} className="shrink-0 text-muted" aria-hidden="true" />
          <span className="sr-only">Search admin pages and records you have access to</span>
          <input ref={input} type="search" maxLength={254} value={value} onChange={(event) => setValue(event.target.value)}
            placeholder="Search admin pages and records…" className="min-h-12 min-w-0 flex-1 bg-transparent px-1 text-sm" />
        </label>
        <ul ref={list} className="max-h-[52dvh] overflow-auto p-2">
          {options.map(({ href, label, title, subtitle, group }) => (
            <li key={href}>
              <Link href={href} onClick={onClose} className="flex min-h-11 items-center gap-3 rounded px-3 py-2 text-sm hover:bg-background focus-visible:bg-background">
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{title ?? label}</span>{subtitle && <span className="block truncate text-xs text-muted">{subtitle}</span>}</span>
                {group && <span className="text-xs text-muted">{group}</span>}
                <ArrowUpRight size={14} className="shrink-0 text-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <div role="status" className="px-4 pb-3 text-xs text-muted">
          {pending ? 'Searching…' : query ? options.length ? `${options.length} matches shown.` : 'No matches found.' : 'Start typing to search records, or choose an admin page.'}
          {partial && query && ' Some records could not be searched.'}
        </div>
      </div>
    </Modal>
  );
}
