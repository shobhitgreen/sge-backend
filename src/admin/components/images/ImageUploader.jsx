import { useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { formErrors } from '@/lib/form-errors';

const maxMegabytes = 10;
const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];

/** Uploads one image with its alt text; the server converts it to WebP sizes and calls back with the stored image. */
export function ImageUploader({ onUploaded }) {
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = /** @type {File} */ (form.get('file'));
    if (file?.size && !acceptedTypes.includes(file.type)) return setErrors({ file: 'Upload a JPEG, PNG or WebP image.' });
    if (file?.size > maxMegabytes * 1024 * 1024) return setErrors({ file: `Choose an image of ${maxMegabytes} MB or less.` });
    setPending(true);
    setErrors({});
    try {
      const { image } = await api('/admin/images', { method: 'POST', body: form });
      formElement.reset();
      onUploaded(image);
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4 rounded-[1.35rem] border border-border bg-card p-5" onSubmit={submit} noValidate>
      <h2 className="font-semibold">Upload an image</h2>
      <Field
        label={`Image (JPEG, PNG or WebP, up to ${maxMegabytes} MB)`}
        name="file"
        type="file"
        accept={acceptedTypes.join(',')}
        required
        error={errors.file}
        className="py-2 file:mr-3 file:rounded-full file:border-0 file:bg-sage file:px-3 file:py-1 file:text-sm file:font-semibold"
      />
      <Field label="Alt text" name="alt" maxLength={300} required error={errors.alt} placeholder="What the image shows, for people who can't see it" />
      <FormAlert>{errors.form}</FormAlert>
      <Button type="submit" variant="forest" disabled={pending}>
        <Upload className="size-4" aria-hidden="true" />{pending ? 'Uploading…' : 'Upload'}
      </Button>
    </form>
  );
}
