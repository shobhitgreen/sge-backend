import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2, UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { StatusBadge, websiteMessage } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert, FormSuccess, FormWarning } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { maxNameLength, maxRoleLength } from '../../server/team/limits.js';

export function TeamPage({ staff }) {
  const editable = canEdit(staff, 'team');
  const [members, setMembers] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api('/admin/team').then(({ teamMembers }) => setMembers(teamMembers), (error) => setLoadError(error.message));
  }, []);

  const replace = (updated) => setMembers((current) => current.map((member) => (member.id === updated.id ? updated : member)));

  /** Runs a change that affects the website and reports how the website took it. */
  async function changeWebsiteContent(request, done, apply) {
    setPending(true);
    setMessage({});
    try {
      const result = await request();
      apply(result);
      setMessage(websiteMessage(done, result.website));
    } catch (error) {
      setMessage({ error: error.message });
    } finally {
      setPending(false);
    }
  }

  function move(index, offset) {
    const ids = members.map(({ id }) => id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    changeWebsiteContent(() => api('/admin/team/order', { method: 'PUT', body: { ids } }), 'Order saved.', ({ teamMembers }) => setMembers(teamMembers));
  }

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
            const { teamMember } = await api('/admin/team', { method: 'POST', body: details });
            setMembers((current) => [...current, teamMember]);
            setAdding(false);
            setMessage({ success: `${teamMember.draft.name} saved as a Draft. Publish to show them on the website.` });
          }}
        />
      )}
      <div className="mb-4 grid gap-2">
        <FormAlert>{loadError ?? message.error}</FormAlert>
        <FormWarning>{message.warning}</FormWarning>
        <FormSuccess>{message.success}</FormSuccess>
      </div>
      {members === null && !loadError && <p className="text-muted" role="status">Loading…</p>}
      {members?.length === 0 && <p className="text-muted">No Team Members yet.</p>}
      <ol className="grid gap-4">
        {members?.map((member, index) => (
          <TeamMemberCard
            key={member.id}
            member={member}
            staff={staff}
            editable={editable}
            pending={pending}
            first={index === 0}
            last={index === members.length - 1}
            onMove={(offset) => move(index, offset)}
            onSaved={(updated) => {
              replace(updated);
              setMessage({ success: 'Draft saved. Publish to show the changes on the website.' });
            }}
            onPublish={() => changeWebsiteContent(() => api(`/admin/team/${member.id}/publish`, { method: 'POST' }), 'Published.', ({ teamMember }) => replace(teamMember))}
            onUnpublish={() => changeWebsiteContent(() => api(`/admin/team/${member.id}/unpublish`, { method: 'POST' }), 'Hidden from the website.', ({ teamMember }) => replace(teamMember))}
            onRemove={() => {
              if (!window.confirm(`Remove ${member.draft.name}? This can't be undone.`)) return;
              changeWebsiteContent(() => api(`/admin/team/${member.id}`, { method: 'DELETE' }), 'Removed.', () => setMembers((current) => current.filter(({ id }) => id !== member.id)));
            }}
          />
        ))}
      </ol>
    </>
  );
}

function TeamMemberCard({ member, staff, editable, pending, first, last, onMove, onSaved, onPublish, onUnpublish, onRemove }) {
  const [editing, setEditing] = useState(false);
  const { draft, status } = member;

  if (editing) {
    return (
      <li>
        <TeamMemberForm
          title={`Edit ${draft.name}`}
          staff={staff}
          initial={draft}
          onCancel={() => setEditing(false)}
          onSave={async (details) => {
            const { teamMember } = await api(`/admin/team/${member.id}`, { method: 'PUT', body: details });
            onSaved(teamMember);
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
      {editable && (
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button variant="ghost" size="sm" disabled={pending || first} onClick={() => onMove(-1)} aria-label={`Move ${draft.name} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
          <Button variant="ghost" size="sm" disabled={pending || last} onClick={() => onMove(1)} aria-label={`Move ${draft.name} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden="true" />Edit</Button>
          {status !== 'published' && <Button variant="forest" size="sm" disabled={pending} onClick={onPublish}>Publish</Button>}
          {status !== 'draft' && <Button variant="outline" size="sm" disabled={pending} onClick={onUnpublish}>Hide from website</Button>}
          <Button variant="ghost" size="sm" disabled={pending} onClick={onRemove} aria-label={`Remove ${draft.name}`}><Trash2 className="size-4" aria-hidden="true" /></Button>
        </div>
      )}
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
