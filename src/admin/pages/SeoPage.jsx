import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { SeoFields, seoFromForm } from '@/components/SeoFields.jsx';
import { StatusBadge } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert, FormSuccess, FormWarning } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';

const root = '/admin/seo';
const labels = {
  defaults: 'Site-wide defaults', home: 'Home', about: 'About', products: 'Products', projects: 'Projects',
  gallery: 'Gallery', learn: 'Learn', contact: 'Contact', faq: 'FAQ',
};

export function SeoPage({ staff }) {
  const [pages, setPages] = useState(null);
  const [selected, setSelected] = useState('defaults');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api(root).then((body) => { if (active) setPages(body.pages); }, (failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);
  const page = pages?.find(({ key }) => key === selected);
  return (
    <>
      <PageHeader title="SEO" />
      <FormAlert>{error}</FormAlert>
      {!pages && !error && <p role="status">Loading SEO pages…</p>}
      {page && <div className="grid gap-5">
        <label className="grid max-w-sm gap-2 text-sm font-semibold">
          Page
          <select className="rounded border border-border bg-background p-2" value={selected} onChange={(event) => setSelected(event.target.value)}>
            {pages.map(({ key }) => <option key={key} value={key}>{labels[key]}</option>)}
          </select>
        </label>
        <SeoEditor key={page.key} page={page} editable={canEdit(staff, 'seo')} imagesEditable={canEditImages(staff)}
          onChanged={(updated) => setPages((current) => current.map((item) => item.key === updated.key ? updated : item))} />
      </div>}
    </>
  );
}

function SeoEditor({ page, editable, imagesEditable, onChanged }) {
  const [image, setImage] = useState(page.draft.image);
  const [dirty, setDirty] = useState(false);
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
      setDirty(false);
      setMessage(publish ? 'SEO published.' : 'SEO Draft saved.');
      if (result.website === 'failed') setWarning('The website could not be asked to refresh.');
      if (result.website === 'not-connected') setWarning('No website is connected to this backend.');
    } catch (failure) { setErrors(formErrors(failure)); }
    finally { setPending(false); }
  }

  return (
    <section className="grid max-w-2xl gap-4 rounded border border-border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">{labels[page.key]}</h2>
        {page.path && <span className="text-sm text-muted">{page.path}</span>}
        <StatusBadge status={page.status} />
      </div>
      <FormAlert>{errors.form}</FormAlert>
      <FormSuccess>{message}</FormSuccess>
      <FormWarning>{warning}</FormWarning>
      {editable
        ? <form className="grid gap-4" onChange={() => setDirty(true)} onSubmit={(event) => {
          event.preventDefault();
          change(false, seoFromForm(new FormData(event.currentTarget), image));
        }}>
          <fieldset disabled={pending}>
            <SeoFields initial={page.draft} image={image} setImage={(next) => { setImage(next); setDirty(true); }}
              imagesEditable={imagesEditable} errors={errors} required={page.key === 'defaults'} />
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>Save Draft</Button>
            <Button type="button" disabled={pending || dirty || !page.hasDraft || page.status === 'published'} onClick={() => change(true)}>Publish</Button>
          </div>
        </form>
        : <dl className="grid gap-2 text-sm">
          <dt className="font-semibold">Draft page title</dt><dd>{page.draft.title || 'Uses the site-wide default'}</dd>
          <dt className="font-semibold">Draft meta description</dt><dd>{page.draft.description || 'Uses the site-wide default'}</dd>
          <dt className="font-semibold">Draft social-share image</dt>
          <dd>{image ? <img src={image.sizes.small.url} alt={image.alt} className="h-20 w-28 rounded object-cover" /> : 'Uses the site-wide default'}</dd>
        </dl>}
    </section>
  );
}
