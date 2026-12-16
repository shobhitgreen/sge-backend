import { useId, useState } from 'react';
import { KeyRound, UserPlus } from 'lucide-react';
import { CollectionView } from '@/components/CollectionView.jsx';
import { Link, navigate, queryHref } from '@/lib/route.jsx';
import { RouteState } from '@/pages/RouteState.jsx';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { EditorForm } from '@/components/ui/editor.jsx';
import { controlClass, Field } from '@/components/ui/field.jsx';
import { StateLabel } from '@/components/ui/state.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { setAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { areas } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';

const path = '/admin/staff';
const staffName = (member) => member.name;
const status = (member) => member.deactivated ? 'Deactivated' : 'Active';
const columns = [
  { key: 'name', label: 'Name', value: staffName, required: true, render: (member, href) => <Link href={href} className="font-semibold underline">{member.name}</Link> },
  { key: 'email', label: 'Email', value: (member) => member.email },
  { key: 'role', label: 'Role', value: (member) => member.isSuperAdmin ? 'Super Admin' : 'Staff member' },
  { key: 'status', label: 'Status', value: status, render: (member) => <Badge tone={member.deactivated ? 'warning' : undefined}>{status(member)}</Badge> },
];
const options = ['Active', 'Deactivated'].map((label) => ({ value: label, label }));
const filters = [{ key: 'status', label: 'Status', all: 'All statuses', options, match: (member, value) => status(member) === value }];

export function StaffPage({ staff, searchParams }) {
  const query = useAdminQuery(path);
  const members = query.data?.staff;
  const loadError = query.error?.message;
  const setMembers = (update) => setAdminData(path, (current) => ({ staff: update(current?.staff ?? []) }));
  const record = searchParams.get('record');
  const adding = record === 'new';
  const member = members?.find(({ id }) => id === record);
  const href = (record = '') => queryHref(path, { ...Object.fromEntries(searchParams), record });
  const close = () => navigate(href());

  const replace = (updated) => setMembers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  if (members && record && !adding && !member) return <RouteState />;

  return <>
    <PageHeader title={member?.name ?? (record === 'new' ? 'New staff account' : record ? 'Staff account' : 'Staff')} description={!record ? 'Manage staff accounts and permissions.' : undefined}>
      {record ? <Link href={href()} className="text-sm font-semibold underline">Back to Staff</Link>
        : <Button type="button" variant="primary" onClick={() => navigate(href('new'))}><UserPlus size={16} aria-hidden="true" />Add Staff member</Button>}
    </PageHeader>
    <FormAlert>{loadError}</FormAlert>
    {adding && members && <NewStaffForm onCancel={close} onCreated={(created) => {
      setMembers((current) => current.some(({ id }) => id === created.id) ? current : [...current, created]);
      close();
    }} />}
    {member && <ul className="grid gap-3"><StaffCard key={member.id} member={member} onChange={replace} /></ul>}
    {!record && <CollectionView label="Staff" staff={staff} path={path} params={searchParams} columns={columns} rows={members} error={loadError}
      getName={staffName} getHref={({ id }) => queryHref(path, { record: id })} filters={filters}
      searchText={(member) => [member.name, member.email].join(' ')}
      renderCard={(member) => <><p className="break-all text-sm text-muted">{member.email}</p><Badge tone={member.deactivated ? 'warning' : undefined}>{status(member)}</Badge></>} />}
  </>;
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
    <EditorForm title="New Staff member" saveLabel="Create" onSubmit={submit} onCancel={onCancel} pending={pending} error={errors.form}>
      <p className="text-sm text-muted">They start with no Permissions. Share the initial password with them privately; they can change it in Settings.</p>
      <Field label="Name" name="name" autoComplete="off" required error={errors.name} />
      <Field label="Email" name="email" type="email" autoComplete="off" required error={errors.email} />
      <Field label="Initial password" name="password" type="password" passwordToggle autoComplete="new-password" minLength={12} required error={errors.password} />
    </EditorForm>
  );
}

function StaffCard({ member, onChange }) {
  return (
    <li className="rounded-md border border-border bg-panel p-5">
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
  return <StateLabel tone={tone === 'warning' ? 'waiting' : 'live'}>{children}</StateLabel>;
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
          ? <Button variant="secondary" size="sm" disabled={pending} onClick={() => change('POST', 'reactivate', undefined, `${member.name} can log in again.`)}>Reactivate</Button>
          : <Button variant="secondary" size="sm" disabled={pending} onClick={() => change('POST', 'deactivate', undefined, `${member.name} has been signed out and can no longer log in.`)}>Deactivate</Button>}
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
    <fieldset className="rounded-md border border-border p-4">
      <legend className="px-1 text-sm font-semibold">Permissions</legend>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {areas.map((area) => (
          <PermissionSelect key={area.id} label={area.label} value={permissions[area.id] ?? ''} onChange={(level) => choose(area.id, level)} />
        ))}
      </div>
      <Button className="mt-4" variant="primary" size="sm" disabled={pending || !changed} onClick={() => onSave(permissions)}>Save Permissions</Button>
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
        className={controlClass + ' w-auto min-w-36 text-sm'}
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
      <Field label="New password" name="password" type="password" passwordToggle autoComplete="new-password" minLength={12} required error={error} />
      <div className="flex gap-3">
        <Button type="submit" variant="primary" size="sm" disabled={pending}>Set new password</Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
