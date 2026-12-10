import { useState } from 'react';
import { ArrowDown, ArrowUp, FolderPlus, ImageIcon, Plus, X } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { FaqsLink } from '@/components/FaqsLink.jsx';
import { ImageListPicker, ImagePicker } from '@/components/images/ImagePicker.jsx';
import { SeoDetails, seoFromForm } from '@/components/SeoFields.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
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

export function ProjectsPage({ staff }) {
  const editable = canEdit(staff, 'projects');
  const list = usePublishableList('/admin/projects', { listName: 'projects', itemName: 'project' });
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        title="Projects"
        description="The company's plants and sites, each with its own page and Project Gallery. Changes are saved as a Draft; the website shows them once you publish."
      >
        {editable && !adding && <Button variant="forest" onClick={() => setAdding(true)}><FolderPlus className="size-4" aria-hidden="true" />Add Project</Button>}
      </PageHeader>
      {adding && (
        <ProjectForm
          title="New Project"
          staff={staff}
          onCancel={() => setAdding(false)}
          onSave={async (details) => {
            await list.create(details, `${details.title} saved as a Draft. Publish to show it on the website.`);
            setAdding(false);
          }}
        />
      )}
      <PublishingMessages list={list} />
      {list.items?.length === 0 && <p className="text-muted">No Projects yet.</p>}
      <ol className="grid gap-4">
        {list.items?.map((project, index) => (
          <ProjectCard key={project.id} list={list} index={index} staff={staff} editable={editable} />
        ))}
      </ol>
    </>
  );
}

