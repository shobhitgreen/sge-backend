import { useState } from 'react';
import { Link, navigate, queryHref } from '@/lib/route.jsx';
import { RouteState } from '@/pages/RouteState.jsx';
import { ArrowDown, ArrowUp, FolderPlus, Plus, X } from 'lucide-react';
import { PublishableView } from '@/components/PublishableView.jsx';
import { ProjectDraftPreview } from '@/components/ProjectDraftPreview.jsx';
import { ProjectProseEditor } from '@/components/ProjectProseEditor.jsx';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { FaqsLink } from '@/components/FaqsLink.jsx';
import { ImageListPicker, ImagePicker } from '@/components/images/ImagePicker.jsx';
import { SeoDetails, seoFromForm } from '@/components/SeoFields.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, statuses, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { EditorForm, useContentEdits } from '@/components/ui/editor.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { ItemList, ItemRow, Thumbnail } from '@/components/ui/item-list.jsx';
import { RowsEditor } from '@/components/ui/rows-editor.jsx';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { moved } from '@/lib/utils';
import {
  maxCaptionLength, maxDetailImages, maxFigureLabelLength, maxFigureRows, maxFigureTables, maxKeyFigures,
  maxLocationLength, maxLongTextLength, maxShortTextLength, maxStepTextLength, maxSteps, maxSummaryLength,
  maxTitleLength, maxUnitLength,
} from '../../server/projects/limits.js';
import { maxSlugLength, slugFromText } from '../../server/publishing/slugs.js';

const figureColumns = [
  { field: 'label', label: 'Label', maxLength: maxFigureLabelLength },
  { field: 'value', label: 'Value', inputMode: /** @type {const} */ ('decimal'), className: 'w-28' },
  { field: 'decimals', label: 'Decimal places', inputMode: /** @type {const} */ ('numeric'), className: 'w-32' },
  { field: 'unit', label: 'Unit, such as kg/day', maxLength: maxUnitLength, className: 'w-44' },
];
const stepColumns = [
  { field: 'title', label: 'Stage', maxLength: maxShortTextLength },
  { field: 'text', label: 'What happens', multiline: true, maxLength: maxStepTextLength, className: 'basis-full' },
  { field: 'noteTitle', label: 'Note title (optional)', maxLength: maxShortTextLength },
  { field: 'noteText', label: 'Note (optional)', multiline: true, maxLength: maxStepTextLength, className: 'basis-full' },
];

const emptyFigure = () => ({ label: '', value: '', decimals: '0', unit: '' });
/** A figure as editable text. @param {{ label: string, value: number, decimals: number, unit: string }} figure */
const figureRow = (figure) => ({ key: crypto.randomUUID(), label: figure.label, value: String(figure.value), decimals: String(figure.decimals), unit: figure.unit });
/** A number from typed text, or NaN so the server explains what is wrong. @param {string} text */
const numberFrom = (text) => (/^-?\d+(\.\d+)?$/.test(text.replace(/,/g, '').trim()) ? Number(text.replace(/,/g, '')) : Number.NaN);
/** @param {ReturnType<typeof figureRow>} row */
const figureFrom = (row) => ({ label: row.label, value: numberFrom(row.value), decimals: numberFrom(row.decimals || '0'), unit: row.unit });

const tableState = (table) => ({
  key: crypto.randomUUID(),
  title: table?.title ?? '',
  text: table?.text ?? '',
  rows: (table?.rows ?? []).map(figureRow),
  total: table?.total ? figureRow(table.total) : { key: crypto.randomUUID(), ...emptyFigure() },
});

