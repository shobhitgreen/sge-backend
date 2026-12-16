import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { EditorForm, useContentEdits } from '@/components/ui/editor.jsx';
import { Field } from '@/components/ui/field.jsx';
import { Thumbnail } from '@/components/ui/item-list.jsx';
import { canEdit, canEditImages, canView } from '@/lib/areas';
import { PageSeoReference } from '@/components/SeoFields.jsx';
import { formErrors } from '@/lib/form-errors';
import { maxNameLength, maxRoleLength } from '../../server/team/limits.js';

import { PublishableView } from '@/components/PublishableView.jsx';
import { Link, navigate, queryHref } from '@/lib/route.jsx';
import { RouteState } from '@/pages/RouteState.jsx';

const path = '/admin/team';
export function TeamPage({ staff, searchParams }) {
  const editable = canEdit(staff, 'team');
  const list = usePublishableList('/admin/team', { listName: 'teamMembers', itemName: 'teamMember' });
  const view = Object.fromEntries(searchParams);
  const id = searchParams.get('record');
  const copyId = id === 'new' ? searchParams.get('copy') : null;
  delete view.record;
  delete view.copy;
  const href = (record, copy = '') => queryHref(path, { ...view, record, copy });
  const close = () => navigate(href());
  const record = list.items?.find((item) => item.id === id);
  const copy = copyId ? list.items?.find((item) => item.id === copyId)?.draft : undefined;
  const adding = id === 'new' && editable;
  if (id && list.items && ((!adding && !record) || (copyId && !copy))) return <RouteState />;
  const initial = copy ? { ...copy, name: (copy.name + ' (copy)').slice(0, maxNameLength) } : record?.draft;

  return <>
    <PageHeader title={record?.draft.name ?? (adding ? 'New Team Member' : 'Team')} description={!id ? 'Manage the Team Members shown on the About page.' : undefined}>
      {id ? <Link href={href()} className="text-sm font-semibold underline">Back to Team</Link>
        : editable && list.items && <Button type="button" variant="primary" onClick={() => navigate(href('new'))}><UserPlus size={16} aria-hidden="true" />Add Team Member</Button>}
    </PageHeader>
    {!id ? <PublishableView list={list} label="Team" staff={staff} editable={editable} canRemove={staff.isSuperAdmin} path={path} params={searchParams}
      getName={({ draft }) => draft.name} getHref={({ id }) => queryHref(path, { record: id })} getImage={({ draft }) => draft.image}
      extraColumns={[{ key: 'role', label: 'Role', value: ({ draft }) => draft.role }]} renderDetails={({ draft }) => <p className="text-sm text-muted">{draft.role}</p>} onDuplicate={({ id }) => navigate(href('new', id))} />
      : <PublishingMessages list={list} />}
    {list.items && (adding || (record && editable)) && <TeamMemberForm key={id + (copyId ?? '')} title={adding ? copy ? 'Duplicate Team Member' : 'New Team Member' : 'Edit Team Member'}
      staff={staff} initial={initial} status={record?.status} onCancel={close} onSave={async (values, markSaved) => {
        if (adding) await list.create(values, 'Team Member saved as a Draft.');
        else await list.save(id, values);
        markSaved();
        close();
      }} />}
    {record && !editable && <div className="flex flex-wrap items-center gap-4 rounded-md border border-border bg-panel p-4">
        <Thumbnail image={record.draft.image} round fallback={initials(record.draft.name)} />
        <p className="text-sm text-muted">{record.draft.role}</p><StatusBadge status={record.status} />
      </div>}
  </>;
}

function TeamMemberForm({ title, staff, initial, status, onSave, onCancel }) {
  const editing = useContentEdits();
  const [image, setImage] = useState(initial?.image ?? null);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setErrors({});
    try {
      await onSave({ name: form.get('name'), role: form.get('role'), imageId: image?.id ?? null }, editing.markSaved);
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  return (
    <EditorForm title={title} status={initial ? status : undefined} onSubmit={submit} onCancel={onCancel} pending={pending} editing={editing} error={errors.imageId ?? errors.form}>
      <Field label="Name" name="name" defaultValue={initial?.name} autoComplete="off" required maxLength={maxNameLength} error={errors.name} />
      <Field label="Role" name="role" defaultValue={initial?.role} autoComplete="off" required maxLength={maxRoleLength} error={errors.role} />
      <ImagePicker label="Photo (optional)" value={image} onChange={(value) => { editing.markDirty(); setImage(value); }} editable={canEditImages(staff)} />
      <PageSeoReference name="About" href={canView(staff, 'seo') ? '/admin/pages/about' : undefined} />
    </EditorForm>
  );
}

/** @param {string} name */
const initials = (name) => name.split(/\s+/).filter((word) => /^[A-Za-z]/.test(word) && !/^Dr\.?$/.test(word))
  .slice(0, 2).map((word) => word[0].toUpperCase()).join('');
