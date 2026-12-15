export function viewSettings(params, layouts, columns, filters) {
  const layout = params.get('layout');
  const requested = layout === 'grid' ? 'cards' : layout === 'list' ? 'table' : layout;
  const sortKey = params.get('sort');
  const sort = columns.some(({ key, value }) => key === sortKey && value) ? sortKey : '';
  return {
    q: (params.get('q') ?? '').slice(0, 254),
    page: Math.max(1, Number.parseInt(params.get('page'), 10) || 1),
    layout: layouts.includes(requested) ? requested : layouts[0],
    sort,
    direction: params.get('direction') === 'desc' ? 'desc' : 'asc',
    ...Object.fromEntries(filters.map(({ key, options }) => [key, options.find(({ value }) => value === params.get(key))?.value ?? ''])),
  };
}

export function matchingRows(rows, settings, columns, filters, searchText) {
  const query = settings.q.trim().toLocaleLowerCase();
  const matches = rows.filter((row) => (!query || searchText(row).toLocaleLowerCase().includes(query))
    && filters.every(({ key, match }) => !settings[key] || match(row, settings[key])));
  const column = columns.find(({ key }) => key === settings.sort);
  if (!column?.value) return matches;
  return matches.toSorted((a, b) => {
    const first = column.value(a) ?? '';
    const second = column.value(b) ?? '';
    const result = typeof first === 'number' && typeof second === 'number'
      ? first - second : String(first).localeCompare(String(second), undefined, { numeric: true });
    return settings.direction === 'desc' ? -result : result;
  });
}

export function readViewPreference(key, fallback) {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    return Array.isArray(stored) ? stored : fallback;
  } catch { return fallback; }
}

export function saveViewPreference(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Apply preferences in this view if storage is unavailable. */ }
}

function csvCell(value) {
  const raw = String(value ?? '');
  const safe = /^[\u0000-\u0020]*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function exportRows(label, rows, columns) {
  const values = columns.filter(({ value }) => value);
  const lines = [values.map(({ label }) => csvCell(label)), ...rows.map((row) => values.map(({ value }) => csvCell(value(row))))];
  const url = URL.createObjectURL(new Blob(['\ufeff', lines.map((line) => line.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = label.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