export function ProjectsPage({ staff, detail, searchParams }) {
  const editable = canEdit(staff, 'projects');
  const list = usePublishableList('/admin/projects', { listName: 'projects', itemName: 'project' });
  const adding = detail === 'new';
  const selected = detail && !adding ? list.items?.findIndex(({ id }) => id === detail) : undefined;
  const view = Object.fromEntries(searchParams);
  const copyId = adding ? view.copy : undefined;
  delete view.copy;
  const path = '/admin/projects';
  const href = (suffix = '', extra = {}) => queryHref(path + suffix, { ...view, ...extra });
  const back = () => navigate(href());
  const copy = list.items?.find(({ id }) => id === copyId)?.draft;
  const stages = [...new Set(list.items?.map(({ draft }) => draft.status).filter(Boolean))].sort();
  if (copyId && list.items && !copy) return <RouteState />;
  if (selected === -1) return <RouteState />;

  return (
    <>
      <PageHeader
        title={adding ? (copyId ? 'Duplicate project' : 'New project') : list.items?.[selected]?.draft.title ?? (detail ? 'Project details' : 'Projects')}
        description={!detail ? "The company's plants and sites, each with its own page and Project Gallery." : undefined}
      >
        {editable && !detail && <Button variant="primary" onClick={() => navigate(href('/new'))}><FolderPlus className="size-4" aria-hidden="true" />Add Project</Button>}
        {selected >= 0 && <FaqsLink staff={staff} place={`project:${detail}`} name={list.items[selected].draft.title} />}
      </PageHeader>
      {adding && list.items && (
        <ProjectForm
          title="New Project"
          staff={staff}
          initial={copy && { ...copy, title: (copy.title + ' (copy)').slice(0, maxTitleLength), slug: '' }}
          onCancel={back}
          onSave={async (details, markSaved) => {
            await list.create(details, `${details.title} saved as a Draft. Publish to show it on the website.`);
            markSaved();
            back();
          }}
        />
      )}
      {detail && <Link href={href()} className="mb-4 inline-block text-sm font-semibold underline">Back to Projects</Link>}
      {detail ? <PublishingMessages list={list} /> : <PublishableView list={list} staff={staff} editable={editable}
        label="Projects" path={path} params={searchParams} getName={({ draft }) => draft.title}
        getHref={({ id }) => path + '/' + id} getImage={({ draft }) => draft.coverImage}
        extraColumns={[
          { key: 'stage', label: 'Project stage', value: ({ draft }) => draft.status },
          { key: 'location', label: 'Location', value: ({ draft }) => draft.location },
        ]}
        filters={[{ key: 'stage', label: 'Project stage', all: 'All stages', options: stages.map((value) => ({ value, label: value })), match: ({ draft }, value) => draft.status === value }]}
        searchText={({ draft }) => [draft.title, draft.slug, draft.status, draft.location].join(' ')}
        renderDetails={({ draft }) => <p className="text-sm text-muted">{draft.status}</p>}
        onDuplicate={({ id }) => navigate(href('/new', { copy: id }))} />}
      {selected >= 0 && <ItemList label="Selected record"><ProjectCard key={detail} list={list} index={selected} staff={staff} editable={editable} selected back={back} /></ItemList>}
    </>
  );
}

function ProjectCard({ list, index, staff, editable, selected = false, back }) {
  const { id, draft, status } = list.items[index];

  if (selected && editable) {
    return (
      <li>
        <ProjectForm
          title={`Edit ${draft.title}`}
          staff={staff}
          status={status}
          initial={draft}
          onCancel={back}
          onSave={async (details, markSaved) => {
            await list.save(id, details);
            markSaved();
            back();
          }}
        />
      </li>
    );
  }

  return (
    <ItemRow
      tone={statuses[status].tone}
      media={<Thumbnail image={draft.coverImage} />}
      title={selected ? draft.title : <Link href={`/admin/projects/${id}`} className="hover:underline">{draft.title}</Link>}
      details={<span>{draft.status}<span className="mt-0.5 block">/projects/{draft.slug}</span><span className="mt-0.5 block">{draft.detailImages.length} detail images</span></span>}
      state={<StatusBadge status={status} />}
      actions={(
        <>
          <FaqsLink staff={staff} place={`project:${id}`} name={draft.title} />
          {editable && <PublishingControls list={list} index={index} name={draft.title} onEdit={() => navigate(`/admin/projects/${id}`)} />}
        </>
      )}
    />
  );
}

