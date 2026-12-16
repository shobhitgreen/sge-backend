import { useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { formErrors } from '@/lib/form-errors';

export function SettingsPage() {
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setChanged(false);
    if (form.get('newPassword') !== form.get('confirmPassword')) {
      setErrors({ confirmPassword: 'The new passwords do not match.' });
      return;
    }
    setPending(true);
    setErrors({});
    try {
      await api('/admin/settings/password', {
        method: 'POST',
        body: { currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') },
      });
      formElement.reset();
      setChanged(true);
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PageHeader title="Settings" description="You stay signed in here. Any other devices are signed out when the password changes." />
      <section className="max-w-md rounded-md border border-border bg-panel p-6">
        <h2 className="text-lg font-bold">Change your password</h2>
        <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
          <Field label="Current password" name="currentPassword" type="password" passwordToggle autoComplete="current-password" required error={errors.currentPassword} />
          <Field label="New password" name="newPassword" type="password" passwordToggle autoComplete="new-password" minLength={12} required error={errors.newPassword} />
          <Field label="Repeat new password" name="confirmPassword" type="password" passwordToggle autoComplete="new-password" required error={errors.confirmPassword} />
          <FormAlert>{errors.form}</FormAlert>
          <FormSuccess>{changed && 'Your password has been changed.'}</FormSuccess>
          <Button type="submit" variant="primary" disabled={pending}>{pending ? 'Saving…' : 'Change password'}</Button>
        </form>
      </section>
    </>
  );
}