function ProjectCard({ list, index, staff, editable }) {
  const [editing, setEditing] = useState(false);
  const { id, draft, status } = list.items[index];

  if (editing) {
    return (
      <li>
        <ProjectForm
          title={`Edit ${draft.title}`}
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
      {draft.coverImage
        ? <img src={draft.coverImage.sizes.small.url} alt="" className="h-16 w-24 rounded-xl bg-sage object-cover" />
        : <span className="grid h-16 w-24 place-items-center rounded-xl bg-sage text-forest" aria-hidden="true"><ImageIcon className="size-6" /></span>}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{draft.title}</p>
        <p className="text-sm text-muted">{draft.status} · /projects/{draft.slug} · {draft.detailImages.length} detail images</p>
      </div>
      <StatusBadge status={status} />
      <FaqsLink staff={staff} place={`project:${id}`} name={draft.title} />
      {editable && <PublishingControls list={list} index={index} name={draft.title} onEdit={() => setEditing(true)} />}
    </li>
  );
}

function ProjectForm({ title, staff, initial, onSave, onCancel }) {
  const [projectTitle, setProjectTitle] = useState(initial?.title ?? '');
  const [seoImage, setSeoImage] = useState(initial?.seo?.image ?? null);
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugEdited, setSlugEdited] = useState(Boolean(initial));
  const [keyFigures, setKeyFigures] = useState((initial?.keyFigures ?? []).map(figureRow));
  const [tables, setTables] = useState((initial?.figureTables ?? []).map(tableState));
  const [steps, setSteps] = useState((initial?.steps ?? []).map((step) => ({ key: crypto.randomUUID(), ...step })));
  const [heroImage, setHeroImage] = useState(initial?.heroImage ?? null);
  const [coverImage, setCoverImage] = useState(initial?.coverImage ?? null);
  const [detailImages, setDetailImages] = useState(initial?.detailImages ?? []);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const shownSlug = slugEdited ? slug : slugFromText(projectTitle);
  const imagesEditable = canEditImages(staff);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name) => String(form.get(name) ?? '');
    setPending(true);
    setErrors({});
    try {
      await onSave({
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
        heroImageId: heroImage?.id ?? null,
        coverImageId: coverImage?.id ?? null,
        detailImages: detailImages.map(({ image, caption }) => ({ imageId: image.id, caption })),
      });
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  /** @param {number} index @param {object} change */
  const changeTable = (index, change) => setTables((current) => current.map((table, at) => (at === index ? { ...table, ...change } : table)));

  return (
    <section className="mb-6 max-w-4xl rounded-[1.35rem] border border-border bg-card p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <form className="mt-5 grid gap-6" onSubmit={submit} noValidate>
        <div className="grid gap-4">
          <h3 className="font-semibold text-forest">About the Project</h3>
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
          <SeoDetails initial={initial?.seo} image={seoImage} setImage={setSeoImage} imagesEditable={imagesEditable} errors={errors} />
          <Field label="Introduction (shown at the top of the Project page; leave a blank line between paragraphs)" name="intro" multiline defaultValue={initial?.intro} maxLength={maxLongTextLength} error={errors.intro} />
        </div>

        <div className="grid gap-4">
          <h3 className="font-semibold text-forest">Key figures</h3>
          <Field label="Caption under each figure, such as Daily capacity (optional)" name="keyFiguresTitle" defaultValue={initial?.keyFiguresTitle} autoComplete="off" maxLength={maxShortTextLength} error={errors.keyFiguresTitle} />
          <RowsEditor legend="Figures" itemName="figure" rows={keyFigures} onChange={setKeyFigures} columns={figureColumns} newRow={emptyFigure} max={maxKeyFigures} error={errors.keyFigures} />
        </div>

        <div className="grid gap-4">
          <h3 className="font-semibold text-forest">Figure tables</h3>
          {tables.map((table, index) => (
            <fieldset key={table.key} className="grid gap-3 rounded-xl border border-border p-4">
              <legend className="float-left text-sm font-semibold">Table {index + 1}</legend>
              <div className="flex justify-end">
                <div className="flex gap-1">
                  <Button type="button" variant="ghost" size="sm" disabled={index === 0} onClick={() => setTables(moved(tables, index, -1))} aria-label={`Move table ${index + 1} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                  <Button type="button" variant="ghost" size="sm" disabled={index === tables.length - 1} onClick={() => setTables(moved(tables, index, 1))} aria-label={`Move table ${index + 1} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setTables(tables.filter((_, at) => at !== index))} aria-label={`Remove table ${index + 1}`}><X className="size-4" aria-hidden="true" /></Button>
                </div>
              </div>
              <Field label="Title" value={table.title} onChange={(event) => changeTable(index, { title: event.target.value })} autoComplete="off" maxLength={maxShortTextLength} />
              <Field label="Text (optional)" multiline value={table.text} onChange={(event) => changeTable(index, { text: event.target.value })} maxLength={maxLongTextLength} />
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
            <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setTables([...tables, tableState()])}><Plus className="size-4" aria-hidden="true" />Add table</Button>
          )}
          <FormAlert>{errors.figureTables}</FormAlert>
        </div>

        <div className="grid gap-4">
          <h3 className="font-semibold text-forest">Process</h3>
          <RowsEditor
            legend="Stages, in order"
            itemName="stage"
            rows={steps}
            onChange={setSteps}
            columns={stepColumns}
            newRow={() => ({ title: '', text: '', noteTitle: '', noteText: '' })}
            max={maxSteps}
            error={errors.steps}
          />
        </div>

        <div className="grid gap-4">
          <h3 className="font-semibold text-forest">Project Gallery</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <ImagePicker label="Hero image (behind the Project page title)" value={heroImage} onChange={setHeroImage} editable={imagesEditable} />
            <ImagePicker label="Cover image (in the Projects list)" value={coverImage} onChange={setCoverImage} editable={imagesEditable} />
          </div>
          <FormAlert>{errors.heroImageId ?? errors.coverImageId}</FormAlert>
          <Field label="Gallery title (optional)" name="galleryTitle" defaultValue={initial?.galleryTitle} autoComplete="off" maxLength={maxShortTextLength} error={errors.galleryTitle} />
          <Field label="Gallery text (optional)" name="galleryText" multiline defaultValue={initial?.galleryText} maxLength={maxLongTextLength} error={errors.galleryText} />
          <ImageListPicker
            label="Detail images"
            value={detailImages}
            onChange={setDetailImages}
            editable={imagesEditable}
            max={maxDetailImages}
            captions={{ label: 'Caption', maxLength: maxCaptionLength }}
          />
          <FormAlert>{errors.detailImages}</FormAlert>
        </div>

        <FormAlert>{errors.form}</FormAlert>
        <div className="flex gap-3">
          <Button type="submit" variant="forest" disabled={pending}>{pending ? 'Saving…' : 'Save Draft'}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}
