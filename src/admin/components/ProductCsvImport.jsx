import { useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Modal } from '@/components/ui/overlay.jsx';
import { FormAlert, FormSuccess, FormWarning } from '@/components/ui/form-alert.jsx';
import { Field } from '@/components/ui/field.jsx';
import { api } from '@/lib/api';

export function ProductCsvImport({ onImported }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState(null);
  const [completed, setCompleted] = useState(null);
  const [error, setError] = useState('');

  function reset() {
    setPreview(null);
    setCompleted(null);
    setError('');
  }

  async function previewWorkbook(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get('workbook');
    setError('');
    setPending(true);
    try {
      if (!(file instanceof File) || !file.name) throw new Error('Choose the completed Excel template.');
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose an Excel workbook under 20 MB.');
      const { import: result } = await api('/admin/products/import/preview', { method: 'POST', body: form, invalidate: false });
      setPreview(result);
    } catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  }

  async function confirm() {
    if (!preview || preview.status !== 'ready') return;
    setError('');
    setPending(true);
    try {
      const result = await api(`/admin/products/import/${preview.id}/confirm`, { method: 'POST', body: {} });
      onImported(result.products);
      setCompleted(result);
    } catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  }

  return <>
    <Button type="button" size="sm" onClick={() => { setOpen(true); reset(); }}><FileSpreadsheet size={16} aria-hidden="true" />Import products</Button>
    {open && <Modal title="Import products" onClose={() => { if (!pending) setOpen(false); }}>
      <div className="grid gap-4 p-4">
        <div className="grid gap-2 rounded-md border border-border bg-panel p-3">
          <h3 className="font-bold">1. Download the Excel template</h3>
          <p className="text-sm text-muted">Use the linked worksheets for products, packs, inventory, images, and specifications. New JPEG or PNG images can be inserted directly in the Images worksheet.</p>
          <a className="inline-flex min-h-9 w-fit items-center gap-1.5 rounded px-3 text-sm font-semibold text-ink underline underline-offset-4"
            href="/api/admin/products/import/template" download>
            <Download className="size-4" aria-hidden="true" />Download template
          </a>
        </div>

        {!completed && <form className="grid gap-3 rounded-md border border-border p-3" onSubmit={previewWorkbook}>
          <h3 className="font-bold">2. Upload and validate</h3>
          <p className="text-sm text-muted">Nothing is created during validation. A batch can contain up to 100 Products and must be completely valid before confirmation.</p>
          <Field name="workbook" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" label="Completed Excel template" required />
          <Button type="submit" variant="secondary" disabled={pending}>{pending && !preview ? 'Validating…' : 'Validate workbook'}</Button>
        </form>}

        <FormAlert>{error}</FormAlert>

        {preview && !completed && <section aria-labelledby="product-import-preview" className="grid gap-3 rounded-md border border-border p-3">
          <div>
            <h3 id="product-import-preview" className="font-bold">3. Review validation</h3>
            <p className="text-sm text-muted">{preview.report.productCount} Products · {preview.report.packCount} Packs · {preview.report.inventoryCount} inventory rows · {preview.report.imageCount ?? 0} new images</p>
          </div>
          {preview.status === 'ready'
            ? <FormSuccess>Every row is valid. Confirm to create all drafts in one transaction.</FormSuccess>
            : <FormWarning>No Products were created. Correct every error in Excel, then upload it again.</FormWarning>}
          {!!preview.products?.length && <ul className="max-h-40 overflow-y-auto rounded border border-border text-sm">
            {preview.products.map((product) => <li key={product.key} className="border-b border-border px-3 py-2 last:border-b-0">
              <span className="font-semibold">{product.name}</span><span className="text-muted"> · {product.slug} · {product.packs.length} Packs</span>
            </li>)}
          </ul>}
          {!!preview.report.errors.length && <div tabIndex={-1} className="max-h-56 overflow-y-auto rounded border border-signal bg-signal-wash p-3 text-sm text-signal">
            <p className="font-bold">{preview.report.errors.length} errors to fix</p>
            <ul className="mt-2 ml-4 list-disc space-y-1">
              {preview.report.errors.map(({ sheet, row, column, message }, index) => (
                <li key={`${sheet}-${row}-${column}-${index}`}>{sheet}{row ? ` row ${row}` : ''}{column ? ` · ${column}` : ''}: {message}</li>
              ))}
            </ul>
          </div>}
          <Button type="button" variant="primary" disabled={pending || preview.status !== 'ready'} onClick={confirm}>
            {pending ? 'Creating drafts…' : `Create ${preview.report.productCount} product drafts`}
          </Button>
        </section>}

        {completed && <section className="grid gap-3 rounded-md border border-border p-3">
          <h3 className="font-bold">Import complete</h3>
          <FormSuccess>{completed.products.length} Product drafts created. Nothing was published.</FormSuccess>
          <Button type="button" variant="secondary" onClick={reset}>Import another workbook</Button>
        </section>}

        <details className="rounded-md border border-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Legacy CSV import</summary>
          <LegacyCsvImport onImported={onImported} />
        </details>
      </div>
    </Modal>}
  </>;
}

function LegacyCsvImport({ onImported }) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('csv');
    setError('');
    setPending(true);
    try {
      if (file.size > 70000) throw new Error('Choose a CSV file under 70 KB.');
      const body = { csv: await file.text() };
      if (new TextEncoder().encode(JSON.stringify(body)).length > 95000) throw new Error('Split this CSV into smaller files.');
      const report = await api('/admin/products/import', { method: 'POST', body });
      onImported(report.products);
      setResult(report);
    } catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  }
  return <form className="mt-3 grid gap-3" onSubmit={submit}>
    <p className="text-sm text-muted">The original basic CSV importer creates valid rows immediately and may skip invalid rows.</p>
    <Field name="csv" type="file" accept=".csv,text/csv" label="Product CSV" required />
    <FormAlert>{error}</FormAlert>
    <FormSuccess>{result && `${result.products.length} drafts imported.`}</FormSuccess>
    {!!result?.errors.length && <ul className="max-h-40 overflow-y-auto text-sm text-signal">{result.errors.map(({ row, message }) => <li key={row}>Row {row} · {message}</li>)}</ul>}
    <Button type="submit" variant="secondary" disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? 'Importing…' : 'Import legacy CSV'}</Button>
  </form>;
}
