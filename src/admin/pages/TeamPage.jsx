import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { maxNameLength, maxRoleLength } from '../../server/team/limits.js';

export function TeamPage({ staff }) {
  const editable = canEdit(staff, 'team');
  const list = usePublishableList('/admin/team', { listName: 'teamMembers', itemName: 'teamMember' });
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        title="Team"
        description="The people shown on the About page. Changes are saved as a Draft; the website shows them once you publish."
      >
        {editable && !adding && <Button variant="forest" onClick={() => setAdding(true)}><UserPlus className="size-4" aria-hidden="true" />Add Team Member</Button>}
      </PageHeader>
      {adding && (
        <TeamMemberForm
          title="New Team Member"
          staff={staff}
          onCancel={() => setAdding(false)}
          onSave={async (details) => {
            await list.create(details, `${details.name} saved as a Draft. Publish to show them on the website.`);
            setAdding(false);
          }}
        />
      )}
      <PublishingMessages list={list} />
      {list.items?.length === 0 && <p className="text-muted">No Team Members yet.</p>}
      <ol className="grid gap-4">
        {list.items?.map((member, index) => (
          <TeamMemberCard key={member.id} list={list} index={index} staff={staff} editable={editable} />
        ))}
      </ol>
    </>
  );
}

function TeamMemberCard({ list, index, staff, editable }) {
  const [editing, setEditing] = useState(false);
  const { id, draft, status } = list.items[index];

  if (editing) {
    return (
      <li>
        <TeamMemberForm
          title={`Edit ${draft.name}`}
          staff={staff}
          initial={draft}
          onCancel={() => setEditing(false)}
          onSave={async (details) => {
            await list.save(id, details);
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-4 rounded-[1.35rem] border border-border bg-card p-4">
      {draft.image
        ? <img src={draft.image.sizes.small.url} alt="" className="size-16 rounded-full bg-sage object-cover" />
        : <span className="grid size-16 place-items-center rounded-full bg-sage text-lg font-semibold text-forest" aria-hidden="true">{initials(draft.name)}</span>}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{draft.name}</p>
        <p className="text-sm text-muted">{draft.role}</p>
      </div>
      <StatusBadge status={status} />
      {editable && <PublishingControls list={list} index={index} name={draft.name} onEdit={() => setEditing(true)} />}
    </li>
  );
}

function TeamMemberForm({ title, staff, initial, onSave, onCancel }) {
  const [image, setImage] = useState(initial?.image ?? null);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setErrors({});
    try {
      await onSave({ name: form.get('name'), role: form.get('role'), imageId: image?.id ?? null });
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  return (
    <section className="mb-6 max-w-xl rounded-[1.35rem] border border-border bg-card p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
        <Field label="Name" name="name" defaultValue={initial?.name} autoComplete="off" required maxLength={maxNameLength} error={errors.name} />
        <Field label="Role" name="role" defaultValue={initial?.role} autoComplete="off" required maxLength={maxRoleLength} error={errors.role} />
        <ImagePicker label="Photo (optional)" value={image} onChange={setImage} editable={canEditImages(staff)} />
        <FormAlert>{errors.imageId ?? errors.form}</FormAlert>
        <div className="flex gap-3">
          <Button type="submit" variant="forest" disabled={pending}>{pending ? 'Saving…' : 'Save Draft'}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}

/** @param {string} name */
const initials = (name) => name.split(/\s+/).filter((word) => /^[A-Za-z]/.test(word) && !/^Dr\.?$/.test(word))
  .slice(0, 2).map((word) => word[0].toUpperCase()).join('');
