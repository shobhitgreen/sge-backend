import { createContext, useContext, useEffect } from 'react';
import { CalendarDays, LayoutGrid, List } from 'lucide-react';
import { Button } from './button.jsx';
import { cn } from '@/lib/utils';

export const BreadcrumbTitle = createContext(null);

export function PageHeader({ title, description, children }) {
  const registerTitle = useContext(BreadcrumbTitle);
  useEffect(() => {
    if (typeof title === 'string') registerTitle?.(title);
  }, [registerTitle, title]);

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="wrap-break-word text-2xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 max-w-prose text-sm text-muted">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function DataTable({ label, columns, rows }) {
  return (
    <div className="admin-table overflow-x-auto rounded-md border border-border bg-panel" role="region" aria-label={label} tabIndex={0}>
      <table className="w-full min-w-max text-left text-sm">
        <caption className="sr-only">{label}</caption>
        <thead className="border-b border-border bg-background">
          <tr>{columns.map(({ key, label, heading, numeric, sortOrder }) => <th key={key} scope="col" aria-sort={sortOrder} className={cn(numeric && 'text-right')}>{heading ?? label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => <tr key={row.id} className="hover:bg-background/60 focus-within:bg-background">{columns.map(({ key, render, numeric }) =>
            <td key={key} className={cn(numeric && 'text-right font-mono tabular-nums')}>{render ? render(row) : row[key]}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

const layouts = { table: [List, 'List'], cards: [LayoutGrid, 'Grid'], calendar: [CalendarDays, 'Calendar'] };

export function LayoutSwitcher({ value, onChange, options = ['table', 'cards'] }) {
  return (
    <div role="group" aria-label="Layout" className="inline-flex max-w-full flex-wrap gap-1 rounded-[var(--admin-radius-control)] p-0.5">
      {options.map((option) => {
        const [Icon, label] = layouts[option];
        return <Button key={option} type="button" size="sm" variant={value === option ? 'primary' : 'ghost'} aria-pressed={value === option} onClick={() => onChange(option)}><Icon size={16} aria-hidden="true" />{label}</Button>;
      })}
    </div>
  );
}

export function FilterBar({ children, onSubmit, className }) {
  return <form role="search" onSubmit={onSubmit} className={cn('mb-3 flex min-w-0 flex-wrap items-end gap-x-3 gap-y-2 rounded-md border border-border bg-panel p-3', className)}>{children}</form>;
}

export function EmptyState({ title, description, children }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-md border border-dashed border-border-strong bg-panel px-4 py-8 text-center">
      <h2 className="font-bold">{title}</h2>
      {description && <p className="max-w-prose text-sm text-muted">{description}</p>}
      {children}
    </div>
  );
}

export function Tabs({ tabs, value, panelId }) {
  return (
    <nav aria-label={panelId} className="mb-4 flex flex-wrap gap-1 border-b border-border">
      {tabs.map(({ id, label, href, as: Tab = 'a' }) => <Tab key={id} href={href} aria-current={value === id ? 'page' : undefined}
        className={cn('rounded-t-[var(--admin-radius-control)] border-b-2 px-3 py-2 text-sm font-semibold aria-[current=page]:font-bold hover:bg-background', value === id ? 'border-cylinder text-ink' : 'border-transparent text-muted')}>{label}</Tab>)}
    </nav>
  );
}

export function SidePanel({ title, children }) {
  return <aside className="admin-card grid content-start gap-3 border border-border bg-panel p-4" aria-label={title}><h2 className="font-bold">{title}</h2>{children}</aside>;
}

export function StatCard({ label, value, children }) {
  return <div className="admin-card grid gap-1 border border-border bg-panel p-4"><p className="text-sm text-muted">{label}</p><p className="font-mono text-2xl font-semibold tabular-nums">{value}</p>{children}</div>;
}

export function Toast({ children, error = false }) {
  return <div role={error ? 'alert' : 'status'} className={cn('rounded-md border border-border bg-panel p-3 text-sm shadow-sm', error && 'text-signal')}>{children}</div>;
}

export function Skeleton({ label = 'Loading…' }) {
  return <div role="status" className="grid gap-3 rounded-md border border-border bg-panel p-4"><span className="sr-only">{label}</span>
    <span aria-hidden="true" className="h-4 w-2/5 animate-pulse rounded bg-background" /><span aria-hidden="true" className="h-4 w-4/5 animate-pulse rounded bg-background" /></div>;
}
