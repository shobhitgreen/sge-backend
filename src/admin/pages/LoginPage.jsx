import { useState } from 'react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { formErrors } from '@/lib/form-errors';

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
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col justify-between gap-8 bg-rail px-7 py-8 text-[#d6dcda] sm:px-12 sm:py-12">
        <p className="text-3xl leading-none font-extrabold text-white" style={{ fontStretch: '75%' }}>Shobhit Green Energy</p>
        <PlantDrawing />
        <p className="max-w-[40ch] text-[#9fb0aa]">Manage the website’s Products, Projects, Team and FAQs.</p>
      </div>
      <form className="mx-auto grid w-full max-w-sm content-center gap-4 px-6 py-12" onSubmit={submit} noValidate>
        <h1 className="text-3xl font-bold">Log in</h1>
        <p className="text-sm text-muted">Use the email and password set up for your account.</p>
        <Field label="Email" name="email" type="email" autoComplete="username" required error={errors.email} />
        <Field label="Password" name="password" type="password" passwordToggle autoComplete="current-password" required error={errors.password} />
        <FormAlert>{errors.form}</FormAlert>
        <Button type="submit" variant="primary" disabled={pending}>{pending ? 'Logging in…' : 'Log in'}</Button>
      </form>
    </main>
  );
}

/** A line drawing of the plant’s flow: feedstock, digester, upgrading, cylinders and fertilizer. */
function PlantDrawing() {
  return (
    <svg viewBox="0 0 520 200" role="img" aria-label="The plant: feedstock, a digester, gas upgrading, compressed biogas cylinders and fertilizer" className="w-full max-w-lg">
      <g fill="none" stroke="#9fb0aa" strokeWidth="2">
        <rect x="10" y="120" width="70" height="50" />
        <path d="M120 170v-60a50 50 0 0 1 100 0v60z" />
        <rect x="270" y="80" width="60" height="90" />
        <path d="M220 160h40v30h120" />
      </g>
      <path d="M80 145h40M220 120h50M330 110h50" stroke="#d9a21b" strokeWidth="4" />
      <g fill="#1f5c46" stroke="#6fae92" strokeWidth="2">
        <rect x="385" y="70" width="22" height="80" rx="11" />
        <rect x="413" y="70" width="22" height="80" rx="11" />
        <rect x="441" y="70" width="22" height="80" rx="11" />
      </g>
      <path d="M385 190h120l-12-22h-96z" fill="#5a4a38" />
      <g fill="#9fb0aa" fontSize="12">
        <text x="10" y="112">Feedstock</text>
        <text x="135" y="52">Digester</text>
        <text x="270" y="72">Upgrading</text>
        <text x="390" y="62">Compressed biogas</text>
        <text x="400" y="186" fill="#efe6d8">Fertilizer</text>
      </g>
    </svg>
  );
}
