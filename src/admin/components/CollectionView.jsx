import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarDays, ChevronLeft, ChevronRight, Download, LayoutGrid, List, Search, SlidersHorizontal, X } from 'lucide-react';
import { CollectionCalendar } from '@/components/CollectionCalendar.jsx';
import { ActionMenu, MenuItem, MenuSeparator } from '@/components/ui/action-menu.jsx';
import { DataTable, EmptyState, FilterBar, LayoutSwitcher, Skeleton } from '@/components/ui/admin-primitives.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field, controlClass } from '@/components/ui/field.jsx';
import { ConfirmDialog, Modal } from '@/components/ui/overlay.jsx';
import { exportRows, matchingRows, readViewPreference, saveViewPreference, viewSettings } from '@/lib/collection-view.js';
import { Link, navigate, queryHref } from '@/lib/route.jsx';

const pageSize = 15;
const empty = [];
const baseLayouts = ['table', 'cards'];
const layoutIcons = { table: [List, 'List'], cards: [LayoutGrid, 'Grid'], calendar: [CalendarDays, 'Calendar'] };

export function CollectionView({
  label, staff, path, params, rows, columns, getName, getHref, searchText = getName, renderCard, renderActions,
  filters = empty, paging, bulkActions = empty, busy = false, error, emptyAction, pageExport = false, filterAction = 'Apply filters', calendarDate, toolbar,
}) {
  const layouts = calendarDate ? [...baseLayouts, 'calendar'] : baseLayouts;
  const settings = viewSettings(params, layouts, columns, filters);
  const preference = `sge.admin.views.${staff.id ?? staff.email}.${label}`;
  const [hidden, setHidden] = useState(() => readViewPreference(preference + '.columns',
    columns.filter(({ hiddenByDefault }) => hiddenByDefault).map(({ key }) => key)));
  const [saved, setSaved] = useState(() => readViewPreference(preference, []));
  const [selected, setSelected] = useState(() => new Set());
  const [dialog, setDialog] = useState('');
  const [bulk, setBulk] = useState('');
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState('');
  const pending = running || busy;
  const filteredSettings = paging && !paging.localSearch ? { ...settings, q: '', ...Object.fromEntries(filters.map(({ key }) => [key, ''])) } : settings;
  const results = matchingRows(rows ?? [], filteredSettings, columns, filters, searchText);
  const totalPages = Math.max(1, Math.ceil(results.length / pageSize));
  const page = paging ? settings.page : Math.min(totalPages, settings.page);
  const pageRows = paging ? results : results.slice((page - 1) * pageSize, page * pageSize);
  const activeRows = results.filter(({ id }) => selected.has(id));
  const checked = pageRows.length > 0 && pageRows.every(({ id }) => selected.has(id));
  const selectable = Boolean(columns.some(({ value }) => value));
  const action = bulkActions.find(({ id }) => id === bulk);
  const filterChips = [
    ...(settings.q ? [['q', `Search: ${settings.q}`]] : []),
    ...filters.flatMap(({ key, label, options }) => settings[key] ? [[key, `${label}: ${options.find(({ value }) => value === settings[key])?.label}`]] : []),
  ];
  const recordHref = (row) => {
    const target = new URL(getHref(row), window.location.origin);
    return queryHref(target.pathname, Object.fromEntries([...params, ...target.searchParams]));
  };
  const href = (patch = {}) => queryHref(path, { ...Object.fromEntries(params), ...patch });
  const update = (patch) => navigate(href({ page: '', ...patch }));

  useEffect(() => {
    setSelected(new Set());
    setFeedback('');
  }, [params.toString()]);

  function changeSelection(records, select) {
    setSelected((current) => {
      const next = new Set(current);
      for (const { id } of records) {
        if (select) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function setColumn(key) {
    const next = hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key];
    setHidden(next);
    saveViewPreference(preference + '.columns', next);
  }

  function saveCurrent(event) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (!name) return;
    const next = [...saved.filter((view) => view.name !== name), { name, params: [...params].filter(([key]) => key !== 'page'), hidden }].slice(-12);
    setSaved(next);
    saveViewPreference(preference, next);
    setDialog('');
    setFeedback(`View “${name}” saved.`);
  }

  function loadView(index) {
    const view = saved[index];
    if (!view) return;
    setHidden(view.hidden);
    saveViewPreference(preference + '.columns', view.hidden);
    navigate(queryHref(path, Object.fromEntries(view.params)));
  }

  async function applyBulk() {
    if (!action || !activeRows.length) return;
    setDialog('');
    setRunning(true);
    try {
      const result = await action.run(activeRows);
      setFeedback(result ?? '');
      setSelected(new Set());
    } catch (failure) {
      setFeedback(failure.message);
    } finally {
      setRunning(false);
    }
  }

  function selection(row) {
    return <input type="checkbox" className="size-4 accent-cylinder" checked={selected.has(row.id)} disabled={pending}
      aria-label={`Select ${getName(row)}`} onChange={(event) => changeSelection([row], event.target.checked)} />;
  }

  function wrapCard(row) {
    return <article className="admin-card grid min-w-0 content-start gap-3 border border-border bg-panel p-4">
      <div className="flex items-start gap-2">
        {selectable && selection(row)}
        <Link className="min-w-0 flex-1 break-words text-sm font-bold hover:underline" href={recordHref(row)}>{getName(row)}</Link>
        {renderActions?.(row, recordHref(row), pending)}
      </div>
      {renderCard?.(row)}
    </article>;
  }

  const table = [
    ...(selectable ? [{ key: 'select', label: 'Select records', heading: <input type="checkbox" aria-label="Select all on this page" className="size-4 accent-cylinder" checked={checked}
      ref={(node) => { if (node) node.indeterminate = !checked && pageRows.some(({ id }) => selected.has(id)); }}
      disabled={pending} onChange={(event) => changeSelection(pageRows, event.target.checked)} />, render: selection }] : []),
    ...columns.filter(({ key, required }) => required || !hidden.includes(key)).map((column) => {
      const sorted = settings.sort === column.key;
      const Icon = sorted ? settings.direction === 'asc' ? ArrowUp : ArrowDown : ArrowUpDown;
      return {
        ...column,
        heading: column.value ? <button type="button" className="inline-flex items-center gap-1 rounded hover:underline"
          onClick={() => update({ sort: column.key, direction: sorted && settings.direction === 'asc' ? 'desc' : 'asc', ...(paging && { page }) })}>
          {column.label}<Icon size={13} aria-hidden="true" /></button> : undefined,
        sortOrder: sorted ? settings.direction === 'asc' ? 'ascending' : 'descending' : undefined,
        render: (row) => column.render?.(row, recordHref(row)) ?? column.value?.(row),
      };
    }),
    ...(renderActions ? [{ key: 'action', label: 'Actions', render: (row) => renderActions(row, recordHref(row), pending) }] : []),
  ];

  return <>
    {toolbar ? <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <form key={settings.q} role="search" className="relative w-full sm:max-w-sm" onSubmit={(event) => {
        event.preventDefault();
        update({ q: String(new FormData(event.currentTarget).get('q')).trim(), ...(paging?.localSearch && { page }) });
      }}>
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input name="q" type="search" aria-label={`Search ${label.toLowerCase()}`} placeholder={`Search ${label.toLowerCase()}`} defaultValue={settings.q} maxLength={254}
          className="h-10 w-full rounded-lg border border-border bg-panel pr-3 pl-9 text-sm placeholder:text-muted hover:border-border-strong focus:border-border-strong" />
      </form>
      <div className="flex flex-wrap items-center gap-2">
        {toolbar}
        <ActionMenu label="View options">
          {layouts.map((layout) => <MenuItem key={layout} icon={layoutIcons[layout][0]}
            onSelect={() => update({ layout, ...(paging && { page: page === 1 ? '' : page }) })}>
            {layoutIcons[layout][1]} view{settings.layout === layout ? ' (current)' : ''}
          </MenuItem>)}
          {saved.length > 0 && <MenuSeparator />}
          {saved.map((view, index) => <MenuItem key={view.name} onSelect={() => loadView(index)}>Open saved view “{view.name}”</MenuItem>)}
          <MenuSeparator />
          {pageExport && <MenuItem icon={Download} disabled={pending || Boolean(error) || !pageRows.length} onSelect={() => exportRows(label, pageRows, columns)}>Export page CSV</MenuItem>}
          <MenuItem icon={SlidersHorizontal} onSelect={() => setDialog('configure')}>Configure view</MenuItem>
        </ActionMenu>
      </div>
    </div> : <><div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <LayoutSwitcher value={settings.layout} options={layouts} onChange={(layout) => update({ layout, ...(paging && { page: page === 1 ? '' : page }) })} />
      <div className="flex flex-wrap items-center gap-2">
        {saved.length > 0 && <select aria-label="Saved views" className={controlClass + ' min-h-9 text-sm'} value="" onChange={(event) => loadView(event.target.value)}>
          <option value="" disabled>Saved views</option>{saved.map((view, index) => <option key={view.name} value={index}>{view.name}</option>)}
        </select>}
        {pageExport && pageRows.length > 0 && <Button type="button" size="sm" disabled={pending || Boolean(error)} onClick={() => exportRows(label, pageRows, columns)}>
          <Download size={15} aria-hidden="true" />Export page CSV
        </Button>}
        <Button type="button" size="sm" onClick={() => setDialog('configure')}><SlidersHorizontal size={15} aria-hidden="true" />Configure view</Button>
      </div>
    </div>
    <FilterBar key={JSON.stringify([settings.q, ...filters.map(({ key }) => settings[key])])} onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      update({ q: String(values.get('q')).trim(), ...Object.fromEntries(filters.map(({ key }) => [key, String(values.get(key))])), ...(paging?.localSearch && { page }) });
    }}>
      <Field name="q" type="search" label={`Search ${label.toLowerCase()}${paging?.localSearch ? ' on this page' : ''}`} defaultValue={settings.q} maxLength={254} />
      {filters.map(({ key, label, options, all }) => <label key={key} className="grid gap-1.5 text-sm font-semibold">
        {label}<select name={key} className={controlClass + ' text-sm'} defaultValue={settings[key]}>
          <option value="">{all ?? 'All ' + label.toLowerCase()}</option>
          {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>)}
      <Button type="submit">{filterAction}</Button>
      {(settings.q || filters.some(({ key }) => settings[key])) && <Button type="button" variant="ghost" onClick={() => update({ q: '', ...Object.fromEntries(filters.map(({ key }) => [key, ''])) })}>Clear</Button>}
    </FilterBar></>}
    {filterChips.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5" aria-label="Active filters">
      {filterChips.map(([key, label]) => <Button key={key} type="button" variant="ghost" size="sm"
        className="max-w-full rounded-full border border-border bg-panel" aria-label={`Remove ${label}`} onClick={() => update({ [key]: '' })}>
        <span className="truncate">{label}</span><X size={13} className="shrink-0" aria-hidden="true" />
      </Button>)}
    </div>}
    {feedback && <p role="status" className="mb-3 text-sm text-muted">{feedback}</p>}
    {activeRows.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-cylinder-wash p-2 text-sm">
      <strong className="mr-2" role="status">{activeRows.length} selected</strong>
      {bulkActions.map(({ id, label, accepts }) => <Button key={id} type="button" size="sm" disabled={pending || (accepts && !activeRows.some(accepts))} onClick={() => { setBulk(id); setDialog('bulk'); }}>{label}</Button>)}
      <Button type="button" size="sm" disabled={pending} onClick={() => exportRows(label, activeRows, columns)}><Download size={15} aria-hidden="true" />Export selected CSV</Button>
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setSelected(new Set())}>Clear selection</Button>
    </div>}
    {!rows && !error && <div className="grid gap-2"><Skeleton label={`Loading ${label.toLowerCase()}…`} /><Skeleton label="Loading records…" /></div>}
    {rows && !results.length && <EmptyState title={settings.q || filters.some(({ key }) => settings[key]) ? 'No matching records' : `No ${label.toLowerCase()} yet`}>{emptyAction}</EmptyState>}
    {rows && settings.layout === 'table' && results.length > 0 && <DataTable label={label} columns={table} rows={pageRows} />}
    {rows && settings.layout === 'cards' && results.length > 0 && <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{pageRows.map((row) => <li key={row.id}>{wrapCard(row)}</li>)}</ul>}
    {rows && settings.layout === 'calendar' && results.length > 0 && <CollectionCalendar rows={paging ? pageRows : results}
      dateOf={calendarDate} getName={getName} recordHref={recordHref} month={params.get('calendarMonth')} paged={Boolean(paging)}
      onMonth={(calendarMonth) => update({ calendarMonth, ...(paging && { page: page === 1 ? '' : page }) })} />}
    {rows && (paging || results.length > 0) && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
      <p>{paging ? `Page ${page}${settings.sort ? ' · Sorted within this page' : ''}` : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, results.length)} of ${results.length}`}</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={page === 1} onClick={() => update({ page: page - 1 === 1 ? '' : page - 1 })}><ChevronLeft size={15} aria-hidden="true" />Previous</Button>
        <Button type="button" size="sm" disabled={paging ? !paging.hasMore : page >= totalPages} onClick={() => update({ page: page + 1 })}>Next<ChevronRight size={15} aria-hidden="true" /></Button>
      </div>
    </div>}
    {dialog === 'configure' && <Modal title="Configure view" onClose={() => setDialog('')}>
      <div className="grid gap-5 p-4">
        <fieldset className="grid gap-2"><legend className="mb-2 text-sm font-bold">Table columns</legend>
          {columns.map(({ key, label, required }) => <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={required} checked={required || !hidden.includes(key)} onChange={() => setColumn(key)} />{label}</label>)}
        </fieldset>
        <form className="grid gap-2 border-t border-border pt-4" onSubmit={saveCurrent}>
          <Field name="name" label="Save this view as" maxLength={50} required /><Button type="submit">Save view</Button>
        </form>
        {saved.map((view) => <div key={view.name} className="flex items-center justify-between gap-2 text-sm"><span>{view.name}</span>
          <Button type="button" size="sm" variant="ghost" aria-label={`Remove view ${view.name}`} onClick={() => {
            const next = saved.filter(({ name }) => name !== view.name);
            setSaved(next); saveViewPreference(preference, next);
          }}>Remove</Button>
        </div>)}
      </div>
    </Modal>}
    {dialog === 'bulk' && action && <ConfirmDialog title={action.label + ' selected records?'} confirmLabel={action.label} danger={action.danger} onClose={() => setDialog('')} onConfirm={applyBulk}>
      {activeRows.filter(action.accepts ?? (() => true)).length} eligible records will be {action.danger ? 'deleted' : 'updated'}.
    </ConfirmDialog>}
  </>;
}
