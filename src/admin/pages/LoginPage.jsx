import { useState } from 'react';
import { Leaf } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { api } from '@/lib/api';

export function LoginPage({ onSignedIn }) {
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setErrors({});
    try {
      const { staff } = await api('/admin/auth/login', {
        method: 'POST',
        body: { email: form.get('email'), password: form.get('password') },
      });
      onSignedIn(staff);
    } catch (error) {
      setErrors({ ...error.fields, form: Object.keys(error.fields ?? {}).length ? undefined : error.message });
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-sage px-5 py-10">
      <div className="w-full max-w-sm rounded-[1.35rem] border border-border bg-card p-7 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full bg-forest text-amber"><Leaf className="size-5" aria-hidden="true" /></span>
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Shobhit Green Energy</p>
            <h1 className="text-xl font-semibold">Admin panel</h1>
          </div>
        </div>
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <Field label="Email" name="email" type="email" autoComplete="username" required error={errors.email} />
          <Field label="Password" name="password" type="password" autoComplete="current-password" required error={errors.password} />
          {errors.form && <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800" role="alert">{errors.form}</p>}
          <Button type="submit" variant="forest" disabled={pending}>{pending ? 'Logging in…' : 'Log in'}</Button>
        </form>
      </div>
    </main>
  );
}