function ProjectForm({ title, staff, initial, status, onSave, onCancel }) {
  const editing = useContentEdits();
  const changed = (setter) => (value) => { editing.markDirty(); setter(value); };
  const [projectTitle, setProjectTitle] = useState(initial?.title ?? '');
  const [seoImage, setSeoImage] = useState(initial?.seo?.image ?? null);
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugEdited, setSlugEdited] = useState(Boolean(initial?.slug));
  const [keyFigures, setKeyFigures] = useState((initial?.keyFigures ?? []).map(figureRow));
  const [tables, setTables] = useState((initial?.figureTables ?? []).map(tableState));
  const [steps, setSteps] = useState((initial?.steps ?? []).map((step) => ({ key: crypto.randomUUID(), ...step })));
  const [heroImage, setHeroImage] = useState(initial?.heroImage ?? null);
  const [coverImage, setCoverImage] = useState(initial?.coverImage ?? null);
  const [detailImages, setDetailImages] = useState(initial?.detailImages ?? []);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState(null);
  const shownSlug = slugEdited ? slug : slugFromText(projectTitle);
  const imagesEditable = canEditImages(staff);

  function detailsFrom(formElement) {
    const form = new FormData(formElement);
    const text = (name) => String(form.get(name) ?? '');
    return {
      title: projectTitle,
      seo: seoFromForm(form, seoImage),
      slug: shownSlug,
      status: text('status'),
      region: text('region'),
      location: text('location'),
      summary: text('summary'),
      intro: text('intro'),
      keyFiguresTitle: text('keyFiguresTitle'),
      keyFigures: keyFigures.map(figureFrom),
      figureTables: tables.map((table) => ({
        title: table.title,
        text: table.text,
        rows: table.rows.map(figureFrom),
        total: table.total.label.trim() ? figureFrom(table.total) : null,
      })),
      steps: steps.map(({ title: stepTitle, text: stepText, noteTitle, noteText }) => ({ title: stepTitle, text: stepText, noteTitle, noteText })),
      galleryTitle: text('galleryTitle'),
      galleryText: text('galleryText'),
      heroImage,
      coverImage,
      detailImages,
      heroImageId: heroImage?.id ?? null,
      coverImageId: coverImage?.id ?? null,
    };
  }

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setErrors({});
    try {
      const details = detailsFrom(event.currentTarget);
      await onSave({
        ...details,
        detailImages: details.detailImages.map(({ image, caption }) => ({ imageId: image.id, caption })),
      }, editing.markSaved);
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  /** @param {number} index @param {object} change */
  const changeTable = (index, change) => changed(setTables)((current) => current.map((table, at) => (at === index ? { ...table, ...change } : table)));

  return (
    <>
    <EditorForm title={title} status={initial ? status : undefined} onSubmit={submit} onCancel={onCancel}
      onPreview={(form) => setPreview(detailsFrom(form))} editing={editing} pending={pending} error={errors.form}>
        <div className="grid gap-4">
          <h3 className="text-lg font-bold">About the Project</h3>
          <Field label="Title" name="title" value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} autoComplete="off" required maxLength={maxTitleLength} error={errors.title} />
          <Field
            label="Slug (the Project's page is /projects/ followed by this)"
            name="slug"
            value={shownSlug}
            onChange={(event) => { setSlug(event.target.value); setSlugEdited(true); }}
            autoComplete="off"
            maxLength={maxSlugLength}
            error={errors.slug}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status, such as Feeding in progress" name="status" defaultValue={initial?.status} autoComplete="off" required maxLength={maxShortTextLength} error={errors.status} />
            <Field label="Region, such as Uttar Pradesh (optional)" name="region" defaultValue={initial?.region} autoComplete="off" maxLength={maxShortTextLength} error={errors.region} />
          </div>
          <Field label="Location (full address)" name="location" defaultValue={initial?.location} autoComplete="off" required maxLength={maxLocationLength} error={errors.location} />
          <Field label="Summary (shown in the Projects list)" name="summary" multiline defaultValue={initial?.summary} required maxLength={maxSummaryLength} error={errors.summary} />
          <SeoDetails initial={initial?.seo} image={seoImage} setImage={changed(setSeoImage)} imagesEditable={imagesEditable} errors={errors} publicPath={'/projects/' + shownSlug} />
          <ProjectProseEditor onEdit={editing.markDirty} label="Project introduction" name="intro" initial={initial?.intro} limit={maxLongTextLength} error={errors.intro} />
        </div>

        <div className="grid gap-4">
          <h3 className="text-lg font-bold">Key figures</h3>
          <Field label="Caption under each figure, such as Daily capacity (optional)" name="keyFiguresTitle" defaultValue={initial?.keyFiguresTitle} autoComplete="off" maxLength={maxShortTextLength} error={errors.keyFiguresTitle} />
          <RowsEditor legend="Figures" itemName="figure" rows={keyFigures} onChange={changed(setKeyFigures)} columns={figureColumns} newRow={emptyFigure} max={maxKeyFigures} error={errors.keyFigures} />
        </div>

        <div className="grid gap-4">
          <h3 className="text-lg font-bold">Figure tables</h3>
          {tables.map((table, index) => (
            <fieldset key={table.key} className="grid gap-3 rounded-md border border-border p-4">
              <legend className="float-left text-sm font-semibold">Table {index + 1}</legend>
              <div className="flex justify-end">
                <div className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" disabled={index === 0} onClick={() => changed(setTables)(moved(tables, index, -1))} aria-label={`Move table ${index + 1} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                  <Button type="button" variant="ghost" size="icon" disabled={index === tables.length - 1} onClick={() => changed(setTables)(moved(tables, index, 1))} aria-label={`Move table ${index + 1} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                  <Button type="button" variant="danger" size="icon" onClick={() => changed(setTables)(tables.filter((_, at) => at !== index))} aria-label={`Remove table ${index + 1}`}><X className="size-4" aria-hidden="true" /></Button>
                </div>
              </div>
              <Field label="Title" value={table.title} onChange={(event) => changeTable(index, { title: event.target.value })} autoComplete="off" maxLength={maxShortTextLength} />
              <ProjectProseEditor onEdit={editing.markDirty} label="Table text (optional)" value={table.text} onChange={(text) => changeTable(index, { text })} limit={maxLongTextLength} />
              <RowsEditor legend="Rows" itemName="row" rows={table.rows} onChange={(rows) => changeTable(index, { rows })} columns={figureColumns} newRow={emptyFigure} max={maxFigureRows} />
              <RowsEditor
                legend="Total (optional; leave the label empty for none)"
                itemName="total"
                rows={[table.total]}
                onChange={([total]) => changeTable(index, { total: total ?? { key: crypto.randomUUID(), ...emptyFigure() } })}
                columns={figureColumns}
                newRow={emptyFigure}
                max={1}
              />
            </fieldset>
          ))}
          {tables.length < maxFigureTables && (
            <Button type="button" variant="secondary" size="sm" className="justify-self-start" onClick={() => changed(setTables)([...tables, tableState()])}><Plus className="size-4" aria-hidden="true" />Add table</Button>
          )}
          <FormAlert>{errors.figureTables}</FormAlert>
        </div>

        <div className="grid gap-4">
          <h3 className="text-lg font-bold">Process</h3>
          <RowsEditor
            legend="Stages, in order"
            itemName="stage"
            rows={steps}
            onChange={changed(setSteps)}
            columns={stepColumns}
            newRow={() => ({ title: '', text: '', noteTitle: '', noteText: '' })}
            max={maxSteps}
            error={errors.steps}
          />
        </div>

        <div className="grid gap-4">
          <h3 className="text-lg font-bold">Project Gallery</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <ImagePicker label="Hero image (behind the Project page title)" value={heroImage} onChange={changed(setHeroImage)} editable={imagesEditable} />
            <ImagePicker label="Cover image (in the Projects list)" value={coverImage} onChange={changed(setCoverImage)} editable={imagesEditable} />
          </div>
          <FormAlert>{errors.heroImageId ?? errors.coverImageId}</FormAlert>
          <Field label="Gallery title (optional)" name="galleryTitle" defaultValue={initial?.galleryTitle} autoComplete="off" maxLength={maxShortTextLength} error={errors.galleryTitle} />
          <ProjectProseEditor onEdit={editing.markDirty} label="Gallery text (optional)" name="galleryText" initial={initial?.galleryText} limit={maxLongTextLength} error={errors.galleryText} />
          <ImageListPicker
            label="Detail images"
            value={detailImages}
            onChange={changed(setDetailImages)}
            editable={imagesEditable}
            max={maxDetailImages}
            captions={{ label: 'Caption', maxLength: maxCaptionLength }}
          />
          <FormAlert>{errors.detailImages}</FormAlert>
        </div>

    </EditorForm>
    {preview && <ProjectDraftPreview project={preview} onClose={() => setPreview(null)} />}
    </>
  );
}
