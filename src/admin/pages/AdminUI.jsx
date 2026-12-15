import { useState } from 'react';
import { CommandPalette } from '@/components/CommandPalette.jsx';
import { ImageUploader } from '@/components/images/ImageUploader.jsx';
import { StatusBadge } from '@/components/publishing.jsx';
import {
  DataTable, EmptyState, FilterBar, LayoutSwitcher, PageHeader, SidePanel,
  Skeleton, StatCard, Tabs, Toast,
} from '@/components/ui/admin-primitives.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormSection } from '@/components/ui/editor.jsx';
import { Field as FormField } from '@/components/ui/field.jsx';
import { ConfirmDialog, Drawer, Modal } from '@/components/ui/overlay.jsx';
import { destinations } from '@/lib/navigation.js';
import { Link, navigate, queryHref, useRoute } from '@/lib/route.jsx';
import { BlogWritingArea } from '@/components/BlogWritingArea.jsx';

const samples = [
  { id: '01', title: 'Plant operations update', status: 'draft' },
  { id: '02', title: 'Soil health field notes', status: 'changed' },
  { id: '03', title: 'Biogas project overview', status: 'published' },
  { id: '04', title: 'Archived field report', status: 'archived' },
];
const labels = { draft: 'Draft', changed: 'Changes waiting', published: 'Published', archived: 'Archived' };
const previewStaff = { permissions: {} };
const previewDestinations = [destinations.dashboard, destinations.blog, destinations.products];

export default function AdminUI() {
  const address = useRoute();
  const { searchParams } = new URL(address, window.location.origin);
  const current = searchParams.get('tab') === 'feedback' ? 'feedback' : 'components';
  const layout = ['grid', 'cards'].includes(searchParams.get('layout')) ? 'cards' : 'table';
  const [overlay, setOverlay] = useState(null);
  const [message, setMessage] = useState('Draft saved.');
  const [keyword, setKeyword] = useState('');
  const [blocks, setBlocks] = useState([{ key: 'preview', type: 'paragraph', text: 'Write the opening paragraph.' }]);
  const [dark, setDark] = useState(document.documentElement.dataset.adminTheme === 'dark');
  const filtered = samples.filter(({ title }) => title.toLowerCase().includes(keyword.toLowerCase()));
  const href = (tab, next = layout) => queryHref('/admin-ui', { tab, layout: next });
  const close = () => setOverlay(null);
  const columns = Object.entries(labels).map(([id, label]) => ({ id, label, items: filtered.filter(({ status }) => status === id) }));
  const card = ({ title, status }) => <article className="grid gap-2 rounded-md border border-border bg-panel p-3"><h3 className="font-bold">{title}</h3><StatusBadge status={status} /></article>;

  function toggleTheme() {
    document.documentElement.dataset.adminTheme = dark ? 'light' : 'dark';
    setDark(!dark);
  }

  return (
    <main className="admin-main grid gap-4">
      <PageHeader title="Admin UI" description="Development preview with sample records.">
        <Button type="button" onClick={toggleTheme}>{dark ? 'Light theme' : 'Dark theme'}</Button>
      </PageHeader>
      <Tabs panelId="Component preview" value={current} tabs={['components', 'feedback'].map((id) => ({ id, label: id === 'components' ? 'Components' : 'Feedback', href: href(id), as: Link }))} />
      {current === 'components' ? <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {columns.map(({ id, label, items }) => <StatCard key={id} label={label} value={items.length} />)}
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <section className="min-w-0">
            <FilterBar onSubmit={(event) => { event.preventDefault(); setKeyword(String(new FormData(event.currentTarget).get('q')).trim()); }}>
              <FormField name="q" label="Filter sample records" type="search" defaultValue={keyword} />
              <Button type="submit">Filter</Button>
              <LayoutSwitcher value={layout} onChange={(next) => navigate(href(current, next))} />
            </FilterBar>
            {filtered.length === 0 ? <EmptyState title="No matching records" /> : layout === 'cards' ? <ul className="grid gap-3 sm:grid-cols-2">{filtered.map((item) => <li key={item.id}>{card(item)}</li>)}</ul>
                : <DataTable label="Sample records" rows={filtered} columns={[
                  { key: 'id', label: 'ID', render: ({ id }) => <code>{id}</code> },
                  { key: 'title', label: 'Title' },
                  { key: 'status', label: 'Status', render: ({ status }) => <StatusBadge status={status} /> },
                ]} />}
          </section>
          <SidePanel title="Publishing"><StatusBadge status="draft" /><p className="text-sm text-muted">Preview publishing controls using sample records.</p></SidePanel>
        </div>
        <section className="grid gap-4 rounded-md border border-border bg-panel p-4">
          <FormSection title="Content">
            <FormField label="Title" defaultValue={samples[0].title} />
            <BlogWritingArea blocks={blocks} setBlocks={setBlocks} imageEditing={false} />
          </FormSection>
        </section>
        <ImageUploader upload={async () => { setMessage('Preview upload complete.'); }} onUploaded={() => navigate(href('feedback'))} />
      </> : <>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setOverlay('confirm')}>Confirm dialog</Button>
          <Button type="button" onClick={() => setOverlay('drawer')}>Drawer</Button>
          <Button type="button" onClick={() => setOverlay('modal')}>Modal</Button>
          <Button type="button" onClick={() => setOverlay('search')}>Command palette</Button>
          <Button type="button" onClick={() => setMessage('Draft saved.')}>Show toast</Button>
        </div>
        {message && <Toast>{message} <button type="button" className="ml-2 underline" onClick={() => setMessage('')}>Dismiss</button></Toast>}
        <Skeleton />
        <EmptyState title="No records yet" description="New items will appear here after they are created." />
      </>}
      {overlay === 'confirm' && <ConfirmDialog title="Delete sample record?" confirmLabel="Delete" danger onClose={close} onConfirm={() => { setMessage('Sample action confirmed.'); close(); }}>This record is only a preview.</ConfirmDialog>}
      {overlay === 'drawer' && <Drawer title="Drawer" onClose={close}><p className="p-4 text-sm">Secondary content and navigation.</p></Drawer>}
      {overlay === 'modal' && <Modal title="Modal" onClose={close}><p className="p-4 text-sm">A focused task or message.</p></Modal>}
      {overlay === 'search' && <CommandPalette staff={previewStaff} destinations={previewDestinations} onClose={close} />}
    </main>
  );
}
