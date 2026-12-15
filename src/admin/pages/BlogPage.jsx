import { useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { ArrowLeft, FolderOpen, MessageSquareText, Plus } from 'lucide-react';
import { CollectionView } from '@/components/CollectionView.jsx';
import { BlogEditor, BlogPreview } from '@/components/BlogEditor.jsx';
import { EmptyState, Skeleton, Tabs } from '@/components/ui/admin-primitives.jsx';
import { Thumbnail } from '@/components/ui/item-list.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, publishingBulkActions, statuses, usePublishableList } from '@/components/publishing.jsx';
import { Button, buttonVariants } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { setAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canEdit } from '@/lib/areas';
import { Link, navigate, queryHref } from '@/lib/route.jsx';
import { RouteState } from '@/pages/RouteState.jsx';
import { BlogCommentsPage } from './BlogCommentsPage.jsx';

const root = '/admin/blog';
const listPath = '/admin/blogs';

export function BlogPage({ staff, detail, searchParams, pendingComments }) {
  const editable = canEdit(staff, 'blog');
  if (detail === 'comments' || detail?.startsWith('comments/')) {
    if (!editable) return <FormAlert>You don’t have Permission to moderate Comments.</FormAlert>;
    const requested = detail.split('/')[1];
    const status = requested === 'approved' || requested === 'rejected' ? requested : 'pending';
    return <BlogCommentsPage key={status} status={status} />;
  }
  return <BlogPosts staff={staff} detail={detail} editable={editable} searchParams={searchParams} pendingComments={pendingComments} />;
}

function BlogPosts({ staff, detail, editable, searchParams, pendingComments }) {
  const query = useAdminQuery(`${root}/categories`, 'Blog categories');
  const categories = query.data?.categories;
  const error = query.error?.message;
  const setCategories = (update) => setAdminData(`${root}/categories`, (current) => ({ categories: update(current?.categories ?? []) }));

  return (
    <>
      <FormAlert>{error}</FormAlert>
      {!categories && !error && <Skeleton label="Loading Blog…" />}
      {categories && (detail === 'categories'
        ? <Categories categories={categories} setCategories={setCategories} editable={editable} />
        : <Posts categories={categories} staff={staff} editable={editable} detail={detail} params={searchParams} pendingComments={pendingComments} />)}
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

const getName = (post) => post.draft.title;
const articleDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const articleMonth = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const displayDate = (date) => date ? articleDate.format(new Date(date)) : '—';
const blogColumns = [
  { key: 'title', label: 'Post', value: getName, required: true, render: ({ draft }, href) => <div className="flex items-center gap-2.5">
    <Thumbnail image={draft.coverImage} />
    <div className="max-w-64 min-w-0">
      <Link href={href} className="wrap-break-word whitespace-normal font-semibold hover:underline">{draft.title}</Link>
      {draft.slug && <p className="truncate text-xs text-muted">/{draft.slug}</p>}
    </div>
  </div> },
  { key: 'status', label: 'Status', value: ({ status }) => statuses[status].label, render: ({ status }) => <StatusBadge status={status} /> },
  { key: 'category', label: 'Category', value: ({ draft }) => draft.category?.name },
  { key: 'author', label: 'Author', value: ({ draft }) => draft.author },
  { key: 'date', label: 'Article date', value: ({ draft }) => draft.publishDate, render: ({ draft }) => <time dateTime={draft.publishDate}>{displayDate(draft.publishDate)}</time> },
];
const queues = [['', 'All posts'], ['draft', 'Drafts'], ['published', 'Published'], ['changed', 'Changes waiting']];

function Posts({ categories, staff, editable, detail, params, pendingComments }) {
  const list = usePublishableList(`${root}/posts`, { listName: 'posts', itemName: 'post' });
  const adding = detail === 'new';
  const current = list.items?.find((post) => post.id === detail);
  const copyId = adding ? params.get('copy') : null;
  const copy = copyId ? list.items?.find((post) => post.id === copyId) : null;
  const view = Object.fromEntries(params);
  delete view.copy;
  const back = queryHref(listPath, view);
  const open = (path, extra = {}) => queryHref(path, { ...view, ...extra });
  const newHref = open(listPath + '/new');
  if (detail && list.items && ((!adding && !current) || (copyId && !copy))) return <RouteState />;
  if (detail) return <>
    <Link href={back} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink hover:underline">
      <ArrowLeft size={16} aria-hidden="true" />Blogs
    </Link>
    <PageHeader title={adding ? copy ? 'Duplicate post' : 'New post' : current?.draft.title ?? 'Blog post'}>
      {current && <StatusBadge status={current.status} />}
    </PageHeader>
    <PublishingMessages list={list} />
    {list.items && adding && !categories.length && <EmptyState title="A blog category is required"><Link href="/admin/blogs/categories" className="text-sm font-semibold underline">Manage categories</Link></EmptyState>}
    {list.items && editable && (current || (adding && categories.length > 0)) && (
      <BlogEditor key={detail + (copyId ?? '')} staff={staff} categories={categories} post={current} copy={copy} list={list}
        onCreated={(id) => navigate(open(listPath + '/' + id))} onDeleted={() => navigate(back)} />
    )}
    {current && !editable && <BlogPreview post={current.draft} />}
  </>;

  const requested = params.get('status');
  const queue = queues.some(([id]) => id === requested) ? requested : '';
  const rows = queue ? list.items?.filter(({ status }) => status === queue) : list.items;
  const authors = [...new Set(list.items?.map(({ draft }) => draft.author).filter(Boolean))].sort();
  const months = [...new Set(list.items?.map(({ draft }) => draft.publishDate?.slice(0, 7)).filter(Boolean))].sort().reverse();
  const filters = [
    { key: 'category', label: 'Category', all: 'All categories', options: categories.map(({ id: value, name: label }) => ({ value, label })), match: ({ draft }, value) => draft.category?.id === value },
    { key: 'author', label: 'Author', all: 'All authors', options: authors.map((value) => ({ value, label: value })), match: ({ draft }, value) => draft.author === value },
    { key: 'month', label: 'Article date', all: 'All dates', options: months.map((value) => ({ value, label: articleMonth.format(new Date(value + '-01')) })),
      match: ({ draft }, value) => draft.publishDate?.startsWith(value) },
  ];
  const action = editable && categories.length > 0 ? <Link href={newHref} className={buttonVariants({ variant: 'primary' })}><Plus size={16} aria-hidden="true" />New post</Link> : null;
  return <>
    <PageHeader title="Blogs" description="Write articles, review drafts, and manage published posts.">
      <Link href="/admin/blogs/categories" className={buttonVariants({ variant: 'ghost' })}><FolderOpen size={16} aria-hidden="true" />Categories</Link>
      {editable && <Link href="/admin/blogs/comments/pending" className={buttonVariants({ variant: 'ghost' })}>
        <MessageSquareText size={16} aria-hidden="true" />Comments
        {pendingComments > 0 && <span className="rounded-full bg-ochre-wash px-1.5 py-0.5 text-xs text-ochre-ink">{pendingComments}<span className="sr-only"> pending</span></span>}
      </Link>}
      {action}
    </PageHeader>
    <PublishingMessages list={list} loading={false} />
    <Tabs panelId="Publishing status" value={queue} tabs={queues.map(([id, label]) => {
      const count = id ? list.items?.filter(({ status }) => status === id).length : list.items?.length;
      return { id, label: count == null ? label : `${label} (${count})`, href: open(listPath, { status: id, page: '' }), as: Link };
    })} />
    <CollectionView label="Blogs" staff={staff} path={listPath} params={params} rows={rows} error={list.loadError}
      columns={blogColumns} filters={filters} getName={getName} calendarDate={({ draft }) => draft.publishDate} getHref={(post) => listPath + '/' + post.id}
      searchText={({ draft }) => [draft.title, draft.author, draft.category?.name, draft.slug, ...(draft.tags ?? [])].join(' ')}
      bulkActions={editable ? publishingBulkActions(list) : undefined} busy={list.pending}
      emptyAction={queue ? <Link href={open(listPath, { status: '', page: '' })} className="text-sm font-semibold underline">View all posts</Link>
        : action ?? (editable ? <Link href="/admin/blogs/categories" className="text-sm font-semibold underline">Add a category</Link> : null)}
      renderCard={({ draft, status }) => <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5">
        <Thumbnail image={draft.coverImage} />
        <div className="grid gap-1.5"><div><StatusBadge status={status} /></div>
          <p className="text-xs text-muted">{[draft.category?.name, draft.author, draft.publishDate && displayDate(draft.publishDate)].filter(Boolean).join(' · ')}</p>
        </div>
      </div>}
      renderActions={editable ? (post, href) => <PublishingControls list={list} index={list.items.indexOf(post)} name={getName(post)} menuOnly onEdit={() => navigate(href)}
        onDuplicate={() => navigate(open(listPath + '/new', { copy: post.id }))} /> : undefined} />
  </>;
}
