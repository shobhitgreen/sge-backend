import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { SeoDetails, seoFromForm } from '@/components/SeoFields.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { Link } from '@/lib/route.jsx';
import { moved } from '@/lib/utils';
import { slugFromText } from '../../server/publishing/slugs.js';
import { BlogCommentsPage } from './BlogCommentsPage.jsx';

const root = '/admin/blog';
const kinds = {
  paragraph: 'Paragraph', heading: 'Heading', quote: 'Quote', list: 'List', links: 'Links', image: 'Inline image', table: 'Table',
};

export function BlogPage({ staff, detail }) {
  const editable = canEdit(staff, 'blog');
  if (detail === 'comments' || detail?.startsWith('comments/')) {
    if (!editable) return <FormAlert>You don’t have Permission to moderate Comments.</FormAlert>;
    const requested = detail.split('/')[1];
    const status = requested === 'approved' || requested === 'rejected' ? requested : 'pending';
    return <BlogCommentsPage key={status} status={status} />;
  }
  return <BlogPosts staff={staff} detail={detail} editable={editable} />;
}

function BlogPosts({ staff, detail, editable }) {
  const [categories, setCategories] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`${root}/categories`).then(({ categories }) => setCategories(categories), (failure) => setError(failure.message));
  }, []);

  return (
    <>
      <FormAlert>{error}</FormAlert>
      {!categories && !error && <p role="status">Loading Blog…</p>}
      {categories && (detail === 'categories'
        ? <Categories categories={categories} setCategories={setCategories} editable={editable} />
        : <Posts categories={categories} staff={staff} editable={editable} />)}
    </>
  );
}

function Categories({ categories, setCategories, editable }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function change(path, method, body, done) {
    setPending(true);
    setError('');
    try { done(await api(path, { method, body })); }
    catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  }
  function save(event, category) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = new FormData(form).get('name');
    change(`${root}/categories${category ? `/${category.id}` : ''}`, category ? 'PUT' : 'POST', { name }, ({ category: updated }) => {
      setCategories((current) => [...current.filter((item) => item.id !== updated.id), updated].sort((a, b) => a.name.localeCompare(b.name)));
      if (!category) form.reset();
    });
  }
  function remove(category) {
    if (!window.confirm(`Remove the ${category.name} category?`)) return;
    change(`${root}/categories/${category.id}`, 'DELETE', undefined, () => {
      setCategories((current) => current.filter((item) => item.id !== category.id));
    });
  }

  return (
    <>
      <PageHeader title="Blog categories"><Link href="/blog" className="text-sm font-semibold underline">Back to Blog</Link></PageHeader>
      <FormAlert>{error}</FormAlert>
      {editable && <form className="mb-5 flex max-w-xl items-end gap-3" onSubmit={(event) => save(event)}>
        <Field name="name" label="New category name" maxLength={100} required />
        <Button type="submit" disabled={pending}>Add category</Button>
      </form>}
      {!categories.length && <p className="text-sm text-muted">No categories yet.</p>}
      <ul className="divide-y divide-border">
        {categories.map((category) => <li key={category.id} className="py-3">
          {editable ? <form className="flex max-w-xl flex-wrap items-end gap-3" onSubmit={(event) => save(event, category)}>
            <Field key={category.name} name="name" label={`Name for ${category.slug}`} defaultValue={category.name} maxLength={100} required />
            <Button type="submit" disabled={pending}>Rename</Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => remove(category)}>Remove</Button>
          </form> : category.name}
        </li>)}
      </ul>
    </>
  );
}

function Posts({ categories, staff, editable }) {
  const list = usePublishableList(`${root}/posts`, { listName: 'posts', itemName: 'post' });
  const [editing, setEditing] = useState(null);
  const current = list.items?.find((post) => post.id === editing);
  return (
    <>
      <PageHeader title="Blog">
        <Link href="/blog/categories" className="text-sm font-semibold underline">Categories</Link>
        {editable && <Link href="/blog/comments" className="text-sm font-semibold underline">Moderate Comments</Link>}
        {editable && list.items && categories.length > 0 && editing === null && <Button onClick={() => setEditing('new')}>Add Blog Post</Button>}
      </PageHeader>
      <PublishingMessages list={list} />
      {!categories.length && editable && <p className="text-sm text-muted">Add a category before creating a Blog Post.</p>}
      {editing && <PostForm key={editing} categories={categories} staff={staff} initial={current?.draft}
        onCancel={() => setEditing(null)} onSave={async (content) => {
          if (current) await list.save(current.id, content);
          else await list.create(content, 'Blog Post saved as a Draft.');
          setEditing(null);
        }} />}
      {list.items?.length === 0 && <p className="text-sm text-muted">No Blog Posts yet.</p>}
      <ul className="divide-y divide-border">
        {list.items?.map((post, index) => <li key={post.id} className="py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-48 flex-1">
              <h2 className="font-semibold">{post.draft.title}</h2>
              <p className="text-sm text-muted">{post.draft.category?.name} · {post.draft.author} · {post.draft.publishDate}</p>
            </div>
            <StatusBadge status={post.status} />
            {editable && editing === null && <PublishingControls list={list} index={index} name={post.draft.title} onEdit={() => setEditing(post.id)} />}
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer font-semibold">Read Draft</summary>
            <p className="my-2 text-muted">{post.draft.excerpt}</p>
            <PostBody blocks={post.draft.body} />
          </details>
        </li>)}
      </ul>
    </>
  );
}

