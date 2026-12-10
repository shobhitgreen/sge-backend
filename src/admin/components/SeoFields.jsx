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

export function SeoFields({ initial, image, setImage, imagesEditable, errors, required = false }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-semibold">Search and social sharing</legend>
      {!required && <p className="text-sm text-muted">Empty fields use the published site-wide defaults.</p>}
      <Field name="seoTitle" label="Page title" defaultValue={initial?.title} error={errors.seoTitle} maxLength={seoTitleLimit} required={required} />
      <Field name="seoDescription" label="Meta description" defaultValue={initial?.description} error={errors.seoDescription} maxLength={seoDescriptionLimit} multiline required={required} />
      <ImagePicker label="Social-share image" value={image} onChange={setImage} editable={imagesEditable} />
      <FormAlert>{errors.seoImage}</FormAlert>
    </fieldset>
  );
}
