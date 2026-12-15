import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Link } from '@/lib/route.jsx';

const displayedMonth = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const displayedDay = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' });
const indiaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function dayKey(value) {
  if (!value) return null;
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return value;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? indiaDate.format(date) : null;
}

export function CollectionCalendar({ rows, dateOf, getName, recordHref, month, onMonth, paged }) {
  const current = indiaDate.format(new Date()).slice(0, 7);
  const requested = /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month ?? '') && month.slice(0, 4) !== '0000' ? month : null;
  const byDay = new Map();
  rows.forEach((row) => {
    const day = dayKey(dateOf(row));
    if (!day) return;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(row);
  });
  const latest = [...byDay.keys()].sort().at(-1)?.slice(0, 7);
  const shown = requested ?? latest ?? current;
  const start = new Date(shown + '-01T00:00:00Z');
  const [selected, setSelected] = useState('');
  const active = selected.startsWith(shown) ? selected : [...byDay.keys()].filter((day) => day.startsWith(shown)).sort()[0];
  const initialSlots = (start.getUTCDay() + 6) % 7;
  const monthLength = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();

  function move(offset) {
    const next = new Date(start);
    next.setUTCMonth(start.getUTCMonth() + offset);
    onMonth(next.toISOString().slice(0, 7));
  }

  return <section className="min-w-0 rounded-md border border-border bg-panel" aria-label="Monthly calendar">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
      <div>
        <h2 className="font-bold" aria-live="polite">{displayedMonth.format(start)}</h2>
        {paged && <p className="text-xs text-muted">Dates from the current results page · IST</p>}
      </div>
      <div className="flex gap-1">
        <Button type="button" size="icon" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={16} aria-hidden="true" /></Button>
        <Button type="button" size="icon" aria-label="Next month" onClick={() => move(1)}><ChevronRight size={16} aria-hidden="true" /></Button>
      </div>
    </div>
    <div className="grid grid-cols-7 gap-px bg-border">
      {weekdays.map((day) => <div key={day} className="bg-background py-2 text-center text-xs font-semibold text-muted">{day}</div>)}
      {Array.from({ length: initialSlots }, (_, index) => <span key={'leading-' + index} className="bg-background" aria-hidden="true" />)}
      {Array.from({ length: monthLength }, (_, index) => {
        const day = shown + '-' + String(index + 1).padStart(2, '0');
        const count = byDay.get(day)?.length ?? 0;
        return <button key={day} type="button" disabled={!count} aria-label={`${displayedDay.format(new Date(day + 'T00:00:00Z'))}, ${count} records`}
          aria-pressed={count ? active === day : undefined} onClick={() => setSelected(day)}
          className={`grid min-h-11 justify-items-center gap-1 p-1 text-xs tabular-nums sm:min-h-14 ${active === day ? 'bg-cylinder-wash text-ink' : 'bg-panel text-muted enabled:hover:bg-background'}`}>
          {index + 1}{count > 0 && <span className="rounded-full bg-cylinder px-1.5 font-semibold text-white">{count}</span>}
        </button>;
      })}
    </div>
    <div className="p-3">
      {active ? <>
        <h3 className="text-sm font-semibold">{displayedDay.format(new Date(active + 'T00:00:00Z'))}</h3>
        <ul className="mt-1 divide-y divide-border">{byDay.get(active)?.map((row) => <li key={row.id}>
          <Link href={recordHref(row)} className="block py-2 text-sm font-semibold underline">{getName(row)}</Link>
        </li>)}</ul>
      </> : <p className="text-sm text-muted">No records in this month.</p>}
    </div>
  </section>;
}
