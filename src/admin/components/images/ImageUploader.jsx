import { useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { formErrors } from '@/lib/form-errors';
import { maxAltLength, maxUploadMegabytes as maxMegabytes } from '../../../server/images/limits.js';

const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
const uploadImage = async (form) => (await api('/admin/images', { method: 'POST', body: form })).image;

/** Uploads one image with its alt text; the server converts it to WebP sizes and calls back with the stored image. */
export function ImageUploader({ onUploaded, upload = uploadImage }) {
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = /** @type {File} */ (form.get('file'));
    if (file?.size > maxMegabytes * 1024 * 1024) return setErrors({ file: `Choose an image of ${maxMegabytes} MB or less.` });
    setPending(true);
    setErrors({});
    try {
      const image = await upload(form);
      formElement.reset();
      onUploaded(image);
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid min-w-0 gap-4 rounded-md border border-border bg-panel p-5" onSubmit={submit} noValidate>
      <h2 className="font-semibold">Upload an image</h2>
      <Field
        label={`Image (JPEG, PNG or WebP, up to ${maxMegabytes} MB)`}
        name="file"
        type="file"
        accept={acceptedTypes.join(',')}
        required
        error={errors.file}
        className="max-w-full py-2 file:mr-3 file:rounded file:border-0 file:bg-cylinder-wash file:px-3 file:py-1 file:text-sm file:font-semibold"
      />
      <Field label="Alt text" name="alt" maxLength={maxAltLength} required error={errors.alt} placeholder="What the image shows, for people who can't see it" />
      <FormAlert>{errors.form}</FormAlert>
      <Button type="submit" variant="primary" disabled={pending}>
        <Upload className="size-4" aria-hidden="true" />{pending ? 'Uploading…' : 'Upload'}
      </Button>
    </form>
  );
}
