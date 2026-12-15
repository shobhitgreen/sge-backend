import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Monitor, Smartphone } from 'lucide-react';
import { blankBlock, PostBody } from '@/components/BlogContent.jsx';
import { BlogWritingArea } from '@/components/BlogWritingArea.jsx';
import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { SeoFields, seoChecklist } from '@/components/SeoFields.jsx';
import { StatusBadge } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { EditorActions, EditorWorkspace } from '@/components/ui/editor-workspace.jsx';
import { Field, controlClass } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { ConfirmDialog, Modal } from '@/components/ui/overlay.jsx';
import { canEditImages } from '@/lib/areas';
import { useEditorDraft } from '@/lib/editor-draft.js';
import { formErrors } from '@/lib/form-errors.js';
import { Link } from '@/lib/route.jsx';
import { blogBodyPayload } from '@/lib/blog-document.js';
import { cleanBlogBody } from '../../server/blog/blocks.js';
import { slugFromText } from '../../server/publishing/slugs.js';

function editorValues(post, copy = false) {
  const title = post?.title ?? '';
  return {
    title: copy ? (title + ' (copy)').slice(0, 160) : title,
    slug: copy ? '' : post?.slug ?? '',
    excerpt: post?.excerpt ?? '',
    categoryId: post?.category?.id ?? '',
    publishDate: post?.publishDate ?? '',
    tags: post?.tags ?? [],
    coverImage: post?.coverImage ?? null,
    seo: { title: post?.seo?.title ?? '', description: post?.seo?.description ?? '' },
    seoImage: post?.seo?.image ?? null,
    body: (post?.body ?? [{ type: 'paragraph', text: '' }]).map((block, index) => ({ ...blankBlock(block.type), ...block, key: 'saved-' + index })),
  };
}

function requestBody(draft) {
  return {
    title: draft.title, slug: draft.slug, excerpt: draft.excerpt, categoryId: draft.categoryId,
    publishDate: draft.publishDate || undefined, tags: draft.tags.map((tag) => tag.trim()).filter(Boolean),
    coverImageId: draft.coverImage?.id ?? null,
    seo: { ...draft.seo, imageId: draft.seoImage?.id ?? null },
    body: blogBodyPayload(draft.body),
  };
}

export function BlogPreview({ post }) {
  return <article className="grid min-w-0 gap-3 rounded-md border border-border bg-panel p-4 text-base leading-relaxed sm:p-5">
    <h2 className="break-words text-2xl font-bold">{post.title || 'Untitled Blog Post'}</h2>
    <p className="text-sm text-muted">{[post.category?.name, post.author, post.publishDate].filter(Boolean).join(' · ')}</p>
    {post.coverImage?.sizes?.medium?.url && <img src={post.coverImage.sizes.medium.url} alt={post.coverImage.alt} className="max-h-60 max-w-full rounded-md object-contain" />}
    <p className="whitespace-pre-wrap break-words">{post.excerpt}</p>
    <PostBody blocks={post.body} />
  </article>;
}

