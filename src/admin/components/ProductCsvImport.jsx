import { useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Modal } from '@/components/ui/overlay.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { Field } from '@/components/ui/field.jsx';
import { api } from '@/lib/api';

export function ProductCsvImport({ onImported }) {
  const [open, setOpen] = useState(false);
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
  return <>
    <Button type="button" size="sm" onClick={() => { setOpen(true); setResult(null); setError(''); }}><Upload size={16} aria-hidden="true" />Import CSV</Button>
    {open && <Modal title="Import products" onClose={() => { if (!pending) setOpen(false); }}>
      <form className="grid gap-3 p-4" onSubmit={submit}>
        <p className="text-sm text-muted">Create up to 100 product drafts. Required columns are Name and Description. Optional columns include Slug, SKU, Brand, Category, Kind, Short description, Pack size, and Price in rupees.</p>
        <Field name="csv" type="file" accept=".csv,text/csv" label="Product CSV" required />
        <FormAlert>{error}</FormAlert>
        <FormSuccess>{result && `${result.products.length} drafts imported.`}</FormSuccess>
        {!!result?.errors.length && <ul className="max-h-40 overflow-y-auto text-sm text-signal">{result.errors.map(({ row, message }) => <li key={row}>Row {row} · {message}</li>)}</ul>}
        <Button type="submit" variant="primary" disabled={pending}>{pending ? 'Importing…' : 'Import drafts'}</Button>
      </form>
    </Modal>}
  </>;
}
