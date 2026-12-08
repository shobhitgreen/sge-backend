import { useEffect, useId, useState } from 'react';
import { KeyRound, UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { areas } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';

export function StaffPage() {
  const [members, setMembers] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api('/admin/staff').then(({ staff }) => setMembers(staff), (error) => setLoadError(error.message));
  }, []);

  const replace = (updated) => setMembers((current) => current.map((member) => (member.id === updated.id ? updated : member)));

  return (
    <>
      <PageHeader title="Staff" description="Create Staff member accounts and choose what each person can see and change.">
        {!adding && <Button variant="forest" onClick={() => setAdding(true)}><UserPlus className="size-4" aria-hidden="true" />Add Staff member</Button>}
      </PageHeader>
      {adding && (
        <NewStaffForm
          onCancel={() => setAdding(false)}
          onCreated={(staff) => {
            setMembers((current) => [...current, staff]);
            setAdding(false);
          }}
        />
      )}
      <FormAlert>{loadError}</FormAlert>
      {members === null && !loadError && <p className="text-muted" role="status">Loading…</p>}
      <ul className="grid gap-4">
        {members?.map((member) => <StaffCard key={member.id} member={member} onChange={replace} />)}
      </ul>
    </>
  );
}

function NewStaffForm({ onCreated, onCancel }) {
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setErrors({});
    try {
      const { staff } = await api('/admin/staff', {
        method: 'POST',
        body: { name: form.get('name'), email: form.get('email'), password: form.get('password') },
      });
      onCreated(staff);
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  return (
    <section className="mb-6 max-w-xl rounded-[1.35rem] border border-border bg-card p-6">
      <h2 className="text-lg font-semibold">New Staff member</h2>
      <p className="mt-1 text-sm text-muted">They start with no Permissions. Share the initial password with them privately; they can change it in Settings.</p>
      <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
        <Field label="Name" name="name" autoComplete="off" required error={errors.name} />
        <Field label="Email" name="email" type="email" autoComplete="off" required error={errors.email} />
        <Field label="Initial password" name="password" type="password" autoComplete="new-password" minLength={12} required error={errors.password} />
        <FormAlert>{errors.form}</FormAlert>
        <div className="flex gap-3">
          <Button type="submit" variant="forest" disabled={pending}>{pending ? 'Creating…' : 'Create'}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}

function StaffCard({ member, onChange }) {
  return (
    <li className="rounded-[1.35rem] border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{member.name}</p>
          <p className="truncate text-sm text-muted">{member.email}</p>
        </div>
        {member.isSuperAdmin && <Badge>Super Admin</Badge>}
        {member.deactivated && <Badge tone="warning">Deactivated</Badge>}
      </div>
      {member.isSuperAdmin
        ? <p className="mt-3 text-sm text-muted">Has every Permission. Change this account's password in Settings.</p>
        : <MemberControls member={member} onChange={onChange} />}
    </li>
  );
}

function Badge({ tone, children }) {
  const colours = tone === 'warning' ? 'bg-amber/20 text-ink' : 'bg-sage text-forest';
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${colours}`}>{children}</span>;
}

function MemberControls({ member, onChange }) {
  const [message, setMessage] = useState({});
  const [pending, setPending] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function change(method, action, body, success) {
    setPending(true);
    setMessage({});
    try {
      const { staff } = await api(`/admin/staff/${member.id}/${action}`, { method, body });
      onChange(staff);
      setMessage({ success });
      return true;
    } catch (error) {
      setMessage({ errors: formErrors(error) });
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-4 grid gap-4">
      <PermissionsEditor
        member={member}
        pending={pending}
        onSave={(permissions) => change('PUT', 'permissions', { permissions }, 'Permissions saved.')}
      />
      <div className="flex flex-wrap gap-3">
        {member.deactivated
          ? <Button variant="outline" size="sm" disabled={pending} onClick={() => change('POST', 'reactivate', undefined, `${member.name} can log in again.`)}>Reactivate</Button>
          : <Button variant="outline" size="sm" disabled={pending} onClick={() => change('POST', 'deactivate', undefined, `${member.name} has been signed out and can no longer log in.`)}>Deactivate</Button>}
        {!resetting && <Button variant="ghost" size="sm" onClick={() => setResetting(true)}><KeyRound className="size-4" aria-hidden="true" />Reset password</Button>}
      </div>
      {resetting && (
        <ResetPasswordForm
          pending={pending}
          error={message.errors?.password}
          onCancel={() => setResetting(false)}
          onReset={async (password) => {
            if (await change('POST', 'password', { password }, `New password set. ${member.name} has been signed out everywhere.`)) setResetting(false);
          }}
        />
      )}
      <FormAlert>{message.errors?.form ?? message.errors?.permissions}</FormAlert>
      <FormSuccess>{message.success}</FormSuccess>
    </div>
  );
}

function PermissionsEditor({ member, pending, onSave }) {
  const [permissions, setPermissions] = useState(member.permissions);
  const changed = JSON.stringify(permissions) !== JSON.stringify(member.permissions);

  function choose(area, level) {
    setPermissions((current) => {
      const { [area]: _removed, ...rest } = current;
      return level ? { ...rest, [area]: level } : rest;
    });
  }

  return (
    <fieldset className="rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold">Permissions</legend>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {areas.map((area) => (
          <PermissionSelect key={area.id} label={area.label} value={permissions[area.id] ?? ''} onChange={(level) => choose(area.id, level)} />
        ))}
      </div>
      <Button className="mt-4" variant="forest" size="sm" disabled={pending || !changed} onClick={() => onSave(permissions)}>Save Permissions</Button>
    </fieldset>
  );
}

function PermissionSelect({ label, value, onChange }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-9 rounded-lg border border-border bg-card px-2.5 text-sm outline-none focus:border-forest focus:ring-2 focus:ring-amber/40"
      >
        <option value="">No Permission</option>
        <option value="view">View</option>
        <option value="edit">Edit</option>
      </select>
    </div>
  );
}

function ResetPasswordForm({ pending, error, onReset, onCancel }) {
  return (
    <form
      className="grid max-w-md gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onReset(new FormData(event.currentTarget).get('password'));
      }}
    >
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={12} required error={error} />
      <div className="flex gap-3">
        <Button type="submit" variant="forest" size="sm" disabled={pending}>Set new password</Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