export function BlogEditor({ staff, categories, list, post, copy, onCreated, onDeleted }) {
  const key = `sge.admin.draft.blog.${staff.id ?? staff.email}.${post?.id ?? (copy ? copy.id + '-copy' : 'new')}`;
  const editor = useEditorDraft(key, editorValues(post?.draft ?? copy?.draft, Boolean(copy)));
  const { draft, setDraft, dirty } = editor;
  const [pending, setPending] = useState('');
  const [errors, setErrors] = useState({});
  const [dialog, setDialog] = useState('');
  const errorSummary = useRef(null);
  useEffect(() => {
    if (Object.keys(errors).length) errorSummary.current?.focus();
  }, [errors]);
  const categoryId = useId();
  const imageEditing = canEditImages(staff);
  const author = post?.draft.author ?? staff.name;
  const slug = draft.slug || slugFromText(draft.title);
  const category = categories.find(({ id }) => id === draft.categoryId);
  const preview = { ...draft, author, category };
  const checks = seoChecklist({ ...draft.seo, image: draft.seoImage });
  const close = () => setDialog('');
  const set = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const field = (field) => ({ value: draft[field], onChange: (event) => set(field, event.target.value), error: errors[field] });
  const busy = Boolean(pending || list.pending);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const publishing = event.nativeEvent.submitter?.value === 'publish';
    const values = requestBody(draft);
    const body = cleanBlogBody(values.body);
    const problems = {
      ...(!values.title.trim() && { title: 'Enter a post title.' }),
      ...(!values.excerpt.trim() && { excerpt: 'Enter an excerpt.' }),
      ...(!values.categoryId && { categoryId: 'Choose a category.' }),
      ...('problem' in body && { body: body.problem }),
    };
    if (Object.keys(problems).length) {
      setErrors(problems);
      return;
    }
    if ('value' in body) values.body = body.value;
    const intent = publishing ? 'publish' : 'save';
    setPending(intent);
    setErrors({});
    try {
      let saved = post;
      if (!post) saved = await list.create(values, 'Blog Post saved as a Draft.');
      else if (dirty) saved = await list.save(post.id, values);
      if (dirty || !post) editor.markSaved(editorValues(saved.draft));
      if (publishing) await list.publish(saved.id, post ? (failure) => setErrors(formErrors(failure)) : undefined);
      if (!post) onCreated(saved.id);
    } catch (failure) {
      setErrors(formErrors(failure));
    } finally {
      setPending('');
    }
  }

  async function deletePost() {
    close();
    setPending('delete');
    try {
      if (await list.remove(post.id, post.draft.title, true)) {
        editor.clearCopy();
        onDeleted();
      }
    } finally { setPending(''); }
  }

  const detailsError = ['slug', 'categoryId', 'tags', 'coverImageId'].some((name) => errors[name]);
  const seoError = ['seoTitle', 'seoDescription', 'seoImage'].some((name) => errors[name]);

  return <>
    <EditorWorkspace onSubmit={submit} pending={busy} noValidate
      status={pending === 'publish' ? 'Publishing…' : pending === 'save' ? 'Saving draft…' : !post && !dirty ? 'Draft hasn’t been saved yet' : editor.backupStatus}
      actions={<EditorActions pending={busy} dirty={dirty || (!post && Boolean(copy))} publishable={dirty || !post || post.status !== 'published'}
        onPreview={() => setDialog('preview')} onDiscard={() => setDialog('discard')} />}
      settings={<div className="grid min-w-0 content-start gap-3" inert={busy}>
        <EditorPanel id="blog-details" title="Post details" summary={category?.name ?? 'Choose a category'} initiallyOpen invalid={detailsError}>
          <Field label="URL slug" placeholder={slugFromText(draft.title)} hint="Leave blank to generate the URL from the title." {...field('slug')} />
          <div className="grid gap-1.5">
            <label htmlFor={categoryId} className="text-sm font-semibold">Category</label>
            <select id={categoryId} value={draft.categoryId} required aria-invalid={errors.categoryId ? true : undefined}
              aria-describedby={errors.categoryId ? categoryId + '-error' : undefined} className={controlClass} onChange={(event) => set('categoryId', event.target.value)}>
              <option value="">Choose a category</option>
              {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            {errors.categoryId && <p id={categoryId + '-error'} className="text-sm text-signal">{errors.categoryId}</p>}
            <Link href="/admin/blogs/categories" className="justify-self-start text-xs font-semibold underline underline-offset-2">Manage categories</Link>
          </div>
          <ImagePicker label="Featured image" value={draft.coverImage} onChange={(value) => set('coverImage', value)} editable={imageEditing} />
          <FormAlert>{errors.coverImageId}</FormAlert>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-semibold">Tags</legend>
            {draft.tags.map((tag, index) => <div key={index} className="flex min-w-0 items-end gap-1.5">
              <div className="min-w-0 flex-1"><Field label={`Tag ${index + 1}`} value={tag} maxLength={50}
                onChange={(event) => set('tags', draft.tags.map((old, at) => at === index ? event.target.value : old))} /></div>
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove tag ${index + 1}`} onClick={() => set('tags', draft.tags.filter((_, at) => at !== index))}>Remove</Button>
            </div>)}
            <Button type="button" size="sm" className="justify-self-start" disabled={draft.tags.length >= 15} onClick={() => set('tags', [...draft.tags, ''])}>Add tag</Button>
            <FormAlert>{errors.tags}</FormAlert>
          </fieldset>
        </EditorPanel>
        <EditorPanel id="blog-seo" title="SEO & social" summary={`${checks.filter(({ complete }) => complete).length}/${checks.length} checks`} invalid={seoError}>
          <SeoFields value={draft.seo} onValueChange={(value) => set('seo', value)} image={draft.seoImage} setImage={(value) => set('seoImage', value)}
            imagesEditable={imageEditing} errors={errors} publicPath={'/learn/' + slug} />
        </EditorPanel>
        <EditorPanel id="blog-publishing" title="Publishing" summary={<StatusBadge status={post?.status ?? 'draft'} />} invalid={Boolean(errors.publishDate)}>
          <p className="text-sm"><span className="block text-xs font-semibold text-muted">Author</span>{author}</p>
          <Field label="Article date" type="date" {...field('publishDate')} hint="This is the date readers see. Select Publish to make the post live immediately." />
          <div className="grid gap-2 border-t border-border pt-3 text-sm">
            <p className="font-semibold">Saved versions</p>
            {post ? <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => setDialog('saved')}>Saved draft</Button>
              {post.published && <Button type="button" size="sm" onClick={() => setDialog('published')}>Published version</Button>}
            </div> : <p className="text-muted">Save the draft to create its first version.</p>}
          </div>
          {post && <div className="border-t border-border pt-3">
            <Button type="button" size="sm" variant="danger" onClick={() => setDialog('delete')}>Delete post</Button>
          </div>}
        </EditorPanel>
      </div>}>
      {Object.keys(errors).length > 0 && <div ref={errorSummary} tabIndex={-1} aria-labelledby="blog-editor-errors" className="rounded-md border border-signal bg-signal-wash p-3 text-sm">
        <h2 id="blog-editor-errors" className="font-bold">Review the post</h2>
        <ul className="ml-4 list-disc space-y-1">
          {Object.entries(errors).map(([name, message]) => <li key={name}><a href={'#' + sectionFor(name)}
            className="font-semibold underline" onClick={(event) => jumpToSection(event, sectionFor(name))}>{message}</a></li>)}
        </ul>
      </div>}
      <section id="blog-write" tabIndex={-1} aria-labelledby="blog-write-heading"
        className="grid min-w-0 scroll-mt-18 gap-4 rounded-md border border-border bg-panel p-4 sm:p-5" inert={busy}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="blog-write-heading" className="text-base font-bold">Write</h2>
          <a href="#blog-details" className="text-sm font-semibold underline lg:hidden"
            onClick={(event) => jumpToSection(event, 'blog-details')}>Post settings</a>
        </div>
        <Field label="Title" placeholder="Give this post a title" required maxLength={160} className="min-h-13 text-xl font-bold" {...field('title')} />
        <Field label="Excerpt" multiline maxLength={500} required className="min-h-20" hint="A short summary for the posts listing."
          {...field('excerpt')} />
        <BlogWritingArea blocks={draft.body} setBlocks={(body) => set('body', body)} imageEditing={imageEditing} error={errors.body} />
      </section>
    </EditorWorkspace>
    {['preview', 'saved', 'published'].includes(dialog) && <PreviewDialog
      title={dialog === 'preview' ? 'Draft preview' : dialog === 'saved' ? 'Saved draft' : 'Published version'}
      post={dialog === 'preview' ? preview : dialog === 'saved' ? post.draft : post.published} onClose={close} />}
    {dialog === 'discard' && <ConfirmDialog title="Discard unsaved changes?" confirmLabel="Discard changes" danger onClose={close} onConfirm={() => { editor.discard(); setErrors({}); close(); }}>
      The editor will return to its last saved version.
    </ConfirmDialog>}
    {dialog === 'delete' && <ConfirmDialog title="Delete this post?" confirmLabel="Delete post" danger onClose={close} onConfirm={deletePost}>
      This removes the draft and its published version.
    </ConfirmDialog>}
  </>;
}

function sectionFor(name) {
  if (name.startsWith('seo')) return 'blog-seo';
  if (name === 'publishDate') return 'blog-publishing';
  if (['slug', 'categoryId', 'tags', 'coverImageId'].includes(name)) return 'blog-details';
  return 'blog-write';
}

function jumpToSection(event, id) {
  const section = document.getElementById(id);
  if (!section) return;
  event.preventDefault();
  if (section instanceof HTMLDetailsElement) section.open = true;
  const target = section.querySelector('summary') ?? section;
  target.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'start' });
}

function EditorPanel({ id, title, summary, initiallyOpen = false, invalid = false, children }) {
  const [expanded, setExpanded] = useState(() => initiallyOpen && window.matchMedia('(min-width: 64rem)').matches);
  return <details id={id} open={expanded || invalid} onToggle={(event) => setExpanded(event.currentTarget.open)}
    className="group min-w-0 scroll-mt-18 rounded-md border border-border bg-panel">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-md px-3 py-2.5 [&::-webkit-details-marker]:hidden">
      <span className="mr-auto text-sm font-bold">{title}</span>
      <span className="min-w-0 truncate text-xs text-muted">{summary}</span>
      <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
    </summary>
    <div className="grid min-w-0 gap-3 border-t border-border p-3">{children}</div>
  </details>;
}

function PreviewDialog({ title, post, onClose }) {
  const [phone, setPhone] = useState(false);
  return <Modal title={title} onClose={onClose} wide>
    <div className="grid gap-3 bg-background p-3 sm:p-4">
      <div className="flex flex-wrap justify-end gap-1" role="group" aria-label="Preview width">
        <Button type="button" size="sm" variant={phone ? 'ghost' : 'secondary'} aria-pressed={!phone} onClick={() => setPhone(false)}><Monitor size={16} aria-hidden="true" />Desktop</Button>
        <Button type="button" size="sm" variant={phone ? 'secondary' : 'ghost'} aria-pressed={phone} onClick={() => setPhone(true)}><Smartphone size={16} aria-hidden="true" />Mobile</Button>
      </div>
      <div className={phone ? 'mx-auto w-full max-w-[23.5rem]' : 'min-w-0'}><BlogPreview post={post} /></div>
    </div>
  </Modal>;
}
