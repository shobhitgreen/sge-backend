import { useId } from 'react';
import { cn } from '@/lib/utils';

/** A labelled text input, or a textarea when `multiline` is set, with its error message. */
export function Field({ label, error, className, multiline = false, ...props }) {
  const id = useId();
  const errorId = `${id}-error`;
  const Control = multiline ? 'textarea' : 'input';
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <Control
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          'min-h-11 rounded-xl border bg-card px-3.5 text-base outline-none transition focus:border-forest focus:ring-2 focus:ring-amber/40',
          multiline && 'min-h-32 py-2.5',
          error ? 'border-rose-700' : 'border-border',
          className,
        )}
        {...props}
      />
      {error && <p id={errorId} className="text-sm text-rose-800">{error}</p>}
    </div>
  );
}
