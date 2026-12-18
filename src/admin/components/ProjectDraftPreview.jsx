import { useState } from 'react';
import { Image, MapPin, Monitor, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Modal } from '@/components/ui/overlay.jsx';

function imageUrl(image) {
  return image?.sizes?.large?.url ?? image?.sizes?.medium?.url ?? image?.sizes?.small?.url;
}

function ProjectImage({ image, alt, className }) {
  const src = imageUrl(image);
  return src
    ? <img src={src} alt={alt ?? image.alt ?? ''} className={className} />
    : <div className={`${className} grid place-items-center bg-background text-muted`}><Image size={34} aria-hidden="true" /><span className="sr-only">No project image</span></div>;
}

function Paragraphs({ text }) {
  const paragraphs = String(text ?? '').split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  return paragraphs.length
    ? paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-wrap break-words leading-relaxed">{paragraph}</p>)
    : <p className="text-muted">Not added.</p>;
}

function Figure({ figure }) {
  const value = Number.isFinite(figure.value) ? new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: Number.isInteger(figure.decimals) ? figure.decimals : 0,
  }).format(figure.value) : '—';
  return <div className="rounded-md border border-border bg-background p-3">
    <dt className="text-xs font-semibold text-muted">{figure.label || 'Untitled figure'}</dt>
    <dd className="mt-1 text-xl font-bold tabular-nums">{value} <span className="text-sm font-medium text-muted">{figure.unit}</span></dd>
  </div>;
}

export function ProjectDraftPreview({ project, onClose }) {
  const [phone, setPhone] = useState(false);
  const hero = project.heroImage ?? project.coverImage;

  return <Modal title={`Draft preview · ${project.title || 'Untitled project'}`} onClose={onClose} wide>
    <div className="grid gap-3 bg-background p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">This private preview uses the current form values. Nothing is published.</p>
        <div className="flex gap-1" role="group" aria-label="Preview width">
          <Button type="button" size="sm" variant={phone ? 'ghost' : 'secondary'} aria-pressed={!phone} onClick={() => setPhone(false)}>
            <Monitor size={16} aria-hidden="true" />Desktop
          </Button>
          <Button type="button" size="sm" variant={phone ? 'secondary' : 'ghost'} aria-pressed={phone} onClick={() => setPhone(true)}>
            <Smartphone size={16} aria-hidden="true" />Mobile
          </Button>
        </div>
      </div>

      <article className={`mx-auto grid w-full min-w-0 overflow-hidden rounded-md border border-border bg-panel ${phone ? 'max-w-[23.5rem]' : 'max-w-6xl'}`}>
        <header className="relative grid min-h-64 content-end overflow-hidden bg-ink p-5 text-white sm:min-h-80 sm:p-8">
          <ProjectImage image={hero} alt={hero?.alt} className="absolute inset-0 size-full object-cover opacity-55" />
          <div className="relative grid max-w-3xl gap-2">
            <p className="text-xs font-semibold tracking-widest uppercase">{project.region || project.status || 'Project'}</p>
            <h1 className="break-words text-3xl font-bold tracking-[-0.03em] sm:text-5xl">{project.title || 'Untitled project'}</h1>
            {project.location && <p className="flex items-start gap-2 text-sm"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{project.location}</p>}
          </div>
        </header>

        <div className="grid gap-8 p-4 sm:p-7">
          <section className="grid gap-3 text-sm" aria-labelledby="project-preview-introduction">
            <h2 id="project-preview-introduction" className="text-xl font-bold">Project introduction</h2>
            <Paragraphs text={project.intro || project.summary} />
          </section>

          {(project.status || project.keyFigures.length > 0) && <section className={`grid gap-3 ${phone ? '' : 'sm:grid-cols-2 lg:grid-cols-4'}`} aria-label="Project facts">
            {project.status && <div className="rounded-md bg-ink p-4 text-white">
              <p className="text-xs text-white/70">Project stage</p><p className="mt-1 text-xl font-bold">{project.status}</p>
            </div>}
            {project.keyFigures.map((figure, index) => <Figure key={index} figure={figure} />)}
          </section>}
          {project.keyFiguresTitle && <p className="-mt-5 text-xs text-muted">{project.keyFiguresTitle}</p>}

          {project.figureTables.map((table, index) => <section key={index} className="grid gap-3 rounded-md border border-border p-4">
            <h2 className="text-lg font-bold">{table.title || `Figure table ${index + 1}`}</h2>
            {table.text && <div className="grid gap-2 text-sm text-muted"><Paragraphs text={table.text} /></div>}
            <dl className="grid gap-2">
              {table.rows.map((row, at) => <div key={at} className="flex items-baseline justify-between gap-3 border-b border-border py-2 text-sm">
                <dt>{row.label || `Row ${at + 1}`}</dt><dd className="font-bold tabular-nums">{Number.isFinite(row.value) ? row.value : '—'} {row.unit}</dd>
              </div>)}
              {table.total && <div className="flex items-baseline justify-between gap-3 pt-2">
                <dt className="font-bold">{table.total.label}</dt><dd className="text-lg font-bold tabular-nums">{Number.isFinite(table.total.value) ? table.total.value : '—'} {table.total.unit}</dd>
              </div>}
            </dl>
          </section>)}

          {project.steps.length > 0 && <section className="grid gap-4" aria-labelledby="project-preview-process">
            <h2 id="project-preview-process" className="text-xl font-bold">Project process</h2>
            <ol className="grid gap-3">
              {project.steps.map((step, index) => <li key={index} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
                <span className="grid size-8 place-items-center rounded-full bg-ink text-sm font-bold text-white">{index + 1}</span>
                <div><h3 className="font-bold">{step.title || `Stage ${index + 1}`}</h3><p className="mt-1 whitespace-pre-wrap text-sm text-muted">{step.text}</p>
                  {step.noteTitle && <p className="mt-2 text-sm font-semibold">{step.noteTitle}</p>}{step.noteText && <p className="text-sm text-muted">{step.noteText}</p>}</div>
              </li>)}
            </ol>
          </section>}

          {(project.galleryTitle || project.galleryText || project.detailImages.length > 0) && <section className="grid gap-3" aria-labelledby="project-preview-gallery">
            <div><h2 id="project-preview-gallery" className="text-xl font-bold">{project.galleryTitle || 'Project gallery'}</h2>
              {project.galleryText && <div className="mt-2 grid gap-2 text-sm text-muted"><Paragraphs text={project.galleryText} /></div>}</div>
            <div className={`grid gap-3 ${phone ? '' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
              {project.detailImages.map(({ image, caption }, index) => <figure key={image?.id ?? index}>
                <ProjectImage image={image} alt={image?.alt} className="aspect-[4/3] w-full rounded-md object-cover" />
                {caption && <figcaption className="mt-1 text-xs text-muted">{caption}</figcaption>}
              </figure>)}
            </div>
          </section>}

          <aside className="grid gap-1 rounded-md border border-border bg-background p-3 text-sm">
            <p className="font-bold">Page details</p>
            <p className="break-all text-muted">/projects/{project.slug || 'project-slug'}</p>
            <p className="text-muted">{project.seo.title || project.title || 'SEO title not added'}</p>
            <p className="text-muted">{project.seo.description || 'Meta description not added.'}</p>
          </aside>
        </div>
      </article>
    </div>
  </Modal>;
}
