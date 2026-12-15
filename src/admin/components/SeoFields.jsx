import { useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { Field } from '@/components/ui/field.jsx';
import { seoDescriptionLimit, seoTitleLimit } from '../../server/seo/fields.js';

export function seoFromForm(form, image) {
  return { title: form.get('seoTitle'), description: form.get('seoDescription'), imageId: image?.id ?? null };
}

export function SeoDetails(props) {
  const { errors } = props;
  return (
    <details className="rounded border border-border p-3" open={errors.seoTitle || errors.seoDescription || errors.seoImage ? true : undefined}>
      <summary className="cursor-pointer text-sm font-semibold">SEO</summary>
      <div className="mt-3"><SeoFields {...props} /></div>
    </details>
  );
}

export function seoChecklist({ title, description, image }) {
  return [
    { label: 'Meta title has 30–60 characters', complete: title?.trim().length >= 30 && title.trim().length <= 60 },
    { label: 'Meta description has 70–160 characters', complete: description?.trim().length >= 70 && description.trim().length <= 160 },
    { label: 'A sharing image is set', complete: Boolean(image) },
  ];
}

export function PageSeoReference({ name, href }) {
  return <section className="grid gap-1 rounded-md border border-border p-3 text-sm" aria-label="Page SEO">
    <h3 className="font-semibold">Page SEO</h3>
    <p className="text-muted">Search metadata comes from the {name} page.</p>
    {href && <a href={href} target="_blank" rel="noreferrer" className="justify-self-start font-semibold underline">Open page SEO settings</a>}
  </section>;
}

export function SeoFields({ initial, value, onValueChange, image, setImage, imagesEditable, errors = {}, required = false, publicPath }) {
  const [fields, setFields] = useState({ title: initial?.title ?? '', description: initial?.description ?? '' });
  const current = value ?? fields;
  const change = (field, next) => (onValueChange ?? setFields)({ ...current, [field]: next });
  const checks = seoChecklist({ ...current, image });
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-semibold">Search and social sharing</legend>
      {!required && <p className="text-sm text-muted">Empty fields use the published site-wide defaults.</p>}
      <Field name="seoTitle" label="Meta title" value={current.title} onChange={(event) => change('title', event.target.value)}
        hint={`${current.title.length} / ${seoTitleLimit} characters · Aim for 30–60`} error={errors.seoTitle} maxLength={seoTitleLimit} required={required} />
      <Field name="seoDescription" label="Meta description" value={current.description} onChange={(event) => change('description', event.target.value)}
        hint={`${current.description.length} / ${seoDescriptionLimit} characters · Aim for 70–160`} error={errors.seoDescription} maxLength={seoDescriptionLimit} multiline required={required} />
      <ImagePicker label="Open Graph image" value={image} onChange={setImage} editable={imagesEditable} />
      <FormAlert>{errors.seoImage}</FormAlert>
      <section aria-label="Google search preview" className="grid min-w-0 gap-1 rounded-md border border-border bg-background p-3">
        <h3 className="text-xs font-semibold text-muted">Google search preview</h3>
        {publicPath && <p className="break-all font-mono text-xs text-muted">{publicPath}</p>}
        <p className="break-words text-lg font-semibold">{current.title.trim() || 'Site-wide title'}</p>
        <p className="break-words text-sm text-muted">{current.description.trim() || 'Site-wide description'}</p>
      </section>
      <ul aria-label="SEO checklist" className="grid gap-1 text-sm">
        {checks.map(({ label, complete }) => <li key={label} className="flex items-start gap-2">
          {complete ? <Check size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
          <span><span className="sr-only">{complete ? 'Complete: ' : 'Incomplete: '}</span>{label}</span>
        </li>)}
      </ul>
      {publicPath && <p className="text-xs text-muted">Canonical URL, indexing and schema settings are unavailable in this editor.</p>}
    </fieldset>
  );
}