const blankBlock = (type) => ({ type, key: crypto.randomUUID(), text: '', caption: '', items: [''], links: [{ label: '', href: '' }], columns: [''], rows: [['']], ordered: false });

function PostForm({ categories, staff, initial, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [slug, setSlug] = useState(initial?.slug);
  const [cover, setCover] = useState(initial?.coverImage ?? null);
  const [seoImage, setSeoImage] = useState(initial?.seo?.image ?? null);
  const [tags, setTags] = useState(initial?.tags ?? []);
  const [blocks, setBlocks] = useState(() => (initial?.body ?? [{ type: 'paragraph', text: '' }]).map((block) => ({ ...blankBlock(block.type), ...block })));
  const [kind, setKind] = useState('paragraph');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const imageEditing = canEditImages(staff);

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setErrors({});
    try {
      await onSave({
        title, slug, excerpt: form.get('excerpt'), categoryId: form.get('categoryId'),
        publishDate: form.get('publishDate') || undefined, tags: tags.map((tag) => tag.trim()).filter(Boolean),
        coverImageId: cover?.id ?? null,
        seo: seoFromForm(form, seoImage),
        body: blocks.map(({ key, image, ...block }) => block),
      });
    } catch (failure) { setErrors(formErrors(failure)); }
    finally { setPending(false); }
  }

  return (
    <form onSubmit={save} className="mb-5 grid gap-4 rounded border border-border p-4">
      <h2 className="text-lg font-semibold">{initial ? 'Edit Blog Post' : 'New Blog Post'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required error={errors.title} />
        <Field label="Slug (leave blank to generate)" value={slug ?? ''} placeholder={slugFromText(title)}
          onChange={(event) => setSlug(event.target.value)} error={errors.slug} />
        <label className="grid gap-1 text-sm font-semibold">Category
          <select name="categoryId" defaultValue={initial?.category?.id ?? ''} required className="min-h-10 rounded border border-border bg-background px-2">
            <option value="">Choose a category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <FormAlert>{errors.categoryId}</FormAlert>
        </label>
        <Field label="Publish date" name="publishDate" type="date" defaultValue={initial?.publishDate} error={errors.publishDate} />
      </div>
      <Field label="Excerpt" name="excerpt" multiline defaultValue={initial?.excerpt} maxLength={500} required error={errors.excerpt} />
      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">Tags</legend>
        {tags.map((tag, index) => <div key={index} className="flex items-end gap-2">
          <Field label={`Tag ${index + 1}`} value={tag} maxLength={50}
            onChange={(event) => setTags(tags.map((old, at) => at === index ? event.target.value : old))} />
          <Button type="button" size="sm" variant="ghost" onClick={() => setTags(tags.filter((_, at) => at !== index))}>Remove tag</Button>
        </div>)}
        <Button type="button" size="sm" className="justify-self-start" disabled={tags.length >= 15} onClick={() => setTags([...tags, ''])}>Add tag</Button>
        <FormAlert>{errors.tags}</FormAlert>
      </fieldset>
      <ImagePicker label="Cover image" value={cover} onChange={setCover} editable={imageEditing} />
      <FormAlert>{errors.coverImageId}</FormAlert>
      <SeoDetails initial={initial?.seo} image={seoImage} setImage={setSeoImage} imagesEditable={imageEditing} errors={errors} />
      <fieldset className="grid gap-3">
        <legend className="font-semibold">Blog Post body</legend>
        {blocks.map((block, index) => (
          <div key={block.key} className="grid gap-3 rounded border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm font-semibold">{kinds[block.type]}</span>
              <Button type="button" variant="ghost" size="sm" disabled={!index} onClick={() => setBlocks(moved(blocks, index, -1))}>Move up</Button>
              <Button type="button" variant="ghost" size="sm" disabled={index === blocks.length - 1} onClick={() => setBlocks(moved(blocks, index, 1))}>Move down</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setBlocks(blocks.filter((item) => item.key !== block.key))}>Remove</Button>
            </div>
            <BlockFields block={block} editable={imageEditing}
              update={(fields) => setBlocks((current) => current.map((row) => row.key === block.key ? { ...row, ...fields } : row))} />
          </div>
        ))}
        <div className="flex items-center gap-2">
          <select aria-label="Block type" value={kind} onChange={(event) => setKind(event.target.value)}
            className="min-h-10 rounded border border-border bg-background px-2">
            {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <Button type="button" disabled={blocks.length >= 100} onClick={() => setBlocks([...blocks, blankBlock(kind)])}>Add block</Button>
        </div>
        <FormAlert>{errors.body}</FormAlert>
      </fieldset>
      <FormAlert>{errors.form}</FormAlert>
      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save Draft'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function BlockFields({ block, update, editable }) {
  if (block.type === 'image') return <>
    <ImagePicker label="Inline image" value={block.image ?? null} editable={editable} onChange={(image) => update({ image, imageId: image?.id })} />
    <Field label="Caption" value={block.caption} maxLength={400} onChange={(event) => update({ caption: event.target.value })} />
  </>;
  if (block.type === 'list') return <>
    <label className="text-sm"><input type="checkbox" checked={block.ordered} onChange={(event) => update({ ordered: event.target.checked })} /> Numbered list</label>
    <Field label="One item per line" multiline value={block.items.join('\n')} onChange={(event) => update({ items: event.target.value.split('\n') })} />
  </>;
  if (block.type === 'links') {
    const edit = (index, change) => update({ links: block.links.map((link, at) => at === index ? { ...link, ...change } : link) });
    return <>
      {block.links.map((link, index) => <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Field label={`Link ${index + 1} text`} value={link.label} onChange={(event) => edit(index, { label: event.target.value })} />
        <Field label={`Link ${index + 1} address`} value={link.href} onChange={(event) => edit(index, { href: event.target.value })} />
        <Button type="button" variant="ghost" size="sm" onClick={() => update({ links: block.links.filter((_, at) => at !== index) })}>Remove link</Button>
      </div>)}
      <Button type="button" size="sm" className="justify-self-start" disabled={block.links.length >= 50}
        onClick={() => update({ links: [...block.links, { label: '', href: '' }] })}>Add link</Button>
    </>;
  }
  if (block.type === 'table') return <TableFields block={block} update={update} />;
  return <Field label={kinds[block.type]} multiline={block.type !== 'heading'} value={block.text}
    maxLength={block.type === 'heading' ? 200 : 6000} onChange={(event) => update({ text: event.target.value })} />;
}

function TableFields({ block: { caption, columns, rows }, update }) {
  const replace = (values, index, value) => values.map((old, at) => at === index ? value : old);
  const omit = (values, index) => values.filter((_, at) => at !== index);
  return <>
    <Field label="Table caption" value={caption} onChange={(event) => update({ caption: event.target.value })} />
    <div className="overflow-x-auto">
      <table className="text-left">
        <thead><tr>{columns.map((column, index) => <th key={index} className="min-w-36 p-1">
          <Field label={`Heading ${index + 1}`} value={column} maxLength={200}
            onChange={(event) => update({ columns: replace(columns, index, event.target.value) })} />
          <Button type="button" variant="ghost" size="sm" disabled={columns.length === 1}
            onClick={() => update({ columns: omit(columns, index), rows: rows.map((row) => omit(row, index)) })}>Remove column</Button>
        </th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>
          {row.map((cell, column) => <td key={column} className="p-1">
            <Field label={`Row ${index + 1}, column ${column + 1}`} value={cell} multiline maxLength={700}
              onChange={(event) => update({ rows: replace(rows, index, replace(row, column, event.target.value)) })} />
          </td>)}
          <td><Button type="button" variant="ghost" size="sm" onClick={() => update({ rows: omit(rows, index) })}>Remove row</Button></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="flex gap-2">
      <Button type="button" size="sm" disabled={rows.length >= 80}
        onClick={() => update({ rows: [...rows, columns.map(() => '')] })}>Add row</Button>
      <Button type="button" size="sm" disabled={columns.length >= 10}
        onClick={() => update({ columns: [...columns, ''], rows: rows.map((row) => [...row, '']) })}>Add column</Button>
    </div>
  </>;
}

function PostBody({ blocks }) {
  return <div className="my-3 grid gap-3">{blocks?.map((block, index) => {
    switch (block.type) {
      case 'heading': return <h3 key={index} className="font-bold">{block.text}</h3>;
      case 'quote': return <blockquote key={index} className="border-l-2 border-border pl-3">{block.text}</blockquote>;
      case 'list': {
        const List = block.ordered ? 'ol' : 'ul';
        return <List key={index} className={block.ordered ? 'list-decimal pl-5' : 'list-disc pl-5'}>
          {block.items.map((item, at) => <li key={at}>{item}</li>)}
        </List>;
      }
      case 'links': return <ul key={index} className="list-disc pl-5">
        {block.links.map(({ label, href }, at) => <li key={at}><a href={href} className="underline">{label}</a></li>)}
      </ul>;
      case 'image': return block.image && <figure key={index}>
        <img src={block.image.sizes.medium.url} alt={block.image.alt} className="max-h-64 rounded object-contain" />
        {block.caption && <figcaption>{block.caption}</figcaption>}
      </figure>;
      case 'table': return <div key={index} className="overflow-x-auto"><table className="border border-border text-left">
        {block.caption && <caption>{block.caption}</caption>}
        <thead><tr>{block.columns.map((cell, at) => <th key={at} className="border border-border p-2">{cell}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, at) => <tr key={at}>{row.map((cell, column) => <td key={column} className="border border-border p-2">{cell}</td>)}</tr>)}</tbody>
      </table></div>;
      default: return <p key={index} className="whitespace-pre-wrap">{block.text}</p>;
    }
  })}</div>;
}
