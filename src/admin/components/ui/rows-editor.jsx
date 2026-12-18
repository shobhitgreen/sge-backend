import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { controlClass } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { cn, moved } from '@/lib/utils';

/**
 * An ordered list of rows with the same fields, which Staff members add, edit, move and remove. Each row needs a
 * unique `key`; `newRow` makes an empty one.
 * @param {{
 *   legend: string,
 *   itemName: string,
 *   rows: ({ key: string } & Record<string, any>)[],
 *   onChange: (rows: any[]) => void,
 *   columns: { field: string, label: string, multiline?: boolean, maxLength?: number, className?: string, inputMode?: 'decimal' | 'numeric' }[],
 *   newRow: () => object,
 *   max: number,
 *   error?: string,
 * }} props `itemName` names one row in button labels, such as "figure".
 */
export function RowsEditor({ legend, itemName, rows, onChange, columns, newRow, max, error }) {
  /** @param {number} index @param {object} change */
  const change = (index, change) => onChange(rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="text-sm font-semibold">{legend}</legend>
      {rows.length > 0 && (
        <div className="hidden min-w-0 items-end gap-2 px-2 2xl:flex" aria-hidden="true">
          {columns.map(({ field, label, className }) => (
            <span key={field} className={cn('text-xs font-semibold text-muted', className ?? 'min-w-36 flex-1')}>{label}</span>
          ))}
          <span className="w-[7.75rem] shrink-0" />
        </div>
      )}
      {rows.map((row, index) => (
        <div key={row.key} className="flex flex-wrap items-start gap-2 rounded border border-border p-2">
          {columns.map(({ field, label, multiline, maxLength, className, inputMode }) => {
            const Control = multiline ? 'textarea' : 'input';
            return (
              <Control
                key={field}
                aria-label={`${label}, ${itemName} ${index + 1}`}
                placeholder={label}
                title={label}
                value={row[field]}
                maxLength={maxLength}
                inputMode={inputMode}
                onChange={(event) => change(index, { [field]: event.target.value })}
                className={cn(controlClass, 'w-full', multiline && 'min-h-20 py-2', className ?? 'min-w-36 flex-1')}
              />
            );
          })}
          <div className="flex gap-1">
            <Button type="button" variant="ghost" size="icon" disabled={index === 0} onClick={() => onChange(moved(rows, index, -1))} aria-label={`Move ${itemName} ${index + 1} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
            <Button type="button" variant="ghost" size="icon" disabled={index === rows.length - 1} onClick={() => onChange(moved(rows, index, 1))} aria-label={`Move ${itemName} ${index + 1} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
            <Button type="button" variant="danger" size="icon" onClick={() => onChange(rows.filter((_, at) => at !== index))} aria-label={`Remove ${itemName} ${index + 1}`}><X className="size-4" aria-hidden="true" /></Button>
          </div>
        </div>
      ))}
      {rows.length < max && (
        <Button type="button" variant="secondary" size="sm" className="justify-self-start" onClick={() => onChange([...rows, { key: crypto.randomUUID(), ...newRow() }])}>
          <Plus className="size-4" aria-hidden="true" />Add {itemName}
        </Button>
      )}
      <FormAlert>{error}</FormAlert>
    </fieldset>
  );
}
