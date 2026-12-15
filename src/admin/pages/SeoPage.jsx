import { useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { CollectionView } from '@/components/CollectionView.jsx';
import { pageLabels as labels } from '@/lib/admin-records.js';
import { Link, queryHref } from '@/lib/route.jsx';
import { RouteState } from '@/pages/RouteState.jsx';
import { SeoFields, seoFromForm } from '@/components/SeoFields.jsx';
import { StatusBadge, statuses } from '@/components/publishing.jsx';
import { useContentEdits } from '@/components/ui/editor.jsx';
import { EditorWorkspace } from '@/components/ui/editor-workspace.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert, FormSuccess, FormWarning } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { setAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';

const root = '/admin/seo';
const pageName = ({ key }) => labels[key] ?? key;
const pageColumns = [
  { key: 'name', label: 'Page', required: true, value: pageName, render: (row, href) => <Link href={href} className="font-semibold underline">{pageName(row)}</Link> },
  { key: 'path', label: 'Path', value: (row) => row.path, render: (row) => <code>{row.path || '—'}</code> },
  { key: 'title', label: 'Meta title', value: (row) => row.draft.title },
  { key: 'status', label: 'Status', value: (row) => statuses[row.status].label, render: (row) => <StatusBadge status={row.status} /> },
];
const stateOptions = Object.entries(statuses).map(([value, { label }]) => ({ value, label }));
const filters = [
  { key: 'status', label: 'Status', all: 'All statuses', options: stateOptions, match: (row, value) => row.status === value },
  { key: 'quality', label: 'Metadata', all: 'All pages', options: [{ value: 'missing', label: 'Missing title or description' }],
    match: (row) => row.key !== 'defaults' && (!row.draft.title?.trim() || !row.draft.description?.trim()) },
];

export function SeoPage({ staff, detail, mode, searchParams }) {
  const query = useAdminQuery(root, 'Pages and SEO');
  const pages = query.data?.pages;
  const error = query.error?.message;
  const setPages = (update) => setAdminData(root, (current) => ({ pages: update(current?.pages ?? []) }));
  const directory = mode === 'pages';
  const label = directory ? 'Pages' : 'SEO';
  const path = directory ? '/admin/pages' : root;
  const selected = directory ? detail : searchParams.get('record');
  const page = pages?.find(({ key }) => key === selected);
  const next = (row) => directory ? path + '/' + row.key : queryHref(path, { record: row.key });
  const back = queryHref(path, { ...Object.fromEntries(searchParams), record: '' });
  const rows = pages?.filter(({ key }) => !directory || key !== 'defaults').map((item) => ({ ...item, id: item.key }));
  if (selected && pages && (!page || (directory && page.key === 'defaults'))) return <RouteState />;

  return <>
    <PageHeader title={page ? pageName(page) : label} description={!selected ? 'Review and edit search metadata for the public website.' : undefined}>
      {selected && <Link href={back} className="text-sm font-semibold underline">Back to {label}</Link>}
    </PageHeader>
    <FormAlert>{error}</FormAlert>
    {!selected && <CollectionView label={label} staff={staff} path={path} params={searchParams} rows={rows} columns={pageColumns} error={error}
      getName={pageName} getHref={next} searchText={(row) => [pageName(row), row.path, row.draft.title].join(' ')} filters={filters}
      renderCard={(row) => <><code className="text-sm text-muted">{row.path}</code><StatusBadge status={row.status} /></>} />}
    {page && <SeoEditor key={page.key} page={page} editable={canEdit(staff, 'seo')} imagesEditable={canEditImages(staff)}
      onChanged={(updated) => setPages((current) => current.map((item) => item.key === updated.key ? updated : item))} />}
  </>;
}

function SeoEditor({ page, editable, imagesEditable, onChanged }) {
  const [image, setImage] = useState(page.draft.image);
  const editing = useContentEdits();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [warning, setWarning] = useState('');
  const path = `${root}/${page.key}`;

  async function change(publish, body) {
    setPending(true);
    setErrors({});
    setMessage('');
    setWarning('');
    try {
      const result = await api(publish ? `${path}/publish` : path, publish ? { method: 'POST' } : { method: 'PUT', body });
      onChanged(result.page);
      editing.markSaved();
      setMessage(publish ? 'SEO published.' : 'SEO Draft saved.');
      if (result.website === 'failed') setWarning('The website could not be asked to refresh.');
      if (result.website === 'not-connected') setWarning('No website is connected to this backend.');
    } catch (failure) { setErrors(formErrors(failure)); }
    finally { setPending(false); }
  }

  const heading = <div className="flex flex-wrap items-center gap-2">
    <h2 className="font-semibold">{labels[page.key]}</h2>
    {page.path && <code className="text-xs text-muted">{page.path}</code>}
    <StatusBadge status={page.status} />
  </div>;
  if (!editable) return <section className="grid max-w-2xl gap-4 rounded-md border border-border bg-panel p-4">
    {heading}
    <dl className="grid gap-2 text-sm">
      <dt className="font-semibold">Draft page title</dt><dd>{page.draft.title || 'Uses the site-wide default'}</dd>
      <dt className="font-semibold">Draft meta description</dt><dd>{page.draft.description || 'Uses the site-wide default'}</dd>
      <dt className="font-semibold">Draft social-share image</dt>
      <dd>{image ? <img src={image.sizes.small.url} alt={image.alt} className="h-20 w-28 rounded object-cover" /> : 'Uses the site-wide default'}</dd>
    </dl>
  </section>;

  return <EditorWorkspace pending={pending} error={errors.form} status={editing.dirty ? 'Unsaved changes' : undefined}
    side={<>
      <StatusBadge status={page.status} />
      <p className="text-sm text-muted">{page.key === 'defaults' ? 'These defaults apply where a page has no override.' : 'Save a draft, then publish to apply the metadata to this page.'}</p>
    </>}
    onSubmit={(event) => {
      event.preventDefault();
      change(false, seoFromForm(new FormData(event.currentTarget), image));
    }}
    actions={<>
      <Button type="submit" disabled={pending}>Save draft</Button>
      <Button type="button" variant="primary" disabled={pending || editing.dirty || !page.hasDraft || page.status === 'published'} onClick={() => change(true)}>Publish</Button>
    </>}>
    <fieldset disabled={pending} onChange={editing.markDirty} className="grid min-w-0 gap-4 rounded-md border border-border bg-panel p-4 sm:p-5">
      {heading}
      <FormSuccess>{message}</FormSuccess>
      <FormWarning>{warning}</FormWarning>
      <SeoFields initial={page.draft} image={image} setImage={(next) => { setImage(next); editing.markDirty(); }}
        imagesEditable={imagesEditable} errors={errors} publicPath={page.path} required={page.key === 'defaults'} />
    </fieldset>
  </EditorWorkspace>;
}
